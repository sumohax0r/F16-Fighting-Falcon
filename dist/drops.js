// Range exercise. A wing kit can trade fall speed for time
// and make a shallow bank. It has no motor, and cannot circle for a retry.
import {baseContact} from './vessels.js';
import {catalog,damageScale,weaponRail,weaponSide} from './payload.js';
import {Quaternion} from './three.module.js';
import {weaponResolved} from './ga-combat.js';
import {bombMiss,traceObstacle} from './impact-surface.js';
import {clamp,position} from './flight.js';

const {sin,cos,hypot,min,max,abs,atan2,exp,log,sqrt}=Math;
// Small stores shed horizontal speed sooner. Heavy stores retain more
// momentum and have less lift available for a guided glide.
const large=id=>id==='bombXL'||id==='bombNova';
const drag=id=>id==='bombLaser'?.019:id==='bombLaserHeavy'?.012:id==='bombLite'?.025:id==='bombHeavy'?.013:large(id)?.01:.016;
const sink=store=>store==='bombGlide'?6.7:store==='bombLite'?8.45:9.81;
const glide=id=>id==='bombLaser'?5.8:id==='bombLaserHeavy'?7.5:id==='bombGlide'?4.8:id==='bombLite'?6.1:id==='bombHeavy'?7.6:large(id)?8:7;
const forward=position(0,0,-1),before=position(),tangent=position();
const site=m=>m.sandbox?m.site:m.ships[m.index];
const hull=m=>!!m.ships;

// Unguided drops and their HUD pipper use the same path. Sample terrain
// along the arc, including ridges between the jet and the sea-level mark.
const mount=new Quaternion(),bank=position(1,0,0),rack=position(),initial=position();
const bombRail=kit=>kit?.inner?weaponRail(kit,false):'outer';
function pylon(f,side,rail,store){
  mount.setFromAxisAngle(bank,f.aoa||0).premultiply(f.rot);
  if(rail==='inner')rack.set(side*2.158,catalog[store]?.type==='missile'?-.416:-.581,.128);
  else if(rail==='tip')rack.set(side*4.901,.028,1.13);
  else if(store!=='rocketPod'&&catalog[store]?.type==='missile')rack.set(side*3.51,-.374,1.13);
  else rack.set(side*3.51,-.533,1.241);
  return rack.applyQuaternion(mount).add(f.pos);
}
function arc(p,v,t,out,drop,resistance){
  out.copy(p).addScaledVector(v,(1-exp(-resistance*t))/resistance);
  out.y=p.y+t*(v.y-.5*drop*t);
}
function intercept(p,v,ground,out,t0,t1,steps,drop,resistance){
  for(let i=1;i<=steps;i++){
    let t=t0+(t1-t0)*i/steps;
    arc(p,v,t,out,drop,resistance);
    if(out.y>max(0,ground(out.x,out.z)))continue;
    let lo=t-(t1-t0)/steps;
    for(let j=0;j<10;j++){
      const mid=(lo+t)*.5;
      arc(p,v,mid,out,drop,resistance);
      if(out.y>max(0,ground(out.x,out.z)))lo=mid;
      else t=mid;
    }
    arc(p,v,t,out,drop,resistance);
    out.y=max(0,ground(out.x,out.z));
    return t;
  }
  return -1;
}
// Trace short chords up to the terrain crossing. Refine only the chord
// containing a contact so the cue tracks a roof edge without tracing every
// simulation tick along a high-altitude release.
const chordStart=position(),chordEnd=position(),probe=position();
function predictObstacle(p,v,out,drop,resistance){
  const n=clamp(Math.ceil(out.time/.4),1,96),step=out.time/n;
  chordStart.copy(p);
  for(let i=0;i<n;i++){
    arc(p,v,(i+1)*step,chordEnd,drop,resistance);
    if(traceObstacle(chordStart,chordEnd,true)){
      for(let j=1;j<=8;j++){
        arc(p,v,(i+j/8)*step,probe,drop,resistance);
        const hit=traceObstacle(chordStart,probe,true);
        if(hit){
          const fraction=chordStart.distanceTo(hit)/max(1e-9,chordStart.distanceTo(probe));
          out.time=(i+(j-1+fraction)/8)*step;
          out.point.copy(hit);
          return;
        }
        chordStart.copy(probe);
      }
    }
    chordStart.copy(chordEnd);
  }
}
export function ballistic(f,ground,out={},rail=bombRail(f.loadout),obstacles=false){
  const side=f.loadout?.inner?weaponSide(f.loadout,rail):f.loadout?.bombs===1?-1:1;
  const p=pylon(f,side,rail),v=initial.copy(f.forward).multiplyScalar(f.speed);
  const store=f.loadout?.[rail],drop=sink(store),resistance=drag(store);
  const t=(v.y+sqrt(v.y*v.y+2*drop*max(0,p.y)))/drop+.01;
  const steps=clamp(Math.ceil(t*f.speed/24),12,320);
  out.point??=position();
  out.time=intercept(p,v,ground,out.point,0,t,steps,drop,resistance);
  if(obstacles&&out.time>0)predictObstacle(p,v,out,drop,resistance);
  out.range=hypot(out.point.x-f.pos.x,out.point.z-f.pos.z);
  return out;
}
export function freeStore(f,side,store,rail=bombRail(f.loadout)){
  store??=f.loadout?.[rail]??'bomb';
  const pos=pylon(f,side,rail,store).clone(),velocity=f.forward.clone().multiplyScalar(f.speed);
  return {pos,rot:mount.clone(),side,age:0,velocity,origin:pos.clone(),initial:velocity.clone(),store};
}
export function freeBomb(f,b,dt,ground){
  if(b.result||dt<=0)return b.result;
  const steps=max(1,Math.ceil(b.velocity.length()*dt/8));
  const drop=sink(b.store),resistance=drag(b.store);
  const hit=intercept(b.origin,b.initial,ground,b.pos,b.age,b.age+dt,steps,drop,resistance);
  b.age=hit<0?b.age+dt:hit;
  b.velocity.copy(b.initial).multiplyScalar(exp(-resistance*b.age));
  b.velocity.y=b.initial.y-drop*b.age;
  b.rot.setFromUnitVectors(forward,tangent.copy(b.velocity).normalize());
  if(hit>=0)b.result='miss';
  return b.result;
}

