import test from 'node:test';
import assert from 'node:assert/strict';
import {battleBrief,battleCue,battleResult,updateBattleHud} from '../dist/battle-hud.js';

const game=()=>({online:true,team:'blue',scores:{blue:12,red:8},
  battle:{hp:{blue:44,red:36},maxHp:60,limit:40,winner:null,reason:null}});

test('brief and team-specific result reflect both paths to victory',()=>{
  const {scores,battle}=game();
  assert.match(battleBrief(),/40 points/);
  assert.match(battleBrief(),/15<\/b> Bombs destroy a base/);
  assert.match(battleBrief(),/4 missile hits/);
  assert.equal(battleResult(battle,scores,'red'),null);
  battle.reason='base';battle.winner='blue';
  assert.deepEqual(battleResult(battle,scores,'red'),{
    winner:'blue',title:'Defeat',detail:'Red carrier destroyed',score:'Red 8  /  Blue 12'});
  assert.equal(battleResult(battle,scores,'blue').title,'Victory');
  battle.reason='points';battle.winner='red';scores.red=40;
  assert.equal(battleResult(battle,scores,'red').detail,'Red reached 40 points');
  assert.equal(battleResult(battle,scores).title,'Red wins');
});

test('the aiming cue distinguishes a projected impact, a range limit and an unavailable weapon',()=>{
  const m={baseMode:'missile',baseCue:{y:900},target:{y:20},prediction:{time:5},loadout:{missiles:1}};
  assert.equal(battleCue(m),'AIM');
  m.baseCue.y=20;assert.equal(battleCue(m),'IMPACT  5.0 S');
  m.ready=true;assert.equal(battleCue(m),'FIRE  5.0 S');
  m.ready=false;m.cooldown=1.6;
  assert.equal(battleCue(m),'WAIT 1.6 S');
  m.loadout.missiles=0;
  assert.equal(battleCue(m),'EMPTY');
});

function element(){
  const classes=new Set();
  return {children:[],dataset:{},style:{removeProperty(name){delete this[name]}},
    classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),
      contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)},
    setAttribute(name,value){this[name]=value},
    append(...kids){for(const kid of kids){
      if(typeof kid==='object')kid.parentElement=this;
      this.children.push(kid);
    }},
    after(kid){this.parentElement.append(kid)},
    remove(){this.parentElement.children=this.parentElement.children.filter(kid=>kid!==this)}
  };
}

test('scoreboard joins mid-battle, updates both gauges in place, survives a crash and clears on co-op',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>previous?Object.defineProperty(globalThis,'document',previous):delete globalThis.document);
  globalThis.document={createElement:element};
  const flight=element(),task=element(),duel=element(),badge=element();
  flight.append(task);task.append(duel);duel.append(badge);
  flight.querySelector=()=>duel;duel.querySelector=()=>badge;
  const m=game();
  updateBattleHud(flight,m);
  assert.ok(flight.classList.contains('baseBattle'));
  assert.equal(badge.textContent,'TO\n40');
  const [red,blue]=task.children[1].children,overlay=flight.children[1];
  assert.equal(red.children[1].textContent,'60%');
  assert.equal(blue.children[1].textContent,'73%');
  assert.equal(overlay.hidden,true);
  m.battle.hp.red=12;
  updateBattleHud(flight,m);
  assert.equal(task.children.length,2);assert.equal(flight.children.length,2);
  assert.ok(red.classList.contains('critical'));
  assert.equal(red.children[2].children[0].style.transform,'scaleX(0.2)');
  m.battle.hp.red=0;m.battle.winner='blue';m.battle.reason='base';m.scores.blue=30;
  flight.classList.add('wreck');
  updateBattleHud(flight,m);
  assert.equal(overlay.hidden,false);
  assert.deepEqual(overlay.children.map(kid=>kid.textContent),['Victory','Red carrier destroyed','Red 8  /  Blue 30']);
  updateBattleHud(flight,game());
  assert.equal(overlay.hidden,true);
  assert.ok(!red.classList.contains('critical'));
  updateBattleHud(flight,{online:true,scores:{red:0,blue:0}});
  assert.equal(task.children.length,1);assert.equal(flight.children.length,1);
  assert.ok(!flight.classList.contains('baseBattle'));
  assert.equal(badge.textContent,'VS');
});

test('air contests replace base health with the objective, score limit and final result',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>previous?Object.defineProperty(globalThis,'document',previous):delete globalThis.document);
  globalThis.document={createElement:element};
  const flight=element(),task=element(),duel=element(),badge=element();
  flight.append(task);task.append(duel);duel.append(badge);
  flight.querySelector=()=>duel;duel.querySelector=()=>badge;
  const m={online:true,team:'blue',scores:{blue:24,red:31},hillCue:'In 1.4 km',
    contest:{mode:'hill',control:'contested',limit:60}};
  updateBattleHud(flight,m);
  assert.equal(badge.textContent,'TO\n60');
  assert.match(task.children[1].textContent,/Zone · contested · In 1.4 km/);
  m.contest.winner='red';m.scores.red=60;m.holdSeconds=19;m.kills=0;
  updateBattleHud(flight,m);
  assert.deepEqual(flight.children[1].children.map(kid=>kid.textContent),
    ['Defeat','Red held the zone for 60 seconds','Red 60  /  Blue 24\nYou held 19 s · 0 kills']);
  m.contest={mode:'dogfight',limit:5};m.scores={blue:0,red:0};
  updateBattleHud(flight,m);
  assert.equal(task.children.length,2);assert.equal(flight.children.length,2);
  assert.equal(badge.textContent,'TO\n5');
  assert.equal(task.children[1].textContent,'Team Dogfight · First to 5');
  assert.equal(flight.children[1].hidden,true);
});
