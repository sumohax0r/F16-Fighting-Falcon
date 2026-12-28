import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {cities,cityPlan} from '../dist/skyline-plan.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';
import {traceBuildings,damageScenery,resetScenery} from '../dist/settlements.js';
import {registerImpact} from '../dist/practice.js';

// Count distinct occupied hectares too, so additional empty land around
// one road or several houses on top of each other cannot inflate growth.
for(const city of cities)test(city.name+' grows out from connected subdivisions into dispersed properties',()=>{
  const {roads,lots}=cityPlan(city);
  const originalLots=[899,773,813][city.style],hectares=[418,344,377][city.style];
  const used=new Set(lots.map(b=>Math.floor(b.x/100)*2048+Math.floor(b.z/100)));
  assert.ok(used.size>=hectares*2);
  assert.ok(lots.length>=originalLots*2&&lots.length<=originalLots*3);
  function density(key){
    const homes=lots.filter(b=>b.district===key);
    assert.ok(homes.length>75);
    const fronts=roads.filter(r=>r.district===key).reduce((s,r)=>s+r.length,0);
    return homes.length/fronts;
  }
  assert.ok(density('suburb')>3*density('rural'));
  const farms=lots.filter(l=>l.spur);
  assert.ok(farms.length>=50);
  for(const shed of farms){
    const house=lots[shed.farmId];
    assert.equal(house.district,'rural');
    assert.deepEqual(shed.entry,house.entry);
    const u=shed.spur[0]+city.x-house.x,v=shed.spur[1]+city.z-house.z;
    assert.ok(Math.abs(house.dx*u+house.dz*v)<1e-6);
    assert.ok(Math.hypot(u,v)>house.d/2+4);
    assert.ok(Math.hypot(shed.entry[0]-shed.spur[0],shed.entry[1]-shed.spur[1])>shed.streetWidth+4);
    assert.ok(Math.abs(house.dx*shed.dx+house.dz*shed.dz)<1e-6);
  }
  const parcels=new Map();
  for(const l of lots){
    const k=Math.floor(l.x/96)*65536+Math.floor(l.z/96);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
      for(const other of parcels.get(k+i*65536+j)||[]){
        if(!l.district&&!other.district)continue;
        assert.ok(Math.abs(l.x-other.x)>=((l.wx??l.w)+(other.wx??other.w))/2+5||
          Math.abs(l.z-other.z)>=((l.wz??l.d)+(other.wz??other.d))/2+5,'lot separation');
      }
    if(!parcels.has(k))parcels.set(k,[]);
    parcels.get(k).push(l);
  }
  const nodes=new Map();
  for(const {line,district} of roads){
    for(const [i,[x,z]] of line.entries()){
      const key=x+','+z;
      if(!nodes.has(key))nodes.set(key,[]);
      for(const n of [i-1,i+1])if(line[n]){
        const bearing=Math.atan2(line[n][1]-z,line[n][0]-x);
        for(const other of nodes.get(key))if(district||other.district)
          assert.ok(Math.cos(bearing-other.bearing)<.74,'acute fork at '+key);
        nodes.get(key).push({bearing,district});
      }
    }
  }
});

test('each address has a solid weapon target and both detail levels fall and rewind together',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(60,1,1,50000);
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=fetch}
  const seek=time=>terrain.update(camera,time,fronts[0],2);
  for(const city of cities){
    const {lots,roads}=cityPlan(city);
    for(const b of lots){
      const roof=traceBuildings(new Vector3(b.x,city.y+650,b.z),new Vector3(b.x,city.y,b.z));
      assert.ok(roof?.y>=city.y+b.h-.01,city.name+' roof '+b.x+','+b.z);
    }
    for(const road of roads.filter(r=>r.district))for(const [x,z] of road.line)
      assert.ok(Math.abs(ground(x+city.x,z+city.z)-city.y)<.02,'paving is on grade');
    const shed=lots.find(l=>l.spur),farmhouse=lots[shed.farmId];
    const hit=b=>traceBuildings(new Vector3(b.x,city.y+40,b.z),new Vector3(b.x,city.y,b.z));
    const original=hit(farmhouse);
    assert.equal(damageScenery(hit(shed),.5,1),1);
    assert.equal(hit(shed),null);
    assert.deepEqual(hit(farmhouse),original);
    resetScenery();
    assert.ok(hit(shed));
    for(const type of ['core','suburb','rural']){
      const lot=lots.find(l=>type==='core'?l.core:l.district===type);
      const top=new Vector3(lot.x,city.y+600,lot.z),base=top.clone().setY(city.y+.5);
      const roof=traceBuildings(top,base),tower=type==='core';
      camera.position.copy(roof).add(new Vector3(33,15,28));
      camera.lookAt(roof);camera.updateMatrixWorld();
      const time=5;
      const m={id:0};
      registerImpact({time},m,{pos:roof,kind:tower?'missile':'bomb',store:tower?'missile':'bomb',object:roof.kind},ground,()=>{});
      assert.equal(m.impacts.length,1);
      const shell=()=>scene.getObjectByName('Failing walls and roof');
      seek(5.3);
      assert.equal(traceBuildings(top,base),null);
      assert.ok(shell()?.geometry.index.count>24);
      const pos=()=>shell().geometry.attributes.position.array;
      const first=pos().slice();
      assert.ok(first.every(Number.isFinite));
      seek(5.76);
      assert.notDeepEqual(pos(),first);
      seek(15);assert.ok(!shell());
      seek(4.5);assert.ok(!shell());
      assert.ok(traceBuildings(top,base).distanceTo(roof)<.001);
      seek(5.3);assert.deepEqual(pos(),first);
      assert.equal(damageScenery(roof,.1,5.3),0);
      resetScenery();
      assert.ok(!shell());
      assert.ok(traceBuildings(top,base).distanceTo(roof)<.001);
    }
  }
});
