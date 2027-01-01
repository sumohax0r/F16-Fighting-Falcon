import {clamp,NM} from './flight.js';
import {visible} from './operations.js';
import {actor,clock,nm} from './story-tools.js';
import {createBattery,tickBatteries} from './batteries.js';
import {tickSite} from './story-battle.js';

const bridge=[24400,3230,15000],west=[24100,1427,24650],east=[45800,1632,10450],grid=[24750,2070,5300];
const spec={
  name:'Cut the Wire',mode:'Night strike',icon:'eye',call:'',order:'',weather:5,duration:'5–9 min',
  brief:'Silence both relays before the false broadcast. Keep the maternity ward powered.',
  story:'The west mast and the maternity ward share a feeder. On Lev’s sketch, one pencil line runs north to a spare circuit. It crosses the ridge guns.',
  lesson:'Fly to Grid link above 9,000 ft. Hold both ends in sight for 8 seconds. Direct skips the link until West falls.',
  detail:'Grid link starts automatically within 6.5 NM of both ends. A lost signal drains progress. Direct puts the ward on batteries for 115–160 seconds, plus 20 with Lev’s notes. Turn back immediately after West. After East, fly within 3 NM of North station or climb to 12,000 ft inside 8 NM. The 7-second upload resumes when the station comes back into view.',
  outcome:'Both masts fall silent. The north station has the original flood warning.',
  facts:[['Grid link','9,000 ft+'],['Lock','2.7 NM'],['Missiles','6']],
  steps:['Link before West to keep the ward on mains','Silence West and East before 8:30','Send the warning to North station for 7 seconds'],
  start:{pos:[11200,3000,22700],hdg:60,speed:194,throttle:.54},
  route:[bridge,west,east,grid]
};

function prepare(m,s){
  const site=(p,label,range)=>createBattery(s,p,label,{range,gunRange:1750});
  s.west=site(west,'West relay',5700);
  s.east=site(east,'East relay',5850);
  s.east.active=false;s.east.actor.label='';
  s.ridge=site([24075,1281,15225],'Ridge guard',5700);
  s.sites=[s.west,s.east,s.ridge];
  s.feeder=actor(s,'beacon','Hospital feeder',[24100,1417,24675]);
  s.station=actor(s,'beacon','North station',grid);
  s.phase='link';s.link=0;s.outage=0;s.transfer=0;s.direct=false;s.beat=0;
  s.reserve=([160,140,125,115][m.difficulty]??140)+(s.flags.c07?20:0);
  s.broadcast=510;
}

function place(m,s,ground){
  for(const a of [...s.sites.map(b=>b.actor),s.feeder,s.station]){
    a.pos.y=ground(a.pos.x,a.pos.z);
  }
  s.tap=s.feeder.pos.clone();s.tap.y+=12;
  [s.west.actor,s.east.actor,s.station].forEach((a,i)=>{
    m.path[i+1].copy(a.pos).y+=12;
  });
  s.placed=true;
}

function clocks(s){
  return 'Ward '+clock(s.reserve)+' · Broadcast '+clock(s.broadcast);
}

