// Story sites share a firing window. Crossing two overlapping patrol areas
// never stacks warnings or hits. Ranges in metres, minAltitude above sea level.
import {position,clamp,RAD} from './flight.js';
import {Quaternion} from './three.module.js';
import {actor} from './story-tools.js';
import {visible} from './operations.js';
import {advanceEnemy} from './sandbox.js';
import {difficultyTier,duelSkill} from './difficulty.js';
import {strikeAirframe} from './contact.js';

export function createBattery(s,pos,label,{range=5500,gunRange=1600,ammo=Infinity,minAltitude=0,active=true}={}){
  const site=actor(s,'launcher',label,pos,true);
  return {actor:site,dead:false,active,range,gunRange,ammo,minAltitude};
}

// A round already in flight keeps moving after its launcher goes down.
export function killBattery(m,f,battery,play){
  if(battery.dead)return false;
  battery.dead=battery.actor.hidden=true;
  battery.active=false;
  (m.impacts??=[]).push({time:f.time,pos:battery.actor.pos.clone(),kind:'ground',scale:1});
  play('splashDrone');
  return true;
}

const nose=position(0,0,-1),muzzle=position();
const recovery=[12,9,7,5];
function origin(site){
  muzzle.copy(site.actor.pos);
  muzzle.y+=9;
  return muzzle;
}
function round(f,m,site,gun){
  const start=origin(site).clone(),velocity=f.pos.clone().sub(start);
  const distance=velocity.length();
  const duration=gun?distance/890:clamp(distance/690,3.2,7);
  velocity.divideScalar(duration).addScaledVector(f.forward,f.speed);
  const rot=new Quaternion().setFromUnitVectors(nose,velocity.clone().normalize());
  return {time:f.time,age:0,duration,start,pos:start.clone(),rot,velocity,
    last:f.pos.clone(),skill:duelSkill(m.difficulty)};
}

function detonate(m,f,kind,scale){
  const shot=m.incoming;
  (m.impacts??=[]).push({kind,hostile:true,serial:shot.serial,time:f.time,pos:shot.pos.clone(),
    sea:kind==='water',store:'missile',scale});
  m.incoming=null;m.threat=0;
  m.batteryState.next=f.time+recovery[difficultyTier(m.difficulty)];
}

// Escort guns may track m.incoming.pos and call this on contact.
export function interceptBatteryMissile(m,f,play){
  if(!m.incoming?.battery)return false;
  detonate(m,f,'air',.52);
  play('splashDrone');
  return true;
}

function damage(f,m,shot,gun,play,toast){
  const direct=!gun&&shot.offset<=3.25;
  const severity=(gun?[.08,.13,.18,.25]:[.22,.35,.53,1])[difficultyTier(m.difficulty)];
  strikeAirframe(f,shot.side,severity*(gun||direct?1:.65),direct);
  if(f.damage>=1){
    f.failure=gun?'Ground fire. Change course when the guns track you.':'Missile hit. Turn during the scan or bank and pull after launch.';
    f.crashed=true;f.surface='air';play('impact');
  }else{
    play('break');
    toast((gun?'Ground fire':'Missile hit')+'  ·  Airframe '+Math.round(100*(1-f.damage))+'%',3);
  }
}

function defend(f,m,play,toast,ground){
  const shot=m.incoming;
  const flared=m.flares?.at(-1)?.time>=shot.time;
  const result=advanceEnemy(f,shot,ground,flared);
  if(!result){
    if(!flared&&Math.abs(f.g*Math.sin(f.bank))>=2.4){
      m.flares=[...(m.flares||[]),{time:f.time,pos:f.pos.clone(),vel:f.forward.clone().multiplyScalar(f.speed),
        right:f.right.clone(),up:f.up.clone(),forward:f.forward.clone()}];
    }
    m.threat=1;m.warning='MISSILE • BANK + PULL';
    return;
  }
  const hit=result==='hit';
  detonate(m,f,hit||result==='miss'?'air':result,hit?.72:.26);
  if(hit)damage(f,m,shot,false,play,toast);
  else toast('Missile evaded',1.5);
}

