import test from 'node:test';
import assert from 'node:assert/strict';
import escort from '../dist/night-shift.js';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,NM} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

function fly({fire=()=>true,hz=60,evade=false,leave=Infinity,dash=false}={}){
  const quiet=()=>{},s={actors:[]},m=prepareOperation({id:20,difficulty:1,storyFlight:s});
  const f=new Flight(escort.spec.start,ground,quiet);
  attach(f,m,{});
  escort.prepare(m,s);
  const events=[],warnings=new Set();
  let travel=0,offered=false;
  for(let i=0;i<101*hz&&!m.done&&!f.failure;i++){
    const range=f.pos.distanceTo(s.two.pos);
    const bend=dash&&s.clear?(s.dashAt!=null?480:450):320+(range-.5*NM)*.14;
    const input=passPilot(f,{lead:s.engaged?s.two.pos:m.target,bend});
    if(evade&&f.time>40&&f.time<43)input.roll=1;
    if(f.time>leave)input.roll=-1;
    if(m.button==='Dash')offered=true;
    m.action=m.ready&&(m.button==='Dash'?dash===true:fire(s,f));
    m.button='';m.ready=false;m.aim=0;m.warning='';
    f.step(1/hz,input,true);
    escort.tick(f,m,1/hz,msg=>events.push(msg),msg=>events.push(msg),ground,s);
    if(m.warning)warnings.add(m.warning);
    if(m.rockets.length)travel=Math.max(travel,m.rockets[0].pos.distanceTo(m.rockets[0].origin));
    for(const a of [f,...s.actors])if(!a.hidden)assert.ok(a.pos.y-ground(a.pos.x,a.pos.z)>300);
  }
  return {m,s,f,events,travel,offered,warnings:[...warnings]};
}

test('Night Shift · an optional Dash beats the clock on the same route',()=>{
  for(const hz of [30,60,120]){
    const {m,s,f,events}=fly({hz,evade:true,dash:true});
    assert.ok(m.done&&s.clean,f.failure);
    assert.ok(s.dashAt>0&&f.time<83);
    assert.ok(s.runway&&m.until<f.time);
    assert.equal(m.shots,3);
    assert.deepEqual(s.two.pos.toArray(),escort.spec.route.at(-1));
    assert.match(s.reward,/Dash saved [34]\.\d s/);
    assert.equal(events.filter(event=>event.startsWith('Dash')).length,1);
  }
});

test('Night Shift · closing in without pressing Dash keeps the ordinary crossing',()=>{
  const {m,s,f,offered}=fly({evade:true,dash:'decline'});
  assert.ok(offered&&m.done&&s.clean,f.failure);
  assert.equal(s.dashAt,null);
  assert.ok(f.time>=86);
  assert.doesNotMatch(s.reward,/Dash/);
});

test('Night Shift · two raiders and an inbound missile shot down over the coast',()=>{
  for(const hz of [30,60,120]){
    const {m,s,f,travel,warnings,events}=fly({hz,evade:true});
    assert.ok(m.done,f.failure);
    assert.ok(s.clean);
    assert.equal(f.damage,0);
    assert.ok(travel>3000);
    assert.equal(m.shots,3);
    assert.equal(m.loadout.missiles,3);
    assert.equal(s.kills,2);
    assert.equal(s.intercepts,1);
    assert.ok(s.actors.filter(a=>a.hostile).every(a=>a.hidden));
    assert.ok(warnings.some(line=>line.includes('BANK')));
    assert.ok(warnings.some(line=>line.includes('ON LANTERN TWO')));
    assert.equal(events.filter(event=>event==='alert').length,1);
    assert.equal(events.filter(event=>event==='airBurst').length,1);
    assert.match(s.reward,/Bomber hits 0 · Intercepts 1 · Your damage 0%/);
    assert.ok(s.runway&&m.until<f.time);
    assert.deepEqual(s.two.pos.toArray(),escort.spec.route.at(-1));
  }
});

test('Night Shift · join timer resets outside one mile before confirming station',()=>{
  const quiet=()=>{},s={actors:[]},m=prepareOperation({id:20,difficulty:1,storyFlight:s});
  const f=new Flight(escort.spec.start,ground,quiet);
  escort.prepare(m,s);
  function hold(gap,seconds){
    for(let i=0;i<seconds*60;i++){
      f.time+=1/60;
      f.pos.copy(s.two.pos).z+=gap*NM;
      escort.tick(f,m,1/60,quiet,quiet,ground,s);
    }
  }
  hold(.9,2);
  assert.match(s.status,/Joining Lantern Two/);
  hold(1.1,.5);
  assert.equal(s.visual,0);
  hold(.9,2);
  assert.match(s.status,/Joining Lantern Two/);
  hold(.9,1.5);
  assert.match(m.text,/0.5 NM behind/);
});

test('Night Shift · following locks without firing loses the bomber',()=>{
  const {m,s,f}=fly({fire:()=>false});
  assert.equal(m.shots,0);
  assert.equal(s.kills,0);
  assert.ok(f.damage>0);
  assert.equal(s.hits,2);
  assert.ok(s.two.hidden);
  assert.match(f.failure,/Two went down/);
});

test('Night Shift · a late intercept spends a missile and costs the ribbon',()=>{
  for(const hz of [30,60,120]){
    const {m,s,f,events,offered}=fly({hz,fire:(s,f)=>s.label!=='Missile'||f.time>63});
    assert.ok(m.done,f.failure);
    assert.ok(events.includes('Missile missed'));
    assert.equal(m.shots,3);
    assert.equal(s.hits,1);
    assert.equal(offered,false);
    assert.equal(s.clean,false);
    assert.match(s.reward,/three engines/);
  }
});

test('Night Shift · a surviving raider denies the crossing after a missed shot',()=>{
  const {s,f,events}=fly({fire:(s,f)=>s.label==='Moth One'||s.label==='Missile'&&f.time>62});
  assert.ok(events.includes('Missile missed'));
  assert.equal(s.kills,1);
  assert.match(f.failure,/raider crossed/);
});

test('Night Shift · escort has to join before the turn and return by the safe line',()=>{
  assert.match(fly({leave:0}).f.failure,/rendezvous/);
  const {s,f}=fly({leave:68});
  assert.equal(s.kills,2);
  assert.match(f.failure,/crossed alone/);
});
