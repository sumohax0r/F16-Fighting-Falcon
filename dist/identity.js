import {clamp,NM} from './flight.js';
import {transmit} from './operations.js';
import {actor,burst,clock,facing,nm} from './story-tools.js';

const east=Math.PI/2;
function pair(s,origin,hdg){
  // Keep callsigns independent of the answer, including on a retry.
  const first=Math.random()<.5;
  const tracks=['Alpha','Bravo'].map(label=>{
    const a=actor(s,'fighter',label,origin);
    a.hdg=hdg;
    return a;
  });
  s.live=tracks[first?0:1];
  s.fake=tracks[first?1:0];
  s.side=first?-1:1;
  s.scan=0;
}
function trainSight(f,m,s,dt,range,seconds,only,axis,cone=.973){
  const delta=facing(f,s.live.pos)-facing(f,s.fake.pos);
  const a=only||(delta===0?s.actors[0]:delta>0?s.live:s.fake);
  if(s.selected!==a)s.scan=0;
  s.selected=a;
  m.target=a.pos;
  const inRange=f.pos.distanceTo(a.pos)<=range;
  s.centered=inRange&&facing(f,a.pos)>cone;
  // Keep only the angles actually seen on this pass. A brief wobble costs
  // twice the lost time. Changing tracks or leaving range clears the sample.
  if(s.centered){
    const angle=Math.round(a[axis]*180/Math.PI);
    s.low=s.scan?Math.min(s.low,angle):angle;
    s.high=s.scan?Math.max(s.high,angle):angle;
    s.scan=Math.min(seconds,s.scan+dt);
  }else s.scan=inRange?Math.max(0,s.scan-2*dt):0;
  m.aim=s.scan/seconds;
  m.ready=s.centered&&m.aim>=1;
  return a;
}

