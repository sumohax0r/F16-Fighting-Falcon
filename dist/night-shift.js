import {clamp,NM,RAD,position} from './flight.js';
import {transmit} from './operations.js';
import {stepSalvo} from './air-salvo.js';
import {scanSortie,nextTrack,cycleSortie,designate,releaseTrack} from './sortie-tracks.js';
import {advanceEnemy} from './sandbox.js';
import {strikeAirframe} from './contact.js';
import {duelSkill} from './difficulty.js';
import {Quaternion} from './three.module.js';
import {actor,burst,clock,facing,nm} from './story-tools.js';

const start=[-20100,1800,13800],speed=180,turn=22,straight=34,exit=86;
const dashRamp=4,dashBoost=.5,dashDeadline=exit-9;
const course=-18*RAD,rate=course/(straight-turn),radius=speed/rate;
const forward=position(Math.sin(course),0,-Math.cos(course)),right=position(-forward.z,0,forward.x);
function track(t,p=position()){
  const angle=rate*clamp(t-turn,0,straight-turn);
  return p.set(start[0]+radius*(1-Math.cos(angle)),start[1],
    start[2]-2000-speed*Math.min(t,turn)-radius*Math.sin(angle)).addScaledVector(forward,speed*Math.max(0,t-straight));
}
const spec={
  name:'Night Shift',call:'',mode:'Bomber escort',icon:'eye',weather:5,duration:'1:26',
  brief:'Defend two bombers carrying emergency generators to the western islands.',
  story:'The islands have gone black. Lantern One is leading Two by sight. Two’s navigation lights are out, and a pair of Moth raiders have spotted the gap.',
  order:'Lantern Two · I can just make out Lead. Come up on my wing before the coast.',
  detail:'Keep Lantern Two ahead within 1 NM for three seconds before the turn. Center each Moth inside 3 NM. On lock, press Space or tap Fire. Bank and pull if targeted. Intercept missiles aimed at Two. Two hits bring her down. Keep her unharmed to try a faster finish. Close to 0.35 NM behind Two and press Dash, then match 480 kt.',
  outcome:'Both generators made it across the water.',
  lesson:'For Blackout escort, keep both bombers untouched. Watch high right for Moth Two and track its missile as soon as it launches.',
  facts:[['Station','1 NM'],['Course','342°'],['Fire','3 NM']],
  steps:['Join Lantern Two before the turn','Shoot down both Moths','Cross the safe line within 1 NM of Lantern Two'],
  start:{pos:start,hdg:0,speed:245,throttle:.5},
  route:[0,turn,straight,exit].map(t=>track(t).toArray())
};

function prepare(m,s){
  s.two=actor(s,'bomber','Lantern Two',track(0));
  s.two.dark=true;
  s.one=actor(s,'bomber','Lantern One',track(3).add(position(-320,45,0)));
  s.raids=[34,48].map((at,i)=>{
    const jet=actor(s,'fighter',i?'Moth Two':'Moth One',track(at),true);
    jet.hidden=true;
    return {jet,at,side:i?1:-1,release:i?[11,17]:[5],shots:0};
  });
  Object.assign(s,{visual:0,hits:0,label:s.two.label,lock:0,kills:0,intercepts:0,
    dashAt:null,crossAt:exit});
  m.target=s.two.pos;
}

// Each raider makes a head-on pass, then banks out over the water.
// The decoy reverses early to draw the escort away from the second pass.
function raid(f,m,s,r,play){
  const {jet,side}=r,age=f.time-r.at;
  if(age<0||jet.down)return;
  if(jet.hidden){
    jet.hidden=false;
    transmit(m,f,side<0?'Lantern One · Moth on the left. Weapons free.':'Lantern Two · Another one, high right. He’s coming straight at me!');
  }
  const peel=side<0?10:18,arc=clamp(age-peel,0,12),angle=arc*Math.PI/12;
  const pace=side<0?170:130;
  const along=6200-pace*Math.min(age,peel)-pace*12/Math.PI*Math.sin(angle)+pace*Math.max(0,age-peel-12);
  const across=side*(900+pace*12/Math.PI*(1-Math.cos(angle)));
  track(r.at,jet.pos).addScaledVector(forward,along).addScaledVector(right,across);
  jet.pos.y+=120;
  jet.hdg=course+side*(Math.PI-angle);
  jet.bank=-side*1.25*clamp(Math.min(arc,12-arc));
  const player=side<0;
  if(s.inbound||r.shots>=r.release.length||age<r.release[r.shots])return;
  r.shots++;
  const target=player?f:s.two;
  const shot=actor(s,'missile',player?'Incoming':'Missile',jet.pos,true);
  const duration=clamp(shot.pos.distanceTo(target.pos)/(player?620:505),.1,10);
  const velocity=target.pos.clone().sub(shot.pos).divideScalar(duration)
    .addScaledVector(player?f.forward:forward,player?f.speed:speed);
  Object.assign(shot,{time:f.time,age:0,duration,velocity,last:target.pos.clone(),
    rot:new Quaternion(),skill:duelSkill(m.difficulty),player});
  s.inbound=shot;
  m.warning=player?'MISSILE  ·  BANK + PULL':'MISSILE ON LANTERN TWO  ·  '+Math.ceil(duration)+' s';
  if(player)play('alert');
  transmit(m,f,player?'Lantern One · He fired on you! Break!':'Lantern Two · Missile on me! Take it out!');
}

