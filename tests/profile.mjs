import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceProfile,displayKey,profileMemory,motionBlurPreference} from '../dist/profile.js';

test('motion blur defaults to Cinematic and automatic profiles follow reduced motion',()=>{
  for(const motionBlur of [undefined,null,-1,3,NaN,'1']){
    const initial=motionBlurPreference({motionBlur},false);
    assert.deepEqual(initial,{motionBlur:2,autoMotionBlur:true});
    const reduced=motionBlurPreference(initial,true);
    assert.deepEqual(reduced,{motionBlur:0,autoMotionBlur:true});
    assert.deepEqual(motionBlurPreference(reduced,false),initial);
  }
  assert.equal(motionBlurPreference({},true).motionBlur,0);
});

test('manual and existing Off, Subtle and Cinematic choices survive system changes',()=>{
  for(const motionBlur of [0,1,2]){
    const saved=motionBlurPreference({motionBlur},false);
    assert.deepEqual(saved,{motionBlur,autoMotionBlur:false});
    assert.deepEqual(motionBlurPreference(saved,true),saved);
  }
});

test('only the form factor affects resolution rules, with no need for a renderer fingerprint',()=>{
  assert.ok(deviceProfile({platform:'MacIntel',maxTouchPoints:5}).mobile);
  assert.ok(deviceProfile({userAgent:'iPhone'}).mobile);
  assert.ok(deviceProfile({userAgentData:{mobile:true}}).mobile);
  assert.equal(deviceProfile({userAgent:'Windows',maxTouchPoints:5}).mobile,false);
  assert.equal(deviceProfile({userAgent:'Macintosh',maxTouchPoints:0}).mobile,false);
});

test('recommendations are scoped to equivalent workloads, including rotated mobile screens',()=>{
  const key=(w,h,r,nativeResolution=true)=>displayKey(w,h,r,true,{nativeResolution});
  assert.equal(key(390,844,3),key(844,390,3));
  assert.notEqual(key(390,844,3),key(390,844,2));
  assert.notEqual(key(390,844,3),key(390,844,3,false));
  assert.notEqual(key(390,844,3),key(1024,768,3));
});
test('the Auto cache distinguishes explicit effects and motion settings from defaults',()=>{
  const key=options=>displayKey(1920,1080,1,false,options);
  assert.equal(key({}),key({effects:{}}));
  assert.equal(key({effects:{shadows:false,bloom:true}}),key({effects:{bloom:true,shadows:false}}));
  assert.notEqual(key({effects:{bloom:false}}),key({effects:{bloom:true}}));
  assert.notEqual(key({effects:{bloom:false}}),key({}));
  assert.notEqual(key({motionBlur:2,autoMotionBlur:true}),key({motionBlur:2,autoMotionBlur:false}));
  assert.equal(key({motionBlur:2,autoMotionBlur:true}),key({motionBlur:0,autoMotionBlur:true}));
  assert.notEqual(key({motionBlur:2,autoMotionBlur:false}),key({motionBlur:2,autoMotionBlur:false,reducedMotion:true}));
  assert.notEqual(key({motionBlur:1,autoMotionBlur:false}),key({motionBlur:2,autoMotionBlur:false}));
});
test('a result from the previous renderer cannot skip the first updated trial',()=>{
  const data=new Map([['f16-auto-graphics-v1',JSON.stringify([{key:'screen',tier:4,floor:50,time:1}])]]);
  const memory=profileMemory({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},()=>1);
  assert.equal(memory.load('screen'),undefined);
  memory.save('screen',2,50);
  assert.equal(memory.load('screen').tier,2);
});

test('old, corrupt and unavailable local storage cannot force a profile or prevent startup',()=>{
  let time=1,value='not JSON';
  const storage={getItem:()=>value,setItem:(k,v)=>value=v};
  const memory=profileMemory(storage,()=>time);
  assert.equal(memory.load('a'),undefined);
  memory.save('a',0,30);
  assert.equal(memory.load('a').tier,0);
  value=JSON.stringify([{key:'a',time:1,tier:8,floor:50}]);
  assert.equal(memory.load('a'),undefined);
  for(let i=0;i<10;i++)memory.save(String(i),2,50);
  assert.equal(memory.load('0'),undefined);assert.equal(memory.load('9').tier,2);
  time+=8*86400000;
  assert.equal(memory.load('9'),undefined);
  const blocked=profileMemory({getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}});
  blocked.save('x',4,50);assert.equal(blocked.load('x'),undefined);
});
