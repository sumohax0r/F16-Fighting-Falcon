import test from 'node:test';
import assert from 'node:assert/strict';
import roof from '../dist/roof.js';
import {position} from '../dist/flight.js';

function rescue(difficulty=1){
  const m={difficulty,path:roof.spec.route.map(p=>position(...p))};
  const s=m.storyFlight={actors:[],flags:{}};
  const f={time:0,pos:position(),forward:position()};
  roof.prepare(m,s);
  function step(p,action=false){
    f.pos.copy(p);
    f.forward.subVectors(m.path[0],p).normalize();
    f.time+=.5;m.action=action;m.ready=false;
    roof.tick(f,m,.5,()=>{},()=>{},()=>65,s);
    assert.ok(Number.isFinite(m.ratio));
  }
  function escort(){
    if(s.phase==='mark'||s.phase==='lamp')step(position(-2250,1050,-19700),true);
    else if(s.phase==='draw')step(m.path[1]);
    else if(s.phase==='out'&&s.saved===6)step(m.path[5]);
    else step(s.heli.pos.clone().setY(1200));
  }
  function until(condition){
    for(let n=0;n<1200&&!condition()&&!f.failure;n++)escort();
    assert.ok(condition(),f.failure||s.phase);
  }
  return {m,s,f,step,until};
}

test('Bell Station requires two complete lifts on every difficulty',()=>{
  for(let i=0;i<4;i++){
    const {s,m,until}=rescue(i);
    assert.deepEqual([s.sites.length,s.jets.length],[[0,1],[1,1],[1,2],[2,3]][i]);
    until(()=>s.saved===6);
    assert.ok(!m.done);
    until(()=>m.done);
    assert.equal(s.saved,12);
    assert.equal(s.flags.mercy,true);
    assert.equal(m.ratio,1);
  }
});

test('the keeper guides relief after a wave-off without losing the first six',()=>{
  const {s,m,until,step}=rescue();
  until(()=>s.saved===6&&s.phase==='in');
  for(let i=0;i<70;i++)step(position(-15000,3200,0));
  assert.equal(s.phase,'lamp');
  assert.equal(s.saved,6);
  until(()=>m.done);
  assert.equal(s.saved,12);
  assert.equal(s.flags.mercy,false);
  assert.match(s.reward,/relief crew/);
  assert.doesNotMatch(s.reward,/keeper’s light/i);
  assert.equal(s.clean,false);
});

test('staying in launcher range loses the escort and freezes the pickup clock',()=>{
  const {s,f,step}=rescue(3);
  for(let i=0;i<30;i++)step(s.sites[0].pos.clone().setY(1500));
  assert.match(f.failure,/SAM/);
  assert.equal(s.wait,0);
});

test('a third abandonment exhausts relief',()=>{
  const {s,f,step,until}=rescue(0);
  for(let i=0;i<3;i++){
    until(()=>s.phase==='in');
    for(let j=0;j<76;j++)step(position(-15000,3200,0));
  }
  assert.match(f.failure,/Relief crew/);
});

test('Relief owns both counts, the second callout and subsequent wave-offs',()=>{
  const {s,m,until,step}=rescue();
  until(()=>s.phase==='in');
  const divert=()=>{
    for(let i=0;i<68;i++)step(position(-15000,3200,0));
    assert.equal(s.phase,'lamp');
  };
  divert();
  assert.match(m.transmission,/^Mercy Six · Waving off/);
  until(()=>s.phase==='out');
  assert.equal(s.label,'Relief');
  assert.match(m.transmission,/^Relief · I count six/);
  until(()=>s.saved===6&&s.phase==='in');
  assert.match(m.transmission,/^Relief · Turning back/);
  divert();
  assert.match(m.transmission,/^Relief · Waving off/);
  until(()=>s.phase==='out');
  assert.match(m.transmission,/^Relief · Last six aboard/);
  until(()=>m.done);
});

test('final lift waits for a high pass over the inlet, with no escort leash on the lead jet',()=>{
  const {s,m,f,until,step}=rescue(3);
  until(()=>s.saved===6&&s.phase==='out');
  const inlet=m.path[5];
  for(let i=0;i<130;i++)step(inlet.clone().setY(3000));
  assert.equal(m.target,inlet);
  assert.match(m.text,/10,000 ft/);
  assert.equal(s.saved,6);
  assert.equal(s.cleared,false);
  const held=s.heli.pos.clone();
  step(inlet.clone().add(position(2300,400,0)));
  assert.deepEqual(s.heli.pos,held);
  step(inlet);
  assert.equal(s.cleared,true);
  for(let i=0;i<55;i++)step(position(-15000,3200,0));
  assert.ok(m.done);
  assert.equal(s.diversions,0);
  assert.ok(!f.failure);
});
