// The same logistics and flight path run in Free Flight and on the room host.
// Keep the actor (and its position reference) alive and vulnerable throughout.
import {airport,carrier,catapults,gearY,serviceAt} from './airfields.js';
import {coreFuel,fuelFlow} from './payload.js';

const {abs,atan2,cos,hypot,max,min,sin,PI,sqrt}=Math;
const clamp=(x,lo,hi)=>min(hi,max(lo,x));
const wrap=a=>atan2(sin(a),cos(a));
const positive=a=>(a%(2*PI)+2*PI)%(2*PI);
const radius=1370,final=2750,cruise=285,landing=74;
const home=(x,z)=>hypot(x-carrier.x,z-carrier.z)<hypot(x-airport.x,z-airport.z)?carrier:airport;
const cruiseCost=fuelFlow(.6,0)/cruise;
const economySpeed=235,economyPower=.48;
// Count only active pursuit. Switching targets or briefly losing contact
// must not buy another full patrol. Offset a flight's returns so its wingmen
// don't all break off together (90–114 s, or 27–34.2 km at high speed).
function recall(a,dt,target){
  if(!target)return '';
  a.engagementTime+=dt;
  a.engagementDistance+=a.speed*dt;
  const seconds=90+((a.slot||0)*7)%25;
  if(a.engagementTime>=seconds-1e-7)return 'time';
  if(a.engagementDistance>=seconds*300-1e-5)return 'distance';
  return '';
}
// A short horizontal trip can still need several turns to descend from
// altitude. Include that distance and stagger reserve calls in a squadron.
function reserve(a,x,y,z,field){
  const transit=max(hypot(x-field.x,z-field.z),max(0,y-field.y-450)/.42);
  return 535+transit*cruiseCost+(a.slot||0)%7*20;
}

function pose(a,x,y,z,h,pitch,dt){
  const p=a.pos;
  a.turn=wrap(h-(a.hdg??a.heading))/dt;
  if(a.hdg!=null)a.hdg=h;else a.heading=h;
  if(p.x!=null){p.x=x;p.y=y;p.z=z}
  else{p[0]=x;p[1]=y;p[2]=z}
  a.pitch=pitch;
}

// A straight deceleration leg, two tangent circles joined by a cruise leg,
// then a northbound final. Fly the shorter pattern. Extra laps let a jet
// arriving high lose altitude without diving into a mountain or overshooting.
function pattern(a,x,y,z,field){
  const lane=(a.slot||0)%2,ship=field===carrier,cat=catapults[lane];
  const tx=field.x+(ship?cat.x:lane?12:-12),ty=field.y+gearY;
  const tz=field.z+(ship?carrier.touchdown:1210),stop=field.z+(ship?cat.z:810);
  const h=a.hdg??a.heading,brake=max(0,(a.speed**2-cruise**2)/60);
  let best;
  for(const sign of [-1,1]){
    const r=sign*radius,cx=x+brake*sin(h)+r*cos(h),cz=z-brake*cos(h)+r*sin(h);
    const dx=tx+r-cx,dz=tz+final-cz,course=atan2(dx,-dz);
    const first=brake+radius*positive(sign*(course-h)),second=first+hypot(dx,dz);
    let end=second+radius*positive(-sign*course);
    const required=max(1000,(y-ty-final*.08)/.42);
    if(end<required)end+=2*PI*radius*Math.ceil((required-end)/(2*PI*radius));
    if(!best||end<best.end)best={x,z,h,brake,r,cx,cz,course,first,second,end,tx,ty,tz,stop,field,d:0,scan:0};
  }
  a.servicePhase='return';a.sortie=best;
}

// Sample a point at horizontal arc length d. Reuse the route as scratch space.
function sample(s,d){
  if(d<s.brake){
    s.px=s.x+d*sin(s.h);s.pz=s.z-d*cos(s.h);s.heading=s.h;
  }else if(d<s.first){
    s.heading=s.h+(d-s.brake)/s.r;
    s.px=s.cx-s.r*cos(s.heading);s.pz=s.cz-s.r*sin(s.heading);
  }else if(d<s.second){
    s.heading=s.course;
    s.px=s.cx-s.r*cos(s.heading)+(d-s.first)*sin(s.heading);
    s.pz=s.cz-s.r*sin(s.heading)-(d-s.first)*cos(s.heading);
  }else if(d<s.end){
    s.heading=(d-s.end)/s.r;
    s.px=s.tx+s.r*(1-cos(s.heading));s.pz=s.tz+final-s.r*sin(s.heading);
  }else{
    s.heading=0;s.px=s.tx;s.pz=s.tz+final+s.end-d;
  }
}

