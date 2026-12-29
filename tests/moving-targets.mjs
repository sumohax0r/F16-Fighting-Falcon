import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {solidHit} from '../dist/solids.js';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3,Matrix4,Frustum,InstancedMesh,BoxGeometry,Color} from '../dist/three.module.js';
import {vehicleView} from '../dist/vehicle-damage.js';
import {createTerrain,ground,resetTerrain} from '../dist/terrain.js';
import {updateFree} from '../dist/practice.js';
import {resetScenery} from '../dist/settlements.js';
import {fronts} from '../dist/atmosphere.js';
import {traceWorld,strikeWorld,resetWorld} from '../dist/worldDamage.js';

const scene=new Scene(),camera=new PerspectiveCamera(60,1,1.5,50000);
const mesh=name=>scene.getObjectByName(name);
const instance=(model,index=0)=>{
  const m=new Matrix4();
  model.getMatrixAt(index,m);
  return new Vector3().setFromMatrixPosition(m);
};
const drop=(p,h=5)=>traceWorld(p.clone().setY(p.y+h),p.clone().setY(p.y+.25));
let terrain;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
});
afterEach(()=>{resetWorld();resetTerrain();resetScenery()});
function seek(time,x=1003,z=1260){
  camera.position.set(x,250,z);camera.lookAt(x,0,z);camera.updateMatrixWorld();
  terrain.update(camera,time,fronts[0],1);
}

test('traffic packs paint and poses together across a jittered main view and a reverse-facing pod',()=>{
  const view=new PerspectiveCamera(60,1,1,5000),pod=view.clone();
  const geometry=new BoxGeometry(),mesh=new InstancedMesh(geometry,undefined,4);
  geometry.userData.closeStart=6;
  geometry.setDrawRange(0,12);
  const prepare=vehicleView(mesh,4,210),col=new Color();
  for(const [i,z] of [35,-40,70,-700].entries()){
    mesh.setMatrixAt(i,new Matrix4().makeTranslation(0,0,z));
    mesh.setColorAt(i,col.setRGB(Math.abs(z)/1024,0,0));
  }
  prepare(view);
  for(let i=0;i<4;i++){
    mesh.getColorAt(i,col);
    assert.equal(col.r,Math.abs(instance(mesh,i).z)/1024);
  }
  pod.rotation.y=Math.PI;pod.updateMatrixWorld();
  mesh.onBeforeRender(null,scene,pod);
  assert.equal(mesh.count,4,'pod retains the cars behind the pilot');
  mesh.onAfterRender();
  view.projectionMatrix.elements[8]+=.002;
  view.projectionMatrix.elements[9]-=.002;
  mesh.onBeforeRender(null,scene,view);
  assert.equal(mesh.count,2);
  assert.equal(instance(mesh).z,-40);
  assert.equal(instance(mesh,1).z,-700);
  assert.deepEqual(geometry.drawRange,{start:6,count:30});
  mesh.onAfterRender();
  assert.deepEqual(geometry.drawRange,{start:0,count:12});
  assert.equal(mesh.count,4);
});

test('road vehicles share one index between a close pass, distant view and zoomed pod',()=>{
  const scope=new PerspectiveCamera(60,1,1,50000);
  for(const [name,budget] of [['Road traffic',450],['Delivery vans',588]]){
    seek(4,1600,0);
    const cars=mesh(name),p=instance(cars),g=cars.geometry,index=g.index;
    camera.position.copy(p).y+=35;
    camera.lookAt(p);camera.updateMatrixWorld();
    terrain.update(camera,4,fronts[0],1);
    const total=cars.count;
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
    function draw(view){
      cars.onBeforeRender(null,scene,view);
      const {start,count}=g.drawRange,instances=cars.count;
      cars.onAfterRender(null,scene,view);
      assert.equal(cars.count,total);
      assert.equal(index,g.index);
      assert.equal(index.version,0);
      assert.ok(start+count<=index.count);
      return {instances,start,triangles:count/3};
    }
    const near=draw(camera);
    assert.ok(near.instances>0&&near.instances<total);
    assert.ok(near.triangles>=3*budget&&near.triangles<=5*budget);
    scope.position.copy(p).y+=720;
    scope.fov=60;scope.lookAt(p);scope.updateProjectionMatrix();scope.updateMatrixWorld();
    const far=draw(scope);
    assert.ok(far.instances>0&&far.start===0&&far.triangles<=budget);
    scope.fov=6;scope.updateProjectionMatrix();
    assert.equal(draw(scope).triangles,near.triangles);
    scope.lookAt(p.x,p.y+900,p.z);scope.updateMatrixWorld();
    assert.equal(draw(scope).instances,0);
    assert.deepEqual(draw(camera),near);
  }
});

