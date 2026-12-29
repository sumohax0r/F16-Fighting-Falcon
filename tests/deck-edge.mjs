import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {createChase} from '../dist/chase.js';
import {PerspectiveCamera} from '../dist/three.module.js';
import {airport,carrier,gearY,onCarrier,onDeck,serviceAt} from '../dist/airfields.js';

const height=carrier.y+gearY;
const portEdge=.1-35*carrier.scale,starboardEdge=41*carrier.scale-.1;
const brake={brake:1};
function deckJet(x,z,hdg,speed=0,play=()=>{}){
  return new Flight({pos:[carrier.x+x,height,carrier.z+z],hdg,speed,throttle:0,gear:1,grounded:true},
    ()=>-180,play);
}

test('a slow roll over the stern or port rim retains momentum and splashes only at sea level',()=>{
  for(const hz of [30,120,240])for(const [x,z,heading] of [[0,carrier.halfLength-.1,180],[portEdge,-35,-90]]){
    const sounds=[];
    const f=deckJet(x,z,heading,2,name=>sounds.push(name));
    const start=f.pos.clone();
    for(let i=0;i<hz*.25;i++)f.step(1/hz,{},false);
    assert.ok(!f.failure&&!f.grounded&&!f.settling,f.failure);
    assert.equal(f.surface,'air');
    assert.equal(serviceAt(f),null);
    assert.ok(f.pos.distanceTo(start)<2&&f.speed<6,'no jump to minimum flying speed');
    assert.ok(Math.hypot(f.pos.x-start.x,f.pos.z-start.z)>.25,'carry forward motion over the edge');
    assert.ok(f.climb<0&&f.alt<height&&f.alt>height-1);
    while(f.time<1.5&&!f.failure)f.step(1/hz,{},false);
    assert.ok(!f.crashed&&f.alt>5&&f.alt<height-5,'fall freely past the ship');
    assert.ok(!sounds.includes('splash'));
    while(f.time<3&&!f.failure)f.step(1/hz,{},false);
    assert.ok(f.crashed&&f.time>1.8&&f.time<2.5);
    assert.ok(f.alt<=gearY+.1);
    assert.equal(f.surface,'water');
    assert.equal(sounds.filter(s=>s==='splash').length,1);
  }
});

test('slow departures keep the chase view outside the carrier through splashdown',()=>{
  const end=carrier.halfLength-.1;
  for(const [x,z,hdg] of [[0,-end,0],[0,end,180],[portEdge,-35,-90],[starboardEdge,32,90]]){
    const f=deckJet(x,z,hdg,3);
    const cam=new PerspectiveCamera(48,16/9,.1,72000),track=createChase(cam,f.ground);
    const previous=cam.quaternion.clone();
    for(let i=0;i<300&&!f.failure;i++){
      f.step(1/120,{},false);
      track(f,{id:0},{},1/120,false,false);
      const p=cam.position;
      assert.ok(!onDeck(p.x,p.z)||p.y>carrier.y+1);
      if(i)assert.ok(cam.quaternion.angleTo(previous)<.065,'abrupt camera turn');
      previous.copy(cam.quaternion);
    }
    assert.equal(f.surface,'water');
  }
});

test('a marginal bow departure can be saved with power and pitch after leaving the ship',()=>{
  for(const hz of [60,120,240])for(const recover of [false,true]){
    const f=deckJet(0,-carrier.halfLength+.5,0,45);
    for(let i=0;i<hz*.2;i++)f.step(1/hz,{},false);
    assert.ok(!f.failure&&!f.grounded&&f.climb<0&&f.pos.z<carrier.z-carrier.halfLength);
    const input=recover?{burner:1,pitch:1}:{};
    for(let i=0;i<4*hz&&!f.failure;i++)f.step(1/hz,input,false);
    if(recover){
      assert.ok(!f.failure&&f.climb>0&&f.alt>height,f.failure);
      assert.equal(f.surface,'air');
    }else assert.ok(f.crashed&&f.surface==='water');
  }
});

test('a deliberate brake hold tows a stopped jet smoothly into a launchable position',()=>{
  for(const hz of [30,120,240]){
    const f=deckJet(-16,-116,135);
    const start=f.pos.clone(),last=f.pos.clone(),rotation=f.rot.clone();
    for(let i=0;i<hz*7;i++){
      f.step(1/hz,i<hz*1.5?brake:{},false);
      assert.ok(f.grounded&&!f.failure&&onDeck(f.pos.x,f.pos.z),f.failure);
      if((i+1)/hz<1.5)assert.equal(f.pos.distanceTo(start),0);
      if(i+1===hz*1.5)assert.ok(f.tow,'a 1.5 s hold is sufficient, even if released immediately');
      if(f.tow)assert.equal(serviceAt(f),null,'a tow cannot count toward refueling');
      assert.ok(f.pos.distanceTo(last)<90/hz,'tow must not teleport');
      assert.ok(f.rot.angleTo(rotation)<4/hz,'tow must not snap the heading');
      last.copy(f.pos);rotation.copy(f.rot);
    }
    assert.ok(onCarrier(f.pos.x,f.pos.z)&&Math.abs(f.heading)<.05);
    assert.equal(f.speed,0);
    assert.equal(serviceAt(f),'carrier');
    for(let i=0;i<hz*6;i++)f.step(1/hz,{burner:1},false);
    assert.ok(!f.failure&&!f.grounded&&f.alt>height&&f.pos.z<carrier.z-carrier.halfLength,f.failure);
  }
});

test('short brake holds cannot accumulate, and a moving jet or parked runway jet is never towed',()=>{
  const stopped=deckJet(-16,-116,135),runway=new Flight({
    pos:[airport.x,airport.y+gearY,airport.z],speed:0,throttle:0,gear:1,hdg:90,grounded:true
  },()=>airport.y,()=>{});
  for(const f of [stopped,runway]){
    const start=f.pos.clone(),rotation=f.rot.clone();
    for(let i=0;i<7*120;i++)f.step(1/120,f===stopped&&i%180>=168?{}:brake,false);
    assert.ok(!f.failure&&f.pos.equals(start)&&f.rot.angleTo(rotation)<1e-6);
  }
  // Taxi the wrong way down the lane. Turning and towing would be
  // appropriate once stopped, never during this moving brake interval.
  const taxi=deckJet(-12,-115,180,45);
  for(let i=0;i<2*120;i++){
    const z=taxi.pos.z;
    taxi.step(1/120,brake,false);
    assert.ok(!taxi.failure&&taxi.speed>0&&taxi.pos.z>z&&taxi.pos.x===carrier.x-12);
  }
});
