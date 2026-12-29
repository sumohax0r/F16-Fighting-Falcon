import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3,Raycaster} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {nearRoute,accessRoads,routes} from '../dist/regional-roads.js';
import {hamletLayout} from '../dist/roadside.js';
import chapter from '../dist/ch04.js';
import {traceBuildings,damageScenery,resetScenery,settlementHit} from '../dist/settlements.js';

const scene=new Scene();
const point=(x,y,z)=>new Vector3(x,y,z);
const drop=(x,z)=>traceBuildings(point(x,500,z),point(x,0,z));
const names=['Alder foothills','Sable meadows','Sable landing','Summit orchards',
  'Larch hollow','Pass market','Solana uplands','Palm shore'];

before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=fetch}
});
afterEach(resetScenery);

const probe=new Raycaster(point(0,600,0),point(0,-1,0));
function surfaces(x,z,meshes){
  probe.ray.origin.set(x,600,z);
  return probe.intersectObjects(meshes,false);
}
test('each flared turnoff replaces the original shoulder and reaches both kerbs',()=>{
  for(const {style,name,curves} of hamletLayout()){
    const houses=scene.getObjectByName(name+' · houses');
    const highway=scene.getObjectByName(routes[style].name+' · highway');
    for(const {gates} of curves)for(const {p,side} of gates){
      for(const [u,d] of [[-3.8,9.06],[3.8,11.68],[-3.8,15.27],[3.8,19.94],[-3.8,20.05]]){
        const x=p.x-p.dz*side*d+p.dx*u,z=p.z+p.dx*side*d+p.dz*u;
        const hits=surfaces(x,z,[houses,highway]);
        assert.equal(hits.length,1,name+' aperture at '+[x,z]);
        assert.equal(hits[0].object,houses);
        assert.ok(hits[0].point.y>ground(x,z));
      }
    }
  }
});
test('Paper Cargo scout stays on the rendered fork at every damage speed',()=>{
  const meshes=['Sable Coast · highway','Sable River service road'].map(name=>scene.getObjectByName(name));
  for(const hits of [0,1,2]){
    const s={actors:[]},m={path:chapter.spec.route.map(p=>point(...p))};
    chapter.prepare(m,s);
    Object.assign(s,{phase:'ack',sent:0,hits});
    const scout=s.convoy[0].pos;
    scout.z=m.path[2].z;
    for(let i=1;i<=180;i++){
      chapter.tick({time:i/60},m,1/60,null,null,ground,s);
      if(i%9)continue;
      const road=surfaces(scout.x,scout.z,meshes);
      assert.equal(road.length,1,'fork at '+[scout.x,scout.z]);
      assert.ok(Math.abs(road[0].point.y-scout.y)<.1,'wheel contact at '+[scout.x,scout.z]);
    }
    assert.ok(m.done);
  }
});

test('every branch reaches a dry highway turnoff or a connecting local street',()=>{
  const connected=new Set();
  const proximity=([x,z],u,v)=>(x-u)**2+(z-v)**2;
  const gates=routes.map(()=>0);
  for(const path of accessRoads){
    for(const p of [path[0],path.at(-1)])for(const [i,{line,bridges}] of routes.entries()){
      const k=line.findIndex(({x,z})=>proximity(p,x,z)<21**2);
      if(k<0)continue;
      assert.ok(bridges.every(([a,b])=>line[k].s<line[a].s-180||line[k].s>line[b].s+180));
      if(i===0)assert.ok(line[k].s<4500||line[k].s>9400,'protect the levee and convoy');
      connected.add(path);gates[i]++;
    }
  }
  assert.ok(gates.every(n=>n>=3));
  for(let i=0;i<accessRoads.length;i++){
    const size=connected.size;
    for(const path of accessRoads)if(!connected.has(path)){
      const ends=[path[0],path.at(-1)];
      if([...connected].some(lane=>lane.some(([x,z])=>ends.some(p=>proximity(p,x,z)<5**2))))connected.add(path);
    }
    if(connected.size===size)break;
  }
  assert.equal(connected.size,accessRoads.length);
});

test('local streets follow the actual grade and leave both carriageways unobstructed',()=>{
  let total=0;
  for(const path of accessRoads)for(let i=1;i<path.length;i++){
    const [x,z]=path[i],[a,b]=path[i-1];
    const len=Math.hypot(x-a,z-b),dx=(x-a)/len,dz=(z-b)/len;
    assert.ok(len>6&&len<8.2);
    total+=len;
    assert.ok(Math.abs(ground(x,z)-ground(a,b))<.16*len,'steep grade at '+[x,z]);
    if(i>1){
      const [u,v]=path[i-2];
      assert.ok((a-u)*dx+(b-v)*dz>.9*Math.hypot(a-u,b-v),'sharp dogleg at '+[x,z]);
    }
    for(const w of [-3,0,3]){
      const u=x-dz*w,v=z+dx*w;
      assert.ok(ground(u,v)>3.5);
      assert.ok(nearRoute(u,v));
      assert.equal(drop(u,v),null,'building on lane at '+[u,v]);
    }
  }
  assert.ok(total>12000);
});

test('outlying homes keep live damage, collision, and replay even when far meshes are culled',()=>{
  let total=0;
  for(const name of names){
    const mesh=scene.getObjectByName(name+' · houses');
    const {position:p,surface:t}=mesh.geometry.attributes;
    let house,count=0;
    // The three consecutive siding panels start after the front wall.
    // The two opposite sill corners give the world centre without a
    // second layout generator or a registry of test coordinates.
    for(let i=4;i<t.count;i++){
      if(t.getZ(i)!==1||t.getZ(i-1)===1)continue;
      const x=(p.getX(i-4)+p.getX(i+2))*.5,z=(p.getZ(i-4)+p.getZ(i+2))*.5;
      assert.ok(nearRoute(x,z),'parcel should exclude forest and talus');
      const hit=drop(x,z);
      assert.ok(['house','shop'].includes(hit?.kind),name);
      if(hit.kind==='house')house=hit;
      count++;
    }
    assert.ok(count>30,name);
    total+=count;
    const {x,z}=house;
    const probe={pos:point(x,ground(x,z)+2,z),forward:point(0,0,-1),right:point(1,0,0)};
    assert.ok(settlementHit(probe));
    assert.equal(damageScenery(house,.5,1),1);
    assert.equal(drop(x,z),null);
    assert.equal(settlementHit(probe),false);
    resetScenery();
    assert.equal(drop(x,z)?.kind,'house');
    assert.ok(settlementHit(probe));
  }
  assert.ok(total>525);
});
