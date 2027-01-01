import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Group,Vector3,Quaternion} from '../dist/three.module.js';
import {carrier} from '../dist/airfields.js';
import {crashImpact} from '../dist/crash-impact.js';
import {createCrash} from '../dist/crash.js';

function begin(options){
  const f={speed:73,time:19,climb:-4,gear:0,forward:new Vector3(0,0,-1),...options};
  const scene=new Scene(),crash=createCrash(scene),jet={group:new Group(),update(){}};
  const body=jet.group;
  f.rot=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-(f.bank||0));
  body.position.copy(f.pos);body.quaternion.copy(f.rot).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),.06));
  const initial=body.quaternion.clone();
  crash.begin(f,jet);
  assert.ok(body.position.distanceTo(f.pos)<1e-7);
  assert.ok(body.quaternion.equals(initial));
  return {body,scene,frame:t=>crash.update(t,1/60,f,jet)};
}

test('level flight into a hillside can strike much harder than the same approach to a runway',()=>{
  const f={surface:'rock',speed:94,climb:0,forward:new Vector3(0,0,-1),pos:new Vector3(0,12,0)};
  const steep=crashImpact({...f,ground:(x,z)=>10-z*.5});
  assert.ok(steep.impact>40&&steep.blast&&!steep.scrape);
  const flat=crashImpact({...f,surface:'runway',ground:()=>10});
  assert.ok(flat.scrape&&!flat.blast);
  const bump=crashImpact({...f,speed:12,failure:'Collision with a hangar.',ground:()=>10});
  assert.ok(bump.scrape&&!bump.blast&&bump.shock<.2);
  assert.ok(crashImpact({...f,speed:0,failure:'Aircraft destroyed by the NOVA shockwave.'}).blast);
});

test('an elevated structure strike stays at the aircraft, above ground level',()=>{
  const {frame,body}=begin({surface:'rock',pos:new Vector3(0,130,0),speed:183,
    failure:'Collision with a building.',ground:()=>20});
  assert.ok(frame(.3).y>125);
  assert.ok(body.position.y>125&&body.position.z<0);
  frame(.75);
  assert.equal(body.visible,false);
});

test('the inlet and both ventral fins settle on an incline and replay reproduces the skid',()=>{
  const ground=(x,z)=>10+.07*x-.02*z;
  const {frame,body}=begin({surface:'runway',pos:new Vector3(0,12,0),bank:.35,ground});
  const focus=frame(.55).clone(),point=body.position.clone(),rotation=body.quaternion.clone();
  frame(9);
  for(const p of [[0,-1.114,-3.506],[-.758,-1.394,2.89],[.758,-1.394,2.89]]){
    const tip=new Vector3(...p).applyQuaternion(body.quaternion).add(body.position);
    assert.ok(Math.abs(tip.y-ground(tip.x,tip.z))<.002);
  }
  assert.deepEqual(frame(.55),focus);
  assert.deepEqual(body.position,point);
  assert.ok(body.quaternion.equals(rotation));
});

test('overrunning a carrier deck preserves momentum and falls to the water below',()=>{
  const pos=new Vector3(carrier.x,carrier.y+1.2,carrier.z-carrier.halfLength+15);
  const {frame,body}=begin({surface:'carrier',speed:60,pos,ground:()=>-20});
  const aim=frame(.15);
  assert.ok(aim.y>carrier.y&&body.position.y>carrier.y);
  assert.ok(frame(1.2).y>10&&body.position.y<carrier.y);
  assert.ok(body.position.z<carrier.z-carrier.halfLength);
  assert.ok(frame(3).y<2&&!body.visible);
  frame(.15);
  assert.ok(body.visible&&body.position.y>carrier.y);
});

test('skid marks follow a curved descent and leave the airborne part of a skip blank',()=>{
  const ground=(x,z)=>30+.04*x+.055*z;
  const {frame,scene}=begin({surface:'runway',ground,pos:new Vector3(0,32,0),speed:89,climb:-14,bank:.42});
  const geometry=scene.getObjectByName('skid marks').geometry;
  frame(.45);
  assert.ok(geometry.drawRange.count>0&&geometry.drawRange.count<geometry.index.count);
  frame(3);
  const pos=geometry.getAttribute('position');
  const last=new Vector3().fromBufferAttribute(pos,pos.count-2);
  const mid=new Vector3().fromBufferAttribute(pos,(pos.count-1)/2);
  assert.ok(Math.abs(mid.x*last.z-mid.z*last.x)/last.length()>1);
  for(let i=0;i<pos.count;i++){
    const y=ground(pos.getX(i),pos.getZ(i));
    assert.ok(Math.abs(30+pos.getY(i)-y-.052)<1e-4);
  }
});
