// Atlas support flights. Patrols use a shared match clock online and a
// new set of tracks on every solo launch. Local +Z points aft.
import {Euler,Quaternion} from './three.module.js';
import {position,clamp,damp,FT,KTS,atmosphereAt,headingText} from './flight.js';
import {capacity} from './payload.js';
import {waypoint,setWaypoint,clearWaypoint} from './navigation.js';
import {tankerCollision} from './atlas-contact.js';

const {sin,cos,abs,min,max,round,PI}=Math;
const axis=new Euler(0,0,0,'YXZ'),attitude=new Quaternion(),inverse=new Quaternion();
const port=position(),slot=position(),delta=position(),point=position(),next=position();
const X=position(1,0,0),Y=position(0,1,0);
const trail=32.9;
const rest=position(0,-1.05,29),ready=position(0,-9,32);
const stations=[[0,0],[-23300,15200],[25400,16800],[26700,-22200],[-17700,-24500],[0,27100]];
const ease=x=>(x=clamp(x),x*x*(3-2*x));
const angle=x=>Math.atan2(sin(x),cos(x));
function randomStream(key){
  let n=0;
  for(const c of String(key))n=(Math.imul(n,31)+c.charCodeAt(0))>>>0;
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}

// Straight legs alternating with banked turns. Integrating arc length
// rather than angle keeps the indicated speed steady through each bend.
function track(t,time,out,pose=false){
  const {radius:r,leg:l,azimuth:h}=t,arc=PI*r,half=l+arc;
  let s=(t.start+time*t.speed)%(2*half);
  const reverse=s>=half;
  if(reverse)s-=half;
  const sign=reverse?-1:1,turn=max(0,(s-l)/r);
  const x=-sign*r*cos(turn),z=sign*(s<l?l/2-s:-l/2-r*sin(turn));
  out.set(t.cx+x*cos(h)-z*sin(h),t.alt,t.cz+x*sin(h)+z*cos(h));
  const heading=h+turn+(reverse?PI:0);
  if(pose){
    // Blend roll symmetrically across the joins, including the wrap.
    const edge=s<l?-min(s,l-s):min(s-l,half-s);
    t.bank=t.turnBank*ease(.5+edge/(t.speed*4));
    t.heading=heading;
    t.forward.set(sin(heading),0,-cos(heading));
    t.rot.setFromEuler(axis.set(0,-heading,-t.bank,'YXZ'));
    t.time=time;
  }
  return heading;
}

export function startTankers(m,{seed=Math.random(),time=0,practice=false}={}){
  if(m.id)return;
  const random=randomStream(seed);
  m.tankers=stations.map(([x,z],id)=>{
    const radius=8200+random()*3100,leg=19000+random()*6500;
    const t={id,name:'Atlas '+(id+1),radius,leg,azimuth:random()*PI*2,
      start:random()*2*(leg+PI*radius),cx:x+(random()-.5)*5000,cz:z+(random()-.5)*5000,
      alt:7000+id*660+random()*180,speed:218+random()*18,
      pos:position(),forward:position(),rot:new Quaternion(),nozzle:rest.clone(),boom:0,connected:false};
    if(practice&&id===0)Object.assign(t,{alt:7620,speed:224,cx:radius,cz:0,azimuth:0,start:leg/2-8500});
    t.turnBank=Math.atan(t.speed*t.speed/(9.81*radius));
    t.ias=t.speed*KTS*Math.sqrt(atmosphereAt(t.alt).density);
    track(t,time,t.pos,true);
    return t;
  });
  m.tankerTime=time;m.refueling=null;
}

export function bestTanker(f,m){
  let best,score=Infinity;
  for(const t of m.tankers){
    const range=f.pos.distanceTo(t.pos);
    track(t,t.time+min(65,range/max(f.speed,330)),next);
    const separation=next.distanceTo(f.pos);
    const cost=.42*range+.58*separation+max(0,t.pos.y-f.pos.y)*.45;
    if(cost<score){best=t;score=cost}
  }
  return best;
}

function guide(f,r){
  const t=r.target;
  r.distance=f.pos.distanceTo(t.pos);
  slot.set(0,-9.75,trail).applyQuaternion(t.rot).add(t.pos);
  delta.subVectors(slot,f.pos);
  r.dx=delta.x*cos(t.heading)+delta.z*sin(t.heading);
  r.dy=delta.y;
  r.dz=delta.dot(t.forward);
  r.delta=f.speed-t.speed;
  if(r.distance<=300||!t.radius){r.mark.copy(slot);return}
  // Aim for the trail of the *moving* tanker. Fade into the actual
  // receiver slot without making a waypoint jump on the final approach.
  const w=ease((r.distance-300)/1600);
  const lead=min(72,r.distance/max(320,f.speed));
  const heading=track(t,t.time+lead,point);
  const behind=380+min(900,r.distance*.061);
  point.x-=sin(heading)*behind;point.z+=cos(heading)*behind;point.y-=10;
  r.mark.copy(slot).lerp(point,w);
}

