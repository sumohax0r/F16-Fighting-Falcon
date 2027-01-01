import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position,clamp,NM} from '../dist/flight.js';
import {crossingImpact} from '../dist/crossings.js';
import {attach} from '../dist/payload.js';
import {createTerrain,ground} from '../dist/terrain.js';
import chapter from '../dist/ch02.js';

const quiet=()=>{};
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
});

function start(){
  const s={actors:[]},m={id:27,index:0,difficulty:1,path:chapter.spec.route.map(p=>position(...p))};
  const notices=[];
  const f=new Flight(chapter.spec.start,ground,quiet);
  attach(f,m,{});
  chapter.prepare(m,s);
  function step(action,dt=1/60){
    m.warning='';m.action=action;
    chapter.tick(f,m,dt,quiet,text=>notices.push(text),ground,s);
  }
  step(false,0);
  return {f,m,s,step,notices};
}

function fly(shore=620,sea=190){
  const {f,m,s,step}=start();
  const beats=new Set();
  let input;
  for(let i=0;i<420*60&&!f.failure&&!m.done;i++){
    if(i%6===0){
      const p=m.target;
      const err=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
      const bank=clamp(Math.atan2(Math.sin(err),Math.cos(err))*2.4,-1,1);
      const alt=[680,1210,shore,sea][m.index];
      const path=clamp((alt-f.alt)*.001,-.12,.14);
      const pitch=(path-f.elevation-.05*f.pitch)+.007*f.bank*f.bank;
      input={roll:bank/1.19,pitch:clamp(pitch*4,-1,1),throttle:f.ias<276?1:f.ias>284?-1:0};
    }
    f.step(1/120,input);f.step(1/120,input);
    assert.equal(crossingImpact(f,1/60),null);
    step(m.ready);
    beats.add(s.beat);
  }
  return {f,m,s,beats};
}

test('a low sweep across Cedar Range clears the shore missile and hands over three tapes',()=>{
  const {f,m,s,beats}=fly();
  assert.ok(m.done,f.failure||m.text);
  assert.deepEqual([...beats],[0,1,2]);
  assert.ok(m.hostileSerial<0);
  assert.equal(m.index,3);
  assert.equal(f.damage,0);
  assert.ok(s.clean);
  assert.match(s.reward,/Port Alder battery/);
  assert.match(m.text,/received all three/);
  assert.ok(s.link>=8&&f.pos.distanceTo(m.target)>NM);
  assert.ok(f.time>230&&f.time<280,`relay completed at ${f.time}s`);
  assert.ok(s.boat.pos.z<chapter.spec.route[3][2]);
  for(let z=1100;z<=2500;z+=20)assert.ok(ground(s.boat.pos.x,z)<0);
});

test('a broken relay needs eight fresh seconds and a live volley blocks even a close pass',()=>{
  const {f,m,s,step,notices}=start();
  m.index=3;
  const p=m.path[3];
  f.pos.set(p.x,180,p.z-6500);
  f.forward.subVectors(p,f.pos).normalize();
  step(false,4);
  assert.equal(m.aim,.5);
  f.forward.negate();
  step(false,.1);
  assert.equal(m.aim,0);
  assert.match(notices.at(-1),/Restart 8 s or pass within 1 NM/);
  f.forward.negate();
  step(false,7.9);
  assert.ok(!m.done);
  f.pos.z=p.z-1200;
  m.batteryState={volley:{},tracers:[]};
  step(false,0);
  assert.ok(!m.done);
  assert.match(m.text,/Evade fire/);
  m.batteryState.volley=null;
  f.forward.negate();
  step(false,.1);
  assert.ok(m.done);
});

test('flying above the shore radar floor costs the early fix but allows a damaged return',()=>{
  const {f,m,s}=fly(880);
  assert.ok(m.done,f.failure||m.text);
  assert.ok(f.damage>0);
  assert.equal(s.clean,false);
  assert.match(s.reward,/Jet damage.*3\.3 NM/);
});

test('scan corrections get a full second and an eight-second link completes at every frame rate',()=>{
  for(const hz of [30,60,120]){
    const {f,m,s,step,notices}=start();
    f.pos.set(m.target.x,620,m.target.z-2*NM);
    f.forward.subVectors(m.target,f.pos).normalize();
    f.bank=.8;
    step(true);
    assert.match(notices.at(-1),/Bank under 25°/);
    assert.match(s.status,/Full signal/);
    f.bank=0;
    step(true);
    f.bank=.8;
    for(let i=0;i<hz;i++)step(false,1/hz);
    assert.match(s.status,/Signal fading/);
    f.bank=0;
    step(false,1/hz);
    assert.ok(s.scanning);
    assert.equal(s.drops,0);
    m.index=3;s.scanning=false;
    const p=m.path[3];
    f.pos.set(p.x,180,p.z-6500);
    f.forward.subVectors(p,f.pos).normalize();
    for(let i=1;i<8*hz;i++)step(false,1/hz);
    assert.ok(!m.done);
    step(false,1/hz);
    assert.ok(m.done);
  }
});

test('ignoring the island battery on the sea crossing loses the aircraft',()=>{
  const {f,m}=fly(620,990);
  assert.equal(m.index,3);
  assert.match(f.failure,/Missile hit/);
  assert.ok(!m.done);
});

test('the sensor needs a steady approach and permits a fresh sweep after losing sight',()=>{
  const {f,m,s,step}=start();
  const p=m.target;
  f.pos.set(p.x,1100,p.z-2*NM);
  f.forward.subVectors(p,f.pos).normalize();
  step(true);
  assert.ok(!s.scanning);
  f.pos.y=620;
  step(true);
  assert.equal(m.sensor,p);
  assert.ok(s.scanning);
  for(let i=0;i<180;i++)step(true);
  assert.equal(m.aim,0);
  f.bank=.8;
  for(let i=0;i<75;i++)step(false);
  assert.ok(!s.scanning);
  assert.equal(s.drops,1);
  assert.match(s.status,/No early fix/);
  f.bank=0;
  step(true);
  assert.ok(s.scanning);
  for(let i=0;i<160&&m.index===0;i++){
    f.pos.z+=15;
    step(false,.1);
  }
  assert.equal(m.index,1);
  assert.equal(s.beat,1);
});

test('abandoning the receiver loses contact',()=>{
  const {f,m,step}=start();
  f.pos.z=m.target.z-16*NM;
  step(false);
  assert.match(f.failure,/receiver range/);
});
