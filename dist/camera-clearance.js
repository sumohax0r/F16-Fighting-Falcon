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
  const eye=camera.position,initialY=eye.y;
  before.subVectors(eye,focus);
  if(focus.y>=carrier.y&&onDeck(focus.x,focus.z)){
    // Over a flat deck the two endpoints guarantee clearance along the
    // whole arm. The island and other structures still need a solid test.
    eye.y=max(eye.y,carrier.y+1.55);
  }else{
    const steps=min(32,max(1,ceil(Math.hypot(before.x,before.z)/4)));
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      const h=max(0,ground(focus.x+before.x*t,focus.z+before.z*t));
      const lift=h+1.55*t-(focus.y+(eye.y-focus.y)*t);
      if(lift>0)eye.y+=lift/t;
    }
  }
  const hit=solidHit(focus,eye,padding);
  // An unobstructed, fully extended arm has no rotation to apply.
  if(hit===Infinity&&extension>=1&&eye.y===initialY)return 1;
  const range=eye.distanceTo(focus),minimum=min(range,minRange);
  if(hit===0||!range){
    clearEye(eye);
  }else if(hit*range<minimum+.05){
    // Keep a close wall from forcing the lens through a wing. Find the
    // lowest clear angle on a sphere around the aircraft.
    after.subVectors(eye,focus);
    const yaw=Math.atan2(after.x,after.z),sinYaw=Math.sin(yaw),cosYaw=Math.cos(yaw);
    let low=Math.asin(after.y/range),high=Math.PI/2;
    probe.copy(focus);probe.y+=minimum;
    if(solidHit(focus,probe,padding)===Infinity){
      eye.copy(probe);
      for(let i=0;i<9;i++){
        const tilt=(low+high)*.5,r=minimum*Math.cos(tilt);
        probe.set(r*sinYaw,minimum*Math.sin(tilt),r*cosYaw).add(focus);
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
  const length=after.length(),fraction=range?min(1,length/range):1;
  if(range&&fraction)camera.quaternion.premultiply(turn.setFromUnitVectors(before.normalize(),after.divideScalar(length)));
  return fraction;
}
