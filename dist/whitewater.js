import {along,bendAhead,canyon,direction,gateHalfWidth,gateStations,insert,nearest,passFloor,passLimit} from './pass.js';
import {clamp,DEG,position} from './flight.js';
import {transmit,visible} from './operations.js';
import {clock,facing} from './story-tools.js';

const spec={
  name:'Whitewater',call:'',icon:'clock',mode:'Courier race',duration:'3:55',weather:0,
  brief:'Beat 3:55 through 16 river gates. Photograph all three timing boards for the ribbon.',
  story:'The thaw washed out the timing hut. The couriers still swear their delivery record stands. The marshal will take a photo of each board as proof.',
  order:'Marshal · Three fifty-five to beat. First photo at gate three.',
  detail:'Cross between the posts below 650 ft over the river or the race ends. Brake before bends and push to 330 kt on straights. Each missed photo adds 12 seconds and costs the ribbon. Keep the camera steady within your bank limit. Easy 36° for 0.4 s · Medium 30° for 0.55 s · Hard 25° for 0.7 s · Certain Death 21° for 0.8 s.',
  lesson:'Level out and aim at the camera icon. Press Space or tap Photo on green, or risk waiting for Close-up. Each close-up halves focus time at the next timing board.',
  facts:[['Gates','16'],['Photos','3 · 10 · 15'],['Record','3:55']],
  steps:['Follow the small diamond left. Photograph gate 3 before the hairpin.','Duck under the wires. Level out early for the brief shot at gate 10.','Photograph gate 15, then sprint through gate 16.'],
  outcome:'The river pilots owe you a round.',
  start:insert,route:canyon,boards:[3,10,15]
};
function prepare(m,s){
  s.photos=0;s.penalty=0;s.steady=0;s.board=false;s.label='Gate 1';
  s.closeUps=0;s.fastBoard=0;
  s.missed=[];
  s.bankLimit=[36,30,25,21][m.difficulty];
  s.hold=[.4,.55,.7,.8][m.difficulty];
}