export function releaseTanker(f,m){
  const r=m.refueling;
  if(!r?.target)return;
  if(r.mark===waypoint(f)){
    const p=r.previous;
    if(p)setWaypoint(f,p.x,p.z,p.y);
    else clearWaypoint(f);
  }
  r.target.connected=false;
  m.refueling=null;
  m.tankerCooldown=f.time+10;
}
export function requestTanker(f,m,t){
  if(m.refueling?.target===t&&m.refueling.mark===waypoint(f))return;
  releaseTanker(f,m);
  const previous=waypoint(f);
  setWaypoint(f,t.pos.x,t.pos.z,t.pos.y);
  const r=m.refueling={target:t,previous,mark:waypoint(f),phase:'intercept',delivered:0,
    command:'Approach from behind',stable:0,assist:false,hold:0,wait:0};
  guide(f,r);
}

function instruction(f,r){
  const t=r.target;
  if(r.phase==='complete')return 'Tanks full · Clear to depart';
  if(t.connected)return 'Fuel flowing · Hold formation';
  if(f.gearTarget||f.gear>.1)return 'Raise landing gear';
  if(r.assist)return t.boom>0?'Boom lowering · Hold steady':'Joining · Hold steady';
  if(r.distance>1500&&abs(r.dy)>300)return (r.dy>0?'Climb ':'Descend ')+round(abs(r.dy)*FT).toLocaleString('en-US')+' ft';
  if(r.dz< -5||abs(angle(f.heading-t.heading))>.37)return 'Join from behind · HDG '+headingText(t.heading);
  const diff=round(abs(f.ias-t.ias));
  if(r.distance<1200&&r.delta>12)return 'Slow down · −'+diff+' kt';
  if(r.delta< -12)return 'Speed up · +'+diff+' kt';
  if(abs(r.dy)>36)return (r.dy>0?'Climb ':'Descend ')+round(abs(r.dy)*FT)+' ft';
  if(abs(r.dx)>42)return 'Move '+(r.dx>0?'right':'left')+' · '+round(abs(r.dx))+' m';
  if(r.dz>235)return 'Close in · '+round(r.dz)+' m';
  if(f.burner>.1)return 'Release afterburner';
  if(abs(angle(f.bank-t.bank))>.62)return 'Match tanker bank';
  if(abs(f.elevation)>.16)return 'Level out';
  if(r.wait>0)return 'Breakaway · Reset formation';
  return 'Match heading · Hold steady';
}

// Once the pilot has joined from behind at the correct speed, trim out
// the last few metres. All corrections have a time constant. No snaps,
// frozen coordinates or fuel transfer before the hardware actually mates.
function formation(f,r,dt){
  const t=r.target;
  // In a bank the receiver follows a point aft of the tanker. Its
  // tangent differs from the tanker heading even at zero position error.
  const tangent=trail*9.81*Math.tan(t.bank)/(t.speed*t.speed);
  const aim=t.heading-tangent+clamp(.64*r.dx/t.speed,-.125,.125);
  attitude.setFromEuler(axis.set(clamp(.64*r.dy/t.speed,-.105,.105),-aim,-t.bank,'YXZ'));
  f.rot.slerp(attitude,1-Math.exp(-dt*4.6));
  const closure=clamp(r.dz*.71,-5,22);
  f.speed=damp(f.speed,t.speed+closure,2.65,dt);
  // Match dry cruise thrust as the tanks fill to avoid an abrupt
  // acceleration or deceleration after release.
  const drag=1.44+.000176*t.speed*t.speed*f.density+f.storeDrag*(t.ias/420)**2;
  const trim=clamp((drag/(.456+.544*f.density)-.96)/16.9)**(1/1.48);
  f.lever=damp(f.lever,trim,2,dt);
  f.sync();
}

