import {clamp,NM,RAD,position} from './flight.js';
import {transmit} from './operations.js';
import {actor,clock,facing,nm} from './story-tools.js';

// Keep the 030° exit leg west of the ridge, with room on either wing.
const start=[-20100,1800,13800];
const speed=180,turn=28,straight=48,exit=110,heading=30*RAD;
const rate=heading/(straight-turn),radius=speed/rate,cover=.9*NM;
const closeUp=5,photoStart=exit-30,photoEnd=exit-5;
// Fly a constant-radius turn, then roll out on the home leg. The preview
// and both aircraft use the same track, even on a slow frame.
function track(t,p=position()){
  const angle=rate*clamp(t-turn,0,straight-turn),leg=speed*Math.max(0,t-straight);
  return p.set(start[0]+radius*(1-Math.cos(angle))+leg*Math.sin(angle),start[1],
    start[2]-1950-speed*Math.min(t,turn)-radius*Math.sin(angle)-leg*Math.cos(angle));
}
const spec={
  name:'After Hours',call:'',mode:'Midnight escort',icon:'eye',weather:5,duration:'1:50',
  brief:'Guide two bombers home through a night interception.',
  story:'An electrical fault has left the trailing bomber in the dark. Range Control offers to call off the exercise. The navigator asks for one more try.',
  order:'Lead, we lost the lights on number Two. Can you still see him?',
  detail:'Keep Two ahead within 0.9 NM for four seconds. Match 320 kt through the right turn. Center each fighter inside 3 NM and press Space or tap Tag. Close cover saves one hit. Any hit outside cover ends the drill. For a wing salute, tag each fighter in its last five seconds and photograph both bombers on the way home.',
  outcome:'Both crews are back at the field.',
  lesson:'Close on Two, then ease back to 320 kt.',
  facts:[['Formation','0.9 NM'],['Home course','030°'],['Tag range','3 NM']],
  steps:['Find Two in the dark','Cover the turn for 10 s and tag both fighters','Escort Two to the exit. Optional photo from 0.4–0.6 NM behind.'],
  start:{pos:start,hdg:0,speed:245,throttle:.5},
  route:[0,turn,straight,exit].map(t=>track(t).toArray())
};

function prepare(m,s){
  s.two=actor(s,'bomber','Two',track(0));
  s.one=actor(s,'bomber','One',track(3).add(position(-320,45,0)));
  s.raids=[49,61].map((start,i)=>{
    const jet=actor(s,'fighter',i?'Talon':'Hook',track(start),true);
    jet.hidden=true;
    return {jet,start,side:i?1:-1,lock:0};
  });
  Object.assign(s,{visual:0,covered:0,hits:0,label:'Two',photos:0,focus:0,portrait:false});
  m.target=s.two.pos;
}

function formation(s,t){
  const angle=clamp((t-turn)/(straight-turn))*heading;
  track(t,s.two.pos);
  s.one.pos.copy(s.two.pos).add(position(540*Math.sin(angle)-320*Math.cos(angle),
    45,-540*Math.cos(angle)-320*Math.sin(angle)));
  s.one.hdg=s.two.hdg=angle;
  s.one.bank=s.two.bank=-.44*clamp(Math.min(t-turn,straight-t)/2);
  if(s.photos===3&&t<s.salute+3.8){
    // Two answers One's wing dip a beat later.
    const wave=delay=>.38*Math.sin(2*Math.PI*clamp((t-s.salute-delay)/3))**3;
    s.one.bank=wave(0);
    s.two.bank=wave(.8);
  }
}

function raid(f,m,s,r,close,dt,play,toast){
  const age=f.time-r.start,{jet,side}=r;
  if(age<0||jet.hidden&&r.resolved!=null)return;
  if(jet.hidden){
    jet.hidden=false;
    transmit(m,f,side<0?'Range · Contact left. Watch for the split.':'Two · Second one on the right! Stay with us.');
  }
  // Hook peels out to draw the escort away before Talon converges on Two.
  const peel=Math.min(r.resolved??Infinity,side<0?10:18);
  const breakTime=Math.max(0,age-peel);
  const along=6200-350*age,across=side*(1400-70*age+14*breakTime**2);
  jet.pos.copy(s.two.pos).add(position(along*Math.sin(heading)+across*Math.cos(heading),
    130+8*breakTime**2,-along*Math.cos(heading)+across*Math.sin(heading)));
  jet.hdg=heading+Math.atan2(side*(-70+28*breakTime),-170);
  jet.bank=side*.9*clamp(breakTime/2);
  jet.pitch=Math.atan2(16*breakTime,Math.hypot(170,-70+28*breakTime));
  if(r.resolved!=null){
    if(age-r.resolved>7)jet.hidden=true;
    return;
  }
  if(m.button)return; // Only one active tag at a time, even during the split.
  const left=(side<0?14:17)-age;
  if(left<=0){
    r.resolved=age;
    s.hits++;
    play('alert');
    if(!close)f.failure='The fighters caught the bombers without cover. Stay within 0.9 NM of Two.';
    else if(s.hits>1)f.failure='Both attacks got through. Center a fighter and tag it before the countdown ends.';
    else transmit(m,f,'Range · One hit. Your cover kept them flying.',3);
    return;
  }
  m.target=jet.pos;s.label=jet.label;
  const inRange=f.pos.distanceTo(jet.pos)<=3*NM;
  const centered=facing(f,jet.pos)>.94;
  r.lock=clamp(r.lock+dt*(inRange&&centered?1:-2));
  m.aim=r.lock;m.button='Tag';m.ready=inRange&&centered&&r.lock>=1;
  const photo=left<=closeUp;
  m.text=(m.ready?'Tag ':!inRange?'Close on ':'Center ')+jet.label+' · '+Math.ceil(left)+' s'+
    (photo?' · Close-up':' · Photo at '+closeUp+' s');
  if(m.action&&m.ready){
    r.resolved=age;
    if(photo)s.photos++;
    toast(jet.label+(photo?' close-up':' tagged')+' · '+s.photos+'/3 photos',2);
    play('gate');
    transmit(m,f,side<0?'One · Hook is out. Let him go.':'Two · Clear tail. I owe you a coffee.',3);
    m.ready=false;m.button='';m.aim=0;
    m.target=s.two.pos;s.label='Two';m.text='Rejoin Two  ·  320 kt';
  }
}

