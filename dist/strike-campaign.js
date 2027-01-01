// Three fictional range exercises. The route, navigation cues, sensor and
// debrief share one flight plan. Coordinates are local metres, altitude
// orders are in feet above sea level, and all clocks use simulation time.
import {createQuarry} from './strike-quarry.js';
import * as T from './three.module.js';
import {registerSolids,boxHit} from './solids.js';
import {position,clamp,FT,NM} from './flight.js';
import {ballistic,freeBomb,freeStore,sail} from './drops.js';
import {spendWeapon} from './reload.js';
import {transmit} from './operations.js';
import {blastSite} from './pressure.js';
import {bombMiss} from './impact-surface.js';
import {weaponReleased,weaponResolved} from './ga-combat.js';
import {damageReporter} from './ga-damage.js';

const {min,max,hypot,abs,round}=Math;
const range=(a,b)=>hypot(a.x-b.x,a.z-b.z);
const feet=n=>n.toLocaleString('en-US')+' ft';
const nm=n=>(n/NM).toFixed(1)+' NM';
const order='Fly the amber markers at the requested altitudes. Autopilot takes over at the last marker.';
const slew='Use arrows or the stick to move the sight. Space or Release drops one bomb.';
export const strikeMissions=[
  {name:'Blind Spot',call:'',icon:'target',duration:'3–5 min',
    brief:'Find the island radar and time a free-fall bomb.',
    story:'A coastal radar keeps handing the rescue aircraft’s position to a second network. Knock out the spinning array so the crews can cross the sound unseen.',
    order:'Descend to 4,000 ft. Follow the coast to the island.',
    detail:order+' At 4,000 ft, center the spinning antenna in the video. '+slew+' Wait for QUEUE NOW, press once and keep centered through green. Pressing twice before that overrides timing. The B-125 falls straight off the rack with no steering. Fly to the exit marker after impact.',
    outcome:'The crossing is clear. The last radar contact was a ship transmitting from the outer sound.',
    start:{pos:[7350,1700,22900],hdg:-43,speed:208,throttle:.58}},
  {name:'Cold Wake',call:'',icon:'target',duration:'3–5 min',
    brief:'Track a moving jammer with a laser-guided bomb.',
    story:'A reserve jammer is transmitting false distress calls from an unmanned ship. Fly under its sweep, climb above the fog and keep the laser on its bridge as it moves.',
    order:'Descend to 1,000 ft. Stay below 1,800 ft between the first two markers.',
    detail:'Stay low between the first two markers, then climb through 6,000 to 12,000 ft. Autopilot flies the attack. '+slew+' Center the bridge, release the T-47 on green and follow the ship with the sight until impact. Exit north.',
    outcome:'The false distress calls have stopped. A final coded burst points to a relay under the ice.',
    start:{pos:[2350,900,19100],hdg:-27,speed:192,throttle:.52}},
  {name:'Deep Freeze',call:'',icon:'target',duration:'4–6 min',
    brief:'Pierce the mountain relay’s armored roof from 28,000 ft.',
    story:'The signal is coming from beneath a snowfield. The relay has a buried backup power supply. A surface blast will leave it transmitting, so put a delayed-action B-910 through its central hatch.',
    order:'Cross the first ridge at 12,000 ft. Save power for the climb.',
    detail:order+' Climb to 28,000 ft. '+slew+' Center the striped hatch and release on green. For extra credit, film the hatch for six of the final ten seconds before impact. Exit at 22,000 ft.',
    outcome:'The relay has gone quiet. North Coast can guide every rescue flight home.',
    start:{pos:[-18200,4000,14700],hdg:45,speed:256,throttle:.77}}
];
// [east, south, altitude in feet]. The last gate starts
// the stabilized run, leaving time to find the target before the release cue.
const routes=[
  {gates:[[1100,16300,4000],[-5140,10700,2000],[-11000,9500,4000]],exit:[-28000,8950,5500],
    base:[-20500,25,12075],height:23,label:'Radar',detail:'Antenna',kind:'radar',weapon:'B-125',store:'bombLite',
    speed:182,radius:63,tolerance:15,hold:1.1,offset:[-50,-120],limit:420},
  {gates:[[-1200,12200,1000],[-5400,11500,1500],[-10400,10800,6000],[-14500,6550,12000]],exit:[-18800,-12200,7000],
    base:[-20600,0,-5600],height:22,label:'Ship',detail:'Bridge',kind:'ship',weapon:'T-47',store:'bomb',
    speed:215,radius:22,tolerance:20,hold:1.7,offset:[133,-37],limit:475},
  {gates:[[-11000,7400,12000],[-3250,4300,16500],[2500,3600,21500],[4700,-5200,28000]],exit:[14500,-26600,22000],
    base:[12750,2366,-19475],height:18,label:'Relay',detail:'Hatch',kind:'station',weapon:'B-910',store:'bombXL',
    speed:254,radius:17,tolerance:10,hold:2.35,offset:[-105,-123],limit:540}
];
const waypoint=([x,z,ft])=>position(x,ft/FT,z);
export function prepareStrike(m){
  const p=routes[m.id-9];
  if(!p)return m;
  const pos=position(...p.base),target=pos.clone().setY(pos.y+p.height);
  const ship=p.kind==='ship';
  const site={pos,aim:target,disabled:false,hitTime:-90,hdg:ship?1.08:0,speed:ship?5:0};
  if(ship){
    // The bridge is forward of the deck midpoint on the signals ship.
    site.bridge=position(23*Math.sin(site.hdg),p.height,-23*Math.cos(site.hdg));
    target.addVectors(site.pos,site.bridge);
    m.ships=[site];
  }
  if(p.kind==='radar')m.tower=site;
  m.path=[...p.gates.map(waypoint),target,waypoint(p.exit)];
  m.target=m.path[0];
  m.strike={plan:p,site,target,targetLabel:p.label,weapon:p.weapon,altitude:m.path[p.gates.length-1].y,
    speed:p.speed,radius:p.radius,tolerance:p.tolerance,optics:false,pilotView:false,
    hits:0,passes:0,misses:0,precision:0,guidance:1,evidence:0,releaseIn:0,impactIn:0,impact:position(),
    horizon:()=>target.y};
  return m;
}

