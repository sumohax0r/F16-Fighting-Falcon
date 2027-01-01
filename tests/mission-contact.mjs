import assert from 'node:assert/strict';
import test from 'node:test';
import {PerspectiveCamera,Scene,Vector3} from '../dist/three.module.js';
import {createMissionContact} from '../dist/mission-contact.js';
import {craterOffset,resetTerrain,seekCraters,stampCrater} from '../dist/craters.js';

test('stationary road contacts avoid repeated terrain grids and camera-only position uploads',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera();
  const truck={kind:'truck',pos:new Vector3(0,10,0)};
  let reads=0;
  const draw=createMissionContact(scene,(x,z)=>{reads++;return 10+x*.1+z*.05});
  const {position,footprint}=scene.children[0].geometry.attributes;
  const frame=()=>{
    reads=0;
    draw([truck],camera);
    return [reads,position.version,footprint.version];
  };
  assert.deepEqual(frame(),[45,1,1]);
  assert.deepEqual(frame(),[1,1,1]);
  camera.position.z=325;
  assert.deepEqual(frame(),[1,1,2]);
  assert.ok(footprint.getW(0)>0&&footprint.getW(0)<1);
  truck.hdg=Math.PI/2;
  assert.deepEqual(frame(),[45,2,2]);
  assert.equal(position.getX(0),5);
  truck.kind='beacon';
  assert.deepEqual(frame(),[45,3,3]);
  assert.equal(footprint.getZ(0),1);
  truck.hidden=true;
  assert.deepEqual(frame(),[0,3,3]);
  truck.hidden=false;
  assert.deepEqual(frame(),[45,4,4]);
});

test('a crater under only one end of a parked vehicle appears and rewinds',t=>{
  t.after(resetTerrain);
  const scene=new Scene(),camera=new PerspectiveCamera();
  const truck={kind:'truck',pos:new Vector3(10000,100,10012.5)};
  camera.position.copy(truck.pos);
  const draw=createMissionContact(scene,(x,z)=>100+craterOffset(x,z));
  const {position}=scene.children[0].geometry.attributes;
  const frame=()=>{
    draw([truck],camera);
    return position.getY(2);
  };
  const intact=frame();
  assert.ok(stampCrater(()=>100,{x:10000,y:100,z:10000},11,5,'rocketPod'));
  assert.equal(craterOffset(truck.pos.x,truck.pos.z),0);
  const hit=frame();
  assert.notEqual(hit,intact);
  seekCraters(4);
  assert.equal(frame(),intact);
  seekCraters(5);
  assert.equal(frame(),hit);
});
