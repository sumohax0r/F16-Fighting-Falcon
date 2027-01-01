import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,position,clamp,RAD} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import channel from '../dist/ch12.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}
  finally{globalThis.fetch=original}
});

const noop=()=>{};
function start(c09=false,play=noop,toast=noop){
  const s={actors:[],flags:{c09}};
  const m={id:37,difficulty:1,path:channel.spec.route.map(p=>position(...p)),storyFlight:s};
  const f=new Flight(channel.spec.start,ground,noop);
  attach(f,m);
  channel.prepare(m,s);
  function step(dt=1/60){
    channel.tick(f,m,dt,play,toast,ground,s);
    m.action=false;
  }
  step(0);
  return {f,m,s,step};
}

test('bank cutoff changes the display immediately but short dropouts stay quiet',()=>{
  const sounds=[];
  const {m,f,s,step}=start(false,id=>sounds.push(id));
  for(const b of s.batteries)b.active=false;
  f.pos.copy(m.target).setY(4400);
  m.action=true;
  for(const deg of [64,65,66,65,66]){
    f.bank=deg*RAD;
    const before=s.copy;
    step(.2);
    assert.equal(s.copy===before,deg>65);
    assert.equal(s.status.includes('paused'),deg>65);
    assert.ok(s.status.includes(deg+'°/65°'));
  }
  assert.deepEqual(sounds,[]);
  step(.3);step(.6);
  f.bank=55*RAD;step(.5);
  assert.deepEqual(sounds,['select','gate']);
});

test('a broken scan gives time for a single East Ice receipt at every difficulty',()=>{
  for(const difficulty of [0,1,2,3])for(const cleared of [false,true]){
    const messages=[];
    const {m,f,s,step}=start(cleared,noop,line=>messages.push(line));
    m.index=1;m.difficulty=difficulty;
    f.pos.copy(m.path[1]).setY(4900);
    f.heading=55*RAD;
    m.action=true;
    step(.1);
    assert.ok(m.warning);
    s.copy=.75;
    f.heading=90*RAD;
    f.time+=.1;step(.1);
    assert.match(s.status,/5×/);
    for(let i=0;i<40;i++){f.time+=.1;step(.1)}
    assert.ok(m.done&&s.clean);
    assert.equal(messages.filter(line=>line.startsWith('East Ice received')).length,1);
  }
});

test('the last inbound round can still destroy the jet after both receipts',()=>{
  const {m,f,s,step}=start();
  m.index=1;m.difficulty=3;
  f.pos.copy(m.path[1]).setY(4900);
  f.speed=0;
  f.heading=90*RAD;
  m.action=true;
  step(.1);
  assert.match(m.warning,/CHANGE HEADING/);
  assert.equal(s.batteries.filter(b=>b.actor.label).length,1);
  s.copy=.99;
  f.bank=66*RAD;
  f.time+=4;step(4);
  assert.ok(m.incoming);
  assert.equal(s.copy,.99);
  assert.match(m.text,/Bank and pull · Progress saved/);
  assert.doesNotMatch(m.text,/Ease bank/);
  f.bank=0;
  f.time+=1;step(1);
  assert.equal(m.ratio,1);
  assert.ok(!m.done&&m.incoming);
  assert.match(s.status,/West Ice ✓ · East Ice ✓/);
  assert.match(m.text,/Both copies safe · Bank and pull/);
  f.time+=m.incoming.duration;step(7);
  assert.ok(f.failure&&!m.done&&!s.clean);
  assert.match(f.failure,/Keep evading after 100%/);
});

