import {FT,NM,RAD,clamp} from './flight.js';
import {difficultyTier} from './difficulty.js';
import {visible} from './operations.js';
import {actor,facing,nm} from './story-tools.js';
import {createBattery,tickBatteries} from './batteries.js';

const spec={
  name:'Listening Posts',call:'',order:'',icon:'eye',duration:'5–9 min',mode:'Signal survey',weather:3,
  brief:'Record three false beacons across Cedar Range and relay the tapes to the listening boat.',
  story:'Someone has been broadcasting approach clearances from forest towers. Sato needs the original carrier noise before the transmitters change frequency.',
  lesson:'Descend below 2,500 ft MSL for Fir Hill. Tap Scan or press Space at 1.5–3 NM. Keep the mast ahead and bank under 25° to 0.9 NM.',
  detail:'Climb to 4,000 ft for Cedar Ridge. Stay below 4,200 ft to scan. Once clear, drop below 2,500 ft to evade shore radar even though South Bluff scans up to 3,000 ft. Over water, stay below 900 ft. In island radar range, point at the boat for 8 seconds or pass within 1 NM. Avoid damage and finish every scan you start to pinpoint the Port Alder battery.',
  facts:[['Scan','1.5–3 NM'],['Bank','Under 25°'],['Sea exit','Below 900 ft']],
  steps:['Scan Fir Hill below 2,500 ft','Climb for Cedar Ridge, then descend for South Bluff','Relay the tapes below 900 ft'],
  outcome:'Three recordings carry the same sound from Sato’s old approach desk.',
  start:{pos:[-34500,1140,-42500],hdg:142,speed:161,throttle:.44},
  route:[[-24200,236,-29450],[-21375,702,-23700],[-17000,588,-17250],[-22200,15,2500]]
};

function prepare(m,s){
  s.posts=m.path.slice(0,3).map((p,i)=>actor(s,'beacon',['Fir Hill','Cedar Ridge','South Bluff'][i],p));
  s.boat=actor(s,'boat','Listening boat',m.path[3]);
  s.boat.pos.y=0;
  s.sites=[createBattery(s,[-17250,811,-21450],'Palisade shore radar',{range:6800,minAltitude:2500/FT,ammo:[1,2,2,3][difficultyTier(m.difficulty)],active:false}),
    createBattery(s,[-23400,447,-2775],'Island radar',{range:7300,minAltitude:900/FT,active:false})];
  s.boat.hidden=true;
  for(const site of s.sites)site.actor.hidden=true;
  Object.assign(s,{scanning:false,drops:0,gap:0,beat:0,link:0});
}

