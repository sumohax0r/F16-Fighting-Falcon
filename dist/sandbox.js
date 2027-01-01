// Free Flight contacts are optional. Once enabled, their weapons are live.
import {handoffDelay} from './air-tracks.js';
import {addContact,designate,removeContact,setPair} from './duel-pair.js';
import {contact,strikeAirframe} from './contact.js';
import {burstMotion} from './burst-motion.js';
import {practiceBase,disableBase} from './practice-bases.js';
import {carrier} from './airfields.js';
import {windSites} from './vessels.js';
import {riverWater} from './terrain.js';
import {survey,remaining,weaponRail,missileSpec} from './payload.js';
import {Euler,Quaternion} from './three.module.js';
import {waterContact,splash} from './impact-surface.js';
import {blastSite} from './pressure.js';
import {clamp,damp,position,headingText,NM} from './flight.js';
import {aimAt,flyMissile,launch,visible} from './operations.js';
import {releaseCue,flyBomb,sail,laserCue} from './drops.js';
import {registerImpact} from './practice.js';
import {damageReporter} from './ga-damage.js';
import {difficultyTier,duelSkill,hostileTrack} from './difficulty.js';
import {trafficHeight} from './skyline-plan.js';
// Tracks check the skyline and relief. Only short flight segments need
// to instantiate forest tiles and hit individual trunks and crowns.
import {traceScenery,traceBuildings} from './settlements.js';
import {stepNpcService} from './npc-service.js';

const {abs,sin,cos,atan2,hypot,min,max}=Math;
const delta=position(),probe=position(),pose=new Euler(0,0,0,'YXZ');
const horizontal=(a,b)=>hypot(a.x-b.x,a.z-b.z);
const angle=a=>atan2(sin(a),cos(a));
const ammo=(m,air)=>m.loadout?.[air?'missiles':'bombs']||0;
const serviceLabels={return:'Returning to base',approach:'Landing',refuel:'Resupplying',launch:'Taking off',rejoin:'Rejoining'};
function select(m,air){
  m.air=air;m.observing=false;m.target=m.sensor=m.lead=m.drop=null;
  m.aim=m.ratio=0;m.ready=m.action=false;m.button=m.code=m.text='';
}
export function configureSandbox(m,settings={}){
  if(m.id!==0)return m;
  if(settings.difficulty!==undefined)m.difficulty=difficultyTier(settings.difficulty);
  const enemies=!!settings.enemies,targets=!!settings.targets;
  const type=['land','sea','bases'].includes(settings.targetType)?settings.targetType:'mixed';
  const paired=enemies&&!m.online&&settings.wingman===true;
  if(m.enemies===enemies&&m.targets===targets&&m.targetType===type&&paired===!!m.wingman)return m;
  setPair(m,paired);
  if(!targets||m.targetType!==type){
    m.ships=m.tower=m.site=m.bomb=m.drop=null;m.nextSite=m.sites=0;m.firstSea=undefined;
    m.surfaceLabel='';m.targetType=type;
  }
  m.enemies=enemies;m.targets=targets;m.sandbox=enemies||targets;
  m.kills??=0;m.hits??=0;m.dodges??=0;m.tags??=0;
  m.lockBreaks??=0;m.launchesFaced??=0;
  m.threat??=0;m.switchTarget=false;
  m.flares??=[];m.incoming??=null;
  if(!enemies){
    m.foe=null;m.rockets.length=0;m.threat=m.nextJet=0;
    m.flares=[];m.incoming=null;
  }
  if(!m.sandbox){m.blast=null;m.blastAge=Infinity}
  if(!m.freeAim&&!m.rockets.length&&!m.bomb)select(m,enemies);
  return m;
}

export function practiceRecap(m,records){
  if(m?.id!==0||m.online||!m.enemies)return null;
  const key='practice-evaded-'+m.difficulty,best=Number(records[key])||0;
  const improved=m.dodges>best;
  if(improved)records[key]=m.dodges;
  const hit=m.lastMissileHit;
  let tip=m.dodges?'Evade '+(max(best,m.dodges)+1)+' missiles in one flight to beat your record.':
    m.lockBreaks?'Turn back toward the jet and hold for a lock.':'Bank and pull as the lock builds to prevent a launch.';
  if(hit){
    const response=hit.response==null?'No hard maneuver':hit.response===0?'Already maneuvering':'Maneuver at '+hit.response.toFixed(1)+' s';
    tip=response+' · Hit at '+hit.elapsed.toFixed(1)+' s after launch. Bank hard and pull as soon as you hear the missile warning.';
  }
  return {improved,summary:'Locks broken '+m.lockBreaks+' · Missiles evaded '+m.dodges+'/'+m.launchesFaced+
    ' · '+(improved?'New best ':'Best ')+max(best,m.dodges),tip};
}