function inbound(f,m,s,ground,play,toast){
  const shot=s.inbound;
  if(!shot)return;
  const victim=shot.player?f:{time:f.time,pos:s.two.pos,forward,right,speed,g:1,bank:0};
  const result=advanceEnemy(victim,shot,ground,false);
  const v=shot.velocity;
  shot.hdg=Math.atan2(v.x,-v.z);
  shot.pitch=Math.atan2(v.y,Math.hypot(v.x,v.z));
  if(!result){
    m.warning=shot.player?'MISSILE  ·  BANK + PULL':'MISSILE ON LANTERN TWO  ·  '+Math.max(1,Math.ceil(shot.duration-shot.age))+' s';
    return;
  }
  shot.hidden=true;s.inbound=null;m.warning='';
  burst(m,f,shot.pos);
  if(result!=='hit')return;
  play('break');
  if(shot.player){
    strikeAirframe(f,shot.side,.32,true);
    toast('Missile hit  ·  Airframe damaged',3);
    if(f.damage>=1){f.failure='Shot down. Bank and pull when Moth fires.';f.crashed=true;f.surface='air'}
  }else if(++s.hits===1){
    s.two.damaged=true;
    transmit(m,f,'Lantern Two · Port engine out. I can hold this speed.');
  }else{
    s.two.hidden=true;
    f.failure='Lantern Two went down. Fire earlier or intercept the missiles headed for Two.';
  }
}

const sight={cone:.96,minimum:0,reach:3*NM,seconds:.8};
const assist=Object.freeze({response:.1,turn:158,boost:.45});
function weapons(f,m,s,dt,play,toast,ground){
  if(m.rockets.length)stepSalvo(f,m,dt,ground,(shot,result)=>{
    const target=shot.track;
    if(result!=='hit'){
      if(result==='lost')burst(m,f,shot.pos);
      toast('Missile missed',2);
      return;
    }
    target.hidden=true;
    burst(m,f,target.pos);m.impacts.at(-1).serial=shot.serial;
    if(target.kind==='missile'){
      play('airBurst');s.intercepts++;s.inbound=null;m.warning='';
      toast('Missile intercepted',2);
    }else{
      play('splashDrone');target.down=true;s.kills++;
      toast(target.label+' down',2);
    }
  });
  s.engaged=m.rockets[0]?.track??null;
  const incoming=s.inbound&&!s.inbound.player?s.inbound:null;
  const actors=s.raids.map(r=>r.jet);
  if(incoming)actors.push(incoming);
  const tracks=scanSortie(f,m,actors,dt,ground,sight);
  // Intercepting a missile aimed at Lantern Two is a separate objective.
  // Keep it prioritized through the previous shot, as in the briefing.
  const current=tracks.find(t=>t.target===s.tracking),cycle=m.switchTarget;
  const manual=cycleSortie(m,s,tracks,!!incoming);
  const t=incoming?tracks.find(t=>t.target===incoming):manual||
    (current?.valid?current:nextTrack(tracks)||tracks.find(a=>a.target===s.engaged)||tracks.at(-1));
  if(!t){s.lock=0;s.lockReady=false;s.tracking=null;return false}
  const hold=!!(incoming&&s.engaged);
  const fire=designate(f,m,s,t,play,hold);
  if(t.away){m.text=incoming?'Intercept underway':'Missile away  ·  '+t.id;return true}
  if(s.engaged&&!m.loadout.missiles){m.text='Last missile away';return true}
  if(!m.loadout.missiles&&s.kills===2){m.text='No missiles left  ·  Brace for impact';return true}
  if(!m.loadout.missiles){f.failure='Out of missiles. Save a shot for each raider.';return true}
  if(hold){
    m.text=t.lock===1?'Missile locked  ·  Wait for Fire':'Track missile  ·  '+nm(t.range);
    return true;
  }
  const cue=m.ready?(incoming?'Fire  ·  Intercept':'Fire  ·  '+t.id):
    (t.lock===1?'Next  ·  ':t.range<=sight.reach?'Center ':'Close on ')+t.id;
  m.text=cue+'  ·  '+nm(t.range);
  if(fire&&!cycle){
    const next=releaseTrack(f,m,s,t,play,assist);
    s.engaged=m.rockets[0].track;
    if(next)m.text='Next  ·  '+next.id;
  }
  return true;
}

// The two crews accelerate together along the original route. Advance only
// their position on that route, leaving the flight and radio clocks alone.
function routeTime(s,t){
  if(s.dashAt==null)return t;
  const age=t-s.dashAt;
  return t+dashBoost*(age<dashRamp?age*age/(2*dashRamp):age-dashRamp/2);
}

