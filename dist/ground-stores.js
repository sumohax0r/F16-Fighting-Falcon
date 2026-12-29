import {catalog,rackSize,remaining} from './payload.js';
import {loadedRounds} from './ground-crew.js';

const rails=['tip','outer','inner'];

function startRearm(kit,losses){
  // Read the old station counts together, before changing rack damage.
  // Category totals alone cannot represent an interrupted mixed reload.
  Object.assign(kit,{
    tipLeft:remaining(kit,'tip',losses),
    outerLeft:remaining(kit,'outer',losses),
    innerLeft:remaining(kit,'inner',losses)
  });
  const stations=rails.filter(rail=>{
    const type=catalog[kit[rail]].type;
    return type==='missile'||type==='bomb';
  });
  // Keep category counters consistent even if an older kit carried no
  // station damage record and the airframe already lost a mount.
  let total=0;
  kit.missiles=kit.bombs=0;
  for(const rail of stations){
    const rounds=kit[rail+'Left'];
    kit[catalog[kit[rail]].type+'s']+=rounds;
    total+=rackSize(kit,rail,0)-rounds;
  }
  const selected=stations.findIndex(rail=>kit[rail]===kit.selectedStore);
  return {stations,total,next:Math.max(0,selected),loaded:0};
}

// The caller repairs the aircraft first, then fills the available tanks.
// A new visit gets a new stop, but retains every round already installed.
export function serviceStores(f,kit,stop,progress){
  const losses=f.losses??0,previous=kit.rackLosses??losses;
  const crew=stop.rearm??=startRearm(kit,previous);
  // A repaired left mount can sit empty until its turn. Keep an existing
  // right store on its own side even if the pilot leaves in that interval.
  if(previous===1&&!losses&&kit.innerLeft===1&&crew.stations.includes('inner'))kit.innerRightOnly=true;
  kit.rackLosses=losses;
  if(progress>0&&kit.extra&&kit.droppedAt>=0&&losses<2){
    kit.droppedAt=-1;
    delete kit.dropPose;
  }

  const due=loadedRounds(crew.total,progress),before=crew.loaded;
  // Rotate between fitted types so a pod's twelve rockets never hold up
  // the rest of the loadout. Skip broken pylons until repairs catch up.
  const {stations}=crew;
  let skipped=0;
  while(crew.loaded<due&&skipped<stations.length){
    const rail=stations[crew.next];
    crew.next=(crew.next+1)%stations.length;
    if(kit[rail+'Left']>=rackSize(kit,rail,losses)){
      skipped++;
      continue;
    }
    kit[rail+'Left']++;
    kit[catalog[kit[rail]].type+'s']++;
    if(rail==='inner')delete kit.innerRightOnly;
    crew.loaded++;
    skipped=0;
  }
  if(progress>=1&&crew.loaded===crew.total)kit.reloadAt=0;
  return crew.loaded-before;
}