function inbound(a,s,ground,y,dt){
  const left=s.end+final-s.d;
  // Kinematic braking from touchdown to the catapult or runway stop.
  if(left<=0){
    const decel=landing**2/(2*(s.tz-s.stop));
    a.speed=max(0,a.speed-decel*dt);
    pose(a,s.tx,s.ty,s.stop+a.speed**2/(2*decel),0,0,dt);
    if(!a.speed&&serviceAt(a)){a.servicePhase='refuel';s.wait=5}
    return;
  }
  // A jet with ample fuel can make a fast dash between turns.
  // Allow room to brake before the next bank or the start of final.
  const straight=s.d>=s.first?s.second-s.d:0;
  const dash=straight>0&&a.fuel>875+cruiseCost*left;
  const limit=dash?min(468,sqrt(cruise**2+46*straight)):cruise;
  const goal=min(limit,sqrt(landing**2+16*left));
  a.speed+=clamp(goal-a.speed,-30*dt,18*dt);
  // Look ahead along the actual curved path, not a line through the turn.
  s.scan-=dt;
  if(s.scan<=0){
    s.scan=.15;s.floor=0;
    for(let k=75;k<min(2650,left);k+=75){
      sample(s,s.d+k);
      s.floor=max(s.floor,ground(s.px,s.pz)+min(335,(left-k)*.052)-.27*k);
    }
  }
  // Trade groundspeed for climb as the path steepens. A jet starting at
  // low level just before a ridge may need most of its velocity vertically.
  const step=a.speed*dt,target=max(s.ty+min(850,left*.08),s.floor);
  const slope=clamp((target-y)/max(200,step),-.48,1.95);
  const distance=min(left,step/sqrt(1+slope*slope));
  s.d+=distance;
  const remaining=max(0,final+s.end-s.d);
  if(s.d>=s.end){
    a.servicePhase='approach';
    if(a.speed<140)a.gear=min(1,a.gear+.6*dt);
  }
  sample(s,s.d);
  const glide=s.ty+min(850,remaining*.08);
  const height=remaining?max(ground(s.px,s.pz)+min(100,remaining*.045),
    s.d>=s.end?max(glide,y-.48*distance):y+slope*distance):s.ty;
  pose(a,s.px,height,s.pz,s.heading,atan2(height-y,distance),dt);
  if(!remaining)a.speed=landing;
}

function launch(a,s,z,dt){
  const ship=s.field===carrier,run=ship?114*carrier.scale:405;
  const accel=a.speed<84?84**2/(2*run):17;
  const d=a.speed*dt+accel*dt*dt/2;
  a.speed=min(265,a.speed+accel*dt);
  const climb=max(0,s.stop-z+d-run);
  if(climb>25)a.gear=max(0,a.gear-.65*dt);
  pose(a,s.tx,s.ty+.31*climb,z-d,0,climb?atan2(.31,1):0,dt);
  if(climb>1200){a.servicePhase='rejoin';s.scan=0}
}

function rejoin(a,x,y,z,ground,target,dt){
  const h=a.hdg??a.heading,dx=target?(target.x??target[0])-x:0,dz=target?(target.z??target[2])-z:-1;
  const range=hypot(dx,dz),limit=min(.34,60/a.speed),error=wrap(atan2(dx,-dz)-h);
  const heading=h+clamp(error,-limit*dt,limit*dt);
  const vx=sin(heading),vz=-cos(heading);
  const s=a.sortie;
  s.scan-=dt;
  if(s.scan<=0){
    s.scan=.12;s.floor=0;
    let tx=x,tz=z;
    for(let k=90;k<=4500;k+=90){
      const arc=limit*(k-45)/a.speed;
      const course=h+clamp(error,-arc,arc);
      tx+=sin(course)*90;tz-=cos(course)*90;
      s.floor=max(s.floor,ground(tx,tz)+425-.18*k);
    }
  }
  const height=target?max(420,target.y??target[1]):900;
  a.speed+=clamp(min(s.economy?economySpeed:480,220+range*.03)-a.speed,-19*dt,18*dt);
  const pitch=clamp(max(atan2(height-y,max(700,range*.62)),atan2(s.floor-y,345)),-.44,1.06);
  const step=a.speed*dt;
  x+=vx*step*cos(pitch);z+=vz*step*cos(pitch);
  pose(a,x,max(y+step*sin(pitch),ground(x,z)+145),z,heading,pitch,dt);
  if(range<3800&&(!target||abs(y-(target.y??target[1]))<4200)){
    a.servicePhase='';a.sortie=null;a.burner=0;
  }
}

