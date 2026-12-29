import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {packFrame} from '../server/frames.mjs';
import {createMultiplayer,unpackFrame} from '../dist/multiplayer-client.js';
import {airport,carrier} from '../dist/airfields.js';
import {Flight} from '../dist/flight.js';
import {attach,presets,remaining,weight} from '../dist/payload.js';
import {sortie,tick} from '../dist/missions.js';
import {createFormation} from '../dist/formation.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {waypoint} from '../dist/navigation.js';
import {connectAnalytics} from '../dist/analytics.js';
import {beginCombat,finishCombat} from '../dist/ga-combat.js';

const ground=()=>0;
function sortieAt(team='blue'){
  const players=[{id:'A',name:'P1',team:'blue'},{id:'B',name:'P2',team:'red'}];
  const game=new Match({mode:'teams',players,match:1,scenario:'low',separation:4000},ground);
  const me=game.actors.get(team==='blue'?'A':'B');
  const base=team==='blue'?carrier:airport;
  const x=base.x,z=base.z+775;
  const sounds=[],messages=[],targets=[],launches=[];
  const play=key=>sounds.push(key),toast=text=>messages.push(text);
  const f=new Flight({pos:[x,base.y+78.48,z],speed:200,throttle:.5},ground,play);
  const m=Object.assign(sortie(0,{}),{playerId:me.id,online:true,air:true,enemies:true,heard:true,sandbox:true});
  attach(f,m,presets.Dogfight);
  me.pos=f.pos.toArray();
  const pose=(p,target=null)=>({seq:me.seq+1,life:me.life,pos:p.pos.toArray(),rot:p.rot.toArray(),
    speed:p.speed,gear:p.gear,burner:0,crashed:false,target});
  const snapshot=()=>unpackFrame(packFrame(game.frame()));
  const net={id:me.id,frame:snapshot(),room:{match:1},sample:()=>net.frame,
    send(p,target){targets.push(target);assert.ok(game.state(me.id,pose(p,target)))},
    fire(mark,p){
      assert.equal(p,f);
      launches.push(mark);
      assert.ok(game.fire(me.id,mark,me.life,pose(p,mark)));
      return Promise.resolve();
    }};
  const formation=createFormation(net);
  const camera=createWeaponCamera(ground);
  function draw(held=false,dt=.05){
    f.time+=dt;
    game.step(dt);
    net.frame=snapshot();
    camera.before(f,m,{fireHeld:held},dt);
    tick(f,m,dt,play,toast,ground);
    formation.update(f,m,dt,play,toast);
    camera.after(f,m,dt);
  }
  draw();
  return {f,m,me,game,draw,pose,net,camera,targets,launches,sounds,messages};
}

test('team matches ignore Free Flight NOVA stores and client-supplied blast claims',()=>{
  for(const offset of [0,95]){
    const {f,m,me,game,draw,pose}=sortieAt();
    const saved={...presets.Dogfight,inner:'bombNova'};
    attach(f,m,saved);
    f.pos.x+=offset;
    m.chooseWeapon=true;draw();
    assert.equal(m.loadout.inner,'bomb');
    assert.equal(saved.inner,'bombNova');
    const release={...pose(f,'base:bomb'),loadout:saved,store:'bombNova',damageScale:2};
    assert.equal(game.fire(me.id,'base:bombNova',me.life,release),false);
    assert.equal(me.bombs,2);
    assert.ok(game.fire(me.id,'base:bomb',me.life,release));
    draw();
    assert.equal(m.manualShots[0].store,'bomb');
    assert.equal(m.loadout.bombs,1);
    for(let i=0;i<100;i++)draw();
    assert.equal(m.battle.hp.red,offset?60:56);
    assert.equal(m.scores.blue,offset?0:2);
    assert.equal(m.novaBlasts?.length??0,0);
  }
});

test('team bomb sight releases over a real carrier, follows the round and consumes one confirmation',()=>{
  const {f,m,draw,camera,targets,launches,sounds,messages}=sortieAt();
  assert.equal(m.baseMode,'air');
  assert.equal(m.targetId,'B');
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[4,2]);
  const start=weight(m.loadout,f.fuel);
  m.chooseWeapon=true;draw();
  assert.equal(m.baseMode,'bomb');
  assert.equal(targets.at(-1),'base:bomb');
  assert.equal(m.targetId,null);
  assert.equal(m.target.z,carrier.z);
  assert.ok(m.baseCue.hit&&m.prediction.point.isVector3);
  assert.ok(m.ready&&m.prediction.time===4);
  m.action=true;draw(true);
  assert.equal(m.shots,0,'wait for room confirmation');
  m.action=true;draw(true);
  assert.deepEqual(launches,['base:bomb']);
  const [round]=m.manualShots;
  assert.ok(round.pos.isVector3&&round.rot.isQuaternion);
  assert.equal(round.kind,'bomb');
  assert.equal(m.shots,1);
  assert.equal(m.loadout.missiles,4);
  assert.equal(remaining(m.loadout,'inner'),1);
  assert.equal(start-weight(m.loadout,f.fuel),230);
  for(let i=0;i<10;i++)draw(true);
  assert.equal(m.manualShots[0],round);
  assert.equal(camera.phase,'flight');
  assert.ok(round.pos.y<f.pos.y);
  for(let i=0;i<73;i++)draw(true);
  assert.equal(camera.phase,'impact');
  assert.equal(m.manualShots.length,0);
  assert.equal(m.impacts.length,1);
  assert.equal(m.impacts[0].serial,round.id);
  assert.equal(m.impacts[0].kind,'ship');
  assert.equal(m.battle.hp.red,56);
  assert.equal(m.scores.blue,2);
  assert.equal(sounds.filter(s=>s==='storeRelease').length,1);
  assert.equal(messages.filter(s=>s.startsWith('Carrier hit')).length,1);
});