// The first jet enters just off the nose, subsequent passes from either
// flank. Check sight lines to avoid putting a ridge between both aircraft.
function spawnJet(f,m,ground,slot=0){
  const side=(m.wingman?slot:(m.passes||0)%2)?-1:1;
  m.passes=(m.passes||0)+1;
  const easy=m.difficulty===0;
  // The first pair enters in a loose formation. The two aircraft are
  // separate tracks in one view, including when the pilot is flying level.
  const formation=m.wingman&&m.passes<=2;
  const flank=formation?.042:m.passes===1?(easy?.031:.067):(easy?.16:.39)+.1*cos(m.passes*2.7);
  const range=formation?3430+100*slot:3280+504*sin(m.passes*2.1);
  let score=Infinity,hdg=0;
  const pos=position();
  for(const k of [1,-1,0,2,-2,3,-3]){
    const h=f.heading+side*(flank+.093*k);
    const x=sin(h),z=-cos(h);
    let y=max(180,f.alt+clamp(f.forward.y*range,-450,450)+side*48);
    for(let j=1;j<=30;j++){
      const u=j/24;
      const floor=ground(f.pos.x+x*range*u,f.pos.z+z*range*u);
      y=max(y,f.alt+(floor+min(160,95*u)-f.alt)/min(u,1));
    }
    const cost=y+abs(k-(formation?0:1))*90;
    if(cost<score){
      score=cost;hdg=h;pos.set(f.pos.x+x*range,min(y,max(4300,f.alt+800)),f.pos.z+z*range);
    }
  }
  // Enter on a closing course. Give the pilot time to look around
  // before the jet can build a lock of its own.
  hdg+=Math.PI+(formation||m.passes===1?0:side*.19);
  const jet={pos,hdg,side,age:0,turn:0,pitch:0,speed:clamp(f.speed-19,152,595),scan:0,floor:0,cool:10,evasion:0,breakAge:10,breakSide:side,
    ammo:4};
  if(m.wingman){jet.formation=formation;addContact(m,jet,slot);return}
  m.foe=jet;m.threat=0;
  if(m.air){m.aim=0;m.ready=false}
}
const flightPaths=new WeakMap();
function flyJet(f,m,dt,play,toast,ground,j=m.foe){
  const p=j.pos,skill=duelSkill(m.difficulty),rotation=j.rot||m.rotation;
  j.age+=dt;
  if(!flightPaths.has(ground))flightPaths.set(ground,(x,z)=>trafficHeight(x,z,ground(x,z)));
  const floor=flightPaths.get(ground),previous=j.servicePhase;
  if(stepNpcService(j,dt,floor,f.pos,ground)){
    if(!m.wingman||j===m.attacker){m.threat=0;m.attacker=null}
    j.evasion=j.commit=0;j.cool=5;j.warning=j.confirmed=false;
    j.breakAge=10;j.scan=0;j.separated=false;
    if(!f.grounded&&j.servicePhase==='return'&&previous!=='return'){
      const base=j.sortie.field===carrier?'carrier':'airfield';
      const reason=j.serviceReason==='ammo'?'Jet out of missiles':j.serviceReason==='fuel'?'Jet low on fuel':'Jet breaking off';
      toast(reason+'  ·  Returning to '+base+' for resupply');
    }
    if(!f.grounded&&previous==='rejoin'&&!j.servicePhase){
      toast('Jet rearmed  ·  Bearing '+headingText(atan2(p.x-f.pos.x,f.pos.z-p.z))+'°');
    }
    rotation.setFromEuler(pose.set(j.pitch,-j.hdg,-Math.atan(j.turn*j.speed/9.81)));
    if(j.servicePhase==='lost'){
      const pos=p.clone().setY(max(0,ground(p.x,p.z)));
      const scale=clamp(j.speed/270,.36,.85);
      if(waterContact(pos,ground))splash(m,pos,f.time,'aircraft',undefined,scale);
      else{
        const motion=burstMotion(rotation,j.speed);
        if(!m.online)blastSite(pos,30*scale,f.time,'aircraft',null,false,motion?.velocity);
        (m.impacts??=[]).push({kind:'ground',store:'aircraft',pos,time:f.time,motion,scale});
      }
      removeContact(m,j,f.time);
    }
    return;
  }
  const d=horizontal(f.pos,p),bearing=atan2(f.pos.x-p.x,p.z-f.pos.z);
  // Retain the same track and stores while the jet turns back under power.
  if(d>6900&&!j.separated){
    j.separated=true;
    toast('Separation gained  ·  Jet beyond 3.7 NM');
  }else if(d<5500&&j.separated){
    j.separated=false;
    toast('Jet closing  ·  Bearing '+headingText(bearing+Math.PI)+'°');
  }
  const error=angle(bearing-j.hdg);
  // Stay fast in a tail chase. When the pilot falls off the tail, roll
  // back in for a tag instead of leading them away at full throttle.
  const ahead=(p.x-f.pos.x)*f.forward.x+(p.z-f.pos.z)*f.forward.z;
  const pursued=ahead>d*.98&&cos(error)<-.52;
  const chase=j.age>6.4&&d>370&&!(pursued&&j.age<11.5);
  // A negative age is the pilot's delay after hearing a warning.
  j.breakAge+=dt;
  const evading=j.breakAge>=0&&j.breakAge<2.8;
  // Even an expert is limited by the airframe in a sustained break.
  const effort=min(1.05,skill.evade);
  const evade=evading?j.breakSide*min(.6,83*effort/j.speed)*(j.breakAge<1.84?1:-.82):0;
  const turnLimit=min(.39,101/j.speed)*skill.turn;
  // Keep a readable gap between the silhouettes on the first approach.
  // A lock still provokes a full-strength break from either wing.
  const weave=j.formation&&j.age<6.4?.036:.124;
  const rate=evading?evade:chase?clamp(error*1.43*skill.turn,-turnLimit,turnLimit):weave*j.side*sin(j.age*1.15+.3)*min(1,skill.evade);
  j.turn=damp(j.turn,rate,(evading?7.2:2.7)/skill.reaction,dt);
  j.hdg+=j.turn*dt;
  // Approach at a small speed difference, then defend the gap when a
  // faster pursuer closes. A hard reversal trades speed for turn radius.
  const pressure=clamp((1150-d+3*max(0,f.speed-j.speed))/700);
  const pace=evading?f.speed+48*skill.evade:chase?f.speed*(1.14-.27*clamp((abs(error)-.65)/2)):
    f.speed-19+pressure*58;
  const speed=damp(j.speed,clamp(pace,152,625),evading||pressure>.15?1.36:.96,dt);
  j.speed+=clamp(speed-j.speed,-42*dt,34*dt);
  const x=sin(j.hdg),z=-cos(j.hdg);
  j.scan-=dt;
  if(j.scan<=0){
    j.scan=.12;j.floor=-.65;
    for(let i=1;i<=14;i++){
      const s=i*75;
      j.floor=max(j.floor,atan2(floor(p.x+x*s,p.z+z*s)+125-p.y,s));
    }
  }
  const climb=atan2(max(155,f.alt+80*sin(.5*j.age))-p.y,max(540,d));
  j.pitch=damp(j.pitch,clamp(max(j.floor,evading?(j.breakAge<1.64?.22:-.13)*effort:climb),-.47,.78),2.95,dt);
  const step=j.speed*dt;
  p.x+=x*step*cos(j.pitch);p.z+=z*step*cos(j.pitch);
  p.y=max(p.y+step*sin(j.pitch),floor(p.x,p.z)+72,95);
  rotation.setFromEuler(pose.set(j.pitch,-j.hdg,-Math.atan(j.turn*j.speed/9.81)));
  j.cool-=dt;
  if(f.grounded||m.incoming||j.ammo===0)return;
  // Only one hostile controls the warning and launch channel at a time.
  // Selection with T has no effect on who is pressing the attack.
  if(m.wingman&&(m.attacker&&m.attacker!==j||f.time<m.nextAttack))return;
  // The final half second is a committed launch. Do not let an ordinary
  // bank or the opponent's own jink cancel a confirmed warning. A ridge
  // or a genuine departure from the seeker envelope still defeats it.
  const committed=j.confirmed===true;
  const bearingError=abs(angle(atan2(f.pos.x-p.x,p.z-f.pos.z)-j.hdg));
  const range=horizontal(p,f.pos);
  const inView=range>(committed?100:370)&&range<(committed?2800:2450)&&
    bearingError<(committed?.62:.31)&&abs(p.y-f.alt)<(committed?.56:.34)*range;
  const seen=j.cool<=0&&inView&&visible(p,f.pos,ground,Math.ceil(range/36))&&!traceBuildings(p,f.pos);
  const load=max(abs(f.g*sin(f.bank)),abs(f.g-1));
  j.evasion=!committed&&j.warning&&load>4.6*skill.turn?j.evasion+dt:0;
  const tracking=committed?seen:seen&&!evading&&chase;
  const pods=f.loadout?.inner==='jammer'?remaining(f.loadout,'inner',f.losses):0;
  const lockRate=.29*skill.aim/(1+.2*pods),penalty=committed?1:1-.35*clamp((load-1.1)/3.5);
  if(committed&&!seen||j.evasion>.42)j.commit=0;
  else j.commit=clamp((j.commit||0)+dt*(tracking?lockRate*penalty:-.92));
  if(m.wingman)m.attacker=j.commit>0?j:null;
  m.threat=hostileTrack(j.commit,1/lockRate);
  j.confirmed=m.threat===1;
  if(!j.warning&&m.threat>=.32){j.warning=true;play('alert')}
  if(j.commit===1){
    j.cool=6*skill.fireDelay;j.warning=j.confirmed=false;m.threat=j.commit=0;
    if(m.wingman){m.attacker=null;m.nextAttack=f.time+j.cool}
    j.ammo--;
    m.incoming=enemyRound(f,m,j);
    m.launchesFaced++;
    play('alert');
  }else if(j.warning&&m.threat===0){
    j.cool=3*skill.fireDelay;j.warning=false;m.lockBreaks++;
    if(m.wingman)m.nextAttack=f.time+j.cool;
    toast('Lock broken  ·  No launch');
  }
}

