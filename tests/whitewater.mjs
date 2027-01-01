import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {crossingImpact} from '../dist/crossings.js';
import {attach} from '../dist/payload.js';
import race from '../dist/whitewater.js';
import relay from '../dist/switchback.js';
import {along,direction,gateStations} from '../dist/pass.js';
import {passPilot} from './pass-pilot.js';

const quiet=()=>{};
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

function start(plan=race,difficulty=3,play=quiet,toast=quiet){
  const s={actors:[]},m={id:plan===race?25:18,index:0,done:false,difficulty,path:plan.spec.route.map(p=>position(...p))};
  m.target=m.path[0];
  const f=new Flight(plan.spec.start,ground,quiet);
  attach(f,m,{});
  plan.prepare(m,s);
  function step(dt,action=false){
    m.button='';m.ready=false;m.aim=0;m.action=action;
    assert.equal(crossingImpact(f,dt),null);
    plan.tick(f,m,dt,play,toast,ground,s);
  }
  return {f,m,s,step};
}

function fly(plan,take,offCourse=false){
  const {f,m,s,step}=start(plan);
  step(0);
  let input;
  for(let i=0;i<300*60&&!f.failure&&!m.done;i++){
    if(i%6===0)input=passPilot(f,m);
    if(i%6===0&&offCourse&&m.station<3100)input=passPilot(f,{...m,lead:m.lead.clone().setY(m.lead.y+100)});
    f.step(1/120,input);f.step(1/120,input);
    if(!f.failure)step(1/60,m.ready&&take(m.index+1,m));
  }
  return {f,m,s};
}

test('Whitewater photos can be taken on three separate approaches in real flight',()=>{
  const {f,m,s}=fly(race,()=>true);
  assert.ok(m.done,f.failure||m.text);
  assert.equal(s.photos,3);
  assert.equal(s.closeUps,0);
  assert.equal(s.penalty,0);
  assert.ok(s.clean);
  assert.equal(m.index,16);
});

test('waiting for all three close-up cues works in real flight on Certain Death',()=>{
  const {f,m,s}=fly(race,(_,mission)=>/Close-up( ·|$)/.test(mission.text));
  assert.ok(m.done,f.failure||m.text);
  assert.equal(s.closeUps,3);
  assert.equal(s.penalty,0);
  assert.ok(s.clean);
  assert.match(s.reward,/Perfect set/);
});

test('a close-up halves focus only for the next timing board, even across a tour survey',()=>{
  const messages=[];
  const {f,m,s,step}=start(race,3,quiet,text=>messages.push(text));
  m.order={code:'survey',progress:0};
  function approach(gate,distance){
    while(m.index<gate-1){
      along(gateStations[m.index],f.pos);step(.1);
    }
    along(gateStations[m.index]-distance,f.pos);
    f.forward.subVectors(m.target,f.pos).normalize();f.bank=0;
  }
  approach(3,1000);step(.8);
  assert.match(m.text,/Take photo · Close-up in \d+ m/);
  approach(3,700);step(.1,true);step(.9,true);
  assert.equal(s.photos,1);
  assert.equal(s.closeUps,1);
  assert.match(messages.at(-1),/Half focus time at gate 10/);
  approach(5,650);step(.4,true);
  assert.equal(m.aim,.5);
  step(.4,true);
  assert.equal(m.order.progress,1);
  assert.equal(s.closeUps,1);
  approach(10,1000);step(.4,true);
  assert.equal(s.photos,2);
  assert.equal(s.closeUps,1);
  approach(15,1000);step(.4,true);
  assert.equal(m.aim,.5);
  assert.equal(s.photos,2);
});

test('banking out of a ready shot while waiting for a close-up risks the full penalty',()=>{
  const {f,m,s,step}=start();
  for(const at of gateStations.slice(0,2)){along(at,f.pos);step(.1)}
  along(gateStations[2]-950,f.pos);
  f.forward.subVectors(m.target,f.pos).normalize();f.bank=0;
  step(.8);
  assert.ok(m.ready);
  along(gateStations[2]-650,f.pos);f.bank=.6;
  step(.1,true);
  assert.equal(m.aim,0);
  along(gateStations[2],f.pos);step(.1);
  assert.deepEqual(s.missed,[3]);
  assert.equal(s.penalty,12);
  assert.equal(s.closeUps,0);
  assert.equal(s.fastBoard,0);
});

