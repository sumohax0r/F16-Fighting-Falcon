import {activeWeaponLabel,catalog,weaponChoices,weaponCode,weaponRail} from './payload.js';

// Only these encounters run their guidance against interchangeable stores.
// A scripted Fire action or a spare pair aboard a transport escort isn't
// permission to replace the objective with a manual weapon sight.
function choices(m){
  if(!m.loadout||m.done||m.online||m.rescue||m.failedDrop)return;
  const air=m.id===5&&!m.droneKill||m.id===13&&!!m.storyFlight?.foe;
  if(!air&&m.id!==7)return;
  const type=air?'missile':'bomb';
  const options=weaponChoices(m.loadout).filter(id=>catalog[id].type===type);
  if(options.length>1)return options;
}

export function missionWeapon(m){
  return choices(m)?weaponCode(m.loadout,m.id!==7):'';
}

export function cycleMissionWeapon(m,play,toast){
  const options=choices(m);
  if(!options)return false;
  if(m.bomb){
    toast('Guide the bomb to impact first',1.5);
    return true;
  }
  const kit=m.loadout,air=m.id!==7;
  const active=kit[weaponRail(kit,air)];
  kit.selectedStore=options[(options.indexOf(active)+1)%options.length];
  // A queued press belonged to the previous pair. Keep the aircraft track
  // and chase cooldown, but discard the old bomb's release solution and laser.
  m.action=false;
  if(!air&&m.drop){
    m.drop=null;m.aim=0;m.ready=false;
    if(m.armed&&m.phase){m.code='HOLD';m.text='Check release cue'}
  }
  play('select');
  toast(activeWeaponLabel(kit,air),1.65,options);
  return true;
}
