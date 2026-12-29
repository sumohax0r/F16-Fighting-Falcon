import {position,clamp,damp} from './flight.js';
import {carrier,onDeck} from './airfields.js';
import {carrierFixtures} from './carrier-solids.js';
import {riverWater} from './terrain.js';
import {traceScenery} from './ruins.js';
import {traceWorld} from './worldDamage.js';
import {ignitionSeconds,burnoutSeconds,seatSeconds,inflationSeconds,cutHoldSeconds,
  lowExitHeight,fallScale,trimSink,brakedSink,descentScale} from './rescue-limits.js';
export {cutHoldSeconds,descentTime} from './rescue-limits.js';
export const ejectHoldSeconds=1.25;

const {min,max,abs,hypot,sin,cos}=Math;
const from=position(),to=position(),last=position();
const glide=12.4;
// Integrate the thrust curve over each step, including ignition and
// burnout between frames. Most of the kick comes just off the rails.
const impulse=t=>34*(1-(1-clamp((t-ignitionSeconds)/(burnoutSeconds-ignitionSeconds)))**8);
const surface=(x,z,ground)=>onDeck(x,z)?carrier.y:max(0,ground(x,z));
const ease=t=>t*t*(3-2*t);

// The forecast and live contacts use the same trees and roofs as the
// damage system. A blasted clearing stays clear throughout the descent.
function obstacle(a,b){
  return traceWorld(a,b,traceScenery(a,b));
}
function obstruction(hit,y){
  if(hit?.kind==='tree')return hit.y-y>4.5?'tree':'';
  return hit?'structure':'';
}
function groundHazard(x,z,ground,y){
  if(onDeck(x,z)){
    // Check pilot clearance against the same intact fittings as the aircraft.
    // A relocated tug or a wrecked island must not leave an invisible hazard.
    from.set(x,y+2,z);to.set(x,y,z);
    for(const fitting of carrierFixtures.values())if(fitting.query(from,to,.65)<=1)return 'structure';
    return '';
  }
  if(y<=0||riverWater(x,z,y))return 'water';
  const dx=ground(x+2,z)-ground(x-2,z),dz=ground(x,z+2)-ground(x,z-2);
  return hypot(dx,dz)>2.3?'slope':'';
}
export function rescueSurface(x,z,ground){
  const y=surface(x,z,ground);
  const hit=obstacle(from.set(x,y+160,z),to.set(x,y,z));
  const hazard=obstruction(hit,y);
  return hazard?{y:hit.y,hazard}:{y,hazard:groundHazard(x,z,ground,y)};
}

const airborne=(f,m)=>!m.done&&!f.grounded&&!f.settling&&f.surface==='air';

// A ground hold, interrupted input or paused frame must never carry a
// partially armed seat into flight. Require a release before re-arming.
export function resetEject(m){
  if(!m)return;
  m.ejectProgress=0;m.ejectBlocked=true;
}

export function holdEject(f,m,u,dt,ground){
  if(!u.ejectHeld){
    m.ejectProgress=0;m.ejectBlocked=false;
    return null;
  }
  if(!airborne(f,m)||f.crashed||f.failure||m.rescue){
    resetEject(m);
    return null;
  }
  if(m.ejectBlocked||!(dt>0)||!Number.isFinite(dt))return null;
  m.ejectProgress=clamp((m.ejectProgress||0)+dt/ejectHoldSeconds);
  if(m.ejectProgress<1-1e-9)return null;
  const rescue=beginRescue(f,m,ground,true);
  if(rescue)m.ejectProgress=1;
  else resetEject(m);
  return rescue;
}

