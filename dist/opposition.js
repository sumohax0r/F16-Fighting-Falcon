// Each entry is spent once per flight. Gates are minimum progress, so
// doubling back for a photo or a missed burst never respawns a patrol.
import {position,clamp,RAD} from './flight.js';
import {Quaternion} from './three.module.js';
import {transmit,visible} from './operations.js';
import {advanceEnemy} from './sandbox.js';
import {duelSkill} from './difficulty.js';
import {strikeAirframe} from './contact.js';

// [first difficulty, gate, surface battery]. Air patrols can be led away
// from their assigned corridor. No weapon or target selection is required.
const waves={
  2:[[0,2,true],[1,3],[2,4,true],[3,5]],
  3:[[0,0],[1,0],[2,0,true],[3,0]],
  6:[[0,1,true],[1,3],[2,4,true],[3,5]],
  9:[[0,0,true],[1,1],[2,2],[3,3,true]],
  10:[[1,0,true],[0,2],[2,3],[3,3,true],[3,4]],
  11:[[0,0],[1,1,true],[2,2],[3,3,true],[3,4]]
};
const nose=position(0,0,-1),scanOrigin=position();
function resume(m){
  if(m.id===2)return 'Return to signal '+(m.index+1)+'. Earlier bursts are safe.';
  if(m.id===3)return m.silhouette?'Silhouette saved. Keep the contact centered for five seconds.':'Find the contact on the amber marker.';
  if(m.id===6)return m.phase===1?'Turn back to the dish. Steady for three seconds.':
    m.index===2?'Photo safe. Cross the ridge.':m.index===6?'Both halves safe. Fly low to the exit.':'Packets saved. Rejoin the inlet below 650 feet.';
  return m.phase===3?'Head for the exit marker.':'Rejoin the amber approach marker.';
}

function clear(m,s){
  if(m.transmission===s.run.radio)m.until=0;
  m.incoming=null;m.threat=0;
  s.actors.length=0;s.run=null;
}
function release(f,m,s,play,toast,hit=false){
  clear(m,s);
  s.next=f.time+10;
  if(!hit){s.evaded++;play('gate')}
  if(f.failure)return;
  const line=(hit?'Hit. ':'Clear. ')+resume(m);
  if(f.time>=m.until)transmit(m,f,line);
  else if(!hit)toast('Clear  ·  '+resume(m),3);
}

// Scout the two possible turns at the pilot's current altitude. Suggest
// the open side but accept either turn, including the next natural bend.
function clearance(f,side,ground){
  const a=f.heading+side*.43;
  let high=0;
  for(let i=1;i<=6;i++){
    const d=i*f.speed*.9;
    high=Math.max(high,ground(f.pos.x+d*Math.sin(a),f.pos.z-d*Math.cos(a)));
  }
  return f.pos.y-high;
}
function start(f,m,s,surface,ground){
  const left=clearance(f,-1,ground),right=clearance(f,1,ground);
  const side=Math.abs(left-right)>40?(left>right?-1:1):((f.skinSeed+s.cursor)&1?1:-1);
  const hint=Math.max(left,right)<75?'TURN':side>0?'RIGHT':'LEFT';
  // Place a land site with a clear view of the approach where possible.
  // An open-water crossing can use a patrol boat instead.
  const pos=position(),trial=position();
  let score=-1;
  for(const angle of [.73,.48,.96,.32,1.22]){
    const heading=f.heading-side*angle;
    trial.set(f.pos.x+Math.sin(heading)*2650,0,f.pos.z-Math.cos(heading)*2650);
    const floor=ground(trial.x,trial.z);
    trial.y=surface?Math.max(0,floor)+9:Math.max(floor+420,f.pos.y+330);
    const value=(visible(trial,f.pos,ground)?2:0)+(floor>0||!surface?1:0);
    if(value>score){pos.copy(trial);score=value}
    if(score===3)break;
  }
  if(surface)pos.y-=9;
  const source={pos,kind:surface?(pos.y>0?'launcher':'boat'):'fighter',
    label:surface?'SAM':'Patrol',hostile:true,hdg:f.heading+side*1.41};
  s.actors.push(source);s.cursor++;
  const degrees=[14,19,24,28][m.difficulty];
  const lead=[10,8,6.8,6][m.difficulty];
  s.run={source,surface,age:0,course:f.heading,hint,degrees,lead,masked:0};
  const who=surface?'Sato':'Kite',where=side>0?'left':'right';
  const order=hint==='TURN'?'Change course':('Break '+hint.toLowerCase());
  transmit(m,f,who+' / '+(surface?'SAM':'Patrol')+' on your '+where+'. '+order+' '+degrees+'° to shake the lock.',lead);
  s.run.radio=m.transmission;
}

