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
import {attach,presets,capacity,remaining} from '../dist/payload.js';
import {reloadWeapons} from '../dist/reload.js';

const dt=.125,ground=()=>0;
function setup(base,mode='teams'){
  const players=[{id:'A',name:'Blue',team:'blue'},{id:'B',name:'Red',team:'red'}];
  const game=new Match({players,mode,scenario:'low',separation:2000,match:1},ground);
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

function arrestedClient(){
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
  Object.assign(f,{fuel:0,dry:true,arrested:true});
  f.parkOnDeck();
  function advance(n,input={}){
    for(let i=0;i<n;i++){
      for(let j=0;j<15;j++)f.step(dt/15,input,false);
      game.step(dt);
      send(pilot,{pos:f.pos.toArray(),speed:f.speed,onShuttle:f.arrested&&f.catReady});
      net.frame=snapshot(game);
      formation.update(f,m,dt,silent,silent);
    }
  }
  return {advance,pilot,f,m};
}

test('an arrested jet waits for the host refill, then tows without a second resupply',()=>{
  const {advance,pilot,f,m}=arrestedClient();
  advance(20);
  assert.ok(!f.dry&&!f.tow&&!f.catReady);
  assert.equal(f.fuel,capacity(m.loadout)*.5);
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[2,1]);
  advance(19);
  assert.equal(m.code,'BASE');
  assert.ok(f.fuel<capacity(m.loadout)&&!f.tow&&!f.catReady);
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[3,2]);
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

test('holding power to leave at half service cannot launch the jet or earn more stores',()=>{
  const {advance,pilot,f,m}=arrestedClient();
  advance(15);
  advance(6,{throttle:1});
  assert.ok(f.catReady&&!f.catapult);
  assert.equal(m.code,'LAUNCH');
  assert.equal(f.fuel,capacity(m.loadout)*.5);
  advance(120,{throttle:1});
  assert.ok(f.catAligned&&f.deckHold&&!f.catapult);
  assert.equal(pilot.refills,0);
  assert.equal(f.fuel,capacity(m.loadout)*.5);
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[2,1]);
  advance(2);
  advance(6,{throttle:1});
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

test('both home bases fit one store at a time and publish each mount over the existing wire format',()=>{
  for(const field of [airport,carrier]){
    const {game,pilot,send}=setup(field);
    game.step(8);
    pilot.ammo=pilot.bombs=0;
    send(pilot,stopped(field));
    const sequence=[];
    for(let tick=1;tick<=100;tick++){
      game.step(.05);
      send(pilot,{ammo:4,bombs:2,refills:4,service:5});
      const frame=snapshot(game),a=frame.actors.find(a=>a.id===pilot.id);
      const current=[a.ammo,frame.battle.bombs[pilot.id]];
      assert.equal(current[0]+current[1],Math.floor(tick*6/100));
      if(current[0]+current[1]>sequence.length)sequence.push(current);
      if(tick===50)assert.equal(a.service,2.5);
      assert.equal(a.refills,Number(tick===100));
      assert.equal(game.events.filter(e=>e.type==='resupply').length,a.refills);
    }
    assert.deepEqual(sequence,[[1,0],[1,1],[2,1],[3,1],[3,2],[4,2]]);
  }
});

test('departing at half service keeps exactly the completed mounts, including after a tow',()=>{
  for(const field of [airport,carrier]){
    const {game,pilot,send,hold}=setup(field);
    game.step(8);pilot.ammo=pilot.bombs=0;
    send(pilot,stopped(field));hold(20);
    assert.deepEqual([pilot.ammo,pilot.bombs,pilot.service],[2,1,2.5]);
    assert.equal(game.fire(pilot.id,'base:bomb',pilot.life),false);
    assert.equal(game.fire(pilot.id,'base:missile',pilot.life),false);
    if(field===carrier)hold(48,{onShuttle:true});
    hold(48,{speed:15});
    assert.deepEqual([pilot.ammo,pilot.bombs,pilot.service,pilot.refills],[2,1,0,0]);
    assert.equal(game.events.some(e=>e.type==='resupply'),false);
    hold(1,{speed:0});hold(20);
    assert.deepEqual([pilot.ammo,pilot.bombs,pilot.service],[3,1,2.5]);
    hold(20);
    assert.deepEqual([pilot.ammo,pilot.bombs,pilot.service,pilot.refills],[4,2,5,1]);
  }
});

test('every partially stocked loadout fills only its empty stations, even on sparse pose updates',()=>{
  for(let ammo=0;ammo<=4;ammo++)for(let bombs=0;bombs<=2;bombs++){
    const {game,pilot,send}=setup(airport);
    game.step(8);Object.assign(pilot,{ammo,bombs});
    send(pilot,stopped(airport));
    for(let step=1;step<=10;step++){
      const lastAmmo=pilot.ammo,lastBombs=pilot.bombs;
      game.step(.5);send(pilot);
      assert.ok(pilot.ammo>=lastAmmo&&pilot.ammo<=4);
      assert.ok(pilot.bombs>=lastBombs&&pilot.bombs<=2);
      assert.equal(pilot.ammo+pilot.bombs,ammo+bombs+Math.floor((6-ammo-bombs)*step/10));
      assert.equal(pilot.refills,Number(step===10));
    }
  }
});

test('a partial reload cannot carry service time to another life',()=>{
  const {game,pilot,send,hold}=setup(airport);
  game.step(8);pilot.ammo=pilot.bombs=0;
  send(pilot,stopped(airport));hold(20);
  game.down(pilot);game.step(5);
  assert.deepEqual([pilot.life,pilot.ammo,pilot.bombs,pilot.service,pilot.refills],[2,4,2,0,0]);
});

test('contest modes use the ground timer while stopped and keep the launch delay on early departure',()=>{
  for(const mode of ['hill','dogfight']){
    const {game,pilot,send,hold}=setup(airport,mode);
    game.step(8);pilot.ammo=0;pilot.cooldown=12;
    send(pilot,stopped(airport));hold(10);
    assert.equal(pilot.ammo,1);
    assert.equal(pilot.cooldown,1.75);
    hold(10);
    assert.equal(pilot.ammo,2);
    hold(48,{speed:15});
    assert.equal(pilot.ammo,2);
    assert.equal(pilot.cooldown,0);
    pilot.ammo=0;pilot.cooldown=.25;
    hold(1,{speed:0});hold(3);
    assert.equal(pilot.ammo,0,'airborne timer cannot grant four rounds while parked');
    hold(7);
    assert.equal(pilot.ammo,1);
  }
});

test('moving or pausing pose updates cancels unearned progress and retains mounted stores',()=>{
  const {game,blue,send,hold}=setup();
  game.step(8);blue.ammo=1;
  send(blue,stopped(airport));hold(32);
  assert.equal(blue.ammo,3);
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
  assert.equal(blue.ammo,3);
  hold(1);
  assert.equal(blue.ammo,4);
  assert.equal(blue.refills,1);
});

function parkedClient(base,initial={ammo:0,bombs:0}){
  const {game,pilot,send,hold}=setup(base);
  game.step(8);
  Object.assign(pilot,initial);
  const pose=stopped(base);
  send(pilot,pose);
  const sounds=[],messages=[],play=s=>sounds.push(s),toast=s=>messages.push(s);
  const net={id:pilot.id,frame:snapshot(game),sample:()=>net.frame,send(){},
    fire(){assert.fail('No launches during service')}};
  const formation=createFormation(net);
  const f=new Flight({...pose,throttle:0,grounded:true},ground,play);
  const m=Object.assign(sortie(0,{}),{online:true,sandbox:true,playerId:pilot.id});
  attach(f,m,presets.Dogfight);
  function draw(action=false){
    net.frame=snapshot(game);
    m.action=action;
    formation.update(f,m,dt,play,toast);
  }
  return {game,pilot,hold,f,m,draw,sounds,messages,play,toast};
}

for(const [name,base] of Object.entries({airport,carrier})){
  test(name+' keeps partial fuel, repairs and stores on early departure',()=>{
    const {pilot,hold,f,m,draw}=parkedClient(base);
    Object.assign(f,{damage:.4,losses:1,fuel:0,dry:true});
    m.loadout.rackLosses=1;
    draw();
    hold(20);draw();
    assert.equal(m.ratio,.5);
    assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[2,1]);
    assert.equal(f.fuel,capacity(m.loadout)*.5);
    assert.ok(f.damage>0&&f.damage<.4);
    const partial=[f.fuel,f.damage];
    if(base===carrier){
      // An early tow must not count as a completed stop or grant
      // another service while the server's last frame is in transit.
      f.arrested=f.catReady=true;
      draw();
      assert.equal(m.code,'LAUNCH');
      hold(24,{onShuttle:true});
    }else{
      f.speed=6;
      hold(24,{speed:6});
    }
    draw();
    assert.notEqual(m.code,'BASE');
    assert.deepEqual([f.fuel,f.damage],partial);
    assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[2,1]);
    assert.equal(pilot.refills,0);
    f.speed=0;f.arrested=f.catReady=false;
    hold(1,{speed:0});hold(40);draw();
    assert.equal(f.fuel,capacity(m.loadout));
    assert.equal(f.damage,0);
    assert.equal(f.losses,0);
    assert.equal(remaining(m.loadout,'inner'),2,'both repaired pylons show their bombs');
  });

  test(name+' honors fuel-only stops even while showing the respawn launch cue',()=>{
    const {pilot,hold,f,m,draw}=parkedClient(base,{life:2});
    f.fuel=700;
    hold(39);draw();
    assert.equal(m.code,'LAUNCH');
    assert.ok(f.fuel>700&&f.fuel<capacity(m.loadout));
    hold(1);draw();
    assert.equal(pilot.ammo,4);assert.equal(pilot.refills,1);
    assert.equal(f.fuel,capacity(m.loadout));
    f.fuel-=20;f.time=9;draw();
    assert.equal(f.fuel,capacity(m.loadout)-20);
  });

  test(name+' compact snapshots rearm and refuel the client exactly once per stop',()=>{
    const {game,pilot,hold,f,m,draw,sounds,messages,play,toast}=parkedClient(base);
    const render=()=>draw(true);
    f.fuel=0;f.dry=true;
    render();render();
    assert.equal(m.code,'RTB');
    assert.equal(m.loadout.missiles,0);
    assert.equal(reloadWeapons(f,m,play,toast),false);
    assert.equal(m.loadout.missiles,0);
    assert.deepEqual(waypoint(f).toArray(),[base.x,base.y,base.z]);
    assert.equal(messages.filter(s=>s.includes('Weapons empty')).length,1);
    if(base===carrier)setWaypoint(f,20,900,40);
    const mounts=[];
    for(let tick=1;tick<40;tick++){
      const previous=f.fuel;
      hold(1);render();
      const kit=m.loadout;
      assert.ok(f.fuel>previous&&f.fuel<capacity(kit));
      assert.deepEqual([kit.missiles,kit.bombs],[pilot.ammo,pilot.bombs]);
      // These are the quantities drawn on the three pairs of pylons.
      assert.equal(remaining(kit,'tip')+remaining(kit,'outer'),pilot.ammo);
      assert.equal(remaining(kit,'inner'),pilot.bombs);
      if(kit.missiles+kit.bombs>mounts.length)mounts.push([kit.missiles,kit.bombs]);
      if(tick===20){
        const fuel=f.fuel;
        render();
        assert.equal(f.fuel,fuel,'the same snapshot cannot supply fuel twice');
        assert.equal(fuel,capacity(kit)/2);
        assert.deepEqual([kit.missiles,kit.bombs],[2,1]);
        assert.equal(f.dry,false);
        if(base===airport)assert.equal(waypoint(f),undefined);
      }
    }
    assert.deepEqual(mounts,[[1,0],[1,1],[2,1],[3,1],[3,2]]);
    assert.equal(m.code,'BASE');
    assert.ok(m.ratio>0&&m.ratio<1);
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
