import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from '../dist/three.module.js';
import {damageFlash} from '../dist/damage-flash.js';
import {damageStreaks} from '../dist/damage-streaks.js';
import {damagePlume} from '../dist/damage-plume.js';

function sequence(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

const pos=Object.freeze(new Vector3(43012,1840,-27220));
const vel=Object.freeze(new Vector3(74,-12,-334));
const normal=Object.freeze(new Vector3(0,1,0));

// Only compare the live slots. The rest may still hold a previous burst.
function sample(mesh,limit){
  const {attributes,instanceCount:n}=mesh.geometry;
  assert.ok(mesh.visible&&n>0&&n<=limit);
  const frame=[mesh.position.toArray()];
  for(const attr of Object.values(attributes))if(attr.isInstancedBufferAttribute){
    assert.ok(n<=attr.count);
    frame.push(attr.array.slice(0,n*attr.itemSize));
  }
  assert.ok(frame.every(values=>values.every(Number.isFinite)));
  return frame;
}

for(const [name,create,limit] of [
  ['impact flash',damageFlash,24],['sparks',damageStreaks,192],['plume',damagePlume,128]
])test('airframe '+name+' replays exactly, reuses one bounded batch and clears on seek or expiry',()=>{
  const scene=new Scene(),effect=create(scene),emit=effect.burst??effect.emit;
  function burst(seed){
    emit(pos,vel,normal,1,sequence(seed));
    effect.step(1/60);
    return sample(scene.children[0],limit);
  }
  const first=burst(701),mesh=scene.children[0],geometry=mesh.geometry;
  effect.reset();
  assert.ok(!mesh.visible);
  assert.deepEqual(burst(701),first);
  effect.reset();
  assert.notDeepEqual(burst(702),first);
  const single=geometry.instanceCount;
  const random=sequence(800);
  for(let i=0;i<512;i++)emit(pos,vel,normal,i%2?1:.25,random);
  effect.step(0);
  assert.equal(scene.children.length,1);
  assert.equal(scene.children[0].geometry,geometry);
  assert.ok(geometry.instanceCount>single);
  sample(mesh,limit);
  for(let i=0;i<120;i++)effect.step(1/60);
  assert.ok(!mesh.visible);
  assert.equal(geometry.instanceCount,0);
});

test('hot smoke outlasts cold mist and catches up to the same age after a skipped frame',()=>{
  const scene=new Scene(),plume=damagePlume(scene);
  plume.emit(pos,vel,normal,0,sequence(12));
  plume.emit(pos,vel,normal,1,sequence(13));
  const mesh=scene.children[0];
  assert.equal(mesh.geometry.instanceCount,2);
  plume.step(.5);
  assert.equal(mesh.geometry.instanceCount,1);
  const smoke=sample(mesh,128);
  plume.reset();
  plume.emit(pos,vel,normal,1,sequence(13),.5);
  assert.deepEqual(sample(mesh,128),smoke);
});