test('a missile uses the enemy runway, requires retracted gear and shares air ammunition',()=>{
  const {f,m,draw,launches,targets,sounds}=sortieAt('red');
  m.chooseWeapon=true;draw();
  f.gear=1;m.chooseWeapon=m.action=true;draw();
  assert.equal(m.baseMode,'missile');
  assert.match(m.text,/Retract gear/);
  assert.equal(launches.length,0);
  f.gear=0;
  f.rot.setFromAxisAngle(f.right,-Math.atan((f.pos.y-airport.y)/(f.pos.z-airport.z)));
  f.forward.set(0,0,-1).applyQuaternion(f.rot);
  draw();assert.equal(m.ready,true);
  assert.equal(m.target.z,airport.z);
  m.action=true;draw();draw();
  assert.deepEqual(launches,['base:missile']);
  assert.equal(m.manualShots[0].kind,'missile');
  assert.equal(m.rockets.length,0);
  assert.equal(m.incoming,null);
  assert.equal(sounds.filter(s=>s==='missile').length,1);
  m.chooseWeapon=true;draw();
  assert.equal(m.baseMode,'air');
  assert.equal(targets.at(-1),'A');
  assert.equal(m.prediction,null);
  assert.equal(m.baseCue,null);
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[3,2]);
  for(let i=0;i<24;i++)draw();
  assert.equal(m.battle.hp.blue,59);
  assert.equal(m.impacts[0].kind,'terrain');
});

test('an off-target bomb can miss, then empty racks route home across the bay',()=>{
  const {m,f,me,draw,launches,messages,camera}=sortieAt();
  me.ammo=0;me.bombs=1;
  draw();assert.match(m.text,/Switch to bombs/);
  f.pos.x+=95;
  m.chooseWeapon=true;draw();
  assert.equal(m.ready,false);
  assert.match(m.text,/Align left/);
  m.action=true;draw(true);
  assert.deepEqual(launches,['base:bomb']);
  for(let i=0;i<100;i++)draw(true);
  assert.equal(m.impacts.length,1);
  assert.equal(m.impacts[0].kind,'water');
  assert.equal(m.impacts[0].pos.y,0);
  assert.equal(camera.phase,'impact');
  assert.equal(camera.impactScale,m.impacts[0].scale);
  assert.equal(m.code,'RTB');
  assert.equal(m.battle.hp.red,60);
  assert.deepEqual(waypoint(f).toArray(),[airport.x,airport.y,airport.z]);
  assert.equal(messages.filter(s=>s.startsWith('Weapons empty')).length,1);
  assert.equal(messages.filter(s=>s==='Bomb missed').length,1);
});

test('both clients get their own result sound once, with no co-op message over the result',()=>{
  for(const team of ['blue','red']){
    const {game,m,sounds,messages,draw}=sortieAt(team);
    game.won=true;game.battle.winner='red';game.battle.reason='base';game.battle.hp.blue=0;
    m.action=true;draw();draw();
    assert.equal(m.formationWon,true);
    assert.equal(m.code,team==='red'?'WON':'LOST');
    assert.equal(sounds.filter(s=>s===(team==='red'?'complete':'alert')).length,1);
    assert.equal(messages.length,0);
  }
});

test('fire carries the current unrounded sight pose even inside the normal send interval',async t=>{
  const {f,game,me}=sortieAt();
  me.seq=0;
  const room={match:1,phase:'playing',mode:'teams',version:1,players:[me]};
  const net=createMultiplayer();
  const packets=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    if(path.endsWith('/create'))
      return Response.json({room,id:me.id,token:'local',compact:packFrame(game.frame())});
    if(path.endsWith('/stream'))return new Response(new ReadableStream({
      start(controller){options.signal.addEventListener('abort',()=>controller.close())}
    }));
    if(!path.endsWith('/leave'))packets.push(JSON.parse(options.body));
    return new Response(null,{status:204});
  });
  try{
    await net.create('Local',{mode:'teams'});
    net.send(f,'base:bomb');
    f.speed+=.375;
    f.pos.z-=8.762;
    await net.fire('base:bomb',f);
    const [state,release]=packets;
    assert.equal(release.pose.seq,state.seq+1);
    assert.equal(release.pose.speed,f.speed);
    assert.deepEqual(release.pose.pos,f.pos.toArray());
    assert.ok(game.state(me.id,state));
    assert.ok(game.fire(me.id,release.target,release.life,release.pose));
    assert.equal(me.bombs,1);
  }finally{await net.leave()}
});

test('base events report only accepted local shots once, with no dogfight or player identifiers',async()=>{
  const original=globalThis.window,reported=[];
  const {m,f,draw}=sortieAt();
  globalThis.window={navigator:{},gtag:(_,name,params)=>reported.push({name,params})};
  try{
    await connectAnalytics(async()=> 'G-TEST123456');
    beginCombat(f,m);
    m.chooseWeapon=m.action=true;draw();
    for(let i=0;i<85;i++)draw();
    finishCombat(m,'exit');
    assert.deepEqual(reported.map(e=>e.name),['game_open','bomb_dropped','weapon_impact']);
    assert.deepEqual(reported.at(-1).params,{send_to:'G-TEST123456',game_mode:'multiplayer',
      mission_id:0,weapon_type:'bomb',aim_mode:'manual',target_type:'ship'});
  }finally{
    if(original===undefined)delete globalThis.window;
    else globalThis.window=original;
  }
});