for(const name of ['Road traffic','Delivery vans','Skala traffic'])test(name+' uses rendered poses for hits and restores after a replay seek',()=>{
  const bridge=name==='Skala traffic';
  const draw=t=>seek(t,bridge?1850:1600,bridge?-7000:0);
  draw(4);
  const cars=mesh(name),count=cars.count;
  assert.ok(cars.visible&&count>0);
  const p=instance(cars,Math.floor(count/2));
  const hit=drop(p,3);
  assert.equal(hit?.kind,'car');
  const roof=p.clone().setY(p.y+1.3);
  assert.equal(solidHit(roof,roof),0);
  assert.ok(hit.y>p.y+1.4&&hit.y<p.y+2.5);
  assert.equal(strikeWorld(hit,.01,4,'missile'),1);
  assert.equal(strikeWorld(hit,.01,4,'missile'),0);
  draw(4);assert.equal(cars.count,count-1);
  assert.notEqual(drop(p,3)?.kind,'car');
  const wreck=mesh('Burnt vehicles');
  assert.ok(wreck.visible);
  const scope=new PerspectiveCamera(60,1,.1,5000);
  scope.position.copy(p).y+=30;
  scope.lookAt(p);scope.updateMatrixWorld();
  assert.equal(wreck.geometry.drawRange.count,250*3);
  wreck.onBeforeRender(null,scene,scope);
  assert.equal(wreck.count,1);
  assert.ok(wreck.geometry.drawRange.count>=3*250*3);
  wreck.onAfterRender();
  assert.equal(wreck.geometry.drawRange.count,250*3);
  draw(4.3);
  const air=instance(wreck);
  const panel=air.clone().setY(air.y+.25);
  assert.equal(solidHit(panel,panel),0);
  draw(7);assert.ok(instance(wreck).y<air.y-.5);
  draw(3.95);assert.ok(!wreck.visible);
  assert.equal(drop(instance(cars,Math.floor(count/2)),3)?.kind,'car');
  draw(4.3);assert.ok(instance(wreck).distanceTo(air)<.001);
  resetWorld();draw(4);
  assert.equal(cars.count,count);
  assert.equal(drop(p,3)?.kind,'car');
});

test('freight detail reuses three draws and its frustum follows both ends of the siding',()=>{
  const engine=mesh('Harbor locomotive'),carts=mesh('Container wagons'),track=mesh('Harbor siding');
  const pieces=[engine,carts,track];
  function triangles(height,t=0){
    const z=1260+118*Math.sin(t*.056);
    camera.position.set(1003,height,z);
    camera.lookAt(1003,0,z);camera.updateMatrixWorld();
    terrain.update(camera,t,fronts[0],1);
    return pieces.map(({geometry:g})=>Math.min(g.index.count,g.drawRange.count)/3);
  }
  const close=triangles(80),buffers=pieces.map(m=>m.geometry);
  const medium=triangles(400);
  for(const [i,m] of pieces.entries()){
    assert.equal(m.geometry,buffers[i]);
    assert.equal(m.geometry.groups.length,0);
    assert.ok(close[i]>=3*medium[i]&&close[i]<=5*medium[i]);
  }
  assert.deepEqual(pieces.map(m=>m.count),[1,5,1]);
  const far=triangles(1900);
  assert.ok(far.every((n,i)=>n>0&&n<medium[i]));
  const scope=camera.clone();
  scope.fov=4;scope.updateProjectionMatrix();
  for(const [i,m] of pieces.entries()){
    assert.equal(m.geometry,buffers[i]);
    const range={...m.geometry.drawRange};
    m.onBeforeRender(null,scene,scope);
    assert.equal(m.geometry.drawRange.count/3,close[i]);
    m.onAfterRender();
    assert.deepEqual(m.geometry.drawRange,range);
  }
  const frustum=new Frustum(),clip=new Matrix4();
  for(const t of [28,84,0]){
    assert.deepEqual(triangles(100,t),close);
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const m of [engine,carts]){
      assert.ok(m.frustumCulled&&frustum.intersectsObject(m));
      const matrix=new Matrix4();
      for(let i=0;i<m.count;i++){
        m.getMatrixAt(i,matrix);
        const bound=m.geometry.boundingSphere.clone().applyMatrix4(matrix);
        assert.ok(m.boundingSphere.center.distanceTo(bound.center)+bound.radius<=m.boundingSphere.radius);
      }
    }
  }
  camera.lookAt(1003,500,1260);camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  assert.ok(!frustum.intersectsObject(engine)&&!frustum.intersectsObject(carts));
});

