import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera} from '../dist/three.module.js';
import {cities} from '../dist/skyline-plan.js';
import {createTerrain} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';

test('building finishes share the terrain atlas and switch in place across all districts',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(55,16/9,.5,72000);
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  const {uniforms}=scene.getObjectByName('Haldor Range').material;
  const town=scene.getObjectByName('Coastal settlements');
  const coastal=town.getObjectByName('South crofts · houses').material;
  const batches=[];
  for(const {name} of cities){
    const facade=town.getObjectByName(name+' · skyline').material;
    for(const layer of ['skyline','balconies','frontage']){
      const meshes=town.getObjectsByProperty('name',name+' · '+layer);
      assert.ok(meshes.length);
      for(const mesh of meshes){
        assert.equal(mesh.material,facade);
        batches.push(mesh);
      }
    }
  }
  for(const layer of ['houses','yards','street detail']){
    const mesh=town.getObjectByName('South crofts · '+layer);
    assert.equal(mesh.material,coastal);
    batches.push(mesh);
  }
  const materials=new Map(batches.map(mesh=>[mesh,mesh.material]));
  const options=['normals','roughness','wear','shadows','indirect','occlusion','reflections'];
  const key=option=>'terrain'+option[0].toUpperCase()+option.slice(1);
  for(const mat of new Set(materials.values())){
    assert.equal(mat.uniforms.earth,uniforms.earth);
    const shader=mat.fragmentShader;
    const samplers=Array.from(shader.matchAll(/uniform\s+(?:highp\s+)?sampler\w+\s+([^;]+);/g),
      m=>m[1].split(',')).flat();
    assert.ok(samplers.length<=16);
    for(const option of options){
      assert.equal(mat.uniforms[key(option)],uniforms[key(option)]);
      assert.ok(shader.slice(shader.lastIndexOf('void main(')).includes(key(option)),option);
    }
  }
  const {x,y,z}=cities[0];
  camera.position.set(x,y+28,z);
  camera.updateMatrixWorld();
  const draw=effects=>terrain.update(camera,0,fronts[0],1,2,undefined,effects);
  draw({});
  const atlas=uniforms.earth.value,version=atlas.version;
  for(const active of [[],...options.map(name=>[name]),options,[]]){
    const effects=Object.fromEntries(options.map(name=>[name,active.includes(name)]));
    draw(effects);
    for(const option of options)assert.equal(uniforms[key(option)].value,effects[option],option);
    assert.equal(uniforms.earth.value,atlas);
    assert.equal(atlas.version,version);
    for(const [mesh,material] of materials)assert.equal(mesh.material,material);
  }
});
