// The client flies its own jet. The room owns NPCs, opponents, lock time,
// launches, contacts, scoring and life transitions. Units match Flight.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {gradeRoutes} from '../dist/regional-roads.js';
import {gradeCities,trafficHeight} from '../dist/skyline-plan.js';
import {serviceAt,airport,carrier,catapults,gearY,onDeck} from '../dist/airfields.js';
import {serviceSeconds,loadedRounds} from '../dist/ground-crew.js';
import {difficultyTier,duelSkill,hostileTrack} from '../dist/difficulty.js';
import {advanceLock} from '../dist/seeker.js';
import {handoffDelay} from '../dist/air-tracks.js';
import {stepNpcService} from '../dist/npc-service.js';
import {cutDelay,beaconDelay,lossDelay,cutHoldSeconds,seatSeconds,deploySeconds,fallScale,fastestFallTime,maxDescentSeconds} from '../dist/rescue-limits.js';
import {AirContest} from './air-contest.mjs';
import {limits,reloadTime,returnGrace} from '../dist/air-contest.js';
import {BaseBattle} from './base-battle.mjs';
import {MatchDamage} from './match-damage.mjs';
const magazine=4,bombCapacity=2;

const {abs,atan2,cos,floor,hypot,max,min,round,sin}=Math;
const clamp=(x,a,b)=>min(b,max(a,x));
const dist=(a,b)=>hypot(...a.map((x,i)=>x-b[i]));
const across=(delta,axis)=>{
  const along=delta.reduce((n,x,i)=>n+x*axis[i],0);
  return delta.map((x,i)=>x-along*axis[i]);
};
const unit=v=>{const length=hypot(...v)||1;return v.map(x=>x/length)};
const direction=([x,y,z,w])=>[-2*(x*z+y*w),2*(x*w-y*z),2*(x*x+y*y)-1];
function attitude(heading,pitch=0,bank=0){
  const x=pitch/2,y=-heading/2,z=bank/2;
  return [sin(x)*cos(y)*cos(z)+cos(x)*sin(y)*sin(z),
    cos(x)*sin(y)*cos(z)-sin(x)*cos(y)*sin(z),
    cos(x)*cos(y)*sin(z)-sin(x)*sin(y)*cos(z),
    cos(x)*cos(y)*cos(z)+sin(x)*sin(y)*sin(z)];
}
const rounded=(a,n=10)=>a.map(x=>round(x*n)/n);
const sec=x=>round(x*100)/100;
const repeatDelay=3;
const secondsLeft=delay=>Math.ceil(max(0,delay-1e-7)*100)/100;
// Keep the full cooldown for repeat shots, base attacks and a depleted
// magazine. Only a different aircraft can use the shorter launch spacing.
function airDelay(a,id,time){
  if(!id||!a.cooldown||!a.ammo||!a.airShots?.size)return a.cooldown;
  const since=time-(a.airShots.get(id)??-Infinity);
  const wait=max(repeatDelay-since,a.cooldown-repeatDelay+handoffDelay);
  return wait<1e-7?0:wait;
}
const validVector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const between=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
// Aircraft can fly out over open water beyond the terrain survey.
// Keep a generous numeric bound for long sorties.
const horizontalLimit=102400*128;

// The user's aircraft is already scored and out of combat while the pilot
// descends. Only the server starts or finishes a recovery timer. Clients
// without a canopy simulation retain their original airborne life cycle.
const reportWindow=3;
function launchPoint(a){
  // Stable slots in two staggered files. Even a full squadron can restart
  // together without sharing a stand or running out of catapult track.
  const side=a.slot%2?-1:1,row=floor(a.slot/2);
  if(a.team==='red'){
    const rail=catapults[side>0?1:0];
    return [carrier.x+rail.x,carrier.y+gearY,carrier.z+rail.z+row*35*carrier.scale];
  }
  return [airport.x+12*side,airport.y+gearY,1465-row*42];
}
function validCanopy(r){
  return r&&['descending','safe','lost','cut'].includes(r.status)&&validVector(r.pos,3)&&
    abs(r.pos[0])<=horizontalLimit&&abs(r.pos[2])<=horizontalLimit&&between(r.pos[1],-100,60100)&&
    (r.brake===undefined||between(r.brake,0,1))&&(r.flare===undefined||between(r.flare,0,1))&&
    (r.time===undefined||between(r.time,0,3600))&&(r.openAt==null||between(r.openAt,0,3600))&&
    (r.dive===undefined||between(r.dive,0,1))&&(r.freefall===undefined||typeof r.freefall==='boolean')&&
    (!r.freefall||(r.deploy===0&&r.openAt==null))&&
    (r.cutting===undefined||typeof r.cutting==='boolean')&&(r.status!=='cut'||r.cutting===true)&&
    between(r.deploy,0,1)&&between(r.heading,-1000,1000)&&between(r.bank,-Math.PI,Math.PI);
}
// Closest point on a swept segment. Avoid skipping a canopy between two
// network samples, even when a jet or projectile travels many metres.
function crosses(a,b,p,radius){
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
  const u=p[0]-a[0],v=p[1]-a[1],w=p[2]-a[2];
  const t=clamp((x*u+y*v+z*w)/(x*x+y*y+z*z||1),0,1);
  return (x*t-u)**2+(y*t-v)**2+(z*t-w)**2<=radius*radius;
}

