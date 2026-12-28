import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceProfile} from '../dist/profile.js';
import {mobileQuality,mobileScale} from '../dist/mobile-quality.js';
import {outputSize} from '../dist/instrumentation.js';

function phone(options={}){
  const settings={quality:0,autoQuality:true,...options};
  const profile=deviceProfile({userAgent:'iPhone'});
  const auto=mobileQuality(settings,profile);
  auto.layout(390,844,3);
  function run(seconds,hz,full=true){
    for(let i=0;i<seconds*hz;i++)auto.sample(1/hz,full);
  }
  return {auto,settings,run};
}
test('iPhone starts Ultra and preserves its tested tier in landscape',()=>{
  const {auto,settings,run}=phone();
  assert.equal(settings.quality,2);
  auto.calibrate({tier:3,floor:50,passed:true});
  assert.equal(settings.quality,2);
  run(3,60);assert.equal(auto.tier,3);
  const previous=auto.scale;
  assert.equal(auto.layout(844,390,3),previous);
  run(28,60);assert.equal(auto.tier,4);
  assert.deepEqual(outputSize(844,390,3,settings.quality,false,auto.scale),[2532,1170]);
  run(1,30);assert.ok(auto.tier<4);
  const reduced=auto.tier;
  run(10,60);assert.equal(auto.tier,reduced);
});
test('persistent misses reduce quality, scaled scenery prevents premature promotion',()=>{
  const {auto,settings,run}=phone();
  auto.calibrate({tier:0,floor:50,passed:true});
  assert.equal(settings.quality,0);
  run(31,60,false);assert.equal(auto.tier,0);
  run(4,60);assert.equal(auto.tier,1);
  auto.sample(.45);run(1,60);assert.equal(auto.tier,1);
  run(3,35);assert.equal(auto.tier,0);
});
test('a steady OS cap is distinct from dropped frames and expires when the clock speeds up',()=>{
  const {auto,settings}=phone();
  auto.calibrate({tier:3,floor:30,halfRate:true,passed:true});
  assert.equal(settings.quality,2);
  for(let i=0;i<100;i++)auto.sample(auto.interval(1/30));
  assert.equal(settings.quality,2);
  for(let i=0;i<6;i++)auto.sample(auto.interval(1/60));
  for(let i=0;i<30;i++)auto.sample(auto.interval(1/30));
  assert.ok(settings.quality<2);
  const busy=phone();
  busy.auto.calibrate({tier:0,floor:50,passed:true});
  assert.equal(busy.settings.quality,0);
});
test('Native with Auto adjusts detail without changing the display resolution',()=>{
  const {auto,settings,run}=phone({nativeResolution:true});
  assert.equal(auto.enabled(),true);
  auto.calibrate({tier:0,floor:50,passed:true});
  assert.equal(settings.quality,0);
  const pixels=()=>outputSize(844,390,3,settings.quality,settings.nativeResolution,auto.scale);
  assert.equal(auto.layout(844,390,3),1);
  assert.deepEqual(pixels(),[2532,1170]);
  run(50,120);
  assert.equal(settings.quality,2);
  assert.equal(auto.tier,4);
  assert.equal(auto.scale,1);
  assert.deepEqual(pixels(),[2532,1170]);
  run(3,30);
  assert.equal(settings.quality,0);
  assert.deepEqual(pixels(),[2532,1170]);
});
test('switching Native on and off clears extra scaling and restores adaptive sizing',()=>{
  const {auto,settings,run}=phone();
  run(16,120);
  assert.ok(auto.scale>1);
  settings.nativeResolution=true;
  assert.equal(auto.layout(844,390,3),1);
  assert.equal(auto.tier,4);
  assert.equal(auto.layout(390,844,3),1);
  settings.nativeResolution=false;
  auto.layout(390,844,3);
  run(12,120);
  assert.ok(auto.scale>1);
});
test('manual profiles stay fixed with or without Native, low-DPI and tablet limits hold',()=>{
  for(const nativeResolution of [true,false]){
    const options={quality:2,autoQuality:false,nativeResolution};
    const {auto,settings,run}=phone(options),initial=settings.quality;
    auto.calibrate({tier:0,floor:50,passed:true});run(5,25);run(24,120);
    assert.equal(settings.quality,initial);assert.equal(auto.tier,3);
    assert.equal(auto.scale,nativeResolution?1:mobileScale(390,844,3,3));
  }
  for(const [w,h,r] of [[390,844,3],[900,410,2],[1366,1024,2],[610,360,1]]){
    const [a,b]=outputSize(w,h,r,2,false,mobileScale(w,h,r,4));
    assert.ok(a*b<3510000&&a<=r*w&&b<=r*h);
  }
});
test('touch laptops run the desktop benchmark and adapt during play',()=>{
  const settings={autoQuality:true,quality:0};
  const profile=deviceProfile({userAgent:'Windows',maxTouchPoints:5});
  const auto=mobileQuality(settings,profile);
  auto.layout(1280,720,2);auto.calibrate({tier:4,floor:50,passed:true});
  assert.equal(profile.mobile,false);
  assert.equal(auto.tier,4);
  for(let i=0;i<180;i++)auto.sample(auto.interval(.032));
  assert.equal(auto.tier,0);
  assert.equal(auto.target,30);
  for(let i=0;i<2400;i++)auto.sample(auto.interval(1/120));
  assert.equal(auto.tier,4);
  assert.equal(auto.target,50);
});
test('a busy transition does not strand a 120 Hz device on Ultra Low',()=>{
  const {auto,run}=phone();
  auto.calibrate({tier:4,floor:50,passed:true});
  run(4,30);
  assert.equal(auto.tier,0);
  run(8,120);
  assert.equal(auto.tier,2);
  run(3,30);run(8,120);
  assert.equal(auto.tier,0,'a second failed probe should respect the longer cooldown');
});
test('isolated dropped frames at 60 Hz still allow recovery',()=>{
  const {auto,run}=phone();
  auto.calibrate({tier:1,floor:50,passed:true});
  run(31,60,false);
  for(let i=0;i<260;i++)auto.sample(i%90===89?1/30:1/60);
  assert.equal(auto.tier,2);
});
test('a short burst of misses settles before lowering the whole screen resolution',()=>{
  const {auto,run}=phone();
  auto.calibrate({tier:4,floor:50,passed:true});
  run(13,60);assert.equal(auto.tier,4);
  run(.4,30);run(3,60);
  assert.equal(auto.tier,4);
  run(1,30);assert.equal(auto.tier,3);
  run(3,30);assert.equal(auto.tier,0);
});
test('sustained surplus restores screen resolution even if the scenery budget stays reduced',()=>{
  const {auto,settings,run}=phone();
  auto.layout(844,390,3);
  auto.calibrate({tier:4,floor:50,passed:true});
  run(4,30);assert.equal(auto.tier,0);
  run(12,75,false);assert.equal(auto.tier,0);
  run(2,120,false);assert.equal(auto.tier,0);
  run(4,90,false);assert.equal(auto.tier,1);
  run(6,90,false);assert.equal(auto.tier,2);
  run(18,90,false);assert.equal(auto.tier,4);
  assert.deepEqual(outputSize(844,390,3,settings.quality,false,auto.scale),[2532,1170]);
});
test('repeated thermal slowdowns still block high-refresh retries on reduced scenery',()=>{
  const {auto,run}=phone();
  auto.calibrate({tier:4,floor:50,passed:true});
  run(3,30);run(8,120,false);
  assert.equal(auto.tier,2);
  run(3,30);run(12,120,false);
  assert.equal(auto.tier,0);
});
test('90 FPS delivered unevenly on a 120 Hz panel counts as sustained surplus',()=>{
  const {auto}=phone();
  auto.calibrate({tier:0,floor:50,passed:true});
  for(let i=0;i<1900;i++)auto.sample(1/60,false);
  for(let i=0;i<180;i++){
    auto.sample(1/120,false);
    auto.sample(1/120,false);
    auto.sample(1/60,false);
  }
  assert.equal(auto.tier,1);
});
