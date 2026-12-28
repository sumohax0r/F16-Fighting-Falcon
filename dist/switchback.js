import {along,nearest,passFloor,insert,bendAhead,direction} from './pass.js';
import {position,clamp,FT} from './flight.js';
import {transmit} from './operations.js';
import {crossingSpecs} from './crossings.js';
import {actor,clock} from './story-tools.js';

// Windows follow the river's winding centreline. A jet on the far side of
// a ridge can't count two packets even when the bends are close together.
const stations=[2440,5150,8750,11200,14400,16900,20500,24600,29000,33300];
const heights=[110,135,105,84,115,144,125,108,132,105];
const lines=[
  'Scout · Heard you! Follow the left bank to the bend.',
  'Medic · The avalanche cut the road. We’re on foot now.',
  'Lines crew · Cables ahead. Stay low under the sag.',
  'Scout · Hard right. I can see your wing through the mist.',
  'Driver · The bridge is still standing. Take the high window.',
  'Engineer · Clear of the bridge. The other team can hear us.',
  'Medic · We’ve got the stretcher over the ice.',
  'Scout · Left wall dropped away. Right turn after the notch.',
  'Engineer · Last packet ahead. Let me hear the count.',
  'Medic · That’s everyone. We can hear both sides.'
];
const spec={
  name:'Switchback',call:'relayIntro',icon:'map',mode:'Emergency relay',duration:'3–5 min',weather:3,
  brief:'Relay ten calls through Glacier Pass before the radio battery dies.',
  story:'An avalanche moved the repeater. A medic with a stretcher is cut off from an engineer with a backpack radio across the slide. Your jet can link them.',
  order:'Engineer · It only works when I can see the bottom of your jet. Follow the river.',
  detail:'Hold your height above water until clear, even at 100%. Fly below 420 ft at the cables and above 320 ft at the bridge. On Hard and Certain Death, stay below 320 ft at the cables and above 400 ft at the bridge. You get four boosts on Easy, three on Medium, two on Hard and one on Certain Death.',
  lesson:'Miss a window? Get below 800 ft over the river and press Space or tap Boost within 12 seconds. Earn Open Channel by finishing without Boost.',
  facts:[['Radio','10 windows'],['Battery','8 min'],['Recovery','12 s']],
  steps:['Aim for Window 1 at 360 ft above water. Hold each amber window to 100%.','Fly under the cables at Window 4 and over the bridge at Window 6.','Hold Window 10 for the full three-second count.'],
  outcome:'The medic and the engineer are back on the same channel.',
  start:insert,
  route:stations.map((at,i)=>along(at).setY(passFloor(at)+heights[i]).toArray())
};

