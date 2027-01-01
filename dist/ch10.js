import {createBattery,tickBatteries} from './batteries.js';
import {clamp,position,NM} from './flight.js';
import {actor,clock,facing,nm} from './story-tools.js';
import {startBattle,tickBattle,tickSite} from './story-battle.js';

// The two firing lanes run west along opposite shores of the Palm Isles.
// Each gunboat trails its quarry. Neither can shoot across the island.
const north=[-25200,0,5600],south=[-25200,0,32800];
const spec={
  name:'A Choice of Lights',call:'',order:'',icon:'target',weather:2,mode:'Sea rescue',duration:'5–8 min',
  brief:'Keep both boats afloat. Sink their pursuers, then turn back to defend Mercy.',
  story:'June needs her launch crew at the gates. The surveyor needs his charts at dawn. You have time to spare one boat the first hit. The fourth hit sinks it.',
  lesson:'Turn left to 045° for June’s crew or right to 135° for the charts. Sink their pursuer before it fires at 1:45.',
  detail:'Fire inside 2.7 NM. When one gunboat sinks the other fires immediately. A shell still hits 6 seconds after launch even if you sink the gunboat. Cross at 355 kt to beat the reload. A fourth hit sinks either boat. Save two missiles for the raid on Mercy.',
  facts:[['North 045°','Rescue crew'],['South 135°','Survey charts'],['Weapons','6 missiles']],
  steps:['Pick a boat and beat the first salvo','Cross at 355 kt to stop the next salvo','Return to the first boat and cover Mercy'],
  outcome:'Both boats are afloat. Mercy made it through the raid.',
  start:{pos:[-38100,990,19200],hdg:90,speed:178,throttle:.5},
  route:[north,south,north]
};

function prepare(m,s){
  s.lanes=[north,south].map(([x,y,z],i)=>{
    const ship=actor(s,i?'ferry':'boat',i?'Survey':'Rescue',[x-2050,y,z]);
    const gun=actor(s,'boat',i?'South gunboat':'North gunboat',[x,y,z],true);
    const shell=actor(s,'missile','',gun.pos,true);
    shell.hidden=true;
    ship.hdg=gun.hdg=shell.hdg=-Math.PI/2;
    return {ship,gun,shell,hits:0,next:105,origin:position(),key:i?'evidence':'people',
      cost:i?'Survey boat adrift · Chart locker flooded':'Rescue crew wounded · Half speed'};
  });
  s.picket=createBattery(s,[-29300,0,19200],'Missile boat',{ammo:1,gunRange:1200,range:5100,active:false});
  s.picket.actor.kind='boat';
  s.picket.actor.hidden=true;
  s.age=0;s.focus=s.lanes[0];s.phase='choose';
  m.target=s.focus.gun.pos;
}

