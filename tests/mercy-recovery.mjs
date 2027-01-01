import test from 'node:test';
import assert from 'node:assert/strict';
import roof from '../dist/roof.js';
import {position} from '../dist/flight.js';

function flight(){
  const m={difficulty:0,path:roof.spec.route.map(p=>position(...p))};
  const s=m.storyFlight={actors:[],flags:{}};
  const f={time:0,pos:position(),forward:position()};
  roof.prepare(m,s);
  const far=position(-15000,3200,0),lamp=position(-2250,1050,-19700);
  function step(p){
    f.time+=.5;f.pos.copy(p);
    f.forward.subVectors(m.path[0],p).normalize();
    m.action=s.phase==='mark';m.ready=false;
    roof.tick(f,m,.5,()=>{},()=>{},()=>65,s);
  }
  function escort(until){
    for(let i=0;i<1200&&!until()&&!f.failure;i++){
      if(s.phase==='mark'||s.phase==='lamp')step(lamp);
      else if(s.phase==='draw')step(m.path[1]);
      else if(s.phase==='out'&&s.saved===6)step(m.path[5]);
      else step(s.heli.pos.clone().setY(1200));
    }
    assert.ok(until(),f.failure||s.phase);
  }
  return {m,s,f,step,escort,far,lamp};
}

test('late relief can finish both lifts without losing the first six or earning a clean rescue',()=>{
  const {m,s,step,escort,far,lamp}=flight();
  for(const saved of [0,6]){
    // Spend most of this lift searching, then lose contact on approach.
    for(let i=0;i<390;i++)step(far);
    escort(()=>s.phase==='in');
    for(let i=0;i<76;i++)step(far);
    assert.equal(s.phase,'lamp');
    assert.equal(m.target,m.path[saved?3:0]);
    assert.equal(m.ratio,saved/12);
    assert.equal(s.status,saved+' / 12 safe · Squall '+(saved?'3:48':'4:24'));
    for(let i=0;i<100;i++)step(far);
    step(lamp);
    assert.match(m.text,/Hold lamp · 3\.5 s/);
    escort(()=>s.saved===saved+6);
    assert.equal(s.status,saved?'12 / 12 safe':'6 / 12 safe · Squall 5:55');
  }
  assert.ok(m.done);
  assert.equal(s.flags.mercy,false);
});

test('an early wave-off keeps the original deadline and the squall still closes the inlet',()=>{
  const {s,f,step,escort,far}=flight();
  escort(()=>s.phase==='in');
  for(let i=0;i<76;i++)step(far);
  assert.equal(s.phase,'lamp');
  assert.equal(s.limit,355);
  while(f.time<=355)step(far);
  assert.match(f.failure,/squall/);
  assert.match(s.status,/Squall 0:00/);
});