// Automatic ejection leaves recoverable skin damage and wingtips alone.
// Once the tail is gone the flight model forces an accelerating spin.
// Let that first roll develop unless the wing is already gone or low.
export function beginRescue(f,m,ground,voluntary=false){
  if(voluntary&&(f.crashed||f.failure||m.rescue))return null;
  if(m.rescue)return m.rescue;
  if(!airborne(f,m))return null;
  const spin=f.losses>=6||f.losses>=5&&(abs(f.bank)>.58||f.agl<90);
  // Bridge and wire strikes use the air explosion too, but the pilot has
  // already hit a solid object. A failed mission alone never ejects.
  if(f.crashed){
    if(!/^(Shot down|Midair collision|Airframe breakup)/i.test(f.failure))return null;
  }else if(!voluntary&&(!spin||f.failure))return null;
  const pos=f.pos.clone().addScaledVector(f.up,.8).addScaledVector(f.forward,3.3);
  const agl=pos.y-surface(pos.x,pos.z,ground);
  if(agl<1)return null;
  const vel=f.forward.clone().multiplyScalar(min(85,f.speed));
  vel.y=clamp(vel.y,-48,16);
  // Retain the jet's crash pose and failure for the recorder and debrief.
  if(!f.crashed&&!voluntary)f.play('impact');
  f.crashed=true;f.failure||=voluntary?'Manual ejection.':'Airframe lost in a spin.';
  m.ready=m.action=false;m.button='';m.warning='';
  return m.rescue={pos,vel,voluntary,heading:f.heading,bank:0,deploy:0,flare:0,steer:0,brake:0,cutProgress:0,
    freefall:false,openAt:agl<=lowExitHeight?seatSeconds:null,dive:0,scanAt:0,
    agl,time:0,elapsed:0,compression:1,sink:trimSink,status:'descending',
    reason:'',beacon:false};
}

export function loseRescue(m,reason='Pilot lost'){
  const r=m.rescue;
  if(r?.status==='descending'){
    r.status='lost';r.reason=reason;r.elapsed=0;r.cutProgress=0;
  }
  return r;
}

const failure={
  tree:'Canopy caught in tall trees',structure:'Collision with a structure',
  water:'Water landing',slope:'Slope too steep'
};
function touchdown(m,ground){
  const r=m.rescue,{pos,vel}=r;
  const hazard=groundHazard(pos.x,pos.z,ground,pos.y);
  const reason=failure[hazard]||(r.deploy<.95?'Canopy did not open in time':
    abs(r.bank)>.52?'Too much bank at touchdown':
    -vel.y>7.2||hypot(vel.x,vel.z)>16.5?'Touchdown too fast':'');
  if(reason)return loseRescue(m,reason);
  r.status='safe';r.beacon=true;r.reason='Beacon transmitting';
  r.elapsed=0;r.cutProgress=0;r.vel.set(0,0,0);
}

function openNow(r,ground){
  // Leave room for the pilot to swing upright, the canopy to fill and
  // a final turn. A steep dive needs more height than a spread posture.
  const height=145+.62*clamp(-r.vel.y,0,100);
  if(r.agl<=height)return true;
  if(r.time<r.scanAt)return false;
  r.scanAt=r.time+.08;
  // Anticipate a rising canyon wall or the edge of the flight deck.
  // Use the same terrain as touchdown, never absolute altitude.
  const {pos:p,vel:v}=r;
  for(let i=1;i<=3;i++)
    if(p.y-surface(p.x+v.x*i,p.z+v.z*i,ground)<=height)return true;
  return false;
}

