import {FT,RAD,clamp,position} from './flight.js';
import {actor,clock,nm} from './story-tools.js';
import {startBattle,tickBattle} from './story-battle.js';

const west=-21400,east=-19800,end=7500,alt=180;
// The channel bows away from the island on the northern leg.
const bankX=(side,z)=>(side?east:west)-850*Math.sin(Math.PI*clamp(z/end,-1,1));
const spec={
  name:'Low Water',call:'',order:'',icon:'eye',mode:'Strip survey',weather:1,duration:'5–9 min',
  brief:'Prove the ferry had a way out. Photograph 75% of each bank before the tide covers the cut.',
  story:'Rusk told the inquiry the relief gate opened onto solid mud. At low water the morning sun picks out two parallel lines of dredge spoil.',
  lesson:'Descend to 600 ft. Turn north at the south sill and level your wings. The camera starts automatically.',
  detail:'Stay at 300–1,000 ft, under 440 kt and within 25° of level. Each new stretch of water adds one frame. Cross the far sill with 75–89% and choose Accept to keep that strip, or turn back to fill gaps. At 90% or more, crossing finishes the bank automatically. Reach 90% on both to signal the north gate early in Chapter 14.',
  outcome:'The dredge cuts run all the way to the second gate. The ferry had another way out.',
  facts:[['Camera','300–1,000 ft'],['Speed','Under 440 kt'],['Each bank','75% minimum']],
  steps:['Follow the west bank north. Cross the sill with at least 75%.','Down both patrol jets. Stay high until clear of the ridge.','Fly south along the east bank. Reach 90% on both banks for an early gate signal.'],
  start:{pos:[-34500,1060,13500],hdg:65,speed:185,throttle:.47},
  route:[[west,alt,end],[west,alt,-end],[-22900,700,-11400],[-21100,700,-13300],
    [-19100,500,-11500],[east,alt,-end],[east,alt,end]]
};

function prepare(m,s){
  const fixes=Number(!!s.flags.c04)+Number(s.flags.boat==='evidence');
  Object.assign(s,{phase:'approach',left:555-15*m.difficulty,swath:520+fixes*180,
    cue:position(),strips:[new Set(),new Set()],side:0,crossed:false,quiet:1,active:0});
  for(const side of [0,1]){
    for(const z of [-3750,3750])actor(s,'beacon','',[bankX(side,z),0,z]);
  }
  for(const [x,,z] of spec.route)if(Math.abs(z)===end)actor(s,'beacon',z>0?'South sill':'North sill',[x,0,z]);
}

// One exposure per 100 m of new seabed. An orbit over a good frame
// cannot repair a gap several miles away.
const frames=2*end/100,minimum=Math.ceil(.75*frames),precision=.9*frames;
function strip(line){
  let result='';
  for(let k=0;k<frames;k+=15){
    let count=0;
    for(let j=k;j<k+15;j++)if(line.has(j))count++;
    result+=count===15?'▰':count?'◩':'□';
  }
  return result;
}

// On a return pass, show the next stretch of missing film in flight order.
// The strip itself stays in survey order, even when the pilot flies back.
function nextGap(line,along,reverse){
  const step=reverse?-1:1;
  for(let k=Math.floor(along/100);k>=0&&k<frames;k+=step){
    if(!line.has(k))return Math.abs((reverse?k+1:k)*100-along);
  }
  return null;
}

