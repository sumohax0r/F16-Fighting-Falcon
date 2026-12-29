import test from 'node:test';
import assert from 'node:assert/strict';
import {ShaderLib,Vector3} from '../dist/three.module.js';
import {makeCarrier} from '../dist/carrier.js';
import {carrier} from '../dist/airfields.js';
import {strikeWorld,resetWorld} from '../dist/worldDamage.js';

function shaderFor(mesh){
  const shader={...ShaderLib.standard,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  return shader;
}

test('deck paint and non-skid keep the same water and wheel marks across tier changes',()=>{
  const ship=makeCarrier();
  const [base,paint]=ship.children.slice(0,2).map(shaderFor);
  const u=base.uniforms,update=ship.userData.updateSurface;
  for(const key of ['surfaceTier','surfaceRain','surfaceWet','treadLine','treadStamp','treadBias',
    'surfaceTracks','surfaceReflections','surfaceGloss','islandHeight']){
    assert.ok(u[key]);
    assert.equal(paint.uniforms[key],u[key],key);
  }
  for(const shader of [base,paint]){
    assert.equal(shader.fragmentShader.match(/float tireMark\(/g).length,1);
    assert.ok(shader.fragmentShader.includes('tireMark(deckPos)'));
    assert.ok(shader.fragmentShader.includes('deckMirror(deckPos,reflected,roughnessFactor)'));
  }
  const versions=ship.children.map(m=>m.material.version);
  const jet={grounded:true,surface:'carrier',speed:50,touch:.6,heading:0,
    pos:new Vector3(carrier.x,carrier.y+1.92,carrier.z+95)};
  update(10,{storm:1},4,jet);
  assert.equal(u.surfaceWet.value,1);
  jet.pos.z-=1;
  update(10.02,{storm:1},4,jet);
  assert.ok(u.treadStamp.value.some(s=>s.x>.99&&s.w>0));
  for(let tier=4;tier>=0;tier--){
    update(10.02,{},tier);
    assert.equal(u.surfaceTier.value,tier);
    assert.equal(u.surfaceTracks.value,tier>=2);
    assert.equal(u.surfaceReflections.value,tier>=3);
    assert.equal(u.surfaceGloss.value,true);
    assert.equal(u.surfaceWet.value,1);
    assert.ok(u.treadStamp.value.some(s=>s.w>0));
  }
  update(10.02,{storm:1},4,jet,{tracks:false,reflections:false});
  assert.equal(u.surfaceTracks.value,false);
  assert.equal(u.surfaceReflections.value,false);
  assert.equal(u.surfaceGloss.value,false);
  assert.ok(u.treadStamp.value.every(s=>s.w===0));
  jet.pos.z-=1;
  update(10.04,{storm:1},0,jet,{tracks:true,reflections:true});
  assert.equal(u.surfaceTracks.value,true);
  assert.equal(u.surfaceReflections.value,true);
  assert.equal(u.surfaceGloss.value,true);
  assert.equal(u.surfaceWet.value,1);
  assert.ok(u.treadStamp.value.some(s=>s.w>0));
  assert.deepEqual(ship.children.map(m=>m.material.version),versions);
  update(18,{},2);
  assert.ok(u.surfaceWet.value>0&&u.surfaceWet.value<1);
  update(1,{},2);
  assert.equal(u.surfaceWet.value,0);
  assert.ok(u.treadStamp.value.every(s=>s.w===0));
});

test('deck reflection tracks collapse and reversal of the carrier island',t=>{
  const ship=makeCarrier(),height=shaderFor(ship.children[0]).uniforms.islandHeight;
  t.after(resetWorld);
  function at(time){
    ship.userData.updateDamage(time);
    ship.userData.updateSurface(time,{rain:1},4);
    return height.value;
  }
  const intact=at(0);
  assert.equal(intact,20.95);
  const mast=new Vector3(carrier.x+52.5,carrier.y+45,carrier.z-18);
  assert.equal(strikeWorld(mast,.1,5,'missile'),1);
  const partial=at(5.8),down=at(7);
  assert.ok(down>0&&down<2&&down<partial&&partial<intact);
  assert.equal(at(2),intact);
  assert.equal(at(5.8),partial);
});
