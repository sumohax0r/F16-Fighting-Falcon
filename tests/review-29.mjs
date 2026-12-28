import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position,NM} from '../dist/flight.js';
import {prepareStoryFlight,tickStoryFlight} from '../dist/story-flights.js';
import cargo from '../dist/ch04.js';
import water from '../dist/ch11.js';

const quiet=()=>{},ground=()=>20,dt=1/60;
function survey(difficulty,hits){
  const f=new Flight(cargo.spec.start,ground,quiet);
  const m={id:29,difficulty};
  prepareStoryFlight(m);
  const s=m.storyFlight,captions=[];
  // Resume after the ambush with the convoy waiting at the fork.
  Object.assign(s,{phase:'survey',cue:position(),hits});
  const [,pump,fork]=m.path;
  s.convoy.forEach((a,i)=>a.pos.z=fork.z+58*i);
  f.forward.subVectors(fork,pump).normalize();
  const tick=(action=false)=>{
    f.time+=dt;
    m.action=action;
    tickStoryFlight(f,m,dt,quiet,text=>captions.push(text),ground);
  };
  f.pos.copy(fork);
  tick(true);
  assert.equal(s.phase,'survey','A transmit at the fork cannot skip the survey');
  assert.equal(s.covered,0);
  f.pos.copy(pump);
  for(let i=0;i<3000&&s.phase==='survey';i++){
    tick();
    f.pos.addScaledVector(f.forward,160*dt);
  }
  assert.ok(s.covered>=pump.distanceTo(fork));
  assert.ok(f.pos.distanceTo(s.truck.pos)<NM);
  return {m,s,f,tick,captions};
}

test('Paper Cargo · missing the relay window allows a second pass and a single acknowledgement',()=>{
  const {m,s,f,tick,captions}=survey(1,0);
  assert.equal(s.phase,'return');
  assert.ok(!m.done);
  tick();
  assert.equal(m.button,'Send');
  assert.ok(m.ready);
  const near=f.pos.clone();
  f.pos.z+=3*NM;
  tick(true);
  assert.ok(!m.ready);
  assert.equal(s.phase,'return');
  f.pos.copy(near);
  tick();
  assert.ok(m.ready);
  assert.ok(!m.done);
  tick(true);
  assert.equal(s.phase,'ack');
  assert.ok(!m.done);
  const scout=s.convoy[0].pos,start=scout.clone();
  for(let i=0;i<200&&!m.done;i++)tick(true);
  assert.ok(m.done,'Repeat presses must not restart the acknowledgement');
  assert.equal(captions.filter(t=>/route received/i.test(t)).length,1);
  assert.ok(scout.x>start.x&&scout.z<start.z,'Scout turns northeast onto the bypass');
  assert.equal(s.flags.c04,true);
});

test('Paper Cargo · assisted relay delivers the book, but only dry charts widen the Chapter 11 survey',()=>{
  for(const hits of [0,1]){
    const {m,s,tick}=survey(0,hits);
    for(let i=0;i<360&&!m.done;i++)tick();
    assert.ok(m.done);
    assert.equal(s.flags.c04,hits===0);
    const next={id:36,difficulty:1};
    prepareStoryFlight(next,{storyFlags:{...s.flags,boat:'evidence'}});
    const f=new Flight(water.spec.start,ground,quiet);
    f.pos.copy(next.path[0]);
    f.pos.x+=880;
    f.forward.set(0,0,-1);
    tickStoryFlight(f,next,dt,quiet,quiet,ground);
    assert.equal(next.storyFlight.swath,hits?700:880);
    assert.equal(next.storyFlight.strips[0].size,hits?0:1);
  }
});
