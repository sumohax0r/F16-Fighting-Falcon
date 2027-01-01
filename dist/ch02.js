import {FT,NM,RAD,clamp} from './flight.js';
import {difficultyTier} from './difficulty.js';
import {visible} from './operations.js';
import {actor,facing,nm} from './story-tools.js';
import {createBattery,tickBatteries} from './batteries.js';

const spec={
  name:'Listening Posts',call:'',order:'',icon:'eye',duration:'5–9 min',mode:'Signal survey',weather:3,
  brief:'Record three false beacons across Cedar Range and relay the tapes to the listening boat.',
  story:'Mercy heard Mina Sato order a descent. Sato had unplugged her microphone. Three masts are still playing the order. Record what happens just before the first word.',
  lesson:'Descend below 2,500 ft MSL for Fir Hill. Tap Scan or press Space at 1.5–3 NM. Keep the mast ahead and bank under 25° to 0.9 NM.',
  detail:'Circle before you start a scan if the approach looks wrong. Once recording, you have 1 second to correct a wobble. South Bluff scans up to 3,000 ft, but shore radar sees you at 2,500 ft. Over water, a close pass within 1 NM also sends the tapes. Finish every scan you start and avoid damage for Full signal. The boat will mark the Port Alder guns before Chapter 3.',
  facts:[['Scan','1.5–3 NM'],['Bank','Under 25°'],['Sea exit','Below 900 ft']],
  steps:['Scan Fir Hill below 2,500 ft. Hold steady to 0.9 NM.','Scan Cedar Ridge at 4,000 ft, below the 4,200 ft limit. Clear the ridge and descend below 2,500 ft for South Bluff.','Over the sea, fly below 900 ft. Face the boat for 8 seconds in island radar range or pass within 1 NM.'],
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
    if(s.gap>1+1e-8||d>s.startRange+300){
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
    !low?'Below '+ceiling.toLocaleString('en-US')+' ft MSL':!inView?'Face mast · clear ridge':!level?'Bank under 25°':
    s.scanning?'Hold to 0.9 NM':'Scan now';
  if(m.action&&!s.scanning&&!m.warning)toast(cue,1.5);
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
    const underFire=m.incoming||m.batteryState?.volley;
    const safe=low&&!f.grounded&&!underFire;
    const covered=f.pos.distanceTo(island.actor.pos)<island.range;
    const aligned=facing(f,m.target)>.95&&visible(f.pos,m.target,ground);
    const close=safe&&d<NM;
    const linked=safe&&covered&&aligned;
    if(s.link>=1&&!linked&&!close&&!m.warning)toast('Link lost · Restart 8 s or pass within 1 NM',3);
    s.link=linked?s.link+dt:0;
    // Whole seconds may land just shy of the threshold at 60 or 120 Hz.
    if(s.link>=8-1e-8)s.link=8;
    m.aim=clamp(s.link/8);
    m.text=(underFire?'Evade fire · Relay blocked':d>9*NM?'Clear bluff · then below 900 ft':!low?'Below 900 ft over sea':
      !covered?'Fly low to the boat':!aligned?'Face boat or pass within 1 NM':
      'Hold heading · Link '+Math.ceil(8-s.link)+' s')+' · '+nm(d);
    if(close||s.link===8){
      m.done=true;s.clean=!s.drops&&!f.damage;
      m.text='Boat received all three tapes';
      const loss=s.drops&&f.damage?'Interrupted scan and jet damage':s.drops?'Interrupted scan':'Jet damage';
      s.reward='The same squeak precedes Sato’s voice on all three tapes. '+(s.clean?
        'The boat marked the Port Alder battery. You can target it from the start of Chapter 3.':
        loss+' cost the early fix. Fly within 3.3 NM of the white pennant in Chapter 3.');
      play('roomReady');
    }
  }
  if(f.pos.distanceTo(m.target)>13*NM&&!m.warning)m.warning='RETURN • LIMIT 15 NM';
  m.code=m.index===3?'BOAT':s.scanning?'REC':'SCAN';
  s.status=s.scanning&&s.gap?'Signal fading · '+(Math.ceil(10*clamp(1-s.gap))/10).toFixed(1)+' s':
    m.index+'/3 tapes · '+(s.drops||f.damage?'No early fix':'Full signal');
  m.ratio=m.done?1:(m.index+m.aim)/4;
}

export default {spec,prepare,tick};
