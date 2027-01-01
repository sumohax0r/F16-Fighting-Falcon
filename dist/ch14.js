import {clamp,NM,position} from './flight.js';
import {actor,burst,clock,facing,nm} from './story-tools.js';
import {visible} from './operations.js';
import {createBattery,tickBatteries} from './batteries.js';
import {tickSite} from './story-battle.js';

const lane=-25100,entry=17950,exit=11950,speed=18;
const spec={
  name:'Eighty-Six Names',call:'',order:'',mode:'Ferry defense',icon:'target',weather:3,duration:'5–7 min',
  brief:'The ferry can’t stop. Open both gates ahead of the bow and get all 86 witnesses to the last buoy.',
  story:'The keeper has written 86 names in the margin of the harbor book. Every one of them is aboard the ferry. Ahead are the gates that took the Kestrel. Palisade holds the east bank.',
  lesson:'Lock the South gun within 2.7 NM. Tap Fire or press Space, then turn toward the south gate.',
  detail:'Six missiles for five attackers. Point at either side in crossfire. Beat the launch clock. A missile already in flight can still hit. Hold each lamp ahead with wings level for 4 seconds inside 2.4 NM. Stay within 2.5 NM for full speed. Three hits stop the ferry. Keep 3/3 hull to free the crew for North Coast.',
  outcome:'The keeper ticks off the last name as the eighty-sixth witness steps ashore.',
  facts:[['Witnesses','86'],['Gates','2'],['Missiles','6']],
  steps:['Destroy the South gun and light the south gate','Break the crossfire and open the north gate','Clear the headland and rejoin within 2.5 NM at the last buoy'],
  start:{pos:[-28500,1060,19400],hdg:68,speed:162,throttle:.42},
  route:[[-23050,25,17250],[lane,14,15950],[-24350,55,14350],[lane,14,13450],[lane,0,exit]]
};

function gate(s,label,p,side){
  // Each 60 m leaf extends from its inner tip toward the bank.
  const leaves=[-1,1].map(sign=>{
    const leaf=actor(s,'pier','',[lane,0,p.z]);
    leaf.hdg=-sign*Math.PI/2;
    return leaf;
  });
  p.x+=side*60;
  actor(s,'beacon',label,[p.x,3.6,p.z]);
  return {label,leaves,p,lit:0,open:0,released:false};
}

function prepare(m,s){
  const ferry=actor(s,'ferry','Witness ferry',[lane,0,entry]);
  const rescue=s.flags.boat==='people'?actor(s,'boat','Lume rescue',[lane-33,0,entry+48]):null;
  const guns=[];
  function gun(label,x,z,trigger,delay,boat=false){
    const battery=boat?{actor:actor(s,'boat',label,[x,0,z],true),ammo:0,gunRange:1550}:
      createBattery(s,[x,0,z],label,{ammo:1,range:3850,gunRange:1750,active:false});
    Object.assign(battery,{boat,trigger,delay,active:false,dead:false});
    battery.actor.hidden=trigger<entry;
    guns.push(battery);
  }
  gun('South gun',-23050,17250,entry,57);
  gun('Gate battery',-24350,14350,16650,49);
  gun('West patrol',-28750,15400,16650,76,true);
  gun('North patrol',-28100,12500,14950,55,true);
  gun('Headland gun',-23050,12950,13400,46);
  Object.assign(s,{ferry,rescue,guns,course:position(),deck:position(),hits:0,rounds:[],gates:[
    gate(s,'South gate',m.path[1],1),gate(s,'North gate',m.path[3],-1)
  ]});
  actor(s,'beacon','Last buoy',[lane+35,0,exit]);
}

function sail(f,m,s,dt,play,toast){
  const p=s.ferry.pos;
  s.close=f.pos.distanceTo(p)<=2.5*NM;
  s.pace=s.close?speed:14;
  p.z=Math.max(exit,p.z-dt*s.pace);
  if(s.rescue)s.rescue.pos.set(lane-33,0,p.z+48);
  m.ratio=(entry-p.z)/(entry-exit);
  for(const g of s.gates){
    if(g.released){
      g.open=clamp(g.open+dt/5);
      g.leaves[0].pos.x=lane-g.open*50;
      g.leaves[1].pos.x=lane+g.open*50;
    }
    if(p.z-g.p.z<=30&&g.open<.2){
      burst(m,f,p);play('impact');
      f.failure='The ferry struck the '+g.label.toLowerCase()+'. Hold the lamp ahead with wings level for 4 seconds inside 2.4 NM. Leave a second for the gate to move.';
      return;
    }
  }
  if(p.z<=16650&&!s.crossfire){
    s.crossfire=true;
    toast(s.gates[0].released?'Crossfire · East battery and west patrol':'Crossfire · Light south gate first',4);
  }
}

