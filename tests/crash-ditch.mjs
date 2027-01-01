import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from '../dist/three.module.js';
import {sampleDitch} from '../dist/crash-ditch.js';

function strike(impact,bank=0,gear=0){
  const speed=90,course=new Vector3(.6,0,-.8),right=new Vector3(.8,0,.6);
  const forward=course.clone().multiplyScalar(Math.sqrt(1-(impact/speed)**2)).setY(-impact/speed);
  return Object.freeze({speed,impact,bank,gear,startHeight:1.12,
    course:Object.freeze(course),right:Object.freeze(right),forward:Object.freeze(forward)});
}

function sample(s,t){
  const contact={},wake=sampleDitch(s,new Vector3(),t,contact);
  return {wake,...contact};
}

test('the wake follows the dragging wing and replay seeks restore the same pose',()=>{
  const s=strike(6,.4),contact={},out=new Vector3();
  const frame=sample(s,.25);
  assert.equal(frame.wake.y,0);
  assert.ok(frame.wake.dot(s.course)>0 && frame.wake.dot(s.right)>0);
  assert.ok(frame.roll<0 && frame.yaw<0 && frame.pitch<0);
  sampleDitch(s,out,4,contact);
  assert.equal(contact.visible,false);
  assert.equal(sampleDitch(s,out,.25,contact),out);
  assert.deepEqual({wake:out,...contact},frame);
  assert.deepEqual(sampleDitch(s,new Vector3(),.25),frame.wake);
});

test('only horizontal momentum carries the wreck forward and drag slows it down',()=>{
  const skim=strike(3),start=sample(skim,0),middle=sample(skim,.35),end=sample(skim,3.6);
  assert.equal(start.wake.length(),0);
  assert.equal(start.height,skim.startHeight);
  assert.ok(Math.abs(start.speed-Math.sqrt(skim.speed**2-skim.impact**2))<1e-9);
  assert.ok(start.speed>middle.speed && middle.speed>end.speed && end.speed>=0);
  assert.equal(sample(strike(90),.5).wake.length(),0);
});

test('a shallow belly strike skips while gear or steep entry suppresses the rebound',()=>{
  const skim=strike(3),wheels=strike(3,0,1),dive=strike(53);
  assert.ok(sample(skim,.35).height>sample(skim,.085).height);
  assert.ok(sample(wheels,.35).height<sample(wheels,.085).height);
  assert.ok(sample(dive,.35).height<sample(dive,.085).height);
  assert.ok(sample(dive,.35).wake.length()<sample(skim,.35).wake.length());
  assert.equal(sample(skim,.65).visible,true);
  assert.equal(sample(dive,.65).visible,false);
  const end=sample(skim,3.6);
  assert.equal(end.visible,false);
  assert.ok(end.height<0);
});
