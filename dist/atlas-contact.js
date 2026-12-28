// Atlas in its own airframe axes. The refuelling boom is deliberately
// excluded: its tip is meant to touch the receiving aircraft.
import {Quaternion,Vector3} from './three.module.js';
import {wingRows} from './wing.js';

// Build the shell once as intersections of planes, n·p <= d. Normalized
// planes allow each jet probe to expand the shell by its own radius.
const parts=[];
function shell(){
  const planes=[];
  parts.push(planes);
  return (x,y,z,d)=>{
    const length=Math.hypot(x,y,z);
    planes.push(x/length,y/length,z/length,d/length);
  };
}

// Two elliptical sections, with a rising centreline towards the tail.
function tube(x,[z0,y0,w0,h0],[z1,y1,w1,h1]){
  const plane=shell();
  plane(0,0,-1,-z0);plane(0,0,1,z1);
  for(let i=0;i<16;i++){
    const a=Math.cos(i*Math.PI/8),b=Math.sin(i*Math.PI/8);
    const start=y0*b+Math.hypot(w0*a,h0*b);
    const end=y1*b+Math.hypot(w1*a,h1*b);
    const slope=(end-start)/(z1-z0);
    plane(a,b,-slope,x*a+start-z0*slope);
  }
}
const body=[[-21,-.35,.03,.03],[-20.64,-.4,.71,.55],[-20,-.42,1.1,.83],
  [-19,-.38,1.42,1.10],[-17.6,-.16,1.73,1.57],[-16,-.03,1.9,1.89],
  [-14,0,1.97,2],[-6,0,2,2],[6,0,2,2],[9,.105,1.91,1.9],
  [11,.3,1.79,1.68],[17,1.05,1.14,.95],[19,1.2,.83,.72],
  [21,1.35,.45,.39],[22,1.4,.18,.18]];
for(let i=1;i<body.length;i++)tube(0,body[i-1],body[i]);

// Span, leading edge, trailing edge, centreline and half thickness.
// The fin uses the same tapered prism with span along +Y.
function panel(side,[u,z0,z1,y,r],[v,z2,z3,h,s]){
  const cut=shell();
  const plane=(a,b,c,d)=>side?cut(a*side,b,c,d):cut(b,a,c,d);
  plane(-1,0,0,-u);plane(1,0,0,v);
  function edge(a,b,vertical,axial){
    const slope=(b-a)/(v-u);
    plane(-slope,vertical,axial,a-u*slope);
  }
  edge(-z0,-z2,0,-1);edge(z1,z3,0,1);
  edge(y+r,h+s,1,0);edge(r-y,s-h,-1,0);
}
for(const side of [-1,1]){
  panel(side,[1.3,-5.09,4.13,-.91,.64],[6.7,-1.25,6.27,-.4,.44]);
  panel(side,[6.7,-1.25,6.27,-.4,.44],[12.5,2.94,8.12,.15,.30]);
  panel(side,[12.5,2.94,8.12,.15,.30],[21.5,9.4,11.1,1,.085]);
  panel(side,[.64,14.4,19,1.5,.30],[7.6,19.2,21.3,2,.09]);
  for(const [x,y,z,deck] of [[6.7,-2.6,-1.9,-.4],[12.5,-2,2.3,.15]]){
    panel(0,[y+.777,z-1.12,z+2.05,side*x,.18],[deck,z+.896,z+3.21,side*x,.18]);
    tube(side*x,[z-2.5,y,1.07,1.07],[z+.88,y,1.02,1.02]);
    tube(side*x,[z+.88,y,.74,.74],[z+1.9,y,.6,.6]);
    tube(side*x,[z+1.9,y,.29,.29],[z+2.43,y,.01,.01]);
  }
}
panel(0,[1.35,9.65,20.8,0,.47],[2.45,13,21,0,.37]);
panel(0,[2.45,13,21,0,.37],[8.05,18,21.65,0,.12]);