const voiceSpec={
  name:'Borrowed Voice',mode:'Visual ID',call:'',icon:'eye',duration:'6–7 min',weather:1,
  brief:'Find the pilot behind two identical calls and cover his landing.',
  story:'Two fighters ask Sato for clearance in the same voice, right down to a cough between words. Kite has a question only one of them can answer.',
  order:'Close on the pair. Watch for a wing rock.',
  lesson:'Point at the rocking fighter within 1 NM. Press Space or tap Record.',
  detail:'Ease back to 235 kt as you close. Green means the camera is ready on either jet. Swing shows how far its bank angle has varied since you centered it. Record the wing rock, then mark the other jet. A mistake costs the recorder. Trail within 1.5 NM. On pursuit, center the pilot until the ring fills and tap Cover. Turn left with him for runway 36.',
  steps:['Record the wing rock','Mark the decoy','Cover the landing'],
  facts:[['Challenge','Wing rock'],['Camera','1 NM'],['Escort','1.5 NM']],
  start:{pos:[-36000,940,11000],hdg:90,speed:221,throttle:.65},
  route:[[-32000,940,11000],[-16000,940,11000],[-1000,540,11000],[2000,390,8000],[2000,37,1320]],
  outcome:'The pilot sketches a buried relay. On the back he writes a date seven years ago today.'
};
const bend=31000/126,final=bend+3000*east/110,land=final+6680/92;
function prepareVoice(m,s){
  pair(s,voiceSpec.route[0],east);
  s.live.pos.z+=s.side*300;
  s.fake.pos.z-=s.side*300;
  s.recheck=0;
  s.away=0;
  s.wave=0;
  s.waves=[[188],[149,242],[149,242],[137,209,274]][m.difficulty];
  if(m.difficulty>=2)s.site=actor(s,'launcher','Headland',[-10800,0,9900],true);
  m.target=s.live.pos.z<s.fake.pos.z?s.live.pos:s.fake.pos;
}
function approach(s,t){
  const a=s.live;
  if(t<bend){
    const rejoin=clamp((135-t)/25);
    const drop=s.recheck?clamp((t-s.recheck)/12)*rejoin:0;
    a.pos.set(-32000+t*126,940-drop*490-400*clamp((t-180)/(bend-180)),
      11000+s.side*(300*rejoin+540*drop));
    a.bank=s.marked?0:.62*Math.sin(t*2);
    s.fake.pos.set(a.pos.x,940,11000-s.side*300);
  }else if(t<final){
    const angle=(t-bend)*110/3000;
    a.pos.set(-1000+3000*Math.sin(angle),540-150*angle/east,8000+3000*Math.cos(angle));
    a.hdg=east-angle;
    a.bank=.39;
  }else{
    const u=clamp((t-final)/(land-final));
    a.pos.set(2000,390-353*u,8000-6680*u);
    a.hdg=a.bank=0;
    a.pitch=-.05;
  }
}
function identify(f,m,s,dt){
  const t=f.time;
  const a=trainSight(f,m,s,dt,NM,1.5,s.recorded?s.fake:null,'bank');
  s.label=s.recorded?'Mark decoy':s.recheck?'Last try':'Wing check';
  s.status=a.label+' · '+clock(125-t);
  m.button=s.recorded?'Mark':'Record';
  m.text=s.scan&&!s.centered?'Recenter '+a.label+' · Camera fading':
    s.recorded?'Mark the level jet within 1 NM':
    s.scan?'Bank '+Math.round(a.bank*180/Math.PI)+'° · '+(m.ready?'Swing '+(s.high-s.low)+'°':'Watch for reversal'):
    'Center a jet within 1 NM · Check bank';
  m.ratio=s.recorded?.16:.1*m.aim;
  if(t>=125){f.failure='The two calls reached the runway channel together.';return;}
  if(!s.called&&f.pos.distanceTo(a.pos)<2400){
    s.called=true;
    transmit(m,f,'Kite · Left, right, left. Let’s see who answers.');
  }
  if(!m.ready||!m.action)return;
  s.scan=0;
  if(a===s.live){
    s.recorded=true;
    transmit(m,f,'Sato · Got the response. Mark '+s.fake.label+' for Kite.');
  }else if(s.recorded){
    s.marked=true;
    a.hidden=true;
    s.live.label='Defector';
    m.target=s.live.pos;
    transmit(m,f,'Kite · Decoy diverted. Stay with him at 235 knots.');
  }else if(!s.recheck){
    s.recheck=t;
    transmit(m,f,'Kite · Wrong one! Our pilot is diving below the fog. Record him again.',6);
  }else f.failure='Second challenge lost. The pilot broke away.';
}
function cover(f,m,s,dt,ground){
  const t=f.time,a=s.live,d=f.pos.distanceTo(a.pos),near=d<1.5*NM;
  m.index=t<180?1:t<bend?2:t<final?3:4;
  m.target=a.pos;
  m.ratio=.2+.8*clamp(t/land);
  s.label='Escort';
  s.status=nm(d)+' · '+clock(land-t);
  m.text=t>=final?'Final · Stay airborne over runway 36':t>=bend-10?'Turn left to 360° · Slow to 190 kt':'Hold within 1.5 NM · Match 235 kt';
  s.away=near?0:s.away+dt;
  if(!near)m.text='Rejoin pilot · '+clock(32-s.away);
  if(s.away>32){f.failure='The pilot lost his escort and turned offshore.';return;}
  if(s.site){
    const p=s.site.pos;
    p.y=ground(p.x,p.z);
    if(t>=151&&t<187){
      if(!s.warned){
        s.warned=true;
        transmit(m,f,'Kite · Headland radar. Drop below 2,300 feet before it locks.');
      }
      s.label='Radar scan';
      s.status=clock(187-t)+' · '+(f.pos.y<700?'Masked':'Exposed');
      m.text='Stay below 2,300 ft until radar clears';
      if(t>=177&&f.pos.y>=700){f.failure='Radar lock exposed the defector.';return;}
    }
  }
  // Keep the defeated pursuit visible as it banks away from the flight.
  if(s.retreat){
    const b=s.retreat,u=t-s.breakTime;
    b.bank=-.9;
    b.hdg-=.16*dt;
    b.pos.x+=Math.sin(b.hdg)*210*dt;
    b.pos.z-=Math.cos(b.hdg)*210*dt;
    b.pos.y+=28*dt;
    if(u>10){b.hidden=true;s.retreat=null;}
  }
  const age=t-s.waves[s.wave];
  if(age>=-12&&age<0){
    s.status='Pursuit in '+clock(-age)+' · '+nm(d);
    m.text='Fall in behind · Keep pilot in sight';
  }
  if(age>=0){
    if(!s.pursuer){
      s.pursuer=actor(s,'fighter','Pursuit',a.pos,true);
      s.cover=0;
      transmit(m,f,'Kite · One closing fast! Keep the pilot centered, then hit Cover.');
    }
    const b=s.pursuer,limit=26-m.difficulty*3;
    b.hdg=a.hdg;
    b.pos.copy(a.pos);
    b.pos.x-=Math.sin(a.hdg)*(3600-3000*age/limit);
    b.pos.z+=Math.cos(a.hdg)*(3600-3000*age/limit);
    b.pos.y+=180;
    s.label='Cover pilot';
    s.status='Pursuit · '+clock(limit-age)+' · '+nm(d);
    const trail=(a.pos.x-f.pos.x)*Math.sin(a.hdg)-(a.pos.z-f.pos.z)*Math.cos(a.hdg);
    const aligned=near&&trail>.2*d&&facing(f,a.pos)>.92;
    // A momentary wobble costs a little time instead of losing the whole lock.
    const hold=3+m.difficulty;
    s.cover=clamp(s.cover+dt*(aligned?1:-.75),0,hold);
    m.aim=s.cover/hold;
    m.ready=aligned&&s.cover>=hold;
    m.button='Cover';
    m.text=!near?'Close within 1.5 NM to cover pilot':m.ready?'Use Cover to drive off pursuit':
      trail<=.2*d?'Fall behind the pilot':!aligned?'Center pilot · Stay on his tail':'Hold pilot in sight · '+Math.ceil(hold-s.cover)+' s';
    if(age>=limit){f.failure='Pursuit reached the defector.';return;}
    if(m.action&&m.ready){
      s.wave++;
      s.retreat=b;
      s.breakTime=t;
      b.label='Retreating';
      m.button='';m.ready=false;m.aim=0;
      s.pursuer=null;
      transmit(m,f,'Kite · He’s turning back. Hold formation.');
    }
  }
  if(t>=land){
    if(!near){f.failure='The pilot went around without cover.';return;}
    m.done=true;
    s.clean=s.flags.recorder=!s.recheck;
    s.reward=s.clean?'The recorder survived with every call intact.':'The pilot drew the relay route from memory.';
    transmit(m,f,'Tower · Wheels down. Welcome to North Coast.');
  }
}
export const voice={spec:voiceSpec,prepare:prepareVoice,tick(f,m,dt,play,toast,ground,s){
  approach(s,f.time);
  if(!s.marked)identify(f,m,s,dt);
  else cover(f,m,s,dt,ground);
}};

