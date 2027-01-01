import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,position,clamp,NM} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import flight from '../dist/ch08.js';
import {tickStoryFlight} from '../dist/story-flights.js';
import {passPilot} from './pass-pilot.js';
import assert from 'node:assert/strict';
import test from 'node:test';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
function fly(mode){
  const quiet=()=>{},s={actors:[],flags:{}},m={id:33,difficulty:1,rockets:[],shots:0,aim:0,storyFlight:s};
  const f=new Flight({...flight.spec.start,skinSeed:22},ground,quiet);
  attach(f,m,{});
  flight.prepare(m,s);
  m.target=position(...flight.spec.route[0]);
  const dt=1/60,beats=new Set(),messages=[];
  let margin;
  for(let i=0;i<400*60&&!m.done&&!f.crashed&&!f.failure;i++){
    const p=m.target.clone();
    let goal=284;
    if(s.phase==='cape'){
      p.y=1060;
      goal=320;
      if(p.distanceTo(f.pos)>3000)p.lerp(f.pos,1-3000/p.distanceTo(f.pos));
    }
    if(s.phase==='lead'){
      const gap=f.pos.distanceTo(s.kite.pos);
      goal=clamp(218+(1600-gap)*.04,183,270);
      if(mode==='wide'&&s.station>1900)goal=262;
      if(mode==='high'&&s.station>1900)p.y=680;
    }
    const input=passPilot(f,{lead:p,bend:goal});
    input.brake=f.ias>goal+20;
    if(m.incoming&&m.shots){input.roll=.92;input.pitch=.18;}
    m.action=m.ready&&(mode!=='ignore'||s.phase==='break');
    // Put Kite just outside the launch ring when Falcon first acquires
    // lock, leaving less time than the real missile needs to reach the SAM.
    if(mode==='late'&&s.phase==='cape'&&m.action&&!s.delayed){
      s.station=s.launchStation-300;s.delayed=true;m.action=false;
    }
    if(m.action&&s.phase==='cape')margin=s.status;
    f.step(dt,input,true,1);
    m.warning='';m.ready=false;m.button='';m.aim=0;
    flight.tick(f,m,dt,quiet,text=>messages.push(text),ground,s);
    if(s.round&&!s.round.missile.hidden){
      assert.match(m.warning,/MISSILE ON KITE/);
      assert.equal(s.phase,'cape');
    }
    if(s.beat)beats.add(s.beat);
    assert.ok(s.kite.pos.y>ground(s.kite.pos.x,s.kite.pos.z)+70);
  }
  return {f,s,m,beats,messages,margin};
}

test('One Engine · fly the storm, evade both missiles and guide Kite onto 36',()=>{
  const {f,s,m,beats,margin,messages}=fly();
  assert.match(margin,/s spare/);
  assert.ok(m.done,f.failure);
  assert.ok(s.clean);
  assert.match(s.reward,/far fighter.*Chapter 13/);
  assert.equal(messages.filter(text=>text.startsWith('Guidance complete')).length,1);
  assert.deepEqual([...beats],[1,2]);
  assert.ok(s.site.dead&&s.site.actor.hidden);
  assert.equal(s.battle.kills,1);
  assert.ok(m.hostileSerial<=-2);
  assert.equal(f.damage,0);
  assert.ok(f.time>=300&&f.time<400);
  assert.ok(f.fuel>0);
  assert.ok(Math.abs(f.pos.x-2000)<415&&f.pos.z<=1600&&f.pos.z>1150);
});

test('One Engine · a wide lead saves the pilot but costs later cover',()=>{
  const {f,s,m,messages}=fly('wide');
  assert.ok(m.done,f.failure);
  assert.equal(s.clean,false);
  assert.match(s.reward,/depot/);
  assert.match(s.reward,/1\.5 NM/);
  assert.equal(messages.filter(text=>text.includes('too wide')).length,1);
});

