import {clamp,position} from './flight.js';
import {Quaternion} from './three.module.js';
import {weather} from './atmosphere.js';

// Keep just the last 45 seconds of poses and weather, never video or input.
// Snapshots exclude GPU objects, channels, canvases and the simulation itself.
const limit=45,capacity=1200;
const colors=['sun','sunlight','haze','ambient','zenith'];
const weatherValues=['base','gold','mist','rain','wet','storm','cloud','fog','variable','night'];
const blend=(a,b,t)=>a+(b-a)*t;
const timeAt=f=>f.time+f.crashTime;
// Once the aircraft breaks up its flight clock freezes. The pilot keeps
// moving on the crash clock, then switches to elapsed time at touchdown.
const canopy=['time','elapsed','deploy','dive','bank','steer','flare','brake','cutProgress','agl','sink','compression'];
function recovery(r){
  if(!r)return null;
  const state={voluntary:!!r.voluntary,openAt:r.openAt,freefall:r.freefall,pos:r.pos.clone(),vel:r.vel?.clone(),heading:r.heading,status:r.status,reason:r.reason,beacon:r.beacon};
  for(const k of canopy)state[k]=r[k]??0;
  return state;
}
function sampleRecovery(out,a,b,t){
  if(!a)return null;
  out??=recovery(a);
  b??=a;
  out.pos.lerpVectors(a.pos,b.pos,t);
  if(a.vel)out.vel=(out.vel??position()).lerpVectors(a.vel,b.vel??a.vel,t);
  const turn=b.heading-a.heading;
  out.heading=a.heading+t*Math.atan2(Math.sin(turn),Math.cos(turn));
  for(const k of canopy)out[k]=blend(a[k],b[k],t);
  out.openAt=a.openAt;out.freefall=a.freefall;
  out.voluntary=a.voluntary;out.status=a.status;out.reason=a.reason;out.beacon=a.beacon;
  return out;
}
function pair(o){
  if(!o)return null;
  const result={pos:o.pos.clone(),age:o.age,rot:o.rot?.clone()};
  if(o.id!=null)result.id=o.id;
  if(o.serial!=null)result.serial=o.serial;
  if(o.side!=null)result.side=o.side;
  if(o.store)result.store=o.store;
  if(o.kind)result.kind=o.kind;
  if(o.hdg!=null)Object.assign(result,{hdg:o.hdg,disabled:o.disabled,hitTime:o.hitTime,speed:o.speed,servicePhase:o.servicePhase,gear:o.gear,burner:o.burner,fuel:o.fuel});
  return result;
}
// A free-flight shot changes pose every tick. Store the launch data and
// pose separately from the live round, but sample at the normal tape rate.
function sameIncoming(a,b){
  return a===b||a?.hostile&&b?.hostile&&a.serial===b.serial&&a.time===b.time;
}
function incoming(o){
  if(!o?.hostile)return o;
  return {...pair(o),hostile:true,serial:o.serial,time:o.time,duration:o.duration,
    start:o.start.clone(),origin:o.origin.clone(),course:o.course.clone(),velocity:o.velocity.clone()};
}
function sampleIncoming(out,a,next,t){
  if(!a?.hostile)return a;
  if(!sameIncoming(out,a))out=incoming(a);
  const b=sameIncoming(a,next.incoming)?next.incoming:a;
  out.start.copy(a.start);out.origin.copy(a.origin);out.course.copy(a.course);
  out.velocity.lerpVectors(a.velocity,b.velocity,t);
  out=transition(out,a,b,t);
  // The simulation removes the round on impact. Finish its last segment
  // at the recorded detonation, even when scrubbing at quarter speed.
  if(b===a){
    const hit=next.impacts?.findLast(h=>h.hostile&&h.serial===a.serial&&h.time>=a.time);
    if(hit){
      out.pos.lerpVectors(a.pos,hit.pos,t);
      out.age=blend(a.age,hit.time-a.time,t);
    }
  }
  return out;
}
// Copy only what the renderer uses. Actor references in a live mission
// can point into a mutable formation, convoy, or flight-specific checklist.
function actorFrame(s){
  if(!s)return null;
  const out={label:s.label,status:s.status,run:!!s.run,
    actors:s.actors.map(({kind,label,pos,hostile,hidden,hdg=0,bank=0,pitch=0,gear,hits,dead})=>
      ({kind,label,pos:pos.clone(),hostile,hidden,hdg,bank,pitch,gear,hits,dead}))};
  // Damage belongs to a particular actor, even when two gate leaves
  // share a label. Resolve against this copy on capture and on seek.
  const copy=actor=>out.actors[s.actors.indexOf(actor)];
  for(const key of ['truck','boat','ferry','ship','tug']){
    if(s[key])out[key]=copy(s[key]);
  }
  if(out.truck||out.ferry)out.hits=s.hits;
  if(out.truck)out.disabled=!!s.disabled;
  if(out.boat)out.hull=s.hull;
  if(out.ship)out.shuttle=!!s.shuttle;
  if(s.lanes)out.lanes=s.lanes.map(l=>({ship:copy(l.ship),hits:l.hits}));
  if(out.ferry&&s.gates)out.gates=s.gates.map(g=>({
    open:g.open,p:{z:g.p.z},leaves:g.leaves.map(copy)
  }));
  return out;
}
function sampleActors(a,b,t){
  if(!a)return null;
  const out=actorFrame(a);
  for(const [i,actor] of out.actors.entries()){
    const next=b?.actors[i];
    if(!next||next.kind!==actor.kind||next.label!==actor.label||next.hidden!==actor.hidden||
      next.pos.distanceToSquared(actor.pos)>600*600)continue;
    actor.pos.lerp(next.pos,t);
    for(const key of ['hdg','bank','pitch']){
      const delta=next[key]-actor[key];
      actor[key]+=t*Math.atan2(Math.sin(delta),Math.cos(delta));
    }
  }
  if(out.actors.some(x=>x.kind==='beacon'))out.beacons=out.actors.filter(x=>x.kind==='beacon');
  return out;
}
function snapshot(f,m,w,flash){
  // Construct the complete frame in one pass. Adding dozens of properties
  // by name made every retained snapshot a pair of large hash tables.
  const jet={pos:f.pos.clone(),rot:f.rot.clone(),ground:f.ground,boomAge:f.boomAge,
    boomArmed:f.boomArmed,waveOrigin:f.waveOrigin,waveTime:f.waveTime,wavePower:f.wavePower,
    novaTime:f.novaTime,novaKick:f.novaKick,gearFailure:f.gearFailure,gearSide:f.gearSide,rebound:f.rebound,
    deckDeparture:f.deckDeparture,surface:f.surface,failure:f.failure,crashed:f.crashed,grounded:f.grounded,
    gearTarget:f.gearTarget,hook:f.hook,caughtWire:f.caughtWire,arrest:f.arrest,panels:f.panels,
    skinSeed:f.skinSeed,skinMask:f.skinMask,brakeMask:f.brakeMask,losses:f.losses,flameout:f.flameout,
    dry:f.dry,landRate:f.landRate,landingSurface:f.landingSurface,
    strike:f.strike,strikeRoll:f.strikeRoll,scrapeSide:f.scrapeSide,
    leftLoaded:f.leftLoaded,rightLoaded:f.rightLoaded,noseLoaded:f.noseLoaded,
    settling:f.settling,
    heave:f.heave||0,leftStrut:f.leftStrut||0,rightStrut:f.rightStrut||0,
    noseStrut:f.noseStrut||0,skid:f.skid||0,scrape:f.scrape||0,
    slip:f.slip||0,yawRate:f.yawRate||0,groundPitch:f.groundPitch||0,
    groundBank:f.groundBank||0,
    strut:f.strut||0,time:f.time||0,speed:f.speed||0,g:f.g||0,aoa:f.aoa||0,pitch:f.pitch||0,roll:f.roll||0,
    yaw:f.yaw||0,gear:f.gear||0,hookExtension:f.hookExtension||0,brake:f.brake||0,stall:f.stall||0,
    vapor:f.vapor||0,fuel:f.fuel||0,sonicBuild:f.sonicBuild||0,distance:f.distance||0,climb:f.climb||0,
    alt:f.alt||0,agl:f.agl||0,ias:f.ias||0,mach:f.mach||0,burner:f.burner||0,throttle:f.throttle||0,
    engine:f.engine||0,damage:f.damage||0,roughness:f.roughness||0,impact:f.impact||0,buffet:f.buffet||0,
    touch:f.touch||0,density:f.density||0,steer:f.steer||0,skinWear:f.skinWear||0,lever:f.lever||0,
    crashTime:f.crashTime||0,pressure:f.pressure||0,strain:f.strain||0,gDose:f.gDose||0,greyout:f.greyout||0,
    overG:f.overG||0,load:f.load||0,pull:f.pull||0,breakup:f.breakup||0,relight:f.relight||0};
  const tankers=m.tankers?.map(t=>({pos:t.pos.clone(),rot:t.rot.clone(),nozzle:t.nozzle.clone(),boom:t.boom,connected:t.connected}));
  const foes=m.foes?.map(pair);
  // Lock state survives target changes, without retaining live actors or
  // their missile guidance objects for the full duration of the tape.
  const airTracks=m.airTracks?.map(({id,pos,lock,selected,away,label,ready,wait})=>
    ({id,pos:pos.clone(),lock,selected,away,label,ready,wait}));
  const op={tankers,foes,airTracks,target:m.target?.clone(),sensor:m.sensor?.clone(),lead:m.lead?.clone(),blast:m.blast?.clone(),burst:m.burst?.clone(),blastAge:m.blastAge,
    drop:m.drop&&{...m.drop},prediction:m.prediction&&{...m.prediction,point:m.prediction.point.clone()},
    storyFlight:actorFrame(m.storyFlight),opposition:actorFrame(m.opposition),
    rescue:recovery(m.rescue),incoming:incoming(m.incoming),manualShots:m.manualShots?.map(pair),impacts:m.impacts?.slice(),
    loadout:m.loadout&&{...m.loadout},foe:foes?foes[0]:pair(m.foe),tower:pair(m.tower),
    path:m.path.map(v=>v.clone()),rotation:m.rotation.clone(),ships:m.ships?.map(pair),rockets:m.rockets.map(pair),bomb:pair(m.bomb),
    id:m.id,text:m.text,warning:m.warning,code:m.code,index:m.index,shots:m.shots,lock:m.lock,armed:m.armed,
    phase:m.phase,active:m.active,ready:m.ready,aim:m.aim,weather:m.weather,cue:m.cue,ratio:m.ratio,
    exposure:m.exposure,tracking:m.tracking,track:m.track,data:m.data,stage:m.stage,radar:m.radar,
    button:m.button,focus:m.focus,hold:m.hold,turn:m.turn,station:m.station,riverHeight:m.riverHeight,
    offset:m.offset,sandbox:m.sandbox,enemies:m.enemies,targets:m.targets,air:m.air,targetId:m.targetId,
    wingman:m.wingman,threat:m.threat,flares:m.flares,kills:m.kills,hits:m.hits,tags:m.tags,dodges:m.dodges,
    groundBlast:m.groundBlast,blastMotion:m.blastMotion,blastStore:m.blastStore,burstStore:m.burstStore,burstTime:m.burstTime,
    bombMiss:m.bombMiss,burstGround:m.burstGround,burstWater:m.burstWater,freeAim:m.freeAim,
    cooldown:m.cooldown,wrecks:m.wrecks,surfaceLabel:m.surfaceLabel,practiceFires:m.practiceFires,
    novaBlasts:m.novaBlasts};
  const sky={
    sun:w.sun.clone(),sunlight:w.sunlight.clone(),haze:w.haze.clone(),ambient:w.ambient.clone(),
    zenith:w.zenith.clone(),
    base:w.base||0,gold:w.gold||0,mist:w.mist||0,rain:w.rain||0,wet:w.wet||0,storm:w.storm||0,
    cloud:w.cloud||0,fog:w.fog||0,variable:w.variable||0,night:w.night||0};
  return {jet,op,sky,flash,t:timeAt(f)};
}
// Keep direct field access here and in snapshot so the engine can use
// stable property offsets on both sides of the replay.
function sampleJet(f,a,b,t){
  f.boomArmed=a.boomArmed;f.waveOrigin=a.waveOrigin;f.waveTime=a.waveTime;f.wavePower=a.wavePower;
  f.novaTime=a.novaTime;f.novaKick=a.novaKick;f.gearFailure=a.gearFailure;f.gearSide=a.gearSide;
  f.rebound=a.rebound;f.deckDeparture=a.deckDeparture;f.surface=a.surface;f.failure=a.failure;
  f.crashed=a.crashed;f.grounded=a.grounded;f.gearTarget=a.gearTarget;f.hook=a.hook;f.caughtWire=a.caughtWire;
  f.arrest=a.arrest;f.panels=a.panels;f.skinSeed=a.skinSeed;f.skinMask=a.skinMask;f.brakeMask=a.brakeMask;
  f.losses=a.losses;f.flameout=a.flameout;f.dry=a.dry;f.landRate=a.landRate;f.landingSurface=a.landingSurface;
  f.strike=a.strike;f.strikeRoll=a.strikeRoll;f.scrapeSide=a.scrapeSide;
  f.leftLoaded=a.leftLoaded;f.rightLoaded=a.rightLoaded;f.noseLoaded=a.noseLoaded;
  f.settling=a.settling;
  f.heave=blend(a.heave,b.heave,t);f.leftStrut=blend(a.leftStrut,b.leftStrut,t);
  f.rightStrut=blend(a.rightStrut,b.rightStrut,t);f.noseStrut=blend(a.noseStrut,b.noseStrut,t);
  f.skid=blend(a.skid,b.skid,t);f.scrape=blend(a.scrape,b.scrape,t);
  f.slip=blend(a.slip,b.slip,t);f.yawRate=blend(a.yawRate,b.yawRate,t);
  f.groundPitch=blend(a.groundPitch,b.groundPitch,t);f.groundBank=blend(a.groundBank,b.groundBank,t);
  f.strut=blend(a.strut,b.strut,t);f.time=blend(a.time,b.time,t);f.speed=blend(a.speed,b.speed,t);
  f.g=blend(a.g,b.g,t);f.aoa=blend(a.aoa,b.aoa,t);f.pitch=blend(a.pitch,b.pitch,t);
  f.roll=blend(a.roll,b.roll,t);f.yaw=blend(a.yaw,b.yaw,t);f.gear=blend(a.gear,b.gear,t);
  f.hookExtension=blend(a.hookExtension,b.hookExtension,t);f.brake=blend(a.brake,b.brake,t);
  f.stall=blend(a.stall,b.stall,t);f.vapor=blend(a.vapor,b.vapor,t);f.fuel=blend(a.fuel,b.fuel,t);
  f.sonicBuild=blend(a.sonicBuild,b.sonicBuild,t);f.distance=blend(a.distance,b.distance,t);
  f.climb=blend(a.climb,b.climb,t);f.alt=blend(a.alt,b.alt,t);f.agl=blend(a.agl,b.agl,t);
  f.ias=blend(a.ias,b.ias,t);f.mach=blend(a.mach,b.mach,t);f.burner=blend(a.burner,b.burner,t);
  f.throttle=blend(a.throttle,b.throttle,t);f.engine=blend(a.engine,b.engine,t);
  f.damage=blend(a.damage,b.damage,t);f.roughness=blend(a.roughness,b.roughness,t);
  f.impact=blend(a.impact,b.impact,t);f.buffet=blend(a.buffet,b.buffet,t);f.touch=blend(a.touch,b.touch,t);
  f.density=blend(a.density,b.density,t);f.steer=blend(a.steer,b.steer,t);
  f.skinWear=blend(a.skinWear,b.skinWear,t);f.lever=blend(a.lever,b.lever,t);
  f.crashTime=blend(a.crashTime,b.crashTime,t);f.pressure=blend(a.pressure,b.pressure,t);
  f.strain=blend(a.strain,b.strain,t);f.gDose=blend(a.gDose,b.gDose,t);f.greyout=blend(a.greyout,b.greyout,t);
  f.overG=blend(a.overG,b.overG,t);f.load=blend(a.load,b.load,t);f.pull=blend(a.pull,b.pull,t);
  f.breakup=blend(a.breakup,b.breakup,t);f.relight=blend(a.relight,b.relight,t);
}
function sampleMission(m,a){
  m.id=a.id;m.text=a.text;m.warning=a.warning;m.code=a.code;m.index=a.index;m.shots=a.shots;m.lock=a.lock;
  m.armed=a.armed;m.phase=a.phase;m.active=a.active;m.ready=a.ready;m.aim=a.aim;m.weather=a.weather;
  m.cue=a.cue;m.ratio=a.ratio;m.exposure=a.exposure;m.tracking=a.tracking;m.track=a.track;m.data=a.data;
  m.stage=a.stage;m.radar=a.radar;m.button=a.button;m.focus=a.focus;m.hold=a.hold;m.turn=a.turn;
  m.station=a.station;m.riverHeight=a.riverHeight;m.offset=a.offset;m.sandbox=a.sandbox;m.enemies=a.enemies;
  m.targets=a.targets;m.air=a.air;m.targetId=a.targetId;m.wingman=a.wingman;m.threat=a.threat;
  m.flares=a.flares;m.kills=a.kills;m.hits=a.hits;m.tags=a.tags;m.dodges=a.dodges;m.groundBlast=a.groundBlast;
  m.blastMotion=a.blastMotion;m.blastStore=a.blastStore;m.burstStore=a.burstStore;m.burstTime=a.burstTime;m.bombMiss=a.bombMiss;
  m.burstGround=a.burstGround;m.burstWater=a.burstWater;m.freeAim=a.freeAim;m.cooldown=a.cooldown;
  m.wrecks=a.wrecks;m.surfaceLabel=a.surfaceLabel;m.practiceFires=a.practiceFires;m.novaBlasts=a.novaBlasts;
}
function transition(out,a,b,t){
  if(!a)return null;
  if(!out||out.store!==a.store||out.serial!==a.serial||out.id!==a.id||!!a.rot!==!!out.rot)out=pair(a);
  if(a.hdg!=null)Object.assign(out,{hdg:a.hdg,disabled:a.disabled,hitTime:a.hitTime,speed:a.speed,servicePhase:a.servicePhase,gear:a.gear,burner:a.burner,fuel:a.fuel});
  const next=b&&b.id===a.id&&b.serial===a.serial&&b.store===a.store&&(b.age==null||b.age>=a.age)&&a.pos.distanceToSquared(b.pos)<600*600?b:a;
  if(a.rot)out.rot.slerpQuaternions(a.rot,next.rot??a.rot,t);
  out.pos.lerpVectors(a.pos,next.pos,t);
  if(a.age!=null)out.age=blend(a.age,next.age,t);
  return out;
}
// The lead aircraft can switch and a round can disappear from the front
// of a salvo. Sample by persistent ID so the remaining missile keeps its
// mesh and wake and a designation never slides between nearby aircraft.
function sampleList(out,a,b,t,key){
  if(!a)return null;
  if(!a.length){if(out)out.length=0;return out||[]}
  return a.map((item,i)=>{
    const id=item[key];
    const pose=out?.[i]?.[key]===id?out?.[i]:out?.find(p=>p[key]===id);
    const next=b?.[i]?.[key]===id?b?.[i]:b?.find(p=>p[key]===id);
    const value=transition(pose,item,next,t);
    if(item.lock!=null){
      value.lock=next&&item.away===next.away?blend(item.lock,next.lock,t):item.lock;
      value.away=item.away;value.selected=item.selected;value.label=item.label;value.ready=item.ready;value.wait=item.wait;
    }
    return value;
  });
}
function notes(a,b){
  if(!a)return '';
  const j=b.jet,k=a.jet;
  const pilot=b.op.rescue,last=a.op.rescue;
  if(pilot){
    if(!last)return pilot.voluntary?'Manual ejection':'Ejection';
    if(pilot.status!==last.status)return pilot.status==='safe'?'Safe landing':pilot.status==='cut'?(pilot.deploy<1?'Recovery skipped':'Canopy cut'):'Pilot lost';
    if(pilot.deploy>=.45&&last.deploy<.45)return 'Canopy';
    return '';
  }
  if(b.op.tankers?.some((v,i)=>v.connected&&!a.op.tankers?.[i]?.connected))return 'Tanker contact';
  if(!k.crashed&&j.crashed)return 'Impact';
  if(b.op.loadout?.droppedAt>=0&&a.op.loadout?.droppedAt<0)return 'Tanks away';
  if(b.op.shots>a.op.shots)return b.op.id===5||b.op.air||b.op.rockets.length?'Launch':'Release';
  if(a.op.loadout?.reloadAt&&b.op.loadout?.reloadAt===0)return 'Reload';
  if(a.op.incoming?.hostile&&!b.op.incoming){
    if(b.op.dodges>a.op.dodges)return 'Dodge';
    if(b.op.tags>a.op.tags)return 'Missile hit';
  }
  if(b.op.burst&&(b.op.burstTime!==a.op.burstTime||!a.op.burst))return 'Miss';
  if(b.op.blastAge<a.op.blastAge&&b.op.id===5&&b.op.groundBlast)return 'Drone impact';
  if(b.op.blastAge<a.op.blastAge||b.op.impacts?.at(-1)?.time>a.jet.time)return 'Hit';
  if(b.op.incoming&&!a.op.incoming)return 'Incoming';
  if(b.op.dodges>a.op.dodges)return 'Dodge';
  if(b.op.tags>a.op.tags)return 'Missile hit';
  if(b.op.flares?.at(-1)?.time>a.jet.time)return 'Flares';
  if(j.boomAge<k.boomAge)return 'Mach 1';
  if(!k.grounded&&!k.rebound&&j.grounded)return 'Touchdown';
  if(!k.deckDeparture&&j.deckDeparture)return 'Off deck';
  if((k.grounded||k.deckDeparture)&&!j.grounded&&!j.rebound&&!j.deckDeparture)return 'Liftoff';
  if(b.flash>.3&&a.flash<b.flash)return 'Lightning';
  if(j.losses>k.losses)return 'Damage';
  if(j.panels>k.panels&&!k.panels)return 'Wing skin';
  if(!k.flameout&&j.flameout)return 'Flameout';
  if(k.flameout&&!j.flameout)return 'Relight';
  if(j.g>=7&&k.g<7)return 'High G';
  if(b.op.id===6&&b.op.phase===2&&a.op.phase!==2)return 'Photo';
  return '';
}
export function recorder(){
  return recording([]);
}
function recording(frames){
  const ring=Array(capacity);
  let first=0,n=frames.length;
  for(let i=0;i<n;i++)ring[i]=frames[i];
  const get=i=>ring[(first+i)%capacity];
  const movie={jet:{pos:position(),rot:new Quaternion(),forward:position(),right:position(),up:position()},
    op:{rotation:new Quaternion(),path:[],rockets:[]},sky:weather(0)};
  function record(f,m,w,flash,force=false){
    const t=timeAt(f),prev=n?get(n-1):null;
    if(prev&&t<=prev.t)return;
    if(prev&&!force&&t-prev.t<.039&&prev.jet.crashed===f.crashed&&prev.jet.boomAge<=f.boomAge&&
      prev.op.rescue?.status===m.rescue?.status&&!(prev.op.rescue?.deploy<.45&&m.rescue?.deploy>=.45)&&
      prev.op.loadout?.droppedAt===m.loadout?.droppedAt&&prev.op.loadout?.reloadAt===m.loadout?.reloadAt&&
      prev.op.loadout?.selectedStore===m.loadout?.selectedStore&&prev.op.freeAim===m.freeAim&&
      prev.op.air===m.air&&prev.op.rockets.length===m.rockets.length&&
      prev.op.airTracks?.length===m.airTracks?.length&&prev.op.airTracks?.find(a=>a.selected)?.id===m.airTracks?.find(a=>a.selected)?.id&&
      prev.op.manualShots?.length===m.manualShots?.length&&prev.jet.waveTime===f.waveTime&&
      sameIncoming(prev.op.incoming,m.incoming)&&prev.op.flares===m.flares&&
      prev.jet.strike===f.strike&&prev.jet.skinMask===f.skinMask&&prev.jet.brakeMask===f.brakeMask&&
      flash<=prev.flash&&prev.op.shots===m.shots&&f.panels===prev.jet.panels&&f.losses===prev.jet.losses&&prev.op.blastAge<=m.blastAge&&f.grounded===prev.jet.grounded)return;
    while(n&&(n===capacity||get(0).t<t-limit)){ring[first]=undefined;first=(first+1)%capacity;n--}
    const now=snapshot(f,m,w,flash);
    now.note=notes(prev,now);
    ring[(first+n++)%capacity]=now;
  }
  function events(){
    const found=[];
    for(let i=1;i<n;i++){
      const p=get(i);
      if(p.note&&(p.note==='Launch'||!found.length||p.note!==found.at(-1).name||p.t-found.at(-1).t>1.12))found.push({t:p.t,name:p.note});
    }
    return found;
  }
  function sample(now){
    if(!n)return null;
    let low=0,high=n-1;
    while(low<high){
      const i=(low+high+1)>>1;
      if(get(i).t<=now)low=i;else high=i-1;
    }
    const a=get(low),b=get(Math.min(n-1,low+1)),t=clamp((now-a.t)/Math.max(.0001,b.t-a.t));
    const {jet:f,op:m,sky:w}=movie;
    sampleJet(f,a.jet,b.jet,t);
    // The next snapshot can already contain the expanding shockwave.
    // Keep the cone intact right up to that event, including slow replays.
    if(b.jet.boomAge<a.jet.boomAge&&a.jet.sonicBuild>0)f.sonicBuild=blend(a.jet.sonicBuild,1,t);
    f.ground=a.jet.ground;f.boomAge=a.jet.boomAge+t*(b.jet.time-a.jet.time);
    f.pos.lerpVectors(a.jet.pos,b.jet.pos,t);
    f.rot.slerpQuaternions(a.jet.rot,b.jet.rot,t);
    f.forward.set(0,0,-1).applyQuaternion(f.rot);
    f.right.set(1,0,0).applyQuaternion(f.rot);
    f.up.set(0,1,0).applyQuaternion(f.rot);
    f.elevation=Math.asin(clamp(f.forward.y,-1,1));
    f.bank=Math.atan2(-f.right.y,f.up.y);
    f.heading=Math.atan2(f.forward.x,-f.forward.z);
    for(const k of colors)w[k].copy(a.sky[k]).lerp(b.sky[k],t);
    for(const k of weatherValues)w[k]=blend(a.sky[k],b.sky[k],t);
    w.sun.normalize();
    sampleMission(m,a.op);
    if(a.op.tankers){
      m.tankers??=[];
      m.tankers.length=a.op.tankers.length;
      for(const [i,x] of a.op.tankers.entries()){
        const y=b.op.tankers?.[i]||x;
        const v=m.tankers[i]??={pos:position(),rot:new Quaternion(),nozzle:position()};
        v.pos.lerpVectors(x.pos,y.pos,t);v.rot.slerpQuaternions(x.rot,y.rot,t);
        v.nozzle.lerpVectors(x.nozzle,y.nozzle,t);
        v.boom=blend(x.boom,y.boom,t);v.connected=x.connected;
      }
    }else m.tankers=undefined;
    m.storyFlight=sampleActors(a.op.storyFlight,b.op.storyFlight,t);
    m.opposition=sampleActors(a.op.opposition,b.op.opposition,t);
    m.incoming=sampleIncoming(m.incoming,a.op.incoming,b.op,t);
    m.rescue=sampleRecovery(m.rescue,a.op.rescue,b.op.rescue,t);
    m.drop=a.op.drop;m.prediction=a.op.prediction;m.impacts=a.op.impacts;
    m.manualShots=a.op.manualShots?.length?sampleList(m.manualShots,a.op.manualShots,b.op.manualShots,t,'serial'):null;
    m.loadout=f.loadout=a.op.loadout&&{...a.op.loadout};
    if(a.op.loadout?.droppedAt!==b.op.loadout?.droppedAt)f.fuel=a.jet.fuel;
    m.foes=sampleList(m.foes,a.op.foes,b.op.foes,t,'id');
    m.foe=m.foes?m.foes[0]||null:transition(m.foe,a.op.foe,b.op.foe,t);
    m.airTracks=sampleList(m.airTracks,a.op.airTracks,b.op.airTracks,t,'id');
    m.tower=transition(m.tower,a.op.tower,b.op.tower,t);
    m.path=a.op.path;
    for(const k of ['target','sensor','blast','burst','lead']){
      const x=a.op[k],y=b.op[k];
      // Explosions are stationary records. Nearby consecutive hits must
      // never blend into a moving origin while scrubbing the tape.
      if(k==='blast'||k==='burst'){
        m[k]=x?(m[k]||position()).copy(x):null;
        continue;
      }
      const source=x&&a.op.airTracks?.find(track=>track.pos.equals(x));
      const contact=source&&m.airTracks.find(track=>track.id===source.id);
      m[k]=contact?(m[k]||position()).copy(contact.pos):
        x?(m[k]||position()).lerpVectors(x,y&&x.distanceToSquared(y)<40000?y:x,t):null;
    }
    if(m.foes&&m.foe?.rot)m.rotation.copy(m.foe.rot);
    else m.rotation.slerpQuaternions(a.op.rotation,b.op.rotation,t);
    m.blastAge=a.op.blastAge+(b.jet.time-a.jet.time)*t;
    m.rockets=sampleList(m.rockets,a.op.rockets,b.op.rockets,t,'serial');
    if(a.op.ships){
      m.ships??=[];
      m.ships.length=a.op.ships.length;
      for(let i=0;i<a.op.ships.length;i++)m.ships[i]=transition(m.ships[i],a.op.ships[i],b.op.ships?.[i],t);
    }else m.ships=null;
    m.bomb=transition(m.bomb,a.op.bomb,b.op.bomb,t);
    movie.flash=blend(a.flash,b.flash,t);movie.t=now;
    return movie;
  }
  // Hold only a few seconds of immutable samples for a mission highlight.
  // The main recorder continues overwriting its slots on long missions.
  function excerpt(from,to){
    const kept=[];
    for(let i=0;i<n;i++){
      const entry=get(i);
      if(entry.t>to)break;
      if(entry.t>=from)kept.push(entry);
    }
    return recording(kept);
  }
  return {record,sample,events,excerpt,trace(start,end,visit){
      for(let i=0;i<n;i++){const entry=get(i);if(entry.t>end)break;if(entry.t>=start)visit(entry.jet,entry.sky)}
    },clear(){ring.fill(undefined);first=n=0},
    get start(){return n?get(0).t:0},get end(){return n?get(n-1).t:0}};
}
