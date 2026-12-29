import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from '../dist/three.module.js';
import {tireWake} from '../dist/airflow.js';
import {gearY} from '../dist/airfields.js';

function roll(overrides={}){
  const scene=new Scene(),step=tireWake(scene);
  const f={grounded:true,surface:'grass',pos:new Vector3(0,35+gearY,0),time:0,
    forward:new Vector3(0,0,-1),up:new Vector3(0,1,0),speed:64,...overrides};
  const mesh=scene.children[0],geo=mesh.geometry;
  function frame(time,effects={},rain=0,show=true){
    const dt=time-f.time;
    f.time=time;f.pos.addScaledVector(f.forward,f.speed*dt);
    step(f,dt,{rain},900,show,effects);
  }
  return {f,mesh,geo,frame};
}

test('grass, rubber and water respond independently of the extra debris setting',()=>{
  const {frame,f,mesh,geo}=roll();
  frame(0,{dirt:false,spray:true,particles:true});
  assert.equal(mesh.visible,false);
  frame(.1,{dirt:true,spray:false,particles:false});
  assert.ok(mesh.visible);
  assert.equal(geo.drawRange.count,12);
  const count=geo.instanceCount,version=geo.attributes.origin.version;
  frame(.1,{dirt:true,spray:false,particles:true});
  assert.equal(geo.drawRange.count,36);
  assert.equal(geo.instanceCount,count);
  assert.equal(geo.attributes.origin.version,version);
  f.surface='runway';
  frame(.2,{spray:true,dirt:false},1);
  assert.ok(mesh.visible);
  assert.equal(geo.attributes.load.getY(0),1);
  frame(.3,{spray:false,dirt:true},1);
  assert.equal(mesh.visible,false);
  f.touch=.8;
  frame(.4,{spray:false,dirt:true});
  assert.ok(mesh.visible);
  assert.equal(geo.attributes.load.getX(0),1);
  frame(.5,{dirt:false,spray:false,particles:true},1);
  assert.equal(geo.instanceCount,0);
  assert.equal(mesh.visible,false);
});

test('tire wash follows the projected axle and leaves earlier material in its launch frame',()=>{
  const {f,geo,frame}=roll({strut:.12,heave:-.12});
  f.pos.y-=.12;
  f.up.set(0,Math.sqrt(.99),.1);
  f.forward.set(0,.1,-Math.sqrt(.99));
  frame(0);
  const {origin,motion}=geo.attributes;
  assert.ok(Math.abs(origin.getY(0)-35)<1e-5);
  assert.ok(Math.abs(origin.getZ(0)-(.506*Math.sqrt(.99)-1.479*.1))<1e-5);
  const first=origin.array.slice(0,4);
  f.forward.set(1,0,0);
  frame(.1);
  assert.deepEqual(origin.array.slice(0,4),first);
  assert.equal(motion.getY(0),-1);
  assert.equal(motion.getX(geo.instanceCount-1),1);
  const version=origin.version;
  f.rebound=true;
  frame(.2);
  assert.equal(origin.version,version);
  for(let i=3;i<=16;i++)frame(i*.1);
  assert.equal(geo.instanceCount,0);
});

test('wheel samples are distance based, bounded and retired in cockpit, crashes and rewinds',()=>{
  let expected;
  for(const hz of [24,60,120,240]){
    const {f,frame,mesh,geo}=roll({surface:'pavement',gearFailure:'tire',gearSide:-1});
    for(let i=0;i<=hz;i++)frame(i/hz);
    expected??=geo.instanceCount;
    assert.equal(geo.instanceCount,expected);
    assert.equal(geo.attributes.load.getW(0),-1);
    for(let i=hz+1;i<=hz*4;i++)frame(i/hz);
    assert.equal(geo.instanceCount,geo.attributes.origin.count);
    assert.ok(geo.attributes.origin.updateRanges.length<=6);
    frame(.3);
    assert.equal(geo.instanceCount,1);
    const version=geo.attributes.origin.version;
    frame(.4,{},0,false);
    assert.equal(mesh.visible,false);
    assert.equal(geo.attributes.origin.version,version);
    f.crashed=true;
    frame(.5);
    assert.equal(geo.instanceCount,0);
  }
});
