import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {solidHit} from '../dist/solids.js';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3,Matrix4} from '../dist/three.module.js';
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