// Clip a swept sphere against a convex piece. The interval is shared by
// all planes, so a diagonal pass outside a swept wing remains a miss.
function entry(planes,p,d,r){
  let lo=0,hi=1;
  for(let i=0;i<planes.length;i+=4){
    const a=planes[i],b=planes[i+1],c=planes[i+2];
    const gap=planes[i+3]+r-a*p.x-b*p.y-c*p.z;
    const travel=a*d.x+b*d.y+c*d.z;
    if(gap<0){
      if(travel>=0)return Infinity;
      lo=Math.max(lo,gap/travel);
    }else if(travel>0)hi=Math.min(hi,gap/travel);
    if(lo>hi)return Infinity;
  }
  return lo;
}

const probes=[];
function probe(x,y,z,r,loss=Infinity,wheel=false){
  probes.push({offset:new Vector3(x,y,z),r,loss,wheel});
}
probe(0,-.275,-8.28,.075);
probe(0,-.19,-7.2,.24);
probe(0,-.11,-6.55,.35);
for(let i=0;i<=14;i++){
  const z=-5.9+i*.86;
  probe(0,-.04,z,z<-4?.51:z<-2?.66:z<4?.85:.67);
}
probe(0,.69,-3.9,.48);
probe(0,.62,-3,.45);
probe(0,-1.63,-3.6,.29,Infinity,true);
for(const side of [-1,1]){
  for(const [x,lead,trail,y] of wingRows){
    const loss=side>0?(x>=4.44?3:6):(x>=2.82?4:7);
    const r=x>4?.29:.42;
    for(let j=0;j<3;j++)probe(side*x,y,lead+r+(trail-lead-2*r)*j/2,r,loss);
  }
  probe(side*1.2,-1.59,1,.33,Infinity,true);
  probe(side*1.2,-.05,5,.58);
  probe(side*2.1,-.17,5.65,.5);
  probe(side*2.7,-.26,6.05,.35);
}
probe(0,1.22,4.78,.71,5);
probe(0,2.3,5.35,.65,5);
probe(0,3.1,6.25,.42,5);

const inverse=new Quaternion(),orientation=new Quaternion(),pitch=new Quaternion();
const xAxis=new Vector3(1,0,0),start=new Vector3(),delta=new Vector3(),point=new Vector3();
// Broad phase in the tanker frame, including the short swept interval.
function near(p,d,r){
  return Math.min(p.z,p.z+d.z)<=22+r&&Math.max(p.z,p.z+d.z)>=-21-r&&
    Math.min(p.y,p.y+d.y)<=8.05+r&&Math.max(p.y,p.y+d.y)>=-3.67-r&&
    Math.min(p.x,p.x+d.x)<=21.5+r&&Math.max(p.x,p.x+d.x)>=-21.5-r;
}
export function tankerHit(t,a,b,r=0){
  inverse.copy(t.rot).invert();
  start.subVectors(a,t.pos).applyQuaternion(inverse);
  delta.subVectors(b,a).applyQuaternion(inverse);
  if(!near(start,delta,r))return Infinity;
  let hit=Infinity;
  for(const part of parts)hit=Math.min(hit,entry(part,start,delta,r));
  return hit;
}

// Both inputs are end-of-step poses. Backtrack their relative velocity
// over this physics tick, using the jet's attitude including angle of attack.
export function tankerCollision(f,t,dt=0){
  const travel=f.speed*dt,drift=t.speed*dt;
  if(f.pos.distanceToSquared(t.pos)>(34+travel+drift)**2)return false;
  inverse.copy(t.rot).invert();
  delta.copy(f.forward).multiplyScalar(travel).addScaledVector(t.forward,-drift).applyQuaternion(inverse);
  start.subVectors(f.pos,t.pos).applyQuaternion(inverse).sub(delta);
  if(!near(start,delta,8.5))return false;
  orientation.multiplyQuaternions(inverse,f.rot).multiply(pitch.setFromAxisAngle(xAxis,f.aoa||0));
  for(const s of probes){
    if(f.losses>=s.loss||s.wheel&&!f.gear)continue;
    point.copy(s.offset);
    if(s.wheel)point.y*=f.gear;
    point.applyQuaternion(orientation).add(start);
    if(!near(point,delta,s.r))continue;
    for(const part of parts)if(entry(part,point,delta,s.r)<=1)return true;
  }
  return false;
}