function salvo(f,m,s,lane,play,toast){
  const {ship,gun,shell}=lane;
  if(!gun.hidden&&s.age>=lane.next){
    shell.hidden=false;
    lane.origin.copy(gun.pos).setY(6);
    lane.fired=s.age;
    lane.next=s.age+([140,126,116,108][m.difficulty]??126)+(s.flags.c06?24:0);
    if(!m.incoming&&!m.warning&&s.lastAlert!==s.age){
      play('alert');
      s.lastAlert=s.age;
    }
  }
  if(shell.hidden)return;
  // An outbound round survives the gunboat. Its wake closes on the hull.
  const u=clamp((s.age-lane.fired)/6);
  shell.pos.lerpVectors(lane.origin,ship.pos,u);
  shell.pos.y+=12*Math.sin(Math.PI*u);
  if(u<1)return;
  shell.hidden=true;
  lane.hits++;
  ship.bank=.11*lane.hits;
  (m.impacts??=[]).push({time:f.time,pos:ship.pos.clone(),kind:'water',sea:true,scale:1});
  play('impact');
  ship.label=(lane.key==='people'?'Rescue':'Survey')+' · '+(4-lane.hits)+'/4';
  const both=s.lastHit===s.age;
  s.lastHit=s.age;
  toast(both?(lane.hits===1?'Crew wounded · Charts flooded':'Both boats hit · '+(4-lane.hits)+'/4'):
    lane.hits===1?lane.cost:ship.label+' hull',4);
  if(lane.hits>=4){
    ship.hidden=true;
    f.failure='Lost the '+(lane.key==='people'?'rescue launch':'survey boat')+' on the fourth hit. '+
      (s.phase==='choose'?'Turn toward one boat right away. Sink its gunboat before 1:45.':
      'Cross at 355 kt. Sink the gunboat before it fires. A shell in flight still hits.');
  }
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  s.age+=dt;
  if(s.age>=5&&!s.beat)s.beat=1;
  if(s.phase!=='fight'){
    tickBatteries(f,m,s,[s.picket],dt,play,toast,ground);
    if(f.failure)return;
  }
  const [a,b]=s.lanes;
  for(const lane of s.lanes){
    const speed=lane.hits?(lane===a?4.5:0):9;
    lane.ship.pos.x-=speed*dt;
    lane.gun.pos.x-=speed*dt;
    salvo(f,m,s,lane,play,toast);
  }
  if(f.failure)return;
  if(s.phase==='choose'||s.phase==='cross'){
    const choosing=s.phase==='choose';
    // Hysteresis at the split. Never steer an airborne weapon to a new lane.
    if(choosing&&!m.rockets.length){
      const other=s.focus===a?b:a;
      if(facing(f,other.gun.pos)>facing(f,s.focus.gun.pos)+.03)s.focus=other;
    }
    const lane=s.focus;
    const sunk=tickSite(f,m,s,dt,play,toast,ground,lane.gun);
    const firing=!lane.shell.hidden;
    const timer=firing?'Shell hits in '+clock(lane.fired+6-s.age):'Salvo '+clock(lane.next-s.age);
    const distance=f.pos.distanceTo(lane.gun.pos);
    // Estimate the straight run to lock plus missile travel. Keep evasive cues first.
    const late=(distance-2.7*NM)/Math.max(1,f.speed)+7>lane.next-s.age;
    const hurry=late&&!firing&&!m.incoming&&!m.warning&&!m.rockets.length&&distance>2.7*NM;
    if(choosing){
      s.label=lane===a?'045° Rescue':'135° Charts';
      s.status='045° Rescue · '+(hurry?'Hurry '+clock(lane.next-s.age):timer)+' · 135° Charts';
    }else{
      s.status=lane.ship.label+' · '+timer+(hurry?' · Speed up':'');
    }
    m.ratio=(choosing?0:.3)+.23*clamp(1-distance/20000);
    if(!sunk)return;
    lane.gun.hidden=true;
    if(choosing){
      s.first=lane;s.focus=lane===a?b:a;
      m.path[1].copy(s.focus.gun.pos);m.target=s.focus.gun.pos;
      s.phase='cross';m.index=1;
      s.picket.actor.hidden=false;
      s.picket.active=true;
      if(!s.focus.hits&&s.focus.shell.hidden)s.focus.next=Math.min(s.focus.next,s.age);
      const result=!lane.shell.hidden?'Shell still inbound':lane.hits?'Both boats hit':lane===a?'Crew safe':'Charts dry';
      toast(result+' · Cross to '+s.focus.ship.label+(s.flags.c06?' · Ice crew +24 s':''),4);
    }else{
      s.phase='return';s.beat=2;m.index=2;
      s.picket.ammo=1;
      m.path[2].copy(s.first.ship.pos);
      s.heli=actor(s,'heli','Mercy',s.first.ship.pos);
      s.heli.pos.y=65;m.target=s.heli.pos;
      s.heli.hdg=-Math.PI/2;
      s.intercept=s.age+210;
      toast('Reverse course · Protect Mercy over '+s.first.ship.label,5);
    }
    return;
  }
  const h=s.heli;
  h.pos.x=s.first.ship.pos.x+40;
  const d=f.pos.distanceTo(h.pos);
  if(s.phase==='return'){
    s.label=h.label;m.target=h.pos;
    const pending=s.lanes.find(l=>!l.shell.hidden);
    const hulls=a.hits+b.hits;
    const report=pending?'Shell hits in '+clock(pending.fired+6-s.age):
      hulls===1?(f.damage?'Jet hit':'Storm cover in reach'):hulls+' hull hits'+(f.damage?' · Jet hit':'');
    s.status=report+' · Raid '+clock(s.intercept-s.age);
    m.text='Return to cover Mercy · '+nm(d);
    m.ratio=.6+.16*clamp(1-d/24000);
    if(s.age>=s.intercept){
      f.failure='Palisade reached Mercy first. Turn back as soon as the second gunboat sinks.';
      return;
    }
    if(d>8600||m.incoming||m.batteryState?.volley)return;
    s.phase='fight';
    startBattle(f,m,s,{escort:h,bearing:Math.atan2(h.pos.x-f.pos.x,f.pos.z-h.pos.z),
      count:2,range:d+1200,limit:165});
  }
  m.ratio=.76+.1*s.battle.kills;
  if(!tickBattle(f,m,s,dt,play,toast,ground))return;
  s.clean=a.hits+b.hits===1&&!s.battle.escortHits&&!f.damage;
  // Mercy lifts from the first lane even if its outbound shell got through.
  s.flags.boat=s.first.hits?'lost':s.first.key;
  const saved=s.first.hits?'Both boats hit.':s.first===a?'June’s crew can stop one missile in Chapter 14.':
    'Dry charts add 180 m of camera coverage per bank in Chapter 11.';
  const damage=s.lanes.filter(l=>l.hits).map(l=>l.cost+(l.hits>1?' · '+l.hits+' hits':'')+'.');
  const aircraft=s.battle.escortHits&&f.damage?'Mercy and jet hit.':s.battle.escortHits?'Mercy hit.':f.damage?'Jet hit.':'';
  s.reward=[saved,...damage,aircraft,s.flags.c06?'Ice crew delayed reloads by 24 s.':''].filter(Boolean).join(' ');
  m.done=true;m.ratio=1;
}

export default {spec,prepare,tick};
