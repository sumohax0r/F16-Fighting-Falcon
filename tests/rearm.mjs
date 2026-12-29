import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {frameLine} from '../server/frames.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';
import {airport,carrier,gearY} from '../dist/airfields.js';
import {createFormation} from '../dist/formation.js';
import {Flight} from '../dist/flight.js';
import {sortie} from '../dist/missions.js';
import {waypoint,setWaypoint} from '../dist/navigation.js';
import {attach,presets,capacity} from '../dist/payload.js';
import {reloadWeapons} from '../dist/reload.js';

const dt=.125,ground=()=>0;
function setup(base){
  const players=[{id:'A',name:'Blue',team:'blue'},{id:'B',name:'Red',team:'red'}];
  const game=new Match({players,mode:'teams',scenario:'low',separation:2000,match:1},ground);
  const [blue,red]=game.actors.values();
  const pilot=base===carrier?red:blue;
  // Put each service fixture on final approach to its own field. The new
  // offshore station is outside the distance a jet can fly in eight seconds.
  if(base)pilot.pos=[base.x,base.y+150,base.z+800];
  function send(a,pose={}){
    assert.ok(game.state(a.id,{seq:a.seq+1,life:a.life,pos:a.pos,rot:a.rot,speed:a.speed,
      gear:a.gear,burner:0,crashed:false,...pose}));
  }
  function hold(ticks,pose={}){
    for(let i=0;i<ticks;i++){game.step(dt);send(pilot,pose)}
  }
  return {game,blue,red,pilot,send,hold};
}
function snapshot(game){
  const frame=game.frame();
  const restored=unpackFrame(JSON.parse(frameLine(frame,true)).compact);
  assert.deepEqual(restored,JSON.parse(frameLine(frame,false)).frame);
  return restored;
}
// Match the client's tenth-metre pose precision.
const stopped=base=>({pos:[base.x,Math.round((base.y+gearY)*10)/10,base.z],gear:1,speed:0});

test('an arrested jet waits for the host refill, then tows without a second resupply',()=>{
  const {game,pilot,send}=setup(carrier);
  game.step(8);
  const pose=stopped(carrier);
  pose.pos[2]+=55;
  pilot.ammo=pilot.bombs=0;
  send(pilot,pose);
  const net={id:pilot.id,frame:snapshot(game),sample:()=>net.frame,send(){}};
  const formation=createFormation(net),silent=()=>{};
  const f=new Flight({...pose,throttle:0,grounded:true},ground,silent);
  const m=Object.assign(sortie(0,{}),{online:true,sandbox:true,playerId:pilot.id});
  attach(f,m,presets.Dogfight);
  Object.assign(f,{fuel:0,dry:true,arrested:true,deckHold:true});
  function advance(n){
    for(let i=0;i<n;i++){
      for(let j=0;j<15;j++)f.step(dt/15,{},false);
      game.step(dt);
      send(pilot,{pos:f.pos.toArray(),speed:f.speed,onShuttle:f.arrested&&f.catReady});
      net.frame=snapshot(game);
      formation.update(f,m,dt,silent,silent);
    }
  }
  advance(39);
  assert.equal(m.code,'BASE');
  assert.ok(f.dry&&!f.tow&&!f.catReady);
  advance(1);
  assert.ok(f.catReady&&!f.dry);
  assert.equal(f.fuel,capacity(m.loadout));
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[4,2]);
  advance(1);
  assert.ok(f.tow);
  advance(120);
  assert.equal(pilot.refills,1);
  assert.ok(f.catAligned&&f.speed===0);
  assert.equal(m.code,'LAUNCH');
  for(let i=0;i<90;i++)f.step(1/120,{throttle:1},false);
  assert.ok(f.catapult&&!f.arrested);
});