export function sail(ship,dt,time){
  // Integrate the coast over the actual frame interval, even on impact
  // replays recorded at a different frame rate.
  const coast=ship.disabled?clamp(1-(time-ship.hitTime-dt*.5)/5.5):1;
  const distance=dt*coast*(ship.speed??6);
  ship.pos.x+=sin(ship.hdg)*distance;
  ship.pos.z-=cos(ship.hdg)*distance;
  if(ship.aim)ship.aim.copy(ship.pos).setY(18);
}

// The release bar represents the playable part of the glide. A steady
// descent, a pull-up, or a faster approach visibly changes its timing.
function preview(f,m,origin,out,store){
  const vessel=site(m),target=m.target;
  const speed=hypot(f.forward.x,f.forward.z)*f.speed;
  const height=max(1,origin.y-target.y),rise=f.forward.y*f.speed;
  const drop=glide(store),resistance=drag(store);
  const free=rise/drop+sqrt((rise/drop)**2+height*2/drop);
  const duration=clamp(free+.14,2,33);
  const drift=hull(m)?vessel.speed??6:0;
  const dx=target.x-origin.x,dz=target.z-origin.z;
  const vx=sin(vessel.hdg)*drift,vz=-cos(vessel.hdg)*drift;
  const ahead=hypot(dx+vx*duration,dz+vz*duration);
  const reach=-log(max(.4,1-ahead*resistance/max(1,speed)))/resistance;
  const bearing=atan2(dx+vx*reach,-dz-vz*reach)-f.heading;
  const error=atan2(sin(bearing),cos(bearing));
  const margin=clamp(duration*.15,.45,1.6);
  const start=(1-exp(-resistance*(duration+margin)))/resistance;
  const end=(1-exp(-resistance*(duration-margin)))/resistance;
  out.seconds=ahead/max(1,speed)-(start+end)*.5;
  out.window=(start-end)*.5;
  out.steer=error/min(.106,.014*duration);
  out.time=clamp(reach,duration-margin,duration+margin);
  out.angle=error;
}

