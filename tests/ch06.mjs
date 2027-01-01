import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Flight,position,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import chapter from '../dist/ch06.js';
import {tickStoryFlight} from '../dist/story-flights.js';

function rescue(surface=ground,c01=false,play=()=>{}){
  const m={id:31,difficulty:1,path:chapter.spec.route.map(p=>position(...p)),shots:0,rockets:[]};
  const s=m.storyFlight={actors:[],flags:{c01}};
  const f=new Flight({...chapter.spec.start,skinSeed:9},surface,()=>{});
  attach(f,m,{tip:'missile',outer:'missile'});
  chapter.prepare(m,s);
  m.target=m.path[0];
  const tick=dt=>{
    m.action=m.ready;m.ready=false;m.warning='';m.aim=0;
    tickStoryFlight(f,m,dt,play,()=>{},surface);
  };
  return {f,m,s,tick};
}

test('cross-bearing search and rescue flown from spawn over Frost Crown',async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
  const {f,m,s,tick}=rescue();
  const dt=1/60,phases=[];
  while(!f.crashed&&!f.failure&&!m.done&&f.time<620){
    if(phases.at(-1)!==s.phase)phases.push(s.phase);
    const p=m.target;
    const err=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
    const roll=clamp(Math.atan2(Math.sin(err),Math.cos(err))*4,-1,1);
    const path=clamp((Math.max(p.y,4270)-f.pos.y)*.0008,-.14,.16);
    const pitch=clamp((path-f.elevation-.05*f.pitch)*4+.025*f.bank**2,-1,1);
    const throttle=f.speed<194?1:f.speed>206?-1:0;
    f.step(dt,{roll,pitch,throttle},true,.2);
    tick(dt);
    if(s.inbound)assert.ok(s.heli.pos.y>ground(s.heli.pos.x,s.heli.pos.z));
  }
  assert.ok(ground(s.ship.pos.x,s.ship.pos.z)<0);
  assert.ok(m.done,f.failure||m.text);
  assert.ok(f.time>300&&f.time<600);
  assert.equal(s.clean,true);
  assert.equal(s.flags.c06,true);
  assert.match(s.reward,/24 seconds in Chapter 10/);
  assert.equal(s.aboard,3);
  assert.equal(s.battle.kills,2);
  assert.ok(s.battle.launches);
  assert.deepEqual(phases,['listen','cross','pass','protect','relay']);
});

test('the second marker follows either arc without jumping near the original bearing',()=>{
  for(const side of [-1,1]){
    const {f,m,s,tick}=rescue(()=>2700);
    f.pos.set(33175,4600,-29000);tick(6);
    const initial=m.path[1].clone();
    f.pos.x-=500;tick(.1);
    assert.ok(m.target.equals(initial));
    f.pos.x=33175+side*5000;tick(.1);
    assert.equal(Math.sign(m.target.x-33175),side);
    assert.match(m.text,/Circle peak/);
    assert.equal(s.hold,0);
    f.pos.copy(m.target);tick(6);
    assert.equal(s.phase,'pass');
  }
});

test('steep bank and reciprocal bearings cannot resolve a crew before freeze',()=>{
  const {f,s,tick}=rescue(()=>2700);
  f.pos.set(33175,4600,-29000);
  f.bank=1;tick(8);
  assert.equal(s.hold,0);
  f.bank=0;tick(7);
  assert.equal(s.phase,'cross');
  f.pos.set(33175,4600,-46000);
  tick(10);
  assert.equal(s.hold,0);
  assert.equal(s.beacon.hidden,true);
  tick(336);
  assert.match(f.failure,/frozen/);
});

test('the beacon falls silent in ridge shadow and settles to a steady pulse with level wings',()=>{
  let ridge=true;
  const cues=[];
  const {f,m,tick}=rescue((x,z)=>ridge&&z>-35000&&z<-34000?5000:2700,false,name=>cues.push(name));
  f.pos.set(33175,4600,-29000);
  tick(4);
  assert.match(m.text,/Ridge shadow/);
  assert.deepEqual(cues,[]);
  ridge=false;f.bank=.6;
  tick(1);tick(1);
  assert.match(m.text,/Bank under/);
  assert.deepEqual(cues,['rescueBeacon']);
  f.bank=0;tick(1);tick(1);
  assert.match(m.text,/Receiving/);
  assert.deepEqual(cues,['rescueBeacon','rescueBeacon','rescueBeacon']);
});

function locate(c01){
  const run=rescue(x=>x>45000?0:2700,c01);
  const {f,s,tick}=run;
  f.pos.set(33175,4600,-29000);tick(7);
  f.pos.set(42300,4600,-37550);tick(7);
  assert.equal(s.beat,undefined);
  f.pos.set(33175,5600,-37550);tick(45);
  assert.equal(s.phase,'pass');
  f.pos.y=4300;tick(.05);
  assert.equal(s.beat,1);
  assert.match(run.m.transmission,/Fighters on the rescue bird/);
  return run;
}

test('Mercy support speeds the winch and surviving damage costs later help',()=>{
  for(const helped of [true,false]){
    const {f,s,m,tick}=locate(helped);
    s.battle.remaining=0;
    s.battle.jets.forEach(j=>j.hidden=true);
    s.battle.escortHits=1;
    f.pos.set(51100,3000,-34300);
    tick(1);
    assert.match(s.status,/Winch down in/);
    for(let i=1;i<26;i++)tick(1);
    assert.match(s.status,helped?/Next lift 3 s/:/Next lift 6 s/);
    for(let i=26;i<41;i++)tick(1);
    assert.equal(s.aboard,helped?3:2);
    assert.equal(s.beat,2);
    assert.match(m.transmission,/winch down/);
    assert.ok(!m.done);
    for(let i=0;i<15;i++)tick(1);
    assert.ok(m.done);
    assert.equal(s.clean,false);
    assert.equal(s.flags.c06,false);
    assert.match(s.reward,/repairs/);
  }
});

test('leaving Raider 2 unopposed puts a missile on the winch even if Raider 1 never fired',()=>{
  for(const helped of [true,false]){
    const {f,s,m,tick}=locate(helped);
    s.battle.jets[0].hidden=true;
    s.battle.remaining=1;
    for(let i=0;i<36*60&&!s.battle.escortHits;i++){
      f.time+=1/60;m.ready=false;tick(1/60);
      if(s.offset>0)assert.equal(s.beat,1);
      else assert.equal(s.beat,2);
    }
    assert.equal(s.battle.escortHits,1);
    assert.match(s.status,/Rescue Six 2\/3 · Aboard [012]\/3/);
    assert.ok(!f.failure);
  }
});

test('abandoning the rescue without firing loses the engagement',()=>{
  const {f,s,m,tick}=locate(false);
  for(let i=0;i<11000&&!f.failure;i++){
    f.time+=1/60;m.ready=false;tick(1/60);
  }
  assert.ok(s.battle.launches>0);
  assert.ok(f.failure);
  assert.ok(!m.done);
});
