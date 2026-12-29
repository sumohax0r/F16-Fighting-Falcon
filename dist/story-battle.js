import {position,clamp,NM,RAD} from './flight.js';
import {Quaternion} from './three.module.js';
import {actor,burst,clock,facing} from './story-tools.js';
import {aimAt,launch,flyMissile,visible} from './operations.js';
import {advanceEnemy} from './sandbox.js';
import {strikeAirframe} from './contact.js';
import {duelSkill} from './difficulty.js';
import {advanceLock} from './seeker.js';
import {handoffDelay} from './air-tracks.js';
import {stepSalvo} from './air-salvo.js';

const reach=2.7*NM,cone=Math.cos(20*RAD);
const assist=Object.freeze({response:.08,turn:310,boost:.6});

function guideSite(f,m,s,dt,play,toast,ground,target){
  // The site may be rooted at ground level. Track its aerial instead.
  if(s.seeker?.target!==target)s.seeker={target,lock:0,point:target.pos.clone()};
  const track=s.seeker;
  m.target=track.point.copy(target.pos);
  m.target.y=Math.max(m.target.y,Math.max(0,ground(m.target.x,m.target.z))+12);
  const distance=f.pos.distanceTo(m.target);
  const label=s.label=target.label||'Launcher';
  m.ready=false;m.button='';m.aim=0;
  if(!m.rockets.length){
    if(!m.loadout.missiles){
      f.failure='Out of missiles. Wait for a clear lock before firing.';
      return false;
    }
    const centered=facing(f,m.target)>=cone;
    const reason=distance<300?'Extend and turn back':!centered?'Turn toward '+label:
      distance>reach?'Close to 2.7 NM':!visible(f.pos,m.target,ground,40)?'Terrain masking  ·  Climb':'';
    m.aim=track.lock;
    aimAt(f,m,dt,!reason,.65,play);
    track.lock=m.aim;
    m.button='Fire';
    m.text=reason||(m.ready?'Fire on '+label:'Hold for lock  ·  '+label);
    if(m.action&&!m.ready)toast(reason||'Hold for lock  ·  '+label,1);
    if(!m.ready||!m.action)return false;
    launch(f,m,true,play);
    track.lock=m.aim=0;
    const shot=m.rockets[0];
    // Give the seeker the first sight line and let the normal flight model
    // handle pursuit, terrain, time of flight and subsequent target turns.
    shot.dir.subVectors(m.target,shot.pos).normalize();
    shot.assist=assist;
  }
  m.text='Missile away  ·  '+label;
  const result=flyMissile(f,m,dt,ground);
  if(!result)return false;
  m.rockets.length=0;
  if(result==='hit')return true;
  play('airBurst');toast('Miss  ·  Reacquire '+label);
  return false;
}

export function tickSite(f,m,s,dt,play,toast,ground,target){
  s.status=m.loadout.missiles+' missiles';
  if(!guideSite(f,m,s,dt,play,toast,ground,target))return false;
  (m.impacts??=[]).push({time:f.time,pos:target.pos.clone(),kind:'ground',scale:1});
  play('splashDrone');
  return true;
}

export function startBattle(f,m,s,{count=2,wingman=false,escort=null,limit=135,
    range=7200,bearing=f.heading,firstShot=5,escortHP=3,spacing=wingman?2000:3150,followUp=13}={}){
  const ahead=position(Math.sin(bearing),0,-Math.cos(bearing));
  const right=position(-ahead.z,0,ahead.x);
  const jets=[];
  for(let i=0;i<count;i++){
    const pos=f.pos.clone().addScaledVector(ahead,range+i*spacing)
      .addScaledVector(right,i%2?970:-340);
    pos.y=Math.max(720,f.pos.y+100,450+f.ground(pos.x,pos.z))+i*130;
    const jet=actor(s,'fighter','Raider '+(i+1),pos,true);
    jet.hdg=bearing+Math.PI;
    jets.push(jet);
  }
  const wing=wingman===true?actor(s,'fighter','Kite',f.pos.clone().addScaledVector(right,250)
    .addScaledVector(ahead,-240)):wingman||null;
  if(wingman===true)wing.hdg=bearing;
  m.target=jets[0].pos;
  s.seeker=null;m.switchTarget=false;m.airTracks=[];
  const tracks=jets.map((target,i)=>({id:'raider-'+(i+1),pos:target.pos,target,
    label:target.label,lock:0,selected:false,away:false}));
  return s.battle={tracks,readyAt:0,jets,wing,guest:wingman===true,escort,escortHP,limit,next:firstShot,followUp,
    remaining:count,elapsed:0,launches:0,hits:0,escortHits:0,kills:0,wingKills:0,
    fired:false,rounds:[],goal:position(),focus:jets[0]};
}

