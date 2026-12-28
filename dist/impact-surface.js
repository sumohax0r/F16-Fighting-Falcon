import {riverWater} from './terrain.js';
import {catalog,damageScale} from './payload.js';
import {traceBuildings,traceScenery} from './settlements.js';
import {traceWorld} from './worldDamage.js';

// Districts and independent world layers can overlap. Keep the closest
// contact on the finite flight segment, including its actual object type.
export function traceObstacle(a,b,prediction=false){
  // The sight can span kilometres every frame. Only an actual projectile
  // should generate distant forest tiles to check individual trees.
  return traceWorld(a,b,prediction?traceBuildings(a,b):traceScenery(a,b));
}

// Only bare surface contacts count. A deck hit or an airburst above the
// coast must never become a splash simply because the seabed is below it.
export function waterContact(p,ground){
  const h=ground?.(p.x,p.z)??0;
  return p.y<=Math.max(0,h)+.05&&(h<=0||riverWater(p.x,p.z,h));
}

// Keep the actual store and release ID. The player can change weapons
// while a round is in flight, and two impacts can share a frame.
export function splash(m,pos,time,store,serial,scale){
  scale??=(catalog[store]?.type==='bomb'?.92:.49)*damageScale(store);
  const event={kind:'water',sea:true,pos,time,store,serial,scale};
  (m.impacts??=[]).push(event);
  return event;
}

export function bombMiss(m,shot,time,ground){
  m.burst=shot.pos.clone();m.burstTime=time;m.burstAge=0;m.bombMiss=true;
  m.burstStore=shot.store;
  m.burstWater=!shot.object&&waterContact(m.burst,ground);
  if(m.burstWater)splash(m,m.burst,time,shot.store??'bomb',shot.serial);
  else if(shot.object){
    (m.impacts??=[]).push({kind:shot.object,sea:false,pos:m.burst,time,store:shot.store,
      serial:shot.serial,scale:.46*damageScale(shot.store)});
  }
}
