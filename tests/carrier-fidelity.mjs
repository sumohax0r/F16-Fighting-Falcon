import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {makeCarrier} from '../dist/carrier.js';
import {carrier} from '../dist/airfields.js';

test('carrier detail follows the viewport and zoom, preserving approach cues at long range',()=>{
  const ship=makeCarrier(),camera=new T.PerspectiveCamera(60,1,.1,50000);
  ship.position.set(carrier.x,carrier.y,carrier.z);
  ship.updateMatrixWorld();
  const draw=(distance,height=1080,fov=60,altitude=15)=>{
    const renderer={getCurrentViewport:v=>v.set(0,0,height,height)};
    camera.position.copy(ship.position);
    camera.position.y+=altitude;
    camera.position.z+=distance;
    camera.fov=fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    let triangles=0;
    for(const mesh of ship.children){
      mesh.onBeforeRender(renderer,null,camera);
      const g=mesh.geometry;
      assert.equal(g.index.version,0);
      assert.equal(g.drawRange.start,0);
      triangles+=g.drawRange.count/3;
    }
    return triangles;
  };
  const full=draw(180),middle=draw(650),standard=draw(1250),far=draw(5000);
  assert.ok(full<29000&&middle<full*.6&&standard<middle&&far<standard*.5);
  const [hull,paint,lamps]=ship.children;
  const inView=(mesh,predicate)=>{
    const g=mesh.geometry,p=g.attributes.position;
    return g.index.array.subarray(0,g.drawRange.count).some(
      i=>predicate(p.getX(i),p.getY(i),p.getZ(i)));
  };
  assert.ok(inView(hull,(x,y,z)=>y>45&&z===-18));
  assert.ok(inView(lamps,(x,y,z)=>x< -40&&y>1&&z>180));
  assert.ok(inView(lamps,(x,y)=>y===46));
  assert.equal(draw(2000,1080,12),full);
  assert.equal(draw(300,480),middle);
  assert.equal(draw(300),full);
  ship.userData.updateSurface(0,{},0);
  assert.equal(draw(300),middle);
  draw(300,1080,60,-2);
  assert.equal(paint.geometry.drawRange.count,0);
  assert.ok(lamps.geometry.drawRange.count>0);
});

test('all deck markings face up and the flush fittings share filtered paint artwork',()=>{
  const ship=makeCarrier(),[body,paint]=ship.children;
  const shaders=[body,paint].map(mesh=>{
    const shader={...T.ShaderLib.standard,uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    return shader;
  });
  const map=shaders[1].uniforms.deckPanels.value;
  assert.equal(map,shaders[0].uniforms.deckPanels.value);
  assert.ok(map.isDataTexture&&map.generateMipmaps);
  assert.ok(map.image.data.byteLength<=512*1024);
  assert.equal(map.colorSpace,T.SRGBColorSpace);
  const {normal,position,uv}=paint.geometry.attributes;
  assert.equal(paint.material.side,T.FrontSide);
  assert.equal(uv.count,position.count);
  assert.ok(uv.array.byteLength<=4*uv.count);
  let marked=0;
  for(let i=0;i<uv.count;i++){
    assert.equal(position.getY(i),0);
    assert.equal(normal.getY(i),1);
    const x=uv.getX(i),y=uv.getY(i);
    if(!x)continue;
    const {width,height,data}=map.image;
    const k=4*(Math.floor(y*height)*width+Math.floor(x*width));
    assert.ok(data[k+3]>0);
    marked++;
  }
  assert.ok(marked>=4*(4+38+70+12));
});