function steer(jet,goal,speed,dt,ground){
  const p=jet.pos;
  const error=Math.atan2(goal.x-p.x,p.z-goal.z)-jet.hdg;
  const turn=clamp(Math.atan2(Math.sin(error),Math.cos(error)),-.115,.115);
  jet.hdg+=turn*dt;
  jet.bank+=(Math.atan(speed*turn/9.81)-jet.bank)*clamp(dt*2);
  const x=Math.sin(jet.hdg),z=-Math.cos(jet.hdg);
  let height=Math.max(goal.y,620);
  for(let i=1;i<=4;i++)height=Math.max(height,ground(p.x+x*400*i,p.z+z*400*i)+330);
  jet.pitch=clamp((height-p.y)/1200,-.16,.34);
  const step=dt*speed*Math.cos(jet.pitch);
  p.x+=step*x;p.z+=step*z;
  p.y=Math.max(p.y+dt*speed*Math.sin(jet.pitch),ground(p.x,p.z)+155);
}

function down(f,m,b,jet,wing,play,toast,shot){
  jet.hidden=true;b.remaining--;
  if(wing)b.wingKills++;else b.kills++;
  burst(m,f,jet.pos);
  if(shot)Object.assign(m.impacts.at(-1),{serial:shot.serial,store:shot.store});
  play('splashDrone');
  toast(wing?b.wing.label+' downed '+jet.label:jet.label+' down');
}

// Friendly fire and attacks on companions use independent guided rounds.
// The player-facing threat uses the same evasive controls as the SAMs.
function fire(f,m,s,jet,victim,ground,play){
  const b=s.battle;
  const dir=b.goal.subVectors(victim.pos,jet.pos);
  const range=dir.length();
  dir.normalize();
  if(range<800||range>(victim===f?5600:jet.hostile?4300:5450)||
    Math.sin(jet.hdg)*dir.x-Math.cos(jet.hdg)*dir.z<.76)return;
  if(victim===f){
    if(m.incoming||!visible(jet.pos,f.pos,ground))return;
    const duration=clamp(range/720,3.2,7.5);
    const velocity=dir.multiplyScalar(range/duration).addScaledVector(f.forward,f.speed);
    // The recorder and ignition flash need the original launch point
    // after both the raider and its missile have moved on.
    const start=jet.pos.clone();
    const rot=new Quaternion().setFromUnitVectors(position(0,0,-1),velocity.clone().normalize());
    m.incoming={time:f.time,age:0,duration,start,pos:start.clone(),velocity:velocity.clone(),
      last:f.pos.clone(),rot,skill:duelSkill(m.difficulty),hostile:true,
      serial:m.hostileSerial=(m.hostileSerial||0)-1,origin:f.pos.clone(),course:f.forward.clone()};
    b.inbound=m.incoming;
  }else{
    const target=victim.pos.clone();
    target.y=Math.max(target.y,ground(target.x,target.z)+12,12);
    if(!visible(jet.pos,target,ground))return;
    const missile=actor(s,'missile',jet.hostile?'Inbound':jet.label+' missile',jet.pos,jet.hostile);
    const shot={pos:missile.pos,dir:dir.clone(),rot:new Quaternion(),motion:position(),
      previous:target.clone(),age:0,arc:0,store:'missile',launchSpeed:195,assist};
    b.rounds.push({missile,victim,target,rockets:[shot]});
  }
  if(jet.hostile){
    b.launches++;b.next=b.elapsed+(b.launches===1?b.followUp:13);play('alert');
  }else{
    b.fired=true;play('missile');
  }
}

