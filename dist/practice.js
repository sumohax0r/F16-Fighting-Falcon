// Free flight has two independent modes. Q selects a store without a lock.
// T hands the sight back to the practice contacts. A released round stays
// on its own flight path when the pilot changes modes or switches cameras.
import {removeContact} from './duel-pair.js';
import {burstMotion} from './burst-motion.js';
import {position,clamp} from './flight.js';
import {catalog,activeWeaponLabel,weaponCapacity,weaponChoices,weaponRail,weaponSide,missileSpec,spreadRocket,damageScale} from './payload.js';
import {spendWeapon} from './reload.js';
import {weaponReleased,weaponResolved} from './ga-combat.js';
import {freeStore,freeBomb,ballistic} from './drops.js';
import {baseContact,strikeVessels} from './vessels.js';
import {disableBase} from './practice-bases.js';
import {blastSite} from './pressure.js';
import {splash,waterContact,traceObstacle} from './impact-surface.js';
import {damageReporter} from './ga-damage.js';
const nose=position(0,0,-1),up=position(1,0,0),start=position(),point=position(),step=position(),gap=position();
function clear(m){
  m.target=m.sensor=m.lead=m.drop=m.prediction=null;
  m.observing=false;
  m.aim=m.ratio=0;m.ready=m.switchTarget=false;
  m.button=m.code=m.text='';
}
function switchStores(f,m,play,toast){
  if(m.bomb||m.rockets.length){toast('Finish the current shot first');return}
  const kit=m.loadout,options=weaponChoices(kit);
  // T gives the currently selected weapon to the corresponding tracking
  // sight. Completing the Q cycle instead clears the weapon preference.
  const track=m.freeAim&&m.switchTarget&&(m.air?m.enemies:m.targets)&&options.includes(kit?.selectedStore);
  let store=options[0];
  if(m.freeAim){
    const index=options.indexOf(kit?.selectedStore);
    // If the selected station is exhausted, continue past its category.
    // Never wrap from an empty bomb rack to a live missile before AUTO.
    store=m.switchTarget?null:index>=0?options[index+1]:
      m.air?options.find(id=>catalog[id].type==='bomb'):null;
  }
  clear(m);
  if(kit&&!track)kit.selectedStore=store||null;
  m.freeAim=!!store;
  if(!track)m.air=m.freeAim?catalog[store].type==='missile':!!(m.enemies&&(!m.targets||kit?.missiles));
  if(!m.freeAim)m.action=false;
  play('select');
  toast(m.freeAim?activeWeaponLabel(kit,m.air)+(m.air?'  ·  Nose sight':'  ·  Impact prediction'):
    track?activeWeaponLabel(kit,m.air)+'  ·  Target tracking':
    !options.length?'No weapons remaining':m.sandbox?'AUTO  ·  Target tracking':'Weapons safe',1.65,options);
}
// The selected sight stays armed when its last round leaves. Point back
// to an available action without switching modes or restarting the timer.
function emptyCue(f,m){
  const kit=m.loadout,other=m.air?kit.bombs:kit.missiles;
  if(f.losses>=4||f.losses&&!weaponCapacity(kit,f.losses)[m.air?'missiles':'bombs'])
    return other?'Rack damaged  ·  Switch weapon':'Wing damaged  ·  Reload unavailable';
  const seconds=Math.ceil(kit.reloadAt-f.time-1e-6);
  const reload=seconds>0?'Reload in '+seconds+' s':'Reload ready';
  return other?'Switch weapon  ·  '+reload:'Station empty  ·  '+reload;
}
function shoot(f,m,play,toast){
  const kit=m.loadout,key=m.air?'missiles':'bombs',number=kit[key];
  if(f.crashed)return;
  if(number<=0||f.grounded){toast(f.grounded?'Take off first':emptyCue(f,m));return}
  const rail=weaponRail(kit,m.air);
  const side=weaponSide(kit,rail);
  const b=freeStore(f,side,kit[rail],rail);
  b.kind=m.air?'missile':'bomb';
  b.serial=++m.shots;
  if(m.air){
    b.dir=nose.clone().applyQuaternion(b.rot);
    spreadRocket(b);
    b.speed=f.speed;
  }
  (m.manualShots??=[]).push(b);
  spendWeapon(kit,key,f.time);
  weaponReleased(m,b,true);
  if(b.store==='bombNova')toast('NOVA away  ·  Clear 10 km',3);
  play(m.air?'missile':'storeRelease');
}
// Find the first interception with the world instead of checking only the
// final sample. A fast shot can traverse a whole roof in a single frame.
function missile(b,dt,ground){
  b.age+=dt;
  const old=b.speed;
  const spec=missileSpec(b.store),ratio=spec.boost/585;
  b.speed=Math.min(832*ratio,old+dt*328*ratio*((spec.ramp??1.61)/1.61));
  const d=dt*.5*(old+b.speed),n=Math.max(1,Math.ceil(d/10));
  for(let i=0;i<n;i++){
    const p=b.pos;
    p.addScaledVector(b.dir,d/n);
    if(p.y<=Math.max(0,ground(p.x,p.z))){
      let lo=-d/n,hi=0;
      for(let j=0;j<9;j++){
        const t=(lo+hi)*.5;
        point.copy(p).addScaledVector(b.dir,t);
        if(point.y>Math.max(0,ground(point.x,point.z)))lo=t;else hi=t;
      }
      p.addScaledVector(b.dir,hi);
      return true;
    }
  }
  return false;
}
function intercept(p,q,center,r){
  step.subVectors(q,p);gap.subVectors(center,p);
  const t=clamp(gap.dot(step)/Math.max(1e-8,step.lengthSq()));
  if(gap.addScaledVector(step,-t).lengthSq()>r*r)return false;
  q.copy(p).addScaledVector(step,t);return true;
}
export function registerImpact(f,m,b,ground,toast){
  const p=b.pos.clone(),isBomb=b.kind==='bomb';
  const sea=!b.object&&waterContact(p,ground);
  if(sea)p.y=Math.max(0,ground(p.x,p.z));
  const kind=b.object||'';
  const radius=isBomb?43:16;
  const count=kind==='air'?0:blastSite(p,radius,f.time,b.store,b.hostile?null:m,sea);
  // A strike on a neighbouring fixture can still collapse the designated
  // hangar. Match the airfield's blast radius without changing the actual
  // impact point, object type, or its destruction report.
  if(kind!=='air'&&!m.online&&m.site?.base==='blue'&&baseContact(m.site,p,p,radius*damageScale(b.store))<=1)
    disableBase(m,f.time,p);
  if(count)toast((kind?kind[0].toUpperCase()+kind.slice(1)+' hit':'Direct hit')+'  ·  '+count+' destroyed');
  if(sea)return splash(m,p,f.time,b.store??b.kind,b.serial);
  let scale=isBomb?.92:.49;
  if(kind==='car')scale*=.74;
  if(kind==='shop'||kind==='apartment'||kind==='ship')scale*=1.26;
  if(kind==='air')scale=.36;
  scale*=damageScale(b.store);
  const entry={pos:p,time:f.time,sea,scale,kind,store:b.store,serial:b.serial};
  (m.impacts??=[]).push(entry);
  return entry;
}
function advance(f,m,dt,ground,toast){
  const shots=m.manualShots;
  for(let i=shots.length-1;i>=0;i--){
    const b=shots[i];
    start.copy(b.pos);
    let hit=b.kind==='bomb'?freeBomb(f,b,dt,ground):missile(b,dt,ground);
    const wall=traceObstacle(start,b.pos);
    if(wall){b.pos.copy(wall);b.object=wall.kind;hit=true}
    // intercept clips b.pos. Testing the second contact against that
    // shortened segment also handles two silhouettes crossing each other.
    let jet,motion;
    if(m.wingman){
      for(const foe of m.foes)if(intercept(start,b.pos,foe.pos,9))jet=foe;
    }else if(m.foe&&intercept(start,b.pos,m.foe.pos,9))jet=m.foe;
    const blast=!jet&&hit&&b.kind==='bomb'?20*damageScale(b.store):0;
    const base=m.site?.base&&!m.site.disabled;
    const surface=strikeVessels(m,start,b.pos,blast,f.time,dt);
    if(surface){
      b.object=surface;hit=true;
      if(base&&m.site.disabled)toast(surface==='ship'?'Carrier hit':'Hangar hit');
      else toast(surface==='ship'?'Ship disabled':'Radar disabled');
    }else if(jet){
      b.object='air';motion=burstMotion(jet.rot??m.rotation,jet.speed);
      m.kills++;removeContact(m,jet,f.time);
      damageReporter(m)?.('air');
      hit=true;toast('Jet down');
    }
    if(hit){
      const impact=registerImpact(f,m,b,ground,toast);
      if(motion)impact.motion=motion;
      weaponResolved(m,b,true,impact.kind||'terrain');
    }else if(b.age>(b.kind==='bomb'?165:missileSpec(b.store).life)){
      weaponResolved(m,b,false,'none');
    }else continue;
    shots.splice(i,1);
  }
}
const roofMark={};
function bombMark(f,m,ground){
  const rail=weaponRail(m.loadout,false);
  const mark=ballistic(f,ground,m.prediction||{},rail,true),site=m.site;
  if(m.online||!site?.base||site.disabled||site.friendly)return mark;
  const height=site.pos.y+(site.bounds?.[2]??0);
  if(mark.point.y>=height||f.pos.y<=height)return mark;
  // Test the descending crossing of the actual deck or roof plane. Sampling
  // a raised terrain patch would catch a bomb passing *under* the carrier
  // rim, or skip an edge entirely between terrain probes at high speed.
  ballistic(f,()=>height,roofMark,rail);
  if(roofMark.time>=0&&roofMark.time<mark.time&&baseContact(site,roofMark.point,roofMark.point)<=1){
    mark.point.copy(roofMark.point);
    mark.time=roofMark.time;
    mark.range=roofMark.range;
  }
  return mark;
}
export function updateFree(f,m,dt,play,toast,ground){
  if(m.impacts)while(m.impacts.length&&f.time-m.impacts[0].time>6.25)m.impacts.shift();
  if(m.manualShots?.length&&dt>0)advance(f,m,dt,ground,toast);
  if(m.chooseWeapon||m.freeAim&&m.switchTarget){
    switchStores(f,m,play,toast);m.chooseWeapon=false;
  }
  if(!m.freeAim)return;
  if(m.action){shoot(f,m,play,toast);m.action=false}
  const left=m.loadout[m.air?'missiles':'bombs'];
  m.code=m.air?'VIS':'CCIP';
  m.button=f.grounded||!left?'':m.air?'Fire':'Release';
  m.text=f.grounded?'Take off to begin':!left?emptyCue(f,m):m.air?'Nose sight  ·  No lock required':'Impact point  ·  Release at will';
  if(!m.air&&left&&!f.grounded&&catalog[m.loadout[weaponRail(m.loadout,false)]]?.laser)
    m.text=m.targets?'Unguided  ·  Switch to target tracking for laser':'Unguided  ·  Enable targets for laser';
  m.ready=false;
  if(!left||f.grounded){m.prediction=null;return}
  if(m.air){
    const cue=m.prediction??={point:position()};
    cue.point.copy(nose).applyAxisAngle(up,f.aoa||0).applyQuaternion(f.rot).multiplyScalar(2300).add(f.pos);
    cue.time=cue.range=0;
  }else m.prediction=bombMark(f,m,ground);
}