function openSensor(f,m,play){
  const s=m.strike,p=s.plan;
  s.optics=true;s.pilotView=false;s.passes++;s.guidance=1;s.impactIn=0;
  s.queued=s.canQueue=s.override=false;
  s.refining=false;s.targetLabel=p.label;s.tolerance=38;s.evidence=0;
  s.runIn=s.target.clone().sub(f.pos).setY(0).normalize();
  // An initial turn can project a falling store *behind* the intended
  // course. Estimate time from the level run until the pilot hands over.
  s.started=f.time;
  const entry={pos:f.pos.clone().setY(s.altitude),rot:new T.Quaternion().setFromUnitVectors(bore,s.runIn),
    forward:s.runIn,speed:s.speed,loadout:m.loadout};
  s.nominalRange=ballistic(entry,s.horizon).range;
  const [x,z]=p.offset;
  s.aim=s.target.clone().add(position(x,0,z).multiplyScalar(s.passes%2?1:-1));
  m.phase=1;m.index=p.gates.length;m.target=s.target;m.sensor=s.aim;
  m.aim=0;m.ready=false;m.button='Release';m.radar=false;m.exposure=0;
  s.offset=range(s.target,s.aim);
  sight(f,m,0,false,play);
  play('gate');transmit(m,f,'Autopilot on. Move the sight with arrows or stick. Release on green.',5.5);
}