function resolve(f,m,b,dt,play,toast,ground){
  if(b.inbound){
    const shot=b.inbound;
    const result=advanceEnemy(f,shot,ground,false);
    if(!result){
      m.warning='MISSILE  ·  BANK + PULL';m.threat=1;
    }else{
      b.inbound=m.incoming=null;m.threat=0;
      // Match the last tape segment to this missile and draw a near
      // detonation without shedding wreckage from a surviving aircraft.
      const kind=result==='ground'||result==='water'?result:'air';
      (m.impacts??=[]).push({time:f.time,pos:shot.pos.clone(),kind,scale:1,
        hostile:true,serial:shot.serial,store:'missile',sea:kind==='water'});
      if(result==='hit'){
        b.hits++;strikeAirframe(f,shot.side,.34,true);play('break');
        toast('Missile hit  ·  Airframe '+Math.round(100*(1-f.damage))+'%',3);
        if(f.damage>=1){
          f.failure='Shot down. Bank and pull as soon as you hear the warning.';
          f.crashed=true;f.surface='air';
        }
      }else toast('Missile evaded');
    }
  }
  for(let i=b.rounds.length-1;i>=0;i--){
    const round=b.rounds[i],{victim,missile,target,rockets:[shot]}=round;
    target.copy(victim.pos);
    target.y=Math.max(target.y,ground(target.x,target.z)+12,12);
    const result=flyMissile(f,round,dt,ground);
    missile.hdg=Math.atan2(shot.dir.x,-shot.dir.z);
    missile.pitch=Math.asin(clamp(shot.dir.y,-1,1));
    if(!result){
      if(missile.hostile&&!m.warning)m.warning='MISSILE ON '+victim.label.toUpperCase();
      continue;
    }
    b.rounds.splice(i,1);missile.hidden=true;
    if(result!=='hit'||victim.hidden)continue;
    if(!missile.hostile)down(f,m,b,victim,true,play,toast);
    else{
      burst(m,f,shot.pos);play('impact');
      b.escortHits++;
      toast(victim.label+' hit  ·  '+b.escortHits+'/'+b.escortHP);
      if(b.escortHits>=b.escortHP){
        victim.hidden=true;
        f.failure=victim.label+' lost. Intercept the attackers before their next pass.';
      }
    }
  }
}

// Build lock on each hostile independently. Do not transfer progress across
// targets, spend a second missile on a tracked jet or steal Kite's shot.
function scan(f,m,b,dt,ground){
  const contacts=m.airTracks;
  contacts.length=0;
  for(const track of b.tracks){
    const {target,pos}=track;
    track.selected=false;
    if(target.hidden||!target.hostile){track.lock=0;continue}
    contacts.push(track);
    track.label=target.label;
    track.reserved=target===b.assignment;
    track.away=m.rockets.some(shot=>shot.track===target)||
      b.rounds.some(r=>!r.missile.hostile&&r.victim===target);
    if(track.away||track.reserved||!m.loadout.missiles){track.lock=0;continue}
    if(f.grounded){track.lock=0;track.reason='Take off to engage';continue}
    const distance=f.pos.distanceTo(pos);
    track.alignment=facing(f,pos);
    track.reason=distance<300?'Extend and turn back':track.alignment<cone?'Turn toward '+track.label:
      distance>reach?'Close to 2.7 NM':!visible(f.pos,pos,ground,40)?'Terrain masking  ·  Climb':'';
    track.lock=advanceLock(track.lock,dt,!track.reason,.65);
  }
}

// Change the HUD designation only. In-flight missiles keep their original
// actor even when two raiders cross or the pilot manually cycles tracks.
function designate(m,s,b,play,cycle){
  const contacts=m.airTracks;
  let selected,best=-Infinity;
  const current=contacts.find(track=>track.target===b.focus);
  if(cycle){
    const start=contacts.indexOf(current);
    for(let i=1;i<=contacts.length;i++){
      const next=contacts[(start+i)%contacts.length];
      if(!next.away&&!next.reserved){b.manual=next;break}
    }
  }
  if(b.manual&&(b.manual.away||b.manual.reserved||!contacts.includes(b.manual)))b.manual=null;
  for(const track of contacts){
    track.selected=false;
    if(track.away||track.reserved||track.reason||!track.lock)continue;
    // Keep a valid lock stable when the nose drifts across another fighter.
    const score=track.alignment+(track.lock===1?1:0)+(current===track?(track.lock===1?1:.003):0);
    if(score>best){selected=track;best=score}
  }
  const unassigned=contacts.find(track=>!track.away&&!track.reserved);
  selected=b.manual||selected||current||unassigned||contacts[0];
  if(!m.loadout.missiles&&m.rockets.length)
    selected=contacts.find(track=>track.target===m.rockets.at(-1).track)||selected;
  m.ready=false;m.button='';m.aim=0;
  if(!selected)return;
  selected.selected=true;
  s.seeker=selected;b.focus=selected.target;
  s.label=selected.label;m.target=selected.pos;
  if(selected.away||selected.reserved||!m.loadout.missiles){
    b.tone=null;
    m.text=m.rockets.length?'Missile away  ·  '+m.rockets.at(-1).track.label:
      b.wing?b.wing.label+' attacking  ·  Cover the shot':'No missiles';
    return;
  }
  m.aim=selected.lock;
  m.ready=!selected.reason&&m.aim===1&&b.elapsed>=b.readyAt-1e-8;
  if(m.ready&&b.tone!==selected)play('locked');
  b.tone=m.ready?selected:null;
  m.button='Fire';
  m.text=selected.reason||(m.ready?'Fire on ':m.aim===1?'Hold  ·  ':'Hold for lock  ·  ')+selected.label;
}