// Distance along the river. The turn at 10 cuts the sight line early,
// while the straight at 15 lets the pilot wait almost to the posts.
const closeRange={3:730,10:870,15:450};
function photograph(f,m,s,dt,ground,play,toast,offCourse,hold){
  const bank=s.bankLimit,gate=m.index+1;
  const toClose=gateStations[m.index]-m.station-(closeRange[gate]??0);
  const wasReady=s.steady>=hold;
  const cue=offCourse||(Math.abs(f.bank)*DEG>bank?'Bank ≤'+bank+'° for '+hold+' s':
    facing(f,m.target)<.97?'Aim at board':
    !visible(f.pos,m.target,ground)?'Board obscured':'');
  s.steady=cue?0:Math.min(hold,s.steady+dt);
  m.aim=s.steady/hold;
  m.button='Photo';m.ready=m.aim>=1;
  if(m.ready&&!wasReady)play('locked');
  m.text=cue||(m.ready?'Take photo':'Hold '+hold+' s · '+Math.floor(100*m.aim)+'%');
  if(m.ready&&!s.bonus)m.text+=toClose>0?' · Close-up in '+Math.ceil(toClose/10)*10+' m':' · Close-up';
  if(m.action&&m.ready){
    let feedback='Board '+gate+' photographed';
    if(s.bonus)m.order.progress++;
    else{
      s.photos++;
      if(toClose<=0){
        s.closeUps++;
        s.fastBoard=spec.boards.find(n=>n>gate)||0;
        feedback='Close-up '+s.closeUps+'/3'+(s.fastBoard?' · Half focus time at gate '+s.fastBoard:'');
      }
    }
    s.board=false;
    m.button='';m.ready=false;m.aim=0;
    play('select');toast(feedback,2.3);
    m.text='Photo saved';
  }
}
// Scale the clean passPilot run to the couriers' 3:55, preserving bend times.
const splits={5:61.45,11:137.6333,15:208.25},referenceTime=220.8833;
const entry=position(),exit=position();
// Intersect the current flight path with the gate plane. A wide aircraft
// already cutting back through the posts needs no further correction.
function gateCue(f,m){
  const at=gateStations[m.index];
  if(at-m.station>350)return '';
  const d=direction(at,entry),v=f.forward;
  const dx=m.target.x-f.pos.x,dz=m.target.z-f.pos.z;
  const closing=d.x*v.x+d.z*v.z;
  if(closing<=0)return 'Turn toward gate';
  const travel=(d.x*dx+d.z*dz)/closing;
  if(f.pos.y+travel*v.y>passFloor(at)+198)return 'Descend below 650 ft';
  const right=((travel*v.z-dz)*d.x-(travel*v.x-dx)*d.z)/Math.hypot(d.x,d.z);
  if(Math.abs(right)<=gateHalfWidth)return '';
  return right>0?'Right edge · Steer left':'Left edge · Steer right';
}
function tick(f,m,dt,play,toast,ground,s){
  const {station,offset}=nearest(f.pos),height=f.pos.y-passFloor(station);
  m.station=station;
  const bend=bendAhead(station);
  m.bend=bend?.[1]||0;
  m.brakeCue=m.bend&&f.ias>m.bend+12?'Brake to '+m.bend+' kt':'';
  m.lead=along(station+clamp(f.speed*(bend?3.05:3.6),350,680),m.lead);
  direction(station+130,entry);direction(station+880,exit);
  const arc=entry.x*exit.z-entry.z*exit.x;
  m.text=m.brakeCue||(Math.abs(arc)<.13?'Straight':arc<0?'Left bank':'Right bank');
  if(station>=gateStations[m.index]){
    if(offset>gateHalfWidth||height>198){
      f.failure='Missed gate '+(m.index+1)+'. '+(height>198?'Stay below 650 ft over the river.':'Cross between the markers.');
      return;
    }
    if(s.board&&s.bonus){
      toast('Survey missed · No time penalty',2);
      play('gate');
    }else if(s.board){
      s.penalty+=12;
      s.missed.push(m.index+1);
      play('alert');toast('Missed photo '+(m.index+1)+' · +12 s',2.5);
    }else play('gate');
    m.index++;
    if(m.index===s.fastBoard)s.fastBoard=0;
    if(splits[m.index]){
      const gap=splits[m.index]*passLimit/referenceTime-f.time-s.penalty;
      s.split=Math.abs(gap).toFixed(1)+' s '+(gap>=0?'ahead':'behind');
      s.splitUntil=f.time+4;
    }
    m.target=m.path[m.index]||null;
    s.bonus=m.order?.code==='survey'&&!m.order.missed&&[5,12].includes(m.index+1);
    s.steady=0;s.board=s.bonus||spec.boards.includes(m.index+1);
    s.label='Gate '+(m.index+1);
    if(m.index===2)transmit(m,f,'Marshal · Board ahead. Take the shot before you roll left.');
    if(m.index===5)transmit(m,f,'Marshal · Wires across the gorge. Duck under the span.');
    if(m.index===9)transmit(m,f,'Marshal · Next board at ten. Catch it between turns.');
    if(m.index===14)transmit(m,f,'Marshal · Last photo ahead. Then give it everything.');
  }
  const remaining=passLimit-f.time-s.penalty;
  s.status=m.index+'/16 · '+s.photos+'/3 photos · '+clock(remaining);
  if(f.time<s.splitUntil)s.status+=' · '+s.split;
  if(remaining<=0){
    f.failure='The couriers beat you.'+(s.penalty?' Missed photos at '+s.missed.join(', ')+' added '+s.penalty+' seconds.':' Build speed on the straights.');
    return;
  }
  if(!m.target){
    m.done=true;m.lead=null;m.ratio=1;m.text='Finish';s.label='Finish';
    s.clean=s.photos===spec.boards.length;
    s.reward=remaining.toFixed(1)+' s ahead of the couriers. '+(s.clean?'All three boards on film.':'Missed photo at gate '+s.missed.join(', ')+'.');
    s.reward+=s.closeUps===spec.boards.length?' Perfect set of three close-ups!':' Close-ups '+s.closeUps+'/3.';
    return;
  }
  m.ratio=station/gateStations.at(-1);
  const offCourse=offset>158?'Return to river':height>198?'Descend below 650 ft':'';
  const fast=s.fastBoard===m.index+1,hold=fast?s.hold/2:s.hold;
  if(s.board&&gateStations[m.index]-station<=1550){
    photograph(f,m,s,dt,ground,play,toast,offCourse,hold);
    if(m.brakeCue)m.text+=' · '+m.brakeCue;
  }else if(offCourse)m.text=offCourse;
  else if(s.board)m.text+=(fast?' · Quick focus ≤':' · Photo ≤')+s.bankLimit+'° for '+hold+' s';
  const correction=gateCue(f,m);
  if(correction)m.text=correction+(m.ready?' · Take photo':'');
}
export default {spec,prepare,tick};
