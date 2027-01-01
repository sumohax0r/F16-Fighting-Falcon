import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import chapter from '../dist/ch03.js';

const noop=()=>{},dt=1/60;
function sortie(c02=false,difficulty=1){
  const m={id:28,difficulty,rockets:[],shots:0,path:chapter.spec.route.map(p=>position(...p))};
  const s=m.storyFlight={actors:[],flags:{c02}};
  const f=new Flight(chapter.spec.start,ground,noop);
  attach(f,m);chapter.prepare(m,s);
  function step(input,fire=true){
    m.action=fire&&m.ready;
    f.step(dt,input);
    chapter.tick(f,m,dt,noop,noop,ground,s);
  }
  return {f,m,s,step};
}

function steer(f,m,s){
  const aim=m.target;
  const bearing=Math.atan2(aim.x-f.pos.x,f.pos.z-aim.z)-f.heading;
  const err=Math.atan2(Math.sin(bearing),Math.cos(bearing));
  const roll=m.incoming?-1:clamp(2*err,-1,1);
  const path=clamp(((s.battery.dead?450:800)-f.alt)/1200,-.1,.1);
  return {roll,pitch:clamp(4*(path-f.elevation)+.02*f.bank*f.bank,-1,1),
    throttle:f.ias>(s.battery.dead?260:365)?-1:1,brake:s.battery.dead&&f.ias>290};
}

before(async()=>{
  const old=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=old}
});

test('Port Alder water lane and assisted attack from spawn',()=>{
  const {f,m,s,step}=sortie();
  for(let z=-34600;z<=-28600;z+=10)
    for(const x of [s.boat.pos.x,s.cutter.pos.x])assert.ok(ground(x,z)<=0);
  for(let i=0;i<60*450&&!m.done&&!f.failure;i++){
    step(steer(f,m,s));
  }
  assert.ok(m.done,f.failure||m.text);
  assert.ok(s.clean);
  assert.match(s.reward,/12 seconds at Sable River/);
  assert.equal(s.beat,2);
  assert.ok(f.time>=220&&f.time<300,'a clean handoff saves the final wait');
  assert.ok(s.buoys.every(b=>b.cleared));
  assert.ok(s.boat.pos.z>s.buoys[2].pos.z);
  assert.equal(m.shots,4);
  assert.equal(m.loadout.missiles,2);
  assert.ok(m.hostileSerial<0);
  assert.equal(s.intercepts,0);
});

test('Listening Posts carries an immediate firing fix',()=>{
  const early=sortie(true),late=sortie();
  for(const run of [early,late])run.step({});
  assert.equal(early.m.index,1);
  assert.equal(late.m.index,0);
  assert.equal(early.s.battery.actor.hidden,false);
  assert.equal(late.s.battery.actor.hidden,true);
  assert.match(late.s.status,/3\.3 NM/);
  assert.doesNotMatch(early.s.status,/3\.3 NM/);
});

test('the cutter only has two interceptors and cannot win alone',()=>{
  for(let d=0;d<4;d++){
    const {f,m,s,step}=sortie(false,d);
    while(!f.failure&&f.time<200)step({roll:-.85,pitch:clamp((.01-f.elevation)*4,-1,1)},false);
    assert.equal(s.beat,1);
    assert.equal(s.intercepts,0);
    assert.equal(s.hull,0);
    assert.match(f.failure,/Shore fire/);
    assert.ok(!m.done);
  }
});

test('a missed buoy costs hull but the next two can still be cleared',()=>{
  const {f,m,s,step}=sortie();
  while(!f.failure&&!m.done&&f.time<400)step(steer(f,m,s),!s.battery.dead||s.leg>0);
  assert.ok(m.done,f.failure||m.text);
  assert.equal(s.hull,2);
  assert.equal(s.clean,false);
  assert.match(s.reward,/Mine 1.*repairs/);
});

test('leaving the pilot after the first sonar strike loses the lane',()=>{
  const {f,m,s,step}=sortie();
  while(!f.failure&&!m.done&&f.time<200)
    step(s.buoys[0].cleared?{level:true}:steer(f,m,s));
  assert.match(f.failure,/pilot lost/);
  assert.ok(!m.done);
});

test('aft sonar gives a single grace window, then only leading recovers sight',()=>{
  const {f,m,s}=sortie();
  s.battery.dead=true;s.contact=.6;
  const cues=[];
  function pass(offset){
    f.pos.set(s.boat.pos.x,f.alt=450,s.boat.pos.z+offset);
    f.time+=dt;
    chapter.tick(f,m,dt,cue=>cues.push(cue),noop,ground,s);
  }
  pass(800);
  assert.ok(s.linked);
  const aft=s.contact;
  for(let i=0;i<470;i++)pass(800);
  assert.equal(s.contact,aft);
  for(let i=0;i<120;i++)pass(800);
  assert.ok(s.contact<aft);
  assert.match(s.status,/Sight \d+% · \d+ s/);
  for(let i=0;i<120;i++)pass(-800);
  assert.ok(s.contact>aft);
  assert.equal(cues.filter(c=>c==='gate').length,1);
});

