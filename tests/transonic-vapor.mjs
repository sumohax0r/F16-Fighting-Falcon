import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Group, PerspectiveCamera, Quaternion, Euler, Vector3} from '../dist/three.module.js';
import {sonic, machFront, machOffset} from '../dist/shock.js';
import {weather} from '../dist/atmosphere.js';

function rig(){
  const scene=new Scene(),jet=new Group(),camera=new PerspectiveCamera(),sky=weather(0);
  const draw=sonic(scene,null),veil=scene.children[0];
  const f={time:12.41,boomAge:Infinity,sonicBuild:1,rot:new Quaternion()};
  const flow=veil.material.uniforms.drift.value;
  function frame(dt=0){
    f.time+=dt;
    draw(jet,f,sky,camera);
    return flow.clone();
  }
  return {jet,camera,f,frame,veil};
}

test('the Mach front travels from the nose through the tail in the velocity frame, including inverted flight',()=>{
  for(const roll of [0,.92,-1.3,Math.PI]){
    const {f,jet,camera,frame,veil}=rig();
    const start=new Vector3(-12713,5127,29307);
    f.rot.setFromEuler(new Euler(.56,-1.1,roll,'YXZ'));
    const axis=new Vector3(0,0,-1).applyQuaternion(f.rot);
    const side=new Vector3(1,0,0).applyQuaternion(f.rot);
    // Angle of attack and visual yaw are independent of the velocity.
    jet.quaternion.copy(f.rot).multiply(new Quaternion().setFromEuler(new Euler(.14,.1,0)));
    jet.position.copy(start);
    frame();
    const ready=veil.position.clone();
    assert.equal(machFront(f),undefined);
    let prior=Infinity;
    for(const age of [0,.09,.28,.47,.75,.94,1.19,1.31]){
      f.boomAge=age;
      jet.position.copy(start).addScaledVector(axis,age*318).addScaledVector(side,age*age*14);
      camera.position.copy(jet.position).addScaledVector(side,-17+age*16);
      if(age>0)f.rot.setFromEuler(new Euler(.56+age*.13,-1.1+age*.19,roll+age*2,'YXZ'));
      frame(.08);
      const {origin,direction}=machFront(f);
      assert.ok(direction.distanceTo(axis)<1e-9);
      assert.ok(new Vector3(0,0,-1).applyQuaternion(veil.quaternion).distanceTo(axis)<1e-9);
      if(!age)assert.ok(ready.equals(origin));
      const relative=origin.clone().sub(jet.position),offset=relative.dot(axis);
      assert.ok(Math.abs(offset-machOffset(age))<1e-8&&offset<prior);
      if(age>.58)assert.ok(Math.abs(origin.clone().sub(start).dot(side))<1e-8);
      assert.equal(veil.visible,age<1.16);
      prior=offset;
    }
    assert.ok(machOffset(0)>4&&machOffset(.75)<-6.5);
    f.boomAge=1.33;f.sonicBuild=0;frame();
    assert.equal(machFront(f),undefined);
  }
});

test('sub-frame drift stays continuous through wraps, cadence changes, paused frames and the Mach crossing',()=>{
  const {f,frame}=rig();
  let before=frame();
  for(const hz of [30,60,144,240,35,60]){
    const travel=new Vector3();
    for(let i=0;i<hz;i++){
      const flow=frame(1/hz);
      for(const axis of ['x','y','z']){
        const delta=(flow[axis]-before[axis]+1)%1;
        assert.ok(delta>0&&delta<=.062501);
        travel[axis]+=delta;
      }
      assert.deepEqual(frame(),flow);
      before=flow;
    }
    assert.ok(travel.x>.9&&travel.y>travel.x&&travel.z>travel.y);
    assert.ok(travel.z>=(hz>=120?5:hz>=60?3.7:1.8));
  }
  f.boomAge=0;f.sonicBuild=0;
  assert.deepEqual(frame(),before);
  assert.deepEqual(frame(),before);
});

test('a rewind or an aircraft change cannot inherit the last aircraft’s released wave',()=>{
  const {f,frame}=rig();
  f.boomAge=.19;
  const original=frame();
  f.boomAge=.38;frame(.19);
  f.boomAge=.19;
  assert.deepEqual(frame(-.19),original);
  f.crashed=true;frame();
  assert.equal(machFront(f),undefined);
});