export function releaseCue(f,m,play,block='',dt=0){
  const d=m.drop??={};
  const rail=bombRail(m.loadout),store=m.loadout?.[rail];
  const origin=m.loadout?.inner?pylon(f,weaponSide(m.loadout,rail),rail):f.pos;
  preview(f,m,origin,d,store);
  const ready=m.ready;
  const early=d.seconds>d.window,late=d.seconds< -d.window;
  const course=abs(d.steer)<=1;
  const cue=block||(!course?(d.steer<0?'Turn left':'Turn right'):
    abs(f.bank)>.46?'Level wings':abs(f.forward.y)>.105?'Level flight':
    late?'Too late  ·  Circle back':early?'Release in '+(d.seconds-d.window).toFixed(1)+' s':'');
  d.aligned=!block&&course&&abs(f.bank)<=.46&&abs(f.forward.y)<=.105;
  m.ready=!cue;
  m.aim=d.aligned&&!late?clamp(1-(d.seconds-d.window)/5):0;
  m.code=m.ready?'DROP':!course?'TURN':late?'LATE':'HOLD';
  m.text=cue||'Release now  ·  '+max(0,d.seconds+d.window).toFixed(1)+' s';
  const lock=catalog[store]?.laser;
  if(lock){
    if(d.designation!==m.target||d.store!==store){d.designation=m.target;d.store=store;d.charge=0}
    d.charge=d.aligned&&!late?clamp(d.charge+dt/lock):0;
    if(d.aligned&&!late){
      m.ready=m.ready&&d.charge===1;
      m.aim=d.charge;
      m.code=m.ready?'LASE':'HOLD';
      m.text=d.charge<1?'Hold laser steady  ·  '+Math.floor(d.charge*100)+'%':'Laser locked  ·  '+m.text;
    }
  }
  if(!ready&&m.ready)play('locked');
}

export function separate(f,m,b){
  const d={};
  // Guidance belongs to the released bomb, even as the next rack cycles in.
  preview(f,m,b.pos,d,b.store);
  b.velocity=f.forward.clone().multiplyScalar(f.speed);
  b.time=d.time;
  b.bearing=f.heading;
  b.turn=clamp(d.angle*2.09,-.032*b.time,.032*b.time);
  b.pull=clamp(2*(b.pos.y-m.target.y+b.velocity.y*b.time)/(b.time*b.time),b.store==='bombGlide'?3:4.5,9.81);
  b.last=m.target.clone();b.lost=0;
  m.drop=null;m.aim=0;
}

// Sweep from the last position to this one in the moving target's frame.
// The ship has a long narrow deckhouse and the radio post a small turret.
const a=position(),b=position();
function contact(p,oldTarget,q,target,vessel,ship){
  const s=sin(vessel.hdg),c=cos(vessel.hdg);
  function local(v,from,to){
    const x=from.x-to.x,z=from.z-to.z;
    return v.set((x*c+z*s)/(ship?16:13),(from.y-to.y)/12,(x*s-z*c)/(ship?48:13));
  }
  local(a,p,oldTarget);
  local(b,q,target).sub(a);
  const fraction=clamp(-a.dot(b)/max(1e-10,b.lengthSq()));
  return a.addScaledVector(b,fraction).lengthSq()<=1?fraction:-1;
}

export function laserCue(m,shot){
  if(!catalog[shot.store]?.laser)return;
  m.code=shot.blind?'LOST':shot.lost>.12?'TURN':'LASE';
  m.text=shot.blind?'Laser lost  ·  Falling unguided':shot.lost>.12?'Restore laser  ·  Turn toward target':
    'Hold laser on target  ·  '+max(0,shot.time-shot.age).toFixed(1)+' s';
}

