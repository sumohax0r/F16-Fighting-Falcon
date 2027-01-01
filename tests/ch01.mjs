import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import mission from '../dist/ch01.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

function fly({speed=410,join=true,fire=()=>true,climb=true,drop=Infinity,recover=Infinity,hz=60}={}){
  const quiet=()=>{},s={actors:[],flags:{}},m=prepareOperation({id:26,difficulty:1,storyFlight:s});
  const f=new Flight(mission.spec.start,ground,quiet);
  attach(f,m,{});
  mission.prepare(m,s);
  let traveled=0,clearance=Infinity,overlap=false;
  const beats=new Set(),notices=[];
  for(let i=0;i<500*hz&&!m.done&&!f.failure&&!f.crashed;i++){
    const bend=s.phase==='join'?speed:s.phase==='fight'?350:Number(m.text.match(/(\d+) kt/)?.[1])||370;
    const input=join?passPilot(f,{lead:m.target,bend}):{roll:-.35};
    if(s.phase==='lead'&&(!climb||f.time>=drop&&f.time<recover))input.pitch=passPilot(f,{lead:m.target.clone().setY(3400)}).pitch;
    m.action=m.ready&&fire(s);
    m.button='';m.ready=false;m.aim=0;m.warning='';
    f.step(1/hz,input,true);
    mission.tick(f,m,1/hz,quiet,text=>notices.push(text),ground,s);
    if(s.beat)beats.add(s.beat);
    if(m.rockets.length)traveled=Math.max(traveled,m.rockets[0].pos.distanceTo(m.rockets[0].origin));
    if(m.rockets.length===2)overlap=m.rockets[0].track!==m.rockets[1].track;
    for(const {pos} of [s.mercy,s.two])clearance=Math.min(clearance,pos.y-ground(pos.x,pos.z));
  }
  return {f,m,s,traveled,clearance,beats,notices,overlap};
}

test('Open Frequency · join, intercept and lead both transports over the ridges',()=>{
  for(const [hz,speed] of [[30,350],[60,410],[120,410]]){
    const {f,m,s,traveled,clearance,beats,notices,overlap}=fly({hz,speed});
    assert.ok(m.done,f.failure||'Incomplete at '+f.time);
    assert.deepEqual([...beats],[1,2]);
    assert.ok(f.time>300&&f.time<600);
    assert.ok(s.clean);
    assert.equal(notices.filter(text=>text.startsWith('Visual contact')).length,1);
    assert.equal(notices.filter(text=>text.startsWith('West ridge clear')).length,1);
    assert.ok(clearance>350);
    assert.equal(s.minClearance,Math.floor(clearance));
    assert.match(s.reward,/4-second lifts in Chapter 6/);
    assert.ok(traveled>1000);
    assert.ok(overlap,'both raiders are engageable before the first impact');
    assert.equal(s.battle.kills,2);
    assert.ok(s.battle.launches>0);
  }
});

test('Open Frequency · one late intercept costs Mercy the clean crossing',()=>{
  const {f,s,m}=fly({fire:s=>s.battle.elapsed>19.5});
  assert.ok(m.done,f.failure);
  assert.equal(s.battle.escortHits,1);
  assert.match(s.reward,/took a hit/);
  assert.match(s.reward,/7 seconds in Chapter 6/);
  assert.ok(!s.clean);
});

test('Open Frequency · a low crossing still costs an inspection after a successful rejoin',()=>{
  assert.match(fly({drop:225}).f.failure,/ridge/);
  const {f,m,s,notices}=fly({drop:245,recover:350});
  assert.ok(m.done,f.failure||'No handoff');
  assert.equal(s.battle.escortHits,0);
  assert.equal(s.clean,false);
  assert.match(s.reward,/350 m/);
  assert.ok(s.minClearance<350);
  assert.ok(s.reward.includes(s.minClearance+' m'));
  assert.equal(notices.filter(text=>text.startsWith('Below 350')).length,1);
});

test('Open Frequency · an overshoot guides the pilot high and keeps watch on the trailing transport',()=>{
  const quiet=()=>{},s={actors:[],flags:{}},m=prepareOperation({id:26,difficulty:1,storyFlight:s});
  const f=new Flight(mission.spec.start,ground,quiet);
  mission.prepare(m,s);
  Object.assign(s,{phase:'lead',battle:{escortHits:0}});
  f.pos.copy(s.mercy.pos);f.pos.z-=6100;f.pos.y=4100;
  mission.tick(f,m,0,quiet,quiet,ground,s);
  assert.match(m.text,/Circle back/);
  assert.equal(m.target.x,s.mercy.pos.x);
  assert.equal(m.target.z,s.mercy.pos.z);
  assert.ok(m.target.y>3658);
  assert.equal(s.mercy.pos.y,2600);
  const ridge=(x,z)=>z===s.two.pos.z?2200:0;
  mission.tick(f,m,0,quiet,quiet,ridge,s);
  assert.match(s.status,/460 m clear/);
  assert.match(m.warning,/REJOIN HIGH/);
  assert.equal(s.low,false);
});

test('Open Frequency · abandoning the flight, withholding fire or accepting descent loses the airlift',()=>{
  assert.match(fly({join:false}).f.failure,/forced down/);
  assert.match(fly({fire:()=>false}).f.failure,/Mercy lost|Shot down|raiders/);
  assert.match(fly({climb:false}).f.failure,/ridge/);
});
