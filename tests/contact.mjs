import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {sortie,tick} from '../dist/missions.js';
import {along,direction} from '../dist/pass.js';

function flight(m,start,kit={}){
  const sea=()=>-180,sounds=[],play=e=>sounds.push(e),toast=()=>{};
  const f=new Flight({...start,skinSeed:1},sea,play);
  attach(f,m,kit);
  function advance(steps=2){
    for(let i=0;i<steps;i++)f.step(1/120,{},false,0);
    const before=f.speed;
    tick(f,m,steps/120,play,toast,sea);
    return before;
  }
  advance(0);
  return {f,m,advance,sounds};
}

test('an exhausted interceptor splashes down at the sea surface without awarding a kill',()=>{
  const {m,advance}=flight(sortie(0,{enemies:true}),{pos:[0,1000,0],speed:230,throttle:.67});
  const foe=m.foe;
  foe.fuel=0;
  foe.pos.set(1700,1.5,0);
  advance();
  assert.equal(m.foe,null);
  assert.equal(m.kills,0);
  assert.equal(m.impacts.length,1);
  assert.equal(m.impacts[0].kind,'water');
  assert.equal(m.impacts[0].pos.y,0);
  advance();
  assert.equal(m.impacts.length,1);
});

function encounter(x,glance=false){
  const sim=flight(sortie(0,{enemies:true,targets:glance}),
    {pos:[0,1000,0],speed:glance?196:295,throttle:.67},glance?{tip:'empty',outer:'bomb'}:{});
  const foe=sim.m.foe;
  foe.pos.set(x,1000,glance?-6.1:-21.5);
  foe.hdg=glance?0:Math.PI;
  foe.speed=glance?170:295;
  if(glance)foe.side=-Math.sign(x); // Mirror the drone's turn on each side.
  sim.advance(0);
  return {...sim,foe};
}

test('head-on crossing between samples at 590 m/s closure is lethal',()=>{
  const {f,m,advance,foe,sounds}=encounter(0);
  assert.ok(foe.pos.z-f.pos.z< -20&&!f.damage);
  advance(9); // 75 ms, the largest simulation frame.
  assert.ok(foe.pos.z-f.pos.z>20);
  assert.ok(f.crashed&&f.damage===1&&f.surface==='air');
  assert.match(f.failure,/midair collision/i);
  assert.ok(!m.foe&&m.blast&&!m.groundBlast&&!m.done&&m.kills===0);
  assert.ok(Math.abs(m.blast.z+10.75)<.5,'burst is at the crossing, between samples');
  assert.equal(sounds.filter(e=>e==='impact').length,1);
});

test('opposing pass just outside the combined wingspans causes no strike',()=>{
  const {f,m,foe,advance}=encounter(13.5);
  const before=advance(9);
  assert.ok(foe.pos.z-f.pos.z>20);
  assert.equal(m.foe,foe);
  assert.equal(f.speed,before);
  assert.ok(!m.blast&&!f.crashed&&!f.damage&&!f.panels&&!f.strike);
});

test('a replacement drone on the opposite side does not inherit a collision path',()=>{
  const {f,m,foe,advance}=encounter(0);
  const next={...foe,pos:f.pos.clone()};
  next.pos.z+=80;
  m.foe=next;
  advance();
  assert.ok(m.foe===next&&!m.blast&&!f.damage);
});

for(const side of [-1,1])test(`a ${side<0?'left':'right'} wing clip slows and rolls the jet without hitting the selected ship`,()=>{
  const {f,m,advance,sounds}=encounter(side*11.8,true);
  const ship=m.site;
  assert.ok(!m.air&&ship.sea&&m.target===ship.aim);
  let before;
  for(let i=0;i<12&&m.foe;i++)before=advance();
  assert.ok(!m.foe&&m.blast&&!m.groundBlast&&!f.crashed&&!f.failure);
  assert.ok(f.damage>0&&f.damage<1&&f.strike===f.damage);
  assert.ok(f.speed<.97*before&&f.speed>.85*before);
  assert.equal(f.panels,2);
  assert.equal(f.skinMask,side<0?0b0101:0b1010);
  const kick=f.strikeRoll*side;
  advance();
  assert.ok(f.bank*side>0&&Math.abs(f.strikeRoll)<kick);
  assert.equal(sounds.filter(e=>e==='break').length,1);
  assert.ok(m.site===ship&&!ship.disabled&&m.target===ship.aim);
  assert.ok(m.hits===0&&m.kills===0&&f.loadout.bombs===2);
});

test('ramming the canyon drone before completing the trace cannot clear the mission',()=>{
  const m=sortie(5),s=m.advance-18,d=direction(s);
  const {f,advance}=flight(m,{pos:along(s).toArray(),speed:m.speed+30,throttle:.55,hdg:Math.atan2(d.x,-d.z)*180/Math.PI});
  for(let i=0;i<270&&!f.failure;i++)advance();
  assert.ok(f.damage>0&&!f.crashed&&m.traceLost&&!m.done);
  assert.match(f.failure,/trace/i);
});
