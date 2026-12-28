import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera,Scene} from '../dist/three.module.js';
import {createTerrain,ground,damageTerrain,resetTerrain} from '../dist/terrain.js';
import {along,direction} from '../dist/pass.js';
import {fronts} from '../dist/atmosphere.js';
import {setTier} from '../dist/fidelity.js';

test('changing terrain detail mid-pass reuses the material and preserves the impact surface',async t=>{
  const scene=new Scene(),settings={};
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;resetTerrain()});
  globalThis.fetch=async url=>new Response(await readFile(url));
  const terrain=createTerrain(scene,undefined,8);
  await terrain.ready;
  const camera=new PerspectiveCamera(59,16/9,1,72000),dir=direction(10400);
  camera.position.copy(along(10400));
  camera.lookAt(along(10840));camera.updateMatrixWorld();
  const land=scene.getObjectByName('Haldor Range'),material=land.material;
  const uniforms=material.uniforms,relief=uniforms.relief.value;
  const bank=Array.from({length:18},(_,i)=>{
    const p=camera.position.clone(),d=125+i*9;
    p.x+=dir.z*d;p.z-=dir.x*d;p.y=ground(p.x,p.z);
    return p;
  });
  const heights=()=>bank.map(p=>ground(p.x,p.z));
  const originalBank=heights();
  assert.ok(damageTerrain(bank[6],46,10));
  const hit=heights();
  assert.ok(hit[6]<originalBank[6]);
  for(const tier of [0,1,2,3,4,3,0]){
    setTier(settings,tier);
    terrain.update(camera,11,fronts[3],settings.quality,settings.fidelity);
    assert.equal(land.material,material);
    assert.equal(uniforms.fidelityTier.value,tier);
    assert.equal(uniforms.relief.value,relief);
    assert.equal(uniforms.graniteMap.value.anisotropy,Math.min(8,1<<tier));
    assert.deepEqual(heights(),hit);
    const version=uniforms.earth.value.version;
    terrain.update(camera,12,fronts[2],settings.quality,settings.fidelity);
    assert.equal(uniforms.earth.value.version,version,'same tier should not reupload detail textures');
  }
  terrain.update(camera,9,fronts[0],settings.quality,settings.fidelity);
  assert.deepEqual(heights(),originalBank,'rewinding before impact restores the intact cliff');
});
