import {Vector3,Quaternion} from './three.module.js';
import {baseFor,baseCue,otherTeam,baseRange,baseTrajectory,basePoint} from './base-profile.js';
import {traceBuildings} from './ruins.js';
import {splash,waterContact} from './impact-surface.js';

const modes=['air','bomb','missile'];
const objective=team=>team==='red'?'Carrier':'Airfield';
const miles=range=>(range/1852).toFixed(1)+' NM';

// Air-to-air, falling ordnance and direct fire remain separate modes even
// while the selected target switches. Never steal a pilot's map waypoint.
export function selectBaseMode(m,frame,me,active,toast){
  m.battle=frame?.battle;
  m.baseCue=null;
  m.prediction=null;
  if(!m.battle)return false;
  m.baseMode??='air';
  if(active&&m.chooseWeapon){
    m.baseMode=modes[(modes.indexOf(m.baseMode)+1)%modes.length];
    const label={air:'Dogfight  ·  Lock an enemy jet',bomb:'Base bomb  ·  Match the impact marker',
      missile:'Base missile  ·  Aim the nose at the target'};
    toast(label[m.baseMode],2.3);
  }
  m.air=m.baseMode==='air';
  if(me&&m.loadout){
    // The PvP fit keeps four air-to-air rounds and adds two inner bombs.
    // Do not change saved presets or the loadout of a co-op aircraft.
    m.loadout.inner='bomb';
    m.loadout.bombs=m.battle.bombs[me.id]??0;
  }
  return !m.air;
}

// Use a separate collection from guided aircraft missiles. A missile
// aimed at a runway must not trip another pilot's lock warning or flares.
export function updateBaseRounds(m,battle,rounds,dt){
  if(!battle)return;
  const shots=m.manualShots??=[];
  shots.length=0;
  for(const s of battle.rounds){
    let r=rounds.get(s.id);
    if(!r){
      r={id:s.id,serial:s.id,from:s.from,kind:s.kind,store:s.kind,age:0,
        pos:new Vector3(),rot:new Quaternion()};
      rounds.set(s.id,r);
    }else r.age+=dt;
    r.pos.fromArray(s.pos);
    r.rot.fromArray(s.rot).normalize();
    shots.push(r);
  }
  for(const [id,r] of rounds)if(!shots.includes(r))rounds.delete(id);
}

export function baseEvent(m,f,e,now,age,play,toast){
  const own=e.from===m.playerId,bomb=e.kind==='bomb';
  if(e.type==='baseBomb'||e.type==='baseMissile'){
    if(own){m.shots++;play(bomb?'storeRelease':'missile')}
    return;
  }
  if(e.type==='baseCity'){
    (m.impacts??=[]).push({pos:new Vector3().fromArray(e.pos),time:now-age,kind:'terrain',building:true,
      scale:bomb?1.15:.67,serial:e.roundId});
    if(own&&age<=2&&!f.crashed)toast(e.properties>1?e.properties+' buildings destroyed':'Building hit',2.1);
    return;
  }
  if(e.type!=='baseHit'&&e.type!=='baseMiss')return;
  const hit=e.type==='baseHit',pos=new Vector3().fromArray(e.pos);
  const sea=hit?e.to==='red':waterContact(pos,f.ground);
  const air=!hit&&!sea&&pos.y>(f.ground?.(pos.x,pos.z)??0)+85;
  // Feed the same world-space explosion and delayed pressure front as
  // solo weapons. Base health and its persistent damage come from the room.
  if(sea&&!hit)splash(m,pos,now-age,e.kind,e.roundId,bomb?1.15:.67);
  else (m.impacts??=[]).push({pos,time:now-age,kind:air?'air':sea?'ship':'terrain',sea,airMiss:air,
    scale:(bomb?1.15:.67)*(hit?1:.7),serial:e.roundId});
  if(age>2||m.battle.winner||f.crashed)return;
  if(own){
    if(hit)play('gate');
    toast(hit?objective(e.to)+' hit  ·  '+Math.round(100*m.battle.hp[e.to]/m.battle.maxHp)+'% left':
      (bomb?'Bomb missed':'Missile missed'),2.1);
  }else if(hit&&m.team===e.to&&now-(m.lastBaseAlert??-Infinity)>5){
    m.lastBaseAlert=now;
    toast('Defend your '+objective(m.team).toLowerCase()+'  ·  Base under attack',3);
  }
}

