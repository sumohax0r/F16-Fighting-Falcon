import test,{before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {connectAnalytics} from '../dist/analytics.js';
import {beginCombat,combat,finishCombat,combatEvent} from '../dist/ga-combat.js';
import {Flight,position} from '../dist/flight.js';
import {sortie,tick} from '../dist/missions.js';
import {attach,presets} from '../dist/payload.js';
import {launch,flyMissile,flyBomb} from '../dist/operations.js';
import {stepSalvo} from '../dist/air-salvo.js';
import {updateFree} from '../dist/practice.js';
import {createFormation} from '../dist/formation.js';

const original=globalThis.window,events=[];
const count=name=>events.filter(e=>e.name===name).length;
const params=name=>events.filter(e=>e.name===name).map(e=>e.data);
const silent=()=>{},ground=()=>0;
before(async()=>{
  globalThis.window={navigator:{},gtag(kind,name,{send_to,...data}){
    assert.equal(kind,'event');events.push({name,data});
  }};
  await connectAnalytics(async()=> 'G-TEST123456');
});
after(()=>{
  if(original===undefined)delete globalThis.window;else globalThis.window=original;
});
beforeEach(()=>{events.length=0});

function setup(id=0,plan=presets['Bombing run']){
  const f=new Flight({pos:[0,300,0],speed:221,throttle:.62,skinSeed:1},ground,silent);
  const m=sortie(id,{});
  attach(f,m,plan);
  return {f,m};
}

test('manual fire records live releases and contacts once, preserving store identity through mode changes',()=>{
  const {f,m}=setup(0,{tip:'missileLite',outer:'bombGlide',inner:'empty'});
  const advance=()=>{f.time+=.05;updateFree(f,m,.05,silent,silent,ground);combat(f,m)};
  beginCombat(f,m);
  m.freeAim=m.action=m.air=true;f.grounded=true;
  advance();assert.equal(events.length,0);
  f.grounded=false;m.action=true;advance();
  m.action=true;m.air=false;advance();
  const [round]=m.manualShots;
  assert.equal(count('missile_fired'),1);
  assert.equal(count('bomb_dropped'),1);
  assert.equal(params('missile_fired')[0].weapon_type,'missile_lite');
  assert.equal(params('bomb_dropped')[0].weapon_type,'bomb_glide');
  m.freeAim=false;
  round.age=30;
  for(let i=0;i<240;i++)advance();
  assert.equal(m.manualShots.length,0);
  const common={game_mode:'free_flight',mission_id:0,aim_mode:'manual'};
  assert.deepEqual(params('weapon_miss'),[{...common,weapon_type:'missile_lite',target_type:'none'}]);
  assert.deepEqual(params('weapon_impact'),[{...common,weapon_type:'bomb_glide',target_type:'water'}]);
  assert.equal(count('dogfight_start'),0);
  finishCombat(m,'exit');
});

test('Glacier Pursuit tracks the actual missile, ignores a depleted rail and closes one air fight',()=>{
  const {f,m}=setup(5);
  m.target=position(0,300,-440);m.loadout.missiles=1;
  beginCombat(f,m);
  m.aim=.25;combat(f,m);assert.equal(events.length,0);
  m.aim=.45;combat(f,m);
  f.time=2;
  launch(f,m,true,silent);launch(f,m,true,silent);
  for(let i=0;i<120;i++)flyMissile(f,m,1/60,ground);
  assert.equal(m.rockets[0].result,'hit');
  finishCombat(m,'complete');finishCombat(m,'exit');
  assert.deepEqual(events.map(e=>e.name),['dogfight_start','missile_fired','weapon_impact','dogfight_finish']);
  assert.deepEqual(params('weapon_impact')[0],{game_mode:'mission',mission_id:5,
    weapon_type:'missile',aim_mode:'guided',target_type:'drone'});
  assert.deepEqual(params('dogfight_finish')[0],{game_mode:'mission',mission_id:5,
    opponent_type:'drone',duration_seconds:2,outcome:'win'});
});

test('a salvo credits both impacts once, including when the second missile hits first',()=>{
  const {f,m}=setup(0,presets.Dogfight),results=[];
  beginCombat(f,m);
  for(const z of [-2300,-750]){
    m.target=position(0,300,z);
    launch(f,m,true,silent);
    const shot=m.rockets.at(-1);
    shot.track={pos:m.target,hostile:true};
    shot.dir.subVectors(m.target,shot.pos).normalize();
  }
  const sight=m.target=position(200,600,-4000);
  for(let i=0;i<420&&m.rockets.length;i++){
    f.time+=1/60;
    stepSalvo(f,m,1/60,ground,(shot,result)=>results.push([shot.serial,result]));
    assert.equal(m.target,sight);
  }
  finishCombat(m,'exit');
  assert.deepEqual(results,[[2,'hit'],[1,'hit']]);
  assert.equal(count('missile_fired'),2);
  assert.deepEqual(params('weapon_impact').map(p=>p.target_type),['aircraft','aircraft']);
  assert.equal(count('weapon_miss'),0);
});

test('guided bomb outcomes distinguish hitting the assigned ship from terrain masking it',()=>{
  const {f,m}=setup(7);
  m.target=position(0,18,-1640);
  Object.assign(m.ships[0],{hdg:0,speed:0});
  beginCombat(f,m);
  for(const height of [0,240]){
    launch(f,m,false,silent);
    for(let i=0;i<600;i++)flyBomb(f,m,1/60,()=>height);
    assert.equal(m.bomb.result,height?'miss':'hit');
  }
  finishCombat(m,'complete');
  assert.equal(count('bomb_dropped'),2);
  assert.equal(count('dogfight_start'),0);
  assert.deepEqual(params('weapon_impact').map(p=>p.target_type),['ship']);
  assert.deepEqual(params('weapon_miss').map(p=>p.target_type),['terrain']);
});

test('free flight counts only new defensive flare pairs and bridges short lock interruptions',()=>{
  const {f,m}=setup();
  m.enemies=m.sandbox=true;
  beginCombat(f,m);tick(f,m,0,silent,silent,ground);combat(f,m);
  assert.equal(events.length,0,'a distant spawn is not an engagement');
  // Complete an AI launch so the flare test follows a live moving round.
  m.foe.pos.set(0,300,2000);
  Object.assign(m.foe,{age:12,hdg:0,cool:0,commit:.999,confirmed:true});
  tick(f,m,.05,silent,silent,ground);
  assert.ok(m.incoming?.hostile);
  f.g=7;
  for(const t of [.1,.4,1.2,1.3]){
    f.time=t;tick(f,m,.05,silent,silent,ground);combat(f,m);combat(f,m);
  }
  assert.deepEqual(params('flares_deployed').map(e=>e.flare_count),[2,2]);
  m.incoming=null;m.threat=0;m.aim=0;f.time=4;combat(f,m);
  assert.equal(count('dogfight_finish'),0);
  f.time=10;combat(f,m);
  assert.equal(count('dogfight_start'),1);
  assert.equal(params('dogfight_finish')[0].outcome,'disengaged');
  m.threat=.7;combat(f,m);m.tags++;combat(f,m);
  assert.deepEqual(params('dogfight_finish').map(e=>e.outcome),['disengaged','loss']);
  finishCombat(m,'exit');
});

test('multiplayer consumes server sequences once, excludes AI and other pilots and never transmits their identifiers',async()=>{
  const {f,m}=setup(0,presets.Dogfight);
  const actor=(id,team,npc=false)=>({id,name:'Sensitive nickname',team,npc,life:1,alive:true,
    pos:[0,300,team==='red'?-1400:0],lock:0,cooldown:0,kills:0,deaths:0});
  const me=actor('private-pilot','blue'),ally=actor('private-wing','blue'),enemy=actor('private-bandit','red',true);
  const frame={match:1,time:1,actors:[me,ally,enemy],events:[],shots:[],scores:{blue:0,red:0}};
  const net={id:me.id,frame,room:{match:1},sample:()=>frame,send:silent,
    fire:async()=>{throw Error('sensitive connection failure')}};
  Object.assign(m,{online:true,sandbox:true,enemies:true,air:true,playerId:me.id});
  const formation=createFormation(net);
  const update=()=>{f.time+=.05;formation.update(f,m,.05,silent,silent);combat(f,m)};
  const push=(type,from,to)=>frame.events.push({id:frame.events.length+1,type,from:from.id,to:to.id,time:1,pos:to.pos});
  beginCombat(f,m);
  push('fire',ally,enemy);push('miss',ally,enemy);push('kill',enemy,ally);
  update();assert.equal(events.length,0);
  me.target=enemy.id;me.lock=1;m.action=true;update();await Promise.resolve();
  assert.equal(count('missile_fired'),0);
  me.lock=0;push('fire',enemy,me);push('miss',enemy,me);
  push('fire',me,enemy);push('miss',me,enemy);
  update();update();
  push('fire',me,enemy);push('kill',me,enemy);enemy.alive=false;frame.won=true;
  update();update();
  finishCombat(m,'complete');
  for(const [name,n] of Object.entries({missile_fired:2,weapon_impact:1,weapon_miss:1,
    dogfight_start:1,dogfight_finish:1,item_destroyed:1}))assert.equal(count(name),n,name);
  assert.ok(events.every(e=>e.data.game_mode==='multiplayer'&&e.data.mission_id===0));
  assert.equal(params('dogfight_start')[0].opponent_type,'ai');
  assert.equal(params('dogfight_finish')[0].outcome,'win');
  assert.doesNotMatch(JSON.stringify(events),/private-|sensitive|nickname/i);
});

test('a review, preview or finished sortie cannot report new rounds or flares',()=>{
  const {m,f}=setup();
  const launchOnce=()=>{m.freeAim=m.air=m.action=true;updateFree(f,m,.01,silent,silent,ground);combat(f,m)};
  launchOnce();
  beginCombat(f,m);finishCombat(m,'exit');launchOnce();
  m.flares.push({time:3});combat(f,m);
  assert.equal(events.length,0);
});

test('a guided terrain miss triggers the sandbox blast without double-counting a manual impact',()=>{
  const {f}=setup(),m=sortie(0,{enemies:true});
  attach(f,m,{tip:'missileHeavy'});
  const land=()=>25;
  beginCombat(f,m);
  tick(f,m,0,silent,silent,land);
  launch(f,m,true,silent);
  m.rockets[0].pos.y=25.1;m.rockets[0].dir.set(0,-1,0);
  for(let i=0;i<12;i++){
    f.time+=1/60;tick(f,m,1/60,silent,silent,land);combat(f,m);
  }
  assert.equal(m.impacts.length,1);
  assert.equal(count('missile_fired'),1);
  assert.equal(count('weapon_impact'),0);
  assert.deepEqual(params('weapon_miss'),[{mission_id:0,game_mode:'free_flight',weapon_type:'missile_heavy',
    aim_mode:'guided',target_type:'terrain'}]);
  finishCombat(m,'restart');
  assert.equal(params('dogfight_finish')[0].outcome,'restart');
});

test('a PvP missile against the local pilot counts only their flares, then one loss across a respawn',()=>{
  const me={id:'local',team:'blue',life:1,alive:true,lock:0,pos:[0,300,0],deaths:0,kills:0};
  const rival={...me,id:'other',team:'red',target:me.id,pos:[0,300,800]};
  const frame={actors:[me,rival],time:1,events:[{id:4,time:1,type:'fire',from:rival.id,to:me.id}],
    shots:[{id:3,from:rival.id,to:me.id,pos:[0,300,500],rot:[0,0,0,1]}]};
  const net={id:me.id,frame,send:silent,sample:()=>frame};
  function life(){
    const {f,m}=setup(),formation=createFormation(net);
    Object.assign(m,{online:true,playerId:me.id,sandbox:true,air:true});
    beginCombat(f,m);
    return {m,advance(){
      f.g=7;f.time+=.1;formation.update(f,m,.1,silent,silent);combat(f,m);
    }};
  }
  const first=life();
  first.advance();first.advance();
  Object.assign(me,{alive:false,deaths:1,respawn:5});
  frame.shots=[];frame.events.push({id:5,time:1,type:'kill',from:rival.id,to:me.id,pos:me.pos});
  first.advance();first.advance();
  finishCombat(first.m,'respawn');
  me.life=2;me.alive=true;
  const next=life();next.advance();next.advance();finishCombat(next.m,'exit');
  assert.deepEqual(events.map(e=>e.name),['dogfight_start','flares_deployed','dogfight_finish']);
  assert.equal(params('dogfight_start')[0].opponent_type,'player');
  assert.equal(params('dogfight_finish')[0].outcome,'loss');
  assert.equal(params('flares_deployed')[0].flare_count,2);
});

test('confirmed city hits count the building once with no air kill or base score',()=>{
  const {f,m}=setup();
  m.online=true;m.playerId='local';
  beginCombat(f,m);
  const impact={type:'baseCity',from:'local',kind:'bomb',id:15};
  combatEvent(m,impact,{});
  combatEvent(m,impact,{});
  combatEvent(m,{...impact,id:16,from:'other'},{});
  assert.equal(count('weapon_impact'),1);
  assert.equal(params('weapon_impact')[0].target_type,'building');
  assert.equal(count('item_destroyed'),1);
  assert.equal(params('item_destroyed')[0].item_type,'building');
  finishCombat(m,'exit');
});
