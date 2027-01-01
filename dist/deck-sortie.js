import {airport,carrier,gearY,serviceAt} from './airfields.js';
import {clamp,NM,FT} from './flight.js';
import {launch,flyMissile,transmit,aimAt,visible} from './operations.js';
import {weaponCode} from './payload.js';
import {endStop,serviceRecovery} from './service.js';
import {actor,facing,nm,clock,burst} from './story-tools.js';

const deck=[carrier.x,carrier.y+gearY,carrier.z+carrier.touchdown];
const final=[carrier.x,deck[1]+(3100-carrier.touchdown)*.0524,carrier.z+3100];
const runway=[airport.x,airport.y+gearY,1320];
const spec={
  name:'The Empty Deck',call:'',icon:'flight',duration:'6–13 min',weather:2,mode:'Carrier escort',
  brief:'Draw the patrol off Kite and bring both jets home.',
  story:'A voice ordered the deck crew off the carrier. The lights are out and Kite is down to her last few minutes of holding fuel.',
  order:'Kite · Contact west. Take him away from me, Falcon.',
  detail:'Fire on green inside 2 NM or pass within 1 NM and draw the patrol 3 NM clear for 7 seconds. For a faster return, fly within 1.5 NM of Kite for 3 seconds, tap Lead and stay close. Approach from the south at 145–165 kt with gear down. Miss a wire? Add power and circle. If the lane closes, stay airborne within 4 NM of Kite until she touches down at North Coast.',
  outcome:'Kite plays the order to evacuate. The voice is hers, lifted from this morning’s briefing.',
  facts:[['Wingmate','Kite'],['Approach','360°'],['Speed','145–165 kt']],
  lesson:'Hold the contact ahead. Press Space or tap Fire on green, or fly past to draw pursuit.',
  steps:['Protect Kite','Cover her landing','Stop for service'],
  start:{pos:[carrier.x,760,39900],hdg:270,speed:215,throttle:.6},
  route:[[-11000,760,39900],[carrier.x,330,39900],final,deck]
};

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const tau=2*Math.PI,orbitRadius=1200,orbitSpeed=115;
const rejoinTime=60;
const orbitPeriod=tau*orbitRadius/orbitSpeed;
function patrol(m,s){
  const i=s.cleared;
  const start=[m.path[0],[-5900,770,19900],[11800,820,30300],[-13900,690,26400]][i];
  s.foe=actor(s,'fighter','Patrol '+(i+1),start,true);
  s.chase=false;s.pull=0;s.lock=0;
  m.target=s.foe.pos;
}
function prepare(m,s){
  Object.assign(s,{kite:actor(s,'fighter','Kite',m.path[1]),orbit:0,cleared:0,total:1+m.difficulty,
    fuel:5*orbitPeriod+1,bolters:0,divert:false,trapped:false,landed:false,
    formation:0,leading:false,saved:0,decoys:0});
  patrol(m,s);
}
function flyTo(j,p,speed,dt){
  const a=j.pos,d=distance(a,p);
  j.hdg=Math.atan2(p.x-a.x,a.z-p.z);
  j.pitch=Math.atan2(p.y-a.y,d);
  a.lerp(p,Math.min(1,speed*dt/Math.max(1,d)));
}
function intercept(f,m,dt,play,toast,ground,s){
  const j=s.foe,guard=s.cleared?m.path[3]:s.kite.pos;
  const near=f.pos.distanceTo(j.pos);
  if(!s.chase&&near<NM&&!f.grounded){
    s.chase=true;
    transmit(m,f,'Kite · He’s chasing you. Pull him three miles clear.');
  }
  // Committing to the decoy takes the fighter off its attack run. Keep
  // moving away for a full break, even on a fast head-on crossing.
  const speed=141+m.difficulty*12;
  if(s.chase){
    flyTo(j,f.pos,Math.min(speed+40,Math.max(0,(near-490)*.45)),dt);
    const away=distance(f.pos,guard);
    s.pull=!f.grounded&&!f.settling&&away>=3*NM&&away>distance(j.pos,guard)?s.pull+dt:0;
    m.text=f.grounded||f.settling?'Get airborne to draw pursuit':away>=3*NM?'Pass the patrol · Fly away from '+(s.cleared?'deck':'Kite'):
      'Draw patrol clear · '+nm(away)+' / 3 NM';
    if(s.pull>0)m.text='Keep pulling away · '+Math.ceil(7-s.pull)+' s';
  }else{
    flyTo(j,guard,speed,dt);
    m.text=m.loadout?.missiles?'Intercept · '+nm(near)+' · Fire or pass within 1 NM':'Out of missiles · Pass within 1 NM';
  }
  s.label='Patrol '+(s.cleared+1)+'/'+s.total;
  s.status='Kite fuel '+clock(s.fuel);
  m.ratio=.55*(s.cleared+clamp(s.pull/7))/s.total;
  let hit=false;
  if(m.rockets.length){
    m.text='Missile away · '+nm(near);
    const result=flyMissile(f,m,dt,ground);
    if(!result)return;
    m.rockets.shift();hit=result==='hit';
    if(!hit)toast('Miss · Close to 1 NM to draw pursuit');
  }else if(m.loadout?.missiles&&!f.grounded){
    const tracking=near<2*NM&&facing(f,j.pos)>.97&&visible(f.pos,j.pos,ground);
    m.aim=s.lock;
    aimAt(f,m,dt,tracking,1+.2*m.difficulty,play,2);
    s.lock=m.aim;m.button='Fire';
    if(tracking)m.text=(m.ready?'Fire ':'Tracking ')+weaponCode(m.loadout,true)+' · '+nm(near);
    if(m.ready&&m.action){launch(f,m,true,play);s.lock=0;return}
  }
  const breach=!s.chase&&distance(j.pos,guard)<580;
  if(!hit&&!breach&&s.pull<7)return;
  if(!hit&&breach&&!s.cleared){
    f.failure='Kite was hit. Pass within 1 NM of the first patrol to draw it off her wing.';
    return;
  }
  s.divert=breach&&!hit;
  if(!hit&&!s.divert){
    s.decoys++;
    toast('Patrol drawn clear · Decoy passes '+s.decoys+'/'+s.total,2.5);
  }
  if(hit||s.divert)burst(m,f,hit?j.pos:guard);
  j.hidden=true;s.foe=null;s.cleared++;play('gate');
  m.ready=false;m.button='';m.aim=0;
  if(!s.divert&&s.cleared<s.total){
    patrol(m,s);
    transmit(m,f,'Deck · Another jet inbound. Turn back and cut him off.',5);
    return;
  }
  if(s.divert){
    s.rejoin=rejoinTime;
    m.path[2].set(airport.x,380,7900);m.path[3].set(...runway);
  }
  m.index=1;m.target=s.kite.pos;
  transmit(m,f,s.divert?'Deck · Wires severed. Take Kite to North Coast, runway three six.':
    'Kite · I need your eyes in this rain. Come within four miles.',6);
}