function survey(f,m,s,play,toast,dt){
  const i=s.side,line=s.strips[i],dir=i?1:-1,x=bankX(i,f.pos.z);
  const offset=f.pos.x-x,along=end+dir*f.pos.z;
  const inRun=along>=0&&along<2*end;
  const height=f.pos.y*FT;
  const correction=height>1000?'Descend to 600 ft':height<300?'Climb to 600 ft':
    f.ias>=440?'Slow below 440 kt':Math.abs(offset)>s.swath?'Steer '+(offset>0?'west':'east'):
    Math.abs(f.forward.z)<.84?'Align north or south':Math.abs(f.bank)>25*RAD?'Level wings':'';
  const recording=inRun&&!correction;
  if(recording){
    const frame=Math.floor(along/100);
    if(!line.has(frame)){
      line.add(frame);
      s.preview=strip(line);
    }
  }
  if(along>=2*end&&s.wasInRun)s.crossed=true;
  s.wasInRun=inRun;
  const coverage=line.size/frames;
  const exit=s.crossed&&(!inRun||line.size===frames);
  const choose=exit&&line.size>=minimum&&line.size<precision;
  const complete=exit&&(line.size>=precision||choose&&m.action);
  m.ready=choose&&!complete;m.button=m.ready?'Accept':'';
  const reverse=dir*f.forward.z<0;
  let lead=clamp(along+(reverse?-1800:1800),0,2*end);
  // After an incomplete pass point back at the largest missing stretch.
  if(!inRun){
    let gap=0,longest=0;
    for(let k=0;k<frames;k++){
      gap=line.has(k)?0:gap+1;
      if(gap>longest){
        longest=gap;
        lead=100*(along<0?k-gap+1:k+1);
      }
    }
  }
  if(!inRun&&!line.size&&Math.abs(offset)<2100)lead=along<0?1500:2*end-1500;
  if(along<0&&!s.crossed&&line.size>=minimum)lead=1500;
  m.index=(i?spec.route.length-2:0)+(along>0?1:0);
  const z=dir*(lead-end);
  m.target=s.cue.set(bankX(i,z),alt,z);
  m.aim=coverage;
  m.ratio=(i ? .6 : 0)+.4*coverage;
  const early=!i||s.strips[0].size>=precision;
  const goal=line.size<minimum?'75%':!early?'West below 90%':line.size<precision?'90% early':'90% ✓';
  s.status=Math.floor(coverage*100)+'% · '+goal+' · Tide '+clock(s.left);
  s.label=i?'East bank':'West bank';
  if(choose)m.text=early?'Accept or refly · '+(precision-line.size)+' more for 90%':'Accept · West bank below 90%';
  else if(!inRun&&along<0&&!s.crossed&&line.size>=minimum)m.text='Cross the '+(i?'south':'north')+' sill';
  else if(!inRun)m.text=(line.size?'Fill gap':'Join '+s.label)+' · 600 ft · '+nm(f.pos.distanceTo(m.target));
  else if(correction)m.text='Camera paused · '+correction;
  else if(s.crossed&&line.size<(early?precision:minimum)){
    const gap=nextGap(line,along,reverse);
    m.text=gap===null?'Gaps behind · Turn back at sill':gap>100?'Next gap · '+nm(gap)+' · 600 ft':
      s.preview+' · Filling gap';
  }else m.text=s.preview+' · '+(line.size>=precision||!early&&line.size>=minimum?'Fly to end':line.size>=minimum?
    (precision-line.size)+' more for 90%':'Recording · 600 ft');
  // Require a steady acquisition and a sustained pause before another click.
  if(!recording){s.quiet+=dt;s.active=0}
  else{
    s.active+=dt;
    if(s.quiet>=1&&s.active>=.35&&!complete&&!m.incoming){
      play('select');toast('Camera on · '+(i?'East':'West')+' bank',1.5);
      s.quiet=0;
    }else if(s.quiet<1)s.quiet=0;
  }
  if(!complete)return;
  play('gate');
  if(!i){
    s.phase='battle';s.beat=2;
    toast((line.size>=precision?'West 90% ✓':'West accepted · No early signal')+' · Climb for intercept',3);
    m.action=false;
    startBattle(f,m,s,{range:6900,limit:s.left});
  }else{
    m.done=true;m.ratio=1;
    s.clean=s.strips.every(line=>line.size>=precision);
    s.reward=s.strips.map((line,k)=>(k?'East ':'West ')+line.size+'/150 '+strip(line)).join(' · ')+
      (s.clean?' · The gate crew cleared the ferry to signal the north gate early in Chapter 14.':
        ' · The ferry must wait for soundings. Revisit the gaps before accepting a bank below 90%.');
  }
}

// Compare the terrain under both banked turns before calling a direction.
// Keep that call stable until the pilot is pointing back down the channel.
function returnTurn(f,ground){
  const radius=clamp(f.speed**2/20,900,2400);
  function arc(sign){
    let height=alt,x=f.pos.x,z=f.pos.z;
    for(let step=1;step<=18;step++){
      const heading=f.heading+sign*step*10*RAD;
      x+=radius*10*RAD*Math.sin(heading);
      z-=radius*10*RAD*Math.cos(heading);
      height=Math.max(height,ground(x,z)+300);
      if(-Math.cos(heading)>.85)break;
    }
    return {sign,height,score:height+Math.hypot(x-east,z+end)*.06};
  }
  const left=arc(-1),right=arc(1);
  return left.score<right.score?left:right;
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  s.left-=dt;
  if(s.left<=0){
    const short=minimum-s.strips[s.side].size;
    f.failure='The rising tide covered the cut. '+(s.phase==='battle'?
      'Leave time for the east bank. Climb as soon as the west strip closes.':short>0?
      (s.side?'East':'West')+' bank needed '+short+' more frame'+(short===1?'':'s')+'. Fly level at 600 ft under 440 kt.':
      'Cross the far sill and choose Accept at 75% if time is short.');
    return;
  }
  if(s.phase==='approach'){
    m.target=m.path[0];
    const d=f.pos.distanceTo(m.target);
    s.label='South sill';s.status='Tide '+clock(s.left);
    m.text='Descend to 600 ft · Turn north at sill · '+nm(d);
    if(d>3400)return;
    s.phase='survey';s.beat=1;
    const fix=s.flags.c04?(s.flags.boat==='evidence'?'Book + boat fix':'Book fix'):
      s.flags.boat==='evidence'?'Boat fix':'Survey camera on';
    toast(fix+' · '+s.swath+' m each side of track',4);
  }
  if(s.phase==='survey'&&!s.turn)survey(f,m,s,play,toast,dt);
  if(s.phase==='battle'){
    m.ratio=.4+.1*(2-s.battle.remaining);
    if(!tickBattle(f,m,s,dt,play,toast,ground))return;
    s.phase='survey';s.side=1;s.crossed=false;s.wasInRun=false;s.quiet=1;s.active=0;
    if(f.pos.z<-end&&f.forward.z<.3){
      s.turn=returnTurn(f,ground);
      toast('Ridge ahead · Turn '+(s.turn.sign>0?'right':'left')+' over water',4);
    }else toast('East bank · Join at the north sill',4);
  }else if(!s.turn)return;
  if(s.turn&&f.forward.z<.3&&f.pos.z<-end){
    const {sign,height}=s.turn;
    const target=s.cue.set(f.pos.x-sign*f.forward.z*1400,Math.max(height,500),
      f.pos.z+sign*f.forward.x*1400);
    target.y=Math.max(target.y,ground(target.x,target.z)+300);
    m.index=3;m.target=target;
    s.status='Tide '+clock(s.left);s.label='East bank';
    m.text='Turn '+(sign>0?'right':'left')+' to south · Stay above ridge';
  }else{
    s.turn=null;
    survey(f,m,s,play,toast,dt);
  }
}
export default {spec,prepare,tick};