test('a freight hit stops the consist, preserves surviving cars and reverses cleanly in replay',()=>{
  const engine=mesh('Harbor locomotive'),carts=mesh('Container wagons');
  seek(1);const first=instance(engine);
  seek(6);const at=instance(engine);
  assert.ok(first.distanceTo(at)>24);
  assert.equal(carts.count,5);
  const middle=instance(carts,2);
  const hit=drop(middle);
  assert.equal(hit?.kind,'train');
  assert.ok(hit.y>middle.y+3.7);
  const top=middle.clone().setY(middle.y+5),inside=middle.clone().setY(middle.y+3);
  assert.ok(Math.abs(solidHit(top,inside,.1)-.56)<.01);
  assert.equal(strikeWorld(hit,16,6,'missile'),3);
  seek(9);assert.equal(carts.count,2);
  assert.ok(instance(engine).distanceTo(at)<.001);
  assert.equal(drop(at)?.kind,'train');
  assert.notEqual(drop(middle)?.kind,'train');
  assert.equal(solidHit(top,inside,.1),Infinity);
  const stop=new Vector3(1003,4.6,1086);
  assert.equal(solidHit(stop,stop),0);
  assert.equal(mesh('Burnt vehicles').count,3);
  seek(1);assert.equal(carts.count,5);
  assert.ok(instance(engine).distanceTo(first)<.001);
  terrain.update(camera,651,{...fronts[0],startTime:650},1);
  assert.equal(carts.count,5);
  assert.ok(instance(engine).distanceTo(first)<.001);
  seek(20);assert.ok(instance(engine).distanceTo(at)<.001);
  assert.equal(strikeWorld(drop(at),.05,20,'missile'),1);
  seek(21);assert.equal(engine.visible,false);
  resetWorld();
  seek(22);assert.ok(engine.visible&&instance(engine).distanceTo(at)>20);
});

test('off-camera strikes still register and the freight line clears the end stops',()=>{
  const engine=mesh('Harbor locomotive'),carts=mesh('Container wagons');
  for(let t=0;t<120;t+=3){
    seek(t);
    assert.ok(instance(engine).z-6.6>1087&&instance(carts,4).z+6.6<1433);
  }
  seek(12);
  const p=instance(engine);
  seek(12,16000,15000);
  assert.equal(engine.visible,false);
  const hit=drop(p);
  assert.equal(hit?.kind,'train');
  assert.equal(strikeWorld(hit,1,12,'missile'),1);
  seek(14);assert.equal(engine.visible,false);
  assert.ok(mesh('Burnt vehicles').visible);
});

test('a fast free-flight round crossing the wagon roof registers freight instead of the water under the quay',()=>{
  seek(2);
  const cars=mesh('Container wagons'),p=instance(cars,2);
  const m={manualShots:[{kind:'missile',store:'missile',age:1,speed:680,
    pos:p.clone().setY(29),dir:new Vector3(0,-1,0)}]};
  updateFree({time:2},m,.05,()=>{},()=>{},ground);
  assert.equal(m.manualShots.length,0);
  assert.equal(m.impacts[0].kind,'train');
  assert.equal(m.impacts[0].sea,false);
  assert.ok(m.impacts[0].pos.y>7);
  seek(3);assert.ok(cars.count<5);
});
