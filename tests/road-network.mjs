import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test,{before} from 'node:test';
import {Scene,Vector3} from '../dist/three.module.js';
import {createTerrain,ground,baseGround} from '../dist/terrain.js';
import {cities,gateways,cityPlan} from '../dist/skyline-plan.js';
import {routes} from '../dist/regional-roads.js';
import {roadContact} from '../dist/road-contact.js';
import {Flight,gearY} from '../dist/flight.js';
import {beginSweep,sweepJet,solidHit} from '../dist/solids.js';
import {stampCrater,resetTerrain} from '../dist/craters.js';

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

test('wheel contact follows the rendered city roads, including curved turnouts, and ends at the curb',()=>{
  for(const city of cities){
    const {x,z,y}=city;
    for(const {line} of cityPlan(city).roads.slice(0,2)){
      for(const [dx,dz] of line){
        const h=roadContact(x+dx,z+dz,ground(x+dx,z+dz));
        assert.ok(Math.abs(h-y-.18)<epsilon,city.name+' at '+[dx,dz]);
      }
    }
    assert.equal(roadContact(x+19,z+55,y),null);
  }
  for(const {name,line} of routes)for(const {x,z,deck} of line){
    assert.ok(roadContact(x,z,ground(x,z),deck)!==null,name+' at '+[x,z]);
  }
});

test('the airport bypass accepts a wheel from above and stays solid to belly, underside and camera probes',()=>{
  const x=2924,z=120,y=ground(x,z);
  const upper=roadContact(x,z,y,y+8);
  assert.ok(Math.abs(upper-y-7.57)<epsilon);
  assert.ok(Math.abs(roadContact(x,z,y,y+.2)-y-.15)<epsilon);
  const p=h=>new Vector3(x,upper+h,z);
  assert.ok(solidHit(p(2),p(-.2))<1);
  function sweep(gear,from,to){
    const f=new Flight({pos:p(from).toArray(),speed:75,throttle:0,gear},ground,()=>{});
    beginSweep(f);f.pos.copy(p(to));
    return sweepJet(f);
  }
  assert.equal(sweep(1,gearY+.06,gearY-.18),false);
  assert.ok(sweep(0,gearY+.06,.77));
  assert.ok(sweep(1,-5.6,-4.1));
});

test('a soft street landing rolls through the next block and brakes to a stop in each downtown',()=>{
  for(const [i,{x,y,z,name}] of cities.entries()){
    const hz=[30,120,240][i];
    const f=new Flight({pos:[x,y+.18+gearY+.2,z+250],speed:76,pitch:-1.4,gear:1,throttle:.2},ground,()=>{});
    for(let j=0;j<6*hz&&!f.failure;j++)f.step(1/hz,{brake:1,throttle:-1},false);
    assert.ok(f.grounded&&!f.failure,name+' '+f.failure);
    assert.equal(f.landingSurface,'road');
    assert.equal(f.surface,'road');
    assert.ok(f.pos.z<z+120&&f.pos.z>z);
    assert.equal(f.speed,0);
    assert.ok(Math.abs(f.pos.y-y-.18-gearY)<epsilon);
  }
});

test('a crater removes street support until the ground is restored',()=>{
  const {x,y,z}=cities[0];
  try{
    assert.ok(stampCrater(baseGround,{x,z,y},52,1,'bomb'));
    assert.equal(roadContact(x,z,ground(x,z),y+1),null);
  }finally{resetTerrain()}
  assert.ok(Math.abs(roadContact(x,z,y)-y-.18)<epsilon);
});
