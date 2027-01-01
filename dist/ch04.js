import {NM,FT,position} from './flight.js';
import {actor,clock,nm} from './story-tools.js';
import {createBattery,tickBatteries} from './batteries.js';
import {startBattle,tickBattle,tickSite} from './story-battle.js';
import {convoyLane,convoyDeck} from './regional-roads.js';

// A gravel levee along the east bank. The north road is cut at the launcher.
// Check the inland bypass from the pumping station back to the road fork.
const site=[-25000,68,-28750],pump=[-22400,540,-35500],fork=[-25000,540,-27800];
const spec={
  name:'Paper Cargo',call:'',order:'',icon:'shield',duration:'5–8 min',weather:2,mode:'Convoy defense',
  brief:'Get the keeper’s book off the levee. The drivers need a dry road out of Sable River.',
  story:'The middle truck carries seven years of harbor pay records. The keeper sealed the book in a biscuit tin. Her charts wouldn’t fit.',
  lesson:'Bank left to Roadblock. Press Fire on green before the third rocket launches.',
  detail:'The first two rockets miss. Destroying the launcher won’t stop a rocket already in flight. Climb to 5,000 ft for the intercept. For Safe passage, keep the truck at 3/3 through both attacks. Dry charts widen each side of the Chapter 11 search by 180 m. Turn offshore, then follow the road south within 0.6 NM. The second marker shows the fork. Circle north of any gap to try again. Easy sends automatically.',
  outcome:'The keeper finds two gate crews on the payroll the night the Kestrel sank.',
  facts:[['Charts soaked','1 hit'],['Book lost','3 hits'],['Road pass','Below 3,000 ft']],
  steps:['Destroy the launcher before rocket three to save the charts.','Intercept both raiders. If the charts get wet, keep flying to save the book.','Trace the road south from pump to fork below 3,000 ft. Press Send within 1 NM of the book truck.'],
  start:{pos:[-31000,1180,-10000],hdg:63,speed:182,throttle:.46},
  route:[site,pump,fork]
};

function prepare(m,s){
  s.block=createBattery(s,site,'Roadblock',{range:5400,ammo:2});
  s.aimPoint={label:'Roadblock',pos:m.path[0]};
  s.convoy=['Scout','Book truck','Rear guard'].map((label,i)=>actor(s,'truck',label,[convoyLane,19,-24800+i*58]));
  s.truck=s.convoy[1];
  s.shell=actor(s,'missile','Road rocket',site,true);
  s.shell.hidden=true;
  s.pump=actor(s,'station','North pump',pump);
  Object.assign(s,{phase:'block',hits:0,rounds:0,nextShot:34+(s.flags?.c03?12:0),covered:0});
  m.target=s.aimPoint.pos;
}

function drive(s,dt,ground){
  const speed=10-2*s.hits;
  for(const [i,a] of s.convoy.entries()){
    const p=a.pos;
    if(i===0&&s.phase==='ack'){
      a.hdg=Math.min(Math.atan2(pump[0]-fork[0],fork[2]-pump[2]),a.hdg+.25*dt);
      p.x+=Math.sin(a.hdg)*speed*dt;
      p.z-=Math.cos(a.hdg)*speed*dt;
    }else p.z=Math.max(fork[2]+58*i,p.z-speed*dt);
    const blend=Math.min(1,Math.max(0,(p.x-convoyLane-2)/7));
    // At the fork the bank can rise above the last span of the levee.
    // Use the same surface for tire contact and the wheelbase pitch.
    const height=z=>{
      const bank=ground(p.x,z);
      return Math.max(bank,convoyDeck(z,ground)*(1-blend)+(bank+.2)*blend);
    };
    p.y=height(p.z)+.02;
    a.pitch=Math.atan2(height(p.z-4)-height(p.z+4),8);
  }
}

const health=s=>'Book truck HP '+(3-s.hits)+'/3';
const damage=s=>health(s)+(s.hits===1?' · Charts soaked, save the book':' · One hit left');

