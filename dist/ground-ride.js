// Geometry in aircraft axes. Sample the three tire patches instead of
// treating the terrain at the centre of gravity as a horizontal runway.
import {carrier,gearY} from './airfields.js';
import {fieldSurface,infield} from './field.js';
import {roadContact} from './road-contact.js';

const {abs,sin,cos,atan,min,max,sign,exp}=Math;
const bound=(x,a=0,b=1)=>min(b,max(a,x));
const damp=(x,y,k,dt)=>y+(x-y)*exp(-k*dt);
const halfTrack=1.177,main=.506,base=3.512,tip=4.83;
function height(f,x,z,wheelY){
  const h=f.ground(x,z);
  return roadContact(x,z,h,wheelY)??h;
}

export function support(f,x,z,land,deck){
  const s=f.contactPatch;
  s.pitch=s.bank=s.step=s.slope=0;
  s.field=deck||infield(x,z);
  if(deck){
    s.y=s.left=s.right=carrier.y;
    s.type='carrier';
    return s;
  }
  const wheel=f.pos.y-gearY;
  const paved=roadContact(x,z,land,wheel);
  s.y=paved??land;
  s.left=s.right=s.y;
  s.type=paved!=null?'road':land<=0||f.riverWater?.(x,z,land)?'water':s.field?fieldSurface(x,z):'grass';
  if(s.type==='water'||wheel-s.y>9)return s;
  const dx=sin(f.heading),cz=cos(f.heading);
  const mx=x-main*dx,mz=z+main*cz;
  const left=height(f,mx-halfTrack*cz,mz-halfTrack*dx,wheel);
  const right=height(f,mx+halfTrack*cz,mz+halfTrack*dx,wheel);
  const nose=height(f,x+(base-main)*dx,z-(base-main)*cz,wheel);
  const axle=(left+right)*.5;
  const forward=(nose-axle)/base,cross=(left-right)/(2*halfTrack);
  s.pitch=atan(forward);s.bank=atan(cross);
  s.slope=forward*cos(f.slip)-cross*sin(f.slip);
  // A tire over the side of an elevated lane must not pull the
  // fuselage through its intact centre. Check for steps separately.
  s.step=abs(axle+main*forward-s.y);
  s.y+=bound(axle+main*forward-s.y,-.09,.09);
  s.left=height(f,x-tip*cz,z-tip*dx,wheel);
  s.right=height(f,x+tip*cz,z+tip*dx,wheel);
  return s;
}

