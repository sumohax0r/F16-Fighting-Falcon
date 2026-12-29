import {launchHoldSeconds} from './flight.js';
import {serviceAt} from './airfields.js';
import {capacity,refuel} from './payload.js';
import {reloadWeapons} from './reload.js';

export const serviceSeconds=5;
const silent=()=>{};

// Keep the launch checklist in the existing hint slot. The multiplayer
// objective panel already displays the server's refueling countdown.
export function deckCue(f,m,u,touch,towHoldSeconds){
  if(f.hook&&!f.grounded&&!f.arrested)return {label:'Tailhook down'};
  if(f.tow)return {label:'Aligning with catapult',progress:f.tow.elapsed/f.tow.duration};
  if(f.arrest)return {label:'Wire caught'};
  if(f.deckParked&&f.catAligned){
    if(f.dry)return {label:'No fuel for launch'};
    if(u.brake)return {label:'Release brakes first'};
    if(f.deckHold)return {label:u.burner?'Release afterburner':'Release throttle first'};
    const power=u.gamepad?'D-pad ↑':touch?'+':'W';
    const burner=u.gamepad?'RT':touch?'A/B':'Shift';
    const key=u.burner?burner:power;
    return {key,label:f.launchHold?'Launching':'Hold to launch · or '+burner,
      progress:f.launchHold/launchHoldSeconds};
  }
  if(f.arrested){
    if(!f.catReady&&!m.online){
      const armed=!m.id&&(m.loadout?.missiles||m.loadout?.bombs||m.loadout?.reloadAt);
      return {label:armed?'Refueling and rearming':'Refueling',progress:(m.parking?.elapsed||0)/serviceSeconds};
    }
    return null;
  }
  if(f.canTow)return {key:u.gamepad?'LT':touch?'Brake':'B',label:'Hold '+towHoldSeconds+' s to line up',
    progress:f.towHold/towHoldSeconds};
  return null;
}

// One service per continuous stop. Keep the original kit object, shot
// numbers, live projectiles and score. Multiplayer is serviced by the host.
export function serviceFreeFlight(f,m,dt,play,toast){
  // Scripted sorties keep their issued stores. A cable catch still needs
  // fuel and a release to the launch crew if the sortie is continuing.
  if(m.online||!m.loadout||m.done||f.failure||m.id!==0&&!f.arrested)return;
  // Cable runout does not count as parked. Once serviced, a tow and
  // the subsequent wait on the shuttle are part of that same stop.
  if(f.arrest||f.arrested&&f.catReady){m.parking=null;return}
  const base=f.grounded&&serviceAt(f);
  if(!base){m.parking=null;return}
  const kit=m.loadout;
  if(m.parking?.base!==base){
    // The parked start has already been serviced. Preserve the takeoff cue.
    const fresh=!f.arrested&&f.time===0&&!kit.reloadAt&&kit.droppedAt<0&&f.fuel>=capacity(kit,f.losses);
    m.parking={base,elapsed:fresh?serviceSeconds:0};
  }
  const stop=m.parking;
  if(stop.elapsed>=serviceSeconds)return;
  stop.elapsed+=dt;
  if(stop.elapsed<serviceSeconds-1e-6){
    const seconds=Math.ceil(serviceSeconds-stop.elapsed-1e-6);
    if(!f.arrested&&stop.seconds!==seconds){
      stop.seconds=seconds;
      toast('Refueling and rearming  ·  '+seconds+' s',1.1);
    }
    return;
  }
  stop.elapsed=serviceSeconds;
  if(!m.id&&kit.extra&&kit.droppedAt>=0&&f.losses<2){
    kit.droppedAt=-1;delete kit.dropPose;
  }
  // Reuse the manual reload's station and wing damage checks.
  if(!m.id)reloadWeapons(f,m,silent,silent);
  refuel(f);
  if(base==='carrier')f.parkOnDeck?.();
  if(f.arrested)f.catReady=true;
  play('select');
  toast(!m.id&&(kit.missiles||kit.bombs)?'Refueled and rearmed':'Refueled',3);
}
