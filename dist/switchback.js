import {relayText} from './relay-voices.js';
import {along,nearest,passFloor,insert,bendAhead,direction} from './pass.js';
import {position,clamp,FT} from './flight.js';
import {transmit} from './operations.js';
import {crossingSpecs} from './crossings.js';
import {actor,clock} from './story-tools.js';

// Windows follow the river's winding centreline. A jet on the far side of
// a ridge can't count two packets even when the bends are close together.
const stations=[2440,5150,8750,11200,14400,16900,20500,24600,29000,33300];
const heights=[110,135,105,84,115,144,125,108,132,105];
const tuneTime=.7;
const spec={
  name:'Switchback',call:'',icon:'map',mode:'Emergency relay',duration:'3–5 min',weather:3,
  brief:'Relay ten calls through Glacier Pass before the radio battery dies.',
  story:'An avalanche moved the repeater. A medic with a stretcher is cut off from an engineer with a backpack radio across the slide. Your jet can link them.',
  order:relayText.relayIntro,
  detail:'Hold your height above water until clear, even at 100%. Fly below 420 ft at the cables and above 320 ft at the bridge. On Hard and Certain Death, stay below 320 ft at the cables and above 400 ft at the bridge. You get four boosts on Easy, three on Medium, two on Hard and one on Certain Death.',
  lesson:'Hold the river center within 50 ft of target height for 0.7 s to shield the next packet from 1 s of fading. Miss a window? Get below 800 ft over the river and press Space or tap Boost within 12 seconds. Finish without Boost for Open Channel.',
  facts:[['Radio','10 windows'],['Battery','8 min'],['Recovery','12 s']],
  steps:['Aim for Window 1 at 360 ft above water. Hold each amber window to 100%.','Fly under the cables at Window 4 and over the bridge at Window 6.','Hold Window 10 for the full three-second count.'],
  outcome:'The medic and the engineer are back on the same channel.',
  start:insert,
  route:stations.map((at,i)=>along(at).setY(passFloor(at)+heights[i]).toArray())
};