export function flyBomb(f,m,dt,ground){
  const shot=m.bomb,p=shot.pos,v=shot.velocity,target=m.target;
  if(shot.result||dt<=0)return shot.result;
  // Let the pilot recover a brief break. On the terminal portion the
  // aircraft can pass overhead without losing its own designation.
  const dx=target.x-f.pos.x,dz=target.z-f.pos.z;
  const close=shot.age>shot.time-2||hypot(dx,dz)<400;
  const aligned=dx*sin(f.heading)-dz*cos(f.heading)>hypot(dx,dz)*.8;
  const laser=catalog[shot.store]?.laser;
  let tracking=close||(aligned&&(m.sandbox||f.agl>90&&f.agl<810));
  if(laser&&!shot.blind){
    tracking=close||aligned&&abs(f.bank)<.72;
    for(let i=1;tracking&&i<24;i++){
      tangent.lerpVectors(f.pos,target,i/24);
      if(ground(tangent.x,tangent.z)>tangent.y)tracking=false;
    }
  }
  shot.lost=clamp(shot.lost+dt*(tracking?-.9:1),0,2);
  if(shot.lost>=(laser?1:2))shot.blind=true;
  const resistance=drag(shot.store);
  const speed=hypot(v.x,v.z),endSpeed=speed*exp(-resistance*dt);
  let turn=shot.blind?0:shot.turn*dt/shot.time;
  let drop=shot.blind?9.81:shot.pull;
  if(laser&&!shot.blind){
    // The spot follows a moving contact. Recalculate the remaining bend
    // from its motion, with limited authority and no instant course change.
    const left=max(.2,shot.time-shot.age);
    const x=target.x-p.x+(target.x-shot.last.x)*left/dt;
    const z=target.z-p.z+(target.z-shot.last.z)*left/dt;
    const delta=atan2(x,-z)-shot.bearing;
    turn=tracking?dt*clamp(2*atan2(sin(delta),cos(delta))/left,-.079,.079):0;
    if(tracking)shot.pull=clamp(2*(p.y-target.y+v.y*left)/(left*left),3.3,11);
    drop=shot.pull;
  }
  const travel=(speed-endSpeed)/resistance;
  before.copy(p);
  p.x+=travel*sin(shot.bearing+turn*.5);
  p.z-=travel*cos(shot.bearing+turn*.5);
  p.y+=dt*(v.y-.5*drop*dt);
  shot.bearing+=turn;
  v.set(endSpeed*sin(shot.bearing),v.y-drop*dt,-endSpeed*cos(shot.bearing));
  shot.age+=dt;
  shot.rot.setFromUnitVectors(forward,tangent.copy(v).normalize());
  const vessel=site(m);
  const fraction=vessel.base?baseContact(vessel,before,p):contact(before,shot.last,p,target,vessel,hull(m));
  const hit=fraction<=1?fraction:-1;
  shot.last.copy(target);
  const limit=hit<0?1:hit;
  // Catch a ridge even if the ends of this frame straddle its crest.
  const steps=max(1,Math.ceil(travel/10));
  for(let i=1;i<=steps;i++){
    tangent.lerpVectors(before,p,limit*i/steps);
    const floor=max(0,ground(tangent.x,tangent.z));
    if(tangent.y<=floor){
      p.copy(tangent);p.y=floor;shot.result='miss';break;
    }
  }
  if(!shot.result&&hit>=0){
    p.lerp(before,1-hit);shot.result='hit';
  }
  // Sweep only as far as the first candidate contact. A designated hangar
  // also belongs to the physical airfield layer, so ties stay on target.
  const wall=m.sandbox&&traceObstacle(before,p);
  if(wall&&(shot.result!=='hit'||wall.distanceToSquared(p)>1e-8)){
    p.copy(wall);shot.object=wall.kind;shot.result='miss';
  }
  // A near miss that destroys the selected hangar in the pressure pass
  // should also complete the designation. Deck hits require actual contact.
  if(shot.result==='miss'&&vessel.base==='blue'&&baseContact(vessel,p,p,35*damageScale(shot.store))<=1)
    shot.result='hit';
  if(shot.result==='miss')bombMiss(m,shot,f.time,ground);
  if(shot.result)weaponResolved(m,shot,shot.result==='hit',
    shot.result==='hit'?(hull(m)||vessel.base==='red'?'ship':vessel.base?'hangar':'radar'):shot.object||(m.burstWater?'water':'terrain'));
  return shot.result;
}
