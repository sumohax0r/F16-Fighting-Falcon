import {FT,NM,RAD} from './flight.js';
import {actor,nm} from './story-tools.js';
import {visible} from './operations.js';
import {createBattery,tickBatteries} from './batteries.js';

const spec={
  name:'The Ninth Channel',call:'',order:'',icon:'map',mode:'Evidence relay',duration:'5–8 min',weather:3,
  brief:'Bypass Rusk’s switchboard. Send the uncut warning to both weather stations before Palisade can silence you.',
  story:'Get the uncut tape to the keeper’s two weather stations beyond the Sounding Office’s reach. Palisade guards both masts.',
  lesson:'Climb above 13,000 ft. Within 3 NM, tap Send or press Space once per mast. Orbit at 280 kt with 55° of bank.',
  detail:'Keeping the ward on mains in Cut the Wire shortens each upload from 75 to 58 seconds. The station keeps every second you send. Return within 3 NM, clear the ridge and ease below 65° of bank to resume automatically. At 75% on East Ice, fly 090° with wings level between scans to send the rest 5× faster.',
  facts:[['Receivers','2'],['Signal','3 NM'],['Altitude','13,000 ft+']],
  steps:['Send to West Ice. Circle until the station confirms receipt.','Turn during scans. Bank and pull on launch, even if the link pauses.','Send to East Ice. Evade the last shot to save Vey 30 seconds of fuel if your jet stays intact.'],
  outcome:'Two independent stations have the same uncut recording.',
  start:{pos:[4500,2420,16800],speed:192,throttle:.51,hdg:21},
  route:[[10000,2292,2400],[30550,3264,-12200]]
};

function prepare(m,s){
  s.receivers=m.path.map((p,i)=>actor(s,'beacon',i?'East Ice':'West Ice',p));
  s.batteries=[[13250,1150],[8800,-1200],[20850,-8300],[27650,-12050],[31950,-10050]]
    .map(([x,z])=>createBattery(s,[x,0,z],'',{range:8600}));
  s.copy=0;s.sending=false;s.seconds=s.flags.c09?58:75;s.saved=0;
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
  if(f.failure){
    if(s.copy===1)f.failure='Both stations have the tape, but the last shot brought you down. Keep evading after 100%.';
    return;
  }
  const scanner=m.batteryState?.scan?.site;
  for(const site of s.batteries)site.actor.label=site===scanner?'Tracking':'';
  if(scanner)m.warning=m.warning.replace('TURN ','CHANGE HEADING ');
  const range=f.pos.distanceTo(m.target);
  if(range>23*NM){
    f.failure='You flew more than 23 NM from '+s.label+'. Circle within 3 NM at 280 kt and 55° of bank.';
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
    if(!i&&s.flags.c09&&!m.warning)toast('Ward on mains · 17 s saved per mast',3);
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
  if(s.sending&&!blocked){
    const before=s.copy;
    s.copy=Math.min(1,s.copy+dt*(fast?5:1)/s.seconds);
    // Credit only the part of the final frame needed for receipt.
    if(fast)s.saved+=(s.copy-before)*s.seconds*4/5;
  }
  m.aim=s.copy;
  m.ratio=(i+s.copy)/2;
  const degrees=bank>65*RAD?Math.ceil(bank/RAD):Math.round(bank/RAD);
  const link=paused?' paused':fast?' 5×':finalRun?' · 090° level':'';
  s.status=s.sending?s.label+' · '+Math.floor(100*s.copy)+'%'+link+' · Bank '+degrees+'°/65°':
    (i?'West ✓ · ':'')+s.label+' · '+(f.pos.y*FT<13000?'Climb to 13,000 ft · ':'')+s.seconds+' s';
  const remaining=Math.ceil((1-s.copy)*s.seconds/(fast?5:1));
  const evade=m.incoming?'Bank and pull':m.batteryState?.volley?'Turn clear':'';
  // Avoid calling for a shallower bank while an inbound shot needs a break.
  m.text=evade?evade+(s.sending?' · Progress saved':' · Evade fire'):
    (blocked||(!s.sending?'Tap Send · Begin orbit':fast?'Eastbound · 5× · '+remaining+' s':
      finalRun?'5× · Fly 090° wings level':'Orbit 55° · '+remaining+' s left'))+' · '+nm(range);
  if(s.copy<1)return;
  if(!i){
    if(!m.incoming&&!m.batteryState?.volley)toast('West Ice received · Cross to East Ice',4);
    m.index=1;m.target=m.path[1];s.copy=0;s.sending=false;m.aim=0;
    s.label=s.receivers[1].label;s.status='West Ice received · East Ice '+s.seconds+' s';
    m.text=evade||'Cross to East Ice';
    return;
  }
  // Keep flying until the last inbound shot clears.
  if(!alreadyReceived){
    for(const b of s.batteries)b.active=false;
    if(!m.warning){play('roomReady');toast('East Ice received · Both copies safe',3)}
  }
  s.status='West Ice ✓ · East Ice ✓';
  if(evade){m.text='Both copies safe · '+evade;return}
  m.done=true;s.clean=!f.damage;
  m.text='Both copies safe';
  s.reward='West Ice and East Ice heard the same warning. '+
    (Math.round(s.saved)?'The eastbound run saved '+Math.round(s.saved)+' s. ':'')+
    (s.clean?'Vey has 30 extra seconds of holding fuel in Chapter 13.':
      'A hit cost Vey the fuel bonus. Break away on launch even if the upload pauses.');
}
export default {spec,prepare,tick};