function link(f,m,s,dt,ground,toast,play){
  const emergency=s.west.dead;
  m.index=0;m.target=m.path[0];s.label='Grid link';
  if(emergency){
    if(s.reserve<=0){
      f.failure='Hospital batteries exhausted. Link before West or turn back at once and allow 8 seconds to reconnect.';
      return;
    }
  }else{
    m.button='Direct';m.ready=true;
    if(m.action){
      s.phase='west';s.direct=true;m.ready=false;m.button='';
      s.link=0;s.connected=false;s.status=clocks(s);
      toast('Direct · After West, return to Grid link'+(s.flags.c07?' · Lev +20 s':''),4);
      return;
    }
  }
  const high=f.pos.y>=2743;
  const ends=[s.tap,m.path[3]];
  const far=ends.findIndex(p=>p.distanceTo(f.pos)>=6.5*NM);
  const masked=high&&far<0?ends.findIndex(p=>!visible(f.pos,p,ground,60)):-1;
  const linked=high&&far<0&&masked<0;
  if(linked&&!s.connected)play('gate');
  s.connected=linked;
  s.link=clamp(s.link+dt*(linked?1/8:-.16));
  m.aim=s.link;
  if(!emergency)s.status='Direct reserve '+clock(s.reserve)+' · Broadcast '+clock(s.broadcast);
  const remaining=Math.ceil((1-s.link)*8-1e-9);
  const guide=!high?'Climb above 9,000 ft':
    masked>=0?(masked?'North station':'Feeder')+' masked · Climb':
    s.link>0?'Close on '+(far?'North station':'feeder'):'Fly to Grid link · '+nm(f.pos.distanceTo(m.target));
  m.text=linked?(remaining?'Hold link · '+remaining+' s left':'Ward on north grid'):
    s.link>0?guide+' · '+Math.floor(100*s.link)+'% fading':guide;
  if(s.link===1){
    s.phase=emergency?'east':'west';
    s.ridge.active=false;s.ridge.actor.label='';
    if(emergency)s.beat=2;
    toast(emergency?'Ward restored · '+clock(s.reserve)+' left · Turn east':'Ward on north grid · Turn to West',4);
    m.button='';m.ready=false;
  }
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  if(!s.placed)place(m,s,ground);
  if(!s.beat&&f.time>6)s.beat=1;
  m.warning='';m.aim=0;m.ready=false;m.button='';
  tickBatteries(f,m,s,s.sites,dt,play,toast,ground);
  if(f.failure)return;
  const emergency=s.phase==='link'&&s.west.dead;
  if(!s.east.dead)s.broadcast-=dt;
  if(emergency){
    s.reserve-=dt;s.outage+=dt;
    s.status=clocks(s);
  }
  // If both clocks cross zero this frame, report the earlier deadline.
  if(!s.east.dead&&s.broadcast<=0&&(!emergency||s.broadcast<=s.reserve)){
    f.failure='Palisade transmitted the false clearance. '+(s.west.dead?
      emergency?'Link before West to skip the return trip.':'Turn straight to East after the ward is safe.':
      'Start with West. Both relays must fall within 8:30.');
    return;
  }
  if(s.phase==='link'){
    link(f,m,s,dt,ground,toast,play);
  }else if(s.phase==='send'){
    m.index=3;m.target=m.path[3];s.label='North station';
    const d=f.pos.distanceTo(m.target);
    const local=d<3*NM,early=d<8*NM&&f.pos.y>=3657.6;
    const clear=(local||early)&&visible(f.pos,m.target,ground,60);
    if(clear)s.transfer=clamp(s.transfer+dt/7);
    m.aim=s.transfer;
    s.status=(s.transfer>0&&!clear&&s.transfer<1?'Saved '+Math.floor(s.transfer*100)+'%':'North station')+' · '+nm(d);
    m.text=clear?'Sending warning · '+Math.floor(s.transfer*100)+'%':
      local||early?'North station masked · Climb':'12,000 ft inside 8 NM or close to 3 NM';
    if(s.transfer===1){
      m.text='North station · Warning received';
      if(s.received==null){
        s.received=f.time;
        play('gate');
      }
      if(f.time-s.received<2){m.ratio=1;return}
      m.done=true;s.clean=!s.direct;
      s.reward=s.clean?'The ward stayed on mains. Spare power cuts each Chapter 12 upload from 75 to 58 seconds.':
        'The ward spent '+Math.ceil(s.outage)+' seconds on batteries.'+
        (s.flags.c07&&s.reserve<=20?' Lev’s notes kept the lights on.':'')+
        ' While the batteries recharge, each Chapter 12 upload takes 75 seconds.';
    }
  }else{
    const first=s.phase==='west',site=first?s.west:s.east;
    m.index=first?1:2;
    const hit=tickSite(f,m,s,dt,play,toast,ground,site.actor);
    // The feeder is 25 m south of the west mast. A terrain strike can
    // destroy the switch itself, even if the ward is on the spare circuit.
    if(first&&!hit&&m.burstGround&&m.burstTime===f.time&&m.burst.distanceTo(s.feeder.pos)<16){
      s.feeder.hidden=true;
      f.failure='The missile hit the hospital switch. Approach the west relay from the north.';
      return;
    }
    const power=first&&s.direct?'Ward reserve '+clock(s.reserve):s.direct?'Ward restored':'Ward on north grid';
    s.status=power+' · Broadcast '+clock(s.broadcast);
    if(hit){
      site.dead=site.actor.hidden=true;site.active=false;
      if(first){
        s.east.active=true;s.east.actor.label='East relay';
        s.ridge.active=false;s.ridge.actor.label='';
        if(s.direct){
          (m.impacts??=[]).push({time:f.time,pos:s.feeder.pos.clone(),kind:'ground',scale:.3});
          m.index=0;m.target=m.path[0];s.label='Grid link';
          s.status=clocks(s);m.text='Turn to Grid link · 9,000 ft+';
        }else s.beat=2;
        s.phase=s.direct?'link':'east';
        toast(s.direct?'Ward on batteries · Grid link now at 9,000 ft+':'North grid holding · Turn to East',5);
      }else{
        s.phase='send';
        toast('Fly north · Climb to 12,000 ft for early upload',4);
      }
    }
  }
  m.ratio=s.east.dead ? .8+.2*s.transfer : s.west.dead ? .4+.15*s.link : .15*s.link;
}
export default {spec,prepare,tick};
