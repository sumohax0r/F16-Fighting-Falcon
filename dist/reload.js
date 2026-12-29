import {serviceAt} from './airfields.js';
import {advanceStore,remaining,weaponCapacity,weaponRail} from './payload.js';

// Store the deadline on the installed kit. It survives Continue flight
// and pauses with simulation time. A rejected shot never starts the timer.
export function spendWeapon(kit,key,time){
  if(kit.selectedStore||kit.tipLeft!=null){
    const rail=weaponRail(kit,key==='missiles');
    if(kit.tipLeft==null){
      // Read all three before switching to per-station accounting.
      Object.assign(kit,{tipLeft:remaining(kit,'tip'),outerLeft:remaining(kit,'outer'),innerLeft:remaining(kit,'inner')});
    }
    kit[rail+'Left']--;
  }
  kit[key]--;
  advanceStore(kit);
  kit.reloadAt=time+5;
}
const wait=(f,kit)=>Math.max(0,Math.ceil((kit.reloadAt||0)-f.time-1e-6));
const unavailable=(f,m)=>(m.id>=20&&m.id<=40)||f.crashed||f.failure||m.done||m.failedDrop||!m.loadout;
const full=(kit,capacity)=>kit.missiles>=capacity.missiles&&kit.bombs>=capacity.bombs;

const atCrew=(f,m)=>m.parking?.active||f.grounded&&serviceAt(f);

export function reloadWeapons(f,m,play,toast){
  if(unavailable(f,m))return false;
  if(m.strike){toast('Two stores issued  ·  No airborne resupply',2);return false}
  if(m.online){toast('Stop at a friendly base · 5 s for full service',3);return false}
  if(atCrew(f,m))return false;
  if(f.losses>=4){toast('Wing damaged  ·  Reload unavailable',1.5);return false}
  const kit=m.loadout,capacity=weaponCapacity(kit,f.losses);
  if(full(kit,capacity)){
    toast(capacity.missiles||capacity.bombs?'Weapons full':'No weapons fitted',1.3);return false;
  }
  const seconds=wait(f,kit);
  if(seconds){toast('Reload in '+seconds+' s',1);return false}
  // Leave shots and all flying projectiles intact. Shot numbers also
  // identify rounds across replay frames and drive the cockpit animation.
  Object.assign(kit,capacity);
  if(kit.tipLeft!=null){
    delete kit.tipLeft;delete kit.outerLeft;delete kit.innerLeft;
  }
  if(f.losses)kit.rackLosses=f.losses;
  advanceStore(kit);
  kit.reloadAt=0;
  play('select');toast('Weapons reloaded',1.5);
  return true;
}

export function showReload(button,f,m){
  const hide=!!(m.online||m.strike||unavailable(f,m)||atCrew(f,m)||f.losses>=4||!m.loadout.reloadAt||
    f.losses&&full(m.loadout,weaponCapacity(m.loadout,f.losses)));
  if(button.hidden!==hide)button.hidden=hide;
  if(hide)return;
  const seconds=wait(f,m.loadout);
  const label=seconds?'Reload '+seconds+' s':'Reload';
  if(button.lastElementChild.textContent!==label)button.lastElementChild.textContent=label;
  if(button.disabled!==!!seconds)button.disabled=!!seconds;
}