function flyRoute(f,m,dt,play,toast){
  const s=m.strike,p=s.plan,exit=m.phase===3,again=m.phase===4;
  const i=m.index,last=i===p.gates.length-1;
  const ft=(exit?p.exit:again?p.gates.at(-1):p.gates[i])[2],error=f.alt*FT-ft;
  const tolerance=exit?1300:ft<2500?440:ft<10000?720:1050;
  const d=range(m.target,f.pos),level=abs(error)<=tolerance;
  const command=level?'Hold':error<0?'Climb to':'Descend to';
  const stage=exit?'Exit':again?last?'Approach':'Circle back':(i+1)+'/'+p.gates.length;
  m.text=stage+'  ·  '+command+' '+feet(ft)+'  ·  '+nm(d);
  m.code=exit?'EXIT':again?'RETRY':'NAV';
  m.ratio=exit?.9+.09*clamp(1-d/8200):.42*i/p.gates.length;
  m.radar=m.id===10&&i===1;
  if(m.radar){
    const high=f.alt*FT>1800;
    m.exposure=clamp(m.exposure+dt*(high?.14:-.25));
    if(high)m.text='Radar  ·  Descend below 1,800 ft';
    if(m.exposure>=1)f.failure='The jammer saw you. Stay below 1,800 ft until the second marker.';
  }
  const inside=d<(exit?1250:last?1050:880);
  const left=Math.ceil(p.limit-f.time);
  if(!exit&&left<=90)m.text+='  ·  '+left+' s';
  if(!inside||!level||f.grounded||f.failure||m.radar&&f.alt*FT>1800)return;
  if(exit){
    m.ratio=1;m.done=true;m.text='Clear of the target area';play('gate');return;
  }
  if(last){
    const dx=s.target.x-f.pos.x,dz=s.target.z-f.pos.z;
    if(dx*f.forward.x+dz*f.forward.z<hypot(dx,dz)*.48){
      m.text='Turn toward the white marker';return;
    }
    openSensor(f,m,play);return;
  }
  if(again){
    m.target=m.path[++m.index];
    play('gate');transmit(m,f,'Turn onto the approach. Hold '+feet(ft)+' through the marker.');
    return;
  }
  m.index++;m.target=m.path[m.index];m.exposure=0;
  play('gate');
  const next=p.gates[m.index][2];
  const cue=(next>ft?'Climb to ':'Descend to ')+feet(next);
  if(m.id===10&&m.index===1)transmit(m,f,'Stay below 1,800 ft until you clear the second marker.');
  else if(next-ft>=4200)transmit(m,f,'Use afterburner. '+cue+'.');
  toast(cue,2);
}

function returnControl(f,m,play,reason){
  const s=m.strike;
  s.optics=false;s.pilotView=false;m.sensor=null;m.button='';m.aim=0;m.ready=false;
  if(s.hits){
    m.phase=3;m.index=m.path.length-1;
    transmit(m,f,'Target down. You have control. Fly to the exit at '+feet(s.plan.exit[2])+'.',5);
  }else if((m.loadout?.bombs??2-m.shots)<=0){
    f.failure=reason+' Both bombs spent. Keep the sight centered and release on green.';
    return;
  }else{
    // Give the pilot a flyable teardrop rather than making them reverse
    // course inside the approach gate. The setup marker sits upstream and
    // off-axis, with room for the turn back toward the white preview.
    m.phase=4;m.index=s.plan.gates.length-2;
    const r=s.runIn,p=m.path[m.index+1];
    if(m.id===9){
      // Stay clear of the ridge on the shorter return. Leave about
      // 24 seconds on final for the turn, zoom and a fresh lock.
      m.path[m.index]=position(-12500,p.y,10000);
      m.path[m.index+1]=position(-14500,p.y,12075);
    }else{
      m.path[m.index]=p.clone().addScaledVector(r,-3500).addScaledVector(position(-r.z,0,r.x),3000);
    }
    transmit(m,f,reason+' You have control. Follow both markers for another pass.',6);
  }
  m.target=m.path[m.index];play('gate');
}

function release(f,m,play){
  const s=m.strike,side=(m.loadout?.bombs??2-m.shots)===1?-1:1;
  const b=freeStore(f,side,s.plan.store);
  b.serial=++m.shots;b.time=s.prediction.time;b.nominal=s.impact.clone();
  b.correction=position();b.desired=position();b.lost=0;b.tracked=0;
  if(m.id===11)b.desired.subVectors(s.aim,b.nominal).setY(0).clampLength(0,162);
  b.previous=b.pos.clone();b.tangent=position();
  if(m.loadout)spendWeapon(m.loadout,'bombs',f.time);
  weaponReleased(m,b,m.id===9);
  m.bomb=b;m.button='';m.phase=2;m.ready=false;s.impactIn=b.time;
  play('storeRelease');
  transmit(m,f,m.id===10?'Bomb away. Keep painting the bridge as it moves.':
    m.id===11?'B-910 away. Film the hatch in the final ten seconds for extra credit.':'Bomb away. The sight cannot steer it.');
}

