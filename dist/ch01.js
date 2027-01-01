import {clamp,FT,NM,position} from './flight.js';
import {actor,nm} from './story-tools.js';
import {visible} from './operations.js';
import {startBattle,tickBattle} from './story-battle.js';

// North up the sound, then a continuous right turn over two ridgelines.
// Measure progress along the transports' track so a slow intercept or a
// missed lead changes where the crew first hears the false clearance.
const turn=24000,radius=9500,exit=turn+Math.PI*radius+1300;
function track(d,y,p=position()){
  const a=clamp((d-turn)/radius,0,Math.PI);
  return p.set(10500-radius*Math.cos(a),y,500-radius*Math.sin(a)+Math.abs(d-turn-a*radius));
}
const spec={
  name:'Open Frequency',call:'',order:'',mode:'Airlift defense',icon:'target',weather:1,duration:'5–8 min',
  brief:'Stop two raiders and guide 100 patients over the North Coast ridges.',
  story:'Lume’s clinics have a few hours of oxygen left. June Vale has a hundred patients aboard two transports and two strangers on her wing. Neither has answered her call.',
  lesson:'Turn right toward Mercy. Aim for 400 kt and close to 1.5 NM in 90 seconds.',
  detail:'The sight switches automatically after each shot. On a missile warning, bank and pull hard, then reacquire. The crews descend if they lose sight of you. Watch their lowest clearance in metres. Earn High road by keeping both transports unharmed and at least 350 m clear. The second crew cuts each rescue lift from 7 seconds to 4 in Chapter 6.',
  outcome:'Both crews make the crossing. Sato checks the plug on her headset.',
  facts:[['Patients','100'],['Missiles','6'],['Lead','3 NM']],
  steps:['Join Mercy within 1.5 NM before the clock runs out.','Press Space or tap Fire on each lock. Stop both raiders before they hit Mercy.','Fly above 12,000 ft and less than 3 NM ahead. Hold visual contact for the last 4 seconds.'],
  start:{pos:[-4100,2620,30700],hdg:24,speed:218,throttle:.61},
  route:[6400,16000,turn,29000,34000,39000,44000,49000,exit].map(d=>track(d,d<turn?2600:4000).toArray())
};

function prepare(m,s){
  s.mercy=actor(s,'bomber','Mercy',track(0,2600));
  s.two=actor(s,'bomber','Mercy Two',track(-280,2660));
  s.two.pos.x+=210;
  Object.assign(s,{phase:'join',d:0,speed:150,cue:position(),label:'Mercy',low:false,visual:0,late:0,minClearance:Infinity});
  m.target=s.mercy.pos;
}

function formation(s,dt,goal,climb){
  s.speed+=clamp(goal-s.speed,-3*dt,3*dt);
  s.d+=dt*s.speed;
  const {mercy,two,d}=s;
  track(d,mercy.pos.y+climb*dt,mercy.pos);
  const a=clamp((d-turn)/radius,0,Math.PI);
  mercy.hdg=two.hdg=a;
  mercy.pitch=two.pitch=Math.atan2(climb,s.speed);
  mercy.bank=two.bank=Math.atan(s.speed**2/(9.81*radius))*clamp(Math.min(d-turn,Math.PI*radius+turn-d)/500);
  two.pos.set(210*Math.cos(a)-280*Math.sin(a),60,210*Math.sin(a)+280*Math.cos(a)).add(mercy.pos);
}

