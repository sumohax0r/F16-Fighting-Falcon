import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Matrix4,Vector3} from '../dist/three.module.js';
import {createTerrain} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';
import {traceWorld,strikeWorld,resetWorld} from '../dist/worldDamage.js';

const scene=new Scene(),camera=new PerspectiveCamera(60,1,1,50000);
const weather={...fronts[0],startTime:650};
const mesh=name=>scene.getObjectByName(name);
let terrain;
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=fetch}
});
afterEach(resetWorld);
function draw(time,x,z,quality=1){
  camera.position.set(x,400,z);camera.lookAt(x,0,z);camera.updateMatrixWorld();
  terrain.update(camera,time+weather.startTime,weather,quality);
}
function instance(name,i=0){
  const matrix=new Matrix4();
  mesh(name).getMatrixAt(i,matrix);
  return matrix;
}
function hit(p,time,radius=.01){
  const kinds=[];
  strikeWorld(p,radius,time,'missile',kind=>kinds.push(kind));
  return kinds;
}

test('a wagon hit stops the locomotive for a second hit before the first frame',()=>{
  const at=6.375,z=1260-2.5*13.8+118*Math.sin(at*.056);
  const engine=new Vector3(1003,6,z),wagon=new Vector3(1003,6,z+3*13.8);
  assert.deepEqual(hit(wagon,at),['train']);
  assert.deepEqual(hit(engine,at+19),['train']);
  assert.deepEqual(hit(engine,at+19),[]);
  draw(at+25,1003,z);
  assert.equal(mesh('Burnt vehicles').count,2);
  assert.equal(mesh('Harbor locomotive').count,0);
  assert.equal(mesh('Container wagons').count,4);
  draw(at+1,1003,z);
  assert.ok(Math.abs(instance('Harbor locomotive').elements[14]-z)<.001);
  assert.equal(mesh('Burnt vehicles').count,1);
  draw(at-1,1003,z);
  assert.equal(mesh('Container wagons').count,5);
  assert.equal(mesh('Burnt vehicles').visible,false);
});

for(const name of ['Road traffic','Delivery vans','Skala traffic']){
  test(name+' produces identical wrecks for live and delayed hits',()=>{
    const bridge=name==='Skala traffic',x=bridge?1850:1600,z=bridge?-7000:0;
    const at=13.375;
    draw(at,x,z);
    const cars=mesh(name),count=cars.count;
    let i=0;
    // Target a scaled truck above the deck's own hit volume.
    if(bridge)while(i<count&&new Vector3().setFromMatrixColumn(instance(name,i),1).length()<1.4)i++;
    assert.ok(i<count);
    const target=new Vector3(.2,1.45,.5).applyMatrix4(instance(name,i));
    function result(){
      assert.deepEqual(hit(target,at),['car']);
      assert.deepEqual(hit(target,at),[]);
      draw(at+.25,x,z);
      assert.equal(mesh('Burnt vehicles').count,1);
      return instance('Burnt vehicles');
    }
    const live=result();
    resetWorld();
    draw(at+73,20000,20000,0);
    assert.equal(cars.visible,false);
    assert.deepEqual(result(),live);
    draw(at-1,x,z);
    assert.equal(mesh('Burnt vehicles').visible,false);
    draw(at+.25,x,z);
    assert.deepEqual(instance('Burnt vehicles'),live);
  });
}

test('a historical miss leaves the currently rendered road collision in place',()=>{
  draw(10,1600,0);
  const p=new Vector3(0,1,0).applyMatrix4(instance('Road traffic'));
  assert.equal(traceWorld(p,p)?.kind,'car');
  assert.deepEqual(hit(p,9),[]);
  assert.equal(traceWorld(p,p)?.kind,'car');
});

test('a previous gap stops bridge traffic even when no frame has drawn the collapse',()=>{
  // Choose a driver in the 22 m/s lane who would have crossed the middle
  // span after t=2 and cleared the broken section before t=14.
  const middle=new Vector3(1850,139,-7000),along=new Vector3(1500,0,1100).normalize();
  const name='Skala traffic';
  draw(14,middle.x,middle.z);
  let p;
  for(let i=0;i<mesh(name).count;i++){
    const matrix=instance(name,i),offset=new Vector3().setFromMatrixPosition(matrix).sub(middle);
    const lane=along.x*offset.z-along.z*offset.x,distance=along.dot(offset);
    if(Math.abs(lane-3)<.1&&distance>60&&distance<220){
      p=new Vector3(0,1.45,0).applyMatrix4(matrix);
      break;
    }
  }
  assert.ok(p);
  assert.deepEqual(hit(p,14),['car']);
  resetWorld();
  assert.deepEqual(hit(p,14,2),['bridge','car']);
  resetWorld();
  assert.ok(hit(middle,2,2).includes('bridge'));
  assert.deepEqual(hit(p,14),[]);
  draw(1,1850,-7000);
  assert.ok(!hit(middle,15,30).includes('bridge'));
});