// Preview the same unpowered arc and pylon as free flight. Evaluate the
// uncorrected footprint at the target's height, even when over a cliff.
function sight(f,m,dt,action,play,toast){
  const s=m.strike,p=s.plan;
  s.prediction=ballistic(f,s.horizon,s.prediction);
  s.impact.copy(s.prediction.point);
  const dx=s.target.x-s.impact.x,dz=s.target.z-s.impact.z;
  const live=(dx*f.forward.x+dz*f.forward.z)/max(f.speed,1);
  const estimate=(range(f.pos,s.target)-s.nominalRange)/s.speed;
  const settle=clamp((f.time-s.started-8)/8);
  s.releaseIn=estimate+(live-estimate)*settle;
  const window=s.window=m.id===9?s.radius/f.speed:m.id===10?1.45:.64;
  // First identify the installation. Once the optics zoom in, acquire
  // its smaller feature separately. Recalculate only once per approach.
  if(!s.refining&&s.releaseIn<=15){
    s.refining=true;s.tolerance=p.tolerance;s.targetLabel=p.detail;
    m.aim=0;
    transmit(m,f,'Zoom in. Center the '+p.detail.toLowerCase()+' and hold for green.');
  }
  const within=m.id===9?hypot(dx,dz)<=s.radius:abs(live)<=window&&abs(s.releaseIn)<=window;
  const marked=s.offset<=s.tolerance&&!s.pilotView;
  m.aim=clamp(m.aim+dt*(marked?1/p.hold:-1.3));
  const ready=m.ready;
  m.ready=within&&marked&&m.aim>=1;
  m.code=m.ready?'DROP':m.aim>=1?'HOLD':'FIND';
  m.text=s.pilotView?'Return to sensor to release':!marked?'Center the '+s.targetLabel.toLowerCase():
    m.aim<1?'Hold sight steady':m.ready?'Release now':
    s.releaseIn>window?'Release in '+(s.releaseIn-window).toFixed(1)+' s':'Release window closed';
  m.ratio=.43+.12*m.aim+.05*clamp(1-s.releaseIn/30);
  if(m.ready&&!ready)play('locked');
  // The first lesson accepts an early command only while tracking.
  // Wait for a physical solution near midpoint, never steer the B-125.
  s.canQueue=m.id===9&&marked&&m.aim>=1&&s.releaseIn>window&&s.releaseIn<=window+1.75;
  if(!marked||m.aim<1||s.releaseIn< -window)s.queued=false;
  if(action&&s.canQueue)s.queued=true;
  // A single premature tap must not spend a store. A second, explicit
  // press can override timing only before the queue or green opens.
  const early=marked&&m.aim>=1&&!s.queued&&!s.canQueue&&!m.ready&&s.releaseIn>window&&s.releaseIn<=3;
  if(!early)s.override=false;
  if(action&&early&&!s.override){
    s.override=true;
    action=false;
  }
  m.button=s.override?'Override':'Release';
  if(s.queued){
    m.text='Release queued  ·  Keep centered';
    // Reward holding the queue through the centre of the green window.
    // Use the closest simulation tick instead of a fixed early offset.
    if(m.ready&&s.releaseIn<=dt*.5){
      s.queued=false;
      release(f,m,play);
    }
  }else if(action){
    if(!marked||m.aim<1)toast('Hold the sight on the '+s.targetLabel.toLowerCase());
    else if(m.ready||s.override)release(f,m,play);
    else toast(s.releaseIn>window?'Too early  ·  Wait for green':'Window closed  ·  Bomb retained');
  }
  if(!m.bomb&&s.releaseIn< -2)returnControl(f,m,play,'Window missed.');
}