// Close cover speeds up the actual flight, never the fuel or rejoin clocks.
// Breaking formation pauses the benefit. The last stretch stays at landing speed.
function lead(f,m,s,dt,play){
  const close=!f.grounded&&!f.settling&&f.pos.distanceTo(s.kite.pos)<=1.5*NM;
  if(!s.leading){
    s.formation=close?s.formation+dt:0;
    if(s.formation>=3-1e-8)s.formation=3;
    m.button='Lead';m.aim=s.formation/3;
    m.ready=m.aim>=1;
    if(m.ready&&m.action){
      s.leading=true;
      m.ready=false;m.button='';m.aim=0;
      play('select');
    }
  }
  return close&&s.leading;
}
function leadCue(m,s,fast){
  if(fast)return 'Lead · '+Math.floor(s.saved)+' s saved';
  if(s.leading)return 'Resume lead at 1.5 NM';
  if(m.ready)return 'Tap Lead for speed';
  return s.formation?'Lead in '+Math.ceil(3-s.formation)+' s':'Lead within 1.5 NM';
}
function escort(f,m,s,d,dt,fast){
  const range=f.pos.distanceTo(s.kite.pos);
  const close=!f.grounded&&!f.settling&&range<=4*NM;
  // Brief excursions are recoverable. Dipping back across the boundary
  // for a frame cannot buy another minute away from the formation.
  s.rejoin=clamp(s.rejoin+(close?dt*.5:-dt),0,rejoinTime);
  s.label=close?'Kite':'Rejoin Kite';
  if(close){
    s.status='Kite '+(d>8000?fast?'433 kt':'346 kt':'163 kt')+' · Stay within 4 NM';
    m.text=(d>8000?leadCue(m,s,fast):'Cover Kite')+' · '+nm(d)+' to touchdown';
  }else{
    const left=Math.min(s.rejoin,d/84);
    s.status='Rejoin Kite · '+clock(left);
    m.text=(f.grounded||f.settling?'Get airborne':'Close to 4 NM')+' · '+nm(range);
    if(s.rejoin<=0||s.roll!=null)
      f.failure='Kite lost cover. Stay airborne within 4 NM of her until touchdown.';
  }
}

