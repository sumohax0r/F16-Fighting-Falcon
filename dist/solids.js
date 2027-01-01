// World coordinates in metres. Each provider owns its spatial index and
// damage state. Return first entry on the closed segment, Infinity on miss.
// A stationary query tests containment. Radius includes camera clearance.
import {Vector3,Quaternion} from './three.module.js';

const providers=new Set();
export function registerSolids(name,query,surface='rock',impact){
  const provider={name,query,surface,impact};
  providers.add(provider);
  return ()=>providers.delete(provider);
}
export function solidHit(a,b,r=0){
  let first=Infinity;
  for(const provider of providers){
    const t=provider.query(a,b,r,false);
    if(t>=0&&t<=1&&t<first)first=t;
    if(first===0)break;
  }
  return first;
}

// Slab test with explicit parallel handling, including a point on a face.
export function boxHit(a,b,r,x0,y0,z0,x1,y1,z1){
  // Most probes miss the entire box. Reject separated intervals before
  // dividing, and finish stationary camera probes with just containment.
  x0-=r;x1+=r;
  if(a.x<x0&&b.x<x0||a.x>x1&&b.x>x1)return Infinity;
  y0-=r;y1+=r;
  if(a.y<y0&&b.y<y0||a.y>y1&&b.y>y1)return Infinity;
  z0-=r;z1+=r;
  if(a.z<z0&&b.z<z0||a.z>z1&&b.z>z1)return Infinity;
  if(a===b)return 0;
  let lo=0,hi=1;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  if(dx!==0){
    lo=Math.max(lo,((dx>0?x0:x1)-a.x)/dx);
    hi=Math.min(hi,((dx>0?x1:x0)-a.x)/dx);
  }
  if(dy!==0){
    lo=Math.max(lo,((dy>0?y0:y1)-a.y)/dy);
    hi=Math.min(hi,((dy>0?y1:y0)-a.y)/dy);
    if(hi<lo)return Infinity;
  }
  if(dz!==0){
    lo=Math.max(lo,((dz>0?z0:z1)-a.z)/dz);
    hi=Math.min(hi,((dz>0?z1:z0)-a.z)/dz);
  }
  return hi<lo?Infinity:lo;
}

// The same fuselage, wing, stabilator and fin stations as drone contact,
// plus the outer stabilators and the wheels. Cache both ends of each sweep
// so a roll or flare follows the airframe even at low translation speed.
const stations=[];
function station(x,y,z,r,loss=Infinity,wheel=false){
  stations.push({offset:new Vector3(x,y,z),r,loss,wheel,a:new Vector3(),b:new Vector3()});
}
for(let i=0;i<=11;i++)station(0,0,-7.6+13.85*i/11,.92);
for(const side of [-1,1]){
  for(let i=1;i<=5;i++)station(side*i*.9,0,-.46+.32*i,.7,
    i===5&&side===1?3:i>=4&&side===-1?4:side===1?6:7);
  station(side*1.2,0,5,.75);
  station(side*2.1,0,5.65,.67);
  station(side*2.8,0,6.05,.45);
  station(side*1.2,-1.59,1,.33,Infinity,true);
}
station(0,-1.63,-3.6,.29,Infinity,true);
station(0,1.22,4.78,.71,5);
station(0,2.3,5.35,.65,5);
station(0,3.24,5.91,.49,5);

const xAxis=new Vector3(1,0,0),start=new Vector3(),initial=new Quaternion(),final=new Quaternion();
let startGear=0;
export function beginSweep(f){
  start.copy(f.pos);
  initial.setFromAxisAngle(xAxis,f.aoa).premultiply(f.rot);
  startGear=f.gear;
}
export function sweepJet(f,targets=providers){
  let best=Infinity,hit=null,prepared=false;
  for(const provider of targets){
    // Only expand the detailed probes for categories near the flight path.
    // The fifth argument lets a provider collect candidates for this
    // sweep. The following station tests always finish synchronously.
    if(!(provider.query(start,f.pos,9,true,true,f)<=1))continue;
    if(!prepared){
      final.setFromAxisAngle(xAxis,f.aoa).premultiply(f.rot);
      for(const s of stations){
        s.a.copy(s.offset);s.b.copy(s.offset);
        if(s.wheel){s.a.y*=startGear;s.b.y*=f.gear}
        s.a.applyQuaternion(initial).add(start);
        s.b.applyQuaternion(final).add(f.pos);
      }
      prepared=true;
    }
    for(const s of stations){
      if(f.losses>=s.loss||s.wheel&&Math.max(startGear,f.gear)<.01)continue;
      // Street providers use the jet's gear state to distinguish a
      // rollable road from a gear-up impact on the same triangle.
      const t=provider.query(s.a,s.b,s.r,true,false,f);
      if(t>=0&&t<=1&&t<best){best=t;hit=provider}
      if(best===0)break;
    }
    if(best===0)break;
  }
  if(!hit)return false;
  f.pos.lerpVectors(start,f.pos,best);
  initial.slerp(final,best);
  f.rot.copy(initial).multiply(final.setFromAxisAngle(xAxis,-f.aoa));
  f.sync();
  f.surface=hit.surface;
  f.failure='Collision with '+(/^[aeiou]/i.test(hit.name)?'an ':'a ')+hit.name+'.';
  hit.impact?.(f);
  return true;
}
