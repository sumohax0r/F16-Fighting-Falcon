import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {aircraftFinish} from '../dist/aircraft-surface.js';

function fixture(){
  const {enamel,surfaceEffects}=aircraftFinish(true);
  const skin={map:new T.Texture(),profile:new T.Texture()};
  const wing=enamel('wing',.31,.48,skin,-6,6,.69);
  const water=wing.uniforms.coatWater;
  function step(f,dt,rain=0,effects={},spray=0){
    f.time+=dt;
    surfaceEffects(effects,f,{rain},dt,spray);
    return water.value;
  }
  return {wing,water,step};
}

test('rain and spray wet the coat per flight and airspeed accelerates drying',()=>{
  const {wing,water,step}=fixture();
  const slow={time:0,speed:0},fast={time:0,speed:0};
  const wet=step(slow,2,1);
  assert.ok(wet>.9&&wet<1);
  for(let i=0;i<120;i++)step(fast,1/60,1);
  assert.ok(Math.abs(wet-water.value)<1e-9);
  assert.equal(step(fast,0,0,{roughness:false}),0);
  const restored=step(fast,0);
  assert.ok(Math.abs(wet-restored)<1e-9);
  fast.speed=220;
  const dry=step(fast,5);
  assert.ok(dry<.15&&step(slow,5)>.7);
  fast.time=0;
  assert.equal(step(fast,0),0);
  assert.ok(step(fast,2,0,{},1)>0);
  assert.ok(wing.uniforms.coatSoil.value.y>0);
});

test('detached paint shares water history while parked paint stays independent',()=>{
  const {wing,water,step}=fixture();
  const loose=wing.clone(),parked=wing.parked();
  step({time:5,speed:90},1,.9);
  assert.equal(loose.uniforms.coatWater,water);
  assert.ok(water.value>0);
  assert.equal(parked.uniforms.coatWater.value,0);
  const shader={...T.ShaderLib.standard,uniforms:{}};
  loose.onBeforeCompile(shader);
  assert.equal(shader.uniforms.coatWater,water);
  for(const map of ['panelProfile','normalMap','roughnessMap']){
    assert.equal(shader.fragmentShader.split('texture2D('+map+',').length-1,1);
  }
});