function cover(f,m,dt,play,s){
  const k=s.kite;
  if(!s.inbound){
    s.fuel-=dt;
    if(s.fuel<=0){f.failure='Kite ran out of holding fuel. Clear the patrol and close to 4 NM sooner.';return}
    // The west tangent of the holding circle leads straight onto final.
    const fast=!s.foe&&lead(f,m,s,dt,play);
    const pace=fast?1.5:1;
    const remaining=(tau-s.orbit)*orbitPeriod/tau;
    s.orbit+=dt*pace*tau/orbitPeriod;
    if(fast)s.saved+=.5*Math.min(dt,remaining/pace);
    const parked=f.grounded||f.settling;
    const range=f.pos.distanceTo(k.pos);
    if(s.orbit>=tau){
      s.orbit-=tau;
      if(!s.foe&&!parked&&range<4*NM){
        s.inbound=true;s.orbit=0;
      }else s.saved=0;
    }
    k.pos.set(carrier.x+orbitRadius*(1-Math.cos(s.orbit)),330,39900-orbitRadius*Math.sin(s.orbit));
    k.hdg=s.orbit;k.bank=fast?-1.19:-.84;
    if(s.foe)return;
    s.label='Cover Kite';m.ratio=.56;
    if(!s.inbound){
      s.status='Hold fuel '+clock(s.fuel);
      if(parked)m.text='Get airborne to cover Kite';
      else if(range>=4*NM)m.text='Close to 4 NM · '+nm(range);
      else m.text=leadCue(m,s,fast)+' · '+(s.divert?'Depart in ':'Final in ')+Math.ceil((tau-s.orbit)*orbitPeriod/tau/pace)+' s';
      return;
    }
    s.status=s.divert?'North Coast':'Kite on final';
    m.text=leadCue(m,s,fast)+' · Stay within 4 NM';
    transmit(m,f,s.divert?'Kite · Stay within four miles until I touch down.':'Kite · I see flashlights on the stern. Going in.',5);
    return;
  }
  const end=m.path[3],d=distance(k.pos,end);
  const approach=s.divert?8000:3100;
  const fast=d>approach&&lead(f,m,s,dt,play);
  k.bank=0;k.gear=d<6000?1:0;
  if(s.roll==null){
    const speed=d>8000?178:84;
    const extra=fast?Math.min(dt*(s.divert?.25:.5),(d-approach)/speed):0;
    s.saved+=extra;
    flyTo(k,s.divert&&k.pos.z>m.path[2].z?m.path[2]:end,speed,dt+extra);
    if(distance(k.pos,end)<=1)s.roll=0;
  }else{
    // Run out 84 m of cable on the ship. The runway gives Kite room
    // for a longer braking roll before she vacates the centerline.
    const stop=s.divert?15:2;
    s.roll=Math.min(stop,s.roll+dt);
    k.pitch=k.hdg=0;
    k.pos.z=end.z-84*s.roll*(1-.5*s.roll/stop);
    if(s.divert){s.status='North Coast';s.label='Kite braking'}
    if(s.roll<stop){m.text=s.divert?'Kite braking':'Wire caught · Wait for deck clearance';return}
    k.hidden=true;s.landed=true;m.index=2;m.target=m.path[2];play('gate');
    transmit(m,f,s.divert?'Kite · Down and clear. Runway three six is yours.':
      'Kite · Caught the wire! Deck is yours. Gear down and come in from the south.',6);
    return;
  }
  if(s.divert)escort(f,m,s,distance(k.pos,end),dt,fast);
  else{
    s.label='Kite on final';s.status=d>approach?leadCue(m,s,fast):'Wait for deck clearance';
    m.text='Cover Kite · '+nm(d)+' to touchdown';
  }
  m.ratio=.58+.14*(1-clamp(d/(s.divert?39000:5800)));
}