// Incoming rounds use their own serial space so a hit never
// resolves a player weapon or redirects the hold-to-follow camera.
const nose=position(0,0,-1),steer=position(),previous=position(),relative=position(),step=position();
function enemyRound(f,m,j){
  const serial=m.hostileSerial=(m.hostileSerial||0)-1;
  const start=position(serial%2?3.15:-3.15,-.58,.4).applyQuaternion(j.rot||m.rotation).add(j.pos);
  const velocity=f.pos.clone().sub(start),distance=velocity.length();
  const closing=max(0,-velocity.dot(f.forward)*f.speed/distance);
  const duration=min(clamp(distance/680,2.25,3.5),distance/(420+closing));
  velocity.divideScalar(duration).addScaledVector(f.forward,f.speed);
  const skill=duelSkill(m.difficulty);
  // A trainee's first pass is a little off centre. Holding a straight
  // line still costs airframe damage, and allows a corrected follow-up.
  const bias=m.difficulty===0&&j.ammo===3?f.right.clone().multiplyScalar(j.side*5.5):null;
  const rot=new Quaternion().setFromUnitVectors(nose,steer.copy(velocity).normalize());
  return {hostile:true,serial,time:f.time,age:0,duration,start,pos:start.clone(),rot,velocity,bias,skill,urbanCover:true,
    origin:f.pos.clone(),course:f.forward.clone(),last:f.pos.clone()};
}

