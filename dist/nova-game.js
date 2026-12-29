// NOVA is a fictional solo Free Flight effect. Keep simulation state out of
// the immutable, shared replay events so scrubbing never reapplies damage.
import {NOVA_SPEED,NOVA_RADIUS,NOVA_REACH,NOVA_LIFE,NOVA_LETHAL,NOVA_DAMAGE,NOVA_SOUND} from './nova.js';
import {removeContact} from './duel-pair.js';
import {applyNovaArea} from './nova-area.js';
import {strikeAirframe} from './contact.js';
import {disableBase} from './practice-bases.js';
import {damageReporter} from './ga-damage.js';
import {routes,berths,ferryPose} from './vessels.js';

const progress=new WeakMap();
export function launchNova(f,m,pos,time,sea){
  if(m.id!==0||m.online||m.replay)return false;
  const event={pos:pos.clone(),time,sea:!!sea,range:f.pos.distanceTo(pos)};
  const vessels=[];
  const register=(id,x,z)=>{
    const distance=Math.hypot(pos.x-x,pos.y,pos.z-z);
    if(distance<=NOVA_RADIUS&&m.wrecks?.[id]==null)vessels.push({id,distance});
  };
  routes.forEach((route,id)=>{
    const {x,z}=ferryPose(route,time);
    register(id,x,z);
  });
  berths.forEach(([x,z,length],i)=>register(i+routes.length,x+length/2,z));
  progress.set(event,{vessels,arrived:false,areaDone:false});
  m.novaBlasts=[...(m.novaBlasts||[]),event];
  return true;
}

function sweepActors(m,wave,event,radius){
  const {pos,time}=event,site=m.site;
  const report=damageReporter(m);
  if(site?.pos&&!site.friendly&&!site.disabled&&site.pos.distanceTo(pos)<=radius){
    const at=time+site.pos.distanceTo(pos)/NOVA_SPEED;
    if(site.base)disableBase(m,at,site.pos);
    else{
      site.disabled=true;site.hitTime=at;m.hits=(m.hits||0)+1;
      report?.(site.sea?'ship':'radar');
    }
  }
  for(const {id,distance} of wave.vessels){
    if(distance>radius||m.wrecks?.[id]!=null)continue;
    m.wrecks={...m.wrecks,[id]:time+distance/NOVA_SPEED};
    report?.('ship');
  }
  for(let i=m.wingman?m.foes.length-1:0;i>=0;i--){
    const foe=m.wingman?m.foes[i]:m.foe;
    if(!foe?.pos||foe.pos.distanceTo(pos)>radius)continue;
    m.kills=(m.kills||0)+1;
    removeContact(m,foe,time+foe.pos.distanceTo(pos)/NOVA_SPEED);
    report?.('air');
  }
}

function hitJet(f,event,play){
  const {pos,range}=event;
  if(f.crashed)return;
  play('blastWave',range,NOVA_SOUND);
  if(range>NOVA_REACH)return;
  const side=(f.pos.x-pos.x)*f.right.x+(f.pos.z-pos.z)*f.right.z<0?-1:1;
  const force=.34+.66*Math.min(1,(NOVA_REACH-range)/(NOVA_REACH-NOVA_LETHAL));
  f.waveOrigin=pos;f.waveTime=f.novaTime=f.time;f.wavePower=force*2.7;
  if(range>=NOVA_LETHAL&&range<=NOVA_DAMAGE){
    strikeAirframe(f,side,.7-.26*(range-NOVA_LETHAL)/(NOVA_DAMAGE-NOVA_LETHAL),true);
  }
  if(range<NOVA_LETHAL||f.damage>=1){
    f.damage=1;f.failure='Aircraft destroyed by the NOVA shockwave.';
    if(!f.grounded)f.surface='air';
    f.crashed=true;play('impact');return;
  }
  if(!f.grounded){
    f.novaKick=side*force;
    f.strikeRoll=side*force*4.3;
    f.stall=Math.max(f.stall,.96*force);
  }
  f.queue.push(range<=NOVA_DAMAGE?'NOVA  ·  Heavy damage': 'NOVA  ·  Shockwave');
}

export function updateNova(f,m,play){
  if(!m.novaBlasts?.length||m.replay||m.online||m.id!==0)return;
  const now=f.time+(f.crashTime||0);
  for(const event of m.novaBlasts){
    const wave=progress.get(event),age=now-event.time;
    if(!wave||age<0)continue;
    const radius=age*NOVA_SPEED;
    if(!wave.areaDone){
      sweepActors(m,wave,event,Math.min(NOVA_RADIUS,radius));
      applyNovaArea(event,age,m);
      wave.areaDone=radius>=NOVA_RADIUS;
    }
    // The outcome depends on separation at detonation. The shock and
    // sound wait until the visible front actually reaches the moving jet.
    if(!wave.arrived&&radius>=f.pos.distanceTo(event.pos)){
      wave.arrived=true;
      hitJet(f,event,play);
    }
  }
  if(now-m.novaBlasts[0].time>NOVA_LIFE)
    m.novaBlasts=m.novaBlasts.filter(e=>now-e.time<=NOVA_LIFE);
}
