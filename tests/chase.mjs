import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Euler,Quaternion,Scene,Vector3,Vector4} from '../dist/three.module.js';
import {Flight,KTS,RAD,clamp} from '../dist/flight.js';
import {createChase,cameraMotion,speedRush,cinematicGain,followYaw} from '../dist/chase.js';
import {sceneShutter,createAtmosphere,weather} from '../dist/atmosphere.js';

function rig(ground=()=>0,id=2){
  const f=new Flight({pos:[0,500,0],speed:220,throttle:.62},ground,()=>{});
  f.time=id?9:0;
  const camera=new PerspectiveCamera(48,16/9,.1,72000),track=createChase(camera,ground);
  const pose=(pitch,bank=0,heading=0)=>f.rot.setFromEuler(new Euler(pitch*RAD,-heading*RAD,-bank*RAD,'YXZ'));
  function shot(dt=1/60,input={},wide=false,cut=false,motion){
    f.time+=dt;f.sync();
    const orbit=track(f,{id},input,dt,wide,cut,motion);
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const p=camera.position,arm=p.clone().sub(f.pos),q=camera.quaternion.clone(),mark=f.pos.clone().project(camera);
    assert.ok(p.y>=Math.max(0,ground(p.x,p.z))+1.55-1e-7,'camera hit terrain');
    assert.ok(arm.length()>=11-1e-7&&Math.abs(q.length()-1)<1e-7,'unstable camera');
    assert.ok(Math.abs(mark.x)<1&&Math.abs(mark.y)<1&&mark.z<1,'aircraft left the frame');
    return {arm,q,mark,orbit,fov:camera.fov};
  }
  return {f,pose,shot,camera};
}
function limit(a,b,distance,degrees,fov=Infinity){
  const d=a.arm.distanceTo(b.arm),angle=a.q.angleTo(b.q)/RAD;
  assert.ok(d<distance&&angle<degrees&&Math.abs(a.fov-b.fov)<fov,`jumped ${d} m, ${angle}°, FOV ${a.fov} → ${b.fov}`);
}
const same=(a,b)=>limit(a,b,1e-7,1e-5,1e-7);

test('speed cues rise with airspeed without any mission, altitude, gear or reheat requirement',()=>{
  const {f}=rig();
  f.pos.y=13000;
  const at=knots=>{f.speed=knots/KTS;f.sync();return speedRush(f)};
  assert.equal(at(285),0);assert.equal(at(320),0);
  const cruise=at(440);
  assert.ok(cruise>.20&&cruise<.33&&f.ias<350);
  for(const state of [{gear:1},{dry:true},{flameout:true}])assert.equal(speedRush({...f,...state}),cruise);
  f.burner=1;
  assert.ok(at(300)>.26&&at(440)>cruise+.27);
  let prev=0;
  for(let kt=100;kt<=1200;kt+=10){
    const v=at(kt);assert.ok(v>=prev&&v<=1);prev=v;
  }
  assert.equal(at(1000),1);assert.equal(at(1200),1);
  assert.equal(speedRush(f,0),0);assert.equal(speedRush(f,1),.5);
  assert.equal(speedRush({...f,crashed:true}),0);
  f.burner=0;
  assert.ok(at(850)>.77);
});

test('ignition lets the jet pull away once and the mount catches it without a second kick',()=>{
  for(const hz of [30,60,120,240]){
    const {f,shot,camera}=rig();
    f.speed=185;
    const base=shot(),start=base.arm.length();
    let peak=0,when=0,end=0;
    for(let i=1;i<=2*hz;i++){
      f.burner=1-Math.exp(-4.8*i/hz);
      const frame=shot(1/hz);
      end=frame.arm.length()-start;
      if(end>peak){peak=end;when=i/hz}
      assert.ok(frame.mark.distanceTo(base.mark)<.04);
      if(i===hz)same(frame,shot(0));
    }
    assert.ok(peak>1.77&&peak<2.65&&when>.16&&when<.4,JSON.stringify({peak,when,end,hz}));
    assert.ok(end<.4&&peak-end>1.46);
    camera.userData.motionBlur=0;f.burner=0;shot(1/hz);f.burner=1;
    assert.ok(shot(1/hz).arm.length()-start<.8);
  }
});

