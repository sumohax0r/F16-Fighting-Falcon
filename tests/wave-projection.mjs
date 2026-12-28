import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,PerspectiveCamera,Scene,Vector3} from '../dist/three.module.js';
import {createAtmosphere,weather} from '../dist/atmosphere.js';
import {Flight} from '../dist/flight.js';
import {machFront,machOffset,sonic} from '../dist/shock.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,`${x} != ${y}`);
function projected(u,p,cam){
  const q=p.clone().project(cam);
  near(u.x,.5+.5*q.x);near(u.y,.5+.5*q.y);
}
async function fixture(){
  let uniforms,passes;
  const atmosphere=createAtmosphere({
    setRenderTarget(){},setClearAlpha(){},clear(){},
    render(obj){passes++;uniforms=obj.material?.uniforms}
  });
  await atmosphere.ready;
  atmosphere.resize(1024,576,0);
  const cam=new PerspectiveCamera(60,16/9,.1,78000),scene=new Scene(),sky=weather(0);
  const f=new Flight({pos:[0,2100,0],speed:340,throttle:1},()=>0,()=>{});
  f.time=33;cam.position.copy(f.pos);
  function frame(m,watch=null,inside=false){
    passes=0;
    atmosphere.effects(m,f.time,watch);
    atmosphere.render(scene,cam,f.time+749,sky,0,f,inside);
    assert.equal(passes,3,'uses the existing composite pass');
    return uniforms;
  }
  return {cam,f,frame,sky,atmosphere};
}

test('a blast follows the world impact through camera rotation, FOV and weather clock changes',async()=>{
  const {cam,f,frame}=await fixture();
  const p=new Vector3(29,2076,-217);
  const mission={impacts:[{pos:p,time:f.time-.14,scale:.94}]};
  f.waveOrigin=f.pos.clone().add(new Vector3(0,0,-30));f.waveTime=f.time;f.wavePower=1;
  for(const [fov,aspect,yaw] of [[60,16/9,0],[45,.8,-.16],[78,2.2,.34]]){
    cam.rotation.set(-.03,yaw,.29);cam.fov=fov;cam.aspect=aspect;cam.updateProjectionMatrix();
    // No prior updateMatrixWorld. The current frame must use this pose.
    const u=frame(mission),front=u.pressureFront.value,delta=u.strikeVector.value;
    assert.ok(front.w>0);
    projected(front,p,cam);near(front.z,.14);
    near(delta.x,p.x-cam.position.x);near(delta.y,p.y-cam.position.y);near(delta.z,p.z-cam.position.z);
    near(delta.w,-p.clone().applyMatrix4(cam.matrixWorldInverse).z);
  }
  f.time+=1;
  assert.equal(frame(mission).pressureFront.value.w,0,'no second visual ring on audio arrival');
});

test('a blast behind the lens, outside the frame or beyond camera range cannot be mirrored or pinned',async()=>{
  const {frame}=await fixture();
  for(const p of [[0,2100,180],[300,2100,-80],[0,2130,-30],[0,2100,-80000],[0,2100,0]]){
    const u=frame({blast:new Vector3(...p),blastAge:.02,groundBlast:true});
    assert.equal(u.pressureFront.value.w,0);
  }
});

test('the projectile camera isolates its own impact, ignoring jet Mach and simultaneous strikes',async()=>{
  const {frame,cam,f}=await fixture();
  f.boomAge=.14;
  const m={blast:new Vector3(0,2100,-85),blastAge:.01,groundBlast:true};
  const watch={phase:'flight',impactPoint:new Vector3(-23,2095,-87),impactAge:.07,impactScale:.65};
  assert.equal(frame(m,watch).pressureFront.value.w,0);
  watch.phase='impact';
  const u=frame(m,watch);
  assert.ok(u.pressureFront.value.w>0);
  projected(u.pressureFront.value,watch.impactPoint,cam);
  near(u.pressureFront.value.z,.07);
  assert.equal(u.shockAge.value,10);
  watch.phase='return';
  assert.equal(frame(m,watch).pressureFront.value.w,0);
  projected(frame(m).pressureFront.value,m.blast,cam);
});

test('the oblique Mach crest moves from nose to wake on the same axis as the vapor, even during a turn',async()=>{
  const {frame,cam,f,sky,atmosphere}=await fixture();
  const update=sonic(new Scene(),atmosphere.noiseTex),jet=new Object3D();
  jet.position.copy(f.pos);
  cam.position.x=38;cam.lookAt(f.pos);
  const start=f.forward.clone(),centers=[];
  for(const age of [0,.2,.5,.8,1.08]){
    f.boomAge=age;f.time=33+age;
    if(age===.2)f.rot.setFromAxisAngle(new Vector3(0,1,0),.55);
    jet.quaternion.copy(f.rot);
    update(jet,f,sky,cam);
    const u=frame({}),origin=machFront(f).origin;
    projected(u.shockCenter.value,origin,cam);
    near(origin.clone().sub(f.pos).dot(start),machOffset(age));
    near(u.shockAxis.value.dot(start),1);
    assert.ok(u.shockPlane.value.z>2,'the side view is foreshortened along the flight axis');
    centers.push(u.shockCenter.value.x);
  }
  assert.ok(centers[0]>.5&&centers.at(-1)<.5);
  assert.ok(centers.slice(1).every((x,i)=>x<centers[i]));
  cam.rotateY(Math.PI);
  assert.equal(frame({}).shockPlane.value.w,0,'a wake behind the lens cannot reflect into view');
});
