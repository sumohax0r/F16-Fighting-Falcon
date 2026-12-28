import test from 'node:test';
import assert from 'node:assert/strict';
import {position} from '../dist/flight.js';
import {voice,reckoning} from '../dist/identity.js';

function start(sortie,difficulty=1){
  const s={actors:[],flags:{}},m={difficulty,done:false,storyFlight:s};
  const f={time:0,pos:position(...sortie.spec.start.pos),forward:position(1,0,0)};
  sortie.prepare(m,s);
  function follow(a,seconds,act=()=>false){
    for(let i=0;i<seconds*10&&!m.done&&!f.failure;i++){
      f.time+=.1;
      if(a){
        f.pos.copy(a.pos);
        f.pos.x+=sortie===voice?-900:900;
        f.pos.y=Math.max(f.pos.y,450);
        if(s.site&&f.time>155&&f.time<190)f.pos.y=620;
        f.forward.subVectors(a.pos,f.pos).normalize();
      }
      m.action=act();
      m.button='';m.ready=false;m.aim=0;
      sortie.tick(f,m,.1,()=>{},()=>{},()=>0,s);
    }
  }
  return {s,m,f,follow};
}

for(const difficulty of [0,1,2,3])test('Borrowed Voice escorts to runway 36, tier '+difficulty,()=>{
  const {s,m,f,follow}=start(voice,difficulty);
  follow(s.live,3,()=>m.ready);
  follow(s.fake,3,()=>m.ready);
  follow(s.live,380,()=>m.button==='Cover'&&m.ready);
  assert.ok(m.done,f.failure);
  assert.ok(s.flags.recorder&&s.clean);
  assert.equal(s.wave,[1,2,2,3][difficulty]);
  assert.deepEqual(s.live.pos.toArray(),[2000,37,1320]);
});

test('A wrong recording sends the pilot low and forfeits the recorder',()=>{
  const {s,m,f,follow}=start(voice);
  follow(s.fake,3,()=>m.ready&&!s.recheck);
  follow(s.live,13);
  assert.ok(s.live.pos.y<500);
  follow(s.live,3,()=>m.ready);
  follow(s.fake,3,()=>m.ready);
  follow(s.live,380,()=>m.button==='Cover');
  assert.ok(m.done,f.failure);
  assert.equal(s.flags.recorder,false);
  assert.match(s.reward,/memory/);
});

test('Pursuit reaches an undefended pilot',()=>{
  const {s,m,f,follow}=start(voice);
  follow(s.live,3,()=>m.ready);
  follow(s.fake,3,()=>m.ready);
  follow(s.live,200);
  assert.match(f.failure,/Pursuit/);
  assert.ok(!m.done);
});

for(const early of [false,true])test('Dead Reckoning '+(early?'recovers from rushed shot':'one shot'),()=>{
  const {s,m,f,follow}=start(reckoning);
  follow(s.fake,50,()=>early&&!m.shots&&f.time>5||m.ready);
  assert.ok(m.done,f.failure);
  assert.equal(m.shots,early?2:1);
  assert.equal(s.clean,!early);
  assert.ok(s.fake.hidden&&!s.live.hidden);
  assert.equal(m.impacts.length,1);
});

test('Shooting the survey aircraft ends the exercise',()=>{
  const {s,m,f,follow}=start(reckoning);
  follow(s.live,45,()=>f.time>40&&m.ready);
  assert.match(f.failure,/Survey aircraft/);
  assert.ok(!m.done);
});

test('Waiting too long lets the intruder escape',()=>{
  const {s,m,f,follow}=start(reckoning);
  follow(s.fake,160);
  assert.match(f.failure,/boundary/);
  assert.ok(!m.done);
});

test('Both calls get a green camera ring and live bank readings before a decision',()=>{
  const {s,m,follow}=start(voice);
  for(const jet of [s.live,s.fake]){
    follow(jet,2);
    assert.equal(m.ready,true);
    assert.match(m.text,new RegExp('Bank '+Math.round(jet.bank*180/Math.PI)+'°'));
    assert.doesNotMatch(m.text,/rocking|level|decoy/i);
    assert.equal(jet.hostile,false);
  }
});

test('Both weather tracks give a firing solution without identifying the crew',()=>{
  const {s,m,f,follow}=start(reckoning);
  f.time=32;
  for(const jet of [s.live,s.fake]){
    follow(jet,4);
    assert.equal(m.ready,false);
    assert.doesNotMatch(m.text,/survey|weav|impostor/i);
    follow(jet,1.2);
    assert.equal(m.ready,true);
    assert.match(m.text,new RegExp('Track '+Math.round(360+jet.hdg*180/Math.PI)+'°'));
    assert.equal(m.index,2);
    assert.equal(jet.hostile,false);
  }
});

test('Cover requires trailing the pilot, tolerates a wobble and drives pursuit into a turn',()=>{
  const {s,m,f,follow}=start(voice);
  follow(s.live,3,()=>m.ready);
  follow(s.fake,3,()=>m.ready);
  f.time=149;
  follow(s.live,2,()=>true);
  const threat=s.pursuer,half=m.aim;
  assert.ok(threat&&half>.4&&half<.6);
  f.forward.set(-1,0,0);
  follow(null,.5,()=>true);
  assert.ok(m.aim>0&&m.aim<half);
  f.pos.copy(s.live.pos);f.pos.x+=1200;
  follow(null,5,()=>true);
  assert.equal(m.aim,0);
  assert.equal(s.wave,0);
  follow(s.live,4.5,()=>m.ready);
  assert.equal(s.wave,1);
  assert.ok(!threat.hidden&&threat.bank!==0);
  follow(s.live,11);
  assert.ok(threat.hidden);
});

test('Range pressures the pilot only when a shot is possible, with a reply before lock',()=>{
  const {s,m,follow}=start(reckoning);
  follow(null,80);
  assert.equal(m.transmission,undefined);
  follow(s.fake,1);
  assert.match(m.transmission,/Take the shot/);
  assert.ok(m.aim>0&&!m.ready);
  follow(s.fake,2);
  assert.match(m.transmission,/Holding due west/);
  assert.equal(m.ready,false);
  follow(s.fake,2.2);
  assert.ok(m.ready);
});
