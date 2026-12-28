import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {settleSortie} from '../dist/commendations.js';
import chapter from '../dist/ch06.js';

function crossFix(){
  // An offshore ridge blocks the western approach without obstructing the summit.
  const ground=x=>x<45000?2700:x>49000&&x<50000?2000:0;
  const f=new Flight({...chapter.spec.start,skinSeed:9},ground,()=>{});
  const s={flags:{},actors:[]};
  const m={id:31,difficulty:1,storyFlight:s,path:chapter.spec.route.map(p=>position(...p)),shots:0,rockets:[]};
  attach(f,m,{tip:'missile',outer:'missile'});
  chapter.prepare(m,s);
  function tick(dt){
    f.time+=dt;
    chapter.tick(f,m,dt,()=>{},()=>{},ground,s);
  }
  f.pos.set(33175,4600,-29000);tick(6);
  f.pos.set(42300,4600,-37550);tick(6);
  assert.equal(s.phase,'pass');
  return {f,m,s,tick};
}

test('the beacon can freeze after both bearings, even directly over the crew',()=>{
  const {f,s,tick}=crossFix();
  f.pos.set(33175,5600,-37550);
  tick(347);
  assert.equal(s.charge,1);
  assert.ok(!f.failure);
  f.pos.y=4300;
  tick(1);
  assert.match(f.failure,/frozen/i);
  assert.ok(!s.inbound);
});

test('the cutter distinguishes height from a blocked signal and counts down six clear seconds',()=>{
  for(const hits of [0,1]){
    const {f,m,s,tick}=crossFix();
    f.pos.set(33175,5600,-37550);tick(45);
    f.pos.y=4300;tick(1/60);
    // Isolate radio guidance after the intercept, leaving lift and relay timing live.
    s.battle.jets.forEach(j=>j.hidden=true);
    s.battle.remaining=0;
    s.battle.escortHits=hits;
    f.pos.copy(s.ship.pos).setY(7500);
    for(let i=0;i<55;i++)tick(1);
    assert.equal(s.aboard,3);
    assert.match(m.text,/descend/i);
    assert.equal(s.hold,0);
    f.pos.set(47100,3000,-34300);tick(1);
    assert.match(m.text,/mask|shadow|blocked/i);
    assert.equal(s.hold,0);
    f.pos.copy(s.ship.pos).setY(7300);
    tick(5);
    assert.match(m.text,/\b1\s*s\b/i);
    assert.ok(!m.done);
    tick(1);
    assert.ok(m.done);
    const profile={records:{}};
    const report=settleSortie(f,m,profile);
    assert.equal(profile.career[31].ribbon,hits===0);
    assert.match(report,hits?/No jamming/:/24 s/);
  }
});
