import {Quaternion,Vector3} from './three.module.js';
import {carrier,onDeck} from './airfields.js';
import {solidHit} from './solids.js';

const before=new Vector3(),after=new Vector3(),probe=new Vector3(),turn=new Quaternion();
const {max,min,ceil}=Math;
const padding=1.3;

// A subject can be inside a collider after impact. In that case the
// sightline is already blocked. Get the lens itself out of the wreckage.
export function clearEye(eye){
  if(solidHit(eye,eye,padding)===Infinity)return;
  let low=eye.y;
  for(let step=1;step<2048;step*=2){
    eye.y+=step;
    if(solidHit(eye,eye,padding)===Infinity)break;
    low=eye.y;
  }
  let high=eye.y;
  while(high-low>.1){
    eye.y=(high+low)*.5;
    if(solidHit(eye,eye,padding)===Infinity)high=eye.y;
    else low=eye.y;
  }
  eye.y=high;
}

// Test the whole arm, so orbiting right through a thin wall can't put the
// camera on its far side. Rotate the existing composition along with it.
export function protectCamera(camera,focus,ground,minRange=11,extension=1){
  const eye=camera.position;
  before.subVectors(eye,focus).normalize();
  const aboard=onDeck(focus.x,focus.z)&&focus.y>=carrier.y;
  const steps=min(32,max(1,ceil(Math.hypot(eye.x-focus.x,eye.z-focus.z)/4)));
  for(let i=1;i<=steps;i++){
    const t=i/steps;
    probe.lerpVectors(focus,eye,t);
    const h=aboard?carrier.y:max(0,ground(probe.x,probe.z));
    eye.y+=max(0,h+1.55*t-probe.y)/t;
  }
  const range=eye.distanceTo(focus),minimum=min(range,minRange);
  const hit=solidHit(focus,eye,padding);
  if(hit===0||!range){
    clearEye(eye);
  }else if(hit*range<minimum+.05){
    // Keep a close wall from forcing the lens through a wing. Find the
    // lowest clear angle on a sphere around the aircraft.
    after.subVectors(eye,focus);
    const yaw=Math.atan2(after.x,after.z);
    let low=Math.asin(after.y/range),high=Math.PI/2;
    probe.copy(focus);probe.y+=minimum;
    if(solidHit(focus,probe,padding)===Infinity){
      eye.copy(probe);
      for(let i=0;i<9;i++){
        const tilt=(low+high)*.5,r=minimum*Math.cos(tilt);
        probe.set(r*Math.sin(yaw),minimum*Math.sin(tilt),r*Math.cos(yaw)).add(focus);
        if(solidHit(focus,probe,padding)===Infinity&&probe.y>=max(0,ground(probe.x,probe.z))+1.55){
          high=tilt;eye.copy(probe);
        }else low=tilt;
      }
    }else eye.lerp(focus,1-max(0,hit-.05/range));
  }else if(hit<=1||extension<1){
    const fraction=min(hit-.05/range,max(extension,minimum/range));
    eye.lerp(focus,1-fraction);
    eye.y=max(eye.y,max(0,ground(eye.x,eye.z))+1.55);
    clearEye(eye);
  }
  after.subVectors(eye,focus);
  const fraction=range?min(1,after.length()/range):1;
  if(range&&fraction)camera.quaternion.premultiply(turn.setFromUnitVectors(before,after.normalize()));
  return fraction;
}
