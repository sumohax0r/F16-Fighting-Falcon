import {clamp,FT,NM,RAD,position} from './flight.js';
import {actor,clock,nm} from './story-tools.js';
import {visible} from './operations.js';
import {startBattle,tickBattle} from './story-battle.js';

const x=33175,z=-37550;
const spec={
  name:'Under the Ice',call:'',order:'',mode:'Radio search',icon:'eye',weather:2,duration:'5–8 min',
  brief:'Find and overfly the crew before the beacon freezes. Cover Rescue Six during the lift.',
  story:'A transmitter crew on Frost Crown went off watch one minute late. Their last battery is freezing. Someone is still keying the microphone under the snow.',
  lesson:'Fly toward Frost Crown. Inside 8 NM, level your wings for six seconds. Fly 70–110° around either side of the peak and repeat.',
  detail:'Keep bank under 25° for each bearing. Climb above 15,000 ft if a ridge blocks the signal. Make the pass at 12,000–16,000 ft. Intercept both fighters before they hit Rescue Six to earn jamming support later. Once all three are aboard, keep the cutter in sight and within 4 NM, including altitude.',
  outcome:'The crew’s watch log fills a minute missing from the official copy.',
  facts:[['Battery','6 min'],['Crossing','70–110°'],['Lift','3 crew']],
  steps:['Take two bearings and pass within 1 NM before freeze','Defend Rescue Six against two fighters','Relay the log within 4 NM of the cutter for 6 s'],
  start:{pos:[9300,4900,-13000],hdg:44,speed:198,throttle:.51},
  route:[[33175,4900,-37550],[44300,4900,-29300],[33175,4350,-37550],[51100,3000,-34300]]
};

function prepare(m,s){
  s.beacon=actor(s,'beacon','Ice crew',[x,2765,z]);
  s.beacon.hidden=true;
  s.heli=actor(s,'heli','Rescue Six',[x+4300,3140,z]);
  s.heli.hidden=true;
  s.heli.hdg=-Math.PI/2;
  s.ship=actor(s,'boat','Log cutter',[51100,0,-34300]);
  s.radio=position(x,2800,z);
  Object.assign(s,{phase:'listen',charge:360,hold:0,aboard:0,winch:0,offset:4300,
    callOrder:[1,0],pulse:0});
}

function listen(f,m,s,dt,ground,toast,play){
  const dx=f.pos.x-x,dz=f.pos.z-z,d=Math.hypot(dx,dz);
  const cross=s.phase==='cross';
  // Reciprocal bearings are just as ambiguous as identical bearings.
  const angle=Math.atan2(dx,dz);
  const spread=Math.acos(Math.abs(Math.cos(angle-(s.first??angle))))/RAD;
  const baseline=!cross||spread>=70;
  const range=f.pos.distanceTo(s.radio)<=8*NM;
  const clear=range&&visible(f.pos,s.radio,ground,90);
  const level=Math.abs(f.bank)<25*RAD;
  const receiving=clear&&baseline&&level&&d>1200;
  // Broken transmissions become a regular beat on a usable bearing.
  s.pulse+=dt;
  if(clear&&s.pulse>=(receiving?1:3)){
    play('rescueBeacon');
    s.pulse=0;
  }
  s.hold=clamp(s.hold+dt*(receiving?1:-.75),0,6);
  m.index=+cross;m.target=m.path[m.index];
  s.label=cross?'Suggested bearing':'Frost Crown';
  s.status='Battery '+clock(s.charge)+' · '+(cross?'1':'0')+'/2';
  m.aim=s.hold/6;
  m.ratio=.26*(+cross+m.aim);
  m.text=!baseline?'Fly across · '+Math.floor(spread)+'° / 70°':
    !range?'Close to 8 NM · '+nm(f.pos.distanceTo(s.radio)):
    !clear?'Ridge shadow · Climb above 15,000 ft':
    d<=1200?'Move 1 NM off summit':!level?'Bank under 25°':
    'Receiving · Wings level '+Math.ceil(6-s.hold)+' s';
  if(s.hold<6)return;
  s.hold=0;
  if(!cross){
    s.first=angle;s.phase='cross';
    m.path[1].set(x+13400*Math.sin(angle+97*RAD),4900,z+13400*Math.cos(angle+97*RAD));
    toast('Bearing saved · Turn across the signal');
  }else{
    s.phase='pass';s.beacon.hidden=false;s.heli.hidden=false;
    toast('Three survivors · Fly overhead to guide the winch');
  }
}

