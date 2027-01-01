import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from '../dist/three.module.js';
import {createSkid} from '../dist/crash-skid.js';

function skid(surface='runway',ground=()=>0){
  return createSkid({
    course:new Vector3(0,0,-1),right:new Vector3(1,0,0),bank:.3,sign:1,
    speed:82,velocity:70,impact:10,gear:0,shock:.3,structure:false,blast:false,
    surface,pavement:surface==='runway'
  },ground);
}

function sample(path,t){
  const point=new Vector3(),normal=new Vector3(),contact={normal};
  assert.equal(path(point,t,contact),point);
  assert.equal(contact.normal,normal);
  return {point,...contact};
}

test('the wreck and its trail agree when sampled out of order',()=>{
  const path=skid(),frame=sample(path,1.137);
  assert.ok(frame.point.x>0&&frame.point.z<0&&frame.yaw<0);
  assert.ok(Number.isFinite(frame.pitch)&&Number.isFinite(frame.roll));
  assert.ok(frame.speed>0&&frame.speed<70);
  path(new Vector3(),4);
  assert.equal(sample(path,0).point.length(),0);
  assert.deepEqual(path(new Vector3(),1.137),frame.point);
  assert.deepEqual(sample(path,1.137),frame);
  assert.deepEqual(sample(skid(),1.137),frame);
});

test('a hard strike skips above the slope while the contact path stays on it',()=>{
  const ground=(x,z)=>.04*x-.06*z,path=skid('runway',ground);
  const normal=new Vector3(-.04,1,.06).normalize();
  const frame=sample(path,.117),{x,y,z}=frame.point;
  assert.ok(frame.rise>0);
  assert.ok(Math.abs(y-ground(x,z))<1e-5);
  assert.ok(frame.normal.distanceTo(normal)<1e-5);
});

test('grass shortens the skid and the wreck stays put on both surfaces',()=>{
  const runway=skid(),grass=skid('grass');
  const hard=sample(runway,8),soft=sample(grass,8);
  assert.ok(-hard.point.z>100);
  assert.ok(soft.point.z>hard.point.z&&soft.point.z<0);
  for(const [path,stop] of [[runway,hard],[grass,soft]]){
    assert.equal(stop.speed,0);
    assert.equal(stop.rise,0);
    assert.deepEqual(sample(path,30),stop);
  }
});