function deadline(s,m,f){
  if(s.rounds>=3&&!s.shell.hidden)return 'Impact in '+clock(s.shell.launch+8-f.time);
  if(s.block.dead)return 'Launcher down';
  if(s.rounds>=3)return 'Next rocket '+clock(s.nextShot-f.time);
  return 'Salvo 3 in '+clock(s.nextShot+(2-s.rounds)*(34-2*m.difficulty)-f.time);
}

// The first two rounds bracket the column. The crew corrects for the
// truck's speed after each miss. A launched round survives the site strike.
function bombard(f,m,s,play,toast,ground){
  const a=s.shell,t=s.truck.pos;
  if(a.hidden){
    if(s.block.dead||f.time<s.nextShot)return;
    s.beat=1;
    a.hidden=false;
    a.from=s.aimPoint.pos.clone();
    a.to=t.clone();
    a.to.x+=[140,62][s.rounds]??0;
    a.to.z=Math.max(fork[2]+58,t.z-8*(10-2*s.hits));
    a.to.y=ground(a.to.x,a.to.z)+2;
    a.launch=f.time;
    s.rounds++;
    s.nextShot=f.time+34-2*m.difficulty;
    a.hdg=Math.atan2(a.to.x-a.from.x,a.from.z-a.to.z);
  }
  const u=Math.min(1,(f.time-a.launch)/8);
  a.pos.lerpVectors(a.from,a.to,u);
  a.pos.y+=2600*u*(1-u);
  a.pitch=Math.atan2(a.to.y-a.from.y+2600*(1-2*u),a.from.distanceTo(a.to));
  if(u<1)return;
  a.hidden=true;
  (m.impacts??=[]).push({time:f.time,pos:a.pos.clone(),kind:'ground',scale:.75,hostile:true});
  if(a.pos.distanceTo(t)<25){
    play('alert');
    s.hits++;
    if(s.hits>=3)f.failure='The book truck burned. Bank left to Roadblock and fire on green before the third rocket leaves.';
    else toast(damage(s),3);
  }else if(!s.block.dead)toast(s.rounds===2?'Second miss · The next rocket hits the truck':
    'Ranging shot · Missed by '+Math.round(a.pos.distanceTo(t))+' m',3);
}