function intercept(f,m,s,dt,play,toast,ground){
  const b=s.battle,cycle=m.switchTarget,fire=m.action;
  m.action=m.switchTarget=false;
  scan(f,m,b,dt,ground);
  const previous=b.focus;
  designate(m,s,b,play,cycle);
  if(!m.loadout.missiles&&!m.rockets.length&&m.airTracks.some(t=>!t.away)){
    f.failure='Out of missiles. Wait for a clear lock before firing.';
    return;
  }
  if(fire&&!cycle&&m.button){
    if(m.ready&&previous===b.focus){
      launch(f,m,true,play);
      const shot=m.rockets.at(-1);
      shot.track=b.focus;
      shot.dir.subVectors(b.focus.pos,shot.pos).normalize();
      shot.assist=assist;
      s.seeker.lock=0;s.seeker.away=true;
      b.readyAt=b.elapsed+handoffDelay;
      designate(m,s,b,play,false);
    }else if(!m.ready)toast(m.text,1);
  }
  if(!m.rockets.length)return;
  let changed=false;
  stepSalvo(f,m,dt,ground,(shot,result)=>{
    changed=true;
    if(result==='hit')down(f,m,b,shot.track,false,play,toast,shot);
    else if(result==='miss'){play('airBurst');toast('Miss  ·  Reacquire '+shot.track.label)}
  });
  if(changed){
    scan(f,m,b,0,ground);
    designate(m,s,b,play,false);
  }
}

export function tickBattle(f,m,s,dt,play,toast,ground){
  const b=s.battle,{wing,escort,goal}=b;
  b.elapsed+=dt;
  m.warning='';
  const defaultVictim=escort&&b.launches%2?escort:f;
  for(const jet of b.jets){
    if(jet.hidden)continue;
    const victim=jet.victim??defaultVictim;
    goal.copy(victim.pos);
    goal.y+=120;
    steer(jet,goal,185,dt,ground);
    if(b.elapsed>=b.next)fire(f,m,s,jet,victim,ground,play);
  }
  if(wing&&!wing.hidden){
    const mark=!b.fired&&b.remaining>1&&b.jets.find(j=>!j.hidden&&j!==b.focus&&!m.rockets.some(shot=>shot.track===j));
    b.assignment=mark||null;
    if(mark){
      steer(wing,mark.pos,235,dt,ground);
      fire(f,m,s,wing,mark,ground,play);
    }else{
      goal.copy(f.pos).addScaledVector(f.forward,-370).addScaledVector(f.right,245);
      steer(wing,goal,clamp(f.speed,160,280),dt,ground);
    }
  }
  resolve(f,m,b,dt,play,toast,ground);
  if(f.failure)return false;
  if(b.remaining||m.rockets.length)intercept(f,m,s,dt,play,toast,ground);
  s.status=b.remaining+' hostile'+(b.remaining===1?'':'s')+
    (escort?' · '+escort.label+' '+(b.escortHP-b.escortHits)+'/'+b.escortHP:'')+' · '+clock(b.limit-b.elapsed);
  if(!b.remaining){
    m.airTracks.length=0;s.seeker=null;b.focus=null;
    m.ready=false;m.button='';m.aim=0;
    if(b.inbound||b.rounds.length){m.text='Raiders down  ·  Last missile in flight';return false}
    if(b.guest)wing.hidden=true;
    m.text='Airspace clear';
    return true;
  }
  if(b.elapsed>=b.limit)f.failure='The raiders got through. Close to 2.7 NM and fire on lock.';
  return false;
}
