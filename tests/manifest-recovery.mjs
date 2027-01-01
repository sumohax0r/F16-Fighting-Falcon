import test from 'node:test';
import assert from 'node:assert/strict';
import {NM,position} from '../dist/flight.js';
import {prepareStoryFlight,tickStoryFlight} from '../dist/story-flights.js';

const quiet=()=>{};
function escort(){
  const m={id:15,difficulty:1};
  prepareStoryFlight(m,{});
  const s=m.storyFlight,f={time:0,pos:position(),forward:position(0,0,-1)};
  function step(range,dt=.5){
    f.time+=dt;
    f.pos.copy(s.truck.pos);f.pos.y+=range;
    tickStoryFlight(f,m,dt,quiet,quiet,()=>50);
  }
  // Reach the first patrol trigger. Start its clock on the next step.
  for(let i=0;i<179;i++)step(1300);
  assert.ok(!s.jet);
  return {m,s,step};
}

test('twenty seconds under close escort clears the patrol early at flight frame rate',()=>{
  const {m,s,step}=escort();
  step(1300);
  const patrol=s.jet;
  assert.match(s.status,/Clear in 20 s/);
  for(let i=0;i<19.5*60-1;i++)step(1300,1/60);
  assert.equal(m.target,patrol.pos);
  assert.match(s.status,/Clear in 1 s/);
  step(1300,1/60);
  assert.ok(!s.jet&&patrol.hidden&&!s.disabled);
  assert.equal(s.missiles,2);
  assert.equal(m.target,s.truck.pos);
  assert.equal(m.button,'');
  assert.match(m.transmission,/Road’s clear/);
});

test('leaving cover resets the early draw-off but preserves the last-second save',()=>{
  const {s,step}=escort();
  for(let i=0;i<39;i++)step(1300);
  step(NM+1);
  assert.match(s.status,/Hit in 22 s/);
  step(1300);
  assert.match(s.status,/Clear in 20 s/);
  for(let i=0;i<42;i++)step(NM+1);
  assert.match(s.status,/Hit in 1 s/);
  step(NM);
  assert.ok(!s.jet&&!s.disabled);
  assert.equal(s.missiles,2);
});

test('the exposed countdown reaches the hit exactly when the backup link takes over',()=>{
  const {s,step}=escort();
  for(let i=0;i<83;i++)step(2400);
  assert.match(s.status,/Hit in 1 s/);
  assert.ok(!s.disabled);
  step(2400);
  assert.ok(s.disabled&&!s.jet);
  assert.equal(s.truck.label,'Field terminal');
});
