import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GlassPasses} from '../server/glass-passes.mjs';
import {CityStrikes} from '../server/city-strikes.mjs';
import {Match} from '../server/simulation.mjs';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {applyGlassPass,resetCity} from '../dist/skyline.js';
import {Scene,PerspectiveCamera} from '../dist/three.module.js';
import {createTerrain} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';

const city=cities[0],lots=cityLots(city),tower=lots.reduce((a,b)=>a.h>b.h?a:b);
const approach=()=>({alive:true,speed:300,pos:[tower.x+tower.w/2+8,city.y+tower.h-10,tower.z]});

test('rejected jumps and stale flight packets cannot break windows',()=>{
  const room=new Match({mode:'coop',match:1,scenario:'low',separation:2000,
    players:[{id:'a',team:'blue'}]},()=>city.y);
  const pilot=room.actors.get('a'),{speed,pos}=approach();
  const state={speed,pos,seq:1,life:pilot.life,rot:[0,0,0,1],burner:1,gear:0,crashed:false};
  assert.equal(room.state('a',state),false);
  assert.equal(room.frame().worldDamage,undefined);
  pilot.pos=[...pos];
  room.step(.25);
  assert.equal(room.state('a',state),true);
  const before=room.frame().worldDamage;
  assert.equal(before.length,1);
  assert.equal(before[0].kind,'glass');
  assert.equal(before[0].time,.25);
  const next={...state,pos:[pos[0],pos[1]-40,pos[2]]};
  room.state('a',next);
  assert.deepEqual(room.frame().worldDamage,before);
  assert.equal(room.state('a',{...next,seq:2}),true);
  assert.equal(room.frame().worldDamage.length,2);
  assert.equal(before.length,1);
});

test('only new breaks enter a room log, including NPCs, with four patches per face',()=>{
  const records=[],actor=approach(),room=new GlassPasses(r=>records.push(r));
  for(const invalid of [{alive:false},{grounded:true},{speed:105},{pos:[0,200,0]},{pos:[tower.x,900,tower.z]}])
    assert.equal(room.pass({...actor,...invalid},0),0);
  for(let i=0;i<6;i++){
    assert.equal(room.pass(actor,i+.1234),i<4?1:0);
    assert.equal(room.pass({...actor,npc:true},i+.2),0);
    actor.npc=true;
    actor.pos[1]-=25;
  }
  assert.equal(records.length,4);
  assert.deepEqual(records.map(r=>r.hits[0][5]),[0,1,2,3]);
  const first=records[0];
  assert.equal(first.kind,'glass');
  assert.equal(first.time,.1234);
  assert.deepEqual(first.pos,approach().pos);
  assert.ok([first,first.pos,first.hits,first.hits[0]].every(Object.isFrozen));
  const fresh=new GlassPasses(r=>assert.deepEqual(r,first));
  assert.equal(fresh.pass(approach(),.1234),1);
});

test('a pass between towers omits a previously collapsed wall',()=>{
  const actor={speed:340,pos:[city.x,city.y+110,city.z-60]};
  const records=[],cityStrikes=new CityStrikes();
  const room=new GlassPasses(r=>records.push(r),cityStrikes.destroyed);
  const point=[tower.x,city.y+110,tower.z];
  assert.ok(cityStrikes.strike(point,point,1));
  assert.equal(room.pass(actor,2),1);
  assert.notEqual(records[0].hits[0][0],lots.indexOf(tower));
  assert.equal(new GlassPasses(()=>{}).pass(actor,2),2);
});

test('a reconnect restores identical walls and timed shard launches across city texture pages',async()=>{
  const records=[],room=new GlassPasses(r=>records.push(r));
  for(const [i,c] of cities.entries()){
    assert.equal(room.pass({speed:340,pos:[c.x,c.y+110,c.z-60]},i+1),2);
  }
  const scene=new Scene(),camera=new PerspectiveCamera(),original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  const mesh=scene.getObjectByName('Falling window glass');
  const data=scene.getObjectByName(city.name+' · skyline').material.uniforms.glassDamage.value.image.data;
  const draw=t=>terrain.update(camera,t,fronts[0],1);
  const origins=()=>mesh.geometry.attributes.origin.array.slice(0,24);
  for(const record of records){
    assert.equal(applyGlassPass(record),2);
    assert.equal(applyGlassPass(record),0);
    draw(record.time);
  }
  const glass=data.slice(),launches=origins();
  assert.deepEqual([...launches].filter((v,i)=>i%4===3),[1,1,2,2,3,3]);
  draw(9);
  assert.ok(!mesh.visible);
  assert.deepEqual(data,glass);
  resetCity();
  assert.ok(!data.some(Boolean));
  for(const record of JSON.parse(JSON.stringify(records)))assert.equal(applyGlassPass(record),2);
  draw(9);
  assert.ok(!mesh.visible);
  assert.deepEqual(data,glass);
  draw(.5);
  assert.ok(!data.some(Boolean));
  draw(3.1);
  assert.ok(mesh.visible);
  assert.deepEqual(origins(),launches);
  assert.deepEqual(data,glass);
  resetCity();
});
