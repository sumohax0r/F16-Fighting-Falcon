import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {serviceAt} from '../dist/airfields.js';

const pilot=(id,team='blue')=>({id,name:'Pilot '+id,team});
const setup=(mode,players,options={})=>new Match({
  match:7,mode,players,scenario:'sea',separation:2000,...options
},()=>0);
const pose=(a,fields={})=>({...a,seq:a.seq+1,recovery:true,crashed:false,...fields});

for(const mode of ['coop','teams','dogfight','hill'])test(mode+' starts a late pilot in the assigned formation on life one',()=>{
  const players=[pilot('lead')],team=mode==='coop'?'blue':'red';
  if(mode!=='coop')players.push(pilot('enemy','red'));
  const incoming=pilot('wing',team);
  const side=team==='blue'?1:-1,z=1800+side*12092;
  // A ridge at the end of the initial eight-second approach.
  const game=new Match({match:7,mode,players,scenario:'low',separation:24000},
    (x,p)=>x===140&&p===z-side*1800?1600:0);
  game.step(20);
  assert.equal(game.canJoin(),true);
  assert.equal(game.addPilot(incoming),true);
  const wing=game.actors.get(incoming.id);
  assert.equal(wing.slot,1);
  assert.equal(wing.team,team);
  assert.deepEqual(wing.spawn,{pos:[140,1820,z],hdg:side>0?0:180,speed:221,throttle:.62});
  assert.deepEqual(wing.pos,wing.spawn.pos);
  assert.deepEqual([wing.life,wing.alive,wing.seq,wing.ammo,wing.kills,wing.deaths],[1,true,0,4,0,0]);
  assert.equal(wing.bombs,mode==='teams'?2:undefined);
  assert.equal(game.active(wing),false);
  game.step(10);
  assert.equal(game.state(wing.id,pose(wing)),true);
  assert.equal(game.active(wing),true);
  assert.equal(wing.npcReadyAt,game.time+8);
  if(mode==='coop')assert.equal(game.actors.size,3,'automatic AI strength stays fixed at launch');
});

test('a paused join preserves scores, damage, locks, missiles in flight and the clock',()=>{
  const game=setup('teams',[pilot('lead'),pilot('enemy','red'),pilot('wing')]);
  const [lead,enemy,wing]=game.actors.values();
  for(const a of [lead,enemy])assert.ok(game.state(a.id,pose(a)));
  game.down(wing,enemy);
  game.battle.hp.red-=4;
  game.step(.9);
  assert.ok(game.fire(lead.id,enemy.id,lead.life));
  game.paused=true;
  const before=structuredClone(game.frame());
  assert.ok(game.addPilot(pilot('late','red')));
  game.step(30);
  assert.equal(game.paused,true);
  const after=game.frame();
  assert.equal(after.actors.pop().id,'late');
  assert.equal(after.battle.bombs.late,2);
  delete after.battle.bombs.late;
  assert.deepEqual(after,before);
});

test('replacing a departed pilot avoids passing traffic and keeps carrier slots unique through rescue',()=>{
  const red=['one','two','three'].map(id=>pilot(id,'red'));
  const game=setup('teams',[pilot('lead'),...red]);
  const [,one,two,three]=game.actors.values();
  game.remove(two.id);
  game.step(1);
  assert.ok(game.state(one.id,pose(one,{pos:two.pos})));
  assert.ok(game.state(three.id,pose(three,{crashed:true})));
  assert.ok(game.addPilot(pilot('late','red')));
  const late=game.actors.get('late');
  assert.deepEqual([one.slot,late.slot,three.slot],[0,1,2]);
  assert.ok(late.pos[1]>=one.pos[1]+80);
  assert.ok(game.state(late.id,pose(late,{crashed:true})));
  game.down(one);
  game.step(12);
  const returned=[one,late,three];
  assert.ok(returned.every(a=>a.life===2&&serviceAt(a)==='carrier'));
  assert.equal(new Set(returned.map(a=>a.pos.join(','))).size,3);
});

test('only humans fill the ten seats and rejected joins leave the simulation intact',()=>{
  const game=setup('coop',[pilot('lead')],{aiCount:25,aiRespawn:0});
  const before=structuredClone(game.frame());
  for(const invalid of [pilot('lead'),pilot('npc0'),pilot('enemy','red'),pilot('bad','green')])
    assert.equal(game.addPilot(invalid),false);
  assert.deepEqual(game.frame(),before);
  for(let i=1;i<10;i++)assert.ok(game.addPilot(pilot('p'+i)));
  assert.equal(game.actors.size,35);
  assert.equal(game.canJoin(),false);
  assert.equal(game.addPilot(pilot('extra')),false);
  game.remove('p3');
  assert.equal(game.canJoin(),true);
  for(const a of game.actors.values())if(a.npc)game.down(a);
  assert.equal(game.won,true);
  const final=structuredClone(game.frame());
  assert.equal(game.canJoin(),false);
  assert.equal(game.addPilot(pilot('late')),false);
  assert.deepEqual(game.frame(),final);
});