test('high-altitude chase widens and recovers consistently at 30–240 Hz, freezing on pause',()=>{
  let previous;
  for(const hz of [30,60,120,240]){
    const {f,camera,shot}=rig();
    f.pos.y=13000;f.burner=1;f.speed=110/KTS;
    const base=shot();
    let prior=base;
    const ramp=knots=>{
      f.speed=knots/KTS;
      for(let i=0;i<hz/2;i++){
        const frame=shot(1/hz);
        limit(prior,frame,3.1/hz,12/hz,92/hz);
        assert.ok(Math.abs(frame.fov-base.fov-25.2*camera.userData.speedRush)<1e-8);
        prior=frame;
      }
      return prior;
    };
    const fast=ramp(1000);
    assert.ok(fast.fov>base.fov+20&&fast.arm.length()<base.arm.length());
    assert.ok(fast.mark.distanceTo(base.mark)<.04);
    same(fast,shot(0));
    const easing=ramp(110);
    assert.ok(easing.fov>base.fov&&easing.fov<base.fov+3.6);
    if(previous){same(previous.fast,fast);same(previous.easing,easing)}
    previous={fast,easing};
  }
});

test('speed cues respect wide and free look, and never carry into a replay or still cut',()=>{
  for(const wide of [false,true]){
    const {f,camera,shot}=rig();
    f.pos.y=13000;f.burner=1;f.speed=1000/KTS;
    camera.userData.motionBlur=0;
    const base=shot(1/60,{},wide,true);
    camera.userData.motionBlur=1;
    const subtle=shot(1/60,{},wide,true);
    camera.userData.motionBlur=2;
    const fast=shot(1/60,{},wide,true);
    const gain=fast.fov-base.fov;
    assert.ok(Math.abs(gain-(wide?16.8:25.2))<1e-8);
    assert.ok(Math.abs(subtle.fov-base.fov-(wide?2.8:4.2))<1e-8);
    assert.equal(camera.userData.speedRush,1);
    for(let i=0;i<120;i++)shot(1/60,{orbitX:.5},wide);
    assert.ok(camera.userData.speedRush<.005);
    for(const input of [{replay:true},{seek:true}]){
      same(fast,shot(1/60,{},wide,true));
      same(base,shot(1/60,input,wide));
      assert.equal(camera.userData.speedRush,0);
    }
    same(base,shot(0,{},wide,true));
  }
});

test('only the offset chase pulls back and raises the jet in frame',()=>{
  const {f,shot}=rig();
  for(const [wide,gear,d,side,lift,yaw,pitch,fov] of [
    [false,0,16.16,-.138,.217,-.067,-.116,45.1],
    [false,1,19.55,0,.262,0,-.137,48],
    [true,0,29.8,0,.304,0,-.137,54]
  ]){
    f.gear=gear;
    same(shot(0,{},wide,true),{arm:new Vector3(side,lift,1).multiplyScalar(d),
      q:new Quaternion().setFromEuler(new Euler(pitch,yaw,0,'YXZ')),fov});
  }
});

test('the pressure cells behind the nozzle remain in frame under full thrust',()=>{
  const {f,shot,camera}=rig();
  f.burner=1;
  for(const speed of [220,1000/KTS])for(const aspect of [.55,1,4/3,16/9,2.35]){
    f.speed=speed;
    camera.aspect=aspect;
    for(const aoa of [0,.033,.07]){
      f.aoa=aoa;
      const {mark}=shot(1/60,{},false,true);
      const py=z=>new Vector3(0,-.055,z).applyAxisAngle(new Vector3(1,0,0),aoa)
        .applyQuaternion(f.rot).add(f.pos).project(camera).y;
      assert.ok(mark.y>-.28&&mark.y<-.10);
      assert.ok(py(6.365)>-.64&&py(8.365)>-.85);
    }
  }
});