// Body heading and the direction of travel separate once the contact
// patches saturate. Braking spends part of the same friction budget.
export function steerOnGround(f,dt,input,storm){
  const speed=f.speed,flat=f.gearFailure==='tire',grass=f.surface==='grass';
  const requested=bound(f.yaw+.74*(input.roll||0),-1,1);
  const wired=f.arrest||f.catapult;
  const command=wired?0:.52*requested/(1+.0046*speed*speed);
  f.steer=damp(f.steer,command,10,dt);
  const grip=(flat?.46:grass?.55:f.surface==='road'?.86:1)*(1-storm*(grass?.26:.36));
  const braking=f.brake*min(1,speed/9);
  const available=9.81*grip*Math.sqrt(1-.79*braking*braking);
  const rolling=bound(speed/3.5);
  const target=bound(Math.tan(f.steer)*speed/base,-.57,.57)*(f.noseLoaded?1:.31+.43*bound(speed/52))
    +(flat?f.gearSide*.075*bound(speed/50):0);
  let heading=f.heading;
  if(wired||speed<.04){
    f.slip=f.yawRate=f.lateral=0;
    if(wired)heading=damp(heading,0,4,dt);
  }else if(!f.rebound){
    // Reduced steering bite on grass and under braking. The rudder
    // still has some authority even if the front wheel is unloaded.
    f.yawRate=damp(f.yawRate,target*(.56+.44*grip)*(1-.26*braking),8.6/(1+f.inertia),dt);
    const yaw=f.yawRate*rolling*dt;
    heading+=yaw;
    const slip=f.slip-yaw;
    const sideVelocity=sin(slip)*speed;
    const correction=bound(-sideVelocity*(1-exp(-dt*(grass?5.6:11.6))),-available*dt,available*dt);
    f.lateral=dt?correction/dt:0;
    f.slip=bound(slip+correction/max(1,speed),-.86,.86)*rolling;
    const loss=abs(sin(f.slip))*(abs(f.lateral)+speed*.12)+f.scrape*4;
    f.speed=max(0,speed-loss*dt);
  }else f.lateral=0;
  const skid=bound((abs(sin(f.slip))*speed-.9)/6+.52*braking*braking);
  f.skid=damp(f.skid,f.rebound||wired?0:skid,skid>f.skid?12:5,dt);
  // Cornering unloads the inside wheel. Beyond the two-wheel balance
  // point, pivot over the outside strut until the wing rail touches.
  const load=f.lateral/9.81;
  const turnover=bound((abs(f.slip)-.07)/.21)*bound((speed-16)/19);
  const lean=flat?.0475*f.gearSide:0;
  const transfer=load*(flat?.042:.12)-sign(f.slip)*turnover*.41;
  const targetBank=f.groundBank+lean-(f.rebound?0:transfer);
  const torque=bound(targetBank-f.bank,-.65,.65);
  f.rockSpeed+=(torque*79-f.rockSpeed*12)*dt;
  const bank=f.bank+f.rockSpeed*dt;
  const lift=bound((speed-53)/31)*(f.catapult?1:f.arrest?0:bound(f.pitch))*.155;
  const pitch=damp(f.elevation,f.groundPitch+lift-.016*braking,6.8,dt);
  f.rot.setFromEuler(f.groundAngles.set(pitch,-heading,-bank,'YXZ'));
  return lift;
}

function markPanel(f,side){
  const plan=f.fractures.skin,slot=plan[f.panels];
  if(!slot)return;
  let site=side>0?1:0;
  while(site<6&&f.skinMask&(1<<site))site+=2;
  if(site>=6)return;
  // Preserve the seeded tear thresholds and the crew's repair order.
  for(let i=f.panels+1;i<plan.length;i++)if(plan[i].site===site)plan[i].site=slot.site;
  slot.site=site;f.skinMask|=1<<site;
  f.skinWear=max(f.skinWear,slot.threshold);
  f.panels++;
}

export function rubWing(f,side,dt,depth){
  const intensity=bound(.18+f.speed*.009+depth*2);
  const key=side>0?'rightWear':'leftWear';
  const hit=f.scrapeSide!==side||f.scrape<.035;
  const old=f[key],wear=min(.24,old+(hit?.015*intensity:0)+dt*.048*intensity);
  if(wear>old){
    if(!old||old<.08&&wear>=.08||old<.17&&wear>=.17)markPanel(f,side);
    f.damage=min(1,f.damage+(wear-old));
    f[key]=wear;
  }
  if(hit)f.queue.push((side>0?'Right':'Left')+' wing scrape  ·  Ease steering');
  f.scrapeSide=side;f.scrape=intensity;
}