function lead(f,m,s,dt,ground,toast){
  const p=s.mercy.pos,a=s.mercy.hdg,range=f.pos.distanceTo(p);
  const ahead=(f.pos.x-p.x)*Math.sin(a)-(f.pos.z-p.z)*Math.cos(a);
  const high=f.pos.y*FT>=12000;
  const linked=high&&ahead>0&&range<3*NM&&visible(p,f.pos,ground);
  // The forged clearance remains on the rescue frequency. With Falcon
  // in sight the crews mirror its climb instead, matching pace in the turn.
  const goal=linked?clamp(173+(ahead-2200)*.014,145,205):128;
  const climb=linked?clamp((Math.min(f.pos.y,4000)-p.y)*.4,0,28):s.d>=exit?0:-15;
  s.visual=linked?s.visual+dt:0;
  formation(s,dt,goal,climb);
  m.index=2+Math.floor(clamp((s.d-turn)/5000,0,6));
  m.target=track(s.d+5900,4080,s.cue);
  s.label='Lead Mercy';
  // Show the lower of the two clearances. The trailing transport crosses
  // each crest later and can miss the margin even after Mercy clears it.
  const q=s.two.pos;
  const clearance=Math.min(p.y-ground(p.x,p.z),q.y-ground(q.x,q.z));
  s.minClearance=Math.min(s.minClearance,Math.floor(clearance));
  s.status=(linked?'Visual ':'Mercy ')+nm(range)+' · '+Math.floor(clearance)+' m clear';
  const speed=ahead<900?380:ahead>4100?250:290;
  m.text=!high?'Climb above 12,000 ft · '+(s.westClear&&ahead>2000?'250 kt':'Follow lead cue'):
    range>=3*NM||ahead<=0?'Get ahead of Mercy · Stay within 3 NM':
    !linked?'Ridge blocks sight · Rejoin Mercy':
    (s.d<36500?'West':'East')+' ridge · 12,000 ft+ · '+speed+' kt · '+nm(Math.max(0,exit-s.d));
  if(!linked){
    m.warning=s.d>=exit?'Mercy level · Rejoin':s.visualSeen?'Visual lost · Mercy descending':'False clearance · Mercy descending';
    if(range>=3*NM&&ahead>0){
      // Aiming at the descending transport would also pull the pilot
      // below the altitude needed to reestablish visual contact.
      m.target=s.cue.copy(p).setY(4080);s.label='Rejoin high';m.text='Circle back · 12,000 ft+ · Within 3 NM';
    }
  }else if(!s.visualSeen){
    s.visualSeen=true;
    toast('Visual contact · Mercy climbing');
  }else if(s.d>=36500&&!s.westClear){
    s.westClear=true;
    toast('West ridge clear · Follow the turn');
  }
  if(clearance<65){
    f.failure='Mercy ran out of room over the ridge. Fly ahead within 3 NM above 12,000 ft to lead the climb.';
    return;
  }
  if(clearance<350&&!s.low){
    s.low=true;
    if(!s.battle.escortHits)toast('Below 350 m · Inspection due · Keep leading');
  }
  if(clearance<650){
    m.warning=linked?'LOW CLEARANCE · HOLD HIGH':'MERCY LOW · REJOIN HIGH';
  }
  // Beyond the crest, continue straight and level for a short rejoin.
  // Count uninterrupted visual time on approach as well as in the extension.
  if(exit-s.d<2600&&linked)m.text='Hold lead · '+speed+' kt · '+(s.visual<4?
    'Visual '+Math.floor(s.visual)+'/4 s':'Handoff in '+nm(Math.max(0,exit-s.d)));
  if(s.d>=exit){
    if(s.visual<4){
      s.late+=dt;
      s.status='Handoff · '+Math.ceil(45-s.late)+' s · Mercy '+nm(range);
      if(s.late>=45)f.failure='Missed the handoff. Lead Mercy within 3 NM above 12,000 ft for four seconds.';
      return;
    }
    m.warning='';
    m.done=true;s.clean=!s.battle.escortHits&&!s.low;
    const reason=[s.battle.escortHits?'Mercy took a hit':'',s.low?'Clearance fell to '+s.minClearance+' m (350 m required)':''].filter(Boolean);
    s.reward='All 100 patients safe. '+(s.clean?
      'Both transports came through untouched with '+s.minClearance+' m to spare. June can send a second crew for 4-second lifts in Chapter 6.':
      reason.join('. ')+'. Inspection holds one crew back. Each lift takes 7 seconds in Chapter 6.');
    m.text='Airlift clear · 100 safe';
  }
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  if(s.phase==='lead')lead(f,m,s,dt,ground,toast);
  else{
    formation(s,dt,s.phase==='join'?150:122,0);
    if(s.phase==='join'){
      const range=f.pos.distanceTo(s.mercy.pos);
      m.text='Join Mercy within 1.5 NM · '+nm(range);
      const left=90-s.d/150;
      const closure=dt&&s.lastRange!=null?(s.lastRange-range)/dt:0;
      s.lastRange=range;
      const late=left<80&&closure*(left-5)<range-1.5*NM;
      s.status='Join 1.5 NM · '+Math.ceil(left)+' s · 400 kt';
      if(late)m.warning=closure<=0?'Turn toward Mercy':'Accelerate · Join at risk';
      if(range<1.5*NM){
        s.phase='fight';s.beat=1;m.index=1;
        // Put both threats in range during the first intercept. A delayed
        // response still gives the pair a firing window on Mercy.
        startBattle(f,m,s,{count:2,escort:s.mercy,escortHP:3,limit:125,bearing:0,range:8100,
          spacing:1250,firstShot:10.5,followUp:8});
      }else if(s.d>13500)f.failure='Mercy was forced down. Turn toward the transports and close at 350 kt or faster.';
    }
    if(s.phase==='fight'){
      const hits=s.battle.escortHits;
      const clear=tickBattle(f,m,s,dt,play,toast,ground);
      if(!hits&&s.battle.escortHits)toast('Mercy hit · Crew needs inspection');
      if(!s.battle.launches)s.status='On missile alert · Bank and pull hard';
      if(clear){
        s.phase='lead';s.beat=2;
        lead(f,m,s,0,ground,toast);
        if(!s.visualSeen)toast('Reject descent · Lead above 12,000 ft');
      }
    }
  }
  m.ratio=m.done?1:clamp(s.d/exit,0,.99);
}
export default {spec,prepare,tick};