const bore=position(0,0,-1),seaLevel=()=>0;
function impact(f,m,b,play,ground){
  const s=m.strike,miss=range(b.pos,s.target);
  const hit=miss<=s.radius&&!b.blind;
  b.result=hit?'hit':'miss';
  if(!hit)bombMiss(m,b,f.time,ground);
  weaponResolved(m,b,hit,hit?s.plan.kind:m.burstWater?'water':'terrain');
  m.bomb=null;m.aim=0;m.ready=false;s.review=0;
  s.aim.copy(b.pos);s.impact.copy(b.pos);
  if(hit){
    s.site.disabled=true;s.site.hitTime=f.time;
    s.hits++;s.precision=clamp(1-miss/s.radius);
    m.blast=b.pos.clone();m.groundBlast=true;m.blastAge=0;m.bombMiss=false;
    m.code='HIT';m.ratio=.9;
    // The review lasts four seconds. Show the measured skill while the
    // sight is still on the impact so a replay has a concrete target.
    const precision=Math.floor(s.precision*100)+'% precision';
    m.text=m.id===9?'Pass '+s.passes+' · '+precision:
      m.id===10?Math.floor(s.guidance*100)+'% guided · Goal 95%':
      precision+' · '+(s.evidence>=1?'Film saved':(Math.floor(s.evidence*60)/10).toFixed(1)+'/6 s filmed');
    damageReporter(m)?.(s.plan.kind);
  }else{
    s.misses++;
    m.code='MISS';m.text=b.blind?'Laser contact lost':'Missed by '+round(miss)+' m';
  }
  blastSite(b.pos,hit?43:35,f.time,b.store,m,!hit&&m.burstWater);
  play(hit?'gate':'alert');
}

// Limited corrections bend the falling store toward the selected ground
// point. Neither a lock nor a green release can teleport a bomb onto a site.
function descent(f,m,dt,play,ground){
  const s=m.strike,b=m.bomb,laser=m.id===10;
  if(b.fuse!=null){
    b.fuse-=dt;
    if(b.fuse<=0)impact(f,m,b,play,ground);
    return;
  }
  b.previous.copy(b.pos);
  const priorImpactIn=s.impactIn;
  freeBomb(f,b,dt,seaLevel);
  s.impactIn=max(0,b.time-b.age);
  const fraction=clamp(b.age/b.time);
  if(m.id!==9){
    if(laser){
      const painted=s.offset<=s.tolerance&&!s.pilotView;
      b.lost=clamp(b.lost+dt*(painted?-1.65:1),0,2.5);
      if(b.lost>=2.5)b.blind=true;
      if(painted&&!b.blind)b.tracked+=dt;
      if(b.age>0)s.guidance=clamp(b.tracked/b.age);
      m.aim=b.blind?0:1-b.lost/2.5;
    }
    if(laser&&!b.blind&&b.lost<=.1){
      b.desired.subVectors(s.aim,b.nominal).setY(0).clampLength(0,445);
    }
    b.correction.lerp(b.desired,1-Math.exp(-5*dt));
    b.pos.addScaledVector(b.correction,fraction*fraction*(3-2*fraction));
    b.rot.setFromUnitVectors(bore,b.tangent.subVectors(b.pos,b.previous).normalize());
    s.impact.copy(b.nominal).add(b.correction);
  }
  m.code=b.blind?'LOST':laser?'LASER':'AWAY';
  m.text=(b.blind?'Laser lost':laser?b.lost>.25?'Recenter the bridge':'Track the bridge':'Impact')+'  ·  '+s.impactIn.toFixed(1)+' s';
  if(laser&&s.pilotView&&!b.blind)m.text='Return to sensor · '+(2.5-b.lost).toFixed(1)+' s';
  if(m.id===11&&s.impactIn<=10){
    // Verification is optional. Losing the picture after release cannot
    // change the recorded designation or redirect the penetrator.
    const before=s.evidence;
    if(!s.pilotView&&s.offset<=s.tolerance){
      const credit=before+(min(10,priorImpactIn)-s.impactIn)/6;
      s.evidence=credit>=1-1e-10?1:credit;
    }
    m.text=s.evidence===1?'Evidence recorded':s.pilotView?'Return to sensor to film':
      'Film the hatch  ·  '+(Math.floor(60*s.evidence)/10).toFixed(1)+' / 6 s';
    if(before<1&&s.evidence===1)play('gate');
  }
  m.ratio=.6+.29*fraction;
  const floor=max(0,ground(b.pos.x,b.pos.z));
  // A miss clears the roof and keeps falling to the local ground.
  // Interpolate contact at roof height even on a long display frame.
  if(b.previous.y>s.target.y&&b.pos.y<=s.target.y){
    const u=(b.previous.y-s.target.y)/(b.previous.y-b.pos.y);
    const point=b.tangent.lerpVectors(b.previous,b.pos,u);
    if(range(point,s.target)<=s.radius)b.pos.copy(point);
  }
  if(b.pos.y<=floor||b.result||b.pos.y<=s.target.y+.0001&&range(b.pos,s.target)<=s.radius){
    if(b.pos.y<=floor)b.pos.y=floor;
    if(m.id===11&&range(b.pos,s.target)<=s.radius){
      b.fuse=.95;b.pos.y-=8;
      m.code='FUSE';m.text='Penetration  ·  Delayed fuse';
    }else impact(f,m,b,play,ground);
  }
}