// Integrate one pass against the moving jet. The bounded course correction
// can follow a cruise turn but can't snap around after a hard reversal.
export function advanceEnemy(f,shot,ground,decoy){
  const elapsed=f.time-shot.time;
  const age=elapsed>=shot.duration-1e-8?shot.duration:max(0,elapsed),dt=age-shot.age;
  if(dt<=0)return '';
  const remaining=shot.duration-shot.age,frame=elapsed-shot.age;
  previous.copy(shot.pos);
  steer.subVectors(shot.last,previous);
  if(shot.bias)steer.add(shot.bias);
  steer.multiplyScalar(1/max(.001,remaining))
    .addScaledVector(f.forward,f.speed).sub(shot.velocity);
  // A sharp turn forces the seeker to coast. Flares keep it coasting
  // after roll-out. A last-second roll without displacement is too late.
  const load=max(abs(f.g*sin(f.bank)),abs(f.g-1));
  const authority=decoy?0:1-clamp((load/shot.skill.aim-1.05)/.8);
  steer.clampLength(0,dt*shot.skill.missileTurn*authority);
  shot.velocity.add(steer);
  shot.rot.setFromUnitVectors(nose,delta.copy(shot.velocity).normalize());
  shot.age=age;
  // Sweep both paths over the same time interval, including slow frames.
  step.copy(shot.velocity).multiplyScalar(dt);
  relative.subVectors(previous,shot.last);
  delta.subVectors(shot.last,f.pos).multiplyScalar(dt/max(dt,frame)).add(step);
  const closest=-relative.dot(delta)/max(1e-9,delta.lengthSq());
  const t=clamp(closest);
  const near=relative.addScaledVector(delta,t).lengthSq()<=8*8;
  const end=near?t:1;
  // A jet slipping behind a solid wall can take cover. Stop the shot at
  // the facing surface, never on the far side of the building.
  if(shot.urbanCover){
    const obstacle=traceScenery(previous,shot.pos.copy(previous).addScaledVector(step,end));
    if(obstacle){
      shot.pos.copy(obstacle);shot.object=obstacle.kind;
      return 'ground';
    }
  }
  const samples=max(1,Math.ceil(step.length()*end/10));
  for(let i=1;i<=samples;i++){
    shot.pos.copy(previous).addScaledVector(step,end*i/samples);
    const h=max(0,ground(shot.pos.x,shot.pos.z));
    if(shot.pos.y<=h){
      shot.pos.y=h;
      return waterContact(shot.pos,ground)?'water':'ground';
    }
  }
  shot.last.copy(f.pos);
  if(near){
    // The proximity fuse can trip one frame before the closest approach.
    // Rate severity by the crossing offset, not the distance at frame end.
    relative.addScaledVector(delta,max(0,closest-t));
    shot.offset=relative.length();
    shot.side=Math.sign(relative.dot(f.right))||1;
    return 'hit';
  }
  if(age>=shot.duration||delta.dot(relative)>0&&t===0)return 'miss';
  return '';
}

function defend(f,m,play,toast,ground){
  const shot=m.incoming;
  if(!shot||f.time<shot.time)return;
  // Measure the first substantial stick deflection after input smoothing,
  // regardless of whether it came from touch, controller or keyboard.
  if(shot.response==null&&max(abs(f.roll),abs(f.pitch))>=.35)shot.response=f.time-shot.time;
  const result=advanceEnemy(f,shot,ground,m.flares.at(-1)?.time>=shot.time);
  if(!result){
    // Require an active high-G break for every pair during a confirmed
    // lock. Keep release poses and the array immutable for replay.
    const hard=f.g>=6||f.g<=-2.6;
    const since=f.time-(m.flares.at(-1)?.time??-Infinity);
    if(hard&&since>=1.05){
      m.flares=[...m.flares,{time:f.time,pos:f.pos.clone(),vel:f.forward.clone().multiplyScalar(f.speed),
        right:f.right.clone(),up:f.up.clone(),forward:f.forward.clone()}];
    }
    return;
  }
  const kind=result==='water'||result==='ground'?result:'air';
  if(shot.object){
    const impact=registerImpact(f,m,{...shot,store:'missile'},ground,()=>{});
    impact.hostile=true;
  }else (m.impacts??=[]).push({kind,hostile:true,serial:shot.serial,time:f.time,pos:shot.pos.clone(),
    sea:kind==='water',store:'missile',scale:kind!=='air'?.49:result==='hit'?.72:.26});
  m.incoming=null;
  if(result!=='hit'){
    m.dodges++;play('gate');
    toast('Missile evaded  ·  '+m.dodges+' of '+m.launchesFaced);
  }else{
    m.tags++;
    m.lastMissileHit={response:shot.response,elapsed:f.time-shot.time};
    const direct=shot.offset<=3.25;
    strikeAirframe(f,shot.side,direct?1:.4+.32*clamp((8-shot.offset)/4.75),direct);
    if(f.damage>=1){
      f.failure='Shot down by an enemy missile.';
      f.surface='air';f.crashed=true;
      m.threat=m.aim=0;m.ready=m.action=false;m.button='';
      play('impact');
    }else{
      play('break');
      toast('Missile hit  ·  Airframe '+Math.round(100*(1-f.damage))+'%',3);
    }
  }
}

