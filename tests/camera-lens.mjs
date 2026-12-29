import test from 'node:test';
import assert from 'node:assert/strict';
import {createAtmosphere,weather} from '../dist/atmosphere.js';
import {Flight,position} from '../dist/flight.js';
import {sceneHistory} from '../dist/scene-aa.js';
import {PerspectiveCamera,Scene,Texture} from '../dist/three.module.js';

async function rig(tier=3){
  const cam=new PerspectiveCamera(60,16/9,.55,72000),scene=new Scene(),sky=weather(0);
  cam.position.y=200;
  Object.assign(cam.userData,{moving:true,flightView:true,motionBlur:2});
  const f=new Flight({pos:[9,200,-30],speed:250,throttle:.5},()=>0,()=>{});
  let target,frame,passes,resolve;
  const renderer={
    capabilities:{isWebGL2:true},isWebGLRenderer:true,
    setRenderTarget(t){target=t},clear(){},setClearAlpha(){},
    render(obj){
      passes++;
      const u=obj.material?.uniforms;
      if(u?.sourceColor)resolve=u.historyWeight.value;
      if(!target)frame=u;
    }
  };
  const air=createAtmosphere(renderer);
  await air.ready;
  air.useElevation(new Texture());
  air.resize(1280,720,2,tier);
  function draw(dt=1/60,glass=false,still=false){
    passes=resolve=0;
    // Use the same cloud pass on the first frame and on continuous ones.
    air.render(scene,cam,f.time+=dt,sky,0,f,glass,still,null,1,false);
    return {depth:frame.focusDistance.value,aperture:frame.aperture.value,
      turn:frame.turnAngle.value.clone(),shutter:frame.shutter.value.w,
      u:frame,passes,resolve};
  }
  return {air,cam,f,renderer,draw};
}

test('live focus tracks view depth, holds on pause and resets on cuts and authored shots',async()=>{
  const {cam,f,air,draw}=await rig();
  const start=draw();
  assert.equal(start.depth,30,'an off-axis jet focuses at forward depth');
  assert.ok(start.aperture>0&&start.aperture<1);
  f.pos.z=-60;
  const moving=draw();
  assert.ok(moving.depth>30&&moving.depth<60);
  cam.userData.moving=false;
  assert.equal(draw(0).depth,moving.depth);
  assert.equal(draw(-.25).depth,60);
  cam.userData.flightView=false;
  assert.equal(draw().depth,0);
  cam.userData.focusDistance=452;
  const authored=draw(0,false,true);
  assert.equal(authored.depth,452);
  assert.equal(authored.aperture,1);
  air.renderOptions({focus:false});
  assert.equal(draw().depth,0);
});

test('cockpit focus follows an in-sight contact and a weapon cut tracks the correct round',async()=>{
  const {air,cam,f,draw}=await rig();
  const m={target:position(1,200,-340)};
  air.effects(m,0);
  const cockpit=draw(1/60,true);
  assert.equal(cockpit.depth,340);
  m.target.z=300;
  assert.ok(draw(1/60,true).depth>340);
  f.gear=1;
  assert.ok(draw(1/60,true).aperture<cockpit.aperture);
  cam.userData.moving=false;
  cam.userData.motionBlur=0;
  const weapon={phase:'flight',focusPoint:position(3,200,-12)};
  air.effects(m,0,weapon);
  assert.equal(draw().depth,12);
  weapon.phase='impact';weapon.focusPoint.z=-65;
  assert.equal(draw().depth,65);
  weapon.phase='return';
  assert.equal(draw().depth,30);
});

test('turn blur is bounded and confined to continuous cinematic motion',async()=>{
  const {draw,cam}=await rig();
  assert.equal(draw().turn.length(),0);
  cam.rotateZ(.09);
  const roll=draw();
  assert.ok(roll.turn.z>0&&roll.turn.length()<=.009);
  cam.rotateY(1);
  assert.equal(draw().turn.length(),0);
  cam.rotateY(.016);
  assert.ok(draw().turn.y>0);
  assert.equal(draw(0).turn.length(),0);
  cam.userData.motionBlur=1;
  cam.rotateY(.016);
  const subtle=draw();
  assert.ok(subtle.shutter>0);
  assert.equal(subtle.turn.length(),0);
  cam.userData.motionBlur=0;
  assert.equal(draw().shutter,0);
});

test('focus and angular exposure settle at the same rate across frame cadences and quaternion wraps',async()=>{
  const {cam,f,draw}=await rig();
  let baseline;
  for(const hz of [30,60,120]){
    f.pos.z=-30;
    cam.quaternion.identity();
    draw(1);
    f.pos.z=-60;
    let sample;
    for(let i=0;i<hz/3;i++){
      cam.rotateZ(.48/hz);
      if(i===4){
        const {x,y,z,w}=cam.quaternion;
        cam.quaternion.set(-x,-y,-z,-w);
      }
      sample=draw(1/hz);
    }
    baseline??=sample;
    assert.ok(Math.abs(baseline.depth-sample.depth)<1e-8);
    assert.ok(Math.abs(baseline.turn.z-sample.turn.z)<1e-7);
  }
});

test('effect switches override low tiers independently and only requested passes run',async()=>{
  const {air,draw,renderer}=await rig(0);
  const base=draw();
  assert.equal(base.depth,0);
  assert.equal(sceneHistory(renderer),null);
  const effects={focus:true,color:true,shadows:false,occlusion:true,indirect:false,
    shafts:false,bloom:false,waterReflections:false};
  air.renderOptions(effects);
  const {passes,u,depth}=draw();
  assert.equal(passes,base.passes);
  assert.equal(depth,30);
  assert.equal(u.occlusionEnabled.value,true);
  assert.equal(u.indirectEnabled.value,false);
  assert.equal(u.shadowsEnabled.value,false);
  assert.equal(u.filmGrade.value,true);
  assert.equal(u.airEnabled.value,0);
  assert.equal(u.bloomGain.value,0);
  Object.assign(effects,{bloom:true,shafts:true,waterReflections:true});
  air.renderOptions(effects);
  const all=draw();
  assert.equal(all.passes,passes+4,'two bloom passes, shafts and a shared temporal resolve');
  assert.ok(sceneHistory(renderer));
  assert.equal(u.airEnabled.value,1);
  assert.ok(u.bloomGain.value>0);
  air.renderOptions({...effects,color:false,occlusion:false,shadows:true,indirect:true});
  assert.ok(draw().resolve>0,'changing the grade preserves temporal history');
  assert.ok(u.airWeight.value>0);
  assert.equal(u.occlusionEnabled.value,false);
  assert.equal(u.indirectEnabled.value,true);
  assert.equal(u.shadowsEnabled.value,true);
  assert.equal(u.filmGrade.value,false);
  air.renderOptions({bloom:false,shafts:false,focus:false});
  assert.equal(draw().passes,base.passes);
  assert.equal(u.bloomImage.value,null);
  assert.equal(sceneHistory(renderer),null);
  air.resize(1280,720,2,4);
  assert.equal(draw().depth,0);
  assert.equal(u.airEnabled.value,0);
  assert.equal(u.bloomGain.value,0);
});