export function tickStrike(f,m,dt,play,toast,ground){
  const s=m.strike,action=m.action;
  m.action=false;
  if(!s||f.failure||m.done)return;
  m.blastAge+=dt;
  if(m.bombMiss)m.burstAge+=dt;
  if(m.id===10){
    sail(s.site,dt,f.time);
    s.target.addVectors(s.site.pos,s.site.bridge);
  }
  if(f.time>=s.plan.limit&&!s.hits&&!m.bomb){
    f.failure='The signal moved to another relay. Follow the markers and make the first pass count.';return;
  }
  if(!s.optics){flyRoute(f,m,dt,play,toast);return}
  if(s.review!=null){
    s.review+=dt;
    if(s.review>4){
      s.review=null;
      returnControl(f,m,play,s.misses&&m.text==='Laser contact lost'?'Laser lost.':'Missed.');
    }
    return;
  }
  s.offset=range(s.target,s.aim);
  // Keep the sight on the selected feature's plane. A terrain-following
  // cursor can appear centered behind the elevated antenna at low angles.
  s.aim.y=s.target.y;
  m.sensor=s.aim;
  if(m.bomb)descent(f,m,dt,play,ground);
  else sight(f,m,dt,action,play,toast);
}

// A single instanced concrete emplacement on the surveyed shelf. The roof
// target has a distinct ring and radial stripes visible in monochrome.
// Build only when this mission (or its replay) needs the target.
function relay(){
  const group=new T.Group(),[x,y,z]=routes[2].base;
  group.position.set(x,y,z);group.name='Deep Freeze relay';
  const concrete=0x7d8281,slate=0x424a4f,black=0x1b252a,
    steel=0xbac1bf,white=0xe7e6d9,amber=0xffbc29;
  const parts=[];
  let cooler=0;
  function box(x,y,z,w,h,d,color,turn=0){
    parts.push({x,y,z,w,h,d,color,turn,cooler});
  }
  // At long range the mountain uses a coarser, filtered height field.
  // Sink the concrete footing deep enough to meet even that lower mesh.
  box(0,-51,0,65,124,49,slate);
  box(0,12,0,61,4,46,concrete);
  box(0,14.3,0,59,.6,44,black);
  box(0,15,0,60,1,45,steel);
  for(const side of [-1,1]){
    box(0,16,21*side,58,1.8,1.2,concrete);
    box(29*side,16,0,1.3,1.8,42,concrete);
    box(32.3*side,-50,0,1,128,40,concrete);
    for(let n=-2;n<=2;n++){
      box(32.9*side,3,n*7.65,.3,11.6,6.9,slate);
      box(33.1*side,8.45,n*7.65,.6,.4,6.85,steel);
      for(let i=0;i<3;i++)box(33.1*side,4.6+i,n*7.65,.5,.51,5.85,black);
      // Intake jambs, sill and blade supports over the recessed dark slots.
      const z=n*7.65;
      for(const end of [-1,1]){
        box(33.2*side,5.6,z+end*3.03,.4,3.7,.22,steel);
        box(33.43*side,5.6,z+end*1.4,.16,3.1,.14,concrete);
        box(33.23*side,5.6+end*1.63,z,.52,.22,6.25,steel);
      }
      for(let row=0;row<3;row++)box(33.32*side,4.88+row,z,.46,.15,5.9,steel);
    }
    // Segmented apron, service doors and conduits on the end walls.
    box(0,9.4,24.9*side,57,.7,.95,black);
    box(0,8.6,25.1*side,57,.25,.45,steel);
    for(let n=-3;n<=3;n++){
      box(n*9,-50,side*25,2.6,127,2.4,concrete);
      if(n<3){
        const x=n*9+4.5;
        box(x,2.6,24.7*side,5.4,9.4,.55,black);
        box(x,2.3,25.1*side,4.8,8.2,.42,concrete);
        box(x,2.3,25.4*side,.16,8.2,.17,slate);
        box(x,7.1,25.35*side,2.5,.43,.85,amber);
        // Paired blast doors with hinge straps, locking bars and kick plates.
        for(const leaf of [-1,1]){
          const cx=x+leaf*1.22;
          box(cx,.4,25.35*side,2.22,1.4,.13,slate);
          box(cx,4.9,25.35*side,1.76,.78,.15,slate);
          box(cx,4.9,25.45*side,1.46,.49,.09,black);
          box(x+leaf*.43,2.5,25.45*side,.13,6.7,.21,steel);
          for(const h of [.6,4.1]){
            box(x+leaf*2,h,25.39*side,.84,.26,.21,steel);
            box(x+leaf*2.37,h,25.51*side,.23,.68,.24,slate);
            box(x+leaf*.43,h,25.56*side,.44,.26,.18,slate);
          }
        }
      }
      cooler=side*(4+n);
      box(side*23,15.8,n*5,7,.65,4,slate);
      for(let i=0;i<4;i++)box(side*23,16.24,n*5-1.5+i,6.8,.4,.3,steel);
      for(const edge of [-1,1]){
        box(side*23+edge*3.4,16.23,n*5,.26,.51,4,concrete);
        box(side*23,16.23,n*5+edge*1.9,6.6,.51,.22,concrete);
        box(side*23+edge*1.5,16.47,n*5,.16,.14,3.92,slate);
        box(side*27.3,15.75,n*5+edge*1.2,1.7,.42,.39,steel);
      }
      cooler=0;
    }
    for(const t of [-1,1]){
      box(28*side,17.5,20*t,.35,4,.35,white);
      box(28*side,19.65,20*t,.84,.45,.84,amber);
    }
  }
  box(0,15.95,0,36,.9,36,slate);
  box(0,16.72,0,29,.66,29,black);
  // Continuous bearing surface beneath the segmented lid and warning ring.
  for(let i=0;i<40;i++){
    const a=i*Math.PI/20;
    box(15.5*Math.sin(a),16.67,15.5*Math.cos(a),2.53,.65,3.5,black,a);
  }
  box(0,17.09,0,20,.18,20,black);
  const hatch=parts.length;
  for(let i=0;i<40;i++){
    const a=i*Math.PI/20,sin=Math.sin(a),cos=Math.cos(a);
    box(15.5*sin,17.25,15.5*cos,2.1,.55,2.8,i%2?white:amber,a);
    box(11.6*sin,17.3,11.6*cos,1.83,.55,.45,steel,a);
    box(13.33*sin,17.17,13.33*cos,.34,.34,2.95,concrete,a);
    box(15.5*sin,17.56,15.5*cos,.47,.12,.47,slate,a);
  }
  for(let i=-4;i<=4;i++){
    const half=Math.sqrt(92-4*i*i);
    for(const side of [-1,1]){
      box(side*half/2,17.5,i*2,half,.66,1.84,i%2?steel:concrete);
      box(side*(half-.6),17.85,i*2,.62,.13,1.26,slate);
      for(const end of [-1,1])box(side*(half-.6),17.94,i*2+end*.38,.23,.1,.23,steel);
    }
  }
  box(0,17.91,0,1,.18,15,black);
  box(0,17.91,0,15,.18,1,black);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    const sin=Math.sin(a),cos=Math.cos(a);
    box(10.6*sin,17.28,10.6*cos,1.28,.49,1.4,concrete,a);
    box(10.6*sin,17.68,10.6*cos,.73,.41,.73,white,a);
    box(10.6*sin,17.91,10.6*cos,.32,.14,.32,slate,a);
  }
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.84}),parts.length);
  const o=new T.Object3D(),tint=new T.Color(),tangent=new T.Vector3();
  const unit=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));
  const bounds=parts.map(()=>new T.Box3());
  group.userData.bounds=bounds;
  function build(damaged){
    for(const [i,a] of parts.entries()){
      o.position.set(a.x,a.y,a.z);o.scale.set(a.w,a.h,a.d);
      o.rotation.set(0,a.turn,0);
      let color=a.color;
      if(damaged&&a.cooler){
        // Buckle the inner edge of each cooling cassette about its outer mount.
        const tilt=.08+.17*Math.cos(a.cooler)**2;
        const dx=a.x-Math.sign(a.cooler)*26.5,dy=a.y-15.5;
        o.rotation.z=Math.sign(a.cooler)*tilt;
        const c=Math.cos(tilt),s=Math.sin(o.rotation.z);
        o.position.x+=dx*(c-1)-dy*s;
        o.position.y+=dx*s+dy*(c-1);
        color=slate;
      }else if(damaged&&i>=hatch){
        // The hatch caves inward. Only the outer broken rim is left.
        const r=hypot(a.x,a.z);
        const sector=round(a.turn*20/Math.PI);
        o.position.y-=max(0,15-r)*1.9+.28+.47*Math.sin(43*sector);
        if(r>15){
          // Rotate both the plate and its fastener around the plate centre.
          o.rotation.set(.51*Math.sin(15*sector),a.turn,.39*Math.cos(4*sector),'YXZ');
          const offset=a.y-17.25;
          o.position.y-=offset;
          o.position.add(tangent.set(0,offset,0).applyQuaternion(o.quaternion));
        }
        color=r<14?black:sector%3?slate:a.color;
      }
      o.updateMatrix();mesh.setMatrixAt(i,o.matrix);mesh.setColorAt(i,tint.setHex(color));
      bounds[i].copy(unit).applyMatrix4(o.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
  }
  build(false);
  group.userData.hatch=build;
  group.add(mesh);
  return group;
}
let detachRelay;
export function createStrikeSite(landscape){
  const quarry=createQuarry(landscape);
  let building;
  detachRelay?.();
  detachRelay=registerSolids('relay station',(a,b,r)=>{
    if(!building?.visible)return Infinity;
    const {x,y,z}=building.position;
    if(boxHit(a,b,r,x-34,y-115,z-27,x+34,y+21,z+27)>1)return Infinity;
    let first=Infinity;
    for(const {min:l,max:h} of building.userData.bounds){
      first=min(first,boxHit(a,b,r,x+l.x,y+l.y,z+l.z,x+h.x,y+h.y,z+h.z));
    }
    return first;
  });
  return m=>{
    quarry(m);
    if(m.id!==11){if(building)building.visible=false;return}
    if(!building){building=relay();landscape.add(building)}
    building.visible=true;
    const age=m.blast?m.blastAge:0;
    const collapse=clamp(age/1.8);
    const breached=collapse>0;
    if(!!building.userData.breached!==breached){
      building.userData.hatch(breached);building.userData.breached=breached;
    }
    building.position.y=routes[2].base[1]-12*collapse;
    building.children[0].material.color.setScalar(1-.82*collapse);
  };
}