function portrait(f,m,s,dt,play,toast,range){
  const aft=(s.two.pos.x-f.pos.x)*Math.sin(heading)-(s.two.pos.z-f.pos.z)*Math.cos(heading);
  const cue=range>.6*NM?'Close to 0.6 NM':range<.4*NM?'Ease back to 0.4 NM':
    aft<.8*range?'Move behind Two':facing(f,s.two.pos)<.94||facing(f,s.one.pos)<.94?'Center both bombers':'';
  const ready=s.focus>=2;
  s.focus=cue?0:s.focus+dt;
  if(s.focus>=2-1e-9)s.focus=2;
  m.button='Photo';m.aim=s.focus/2;m.ready=s.focus>=2;
  if(m.ready&&!ready)play('locked');
  m.text=(cue||(!m.ready?'Hold steady '+Math.ceil(2-s.focus)+' s':'Take photo'))+
    ' · Bonus '+clock(photoEnd-f.time);
  if(!m.action||!m.ready)return;
  s.portrait=true;s.photos++;
  play('select');
  if(s.photos===3)s.salute=f.time;
  toast(s.photos===3?'3/3 photos · Watch their wings!':'Formation photo · '+s.photos+'/3 photos',3);
  m.ready=false;m.button='';m.aim=0;
  m.text='Cover Two · Exit '+clock(exit-f.time);
}

function tick(f,m,dt,play,toast,ground,s){
  const t=f.time;
  formation(s,t);
  const range=f.pos.distanceTo(s.two.pos),close=range<=cover;
  m.target=s.two.pos;s.label='Two';
  s.status='Two '+nm(range)+(close?' · Cover':' · Exposed');
  m.ratio=clamp(t/exit);
  if(s.visual<4){
    const seen=close&&facing(f,s.two.pos)>.8;
    s.visual=seen?s.visual+dt:0;
    m.text=seen?'Keep Two ahead  ·  '+Math.ceil(4-s.visual)+' s':'Find Two  ·  Close to 0.9 NM';
    m.aim=clamp(s.visual/4);
    if(s.visual>=4){
      m.text='Two in sight  ·  Match 320 kt';
      play('gate');
      transmit(m,f,'Two · Got your wing lights. Right turn to zero three zero.');
    }else if(t>=straight-10)f.failure='Two lost visual contact. Join before the turn and keep him ahead for four seconds.';
    return;
  }
  m.index=t<turn?1:t<straight?2:3;
  if(t<straight){
    if(t>=turn&&close)s.covered+=dt;
    m.text=!close?'Rejoin Two within 0.9 NM':t<turn?'Match 320 kt  ·  Right turn in '+Math.ceil(turn-t)+' s':
      'Turn right to 030° · Cover '+Math.min(10,Math.floor(s.covered+.1))+'/10 s';
    return;
  }
  if(s.covered<9.9){
    f.failure='Two lost you in the turn. Stay within 0.9 NM for ten seconds of the turn.';
    return;
  }
  m.text=(close?'Cover Two':'Rejoin Two')+'  ·  Exit '+clock(Math.max(0,exit-t));
  for(const r of s.raids){
    raid(f,m,s,r,close,dt,play,toast);
    if(f.failure)return;
  }
  if(t>=photoStart&&t<photoEnd&&!s.portrait){
    if(close)portrait(f,m,s,dt,play,toast,range);
    else s.focus=0;
  }
  if(t>=photoStart)s.status+=' · '+s.photos+'/3 photos';
  if(t>=exit-20&&!s.finalCall){
    s.finalCall=true;
    transmit(m,f,close?'Two · Ridge on the right. Hold zero three zero. Almost home.':'Two · Lost your lights. Get back within point nine before the exit.');
  }
  if(t>=exit){
    if(!close){f.failure='Two crossed the exit alone. Stay within 0.9 NM to the end.';return}
    m.done=true;
    s.clean=s.hits===0;
    s.reward=s.clean?'Both crews returned without a scratch.':'One simulated hit. Your close cover brought both crews home.';
    s.reward+=' Crew album '+s.photos+'/3. '+(s.photos===3?'Both crews dipped their wings.':
      s.photos===2&&!s.portrait?'Frame both bombers from half a mile back for the salute.':
      'Tag in the last five seconds for a close-up.');
    m.text='Both bombers home';
    transmit(m,f,'Two sets of lights in the window, Lead. We’re home.');
  }
}
export default {spec,prepare,tick};
