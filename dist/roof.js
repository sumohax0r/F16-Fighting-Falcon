import {clamp,NM} from './flight.js';
import {transmit,visible} from './operations.js';
import {actor,clock,facing,nm} from './story-tools.js';

const roof=[175,79,-21375],ridge=[-5800,2640,-22100],haven=[-3100,135,-17200];
const firstTransit=78,secondTransit=60,boarding=18,liftLimit=355;
const spec={
  name:'Twelve on the Roof',call:'',icon:'eye',duration:'6–9 min',mode:'Rescue escort',weather:3,
  brief:'Mark Bell Station and escort two helicopter lifts.',
  story:'The keeper counts twelve on the roof. Mercy Six has six seats. Dispatch says the station is empty.',
  order:'Follow the inlet north. Find the keeper’s lamp.',
  detail:'Point at the roof inside 2.7 NM and mark it. Climb west through the ridge marker to draw the patrol away. Stay within 3 NM of the helicopter. After the last six board, lead the crew home over the inlet at 10,000 ft or higher. After a wave-off, hold the lamp in view for four seconds. Two relief crews are available.',
  outcome:'Twelve people are safe. The keeper has a second manifest.',
  facts:[['Call sign','Mercy Six'],['Seats','6 per lift'],['Cover','3 NM']],
  lesson:'Aim at the lamp and tap Mark or press Space.',
  steps:['Mark the keeper’s lamp','Draw patrols over the ridge','Cover both lifts and lead the last one home'],
  start:{pos:[-3350,1190,-13300],hdg:3,speed:171,throttle:.48},
  route:[roof,ridge,haven,roof,ridge,[haven[0],3048,haven[2]]]
};

function prepare(m,s){
  const [x,y,z]=roof;
  s.station=actor(s,'station','Bell Station',[x,y-14,z]);
  s.heli=actor(s,'heli','Mercy Six',haven);
  s.jets=Array.from({length:[1,1,2,3][m.difficulty]},(_,i)=>
    actor(s,'fighter','Patrol '+(i+1),[-6800,2780,-19800],true));
  s.sites=[[-5100,1258,-21000],[1700,923,-20300]].slice(0,[0,1,1,2][m.difficulty])
    .map(p=>actor(s,'launcher','SAM',p,true));
  Object.assign(s,{saved:0,phase:'mark',hold:0,board:0,diversions:0,radar:0,leg:0,away:0,wait:0,limit:liftLimit,cleared:false});
  s.jets.forEach(j=>j.hidden=true);
}

// Fly the bend over open water, descending only on the final stretch.
function fly(s){
  const h=s.heli,p=h.pos,back=s.phase==='out',u=s.leg;
  const [x,y,z]=u<.62?haven:[-1700,165,-20500];
  const [a,b,c]=u<.62?[-1700,165,-20500]:[roof[0],s.station.pos.y+18,roof[2]];
  const t=u<.62?u/.62:(u-.62)/.38;
  p.set(x+(a-x)*t,y+(b-y)*t,z+(c-z)*t);
  h.hdg=Math.atan2(a-x,z-c)+(back?Math.PI:0);
}

function patrol(f,m,s,dt){
  const p=m.path[1];
  for(const [i,j] of s.jets.entries()){
    j.hidden=s.phase!=='draw'||(s.saved?i===0:i>0);
    if(j.hidden)continue;
    const a=f.time*.105+i*.42;
    j.pos.set(p.x+1900*Math.sin(a),p.y+150+i*80,p.z+1900*Math.cos(a));
    j.hdg=Math.PI/2-a;j.bank=-.72;
  }
  // Only one launcher can track. Leaving its bubble bleeds off the lock.
  const close=s.sites.some(site=>f.pos.distanceTo(site.pos)<1950);
  const before=s.radar;
  s.radar=clamp(before+dt*(close?1/(23-m.difficulty*3):-.28));
  if(s.radar>=1)f.failure='SAM intercept. Climb above 11,000 ft to clear the launchers.';
  else if(close){
    m.warning=(s.radar>.72?'MISSILE':s.radar>.32?'LOCK':'SCAN')+' · Climb to 11,000 ft';
    if(!before||before<=.32&&s.radar>.32||before<=.72&&s.radar>.72)
      transmit(m,f,'Kite · Break high! Climb through eleven thousand, then rejoin.');
  }
  return close;
}