// A vessel needs room for the entire hull, even at an oblique angle.
// Check new water just beyond the bow as she sails toward the coast.
function lane(x,z,hdg,ground){
  const s=sin(hdg),c=cos(hdg);
  for(const side of [-16,0,16]){
    const u=x+c*side,v=z+s*side,h=ground(u,v);
    if(h>-4||riverWater(u,v,h)||abs(u-carrier.x)<66*carrier.scale&&abs(v-carrier.z)<carrier.halfLength+50)return false;
  }
  return true;
}
function placement(x,z,y,sea,hdg,ground){
  if(riverWater(x,z,y))return Infinity;
  if(sea){
    if(y>-6||windSites.some(([a,b])=>hypot(a-x,b-z)<150))return Infinity;
    for(let d=-100;d<=100;d+=25)
      if(!lane(x+d*sin(hdg),z-d*cos(hdg),hdg,ground))return Infinity;
    return 0;
  }
  if(y<16||x> -3000&&x<3950&&z> -10600&&z<8300||hypot(x-7100,z-850)<200)return Infinity;
  let slope=0;
  for(const u of [x-15,x,x+15])for(const v of [z-15,z,z+15]){
    const h=ground(u,v);
    if(abs(h-y)>10||riverWater(u,v,h))return Infinity;
    slope=max(slope,abs(h-y));
  }
  return slope;
}

// Prefer an unobstructed attack run near the nose. When a pilot explicitly
// requests land from far offshore, search progressively farther inland.
// This runs on acquisition, never on the per-frame guidance path.
function findSite(f,m,ground,type){
  let best=Infinity,site=null;
  const side=m.sites%2?-1:1;
  const approach=m.sites===1?0:.54+.08*cos(m.sites*2.1);
  const distances=[4630,3840,5480,3010,6100,7200,8450,9400,11000,12500,14500,16000,18000,21500,26000,32000];
  for(const dist of distances){
    const penalty=abs(dist-4630)*(dist<=6100?.062:.115);
    if(dist>6100&&penalty>=best)break;
    for(let i=0;i<48;i++){
      const step=Math.ceil(i/2);
      const turn=side*(i%2?1:-1)*(step<=11?step*.073:.803+(step-11)*(Math.PI-.803)/13);
      const hdg=f.heading+approach*side+turn,x=f.pos.x+sin(hdg)*dist,z=f.pos.z-cos(hdg)*dist;
      const cost=abs(turn)*460+penalty;
      if(cost>=best)continue;
      const y=ground(x,z),sea=y<0;
      if(type==='land'&&sea||type==='sea'&&!sea)continue;
      const slope=placement(x,z,y,sea,hdg+.75,ground);
      if(!Number.isFinite(slope))continue;
      probe.set(x,max(0,y)+(sea?18:23),z);
      const score=cost+11*slope+(!visible(f.pos,probe,ground,72)?600:0)+max(0,probe.y+65-f.alt)*.27;
      if(score<best){
        best=score;
        site={pos:position(x,max(0,y),z),aim:probe.clone(),hdg:hdg+.75,disabled:false,hitTime:-90,sea,
          retask:max(9800,dist+3500)};
      }
    }
  }
  return site;
}

function spawnSite(f,m,ground){
  m.sites++;
  let type=m.targetType;
  if(type==='mixed'&&m.site?.disabled){
    // Let the first local contact decide which route to follow.
    m.firstSea??=!!m.site.sea;
    type=m.site.base?(m.firstSea?'sea':'land'):m.site.sea===m.firstSea?(m.firstSea?'land':'sea'):'bases';
  }
  const site=type==='bases'?practiceBase(f,m):findSite(f,m,ground,type);
  m.site=site;m.ships=site?.sea?[site]:null;
  m.tower=site&&!site.sea&&!site.base?site:null;
  m.surfaceLabel=site?.base==='red'?'CARRIER':site?.base?'HANGAR':site?.sea?'SHIP':site?'RADAR':'';
  m.nextSite=f.time+3;
}

function retask(f,site){
  if(!site)return true;
  if(site.disabled)return f.time-site.hitTime>6;
  if(site.base)return false;
  const d=horizontal(site.pos,f.pos);
  site.retask=min(site.retask??9800,max(9800,d+3500));
  return d>site.retask;
}

