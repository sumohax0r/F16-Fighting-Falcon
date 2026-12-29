import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test,{before} from 'node:test';
import {Scene} from '../dist/three.module.js';
import {createTerrain} from '../dist/terrain.js';
import {cities,gateways} from '../dist/skyline-plan.js';
import {routes} from '../dist/regional-roads.js';

const scene=new Scene();
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=original}
});

// Compare actual triangle edges in the plane of each join. Matching the
// centreline alone misses a diagonal gap on one shoulder or a vertical step.
const epsilon=.004; // Float32 world coordinates out to 47 km
const asphalt=({surface},i)=>surface.getZ(i)>0;
function section(meshes,{x,z,dx,dz},filter){
  const edges=[];
  for(const {geometry:g,position:origin} of meshes){
    const {position:p}=g.attributes,ix=g.index.array;
    const along=i=>(p.getX(i)+origin.x-x)*dx+(p.getZ(i)+origin.z-z)*dz;
    const across=i=>(p.getZ(i)+origin.z-z)*dx-(p.getX(i)+origin.x-x)*dz;
    const point=i=>[across(i),p.getY(i)+origin.y];
    for(let k=0;k<ix.length;k+=3){
      const a=ix[k],b=ix[k+1],c=ix[k+2];
      if(Math.abs(along(a))>epsilon&&Math.abs(along(b))>epsilon)continue;
      if(!filter(g.attributes,a))continue;
      // Splitting at a grid corner can produce a zero-area triangle.
      if(Math.max(Math.abs(along(a)),Math.abs(along(b)),Math.abs(along(c)))<=epsilon)continue;
      for(const [u,v] of [[a,b],[b,c],[c,a]]){
        if(Math.abs(along(u))>epsilon||Math.abs(along(v))>epsilon)continue;
        if(Math.abs(across(u))>20||Math.abs(across(u)-across(v))<epsilon)continue;
        edges.push(across(u)<across(v)?[point(u),point(v)]:[point(v),point(u)]);
      }
    }
  }
  return edges;
}

function join(name,a,b,width){
  // Terrain triangles can split one side of a joint into shorter edges.
  // Check both boundaries and the interior of every resulting interval.
  const cuts=[-width,width,...[...a,...b].flat().map(([x])=>x).filter(x=>Math.abs(x)<width)];
  cuts.sort((s,t)=>s-t);
  for(let i=1;i<cuts.length;i++){
    const l=cuts[i-1],r=cuts[i];
    if(r-l<2*epsilon)continue;
    const mid=(l+r)/2;
    const [first,second]=[a,b].map(edges=>{
      const hits=edges.filter(([[u],[v]])=>u<=mid&&v>=mid);
      assert.equal(hits.length,1,name+' pavement at '+mid+' m');
      const [[u,y],[v,h]]=hits[0];
      return x=>y+(h-y)*(x-u)/(v-u);
    });
    for(const x of [l,r])assert.ok(Math.abs(first(x)-second(x))<epsilon,
      name+' step at '+x+' m ('+first(x)+' vs '+second(x)+')');
  }
}

test('downtown streets, the ferry ramp and both coastal roads meet the regional highways across the full width',()=>{
  const detail=scene.getObjectsByProperty('isMesh',true).filter(o=>o.name.endsWith(' · street detail'));
  const downtown=scene.getObjectsByProperty('name','Downtown streets');
  for(const [style,{line,name}] of routes.entries()){
    const highway=scene.getObjectByName(name+' · highway');
    const city=cities[style],portal=downtown.find(o=>o.position.x===city.x);
    const [x,z,dx,dz]=gateways[style];
    const start={x:city.x+x+18*dx,z:city.z+z+18*dz,dx,dz};
    join(name+' gateway',section([highway],start,asphalt),
      section([portal],start,({position},i)=>position.getY(i)>.17),12);

    const p=line.at(-1);
    if(style===1){
      const terminal=scene.getObjectByName('Summit ferry · terminal');
      // Raised asphalt strip above the concrete ramp, below the paint.
      const ramp=section([terminal],p,()=>true).filter(([[u],[v]])=>Math.abs(v-u-18)<epsilon);
      join(name+' ferry',section([highway],p,asphalt),ramp,9);
    }else{
      join(name+' shore',section([highway],p,()=>true),
        section(detail,p,({surface},i)=>surface.getZ(i)>=5),9.63);
    }
  }
});

test('both abutments on every regional viaduct carry a continuous deck',()=>{
  for(const {line,name,bridges} of routes){
    const highway=scene.getObjectByName(name+' · highway');
    const deck=scene.getObjectByName(name+' · viaducts');
    for(const i of bridges.flat()){
      const p=line[i];
      join(name+' at '+[p.x,p.z],section([highway],p,asphalt),section([deck],p,asphalt),9);
    }
  }
});