function fire(f,m,r){
  const start=r.source.pos.clone();
  if(r.surface)start.y+=9;
  const duration=clamp(start.distanceTo(f.pos)/690,3.2,6);
  const velocity=f.pos.clone().sub(start).divideScalar(duration).addScaledVector(f.forward,f.speed);
  const rot=new Quaternion().setFromUnitVectors(nose,velocity.clone().normalize());
  const serial=m.hostileSerial=(m.hostileSerial||0)-1;
  m.incoming={hostile:true,serial,time:f.time,age:0,duration,start,pos:start.clone(),rot,velocity,
    skill:duelSkill(m.difficulty),origin:f.pos.clone(),course:f.forward.clone(),last:f.pos.clone()};
  transmit(m,f,'Kite / Missile away! Bank and pull. Flares are automatic.',duration);
  r.radio=m.transmission;
}
function defend(f,m,s,play,toast,ground){
  const shot=m.incoming;
  const flared=m.flares?.at(-1)?.time>=shot.time;
  const result=advanceEnemy(f,shot,ground,flared);
  if(!result){
    if(!flared&&Math.abs(f.g*Math.sin(f.bank))>=2.4){
      m.flares=[...(m.flares||[]),{time:f.time,pos:f.pos.clone(),vel:f.forward.clone().multiplyScalar(f.speed),
        right:f.right.clone(),up:f.up.clone(),forward:f.forward.clone()}];
    }
    if(!m.warning)m.warning='MISSILE • BANK + PULL';
    return;
  }
  const hit=result==='hit',kind=hit||result==='miss'?'air':result;
  (m.impacts??=[]).push({kind,hostile:true,serial:shot.serial,time:f.time,pos:shot.pos.clone(),
    sea:kind==='water',store:'missile',scale:hit?.72:.26});
  if(hit){
    s.hits++;
    const direct=shot.offset<=3.25;
    strikeAirframe(f,shot.side,[.21,.34,.52,1][m.difficulty]*(direct?1:.65),direct);
    if(f.damage>=1){
      f.failure='Missile hit. Turn during the scan or bank and pull after launch.';
      f.surface='air';f.crashed=true;play('impact');
    }else{
      play('break');toast('Missile hit  ·  Airframe '+Math.round(100*(1-f.damage))+'%',3);
    }
  }
  release(f,m,s,play,toast,hit);
}

export function opposition(f,m,dt,play,toast,ground){
  if(!waves[m.id]||m.online||dt<=0)return;
  if(f.failure||f.crashed||m.done||m.rescue||f.grounded||f.settling||m.blast&&m.id===3||
    m.strike&&(m.strike.optics||m.phase!==0&&m.phase!==3)){
    if(m.opposition?.run)clear(m,m.opposition);
    return;
  }
  if(!m.opposition){
    m.opposition={queue:waves[m.id].filter(([tier])=>tier<=m.difficulty),actors:[],
      next:10,cursor:0,delay:0,evaded:0,hits:0};
    // Strike plans otherwise share their limit across retries.
    if(m.strike)m.strike.plan={...m.strike.plan};
  }
  const s=m.opposition;
  if(!s.run){
    const wave=s.queue[s.cursor];
    if(!wave||m.index<wave[1]||f.time<s.next||f.time<m.until||m.warning)return;
    start(f,m,s,wave[2],ground);
  }
  const r=s.run,p=r.source.pos;
  if(!r.surface){
    const a=r.source.hdg;
    p.x+=dt*231*Math.sin(a);p.z-=dt*231*Math.cos(a);
    p.y=Math.max(p.y,ground(p.x,p.z)+240);
  }
  s.delay+=dt;
  if(m.strike)m.strike.plan.limit+=dt;
  if(m.incoming)return defend(f,m,s,play,toast,ground);
  r.age+=dt;
  const delta=f.heading-r.course;
  const left=Math.ceil(r.degrees-Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))/RAD);
  const origin=scanOrigin.copy(p);if(r.surface)origin.y+=9;
  r.masked=visible(origin,f.pos,ground)?0:r.masked+dt;
  if(left<=0||r.masked>.85)return release(f,m,s,play,toast);
  const locked=r.age>=r.lead-2;
  m.threat=locked?1:.33+.65*r.age/(r.lead-2);
  if(!m.warning)m.warning=(locked?'LOCK':r.source.label.toUpperCase()+' SCAN')+' • '+r.hint+' '+left+'°';
  if(r.age>=r.lead){
    if(r.masked||m.warning==='PULL UP')return release(f,m,s,play,toast);
    fire(f,m,r);
  }
}
