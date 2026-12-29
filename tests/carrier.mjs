import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {makeCarrier} from '../dist/carrier.js';
import {carrier,catapults,onDeck} from '../dist/airfields.js';
import {solidHit} from '../dist/solids.js';
import {tractorPositions} from '../dist/carrier-tractors.js';

const ship=makeCarrier();
ship.updateMatrixWorld();
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
const below=(x,z,mesh=ship)=>{
  ray.ray.origin.set(x,60,z);
  return ray.intersectObject(mesh,true)[0]?.point.y;
};

test('carrier uses three static batches, no lights or external textures',()=>{
  assert.ok(ship.isGroup);
  assert.deepEqual(ship.position.toArray(),[0,0,0]);
  assert.equal(ship.children.length,3);
  let triangles=0;
  for(const child of ship.children) {
    assert.ok(child.isMesh && !child.material.map);
    const g=child.geometry;
    assert.ok(g.index && g.attributes.color.count===g.attributes.position.count);
    for(const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite));
    triangles+=g.index.count/3;
    assert.ok(g.boundingSphere.radius>0);
  }
  assert.ok(triangles<29000,'close-range fittings fit the deck budget');
  const bounds=new T.Box3().setFromObject(ship);
  assert.ok(bounds.min.y < -carrier.y);
  assert.equal(bounds.max.y,46);
});

test('deck details and tow tractors use the same static buffers near and far',()=>{
  const camera=new T.PerspectiveCamera(60,1.5,.15,30000);
  const indices=ship.children.map(m=>m.geometry.index);
  function triangles(z,fov=60){
    camera.position.set(0,15,z);camera.fov=fov;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    let n=0;
    for(const [i,m] of ship.children.entries()){
      const g=m.geometry;
      m.onBeforeRender(null,null,camera,g,m.material);
      assert.equal(g.index,indices[i]);
      assert.equal(g.index.version,0);
      assert.equal(g.drawRange.start,0);
      n+=Math.min(g.index.count,g.drawRange.count)/3;
    }
    return n;
  }
  const close=triangles(30),far=triangles(4000);
  assert.ok(far<11000,'distant carrier keeps the original silhouette budget');
  assert.ok(close>far+5000,'close pass resolves the machinery');
  assert.equal(triangles(2000,12),close,'a zoomed sensor sees the high-detail mesh');
  assert.equal(triangles(2000),far);
  assert.equal(triangles(150),close);
});

test('paint and non-skid share one procedural grain texture without DOM or external assets',()=>{
  const [metal,paint]=ship.children.map(mesh=>mesh.material);
  let grain;
  for(const material of [metal,paint]){
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,
      fragmentShader:T.ShaderLib.standard.fragmentShader};
    material.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.includes('vDeck=vec3('));
    assert.ok(shader.fragmentShader.includes('textureGrad(deckGrain'));
    assert.equal(shader.uniforms.deckPaint.value,material===paint);
    const texture=shader.uniforms.deckGrain.value;
    assert.ok(texture.isDataTexture&&texture.generateMipmaps);
    assert.equal(texture.minFilter,T.LinearMipmapLinearFilter);
    assert.ok(texture.image.data.byteLength<=262144);
    if(grain)assert.equal(texture,grain);
    grain=texture;
  }
});

test('unobstructed 480 × 75 m landing strip is flat at deck level',()=>{
  assert.equal(carrier.halfLength,240);
  assert.equal(carrier.halfWidth,37.5);
  for(const child of ship.children) {
    const a=child.geometry.attributes.position;
    for(let i=0;i<a.count;i++) if(a.getY(i)>0)
      assert.ok(Math.abs(a.getX(i))>carrier.halfWidth,'raised vertex in the landing strip');
  }
  for(const z of [-240,-239.9,-205,-160,-90,-52,-20,0,24,53,...carrier.wires,174,205,239.9,240])
    for(const x of [-37.5,-37.49,-25,-12.5,-3,0,8,16,25,37.49,37.5])
      assert.ok(Math.abs(below(x,z))<1e-5,'deck at '+[x,z]);
  assert.ok(below(52.5,-18)>40);
  assert.ok(below(-43.2,180)>3);
  for(const [x,z,d] of tractorPositions){
    const height=below(x-.48*d,z-.85*d);
    assert.ok(height>1.6&&height<2.2,'tractor kept vehicle size at '+[x,z]);
  }
});

test('arresting stripes cover the simulated wires and deck follows the service rim',()=>{
  const paint=ship.getObjectByName('Flight deck markings');
  for(const z of carrier.wires) for(const x of [-24.7,0,24.7])
    assert.ok(Math.abs(below(x,z,paint))<1e-5);
  for(const {x,z} of catapults)for(const station of [z,-180,-220])
    assert.ok(Math.abs(below(x,station,paint))<1e-5);
  const hull=ship.getObjectByName('Hull and island');
  for(const [z,left,right] of carrier.rim) for(const x of [-left+.05,right-.05])
    assert.ok(below(x,z,hull)>=-1e-5,'deck reaches edge at '+[x,z]);
});

test('extended bow, stern and tapered deck match camera collision and wheel contact',()=>{
  const sweep=(x,z)=>solidHit(
    new T.Vector3(carrier.x+x,carrier.y+1,carrier.z+z),
    new T.Vector3(carrier.x+x,carrier.y-1,carrier.z+z));
  for(const [x,z] of [[0,239.99],[37.49,-239.99],[-46.2,-160],[56,115],[-47,191]]){
    assert.ok(onDeck(carrier.x+x,carrier.z+z));
    assert.equal(sweep(x,z),.5);
  }
  for(const [x,z] of [[0,240.01],[37.51,-239.99],[-48,-160],[59,115],[-50,191]]){
    assert.ok(!onDeck(carrier.x+x,carrier.z+z));
    assert.equal(sweep(x,z),Infinity);
  }
});

test('the active wire yields to the moving hook and restores at release or rewind',()=>{
  const paint=ship.getObjectByName('Flight deck markings');
  const position=paint.geometry.attributes.position,initial=position.array.slice();
  const update=ship.userData.updateSurface;
  for(const caughtWire of carrier.wires){
    const version=position.version;
    const f={arrest:30,caughtWire};
    update(4,{},2,f);
    update(5,{},2,f);
    assert.equal(position.version,version+1);
    for(const z of carrier.wires){
      const visible=below(10,z,paint)!==undefined;
      assert.equal(visible,z!==caughtWire);
    }
    update(1,{},2);
    assert.deepEqual(position.array,initial);
  }
});
