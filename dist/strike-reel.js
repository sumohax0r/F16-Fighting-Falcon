// A short insert from the pilot's own flight recorder. No replay physics,
// second detonation or edits to the live mission. Times below are seconds.
import {position} from './flight.js';
import {damageScale} from './payload.js';
import {droneScale} from './contact.js';

const {sin,cos,exp,max,min,PI}=Math;
const up=position(0,1,0);

// The glacier often puts one shoulder of the drone against a sheer wall.
// Choose a clear side once, then keep the sightline above rock and water.
function sightHeight(p,x,z,steps,ground){
  let y=p.y;
  for(let i=1;i<=steps;i++){
    const t=i/steps;
    const floor=max(0,ground(p.x+x*t,p.z+z*t));
    y=max(y,p.y+(floor-p.y)/t+3);
  }
  return y;
}

export function strikeReel(tape,f,m,ground){
  if(![5,7,9,10,11].includes(m.id)||!m.blast||f.failure||f.crashed)return null;
  const end=tape.sample(tape.end);
  if(!end?.op.blast||end.op.id!==m.id||!Number.isFinite(end.op.blastAge))return null;
  const hit=end.op.blast.clone(),time=end.jet.time-end.op.blastAge;
  const drone=m.id===5,fuse=m.id===11,ship=m.id===7||m.id===10;
  const air=drone&&!end.op.groundBlast;
  // For the penetrator, cut to the roof before entry and preserve the
  // delayed fuse. For the other stores stretch the last moments of the fall.
  const lead=drone?.35:fuse?1.45:.75,wide=fuse?1.09:.14;
  if(time-lead<tape.start||time+1.9>tape.end)return null;
  const scale=drone?1:damageScale(end.op.blastStore??end.op.loadout?.outer);
  const axis=position(0,0,-1).applyQuaternion(end.op.rotation).setY(0).normalize();
  const hull=end.op.ships?.find(s=>s.disabled&&Math.abs(s.hitTime-time)<.2);
  const azimuth=drone?Math.atan2(-axis.x,-axis.z):ship?PI/2-(hull?.hdg??0):.78;
  const radius=air?181:390*scale;
  let side=1,lowest=Infinity;
  for(const sign of [1,-1]){
    const a=azimuth+sign*(drone?.48:ship?.22:.81);
    const h=sightHeight(hit,sin(a)*radius,cos(a)*radius,32,ground);
    if(h<lowest){side=sign;lowest=h}
  }

  const cut=drone?.85:fuse?.78:1,impact=cut+(fuse?1.01:.33);
  const duration=impact+2.24;
  const aim=position(),heading=position(),right=position();
  function at(elapsed,camera){
    const age=max(0,elapsed-impact);
    const delta=elapsed<cut?-lead+(lead-wide)*elapsed/cut:
      elapsed<impact?-wide*(impact-elapsed)/(impact-cut):.00001+.58*age+.067*age*age;
    const frame=tape.sample(min(tape.end,time+delta)),op=frame.op;
    const eye=camera.position,k=1/min(1,max(.48,camera.aspect));
    camera.up.copy(up);
    if(!drone&&elapsed<cut&&op.bomb){
      // Pace the bomb slightly outboard, looking along its actual terminal
      // trajectory. Both the fins and the intended point of impact stay in shot.
      const b=op.bomb,u=elapsed/cut;
      heading.subVectors(hit,b.pos).normalize();
      right.crossVectors(heading,up);
      if(right.lengthSq()<.0001)right.set(1,0,0);
      else right.normalize();
      eye.copy(b.pos).addScaledVector(heading,-6.3*k).addScaledVector(right,(3-u)*k);
      eye.y+=1.35*k;
      eye.y=max(eye.y,sightHeight(b.pos,eye.x-b.pos.x,eye.z-b.pos.z,5,ground));
      aim.copy(b.pos).addScaledVector(heading,5.7+u*2);
      camera.fov=41+u*6;
      camera.lookAt(aim);camera.rotateZ(.086-.153*u);
    }else{
      const open=1-exp(-2.34*age),u=elapsed/duration;
      const a=azimuth+side*((drone?.7:ship?.46:1.1)-.57*u);
      const focus=drone&&op.target?op.target:hit;
      const size=drone?droneScale(frame.jet.pos.distanceTo(focus)):1;
      const start=drone?size*(37+20*u):ship?188:100+22*u;
      const distance=(start+(air?99:213*scale)*open+age*24)*k;
      const x=sin(a)*distance,z=cos(a)*distance;
      const lift=distance*((ship?.148:drone?.24:.49)+.095*u);
      eye.set(focus.x+x,max(focus.y+lift,sightHeight(focus,x,z,min(80,Math.ceil(distance/5)),ground)),focus.z+z);
      aim.copy(focus);
      if(!drone&&delta<0&&op.bomb)aim.lerp(op.bomb.pos,.32);
      if(air)aim.addScaledVector(axis,30*open);
      aim.y+=air?7*age:scale*(53*open+7*age);
      camera.fov=drone?29+23*open:34+18*open;
      camera.lookAt(aim);
      camera.rotateZ(side*(drone?-.13+.165*u:.035-.081*u));
    }
    return frame;
  }
  return {duration,at,cues:[{at:impact,name:'cameraImpact',index:scale}]};
}
