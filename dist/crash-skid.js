// Solve the wreck once, in metres relative to first contact. The camera,
// airframe and delayed particle packets can then visit the same track in
// any order, including when the player scrubs backwards through a replay.
import {Vector3} from './three.module.js';

const {min,max,hypot,sin,cos,exp,floor}=Math;
const hz=30,dt=1/hz,g=9.81,lastStep=10*hz;
const mix=(a,b,f)=>a+(b-a)*f;

export function createSkid(s,baseAt){
  const deck=s.surface==='carrier',hard=s.pavement||deck,rock=s.surface==='rock';
  const crushed=s.structure||s.blast;
  // Sliding friction carries through to rest. Ploughing into the surface
  // and pushing a broadside fuselage both cost more at high speed.
  const friction=crushed?2.4:hard?.71:rock?1.28:1.02;
  const drag=crushed?.034:hard?.0044:rock?.014:.009;
  const restitution=crushed?0:hard?.21+.052*(s.gear||0):rock?.15:.108;
  const bank=max(-1,min(1,s.bank*2)),frames=[];
  const v=s.course.clone().multiplyScalar(s.velocity),side=new Vector3();
  // At destructive impact most of the vertical energy goes into crushing
  // the airframe, rather than accelerating it down a steep mountainside.
  const limit=crushed?5:24;
  v.y=max(-limit,min(limit,s.climb??-s.impact));
  let x=0,z=0,h=baseAt(0,0),y=deck&&h<-.5?0:h;
  let yaw=s.slip||0,spin=-(s.yawRate||0)-bank*min(1,s.velocity/55)*.89;
  let roll=-.27*bank,pitch=-.025,rollRate=0,pitchRate=0;
  // A deck edge is a drop to sea level, never a downhill ramp.
  let nx=0,nz=0,normal=deck?new Vector3(0,1,0):terrainNormal(),lastHit=0,sunk=false;
  function terrainNormal(){
    nx=x;nz=z;
    return new Vector3(baseAt(x-2,z)-baseAt(x+2,z),4,baseAt(x,z-2)-baseAt(x,z+2)).normalize();
  }
  function strike(i){
    const closing=-v.dot(normal);
    if(i&&closing<-.42)return true;
    const hit=i?closing:s.impact;
    const kick=min(3.8,hit*restitution);
    if(hit>1){
      rollRate+=bank*min(2.2,.16*hit);
      pitchRate+=min(1.3,.11*hit);
      lastHit=i;
    }
    v.addScaledVector(normal,closing);
    // Initial velocity already includes energy lost at first contact.
    // Each subsequent hit also scrubs off speed along the tangent.
    if(i&&hit>0)v.multiplyScalar(max(0,1-.68*friction*hit/max(.001,v.length())));
    if(kick>.45)v.addScaledVector(normal,kick);
    return kick>.45;
  }
  // A wingtip can strike the very edge with the centre already over water.
  let airborne=y>h||strike(0);
  for(let i=0;i<=lastStep;i++){
    const stopped=!airborne&&v.lengthSq()===0&&hypot(normal.x,normal.z)<=friction*normal.y;
    const settled=stopped&&i-lastHit>1.5*hz;
    if(settled)roll=pitch=0;
    // Even an unbroken downhill slope has a finite replay track.
    const speed=i===lastStep?0:hypot(v.x,v.z);
    frames.push({x,h,z,rise:y-h,speed,normal,yaw,roll,pitch,sunk});
    if(sunk||settled||i===lastStep)break;

    // A low wing snags and swings the nose before the path bends. The
    // airframe keeps rotating through a skip, but can't steer in midair.
    if(!stopped)yaw+=spin*dt;
    spin*=exp(-(airborne?.19:1.28)*dt);
    rollRate-=dt*(92*roll+9*rollRate);
    pitchRate-=dt*(128*pitch+10*pitchRate);
    roll+=rollRate*dt;pitch+=pitchRate*dt;
    if(stopped)continue;
    if(airborne){
      x+=v.x*dt;z+=v.z*dt;
      y+=v.y*dt-.5*g*dt*dt;v.y-=g*dt;
      const airDrag=1/(1+.0012*dt*hypot(v.x,v.z));
      v.x*=airDrag;v.z*=airDrag;
    }else{
      side.copy(s.right).multiplyScalar(cos(yaw)).addScaledVector(s.course,sin(yaw));
      const slip=v.dot(side);
      v.addScaledVector(side,-slip*dt*(hard?.24:.52));
      v.y-=g*dt;
      v.addScaledVector(normal,-v.dot(normal));
      const speed=v.length(),brake=friction*g*normal.y+drag*(speed*speed+.7*slip*slip);
      const moving=min(dt,speed/brake),loss=speed?min(1,brake*dt/speed):1;
      const step=moving*(1-.5*loss);
      x+=v.x*step;y+=v.y*step;z+=v.z*step;
      v.multiplyScalar(1-loss);
    }
    h=baseAt(x,z);
    // The four-metre contact footprint moves much less than its width at
    // low speed. Reuse its slope between probes, always checking height.
    if(!deck&&((x-nx)**2+(z-nz)**2>=4||airborne&&y<=h||!v.lengthSq()))normal=terrainNormal();
    if(y>h+(airborne?0:.024))airborne=true;
    else if(deck&&h<-.5){y=h;v.set(0,0,0);sunk=true}
    else{y=h;airborne=strike(i+1)}
  }

  return function sample(out,t,contact=null){
    const end=frames.length-1,time=min(end,max(0,t*hz)),i=floor(time),u=time-i;
    const a=frames[i],b=frames[min(i+1,end)];
    const x=mix(a.x,b.x,u),z=mix(a.z,b.z,u);
    // Ground marks stay on the mesh even across triangle boundaries.
    const h=u&&(a.x!==b.x||a.z!==b.z)?baseAt(x,z):a.h;
    if(contact){
      contact.sunk=a.sunk;
      contact.rise=a.rise||b.rise?max(0,mix(a.h+a.rise,b.h+b.rise,u)-h):0;
      contact.speed=mix(a.speed,b.speed,u);
      contact.normal.copy(a.normal).lerp(b.normal,u).normalize();
      contact.yaw=mix(a.yaw,b.yaw,u);
      contact.roll=mix(a.roll,b.roll,u);
      contact.pitch=mix(a.pitch,b.pitch,u);
    }
    return out.set(x,h,z);
  };
}