const reckoningSpec={
  name:'Dead Reckoning',mode:'Interception',call:'',icon:'target',duration:'1–3 min',weather:2,
  brief:'Find the impostor before it crosses the range boundary.',
  story:'Two identical weather codes blink in the cloud. Range Control orders a shot. A quieter voice cuts through. “We’re still up here.”',
  order:'Follow the pair west. The survey crew flies straight.',
  lesson:'Close within 1.2 NM. Watch for the weaving jet before pressing Space or tapping Fire.',
  detail:'The survey crew holds 270°. Stay above 430 kt until in range, then match speed. Keep the weaving jet centered for five seconds. Either track can turn green. Swing shows how far its heading has varied while you watched. Fire only on the impostor. You have two rounds. A rushed shot can miss.',
  steps:['Join both tracks','Track the weave','Intercept before the boundary'],
  facts:[['Range','1.2 NM'],['Survey','Straight'],['Rounds','2']],
  start:{pos:[-3600,2900,-12800],hdg:270,speed:256,throttle:.76},
  route:[[-13000,2900,-12800],[-24000,2900,-12800],[-36500,2900,-12800]],
  outcome:'The survey crew finishes the weather run.'
};
export const reckoning={spec:reckoningSpec,prepare(m,s){
  pair(s,reckoningSpec.route[0],-east);
  s.live.pos.z+=s.side*480;
  s.fake.pos.z-=s.side*480;
  m.target=s.live.pos.z<s.fake.pos.z?s.live.pos:s.fake.pos;
  m.shots=0;
},tick(f,m,dt,play,toast,ground,s){
  const t=f.time,speed=155+9*m.difficulty,x=-13000-speed*t,left=(x+36500)/speed;
  const wave=Math.max(0,t-32)*.28;
  s.live.pos.x=x;
  s.fake.pos.set(x,2900,-12800-s.side*(480+220*(1-Math.cos(wave))));
  s.fake.hdg=-east+Math.atan2(s.side*61.6*Math.sin(wave),speed);
  s.fake.bank=wave?s.side*.6*Math.cos(wave):0;
  if(left<=0){f.failure='The intruder crossed the range boundary.';return;}
  const cone=[.985,.992,.994,.996][m.difficulty];
  const a=trainSight(f,m,s,dt,1.2*NM,5,null,'hdg',cone);
  const tracking=s.centered;
  if(!wave){s.scan=m.aim=0;m.ready=false;}
  // Start the exchange with the first firing opportunity, even on a slow join.
  if(tracking&&wave&&s.called===undefined){
    s.called=t;
    transmit(m,f,'Range · Both codes match. Take the shot.',2.5);
  }
  if(!s.reply&&s.called!==undefined&&t-s.called>=2.5){
    s.reply=true;
    transmit(m,f,'Survey · We’re still up here. Holding due west.');
  }
  const confirmed=m.ready;
  const heading=Math.round(360+a.hdg*180/Math.PI);
  m.index=t<32?0:confirmed?2:1;
  m.ratio=.4*clamp(t/32)+.5*m.aim;
  s.label=a.label;
  s.status=clock(left)+' · '+(2-m.shots)+(m.shots?' round':' rounds');
  m.button='Fire';
  const range=f.pos.distanceTo(a.pos);
  const pace=[260,275,290,305][m.difficulty];
  m.text=range>2*NM?'Close to 1.2 NM · Hold 440 kt':range>1.2*NM?'Track '+heading+'° · Close to 1.2 NM':
    !wave?'Watch for a turn · Hold fire':
    s.scan&&!tracking?'Recenter '+a.label+' · Track fading':
    'Track '+heading+'° · '+(confirmed?'Swing '+(s.high-s.low)+'° · Check ID':tracking?'Match '+pace+' kt':'Center track');
  if(!m.action||!tracking)return;
  m.shots++;
  if(a===s.live){f.failure='Survey aircraft hit. Exercise terminated.';return;}
  if(!confirmed){
    if(m.shots===2){f.failure='Both rounds missed the intruder.';return;}
    s.scan=m.aim=0;
    transmit(m,f,'Range · Miss. Hold the weaving jet for five seconds.');
    return;
  }
  burst(m,f,a.pos);
  a.hidden=true;
  m.ratio=1;
  m.done=true;
  s.clean=m.shots===1;
  s.reward=s.clean?'First shot on target. The survey crew trusts your call.':'The second shot cleared the survey route.';
  transmit(m,f,'Survey · Thanks for taking a second look.');
}};