test('a visiting blue jet can clear the red deck without receiving enemy supplies',()=>{
  const {game,blue,send}=setup();
  game.step(8);
  const pose=stopped(carrier),silent=()=>{};
  blue.pos=pose.pos;blue.ammo=blue.bombs=0;
  send(blue,pose);
  const net={id:blue.id,frame:snapshot(game),sample:()=>net.frame,send(){}};
  const formation=createFormation(net);
  const f=new Flight({...pose,throttle:0,grounded:true},ground,silent);
  const m=Object.assign(sortie(0,{}),{online:true,sandbox:true,playerId:blue.id});
  attach(f,m,presets.Dogfight);
  Object.assign(f,{fuel:220,arrested:true,deckHold:true});
  formation.update(f,m,dt,silent,silent);
  assert.ok(f.catReady);
  assert.equal(f.fuel,220);
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[0,0]);
  assert.match(m.text,/No resupply/);
  f.step(1/120,{},false);
  assert.ok(f.tow);
});

test('four confirmed launches exhaust a life, rejected launches cost nothing',()=>{
  const {game,blue,red,send}=setup();
  const launch=()=>game.fire(blue.id,red.id,blue.life);
  assert.equal(blue.ammo,4);
  function engage(ticks){
    for(let i=0;i<ticks;i++){
      send(blue,{ammo:4,refills:8,service:5}); // The server owns the magazine.
      send(red);game.step(dt);
    }
  }
  engage(8);
  for(let left=3;left>=0;left--){
    assert.equal(blue.lock,1);
    assert.ok(launch());
    assert.equal(launch(),false);
    assert.equal(snapshot(game).actors[0].ammo,left);
    engage(64); // Permit the target to respawn and reacquire.
  }
  assert.equal(blue.kills,4);
  assert.equal(blue.cooldown,0);
  assert.equal(blue.ammo,0);
  assert.equal(blue.refills,0);
  assert.equal(blue.lock,0);
  assert.equal(launch(),false);
  assert.equal(red.ammo,4);
  game.down(blue);game.step(5);
  assert.equal(blue.life,2);
  assert.equal(blue.ammo,4);
  assert.equal(blue.service,0);
  assert.equal(blue.refills,0);
});

test('a ground flag cannot replace pavement, landing height, gear and a stop',()=>{
  const field=stopped(airport),deck=stopped(carrier);
  for(const pose of [
    {...field,pos:[airport.x,airport.y+gearY+1,airport.z]},
    {...field,pos:[airport.x,airport.y,airport.z]},
    {...field,pos:[airport.x+60,airport.y+gearY,200]}, // grass
    {...deck,pos:[carrier.x,carrier.y+gearY,carrier.z+carrier.halfLength+2]},
    {...deck,gear:.5},{...field,speed:2}
  ]){
    const {game,pilot,send,hold}=setup(pose.pos[0]===carrier.x?carrier:airport);
    game.step(8);pilot.ammo=0;
    send(pilot,{...pose,grounded:true});
    hold(48,{...pose,grounded:true,ammo:4,service:5});
    assert.deepEqual([pilot.ammo,pilot.service,pilot.refills],[0,0,0]);
  }
});

test('moving or pausing pose updates breaks the five-second service interval',()=>{
  const {game,blue,send,hold}=setup();
  game.step(8);blue.ammo=1;
  send(blue,stopped(airport));hold(32);
  assert.equal(blue.service,4);
  game.step(dt);send(blue,{speed:5});
  assert.equal(blue.service,0);
  game.step(dt);send(blue,{speed:0});hold(32);
  assert.equal(blue.service,4);
  // Replaying stale packets for a second must not advance a pit stop.
  hold(8,{seq:blue.seq});
  send(blue);
  assert.equal(blue.service,0);
  hold(39);
  assert.equal(blue.ammo,1);
  hold(1);
  assert.equal(blue.ammo,4);
  assert.equal(blue.refills,1);
});

