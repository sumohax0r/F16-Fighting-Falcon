import test from 'node:test';
import assert from 'node:assert/strict';
import {WebGLRenderTarget,DepthTexture,PerspectiveCamera} from '../dist/three.module.js';
import {sceneAA,sceneHistory} from '../dist/scene-aa.js';
import {waterProbe} from '../dist/water-probe.js';

function fixture(tier=4){
  let draws=0;
  const renderer={capabilities:{isWebGL2:true,maxSamples:4},setRenderTarget(){},render(){draws++}};
  const rt=new WebGLRenderTarget(900,600,{depthTexture:new DepthTexture(900,600)});
  const resolve=sceneAA(renderer,rt);
  resolve.resize(rt.width,rt.height,tier);
  const camera=new PerspectiveCamera(49,1.5,1,72000);
  camera.position.set(-16352,75,4708);
  const pilot={},probe=waterProbe(renderer),u=probe.uniforms;
  let time=0;
  function frame(owner=pilot,step=1/60,still=false,effects,level=tier){
    time+=step;
    camera.updateMatrixWorld();
    const before=draws;
    probe.prepare(camera,level,owner,time,effects);
    assert.equal(draws,before,'no second landscape or screen pass');
    return resolve.resolve(camera,true,still);
  }
  return {frame,u,camera,rt,renderer,resolve};
}

test('high water reflections borrow the previous resolved image and its matching view, never the active target',()=>{
  for(const tier of [3,4]){
    const {frame,u,camera,rt,renderer}=fixture(tier);
    rt.viewport.set(0,0,720,480);
    const first=frame(),source=sceneHistory(renderer);
    assert.equal(u.waterHistoryMix.value,0);
    const clip=source.clip.clone(),depth=source.depth;
    camera.translateZ(-6);camera.rotateX(.015);
    const next=frame();
    assert.equal(u.waterHistory.value,first);
    assert.equal(u.waterDepth.value,depth);
    assert.notEqual(first,next);
    assert.notEqual(first,rt.texture);
    assert.deepEqual(u.waterArea.value.toArray(),[.8,.8]);
    assert.deepEqual(u.waterClip.value,clip);
    assert.deepEqual(u.waterEye.value,camera.position);
    assert.ok(u.waterHistoryMix.value>0&&u.waterHistoryMix.value<1);
    for(let i=0;i<15;i++)frame();
    assert.equal(u.waterHistoryMix.value,1);
  }
});

test('water detail can use temporal history independently and loses confidence through fast pans',()=>{
  const {frame,u,camera}=fixture();
  frame();
  const previous=camera.position.clone();
  camera.translateZ(-7);
  const custom={waterReflections:true,reflections:false};
  for(let i=0;i<15;i++){
    frame(undefined,1/60,false,custom,0);
    if(!i)assert.deepEqual(u.waterOrigin.value,previous);
  }
  assert.equal(u.waterHistoryMix.value,1);
  camera.rotateY(.275);frame();
  assert.ok(u.waterHistoryMix.value>0&&u.waterHistoryMix.value<.85);
  camera.aspect=1.8;frame();
  assert.equal(u.waterHistoryMix.value,0);
  frame();
  assert.ok(u.waterHistoryMix.value>0);
  frame(undefined,1/60,false,{waterReflections:false,reflections:true});
  assert.equal(u.waterHistoryMix.value,0);
  assert.equal(u.waterHistory.value,null);
  assert.equal(u.waterDepth.value,null);
});

test('lower graphics tiers, high-altitude passes, camera cuts and invalid history use the terrain reflection alone',()=>{
  for(const tier of [0,1,2]){
    const {frame,u}=fixture(tier);
    frame();frame();
    assert.equal(u.waterHistoryMix.value,0);
    assert.equal(u.waterHistory.value,null);
  }
  const {frame,u,camera,resolve}=fixture();
  const off=()=>{
    assert.equal(u.waterHistoryMix.value,0);
    assert.equal(u.waterDepth.value,null);
    assert.equal(u.waterHistory.value,null);
  };
  frame();frame();assert.ok(u.waterHistoryMix.value>0);
  camera.rotateY(.6);frame();off();
  frame();assert.ok(u.waterHistoryMix.value>0);
  camera.position.y=1700;frame();frame();off();
  camera.position.y=70;frame();off();
  frame();assert.ok(u.waterHistoryMix.value>0);
  frame({});off();
  frame();frame();assert.ok(u.waterHistoryMix.value>0);
  frame(undefined,.25);off();
  frame(undefined,1/60,true);frame();off();
  frame();assert.ok(u.waterHistoryMix.value>0);
  resolve.resize(900,600,4);frame();off();
});