function prepare(m,s){
  s.reserve=4-m.difficulty;s.boosts=0;s.packet=0;s.label='Window 1';
  s.beacons=stations.map(at=>{
    const pos=along(at),d=direction(at);
    pos.x-=d.z*65;pos.z+=d.x*65;
    return actor(s,'beacon','',pos.setY(passFloor(at)));
  });
}
const ahead=position(),entry=position();
function tick(f,m,dt,play,toast,ground,s){
  if(f.failure||m.done)return;
  if(!s.placed){
    for(const {pos} of s.beacons)pos.y=Math.max(pos.y,ground(pos.x,pos.z));
    s.placed=true;
  }
  if(f.time>=480){f.failure='The radio battery ran flat. Hold the valley route and use Boost after a miss.';return}
  const {station,offset}=nearest(f.pos),i=m.index;
  const left=stations[i]-station,h=f.pos.y-passFloor(station);
  const final=i===stations.length-1;
  const limit=[72,61,51,44][m.difficulty],duration=final?3:[.85,1.15,1.4,1.65][m.difficulty];
  const wires=i===3,crossing=wires?crossingSpecs[0]:i===5?crossingSpecs[1]:null;
  const hard=m.difficulty>=2,bound=wires?(hard?320:420):(hard?400:320);
  const band=(wires?'Cables ≤ ':'Bridge ≥ ')+bound+' ft over water';
  const wrongSide=crossing&&(wires?h*FT>bound:h*FT<bound);
  const near=Math.abs(left)<=470&&offset<170&&Math.abs(h-heights[i])<limit&&!wrongSide;
  const clearance=crossing?station-crossing.station:Infinity;
  if(crossing&&clearance<0&&clearance>=-Math.max(1500,f.speed*7)&&m.lastCrossing!==crossing.station){
    m.lastCrossing=crossing.station;
    toast(band,3);
  }
  // Remember the actual pass even if the pilot corrects before the tail clears.
  if(crossing&&!s.cleared&&clearance>=-18){
    if(wrongSide||offset>=170)s.missedCrossing=true;
    if(clearance>30)s.cleared=true;
  }
  m.station=station;
  const bend=bendAhead(station);
  m.bend=bend?.[1]||0;
  m.brakeCue=m.bend&&f.ias>m.bend+12?'Brake to '+m.bend+' kt':'';
  m.lead=along(station+clamp(f.speed*(bend?3.05:3.6),350,680),m.lead);
  const targetHeight=station>9950&&station<11550?84:station>15500&&station<17250?144:heights[i];
  m.lead.y+=targetHeight-109;
  direction(station+130,entry);direction(station+920,ahead);
  const arc=entry.x*ahead.z-entry.z*ahead.x;
  const turn=Math.abs(arc)<.14?'Follow river':arc<0?'Left bank':'Right bank';
  const cue=offset>=170?'Center on river':wrongSide?(wires?'Descend':'Climb'):
    targetHeight-h>=limit?'Climb':h-targetHeight>=limit?'Descend':turn;
  if(!s.lostAt&&(left< -470||s.cleared&&s.missedCrossing)){
    if(!s.reserve){
      f.failure='No boosts left. Window '+(i+1)+' lost. '+(crossing?band+'.':'Hold each window until the burst is complete.');
      return;
    }
    s.lostAt=f.time;
    s.packet=0;m.aim=0;
    transmit(m,f,'Engineer · Signal dropped. Low over the river, hit Boost!');
    play('alert');play('relayLost');
  }
  let captured=false;
  if(s.lostAt){
    const remaining=s.lostAt+12-f.time;
    if(remaining<=0){f.failure='The signal faded. Use Boost within 12 seconds of a missed window.';return}
    m.button='Boost';m.ready=offset<310&&h<244;
    m.target=m.lead;s.label='Recover';
    m.text=(m.ready?'Boost now':offset>=310?'Return to river':'Below 800 ft over river')+' · '+Math.ceil(remaining)+' s';
    if(m.ready&&m.action){s.reserve--;s.boosts++;captured=true}
  }else{
    const previous=s.packet;
    if(previous<duration)s.packet=clamp(previous+(near?dt:-dt*.55),0,duration);
    if(!near&&previous>0&&previous<duration&&!s.fading)play('menu',2);
    s.fading=!near&&s.packet>0&&s.packet<duration;
    m.aim=s.packet/duration;
    const percent=Math.floor(100*m.aim)+'%';
    if(final&&Math.floor(previous)<Math.floor(s.packet)&&s.packet<duration)play('gate');
    if(s.fading)m.text='Fading '+percent+' · '+(left< -470?'Turn back':left>470?'Return to window':cue);
    else if(crossing&&!s.cleared)m.text=(near?percent:cue)+' · '+band;
    else if(near)m.text=(final?'Count '+Math.floor(s.packet)+'/3':'Receiving')+' · '+percent;
    else m.text=cue+' · '+Math.round(targetHeight*FT)+' ft over water';
    captured=m.aim>=1&&(!crossing||s.cleared);
    if(crossing&&m.aim>=1&&!s.cleared)m.target=m.lead;
  }
  if(captured){
    play('gate');
    s.cleared=s.missedCrossing=s.fading=false;
    transmit(m,f,lines[i],5);
    // The last reply is heard over the closing film.
    if(!final)play('relay'+(i+1));
    toast((s.lostAt?'Boost recovered':'Packet received')+' · '+(i+1)+'/10',2);
    s.lostAt=0;s.packet=0;m.aim=0;m.button='';m.ready=false;
    m.index++;
    m.target=m.path[m.index]||null;
    s.label='Window '+(m.index+1);
    if(!m.target){
      m.done=true;m.lead=null;s.label='Linked';m.text='Both teams connected';
      s.clean=!s.boosts;
      s.reward=s.clean?'All ten packets came through without a break.':'The crews reconnected after '+s.boosts+' signal '+(s.boosts===1?'boost.':'boosts.');
    }
  }
  if(m.brakeCue&&!m.done)m.text=m.brakeCue+' · '+m.text;
  m.ratio=(m.index+s.packet/duration)/stations.length;
  s.status=m.index+'/10 · '+clock(480-f.time)+' · Boost ×'+s.reserve;
}
export default {spec,prepare,tick};
