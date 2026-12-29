import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,towHoldSeconds} from '../dist/flight.js';
import {carrier,catapults,serviceAt} from '../dist/airfields.js';
import {attach,capacity,consume,coreFuel,externalFuel,jettison,presets} from '../dist/payload.js';
import {spendWeapon,reloadWeapons} from '../dist/reload.js';
import {locations,sortie,tick} from '../dist/missions.js';
import {serviceFreeFlight,deckCue} from '../dist/service.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

const max={tip:'missileHeavy',outer:'bombXL',inner:'tankXL'};
function spawn(index,plan=max){
  const messages=[],sounds=[],play=name=>sounds.push(name),toast=text=>messages.push(text);
  const f=new Flight(locations[index].start,ground,play),m=sortie(0,{});
  attach(f,m,plan);
  const frame=(dt,input={})=>{
    if(dt)f.step(dt,input,false);
    tick(f,m,dt,play,toast,ground);
  };
  frame(0);
  return {f,m,frame,messages,sounds,play,toast,kit:m.loadout};
}

test('the untouched carrier approach lands on a wire with every preset, without terrain alerts',()=>{
  for(const plan of [...Object.values(presets),max]){
    const {f,m,frame,messages}=spawn(10,plan);
    let touchdown;
    for(let i=0;i<120*45&&!f.failure&&f.speed;i++){
      frame(1/120);
      assert.equal(m.warning,'');
      if(f.grounded&&!touchdown)touchdown=f.pos.z-carrier.z;
    }
    assert.ok(!f.failure&&f.grounded&&f.speed===0,f.failure);
    assert.ok(touchdown>carrier.wires[0]&&touchdown<carrier.wires[0]+30);
    assert.ok(f.arrested&&!f.catReady);
    assert.equal(serviceAt(f),'carrier');
    for(let i=0;i<600;i++)frame(1/120);
    assert.ok(messages.some(text=>text.startsWith('Refueled')));
    assert.ok(f.catReady);
  }
});

test('a caught jet refuels once, tows to a rail and waits there for a fresh command',()=>{
  for(const cmd of [{throttle:1},{burner:1}]){
    const {f,m,frame,kit,messages}=spawn(10);
    kit.missiles=kit.bombs=0;
    let sawHook=false,sawCable=false;
    for(let i=0;i<120*45&&!f.failure&&f.speed;i++){
      frame(1/120);
      const cue=deckCue(f,m,{},false,towHoldSeconds);
      if(!f.grounded&&cue?.label==='Tailhook down')sawHook=true;
      if(f.arrest&&cue?.label==='Wire caught')sawCable=true;
    }
    assert.ok(sawHook&&sawCable&&f.arrested);
    f.fuel=0;f.dry=true;
    const spot=f.pos.clone();
    for(let i=0;i<4*120;i++)frame(1/120,cmd);
    assert.ok(!f.catReady&&!f.tow&&!f.dry&&f.pos.equals(spot));
    assert.ok(Math.abs(f.fuel/capacity(kit)-.8)<.003);
    assert.equal(kit.missiles+kit.bombs,3);
    assert.ok(deckCue(f,m,{},false,towHoldSeconds).progress>=.8);
    for(let i=0;i<7*120&&!f.catAligned;i++)frame(1/120,cmd);
    assert.ok(f.catReady&&f.catAligned&&f.grounded&&!f.dry&&!f.failure);
    assert.ok(catapults.some(p=>f.pos.x===carrier.x+p.x&&f.pos.z===carrier.z+p.z));
    assert.ok(kit.missiles&&kit.bombs);
    assert.match(deckCue(f,m,cmd,false,towHoldSeconds).label,/Release/);
    for(let i=0;i<7*120;i++)frame(1/120,cmd);
    assert.ok(f.catAligned&&f.speed===0);
    assert.equal(messages.filter(t=>t.startsWith('Refueled')).length,1);
    assert.equal(f.engine,0);
    for(let i=0;i<24;i++)frame(1/120);
    for(const [gamepad,touch,key] of [[false,false,'W'],[true,false,'D-pad ↑'],[false,true,'+']])
      assert.equal(deckCue(f,m,{gamepad},touch,towHoldSeconds).key,key);
    for(let i=0;i<45;i++)frame(1/120,cmd);
    assert.ok(f.deckParked&&!f.engine&&!f.speed);
    assert.ok(Math.abs(deckCue(f,m,cmd,false,towHoldSeconds).progress-.5)<.001);
    for(let i=0;i<45;i++)frame(1/120,cmd);
    assert.ok(f.catapult&&!f.arrested);
    for(let i=0;i<7*120;i++)frame(1/120,cmd);
    assert.ok(!f.failure&&!f.grounded&&f.pos.z<carrier.z-carrier.halfLength);
  }
});