test('taking control releases the opening shot progressively at 30–120 Hz',()=>{
  for(const hz of [30,60,120]){
    const {f,shot}=rig(undefined,0);
    let prev=shot(0);
    assert.ok(prev.arm.x>10);
    for(let i=0;i<hz*2;i++){
      const next=shot(1/hz,{burner:1});
      limit(prev,next,54/hz,155/hz,9/hz);
      prev=next;
    }
    assert.ok(prev.orbit<.001&&Math.abs(prev.arm.z-(16.16-.8*speedRush(f)))<.003);
  }
});

test('rolling through a heading wrap and crossing vertical in both directions stay continuous',()=>{
  const {pose,shot}=rig();
  for(const sign of [-1,1]){
    pose(sign*60,60);
    let prev=shot(0,{seek:true});
    for(let i=1;i<=300;i++){
      pose(sign*(60+i*.2),60);
      const next=shot();limit(prev,next,.12,.4);prev=next;
    }
  }
  pose(0,0,165);
  let prev=shot(0,{seek:true});
  for(let i=1;i<=300;i++){
    pose(0,2*i,165+i*.1);
    const next=shot();limit(prev,next,.4,4);prev=next;
  }
});

test('low vertical takeoff cannot flip the boom or slide the aircraft off its mark',()=>{
  const {f,pose,shot}=rig();
  f.pos.y=2;f.gear=1;f.speed=106;pose(75);
  let prev=shot(0);
  const target=prev.mark;
  for(let i=1;i<=300;i++){
    pose(75+i*.2);
    const next=shot();limit(prev,next,.65,4.2);
    assert.ok(Math.abs(next.mark.x-target.x)+Math.abs(next.mark.y-target.y)<1e-6);
    prev=next;
  }
});

test('inverted pass over a sharp shelf eases both the ground correction and zoom',()=>{
  const {f,pose,shot}=rig((x,z)=>clamp(-z*1.9,0,44));
  f.pos.set(0,47,225);pose(0,180);
  let prev=shot(0);
  for(let i=0;i<180;i++){
    f.pos.z-=f.speed/60;
    const next=shot();limit(prev,next,.85,2.6,.35);prev=next;
  }
  assert.ok(prev.fov>47.99);
});

test('rapid gear, pitch-load and free-look commands ease into the new framing',()=>{
  const {f,shot}=rig();
  let prev=shot();
  for(let i=0;i<240;i++){
    f.gear=i<120?1:0;f.g=1+7*f.gear;f.aoa=.16*f.gear;
    const next=shot();limit(prev,next,.7,1.2,.2);prev=next;
  }
  for(let i=0;i<360;i++){
    const next=shot(1/60,i<240?{orbitX:i<120?1:-1,orbitY:-1}:{});
    limit(prev,next,2.4,7,.25);
    if(i===120)limit(prev,next,.01,.01);
    prev=next;
  }
  assert.ok(prev.orbit<.001);
});

test('both chase cameras and cockpit cross the aft seam repeatedly, then return by the short arc',()=>{
  for(const side of [-1,1])for(const hz of [30,60,240])for(const wide of [false,true]){
    const {shot}=rig(),dt=1/hz;
    let last=shot(dt,{},wide),yaw=0,bearing=0;
    for(let i=1;i<=9*hz;i++){
      const u={orbitX:side*.82*i*dt,looking:true};
      const next=shot(dt,u,wide);
      const arc=Math.atan2(next.arm.x*last.arm.z-next.arm.z*last.arm.x,next.arm.x*last.arm.x+next.arm.z*last.arm.z);
      bearing+=arc;
      const cockpit=followYaw(yaw,u,dt,false,0,11);
      assert.ok(side*(cockpit-yaw)>0&&Math.abs(cockpit-yaw)<=dt*5.4);
      limit(last,next,dt*130,dt*400);
      last=next;yaw=cockpit;
    }
    assert.ok(side*bearing>7*Math.PI&&side*yaw>7*Math.PI);
    for(let i=0;i<2*hz;i++){
      const next=shot(dt,{},wide),cockpit=followYaw(yaw,{},dt,false,0,11);
      // 29.8 m wide-view arm at the 5.4 rad/s return speed.
      limit(last,next,dt*165,dt*350);
      assert.ok(Math.abs(Math.sin(.5*(yaw-cockpit)))<=dt*2.7);
      last=next;yaw=cockpit;
    }
    assert.ok(last.orbit<.001&&Math.abs(yaw)<.001);
  }
});

