import assert from 'node:assert/strict';
import test from 'node:test';
import {PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {carrier} from '../dist/airfields.js';
import {weather} from '../dist/atmosphere.js';
import {localLighting} from '../dist/local-light.js';

function fixture(ground,trace=()=>null,riverWater){
  const jet={reflection:{localRidge:{value:null},localGain:{value:0}}};
  const camera=new PerspectiveCamera(),update=localLighting(ground,trace,jet,riverWater);
  const f={pos:new Vector3(0,80,0),agl:80};
  const draw=(opts={},time=1,tier=0,w=weather(0),direct=1,dt=0)=>
    update(f,w,{},camera,direct,tier,dt,time,opts);
  return {f,draw,u:jet.reflection};
}

test('bounce samples both sides of a coast and fades to a common colour at altitude',()=>{
  const {draw,f}=fixture(x=>x<0?-90:1);
  const bounce=x=>{
    f.pos.x=x;
    return draw({indirect:true}).bounce.clone();
  };
  const sea=bounce(-400),shore=bounce(0),land=bounce(400);
  assert.ok(sea.r<shore.r&&shore.r<land.r);
  assert.ok(land.b<shore.b&&shore.b<sea.b);
  f.pos.y=f.agl=1900;
  assert.deepEqual(bounce(-400),bounce(400));
  f.pos.y=f.agl=1789;
  assert.ok(Math.abs(bounce(-1500).b-bounce(1500).b)<.00001);
});

test('terrain, sunlit slopes, aircraft carriers and walls affect the reflected light',()=>{
  function sample(ground,trace=null,x=0,z=0,h=100){
    const {draw,f}=fixture(ground,trace??undefined);
    f.pos.set(x,h+80,z);
    return draw({indirect:true}).bounce;
  }
  const sunny=sample(x=>100+.3*x),shade=sample(x=>100-.3*x);
  assert.ok(sunny.r>shade.r);
  const land=sample(()=>100),snow=sample(()=>2650,null,0,0,2650);
  assert.ok(snow.r>2*land.r&&snow.b>2*land.b);
  const wall=sample(()=>100,(origin,end)=>origin.clone().lerp(end,.06));
  assert.ok(wall.g<land.g*.75);
  const pavement=sample(()=>35,null,2000,0,35);
  assert.ok(pavement.b>land.b);
  const deck=fixture(()=>-60);
  deck.f.pos.set(carrier.x,carrier.y+2,carrier.z);
  deck.f.agl=0;
  const steel=deck.draw({indirect:true}).bounce;
  assert.ok(steel.b<steel.r*1.4);
});

test('changing light reuses stationary terrain and effect switches do not leave a stale skyline',()=>{
  let samples=0;
  const {draw,u}=fixture(()=>{samples++;return 35});
  const off={indirect:false,reflections:false,canopyReflections:false};
  assert.equal(draw(off,0,4).ridge,null);
  assert.equal(samples,0);
  const on={...off,indirect:true};
  const lit=draw(on,.01).bounce.clone(),cost=samples;
  assert.ok(cost>0&&cost<=20);
  const dark=draw(on,.1,0,weather(5)).bounce;
  assert.ok(dark.r<lit.r*.25&&dark.b<lit.b*.5);
  assert.equal(samples,cost);
  assert.ok(draw({...off,canopyReflections:true},.12,4).ridge);
  assert.equal(u.localGain.value,0);
  const probeCost=samples;
  assert.ok(draw({...off,reflections:true},.13,4).ridge);
  assert.ok(u.localGain.value>0);
  assert.equal(samples,probeCost);
  assert.equal(draw(off,.14,4).ridge,null);
  assert.equal(u.localGain.value,0);
});

test('river coverage follows the surveyed shoreline and a replay jump clears both probes',()=>{
  const {draw,f}=fixture(()=>46,undefined,(x,z,h)=>x<300&&h===46);
  const river=draw({},.01,4),before=river.bounce.clone();
  const samples=river.ridge.image.data;
  assert.equal(samples[2],255);
  f.pos.x=1000;
  const land=draw({},.03,4,weather(0),1,.02);
  assert.equal(samples[2],0);
  assert.ok(land.bounce.r>2*before.r&&land.bounce.b<before.b);
});
