import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {worldShadows} from '../dist/world-shadows.js';

function fixture(t){
  const scene=new T.Scene(),town=new T.Group(),jet=new T.Group();
  const camera=new T.PerspectiveCamera(),f={pos:new T.Vector3(31000,84,-18000),agl:4};
  const sun=new T.Vector3(-.83,.52,-.4).normalize();
  camera.position.copy(f.pos);
  jet.position.copy(f.pos);
  town.name='Coastal settlements';scene.add(town);
  const block=new T.Mesh(new T.BoxGeometry(22,40,23));
  block.name='Port Alder · skyline';
  block.position.copy(f.pos).add(new T.Vector3(0,14,-75));town.add(block);
  const background=new T.Mesh(new T.BoxGeometry(200,40,200));
  background.position.copy(f.pos);background.name='World floor';scene.add(background);
  const poses=[];
  for(const name of ['skin','lifting surfaces','lamp']){
    const m=new T.Mesh(new T.BoxGeometry(1,1,1));m.material.name=name;
    jet.add(m);poses.push(m);
  }
  const calls=[],old=new T.WebGLRenderTarget(1,1);
  let target=old,cleared=false;
  const renderer={
    setRenderTarget(next){target=next},
    getRenderTarget(){return target},
    clearDepth(){cleared=true},
    render(root,cam){
      assert.equal(cleared,true);
      cleared=false;
      assert.ok(target.scissorTest&&target.depthTexture);
      assert.deepEqual(target.viewport,target.scissor);
      assert.ok(cam.isOrthographicCamera);
      root.updateMatrixWorld(true);
      const draws=root.isScene?root.children.filter(m=>m.visible):[root];
      for(const m of draws)assert.equal(m.material.colorWrite,false);
      calls.push({draws,rect:target.viewport.toArray()});
    }
  };
  const shadows=worldShadows(renderer),u=shadows.uniforms;
  t.after(()=>shadows.dispose());
  const render=(level=4,time=1,w={sun})=>{
    calls.length=0;
    const active=shadows.render(scene,camera,f,w,jet,level,time);
    assert.equal(target,old,'caller render target restored');
    return active;
  };
  return {scene,camera,f,jet,sun,block,poses,u,calls,render,town};
}

test('graphics tiers select 0, 0, 1, 2, 3 cascades and one live aircraft tile',t=>{
  const {camera,f,jet,u,calls,render}=fixture(t);
  for(const tier of [0,1,2,3,4,0]){
    const n=Math.max(0,tier-1);
    assert.equal(render(tier),n>0);
    assert.equal(calls.length,n?n+1:0);
    assert.equal(u.sunTileGain.value.x,n);
    if(!n){assert.equal(u.sunDepthAtlas.value,null);continue}
    const width=[0,0,512,768,1024][tier];
    assert.equal(u.sunDepthAtlas.value.image.width,2*width);
    assert.deepEqual(calls.at(-1).rect,[width,width,width/2,width/2]);
    for(let i=0;i<n;i++)assert.deepEqual(calls[i].rect,[(i%2)*width,(i>>1)*width,width,width]);
  }
  camera.position.y=f.pos.y=f.agl=jet.position.y=12000;
  render(4);
  assert.deepEqual(calls,[]);
  assert.equal(u.sunDepthAtlas.value,null,'high-altitude starts allocate no atlas');
});

test('only the aircraft redraws until a cut, sun movement, replay seek or structural change',t=>{
  const {camera,jet,f,sun,block,u,calls,render}=fixture(t);
  render();
  const matrix=u.sunTiles.value[0].clone();
  assert.equal(calls[0].draws.length,1);
  assert.equal(calls[0].draws[0].geometry,block.geometry);
  camera.position.x+=2;
  jet.position.x=f.pos.x+=2;
  render(4,1.1);
  assert.equal(calls.length,1);
  assert.deepEqual(u.sunTiles.value[0],matrix);
  block.geometry.index.array.fill(0);
  block.geometry.index.needsUpdate=true;
  render(4,1.2);
  assert.equal(calls.length,4);
  render(4,.5);
  assert.equal(calls.length,4);
  sun.set(.2,.9,-.1).normalize();
  render(4,.6);
  assert.equal(calls.length,4);
  camera.position.x+=10000;
  render(4,.7);
  assert.equal(calls.length,0);
  assert.equal(u.sunTileGain.value.z,0);
  assert.equal(u.sunTileGain.value.w,0);
});

test('jet silhouette stays registered through banking and folds onto any depth along the sun ray',t=>{
  const {f,jet,sun,poses,u,calls,render}=fixture(t);
  jet.visible=false; // The cockpit hides its exterior from the pilot.
  jet.rotation.z=1.1;
  render();
  const batch=calls.at(-1).draws[0];
  assert.equal(batch.geometry.index.count,72,'two opaque sections, no light');
  const tile=u.sunTiles.value[3];
  const origin=f.pos.clone().applyMatrix4(tile);
  for(const reach of [3,12,80,225]){
    const hit=f.pos.clone().addScaledVector(sun,-reach).applyMatrix4(tile);
    assert.ok(Math.abs(hit.x-origin.x)<1e-7&&Math.abs(hit.y-origin.y)<1e-7);
    assert.ok(hit.z>origin.z&&hit.z<1);
  }
  const tip=new T.Vector3(4,0,0);
  const real=tip.clone().applyMatrix4(poses[1].matrixWorld).applyMatrix4(tile);
  const pose=batch.material.uniforms.pose.value[1];
  assert.ok(tip.clone().applyMatrix4(pose).distanceTo(real)<1e-8);
  poses[1].visible=false;
  render();
  assert.equal(tip.applyMatrix4(pose).length(),0,'lost wing no longer casts');
  f.crashed=true;
  render();
  assert.equal(calls.length,0);
  assert.equal(u.sunTileGain.value.w,0);
});

test('airfield instances keep their live damage matrices, night and rain do not leave a cached shadow',t=>{
  const {scene,town,f,sun,calls,u,render}=fixture(t);
  scene.remove(town);
  const airport=new T.Group();
  airport.name='North Coast Airfield';airport.position.copy(f.pos);
  const mesh=new T.InstancedMesh(new T.BoxGeometry(20,15,30),new T.MeshBasicMaterial(),2);
  mesh.name='Building shells';
  mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-55));
  airport.add(mesh);scene.add(airport);
  render(2);
  const source=calls[0].draws[0];
  assert.equal(source.count,2);
  assert.equal(source.instanceMatrix,mesh.instanceMatrix);
  mesh.instanceMatrix.needsUpdate=true;
  render(2);
  assert.equal(calls.length,2);
  for(const w of [{sun,night:1},{sun,storm:1}]){
    render(2,2,w);
    assert.equal(calls.length,0);
    assert.equal(u.sunTileGain.value.z,0);
    assert.equal(u.sunTileGain.value.w,0);
  }
});
