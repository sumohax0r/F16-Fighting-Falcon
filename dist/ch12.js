import {FT,NM,RAD} from './flight.js';
import {actor,nm} from './story-tools.js';
import {visible} from './operations.js';
import {createBattery,tickBatteries} from './batteries.js';

const spec={
  name:'The Ninth Channel',call:'',order:'',icon:'map',mode:'Evidence relay',duration:'5–8 min',weather:3,
  brief:'Broadcast the uncut tape to both ends of Glacier Pass.',
  story:'Get the uncut tape to the keeper’s two weather stations beyond the Sounding Office’s reach. Palisade guards both masts.',
  lesson:'Within 3 NM, tap Send or press Space once per mast. Orbit at 280 kt with 55° of bank.',
  detail:'Allow 75 s per mast, or 58 s after a clean Cut the Wire run. Ridges and banks over 65° pause the upload. It resumes on its own. At 75% on East Ice, keep circling or fly 090° with wings level between scans to send 5× faster.',
  facts:[['Receivers','2'],['Signal','3 NM'],['Altitude','13,000 ft+']],
  steps:['Climb above 13,000 ft and send to West Ice','Turn during scans. Bank and pull on launch','Send to East Ice and evade the last shots'],
  outcome:'Two independent stations have the same uncut recording.',
  start:{pos:[4500,2420,16800],speed:192,throttle:.51,hdg:21},
  route:[[10000,2292,2400],[30550,3264,-12200]]
};

function prepare(m,s){
  s.receivers=m.path.map((p,i)=>actor(s,'beacon',i?'East Ice':'West Ice',p));
  s.batteries=[[13250,1150],[8800,-1200],[20850,-8300],[27650,-12050],[31950,-10050]]
    .map(([x,z])=>createBattery(s,[x,0,z],'',{range:8600}));
  s.copy=0;s.sending=false;s.seconds=s.flags.c09?58:75;
  m.index=0;
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure||f.crashed)return;
  if(!s.placed){
    for(const [i,{pos}] of s.receivers.entries()){
      pos.y=ground(pos.x,pos.z);
      m.path[i].y=pos.y+15;
    }
    for(const {actor:{pos}} of s.batteries)pos.y=ground(pos.x,pos.z);
    s.placed=true;
  }
  const i=m.index;
  m.target=m.path[i];
  s.label=s.receivers[i].label;
  m.warning='';
  tickBatteries(f,m,s,s.batteries,dt,play,toast,ground);
  if(f.failure)return;
  const scanner=m.batteryState?.scan?.site;
  for(const site of s.batteries)site.actor.label=site===scanner?'Tracking':'';
  if(scanner)m.warning=m.warning.replace('TURN ','CHANGE HEADING ');
  const range=f.pos.distanceTo(m.target);
  if(range>23*NM){
    f.failure='Outside the broadcast area. Stay near Glacier Pass.';
    return;
  }
  const bank=Math.abs(f.bank);
  const blocked=range>20*NM?'Turn back · Limit 23 NM':
    f.pos.y-m.target.y>3*NM?'Descend to 15,000 ft':
    f.pos.y*FT<13000?'Climb above 13,000 ft':
    range>3*NM?'Close to 3 NM':
    bank>65*RAD?'Ease bank to 65°':
    !visible(f.pos,m.target,ground,36)?'Ridge blocks signal · Climb':'';
  m.ready=!s.sending&&!blocked;
  m.button=s.sending?'':'Send';
  if(m.ready&&m.action){
    s.sending=true;m.ready=false;m.button='';
    s.beat=i+1;
    if(!i&&s.flags.c09)toast('Relay interference cleared · Faster upload',3);
  }
  const alreadyReceived=s.copy===1;
  const paused=s.sending&&!!blocked&&!alreadyReceived;
  // Debounce only the sound. The antenna and display respond immediately.
  if(paused!==!!s.muted){
    s.delay=(s.delay||0)+dt;
    if(s.delay>=.4){
      s.muted=paused;s.delay=0;
      if(!m.warning&&!alreadyReceived)play(paused?'select':'gate');
    }
  }else s.delay=0;
  const finalRun=i===1&&s.copy>=.75&&!m.warning&&!m.incoming&&!m.batteryState?.volley;
  const fast=finalRun&&!blocked&&bank<=10*RAD&&f.heading>=70*RAD&&f.heading<=110*RAD;
  if(s.sending&&!blocked)s.copy=Math.min(1,s.copy+dt*(fast?5:1)/s.seconds);
  m.aim=s.copy;
  m.ratio=(i+s.copy)/2;
  const degrees=bank>65*RAD?Math.ceil(bank/RAD):Math.round(bank/RAD);
  const link=paused?' paused':fast?' 5×':finalRun?' · 090° level':'';
  s.status=s.sending?s.label+' · '+Math.floor(100*s.copy)+'%'+link+' · Bank '+degrees+'°/65°':
    (i?'West ✓ · ':'')+s.label+' · '+(f.pos.y*FT<13000?'Climb to 13,000 ft · ':'')+s.seconds+' s';
  m.text=(blocked||(!s.sending?'Tap Send · Begin orbit':fast?'Eastbound · Sending 5×':
    finalRun?'5× · Fly 090° wings level':'Orbit · Keep turning'))+' · '+nm(range);
  if(s.copy<1)return;
  if(!i){
    if(!m.incoming&&!m.batteryState?.volley)toast('West Ice received · Cross to East Ice',4);
    m.index=1;m.target=m.path[1];s.copy=0;s.sending=false;
    s.label=s.receivers[1].label;s.status='West Ice received · East Ice '+s.seconds+' s';
    m.text='Cross to East Ice';
    return;
  }
  // Keep flying until the last inbound shot clears.
  if(!alreadyReceived){
    for(const b of s.batteries)b.active=false;
    if(!m.warning){play('roomReady');toast('East Ice received · Both copies safe',3)}
  }
  s.status='West Ice ✓ · East Ice ✓';
  if(m.incoming||m.batteryState?.volley){m.text='Both copies safe · Evade fire';return}
  m.done=true;s.clean=!f.damage;
  m.text='Both copies safe';
  s.reward='West Ice and East Ice confirmed the full tape. '+
    (s.clean?'Clear carrier earned. No hits.':'Airframe hit. Fly it clean for Clear carrier.');
}
export default {spec,prepare,tick};