function impact(f,m,hit,play,toast){
  const bomb=m.bomb;
  m.bomb=null;m.rockets.length=0;m.ready=false;m.aim=0;
  if(!hit){m.code='MISS';m.text=bomb?'Missed  ·  Circle back':'Shot missed  ·  Reacquire';toast(m.text);return}
  m.blastStore=bomb?.store;m.blast=(bomb?.pos||m.target).clone();m.blastAge=0;m.groundBlast=!m.air;
  m.blastMotion=m.air?burstMotion(m.foe?.rot??m.rotation,m.foe?.speed):null;
  if(m.air){
    if(m.foe?.pos===m.target)damageReporter(m)?.('air');
    m.foe=null;m.nextJet=f.time+4.6;m.threat=0;m.kills++;
  }else{
    // A manual projectile can have reached this same site first.
    if(m.site.base)disableBase(m,f.time,m.blast);
    else if(!m.site.disabled){
      damageReporter(m)?.(m.site.sea?'ship':'radar');
      m.site.disabled=true;m.site.hitTime=f.time;m.hits++;
    }
  }
  m.target=null;m.sensor=m.blast;m.code='HIT';m.text=m.air?'Jet down':m.site.base==='red'?'Carrier deck hit':m.site.base?'Hangar destroyed':'Target disabled';
  m.ratio=1;if(m.air)play('splashDrone');toast(m.text);
}

// The primary sight and the second contact use identical acquisition,
// obstruction and evasion rules. Only the displayed sight plays a tone.
function trackJet(f,m,jet,track,dt,play,ground,d,facing,acquired,framed=false){
  const p=jet.pos,empty=!ammo(m,true);
  const skill=duelSkill(m.difficulty);
  const spec=missileSpec(m.loadout?.[weaponRail(m.loadout,true)]);
  const aligned=facing>cos((acquired?skill.playerHold:skill.playerCone)*Math.PI/180);
  const close=d<225,far=d>skill.playerRange*(spec.range??1);
  const seen=aligned&&!far&&(framed?!!track.sensor:visible(f.pos,p,ground,32)&&!traceBuildings(f.pos,p));
  if(seen&&!empty)track.sensor=p;
  const cue=empty?'No missiles':far?'Close in':close?'Circle back':
    !aligned?'Turn toward jet':!seen?'Terrain masking target':'';
  if(!empty)track.button='Fire';
  const {reaction}=skill,before=track.aim;
  aimAt(f,track,dt,!cue,skill.playerLock*(spec.lock??1),play);
  // Skilled pilots react to a partial track. A novice hesitates even
  // after a lock, giving a new player a chance to fire.
  const threshold=.5+.5*reaction;
  const warned=reaction<1?before<threshold&&track.aim>=threshold:track.ready&&!acquired;
  if(warned&&!jet.servicePhase&&jet.breakAge>=3.65){
    jet.breakAge=min(0,1-reaction);
    jet.breakSide=abs(jet.turn)>.23?-Math.sign(jet.turn):sin(jet.hdg-f.heading)>=0?1:-1;
    jet.scan=0;
  }
  track.ratio=track.aim;track.code=empty?'OUT':track.ready?'LOCK':'SEEK';
  const status=serviceLabels[jet.servicePhase];
  track.text=(status||jet.track?.label||'Jet')+'  ·  '+(cue||(track.ready?'Locked  ·  Fire':'Hold for lock'));
  return cue;
}

function engage(f,m,dt,play,toast,ground){
  const air=m.air,jet=m.foe?.pos,site=m.site&&!m.site.disabled?m.site.aim:null;
  m.target=(air?jet:site)||null;m.lead=(air?site:jet)||null;
  const acquired=m.ready;
  m.button='';m.ready=false;m.sensor=null;
  if(!m.target){
    m.aim=0;m.ratio=0;m.code='SCAN';m.text=air?'Scanning for jets':'Scanning for targets';
    return;
  }
  const p=m.target,d=f.pos.distanceTo(p),range=horizontal(p,f.pos);
  const camera=survey(f),empty=!ammo(m,air);
  const facing=air?delta.subVectors(p,f.pos).normalize().dot(f.forward):0;
  const framed=camera&&(air?d<2.1*NM&&facing>.9:range<5.5*NM);
  if(framed&&visible(f.pos,p,ground,air?32:72)&&(!air||!traceBuildings(f.pos,p)))m.sensor=p;
  // Camera-only tracking can identify a contact without arming a weapon.
  if(empty&&camera){
    m.code='R-3';m.drop=null;m.aim=m.ratio=0;
    m.text=m.sensor?'R-3  ·  '+(air?'Jet':m.site.base==='red'?'Carrier':m.site.base?'Hangar':m.site.sea?'Ship':'Radar')+' in view':'R-3  ·  Keep contact in view';
    return;
  }
  if(!air){
    const far=range>4.2*NM;
    const cue=empty?'No bombs':far?'Close in':f.alt-p.y<70?'Climb above target':
      f.alt-p.y>2450?'Descend closer to target':!(framed?m.sensor:visible(f.pos,p,ground,72))?'Terrain masking target':'';
    if(empty){m.text=cue;m.code='OUT';m.drop=null;m.aim=m.ratio=0;return}
    if(!cue)m.sensor=p;
    m.button='Release';m.ready=acquired;
    releaseCue(f,m,play,cue,dt);
    m.ratio=m.aim;
    if(m.action){
      if(m.ready)launch(f,m,false,play);
      else toast(cue||'Wait for the green release cue');
    }
    return;
  }
  const cue=trackJet(f,m,m.foe,m,dt,play,ground,d,facing,acquired,framed);
  if(m.action){
    if(m.ready)launch(f,m,air,play);
    else toast(cue||'Hold for lock');
  }
}