for(const [name,base] of Object.entries({airport,carrier})){
  test(name+' honors fuel-only stops even while showing the respawn launch cue',()=>{
    const {game,pilot,send,hold}=setup(base);
    game.step(8);
    pilot.life=2;
    const pose=stopped(base);
    send(pilot,pose);
    const net={id:pilot.id,frame:snapshot(game),sample:()=>net.frame,send(){}};
    const formation=createFormation(net);
    const f=new Flight({...pose,throttle:0,grounded:true},ground,()=>{});
    const m=Object.assign(sortie(0,{}),{online:true,sandbox:true,playerId:pilot.id});
    attach(f,m,presets.Dogfight);
    f.fuel=700;
    function draw(){
      net.frame=snapshot(game);
      formation.update(f,m,dt,()=>{},()=>{});
    }
    hold(39);draw();
    assert.equal(m.code,'LAUNCH');assert.equal(f.fuel,700);
    hold(1);draw();
    assert.equal(pilot.ammo,4);assert.equal(pilot.refills,1);
    assert.equal(f.fuel,capacity(m.loadout));
    f.fuel-=20;f.time=9;draw();
    assert.equal(f.fuel,capacity(m.loadout)-20);
  });

  test(name+' compact snapshots rearm and refuel the client exactly once per stop',()=>{
    const {game,pilot,send,hold}=setup(base);
    game.step(8);pilot.ammo=pilot.bombs=0;
    const pose=stopped(base);
    send(pilot,pose);
    const sounds=[],messages=[],play=s=>sounds.push(s),toast=s=>messages.push(s);
    const net={id:pilot.id,frame:snapshot(game),sample:()=>net.frame,send(){},
      fire(){assert.fail('No launches during service')}};
    const formation=createFormation(net);
    const f=new Flight({...pose,throttle:0,grounded:true},ground,play);
    const m=Object.assign(sortie(0,{}),{online:true,sandbox:true,playerId:pilot.id});
    attach(f,m,presets.Dogfight);f.fuel=0;f.dry=true;
    function render(){
      net.frame=snapshot(game);
      m.action=true;
      formation.update(f,m,dt,play,toast);
    }
    render();render();
    assert.equal(m.code,'RTB');
    assert.equal(m.loadout.missiles,0);
    assert.equal(reloadWeapons(f,m,play,toast),false);
    assert.equal(m.loadout.missiles,0);
    assert.deepEqual(waypoint(f).toArray(),[base.x,base.y,base.z]);
    assert.equal(messages.filter(s=>s.includes('Weapons empty')).length,1);
    if(base===carrier)setWaypoint(f,20,900,40);
    hold(39);render();
    assert.equal(m.code,'BASE');
    assert.ok(m.ratio>0&&m.ratio<1);
    assert.equal(f.fuel,0);
    assert.equal(m.loadout.missiles,0);
    assert.equal(pilot.refills,0);
    hold(1);render();
    assert.equal(pilot.service,5);
    assert.equal(pilot.refills,1);
    assert.equal(game.events.filter(e=>e.type==='resupply').length,1);
    assert.equal(m.loadout.missiles,4);
    assert.equal(m.loadout.bombs,2);
    assert.equal(m.ratio,1);
    assert.equal(f.fuel,capacity(m.loadout));
    assert.equal(f.dry,false);
    // Clear the auto-generated route only. Keep a pilot's replacement mark.
    if(base===carrier)assert.deepEqual(waypoint(f).toArray(),[20,40,900]);
    else assert.equal(waypoint(f),undefined);
    f.fuel-=22;
    render();hold(48);render();
    assert.equal(pilot.refills,1);
    assert.equal(f.fuel,capacity(m.loadout)-22);
    assert.equal(sounds.filter(s=>s==='select').length,1);
    assert.equal(messages.filter(s=>s.includes('Refueled')).length,1);
    // Depart, then stop a second time. Only the new completion refuels.
    hold(1,{speed:6});render();
    assert.equal(pilot.service,0);
    assert.notEqual(m.code,'BASE');
    hold(1,{speed:0});hold(40);render();
    assert.equal(pilot.refills,2);
    assert.equal(f.fuel,capacity(m.loadout));
    assert.equal(sounds.filter(s=>s==='select').length,2);
  });
}
