import {Flight,position,clamp,damp} from './flight.js';
import {weather,blendWeather,fronts} from './atmosphere.js';
import {Quaternion} from './three.module.js';
import {ground} from './terrain.js';
import {sortie} from './missions.js';
import {attach} from './payload.js';
const right=position(12.63,0,9.31).normalize();
const worldUp=position(0,1,0);

// The menu and inspector keep their camera poses across hangar visits.
// Each edit replaces the saved plan. Fit a fresh copy only on that change.
export function previewMission(scene,plan){
  if(!scene.mission||scene.plan!==plan){
    scene.mission=sortie(0);
    attach(scene.f,scene.mission,plan);
    scene.plan=plan;
  }
  return scene.mission;
}

export function portrait(angle=0,location=[-5400,3540,18800],dip=.028,turn=.225,light=.036,coverage=.176){
  const transform=new Quaternion().setFromAxisAngle(right,-dip).premultiply(new Quaternion().setFromAxisAngle(worldUp,turn));
  const f=new Flight({pos:location,pitch:-2.9,hdg:231.22,speed:236,throttle:.7},ground,()=>{});
  f.rot.multiply(new Quaternion(0,0,Math.sin(.1105),Math.cos(.1105))).premultiply(transform);
  f.sync();
  f.portrait=angle===0||angle===1;
  f.burner=angle===2?1:0;f.throttle=angle===2?1:.7;
  const w=weather(1);
  w.sun.set(.862,.26,-.525).normalize().applyAxisAngle(worldUp,turn+light);
  w.gold=.45;w.cloud=coverage;w.base=1720;w.fog=.000024;
  w.haze.set(0xafcef6);w.zenith.set(0x062961);
  w.sunlight.setRGB(1.58,.98,.53);w.ambient.setRGB(.327,.345,.398);
  return {f,w,transform};
}

// The loading art export and the running menu enter the exact same
// scene with the same view flags, time, equipment fit and environment.
export function drawTitleFrame(graphics,scene,plan,dt=0,dispatch=false,orbit={},preset=0,benchmark=false){
  const mission=previewMission(scene,plan);
  const input=scene.sample(dt,graphics.camera.aspect,dispatch,orbit);
  // This input is reused. Release the GPU timer back to Stats on the
  // very first ordinary frame after a trial or cancellation.
  input.benchmark=benchmark;
  const id=fronts[preset]?Number(preset):0;
  const changed=scene.preset!==id;
  if(changed){
    scene.preset=id;
    scene.w=id?weather(id):scene.fair;
    scene.w.startTime=scene.fair.startTime;
    // The Fair camera sits inside the core of a thunderhead. Preview
    // the storm below its base over the same open stretch of lake.
    scene.f.pos.y=id===2?scene.w.base-140:scene.altitude;
    scene.f.sync();
  }
  const {w,f}=scene;
  mission.weather=id;
  // Keep the original Fair composition exact. Sample all other presets
  // at the same point in the moving weather field as the renderer.
  if(id){
    const clock=f.time+w.startTime;
    scene.observer.time=clock;
    blendWeather(w,id,changed?15:dt,scene.observer,graphics.noise);
    const phase=clock%9;
    scene.flash=orbit.reduced||w.storm<.55?0:Math.exp(-phase*6);
  }
  graphics.draw(f,mission,input,dt,3,w,id?scene.flash:0);
}

// Track from a second aircraft. Keep the Falcon's center pinned in the
// title composition while the camera, highlights and background move.
export function titleShot(){
  const {f,transform,w:formation}=portrait();
  const w=weather(0);
  const attitude=f.rot.clone(),q=new Quaternion(),axis=position(0,0,1);
  f.title=true;
  // Keep the North Coast lake and original crosswind phase. The bank
  // sits over the left ridge, with open sky behind the tail.
  w.startTime=650;w.base=formation.base;w.cloud=formation.cloud;
  w.sun.set(.46,.89,.31).normalize();
  const shot={angle:0,transform,menu:true};
  let yaw=0,tilt=0,wide=0,seconds=0,dispatchBlend=0,linger=0;
  return {
    f,w,fair:w,altitude:f.pos.y,observer:{pos:f.pos,time:0},
    sample(dt,aspect,dispatch,orbit){
      const calm=orbit?.reduced;
      seconds+=calm?0:dt;
      f.time=seconds;
      const t=seconds;
      const dragging=orbit?.held&&!dispatch;
      // Give a swipe a moment to settle before returning to formation.
      if(dragging)linger=.72;
      else linger=dispatch||calm?0:Math.max(0,linger-dt);
      const exploring=dragging||linger>0;
      const targetX=exploring?orbit.x:0,targetY=exploring?orbit.y:0;
      const turn=targetX-yaw;
      const delta=Math.atan2(Math.sin(turn),Math.cos(turn));
      yaw+=exploring?damp(0,delta,23,dt):clamp(damp(0,delta,3.1,dt),-1.58*dt,1.58*dt);
      tilt=damp(tilt,targetY,exploring?23:3.1,dt);
      if(orbit){orbit.yaw=yaw;orbit.tilt=tilt}
      const side=Math.abs(Math.sin(yaw*.5));
      wide=damp(wide,exploring?1:clamp(side*2),exploring?11:4,dt);
      dispatchBlend=calm?Number(dispatch):damp(dispatchBlend,Number(dispatch),5.8,dt);
      const roll=.033*Math.sin(.84*t)+.012*Math.sin(1.53*t);
      f.rot.copy(attitude).multiply(q.setFromAxisAngle(axis,roll));
      f.roll=.042*Math.sin(.84*t+.42);
      f.pitch=.016*Math.sin(1.25*t);
      f.sync();
      const base=aspect<.9?.9:clamp(1.28*Math.min(1,1.68/aspect)+clamp((aspect-1.78)*.38,0,.17),1.13,1.28);
      shot.orbitX=yaw+.28*dispatchBlend+(.065*Math.sin(.46*t)+.018*Math.sin(.91*t))*(1-wide);
      shot.orbitY=tilt+.038*dispatchBlend+(.018*Math.sin(.73*t)+.008*Math.sin(.31*t))*(1-wide);
      shot.range=base*(1+.27*dispatchBlend+.022*Math.sin(.51*t))+(aspect<.9?.8:1.45)*wide;
      shot.wide=wide;
      shot.dispatch=dispatchBlend;
      return shot;
    }
  };
}
