import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {releasePart,movePart} from '../dist/damage-release.js';

// Heading east puts both wing sections behind the centre along the world X axis.
const flight=(height=450,speed=180,pitch=0)=>new Flight({
  pos:[300,height,0],speed,pitch,hdg:90,skinSeed:912
},()=>32);
const offsets=[
  [-2.158,-.669,.128],[2.158,-.669,.128],[4.598,.03,1.83],[-3.944,.046,1.53],
  [0,2.001,5.222],[2.422,.027,1.373],[-2.078,.037,1.247]
];
function part(f,piece){
  const obj=new Object3D();
  obj.position.fromArray(offsets[piece]).applyQuaternion(f.rot).add(f.pos);
  obj.quaternion.copy(f.rot);
  let seed=f.skinSeed;
  return releasePart(obj,piece,f,()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
}

test('sections inherit the aircraft course and separate in aircraft coordinates',()=>{
  const f=flight();
  for(const [piece,[side]] of offsets.entries()){
    const {v,t}=part(f,piece);
    assert.equal(t,0);
    assert.ok(v.dot(f.forward)>.8*f.speed && v.dot(f.forward)<1.2*f.speed);
    if(side)assert.ok(v.dot(f.right)*side>0);
    assert.ok(piece<2?v.y<0:v.y>0);
  }
});

test('gravity, drag and tumbling replay consistently at 30 and 120 Hz',()=>{
  const fly=hz=>{
    const f=flight(),d=part(f,2),p=d.obj.position,start=p.clone();
    for(let i=0;i<hz/2;i++)movePart(d,f,1/hz);
    const mid=p.clone();
    assert.ok(f.rot.angleTo(d.obj.quaternion)>.1);
    for(let i=0;i<hz/2;i++)movePart(d,f,1/hz);
    assert.ok(Math.abs(d.t-1)<1e-6);
    assert.ok(mid.x-start.x>p.x-mid.x && p.x>mid.x);
    assert.ok(mid.y-start.y>p.y-mid.y+1);
    return {p,q:d.obj.quaternion.clone()};
  };
  const slow=fly(30),fast=fly(120);
  assert.deepEqual(fly(30),slow);
  assert.ok(slow.p.distanceTo(fast.p)<.05 && slow.q.angleTo(fast.q)<.01);
});

test('a falling section rebounds off elevated ground, loses energy and settles',()=>{
  for(const hz of [30,120]){
    const f=flight(38,15,-55),d=part(f,0),p=d.obj.position;
    let low=p.y,rebound=0;
    for(let i=0;i<5*hz;i++){
      movePart(d,f,1/hz);
      assert.ok(p.y>=f.ground());
      low=Math.min(low,p.y);
      rebound=Math.max(rebound,p.y-low);
    }
    assert.ok(rebound>.05 && rebound<5 && p.y<f.ground()+1);
    const stop=p.clone(),rotation=d.obj.quaternion.clone();
    for(let i=0;i<hz;i++)movePart(d,f,1/hz);
    assert.ok(p.distanceTo(stop)<.01 && rotation.angleTo(d.obj.quaternion)<.01);
  }
});

test('sections crossing a shoreline sink only when they land on water',()=>{
  for(const offshore of [true,false]){
    const f=flight(14,42,-22);
    f.ground=x=>(x>304)===offshore?-8:3;
    const d=part(f,0);
    assert.ok(d.obj.position.x<304);
    for(let i=0;i<120;i++)movePart(d,f,1/60);
    assert.ok(d.obj.position.x>304);
    assert.equal(d.obj.visible,!offshore);
  }
});
