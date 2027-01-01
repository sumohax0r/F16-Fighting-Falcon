import {Euler,Quaternion,Vector3} from './three.module.js';

// Keep the final pose independent of the sight and of subsequent spawns.
export function burstMotion(rot,speed){
  if(!rot||!Number.isFinite(speed))return null;
  return {rot:rot.clone(),velocity:new Vector3(0,0,-speed).applyQuaternion(rot)};
}

// Scripted aircraft follow curves and formation offsets. Measure their
// actual travel over the last simulation step, including climbs and turns.
const origins=new WeakMap(),angles=new Euler();
export function trackAircraft(actors){
  for(const a of actors){
    if(a.kind!=='fighter'&&a.kind!=='bomber'&&a.kind!=='heli')continue;
    if(a.hidden){origins.delete(a);continue}
    const from=origins.get(a);
    if(from)from.copy(a.pos);
    else origins.set(a,a.pos.clone());
  }
}

export function recordAircraftLosses(actors,hits,first,dt){
  if(!(dt>0)||!hits||first>=hits.length)return;
  for(const a of actors){
    if(!a.hidden)continue;
    const from=origins.get(a);
    if(!from)continue;
    let best,range=Infinity;
    for(let i=first;i<hits.length;i++){
      const hit=hits[i];
      if(hit.kind!=='air'||hit.hostile||hit.motion)continue;
      const d=hit.pos.distanceToSquared(a.pos);
      if(d>=range)continue;
      // Player hits record the target centre. An NPC round can overshoot
      // it on the final step, leaving the burst at the missile instead.
      if(d&&(hit.serial!=null||d>24*24||
          !actors.some(r=>r.kind==='missile'&&r.hidden&&r.pos.equals(hit.pos))))continue;
      best=hit;range=d;
    }
    if(best)best.motion={
      rot:new Quaternion().setFromEuler(angles.set(a.pitch??0,-(a.hdg??0),-(a.bank??0),'YXZ')),
      velocity:a.pos.clone().sub(from).divideScalar(dt)
    };
  }
}
