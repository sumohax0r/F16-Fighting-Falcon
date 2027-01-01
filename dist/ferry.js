// South bay. The ferry rounds the shoal before lining up with the west face
// of the pier. The rescue boats can take the straight line in shallower water.
import {NM} from './flight.js';
import {aimAt,transmit,visible} from './operations.js';
import {actor,facing,clock,burst,nm} from './story-tools.js';

const berth=[3893,0,14450],entry=[100,0,17750],crossing=390,groupTime=30;
const coverRange=3*NM,decoyOffset=1.2*NM;
const manifest=[0,22,44,66,86];
const spec={
  name:'Eighty-Six',call:'',icon:'target',mode:'Harbor escort',duration:'9–12 min',weather:3,
  brief:'Escort eighty-six witnesses through the last turn into South Bay.',
  story:'The keeper can see the ferry. Rusk has sent his last patrol to stop it reaching the pier.',
  order:'Cover the ferry and keep the pier clear for two minutes.',
  detail:'Orbit within 3 NM. Center a patrol and intercept on green, or hold at least 1.2 NM west of the convoy for four seconds and press Decoy. Fly west to break a radar scan. If the ferry loses power, cover the shuttles. For an extra challenge, divert every patrol with decoys.',
  outcome:'The keeper corrects the manifest. All eighty-six are accounted for.',
  lesson:'Fly to the ferry. Bank left into a wide orbit within 3 NM.',
  steps:['Join the ferry','Protect the last turn','Cover the pier'],
  facts:[['Passengers','86'],['Cover','3 NM'],['Pier','2 min']],
  start:{pos:[100,750,24400],hdg:0,speed:167,throttle:.46},
  route:[entry,[1048.25,0,15275],berth]
};

function sail(s){
  const t=s.travel/crossing;
  s.ship.pos.set(entry[0]+(berth[0]-entry[0])*t*t,0,berth[2]+3300*(1-t)**2);
  s.ship.hdg=Math.atan2(2*(berth[0]-entry[0])*t,6600*(1-t));
  if(!s.shuttle)return;
  const u=Math.min(1,(s.elapsed-s.travel)/Math.max(1,crossing-s.travel));
  for(const [i,boat] of s.boats.entries()){
    boat.hidden=s.relief>0;
    boat.pos.lerpVectors(s.ship.pos,s.berth,u);
    boat.pos.z+=i?32:-32;
    boat.hdg=Math.atan2(s.berth.x-s.ship.pos.x,s.ship.pos.z-s.berth.z);
  }
}

function prepare(m,s){
  const groups=Math.max(0,manifest.slice(0,-1).indexOf(s.flags.ashore));
  const shuttle=groups>0&&!!s.flags.shuttle;
  const elapsed=groups?crossing+groups*groupTime:0;
  Object.assign(s,{groups,shuttle,elapsed,travel:shuttle?s.flags.stranded||0:Math.min(crossing,elapsed),
    joined:false,away:0,relief:0,lock:0,divert:0,decoys:0,age:0,patrol:0,scan:0,
    ship:actor(s,'ferry','FERRY',entry),berth:m.path[2],
    pier:actor(s,'pier','SOUTH BAY',[3925,0,14450]),
    kite:actor(s,'fighter','KITE',[0,750,18000]),
    mercy:actor(s,'heli','MERCY SIX',[3800,80,14500]),
    boats:[1,2].map(i=>actor(s,'boat','SHUTTLE '+i,entry)),
    jets:[60,188,307,405].slice(0,m.difficulty+1).concat(m.difficulty?[462]:[]).map(at=>({
      at,plane:actor(s,'fighter','PATROL',[-6000,950,20000],true)
    })),
    sites:[[136,4100,14000],[m.difficulty===1?303:355,5000,16500]].slice(0,m.difficulty?2:0).map(([at,x,z])=>({
      at,site:actor(s,'launcher','SHORE RADAR',[x,0,z],true)
    }))
  });
  s.pier.hdg=-Math.PI/2;
  for(const a of [...s.boats,s.mercy,...s.jets.map(j=>j.plane),...s.sites.map(j=>j.site)])a.hidden=true;
  s.patrol=s.jets.filter(j=>j.at<elapsed).length;
  s.patrolsThisFlight=s.jets.length-s.patrol;
  s.scan=s.sites.filter(j=>j.at<elapsed).length;
  sail(s);
  m.target=groups?s.berth:s.ship.pos;
}