function crossing(f,m,s,range,play,toast){
  if(s.dashAt==null&&!s.hits&&range<=NM&&f.time<=dashDeadline){
    const p=s.two.pos;
    const behind=(p.x-f.pos.x)*forward.x+(p.z-f.pos.z)*forward.z;
    m.button='Dash';
    m.ready=range<=.35*NM&&behind>.8*range&&facing(f,p)>.8;
    const launch=m.ready&&s.dashReady&&m.action;
    s.dashReady=m.ready;
    if(!launch){
      m.text=(m.ready?'Dash for a faster time':'Optional Dash · 0.35 NM behind')+
        ' · '+Math.ceil(dashDeadline-f.time)+' s left';
      return;
    }
    s.dashAt=f.time;
    s.crossAt=exit-(exit-f.time-dashRamp/2)*dashBoost/(1+dashBoost);
    m.button='';m.ready=false;
    play('gate');
    toast('Dash · Stay within 1 NM of Two',3);
  }
  const cue=range>NM?'Rejoin within 1 NM':s.dashAt!=null?'Dash · Match 480 kt':'Hold 0.5 NM behind';
  m.text=cue+'  ·  Safe line '+clock(s.crossAt-f.time);
}

function tick(f,m,dt,play,toast,ground,s){
  const t=f.time,angle=rate*clamp(t-turn,0,straight-turn);
  const travel=Math.min(exit,routeTime(s,t));
  track(travel,s.two.pos);
  s.one.pos.copy(s.two.pos).add(position(540*Math.sin(angle)-320*Math.cos(angle),
    45,-540*Math.cos(angle)-320*Math.sin(angle)));
  s.one.hdg=s.two.hdg=angle;
  s.one.bank=s.two.bank=-.44*clamp(Math.min(t-turn,straight-t)/2);
  const range=f.pos.distanceTo(s.two.pos),close=range<=NM;
  m.ratio=clamp(travel/exit);
  m.target=s.two.pos;s.label=s.two.label;
  const change=range-(s.lastRange??range);
  s.lastRange=range;
  const trend=change>dt*4?'Opening':change< -dt*4?'Closing':'Steady';
  s.status=s.two.label+' '+nm(range)+' · '+(s.hits?'Damaged':close?trend:'Exposed');
  if(s.visual<3){
    const seen=close&&facing(f,s.two.pos)>.8;
    s.visual=seen?s.visual+dt:0;
    m.aim=clamp(s.visual/3);
    s.status=seen?'Joining Lantern Two · '+Math.max(1,Math.ceil(3-s.visual))+' s':'Lantern Two '+nm(range);
    m.text=seen?'Hold ahead  ·  Stay within 1 NM':'Close on Lantern Two  ·  '+Math.ceil(turn-t)+' s';
    if(s.visual>=3){
      s.status='Lantern Two · Joined';
      m.text='Hold 0.5 NM behind';
      play('gate');
      transmit(m,f,'Lantern Two · I see you. We’ll turn left at the coast.');
    }else if(t>=turn)f.failure='Missed the rendezvous. Keep Two ahead within one mile for three seconds before the turn.';
    return;
  }
  m.index=t<turn?1:t<straight?2:3;
  if(t<straight){
    m.text=t<turn?'Hold 0.5 NM behind  ·  Left in '+Math.ceil(turn-t)+' s':'Follow Lantern Two left  ·  342°';
    return;
  }
  inbound(f,m,s,ground,play,toast);
  if(f.failure)return;
  for(const r of s.raids)raid(f,m,s,r,play);
  if(!weapons(f,m,s,dt,play,toast,ground)){
    m.target=s.two.pos;s.label=s.two.label;
    m.text=(close?'Hold 0.5 NM behind':'Rejoin within 1 NM')+'  ·  Safe line '+clock(exit-t);
  }
  if(s.kills===2&&!s.inbound&&!s.clear&&f.time>=m.until){
    s.clear=true;
    transmit(m,f,'Lantern One · Sky’s clear. Form up on Two for the crossing.');
  }
  if(f.failure)return;
  if(s.clear){
    crossing(f,m,s,range,play,toast);
    s.formation=close?(s.formation??0)+dt:0;
    if(!s.runway&&t>=s.crossAt-6&&s.formation>=3&&t>=m.until){
      s.runway=true;
      transmit(m,f,'Lantern Two · There’s the runway. Let’s get those lights back on.');
    }
  }
  if(t>=s.crossAt){
    if(s.kills<2)f.failure='A raider crossed the safe line. Shoot down both Moths.';
    else if(!close)f.failure='The bombers crossed alone. Rejoin within one mile of Two.';
    else{
      m.done=true;s.clean=s.hits===0;
      s.reward=(s.clean?'Both generators delivered.':'Lantern Two crossed on three engines.')+
        ' Bomber hits '+s.hits+' · Intercepts '+s.intercepts+' · Your damage '+Math.round(f.damage*100)+'%';
      if(s.dashAt!=null)s.reward+=' · Dash saved '+(exit-s.crossAt).toFixed(1)+' s';
      m.text='Both crews safe';
      if(!s.runway)transmit(m,f,'Lantern Two · There’s the runway. Let’s get those lights back on.');
    }
  }
}
export default {spec,prepare,tick};