// Limit bank against the actual terrain at the low wing. When the
// opposite main lifts clear, gravity and the outside spring right the jet.
export function rollContact(f,s,dt){
  let bank=f.bank;
  const lean=bank-s.bank;
  const deflection=bound(-f.heave,0,.31);
  const loadShift=halfTrack*sin(lean);
  const ride=max(0,abs(loadShift)-.14-(1.459-deflection)*(1-cos(lean)));
  const flat=f.gearFailure==='tire';
  const y=s.y+gearY+f.heave+ride-(flat?.056:0);
  const rClear=y-.16-s.right,lClear=y-.16-s.left;
  const minBank=-Math.asin(bound(lClear/tip,-1,1));
  const maxBank=Math.asin(bound(rClear/tip,-1,1));
  if(minBank>maxBank||min(rClear,lClear)<-.55){
    f.failure='The aircraft struck a steep bank.';
    return;
  }
  if(bank<minBank||bank>maxBank){
    const side=bank>maxBank?1:-1;
    const edge=side>0?maxBank:minBank;
    if(f.speed>1)rubWing(f,side,dt,abs(bank-edge)*tip);
    bank=edge;
    if(side*f.rockSpeed>0)f.rockSpeed*=-.16;
    f.rot.setFromEuler(f.groundAngles.set(f.elevation,-f.heading,-bank,'YXZ'));
  }
  f.pos.y=y;
  const bob=!f.rebound&&s.type==='grass'?.026*bound(f.speed/24):0;
  const roll=bound(halfTrack*sin(bank-s.bank)-(flat?.056*f.gearSide:0),-.14,.14);
  const noseLift=(base-main)*sin(f.elevation-s.pitch);
  f.leftStrut=bound(deflection-roll+bob*sin(f.distance*1.47),0,.31);
  f.rightStrut=bound(deflection+roll+bob*sin(f.distance*1.19+.4),0,.31);
  f.noseStrut=bound(deflection-noseLift+bob*sin(f.distance*1.64),0,.31);
  f.leftLoaded=!f.rebound&&loadShift<=.14+deflection;
  f.rightLoaded=!f.rebound&&loadShift>=-.14-deflection;
  f.noseLoaded=!f.rebound&&noseLift+ride<=.044+deflection;
}

// A damped spring in surface-relative coordinates. The wheel is free in
// extension, so a crest or a firm touchdown can launch a short ballistic
// hop. Small time steps keep repeated contacts stable at 30 to 240 Hz.
export function ride(f,s,dt){
  const grass=s.type==='grass';
  if(s.type!=='water'&&f.lastFloor!=null&&dt>0){
    const dy=s.y-f.lastFloor;
    // Follow sustained grades with the gear. A curb changes strut travel,
    // not the jet's vertical speed by the full step height divided by dt.
    const rate=damp(f.floorRate,dy/dt,15,dt);
    const step=dy-rate*dt;
    if(abs(dy)>.75||abs(s.pitch)>.32||abs(s.bank)>.48||s.step>.62){
      f.failure='Terrain too steep for the landing gear.';
      return;
    }
    const kick=f.floorRate-rate;
    if(f.settling||abs(kick)>.02||abs(step)>.001){
      f.heave-=step;
      f.heaveSpeed+=kick;
      f.settling=true;
      if(f.heave>.035||f.heaveSpeed>.58&&f.heave>=0)f.rebound=true;
    }
    f.floorRate=rate;
  }
  f.lastFloor=s.y;
  if(f.settling&&dt>0){
    let y=f.heave,v=f.heaveSpeed;
    const n=Math.ceil(dt*480),h=dt/n;
    const omega=(grass?17.5:22)/Math.sqrt(1+f.inertia);
    const damping=s.type==='carrier'?.64:f.gearFailure?.58:grass?.44:.332;
    for(let i=0;i<n;i++){
      if(f.rebound){
        v-=h*9.81*(1-bound(f.ias/173)*bound(.3+.45*f.pitch,0,.69));
        y+=h*v;
        if(y<=0){
          y=0;f.rebound=false;
          f.touch=bound(-v*.22);
          if(v<-.75)f.play('touchdown',-v,f);
        }
      }else{
        v-=h*(omega*omega*y+2*damping*omega*v);
        y+=h*v;
        if(y>0){
          if(v>.57){f.rebound=true;y=0}
          else{f.settling=false;v=y=0;break}
        }else if(abs(v)<.001&&abs(y)<.0001){f.settling=false;v=y=0;break}
      }
    }
    f.heave=y;f.heaveSpeed=v;
    f.grounded=!f.rebound;
  }
  f.strut=bound(-f.heave,0,.31);
  f.surface=f.rebound?'air':s.type;
  f.climb=f.heaveSpeed+f.floorRate;
  f.groundPitch=s.pitch;f.groundBank=s.bank;
  rollContact(f,s,dt);
}

export function unload(f){
  f.slip=f.skid=f.rockSpeed=f.yawRate=f.lateral=f.floorRate=f.groundBank=f.groundPitch=0;
  f.leftStrut=f.rightStrut=f.noseStrut=0;
  f.leftLoaded=f.rightLoaded=f.noseLoaded=false;
  f.lastFloor=null;
}
