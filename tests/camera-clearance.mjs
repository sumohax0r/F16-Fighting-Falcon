import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {carrier,catapults,gearY} from '../dist/airfields.js';
import {createChase,protectCamera} from '../dist/chase.js';
import {solidHit} from '../dist/solids.js';

const sea=()=>-100;
const deck=(x,z)=>new Vector3(carrier.x+x,carrier.y+gearY,carrier.z+z);

test('both chase views keep the jet in frame through a full carrier freelook orbit',()=>{
  const camera=new PerspectiveCamera(48,16/9,1.2,72000),track=createChase(camera,sea);
  for(const {x,z} of [...catapults,{x:0,z:0},{x:0,z:carrier.halfLength-12}]){
    const f=new Flight({pos:deck(x,z).toArray(),gear:1,grounded:true,speed:0,hdg:0},sea,()=>{});
    f.time=4;f.sync();
    for(const wide of [false,true])for(const orbitY of [-1,0,1]){
      for(let degree=-180;degree<=180;degree++){
        const input={looking:true,orbitX:degree/180,orbitY,replay:true};
        track(f,{id:2},input,1/60,wide,degree===-180);
        camera.updateProjectionMatrix();camera.updateMatrixWorld();
        const p=camera.position,mark=f.pos.clone().project(camera);
        assert.ok(p.y>=carrier.y+1.55-1e-6,'below deck at '+p.toArray());
        assert.ok(p.distanceTo(f.pos)>=11-1e-6,'inside airframe');
        assert.equal(solidHit(f.pos,p,1.2),Infinity,'blocked sightline at '+p.toArray());
        assert.ok(Math.abs(mark.x)<1&&Math.abs(mark.y)<1&&Math.abs(mark.z)<1);
      }
    }
  }
});

test('an inspection orbit cannot look through the island from beyond the far wall',()=>{
  const camera=new PerspectiveCamera(),focus=deck(0,0);
  camera.position.copy(deck(55+carrier.islandShift.x,0));camera.lookAt(focus);
  assert.ok(solidHit(focus,camera.position)<1);
  protectCamera(camera,focus,sea);
  assert.ok(camera.position.x<carrier.x+27.5+carrier.islandShift.x);
  assert.equal(solidHit(focus,camera.position,1.2),Infinity);
});

test('a terrain ridge between focus and lens clears the sightline without losing the aim',()=>{
  const camera=new PerspectiveCamera(),focus=new Vector3(0,2,0);
  camera.position.set(0,2,24);camera.lookAt(focus);
  protectCamera(camera,focus,(x,z)=>Math.max(0,10-Math.abs(12-z)));
  assert.ok(camera.position.y>18);
  camera.updateMatrixWorld();
  assert.ok(Math.abs(focus.project(camera).y)<1e-6);
});

test('beside the bridge, the boom rises before it can squeeze into the wing',()=>{
  const camera=new PerspectiveCamera(),focus=deck(19+carrier.islandShift.x,-8);
  camera.position.copy(deck(50+carrier.islandShift.x,-8));camera.lookAt(focus);
  protectCamera(camera,focus,sea);
  assert.ok(camera.position.distanceTo(focus)>10.99);
  assert.ok(camera.position.y>focus.y);
  assert.equal(solidHit(focus,camera.position,1.2),Infinity);
  camera.updateMatrixWorld();
  assert.ok(Math.abs(focus.project(camera).y)<1e-6);
});

test('live freelook stays above the carrier while pitching down, circling and releasing',()=>{
  for(const hz of [30,120]){
    const camera=new PerspectiveCamera(48,16/9,1.2,72000),track=createChase(camera,sea);
    const f=new Flight({pos:deck(catapults[1].x,catapults[1].z).toArray(),gear:1,grounded:true,speed:0,hdg:0},sea,()=>{});
    f.time=4;f.sync();
    for(let i=0;i<=hz*6;i++){
      const t=i/hz,input=t<5?{looking:true,orbitX:t*.6,orbitY:-1}:{};
      f.time+=1/hz;
      track(f,{id:2},input,1/hz,true);
      const p=camera.position;
      assert.ok(p.y>=carrier.y+1.55-1e-6);
      assert.ok(p.distanceTo(f.pos)>=11-1e-6);
      assert.equal(solidHit(f.pos,p,1.2),Infinity);
    }
    assert.ok(camera.position.distanceTo(f.pos)>30,'wide view failed to restore');
  }
});
