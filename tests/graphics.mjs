import test from 'node:test';
import {reference} from './renderer/noise/reference.mjs';
import {voxels} from '../dist/cloud-noise.js';
import assert from 'node:assert/strict';
import {outputSize,cloudBudget,sceneryBudget,frameCadence,menuFps,flightRates} from '../dist/instrumentation.js';
import {fronts,weather,observerWeather,blendWeather,volume} from '../dist/atmosphere.js';
import {position} from '../dist/flight.js';

test('the asynchronous weather source keeps the original density field byte-exact',()=>{
  const field=voxels();
  assert.equal(field.byteLength,64**3*4);
  assert.deepEqual(field,reference());
});

test('adaptive clouds ignore isolated stalls and pause gaps and recover gradually',()=>{
  const b=cloudBudget(),run=(count,t)=>{for(let i=0;i<count;i++)b.sample(t)};
  run(10,.35);run(1,.05);run(300,1/60);
  assert.equal(b.scale,1);
  run(8,1/30);assert.equal(b.scale,.78);
  run(80,1/32);assert.equal(b.scale,.61);
  run(340,1/60);assert.equal(b.scale,.61);
  run(25,1/60);assert.equal(b.scale,.78);
  run(370,1/60);assert.equal(b.scale,1);
  run(25,1/24);b.reset();assert.equal(b.scale,1);
});

test('60 Hz pacing follows refresh timestamps and drops stale deadlines',()=>{
  for(const hz of [60,90,120,144,165]){
    const clock=frameCadence();
    let count=0;
    for(let i=0;i<hz*10;i++)if(clock.due(i*1000/hz,60))count++;
    assert.equal(count,600);
    assert.ok(clock.due(30200,60));
    assert.ok(!clock.due(30208,60));
    clock.reset();assert.ok(clock.due(30209,60));
  }
});

test('menu stays at 120 on faster screens and uncapped flight skips no refresh',()=>{
  assert.equal(menuFps,120);
  assert.deepEqual(flightRates,[0,60,120,240]);
  for(const display of [60,90,120,144,165,240,360,480]){
    for(const limit of [menuFps,...flightRates]){
      const clock=frameCadence();let count=0;
      for(let i=0;i<display*10;i++){
        const stamp=Math.round(10000*i/display)*.1;
        if(clock.due(stamp,limit))count++;
      }
      assert.equal(count,Math.min(limit||display,display)*10,display+' Hz at '+limit);
    }
  }
  const live=frameCadence();
  assert.ok(live.due(100,60));assert.ok(!live.due(105,60));
  assert.ok(live.due(106,0));assert.ok(live.due(109,240));
  assert.ok(!live.due(110,240));assert.ok(live.due(113,240));
});

test('variable refresh and brief stalls keep both render targets sharp',()=>{
  for(const budget of [cloudBudget(),sceneryBudget()]){
    for(let i=0;i<360;i++){
      budget.sample(2/90);budget.sample(1/90);
      budget.sample(3/120);budget.sample(1/120);
    }
    for(const dt of [.12,.4,1/120,NaN,-1])budget.sample(dt);
    assert.equal(budget.scale,1);
  }
});

test('scenery downshifts on sustained misses and recovers a tier at a time',()=>{
  const b=sceneryBudget(),run=(n,dt)=>{for(let i=0;i<n;i++)b.sample(dt)};
  run(10,.025);assert.equal(b.scale,1);
  run(1,.025);assert.equal(b.scale,.9);
  run(4,.03);assert.equal(b.scale,.9);
  run(200,.03);assert.equal(b.scale,.63);
  run(510,1/60);assert.equal(b.scale,.71);
  b.reset();assert.equal(b.scale,1);
});

test('native and preset render dimensions respect device density and the 4K budget',()=>{
  assert.deepEqual(outputSize(1920,1080,2,2,false),[2660,1496]);
  assert.deepEqual(outputSize(1920,1080,2,2,true),[3840,2160]);
  assert.deepEqual(outputSize(900,480,1,0,true),[900,480]);
  assert.deepEqual(outputSize(1600,900,2,1,false),[1780,1001]);
  assert.deepEqual(outputSize(1080,1920,3,2,true),[2160,3840]);
  assert.deepEqual(outputSize(2560,1440,1.5,1,true,.75),[2880,1620]);
  const [x,y]=outputSize(4000,4000,1,2,true);
  assert.equal(x*y,3840*2160);
});

test('Alpenglow has its own daylight and leaves variable weather selectable',()=>{
  const f={pos:position(0,700,300),time:0},w=weather(0),tex=volume();
  assert.equal(fronts[3].name,'Variable');
  assert.equal(fronts[4].name,'Alpenglow');
  blendWeather(w,4,50,f,tex);
  assert.ok(w.sun.distanceTo(fronts[4].sun)<.0001);
  assert.ok(w.sunlight.r>1.5&&w.sun.y>.2&&w.rain<.01);
  assert.equal(observerWeather(w,12000),w);
})

test('moonlight fades both ways and stays dark above the clouds',()=>{
  const f={pos:position(0,700,300),time:0},w=weather(0),tex=volume();
  assert.equal(fronts[5].name,'Moonlit night');
  assert.equal(weather(5).night,1);
  blendWeather(w,5,.5,f,tex);
  assert.ok(w.night>0&&w.night<1);
  blendWeather(w,5,30,f,tex);
  assert.equal(w.night,1);
  assert.equal(w.condition,'Moonlit night');
  assert.ok(w.sun.y>.1&&w.sunlight.g<.3&&w.ambient.g<.1&&w.rain<.01);
  assert.equal(observerWeather(w,16000),w);
  blendWeather(w,3,30,f,tex);
  assert.equal(w.night,0);
  assert.equal(w.variable,1);
  assert.equal(observerWeather(w,16000).night,0);
});

test('scenery and clouds tolerate 50 FPS, including an uneven cadence on a 60 Hz panel',()=>{
  for(const budget of [cloudBudget(),sceneryBudget()]){
    for(let i=0;i<900;i++){
      budget.sample(.020);
      for(const dt of [1/30,1/60,1/60,1/60,1/60])budget.sample(dt);
    }
    assert.equal(budget.scale,1);
    for(let i=0;i<80;i++)for(const dt of [1/30,1/60,1/60,1/60])budget.sample(dt);
    assert.ok(budget.scale<1);
  }
});