function liftStatus(s){
  return s.saved+' / 12 safe'+(s.saved===12?'':' · Squall '+clock(s.limit-s.wait));
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  const second=s.saved===6,h=s.heli,offset=second?3:0;
  const transit=second?secondTransit:firstTransit;
  m.warning='';
  if(!s.placed){
    for(const a of [s.station,...s.sites])a.pos.y=ground(a.pos.x,a.pos.z);
    m.path[0].y=m.path[3].y=s.station.pos.y+14;
    s.placed=true;
  }
  const evading=patrol(f,m,s,dt);
  if(evading)dt=0;
  s.wait+=dt;
  s.status=liftStatus(s);
  if(s.wait>s.limit){
    f.failure='The squall closed the inlet. '+s.saved+' of twelve reached shelter.';
    return;
  }
  if(s.phase==='mark'||s.phase==='lamp'){
    const recovery=s.phase==='lamp';
    m.index=offset;m.target=m.path[offset];
    const d=f.pos.distanceTo(m.target);
    const sight=d<=5000&&facing(f,m.target)>.88&&visible(f.pos,m.target,ground);
    s.label=recovery?'Keeper’s lamp':'Bell Station';
    s.hold=clamp(s.hold+dt*(sight?(recovery?.25:1):-1));
    m.aim=s.hold;
    m.text=(recovery?(sight?'Hold lamp · '+(Math.ceil((1-s.hold)*40)/10).toFixed(1)+' s':
      'Find lamp inside 2.7 NM'):'Mark roof inside 2.7 NM')+' · '+nm(d);
    if(!recovery){m.button='Mark';m.ready=sight&&s.hold===1&&!evading;}
    if(!evading&&(recovery?s.hold===1:m.ready&&m.action)){
      s.phase=!recovery&&(!second||s.jets.length>1)?'draw':'in';
      s.hold=0;s.away=0;
      transmit(m,f,s.phase==='draw'?'Kite · Pull them west. Cross the ridge above eight thousand.':
        recovery?'Relief · Lamp in sight. We have the lift.':h.label+' · Turning back for the last six.');
    }
  }else if(s.phase==='draw'){
    m.index=offset+1;m.target=m.path[m.index];s.label='West ridge';
    const d=f.pos.distanceTo(m.target);
    m.text='Draw patrol west · 8,000 ft+ · '+nm(d);
    if(!evading&&d<1550&&f.pos.y>=2440){
      s.phase='in';
      transmit(m,f,'Kite · They followed us. Circle within three miles of the helo.');
    }
  }else{
    m.index=offset+2;m.target=h.pos;s.label=h.label;
    const leading=second&&s.phase==='out';
    const d=f.pos.distanceTo(h.pos),outside=!leading&&d>5556;
    const grace=38-4*m.difficulty;
    s.away=Math.max(0,s.away+dt*(outside?1:-2));
    if(s.away>=grace){
      if(s.diversions>=2){
        f.failure='Relief crew lost contact. Stay within 3 NM of the helicopter.';
        return;
      }
      s.diversions++;s.phase='lamp';s.hold=s.away=s.leg=s.board=0;
      // A late wave-off can leave less time than the automatic flight alone.
      // Reserve a round trip plus 90 seconds to find the lamp and clear the inlet.
      s.limit=Math.max(s.limit,s.wait+2*transit+boarding+90);
      s.status=liftStatus(s);
      transmit(m,f,h.label+' · Waving off. Hold the lamp in sight. '+s.saved+' safe.',6);
      h.label='Relief';fly(s);
      m.index=offset;m.target=m.path[offset];s.label='Keeper’s lamp';
      m.text='Find lamp inside 2.7 NM · '+nm(f.pos.distanceTo(m.target));
      m.ratio=s.saved/12;
      return;
    }
    m.text=outside?'Rejoin within 3 NM · '+Math.ceil(grace-s.away)+' s · '+nm(d):
      (s.phase==='in'?'Cover approach':s.phase==='board'?'Boarding '+Math.floor(s.board/3)+' / 6':'Cover departure')+' · '+nm(d);
    if(s.phase==='board'){
      const previous=s.board;
      s.board+=dt;
      if(previous<7&&s.board>=7)transmit(m,f,second?'Keeper · Eleven. One more. Raise your hand, lad.':'Dispatch · Bell Station is empty. Cancel rescue.');
      if(s.board>=boarding){
        s.phase='out';
        transmit(m,f,h.label+(second?' · Last six aboard. Lead us over the inlet above ten thousand.':
          ' · I count six aboard and six still waving.'),6);
      }
    }else{
      if(leading){
        const inlet=m.path[m.index];
        const range=Math.hypot(f.pos.x-inlet.x,f.pos.z-inlet.z);
        if(!s.cleared&&!evading&&range<=1.2*NM&&f.pos.y>=inlet.y){
          s.cleared=true;
          transmit(m,f,h.label+' · Inlet clear. We’re coming through.');
        }
        if(!s.cleared){
          m.target=inlet;s.label='Inlet';
          m.text='Cross within 1.2 NM · 10,000 ft+ · '+nm(range);
        }else m.text='Inlet clear · Landing in '+Math.ceil(s.leg*secondTransit)+' s';
      }
      // On the faster return run the crew holds over water until the inlet is clear.
      const floor=leading&&!s.cleared?.38:0;
      s.leg=Math.max(floor,clamp(s.leg+dt*(s.phase==='in'?1:-1)/transit));
      fly(s);
      if(s.leg===1){s.phase='board';s.board=0;}
      if(s.leg===0&&s.phase==='out'){
        s.saved+=6;
        if(second){
          m.done=true;s.clean=s.flags.mercy=!s.diversions;
          s.reward=s.clean?'Both lifts came straight home. Mercy can assist later.':'The relief crew brought everyone home.';
          transmit(m,f,'Keeper · All twelve accounted for. Now look at this ferry list.');
        }else{
          s.phase='mark';s.wait=s.away=0;s.limit=liftLimit;
          transmit(m,f,'Keeper · Six safe. I’m flashing the lamp again. Mark us.');
        }
        s.status=liftStatus(s);
      }
    }
  }
  const part={mark:0,lamp:0,draw:.08,in:.16+.36*s.leg,board:.52+.12*s.board/boarding,out:1-.36*s.leg};
  m.ratio=m.done?1:s.saved/12+part[s.phase]/2;
}
export default {spec,prepare,tick};