// The compressed game survey is decoded once. Keep just the maximum
// elevation in each 100 m tile (2 MiB) for visibility and NPC clearance.
export function relief(file){
  const bytes=gunzipSync(readFileSync(file),{maxOutputLength:48*1024*1024});
  const terrain=new Int16Array(1024*1024),row=new Int16Array(4096);
  let cursor=0,runway;
  for(let z=0;z<4096;z++){
    const base=(z>>2)*1024,prior=base-1024;
    let delta=0;
    for(let x=0;x<4096;x++){
      let v=bytes[cursor++];
      if(v===255)v=bytes[cursor++]|bytes[cursor++]<<8;
      delta+=(v>>>1)^-(v&1);
      const y=row[x]+=delta,index=base+(x>>2);
      if(y>terrain[index])terrain[index]=y;
      // Shared vertices contribute to both adjoining 100 m cells.
      const left=(x>>2)-1;
      if(x&&!(x&3))terrain[base+left]=max(terrain[base+left],y);
      if(z&&!(z&3)){
        const north=prior+(x>>2);
        terrain[north]=max(terrain[north],y);
        if(x&&!(x&3))terrain[prior+left]=max(terrain[prior+left],y);
      }
    }
    if(z===2448)runway=row[1688];
  }
  if(runway!==35||![0,1,4].includes((bytes.length-cursor)/1048576))throw new Error('Incomplete terrain survey');
  gradeCities(terrain,1024,100,402,612);
  gradeRoutes(terrain,1024,100,402,612);
  return (x,z)=>{
    const i=floor(x/100)+402,j=floor(z/100)+612;
    return i<0||j<0||i>=1024||j>=1024?0:terrain[j*1024+i];
  };
}