function outboundBudget(a,target){
  const x=target.x??target[0],y=target.y??target[1],z=target.z??target[2];
  const field=a.sortie.field;
  const distance=hypot(x-field.x,z-field.z,y-field.y);
  // Allow for the launch and a useful engagement at the far end. Reserve
  // reheat for short rejoin legs rather than spending the return fuel.
  const budget=coreFuel-reserve(a,x,y,z,home(x,z))-(field===carrier?310:435);
  a.sortie.economy=budget<690+distance*fuelFlow(.85,.34)/480;
  return budget>distance*fuelFlow(economyPower,0)/economySpeed+95;
}

// Returns true while this controller owns motion. The caller suppresses
// locks and launches, and handles loss after a fuel-starved glide.
export function stepNpcService(a,dt,ground,target,surface=ground){
  const p=a.pos,x=p.x??p[0],y=p.y??p[1],z=p.z??p[2];
  a.servicePhase??='';a.fuel??=coreFuel;a.gear??=0;
  a.engagementTime??=0;a.engagementDistance??=0;a.serviceReason??='';
  if(!(dt>0)||a.servicePhase==='lost')return !!a.servicePhase;
  if(a.servicePhase==='refuel'){
    if(serviceAt(a)&&((a.sortie.wait-=dt)<=0)){
      a.fuel=coreFuel;
      if(a.ammo!=null)a.ammo=4;
      a.engagementTime=a.engagementDistance=0;a.serviceReason='';
      // Stay parked if the contact has flown beyond this jet's radius.
      if(target&&outboundBudget(a,target))a.servicePhase='launch';
    }
    return true;
  }
  const fighting=!a.servicePhase,rejoining=a.servicePhase==='rejoin',takingOff=a.servicePhase==='launch';
  const g=hypot(1,(a.turn||0)*a.speed/9.81);
  const dash=clamp((a.speed-cruise)/180,0,1);
  let throttle, burner;
  if(fighting){
    throttle=target?(a.throttle??clamp(.51+a.speed/720,.55,1)):.08;
    burner=target?max(a.burner||0,clamp((a.speed-305)/175,0,1)):0;
  }else if(takingOff){
    throttle=1;burner=a.speed>96?0:1;
  }else if(rejoining){
    throttle=a.sortie.economy?economyPower:.85;
    burner=a.sortie.economy?0:dash*.34;
  }else if(a.servicePhase==='approach'||a.sortie.d<a.sortie.brake){
    throttle=.23;burner=0;
  }else{
    // Reduce power on descent, never shut down fuel accounting while airborne.
    throttle=.6+.32*dash-clamp(-(a.pitch||0)*.45,0,.17);
    burner=dash*.34;
  }
  a.fuel=max(0,a.fuel-dt*fuelFlow(throttle,burner,g));
  if(fighting||rejoining){
    const field=home(x,z);
    const due=fighting?recall(a,dt,target):'';
    const reason=a.ammo===0?'ammo':a.fuel<=reserve(a,x,y,z,field)?'fuel':due;
    if(reason){a.serviceReason=reason;pattern(a,x,y,z,field)}
    else if(fighting)return false;
  }
  a.burner=fighting?0:burner;
  if(!a.fuel){
    const h=a.hdg??a.heading;
    a.speed=max(75,a.speed-10*dt);a.burner=0;
    const nx=x+sin(h)*a.speed*dt,nz=z-cos(h)*a.speed*dt,ny=y-a.speed*dt*.14;
    pose(a,nx,ny,nz,h,-.14,dt);
    // The navigation floor can include a broad clearance over cities.
    // Glide all the way to the physical surface, including sea level.
    if(ny<=max(0,surface(nx,nz))+gearY)a.servicePhase='lost';
  }else if(takingOff)launch(a,a.sortie,z,dt);
  else if(a.servicePhase==='rejoin')rejoin(a,x,y,z,ground,target,dt);
  else inbound(a,a.sortie,ground,y,dt);
  return true;
}
