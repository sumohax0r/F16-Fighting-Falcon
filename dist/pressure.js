// Queue independent pressure fronts on the flight clock. The strike may
// already have scrolled out of the camera when its sound reaches the jet.
import {clamp,position} from './flight.js';
import {damageScenery} from './settlements.js';
import {damageTerrain} from './terrain.js';
import {strikeWorld} from './worldDamage.js';
import {damageScale} from './payload.js';
import {damageReporter,flushDamage} from './ga-damage.js';
import {launchNova,updateNova} from './nova-game.js';
const delta=position();
export function blastSite(p,base,time,store,m,water=false){
  const radius=base*damageScale(store);
  if(!water)damageTerrain(p,radius,time,store);
  const report=damageReporter(m);
  // The wide wave batches even downtown buildings. Retain the immediate
  // crater and nearby tree and rock damage without building rubble twice.
  const wide=store==='bombNova'&&m?.id===0&&!m.online;
  const count=damageScenery(p,radius,time,report,wide)+(wide?0:strikeWorld(p,radius,time,store,report));
  if(report)flushDamage(m);
  return count;
}
export function pressure(f,m,play){
  function launch(p,time,scale,store,sea=false){
    if(store==='bombNova'&&launchNova(f,m,p,time,sea))return;
    (m.fronts??=[]).push({p:p.clone(),time,scale});
  }
  if(m.groundBlast&&m.blast&&m.sourceHit!==m.blast){
    m.sourceHit=m.blast;
    const store=m.blastStore??m.loadout?.outer;
    launch(m.blast,f.time-m.blastAge,damageScale(store),store,m.site?.sea);
    if(!m.id||m.id===7)blastSite(m.blast,43,f.time,store,m);
  }
  if(m.bombMiss&&m.burst&&m.sourceMiss!==m.burst){
    m.sourceMiss=m.burst;
    const store=m.burstStore??m.loadout?.outer;
    // Water and scenery contacts already carry a pressure front below.
    if(!m.burstWater&&!m.impacts?.some(hit=>hit.pos===m.burst))
      launch(m.burst,m.burstTime,.46*damageScale(store),store);
    if(!m.id||m.id===7)blastSite(m.burst,35,f.time,store,m,m.burstWater);
  }
  if(m.impacts?.length)for(const hit of m.impacts){
    if(hit.sent)continue;
    hit.sent=true;launch(hit.pos,hit.time,hit.scale,hit.store,hit.sea);
  }
  if(m.novaBlasts?.length)updateNova(f,m,play);
  const fronts=m.fronts;
  if(!fronts)return;
  for(let i=fronts.length-1;i>=0;i--){
    const wave=fronts[i],age=f.time-wave.time;
    const range=delta.subVectors(f.pos,wave.p).length();
    if(age>22){fronts.splice(i,1);continue}
    if(age*340<range)continue;
    fronts.splice(i,1);
    play('blastWave',range,wave.scale);
    const strength=wave.scale/(1+(range/920)**1.55);
    if(f.waveTime==null||strength>f.wavePower*Math.exp(-6*(f.time-f.waveTime))){
      f.waveTime=f.time;f.wavePower=strength;f.waveOrigin=wave.p;
    }
    const kick=clamp(1-range/780)**2*wave.scale;
    if(kick&&!f.grounded&&!f.crashed){
      delta.normalize();
      f.strikeRoll+=(delta.dot(f.right)*.43+.07)*kick;
      f.g+=clamp(delta.dot(f.up),-.65,.9)*1.24*kick;
    }
  }
}
