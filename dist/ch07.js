import {clamp,FT,NM,position} from './flight.js';
import {actor,nm} from './story-tools.js';
import {startBattle,tickBattle} from './story-battle.js';

const speed=154,alt=3900,axis=44800,radius=3400,turn=145;
const bend=-2000-speed*turn,west=bend-radius,exit=18500;
const spec={
  name:'A Hand Raised',call:'',order:'',mode:'Surrender escort',icon:'eye',weather:0,duration:'5–7 min',
  brief:'Spot the surrender signal over Needle Peaks. Protect the pilot from two interceptors and escort him west.',
  story:'Three Palisade aircraft are flying north under a single clearance. One pilot has stripped his rails. An order bearing Sato’s seal calls for all three to be shot down.',
  lesson:'Hold fire. Close at 400 kt. Fly directly behind the jet that dips twice, within 1 NM at 10,000–11,000 ft for 1.5 seconds.',
  detail:'The signal repeats until the split. Slow to 250 kt as you answer. Climb to 12,800 ft. For an early bearing, hold the marked spot 0.3 NM off Lev’s wing for 3 seconds. Follow him west and use Space or Fire against the interceptors. Descend with Lev to 7,700 ft. Stay within 1.5 NM and 1,000 ft of him.',
  outcome:'Lev Arden brings the survey route across the ridge. He knows who built the relays.',
  facts:[['Signal','Two dips'],['Reply','10,000–11,000 ft'],['Escort','250 kt']],
  steps:['Answer the double dip before the split at 2:25','Turn west with Lev and stop both interceptors','Cross the ridge in formation with Lev'],
  start:{pos:[axis,alt,5800],hdg:0,speed:250,throttle:.66},
  route:[[axis,alt,-2000],[axis,alt,bend],[axis-radius,alt,west],[exit,2350,west-3300]]
};

function prepare(m,s){
  s.tracks=['One','Two','Three'].map((label,i)=>actor(s,'fighter',label,[axis+1000*(i-1),alt,-2000]));
  s.lev=s.tracks[Math.floor(Math.random()*3)];
  s.phase='read';s.t=0;s.reply=0;s.mistakes=0;
  s.center=position(...spec.route[0]);
  s.cue=s.center.clone();
  s.cue.y=3200;
  m.target=s.cue;
}

// Fly the two dips in world space so they read even at icon scale.
// Keep the reply cue below even the lowest point of Two's dip.
function approach(f,m,s,dt,toast){
  const t=s.t;
  s.center.z=-2000-speed*t;
  s.cue.z=s.center.z;
  const distance=f.pos.distanceTo(s.center);
  if(!s.beat&&distance<4700)s.beat=1;
  const cycle=(t-32)%32;
  const angle=cycle>0&&cycle<24?cycle*Math.PI/6:0;
  for(const a of s.tracks){
    a.pos.z=s.center.z;
    if(a===s.lev){
      a.pos.y=alt-145*(1-Math.cos(angle));
      a.pitch=Math.atan2(-145*Math.PI/6*Math.sin(angle),speed);
    }
  }
  const gap=f.pos.z-s.center.z,feet=f.pos.y*FT;
  const tail=s.tracks.find(a=>Math.abs(f.pos.x-a.pos.x)<400);
  const aligned=gap>40&&gap<=NM&&f.forward.z<-.9&&feet>=10000&&feet<=11000;
  if(tail!==s.tail){s.reply=0;s.tail=tail}
  s.reply=aligned&&tail&&s.beat&&tail!==s.rejected?s.reply+dt:0;
  s.label='Palisade';
  s.status=(turn-t<=30?'Split in '+Math.max(0,Math.ceil(turn-t))+' s':'Hold fire')+
    ' · '+(gap===0?'Abeam':nm(Math.abs(gap))+(gap<0?' ahead':' trail'));
  m.text=gap<=40?'Brake · Let the jets pass':
    !s.beat?'Close at 400 kt · Watch for two dips':
    gap>3000?'Watch for two dips · Follow that jet':
    tail&&tail===s.rejected?'Wrong tail · Slide behind the double dip':
    gap>NM?'Trail the double dip · Close to 1 NM · 320 kt':
    'Trail '+(tail?tail.label:'dip')+' · 10,000–11,000 ft · Hold 1.5 s';
  m.aim=clamp(s.reply/1.5);
  m.ratio=.23*clamp(1-distance/7800);
  if(s.reply>=1.5-1e-9){
    if(tail===s.lev){
      s.phase='join';tail.label='Lev';m.target=tail.pos;
      s.side=tail.pos.x<axis?-1:1;
      s.station=0;
      toast('Surrender accepted · Climb to 12,800 ft');
    }else{
      s.rejected=tail;s.mistakes++;s.reply=0;
      toast('Armed jet · Change tails and watch for two dips');
    }
  }
  if(t>=turn&&s.phase==='read')f.failure='The flight split over the ridge. Answer the double dip below that tail before the turn.';
}