function recover(f,m,dt,play,toast,s){
  const end=m.path[3],dx=end.x-f.pos.x,dz=f.pos.z-end.z;
  const field=s.divert?'airport':'carrier';
  const lined=dz>0&&Math.abs(dx)<Math.max(65,dz*.2)&&f.forward.z<-.88;
  if(lined&&dz<m.path[2].z-end.z+800){m.index=3;s.goAround=false}
  if(!s.divert&&f.arrest&&f.surface==='carrier')s.trapped=true;
  if(!f.grounded&&!f.settling)s.trapped=false;
  // The tail must clear the last wire before we call a missed approach.
  if(!s.divert&&!s.trapped&&m.index===3&&f.pos.z+5.5<carrier.z+carrier.wires.at(-1)){
    s.bolters++;s.goAround=true;m.index=2;
    transmit(m,f,'Deck · Missed the wires. Power up and come around again.');
  }
  m.target=m.path[m.index];
  s.label=s.divert?'North Coast':'Carrier';
  s.status=m.index===2?'Join final · 360°':'Gear down · 145–165 kt';
  m.ratio=.72+.24*(1-clamp(distance(f.pos,end)/8500));
  const stopped=f.grounded&&serviceAt(f)===field&&(s.divert||s.trapped);
  const earlyTow=stopped&&!s.divert&&f.arrested&&f.catReady&&m.parking?.active;
  if(m.parking&&(!stopped||earlyTow))endStop(f,m);
  if(earlyTow||stopped&&serviceRecovery(f,m,dt,play,toast)){
    m.done=true;m.ratio=1;s.flags.carrier=!s.divert;s.clean=!s.divert&&!s.bolters;
    m.text=earlyTow?'Both jets home · Early tow':'Both jets home · Service complete';
    s.reward=earlyTow?'Both jets are back aboard. Early tow.':
      s.divert?'Both jets have fresh tanks at North Coast.':'Both jets are back aboard and refueled.';
    if(s.decoys===s.total&&!m.shots)s.reward+=' Every patrol drawn clear without firing.';
    s.reward+=s.saved>=1?' Close cover saved '+Math.floor(s.saved)+' s.':' Fly within 1.5 NM and tap Lead to save time.';
    play('gate');return;
  }
  if(m.parking?.active){
    s.status=s.divert?'Ground crew':'Deck crew';
    m.text='Both jets home · Servicing';
    m.ratio=.96+.04*m.parking.progress;
    return;
  }
  // A catch on a closed deck grants a tow back out, never supplies.
  if(!stopped&&f.arrested&&!f.arrest&&!f.speed&&!f.settling){
    f.catReady=true;
    m.text=s.divert?'Deck closed · Launch for North Coast':'Launch and rejoin final';
    return;
  }
  if(f.grounded||f.settling){
    m.text=s.trapped?'Wire caught · Idle throttle':s.divert&&f.surface!=='carrier'?'Brake to a stop on the runway':'Add power and go around';
  }else if(m.index===2){
    m.text=s.goAround&&dz> -500&&dz<0?'Afterburner · Climb clear of the bow':'Join from south · '+Math.round(m.target.y*FT)+' ft · '+nm(distance(f.pos,m.target));
  }else{
    const high=f.pos.y-end.y-.0524*dz;
    m.text=f.gear<.95?'Lower landing gear':Math.abs(dx)>12?'Centerline · '+Math.round(Math.abs(dx))+' m '+(dx>0?'right':'left'):
      high>14?'High · Lower the nose':high< -14?'Low · Raise the nose':'On glide path · Hold 145–165 kt';
  }
}
function tick(f,m,dt,play,toast,ground,s){
  if(s.landed)return recover(f,m,dt,play,toast,s);
  cover(f,m,dt,play,s);
  if(s.foe&&!f.failure)intercept(f,m,dt,play,toast,ground,s);
}
export default {spec,prepare,tick};