test('a mid-mission catch gives fuel and a tow without refilling limited stores',()=>{
  const {f,m,kit,play,toast}=spawn(9);
  Object.assign(f,{arrested:true,dry:true,fuel:0,time:30});
  m.id=21;m.parking=null;kit.bombs=0;
  serviceFreeFlight(f,m,5,play,toast);
  assert.ok(!f.dry&&f.catReady);
  assert.equal(f.fuel,capacity(kit));
  assert.equal(kit.bombs,0);
});

test('fully serviced runway and carrier starts retain their takeoff cue and can launch',()=>{
  for(const index of [1,7,8,9]){
    const {f,frame,messages}=spawn(index);
    for(let i=0;i<7*120;i++)frame(1/120);
    assert.equal(messages.length,0);
    if(index!==9)continue;
    for(let i=0;i<6*120;i++)frame(1/120,{burner:1});
    assert.ok(!f.failure&&!f.grounded&&f.pos.z<carrier.z-carrier.halfLength);
  }
});

test('five uninterrupted seconds restore the configured stores, tanks and fuel exactly once',()=>{
  for(const index of [1,9])for(const outer of ['bombXL','rocketPod']){
    const {f,m,frame,kit,sounds,messages}=spawn(index,{...max,outer});
    const initial=[kit.missiles,kit.bombs,f.fuel];
    f.grounded=false;
    assert.ok(jettison(f));
    f.time=55;kit.missiles=kit.bombs=0;kit.reloadAt=60;
    f.fuel=0;f.dry=true;m.shots=17;m.hits=12;
    frame(0);f.grounded=true;
    for(let i=0;i<120;i++)frame(1/60);
    const total=initial[0]+initial[1],partial=Math.floor(.4*total);
    assert.equal(kit.missiles+kit.bombs,partial);
    assert.ok(Math.abs(f.fuel/initial[2]-.4)<.001);
    f.speed=1.2;frame(1/60);f.speed=0;
    assert.equal(m.parking,null);
    assert.equal(kit.missiles+kit.bombs,partial);
    for(let i=0;i<299;i++)frame(1/60);
    assert.ok(f.fuel>initial[2]*.99&&f.fuel<initial[2]);
    assert.equal(kit.missiles+kit.bombs,total-1);
    frame(1/60);
    assert.equal(kit,m.loadout);assert.equal(kit,f.loadout);
    assert.deepEqual([kit.missiles,kit.bombs,f.fuel],initial);
    assert.deepEqual([m.shots,m.hits,kit.droppedAt,kit.dropPose,f.dry],[17,12,-1,undefined,false]);
    for(let i=0;i<7*60;i++)frame(1/60);
    assert.equal(sounds.filter(name=>name==='select').length,1);
    assert.equal(messages.filter(text=>text==='Refueled and rearmed').length,1);
  }
});

test('server and mission stocks stay separate, and solo reload still works in the air',()=>{
  for(const mode of [{online:true},{id:4}]){
    const {f,m,kit,play,toast}=spawn(9);
    Object.assign(m,mode);kit.missiles=0;f.fuel=100;f.time=35;m.parking=null;
    serviceFreeFlight(f,m,6,play,toast);
    assert.deepEqual([kit.missiles,f.fuel],[0,100]);
  }
  const {f,m,kit,play,toast}=spawn(10);
  spendWeapon(kit,'missiles',0);
  assert.equal(reloadWeapons(f,m,play,toast),false);
  f.time=5;
  assert.ok(reloadWeapons(f,m,play,toast));assert.equal(kit.missiles,2);
  f.grounded=true;f.pos.fromArray(locations[9].start.pos);
  f.speed=0;f.fuel=0;f.losses=3;kit.missiles=0;
  serviceFreeFlight(f,m,5,play,toast);
  assert.equal(kit.missiles,2);assert.equal(f.losses,0);assert.equal(f.fuel,capacity(kit));
});

