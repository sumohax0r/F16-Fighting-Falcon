import test from 'node:test';
import assert from 'node:assert/strict';
import manifest from '../dist/manifest.js';
import {position} from '../dist/flight.js';

function sortie(difficulty=1){
  const s={actors:[],flags:{}};
  const m={id:15,difficulty,path:manifest.spec.route.map(p=>position(...p)),storyFlight:s};
  const f={time:0,pos:position(...manifest.spec.start.pos),forward:position(0,0,-1)};
  manifest.prepare(m,s);
  function step(range=1300,aim=s.truck.pos,action=false){
    f.time+=.5;
    f.pos.copy(s.truck.pos).add(position(0,600,range));
    f.forward.subVectors(aim,f.pos).normalize();
    m.button='';m.ready=false;m.action=action;
    manifest.tick(f,m,.5,()=>{},()=>{},()=>50,s);
  }
  return {m,s,f,step};
}

for(let level=0;level<4;level++)test('Truck arrives intact · tier '+level,()=>{
  const {m,s,f,step}=sortie(level);
  assert.equal(s.sites.filter(Boolean).length,[1,1,2,2][level]);
  const jets=s.patrols.length;
  assert.equal(jets,[0,1,1,2][level]);
  let jammed=0;
  while(!m.done&&!f.failure&&f.time<670){
    if(s.jam){
      jammed++;
      if(level===0)step(5000);
      else step(1300,s.truck.pos,true);
    }else if(s.jet&&level===3)step(1300,s.jet.pos,true);
    else step();
  }
  assert.equal(jammed,s.sites.filter(Boolean).length);
  assert.equal(s.missiles,level===3?0:2);
  assert.equal(s.station,17000);
  assert.ok(m.done&&s.clean&&s.flags.truck);
  assert.equal(s.halves,2);
  assert.equal(m.ratio,1);
  assert.ok(f.time>480&&f.time<600);
});

test('Unmarked bridge leaves a stationary terminal and the first half intact',()=>{
  const {m,s,f,step}=sortie(0);
  while(!s.disabled&&f.time<660)step();
  assert.ok(s.disabled);
  assert.equal(s.halves,1);
  const saved=s.copy;
  for(let i=0;i<30;i++)step(1300,f.pos.clone().add(position(0,0,1000)));
  assert.equal(s.copy,saved);
  while(!m.done&&f.time<660)step();
  assert.ok(m.done&&!s.clean);
  assert.equal(s.flags.truck,false);
  assert.match(s.reward,/Mercy Six/);
});

test('Leaving the escort stops the truck but the archive still expires',()=>{
  const {m,s,f,step}=sortie();
  step();
  const station=s.station;
  while(f.time<661)step(5000);
  assert.equal(station,s.station);
  assert.match(f.failure,/erased/);
  assert.ok(!m.done);
});

test('An early patrol hit leaves both halves available on level passes',()=>{
  const {m,s,f,step}=sortie(2);
  step();
  while(!s.disabled&&f.time<200)step(2800);
  const station=s.station;
  assert.ok(s.disabled&&station<11400);
  assert.equal(s.halves,0);
  assert.match(m.transmission,/Both halves are cached.*direct feed/);
  assert.equal(m.button,'');

  // Stay high enough that a level approach misses the old pitch-sensitive cone.
  const ahead=s.truck.pos.clone().add(position(0,600,0));
  const away=ahead.clone().add(position(0,0,1500));
  for(let i=0;i<10;i++)step(400,ahead);
  assert.match(m.text,/Aligned/);
  assert.match(s.status,/Copying 25%/);
  assert.equal(m.aim,.25);
  step(400,away);
  assert.match(m.text,/Turn toward terminal/);
  assert.equal(m.aim,0);
  assert.match(s.status,/Paused 25%/);
  step(4000,ahead);
  assert.match(m.text,/Return within 2 NM/);
  assert.equal(s.copy,5);

  while(!m.done&&f.time<260){
    step(400,ahead);
    assert.equal(s.station,station);
    assert.equal(s.jam,0);
  }
  assert.ok(m.done&&!s.clean);
  assert.equal(s.flags.truck,false);
  assert.equal(s.halves,2);
  assert.match(s.reward,/Mercy Six rescued the crew/);
});
