import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,RAD} from '../dist/flight.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {opposition} from '../dist/opposition.js';

const quiet=()=>{},sea=()=>0;
function setup(id,difficulty){
  const f=new Flight({...missions[id].start,skinSeed:42},sea,quiet);
  const m=sortie(id,{difficulty});
  const step=(seconds,ground=sea)=>{
    for(let i=0;i<Math.round(seconds*40);i++){
      f.time+=.025;
      f.pos.addScaledVector(f.forward,f.speed*.025);
      m.warning='';
      opposition(f,m,.025,quiet,quiet,ground);
    }
  };
  return {f,m,step};
}
test('Fjord Run gives a readable turn before launch, preserves the gate and never respawns a spent site',()=>{
  const {f,m,step}=setup(2,0);
  step(12);
  assert.equal(m.opposition.run,undefined);
  m.index=2;m.target=m.path[2];
  step(.2);
  assert.match(m.warning,/SAM SCAN/);
  assert.match(m.transmission,/14°/);
  f.heading-=15*RAD;
  step(.2);
  assert.equal(m.opposition.evaded,1);
  assert.equal(m.target,m.path[2]);
  assert.match(m.transmission,/signal 3/i);
  step(60);
  assert.equal(m.opposition.cursor,1);
  assert.equal(m.incoming,null);
});
test('Visual Contact has distinct scan, lock, live missile and damage, with finite warnings at each skill',()=>{
  for(const difficulty of [0,1,2,3]){
    const {f,m,step}=setup(3,difficulty);
    step(10.1);
    assert.ok(m.threat>.3&&m.threat<1);
    const {lead}=m.opposition.run;
    step(lead-1);
    assert.equal(m.threat,1);
    assert.ok(!m.incoming);
    step(1.1);
    assert.ok(m.incoming?.hostile);
    step(6);
    assert.equal(m.opposition.hits,1);
    assert.ok(f.damage>0);
    assert.equal(!!f.crashed,difficulty===3);
    assert.equal(m.opposition.queue.length,difficulty+1);
  }
});
test('A late bank and pull can still decoy a live missile',()=>{
  const {f,m,step}=setup(3,3);
  step(16.2);
  assert.ok(m.incoming);
  f.g=5;f.bank=1;
  for(let i=0;i<60;i++){
    f.heading+=.01;
    f.forward.set(Math.sin(f.heading),0,-Math.cos(f.heading));
    step(.05);
  }
  step(4);
  assert.equal(m.flares.length,1);
  assert.equal(f.damage,0);
  assert.equal(m.opposition.evaded,1);
});
test('Silent Shutter uses terrain masking and retains the photograph and both upload counters',()=>{
  const {m,step}=setup(6,2);
  m.index=4;m.phase=2;m.data=3;m.track=3;
  step(10.2);
  assert.ok(m.opposition.run);
  step(1,()=>1000);
  assert.equal(m.opposition.evaded,1);
  assert.equal(m.track,3);
  assert.equal(m.data,3);
  assert.equal(m.index,4);
});
test('Strike clocks stop during evasion, never change on retry, and autopilot clears active shots',()=>{
  for(const id of [9,10,11]){
    const {m,step}=setup(id,3);
    const limit=m.strike.plan.limit;
    step(16.2);
    assert.ok(m.incoming);
    assert.ok(m.strike.plan.limit>limit+6);
    assert.equal(sortie(id,{}).strike.plan.limit,limit);
    m.strike.optics=true;m.phase=1;
    step(30);
    assert.equal(m.incoming,null);
    assert.equal(m.opposition.hits,0);
    assert.equal(m.opposition.actors.length,0);
  }
});
test('Exempt flights and a grounded jet stay quiet',()=>{
  for(const id of [0,1,4,5,7,8,12]){
    const {m,step}=setup(id,3);
    step(30);
    assert.equal(m.opposition,undefined);
  }
  const {f,m,step}=setup(3,3);
  f.grounded=true;step(30);
  assert.equal(m.opposition,undefined);
});
test('Visual Contact gives back evasion time without freezing or jumping the drone',()=>{
  const {f,m}=setup(3,1);
  f.time=121;m.opposition={delay:8};
  tick(f,m,.05,quiet,quiet,sea);
  assert.ok(!f.failure);
  assert.ok(m.target.x<-36000);
  f.time=129;
  tick(f,m,.05,quiet,quiet,sea);
  assert.match(f.failure,/escaped|left the bay/);
});

test('Fjord Run stays flyable with real terrain and stick input on every difficulty',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {Scene}=await import('../dist/three.module.js');
  const {createTerrain,ground}=await import('../dist/terrain.js');
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
  const limit=x=>Math.max(-1,Math.min(1,x));
  for(let tier=0;tier<=3;tier++){
    const m=sortie(2,{difficulty:tier});
    const f=new Flight({...missions[2].start,skinSeed:42},ground,quiet);
    const dt=1/30;
    for(let i=0;i<7200&&!m.done&&!f.failure;i++){
      const p=m.target.clone().sub(f.pos);
      const run=m.opposition?.run;
      const target=run?run.course+(run.hint==='LEFT'?-1:1)*(run.degrees+20)*RAD:Math.atan2(p.x,-p.z);
      const error=target-f.heading,bearing=Math.atan2(Math.sin(error),Math.cos(error));
      const bank=limit(bearing*2)*1.22;
      const climb=1.6*p.y*f.speed/Math.max(1000,Math.hypot(p.x,p.z));
      const u={roll:limit((bank-f.bank)*1.6-.15*f.roll),yaw:limit(bearing*1.2),
        pitch:limit((climb-f.climb)*.018-.21*f.pitch+.035*f.bank*f.bank),
        throttle:limit((175-f.speed)*.18)};
      for(let n=0;n<4;n++)f.step(dt/4,u,false);
      tick(f,m,dt,quiet,quiet,ground);
      opposition(f,m,dt,quiet,quiet,ground);
    }
    assert.ok(m.done,'tier '+tier+', gate '+m.index+': '+(f.failure||m.text));
    assert.ok(m.opposition.evaded>=1);
    assert.equal(m.opposition.hits,0);
  }
});
