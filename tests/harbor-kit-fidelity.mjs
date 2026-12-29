import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {boat,ferry,pier} from '../dist/harbor.js';
import {patrol} from '../dist/mission-patrol.js';
import {buoy} from '../dist/mission-buoy.js';
import {tug} from '../dist/mission-tug.js';
import {missionDetail} from '../dist/mission-detail.js';

test('mission hulls and gates share one mip chain and keep the same coating through LOD changes',()=>{
  let paint;
  for(const build of [boat,ferry,pier,patrol,buoy,tug]){
    const model=build(),body=model.children[0],full=body.geometry;
    paint??=body.material;
    const {uv,coat,position,normal}=full.attributes;
    assert.equal(body.material,paint);
    assert.equal(uv.count,position.count);
    assert.equal(coat.count,position.count);
    assert.ok(uv.array.byteLength+coat.array.byteLength<=8*position.count);
    // Check the local projection across the entire gate and both hull ends.
    // A wrapped short at either end would smear the map across a long face.
    for(let i=0;i<position.count;i+=27){
      const x=Math.abs(normal.getX(i)),y=Math.abs(normal.getY(i)),z=Math.abs(normal.getZ(i));
      const top=y>Math.max(x,z),side=!top&&x>z;
      const u=side?position.getZ(i):position.getX(i);
      const v=top?position.getZ(i):position.getY(i);
      assert.ok(Math.abs(128*uv.getX(i)-32-u)<.0011);
      assert.ok(Math.abs(128*uv.getY(i)-32-v)<.0011);
    }
    missionDetail(model,1);
    assert.ok(body.geometry.index.count<position.count);
    assert.equal(body.geometry.attributes.uv,uv);
    assert.equal(body.geometry.attributes.coat,coat);
    missionDetail(model,0);
    assert.equal(body.geometry,full);
  }
  assert.ok(paint.map.isDataTexture&&paint.map.generateMipmaps);
  assert.ok(paint.map.image.data.byteLength<=256*256*4);
  assert.equal(paint.map.minFilter,T.LinearMipmapLinearFilter);
});

test('a damaged tug retains its projected grain when its paint is cloned and its hull bends',()=>{
  const model=tug(),body=model.children[0],paint=body.material;
  const {uv,position}=body.geometry.attributes,original=uv.array.slice(),clean=position.array.slice();
  const actor={pos:new T.Vector3(),hdg:0};
  model.userData.animate(0,actor,{}, {tug:actor},{bombMiss:true,burst:new T.Vector3(1,0,0)});
  assert.notEqual(body.material,paint);
  assert.equal(body.material.map,paint.map);
  assert.ok(position.array.some((v,i)=>v!==clean[i]));
  assert.deepEqual(uv.array,original);
  const shader={...T.ShaderLib.standard};
  body.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/attribute float coat/);
  assert.match(shader.fragmentShader,/texture2D\(map,vMapUv\)/);
  model.userData.animate(0,actor,{}, {tug:actor},{});
  assert.equal(body.material,paint);
  assert.deepEqual(position.array,clean);
});