// A fired round remains dangerous after its launcher goes down. The rescue
// boat has one defensive shot and tracks the first round into the lane.
function approach(a,goal,dir,step){
  const d=dir.subVectors(goal,a.pos).length();
  a.hdg=Math.atan2(dir.x,-dir.z);
  a.pitch=Math.atan2(dir.y,Math.hypot(dir.x,dir.z));
  a.pos.addScaledVector(dir,Math.min(1,step/Math.max(d,.01)));
  return d-step;
}

function barrage(f,m,s,dt,play,toast,ground){
  const p=s.ferry.pos;
  for(const site of s.guns){
    const a=site.actor;
    if(!s.placed&&!site.boat)a.pos.y=ground(a.pos.x,a.pos.z);
    if(site.dead||p.z>site.trigger)continue;
    site.active=true;a.hidden=false;
    if(site.boat){
      a.hdg=Math.atan2(lane-a.pos.x,a.pos.z-p.z);
      if(a.pos.distanceTo(p)>480)a.pos.addScaledVector(s.course.set(Math.sin(a.hdg),0,-Math.cos(a.hdg)),23*dt);
    }
    site.delay-=dt;
    if(site.delay>0)continue;
    const origin=a.pos.clone();origin.y+=site.boat?8:12;
    if(!visible(origin,s.course.set(lane,12,p.z),ground)){site.delay=1;continue}
    const shot=actor(s,'missile','Inbound on ferry',origin,true);
    shot.sourceLabel=a.label;
    s.rounds.push(shot);site.delay=38-3*m.difficulty;
    play('alert');toast(a.label+' · Missile on ferry',2);
  }
  s.placed=true;
  for(const shot of s.rounds){
    const d=approach(shot,s.deck.set(lane,6,p.z),s.course,dt*330);
    if(d<1400&&s.rescue&&!s.spent){
      s.spent=true;
      shot.counter=actor(s,'missile','Rescue intercept',s.rescue.pos);
      shot.counter.pos.y+=5;
      play('missile');
    }
    if(shot.counter&&approach(shot.counter,shot.pos,s.course,dt*610)<18){
      shot.counter.hidden=shot.hidden=true;
      burst(m,f,shot.pos);play('airBurst');toast('June’s crew intercepted one · Rescue shot spent',4);
    }else if(d<18){
      if(shot.counter)shot.counter.hidden=true;
      shot.hidden=true;burst(m,f,shot.pos);play('impact');
      s.firstHit??=shot.sourceLabel;
      if(++s.hits>=3)f.failure=shot.sourceLabel+' disabled the ferry on hit three. Beat the launch clock. Destroying the launcher won’t stop a missile in flight.';
      else toast(shot.sourceLabel+' hit the ferry · Hull '+(3-s.hits)+'/3 · '+(s.hits===1?'Keep going':'Last chance'),4);
    }
  }
  if(s.rounds.length)s.rounds=s.rounds.filter(r=>!r.hidden);
}

function illuminate(f,m,s,g,dt,play,toast,ground){
  if(!g.prompted){
    g.prompted=true;
    const early=g===s.gates[1]&&s.ferry.pos.z>=s.gates[0].p.z;
    toast(early?'Survey cleared · Light north lamp early':g.label+' · Hold lamp ahead, wings level for 4 s',4);
  }
  m.target=g.p;s.label=g.label;m.index=g===s.gates[0]?1:3;
  const d=f.pos.distanceTo(g.p),level=Math.abs(f.bank)<.57;
  const centered=d<2.4*NM&&facing(f,g.p)>.91;
  const sight=centered&&visible(f.pos,g.p,ground);
  g.lit=clamp(g.lit+dt*(sight&&level?1:-.65),0,4);
  m.aim=g.lit/4;
  // The bow leads the ferry marker by 30 m. Allow a second for the leaves to clear it.
  const remaining=(s.ferry.pos.z-g.p.z-30)/s.pace-1;
  m.text=(d>=2.4*NM?'Close to 2.4 NM':!centered?'Face '+g.label:!sight?'Climb to see lamp':!level?'Level wings':'Lighting · '+Math.ceil(4-g.lit)+' s')+
    ' · Gate time '+clock(remaining);
  if(g.lit>=4){
    g.released=true;play('gate');toast(g.label+' opening');
    if(g===s.gates[0])s.beat=1;
  }
}

