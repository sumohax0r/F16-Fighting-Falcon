import {Vector3,Quaternion} from './three.module.js';
import {burstMotion} from './burst-motion.js';
import {combatEvent} from './ga-combat.js';

import {headingText} from './flight.js';
import {radius} from './air-contest.js';
import {duelSkill} from './difficulty.js';
import {serviceDestination} from './fuel-guide.js';
import {serviceOnline,serviceSeconds} from './service.js';
import {clearWaypoint,setWaypoint,waypoint} from './navigation.js';
import {loseRescue} from './rescue.js';
import {selectBaseMode,updateBaseRounds,baseEvent,aimBase} from './base-sortie.js';
import {splash,waterContact} from './impact-surface.js';
import {cities,cityLots} from './skyline-plan.js';
import {damageScenery} from './ruins.js';

// The room decides locks, shots, hits and life transitions. The local
// aircraft keeps its normal flight model and supplies display poses.
export function createFormation(net){
  const id=net.id,life=net.frame?.actors.find(a=>a.id===id)?.life??1;
  const target=new Vector3(),delta=new Vector3(),rounds=new Map();
  const airTracks=[],tracksById=new Map();
  const impact=new Vector3(),baseRounds=new Map();
  let latest=life>1?net.frame.events.at(-1)?.id??0:0;
  let buildings=0;
  let hillMarked=false,recovery=net.recovery;
  let pending=-Infinity,countdown=0,refills=0,autoMark,markedEmpty=false;

  function trackContacts(m,frame,me){
    // The server owns every lock. Reuse the display points for the whole
    // engagement and keep outgoing missile marks after the pilot turns.
    airTracks.length=0;m.airTracks=airTracks;
    if(!me||frame.won){tracksById.clear();return}
    for(const a of frame.actors){
      if(a.team===me.team||!a.alive||a.grace)continue;
      const other=me.tracks?.find(row=>row[0]===a.id);
      const lock=a.id===me.target?me.lock:other?.[1]??0;
      const away=frame.shots.some(s=>s.from===id&&s.to===a.id);
      if(!lock&&!away&&m.targetId!==a.id)continue;
      let track=tracksById.get(a.id);
      if(!track){
        track={id:a.id,pos:new Vector3()};
        tracksById.set(a.id,track);
      }
      track.pos.fromArray(a.pos);track.label=a.name;track.lock=lock;track.away=away;
      track.selected=a.id===m.targetId;
      track.wait=other?.[2]??me.cooldown;
      track.ready=lock===1&&!track.wait&&frame.time-pending>=.5;
      airTracks.push(track);
    }
    for(const [key,track] of tracksById)if(!airTracks.includes(track))tracksById.delete(key);
  }

  function select(f,m,frame,me){
    const alive=frame.actors.filter(a=>a.team!==me.team&&a.alive);
    const opponents=alive.some(a=>!a.grace)?alive.filter(a=>!a.grace):alive;
    if(!opponents.length)return null;
    // Keep the selected contact as formations cross. Cycling follows the
    // roster's stable order, independent of distance and frame rate.
    const current=opponents.findIndex(a=>a.id===m.targetId);
    if(current>=0&&m.switchTarget)return opponents[(current+1)%opponents.length];
    // Wait for a launch acknowledgement. Rejected shots, repeated frames
    // and an explicit next-target press cannot trigger a second handoff.
    const fired=frame.events.some(e=>e.id>latest&&e.type==='fire'&&e.from===id&&e.to===m.targetId);
    if(fired||current<0){
      let next,priority=-Infinity;
      for(const a of opponents){
        const spare=me.tracks?.find(row=>row[0]===a.id);
        const lock=a.id===me.target?me.lock:spare?.[1];
        if(!lock||a.grace||a.id===m.targetId||frame.shots.some(s=>s.from===id&&s.to===a.id))continue;
        delta.fromArray(a.pos).sub(f.pos);
        const score=lock*10+delta.normalize().dot(f.forward);
        if(score>priority){priority=score;next=a}
      }
      if(next)return next;
    }
    if(current>=0)return opponents[current];
    const tracked=opponents.find(a=>a.id===me.target);
    if(tracked)return tracked;
    let best=Infinity,chosen;
    for(const a of opponents){
      delta.fromArray(a.pos).sub(f.pos);
      const range=delta.length(),facing=delta.dot(f.forward)/Math.max(1,range);
      const cost=range+5200*(1-facing);
      if(cost<best){best=cost;chosen=a}
    }
    return chosen;
  }

  function missiles(m,frame,dt){
    // Pursuit keys each exhaust trail by the rocket object. Keep that
    // object for its entire flight, even as snapshots change array order.
    const rockets=m.rockets;
    rockets.length=0;
    for(const s of frame.shots){
      let r=rounds.get(s.id);
      if(!r){
        r={id:s.id,serial:s.id,from:s.from,to:s.to,store:'missile',
          pos:new Vector3(),rot:new Quaternion(),age:0};
        rounds.set(s.id,r);
      }else r.age+=dt;
      r.pos.fromArray(s.pos);r.rot.fromArray(s.rot).normalize();
      rockets.push(r);
    }
    for(const [key,r] of rounds)if(!rockets.includes(r))rounds.delete(key);
  }

  function effects(f,m,frame,dt,play,toast){
    const now=f.time+(f.crashTime||0);
    // A fresh life resets scenery. Recover the complete match damage,
    // even when its explosion events aged out during a stream outage.
    // Offset inside the selected lot to preserve the impact direction
    // without a second area blast reaching neighbouring properties.
    const damage=frame.cityDamage;
    while(damage&&buildings<damage.length){
      const [district,index,stamp,bearing]=damage[buildings++];
      const city=cities[district],lot=city&&cityLots(city)[index];
      if(!lot)continue;
      const point=new Vector3(lot.x+Math.cos(bearing/100),city.y+lot.h/2,lot.z+Math.sin(bearing/100));
      damageScenery(point,.05,now-Math.max(0,frame.time-stamp/100));
    }
    // Mission tick already advances a lingering blast during wreck views.
    if(!f.crashed)m.blastAge+=dt;
    if(m.blastAge>6.15)m.blast=null;
    if(now-m.burstTime>1.3)m.burst=null;
    if(m.impacts)while(m.impacts.length&&now-m.impacts[0].time>6.15)m.impacts.shift();
    // Each event is repeated in multiple network samples. Consume its
    // shared sequence number only once, including on stream reconnect.
    for(const e of frame.events){
      if(e.id<=latest)continue;
      latest=e.id;
      combatEvent(m,e,frame);
      const age=Math.max(0,frame.time-e.time);
      if(m.battle&&e.type.startsWith('base')){
        baseEvent(m,f,e,now,age,play,toast);
        continue;
      }
      if(e.type==='kill'||e.type==='crash'){
        if(e.to===id)continue; // Our own wreck has a dedicated effect.
        m.blast=new Vector3().fromArray(e.pos);m.blastAge=age;m.groundBlast=false;
        // Older events can arrive after a respawn. Never use the next
        // aircraft's heading for wreckage from the previous life.
        const lost=frame.actors.find(a=>a.id===e.to&&!a.alive);
        m.blastMotion=lost?.rot?burstMotion(new Quaternion().fromArray(lost.rot).normalize(),lost.speed):null;
        // Preserve simultaneous impacts, even when another contact is lost
        // before the next render. Pursuit de-duplicates its primary blast.
        (m.impacts??=[]).push({time:now-age,pos:m.blast,kind:'air',scale:1,motion:m.blastMotion});
        if(e.type==='kill'&&e.from===id){play('splashDrone');toast('Jet down')}
      }else if(e.type==='miss'){
        m.burst=new Vector3().fromArray(e.pos);m.burstTime=now-age;m.bombMiss=false;
        m.burstWater=waterContact(m.burst,f.ground);
        if(m.burstWater)splash(m,m.burst,m.burstTime,'missile',e.roundId??e.id);
        if(e.from===id){if(!m.burstWater)play('airBurst');toast('Missile missed')}
        else if(e.to===id){m.dodges=(m.dodges||0)+1;play('gate');toast('Missile evaded')}
      }else if(e.type==='fire'&&e.from===id){
        m.shots++;play('missile');
      }
    }
  }

  function defend(f,m,frame,play){
    const previous=m.threat,inbound=m.incoming;
    m.incoming=null;
    let nearest=Infinity;
    for(const r of m.rockets)if(r.to===id){
      const d=f.pos.distanceToSquared(r.pos);
      if(d<nearest){m.incoming=r;nearest=d}
    }
    m.threat=0;
    for(const a of frame.actors){
      if(!a.alive||a.team===m.team)continue;
      const lock=a.target===id?a.lock:a.tracks?.find(row=>row[0]===id)?.[1]??0;
      m.threat=Math.max(m.threat,lock);
    }
    if((m.incoming&&!inbound)||(!m.incoming&&previous<.32&&m.threat>=.32))play('alert');
    // The break manoeuvre changes the server's intercept. These flares
    // only depict that manoeuvre once a launch or full lock is confirmed.
    if(!f.grounded&&(m.incoming||m.threat>=1)&&(f.g>=6||f.g<=-2.6)&&
        f.time-(m.flares.at(-1)?.time??-Infinity)>=1.05){
      m.flares=[...m.flares,{time:f.time,pos:f.pos.clone(),vel:f.forward.clone().multiplyScalar(f.speed),
        right:f.right.clone(),up:f.up.clone(),forward:f.forward.clone()}];
    }
  }

  function update(f,m,dt,play,toast){
    const frame=m.networkFrame=net.sample();
    // Input can arrive during an outage between consecutive render ticks.
    // Require a new press after presenting the corrected sight picture.
    if(recovery!==net.recovery){
      recovery=net.recovery;
      m.action=m.switchTarget=m.chooseWeapon=false;
    }
    const me=frame?.actors.find(a=>a.id===id);
    // Never upload the old wreck as the first pose of a fresh life.
    if(me&&me.life!==life)return true;
    const active=me?.alive&&!f.failure&&!f.crashed;
    const strike=selectBaseMode(m,frame,me,active&&!frame?.won,toast);
    const contact=active&&!strike?select(f,m,frame,me):null;
    const changed=contact&&m.targetId!=null&&contact.id!==m.targetId;
    const action=m.action&&!changed,switched=m.switchTarget,ready=m.ready&&m.targetId===contact?.id;
    m.action=m.switchTarget=m.chooseWeapon=false;
    m.targetId=contact?.id??null;
    m.target=contact?target.fromArray(contact.pos):null;
    trackContacts(m,frame,contact?me:null);
    m.ready=false;m.button='';m.aim=m.ratio=0;m.sensor=null;
    // Null designation means automatic tracking in the room. Keep it
    // from locking a passing fighter while the sight is aimed at a base.
    const designation=active&&strike?'base:'+m.baseMode:m.targetId;
    if(!frame?.won&&(!me||me.alive||m.rescue))net.send(f,designation,m.rescue);
    if(!me){
      rounds.clear();baseRounds.clear();
      m.rockets.length=0;
      if(m.manualShots)m.manualShots.length=0;
      m.incoming=m.contest=m.respawn=null;m.threat=0;
      m.code='SYNC';
      m.text=net.reconnecting?'Reconnecting  ·  Weapons on hold':'Joining formation';
      return;
    }

    m.contest=frame.contest;
    if(m.contest?.center){
      const [x,y,z]=m.contest.center;
      if(!hillMarked){
        if(!waypoint(f))setWaypoint(f,x,z,y);
        hillMarked=true;
      }
      const distance=Math.hypot(f.pos.x-x,f.pos.z-z);
      const bearing=headingText(Math.atan2(x-f.pos.x,f.pos.z-z));
      const range=(distance/1000).toFixed(1)+' km';
      m.holdSeconds=m.contest.hold?.[id]??0;
      m.hillCue=!me.alive?'Down':me.grace?'No capture':m.contest.inside.includes(id)?'In '+range:
        distance<=radius?'Climb':bearing+'° '+range;
    }
    m.team=me.team;m.scores=frame.scores;m.cooldown=me.cooldown;
    m.kills=me.kills;m.tags=m.deaths=me.deaths;
    missiles(m,frame,dt);
    updateBaseRounds(m,m.battle,baseRounds,dt);
    effects(f,m,frame,dt,play,toast);
    if(frame.won){
      const result=m.battle||m.contest,loss=result&&result.winner!==m.team;
      if(!m.formationWon){
        play(loss?'alert':'complete');
        if(!result)toast('Victory  ·  All interceptors destroyed',7.8);
        m.formationWon=true;
      }
      m.parking=null;m.incoming=null;m.threat=0;m.ratio=1;m.code=loss?'LOST':'WON';
      m.text=result?'Match complete  ·  Returning to lobby':'Airspace clear  ·  Returning to lobby';
      return;
    }
    if(m.flares.length&&f.time-m.flares[0].time>5)m.flares=m.flares.filter(p=>f.time-p.time<=5);
    if(!active){
      m.parking=null;m.incoming=null;m.threat=0;m.code='DOWN';
      if(!f.crashed&&!f.failure){f.surface='air';play('impact')}
      f.crashed=true;f.failure||='Shot down';
      m.returnBase=m.contest?'formation':me.team==='red'?'Carrier':'Runway 36';
      const r=m.rescue;
      if(r){
        m.respawn=null;
        if(me.rescue?.status==='lost'&&r.status!=='lost'){
          if(r.status==='descending')loseRescue(m,'Canopy struck or recovery timed out');
          else Object.assign(r,{status:'lost',elapsed:0,beacon:false,reason:'Recovery unsuccessful'});
        }
        if(me.rescue?.status==='cut'&&r.status!=='cut'){
          Object.assign(r,{status:'cut',elapsed:0,beacon:false,reason:'Canopy released',cutProgress:1});
        }
        if(r.status==='descending'){
          m.code='CHUTE';m.text='Steer to clear land';return;
        }
        if(!me.rescue||me.rescue.status==='descending'){
          m.text=r.status==='safe'?'Beacon transmitting':r.status==='cut'?'Releasing canopy':'Pilot lost';return;
        }
      }
      const seconds=Math.ceil(me.respawn);
      m.respawn=me.alive?null:me.respawn;
      if(me.alive){m.text='Aircraft lost';return}
      m.text='Respawn in '+seconds+' s';
      if(r)return; // The rescue HUD includes the timer and destination.
      if(seconds!==countdown){countdown=seconds;toast(m.text,1.2)}
      return;
    }
    defend(f,m,frame,play);
    if(me.ammo!=null&&m.loadout){
      const kit=m.loadout,empty=kit.missiles>0&&!me.ammo;
      kit.missiles=me.ammo;
      // selectBaseMode has already applied the room's bomb count. Keep
      // both magazines authoritative, even on an interrupted stop.
      const serviced=me.refills>refills;
      if(serviced)refills=me.refills;
      serviceOnline(f,m,me,serviced,play,toast);
      if(serviced||markedEmpty&&(me.ammo||kit.bombs)){
        if(autoMark&&autoMark===waypoint(f))clearWaypoint(f);
        autoMark=null;markedEmpty=false;
      }
      if(life>1&&f.grounded&&!f.arrested&&f.time<8&&me.ammo===4){
        m.code='LAUNCH';m.text=me.team==='red'?'Catapult  ·  Hold afterburner':
          'Runway 36  ·  Afterburner, pull up at 145 kt';
        return;
      }
      if(f.arrested){
        const hostile=m.battle&&me.team!=='red';
        // On the opposing deck a jet may clear the landing lane and
        // relaunch with its remaining fuel, but never receive supplies.
        if(hostile&&!f.arrest&&!f.speed&&!f.settling)f.catReady=true;
        if(hostile||f.catAligned||f.tow||f.catReady&&!m.parking){
          m.code='LAUNCH';m.text=hostile?'Enemy carrier  ·  No resupply':f.catAligned?'Ready for launch':'Catapult tow';
          return;
        }
        if(!m.parking){
          m.code='BASE';m.text='Carrier recovery';
          return;
        }
      }
      if(m.parking){
        m.code='BASE';m.ratio=m.parking.elapsed/serviceSeconds;
        m.text=m.ratio<1?'Ground crew':'Service complete';
        return;
      }
      if(m.contest&&!me.ammo){
        m.code='LOAD';m.text='Missile reload  ·  '+Math.ceil(me.cooldown)+' s';
        return;
      }
      if(!me.ammo&&!kit.bombs){
        const {field:base,name,range}=serviceDestination(f,m);
        if(empty||m.battle&&!markedEmpty){
          markedEmpty=true;
          if(!waypoint(f)){setWaypoint(f,base.x,base.z,base.y);autoMark=waypoint(f)}
          toast((m.battle?'Weapons':'Missiles')+' empty  ·  Land and stop for service',4);
        }
        m.code='RTB';m.text='Rearm  ·  '+name+'  '+(range/1852).toFixed(1)+' NM';
        return;
      }
      if(!me.ammo&&!strike){
        m.code='BOMB';m.text='Missiles empty  ·  Switch to bombs';
        return;
      }
    }
    const waiting=frame.time-pending<.5;
    function requestFire(mark,pose){
      pending=frame.time;m.ready=false;
      for(const track of airTracks)track.ready=false;
      net.fire(mark,pose).catch(error=>{
        if(net.id!==id||f.crashed||m.networkFrame?.match!==net.room?.match)return;
        pending=-Infinity;toast(error.message,1.5);
      });
    }
    if(me.grace){
      m.code='SAFE';m.button='Engage';
      m.text='Protected '+me.grace+' s  ·  Engage to end early';
      if(action&&!waiting)requestFire('contest:engage');
      return;
    }
    if(strike){
      aimBase(f,m,me,target,impact,waiting,action,toast,requestFire);
      return;
    }
    if(!contact){m.code='SCAN';m.text='Scanning for jets';return}
    if(switched)toast('Target  ·  '+contact.name,1.35);
    if(contact.grace){
      m.code='HOLD';m.text=contact.name+'  ·  Protected '+contact.grace+' s';
      return;
    }
    const sight=tracksById.get(contact.id);
    m.aim=m.ratio=sight?.lock??0;
    m.cooldown=sight?.wait??me.cooldown;
    if(m.aim>0)m.sensor=m.target;
    m.ready=m.aim>=1&&!m.cooldown&&!waiting;
    m.code=m.cooldown?'COOL':m.ready?'LOCK':'SEEK';
    m.button='Fire';
    const range=contact.npc?duelSkill(net.room?.difficulty).playerRange:5200;
    const cue=m.cooldown?'Next shot  ·  '+m.cooldown.toFixed(1)+' s':
      m.ready?'Locked  ·  Fire':waiting?'Launching':m.aim?'Hold for lock':
      f.pos.distanceTo(m.target)>range?'Close in':'Center target';
    const phase=contact.servicePhase;
    const status=phase==='return'?'Returning to base':phase==='approach'?'Landing':
      phase==='refuel'?'Refueling & rearming':phase==='launch'?'Taking off':phase==='rejoin'?'Rejoining':'';
    m.text=contact.name+'  ·  '+(status?status+'  ·  ':'')+cue;
    if(m.ready&&!ready)play('locked');
    if(!action)return;
    if(!m.ready){toast(cue,1.2);return}
    requestFire(contact.id);
  }
  return {update};
}