// Model-space location of the dorsal receptacle in airframe.js. Include
// the same angle of attack and yaw used to place the rendered jet.
function socket(f,t){
  port.set(0,.728,-.886).applyAxisAngle(Y,-.03*f.yaw).applyAxisAngle(X,f.aoa)
    .applyQuaternion(f.rot).add(f.pos).sub(t.pos).applyQuaternion(inverse.copy(t.rot).invert());
  return port;
}
function retract(t,dt){
  t.connected=false;
  t.boom=max(0,t.boom-dt*.83);
  t.nozzle.lerpVectors(rest,ready,ease(t.boom));
}
export function serviceStep(f,m,dt,u,play,toast,net=null,watch=false){
  const fleet=m.tankers;
  if(!fleet)return;
  let time=f.time+(f.crashed?f.crashTime||0:0),available=true;
  if(net){
    const snap=net.frame;
    available=!!snap&&!snap.won&&!net.room.paused&&!net.reconnecting&&!!snap.actors?.some(a=>a.id===net.id&&a.alive);
    const error=(snap?.time??m.tankerTime)-m.tankerTime;
    const reset=abs(error)>.7||m.tankerRecovery!=null&&net.recovery!==m.tankerRecovery;
    m.tankerRecovery=net.recovery;
    time=reset&&snap?snap.time:m.tankerTime+(!snap||net.room.paused||net.reconnecting||snap?.won?0:dt*(1+clamp(error*.9,-.18,.18)));
    if(reset){releaseTanker(f,m);available=false}
  }
  m.tankerTime=time;
  for(const t of fleet){
    track(t,time,t.pos,true);
    if(available&&!f.crashed&&!f.grounded&&tankerCollision(f,t,dt)){
      f.surface='air';f.failure='Collision with '+t.name;f.crashed=true;play('impact');
    }
    if(!m.refueling&&available&&!f.crashed&&!f.grounded&&f.fuel<.97*f.fuelCapacity&&
       !(f.time<m.tankerCooldown)&&!waypoint(f)&&f.pos.distanceToSquared(t.pos)<500**2&&
       t.forward.dot(f.forward)>.9&&delta.subVectors(t.pos,f.pos).dot(t.forward)>25)requestTanker(f,m,t);
    if(t!==m.refueling?.target&&(t.boom||t.connected))retract(t,dt);
  }
  const r=m.refueling;
  if(!r)return;
  const t=r.target;
  if(r.mark!==waypoint(f)||!available||f.crashed||m.rescue||m.done||f.failure){
    releaseTanker(f,m);retract(t,dt);return;
  }
  guide(f,r);
  r.wait=max(0,r.wait-dt);
  const override=watch||r.powerChange||u.brake||u.burner||u.throttle||abs(u.pitch)>.28||abs(u.roll)>.28||abs(u.yaw)>.28||m.action||u.level;
  r.powerChange=false;
  const healthy=!f.grounded&&!f.dry&&!f.flameout&&f.engine>.75&&f.losses<4&&!f.gearTarget&&f.gear<.1;
  const aligned=abs(angle(f.heading-t.heading))<.28&&abs(f.elevation)<.16&&abs(angle(f.bank-t.bank))<.62;
  const inside=abs(r.dx)<=42&&abs(r.dy)<=36&&r.dz>=-4&&r.dz<=235;
  if(r.phase==='complete'){
    retract(t,dt);
    r.hold-=dt;
    if(r.hold<=0||override||!healthy){releaseTanker(f,m);return}
    formation(f,r,dt);return;
  }
  if(r.assist&&(override||!healthy||r.distance>350||abs(r.dx)>58||abs(r.dy)>48||r.dz< -6||abs(r.delta)>38||!aligned)){
    r.assist=false;r.stable=0;r.wait=2.5;
    toast('Atlas · Breakaway',2);
    play('tankerOff');
  }
  if(!r.assist){
    const matched=inside&&aligned&&healthy&&!override&&abs(r.delta)<=12&&f.burner<.1&&r.wait===0;
    r.stable=matched?r.stable+dt:0;
    r.assist=r.stable>=.45;
    r.phase=r.distance>1600?'intercept':inside?'match':'approach';
    if(r.assist)toast('Formation assist · Steer or change power to disconnect',3);
  }
  if(r.assist){
    formation(f,r,dt);
    const close=abs(r.dx)<1.45&&abs(r.dy)<1.2&&abs(r.dz)<1.9&&abs(r.delta)<2;
    if(close){
      r.phase='deploying';
      t.boom=min(1,t.boom+dt*.64);
      t.nozzle.lerpVectors(rest,socket(f,t),ease(t.boom));
      if(t.boom===1){
        if(!t.connected)play('tankerOn');
        t.connected=true;r.phase='connected';
        const limit=capacity(f.loadout,f.losses);
        const transfer=clamp(limit-f.fuel,0,dt*205);
        f.fuel+=transfer;r.delivered+=transfer;
        if(f.fuel>=limit-.001){
          f.fuel=limit;t.connected=false;r.phase='complete';r.hold=2.25;
          play('tankerOff');toast(t.name+' · Tanks full · '+round(r.delivered)+' kg transferred',3.8);
        }
      }
    }else{
      r.phase='joining';
      if(t.connected)toast('Contact lost · Stabilize',1.5);
      retract(t,dt);
    }
  }else retract(t,dt);
  if((r.refresh??0)<=f.time||r.lastPhase!==r.phase){
    r.command=instruction(f,r);r.refresh=f.time+.14;r.lastPhase=r.phase;
  }
}
