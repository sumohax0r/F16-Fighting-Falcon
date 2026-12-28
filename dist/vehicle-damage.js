// Moving targets use the same instance transforms as the road and rail
// renderers. Keep a separate pose only when the body leaves its route.
import * as T from './three.module.js';
import {onStrike} from './worldDamage.js';
import {registerSolids,boxHit} from './solids.js';

let unregister,detachTraffic;
const {min}=Math;
const V=(...p)=>new T.Vector3(...p);

export function vehicleDamage(scene,batch,material){
  const fleet=[],wrecks=[],bounds=new T.Box3();
  let debris,clock=0;
  const inverse=new T.Matrix4(),ray=new T.Ray(),end=V(),point=V();
  const area=new T.Box3(),origin=V(),spin=new T.Matrix4(),matrix=new T.Matrix4();
  const tilt=new T.Matrix4();
  function body(kind,w,h,d,surface){
    const box=new T.Box3(V(-w/2,0,-d/2),V(w/2,h,d/2));
    const v={kind,box,matrix:new T.Matrix4(),ready:false,hit:Infinity,surface};
    fleet.push(v);
    return v;
  }
  function nearby(v){
    return v.ready&&clock<v.hit&&area.containsPoint(origin.setFromMatrixPosition(v.matrix));
  }
  // Road traffic can bank, bridge trucks scale their chassis and wrecks
  // spin in a scaled local frame. Project world padding onto each box axis.
  function sweep(a,b,r){
    area.set(a,a).expandByPoint(b).expandByScalar(10+r);
    if(!bounds.intersectsBox(area))return Infinity;
    let first=Infinity;
    function check(pose,w,y,h,d){
      const e=inverse.copy(pose).invert().elements;
      ray.origin.copy(a).applyMatrix4(inverse);
      end.copy(b).applyMatrix4(inverse);
      const pad=r*Math.hypot(e[1],e[5],e[9]);
      w+=r*Math.hypot(e[0],e[4],e[8]);
      d+=r*Math.hypot(e[2],e[6],e[10]);
      first=min(first,boxHit(ray.origin,end,0,-w,y-pad,-d,w,h+pad,d));
    }
    for(const v of fleet)if(nearby(v)){
      const {x,y,z}=v.box.max;
      check(v.matrix,x,0,y,z);
    }
    for(const wreck of wrecks)if(wreck.active&&area.containsPoint(origin.setFromMatrixPosition(wreck.matrix)))
      check(wreck.matrix,1.36,-.09,.61,.97);
    return first;
  }
  function trace(a,b){
    // The longest half-length is a freight wagon, including its couplers.
    area.set(a,a).expandByPoint(b).expandByScalar(9);
    let distance=a.distanceToSquared(b),hit=null;
    for(const v of fleet){
      if(!nearby(v))continue;
      inverse.copy(v.matrix).invert();
      ray.origin.copy(a).applyMatrix4(inverse);
      end.copy(b).applyMatrix4(inverse);
      ray.direction.subVectors(end,ray.origin).normalize();
      if(v.box.containsPoint(ray.origin))point.copy(ray.origin);
      else if(!ray.intersectBox(v.box,point))continue;
      point.applyMatrix4(v.matrix);
      const d=point.distanceToSquared(a);
      if(d>distance+1e-8)continue;
      distance=d;hit=point.clone();hit.kind=v.kind;
    }
    return hit;
  }
  function strike(p,radius,time=clock,store,report){
    if(radius<0||!Number.isFinite(p.x+p.y+p.z+radius+time))return 0;
    area.set(p,p).expandByScalar(radius+9);
    let count=0;
    for(const v of fleet){
      if(!nearby(v)||Number.isFinite(v.hit))continue;
      point.copy(p).applyMatrix4(inverse.copy(v.matrix).invert());
      const side=point.x>0?-1:1;
      point.clamp(v.box.min,v.box.max).applyMatrix4(v.matrix);
      if(point.distanceToSquared(p)>radius*radius+1e-6)continue;
      v.hit=time;v.ready=false;
      report?.(v.kind);
      // The wreck is measured in half-widths and half-lengths.
      wrecks.push({v,matrix:new T.Matrix4(),pose:v.matrix.clone().scale(v.box.max),side});
      count++;
    }
    return count;
  }
  function reset(){
    for(const {v} of wrecks)v.hit=Infinity;
    wrecks.length=0;
    if(debris)debris.visible=false;
  }
  function update(camera,time){
    clock=time;
    bounds.makeEmpty();
    for(const v of fleet)if(v.ready)bounds.expandByPoint(origin.setFromMatrixPosition(v.matrix));
    if(!wrecks.length)return;
    if(!debris){
      debris=new T.InstancedMesh(wreckage(batch),material,fleet.length);
      debris.name='Burnt vehicles';debris.frustumCulled=false;
      debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(debris);
    }
    debris.count=0;
    for(const wreck of wrecks){
      const {v,pose,side}=wreck;
      wreck.active=false;
      const age=time-v.hit;
      if(age<0)continue;
      origin.setFromMatrixPosition(pose);
      const floor=v.surface?v.surface(origin,time):origin.y;
      if(floor===null)continue;
      const rail=v.kind==='train',t=min(1,age/(rail?1.05:.76)),arc=t*(1-t);
      spin.makeRotationY(side*t*(rail?.052:.28));
      // Lift the struck side, then rock back before settling. Use the
      // same local rotation for rendering, replay and collision.
      spin.multiply(tilt.makeRotationZ(-side*arc*(rail?.27:1.45)*(1-1.4*t)));
      matrix.multiplyMatrices(pose,spin);
      matrix.elements[13]=floor+(rail?1.9:4.8)*arc;
      wreck.matrix.copy(matrix);wreck.active=true;
      bounds.expandByPoint(origin.setFromMatrixPosition(matrix));
      if(origin.distanceToSquared(camera.position)>3300**2)continue;
      debris.setMatrixAt(debris.count++,matrix);
    }
    debris.visible=debris.count>0;
    if(debris.visible)debris.instanceMatrix.needsUpdate=true;
  }
  detachTraffic?.();
  detachTraffic=registerSolids('vehicle',sweep);
  unregister?.();
  unregister=onStrike({trace,strike,reset});
  return {body,update};
}