export const scenarios={
  low:[0,480,1800],
  high:[-3550,6300,-5100],
  sea:[-33000,1250,5000]
};
export const separations=[2000,4000,8000,12000,16000,24000];
export const maxPilots=10,maxAI=25,aiRespawns=[0,3,5,10,15,30,60,120];
const awareness=8,spawnSpeed=221;
// A shot retains a fraction of its launch error, crossing drift and
// unanticipated turn. Co-op pilots learn to compensate for each in turn.
// Human opponents always use the same seeker, independent of room skill.
const versusPilot={pointing:.07,crossing:.07,turn:1};
const versusNpc=[
  {pointing:.026,crossing:.022,turn:.44},
  {pointing:.032,crossing:.030,turn:.64},
  {pointing:.037,crossing:.034,turn:.72},
  {pointing:.044,crossing:.038,turn:.68}
];
const fromNpc=[
  {pointing:.090,crossing:.080,turn:1.16,predict:0},
  {...versusPilot,predict:.3},
  {pointing:.050,crossing:.060,turn:.92,predict:.45},
  {pointing:.036,crossing:.045,turn:.84,predict:.55}
];
// Estimate the turn from adjacent chords of the actual flight path.
// Measuring distance instead of packet arrival time tolerates jitter and
// duplicate poses. A roll in place cannot deploy an effective decoy.
function breakTurn(s,b,offset){
  const step=dist(b.pos,s.sample);
  if(step<max(16,b.speed*.13))return;
  const course=unit(b.pos.map((x,i)=>x-s.sample[i]));
  if(s.previous){
    const acceleration=2*dist(course,s.previous)*b.speed*b.speed/(step+s.step);
    // Retain the largest excursion during a hard break. The seeker takes
    // time to recover even if a reversal brings the jet back on course.
    if(acceleration>=42&&hypot(...offset)>hypot(...s.decoy))s.decoy=offset;
  }
  s.sample=[...b.pos];s.step=step;s.previous=course;
}
export class Match{
  constructor(room,ground){
    this.match=room.match;this.ground=ground;
    this.trafficFloor=(x,z)=>trafficHeight(x,z,ground(x,z));this.time=0;
    this.actors=new Map();this.events=[];this.shots=[];this.serial=0;
    this.damage=new MatchDamage();
    this.cityStrikes=this.damage.city;
    this.descending=new Set();
    this.won=false;this.paused=false;
    this.tier=difficultyTier(room.difficulty);
    this.skill=duelSkill(this.tier);
    this.aiLockSeconds=2.4*this.skill.fireDelay;
    this.aiRespawn=aiRespawns.includes(room.aiRespawn)?room.aiRespawn:5;
    this.scores={blue:0,red:0};
    this.mode=room.mode;this.origin=scenarios[room.scenario];this.separation=room.separation;
    this.contest=Object.hasOwn(limits,room.mode)?new AirContest(room.mode,this.origin):null;
    this.battle=room.mode==='teams'?new BaseBattle():null;
    for(const player of room.players.values())this.#addActor(player);
    if(room.mode==='coop'){
      // Freeze AI strength at launch. Bandits start opposite their pilots,
      // with additional flights distributed across the whole formation.
      const pilots=Array.from(this.actors.keys());
      const count=Number.isInteger(room.aiCount)&&between(room.aiCount,1,maxAI)?room.aiCount:pilots.length;
      for(let i=0;i<count;i++){
        const bandit=this.#addActor({id:'npc'+i,name:'Bandit '+(i+1),team:'red'},true);
        bandit.assignment=pilots[i%pilots.length];
      }
    }
  }
  canJoin(){
    if(this.won)return false;
    let pilots=0;
    for(const a of this.actors.values())if(!a.npc)pilots++;
    return pilots<maxPilots;
  }
  addPilot(player){
    if(!this.canJoin()||!player?.id||this.actors.has(player.id))return false;
    if(player.team!=='blue'&&(player.team!=='red'||this.mode==='coop'))return false;
    this.#addActor(player);
    return true;
  }
  #addActor({id,name,team},npc=false){
    // Keep every surviving pilot's runway or catapult slot, even mid-rescue.
    const others=[...this.actors.values()],taken=new Set();
    for(const a of others)if(a.team===team)taken.add(a.slot);
    let slot=0;
    while(taken.has(slot))slot++;
    const [x,y,z]=this.origin,blue=team==='blue',offset=Math.ceil(slot/2)*(slot%2?1:-1);
    const side=blue?1:-1,sx=x+offset*140,sz=z+side*(this.separation/2+abs(offset)*92);
    // At 24 km the red approach crosses a ridge on the low map.
    // Check each 100 m survey tile along the initial straight flight.
    let height=max(y+abs(offset)*22,this.ground(sx,sz)+270);
    for(let d=100;d<=Math.ceil(spawnSpeed*awareness/100)*100;d+=100)
      height=max(height,this.ground(sx,sz-side*d)+220);
    const spawn={pos:[sx,height,sz],hdg:blue?0:180,speed:spawnSpeed,throttle:.62};
    // A jet may have flown into a vacant formation slot during play.
    while(others.some(a=>a.alive&&dist(a.pos,spawn.pos)<80))spawn.pos[1]+=100;
    const actor={id,name,team,npc,slot,spawn,life:0,kills:0,deaths:0,seq:0};
    this.actors.set(id,actor);this.reset(actor);
    return actor;
  }
  reset(a){
    if(!a.npc)Object.assign(a,{ammo:magazine,service:0,refills:0,base:null,rearm:null,
      secondary:new Map(),airShots:new Map()});
    else Object.assign(a,{ammo:magazine,fuel:undefined,servicePhase:'',sortie:null,pitch:0,
      engagementTime:0,engagementDistance:0,serviceReason:''});
    if(this.battle)a.bombs=bombCapacity;
    a.warning=null;a.breakAt=-Infinity;a.lastIncoming=-Infinity;a.interceptor=null;
    this.descending.delete(a);
    const relaunch=!!(!this.contest&&a.recovery&&a.life),heading=relaunch?0:a.spawn.hdg*Math.PI/180;
    Object.assign(a,{relaunch,canopy:null,protectedUntil:0,pos:relaunch?launchPoint(a):[...a.spawn.pos],
      heading,rot:attitude(heading),speed:relaunch?0:a.spawn.speed,
      life:a.life+1,alive:true,respawn:0,gear:relaunch?1:0,burner:0,target:null,designated:null,
      lock:0,cooldown:0,updated:null,credit:160,turn:0,npcReadyAt:this.time+awareness});
  }
  remove(id){
    this.descending.delete(this.actors.get(id));
    this.actors.delete(id);
    this.shots=this.shots.filter(s=>s.from!==id&&s.to!==id);
    if(this.battle)this.battle.rounds=this.battle.rounds.filter(s=>s.from!==id);
    for(const a of this.actors.values()){
      a.secondary?.delete(id);
      if(a.target===id){a.target=null;a.lock=0}
    }
  }
  event(type,from,to,pos,roundId){
    this.events.push({id:++this.serial,time:this.time,type,from,to,pos:rounded(pos),
      ...(roundId&&{kind:'air',roundId})});
  }
  down(victim,attacker=null,roundId){
    if(!victim.alive||((this.battle||this.contest)&&this.won))return;
    // Voluntary bailouts cost one aircraft. Only an opposing pilot can
    // receive kill credit, and only for the first loss of this life.
    if(attacker?.team===victim.team)attacker=null;
    victim.alive=false;victim.deaths++;victim.respawn=victim.npc?this.aiRespawn:victim.recovery?lossDelay:5;
    victim.downAt=this.time;
    victim.lock=0;victim.target=null;victim.secondary?.clear();
    // Hits resolve after the lock pass. Never publish a ready lock on
    // an aircraft that was destroyed later in the same tick.
    for(const a of this.actors.values()){
      a.secondary?.delete(victim.id);
      if(a.target===victim.id){a.target=null;a.lock=0}
    }
    if(attacker){
      attacker.kills++;
      if(this.contest?.mode!=='hill')this.scores[attacker.team]++;
    }
    this.event(attacker?'kill':'crash',attacker?.id??victim.id,victim.id,victim.pos,roundId);
    if(attacker)(this.battle||this.contest)?.finish(this,attacker.team);
    if(victim.npc&&!this.aiRespawn){
      for(const a of this.actors.values())if(a.npc&&a.alive)return;
      this.won=true;
      this.shots.length=0;
      for(const a of this.actors.values()){a.lock=0;a.target=null}
    }
  }
  settle(a,status){
    this.descending.delete(a);
    a.canopy.status=status;
    a.respawn=status==='safe'?beaconDelay:status==='cut'?cutDelay:lossDelay;
    if(status==='safe')this.event('beacon',a.id,a.id,a.canopy.pos);
  }
  sweep(from,to,radius){
    // No missile locks on pilots. Direct airborne contact can still
    // collapse an open canopy. Never award another aircraft kill for it.
    if(!this.descending.size)return;
    for(const a of this.descending){
      const c=a.canopy;
      if(c.deploy>.5&&crosses(from,to,c.pos,radius))this.settle(a,'lost');
    }
  }
  recover(a,r){
    const since=this.time-a.downAt,old=a.canopy;
    // Late packets, retransmissions and terminal outcomes cannot re-open
    // an earlier life or change its countdown.
    if(!a.recovery||(old?old.status!=='descending':since>reportWindow))return;
    const [x,y,z]=r.pos,origin=a.pos;
    const previous=old?.pos??origin,dt=old?this.time-old.updated:since;
    // Allow one aircraft-pose interval at separation, then only seat
    // momentum and canopy glide. Vertical time is compressed aloft.
    const slack=old?6:165,lateral=old&&since-dt>4?34:100;
    // An absolute lower envelope prevents a stream of tiny, individually
    // tolerated position errors from skipping a high-altitude descent.
    // Bound the fastest dive using sea level, even over sloping ground.
    const fastest=fastestFallTime(origin[1]-165)-fastestFallTime(y);
    const sink=100*fallScale(previous[1]);
    const reasonable=hypot(x-origin[0],z-origin[2])<=165+min(since,3)*100+34*since&&
      hypot(x-previous[0],z-previous[2])<=slack+lateral*dt&&
      y<=min(origin[1]+200,previous[1]+slack+(since-dt<deploySeconds?52:32)*dt)&&
      y>=previous[1]-slack-sink*dt&&fastest<=since;
    const cutting=r.status==='cut';
    if(cutting&&!old)return;
    if(!reasonable&&(r.status==='descending'||cutting)){
      if(old)old.cutSince=null;
      return;
    }
    // Count a continuous hold after seat separation or after deployment.
    // A client cannot carry a partial hold through chute inflation.
    const falling=since>=seatSeconds&&old?.freefall&&r.freefall;
    const open=since>=deploySeconds&&old?.deploy>=.95&&r.deploy>=.95;
    const held=r.cutting&&(falling||open)&&y>0;
    const cutSince=held?(dt<=.6?old.cutSince??this.time:this.time):null;
    const limit=old?.limit??maxDescentSeconds(origin[1]);
    a.canopy={status:'descending',pos:reasonable?r.pos:previous,heading:r.heading,
      time:r.time,openAt:r.openAt,freefall:!!r.freefall,dive:r.dive??0,
      bank:r.bank,deploy:r.deploy,brake:r.brake??0,flare:r.flare??0,updated:this.time,cutSince,limit};
    if(cutting&&held&&this.time-cutSince>=cutHoldSeconds){
      this.settle(a,'cut');
      return;
    }
    if(r.status==='descending'||cutting){
      this.descending.add(a);
      a.respawn=limit-since;
      return;
    }
    // The server's survey is the maximum of the surrounding 100 m tile.
    // Client landing tests resolve tree crowns, sink rate and fine slopes.
    const deck=onDeck(x,z),surface=deck?carrier.y:this.ground(x,z);
    const land=deck?abs(y-surface)<.4:surface>0&&y>0&&y<=surface+8;
    const safe=r.status==='safe'&&old&&since>=1.5&&reasonable&&r.deploy>=.95&&abs(r.bank)<=.52&&land;
    this.settle(a,safe?'safe':'lost');
  }
  state(id,b){
    if(this.paused)return false;
    const a=this.actors.get(id);
    if(!a||!Number.isSafeInteger(b.seq)||b.seq<=0||!Number.isInteger(b.life)||
       !validVector(b.pos,3)||!validVector(b.rot,4)||!between(hypot(...b.rot),.98,1.02)||
       !between(b.pos[1],-100,60000)||abs(b.pos[0])>horizontalLimit||abs(b.pos[2])>horizontalLimit||
       !between(b.speed,0,790)||!between(b.gear,0,1)||!between(b.burner,0,1)||
       typeof b.crashed!=='boolean'||(b.target!=null&&(typeof b.target!=='string'||b.target.length>32))||
       (b.recovery!==undefined&&typeof b.recovery!=='boolean')||
       (b.onShuttle!==undefined&&typeof b.onShuttle!=='boolean')||
       (b.rescue!==undefined&&(!b.crashed||!validCanopy(b.rescue))))return false;
    // Late packets from the previous life are harmless. Count the full
    // gap between updates (including an interrupted connection), but keep
    // only a small jitter allowance after each accepted packet. An idle
    // pilot cannot bank excess distance by sending stationary updates.
    if(this.won||b.life!==a.life||b.seq<=a.seq)return true;
    if(!a.alive){
      a.seq=b.seq;
      if(b.rescue)this.recover(a,b.rescue);
      else if(a.canopy)a.canopy.cutSince=null;
      return true;
    }
    const travelled=dist(a.pos,b.pos);
    if(travelled>a.credit)return false;
    // Do not let an idle or disconnected client wait out a pit stop.
    const field=serviceAt(b);
    const base=!this.battle||field===(a.team==='red'?'carrier':'airport')?field:null;
    // A pilot may decline service while waiting for launch. This flag
    // grants no supplies or position credit and cannot bypass base checks.
    const shuttle=base==='carrier'&&b.onShuttle;
    if(!base||base!==a.base||!a.rearm||a.updated===null||this.time-a.updated>.55||travelled>1||shuttle){
      a.base=base;a.service=0;
      // Snapshot only the missing stores. An interruption keeps every round
      // already mounted, but no time credit towards the next one.
      a.rearm=base&&!shuttle?{missiles:magazine-a.ammo,bombs:this.battle?bombCapacity-a.bombs:0}:null;
    }else if(a.service<serviceSeconds){
      const elapsed=a.service+this.time-a.updated;
      a.service=elapsed>=serviceSeconds-1e-7?serviceSeconds:elapsed;
      const {missiles,bombs}=a.rearm,total=missiles+bombs;
      if(total){
        // Divide completed mounts proportionally. An empty 4+2 loadout
        // gains a missile, bomb, missile, missile, bomb, then missile.
        const loaded=loadedRounds(total,a.service/serviceSeconds);
        const armed=round(loaded*missiles/total);
        // Ground crews replace the contest's automatic empty-rack timer.
        // Preserve any remaining launch cooldown on early departure.
        if(this.contest&&armed&&!a.ammo)a.cooldown=max(0,a.cooldown-reloadTime+repeatDelay);
        a.ammo=magazine-missiles+armed;
        if(bombs)a.bombs=bombCapacity-bombs+loaded-armed;
      }
      if(a.service===serviceSeconds){
        a.cooldown=0;a.refills++;a.airShots.clear();
        this.event('resupply',id,id,b.pos);
      }
    }
    // Start a human's grace on the first accepted pose of each life.
    // Loading the scenery must not use up the time to find the bandits.
    if(a.updated===null){
      a.npcReadyAt=this.time+awareness;
      if(a.relaunch)a.protectedUntil=this.time+12;
      else if(this.contest&&a.life>1)a.protectedUntil=this.time+returnGrace;
    }
    a.relaunch=false;
    if(b.recovery||b.rescue)a.recovery=true;
    if(!this.contest&&a.protectedUntil&&(b.speed>75||b.gear<.95))a.protectedUntil=0;
    if(a.updated!==null&&this.time-a.updated<.5)this.sweep(a.pos,b.pos,7);
    a.credit=min(160,a.credit-travelled);a.seq=b.seq;a.updated=this.time;
    a.pos=b.pos;a.rot=unit(b.rot);a.speed=b.speed;a.gear=b.gear;a.burner=b.burner;
    a.designated=b.target??null;
    if(!b.crashed)this.damage.glass.pass(a,this.time);
    if(b.crashed){
      if(!b.rescue)this.damage.crash(a,direction(a.rot),this.ground,this.time);
      this.down(a);
      if(b.rescue)this.recover(a,b.rescue);
    }
    return true;
  }
  clear(a,b,d){
    const steps=Math.ceil(d/90);
    for(let i=1;i<steps;i++){
      const t=i/steps,x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t;
      if(this.ground(x,z)>a[1]+(b[1]-a[1])*t)return false;
    }
    return true;
  }
  active(a){return a?.alive&&(a.npc||a.updated!==null&&this.time-a.updated<2&&this.time>=a.protectedUntil)}
  fly(a,dt){
    let target,best=Infinity;
    for(const other of this.actors.values()){
      if(other.team===a.team||!this.active(other))continue;
      const d=dist(other.pos,a.pos);
      if(other.id===a.assignment){best=d;target=other;break}
      if(d<best){best=d;target=other}
    }
    const previous=this.descending.size?[...a.pos]:null;
    if(stepNpcService(a,dt,this.trafficFloor,target?.pos,this.ground)){
      a.lock=0;a.target=null;a.warning=null;a.breakAt=-Infinity;
      a.rot=attitude(a.heading,a.pitch,-atan2(a.turn*a.speed,9.81));
      if(previous)this.sweep(previous,a.pos,7);
      if(a.servicePhase==='lost'){
        this.damage.crash(a,direction(a.rot),this.ground,this.time);
        this.down(a);
      }
      return;
    }
    if(!target)return;
    const p=a.pos,q=target.pos,skill=this.skill;
    const diff=atan2(q[0]-p[0],p[2]-q[2])-a.heading;
    // Add power to chase an opening contact, ease back as it comes
    // into range. A head-on pass stays at cruise speed. A sprint costs
    // fuel and makes a tight turn harder for the pursuing aircraft.
    if(a.speed>0){
      const forward=direction(target.rot);
      const away=(forward[0]*(q[0]-p[0])+forward[2]*(q[2]-p[2]))/max(1,best);
      const pursuit=clamp(away*2,0,1)*clamp((best-700)/1500,0,1);
      const desired=clamp(target.speed+75*skill.turn,spawnSpeed,405*skill.turn);
      const delta=spawnSpeed+(desired-spawnSpeed)*pursuit-a.speed;
      a.burner=clamp(max((delta-12)/55,(a.speed-305)/175),0,1);
      a.speed+=clamp(delta,-22*dt,(8+13*a.burner)*dt);
    }
    // Experienced pilots settle on a bearing faster and wander less.
    // Even the quickest pilot has the same structural turn limit.
    const weave=.13*sin(this.time*1.15+a.spawn.pos[0])/skill.aim;
    const limit=.38*min(1,skill.turn,spawnSpeed/max(1,a.speed));
    let turn=clamp(atan2(sin(diff),cos(diff))*1.3*skill.turn+weave,-limit,limit);
    // A radar warning produces a shallow jink. Once a missile is in
    // flight, roll back across the pursuit line after a reaction delay.
    if(a.warning&&this.time-a.warning.time<1.15){
      // Commit to the shot as the sight settles. A confirmed launch
      // still forces the full defensive break below.
      turn+=(a.warning.side*.14*skill.evade-turn)*max(0,1-a.lock*1.6);
    }
    if(this.time>=a.breakAt&&this.time-a.breakAt<1.45)turn=a.breakSide*limit;
    a.turn+=(turn-a.turn)*min(1,dt*4/skill.reaction);a.heading+=a.turn*dt;
    const dx=sin(a.heading),dz=-cos(a.heading),step=dt*a.speed;
    let goal=max(200,q[1]+74*sin(this.time*.6)/skill.aim);
    for(let i=1;i<=13;i++){
      const ahead=i*85;
      goal=max(goal,this.trafficFloor(p[0]+dx*ahead,p[2]+dz*ahead)+175);
    }
    const pitch=clamp(atan2(goal-p[1],max(530,best*.62)),-.37,.65);
    a.pitch=pitch;
    p[0]+=dx*step*cos(pitch);p[2]+=dz*step*cos(pitch);
    p[1]=max(this.trafficFloor(p[0],p[2])+135,p[1]+step*sin(pitch));
    if(previous)this.sweep(previous,p,7);
    a.rot=attitude(a.heading,pitch,-atan2(a.turn*a.speed,9.81));
  }
  trackPilot(a,dt){
    // One primary and up to three more in the sight. Every increase in
    // lock belongs to its contact, even as the pilot cycles through them.
    if(!a.ammo||a.base||a.designated?.startsWith('base:')||!this.active(a)){
      a.target=null;a.lock=0;a.secondary.clear();return;
    }
    const seconds=!this.battle&&!this.contest&&this.tier===0?.65:.85;
    const f=direction(a.rot),candidates=[];
    for(const b of this.actors.values()){
      if(a.team===b.team||!this.active(b))continue;
      const dx=b.pos[0]-a.pos[0],dy=b.pos[1]-a.pos[1],dz=b.pos[2]-a.pos[2];
      const d=Math.sqrt(dx*dx+dy*dy+dz*dz);
      if(d<80||d>(b.npc?this.skill.playerRange:5200))continue;
      const facing=(dx*f[0]+dy*f[1]+dz*f[2])/d;
      const before=a.target===b.id?a.lock:a.secondary.get(b.id)??0;
      if(facing<(b.npc&&before>0?.925:.948))continue;
      // A small hysteresis keeps a held track from flickering at the
      // edge of a tight formation. The explicit designation always wins.
      const score=facing+(before>0?.004:0)+(a.designated===b.id?2:0);
      candidates.push({b,d,before,score});
    }
    candidates.sort((x,y)=>y.score-x.score);
    a.target=null;a.lock=0;a.secondary.clear();
    for(const {b,d,before} of candidates){
      if(!this.clear(a.pos,b.pos,d))continue;
      const lock=advanceLock(before,dt,true,seconds);
      if(!a.target&&(!a.designated||a.designated===b.id)){a.target=b.id;a.lock=lock}
      else a.secondary.set(b.id,lock);
      if(b.npc&&!b.servicePhase&&before<.4&&lock>=.4&&(!b.warning||this.time-b.warning.time>4))
        b.warning={time:this.time,side:Math.sign(b.turn)||1};
      if(a.secondary.size===3)break;
    }
  }
  track(a,dt){
    if(!a.npc)return this.trackPilot(a,dt);
    // Reacquire during the final part of reload. This preserves the firing
    // cadence without advertising a firm lock several seconds too early.
    const seconds=this.aiLockSeconds;
    if(!a.ammo||a.servicePhase||a.cooldown>=seconds){a.target=null;a.lock=0;return}
    const f=direction(a.rot);
    let target=null,best=-Infinity;
    if(this.active(a))for(const b of this.actors.values()){
      if(a.team===b.team||!this.active(b)||(a.designated&&a.designated!==b.id))continue;
      if(this.time<=max(a.npcReadyAt,b.npcReadyAt))continue;
      const d=dist(a.pos,b.pos);
      if(d<80||d>3000)continue;
      const facing=f.reduce((sum,x,i)=>sum+x*(b.pos[i]-a.pos[i]),0)/d;
      // Prefer the assigned pilot only inside the normal firing cone.
      // A missing, screened or out-of-range pilot leaves other valid shots.
      const score=facing+(b.id===a.assignment?.1:0);
      if(facing<.91||score<=best||!this.clear(a.pos,b.pos,d))continue;
      best=score;target=b;
    }
    if(a.target!==target?.id)a.lock=0;
    a.target=target?.id??null;
    if(!target)return;
    dt=min(dt,seconds-a.cooldown,this.time-max(a.npcReadyAt,target.npcReadyAt));
    // A wingman waits for the previous attack on this pilot to clear.
    // Keep the pending radar contact below the tracking alarm threshold.
    const lead=target.interceptor;
    if(this.time-target.lastIncoming<1.8*this.skill.fireDelay||
       lead&&lead!==a&&lead.alive&&lead.target===target.id&&lead.lock>.3){
      a.lock=min(.3,a.lock+dt/seconds);return;
    }
    if(a.lock+dt/seconds>.3)target.interceptor=a;
    a.lock=advanceLock(a.lock,dt,true,seconds);
    if(a.lock===1&&!a.cooldown)this.fire(a.id,target.id,a.life);
  }
  fire(id,to,life,pose){
    if(this.paused)return false;
    const a=this.actors.get(id),b=this.actors.get(to);
    // An explicit choice to rejoin early cannot double as a launch.
    if(this.contest&&to==='contest:engage'){
      if(this.won||!a?.alive||a.life!==life||a.updated===null||this.time-a.updated>=2)return false;
      a.protectedUntil=0;
      return true;
    }
    if(this.battle&&(to==='base:bomb'||to==='base:missile')){
      // A single network interval can shift a release by half the deck's
      // width. A fresh pose follows the same sequence and movement checks
      // as a normal state update, with no rewind to an earlier position.
      if(pose!==undefined&&(!a?.alive||this.won||pose?.life!==life||a.life!==life||
        pose.seq<=a.seq||pose.crashed||!this.state(id,pose)))return false;
      const fired=this.battle.launch(this,a,to.slice(5),life,direction);
      if(fired){a.airShots.clear();a.secondary.clear()}
      return fired;
    }
    if(this.won||!this.active(a)||!this.active(b)||a.team===b.team||life!==a.life||
      !a.ammo||a.base||airDelay(a,to,this.time)>0)return false;
    if(a.npc&&(a.servicePhase||this.time<=max(a.npcReadyAt,b.npcReadyAt)))return false;
    // A fresh lock on a second target can be confirmed before the latest
    // designation packet arrives. Recheck that exact cone and sight line.
    if(!a.npc)this.trackPilot(a,0);
    if((a.target===to?a.lock:a.secondary?.get(to))!==1)return false;
    a.ammo--;
    a.cooldown=a.npc?6*this.skill.fireDelay:this.contest&&!a.ammo?reloadTime:repeatDelay;
    if(a.target===to)a.lock=0;
    else a.secondary.delete(to);
    if(!a.npc){
      if(!a.ammo){a.secondary.clear();a.target=null;a.lock=0}
      a.airShots.set(to,this.time);
    }
    const range=dist(a.pos,b.pos),duration=clamp(range/1550,1.15,3.4);
    const axis=unit(b.pos.map((x,i)=>x-a.pos[i]));
    const course=direction(b.rot);
    const seeker=a.npc?fromNpc[this.tier]:b.npc?versusNpc[this.tier]:versusPilot;
    // Experienced pilots anticipate steady transverse motion at launch.
    // A change of course after launch can still defeat that prediction.
    const predicted=(seeker.predict??0)*duration*b.speed;
    const lead=across(direction(a.rot).map((x,i)=>x*range+course[i]*predicted),axis);
    if(b.npc&&!b.servicePhase&&this.time-b.breakAt>1.45){
      b.breakAt=this.time+.42*this.skill.reaction;b.breakSide=-(Math.sign(b.turn)||1);
    }
    if(a.npc)b.lastIncoming=this.time;
    this.shots.push({id:++this.serial,from:id,to,life:b.life,origin:[...a.pos],pos:[...a.pos],rot:[...a.rot],seeker,
      mark:[...b.pos],course,axis,lead,sample:[...b.pos],decoy:[0,0,0],duration,age:0});
    this.event('fire',id,to,a.pos,this.serial);
    return true;
  }
  advance(s,dt){
    const b=this.actors.get(s.to);
    if(!b?.alive||b.life!==s.life)return false;
    s.age+=dt;
    const t=min(1,s.age/s.duration);
    const delta=b.pos.map((x,i)=>x-s.mark[i]);
    const offset=across(delta,s.course),crossing=across(delta,s.axis);
    breakTurn(s,b,offset);
    // Guidance corrects most initial pointing error, but cannot fully
    // chase a crossing target or a sudden departure from its launch track.
    const {pointing,crossing:drift,turn}=s.seeker??versusPilot;
    const aim=b.pos.map((x,i)=>x+pointing*t*s.lead[i]-drift*crossing[i]-turn*(.48*offset[i]+.6*s.decoy[i]));
    const p=s.origin.map((x,i)=>x+(aim[i]-x)*t);
    const obstacle=this.damage.obstacle(s.pos,p,this.time,dt,'missile');
    if(obstacle){
      this.sweep(s.pos,obstacle.point,5);
      this.event('miss',s.from,b.id,obstacle.point,s.id);
      return false;
    }
    const [dx,dy,dz]=p.map((x,i)=>x-s.pos[i]);
    this.sweep(s.pos,p,5);
    s.rot=attitude(atan2(dx,-dz),atan2(dy,hypot(dx,dz)));s.pos=p;
    const floor=max(0,this.ground(p[0],p[2])),blocked=p[1]<=floor;
    if(t<1&&!blocked)return true;
    if(blocked){
      p[1]=floor;
      this.damage.blast('missile',p,this.time,'ground');
    }else if(p[1]-floor<16)this.damage.blast('missile',p,this.time,'air');
    if(!blocked&&dist(p,b.pos)<16)this.down(b,this.actors.get(s.from),s.id);
    else this.event('miss',s.from,b.id,p,s.id);
    return false;
  }
  step(dt){
    if(this.paused||(this.battle||this.contest)&&this.won)return;
    this.time+=dt;
    for(const a of this.actors.values()){
      if(!a.alive){
        if(a.npc&&!this.aiRespawn)continue;
        if(this.descending.has(a)){
          // Keep one absolute expiry. No amount of incoming traffic can
          // extend the glide or skip the loss delay at a tick boundary.
          a.respawn=max(0,a.canopy.limit-(this.time-a.downAt));
          if(!a.respawn)this.settle(a,'lost');
          continue;
        }
        a.respawn=max(0,a.respawn-dt);
        if(!a.respawn){this.reset(a);this.event('respawn',a.id,a.id,a.pos)}
        continue;
      }
      a.credit=min(a.credit+dt*830,16*830);
      a.cooldown=a.cooldown-dt<1e-7?0:a.cooldown-dt;
      if(a.airShots?.size)for(const [id,at] of a.airShots)if(this.time-at>=repeatDelay)a.airShots.delete(id);
      if(a.npc){
        this.fly(a,dt);
        if(a.alive)this.damage.glass.pass(a,this.time);
      }
      if(this.contest&&!a.base&&!a.ammo&&!a.cooldown)a.ammo=magazine;
      this.track(a,dt);
    }
    // A final hit may end the match partway through this list. Discard
    // earlier rounds still airborne as well as those waiting to advance.
    const airborne=this.shots.filter(s=>this.advance(s,dt));
    if(!this.won)this.shots=airborne;
    this.battle?.step(this,dt,attitude);
    this.contest?.step(this,dt);
    while(this.events.length&&this.events[0].time<this.time-5)this.events.shift();
  }
  frame(includeDamage=true){
    const actors=Array.from(this.actors.values(),a=>({
      id:a.id,name:a.name,team:a.team,npc:a.npc,pos:rounded(a.pos,a.relaunch?100:10),rot:rounded(a.rot,10000),
      speed:a.npc?sec(a.speed):a.speed,burner:sec(a.burner),gear:sec(a.gear),alive:a.alive,life:a.life,
      respawn:sec(a.respawn),target:a.target,
      ...(this.contest&&a.alive&&a.life>1&&(a.updated===null||this.time<a.protectedUntil)&&
        {grace:a.updated===null?returnGrace:Math.ceil(a.protectedUntil-this.time)}),
      lock:floor((a.npc?hostileTrack(a.lock,this.aiLockSeconds):a.lock)*100)/100,
      cooldown:secondsLeft(airDelay(a,a.target,this.time)),kills:a.kills,deaths:a.deaths,
      ...(!this.won&&a.secondary?.size&&{tracks:Array.from(a.secondary,([id,lock])=>
        [id,floor(lock*100)/100,secondsLeft(airDelay(a,id,this.time))])}),
      ...(!a.npc&&{ammo:a.ammo,service:floor(a.service*10+1e-6)/10,refills:a.refills}),
      ...(a.relaunch&&{relaunch:true}),
      ...(a.canopy&&{rescue:{status:a.canopy.status,pos:rounded(a.canopy.pos),heading:sec(a.canopy.heading),
        bank:sec(a.canopy.bank),deploy:sec(a.canopy.deploy),brake:sec(a.canopy.brake),flare:sec(a.canopy.flare),
        ...(a.canopy.time!=null&&{time:sec(a.canopy.time),freefall:a.canopy.freefall,dive:sec(a.canopy.dive),
          openAt:a.canopy.openAt==null?null:sec(a.canopy.openAt)})}}),
      ...(a.npc&&a.alive&&a.servicePhase&&{servicePhase:a.servicePhase})
    }));
    const shots=this.shots.map(s=>({id:s.id,from:s.from,to:s.to,pos:rounded(s.pos),rot:rounded(s.rot,10000)}));
    return {match:this.match,time:this.time,actors,shots,events:this.events,scores:this.scores,
      ...(this.contest&&{contest:this.contest.frame()}),
      ...(this.battle&&{battle:this.battle.frame(this.actors)}),...(this.won&&{won:true}),
      ...(includeDamage&&this.cityStrikes.history.length&&{cityDamage:this.cityStrikes.history}),
      ...(includeDamage&&this.damage.records.length&&{worldDamage:this.damage.records.slice()})};
  }
}
