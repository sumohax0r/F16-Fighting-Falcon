import {along,direction,passFloor} from './pass.js';
import {clamp,position,NM} from './flight.js';
import {aimAt,transmit,visible} from './operations.js';
import {actor,burst,clock,facing,nm} from './story-tools.js';

const mouth=3500,crossings=[11400,17000],copyTime=20,coverTime=20;
const tangent=position();
function bank(station,p,offset=52){
  const d=direction(station,tangent);
  along(station,p);
  p.x-=offset*d.z;p.z+=offset*d.x;
  return p.setY(passFloor(station)+5);
}
const spec={
  name:'The Last Manifest',call:'',icon:'map',duration:'8–10 min',mode:'Road escort',weather:2,
  brief:'Cover a maintenance truck through Glacier Pass. Copy both halves of the original log.',
  story:'Rusk has started erasing the evacuation archive. One field terminal still has access. It’s in the back of a truck.',
  order:'Join the truck at the river mouth. Keep the receiver in range.',
  detail:'Circle within 2 NM of the truck. Intercept patrols or hold within 1 NM for 20 seconds to draw them off early. If you break away, get back within 1 NM before the hit. At each crossing, maintain the link for 20 seconds. When jammed, mark cover or draw the radar beyond 2.5 NM. If the truck is hit, fly level passes toward the terminal within 2 NM. Each pass adds to the copy.',
  outcome:'The missing transmission is on tape.',
  facts:[['Route','Glacier Pass'],['Receiver','R-3 link'],['Escort','2 × AIM-9']],
  lesson:'Fly within 1 NM of the truck to start the escort.',
  steps:['Join the truck','Copy half at the wires','Recover the rest at the bridge'],
  start:{pos:[14200,1060,5050],hdg:2,speed:168,throttle:.48},
  route:[mouth,...crossings].map(x=>bank(x,position()).toArray())
};

function prepare(m,s){
  s.truck=actor(s,'truck','Maintenance',m.path[0]);
  s.station=mouth;s.halves=0;s.copy=0;s.left=660;s.missiles=2;
  s.sites=crossings.map((x,i)=>i===0&&m.difficulty<2?null:
    actor(s,'launcher','Relay jammer',bank(x-750,position(),-800),true));
  s.patrols=[6200,13500].slice(0,[0,1,1,2][m.difficulty]);
  m.target=s.truck.pos;
}

function disable(f,m,s,play){
  s.disabled=true;s.jam=0;
  burst(m,f,s.truck.pos);play('alert');
  s.truck.label='Field terminal';
  m.button='';m.ready=false;
  transmit(m,f,'Driver · Axle’s gone. Both halves are cached. Bypassing the crossing relays. Battery’s good for a direct feed.',8);
}

// The backup antenna tracks bearing alone so pilots can stay above the pass.
function onBearing(f,p){
  const x=p.x-f.pos.x,z=p.z-f.pos.z,d=f.forward;
  return x*d.x+z*d.z>.8*Math.hypot(x,z)*Math.hypot(d.x,d.z);
}