// During quiet orbits show where to turn next. The clock follows the ferry
// even when leaving cover slows it down. Live threats always take priority.
function crossingStatus(s,gate){
  const hull='Hull '+(3-s.hits)+'/3';
  if(s.rounds.length)return 'MISSILE ON FERRY · '+hull;
  const cover=hull+(s.rescue&&!s.spent?' + rescue':'')+' · ';
  let first;
  for(const site of s.guns){
    if(site.active&&(!first||site.delay<first.delay))first=site;
  }
  if(first)return cover+(first===s.focus?'Launch':first.actor.label)+' '+clock(first.delay);
  const z=s.ferry.pos.z;
  if(s.crossfire&&gate===s.gates[1]&&!s.flags.c11&&z>=s.gates[0].p.z)return cover+'North lamp in '+clock((z-s.gates[0].p.z)/s.pace);
  const next=s.guns.find(site=>!site.dead&&site.trigger<z);
  if(!next)return cover+'Last buoy '+clock((z-exit)/s.pace);
  const sector=next===s.guns[1]?'Crossfire':next.actor.label;
  return cover+sector+' in '+clock((z-next.trigger)/s.pace);
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  sail(f,m,s,dt,play,toast);
  if(f.failure)return;
  barrage(f,m,s,dt,play,toast,ground);
  tickBatteries(f,m,s,s.guns,dt,play,toast,ground);
  if(f.failure)return;
  const p=s.ferry.pos,gate=s.gates.find(g=>!g.released);
  const live=s.guns.filter(g=>g.active);
  if(!m.rockets.length){
    s.focus=live.find(g=>facing(f,g.actor.pos)>.94&&f.pos.distanceTo(g.actor.pos)<5000)||
      (live.includes(s.focus)?s.focus:live[0]);
  }
  m.index=p.z<=13400?4:p.z<=14950?3:s.crossfire?2:s.guns[0].dead?1:0;
  if(s.focus&&(!gate||p.z-gate.p.z>1000||m.rockets.length)){
    // The guns go live on schedule, but Mercy's order needs a selectable
    // target and a clear channel after a late south gate release.
    if(s.beat===1&&s.guns[1].active&&s.guns[2].active&&f.time>=(m.until??0)&&!m.rockets.length)s.beat=2;
    const site=s.focus;
    if(tickSite(f,m,s,dt,play,toast,ground,site.actor)){
      site.dead=site.actor.hidden=true;site.active=false;
      toast(site.actor.label+' destroyed');
    }
  }else if(gate&&(gate===s.gates[0]||p.z<s.gates[0].p.z||s.flags.c11)){
    illuminate(f,m,s,gate,dt,play,toast,ground);
  }else{
    s.label=s.ferry.label;m.target=p;
    m.text=(s.close?'Orbit ferry · Full speed':'Rejoin within 2.5 NM')+' · '+nm(f.pos.distanceTo(p));
  }
  if(s.rounds.length&&!m.warning)m.warning='MISSILE ON FERRY';
  s.status=crossingStatus(s,gate);
  if(p.z===exit&&!gate&&!live.length&&!s.rounds.length&&!m.incoming&&!m.batteryState?.volley&&s.close){
    m.done=true;s.clean=!s.hits;
    m.text='Both gates clear · 86 ashore';
    s.reward='All 86 ashore. '+(s.clean?
      (s.spent?'June’s crew saved the hull. ':'Hull intact. ')+'Kite flies cover. The crew delays the first shot at North Coast by 7.5 seconds.':
      s.firstHit+' scored the first hit. The crew stays for repairs. '+(s.flags.c13?'The deck can still send Kite.':'You fly North Coast alone.'));
    play('gate');
  }
}

export default {spec,prepare,tick};