function move(s,dt){
  const a=s.lev,t=s.t,p=a.pos;
  const u=Math.max(0,(t-turn)*speed/radius),arc=Math.min(u,Math.PI/2);
  p.x=a.origin-radius*(1-Math.cos(arc)+u-arc);
  p.z=-2000-speed*Math.min(t,turn)-radius*Math.sin(arc);
  // Drop into the saddle north of the high ground. Ease into the
  // heading change at both ends, then level out for a late rejoin.
  const length=32000-exit;
  const run=clamp((32000-p.x)/length);
  const shift=(1-Math.cos(Math.PI*run))*.5;
  const slope=.5*Math.PI*Math.sin(Math.PI*run)/length;
  p.z-=3300*shift;
  const dy=clamp(alt-1550*shift-p.y,-30*dt,30*dt);
  p.y+=dy;a.pitch=Math.atan2(dy,speed*dt);
  a.hdg=-arc+Math.atan(3300*slope);
  a.bank=-.62*clamp(Math.min(arc,Math.PI/2-arc)*6);
  if(run>0&&run<1)a.bank=.21*Math.cos(Math.PI*run);
  // The armed pair keeps north, clear of the turn.
  for(const other of s.tracks)if(other!==a){
    other.pos.z=-2000-speed*t;
    other.hidden=t>turn+75;
  }
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  s.t+=dt;
  if(s.phase==='read'){
    approach(f,m,s,dt,toast);
    if(s.phase==='join')s.lev.origin=s.lev.pos.x;
    return;
  }
  move(s,dt);
  const a=s.lev,p=a.pos,d=f.pos.distanceTo(p);
  const file=s.flags.c05;
  if(s.phase==='join'&&p.x<37000){
    s.phase='fight';s.beat=2;
    startBattle(f,m,s,{count:2,escort:a,bearing:-Math.PI/2,range:file?10500:7800,firstShot:file?21:10.2,limit:133});
    if(file){
      for(const jet of s.battle.jets)jet.label=jet.label.replace('Raider','Palisade');
      toast('Tail file matched · Early intercept fix');
    }
  }
  if(s.phase==='fight'){
    m.index=2;m.ratio=.5+.23*(1-s.battle.remaining/2);
    if(!tickBattle(f,m,s,dt,play,toast,ground))return;
    s.phase='cross';
  }
  const cross=s.phase==='cross',level=Math.abs(p.y-f.pos.y)*FT<=1000;
  const together=d<=1.5*NM&&f.forward.x<-.7&&level;
  m.index=cross?3:1;m.target=p;s.label='Lev';m.aim=clamp(1-d/(3*NM));
  s.status='Lev · '+nm(d);
  m.ratio=cross?.74+.25*clamp((37000-p.x)/(37000-exit)):.25+.24*clamp(s.t/210);
  m.text=d>1.5*NM?'Rejoin Lev · Close within 1.5 NM':
    !cross?(s.t<turn?'Trail Lev · 250 kt · 12,800 ft':'Follow Lev west · 250 kt · 12,800 ft'):
    !level?'Match Lev ±1,000 ft · '+Math.round(p.y*FT/100)*100+' ft':
    !together?'Turn west with Lev · Heading 270':
    p.x<32000&&p.x>exit?'Descend with Lev to 7,700 ft · 250 kt':
    'Escort west · 250 kt · Ridge '+nm(Math.max(0,p.x-exit));
  if(!cross&&d>9500)f.failure='Lev lost sight of his escort before the intercept.';
  if(!cross&&s.t<turn&&!s.fix){
    const side=s.side<0?'left':'right',gap=f.pos.z-p.z;
    const offset=(f.pos.x-p.x)*s.side;
    const onWing=gap>40&&gap<=1500&&Math.abs(offset-560)<=250&&level&&f.forward.z<-.9;
    s.station=onWing?s.station+dt:0;
    m.target=s.cue.copy(p);
    m.target.x+=560*s.side;
    s.label='Lev’s '+side;
    s.status='West turn in '+Math.ceil(turn-s.t)+' s · Lev '+nm(d);
    m.aim=clamp(s.station/3);
    m.text=gap<=40?'Brake · Drop behind Lev':
      gap>1500?'Close behind Lev · Within 0.8 NM':
      !level?'Match 12,800 ft · Take Lev’s '+side+' wing':
      'Hold 0.3 NM '+side+' of Lev for 3 s · 250 kt';
    if(s.station>=3-1e-9){
      s.fix=true;
      toast('On station · Two contacts bearing 270°');
    }
  }else if(!cross&&s.fix){
    s.status='Two contacts 270° · Lev '+nm(d);
  }
  if(cross){
    s.formation=together?(s.formation||0)+dt:0;
    m.aim=clamp(s.formation/8);
    if(s.formation>=8-1e-9&&!s.confirmed){
      s.confirmed=true;
      toast('In formation · Hold through the ridge');
    }
    s.status='Lev '+nm(d)+' · '+(s.formation>=8-1e-9?'In formation':'Formation '+Math.floor(s.formation)+'/8 s');
  }
  if(cross&&p.x<=exit&&together){
    m.done=true;m.ratio=1;
    s.clean=!s.mistakes&&!s.battle.escortHits&&s.formation>=8-1e-9;
    s.reward=s.clean?'Lev crossed unhurt. The inquiry has a Palisade witness.':
      s.battle.escortHits?'Lev made it across in a damaged jet. His survey notes survived.':
      s.mistakes?'After a false approach you found Lev and brought him across.':
      'Lev crossed safely. Hold formation for eight seconds through the ridge for Salute.';
  }else if(cross&&p.x<7500)f.failure='Lev crossed the patrol line alone. Fly west within 1.5 NM and 1,000 ft of Lev.';
}
export default {spec,prepare,tick};