function survey(f,m,s,dt,ground,play,toast){
  const p=m.target,d=f.pos.distanceTo(p),inView=d<=3*NM&&facing(f,p)>.82&&visible(f.pos,p,ground,36);
  const ceiling=[2500,4200,3000][m.index];
  const level=Math.abs(f.bank)<25*RAD,low=f.pos.y*FT<=ceiling;
  const clear=inView&&level&&low&&!f.grounded;
  s.label=s.posts[m.index].label;
  m.sensor=inView?p:null;
  m.button='Scan';
  m.ready=clear&&!s.scanning&&d>=1.5*NM;
  if(m.ready&&m.action){
    s.scanning=true;m.ready=false;s.startRange=d;s.gap=0;play('select');
  }
  // A second of stabilization tolerates a gust. The sweep requires
  // actual closure from the first bearing, never time spent on target.
  if(s.scanning){
    s.gap=clear?0:s.gap+dt;
    if(s.gap>1||d>s.startRange+300){
      s.scanning=false;s.drops++;
      if(!m.warning)toast('Tape interrupted · Rescan at 1.5–3 NM',3);
    }else if(clear&&d<=.9*NM){
      s.scanning=false;
      if(!m.warning)play('tapeSpring');
      m.index++;m.sensor=null;m.button='';m.ready=false;
      if(m.index===1)s.beat=1;
      if(m.index>=2){
        const site=s.sites[m.index-2];
        site.active=true;site.actor.hidden=false;
      }
      if(m.index===3)s.boat.hidden=false;
      if(!m.warning)toast(['','Tape 1 · Spring squeak · Climb for Cedar Ridge','Tape 2 · Same squeak · Radar at 2,500 ft','Tape 3 · Same squeak · Dive once over water'][m.index],4);
      m.target=m.path[m.index];s.label=s.posts[m.index]?.label??s.boat.label;
      m.text=s.label+' · '+nm(f.pos.distanceTo(m.target));
      return;
    }
  }
  const cue=d>3*NM?['Below 2,500 ft MSL · Scan at 3 NM','Climb to 4,000 ft MSL','Clear ridge · below 2,500 ft'][m.index]:
    !s.scanning&&d<1.5*NM?'Circle back to 1.5–3 NM':
    !low?'Below '+ceiling.toLocaleString('en-US')+' ft MSL':!inView?'Face mast · clear ridge':!level?'Level wings':
    s.scanning?'Hold to 0.9 NM':'Scan now';
  m.aim=s.scanning?clamp((s.startRange-d)/(s.startRange-.9*NM))*clamp(1-s.gap):0;
  m.text=cue+' · '+nm(d);
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  if(!s.placed){
    for(const [i,{pos}] of s.posts.entries()){
      pos.y=ground(pos.x,pos.z);
      m.path[i].y=pos.y+12;
    }
    for(const {actor:{pos}} of s.sites)pos.y=ground(pos.x,pos.z);
    s.placed=true;
  }
  tickBatteries(f,m,s,s.sites,dt,play,toast,ground);
  if(f.failure)return;
  if(m.batteryState?.scan)s.beat=2;
  m.target=m.path[m.index];
  if(f.pos.distanceTo(m.target)>15*NM){
    f.failure='Out of receiver range. Turn back toward the marked contact before 15 NM.';
    return;
  }
  m.ready=false;m.button='';m.aim=0;
  if(m.index<3)survey(f,m,s,dt,ground,play,toast);
  else{
    s.label=s.boat.label;
    const island=s.sites[1];
    // The boat heads north to meet the flight, then holds offshore.
    s.boat.pos.z=m.target.z=Math.max(1100,m.target.z-10*dt);
    const d=f.pos.distanceTo(m.target),low=f.pos.y*FT<900;
    const safe=low&&!f.grounded&&!m.incoming&&!m.batteryState?.volley;
    const covered=f.pos.distanceTo(island.actor.pos)<island.range;
    const aligned=facing(f,m.target)>.95&&visible(f.pos,m.target,ground);
    s.link=safe&&covered&&aligned?s.link+dt:0;
    m.aim=clamp(s.link/8);
    m.text=(d>9*NM?'Clear bluff · then below 900 ft':!low?'Below 900 ft over sea':
      !covered?'Fly low to the boat':!aligned?'Face boat or pass within 1 NM':
      'Hold heading · Link '+Math.ceil(8-s.link)+' s')+' · '+nm(d);
    if(safe&&(d<NM||s.link>=8)){
      m.done=true;s.clean=!s.drops&&!f.damage;
      s.reward=s.clean?'Three intact sweeps pinpoint the Port Alder battery.':'The voice survived. Port Alder will need a fresh bearing.';
      play('roomReady');
    }
  }
  if(f.pos.distanceTo(m.target)>13*NM&&!m.warning)m.warning='RETURN • LIMIT 15 NM';
  m.code=m.index===3?'BOAT':s.scanning?'REC':'SCAN';
  s.status=s.scanning&&s.gap?'Signal '+Math.ceil(100*clamp(1-s.gap))+'%':
    m.index+' / 3 tapes'+(s.drops||f.damage?' · No early fix':'');
  m.ratio=m.done?1:(m.index+m.aim)/4;
}

export default {spec,prepare,tick};