// contact() remembers last frame's relative motion. Sharing that history
// would test collisions along an imaginary line joining the two aircraft.
const contactHistory=new WeakMap();
function movePair(f,m,dt,play,toast,ground){
  if(!f.grounded)for(let slot=0;slot<2;slot++){
    if(f.time>=m.returns[slot]&&!m.foes.some(j=>j.slot===slot))spawnJet(f,m,ground,slot);
  }
  if(f.grounded)m.attacker=null;
  for(let i=m.foes.length-1;i>=0;i--){
    const jet=m.foes[i];
    if(f.grounded){jet.warning=jet.confirmed=false;jet.evasion=jet.commit=0}
    flyJet(f,m,dt,play,toast,ground,jet);
    if(jet.servicePhase==='lost')continue;
    if(contactHistory.get(jet)?.rotation!==jet.rot)contactHistory.set(jet,{rotation:jet.rot,rockets:[]});
    const history=contactHistory.get(jet);
    if(!contact(f,history,jet,dt,play,toast))continue;
    m.blastMotion=burstMotion(jet.rot,jet.speed);
    removeContact(m,jet,f.time);
    m.hit=m.blast=history.blast;m.blastAge=0;m.groundBlast=false;
    m.action=m.switchTarget=false;
  }
  if(m.foe)m.rotation.copy(m.foe.rot);
}

// The missile keeps following the actor it had at release. Leave campaign
// and analytics hooks on the real mission while each shot gets its turn.
function rounds(f,m,dt,play,toast,ground){
  for(let i=0;i<m.rockets.length;){
    const shot=m.rockets[i],jet=shot.track;
    const result=flyMissile(f,m,dt,ground,shot,jet.pos);
    if(!result){i++;continue}
    m.rockets.splice(i,1);
    jet.track.away=false;
    if(m.pendingHandoff===jet.id)m.pendingHandoff=null;
    if(result==='hit'){
      shot.impactPos=jet.pos.clone();
      m.blast=shot.impactPos;m.blastAge=0;m.groundBlast=false;m.blastStore=shot.store;
      m.blastMotion=burstMotion(jet.rot,jet.speed);
      (m.impacts??=[]).push({kind:'air',serial:shot.serial,store:shot.store,pos:m.blast,time:f.time,scale:1,motion:m.blastMotion});
      removeContact(m,jet,f.time,4.6);
      m.kills++;damageReporter(m)?.('air');
      play('splashDrone');toast('Jet down');
    }else{
      shot.impactPos=m.burst;
      if(shot.groundHit)registerImpact(f,m,shot,ground,toast);
      if(!m.burstWater)play('airBurst');
    }
  }
}

function resetTracks(m){
  for(const track of m.airTracks){
    track.ready=track.selected=false;
    track.aim=track.lock=0;
  }
}

// Cycle the two contacts in slot order, then the surface target. A bomb
// run waits for airborne missile cameras to finish their current pass.
function cyclePair(m,f,play){
  m.pendingHandoff=null;
  const other=m.foes[1],surface=m.targets&&!m.rockets.length&&(ammo(m,false)||survey(f));
  if(!m.air){
    if(!ammo(m,true)&&!survey(f))return;
    select(m,true);
    if(other?.slot===0)designate(m,other);
  }else if(surface&&(!other||m.foe.slot===1)){
    select(m,false);m.observing=!ammo(m,false);
  }else if(other){
    designate(m,other);m.action=false;m.ready=false;
  }else return;
  play('select');
}

const quiet=()=>{};
function displayTrack(f,m,play){
  const tr=m.foe.track,away=tr.away;
  const waiting=f.time+1e-7<m.nextAirLaunch;
  const ready=!waiting&&!away&&tr.ready;
  if(ready&&!m.ready)play('locked');
  m.target=tr.pos;m.sensor=away?tr.pos:tr.sensor;
  m.aim=m.ratio=tr.lock;
  m.ready=ready;
  m.button=away?'':tr.button;
  m.code=away?'AWAY':waiting?'COOL':tr.code;
  m.text=away?'Missile away':waiting?'Next jet  ·  '+(m.nextAirLaunch-f.time).toFixed(1)+' s':tr.text;
}

function engagePair(f,m,dt,play,toast,ground){
  if(m.switchTarget)cyclePair(m,f,play);
  else if(m.targets&&!m.rockets.length&&!ammo(m,m.air)&&ammo(m,!m.air)&&!m.observing)
    select(m,!m.air);
  if(!m.air||!m.foe||!ammo(m,true)&&!m.rockets.length){
    resetTracks(m);engage(f,m,dt,play,toast,ground);return;
  }
  m.lead=m.site&&!m.site.disabled?m.site.aim:null;
  for(const jet of m.foes){
    const tr=jet.track;
    tr.selected=jet===m.foe;
    if(tr.away)continue;
    tr.aim=tr.lock;tr.sensor=null;tr.button='';
    const d=f.pos.distanceTo(jet.pos),facing=delta.subVectors(jet.pos,f.pos).normalize().dot(f.forward);
    tr.cue=trackJet(f,m,jet,tr,dt,quiet,ground,d,facing,tr.ready);
    tr.lock=tr.aim;
  }
  const other=m.foes[1];
  if(m.pendingHandoff===m.foe.id&&other&&!other.track.away&&!other.track.cue){
    designate(m,other);m.pendingHandoff=null;
  }
  displayTrack(f,m,play);
  if(!m.action)return;
  if(!m.ready){toast(m.code==='COOL'?'Wait for launch cue':m.foe.track.cue||'Hold for lock');return}
  const jet=m.foe;
  launch(f,m,true,play);
  jet.track.away=true;jet.track.ready=false;jet.track.lock=0;
  m.nextAirLaunch=f.time+handoffDelay;
  // Never arm or expend the next round on the launch press itself.
  const next=m.foes[1];
  if(ammo(m,true)&&next&&!next.track.away){
    if(!next.track.cue)designate(m,next);
    else m.pendingHandoff=jet.id;
  }
  displayTrack(f,m,play);
}