function losePower(f,m,s){
  s.shuttle=s.flags.shuttle=true;
  s.flags.stranded=s.travel;
  s.relief=s.flags.mercy?0:30;
  s.away=0;
  sail(s);
  transmit(m,f,s.relief?'SKIPPER  •  Lost power. Cover us for thirty seconds while relief gets here.':
    'MERCY SIX  •  Her engines are out. I’m here. Cover the launches.',6);
}

function defend(f,m,s,dt,play,ground,covered){
  const jet=s.jets[s.patrol],radar=s.sites[s.scan],p=m.target;
  if(radar&&s.elapsed>=radar.at){
    const site=radar.site;
    site.hidden=false;
    site.pos.y=ground(site.pos.x,site.pos.z);
    if(!s.warning){
      // A sweep tracks the aircraft where it was spotted, even on a west orbit.
      s.escapeX=f.pos.x-.4*NM;
      transmit(m,f,s.scan?'SATO  •  Second radar by the pier. Break west again.':
        'SATO  •  Radar on the east bank. Break west over open water.');
    }
    s.warning=(s.warning||0)+dt;
    const remaining=50-5*m.difficulty-s.warning;
    s.status=remaining<8?'MISSILE INBOUND':s.warning>6?'SHORE LOCK':'RADAR SCAN';
    m.text='Fly west '+nm(Math.max(.1*NM,f.pos.x-s.escapeX))+'  ·  '+clock(remaining);
    if(f.pos.x<=s.escapeX){
      s.scan++;s.warning=0;site.hidden=true;
      transmit(m,f,'SATO  •  Clear of the beam. Back to the convoy.');
    }else if(remaining<=0)f.failure='Shore missile hit. Turn west as soon as the radar sweeps.';
    return true;
  }
  if(!jet||s.elapsed<jet.at)return false;
  const a=jet.plane,duration=65-5*m.difficulty;
  if(a.hidden){
    a.hidden=false;
    transmit(m,f,jet.at===405?'KITE  •  Low pass over the docks. Pull him west or take the shot.':
      s.elapsed>=crossing?'KITE  •  Bandit lining up on the pier! Intercept or use a decoy west of the pier.':
      'KITE  •  Bandit over the channel. Take the shot or drop a decoy out west.',5);
  }
  s.age+=dt;
  const approach=Math.max(0,1-s.age/duration);
  a.pos.set(p.x-5400*approach,540+410*approach,p.z+3400*approach);
  a.hdg=Math.atan2(5400,3400);
  const westToGo=f.pos.x-(p.x-decoyOffset);
  const west=westToGo<=0&&covered;
  s.divert=west?s.divert+dt:0;
  const tracking=f.pos.distanceTo(a.pos)<5556&&facing(f,a.pos)>.93&&visible(f.pos,a.pos,ground);
  const decoy=west&&!tracking;
  m.target=a.pos;
  if(decoy){
    s.lock=0;m.aim=Math.min(1,s.divert/4);m.ready=m.aim>=1;m.button='DECOY';
  }else{
    s.label=a.label;m.button='Fire';m.aim=s.lock;
    aimAt(f,m,dt,tracking,1,play);
    s.lock=m.aim;
  }
  if(m.ready)m.text=decoy?'Press Decoy now':'Intercept now';
  else if(decoy)m.text='Stay west  ·  '+clock(4-s.divert);
  else if(tracking)m.text='Keep patrol centered';
  else if(!covered)m.text='Decoy  ·  Return within 3 NM of '+(s.elapsed>=crossing?'pier':s.shuttle?'shuttles':'ferry');
  else m.text='Center patrol or fly '+nm(Math.max(.01*NM,westToGo))+' west';
  s.status='PATROL '+(s.patrol+1)+'/'+s.jets.length+'  ·  '+clock(duration-s.age);
  const acted=m.ready&&m.action,fire=acted&&!decoy;
  if(acted||s.age>=duration){
    if(fire)burst(m,f,a.pos);
    if(acted&&decoy)s.decoys++;
    const saved=acted||s.flags.lighthouse&&!s.patrol;
    a.hidden=true;s.patrol++;s.age=s.lock=s.divert=0;
    m.target=p;m.button='';m.ready=false;m.aim=0;
    if(saved){
      play('gate');
      transmit(m,f,fire?'KITE  •  Splash. Back on cover.':acted?
        'KITE  •  He took the decoy. Rejoin the convoy.':'KITE  •  I got the first one. Stay over the ferry.');
    }else if(s.elapsed>=crossing)f.failure='The patrol reached the pier. Intercept or press Decoy when green.';
    else if(s.shuttle)f.failure='The patrol reached the shuttles. Intercept or press Decoy when green.';
    else losePower(f,m,s);
  }
  return true;
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  const dock=s.elapsed>=crossing;
  s.label=manifest[s.groups]+'/86 ASHORE';
  m.index=dock?2:s.joined?1:0;
  m.target=dock?s.berth:s.shuttle&&!s.relief?s.boats[0].pos:s.ship.pos;
  const p=m.target;
  const angle=f.time*.095;
  s.kite.pos.set(p.x-1450+1300*Math.cos(angle),890,p.z+1300*Math.sin(angle));
  s.kite.hdg=Math.PI+angle;s.kite.bank=-.65;
  s.mercy.hidden=!dock&&(!s.shuttle||s.relief>0);
  s.mercy.pos.set(p.x-140,65,p.z+105);
  m.ratio=s.elapsed/(crossing+120);
  const covered=f.pos.distanceTo(p)<=coverRange;
  if(!s.joined){
    m.text=dock?'Rejoin pier within 3 NM':'Join convoy within 3 NM';s.status='SOUTH BAY';
    if(!covered)return;
    s.joined=true;
    transmit(m,f,dock?'MERCY SIX  •  Back over the pier. Keep the approach clear.':s.flags.lighthouse?'KITE  •  Light’s on. I can cover the first patrol.':
      'KITE  •  I’ll light the channel. First patrol is yours.');
  }
  if(defend(f,m,s,dt,play,ground,covered))return;
  if(!covered){
    s.away+=dt;
    const left=45-s.away;
    s.status='OUT OF COVER';m.text='Return within 3 NM  ·  '+clock(Math.max(0,left));
    if(left<=0){
      if(dock)f.failure='The pier lost cover. Keep your orbit within 3 NM.';
      else if(s.shuttle)f.failure='The relief boats lost cover. Keep your orbit within 3 NM.';
      else losePower(f,m,s);
    }
    return;
  }
  s.away=0;
  if(s.relief>0){
    s.relief=Math.max(0,s.relief-dt);
    m.text='Cover stranded ferry';s.status='RELIEF  ·  '+clock(s.relief);
    if(!s.relief){
      sail(s);
      transmit(m,f,'MERCY SIX  •  Relief on station. Shuttle crews, cast off.');
    }
    return;
  }
  s.elapsed+=dt;
  if(!s.shuttle)s.travel=Math.min(crossing,s.elapsed);
  sail(s);
  if(!dock){
    m.text=s.shuttle?'Cover shuttles within 3 NM':'Orbit ferry within 3 NM';
    s.status='PIER  ·  '+clock(Math.max(0,crossing-s.elapsed));
    if(s.elapsed>=crossing)transmit(m,f,'MERCY SIX  •  Lines fast. Give me two minutes for the stretchers.');
    return;
  }
  const nextGroup=crossing+groupTime*(s.groups+1);
  m.text='Cover pier  ·  '+manifest[s.groups+1]+' ashore in '+clock(nextGroup-s.elapsed);
  s.status='HOLD  ·  '+clock(Math.max(0,crossing+120-s.elapsed));
  if(s.elapsed<nextGroup)return;
  const count=manifest[++s.groups];
  s.label=count+'/86 ASHORE';s.flags.ashore=count;s.flags.shuttle=s.shuttle;
  play('gate');toast(count+' passengers ashore');
  if(count<86){
    transmit(m,f,count===44&&m.difficulty?'KEEPER  •  Forty-four safe. Kite, is that one of ours coming up the channel?':
      count===66?'MERCY SIX  •  Twenty left. I’ve got the last one.':
      'KEEPER  •  '+count+' on the pier. Send the next group.');
    return;
  }
  s.clean=s.flags.docked=!s.shuttle;
  s.flags.rescued=s.shuttle;
  s.reward=s.clean?'Harbor flypast earned. All eighty-six came home aboard the ferry.':
    'Shuttle rescue earned. June flew the last passenger to the pier.';
  if(s.decoys===s.jets.length)s.reward+=' You diverted every patrol with decoys.';
  else if(s.patrolsThisFlight)s.reward+=' Decoys this flight · '+s.decoys+'/'+s.patrolsThisFlight+' patrols diverted.';
  m.text='All 86 ashore';
  m.done=true;m.ratio=1;
}

export default {spec,prepare,tick};
