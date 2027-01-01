import test from 'node:test';
import assert from 'node:assert/strict';
import {position} from '../dist/flight.js';
import {voice,reckoning} from '../dist/identity.js';

function run(plan){
  const s={actors:[],flags:{}},m={difficulty:3,storyFlight:s};
  const f={time:0,pos:position(),forward:position()};
  plan.prepare(m,s);
  const sign=plan===voice?1:-1;
  function track(a,ticks,{drift=false,fire=false,distance=900}={}){
    for(let i=0;i<ticks;i++){
      f.pos.copy(a.pos);
      f.pos.x-=sign*distance;
      // Drift vertically so the same track remains the closest to center.
      f.forward.set(sign,drift?.4:0,0).normalize();
      m.action=fire;
      f.time+=.1;
      plan.tick(f,m,.1,()=>{},()=>{},()=>0,s);
    }
  }
  if(plan===reckoning){
    f.time=32;
    track(s.fake,1,{distance:9000});
  }
  return {s,m,f,track};
}

for(const plan of [voice,reckoning]){
  const dwell=plan===voice?16:51;
  test(plan.spec.name+' keeps a fading sample through a wobble but ignores off-center actions',()=>{
    const {s,m,f,track}=run(plan);
    const moving=plan===voice?s.live:s.fake;
    track(moving,dwell);
    assert.ok(m.ready);
    assert.match(m.text,/Swing [1-9]\d*°/);
    track(moving,2,{drift:true,fire:true});
    assert.equal(m.ready,false);
    assert.match(m.text,/Recenter/);
    assert.ok(m.aim>0&&m.aim<1);
    assert.ok(!s.recorded&&!m.shots&&!f.failure);
    track(moving,5);
    assert.ok(m.ready);
    track(moving,1,{fire:true});
    assert.ok(plan===voice?s.recorded:m.done);
  });

  test(plan.spec.name+' only reports motion observed on the current track',()=>{
    const {s,m,track}=run(plan);
    const [moving,steady]=plan===voice?[s.live,s.fake]:[s.fake,s.live];
    track(moving,dwell);
    assert.match(m.text,/Swing [1-9]\d*°/);
    track(steady,1);
    assert.ok(!m.ready&&m.aim<.1);
    track(steady,dwell);
    assert.match(m.text,/Swing 0°/);
    track(steady,1,{distance:3500});
    assert.equal(m.aim,0);
    track(steady,dwell);
    track(steady,dwell,{drift:true});
    assert.equal(m.aim,0);
    assert.equal(m.ready,false);
  });
}