export function sandbox(f,m,dt,play,toast,ground){
  m.blastAge+=dt;
  if(m.bombMiss)m.burstAge+=dt;
  const ship=m.site;
  if(ship?.sea){
    if(!ship.disabled&&ship.speed!==0&&!lane(ship.pos.x+110*sin(ship.hdg),ship.pos.z-110*cos(ship.hdg),ship.hdg,ground))ship.speed=0;
    sail(ship,dt,f.time);
  }
  const flying=m.rockets.length||m.bomb;
  if(m.flares.length&&f.time-m.flares[0].time>5)m.flares=m.flares.filter(pair=>f.time-pair.time<=5);
  if(f.grounded){
    m.incoming=null;m.threat=0;
    if(m.foe){m.foe.warning=m.foe.confirmed=false;m.foe.evasion=m.foe.commit=0}
  }
  if(m.wingman){
    movePair(f,m,dt,play,toast,ground);
    if(f.crashed)return;
    if(m.rockets.length)rounds(f,m,dt,play,toast,ground);
    if(f.grounded||m.freeAim||m.bomb)resetTracks(m);
  }
  if(f.grounded&&(!flying||m.wingman&&!m.bomb)){
    // A landing pauses hostile fire, not a pursuing fighter's flight or fuel use.
    if(m.foe&&!m.wingman)flyJet(f,m,dt,play,toast,ground);
    m.button='';m.text='Take off to begin';m.ready=false;m.aim=m.ratio=m.threat=0;
    m.sensor=m.drop=null;m.action=m.switchTarget=false;return;
  }
  if(m.wingman){
    if(!f.grounded)defend(f,m,play,toast,ground);
    if(f.crashed)return;
  }else if(m.enemies){
    if(!m.foe&&f.time>=(m.nextJet||0))spawnJet(f,m,ground);
    if(m.foe)flyJet(f,m,dt,play,toast,ground);
    if(!f.grounded)defend(f,m,play,toast,ground);
    if(f.crashed)return;
    if(m.foe&&contact(f,m,m.foe,dt,play,toast)){
      m.blastMotion=burstMotion(m.foe.rot??m.rotation,m.foe.speed);
      m.foe=null;m.nextJet=f.time+5;m.threat=0;
      if(m.air){m.target=null;m.sensor=m.blast}else m.lead=null;
      if(m.bomb)m.sensor=m.target;
      m.switchTarget=false;
      return;
    }
  }
  if(m.targets&&!m.bomb&&f.time>=(m.nextSite||0)&&retask(f,m.site))spawnSite(f,m,ground);
  if(m.freeAim){
    // Keep a passive surface marker for a visual release without giving
    // the manual missile or impact pipper a lock.
    m.lead=m.site&&!m.site.disabled?m.site.aim:null;
    m.action=m.switchTarget=false;
    return;
  }
  if(m.wingman&&!m.bomb){
    engagePair(f,m,dt,play,toast,ground);
  }else if(flying){
    const shot=m.bomb||m.rockets[0];
    m.code='AWAY';m.text=m.bomb?'Bomb away':'Missile away';m.sensor=m.target;
    if(m.bomb){
      const result=flyBomb(f,m,dt,ground);
      m.ratio=clamp(shot.age/shot.time);
      m.text=shot.blind?'Guidance lost':shot.lost>.3?'Turn back to guide':
        (shot.time-shot.age<2?'Bomb away':'Keep target ahead')+'  ·  '+max(0,shot.time-shot.age).toFixed(1)+' s';
      laserCue(m,shot);
      if(result)impact(f,m,result==='hit',play,toast);
    }else{
      const result=flyMissile(f,m,dt,ground);
      m.ratio=clamp(shot.age/5);
      if(result==='miss'){
        // Bomb hits and misses already go through pressure(). A guided
        // missile striking the terrain needs the same site as a manual one.
        if(shot.groundHit)registerImpact(f,m,shot,ground,toast);
        if(!m.burstWater)play('airBurst');
      }
      if(result)impact(f,m,result==='hit',play,toast);
    }
  }else if(!m.target&&m.blastAge<2.35&&!m.switchTarget){
    m.sensor=m.blast;
  }else{
    if(m.enemies&&m.targets){
      const observe=m.switchTarget&&survey(f),auto=!ammo(m,m.air)&&!(m.observing&&survey(f));
      if(observe||(auto||m.switchTarget)&&ammo(m,!m.air)){
        select(m,!m.air);m.observing=observe&&!ammo(m,m.air);play('select');
      }else if(m.switchTarget)toast(m.air?'No bombs':'No missiles');
    }
    engage(f,m,dt,play,toast,ground);
  }
  m.action=m.switchTarget=false;
}
