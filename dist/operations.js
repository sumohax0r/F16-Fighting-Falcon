// Northstar campaign. Angles, envelope widths and flight times are forgiving
// game rules for fictional unmanned targets. All cues use the same state as
// the projector, input buttons, scope and debrief.
import {contact,droneImpact} from './contact.js';
import {blastSite} from './pressure.js';
import {burstMotion} from './burst-motion.js';
import {damageReporter} from './ga-damage.js';
import {difficultyTier,pilotSkill} from './difficulty.js';
import {advanceLock} from './seeker.js';
import {survey,weaponRail,weaponSide,missileSpec,spreadRocket} from './payload.js';
import {spendWeapon} from './reload.js';
import {weaponReleased,weaponResolved} from './ga-combat.js';
import {releaseCue,separate,flyBomb,sail,laserCue} from './drops.js';
import {splash,waterContact,traceObstacle} from './impact-surface.js';
import {along,direction,length,navigate,bendAhead,nearest} from './pass.js';
import * as T from './three.module.js';
import {clamp,position,FT,NM,rangeLabel,RAD} from './flight.js';
const {sin,cos,atan2,round,min,max,hypot}=Math;
const ray=position(),sample=position(),dir=position(),ahead=position(),zAxis=position(0,0,-1);
const rot=new T.Euler(0,0,0,'YXZ'),axis=position(1,0,0),q=new T.Quaternion();
const pursuitStart=790,lineStation=11400; // power crossing in crossings.js
const dashLimit=1850,arcTimes=[1.15,1.95,2.9];
// Fly a common, continuous line through the gorge. Key it to river distance
// so the white bend marker previews the same climb at any approach speed.
function climbLine(station,preview=false){
  const s=station-pursuitStart;
  const wave=.00196*s+.23*sin(.0028*s);
  const lift=(66+11*sin(.00112*s))*(1-cos(wave));
  // Roll into a shallow dive beneath the power crossing. Let the white
  // cue lead the descent and ease the climb on the far side.
  const u=clamp((Math.abs(station-lineStation)-(preview?750:300))/(preview?2200:1150));
  const low=preview?-32:-10;
  return low+u*u*(3-2*u)*((preview?22+.5*lift:lift)-low);
}
// The photograph and the two line-of-sight uploads occur on opposite
// sides of the ridge. Follow the navigable channel through both receivers.
const reconRoute=[[-13900,98,-9700],[-10100,104,-11650],[-6600,460,-12000],
  [-4900,312,-13100],[-3570,135,-17150],[-1520,135,-19940],[-970,135,-22200]];
