import {consume,loseRack} from './payload.js';
import * as T from './three.module.js';

const { sin, cos, atan2, hypot, sqrt, max, min, abs, exp, PI } = Math;
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const damp=(x,b,k,dt)=>x+(b-x)*(1-exp(-k*dt));
function ease(x){x=clamp(x);return x*x*(3-2*x)}
export const RAD=PI/180, DEG=180/PI, KTS=1.943844, FT=3.28084, NM=1852;
// Range on an instrument is measured from the jet, never the chase camera.
// Extra precision matters near a lock limit or a formation boundary.
export const rangeLabel=metres=>(metres/NM).toFixed(metres<2*NM?2:1)+' NM';
export const headingText=r=>String((Math.round(DEG*r)%360+360)%360).padStart(3,'0');
import {airport,carrier,catapults,gearY,onCarrier,onDeck} from './airfields.js';
export const towHoldSeconds=1.5,launchHoldSeconds=.75;
function onShuttle(f){
  return abs(f.heading)<.25&&catapults.some(c=>abs(f.pos.x-carrier.x-c.x)<1&&abs(f.pos.z-carrier.z-c.z)<2);
}
export const baseY=airport.y;
export {gearY};
import {fieldSurface,infield as atAirfield,runwayNumber} from './field.js';
import './outpost.js';
import './settlements.js';
import './carrier-solids.js';
import {beginSweep,sweepJet} from './solids.js';
export {onField} from './field.js';
export const position=(x,y,z)=>new T.Vector3(x,y,z);
const X=position(1,0,0),Y=position(0,1,0),Z=position(0,0,1),q=new T.Quaternion();
const va=position(),vb=position(),approachAngles=new T.Euler(0,0,0,'YXZ');
const stickInputs={roll:0,pitch:0,yaw:0,throttle:0,burner:0,brake:0,level:0};
const probes=[['right',-4.83],['right',4.83],['forward',7.45],['forward',-6.6],['forward',0]];
// Temperature and density use the NASA Glenn metric standard-atmosphere fits.
// The engine envelope and airframe loads below are tuned for the game.
export function atmosphereAt(h){
  const temp=h<11000?288.14-.00649*h:h<25000?216.64:141.89+.00299*h;
  const pressure=h<11000?101.29*(temp/288.08)**5.256:h<25000?22.65*exp(1.73-.000157*h):2.488*(temp/216.6)**-11.388;
  return {pressure,density:pressure/(.2869*temp*1.225),sound:sqrt(401.87*temp)};
}
// Six stages of cosmetic fatigue before load-bearing parts break away.
// Site pairs are port/starboard. Every flight samples two wing sites, one
// each on the stabilators, upper fuselage and fin, and one wildcard.
const skinLimits=[.13,.278,.432,.61,.77,.94];
const brakeLimits=[.077,.262,.539,.892];
function fracturePlan(seed){
  const random=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
  const take=a=>a.splice(Math.floor(random()*a.length),1)[0];
  const wing=[0,1,2,3,4,5],stab=[6,7,8,9],back=[10,11,12,13],tail=[14,15,16,17];
  const pool=[take(wing),take(wing),take(stab),take(back),take(tail)];
  pool.push(take([...wing,...stab,...back,...tail]));
  const skin=skinLimits.map(t=>({site:take(pool),threshold:t+.018*(random()-.5)}));
  const first=take([0,1]),rest=[1-first,2,3];
  return {skin,brakes:[first,take(rest),take(rest),take(rest)]};
}
export const lossNames=['Left tank separated','Right tank separated','Right wingtip lost','Left outer wing lost','Vertical tail lost','Right wing lost','Left wing lost'];
export class Flight{
  constructor(start,ground,play){
    this.pos=position(...start.pos);
    this.rot=new T.Quaternion().setFromEuler(new T.Euler((start.pitch||0)*RAD,-(start.hdg||0)*RAD,0,'YXZ'));
    this.forward=position();this.up=position();this.right=position();
    this.ground=ground;
    this.play=play;
    this.speed=start.speed;this.lever=this.throttle=start.throttle;
    this.grounded=!!start.grounded;this.gear=this.gearTarget=start.gear||0;
    this.time=0;this.boomAge=Infinity; this.distance=0; this.maxG=1;this.maxMach=0; this.maxAlt=0;
    this.g=1; this.aoa=0;this.yaw=this.roll=this.pitch=this.burner=this.brake=this.stall=this.climb=0;
    this.inertia=0;this.storeDrag=0;this.dry=false;this.response=1;
    this.turnLoad=0;this.pull=0;this.strain=0;this.gDose=0;this.greyout=0;this.overG=0;this.vapor=0;this.impact=0;this.touch=0;this.steer=0;this.roughness=0;this.crashTime=0;
    this.strike=0;this.strikeRoll=0;
    this.strut=0;this.gearFailure='';this.gearSide=0;
    this.heave=0;this.heaveSpeed=0;this.rebound=false;this.settling=false;
    this.surface=this.grounded?(onDeck(this.pos.x,this.pos.z)?'carrier':fieldSurface(this.pos.x,this.pos.z)):'air';
    this.arrest=0;this.catapult=0;this.hook=false;this.hookExtension=0;this.caughtWire=null;
    this.deckHold=this.arrested=this.catReady=this.catAligned=false;
    this.deckDeparture=false;this.towHold=0;this.tow=null;
    this.deckParked=false;this.launchHold=0;this.launchNeutral=0;
    this.engine=1;this.flameout=false;this.relight=0;this.skinWear=0;this.panels=0;this.damage=0;this.losses=0;
    this.skinSeed=(start.skinSeed??Math.floor(Math.random()*4294967296))>>>0;
    this.fractures=fracturePlan(this.skinSeed);
    this.skinMask=0;this.brakeMask=0;this.brakeWear=0;this.brakeMarks=0;
    this.load=0;this.buffet=0;this.breakup=0;this.queue=[];this.cutTimer=0;
    this.sync();
    if(this.surface==='carrier'&&!this.speed&&onShuttle(this))this.parkOnDeck(true);
    this.boomArmed=this.mach<1;
    this.sonicBuild=0;this.machRate=0;
    this.subsonicTime=0;
  }
  sync(){
    this.forward.set(0,0,-1).applyQuaternion(this.rot);
    this.up.set(0,1,0).applyQuaternion(this.rot);
    this.right.set(1,0,0).applyQuaternion(this.rot);
    this.bank=atan2(-this.right.y,this.up.y);
    this.elevation=Math.asin(clamp(this.forward.y,-1,1));
    this.heading=atan2(this.forward.x,-this.forward.z);
    const {x,y,z}=this.pos;
    this.alt=y;
    this.agl=max(0,y-(onDeck(x,z)?carrier.y:max(0,this.ground(x,z)))-gearY);
    const air=atmosphereAt(max(0,y));
    this.mach=this.speed/air.sound;
    this.pressure=air.pressure;
    this.density=air.density;
    this.ias=this.speed*sqrt(air.density)*KTS;
  }
  envelope(dt){
    // At the edge of the stratosphere the thin inlet flow cannot sustain
    // combustion. Separate cut-out/relight pressures avoid chatter at the limit.
    this.cutTimer=clamp(this.cutTimer+(this.pressure<8.55?dt:-dt*2),0,1.3);
    if(this.cutTimer>=1.3&&!this.flameout&&!this.dry){
      this.flameout=true;this.relight=0;this.play('flameout');
      this.queue.push('Flameout  ·  Descend for automatic relight');
    }
    if(this.flameout&&!this.dry&&!this.deckParked){
      this.relight=this.pressure>11.6?this.relight+dt:0;
      if(this.relight>=2){
        this.flameout=false;this.relight=0;this.play('relight');this.queue.push('Engine relit');
      }
    }
    // Lose reheat first, then core power over the last few km. The timer
    // drains the last combustion reserve. Crossing the cut-out latch changes
    // the restart rules but leaves the rotor to coast down continuously.
    const reserve=ease((this.pressure-8.55)/4.95);
    const combustion=this.deckParked||this.dry||this.flameout?0:(.185+.815*reserve)*(1-.89*ease(this.cutTimer/1.3));
    this.engine=damp(this.engine,combustion,combustion<this.engine?1.54:.96,dt);
    // Dynamic pressure scales with density and the square of true airspeed.
    // Separate Mach and dynamic-pressure limits allow much higher true speeds
    // in the stratosphere. Short excursions create buffet before permanent loss.
    this.load=max((this.ias/778)**2,(this.mach/2.065)**2)+max(0,abs(this.g)-6)*.035;
    // Sustained very hard pulls cost energy first. A short turn below
    // the structural limit is safe. Strain decays when the pilot unloads.
    const peak=clamp((this.g-7.65)*.79)*clamp((this.ias-385)/165);
    // Brief pulls leave full colour intact. Only sustained positive loads
    // deplete the reserve. Recover progressively during the unload.
    const burden=clamp((this.g-6.6)/2.45);
    this.gDose=clamp(this.gDose+dt*(burden>.05?burden*burden*.235:-.4));
    this.greyout=damp(this.greyout,clamp((this.gDose-.36)*1.55),2.7,dt);
    this.strain=clamp(this.strain+dt*(peak>0?peak*.23:-.59));
    this.overG=clamp((this.strain-.66)*3)*peak;
    this.buffet=damp(this.buffet,clamp((this.load-.925)*6)+.36*this.overG,5,dt);
    if(!this.grounded&&this.brake>.41&&this.brakeMarks<brakeLimits.length){
      // Open leaves take the dynamic pressure directly. Their sacrificial
      // skins can tear even below the aircraft's overall overspeed limit.
      const stress=max(ease((this.ias-510)/145),ease((this.mach-1.39)/.46)*ease((this.ias-310)/240));
      this.brakeWear+=dt*.82*stress*ease((this.brake-.41)/.39);
      if(this.brakeWear>=brakeLimits[this.brakeMarks]){
        const site=this.fractures.brakes[this.brakeMarks++];
        this.brakeMask|=1<<site;
        this.play('brakeTear',this.brakeMarks,site%2?1:-1);
        if(this.brakeMarks===1)this.queue.push('Airbrake skin tearing  ·  Retract brakes');
      }
    }
    if(this.panels<skinLimits.length&&!this.losses&&!this.grounded){
      // Brief excursions only loosen fasteners. Once shed, the skin
      // stays gone even when the aircraft unloads. Neither quantity is
      // used by the force, control, mass, or damage calculations.
      const stress=max(0,this.load-.995)*2.35+.125*this.overG;
      this.skinWear=clamp(this.skinWear+dt*min(.357,stress));
      const {site,threshold}=this.fractures.skin[this.panels];
      if(this.skinWear>=threshold){
        this.skinMask|=1<<site;
        this.play('panel',++this.panels,site%2?1:-1);
        if(this.panels===1)this.queue.push('Skin peeling  ·  Ease off');
      }
      return;
    }
    if(this.load>1 || this.losses>=5||this.overG>0){
      this.damage=clamp(this.damage+dt*max(this.losses>=5?.19:0,Math.pow(max(0,this.load-1),1.4)*.78+.035*this.overG));
      const breaks=[.09,.2,.38,.59,.8,.89,.958];
      if(this.damage>=breaks[this.losses]){
        const site=this.losses++;
        if(site<4&&this.loadout)loseRack(this.loadout,site);
        const empty=this.loadout&&(!this.loadout.extra||this.loadout.droppedAt>=0);
        if(site<2&&this.loadout&&!empty)consume(this,0);
        if(site<2&&this.loadout?.inner==='recon')this.queue.push(site?'Right survey pod lost':'Left survey pod lost');
        else this.queue.push(site<2&&empty?(site?'Right rack damaged':'Left rack damaged'):lossNames[site]);
        this.play('break');
      }
      if(this.damage>=1){
        this.breakup+=dt;
        if(this.breakup>1.35){this.failure='Airframe breakup after sustained overspeed.';this.surface='air';this.crashed=true;this.play('impact')}
      }
    }
  }
  // Resolve suspension travel independently of forward speed. Damping
  // absorbs a soft flare. A firm contact can unload both wheels and
  // launch the aircraft into a short ballistic hop before the next stroke.
  suspension(dt){
    if(!this.settling)return;
    let y=this.heave,v=this.heaveSpeed;
    const grass=this.landingSurface==='grass';
    const hops=this.rebound;
    const n=Math.ceil(dt*480),h=dt/n;
    const omega=(grass?18:22)/sqrt(1+this.inertia);
    const damping=this.landingSurface==='carrier'?.64:(grass||this.gearFailure) ? .58 : .34;
    for(let i=0;i<n;i++){
      if(this.rebound){
        // Residual lift unloads the wheels. Holding back extends the hop.
        v-=h*(9.81-clamp(this.ias/173)*clamp(.3+.45*this.pitch,0,.69)*9.81);
        y+=h*v;
        if(y<=0){
          y=0;this.rebound=false;
          this.touch=clamp(-v*.22);
          if(v<-.75)this.play('touchdown',-v);
        }
      }else{
        v-=h*(omega*omega*y+2*damping*omega*v);
        y+=h*v;
        if(y>0){
          if(v>.57){this.rebound=true;y=0}
          else{this.settling=false;v=y=0;break}
        }
      }
    }
    this.heave=y;this.heaveSpeed=v;this.strut=clamp(-y,0,.31);
    this.grounded=!this.rebound;
    this.climb=v;
    if(this.rebound!==hops)this.surface=this.rebound?'air':this.landingSurface;
  }
  toggleGear(){
    if(this.grounded||this.settling)return;
    this.gearTarget=1-this.gearTarget;
    this.play('gear');
  }
  // The hook comes down on a gear-down final from the stern. Corrections
  // change the flight path, never the position or the collision envelope.
  // A go-around, steep dive or a cross-deck approach stays pilot-controlled.
  approachDeck(dt,input){
    const z=this.pos.z-carrier.z,dx=this.pos.x-carrier.x,h=this.pos.y-carrier.y-gearY;
    const d=max(0,z-carrier.touchdown);
    // Both the current position and projected course must lead into
    // the aft recovery lane. The lane narrows towards the last wire.
    this.hook=this.gearTarget===1&&this.gear>=.99&&!this.gearFailure&&
      z>=carrier.wires.at(-1)-5.4&&d<2000&&h>=0&&h<10+d*.095&&
      abs(dx)<carrier.wireHalfWidth+d*.1&&abs(this.heading)<.35&&
      abs(dx+Math.tan(this.heading)*d)<carrier.wireHalfWidth+d*.16&&
      this.speed>40&&this.speed<=130&&this.elevation<.012&&this.elevation>-.18&&
      abs(this.bank)<.6&&!input.burner&&!(input.pitch>.45)&&!input.level&&this.losses<4;
    if(!this.hook||abs(input.roll)>.55||abs(input.yaw)>.55||this.speed<65||this.speed>127||
        d>900||h>d*.09+9||abs(dx)>carrier.halfWidth+d*.08||
        abs(this.bank)>.55||this.elevation<-.17)return;
    const gain=dt*ease((900-d)/320)*ease((.44-abs(this.heading))/.2);
    const a=approachAngles.setFromQuaternion(this.rot,'YXZ');
    const course=atan2(dx,max(175,d));
    a.y+=clamp((course-a.y)*1.8,-.105,.105)*gain;
    a.z-=clamp(a.z*2.6,-.55,.55)*gain;
    // Leave a good glide path alone. Outside the touchdown window, bend
    // toward the nearest usable wire without forcing the jet onto the deck.
    const near=atan2(-h,max(.1,z-carrier.wires[0]-24));
    const far=atan2(-h,max(.1,z-carrier.wires.at(-1)));
    const slope=clamp(clamp(a.x,near,far),-5.8/this.speed,0);
    a.x+=clamp((slope-a.x)*2.6,-.05,.06)*gain;
    this.rot.setFromEuler(a);
  }
  // The hook trails the wheels. Test the swept interval so the same cable
  // catches at high speed or a lower physics update rate.
  catchWire(previousZ){
    const hook=5.4*Math.cos(this.heading)-carrier.z;
    const z=this.pos.z+hook;
    const x=this.pos.x-5.4*sin(this.heading)-carrier.x;
    if(this.hookExtension>=.99&&abs(this.heading)<.25&&abs(x)<=carrier.wireHalfWidth){
      for(const wire of carrier.wires)if(previousZ+hook>=wire&&z<=wire){
        // A constant cable force runs out about 90 m of cable. Keep enough
        // deck ahead to launch even off the last wire at approach speed.
        this.arrest=max(22,this.speed*this.speed/(2*90));
        this.hookExtension=1;this.caughtWire=wire;this.arrested=!this.gearFailure;
        this.play('wireCatch',this.speed/this.arrest);
        this.deckHold=true;this.lever=0;
        return;
      }
    }
    if(z<carrier.wires.at(-1)){
      this.hook=false;
      this.queue.push('Missed wires  ·  A/B and pull up');
    }
  }
  // Servicing can restore the fuel supply, never the pilot's power
  // command. The same interlock applies after a manual deck turnaround.
  parkOnDeck(spawn=false){
    if(this.surface!=='carrier'||!this.grounded||this.speed>1||this.catapult||this.deckParked)return;
    this.deckParked=true;this.deckHold=!spawn;
    this.catAligned=!this.arrested&&onShuttle(this);
    this.launchHold=this.launchNeutral=0;
    this.lever=this.throttle=this.burner=this.engine=0;
  }
  interruptLaunch(){
    if(!this.deckParked)return;
    this.deckHold=true;this.launchNeutral=this.launchHold=0;
  }
  checkLaunchNeutral(dt,input){
    // A dropped packet or single neutral frame at the end of the tow
    // must never turn a held trigger into a fresh press.
    const held=input.deckBlocked||input.brake||input.burner>0||input.throttle>0;
    this.launchNeutral=held?0:this.launchNeutral+dt;
    this.deckHold=this.launchNeutral<.15-1e-6;
  }
  shuttleCommand(dt,input){
    const power=input.burner>0||input.throttle>.5;
    const earlyTow=this.arrested&&!this.catReady&&!this.arrest&&!this.catAligned&&!this.tow;
    if(!this.catAligned&&!earlyTow||input.deckBlocked||input.brake||this.dry||this.flameout||this.gearFailure){
      this.interruptLaunch();
      return false;
    }
    if(this.deckHold){
      this.checkLaunchNeutral(dt,input);
      return false;
    }
    this.launchHold=power?this.launchHold+dt:0;
    if(this.launchHold<launchHoldSeconds-1e-6)return false;
    if(!earlyTow)return true;
    // A request to leave the crew is never a launch command. Re-arm
    // the neutral interlock even if power is held through the tow.
    this.catReady=true;
    this.interruptLaunch();
    return false;
  }
  get canTow(){
    if(!this.grounded||this.surface!=='carrier'||this.speed!==0||this.settling||
        this.arrest||this.arrested||this.catapult||this.gearFailure||this.failure||this.tow)return false;
    // Leave already aligned launches and normal arrested stops alone.
    return this.deckParked?!this.catAligned:abs(this.heading)>.035||abs(this.pos.x-carrier.x)>carrier.wireHalfWidth||this.pos.z<carrier.z-carrier.wires.at(-1);
  }
  alignOnDeck(dt,input){
    if(!this.tow){
      const serviced=this.arrested&&this.catReady&&!this.catAligned&&!this.arrest&&
        !this.settling&&this.grounded&&!this.speed;
      if(!serviced){
        if(!input.brake||input.burner||!this.canTow){this.towHold=0;return false}
        this.towHold+=dt;
        if(this.towHold<towHoldSeconds-1e-6)return false;
      }
      const {x,z}=this.pos,rail=catapults[x<carrier.x?0:1];
      const dx=carrier.x+rail.x-x,dz=carrier.z+rail.z-z;
      this.parkOnDeck();
      this.catReady=true; // A manual tow also ends the current service visit.
      this.tow={x,z,dx,dz,heading:this.heading,elapsed:0,duration:2+abs(dz)/39};
      this.towHold=0;this.lever=0;this.hook=false;
    }
    const a=this.tow;
    this.checkLaunchNeutral(dt,input);
    a.elapsed+=dt;
    // Bring the wings inboard first. Travel along the clear lane, keeping
    // the nose, camera and network poses continuous through the turn.
    const x=a.x+a.dx*ease(a.elapsed/1.18);
    const z=a.z+a.dz*ease((a.elapsed-1)/(a.duration-1));
    this.speed=dt>0?hypot(this.pos.x-x,this.pos.z-z)/dt:0;
    this.pos.set(x,carrier.y+gearY,z);
    this.rot.setFromAxisAngle(Y,-a.heading*(1-ease((a.elapsed-.48)/1.52)));
    this.aoa=this.steer=this.lever=this.burner=0;
    this.throttle=damp(this.throttle,0,4,dt);
    if(a.elapsed>=a.duration){
      this.tow=null;this.speed=0;this.catAligned=true;
      this.launchHold=0;
    }
    this.sync();
    return true;
  }
  leaveDeck(){
    // A wheel rolling into thin air loses support, not its momentum.
    // Preserve suspension velocity if the last contact was a bounce.
    this.climb=this.settling?this.heaveSpeed:0;
    this.grounded=this.settling=this.rebound=this.hook=this.deckHold=false;
    this.arrested=this.catReady=this.catAligned=this.deckParked=false;this.caughtWire=null;
    this.launchHold=this.launchNeutral=0;
    this.catapult=this.arrest=this.strut=this.heave=this.heaveSpeed=0;
    const end=abs(this.pos.z-carrier.z)>carrier.halfLength;
    const outward=end?(this.pos.z>carrier.z?0:PI):Math.sign(this.pos.x-carrier.x)*PI/2;
    // Record the lip once so the chase view never switches sides at a corner.
    this.surface='air';
    this.deckDeparture={x:this.pos.x,z:this.pos.z,angle:outward+(sin(outward+this.heading)<0?1:-1)};
  }
  fallFromDeck(dt,rollRate){
    // Below flying speed the nose and the trajectory can differ by almost
    // 90 degrees. Integrate sink separately until the wings are flying.
    const flow=clamp(this.ias/145),bank=this.bank+rollRate*flow*dt;
    const heading=this.heading+this.yaw*.137*flow*dt;
    const drop=clamp(-this.climb/15)*(1-flow);
    const nose=damp(this.elevation,.19*this.pitch*flow-.21*drop,4.1,dt);
    this.g=flow*flow*(1+1.1*this.pitch)/(1+max(0,this.inertia));
    const vertical=this.climb;
    this.climb+=9.81*(this.g*cos(bank)-1)*dt;
    const travel=this.speed*dt;
    this.pos.x+=sin(heading)*travel;
    this.pos.z-=cos(heading)*travel;
    this.pos.y+=(vertical+this.climb)*.5*dt;
    this.distance+=travel;
    let angle=nose;
    if(flow>=1){
      // Hand off the actual flight path, including any remaining descent.
      this.deckDeparture=false;
      angle=atan2(this.climb,this.speed);
      this.speed=hypot(this.speed,this.climb);
      this.aoa=clamp(nose-angle,-.072,.26);
    }
    this.rot.setFromEuler(new T.Euler(angle,-heading,-bank,'YXZ'));
  }
  // Motion follows the velocity vector. Bank rotates the lift vector and shifts
  // normal acceleration into the turn. Gravity acts independently of attitude.
  step(dt,input=stickInputs,assist=true,storm=0){
    if(this.failure)return;
    this.time+=dt;
    this.boomAge+=dt;
    if(this.loadout)consume(this,dt);
    this.envelope(dt);
    if(this.failure)return;
    this.touch=max(0,this.touch-dt*1.7);
    if(this.hook||this.hookExtension)
      this.hookExtension=clamp(this.hookExtension+(this.hook?dt/.6:-dt/.9));
    beginSweep(this);
    if((this.tow||this.towHold||this.surface==='carrier')&&this.alignOnDeck(dt,input)){
      if(sweepJet(this)){
        this.tow=null;this.crashed=true;this.play('scrape');
      }
      return;
    }
    const v=this.speed,t=this.time,level=input.level && !this.grounded;
    let roll=input.roll||0,pitch=input.pitch||0,yaw=input.yaw||0;
    const bank=this.bank, e=this.elevation;
    this.lever=this.deckParked?0:clamp(this.lever+(input.throttle||0)*dt*.44);
    if(level){
      const look=this.pos.clone().addScaledVector(this.forward,v*4);
      const avoidance=(max(0,this.ground(look.x,look.z))+85-this.alt)/max(1,v*3);
      roll=clamp(-bank*1.9,-1,1);
      pitch=abs(bank)>1.26?0:clamp((clamp(avoidance,0,.72)-e)*4,-1,1);
      if(this.ias<185)this.lever=max(.7,this.lever);
    }else if(assist){
      roll=clamp((roll*1.19-bank)*1.52,-1,1);
    }else if(!roll && abs(bank)<.065) roll=-bank*.76;
    // Loaded wings take slightly longer to reverse roll. Keep the
    // original response during taxi, approach and recovery.
    const inertia=this.grounded||level?0:(1-this.gear)*(.33+.67*this.turnLoad);
    // Stores farther from the centre of mass resist changes of attitude
    // more than straight-line acceleration. Blend through weapon release
    // and jettison. Within 4% of reference trim use the existing small
    // corrections to control authority, then transition to loaded tuning.
    const excess=this.inertia*ease((abs(this.inertia)-.04)/.1);
    this.response=damp(this.response,1/(1+.72*excess+.72*max(0,excess)),7,dt);
    const response=this.grounded?1:this.response;
    this.roll=damp(this.roll,roll,(7.4-1.8*inertia)*response,dt);
    this.pitch=damp(this.pitch,pitch,(6-1.55*inertia)*response,dt);
    this.yaw=damp(this.yaw,yaw,6.5*response,dt);
    this.brake=damp(this.brake,input.brake?1:0,4,dt);
    const deck=this.surface==='carrier'&&this.grounded;
    const release=this.deckParked&&this.shuttleCommand(dt,input);
    if(this.deckHold||this.arrest)this.lever=0;
    // An unassisted rolling go-around still has normal power. A jet on
    // the launch rail needs a deliberate hold, never just a stored lever.
    const ab=input.burner>0&&!input.brake&&!this.deckHold&&(!this.deckParked||release);
    if(deck&&!this.arrest&&(release||ab&&!this.deckParked)&&!this.catapult&&!this.dry&&!this.flameout&&
      !this.gearFailure&&v<12&&!this.settling&&abs(this.heading)<.25&&onCarrier(this.pos.x,this.pos.z)){
      const run=this.pos.z-carrier.z+carrier.halfLength-12;
      if(run>=80){
        this.catapult=max(34,(84*84-v*v)/(2*run));this.lever=1;
        this.play('shuttleLaunch',(84-v)/this.catapult);
        this.arrested=this.catReady=this.catAligned=this.deckParked=false;
        this.launchHold=this.launchNeutral=0;
      }
    }
    const reheat=ease((this.engine-.28)/.72);
    if(ab)this.lever=1;
    this.throttle=damp(this.throttle,(ab?1:this.lever)*this.engine,ab?4:2.1,dt);
    this.burner=damp(this.burner,ab?reheat:0,ab?4.8:5.2,dt);
    this.gear=clamp(this.gear+Math.sign(this.gearTarget-this.gear)*dt*.56);
    const density=this.density;
    // Accelerated stall: a large sustained pull raises the minimum flying
    // speed. Once the flow separates the nose can still pitch briefly on
    // stored angular momentum, then lift and roll response wash out.
    const demand=this.grounded?0:clamp((this.pitch-.78)/.2)*(1-this.gear);
    this.pull=damp(this.pull,demand,demand>this.pull?2.6:2,dt);
    const low=clamp((145+this.pull*65-this.ias)/54);
    this.stall=damp(this.stall,this.grounded?0:low,low>this.stall?2.3:1.4,dt);
    const authority=(1-.18*this.strike)*(1-.89*this.stall)/(1+this.inertia-excess)*response*clamp(1-(this.alt-16200)/7000,.09,1)*(this.losses>=4?.41:1);
    const condensation=clamp((this.g-2.33+storm*.82)/5.65)*clamp(this.density*1.6)*(.86+.14*storm);
    const pulse=.91+.055*sin(t*11.52)+.055*cos(19.9*t+.51*sin(9*t));
    this.vapor=damp(this.vapor,condensation*pulse,condensation>this.vapor?11.5:6.3,dt);
    const turbulence=storm*(.5*sin(t*2.1)+.26*sin(t*5.93)+.12*sin(t*15.4));
    // Sustained load builds induced drag as the wing works harder.
    // Short corrections have little cost. Relaxing pressure stops the
    // buildup and lets the jet accelerate out of a turn.
    const loaded=this.grounded?0:ease((abs(this.g)-2.65)/5.6);
    this.turnLoad=damp(this.turnLoad,loaded,loaded>this.turnLoad?.84:2.2,dt);
    // In dense air the drag rise arrives earlier on a loaded wing. A
    // sustained transonic turn should cost energy even under full reheat.
    const compression=ease((this.mach-.83)/.16)*clamp(density)
      *ease((abs(this.g)-1.75)/3.6);
    const turnDrag=this.turnLoad*loaded*(4.6+4.2*clamp((470-this.ias)/240))
      +compression*(5.9+2.7*this.turnLoad);
    // Zero-lift drag, induced drag under load and a soft transonic drag rise.
    const drag=1.22+this.strike*4.5+turnDrag+this.storeDrag*clamp((this.ias/420)**2,0,2.8)+.000176*v*v*density*(1+.78*this.gear+1.9*this.brake)+
      .218*this.g*this.g*clamp(240/max(60,v),.56,2)+this.stall*2.4+
      3.1*density*clamp((this.mach-.85)*5)+this.pull*(4.45+9.15*clamp((358-this.ias)/160))+this.stall*6;
    // Throttle and burner already contain the inlet losses. Applying engine
    // again here would square the falloff and make the throttle indication lie.
    const thrust=(.96*this.engine+16.9*this.throttle**1.48+13.9*this.burner)*(.456+.544*density);
    const waveDrag=max(0,this.mach-1.76)**2*68;
    const soft=this.grounded&&this.surface==='grass';
    const flat=this.gearFailure==='tire';
    const wheelDrag=this.grounded?(flat?4.7+8.4*this.brake:soft?2.95+min(3.9,v*.05)+6.6*this.brake:1.26+11*this.brake)*(1-.19*storm):0;
    this.roughness=damp(this.roughness,flat&&this.grounded?clamp(v/54)*.87:soft?clamp(v/35)**.7:0,soft?8:5,dt);
    // At taxi speeds the normal airborne speed floor and stall drag would
    // inject or erase momentum as soon as the wheels lose the deck.
    const gravity=this.deckDeparture?0:9.81*this.forward.y;
    const resistance=this.deckDeparture?drag*ease(this.ias/85):drag;
    this.speed=clamp(v+dt*((thrust-resistance-waveDrag-wheelDrag)/(1+this.inertia)-gravity-4.1*this.brake),this.grounded||this.deckDeparture?0:35,790);
    if(this.arrest){
      this.speed=max(0,v-dt*this.arrest);
      if(!this.speed){
        this.arrest=0;this.hook=false;this.caughtWire=null;
        if(this.arrested)this.parkOnDeck();
        else this.deckHold=false;
      }
    }else if(this.catapult)this.speed=v+dt*this.catapult;
    const previousZ=this.pos.z,falling=this.deckDeparture;
    if(this.grounded||this.settling){
      // Kinematic nosewheel at walking speeds, grip-limited as speed rises.
      // No wheel travel means no yaw, even with full rudder and stick.
      const turn=clamp(this.yaw+.74*(input.roll||0),-1,1);
      const wheelAngle=.47*turn/(1+.012*v*v);
      this.steer=damp(this.steer,wheelAngle,9,dt);
      const grip=(this.rebound?0:flat?.55:soft?.68:1)*(1-.24*storm);
      const steering=grip*(clamp(Math.tan(this.steer)*v/3.52,-.52,.52)+
        (flat?this.gearSide*.055*clamp(v/50):0));
      const nose=clamp((v-53)/31)*(this.catapult?1:this.arrest?0:clamp(this.pitch))*.155;
      const heading=this.catapult||this.arrest?damp(this.heading,0,4,dt):this.heading+steering*dt;
      this.rot.setFromEuler(new T.Euler(damp(e,nose,4,dt),-heading,flat?-.0475*this.gearSide:0,'YXZ'));
      this.g=damp(this.g,1,6,dt);
      this.aoa=0;
      if(!flat&&!this.arrest&&!this.settling&&e>.045 && this.ias>(this.catapult?160:139)){
        this.grounded=false;this.surface='air';this.pos.y+=.35;
        this.catapult=0;this.hook=false;
      }
    }else{
      this.steer=damp(this.steer,0,9,dt);
      const asymmetric=this.losses>=5?1.85:this.losses>=4?-.46:this.losses===3?.14:0;
      this.strikeRoll*=exp(-dt*2.1);
      const rollRate=this.strikeRoll+this.roll*(assist?1.74:2.6)*authority+turbulence*.062+asymmetric+this.buffet*.048*sin(42*t);
      if(falling)this.fallFromDeck(dt,rollRate);
      else{
        this.rot.multiply(q.setFromAxisAngle(Z,-rollRate*dt));
        const balanced=cos(e)*clamp(1/max(.35,cos(bank)),1,2.8);
        const available=1+8.15*clamp((this.ias-108)/208)*min(1,response);
        // At normal approach speeds neutral trim maintains a steady flight path.
        const settle=clamp((this.alt-17400)/4500);
        const precision=1-.64*this.gear;
        const want=balanced*(1-this.stall*1.2)*(1-settle)+this.pitch*(this.pitch>0?6.8+this.pull*1.03:4.75)*clamp(v/181,.57,1.25)*authority*precision-settle*.19-(this.losses>=4?1.55:0);
        this.g=damp(this.g,clamp(want+turbulence*.4,-3.3,available),8-1.65*inertia,dt);
        const lift=this.g*9.81/max(55,v);
        const rudder=this.yaw*.137*authority+this.stall*this.pull*sin(bank)*.23;
        // Integrate the short-lived blast impulse across the frame.
        const age=t-this.novaTime;
        const kick=age>=0&&age<2&&this.novaKick?this.novaKick*exp(-3.6*age)*Math.expm1(3.6*dt):0;
        this.rot.multiply(q.setFromAxisAngle(X,lift*dt-.18*abs(kick)));
        this.rot.multiply(q.setFromAxisAngle(Y,-rudder*dt-.38*kick));
        va.set(0,0,-1).applyQuaternion(this.rot);
        vb.crossVectors(va,Y);
        const glide=vb.length();
        if(glide>1e-5)this.rot.premultiply(q.setFromAxisAngle(vb.normalize(),-9.81*glide*dt/max(56,v)));
        this.rot.normalize();
        if(this.gearTarget||this.hook)this.approachDeck(dt,input);
        const alpha=clamp((this.g*.025)*(390/max(this.ias,130))**1.56,-.072,.26);
        this.aoa=damp(this.aoa,alpha+this.stall*(.08+.31*this.pull),4.1,dt);
      }
    }
    if(!falling){
      this.forward.set(0,0,-1).applyQuaternion(this.rot);
      const ds=this.speed*dt;
      this.pos.addScaledVector(this.forward,ds);
      this.distance+=ds;
      this.climb=this.grounded?0:this.forward.y*this.speed;
    }
    // At peak height a zoom climb becomes ballistic. Gravity pitches the nose over
    // even if the aircraft ran out of energy nearly vertically.
    if(!this.grounded&&!falling&&this.speed<47&&this.forward.y>.05){
      this.rot.multiply(q.setFromAxisAngle(X,-dt*.52));
    }
    const {x,z}=this.pos,aboard=onDeck(x,z),h=aboard?carrier.y:this.ground(x,z);
    if(!aboard&&(deck&&this.grounded||this.settling&&this.landingSurface==='carrier'))this.leaveDeck();
    if(this.grounded||this.settling){
      this.suspension(dt);
      this.pos.y=max(0,h)+gearY+this.heave-(flat?.056:0);
    }
    const priorMach=this.mach,below=priorMach<1;
    this.sync();
    // One shock per acceleration run. Brief dips in a turn must not
    // restart the shock cone, camera impulse or rolling audio tail.
    if(!this.boomArmed){
      this.subsonicTime=this.mach<.89?this.subsonicTime+dt:0;
      if(this.subsonicTime>=2.5)this.boomArmed=true;
    }
    if(this.boomArmed&&below&&this.mach>=1&&!this.grounded){
      this.boomArmed=false;this.subsonicTime=0;
      if(this.boomAge>=16){
        this.boomAge=0;
        this.play('boom');
      }
    }
    // Estimate time to the crossing from measured acceleration, including
    // dives and altitude changes. Ease out if the pilot aborts the run.
    // The cone and the glass share this envelope, never a second timer.
    this.machRate=damp(this.machRate,dt>0?(this.mach-priorMach)/dt:0,5.5,dt);
    if(this.boomArmed&&this.boomAge>=16&&this.mach<1&&!this.grounded&&!this.crashed){
      const span=clamp(this.machRate*4.55,.035,.205);
      const progress=clamp(1-(1-this.mach)/span);
      const forming=(.28*progress+.72*ease(progress))*ease(this.machRate/.002);
      this.sonicBuild=damp(this.sonicBuild,forming,forming>this.sonicBuild?8:4.8,dt);
      if(this.sonicBuild<.0001)this.sonicBuild=0;
    }else this.sonicBuild=0;
    this.maxAlt=max(this.maxAlt,this.alt);this.maxMach=max(this.maxMach,this.mach);this.maxG=max(this.maxG,this.g);
    const obstacle=sweepJet(this);
    if(this.agl>75&&!obstacle)return;
    const infield=aboard||atAirfield(x,z);
    const floor=aboard?'carrier':h<=0?'water':infield?fieldSurface(x,z):'rock';
    if(obstacle){
      if(this.surface==='field')this.surface=floor;
    }else if(this.rebound){
      // The next tire contact is handled by suspension(), not the
      // fuselage collision path, while still checking airport obstacles.
      if(!infield||floor==='water')this.failure='Bounced beyond the airfield.';
    }else if(this.grounded){
      this.surface=floor;
      if(floor==='water')this.failure='Water impact.';
      else if(!infield)this.failure='The wheels struck rough terrain beyond the airfield.';
      else if(floor==='grass'&&this.speed>103)this.failure='The landing gear collapsed on rough ground.';
    }else{
      // Check extremities against the slope as well as the centre. The
      // landing gear is not an invisible pair of skis when retracted.
      let strike=false,deckStrike=aboard&&this.pos.y<carrier.y+1;
      if(this.agl<26 && (h>0||abs(z-carrier.z)<carrier.halfLength+8)){
        for(const [axis,r] of probes){
          const dir=this[axis];
          // A trailing probe can still be over the lip as the jet falls
          // away. Keep the hull solid on approach and on re-entry.
          if((!this.deckDeparture||aboard)&&this.pos.y+dir.y*r-.16<=carrier.y&&onDeck(x+dir.x*r,z+dir.z*r)){deckStrike=true;break}
          if(this.pos.y+dir.y*r-.16<=this.ground(x+dir.x*r,z+dir.z*r)){strike=true;break}
        }
      }
      if(!strike&&!deckStrike&&this.pos.y>max(0,h)+(1.16+.76*this.gear))return;
      this.surface=floor;
      if(deckStrike){this.surface='carrier';this.failure='Collision with the flight deck.'}
      else if(floor==='water')this.failure='Water impact.';
      else if(!infield)this.failure='Terrain impact.';
      else if(this.gear<.96)this.failure='The landing gear was up.';
      else if(abs(this.bank)>.24||strike)this.failure='A wingtip or the nose struck the ground.';
      else if(this.climb<-(floor==='grass'?7.5:10.5)||this.speed>(floor==='grass'?104:132)){
        this.gearFailure='strut';this.play('collapse');
        this.failure='Landing gear collapsed. Reduce speed and flare before touchdown.';
      }else{
        this.deckDeparture=false;
        this.grounded=true; this.touch=clamp(.26-this.climb*.116); this.landSpeed=this.speed; this.landRate=max(0,-this.climb);
        this.settling=this.landRate>.01;this.heave=0;this.heaveSpeed=-this.landRate;
        if(this.landRate>(floor==='grass'?5.3:6.8)||this.speed>(floor==='grass'?97:119)){
          this.gearFailure='tire';this.gearSide=this.bank>0?1:-1;
          this.play('blowout');this.queue.push((this.gearSide>0?'Right':'Left')+' tire burst  ·  Brake and steer');
        }
        this.landingSurface=floor;
        // A deck contact may retain a deployed hook. It must never
        // create one for a bow landing or a pass outside the lane.
        this.hook=aboard&&this.hook&&!this.gearFailure&&this.forward.z<-.95;
        this.landingRunway=runwayNumber(x,z,this.forward);
        this.pos.y=h+gearY;
        this.rot.setFromEuler(new T.Euler(0,-this.heading,0,'YXZ'));
        this.climb=this.aoa=0;
        this.play('touchdown',this.landRate);this.sync();
      }
    }
    if(this.hook&&!this.arrest&&this.grounded&&!this.failure){
      if(!this.speed||this.gearFailure||abs(this.heading)>.35)this.hook=false;
      else this.catchWire(previousZ);
    }
    if(this.failure){
      this.crashed=true;
      this.play(this.surface==='water'?'splash':this.speed<115&&abs(this.climb)<16?'scrape':'impact');
    }
  }
}
