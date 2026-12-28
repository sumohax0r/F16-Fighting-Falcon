import {Vector3,Quaternion} from './three.module.js';
import {clearEye} from './camera-clearance.js';
import {damageScale} from './payload.js';

const {abs,atan2,cos,exp,max,min,sin,sqrt}=Math;
const up=new Vector3(0,1,0);
const ease=t=>{t=min(1,max(0,t));return t*t*(3-2*t)};
const holdTime=.16,returnTime=.74;
const radialSamples=[3,8,16,29,47,72,108,154,214,288,385,510,680,930];

// Sample the actual round before and after the mission tick. Never put
// camera state on a projectile, the replay tape or a network snapshot.
export function createWeaponCamera(ground,settings={}){
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const bearing=new Vector3();
  let phase='idle',held=false,elapsed=0,age=0;
  let shot=null,serial=0,manual=false,online=false,baseRound=false,bomb=false,side=1;
  let oldBlast,oldBurst,oldShots,started,gap=0,impact=false,scale=1,duration=5;
  const point=new Vector3(),direction=new Vector3(),right=new Vector3(),lift=new Vector3();
  const rotation=new Quaternion(),aim=new Vector3(),offset=new Vector3();
  const eye=new Vector3(),orientation=new Quaternion();
  let lens=46,azimuth=0,elevation=0,painted=false;
  let approach=0,arcAngle=0,arcTilt=0,firstRange=0,firstLens=0,returnRise=0,detonationTime=0;
  const active=()=>phase==='flight'||phase==='impact'||phase==='return';
  function clear(){
    phase='idle';age=elapsed=gap=approach=0;
    shot=oldShots=oldBlast=oldBurst=null;
    impact=painted=baseRound=manual=false;
  }
  function reset(){clear();held=false}
  function cancel(){
    if(phase==='return')return;
    if(!painted){clear();return}
    phase='return';age=0;shot=null;returnRise=0;
  }
  function before(f,m,input,dt){
    if(f.crashed||f.failure||input.replay||input.seek){reset();return}
    const down=!!input.fireHeld;
    if(down&&!held&&!m.done&&!active()){
      clear();
      phase='arming';
      serial=m.shots||0;
      direction.copy(f.forward);side=1;
      oldBlast=m.blast;oldBurst=m.burst;
      online=m.playerId!=null;
      if(online){
        oldShots=new Set(m.networkFrame?.shots?.map(s=>s.id));
        for(const round of m.networkFrame?.battle?.rounds||[])oldShots.add(round.id);
        started=m.networkFrame?.time??-Infinity;
      }
    }else if(!down&&held)cancel();
    held=down;
    if(phase==='idle')return;
    elapsed+=dt;age+=dt;
    if(phase==='return'&&age>=returnTime)clear();
    if(phase==='impact'&&age+1e-8>=duration)cancel();
  }

  function localPose(){
    point.copy(shot.pos);
    if(shot.dir)direction.copy(shot.dir);
    else if(shot.velocity)direction.copy(shot.velocity);
    else direction.set(0,0,-1).applyQuaternion(shot.rot);
    direction.normalize();
  }
  // Pull away from the round just before it reaches a surface. Only
  // project the camera's rail here. The weapon still flies its own path.
  function anticipate(m,dt){
    const range=.36*(shot.speed||shot.velocity?.length()||(bomb?175:730));
    let near=0;
    if(!manual&&m.target){
      offset.subVectors(m.target,point);
      if(offset.dot(direction)>0)near=ease(1-offset.length()/range);
    }
    let clearance=max(0,point.y-max(0,ground(point.x,point.z)));
    for(let i=1;i<=6;i++){
      const d=range*i/6;
      const h=max(0,ground(point.x+d*direction.x,point.z+d*direction.z));
      const c=point.y+d*direction.y-h;
      if(c<=0){
        near=max(near,ease(1-(i-1+clearance/max(.0001,clearance-c))/6));
        break;
      }
      clearance=c;
    }
    approach+=(near-approach)*(1-exp(-dt*(near>approach?24:7)));
  }
  // Find the open side of a slope once per hit. Casting the fan from the
  // actual crater, rather than the rising smoke, keeps the base visible.
  function skyline(angle,reach){
    const x=sin(angle),z=cos(angle);
    let slope=0;
    for(const d of radialSamples){
      const h=max(0,ground(point.x+d*x,point.z+d*z));
      slope=max(slope,(h-point.y+.4)/d);
      if(d>=reach)break;
    }
    return Math.atan(slope);
  }
  function planArc(){
    const reach=firstRange+82+325*scale;
    const limit=1.03;
    let best=-Infinity;
    // Prefer a shallow sweep. A wall can shorten the orbit or reverse
    // it altogether, so a mountain strike never circles behind the rock.
    for(const sign of [side,-side]){
      let peak=0;
      for(let i=0;i<=12;i++){
        const angle=sign*.16*i;
        peak=max(peak,skyline(azimuth+angle,reach));
        const score=abs(angle)-2.3*max(0,peak-.48);
        if(score>best){best=score;arcAngle=angle;arcTilt=max(.49,peak+.09)}
        if(peak>limit)break;
      }
    }
  }
  function detonate(at,size,seconds=5){
    if(at?.isVector3)point.copy(at);
    else if(at)point.fromArray(at);
    // A delayed network pose can report a round just below the waterline
    // or rock face. Treat the exposed surface as the origin of the shot.
    point.y=max(point.y,0,ground(point.x,point.z));
    impact=true;detonationTime=elapsed;
    scale=size;duration=seconds;
    // Begin on the same side of the plume as the last trailing shot.
    if(painted)offset.subVectors(eye,point);
    else offset.copy(direction).negate();
    azimuth=atan2(offset.x,offset.z);
    elevation=min(1.39,max(.09,atan2(offset.y,Math.hypot(offset.x,offset.z))));
    firstRange=painted?max(10,min(offset.length(),72)):18;
    firstLens=painted?lens:46;
    planArc();
    if(phase==='flight'){phase='impact';age=0}
  }
  function followSplash(m,id){
    const hit=id!=null&&m.impacts?.findLast(h=>h.serial===id&&h.kind==='water');
    if(!hit)return false;
    detonate(hit.pos,hit.scale);
    return true;
  }
  function local(m){
    if(!shot){
      // A refused lock, arming press or observation button never starts
      // a camera, even when another projectile is already airborne.
      if(!(m.shots>serial)){clear();return}
      const free=m.manualShots?.find(b=>b.serial===m.shots);
      manual=!!free;
      shot=free||m.bomb||m.rockets?.find(b=>b.serial===m.shots);
      if(!shot){
        // A point-blank guided hit can resolve on the launch tick.
        if(followSplash(m,m.shots))return;
        if(m.blast&&m.blast!==oldBlast)detonate(m.blast,1);
        else clear();
        return;
      }
      bomb=shot===m.bomb||shot.kind==='bomb';
      side=shot.side||1;
    }
    localPose();
    if(manual){
      if(m.manualShots?.includes(shot))return;
      // A free round's final, swept contact position is copied into the
      // matching impact record. Other rounds may land in the same frame.
      const hit=m.impacts?.findLast(h=>h.serial!=null?h.serial===shot.serial:h.pos.equals(point));
      if(hit)detonate(hit.pos,hit.scale??(bomb?1:.5));
      else cancel(); // motor timeout in open air
    }else if(shot.result==='hit'&&m.blast&&m.blast!==oldBlast){
      detonate(m.blast,bomb?damageScale(shot.store):1);
    }else if(shot.result==='miss'&&m.burst&&m.burst!==oldBurst){
      if(followSplash(m,shot.serial))return;
      const surface=bomb||shot.groundHit;
      detonate(m.burst,bomb?.49*damageScale(shot.store):surface?.46:.29,surface?3:1.15);
    }else if(m.bomb!==shot&&!m.rockets?.includes(shot))cancel();
  }
  function network(m,dt){
    const frame=m.networkFrame;
    if(!shot){
      const fresh=s=>s.from===m.playerId&&!oldShots.has(s.id);
      shot=frame?.battle?.rounds?.find(fresh);
      baseRound=!!shot;
      if(!shot)shot=frame?.shots?.find(fresh);
      if(!shot){if(elapsed>2.25)clear();return}
      bomb=baseRound&&shot.kind==='bomb';side=1;
    }
    const rounds=baseRound?frame?.battle?.rounds:frame?.shots;
    const current=rounds?.find(s=>s.id===shot.id&&s.from===m.playerId);
    if(current){
      gap=0;
      point.fromArray(current.pos);
      rotation.fromArray(current.rot).normalize();
      direction.set(0,0,-1).applyQuaternion(rotation);
      return;
    }
    if(baseRound){
      // Several pilots and even several rounds from this pilot can be
      // attacking the same base. Follow the exact server round ID.
      const event=frame?.events?.find(e=>e.from===shot.from&&e.roundId===shot.id&&
        (e.type==='baseHit'||e.type==='baseMiss'||e.type==='baseCity'));
      if(event&&followSplash(m,event.roundId))return;
      if(event)detonate(event.pos,bomb?1:.5,event.type==='baseMiss'?3:5);
      else if((gap+=dt)>.36)cancel();
      return;
    }
    // Events and projectiles use a shared, increasing server sequence.
    const event=frame?.events?.find(e=>e.id>shot.id&&e.time>=started&&
      e.from===shot.from&&e.to===shot.to&&(e.type==='kill'||e.type==='miss'));
    if(event&&followSplash(m,event.id))return;
    if(event)detonate(event.pos,event.type==='kill'?1:.32,event.type==='kill'?5:1.15);
    else if((gap+=dt)>.36)cancel();
  }
  function after(f,m,dt){
    if(f.crashed||f.failure){reset();return}
    if(phase!=='arming'&&phase!=='flight')return;
    if(!impact){
      if(online)network(m,dt);
      else local(m);
    }
    if(phase==='arming'&&(shot||impact)&&elapsed>=holdTime){
      phase=impact?'impact':'flight';age=0;
      bearing.copy(direction);
    }
    if(phase==='flight'){
      anticipate(m,dt);
      // Only the bearing lags the guidance turn. Lagging world position
      // would leave a fast missile tens of metres ahead of the lens.
      if(!bomb)bearing.lerp(direction,1-exp(-dt*7.5)).normalize();
    }
  }

  // Clear terrain and water along the actual sightline. Raising the eye
  // preserves the projectile's screen position against a steep valley wall.
  function clearSight(camera,steps){
    const p=camera.position;
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      const x=point.x+(p.x-point.x)*t,z=point.z+(p.z-point.z)*t;
      const floor=max(0,ground(x,z))+1.45*t;
      p.y=max(p.y,point.y+(floor-point.y)/t);
    }
  }
  // Plan the return over intervening ridgelines before leaving the
  // explosion. A simple per-frame floor clamp snaps up at a cliff.
  function returnHeight(p){
    const distance=eye.distanceTo(p),n=min(96,max(8,Math.ceil(distance/30)));
    let rise=min(360,distance*.11);
    for(let i=1;i<n;i++){
      const t=i/n;
      offset.lerpVectors(eye,p,t);
      const floor=max(0,ground(offset.x,offset.z))+1.05;
      rise=max(rise,(floor-offset.y)/(4*t*(1-t))+12);
    }
    return rise;
  }
  // Bank with the turn, then settle through it. The larger slow drift is
  // the camera ship, the much smaller fast motion is air buffeting the rig.
  // Sample by elapsed flight time so extra draws never advance the effect.
  function buffet(p,k){
    if(bomb||settings.shake===false||reduced?.matches)return 0;
    const power=ease(age/.28)*(1-ease(approach/.72));
    if(!power)return 0;
    const t=age,seed=((shot.serial??shot.id)>>>0)*2.4;
    const turn=max(-.12,min(.12,-bearing.dot(right)));
    const rise=max(-.1,min(.1,-bearing.dot(lift)));
    const sway=.57*sin(t*2.73+seed)+.19*cos(t*5.82-seed)+.028*sin(t*28.3);
    const heave=.32*cos(t*3.53-seed)+.1*sin(t*7.65+seed)+.021*cos(t*35.27+seed);
    const drag=.47*cos(t*2.19-seed)+.12*sin(t*5.17)+.026*cos(t*26.45);
    p.addScaledVector(right,(sway+turn*6)*k*power)
      .addScaledVector(lift,(heave+rise*5)*k*power)
      .addScaledVector(direction,drag*k*power);
    aim.addScaledVector(right,(sway*.2+turn)*power)
       .addScaledVector(lift,(heave*.27+rise)*power);
    return power*(.026*sin(t*2.73+seed-.48)+.006*cos(t*8.37-seed)-.5*turn);
  }
  function apply(camera){
    if(!active())return false;
    const p=camera.position,portrait=1/sqrt(min(1,max(.36,camera.aspect)));
    if(phase==='return'){
      const t=ease(age/returnTime),arc=4*t*(1-t);
      if(!returnRise)returnRise=returnHeight(p);
      p.lerpVectors(eye,p,t);
      p.y=max(max(0,ground(p.x,p.z))+1.05,p.y+arc*returnRise);
      clearEye(p);
      rotation.copy(camera.quaternion);
      camera.quaternion.slerpQuaternions(orientation,rotation,t);
      camera.fov=lens+(camera.fov-lens)*t+arc*8;
    }else{
      camera.up.copy(up);
      let bank=0;
      if(phase==='flight'){
        // Keep the horizon steady when the store spins. Fall lines use
        // the last horizontal bearing at the vertical pole.
        if(abs(direction.y)<.99998){
          offset.crossVectors(direction,up).normalize();
          if(painted&&offset.dot(right)<0)offset.negate();
          right.copy(offset);
        }else if(!painted)right.set(1,0,0);
        lift.crossVectors(right,direction).normalize();
        const k=portrait*(1+.35*exp(-age*10));
        p.copy(point).addScaledVector(direction,-((bomb?6.9:8.4)+23*approach)*k)
          .addScaledVector(right,side*((bomb?3.15:4.3)+4*approach)*k)
          .addScaledVector(lift,(2.48+8*approach)*k);
        aim.copy(point).addScaledVector(direction,bomb?1.46:2.12).addScaledVector(lift,.42);
        camera.fov=(bomb?41:43)+4*approach;
        bank=buffet(p,k);
        clearSight(camera,3+Math.ceil(approach*6));
      }else{
        // Start from the actual trailing eye, peel backward, then pan
        // across the debris. Keep the impact and plume inside the lens.
        const t=min(1,age/duration),expand=1-exp(-age*2.05);
        const angle=azimuth+arcAngle*ease((t-.035)/.965);
        const tilt=elevation+(arcTilt-elevation)*ease(age/min(1.55,duration));
        const radius=firstRange+portrait*((32+230*scale)*expand+(30+87*scale)*t);
        p.set(sin(angle)*cos(tilt),sin(tilt),cos(angle)*cos(tilt)).multiplyScalar(radius).add(point);
        clearSight(camera,min(80,max(5,Math.ceil(radius/5))));
        aim.copy(point);
        aim.y+=min(radius*.24,scale*(2+48*expand+36*t));
        camera.fov=firstLens+(56-firstLens)*expand;
      }
      clearEye(p);
      camera.lookAt(aim);
      if(bank)camera.rotateZ(bank);
      eye.copy(p);orientation.copy(camera.quaternion);lens=camera.fov;
      painted=true;
    }
    camera.userData.speedRush=0;
    camera.userData.motionBlur=0;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return true;
  }
  return {before,after,apply,reset,cancel,get active(){return active()},get phase(){return phase},
    get impactPoint(){return impact?point:null},get impactAge(){return impact?elapsed-detonationTime:null},
    get impactScale(){return impact?scale:0}};
}