function prepare(m,s){
  s.reserve=4-m.difficulty;s.boosts=0;s.packet=0;s.label='Window 1';
  s.tune=0;s.shield=0;s.streak=0;s.bestStreak=0;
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
  if(!s.lostAt&&((left< -470&&!s.extra)||s.cleared&&s.missedCrossing)){
    if(!s.reserve){
      f.failure='No boosts left. Window '+(i+1)+' lost. '+(crossing?band+'.':'Hold each window until the burst is complete.');
      return;
    }
    s.lostAt=f.time;
    s.packet=0;m.aim=0;s.tune=0;s.shield=0;s.streak=0;
    transmit(m,f,relayText.relayLost);
    play('alert');
  }
  let captured=false,weatherTime=0;
  if(s.lostAt){
    const remaining=s.lostAt+12-f.time;
    if(remaining<=0){f.failure='The signal faded. Use Boost within 12 seconds of a missed window.';return}
    m.button='Boost';m.ready=offset<310&&h<244;
    m.target=m.lead;s.label='Recover';
    m.text=(m.ready?'Boost now':offset>=310?'Return to river':'Below 800 ft over river')+' · '+Math.ceil(remaining)+' s';
    if(m.ready&&m.action){s.reserve--;s.boosts++;captured=true}
  }else{
    const previous=s.packet;
    // Only a partial packet can spend the previous window's shield.
    // Leaving the window or crossing on the wrong side still costs Boost.
    const drifting=!near&&previous>0&&previous<duration;
    const fadeTime=drifting?Math.max(0,dt-s.shield):0;
    if(drifting)s.shield=Math.max(0,s.shield-dt);
    if(previous<duration){
      const receiving=Math.min(dt,duration-previous);
      if(s.tune<tuneTime){
        const centered=near&&offset<=60&&Math.abs(h-heights[i])*FT<=50;
        s.tune=centered?s.tune+receiving:0;
        if(s.tune>=tuneTime-1e-8)s.tune=tuneTime;
      }
      s.packet=clamp(previous+(near?dt:-fadeTime*.55),0,duration);
    }
    if(near)weatherTime=Math.max(0,dt-(duration-previous));
    if(fadeTime>1e-8&&!s.fading)play('menu',2);
    s.fading=fadeTime>1e-8&&s.packet>0;
    m.aim=s.packet/duration;
    const percent=Math.floor(100*m.aim)+'%';
    if(final&&Math.floor(previous)<Math.floor(s.packet)&&s.packet<duration)play('gate');
    if(drifting&&fadeTime<=1e-8)m.text='Shielded '+percent+' · '+cue;
    else if(s.fading)m.text='Fading '+percent+' · '+(left< -470?'Turn back':left>470?'Return to window':cue);
    else if(crossing&&!s.cleared)m.text=(near?percent:cue)+' · '+band;
    else if(near)m.text=(final?'Count '+Math.floor(s.packet)+'/3':'Receiving')+' · '+percent;
    else m.text=cue+' · '+Math.round(targetHeight*FT)+' ft over water';
    captured=m.aim>=1&&(!crossing||s.cleared);
    if(crossing&&m.aim>=1&&!s.cleared)m.target=m.lead;
  }
  // The radio has already saved the voice packet. Keep sampling weather
  // until the longer hold completes or the pilot leaves this window.
  if(captured&&m.order?.code==='relay'&&!m.order.missed&&[2,7,9].includes(i+1)&&!s.lostAt){
    s.extra??=1.5;
    s.extra=Math.max(0,s.extra-weatherTime);
    if(s.extra<=1e-8){
      m.order.progress++;
    }else if(near){
      captured=false;
      m.text='Packet safe · Hold for weather';
    }
  }
  if(captured){
    s.extra=null;
    play('gate');
    s.cleared=s.missedCrossing=s.fading=false;
    transmit(m,f,relayText['relay'+(i+1)],5);
    const tuned=s.tune>=tuneTime;
    s.streak=tuned?s.streak+1:0;
    s.bestStreak=Math.max(s.bestStreak,s.streak);
    s.shield=tuned&&!final?1:0;
    s.tune=0;
    const result=s.lostAt?'Boost recovered':tuned?'Centered ×'+s.streak:'Packet received';
    toast(result+' · '+(i+1)+'/10'+(s.shield?' · Shield ready':''),2);
    s.lostAt=0;s.packet=0;m.aim=0;m.button='';m.ready=false;
    m.index++;
    m.target=m.path[m.index]||null;
    s.label='Window '+(m.index+1);
    if(!m.target){
      m.done=true;m.lead=null;s.label='Linked';m.text='Both teams connected';
      s.clean=!s.boosts;
      s.reward=s.clean?'All ten packets came through without a break.':'The crews reconnected after '+s.boosts+' signal '+(s.boosts===1?'boost.':'boosts.');
      s.reward+=' You centered '+s.bestStreak+' of 10 windows in a row.';
    }
  }
  if(m.brakeCue&&!m.done)m.text=m.brakeCue+' · '+m.text;
  m.ratio=(m.index+s.packet/duration)/stations.length;
  s.status=m.index+'/10 · '+clock(480-f.time)+' · Boost ×'+s.reserve;
  if(s.shield>0&&!near)s.status+=' · Shield '+(Math.ceil(s.shield*10)/10).toFixed(1)+' s';
  else if(s.tune>=tuneTime)s.status+=' · Centered';
  else if(s.tune>0)s.status+=' · Center '+Math.floor(s.tune/tuneTime*100)+'%';
  else if(near&&s.packet>0&&s.packet<duration)
    s.status+=' · '+(offset>60?'Aim center':'Aim '+Math.round(heights[i]*FT)+' ft');
}
export default {spec,prepare,tick};
