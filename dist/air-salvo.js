import {flyMissile} from './operations.js';
import {weaponResolved} from './ga-combat.js';

// The sight may be on the next fighter already. Guide every missile at the
// contact it actually left the rail for. Keep using the real mission so the
// impact, water and telemetry handlers see the same launch and release IDs.
export function stepSalvo(f,m,dt,ground,resolve){
  const queue=m.rockets;
  for(let i=0;i<queue.length;){
    const shot=queue[i],target=shot.track;
    let result;
    if(!target?.pos||target.hidden||target.hostile===false){
      result=shot.result='lost';
      weaponResolved(m,shot,false,'none');
    }else{
      result=flyMissile(f,m,dt,ground,shot,target.pos);
      if(result)shot.impactPos=result==='hit'?target.pos.clone():m.burst;
    }
    if(!result){i++;continue}
    queue.splice(i,1);
    resolve(shot,result);
  }
}