for(const delta of [dt,.2])test('steady lead extends only the next sonar fix at dt '+delta,()=>{
  const {f,m,s}=sortie();
  s.battery.dead=true;
  const cues=[];
  function pass(seconds,ahead){
    for(let i=0;i<Math.round(seconds/delta);i++){
      f.pos.set(s.boat.pos.x,f.alt=450,s.boat.pos.z+(ahead?-800:800));
      f.time+=delta;
      chapter.tick(f,m,delta,noop,msg=>cues.push(msg),ground,s);
    }
  }
  pass(delta,true);
  assert.equal(s.graceUntil,f.time+8);
  pass(5,true);
  assert.ok(!s.bonus,'No bonus over an armed buoy');
  s.buoys[0].cleared=true;
  pass(3,true);pass(delta,false);pass(3,true);
  assert.ok(!s.bonus,'Leaving the lead interrupts the hold');
  assert.match(m.text,/Hold lead 1 s/);
  pass(1,true);pass(1,false);pass(5,true);
  assert.equal(cues.filter(c=>c.startsWith('Steady lead')).length,1);
  assert.match(s.status,/to next fix/);
  s.boat.pos.z=s.buoys[0].pos.z+.1;
  pass(delta,false);pass(delta,false);
  assert.equal(s.leg,1);
  assert.equal(s.graceUntil,f.time+12);
  assert.match(m.text,/Sight held 12 s/);
  const sight=s.contact;
  pass(10,false);
  assert.equal(s.contact,sight);
  pass(3,false);
  assert.ok(s.contact<sight);
  s.buoys[1].cleared=true;
  s.boat.pos.z=s.buoys[1].pos.z+.1;
  pass(delta,false);pass(delta,false);
  assert.equal(s.leg,2);
  assert.equal(s.graceUntil,f.time+8);
  assert.match(s.status,/to mine/);
});

test('imminent mine shows the deadline without masking the sight warning',()=>{
  const {f,m,s}=sortie();
  s.battery.dead=true;
  s.boat.pos.z=s.buoys[0].pos.z+240;
  chapter.tick(f,m,dt,noop,noop,ground,s);
  assert.match(m.warning,/MINE 1 · 10 S TO IMPACT/);
  s.contact=.3;
  chapter.tick(f,m,dt,noop,noop,ground,s);
  assert.match(m.warning,/LOSING SIGHT/);
});

test('a final round already underway still counts as shore fire',()=>{
  const {f,m,s}=sortie();
  s.battery.dead=true;s.hull=1;
  s.shell.hidden=false;s.shell.pos.copy(s.boat.pos);
  chapter.tick(f,m,dt,noop,noop,ground,s);
  assert.match(f.failure,/Shore fire.*third launch/);
});

test('handoff requires a new pass, all mines cleared and a present cutter',()=>{
  const {f,m,s,step}=sortie();
  while(!f.failure&&!m.done&&!s.buoys[2].cleared&&f.time<300)step(steer(f,m,s));
  assert.ok(s.buoys[2].cleared);
  assert.ok(!m.done);
  function pass(offset){
    f.pos.set(s.boat.pos.x,f.alt=450,s.boat.pos.z+offset);
    f.time+=dt;
    chapter.tick(f,m,dt,noop,noop,ground,s);
  }
  s.cutter.hidden=true;
  pass(800);pass(-800);
  assert.ok(!m.done);
  s.cutter.hidden=false;
  pass(-800);
  assert.ok(!m.done);
  s.buoys[0].cleared=false;
  pass(800);pass(-800);
  assert.ok(!m.done);
  s.buoys[0].cleared=true;
  pass(800);pass(-800);
  assert.ok(m.done&&s.clean);
});

test('a rocket still flying at the crossing cannot hit the next buoy',()=>{
  const {f,m,s,step}=sortie();
  while(!f.failure&&f.time<200&&(!s.linked||!m.rockets.length))
    step(steer(f,m,s));
  assert.ok(s.linked&&m.rockets.length);
  s.boat.pos.z=s.buoys[0].pos.z+.1;
  step(steer(f,m,s));
  assert.equal(m.rockets.length,0);
  assert.equal(s.leg,1);
  assert.equal(s.hull,2);
  assert.ok(!s.buoys[1].cleared);
});