test('both links show the remaining orbit time and credit only the accelerated part of East Ice',()=>{
  for(const cleared of [false,true]){
    const messages=[];
    const {f,m,s,step}=start(cleared,noop,line=>messages.push(line));
    for(const site of s.batteries)site.active=false;
    const seconds=cleared?58:75;
    f.pos.copy(m.target).setY(4400);
    m.action=true;step(10);
    assert.match(m.text,new RegExp((seconds-10)+' s left'));
    assert.equal(messages.some(message=>message.includes('17 s saved')),cleared);
    step(seconds);
    assert.equal(m.aim,0);
    f.pos.copy(m.target).setY(4400);
    m.action=true;
    f.heading=90*RAD;
    step(seconds*.75);
    step(1);
    assert.match(m.text,/5×/);
    step(seconds);
    assert.ok(m.done&&s.clean);
    assert.match(s.reward,new RegExp('saved '+Math.round(seconds*.2)+' s'));
    assert.match(s.reward,/30 extra seconds/);
  }
});

test('fly both broadcasts from spawn over the shipped Glacier Pass terrain',t=>{
  const {f,m,s,step}=start();
  const beats=new Set();
  let controls,scans=0;
  for(let frame=0;frame<60*600&&!f.failure&&!m.done;frame++){
    if(frame%6===0){
      const dx=m.target.x-f.pos.x,dz=m.target.z-f.pos.z;
      const range=Math.hypot(dx,dz);
      const delta=Math.atan2(dx,-dz)-f.heading;
      const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
      const bank=m.warning?(f.bank<-.15?-1.15:1.15):range<3000?57*RAD:clamp(turn*1.6,-1.17,1.17);
      const climb=clamp((4400-f.alt)*.001,-.1,.16);
      controls={roll:bank/1.19,pitch:clamp((climb-f.elevation)*4+.035*f.bank*f.bank,-1,1),
        throttle:f.ias<280?1:f.ias>290?-1:0};
      m.action=m.ready;
      if(m.warning)scans++;
    }
    f.step(1/120,controls);f.step(1/120,controls);
    step();
    if(s.beat)beats.add(s.beat);
  }
  t.diagnostic('Flight '+f.time+' s, damage '+f.damage+', launches '+(m.hostileSerial||0));
  assert.ok(!f.failure,f.failure);
  assert.ok(m.done);
  assert.ok(scans);
  assert.equal(s.clean,true);
  assert.equal(m.ratio,1);
  assert.deepEqual([...beats],[1,2]);
});

test('straight flight into the pass draws live missiles and loses the aircraft',()=>{
  const {f,m,step}=start();
  for(let frame=0;frame<60*300&&!f.failure;frame++){
    const controls={pitch:clamp(((4400-f.alt)*.0001-f.elevation)*4,-1,1)};
    f.step(1/120,controls);f.step(1/120,controls);
    step();
  }
  assert.ok(m.hostileSerial<0);
  assert.ok(f.failure);
  assert.ok(f.damage>0);
  assert.ok(!m.done);
});

test('each receiver needs Send, interruptions preserve data and Cut the Wire reduces exposure',()=>{
  for(const cleared of [false,true]){
    const {f,m,s,step}=start(cleared);
    for(const site of s.batteries)site.active=false;
    f.pos.copy(m.target).setY(3800);
    m.action=true;step();
    assert.ok(!s.sending);
    f.pos.y=4300;step();
    assert.ok(m.ready&&!s.sending);
    m.action=true;step(29);
    const saved=s.copy;
    assert.equal(saved,cleared?.5:29/75);
    f.bank=67*RAD;step(2);
    assert.equal(s.copy,saved);
    f.bank=0;f.pos.z+=6500;step(2);
    assert.equal(s.copy,saved);
    f.pos.z-=6500;step(46);
    assert.equal(m.index,1);
    f.pos.copy(m.target).setY(4300);
    step(80);
    assert.equal(m.ratio,.5);
    assert.ok(!m.done);
    f.damage=.35;
    m.action=true;step(75);
    assert.ok(m.done&&!s.clean);
    assert.match(s.reward,/Break away on launch/);
    assert.doesNotMatch(s.reward,/eastbound run saved/);
  }
});