test('paused snapshots keep damping history, replay seeks and view cuts reset it',()=>{
  const {f,pose,shot}=rig();
  const input={replay:true};
  pose(12,65,72);
  const start=shot(0,input);
  pose(-15,-45,100);
  const moving=shot(1/30,input);
  same(moving,shot(0,input));
  const cut=shot(0,input,false,true);
  assert.ok(moving.q.angleTo(cut.q)>.3);
  pose(12,65,72);f.time=9;
  same(start,shot(0,input));
  f.time=17;pose(-15,-45,100);
  same(cut,shot(0,{...input,seek:true}));
  shot(0,input,true);
  same(cut,shot(0,input));
});

test('shake follows the recorded airframe, respects the toggle and keeps the jet steady',()=>{
  const {f,shot}=rig();
  f.speed=340;f.burner=1;f.g=6;f.sync();
  const stable=shot(0),motion={};
  let peak=0;
  const sample=t=>{
    f.time=t;
    return shot(0,{},false,true,cameraMotion(motion,f,.6,true));
  };
  const start=sample(12);
  for(let i=0;i<240;i++){
    const next=sample(12+i/60);
    const drift=stable.mark.distanceTo(next.mark);
    peak=Math.max(peak,drift);
    limit(stable,next,.22,.6);
  }
  assert.ok(peak>.002&&peak<.015);
  same(start,sample(12));
  same(stable,shot(0,{},false,true,cameraMotion(motion,f,1,false)));
});

test('scenery motion points away from the flight path and stops in still or slow views',()=>{
  const {f}=rig();
  const cam=new PerspectiveCamera(47,16/9,.1,72000),flow=new Vector4();
  cam.position.set(-1223,470,210);cam.rotation.set(.061,-.14,.25);cam.updateMatrixWorld();
  cam.userData.moving=true;
  const point=cam.position.clone().addScaledVector(f.forward,400).project(cam);
  sceneShutter(flow,cam,f);
  assert.ok(flow.z>0&&flow.w>0);
  assert.ok(Math.abs(flow.x/flow.z-point.x/2)<1e-8&&Math.abs(flow.y/flow.z-point.y/2)<1e-8);
  cam.rotation.set(0,Math.PI/2,0);cam.updateMatrixWorld();
  sceneShutter(flow,cam,f);
  assert.ok(Math.abs(flow.x)>.1&&Math.abs(flow.z)<1e-7);
  cam.userData.moving=false;
  assert.equal(sceneShutter(flow,cam,f).length(),0);
  f.speed=68;cam.userData.moving=true;
  assert.equal(sceneShutter(flow,cam,f).length(),0);
});

