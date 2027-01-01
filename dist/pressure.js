// Queue independent pressure fronts on the flight clock. The strike may
// already have scrolled out of the camera when its sound reaches the jet.
import {clamp,position} from './flight.js';
import {damageScenery} from './settlements.js';
import {damageTerrain} from './terrain.js';
import {craterReach} from './craters.js';
import {crashImpact} from './crash-impact.js';
import {traceObstacle} from './impact-surface.js';
import {strikeWorld} from './worldDamage.js';
import {coreFuel,damageScale} from './payload.js';
import {damageReporter,flushDamage} from './ga-damage.js';
import {launchNova,updateNova} from './nova-game.js';
import {burstMaterial} from './burst-material.js';
import {playArrival} from './impact-audio.js';
const delta=position();
export function blastSite(p,base,time,store,m,water=false,velocity){
  const radius=base*damageScale(store);
  const cut=!water&&damageTerrain(p,radius,time,store,velocity);
  const reach=cut?craterReach(radius,store):0;
  const report=damageReporter(m);
  // The wide wave batches even downtown buildings. Retain the immediate
  // crater and nearby tree and rock damage without building rubble twice.
  const wide=store==='bombNova'&&m?.id===0&&!m.online;
  const count=damageScenery(p,radius,time,report,wide,reach)+(wide?0:strikeWorld(p,radius,time,store,report));
  if(report)flushDamage(m);
  return count;
}
// Only the first live contact can change the world. Camera cuts and
// recorder seeks recreate the wreck against the existing damage history.
export function aircraftImpact(f,m){
  if(!f.crashed||f.crashTime||f.impactApplied||m?.rescue||m?.online||m?.replay)return 0;
  if(f.surface==='air'&&!f.crossingImpact||/destroyed by the NOVA/i.test(f.failure))return 0;
  const hit=crashImpact(f);
  if(!hit.blast||hit.deck||hit.water||hit.air&&!hit.elevated&&!f.crossingImpact)return 0;
  f.impactApplied=true;
  // Equivalent blast volume scales with kinetic energy and available
  // fuel. Even a dry jet can gouge the ground at high closing speed.
  const fuel=f.dry?0:clamp((f.fuel??coreFuel)/coreFuel);
  const energy=.64*(hit.speed/250)**2+.16*(hit.impact/140)**2+.36*fuel*hit.shock;
  const radius=40*Math.cbrt(clamp(energy));
  let point=position().copy(f.pos),velocity;
  if(hit.structure&&f.forward){
    // The sweep stops at the leading probe, up to a nose length from
    // the aircraft origin. Keep roof hits on the wall or roof itself.
    const nose=point.clone().addScaledVector(f.forward,10);
    point=traceObstacle(point,nose,true)??point;
  }else if(!hit.structure&&!hit.air){
    // The first station can touch before the fuselage reaches grade.
    point.y=f.ground?.(point.x,point.z)??hit.elevation;
    velocity=hit.course.multiplyScalar(hit.horiz);
    velocity.y=hit.climb;
  }
  return blastSite(point,radius,f.time,'aircraft',m,false,velocity);
}
export function pressure(f,m,play){
  function launch(p,time,scale,store,sea=false,material){
    if(store==='bombNova'&&launchNova(f,m,p,time,sea))return;
    (m.fronts??=[]).push({p:p.clone(),time,scale,material});
  }
  if(m.groundBlast&&m.blast&&m.sourceHit!==m.blast){
    m.sourceHit=m.blast;
    const store=m.blastStore??m.loadout?.outer;
    launch(m.blast,f.time-m.blastAge,damageScale(store),store,m.site?.sea,burstMaterial(m));
    if(!m.online&&(!m.id||m.id===7))blastSite(m.blast,43,f.time,store,m,m.site?.sea);
  }
  if(m.bombMiss&&m.burst&&m.sourceMiss!==m.burst){
    m.sourceMiss=m.burst;
    const store=m.burstStore??m.loadout?.outer;
    // Water and scenery contacts already carry a pressure front below.
    if(!m.burstWater&&!m.impacts?.some(hit=>hit.pos===m.burst))
      launch(m.burst,m.burstTime,.46*damageScale(store),store);
    if(!m.online&&(!m.id||m.id===7))blastSite(m.burst,35,f.time,store,m,m.burstWater);
  }
  if(m.impacts?.length)for(const hit of m.impacts){
    if(hit.sent)continue;
    hit.sent=true;launch(hit.pos,hit.time,hit.scale,hit.store,hit.sea,hit.kind?burstMaterial(m,hit):undefined);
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
    playArrival(play,f,wave.p,range,wave.scale,wave.material);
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