// An open shell and a folded roof, all in the same instanced draw.
function wreckage(batch){
  const g=batch(),P=(...p)=>p;
  g.solid(P,0,.06,0,1.8,.16,1.9,0x211f1d,0,0x171616);
  const crush=(x,y,z)=>[x+.36*(y-.22),y-(y-.22)*(.31*x+.18*z),z+.16*(y-.22)];
  g.solid(crush,0,.45,.07,1.48,.045,.88,0x352d27,0,0x51453d);
  g.solid(crush,0,.22,.49,1.54,.14,.08,0x2c2724,0,0x65554b);
  // Exposed block, cylinder banks and a radiator tipped into the nose.
  g.solid(P,0,.21,-.68,.83,.11,.37,0x302e2b);
  g.solid((x,y,z)=>[x,y,z+.48*(y-.22)],0,.21,-.92,1.37,.13,.065,0x3c3935,0,0x786957);
  for(const s of [-1,1]){
    g.solid(P,s*.23,.31,-.68,.26,.055,.32,0x47423e,0,0x685f54);
    g.solid(P,0,.03,s*.64,2.1,.13,.12,0x151616);
    g.solid(crush,s*.81,.21,.05,.13,.105,1.35,0x403631,0,0x66534a);
    // The peeled fender still meets its sill at the inboard edge.
    g.solid((x,y,z)=>[x,y-.45*(s*x-.86),z+s*.25*(s*x-.86)],
      s*1.1,.25,s*.38,.48,.04,.26,0x332d29,0,0x58473c);
    for(const end of [-1,1]){
      g.solid(crush,s*.705,.21,.07+end*.38,.096,.25,.075,0x292523,0,0x746254);
      g.solid(P,s*.97,0,end*.64,.22,.23,.19,0x181716);
      g.solid(P,s*1.09,.055,end*.64,.055,.12,.095,0x534e48,0,0x776958);
    }
  }
  return g.geometry();
}
