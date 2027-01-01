import {difficultyTier,pilotSkill} from './difficulty.js';
import {contact} from './contact.js';
import {carrier,catapults,gearY} from './airfields.js';
import {serviceFreeFlight} from './service.js';
import {survey} from './payload.js';
import {updateFree} from './practice.js';
import {updateNova} from './nova-game.js';
import {pressure} from './pressure.js';
import {crossingImpact,crossingSpecs} from './crossings.js';
import {canyon,insert,timedPass,nearest} from './pass.js';
import {position,clamp,FT,NM,KTS,rangeLabel} from './flight.js';
import {crosswind,crossPoint,onPrimary,alongCrosswind,acrossCrosswind} from './field.js';
import {Euler} from './three.module.js';
import {operation,prepareOperation,transmit} from './operations.js';
import {configureSandbox,sandbox} from './sandbox.js';
export {configureSandbox};
import {prepareOrder,tickOrder} from './wing-tour.js';
import {prepareStrike,strikeMissions,tickStrike} from './strike-campaign.js';
import {prepareStoryFlight,storyMissions,tickStoryFlight} from './story-flights.js';
export {storyOrder as campaign} from './story.js';
export const missions=[
  {name:'Free Flight',call:'free',start:{pos:[0,1050,5600],speed:226,throttle:.66}},
  {name:'Sound Barrier',call:'departure',icon:'flight',duration:'1–2 min',brief:'Scramble from runway 36 and break Mach 1.',
    story:'The northern relay has gone silent. A rescue flight is waiting for clearance on the far side of the mountains.',
    order:'Scramble. Establish a high-speed link above the ridge.',
    detail:'Use afterburner. Pull up at 145 knots, raise the gear and climb at about 15°. Level out above 10,000 ft and hold Mach 1 or faster for eight seconds.',
    outcome:'Link established. A faint distress signal is coming from the fjord.',
    start:{pos:[2000,36.92,1465],speed:0,throttle:0,grounded:true,gear:1}},
  {name:'Fjord Run',call:'cruise',icon:'map',duration:'2–3 min',brief:'Trace a distress signal between the mountains.',
    story:'The rescue crew picked up six bursts of static. Each came from a different bend in the fjord. Collect all six to reconstruct the transmission.',
    order:'Stay below 3,600 ft. We need all six signals.',
    detail:'Fly within 0.36 NM of each amber diamond and within 400 ft of its altitude. The white marker previews the next bend. Stay under 3,600 ft to avoid detection.',
    outcome:'Six signals decoded. An unidentified aircraft is heading west over the bay.',
    start:{pos:[0,700,5900],hdg:-5,speed:184,throttle:.52}},
  {name:'Visual Contact',call:'chase',icon:'eye',duration:'1–2 min',brief:'Identify the unknown aircraft before it escapes.',
    story:'The contact is running dark. Rescue helicopters share this corridor, so keep your weapons safe until we know what it is.',
    order:'Close in. Capture its silhouette, then confirm its identity.',
    detail:'Follow the contact through its turns. Get within 0.8 NM and keep it centered for three seconds, then hold five seconds of clear footage. Ease off the throttle as you close. You have two minutes.',
    outcome:'Confirmed unmanned. The drone has turned inland toward Glacier Pass.',
    start:{pos:[-14000,1620,-10500],hdg:-95,speed:232,throttle:.7}},
  {name:'Final Approach',call:'satoFinal',icon:'sunset',duration:'1–2 min',brief:'Land on runway 36 and clear the rescue corridor.',
    story:'The rescue crews are safe. The last flight of the day is yours. Bring the jet back to North Coast and stop before the runway ends.',
    order:'Sato · Falcon One, runway three six, cleared to land.',
    detail:'You start 420 m west of the centerline, gear down. Turn gently right, then straighten onto heading 360°. Hold 145–175 knots. Ease the nose up just before touchdown, then brake to a stop.',
    outcome:'Falcon One is home. Operation Northstar is complete.',
    start:{pos:[1580,382,7900],pitch:-3,speed:84,throttle:.272,gear:1}},
  {name:'Glacier Pursuit',call:'',icon:'target',duration:'2–4 min',brief:'Hunt the relay drone before it escapes the glacier.',
    story:'An unmanned relay is broadcasting the rescue route. Its boost system can outrun you, but the drone has to spend energy to dodge a missile. Force it to turn and catch it as it tires.',
    order:'Weapons free. Follow the river below 1,000 ft.',
    detail:'Keep the drone centered to lock. You can fire from the first bend. Early shots are easy to dodge. Save a missile for a straight near the exit, when its evasions weaken.',
    outcome:'Drone down. Its signal leads to a dish on the western headland.',
    start:insert},
  {name:'Silent Shutter',call:'',icon:'camera',duration:'2–3 min',brief:'Slip below radar and photograph a listening post.',
    story:'That dish is the only lead we have. Fly in low over the bay, photograph the equipment and transmit the images from the safety of the inlet.',
    order:'Stay under 450 ft until the climb cue.',
    detail:'Fly below 450 ft for at least 15 seconds. On cue, turn toward the dish and climb to 1,400–2,100 ft. Record three steady seconds with wings level. Clear the ridge, then hold level below 650 ft for five seconds at each receiver, and fly to the exit.',
    outcome:'The photographs reveal a link to two unmanned jamming ships offshore.',
    start:{pos:[-20900,95,-10570],hdg:84.3,speed:163,throttle:.43}},
  {name:'Black Tide',call:'',icon:'target',duration:'3–4 min',brief:'Silence two offshore jammers with guided bombs.',
    story:'Two unmanned ships are blocking the emergency channel. Approach below their radar, then disable both transmitters before the convoy reaches the strait.',
    order:'Two jammers ahead. Get below 400 ft and arm.',
    detail:'Fly below 400 ft for 12 seconds. On cue, arm and climb to 900–1,600 ft. Level the wings and center the steering mark. Release on green. Keep the ship ahead until impact, then turn left and spend 10 seconds below 500 ft. Re-arm and climb to 1,650–2,300 ft for the second release.',
    outcome:'The channel is open. Rescue crews can now reach the island radar site.',
    start:{pos:[-15700,146,5800],hdg:-88,speed:168,throttle:.445}},
  {name:'Glacier Pass',call:'cruise',icon:'clock',duration:'3:55',brief:'Time trial  ·  Race the river through 16 gates.',
    story:'Practice the route used by North Coast pilots. The clock starts at the lake. Your last gate is beyond the glacier.',
    order:'Stay low. First turn is left.',
    detail:'Clear 16 gates in 3 min 55 s. Stay below 650 ft above the river and between the amber markers. Build to 330 kt on the straights. Follow the brake cues. Duck under the wires and climb over the bridge.',
    outcome:'All sixteen gates clear.',
    start:insert},
  ...strikeMissions,
  ...storyMissions
];
function departure(heading){
  const [x,z]=crossPoint(0,(heading===110?-1:1)*(crosswind.half-100));
  return {...missions[1].start,pos:[crosswind.x+x,36.92,z],hdg:heading};
}
import {regionStarts} from './region-starts.js';
const launchRail=catapults[0],approachDistance=2950;
const approachHeight=(approachDistance-carrier.touchdown)*Math.tan(Math.PI/60);
export const locations=[
  {name:'North Coast',brief:'3,445 ft · Fly past the airfield',start:missions[0].start},
  {name:'Runway 36',brief:'Parked · Take off from the runway',start:missions[1].start},
  // Approach over the bay aligned with the mouth. Both timed missions
  // retain the offset start that calls for an immediate left bank.
  {name:'Glacier Pass',brief:'430 ft · Enter the river gorge',start:{pos:[15730,131,4990],hdg:-20.4,speed:161,throttle:.487}},
  {name:'Island Sound',brief:'390 ft · Low over the shipping lane',start:{pos:[-21700,119,-9250],hdg:90,speed:167,throttle:.45}},
  {name:'Mach run',brief:'12,800 ft · Accelerate through Mach 1',start:{pos:[-8900,3900,15700],hdg:25,speed:275,throttle:1}},
  {name:'Cloud tops',brief:'25,600 ft · Above the storm deck',start:{pos:[-2750,7800,13950],hdg:22,pitch:-4.5,speed:281,throttle:.82}},
  {name:'High altitude',brief:'48,550 ft · Supersonic at Mach 1.5',start:{pos:[840,14800,18400],pitch:-3,speed:443,throttle:1}},
  {name:'Runway 11',brief:'Mountain departure · Turn after liftoff',start:departure(110)},
  {name:'Runway 29',brief:'Bay departure',start:departure(290)},
  {name:'Carrier deck',brief:'On catapult · Launch north',
    start:{...missions[1].start,pos:[carrier.x+launchRail.x,carrier.y+gearY,carrier.z+launchRail.z],hdg:0}},
  {name:'Carrier approach',brief:'Gear down · Automatic tailhook',
    start:{pos:[carrier.x,carrier.y+gearY+approachHeight,carrier.z+approachDistance],hdg:0,pitch:-3,speed:82,gear:1,throttle:.275}},
  ...regionStarts,
  {name:'Tanker rendezvous',brief:'24,970 ft · Match Atlas 1 to refuel',tanker:true,
    start:{pos:[0,7610.25,8780],hdg:0,speed:246,throttle:.63}}
];
export {canyon};
export const route=[[-400,701,1150],[-850,488,-3100],[900,732,-6050],[3140,884,-9480],[3060,610,-11890],[-80,823,-13900]];
const contactRotation=new Euler(0,0,0,'YXZ');
export function contactPath(t,difficulty,out,rotation){
  // Vary the contact’s manoeuvre rate while keeping its displayed attitude
  // tangent to the actual path. Camera range and hold time stay constant.
  const skill=pilotSkill(difficulty).turn,turn=.06*t*skill,climb=.054*t*skill;
  const speed=158+(skill-1)*64,vz=123*skill*Math.cos(turn);
  out.set(-18600-t*speed,1620+200*Math.sin(climb),-10500-2050*Math.sin(turn));
  if(rotation)rotation.setFromEuler(contactRotation.set(Math.atan2(10.8*skill*Math.cos(climb),Math.hypot(speed,vz)),Math.atan2(speed,vz),.76*skill*Math.sin(turn)));
  return out;
}
export function sortie(id,settings){
  const path=id===2||id===8?(id===8?canyon:route).map(p=>position(...p)):id===4?[position(2000,37,1320)]:[];
  const target=id===3?position(-18600,1620,-10500):path[0]||null;
  const m=prepareOperation({id,difficulty:difficultyTier(settings?.difficulty),path,index:0,target,lock:0,done:false,stage:-1,heard:false,ratio:0,text:'',warning:'',lastAlert:-10,lastGear:-10});
  if(id>=9&&id<=11)prepareStrike(m);
  if(id>=12){
    prepareOrder(m,settings);
    prepareStoryFlight(m,settings);
  }
  return id===0?configureSandbox(m,settings):m;
}
// Normal terrain warnings look several seconds ahead. In a tight canyon
// the line tangent to a safe bank often intersects the next cliff. Sample
// a short arc using the current lift vector and turning acceleration.
function inPass(p){
  return p.x>12700&&p.x<31200&&p.z<5580&&p.z>-18800&&nearest(p).offset<420;
}
export function passHazard(f,ground){
  const {pos,forward,up,right,speed,g,yaw}=f;
  const yawForce=.137*yaw*speed;
  const ax=9.81*g*up.x+yawForce*right.x;
  const ay=9.81*(g*up.y-1)+yawForce*right.y;
  const az=9.81*g*up.z+yawForce*right.z;
  let closest=Infinity;
  for(let i=1;i<=4;i++){
    const t=.31*i,d=speed*t,h=t*t*.5;
    const floor=ground(pos.x+d*forward.x+h*ax,pos.z+d*forward.z+h*az);
    closest=Math.min(closest,pos.y+d*forward.y+h*ay-Math.max(0,floor));
  }
  // A level skim across water is deliberate. Retain the urgent call
  // for a descent toward the surface or a closing wall.
  return closest<6||closest<17&&closest<f.agl-3;
}
function relayCrash(collision,difficulty){
  const hard=difficulty>=2;
  return collision==='bridge'
    ?'Bridge strike. Stay above '+(hard?400:320)+' ft over the water until you clear the deck.'
    :'Cable strike. Stay below '+(hard?320:420)+' ft over the water until you clear the wires.';
}
export function tick(f,m,dt,play,toast,ground){
  const id=m.id,t=f.time;
  if(id&&m.impacts)while(m.impacts.length&&t-m.impacts[0].time>6.25)m.impacts.shift();
  if(!m.heard&&t>1){
    const {call,order}=missions[id];
    if(!id&&m.sandbox){
      const line=m.enemies?(m.targets?'Bandit airborne. Surface targets are live.':'Bandit airborne. Cleared to engage.'):'Surface targets are live. No aircraft in the area.';
      transmit(m,f,line,4.7);
    }else if(call)play(call);
    // Rear guard deliberately lets Red through. Save Finch's radio
    // for the handoff instead of calling for an early shot.
    if(order&&m.order?.code!=='rear')transmit(m,f,order,4.9);
    m.heard=true;
  }
  if(f.crashed&&m.blast)m.blastAge+=dt;
  if(f.crashed&&m.novaBlasts?.length)updateNova(f,m,play);
  // Solid scenery can record a strike before the mission tick runs.
  // The relay has prescribed crossings even when two routes would fit.
  if(id===18&&f.failure&&f.crossingImpact){
    f.failure=relayCrash(f.crossingImpact,m.difficulty);
  }
  if(f.failure||m.done)return;
  const collision=crossingImpact(f,dt);
  if(collision){
    f.surface='air';f.crashed=true;
    f.failure=id===18?relayCrash(collision,m.difficulty):collision==='bridge'?'You struck the bridge. Climb over the deck or pass below the truss.':'You struck the power lines. Fly below the wire markers.';
    play('impact');return;
  }
  if((id===5||id===8||id===18||id===25||id===37)&&m.station!=null){
    for(const site of crossingSpecs){
      const distance=site.station-m.station;
      if(distance>0&&distance<Math.max(750,f.speed*5.4)&&site.station!==m.lastCrossing){
        m.lastCrossing=site.station;
        toast(site.kind==='bridge'?'Bridge ahead  ·  Cross above 320 ft':'Power lines ahead  ·  Pass below 420 ft',2.8);
      }
    }
  }
  if(id===0&&!m.online)updateFree(f,m,dt,play,toast,ground);
  if(!m.online&&(id===0||f.arrested&&!(id===13&&m.storyFlight?.landed)))serviceFreeFlight(f,m,dt,play,toast);
  if(id===0&&m.sandbox){
    if(!m.online)sandbox(f,m,dt,play,toast,ground);
    if(!m.online&&f.arrested)m.text=f.catAligned?'Ready for launch':f.catReady?'Catapult tow':'Carrier recovery';
  }else if(id===1){
    const stage=f.grounded?0:f.gear>.05?1:f.alt*FT<10000?2:3;
    if(stage!==m.stage){
      if(m.stage===0 && stage===1)play('airborne');
      if(stage>1 && m.stage<stage)play('gate');
      m.stage=stage;
    }
    m.text=[f.ias>140?'Pull up for liftoff':'Hold afterburner to reach 145 kt','Retract landing gear','Climb to 10,000 ft','Level out and reach Mach 1'][stage];
    const level=Math.abs(f.elevation)<.14&&Math.abs(f.bank)<.35;
    m.hold=stage===3&&level&&f.mach>=1?m.hold+dt:0;
    if(stage===3&&f.mach>=1)m.text=level?'Hold Mach 1  ·  '+Math.max(0,8-m.hold).toFixed(1)+' s':'Level out to hold Mach 1';
    m.ratio=[clamp(f.ias/145)*.2,.21,.3+clamp(f.alt*FT/10000)*.4,.7+.2*clamp(f.mach)+.1*clamp(m.hold/8)][stage];
    if(m.hold>=8){m.text='Supersonic  ·  Climb complete';m.done=true}
  }else if(m.storyFlight){
    tickStoryFlight(f,m,dt,play,toast,ground);
    if(m.order)tickOrder(f,m,dt);
  }else if(m.strike){
    tickStrike(f,m,dt,play,toast,ground);
  }else if(id===5||id===6||id===7){
    operation(f,m,dt,play,toast,ground);
    if(id===7&&t>=m.deadline&&m.index<2)f.failure='The convoy reached the strait. Follow both altitude cues and release on green.';
  }else if(id===8){
    timedPass(f,m,dt,play,toast);
  }else if(id===2){
    m.radar=true;
    m.exposure=clamp(m.exposure+(f.alt*FT>3600?dt/13:-dt*.24));
    if(m.exposure>=1){f.failure='Radar detected the aircraft. Keep your altitude below 3,600 ft.';return}
    let dist=f.pos.distanceTo(m.target);
    if(dist<NM*.36&&Math.abs(f.alt-m.target.y)*FT<=400){
      m.index++;
      if(m.index===m.path.length){m.done=true;return}
      play('gate');toast('Signal '+m.index+' captured');
      m.target=m.path[m.index];dist=f.pos.distanceTo(m.target);
    }
    const height=Math.round(m.target.y*FT/100)*100;
    const cue=Math.abs(f.alt-m.target.y)*FT>400?(f.alt<m.target.y?'Climb to ':'Descend to '):'';
    m.text=f.alt*FT>3600?'Descend below 3,600 ft':'Signal '+(m.index+1)+'/6  ·  '+cue+height+' ft  ·  '+(dist/NM).toFixed(1)+' NM';
    m.ratio=m.index/m.path.length;
  }else if(id===3){
    if(m.blast){
      m.blastAge+=dt;
      if(m.blastAge>2.8)f.failure='The contact was destroyed before identification. Keep separation.';
      return;
    }
    const delay=m.opposition?.delay||0;
    contactPath(t-.65*delay,m.difficulty,m.target,m.rotation);
    if(contact(f,m,m.target,dt,play,toast)){
      m.target=null;m.sensor=m.blast;m.lock=0;return;
    }
    m.sensor=m.target;
    m.idRemaining=Math.max(0,120+delay-t);
    if(t-delay>120){
      f.failure=m.silhouette?'Outline saved, but the contact escaped. Match speed and hold the final shot for five seconds.':
        m.overshot?'You overtook the contact. Brake before reaching its tail and match its speed.':
        m.reached?'You had the range. Keep the contact centered for three continuous seconds to capture its outline.':
        'The contact left the bay before identification. Close faster with afterburner.';
      return;
    }
    const line=m.target.clone().sub(f.pos),dist=line.length();
    const range=survey(f)?1.2:.8;
    const closing=((m.lastRange??dist)-dist)/Math.max(.001,dt);
    m.lastRange=dist;
    m.closing=Math.round(closing*KTS);
    if(dist<range*NM){
      m.reached=true;
      if(closing>32)m.fastApproach=true;
    }
    if(m.fastApproach&&line.dot(f.forward)<0&&closing<0)m.overshot=true;
    if(!m.brakeCue&&dist<range*NM*1.16&&closing>52){
      toast('Closing fast  ·  Brake to match speed',2);m.brakeCue=true;
    }
    if(dist<range*NM && line.normalize().dot(f.forward)>.966) m.lock+=dt;
    else m.lock=0;
    if(!m.silhouette&&m.lock>=3){
      m.silhouette=true;m.lock-=3;play('gate');toast('Silhouette captured  ·  Hold visual for 5 s');
    }
    const goal=m.silhouette?5:3;
    m.text=m.lock>0?(m.silhouette?'Confirm ID':'Capture silhouette')+'  ·  '+m.lock.toFixed(1)+' / '+goal+' s':
      dist<range*NM?'Keep contact ahead':'Close to '+range+' NM  ·  '+rangeLabel(dist);
    m.code='ID';m.aim=clamp(m.lock/goal);m.ratio=clamp(((m.silhouette?3:0)+m.lock)/8);
    if(m.silhouette&&m.lock>=5)m.done=true;
  }else if(id===4){
    if(!m.chair&&t>=8&&!f.grounded&&!m.warning){
      m.chair=true;
      if(t<18){
        transmit(m,f,'Sato · I’m standing up, Falcon. No squeaky chair this time.');
        play('satoChair');
      }
    }
    const r=f.pos.z-1320;
    const deviation=f.alt-(36.92+.0524*r);
    const course=Math.abs(f.pos.x-2000);
    if(f.settling){
      m.text=f.rebound?'Bounced  ·  Hold steady':'Let the wheels settle';m.ratio=.8;
    }else if(!f.grounded){
      m.text=f.gear<.98?'Lower landing gear':course>24?'Centerline  ·  '+Math.round(course)+' m '+(f.pos.x<2000?'right':'left'):f.agl<14?(f.climb>=-.35?'Ease the nose down':f.climb< -3.4?'Tap pitch up, then release':'Hold steady for touchdown'):Math.abs(f.heading)>.036?'Straighten onto 360°':deviation>26?'High  ·  Lower the nose':deviation<-26?'Low  ·  Raise the nose':'On glide path  ·  145–175 kt';
      m.ratio=.8*clamp(1-r/6580);
      if(r < -2750)f.failure='You flew past the runway.';
    }else{
      const linedUp=f.landingRunway===36&&onPrimary(f.pos.x,f.pos.z);
      m.text=linedUp?'Hold brakes until stopped':'Return to runway 36';
      m.ratio=.8+.2*clamp(1-f.speed/85);
      if(f.speed<2){
        if(linedUp)m.done=true;
        else f.failure='Touch down and stop on runway 36 to complete the approach.';
      }
    }
  }
  if(!id||id===7||id===21||id===24||m.strike||m.impacts?.length||m.fronts?.length)pressure(f,m,play);
  if(m.done||f.failure)return;
  // Leave terrain alerts enabled beyond the uphill end of the clearway.
  const station=alongCrosswind(f.pos.x,f.pos.z);
  const carrierFinal=f.pos.z>carrier.z-1100&&f.pos.z<carrier.z+3300&&Math.abs(f.pos.x-carrier.x)<carrier.halfWidth*2&&
    f.forward.z<-.96&&f.alt>=carrier.y+gearY;
  // Gear down on a stable off-field final. Do not silence alerts for a
  // cliff, water approach, a steep dive, or an obstacle across the path.
  const offField=!id&&f.gear>.95&&f.gearTarget&&f.speed<108&&f.agl<140&&
    f.climb>=-6&&f.climb<=1&&Math.abs(f.bank)<.2&&[0,1.3,2.7].every(t=>{
      const x=f.pos.x+t*f.speed*f.forward.x,z=f.pos.z+t*f.speed*f.forward.z;
      const h=ground(x,z);
      return h>0&&!f.riverWater?.(x,z,h)&&h<f.alt+1.5&&h>f.alt-f.agl-9;
    });
  const landing=offField||carrierFinal||f.pos.z>-1900 && f.pos.z<6000 && Math.abs(f.pos.x-2000)<90 ||
    Math.abs(acrossCrosswind(f.pos.x,f.pos.z))<90&&station> -4000&&station<crosswind.clearLength;
  let warn='';
  if(!f.grounded&&!f.settling){
    const gorge=id===5||id===8||id===18||id===25||id===37||id===0&&f.agl<700&&inPass(f.pos);
    const range=f.speed*3.7;
    const conflict=gorge?passHazard(f,ground):f.pos.y+range*f.forward.y-
      Math.max(0,ground(f.pos.x+range*f.forward.x,f.pos.z+range*f.forward.z))<50;
    if(f.load>.975||f.losses>=5)warn=f.losses>=5?'STRUCTURAL FAILURE':'OVERSPEED  ·  BRAKE';
    else if(f.strain>.61)warn='HIGH G  ·  EASE OFF';
    else if(f.flameout)warn=f.relight?'RELIGHTING':'ENGINE OUT';
    else if(f.engine<.84)warn=f.pressure>11.6&&f.climb<=0?'ENGINE SPOOLING':'THRUST LOW  ·  DESCEND';
    else if(f.stall>.24)warn=f.pull>.32?'STALL  ·  EASE OFF':'STALL  ·  ADD POWER';
    else if(landing && f.agl<160 && !f.gearTarget && f.climb<-.5)warn='GEAR UP';
    else if(conflict && !(landing && (f.gearTarget||f.climb>0)) && f.agl<1800)warn='PULL UP';
    else if(f.ias>270 && f.gearTarget)warn='RETRACT GEAR';
    else if(f.agl<(gorge?11:id===6||id===7?32:120) && !landing)warn='LOW ALTITUDE';
  }
  if(!warn&&m.storyFlight)warn=m.warning;
  m.warning=warn;
  if(warn && t-m.lastAlert>5){
    m.lastAlert=t;
    if(warn==='PULL UP')play('terrain');
    else if(warn==='GEAR UP')play('gearDown');
    else play('alert');
  }
}