test('only landing replenishes tank fuel, and a repaired rack takes its replacement',()=>{
  for(const index of [1,9]){
    const {f,m,frame,kit,play,toast}=spawn(index);
    f.grounded=f.deckParked=f.catAligned=false;f.engine=1;f.time=60;f.throttle=1;f.burner=1;
    consume(f,60);frame(0);
    const start=f.fuel,tanks=externalFuel(f);
    assert.ok(tanks>0&&start<coreFuel);
    spendWeapon(kit,'missiles',50);
    assert.ok(reloadWeapons(f,m,play,toast));
    assert.equal(f.fuel,start);assert.equal(externalFuel(f),tanks);
    f.losses=1;consume(f,0);assert.ok(jettison(f));
    const remaining=f.fuel;
    spendWeapon(kit,'missiles',50);
    assert.ok(reloadWeapons(f,m,play,toast));
    assert.equal(f.fuel,remaining);assert.equal(externalFuel(f),0);
    f.grounded=true;f.speed=0;
    serviceFreeFlight(f,m,5,play,toast);
    assert.equal(f.fuel,coreFuel+1760);assert.equal(externalFuel(f),1760);
    f.grounded=false;assert.ok(jettison(f));
    assert.equal(f.fuel,coreFuel);
  }
});

test('leaving the runway halfway preserves the metered amounts and manual reload cannot skip the crew',()=>{
  for(const hz of [30,60,120,240]){
    const {f,m,kit,play,toast}=spawn(1);
    m.parking=null;f.time=90;f.fuel=0;f.dry=true;f.damage=.6;
    kit.missiles=kit.bombs=0;
    for(let i=0;i<2.5*hz;i++)serviceFreeFlight(f,m,1/hz,play,toast);
    assert.equal(m.parking.active,true);
    assert.deepEqual([kit.missiles,kit.bombs],[1,1]);
    assert.ok(Math.abs(f.fuel/capacity(kit)-.5)<1e-6);
    assert.ok(Math.abs(f.damage-.3)<1e-6);
    assert.equal(reloadWeapons(f,m,play,toast),false);
    const partial=[f.fuel,f.damage,kit.missiles,kit.bombs];
    f.speed=12;
    serviceFreeFlight(f,m,5,play,toast);
    assert.equal(m.parking,null);
    assert.deepEqual([f.fuel,f.damage,kit.missiles,kit.bombs],partial);
    f.speed=0;
    serviceFreeFlight(f,m,2.5,play,toast);
    assert.ok(Math.abs(f.damage-.15)<1e-6);
    assert.ok(Math.abs(f.fuel/capacity(kit)-.75)<1e-6);
    assert.equal(kit.missiles+kit.bombs,3);
    serviceFreeFlight(f,m,2.5,play,toast);
    assert.deepEqual([f.damage,kit.missiles,kit.bombs,f.fuel],[0,2,2,capacity(kit)]);
    assert.equal(m.parking.active,false);
  }
});

test('a fresh power hold can request a partial tow but can never double as the launch command',()=>{
  for(const cmd of [{throttle:1},{burner:1}]){
    const {f,m,frame,kit,messages}=spawn(10);
    kit.missiles=kit.bombs=0;
    for(let i=0;i<120*45&&!f.failure&&f.speed;i++)frame(1/120);
    assert.ok(f.arrested&&!f.catReady&&!f.failure);
    f.fuel=0;f.dry=true;
    for(let i=0;i<210;i++)frame(1/120);
    assert.match(deckCue(f,m,{},false,towHoldSeconds).label,/tow early/);
    for(let i=0;i<90;i++)frame(1/120,cmd);
    assert.ok(f.catReady&&!f.catapult);
    assert.ok(Math.abs(f.fuel/capacity(kit)-.5)<.003);
    assert.equal(kit.missiles+kit.bombs,2);
    const partial=f.fuel;
    for(let i=0;i<8*120;i++)frame(1/120,cmd);
    assert.ok(f.catAligned&&f.deckHold&&f.grounded&&!f.catapult&&!f.engine);
    assert.equal(f.fuel,partial);
    assert.equal(kit.missiles+kit.bombs,2);
    assert.equal(m.parking,null);
    assert.ok(!messages.some(t=>t.startsWith('Refueled')));
    for(let i=0;i<24;i++)frame(1/120);
    for(let i=0;i<90;i++)frame(1/120,cmd);
    assert.ok(f.catapult);
  }
});