// Three rounds fly along the original sight line. Reuse actor slots so
// long orbits and replay scrubbing do not grow the actor list.
function burst(f,m,s,state,play,toast,ground){
  const volley=state.volley;
  if(volley.site.dead||!volley.site.active)volley.fired=3;
  while(volley.fired<3&&f.time>=volley.next){
    const i=volley.fired++;
    volley.next+=.11;
    const shot=i===0?volley.first:round(f,m,volley.site,true);
    shot.velocity.copy(volley.velocity).addScaledVector(volley.right,(i-1)*4);
    const a=state.tracers[i]??=actor(s,'tracer','',shot.start,true);
    const v=shot.velocity;
    a.hidden=false;a.pos.copy(shot.start);a.hdg=Math.atan2(v.x,-v.z);
    a.pitch=Math.atan2(v.y,Math.hypot(v.x,v.z));
    volley.rounds.push({shot,a});
  }
  let flying=false;
  for(const {shot,a} of volley.rounds){
    if(a.hidden)continue;
    const result=advanceEnemy(f,shot,ground,true);
    a.pos.copy(shot.pos);
    if(!result){flying=true;continue}
    a.hidden=true;
    if(result==='hit'&&!volley.hit){
      volley.hit=true;
      damage(f,m,shot,true,play,toast);
    }
  }
  if(flying||volley.fired<3)m.warning='GROUND FIRE • TURN';
  else{
    state.volley=null;
    state.next=f.time+[5,4,3,2][difficultyTier(m.difficulty)];
  }
}

// Call once per flight tick with all sites, including disabled sites, until
// the last round resolves. Only a visible site can acquire or hold a lock.
export function tickBatteries(f,m,s,batteries,dt,play,toast,ground){
  if(dt<=0||m.done||f.failure||f.crashed)return;
  const state=m.batteryState??={next:0,tracers:[]};
  if(m.incoming){
    if(m.incoming.battery)defend(f,m,play,toast,ground);
    return;
  }
  m.threat=0;
  if(state.volley)return burst(f,m,s,state,play,toast,ground);
  if(f.grounded||f.time<state.next){state.scan=null;return}
  let site=null,best=Infinity,gun=false;
  for(const b of batteries){
    if(b.dead||!b.active||f.pos.y<b.minAltitude)continue;
    const distance=origin(b).distanceTo(f.pos);
    const close=distance<b.gunRange;
    if(!close&&(!b.ammo||distance<1000||distance>b.range))continue;
    if(distance>=best||!visible(muzzle,f.pos,ground))continue;
    site=b;gun=close;best=distance;
  }
  if(!site){state.scan=null;return}
  const tier=difficultyTier(m.difficulty);
  if(state.scan?.site!==site||state.scan.gun!==gun){
    state.scan={site,gun,heading:f.heading,age:0};
  }
  const scan=state.scan;
  scan.age+=dt;
  const delta=f.heading-scan.heading;
  const left=Math.ceil((gun?10:[14,20,24,28][tier])-Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))/RAD);
  if(left<=0){
    state.scan=null;state.next=f.time+recovery[tier];
    toast('Lock broken',1.5);
    return;
  }
  const lead=gun?[2.2,1.7,1.4,1.1][tier]:[8,6,5,4][tier];
  m.threat=clamp(.34+.66*scan.age/(lead*.78));
  m.warning=(gun?'GUNS':m.threat===1?'SAM LOCK':'SAM SCAN')+' • TURN '+left+'°';
  if(scan.age<lead)return;
  state.scan=null;
  const shot=round(f,m,site,gun);
  if(gun){
    state.volley={site,first:shot,velocity:shot.velocity.clone(),right:f.right.clone(),rounds:[],next:f.time,fired:0};
    burst(f,m,s,state,play,toast,ground);
  }else{
    site.ammo--;
    const serial=m.hostileSerial=(m.hostileSerial||0)-1;
    m.incoming={...shot,hostile:true,battery:true,serial,origin:f.pos.clone(),course:f.forward.clone()};
    m.warning='MISSILE • BANK + PULL';
    toast('Missile inbound  ·  Bank and pull for auto flares',3);
    play('alert');
  }
}