test('the same race without shutter presses expires early on photo penalties',()=>{
  const {f,m,s}=fly(race,()=>false);
  assert.match(f.failure,/Missed photos/);
  assert.equal(s.photos,0);
  assert.equal(m.done,false);
  assert.ok(f.time<235);
});

test('Switchback lets a pilot recover from a high approach over real terrain only with Boost',()=>{
  const missed=fly(relay,()=>false,true);
  assert.match(missed.f.failure,/signal faded/);
  const {f,m,s}=fly(relay,()=>true,true);
  assert.ok(m.done,f.failure||m.text);
  assert.equal(s.reserve,0);
  assert.equal(s.clean,false);
});

test('a premature shutter, steep bank or broken sight line cannot save a photo',()=>{
  const {f,m,s,step}=start();
  for(const at of [...gateStations.slice(0,2),5500]){
    along(at,f.pos);step(.1);
  }
  f.forward.subVectors(m.target,f.pos).normalize();
  f.bank=0;
  step(.45,true);
  assert.equal(s.photos,0);
  f.bank=.7;step(.1,true);
  assert.equal(m.aim,0);
  f.bank=0;step(.45,true);
  f.forward.negate();step(.1,true);
  assert.equal(m.aim,0);
  f.forward.negate();step(.45,true);
  assert.equal(s.photos,0);
  step(.45,true);step(.9,true);
  assert.equal(s.photos,1);
});

test('a fast run can absorb one penalty but loses the ribbon',()=>{
  const {f,m,s,step}=start();
  for(const [i,at] of gateStations.entries()){
    if(i===9||i===14){
      along(at-850,f.pos);
      f.forward.subVectors(m.target,f.pos).normalize();
      step(.9,true);
    }
    f.time=at/170;
    along(at,f.pos);step(.1);
  }
  assert.ok(m.done,f.failure||m.text);
  assert.equal(s.penalty,12);
  assert.equal(s.clean,false);
});

test('a wide gate ends a run immediately, even with time to spare',()=>{
  const {f,step}=start();
  const d=direction(gateStations[0]);
  along(gateStations[0]+25,f.pos).add(position(-d.z,0,d.x).multiplyScalar(85));
  step(.1);
  assert.match(f.failure,/Missed gate 1/);
});

test('gate guidance predicts either edge, a high pass and a converging recovery',()=>{
  const {f,m,step}=start();
  const d=direction(gateStations[0]),right=position(-d.z,0,d.x).normalize();
  for(const side of [-1,1]){
    for(const width of [71,73,85]){
      f.pos.copy(m.target).addScaledVector(d,-150).addScaledVector(right,side*width);
      f.forward.copy(d);step(.1);
      if(width===71)assert.doesNotMatch(m.text,/edge/);
      else assert.match(m.text,side>0?/Right edge · Steer left/:/Left edge · Steer right/);
    }
    f.forward.subVectors(m.target,f.pos).normalize();step(.1);
    assert.doesNotMatch(m.text,/edge/);
  }
  f.pos.copy(m.target).addScaledVector(d,-150);
  f.forward.copy(d).setY(.7).normalize();step(.1);
  assert.match(m.text,/Descend/);
  f.pos.copy(m.target).addScaledVector(d,10);f.pos.y+=95;step(.1);
  assert.match(f.failure,/Missed gate 1.*650 ft/);
});

test('the camera chimes once per stable hold and stays usable during a gate correction',()=>{
  const sounds=[];
  const {f,m,step}=start(race,3,event=>sounds.push(event));
  for(const at of gateStations.slice(0,2)){along(at,f.pos);step(.1)}
  assert.match(m.text,/21° for 0.8 s/);
  const d=direction(gateStations[2]),right=position(-d.z,0,d.x).normalize();
  f.pos.copy(m.target).addScaledVector(d,-310).addScaledVector(right,-74);
  f.forward.copy(d);f.bank=0;
  step(.8);step(.1);
  assert.match(m.text,/Steer right.*Take photo/);
  assert.equal(sounds.filter(e=>e==='locked').length,1);
  f.bank=.6;step(.1);
  assert.equal(m.aim,0);
  f.bank=0;step(.8);step(.1,true);
  assert.deepEqual(sounds.slice(-3),['locked','locked','select']);
});
