import test from 'node:test';
import assert from 'node:assert/strict';
import {NM,position} from '../dist/flight.js';
import ferry from '../dist/ferry.js';

function escort(difficulty=0,flags={}){
  const m={difficulty,path:ferry.spec.route.map(p=>position(...p))};
  const s={actors:[],flags},f={pos:position(),forward:position(0,0,-1),time:0};
  ferry.prepare(m,s);
  function hold(seconds,west=0,action=false){
    for(let i=0;i<4*seconds&&!m.done&&!f.failure;i++){
      f.time+=.25;
      f.pos.copy(s.groups?s.berth:s.ship.pos).setY(800);
      f.pos.x-=west*NM;
      m.action=action;m.button='';m.ready=false;m.aim=0;
      ferry.tick(f,m,.25,()=>{},()=>{},()=>0,s);
    }
  }
  return {m,s,hold};
}

test('decoy cue measures the remaining distance and corrects an overshoot',()=>{
  const {m,s,hold}=escort();
  hold(60.25);
  assert.match(m.text,/1\.20 NM west/);
  hold(.25,.5);
  assert.match(m.text,/0\.70 NM west/);
  hold(2,1.4);
  assert.equal(m.aim,.5);
  hold(.25,3.2);
  assert.match(m.text,/Return within 3 NM of ferry/);
  assert.equal(s.divert,0);
  hold(3.75,1.4);
  assert.equal(m.ready,false);
  hold(.25,1.4);
  assert.equal(m.ready,true);
  hold(.25,1.4,true);
  hold(480);
  assert.ok(m.done&&s.clean);
  assert.match(s.reward,/diverted every patrol with decoys/);
  assert.equal(m.text,'All 86 ashore');
});

test('Kite covering a patrol saves the ferry without counting as a decoy',()=>{
  const {m,s,hold}=escort(0,{lighthouse:true});
  hold(590,1.4);
  assert.ok(m.done&&s.clean);
  assert.match(s.reward,/0\/1 patrols diverted/);
});

test('a shuttle checkpoint points at the pier and pauses the next group during a patrol',()=>{
  const {m,s,hold}=escort(1,{ashore:44,shuttle:true,stranded:60});
  assert.equal(m.target,s.berth);
  hold(.25,4);
  assert.match(m.text,/Rejoin pier/);
  hold(1);
  assert.match(m.text,/66 ashore in 0:29/);
  hold(11);
  hold(1,3.2);
  assert.match(m.text,/Return within 3 NM of pier/);
  assert.match(s.status,/PATROL 3\/3/);
  hold(4,1.4,true);
  hold(.25);
  assert.match(m.text,/66 ashore in 0:18/);
  hold(50);
  assert.ok(m.done&&s.flags.rescued);
  assert.match(s.reward,/1\/1 patrols diverted/);
  assert.doesNotMatch(s.reward,/every patrol/);
});