function approach(f,cue,base,bomb){
  if(f.gear>.05)return 'Retract gear';
  if(f.speed<55)return 'Accelerate above 107 kt';
  if(f.pos.y<base.y+12)return 'Climb clear of the surface';
  if(!cue.inRange)return 'Close to '+miles(baseRange(bomb?'bomb':'missile'));
  if(cue.hit)return bomb?'Release now':'Fire now';
  if(cue.city)return bomb?'Align impact marker':'Aim at a building';
  const dx=base.x-cue.x,dz=base.z-cue.z;
  const along=dx*f.forward.x+dz*f.forward.z;
  const side=dx*(-f.forward.z)+dz*f.forward.x;
  if((base.x-f.pos.x)*f.forward.x+(base.z-f.pos.z)*f.forward.z<=0)return 'Turn back toward target';
  if(Math.abs(side)>Math.max(22,Math.abs(along)*.12))return side>0?'Align right':'Align left';
  if(!bomb)return cue.y>base.y+.1||along<0?'Lower nose':'Raise nose';
  if(along<0)return 'Long  ·  Go around';
  return 'Drop in ≈ '+(along/Math.max(1,f.speed)).toFixed(1)+' s';
}

// Preview the first standing facade in the sight. A direct round follows
// a line, while a bomb requires shorter chords to follow its curved fall.
// This is advisory only. The room recomputes the strike from the pose.
function citySight(f,kind,cue){
  const path=baseTrajectory(f.pos,f.forward,f.speed,kind);
  const count=kind==='bomb'?Math.ceil(cue.time/.35):1;
  const a=f.pos.clone(),b=new Vector3();
  for(let i=1;i<=count;i++){
    basePoint(path,cue.time*i/count,b);
    const hit=traceBuildings(a,b);
    if(hit&&(hit.kind==='office'||hit.kind==='house'||hit.kind==='apartment')){
      const fraction=a.distanceTo(hit)/Math.max(.001,a.distanceTo(b));
      const time=cue.time*(i-1+fraction)/count;
      return {...cue,x:hit.x,y:hit.y,z:hit.z,time,hit:true};
    }
    if(hit)break;
    a.copy(b);
  }
  return cue;
}

export function aimBase(f,m,me,target,impact,waiting,action,toast,fire){
  const team=otherTeam(me.team),base=baseFor(team),bomb=m.baseMode==='bomb';
  const ammo=bomb?m.loadout.bombs:me.ammo;
  let cue=baseCue(f,team,m.baseMode);
  if(cue.city&&cue.inRange)cue=citySight(f,m.baseMode,cue);
  m.baseCue=cue;
  m.target=target.copy(cue.city&&cue.hit?cue:cue.city||base);
  m.prediction={point:impact.copy(cue),time:cue.time,range:cue.range,hit:cue.hit};
  m.ready=!!(cue.hit&&ammo&&!me.cooldown&&!waiting);
  m.aim=m.ready?1:0;
  m.ratio=1-m.battle.hp[team]/m.battle.maxHp;
  m.button=ammo&&!f.grounded?(bomb?'Release':'Fire'):'';
  m.code=m.ready?(bomb?'DROP':'FIRE'):me.cooldown?'COOL':'BASE';
  const instruction=!ammo?'Empty  ·  Switch weapon':waiting?'Launching':
    me.cooldown?'Next shot  ·  '+me.cooldown.toFixed(1)+' s':approach(f,cue,cue.city||base,bomb);
  m.text=(cue.city?.name??objective(team))+'  ·  '+miles(cue.range)+'  ·  '+instruction;
  if(!action)return;
  // A green cue helps time the release, it is never a guaranteed hit.
  if(!ammo||!cue.inRange||me.cooldown||waiting||f.grounded){toast(instruction,1.4);return}
  fire('base:'+m.baseMode,f);
}