const length=Math.hypot(pump[0]-fork[0],pump[2]-fork[2]);
function road(s,m,f,dt,play,toast){
  const p=m.path[1],end=m.path[2],cue=s.cue;
  const low=f.pos.y*FT<3000;
  m.index=1;
  // Lead the jet out over the sea first so there is room to reverse
  // into a southbound run. A pilot already aligned can cut straight in.
  if(!s.inbound){
    s.inbound=f.pos.z<p.z-6100||f.forward.z>.55&&f.pos.z<p.z+500;
    if(!s.inbound){
      cue.set(-22100,760,p.z-7200);
      m.target=cue;m.lead=p;s.label='Offshore turn';s.status='Bypass survey';
      m.text='Extend north for southbound pass · '+nm(f.pos.distanceTo(cue));
      return false;
    }
  }
  // Sweep a continuous strip in 25 m samples. Never credit a gap.
  const before=s.covered;
  while(s.covered<=length){
    cue.lerpVectors(p,end,Math.min(1,s.covered/length));
    if(!low||f.forward.z<.45||Math.hypot(f.pos.x-cue.x,f.pos.z-cue.z)>.6*NM)break;
    s.covered=s.covered===length?length+1:Math.min(length,s.covered+25);
  }
  // Only announce sustained changes. The survey itself stops immediately.
  if(s.covered>before){
    s.idle=0;
    // Two new samples confirm the pass despite the time between samples.
    if(s.lost&&s.covered-s.pausedAt>=50){
      s.lost=false;
      play('gate');toast('Road scan resumed',2);
    }
  }else if(before&&!s.lost&&(s.idle+=dt)>=.8){
    s.lost=true;s.pausedAt=s.covered;
    play('alert');toast('Scan paused · Progress saved',2);
  }
  if(s.covered>length)return true;
  m.target=cue;
  // Show the far end of the road while the near marker advances sample by sample.
  m.lead=length-s.covered>NM?end:null;
  s.label=s.covered?'Dry road':'North pump';
  s.status='Road '+Math.floor(100*s.covered/length)+'%';
  m.ratio=.62+.32*s.covered/length;
  const d=Math.hypot(f.pos.x-cue.x,f.pos.z-cue.z);
  if(f.pos.z>cue.z+1200){
    m.lead=null;s.label='Rejoin';
    cue.z-=3200;
    cue.x+=1080;
    m.text='Rejoin north of the gap · '+nm(f.pos.distanceTo(cue));
    return false;
  }
  m.text=(f.forward.z<.45?'Turn south · Follow road cue':!low?'Descend below 3,000 ft':!s.covered?'Join north pump within 0.6 NM':
    s.lost?'Close within 0.6 NM':'Trace south below 3,000 ft')+' · '+nm(d);
  return false;
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  if(!s.placed){
    for(const a of [s.block.actor,s.pump])a.pos.y=ground(a.pos.x,a.pos.z);
    s.aimPoint.pos.y=s.block.actor.pos.y+12;
    s.placed=true;
  }
  drive(s,dt,ground);
  if(s.phase==='block'){
    tickBatteries(f,m,s,[s.block],dt,play,toast,ground);
    bombard(f,m,s,play,toast,ground);
    if(f.failure)return;
    if(!s.block.dead){
      if(tickSite(f,m,s,dt,play,toast,ground,s.aimPoint))s.block.dead=s.block.actor.hidden=true;
      m.ratio=.22*Math.max(0,1-f.pos.distanceTo(m.path[0])/20000);
      const pilot=s.flags?.c03&&!s.rounds&&!s.block.dead;
      s.status=(pilot?'Pilot +12 s':health(s))+' · '+deadline(s,m,f);
      return;
    }
    m.target=s.truck.pos;s.label='Book truck';s.status=health(s)+' · '+deadline(s,m,f);
    m.text='Climb to 5,000 ft · Watch for missiles';
    if(m.incoming||m.batteryState?.volley||!s.shell.hidden)return;
    s.phase='ambush';
    startBattle(f,m,s,{escort:s.truck,count:2,bearing:-.85,range:8500,firstShot:7,limit:190});
    s.battle.escortHits=s.hits;
  }
  if(s.phase==='ambush'){
    m.ratio=.25+.18*s.battle.kills;
    const b=s.battle;
    const clear=tickBattle(f,m,s,dt,play,(msg,time)=>{
      if(b.escortHits===s.hits)return toast(msg,time);
      s.hits=b.escortHits;
      if(s.hits<3)toast(damage(s),3);
    },ground);
    s.status=health(s)+' · Raiders '+b.remaining+' · '+clock(b.limit-b.elapsed);
    if(!clear)return;
    s.phase='survey';s.beat=2;m.ratio=.62;
    s.cue=position();
    toast((s.hits?'Book safe':'Charts dry')+' · Pump to fork below 3,000 ft',5);
  }
  if(s.phase==='survey'){
    if(!road(s,m,f,dt,play,toast))return;
    s.phase='return';
    m.action=false;m.lead=null;
  }
  if(s.phase==='return'){
    m.index=2;m.ratio=.95;m.target=s.truck.pos;
    s.label='Book truck';s.status='Road 100% · '+(s.hits?'Book safe':'Charts dry');
    const d=f.pos.distanceTo(m.target),auto=m.difficulty===0;
    m.button=auto?'':'Send';m.ready=d<=NM;
    m.text=m.ready?'Send route to book truck':(auto?'Auto relay':'Send route')+' within 1 NM · '+nm(d);
    if(!m.ready||!auto&&!m.action)return;
    s.phase='ack';s.sent=f.time;
    m.button='';m.ready=false;m.action=false;
    m.target=s.convoy[0].pos;s.label='Scout';
    s.status='Route received';m.text='Scout turning onto bypass';
    play('gate');toast('Route received · Convoy moving',3);
  }
  if(f.time-s.sent<3)return;
  s.clean=s.hits===0;
  s.reward='The book lists two gate crews on the night of the sinking. '+(s.clean?
    'Dry charts widen the Chapter 11 search by 180 m on each side.':
    'Water spoiled the charts. Keep the truck at 3/3 to widen the Chapter 11 search.');
  m.done=true;m.ratio=1;
}
export default {spec,prepare,tick};
