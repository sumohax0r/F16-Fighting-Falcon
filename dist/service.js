import {launchHoldSeconds} from './flight.js';
import {serviceAt} from './airfields.js';
import {capacity,weaponCapacity} from './payload.js';
import {serviceSeconds} from './ground-crew.js';
import {repairAircraft,resetRepairs,aircraftIntegrity} from './ground-repair.js';
import {serviceStores} from './ground-stores.js';

export {serviceSeconds};

export function deckCue(f,m,u,touch,towHoldSeconds){
  if(f.hook&&!f.grounded&&!f.arrested)return {label:'Tailhook down'};
  if(f.tow)return {label:'Aligning with catapult',progress:f.tow.elapsed/f.tow.duration};
  if(f.arrest)return {label:'Wire caught'};
  const early=f.arrested&&!f.catReady;
  if(f.deckParked&&(f.catAligned||early)){
    const progress=f.launchHold?f.launchHold/launchHoldSeconds:early?m.parking?.progress:0;
    if(f.dry||f.gearFailure)return {label:early?'Ground crew':f.dry?'No fuel for launch':'Gear damaged',progress};
    if(u.brake)return {label:'Release brakes first',progress};
    if(f.deckHold)return {label:u.burner?'Release afterburner':'Release throttle first',progress};
    const power=u.gamepad?'D-pad ↑':touch?'+':'W';
    const burner=u.gamepad?'RT':touch?'A/B':'Shift';
    const key=u.burner?burner:power;
    return {key,label:early?'Hold to tow early':f.launchHold?'Launching':'Hold to launch · or '+burner,progress};
  }
  if(f.canTow)return {key:u.gamepad?'LT':touch?'Brake':'B',label:'Hold '+towHoldSeconds+' s to line up',
    progress:f.towHold/towHoldSeconds};
  return null;
}

export function endStop(f,m){
  if(m.parking)resetRepairs(f);
  m.parking=null;
}

function parked(f){
  if(f.failure||f.arrest||f.catapult||f.catReady||f.rescue||f.ejected)return null;
  return serviceAt(f);
}

function beginStop(f,m,base,rearm=true){
  endStop(f,m);
  const kit=m.loadout,full=m.online?null:weaponCapacity(kit);
  const ammo=kit.missiles+kit.bombs;
  const slots=m.online?(m.battle?6:4):rearm?full.missiles+full.bombs:ammo;
  // A new parked flight has already been serviced. Preserve its takeoff cue.
  const fresh=!m.online&&!f.arrested&&f.time===0&&!kit.reloadAt&&kit.droppedAt<0&&
    f.fuel>=capacity(kit)&&ammo===slots&&aircraftIntegrity(f)===1;
  return m.parking={base,elapsed:fresh?serviceSeconds:0,duration:serviceSeconds,
    allowsRearm:rearm,active:false,progress:fresh?1:0,capacity:slots,ammo};
}

function service(f,m,stop,seconds,play,toast){
  const elapsed=seconds>=serviceSeconds-1e-6?serviceSeconds:seconds;
  if(elapsed<=stop.elapsed)return;
  const kit=m.loadout,progress=elapsed/serviceSeconds;
  // Engage the neutral interlock before the first fuel reaches a dry jet.
  if(stop.base==='carrier'&&!f.deckParked)f.parkOnDeck?.();
  repairAircraft(f,progress);
  // Scripted sorties keep their issued stores. Only the host can add
  // multiplayer rounds, and its snapshot already contains those counts.
  if(!m.online&&stop.allowsRearm)serviceStores(f,kit,stop,progress);
  else kit.rackLosses=f.losses||0;

  // Spread the remaining deficit over the remaining time. This accounts
  // for idle burn and tanks reattached as damaged pylons come back.
  const limit=f.fuelCapacity=capacity(kit,f.losses);
  const fraction=(elapsed-stop.elapsed)/(serviceSeconds-stop.elapsed);
  f.fuel=progress===1?limit:f.fuel+Math.max(0,limit-f.fuel)*fraction;
  f.dry=f.fuel<=0;
  Object.assign(stop,{elapsed,progress,active:progress<1,ammo:kit.missiles+kit.bombs,
    fuel:f.fuel/limit,integrity:aircraftIntegrity(f)});
  if(stop.active)return;
  resetRepairs(f);
  if(f.arrested)f.catReady=true;
  play('select');
  toast(stop.allowsRearm&&stop.ammo?'Refueled and rearmed':'Refueled',3);
}

// The final recovery of an escort also authorizes a full rearm. A
// mid-mission wire catch otherwise preserves the limited mission stores.
export function serviceRecovery(f,m,dt,play,toast,rearm=true){
  if(m.online)return false;
  const base=m.loadout&&!m.done&&f.grounded&&parked(f);
  if(!base){endStop(f,m);return false}
  const stop=m.parking?.base===base?m.parking:beginStop(f,m,base,rearm);
  service(f,m,stop,stop.elapsed+dt,play,toast);
  return stop.progress===1;
}

export function serviceFreeFlight(f,m,dt,play,toast){
  if(m.id&&!f.arrested)return;
  serviceRecovery(f,m,dt,play,toast,!m.id);
}

// Online progress is absolute. A repeated snapshot cannot refill twice,
// and starting a new stop never rolls back work already done.
export function serviceOnline(f,m,me,serviced,play,toast){
  const base=parked(f),elapsed=serviced?serviceSeconds:me.service;
  if(!base||!(elapsed>0)||m.battle&&base!==(me.team==='red'?'carrier':'airport'))return endStop(f,m);
  const stop=m.parking?.base===base&&m.parking.elapsed<=elapsed?m.parking:beginStop(f,m,base);
  service(f,m,stop,elapsed,play,toast);
}
