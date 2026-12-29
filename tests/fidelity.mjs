import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,setTier,graphicsTier} from '../dist/fidelity.js';
import {profileMemory} from '../dist/profile.js';
import {mobileQuality} from '../dist/mobile-quality.js';

test('manual levels survive storage and neither calibration nor sustained misses change them',()=>{
  assert.deepEqual(profiles,['Ultra Low','Low','Medium','High','Ultra']);
  for(let tier=0;tier<5;tier++){
    const options={autoQuality:false,nativeResolution:true};
    setTier(options,tier);
    const saved=JSON.parse(JSON.stringify(options));
    assert.equal(graphicsTier(saved),tier);
    assert.equal(saved.quality,[0,0,1,2,2][tier]);
    const auto=mobileQuality(saved,{mobile:false});
    auto.layout(1920,1080,2);
    auto.calibrate({tier:0,floor:30,passed:true});
    for(let i=0;i<450;i++)assert.equal(auto.sample(.045),false);
    assert.equal(auto.tier,tier);
    assert.equal(saved.fidelity,tier);
    assert.equal(auto.scale,1);
  }
  assert.deepEqual([0,1,2].map(quality=>graphicsTier({quality})),[1,2,3]);
  assert.equal(graphicsTier({quality:1,fidelity:-3}),2);
});

function device(){
  let data=null;
  const memory=profileMemory({getItem:()=>data,setItem:(k,v)=>data=v});
  return function load(){
    const settings={autoQuality:true,nativeResolution:true};
    const auto=mobileQuality(settings,{mobile:false},memory);
    const layout=(w=1920,h=1080)=>auto.layout(w,h,1);
    layout();
    const run=(n,hz,full=true)=>{for(let i=0;i<n;i++)auto.sample(auto.interval(1/hz),full)};
    return {settings,auto,layout,run};
  };
}
test('fresh Auto starts Ultra, retains the highest measured tier and ignores manual overrides',()=>{
  const load=device();
  const {auto,layout,settings}=load();
  assert.equal(auto.needsTest,true);assert.equal(auto.tier,4);assert.equal(settings.quality,2);
  auto.trial(3);
  assert.equal(load().auto.needsTest,true);
  auto.calibrate({tier:3,floor:50,passed:true});
  settings.autoQuality=false;setTier(settings,1);layout();
  assert.equal(auto.tier,1);assert.equal(auto.recommended,3);
  settings.autoQuality=true;layout();
  assert.equal(auto.tier,3);
  const again=load();assert.equal(again.auto.tier,3);assert.equal(again.auto.needsTest,false);
  again.layout(2560,1440);assert.equal(again.auto.tier,4);assert.equal(again.auto.needsTest,true);
  again.layout();assert.equal(again.auto.tier,3);
});
test('a failed test and a provisional upgrade cannot poison the saved result',()=>{
  const load=device();
  const {auto,run}=load();
  auto.calibrate({tier:0,floor:30,passed:false});assert.equal(load().auto.needsTest,true);
  auto.calibrate({tier:3,floor:50,passed:true});
  run(31*60,60);
  assert.equal(auto.tier,4);
  assert.equal(load().auto.tier,3);
  run(18*60,60,false);assert.equal(load().auto.tier,3);
  run(14*60,60);assert.equal(load().auto.tier,4);
});
test('uncached overrides retain current detail and train independently of default Auto',()=>{
  const load=device(),{auto,layout,settings,run}=load();
  auto.calibrate({tier:2,floor:50,passed:true});
  settings.effects={bloom:true,shadows:false};layout();
  assert.equal(auto.tier,2);assert.equal(auto.needsTest,true);
  assert.equal(auto.measurement,null);
  run(30,30);run(14*50,50);
  assert.equal(auto.tier,1);assert.equal(auto.needsTest,false);
  assert.equal(load().auto.tier,2);
  settings.effects={};layout();
  assert.equal(auto.tier,2);assert.equal(auto.needsTest,false);
  settings.effects={shadows:false,bloom:true};layout();
  assert.equal(auto.tier,1);assert.equal(auto.needsTest,false);
  settings.motionBlur=0;settings.autoMotionBlur=false;layout();
  assert.equal(auto.tier,1);assert.equal(auto.needsTest,true);
  assert.equal(load().auto.tier,2);
});
test('a saved 30 Hz display cap can clear as soon as the system speeds up',()=>{
  const load=device();
  load().auto.calibrate({tier:2,floor:30,halfRate:true,passed:true});
  const {auto,run}=load();
  assert.equal(auto.target,30);
  run(4,60);assert.equal(auto.target,50);
});
test('Auto holds Ultra at 50–60 FPS and notices sustained 48 FPS on a 60 Hz panel',()=>{
  const {auto,run}=device()();
  for(const hz of [60,55,51,50])run(hz*40,hz);
  for(let i=0;i<300;i++){run(1,30);run(4,60)}
  assert.equal(auto.tier,4);assert.equal(auto.target,50);
  for(let i=0;i<90;i++){run(1,30);run(3,60)}
  assert.ok(auto.tier<4);
});
test('recurring sub-five-FPS stalls can still downgrade an overestimated device',()=>{
  const {auto,run}=device()();
  run(110,4);assert.equal(auto.tier,0);assert.equal(auto.target,30);
});
test('a long time at minimum detail cannot indefinitely delay recovery',()=>{
  const {auto,run}=device()();
  run(3000,45);
  assert.equal(auto.tier,0);assert.equal(auto.target,50);
  run(480,60);assert.ok(auto.tier>=1);
});

test('a previously rejected tier is not retried on a display that is just sustaining 50 FPS',()=>{
  const {auto,run}=device()();
  auto.calibrate({tier:2,floor:50,passed:true});
  run(6000,50);
  assert.equal(auto.tier,2);
  run(600,60);
  assert.ok(auto.tier>2);
});