test('One Engine · destroying the launcher after it fires never clears the inbound warning',()=>{
  const {f,s,beats,messages,margin}=fly('late');
  assert.match(margin,/Impact late/);
  assert.ok(s.site.dead);
  assert.match(f.failure,/shot down.*already in flight.*2 NM/);
  assert.ok(!beats.has(2));
  assert.ok(!messages.some(text=>text.startsWith('Follow the cue')));
});

test('One Engine · an unopposed launcher shoots Kite down',()=>{
  const {f,s}=fly('ignore');
  assert.match(f.failure,/shot down/);
  assert.equal(s.round.rockets[0].result,'hit');
  assert.ok(s.kite.hidden&&!s.site.dead);
});

test('One Engine · a high crossing cannot clear the approach',()=>{
  const {f,m}=fly('high');
  assert.match(f.failure,/Too high.*350–1,000 ft/);
  assert.ok(!m.done);
});

// Freeze distance credit for a frame so each cue can be checked at its
// boundary, including the last metre on the approach.
function approach({remaining=1800,tracked=16000,finalTrack=8500,hits=0,alt=180,ias=220}={}){
  const quiet=()=>{},s={actors:[],flags:{}},m={id:33,storyFlight:s};
  const f={pos:position(2000,alt,1600+remaining),alt,heading:0,bank:0,ias,speed:113};
  const d=2700*Math.PI/2+6500-remaining;
  flight.prepare(m,s);
  Object.assign(s,{phase:'lead',beat:2,voiced:2,battle:{escortHits:hits},speed:113,
    station:d-NM-113/60,furthest:d,tracked,finalTrack});
  s.site.dead=true;
  tickStoryFlight(f,m,1/60,quiet,quiet,ground);
  return {f,m,s};
}

test('One Engine · guidance comes first and only achievable cover gets a cue',()=>{
  assert.match(approach({finalTrack:4999}).s.status,/Guide 0\.1 km/);
  assert.match(approach({finalTrack:7300}).s.status,/Cover · Guide 1\.2 km/);
  assert.match(approach({tracked:14900}).s.status,/Cover · Guide 1\.1 km/);
  assert.match(approach().s.status,/Cover <1\.5 NM/);
  assert.doesNotMatch(approach({hits:1}).s.status,/Cover/);
  assert.doesNotMatch(approach({finalTrack:5000}).s.status,/Cover/);
  const {m,s}=approach({remaining:0,hits:1});
  assert.ok(m.done);
  assert.equal(s.flags.c08,false);
  assert.match(s.reward,/Kite took a hit.*Chapter 13/);
});

test('One Engine · the approach names the correction and the missed distance',()=>{
  assert.match(approach({alt:340}).m.text,/Descend/);
  assert.match(approach({alt:90}).m.text,/Climb/);
  assert.match(approach({ias:300}).m.text,/Slow down/);
  const {f,m}=approach({remaining:-451,finalTrack:4250});
  assert.match(f.failure,/0\.8 km more guidance from the turn.*220 kt/);
  assert.ok(!m.done);
});

test('One Engine · rescuing Kite grants later cover only below 1.5 NM',()=>{
  for(const gap of [1.49,1.51]){
    const quiet=()=>{},s={actors:[],flags:{}},m={id:33,storyFlight:s};
    const f={pos:position(2000,180,1600),alt:180,heading:0,bank:0,ias:220,speed:113};
    const end=2700*Math.PI/2+6500;
    flight.prepare(m,s);
    Object.assign(s,{phase:'lead',beat:2,voiced:2,battle:{escortHits:0},speed:113,
      station:end-gap*NM-113/60,furthest:end,tracked:17000,finalTrack:9000});
    s.site.dead=true;
    tickStoryFlight(f,m,1/60,quiet,quiet,ground);
    assert.ok(m.done);
    assert.equal(s.flags.c08,gap<1.5);
  }
});