function integrate(m,steer,pitch,brake,cut,weather,dt,ground){
  const r=m.rescue,{pos,vel}=r;
  last.copy(pos);r.time+=dt;
  if(r.openAt==null&&r.time>=seatSeconds&&openNow(r,ground))r.openAt=r.time;
  r.freefall=r.time>=seatSeconds&&r.openAt==null;
  const opening=r.openAt==null?0:max(0,r.time-r.openAt);
  r.deploy=ease(clamp(opening/inflationSeconds));

  // Bank to turn under body lift. Braking spreads the pilot's limbs
  // and takes precedence over the forward stick in both flight modes.
  const control=r.freefall?1:r.deploy;
  r.steer=damp(r.steer,steer*control,4.5,dt);
  r.bank=damp(r.bank,r.steer*(r.freefall?.69:.64),3.9,dt);
  r.brake=damp(r.brake,brake?control:0,4.8,dt);
  r.flare=damp(r.flare,(brake?1:max(0,pitch))*control,4.8,dt);
  r.dive=damp(r.dive,r.freefall&&!brake?max(0,-pitch):0,4.8,dt);
  const dive=brake?0:max(0,-pitch)*r.deploy*(1-r.flare);
  const speed=r.freefall?20+9*r.dive-10*r.flare:glide-6.2*r.flare-1.85*r.brake+5.8*dive;
  r.heading+=dt*r.bank*(r.freefall?1.23:1.1)*(1-.32*r.flare);

  // Advect the canopy with a mild crosswind. Gusts vary smoothly in
  // space and time, weakening at the surface and above the storm layer.
  const squall=weather*clamp((4700-pos.y)/1300);
  const wind=control*(.45+2.1*squall)*(.4+.6*clamp(r.agl/32));
  const gust=sin(r.time*.68+pos.z*.003)+.5*sin(r.time*1.4+pos.x*.004);
  const drag=.92+1.7*r.deploy+.82*r.flare;
  // Coast with the airframe while the canopy clears, then leave the
  // seat rails, bleed off horizontal momentum and swing under the rig.
  const free=clamp(r.time-ignitionSeconds,0,dt);
  vel.x=damp(vel.x,sin(r.heading)*speed+wind*(.82+.18*gust),drag,free);
  vel.z=damp(vel.z,-cos(r.heading)*speed+wind*(.38-.24*gust),drag,free);
  if(r.freefall){
    // Carry the last of the seat's upward momentum into a glide. Keep
    // aerodynamic speed separate from faster vertical travel far aloft,
    // so the pilot can steer and transition smoothly into deployment.
    const terminal=55+30*r.dive-17*r.flare;
    r.sink=damp(-vel.y/r.compression,terminal,.53,dt);
    const scale=1+(fallScale(r.agl)-1)*ease(clamp((r.time-seatSeconds-1)/3));
    r.compression=min(scale,damp(r.compression,scale,1.8,dt));
    vel.y=-r.sink*r.compression;
  }else if(r.deploy<1){
    if(r.time-dt<burnoutSeconds)vel.y+=impulse(r.time)-impulse(r.time-dt);
    r.compression=1;
    vel.y=damp(vel.y-9.81*(1-r.deploy)*free,-trimSink,5.4*r.deploy,free);
    r.sink=max(brakedSink,-vel.y);
  }else{
    // A timed flare converts forward speed to lift while the canopy
    // slows. Holding brake then settles into a stable short glide.
    const lift=max(0,hypot(vel.x,vel.z)-speed)*r.flare*.26;
    const sink=trimSink-(trimSink-brakedSink-.4)*r.flare-.4*r.brake+3.2*dive+6*r.bank*r.bank-lift;
    r.sink=damp(r.sink,max(brakedSink,sink),3.8,dt);
    // Let the opening swing finish before compressing the upper descent.
    const scale=1+(descentScale(r.agl)-1)*ease(clamp((opening-inflationSeconds-.85)/5));
    r.compression=min(scale,damp(r.compression,scale,1.6,dt));
    vel.y=-r.sink*r.compression;
  }
  pos.addScaledVector(vel,dt);
  const y=surface(pos.x,pos.z,ground);
  r.agl=max(0,pos.y-y);
  if(r.agl<160){
    const hit=obstacle(last,pos),hazard=obstruction(hit,y);
    if(hazard){
      pos.copy(hit);r.agl=max(0,pos.y-y);
      loseRescue(m,failure[hazard]);return;
    }
  }
  if(pos.y<=y){
    // Drifting into a ship's side below deck height is a hull impact.
    // Never lift the pilot from the waterline back onto the flight deck.
    if(last.y<y&&onDeck(pos.x,pos.z)&&!onDeck(last.x,last.z)){
      loseRescue(m,'Collision with carrier hull');return;
    }
    pos.y=y;
    touchdown(m,ground);
    return;
  }
  // Count only the part of this step spent freefalling or fully open.
  // Even a brief release cancels the hold. A contact on this tick wins.
  const held=clamp(r.freefall?r.time-seatSeconds:opening-inflationSeconds,0,dt);
  r.cutProgress=cut&&held>0?r.cutProgress+held/cutHoldSeconds:0;
  if(r.cutProgress>=1-1e-9){
    r.cutProgress=1;r.status='cut';r.reason=r.freefall?'Recovery abandoned':'Canopy released';
    r.elapsed=0;r.vel.set(0,0,0);
  }
}

export function stepRescue(f,m,input,dt,ground,w){
  const r=m.rescue;
  if(!r||!(dt>0)||!Number.isFinite(dt))return r;
  if(r.status!=='descending'){r.elapsed+=dt;return r}
  const steer=clamp(input.slewX??input.roll??0,-1,1);
  const pitch=clamp(input.slewY??input.pitch??0,-1,1);
  const weather=clamp((w?.storm||0)+.35*(w?.rain||0));
  const n=Math.ceil(dt*240);
  for(let i=0;i<n&&r.status==='descending';i++)
    integrate(m,steer,pitch,input.chuteBrake,input.cutChute,weather,dt/n,ground);
  return r;
}
