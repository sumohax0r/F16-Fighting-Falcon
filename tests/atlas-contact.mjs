import test from 'node:test';
import assert from 'node:assert/strict';
import {Euler,Quaternion,Vector3} from '../dist/three.module.js';
import {tankerCollision,tankerHit} from '../dist/atlas-contact.js';

function aircraft(x,y,z,speed=185,yaw=0){
  const rot=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw);
  return {pos:new Vector3(x,y,z),forward:new Vector3(0,0,-1).applyQuaternion(rot),
    speed,rot,gear:0,losses:0,aoa:0};
}
function pose(tanker,local){
  local.pos.applyQuaternion(tanker.rot).add(tanker.pos);
  local.rot.premultiply(tanker.rot);
  local.forward.applyQuaternion(tanker.rot);
  return local;
}
const atlas=aircraft(0,0,0);
test('Atlas refuelling pocket and access below the boom stay clear during a bank',()=>{
  const t=aircraft(-7600,8940,15000);
  t.rot.setFromEuler(new Euler(.02,-2.15,-.35,'YXZ'));
  t.forward.set(0,0,-1).applyQuaternion(t.rot);
  for(const x of [-1,0,1]){
    const f=pose(t,aircraft(x,-10,32));
    assert.equal(tankerCollision(f,t,1.5),false);
    assert.equal(tankerHit(t,t.pos.clone().add(new Vector3(0,-3,24).applyQuaternion(t.rot)),f.pos),Infinity);
  }
  assert.equal(tankerCollision(pose(t,aircraft(.4,.1,19)),t,1/120),true);
});

test('crossing wings and a moving body cannot tunnel between frames or change either pose',()=>{
  const f=aircraft(0,0,-75,335);
  const before=JSON.stringify([f,atlas]);
  assert.equal(tankerCollision(f,atlas,.2),false);
  assert.equal(tankerCollision(f,atlas,1),true);
  assert.equal(JSON.stringify([f,atlas]),before);
  const crossing=aircraft(45,.4,27.75,300,-Math.PI/2);
  assert.equal(tankerCollision(crossing,atlas,0),false);
  assert.equal(tankerCollision(crossing,atlas,.3),true);
  crossing.pos.y=12;
  assert.equal(tankerCollision(crossing,atlas,.3),false);
});

test('only the remaining airframe counts for a wingtip, fin or wheel strike',()=>{
  const f=aircraft(25.9,1,8);
  assert.equal(tankerCollision(f,atlas),true);
  f.losses=4;
  assert.equal(tankerCollision(f,atlas),false);
  const low=aircraft(0,-4.9,-5);
  assert.equal(tankerCollision(low,atlas),true);
  low.losses=5;
  assert.equal(tankerCollision(low,atlas),false);
  const high=aircraft(0,3.75,0);
  assert.equal(tankerCollision(high,atlas),false);
  high.gear=1;
  assert.equal(tankerCollision(high,atlas),true);
});

test('camera sweeps follow the taper, swept wing, engines, tail and gaps',()=>{
  for(const side of [-1,1]){
    for(const [x,y,z] of [[20,.84,10],[6.7,-2.6,-1.9],[6.7,-1.15,-1.55],[12.5,-2,2.3],[7.4,1.96,20],[.05,7.9,20]]){
      const p=new Vector3(side*x,y,z);
      assert.equal(tankerHit(atlas,p,p),0);
    }
    for(const [x,y,z] of [[20,.8,3],[9,-2,0],[6.7,-4,-1.9],[7.1,-1.15,-1.55],[.7,0,20],[1,7,20],[0,-1.1,17]]){
      const p=new Vector3(side*x,y,z);
      assert.equal(tankerHit(atlas,p,p),Infinity);
    }
  }
  const a=new Vector3(0,0,-40),b=new Vector3(0,0,0);
  const first=tankerHit(atlas,a,b);
  assert.ok(first>.47&&first<.53);
  assert.ok(tankerHit(atlas,a,b,.3)<first);
});

test('camera clearance is measured in the banked tanker frame, in either direction',()=>{
  const t=aircraft(10912,8150,-21910);
  t.rot.setFromEuler(new Euler(.03,.82,.227,'YXZ'));
  const point=x=>new Vector3(x,0,-5.5).applyQuaternion(t.rot).add(t.pos);
  for(const sign of [-1,1]){
    // Start ahead of the wing root, cross the fuselage at a
    // known side radius, then continue to the other side of the cabin.
    const a=point(3*sign),b=point(-3*sign);
    assert.ok(Math.abs(tankerHit(t,a,b,.25)-.125)<1e-9);
  }
});
