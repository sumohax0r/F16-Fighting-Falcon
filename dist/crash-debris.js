// Motion in metres relative to the crash. Cache each free-flight arc and the
// short stretches of skid between changes in slope. Only the leading sample
// advances the collision probes, so scrubbing and smoke trails share one path.
import {Vector3} from './three.module.js';

const {min,max,hypot,exp,expm1}=Math;
const gravity=9.81;
const travel=(t,k)=>k>0?-expm1(-k*t)/k:t;

export function createDebrisFlight(part,baseAt,water,pavement,waterAt){
  const k=part.dragK,clearance=water?0:.28*part.size;
  const friction=pavement?.42:.84,rebound=pavement?.39:.23;
  const probe=new Vector3();
  function floorAt(p){return baseAt(p.x,p.z)+clearance}
  function normalAt({x,z}){
    const r=max(.28,part.size*.8);
    const dx=baseAt(x-r,z)-baseAt(x+r,z),dz=baseAt(x,z-r)-baseAt(x,z+r);
    // A sample across the edge of a platform sees a step, not a ramp.
    return new Vector3(Math.abs(dx)>6*r?0:dx,2*r,Math.abs(dz)>6*r?0:dz).normalize();
  }
  const p=part.origin.clone(),v=part.velocity.clone();
  const floor=floorAt(p);
  let gap=max(0,p.y-floor),through=0;
  const first={p,v,t:0,normal:new Vector3(0,1,0),spin:0,rate:1,
    hit:-Infinity,hitSpeed:0,slide:Infinity};
  const path=[first];

  // Integrate both gravity and drag. A piece falling a long distance tends
  // to terminal velocity. With no drag this reduces to a parabola.
  function airborne(out,a,t){
    const d=travel(t,k);
    out.copy(a.p).addScaledVector(a.v,d);
    out.y-=gravity*(k>0?(t-d)/k:.5*t*t);
    return out;
  }
  function spinAt(a,t){
    return a.spin+a.rate*(a.slide===Infinity?travel(t,k*.32):travel(min(.38,t),9));
  }
  function impact(a,dt){
    const t=a.t+dt,p=airborne(new Vector3(),a,dt);
    p.y=floorAt(p);
    const v=a.v.clone().multiplyScalar(exp(-k*dt));
    v.y-=gravity*travel(dt,k);
    const wet=water||!!waterAt?.(p.x,p.z);
    const normal=wet?a.normal:normalAt(p);
    const speed=v.length(),incoming=max(0,-v.dot(normal));
    const hit=incoming>.85||speed>3;
    // Separate the impulse across the contact plane from the energy lost
    // to scraping. A grazing hit carries much more speed into the skid.
    v.projectOnPlane(normal);
    const loss=friction*incoming*.55;
    v.multiplyScalar((pavement?.91:.76)*max(0,1-loss/max(.001,v.length())));
    const kick=incoming*rebound;
    const bounce=!wet&&kick>1.05;
    if(bounce)v.addScaledVector(normal,kick);
    path.push({t,p,v,normal,spin:spinAt(a,dt),rate:wet?0:a.rate*exp(-k*.32*dt)*(bounce?.67:.41),
      hit:hit?t:a.hit,hitSpeed:hit?speed:a.hitSpeed,slide:bounce?Infinity:t,hidden:wet});
    through=wet?Infinity:t;
    gap=0;
  }
  if(gap===0){
    p.y=floor;
    if(v.dot(water?first.normal:normalAt(p))<=0)impact(first,0);
  }

  function extendArc(a){
    let lo=through-a.t,above=gap;
    // Probe more sparsely aloft, then limit the horizontal sweep near the
    // ground to catch the far lip of a crater, even at high speed.
    const speed=hypot(a.v.x,a.v.z)*exp(-k*lo);
    let hi=lo+min(.16+.012*gap,(.24+.75*gap)/max(.01,speed));
    airborne(probe,a,hi);
    let below=floorAt(probe)-probe.y;
    if(below<0){gap=-below;through=a.t+hi;return}
    // The root is independent of render timing. Refine to sub-millisecond
    // precision before reflecting the velocity about the local normal.
    while(hi-lo>.00025){
      const mid=(lo+hi)*.5;
      airborne(probe,a,mid);
      const d=probe.y-floorAt(probe);
      if(d>0){lo=mid;above=d}else{hi=mid;below=-d}
    }
    impact(a,above>0?lo+(hi-lo)*above/(above+below):hi);
  }

  function skid(a){
    const dt=min(.14,1.35/max(.01,a.v.length()));
    // Gravity pulls the metal downhill. Friction opposes travel, scaled
    // by the normal load, and arrests motion on gentle inclines.
    const v=a.v.clone();
    v.y-=gravity*dt;
    v.projectOnPlane(a.normal);
    const speed=v.length(),loss=gravity*dt*friction*a.normal.y;
    v.multiplyScalar(exp(-k*dt)*max(0,1-loss/max(.001,speed)));
    if(v.lengthSq()<.0025&&a.v.lengthSq()<.0025){through=Infinity;return}
    const p=a.p.clone().addScaledVector(a.v,.5*dt).addScaledVector(v,.5*dt);
    const ground=floorAt(p),t=a.t+dt;
    // Debris can leave a ledge with enough momentum to fly again.
    if(p.y-ground>.36){
      p.y-=.5*gravity*dt*dt;
      v.y-=gravity*dt;
      gap=p.y-ground;
      path.push({...a,t,p,v,slide:Infinity,spin:spinAt(a,t-a.slide)});
      through=t;
      return;
    }
    p.y=ground;
    const normal=normalAt(p);
    v.projectOnPlane(normal);
    const hidden=!!waterAt?.(p.x,p.z);
    path.push({...a,t,p,v,normal,hidden});
    through=hidden||v.lengthSq()<.0025?Infinity:t;
  }

  return function sample(out,age,contact=null){
    if(age<0||!Number.isFinite(age))return false;
    let i=path.length-1;
    while(through<=age){
      const a=path[i];
      if(a.slide===Infinity)extendArc(a);else skid(a);
      i=path.length-1;
    }
    while(i>0&&path[i].t>age)i--;
    const a=path[i],b=path[i+1],sliding=a.slide!==Infinity;
    const dt=age-a.t;
    if(!sliding)airborne(out,a,dt);
    else if(!b)out.copy(a.p);
    else{
      out.lerpVectors(a.p,b.p,dt/(b.t-a.t));
      // A planar stretch needs no further height lookups during playback.
      if(b.slide===Infinity)out.y=max(out.y,floorAt(out));
      else if(a.normal.dot(b.normal)<.999999)out.y=floorAt(out);
    }
    if(contact){
      const t=sliding?age-a.slide:dt,u=sliding?min(1,t/.38):0;
      contact.spinTime=spinAt(a,t);
      contact.settle=u*u*(3-2*u);
      contact.fall=age-a.hit;
      contact.hitSpeed=a.hitSpeed;
      contact.normal.copy(a.normal);
      if(sliding&&b)contact.normal.lerp(b.normal,dt/(b.t-a.t)).normalize();
    }
    return !a.hidden;
  };
}