// Rescue Six stages east of the peak until the low-power homing pass.
function lift(s,dt){
  const h=s.heli;
  if(!s.inbound)s.offset=Math.max(1500,s.offset-dt*68);
  else if(s.aboard<3){
    s.offset=Math.max(0,s.offset-dt*58);
    if(!s.offset){
      s.beat=2;
      s.winch+=dt;
      s.aboard=Math.min(3,Math.floor(s.winch/(s.flags.c01?4:7)));
    }
  }else{
    h.hdg=Math.PI/2;
    s.offset=Math.min(12000,s.offset+dt*72);
  }
  h.pos.set(x+s.offset,s.beacon.pos.y+32+343*clamp(s.offset/2400),z);
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  if(!s.placed){
    s.beacon.pos.y=ground(x,z);
    s.radio.y=s.beacon.pos.y+35;s.placed=true;
  }
  if(!s.inbound){
    s.charge-=dt;
    if(s.charge<=0){f.failure='Beacon frozen. Complete the overhead pass before the battery dies.';return}
    if(s.phase!=='pass'){listen(f,m,s,dt,ground,toast,play);return}
    lift(s,dt);
    m.index=2;m.target=m.path[2];s.label='Winch fix';
    const d=Math.hypot(f.pos.x-x,f.pos.z-z);
    const alt=f.pos.y*FT;
    s.status='Battery '+clock(s.charge)+(s.flags.c01?' · Mercy assist':'');
    m.text=(alt<12000?'Climb to 14,000 ft':alt>16000?'Descend to 14,000 ft':'Overfly within 1 NM')+' · '+nm(d);
    m.ratio=.52+.1*clamp(1-d/13000);
    if(d>NM||alt<12000||alt>16000||!visible(f.pos,s.radio,ground))return;
    s.inbound=true;s.phase='protect';s.beat=1;
    const battle=startBattle(f,m,s,{count:2,escort:s.heli,escortHP:3,limit:170,range:8300,firstShot:6});
    // At 185 m/s the flanker crosses launch range as the winch arrives.
    const flanker=battle.jets[1],bearing=f.heading+23*RAD;
    flanker.pos.set(x+9400*Math.sin(bearing),s.heli.pos.y+1050,z-9400*Math.cos(bearing));
    flanker.pos.y=Math.max(flanker.pos.y,ground(flanker.pos.x,flanker.pos.z)+450);
    flanker.hdg=bearing+Math.PI;
    flanker.victim=s.heli;
    toast('Raider 2 flanking · Intercept before the lift',4);
  }else{
    const aboard=s.aboard;
    lift(s,dt);
    if(aboard<3&&s.aboard===3&&!s.battle.inbound&&!s.battle.rounds.length)toast('Three aboard · Watch log secure');
  }
  if(s.phase==='protect'){
    m.ratio=.62+.16*(1-s.battle.remaining/2);
    const clear=tickBattle(f,m,s,dt,play,toast,ground);
    const b=s.battle;
    s.status='Rescue Six '+(b.escortHP-b.escortHits)+'/'+b.escortHP+' · Aboard '+s.aboard+'/3 · '+clock(b.limit-b.elapsed);
    if(!clear)return;
    s.phase='relay';
    s.radio.copy(s.ship.pos).setY(14);
  }
  m.index=3;m.target=m.path[3];s.label='Log cutter';
  const d=f.pos.distanceTo(s.ship.pos);
  const inside=d<4*NM,link=inside&&visible(f.pos,s.radio,ground);
  const horizontal=Math.hypot(f.pos.x-s.ship.pos.x,f.pos.z-s.ship.pos.z);
  s.status=s.aboard<3?'Winch '+s.aboard+'/3':'3/3 aboard · Watch log';
  s.hold=clamp(s.hold+dt*(link&&s.aboard===3?1:-1),0,6);
  m.text=!inside?(horizontal<4*NM?'Descend for cutter link · 4 NM limit':'Close to cutter · Under 4 NM · '+nm(d)):
    !link?'Terrain masking cutter · Clear the ridge':
    s.aboard<3?'Cover the winch · Stay within 4 NM':'Transmitting log · Hold '+Math.ceil(6-s.hold)+' s';
  m.aim=s.hold/6;m.ratio=.78+.12*clamp(1-d/20000)+.1*m.aim;
  if(s.hold===6){
    m.done=true;m.ratio=1;s.clean=!s.battle.escortHits;
    s.reward=s.clean?'Three rescued. The ice crew can help jam Palisade in the islands.':'Three rescued. Helicopter repairs keep the ice crew inland.';
  }
}
export default {spec,prepare,tick};