test('a 160 m/s low pass has a stronger cinematic shutter, with zero exposure in Off and on pause',()=>{
  const {f,camera,shot}=rig();
  f.speed=160;f.pos.y=23;shot();
  camera.userData.moving=true;
  const exposure=mode=>sceneShutter(new Vector4(),camera,f,mode);
  const off=exposure(0),subtle=exposure(1),cinema=exposure(2);
  assert.equal(off.length(),0);
  assert.ok(subtle.w>.14&&subtle.w<.19);
  assert.ok(cinema.w>.87&&cinema.w<1);
  assert.ok(cinema.z>2*subtle.z);
  const vanishingPoint=f.forward.clone().multiplyScalar(300).add(camera.position).project(camera);
  for(const s of [subtle,cinema]){
    assert.ok(Math.abs(2*s.x/s.z-vanishingPoint.x)<1e-9);
    assert.ok(Math.abs(2*s.y/s.z-vanishingPoint.y)<1e-9);
  }
  camera.userData.motionBlur=0;assert.equal(exposure().length(),0);
  camera.userData.moving=false;assert.equal(exposure(2).length(),0);
});

test('compensated low-pass lens settles consistently, freezes on pause, and leaves replay and approaches alone',()=>{
  let previous;
  for(const hz of [30,60,120,240]){
    const {f,camera,shot}=rig();
    f.speed=160;camera.userData.motionBlur=2;
    const high=shot();
    f.pos.y=30;
    let prev=high;
    for(let i=0;i<hz;i++){
      const next=shot(1/hz);
      limit(prev,next,1.3/hz,1/hz,8.5/hz);
      prev=next;
    }
    assert.ok(prev.fov>high.fov+2&&prev.fov<high.fov+2.3);
    assert.ok(prev.arm.length()<high.arm.length());
    assert.ok(prev.mark.distanceTo(high.mark)<.012);
    same(prev,shot(0));
    if(previous)same(previous,prev);
    previous=prev;
    same(high,shot(0,{replay:true},false,true));
    camera.userData.motionBlur=0;
    same(high,shot(1/hz,{},false,true));
    camera.userData.motionBlur=2;f.gear=1;
    assert.equal(shot(1/hz,{},false,true).fov,48);
  }
});

test('Cinematic scales airflow and shutter with ground clearance while cockpit optics stay fixed',async()=>{
  const {f,camera}=rig();
  const scene=new Scene(),w=weather(0);
  let streams;
  const sky=createAtmosphere({setRenderTarget(){},setClearAlpha(){},clear(){},render(mesh){
    if(mesh.children)streams=mesh.getObjectByName('High-speed airflow')||streams;
  }});
  await sky.ready;
  sky.resize(1920,1080,1);
  camera.fov=60;camera.updateProjectionMatrix();
  camera.userData.moving=true;
  f.speed=450;
  for(const [altitude,gain] of [[55,1.62],[715,2.31],[12192,3]]){
    f.agl=altitude;
    assert.ok(Math.abs(cinematicGain(f)-gain)<1e-9);
    for(const mode of [2,1,0]){
      camera.userData.motionBlur=mode;
      camera.userData.speedRush=speedRush(f,mode);
      sky.render(scene,camera,f.time,w,0,f,true);
      assert.equal(camera.fov,60);
      assert.equal(streams.visible,mode!==0);
      if(mode)assert.equal(streams.geometry.instanceCount,mode===1?76:Math.ceil(76*gain));
      const exposure=sceneShutter(new Vector4(),camera,f);
      const expected=mode===2?.0136*gain:mode===1?.0038:0;
      assert.ok(Math.abs(exposure.z-f.speed*expected)<1e-8);
    }
  }
});

test('urban passes shorten exposure smoothly near glass without moving the vanishing point',async()=>{
  const {cities}=await import('../dist/skyline-plan.js');
  const {f,camera}=rig();
  camera.userData.moving=true;f.speed=212;
  const run=()=>sceneShutter(new Vector4(),camera,f,2);
  for(const {x,y,z} of cities){
    camera.position.set(x,y+300,z);
    const near=run();
    camera.position.z+=1150;
    const middle=run();
    camera.position.y+=2400;
    const high=run();
    assert.ok(near.w<middle.w&&middle.w<high.w);
    assert.ok(near.z>0&&near.z<middle.z&&middle.z<high.z);
    assert.ok(Math.abs(near.x/near.z-high.x/high.z)<1e-8);
  }
});
