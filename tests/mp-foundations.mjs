import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MatchDamage} from '../server/match-damage.mjs';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {craterOffset,setMatchCraters,resetTerrain} from '../dist/craters.js';
import {foundationSupport} from '../dist/foundation.js';
import {createTerrain} from '../dist/terrain.js';
import {matchWorld} from '../dist/match-world.js';
import {resetScenery,traceBuildings} from '../dist/ruins.js';
import {Scene,Vector3} from '../dist/three.module.js';

const district=2,city=cities[district],lots=cityLots(city);
const id=lots.findIndex(l=>l.farmId===2035);
const {x,z,w,d,dx,dz}=lots[id],slab={x,z,w:w/2,d:d/2,dx,dz};
const approach=distance=>[x+(d/2+distance)*dz,city.y,z-(d/2+distance)*dx];
const down=room=>room.city.destroyed[district].has(id);
const roof=[x,city.y+30,z],floor=[x,city.y,z];
const rows=record=>(record.lots??[]).filter(([n,i])=>n===district&&i===id);

test('a furrow outside blast range removes the Solana shed from subsequent missile sweeps',()=>{
  const room=new MatchDamage(),pos=approach(40.1);
  const speed=Math.hypot(260,2),forward=[-dz*260/speed,-2/speed,dx*260/speed];
  room.crash({pos,speed:300},forward,()=>city.y,3);
  const [hit]=room.records;
  assert.equal(hit.radius,40);
  assert.ok(down(room));
  assert.equal(rows(hit).length,1);
  assert.equal(room.obstacle(roof,floor,4,.1,'missile'),null);
  assert.equal(room.records.length,1);
  // Another match keeps the same surveyed lot and an intact roof.
  assert.ok(new MatchDamage().obstacle(roof,floor,4,.1,'missile'));
});

test('overlapping cuts agree with the client on every footing sample and report the collapse once',async t=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
  setMatchCraters(true);
  t.after(()=>{resetScenery();resetTerrain()});
  const room=new MatchDamage(),pos=approach(42.1),velocity=[-dz*300,-2.31,dx*300];
  const live=matchWorld(),a=new Vector3(...roof),b=new Vector3(...floor);
  assert.ok(traceBuildings(a,b));
  for(const time of [3,4,5]){
    room.blast('aircraft',pos,time,'ground',40,velocity);
    const hit=room.records.at(-1);
    live({},{time,worldDamage:room.records},0);
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      const u=.4*i*slab.w,v=.4*j*slab.d,a=x+dx*u-dz*v,b=z+dz*u+dx*v;
      assert.equal(room.city.soil.offset(a,b),craterOffset(a,b));
    }
    assert.equal(!!foundationSupport(slab,craterOffset)?.failed,time>=4);
    assert.equal(traceBuildings(a,b)===null,time>=4);
    assert.equal(down(room),time>=4);
    assert.equal(rows(hit).length,time===4?1:0);
  }
  assert.equal(room.obstacle(roof,floor,6,.1,'missile'),null);
});

test('remote strikes, air bursts and deck impacts do not create a city heightfield',()=>{
  const room=new MatchDamage();
  room.blast('bomb',[1500,35,-2700],1,'ground');
  for(const surface of ['air','deck','ship'])room.blast('missile',approach(41),2,surface);
  assert.equal(room.city.soil,undefined);
  assert.ok(!down(room));
});
