import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {passPilot} from './pass-pilot.js';

const quiet=()=>{};
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{
    await createTerrain(new Scene()).ready;
  }finally{globalThis.fetch=original}
});

test('story and training flights start above the terrain with working instruments',()=>{
  for(let id=12;id<=19;id++){
    const plan=missions[id];
    const route=structuredClone(plan.route);
    assert.equal(plan.steps.length,3,plan.name);
    assert.equal(plan.facts.length,3,plan.name);
    assert.ok(plan.route.every(p=>p.length===3&&p.every(Number.isFinite)),plan.name);
    const m=sortie(id,{difficulty:1}),f=new Flight(plan.start,ground,quiet);
    attach(f,m,{});
    for(let i=0;i<300;i++){
      f.step(1/60,undefined,true,plan.weather===2?1:0);
      tick(f,m,1/60,quiet,quiet,ground);
      assert.ok(!f.crashed&&!f.failure,plan.name+' '+(f.failure||'terrain'));
      assert.ok(Number.isFinite(m.target?.distanceTo(f.pos)),plan.name);
      assert.ok(m.text&&m.ratio>=0&&m.ratio<=1,plan.name);
    }
    assert.ok(m.transmission,plan.name);
    assert.ok(m.storyFlight.actors.every(a=>Number.isFinite(a.pos.distanceTo(f.pos))),plan.name);
    assert.deepEqual(missions[id].route,route);
  }
});

test('a launcher warning survives dispatch and yields to an immediate terrain alert',()=>{
  const ground=()=>0;
  const m=sortie(12,{difficulty:1}),f=new Flight(missions[12].start,ground,quiet);
  f.pos.copy(m.storyFlight.sites[0].pos).setY(900);f.sync();
  tick(f,m,.1,quiet,quiet,ground);
  assert.match(m.warning,/SCAN/);
  f.pos.y=35;f.sync();
  tick(f,m,.1,quiet,quiet,ground);
  assert.equal(m.warning,'PULL UP');
});

test('campaign checkpoints are copied and training flights never inherit campaign state',()=>{
  const storyFlags={mercy:true,ashore:44};
  const m=sortie(16,{storyFlags});
  assert.equal(m.storyFlight.groups,2);
  m.storyFlight.flags.ashore=66;
  assert.equal(storyFlags.ashore,44);
  for(const id of [17,18,19])assert.deepEqual(sortie(id,{storyFlags}).storyFlight.flags,{});
  for(let id=0;id<=11;id++)assert.equal(sortie(id,{}).storyFlight,undefined);
});

test('Switchback can be flown end to end from the visible bend cues with flight physics',()=>{
  const m=sortie(18,{difficulty:3}),f=new Flight(missions[18].start,ground,quiet);
  attach(f,m,{});
  tick(f,m,0,quiet,quiet,ground);
  let input;
  for(let frame=0;frame<300*60&&!f.failure&&!m.done;frame++){
    if(frame%6===0)input=passPilot(f,m);
    f.step(1/120,input);
    f.step(1/120,input);
    tick(f,m,1/60,quiet,quiet,ground);
  }
  assert.ok(m.done,f.failure||m.text);
  assert.equal(m.storyFlight.clean,true);
});
