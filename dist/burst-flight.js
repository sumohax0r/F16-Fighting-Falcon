import {Vector3} from './three.module.js';
import {carrier,onDeck} from './airfields.js';
import {riverWater} from './terrain.js';

const gravity=9.81,duration=6.15;
const travel=(t,k)=>-Math.expm1(-k*t)/k;
// Separation speed (m/s), linear drag (1/s), normal restitution.
const response={
  air:    {speed:105,drag:.49,bounce:.24},
  soil:   {speed:46, drag:.53,bounce:.08},
  masonry:{speed:51, drag:.28,bounce:.16},
  metal:  {speed:81, drag:.37,bounce:.29},
  ship:   {speed:75, drag:.38,bounce:.24},
  deck:   {speed:69, drag:.32,bounce:.31},
  fuel:   {speed:91, drag:.58,bounce:.23}
};

// Sweep once at detachment. Space the probes more closely during the
// fastest part of flight, then refine only the first crossing.
function touchdown(flight,height,gap){
  const p=new Vector3();
  let lo=0;
  for(let i=1;i<=14;i++){
    let hi=duration*(i/14)**2;
    flight(p,hi);
    let depth=height(p.x,p.z)-p.y;
    if(depth<0){lo=hi;gap=-depth;continue}
    // Interpolate on smooth ground. Bisect if a sharp ridge or the
    // carrier rim prevents the interpolation from converging quickly.
    let age=hi,d=depth;
    for(let j=0;j<8&&Math.abs(d)>.002;j++){
      const fraction=(j>=3&&j<7) ? .5 : gap/(gap+depth);
      age=lo+(hi-lo)*fraction;
      flight(p,age);
      d=height(p.x,p.z)-p.y;
      if(d<0){lo=age;gap=-d}else{hi=age;depth=d}
    }
    p.y+=d;
    return {p,age,speed:0,water:p.y===0||riverWater(p.x,p.z,p.y)};
  }
  return null;
}

// Airborne and trailing samples share a detachment clock. Copy the initial
// pose and wind so a replay seek or a recycled target cannot move a trail.
export function fragmentTrack(event,part,index,ground,weather){
  const {stations,phase=0,scale=1,material,velocity,forward}=event;
  const {dir,rate,spread,arc,seed}=part;
  const air=material==='air',body=response[material]??response.metal;
  const floor=air||event.sea||material==='deck'?0:event.floor??event.p.y;
  const height=(x,z)=>onDeck(x,z)?carrier.y:Math.max(0,ground?.(x,z)??floor);
  const start=event.p.clone();
  if(stations?.length)start.add(stations[index%stations.length]);
  const base=height(start.x,start.z);
  start.y=Math.max(start.y,base);
  const speed=body.speed*(.29+.71*spread)*Math.sqrt(scale);
  const s=Math.sin(phase),c=Math.cos(phase);
  const v=new Vector3(c*dir.x+s*dir.z,dir.y,c*dir.z-s*dir.x).multiplyScalar(speed);
  if(!air)v.y=(5+5*seed)*Math.sqrt(scale)+Math.abs(v.y)*.48;
  if(velocity)v.add(velocity);
  else if(air&&forward)v.addScaledVector(forward,117);

  // With linear air resistance, velocity tends to the wind horizontally
  // and to terminal fall speed vertically. Integrate both in closed form.
  const k=body.drag*(.64+.82*arc);
  const wind=-(1.8+3.4*(weather?.storm??0));
  const terminal=new Vector3(wind,-gravity/k,.29*wind);
  const flight=(dst,t)=>{
    const d=travel(t,k);
    return dst.copy(start).addScaledVector(v,d).addScaledVector(terminal,t-d);
  };
  const contact=touchdown(flight,height,start.y-base),spinDrag=.1+.35*k;
  if(!contact)return {contact,at:flight,spin:t=>rate*travel(t,spinDrag)};

  const {p,age,water}=contact;
  const incoming=terminal.clone().lerp(v,Math.exp(-k*age));
  contact.speed=incoming.length();
  const angle=rate*travel(age,spinDrag),turn=rate*Math.exp(-age*spinDrag)*.52;
  const spin=t=>t<age?rate*travel(t,spinDrag):angle+turn*travel(t-age,water?9:3);
  if(water){
    incoming.y=Math.min(0,incoming.y);
    function at(dst,t){
      if(t<age)return flight(dst,t);
      const elapsed=t-age,d=travel(elapsed,8);
      dst.copy(p).addScaledVector(incoming,d);
      dst.y-=2.5*(elapsed-d);
      return dst;
    }
    return {contact,at,spin};
  }

  // Resolve the hit along the local normal. The normal impulse drives one
  // skip while a damped tangential slide follows the sampled ground profile.
  const {x,z}=p;
  const deck=onDeck(x,z);
  const normal=deck?new Vector3(0,1,0):
    new Vector3(height(x-1,z)-height(x+1,z),2,height(x,z-1)-height(x,z+1)).normalize();
  const kick=Math.min(7,body.bounce*Math.max(0,-incoming.dot(normal)));
  const friction=1.55+1.35*seed;
  const slide=incoming.projectOnPlane(normal).multiplyScalar(.51).clampLength(0,20);
  const mid=p.clone().addScaledVector(slide,.5/friction);
  const end=p.clone().addScaledVector(slide,1/friction);
  let edge=Infinity;
  if(!deck){
    mid.y=height(mid.x,mid.z);
    end.y=height(end.x,end.z);
  }else if(!onDeck(end.x,end.z)){
    // A panel sliding over the rim drops from the lip. If it leaves the
    // deck during the skip, continue that arc straight down to the sea.
    let lo=0,hi=1;
    for(let i=0;i<8;i++){
      const u=(lo+hi)/2;
      if(onDeck(x+(end.x-x)*u,z+(end.z-z)*u))lo=u;
      else hi=u;
    }
    edge=-Math.log1p(-lo)/friction;
    if(edge<2*kick/gravity)edge=0;
  }
  function at(dst,t){
    if(t<age)return flight(dst,t);
    const elapsed=t-age,u=2*(1-Math.exp(-friction*elapsed));
    if(u<1)dst.lerpVectors(p,mid,u);
    else dst.lerpVectors(mid,end,u-1);
    const lift=elapsed*(kick-.5*gravity*elapsed);
    if(elapsed<=edge)dst.y+=Math.max(0,lift);
    else dst.y+=edge===0?lift:-.5*gravity*(elapsed-edge)**2;
    return dst;
  }
  return {contact,at,spin};
}