function patrol(f,m,s,dt,play,range,ground){
  if(!s.jet&&s.station>=s.patrols[0]){
    s.patrols.shift();
    s.jet=actor(s,'fighter','Patrol',s.truck.pos.clone().add(position(6400,1850,-4800)),true);
    s.jet.cover=0;
    s.approach=50-5*m.difficulty;
    transmit(m,f,'Kite · Patrol diving on the road. Take the shot or draw them off within one mile of the truck.',6);
  }
  const jet=s.jet;
  if(!jet)return;
  const p=jet.pos,t=s.truck.pos;
  jet.hdg=Math.atan2(t.x-p.x,p.z-t.z);
  p.lerp(t,clamp(dt/s.approach));s.approach-=dt;
  p.y=Math.max(p.y,t.y+300,ground(p.x,p.z)+180);
  m.button=s.missiles>0?'Fire':'';
  m.aim=jet.lock??0;
  aimAt(f,m,dt,s.missiles>0&&f.pos.distanceTo(p)<5200&&facing(f,p)>.94&&visible(f.pos,p,ground),.85,play);
  jet.lock=m.aim;
  // Continuous cover can end the encounter early. The original last-second
  // save still counts at the strike, three seconds before the jet reaches us.
  const covered=range<=NM,untilHit=s.approach-3;
  jet.cover=covered?jet.cover+dt:0;
  const fired=m.ready&&m.action;
  if(!fired&&untilHit>1e-8&&jet.cover<coverTime-1e-8){
    m.target=p;s.label='Patrol';
    m.text=m.ready?'Fire or stay within 1 NM of truck':'Face patrol or stay within 1 NM of truck';
    const remaining=covered?Math.min(untilHit,coverTime-jet.cover):untilHit;
    s.status='Truck '+nm(range)+(covered?' · Clear in ':' · Hit in ')+Math.ceil(remaining-1e-8)+' s';
    return;
  }
  jet.hidden=true;s.jet=null;m.target=t;m.ready=false;m.button='';m.aim=0;
  if(fired){
    s.missiles--;burst(m,f,p);play('gate');
    transmit(m,f,'Kite · Patrol down. Back to the truck.');
  }else if(covered){
    play('gate');
    transmit(m,f,'Driver · They followed you out. Road’s clear.');
  }else disable(f,m,s,play);
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  s.left-=dt;
  if(s.left<=0){f.failure='The archive was erased before both halves arrived.';return}
  const p=s.truck.pos,range=f.pos.distanceTo(p);
  m.target=p;
  if(!s.started){
    p.y=ground(p.x,p.z);
    for(const site of s.sites)if(site)site.pos.y=ground(site.pos.x,site.pos.z);
    s.label='Rendezvous';s.status=nm(range)+' · '+clock(s.left);
    m.text='Join the truck within 1 NM';
    if(range>NM)return;
    s.started=true;
    transmit(m,f,'Driver · I see you overhead. Stay within two miles. First socket’s under the wires.',6);
    play('gate');
  }
  const stop=crossings[s.halves];
  m.index=s.halves+1;
  if(!s.disabled&&s.station<stop){
    if(range<=2*NM)s.station=Math.min(stop,s.station+dt*30);
    bank(s.station,p);s.truck.hdg=Math.atan2(tangent.x,-tangent.z);
    p.y=Math.max(ground(p.x,p.z),passFloor(s.station));
    const start=s.halves?crossings[0]:mouth;
    m.ratio=.5*s.halves+.38*(s.station-start)/(stop-start);
    s.label=s.halves?'To bridge':'To wires';
    s.status=nm(stop-s.station)+' left · '+clock(s.left);
    m.text=range<=2*NM?'Orbit truck within 2 NM · '+nm(range):'Driver waiting · return within 2 NM';
    patrol(f,m,s,dt,play,range,ground);
    return;
  }

  // A site gets one chance to break the transfer. A wide circuit clears
  // its track. Marking shelter instead keeps the receiver in range.
  const site=s.sites[s.halves];
  if(site&&!s.disabled&&!site.spent&&s.copy>=6){
    site.spent=true;s.jam=38-4*m.difficulty;
    transmit(m,f,'Sato · Link jammed. Face the truck and mark cover, or pull them past two and a half miles.',6);
    play('alert');
  }
  if(s.jam){
    s.jam-=dt;
    m.button='Mark cover';m.ready=range<=2*NM&&facing(f,p)>.72;
    s.label='Jammed';s.status='Road exposed · '+Math.ceil(s.jam)+' s';
    m.text='Mark truck or draw fire past 2.5 NM';
    if(range>2.5*NM||(m.ready&&m.action)){
      s.jam=0;play('gate');
      transmit(m,f,range>2.5*NM?'Driver · They’re off the road. Come back for the link.':'Driver · Under cover. Sending again.');
    }else if(s.jam<=0)disable(f,m,s,play);
    return;
  }

  const linked=range<=2*NM&&(!s.disabled||onBearing(f,p));
  if(linked)s.copy+=dt;
  const progress=clamp(s.copy/copyTime);
  m.aim=linked?progress:0;
  m.ratio=.5*s.halves+.38+.12*progress;
  s.label=(s.disabled?'Terminal ':'Log ')+(s.halves+1)+'/2';
  s.status=(linked?'Copying ':'Paused ')+Math.floor(100*progress)+'% · '+clock(s.left);
  m.text=range>2*NM?'Return within 2 NM to resume link':
    !s.disabled?'Receiving · hold within 2 NM':
    linked?'Aligned · hold heading and altitude':'Turn toward terminal · stay level';
  if(s.copy<copyTime)return;
  s.copy=0;s.halves++;play('gate');
  if(s.halves===1){
    transmit(m,f,s.disabled?'June · First half safe. Keep making level passes. I’m going in for the crew.':'Driver · First half safe. Next stop, the bridge.');
    return;
  }
  m.done=true;m.ratio=1;m.text='Original log recovered';
  s.clean=s.flags.truck=!s.disabled;
  s.reward=s.clean?'The truck delivered both halves to the tower.':'You finished the log over the backup link. Mercy Six rescued the crew and recovered the terminal.';
  transmit(m,f,s.clean?'Driver · Both halves verified. I’ll meet Sato at the tower.':'June · I have the crew and the tape. Save me a seat at the inquiry.');
}

export default {spec,prepare,tick};