const nm=rangeLabel;
const remaining=(t,d)=>Math.max(0,d-t).toFixed(1)+' s';
export function prepareOperation(m){
  Object.assign(m,{rotation:new T.Quaternion(),shots:0,rockets:[],blast:null,blastAge:Infinity,exposure:0,
    tracking:0,armed:false,active:false,button:'',ready:false,action:false,transmission:'',until:0,
    sensor:null,focus:0,hold:0,phase:0,aim:0,data:0,checkpoint:0,code:'',cue:'',track:0});
  if(m.id===5){
    m.total=length;m.advance=pursuitStart;
    m.target=along(m.advance);m.speed=201;m.sweepEnd=0;m.breakAge=10;m.breakSide=1;
    m.phase=1;m.fatigue=0;m.exposedSeconds=0;m.droneKill=false;
    m.evadeAge=Infinity;m.evadeLift=0;m.cooldown=0;
    direction(m.advance,dir);
    m.pilot={heading:atan2(dir.x,-dir.z),pitch:0,bank:0,pitchRate:0,rollRate:0,acceleration:0,boost:0,pace:226};
    m.rotation.setFromEuler(rot.set(0,-m.pilot.heading,0,'YXZ'));
  }
  if(m.id===6){
    m.path=reconRoute.map(p=>position(...p));m.target=m.path[0];
    m.frameLosses=0;m.peakExposure=0;m.cleanPhoto=false;
  }
  if(m.id===7){
    m.ships=[[-25200,3850,-.21],[-31700,17600,.38]].map(([x,z,hdg])=>({
      pos:position(x,0,z),hdg,disabled:false,hitTime:-90
    }));
    m.path=m.ships.map(s=>s.pos.clone().setY(18));m.target=m.path[0];
    m.guidanceLoss=0;m.peakExposure=0;m.secondHold=0;
    m.deadline=215;m.nextWarning=60;
  }
  return m;
}
export function transmit(m,f,text,sec=4){
  m.transmission=text;m.until=f.time+sec;
}
export function visible(a,b,ground,steps=18){
  for(let i=1;i<steps;i++){
    sample.lerpVectors(a,b,i/steps);
    if(ground(sample.x,sample.z)+6>sample.y)return false;
  }
  return true;
}
function radar(f,m,dt,ceiling,play){
  const height=f.agl*FT;
  const exposed=height>ceiling;
  const old=m.exposure;
  m.exposure=clamp(old+dt*(exposed?1/9:-.18));
  if(old<.34&&m.exposure>=.34)play('alert');
  if(m.exposure===1)f.failure='Radar contact confirmed. Descend below '+ceiling+' ft before the detection meter fills.';
  m.radar=true;
  m.code=exposed?'RADAR '+round(m.exposure*100)+'%':'MASKED';
  return !exposed;
}
export function aimAt(f,m,dt,ok,duration,play,loss){
  const before=m.aim;
  m.aim=advanceLock(before,dt,ok,duration,loss);
  m.ready=ok&&m.aim>=1;
  if(before<1&&m.ready)play('locked');
}
// A tracked Free Flight launch starts with a short steering assist.
// Ease it out so a well-timed break can still defeat a long shot.
const launchAssist=[
  {response:.10,turn:158,boost:.45},
  {response:.15,turn:132,boost:.30},
  {response:.19,turn:128,boost:.20},
  {response:.23,turn:117,boost:.10}
].map(Object.freeze);
// Both free flight and campaign release the right store first in each pair.
export function launch(f,m,air,play){
  const key=air?'missiles':'bombs',left=m.loadout?.[key]??((m.id===5?4:2)-m.shots);
  if(left<=0)return;
  const rail=m.loadout?weaponRail(m.loadout,air):!air||m.id===5&&left<=2?'outer':'tip';
  const side=m.loadout?weaponSide(m.loadout,rail):left%2?-1:1;
  const outer=rail==='outer';
  const store=m.loadout?.[rail]??(air?'missile':'bomb');
  const offset=rail==='inner'?[2.158,air?-.416:-.581,.128]:
    !air||store==='rocketPod'?[3.51,-.533,1.241]:outer?[3.51,-.374,1.13]:[4.901,.028,1.13];
  const rot=q.setFromAxisAngle(axis,f.aoa).premultiply(f.rot);
  const pos=position(side*offset[0],offset[1],offset[2]).applyQuaternion(rot).add(f.pos);
  const shot={pos,rot:rot.clone(),age:0,origin:pos.clone(),side,store,serial:m.shots+1};
  if(air){
    shot.dir=zAxis.clone().applyQuaternion(rot);
    shot.launchSpeed=f.speed;
    shot.previous=m.target.clone();
    shot.motion=position();
    if(m.id===0&&m.wingman&&m.target===m.foe?.pos){
      shot.track=m.foe;shot.targetId=m.foe.id;
    }
    if(m.id===0&&!m.online&&m.ready&&store!=='rocketPod'&&m.target===m.foe?.pos)
      shot.assist=launchAssist[difficultyTier(m.difficulty)];
    shot.arc=0;
    m.rockets.push(spreadRocket(shot));
  }else{
    separate(f,m,shot);
    m.bomb=shot;
  }
  if(m.loadout)spendWeapon(m.loadout,key,f.time);
  weaponReleased(m,shot);
  if(store==='bombNova')f.queue.push('NOVA away  ·  Clear 10 km');
  if(air){m.code='AWAY';m.aim=0}
  m.shots++;m.ready=false;m.button='';play(air?'missile':'storeRelease');
}
// Game projectiles get one pass. Resolve contact between consecutive
// positions so the same crossing counts at 30, 60 and 240 Hz.
const drift=position(),goal=position(),sweep=position(),steer=position(),segmentStart=position();
// A salvo supplies each round and its own target. The HUD can designate
// another contact without moving the aim point of a missile in flight.
export function flyMissile(f,m,dt,ground,shot=m.rockets[0],target=m.target){
  if(shot.result||dt<=0)return shot.result;
  const {pos,previous,dir,assist}=shot;
  const first=shot.age===0;
  shot.age+=dt;
  const spec=missileSpec(shot.store);
  const speed=shot.launchSpeed+spec.boost*clamp(shot.age*(spec.ramp??1.61));
  const step=dt*speed;
  drift.subVectors(target,previous);
  ray.subVectors(previous,pos);
  // A steady track lets the seeker lead the target. A fast change of
  // direction leaves it leading the old course until the track settles.
  // Early in a chase the sight is still learning the drone's breaks.
  // The launch freezes the current quality so holding fire to build a
  // track matters. Even the first round can hit with a clean lead.
  const learned=shot.trace;
  const response=assist?.response??(learned!=null ? .33-.27*learned : m.id===5 ? .10 : .23);
  // A locked shot already knows the jet is moving. Start with the first
  // measured displacement and shorten the lead for a closing pass.
  const follow=assist&&first?1:1-Math.exp(-dt/response);
  shot.motion.lerp(steer.copy(drift).multiplyScalar(1/dt),follow);
  goal.subVectors(target,pos);
  const closing=assist?-shot.motion.dot(dir):0;
  const ahead=clamp(goal.length()/(speed+20+max(-speed*.35,closing)),0,1.2);
  const lead=learned!=null ? .64+.22*learned : assist ? .98 : .83;
  goal.addScaledVector(shot.motion,lead*ahead).normalize();
  steer.crossVectors(dir,goal);
  const correction=assist ? (assist.turn+.18*max(0,closing))*(1+assist.boost*clamp(1-shot.age*.8)) :
    learned!=null ? 29+98*learned*learned : m.id===5 ? 92 : 120;
  const turn=min(Math.atan2(steer.length(),dir.dot(goal)),dt*min(.79,correction/speed)*spec.turn);
  if(steer.lengthSq()>1e-12){
    dir.applyAxisAngle(steer.normalize(),turn).normalize();
    shot.arc+=turn;
  }
  shot.rot.setFromUnitVectors(zAxis,dir);
  sweep.copy(drift).addScaledVector(dir,-step);
  const fraction=clamp(-ray.dot(sweep)/max(1e-10,sweep.lengthSq()));
  const separation=ray.addScaledVector(sweep,fraction).lengthSq();
  previous.copy(target);
  segmentStart.copy(pos);
  pos.addScaledVector(dir,step);
  const wall=m.sandbox&&traceObstacle(segmentStart,pos);
  const surface=max(0,ground(pos.x,pos.z));
  const radius=shot.store==='rocketPod'?4:m.id===5?8:7;
  if(wall&&(separation>=radius**2||segmentStart.distanceToSquared(wall)<=(fraction*step)**2)){
    pos.copy(wall);shot.object=wall.kind;shot.groundHit=true;shot.result='miss';
    m.burst=pos.clone();m.burstTime=f.time;m.burstWater=m.bombMiss=false;m.burstGround=true;
  }else if(pos.y>surface&&separation<radius**2)shot.result='hit';
  else if(pos.y<=surface||shot.age>spec.guidedLife||shot.arc>1.48||goal.subVectors(target,pos).dot(dir)<=0||
          (shot.age>.48&&goal.dot(sweep)>=0)){
    if(pos.y<=surface){pos.y=surface;shot.groundHit=true}
    m.burst=pos.clone();
    m.burstWater=!!shot.groundHit&&waterContact(pos,ground);
    // Free flight also resolves scenery damage through registerImpact.
    if(!m.burstWater)m.burst.y=max(m.burst.y,surface+1);
    else if(!m.sandbox)splash(m,m.burst,f.time,shot.store??'missile',shot.serial);
    m.burstTime=f.time;m.burstGround=!!shot.groundHit;m.bombMiss=false;shot.result='miss';
  }
  if(shot.result)weaponResolved(m,shot,shot.result==='hit',
    shot.result==='hit'?(m.id===5?'drone':'aircraft'):shot.object||(shot.groundHit?(m.burstWater?'water':'terrain'):'none'));
  return shot.result;
}
export {flyBomb};
// Hold a changing lead, measured along the river. Let a pilot who lost
// ground recover, but keep moving toward the exit even if they circle.
// The fictional drone has a short high-thrust reserve for a fast overtake.
// Anticipate closure before the player reaches its tail, even in a bend.
function chaseSpeed(f,m,gap,burst,dt,skill){
  const closing=max(0,f.speed-m.speed);
  const pilot=m.pilot;
  pilot.pace+=(f.speed-pilot.pace)*(1-Math.exp(-dt*.18));
  // A very fast dive can burn through the normal safety margin in a
  // second. Keep the reserve lit through acceleration, then let it coast.
  if(closing>390&&gap<1.6*closing)pilot.boost=1.35;
  if(pilot.boost>0)return dashLimit;
  const bend=bendAhead(m.advance+165);
  direction(m.advance+130,dir);direction(m.advance+880,ahead);
  const curve=Math.abs(dir.x*ahead.z-dir.z*ahead.x);
  const sweep=bend?1:clamp((curve-.32)/.2);
  const advantage=1-m.fatigue;
  const lag=clamp((191-pilot.pace)/31);
  // A skilled pilot protects a longer lead while fresh. All tiers
  // surrender that cushion near the exit and use the same thrust limits.
  const lead=558+515*advantage*skill.turn+142*sin(f.time*.31)+93*sin(f.time*.17)-125*sweep+lag*835;
  const normal=276-131*sweep+28*pilot.reaction+45*burst*advantage;
  const follow=f.speed+.34*(lead-gap);
  const pace=max(127,.36*normal+.64*follow);
  const reserve=390+.66*f.speed;
  const pressure=clamp((reserve-gap+2.1*closing)/200);
  const dash=min(dashLimit,f.speed+65+.8*max(0,reserve-gap)+2.12*closing);
  return min(dashLimit,pace+pressure*max(0,dash-pace));
}
// Look through each turn, bank to bend the flight path, then integrate the
// resulting velocity. The route supplies steering cues only. A disturbance
// takes time and bank to correct, just as it does in the player's aircraft.
function flyDrone(f,m,dt,desired,burst,ground,skill){
  const pilot=m.pilot,p=m.target;
  // Reserve a fraction of the same safe corridor for a hesitant pilot.
  // A better pilot uses more of it, but never exceeds the banks or wires.
  const stamina=min(1,(1-.95*m.fatigue)*skill.evade**2);
  const hesitation=max(0,skill.reaction-1);
  const steps=max(1,Math.ceil(dt*max(120,(m.speed+dt*max(0,pilot.acceleration))*.36))),h=dt/steps;
  for(let i=0;i<steps;i++){
    const v=m.speed;
    const surge=pilot.boost>0?1:clamp((desired-v-125)/580)*clamp((f.speed-v-65)/112);
    pilot.boost=max(0,pilot.boost-h);
    const drag=max(0,v-350);
    const thrust=clamp((desired-v)*(desired>v?1.72+surge*3:1.22+.004*drag),-29-2.5*drag,26+4*max(burst,pilot.reaction)+surge*1750);
    pilot.acceleration+=(thrust-pilot.acceleration)*(1-Math.exp(-(6.6+14*surge)*h));
    m.speed+=pilot.acceleration*h;
    // Vectoring authority grows with speed. Integrate the controls in
    // distance rather than capping the throttle at each switchback.
    const ref=min(v,218),controlStep=h*v/ref;
    const look=max(ref*1.76,248),s=m.advance+look;
    along(s,ahead);
    // Partial lock makes the drone weave. An inbound missile supersedes
    // that weave with a faster roll and a vertical break. Move the point
    // the pilot steers toward, never the aircraft itself.
    const roomAtWire=clamp((Math.abs(s-lineStation)-400)/700);
    const jink=sin(Math.PI*clamp((m.breakAge+.85)/4.25))**2*stamina;
    const dodge=m.evadeAge<hesitation?0:clamp((2.4-m.evadeAge)/1.4)*stamina;
    if(jink>1e-6||dodge>0){
      // The roll takes time to unwind after the apex. Reserve the full
      // cross-river break for straights and use more pitch in tight turns.
      direction(m.advance-250,dir);direction(m.advance+1000,sample);
      const room=1-.65*clamp((Math.abs(dir.x*sample.z-dir.z*sample.x)-.35)/.48);
      const reach=103-45*clamp((v-180)/110);
      const lateralRoom=room*(1-.8*clamp((v-250)/75));
      const lateralGoal=lateralRoom*m.breakSide*(83*jink*(1-dodge)-reach*dodge);
      direction(s,dir);
      ahead.x-=dir.z*lateralGoal;
      ahead.z+=dir.x*lateralGoal;
    }
    const dx=ahead.x-p.x,dz=ahead.z-p.z;
    const cross=dx*cos(pilot.heading)+dz*sin(pilot.heading);
    const lateral=2*ref*ref*cross/max(120*120,dx*dx+dz*dz);
    const bank=clamp(Math.atan(lateral/9.81),-1.449,1.449);
    const climb=climbLine(s)+42*jink*roomAtWire;
    const height=ahead.y+climb+roomAtWire*dodge*(m.evadeLift-climb);
    let pitch=clamp(atan2(height-p.y,look),-.24-.08*dodge,.24+.08*dodge);
    // The turn radius grows with the square of airspeed. Preview the
    // actual banked arc as well as the river, pulling over a spur that
    // would catch the outside wing while the pilot unwinds a break.
    if(v>227){
      const turnRate=9.81*Math.tan(pilot.bank)/ref;
      for(const t of arcTimes){
        const distance=ref*t,angle=pilot.heading+.5*turnRate*t;
        const rise=ground(p.x+distance*sin(angle),p.z-distance*cos(angle))+76-p.y;
        if(rise>0)pitch=max(pitch,min(.54,atan2(rise,distance*.78))*clamp((v-227)/48));
      }
    }
    const rollLimit=1.64*ref/min(v,290);
    const rollDemand=clamp((bank-pilot.bank)*4.8,-rollLimit,rollLimit);
    const pullDemand=clamp((pitch-pilot.pitch)*2.95,-.18-.21*dodge,.23+.16*dodge+.12*clamp((pitch-.31)/.2));
    pilot.rollRate+=(rollDemand-pilot.rollRate)*(1-Math.exp(-8.2*controlStep));
    pilot.pitchRate+=(pullDemand-pilot.pitchRate)*(1-Math.exp(-6.3*controlStep));
    pilot.bank=clamp(pilot.bank+pilot.rollRate*controlStep,-1.46,1.46);
    // A steep pull and a hard bank share the same lift budget. At
    // experimental dash speeds vectoring adds authority in proportion
    // to dynamic pressure so the drone can still carry a tight corner.
    const turnDemand=9.81*Math.tan(pilot.bank)*controlStep/ref;
    const pullStep=pilot.pitchRate*controlStep;
    const budget=110*max(1,(v/315)**2)*h/v;
    const factor=min(1,budget/max(1e-9,hypot(turnDemand,pullStep)));
    const turn=turnDemand*factor,pull=pullStep*factor;
    const yaw=pilot.heading+.5*turn,tilt=pilot.pitch+.5*pull;
    const step=.5*(m.speed+v)*h,advance=step*cos(tilt);
    p.x+=advance*sin(yaw);p.z-=advance*cos(yaw);p.y+=step*sin(tilt);
    pilot.heading+=turn;pilot.pitch+=pull;
    m.advance+=advance;m.breakAge+=h;m.evadeAge+=h;
    // Test the banked wings as well as the body at each physics step
    // (at most 2.8 m of travel), even on the last frame of an escape.
    m.rotation.setFromEuler(rot.set(pilot.pitch,-pilot.heading,-pilot.bank,'YXZ'));
    const hit=droneImpact(p,m.rotation,f.pos,ground);
    if(hit)return hit;
  }
  // Read actual progress to account for cutting inside or swinging wide.
  m.advance=nearest(p).station;
}
function chase(f,m,dt,play,toast,ground){
  if(m.blast){
    m.blastAge+=dt;m.button='';m.code='CLEAR';m.ratio=1;
    m.text=m.traceLost?'Drone lost  ·  Trace incomplete':'Drone down  ·  Clear the ridge';
    if(m.blastAge>3.8){
      if(m.traceLost)f.failure='Uplink trace lost on impact. Keep your distance and bring the drone down with a missile.';
      else m.done=true;
    }
    return;
  }
  navigate(f,m,dt,play);
  if(f.failure)return;
  const gap=m.advance-m.station;
  const preview=m.station+clamp(f.speed*(m.bend?3.05:3.6),350,680);
  // Take the inside of its vertical manoeuvre. The heavier pursuing jet
  // needs some lift in reserve for the lateral turn.
  m.lead.y+=climbLine(preview,true);
  // The fast chase needs a cue on intermediate sweeps, too. Hold through
  // small changes in the bend preview sampled at 40 m station intervals.
  direction(m.station+300,dir);direction(m.station+1050,ahead);
  if(!m.bend&&Math.abs(dir.x*ahead.z-dir.z*ahead.x)>.37)m.sweepEnd=m.station+390;
  if(!m.bend&&m.station<m.sweepEnd){
    m.bend=365;
    if(f.ias>380)m.brakeCue='Brake to 365 kt';
  }
  // The drone gradually loses the energy to break a track. Its time
  // under observation also improves guidance. Neither gates weapons.
  if(m.offCourse)m.exposedSeconds+=dt;
  const previous=m.fatigue;
  m.fatigue=max(previous,clamp(.82*clamp(m.station/(.89*m.total))+.18*clamp(m.tracking/106)+.08*clamp(m.shots/4)));
  if(previous<.48&&m.fatigue>=.48)transmit(m,f,'The drone is losing energy. Time your shot as it rolls out.');
  if(previous<.82&&m.fatigue>=.82)transmit(m,f,'Final bends. Take the next clear shot before the ice field.');
  const skill=pilotSkill(m.difficulty);
  const burst=clamp((2.45-min(m.breakAge,m.evadeAge))/1.27);
  m.pilot.reaction=m.ready||m.rockets.length?0:f.burner*clamp((1050-gap)/415);
  const desired=chaseSpeed(f,m,gap,burst,dt,skill);
  const impact=flyDrone(f,m,dt,desired,burst,ground,skill);
  if(impact){
    m.groundBlast=true;m.blast=m.sensor=impact;m.blastAge=0;
    m.blastMotion=burstMotion(m.rotation,m.speed);
    // Keep the visible burst a metre above the strike, but classify and
    // mark the terrain at the contact point, including river channels.
    const contactPoint=impact.clone().setY(max(0,ground(impact.x,impact.z)));
    if(!m.online&&!waterContact(contactPoint,ground))
      blastSite(contactPoint,24,f.time,'aircraft',null,false,m.blastMotion?.velocity);
    m.traceLost=m.tracking<45;m.target=m.lead=null;m.rockets.length=0;
    m.ready=false;m.aim=0;m.button='';m.code='IMPACT';m.text='Drone struck terrain';
    play('splashDrone');transmit(m,f,m.traceLost?'Drone struck terrain. Uplink trace lost.':'Drone struck terrain. Uplink secured.');
    return;
  }
  if(m.advance>=m.total){f.failure='The drone escaped over the ice field. Stay on its tail through the turns.';return}
  if(contact(f,m,m.target,dt,play,toast)){
    m.blastMotion=burstMotion(m.rotation,m.speed);
    m.traceLost=m.tracking<45;m.target=m.lead=null;m.sensor=m.blast;
    return;
  }
  const d=f.pos.distanceTo(m.target);
  const angle=ray.subVectors(m.target,f.pos).normalize().dot(f.forward);
  const seen=d<.8*NM&&angle>.81&&visible(f.pos,m.target,ground);
  m.sensor=seen?m.target:null;
  const low=!m.offCourse;
  m.cooldown=max(0,m.cooldown-dt);
  if(seen&&low)m.tracking+=dt;
  m.ratio=.93*m.fatigue;
  if(!m.rockets.length&&m.loadout?.missiles===0){
    m.aim=0;m.ready=false;m.button='';m.code='OUT';
    const wait=(m.loadout.reloadAt||0)-f.time;
    m.text=m.offCourse||m.brakeCue||(wait>0?'Reload in '+Math.ceil(wait)+' s':'Reload missiles');
  }else if(!m.rockets.length){
    const aiming=m.aim;
    const duration=1.68-.78*m.fatigue;
    const inRange=d<.55*NM;
    const centered=angle>.991-.011*m.fatigue;
    aimAt(f,m,dt,m.cooldown<=duration-dt&&low&&seen&&centered&&inRange,duration,play);
    const warning=.4*skill.reaction;
    if(aiming<warning&&m.aim>=warning&&m.breakAge>3.5){
      m.breakSide*=-1;m.breakAge=0;
    }
    const cooling=m.cooldown>0;
    m.button=cooling?'':'Fire';
    m.code=cooling?'COOL':m.ready?'LOCK':'SEEK';
    m.text=m.offCourse||m.brakeCue||(cooling?'Next missile in '+m.cooldown.toFixed(1)+' s':
      m.ready?'Fire  ·  Drone energy '+Math.ceil(100*(1-m.fatigue))+'%':!inRange?'Close to 0.55 NM  ·  '+nm(d):
      !seen?'Reacquire the drone':centered?'Hold steady for lock':'Center the drone');
    if(m.action&&m.ready&&!cooling){
      launch(f,m,true,play);
      if(m.rockets.length){
        m.rockets[0].trace=m.fatigue;
        m.evadeAge=0;m.cooldown=4;m.aim=0;
        m.evadeLift=m.target.y-along(m.advance,sample).y>67?-38:174;
      }
    }else if(m.action)toast(cooling?'Missile cooling':'Hold for lock');
  }
  const missile=m.rockets[0];
  if(missile){
    const result=flyMissile(f,m,dt,ground);
    m.code='AWAY';m.text=m.offCourse||m.brakeCue||'Missile away  ·  Stay in the pass';
    if(result==='hit'){
      m.droneKill=true;m.hit=m.blast=m.target.clone();m.blastAge=0;m.sensor=m.blast;
      m.blastMotion=burstMotion(m.rotation,m.speed);
      damageReporter(m)?.('drone');
      m.target=m.lead=null;m.rockets.length=0;play('splashDrone');m.code='HIT';
      transmit(m,f,'Contact down. We have the location of the listening post.');
    }else if(result==='miss'){
      m.rockets.length=0;m.aim=0;
      if(!m.burstWater)play('airBurst');
      if(m.shots===1&&m.fatigue<.45)transmit(m,f,'It broke away. Save a missile for the last straight.');
      toast(m.shots===1?'Missed  ·  One shot left for ribbon':'Missile lost  ·  Reacquire');
      if(!m.loadout&&m.shots>=4)f.failure='Out of missiles. Take the shot on a straight section of the canyon.';
    }
  }
}
function recon(f,m,dt,play,toast,ground){
  const site=m.path[1],d=site.distanceTo(f.pos);
  const alt=f.alt*FT;
  if(m.phase===0){
    const safe=radar(f,m,dt,450,play);
    m.peakExposure=max(m.peakExposure,m.exposure);
    const inbound=f.pos.distanceTo(m.path[0]);
    if(safe)m.hold+=dt;
    m.text=!safe?'Radar  ·  Descend below 450 ft':m.hold<15?'Stay below 450 ft  ·  '+remaining(m.hold,15):'Fly low to the marker  ·  '+nm(inbound);
    m.ratio=.1*clamp(m.hold/15)+.1*clamp(1-inbound/7000);
    if(m.hold>=15&&!m.approachCue){
      m.approachCue=true;
      transmit(m,f,'Follow the amber diamond. The dish is behind the headland.');
    }
    if(m.hold>=15&&safe&&inbound<.42*NM){
      m.phase=1;m.index=1;m.target=site;m.exposure=0;m.radar=false;play('gate');
      m.code='CAM';m.text='Climb to 1,400–2,100 ft MSL';
      transmit(m,f,'Climb now. Turn left to the dish and press Record.');
    }
  }else if(m.phase===1){
    m.sensor=site;
    const heading=ray.subVectors(site,f.pos).setY(0).normalize().dot(dir.copy(f.forward).setY(0).normalize());
    const correct=alt>=1400&&alt<=2100;
    const extended=survey(f);
    const clear=heading>.966&&d<(extended?5600:4300)&&visible(f.pos,site,ground);
    m.ready=correct&&clear&&Math.abs(f.bank)<26*RAD;m.button=m.active?'Recording':'Record';
    if(m.action&&!m.active){m.active=true;m.button='Recording';play('select')}
    m.code=m.active?(m.ready?'REC':'HOLD'):'CAM';
    if(m.data>0&&!m.ready){
      m.frameLosses++;
      toast('Frame lost  ·  Steady the camera');
    }
    m.data=m.active&&m.ready?m.data+dt:0;
    m.aim=clamp(m.data/3);m.ratio=.2+.23*m.aim;
    m.text=!correct?(alt<1400?'Climb':'Descend')+' to 1,400–2,100 ft MSL':
      !clear?'Face the dish within '+(extended?'3.0':'2.3')+' NM':!m.ready?'Level the wings':
      !m.active?'Record  ·  Clean photo adds range':'Hold steady  ·  '+remaining(m.data,3);
    if(m.data>=3){
      m.cleanPhoto=!m.frameLosses;
      if(m.cleanPhoto)toast('Clean photo  ·  +0.35 NM relay range',3);
      m.phase=2;m.button='';m.index=2;m.target=m.path[2];m.checkpoint=f.time;
      m.code='SAVED';m.sensor=null;m.active=false;m.ready=false;m.aim=0;play('gate');
      m.text='Photo saved  ·  Cross the ridge';
      transmit(m,f,'Photo saved. Clear the ridge to reach the two relay stations.');
    }else if(d<800&&heading<0){
      m.text='Turn back for another photo pass';
    }
  }else{
    const left=m.target.distanceTo(f.pos);
    if(m.index===2){
      m.code='RIDGE';m.text='Cross ridge above 1,300 ft MSL';
      m.ratio=.43+.09*clamp(1-left/6000);
      if(left<1000&&alt>=1300){
        m.target=m.path[++m.index];m.checkpoint=f.time;play('gate');
        transmit(m,f,'Descend over the inlet. Keep below 650 feet to stay hidden.');
      }
      return;
    }
    // Allow the dive off the ridge before reintroducing radar. Remaining
    // high after the dive blocks each handoff, including the final exit.
    const overSea=ground(f.pos.x,f.pos.z)<=0;
    const low=f.agl*FT<650;
    if(f.time-m.checkpoint>11)radar(f,m,dt,650,play);
    m.peakExposure=max(m.peakExposure,m.exposure);
    if(m.index===3){
      m.text='Descend below 650 ft over water';m.ratio=.52;
      if(left<1050){
        m.target=m.path[++m.index];play('gate');
        if(!low||!overSea)transmit(m,f,'Sato · Descend over the water. Stay below 650 feet to send the photo.');
      }
      return;
    }
    if(m.index===4&&!m.relayBriefed&&low&&overSea){
      m.relayBriefed=true;
      transmit(m,f,'Point at relay A with wings level. Upload starts automatically.',5);
    }
    if(m.index===6){
      m.text=low?'Fly low to exit  ·  '+nm(left):'Exit below 650 ft';
      m.ratio=.9+.1*clamp(1-left/3000);
      if(left<790&&low&&overSea){
        m.done=true;m.ratio=1;m.text='Both transmissions confirmed';play('gate');
      }
      return;
    }
    // Relay A and B carry separate halves. Valid packets survive a poor
    // turn, but the second half cannot be sent in the first footprint.
    const second=m.index===5,relay=second?'B':'A';
    const facing=ray.subVectors(m.target,f.pos).normalize().dot(f.forward)>.89;
    const stable=Math.abs(f.bank)<35*RAD;
    // A clean picture lets the receivers start farther out. Each still
    // needs five seconds of packets and its own low crossing.
    const inRange=left<(m.cleanPhoto?1.59:1.24)*NM;
    const end=second?10:5;
    if(low&&overSea&&inRange&&facing&&stable)m.track=min(end,m.track+dt);
    const saved=m.track-(end-5);
    m.code='TX '+relay;
    m.ratio=.52+.38*m.track/10;
    m.text=!low||!overSea?'Stay below 650 ft over water':
      m.track>=end?'Cross relay '+relay+'  ·  '+nm(left):
      !facing?'Turn toward relay '+relay:!inRange?'Close to relay '+relay+'  ·  '+nm(left):
      !stable?'Level wings for relay '+relay:'Uploading '+relay+'  ·  '+remaining(m.track,end);
    if(saved>0&&m.track<end&&(!low||!overSea||!facing||!inRange||!stable))
      m.text+='  ·  '+Math.floor(saved*20)+'% saved';
    if(m.track>=end&&left<850&&low&&overSea){
      m.target=m.path[++m.index];play('gate');
      transmit(m,f,second?'Transmission complete. Leave the inlet below radar.':'First half received. Turn northeast for relay B.');
    }
  }
}
function offshore(f,m,dt,play,toast,ground){
  m.blastAge+=dt;
  if(m.bombMiss)m.burstAge+=dt;
  for(let i=0;i<2;i++){
    const s=m.ships[i];
    sail(s,dt,f.time);
    m.path[i].copy(s.pos).setY(18);
    if(f.alt<44&&hypot(s.pos.x-f.pos.x,s.pos.z-f.pos.z)<56){f.failure='Collision with a ship.';f.surface='water';f.crashed=true;play('impact');return}
  }
  if(m.index>=2){
    m.code='CLEAR';m.text='Both jammers offline';m.ratio=1;m.button='';
    if(m.blastAge>7)m.done=true;return;
  }
  if(m.failedDrop){
    m.code='MISS';m.sensor=m.burst;m.button='';
    if(m.burstAge>3.5)f.failure=m.failedDrop;
    return;
  }
  // The deadline is shared with the failure check in tick. Warn before
  // the turn becomes urgent, then leave the release countdown readable.
  const left=Math.ceil(m.deadline-f.time);
  if(m.nextWarning&&left<=m.nextWarning&&left>0){
    toast('Convoy reaches the strait in '+left+' s',3);
    m.nextWarning=left>30?30:left>15?15:0;
  }
  const d=m.target.distanceTo(f.pos),alt=f.agl*FT;
  const agreement=ray.subVectors(m.target,f.pos).setY(0).normalize().dot(f.forward);
  const aligned=agreement>.83,second=m.index===1;
  const base=second?.5:0;
  const band=second?'1,650–2,300':'900–1,600';
  m.sensor=m.blastAge<2.8?m.blast:m.target;
  m.button=m.armed?(m.phase?'Release':''):'Arm';
  if(!m.armed)m.ready=true;
  if(!m.armed&&m.action){
    m.armed=true;m.ready=false;m.action=false;
    m.button=m.phase?'Release':'';
    play('select');toast(second?'Second bomb armed':'Guided bomb armed');
  }
  if(!m.phase){
    // Allow a full weapon-camera replay, roll-out and descent after the
    // strike. The second ship has its own search radar and a higher drop.
    const ceiling=second?500:400,range=second?8600:6900;
    const grace=second&&m.blastAge<15;
    const safe=grace?alt<ceiling:radar(f,m,dt,ceiling,play);
    m.peakExposure=max(m.peakExposure,m.exposure);
    if(safe&&aligned){
      if(second)m.secondHold+=dt;else m.hold+=dt;
    }
    const hold=second?m.secondHold:m.hold;
    const need=second?10:12;
    if(grace)m.code='BREAK';
    m.text=!safe?'Descend below '+ceiling+' ft'+(grace?'  ·  Radar in '+remaining(m.blastAge,15):''):!aligned?'Turn toward the marked ship':
      hold<need?'Stay under '+ceiling+' ft  ·  '+remaining(hold,need):
      'Stay low until climb cue  ·  '+nm(max(0,d-range));
    m.ratio=base+.14*clamp(hold/need);
    if(d<range&&safe&&aligned&&hold>=need){
      m.phase=1;m.radar=false;m.exposure=0;m.code='CLIMB';play('gate');
      m.button=m.armed?'Release':'Arm';
      m.text='Climb to '+band+' ft';
      transmit(m,f,'Climb to '+band+' feet. '+(m.armed?'Keep the steering mark centered.':'Press Arm to enable release.'),5);
    }
    return;
  }
  const lower=second?1650:900,upper=second?2300:1600;
  if(!m.bomb){
    if(!m.armed){
      m.text=m.retryDrop?'Circle back  ·  Arm  ·  '+left+' s':'Press Arm  ·  '+band+' ft';
      m.code='SAFE';return;
    }
    releaseCue(f,m,play,alt>=lower&&alt<=upper?'':(alt<lower?'Climb':'Descend')+' to '+band+' ft',dt);
    m.ratio=base+.14+.14*m.aim;
    if(!m.announced&&m.drop.aligned&&m.drop.seconds<10&&m.drop.seconds>4){
      m.announced=true;
      transmit(m,f,'Release on green. Keep the ship ahead until impact.');
    }
    if(m.ready&&m.action){launch(f,m,false,play);m.retryDrop=false}
    else if(m.action)toast('Wait for the green release cue');
  }else{
    const b=m.bomb;
    const result=flyBomb(f,m,dt,ground);
    m.guidanceLoss=max(m.guidanceLoss,b.lost);
    m.ready=false;m.button='';m.code=b.blind||b.lost>.3?'LOST':'GUIDE';
    m.ratio=base+.28+.22*clamp(b.age/b.time);
    m.text=b.blind?'Guidance lost':b.lost>.3?'Turn back  ·  '+remaining(b.lost,2)+' to recover':
      (b.time-b.age<2?'Bomb away':'Keep ship ahead')+'  ·  '+remaining(b.age,b.time);
    laserCue(m,b);
    if(result==='miss'){
      const reason=b.blind?'Guidance lost':'Missed the ship';
      m.bomb=null;m.sensor=m.burst;m.code='MISS';m.text=reason;
      // A heavier loadout can save the run. Reserve one store per live
      // jammer, keep both ships moving and never reset the convoy clock.
      if(m.loadout?.bombs>=2-m.index){
        m.armed=false;m.retryDrop=true;m.announced=false;m.aim=0;
        m.text='Circle back  ·  Arm again';
        toast(reason+'  ·  Spare available',3);
      }else m.failedDrop=reason+'. Keep the marked ship ahead until impact.';
    }else if(result==='hit'){
      const ship=m.ships[m.index];ship.disabled=true;ship.hitTime=f.time;
      damageReporter(m)?.('ship');
      m.blastStore=b.store;m.blast=b.pos.clone();m.groundBlast=true;m.blastAge=0;m.bomb=null;m.aim=0;m.bombMiss=false;
      m.sensor=m.blast;m.target=m.path[++m.index]||null;
      if(m.index===1){
        m.phase=0;m.armed=false;m.announced=false;m.ratio=.5;
        transmit(m,f,'First jammer dark. Bank left, descend below 500 feet and re-arm.',11);
      }else transmit(m,f,'North Coast is back on the air. Bring it home.');
    }
  }
}
export function operation(f,m,dt,play,toast,ground){
  m.radar=false;
  if(m.id===5)chase(f,m,dt,play,toast,ground);
  if(m.id===6)recon(f,m,dt,play,toast,ground);
  if(m.id===7)offshore(f,m,dt,play,toast,ground);
  m.action=false;
}
