import {FT,NM,RAD,clamp} from './flight.js';
import {launch,transmit} from './operations.js';
import {flyBomb,freeStore,releaseCue,sail,separate} from './drops.js';
import {weaponRail,weaponSide} from './payload.js';
import {actor,clock,nm} from './story-tools.js';
import {createBattery,tickBatteries} from './batteries.js';

const launchTime=145,limit=270;
const channelRadius=.35*NM,shortcut=.4*NM;
const spec={
  name:'Breakwater',call:'',mode:'Bombing run',icon:'target',weather:5,duration:'2–4 min',
  brief:'Disable the missile tender and its supply ship so the tug can tow the tanker clear.',
  story:'A hijacked missile tender is tied up at the closed fuel pier. A tug has the last tanker under tow. The skipper asks for five minutes. The launch crew gives him less than half that.',
  order:'Tug · Give me five minutes. I’ve got a full tanker on a short line.',
  lesson:'Stay below 550 ft until the climb call. Press Space or tap Arm.',
  detail:'On cue, climb to 900–1,500 ft. On green, press Space or tap Release. Keep each ship ahead until impact. Circle back after a miss. Break left after the first hit and re-arm. Turn through two SAM scans for the tug to jam the radar. If it fires, bank hard and pull. Approach the supply ship on 175°–275° at 1,800–2,400 ft. After the hit, switch between Direct and Via buoy. Pass within 0.35 NM below 1,200 ft to open the exit 0.4 NM sooner.',
  outcome:'Both ships are out of action. The tanker is clear.',
  facts:[['Load','4 × T-47'],['Launch','2:25'],['Exit','4:30']],
  steps:['Hit the tender before launch at 2:25','Turn left and strike the supply ship','Reach open sea before 4:30'],
  start:{pos:[-18900,138,10500],hdg:0,speed:175,throttle:.48},
  route:[[-18900,18,0],[-26000,18,7100],[-30600,560,10900]]
};

function prepare(m,s){
  m.ships=m.path.slice(0,2).map((p,i)=>({
    pos:p.clone().setY(0),hdg:i?213*RAD:0,speed:i?4:0,disabled:false,hitTime:-90
  }));
  actor(s,'pier','',[-18875,0,-32]);
  s.tug=actor(s,'boat','Tug',[-18835,0,110]);
  s.tanker=actor(s,'ferry','Tanker',[-18835,0,34]);
  s.tug.hdg=s.tanker.hdg=Math.PI;
  s.buoy=actor(s,'beacon','Sea buoy',[-18900,0,900]);
  s.channel=actor(s,'beacon','Channel buoy',[-27800,0,10200]);
  s.beacons=[null,null,s.channel];
  s.batteries=[createBattery(s,[-25000,60,1800],'Shore battery',{range:5900,ammo:1})];
  s.label='Tender';
}

// Only rule out a shot if even the top of the deck contact volume
// is out of reach. The actual trajectory still has to hit the vessel.
function afterLaunch(f,m,remaining){
  if(m.drop.time<remaining)return false;
  const rail=weaponRail(m.loadout,false);
  const shot=freeStore(f,weaponSide(m.loadout,rail),m.loadout[rail]);
  separate(f,{ships:m.ships,index:0,target:m.target,loadout:m.loadout},shot);
  return shot.pos.y+remaining*(shot.velocity.y-.5*shot.pull*remaining)>m.target.y+12;
}

function egress(f,m,s,play,toast){
  const exit=m.path[2],distance=Math.hypot(f.pos.x-exit.x,f.pos.z-exit.z);
  const buoy=s.channel.pos,range=Math.hypot(f.pos.x-buoy.x,f.pos.z-buoy.z);
  const inside=range<channelRadius;
  s.viaBuoy??=m.order?.code==='channel';
  if(!s.pass&&inside&&f.agl*FT<1200){
    s.pass=true;
    play('gate');toast('Channel clear  ·  Exit 0.4 NM closer');
  }else if(!s.pass&&s.overBuoy&&!inside){
    s.viaBuoy=false;
    toast('Passed too high  ·  Direct to exit');
  }
  s.overBuoy=inside;
  if(!s.reported&&s.tanker.pos.z>s.buoy.pos.z&&f.time>=m.until&&(s.pass||distance<2*NM)){
    s.reported=true;
    transmit(m,f,'Tug · Past the sea buoy now. I’ll take the long way home.');
  }
  // The action changes navigation only. Either route can earn the pass,
  // and the direct exit always works, even with a channel order.
  const choice=!s.pass&&range<distance&&distance>NM;
  if(choice&&m.action){
    s.viaBuoy=!s.viaBuoy;
    play('select');
  }
  const diverted=choice&&s.viaBuoy;
  m.ready=choice;
  m.button=choice?(diverted?'Direct':'Via buoy'):'';
  m.target=diverted?buoy:exit;
  s.label=diverted?'Channel buoy':'Exit';
  const left=distance-NM-(s.pass?shortcut:0);
  m.text=diverted?'Buoy '+nm(range)+(f.agl*FT>=1200?' · Descend below 1,200 ft':' · Hold below 1,200 ft'):
    (s.pass?'Shortcut':'Direct')+' · '+nm(Math.max(0,left))+' to exit'+(choice?' · Low buoy −0.4 NM':'');
  m.ratio=.84+.16*clamp(1-left/5500);
  if(left<0){
    if(m.incoming){m.text='At exit  ·  Evade missile';return}
    m.done=true;m.text='Tanker clear';
    s.clean=m.shots===2&&!f.damage;
    s.reward=s.clean?'Two drops, two deck hits. The tow is safe.':'The tanker and tug escaped together.';
    const split=(f.time-m.ships[1].hitTime).toFixed(1);
    s.reward+=(s.pass?' Low channel shortcut':' Direct exit')+' in '+split+' s from the second hit.';
  }
}

function approach(f,m,dt,play,alt){
  const high=alt>550;
  m.exposure=clamp(m.exposure+dt*(high?1/7:-.35));
  m.radar=true;
  if(m.exposure>=1){
    f.failure='The search beam found you. Stay below 550 ft until the climb call.';
    return;
  }
  const distance=Math.hypot(m.target.x-f.pos.x,m.target.z-f.pos.z);
  m.text=high?'Descend below 550 ft  ·  Scan '+Math.ceil(m.exposure*100)+'%':
    'Hold below 550 ft  ·  Climb in '+nm(Math.max(0,distance-6800));
  m.ratio=.12*clamp((10500-distance)/3700);
  if(!high&&distance<=6800){
    m.phase=1;m.radar=false;m.exposure=0;
    m.text='Climb to 900–1,500 ft';
    play('gate');
    transmit(m,f,'Tug · We’re off the pier. Climb now. Take the ship alongside.');
  }
}

function guide(f,m,s,dt,ground,play){
  const bomb=m.bomb;
  const lost=bomb.lost;
  const result=flyBomb(f,m,dt,ground);
  m.text=bomb.blind?'Guidance lost':bomb.lost>.3&&bomb.lost>lost?
    'Turn back to the ship  ·  '+(2-bomb.lost).toFixed(1)+' s':
    'Keep ship ahead  ·  '+Math.max(0,bomb.time-bomb.age).toFixed(1)+' s';
  m.ratio=.42*m.index+.25+.17*clamp(bomb.age/bomb.time);
  if(!result)return;
  m.bomb=null;
  if(result==='miss'){
    m.text='Miss  ·  Circle back';
    if(bomb.pos.distanceTo(s.tug.pos)<45||bomb.pos.distanceTo(s.tanker.pos)<65)
      f.failure='The blast caught the tow. Keep the tender centered through impact.';
    else if(m.loadout.bombs<2-m.index)
      f.failure='Too few bombs left to disable both ships. Release on green and hold the ship ahead.';
    else transmit(m,f,'Tug · Saw the splash. Come around and try again.');
    return;
  }
  const ship=m.ships[m.index];
  ship.disabled=true;ship.hitTime=f.time;
  m.blast=bomb.pos.clone();m.blastAge=0;m.groundBlast=true;
  m.target=m.path[++m.index];
  play('gate');
  if(m.index===1){
    s.label='Supply ship';
    m.text='Break left  ·  Climb to 1,800–2,400 ft';
    transmit(m,f,'Tug · Launch rails are in the water! Turn left for the supply ship.');
  }else{
    s.label='Exit';
    m.text='Fly to open sea';
    transmit(m,f,'Tug · Second ship’s dead in the water. You’re clear to run for open sea.');
  }
}

function tick(f,m,dt,play,toast,ground,s){
  m.blastAge+=dt;
  if(m.bombMiss)m.burstAge+=dt;
  for(const ship of [s.tug,s.tanker])sail(ship,dt,f.time);
  for(const [i,ship] of m.ships.entries()){
    sail(ship,dt,f.time);
    m.path[i].copy(ship.pos).setY(18);
  }
  const remaining=(m.index?limit:launchTime)-f.time;
  if(remaining<=0){
    f.failure=m.index?'The escape corridor closed. Reach the exit before the clock runs out.':
      'The tender launched on the tanker. Hit the ship before the launch clock expires.';
    return;
  }
  s.status=(m.index?'Exit ':'Launch ')+clock(remaining);
  // Two broken acquisitions give the tug enough samples to jam this
  // battery. Losing line of sight or simply leaving range isn't a break.
  const scan=m.batteryState?.scan;
  tickBatteries(f,m,s,s.batteries,dt,play,toast,ground);
  if(scan&&!scan.gun&&!m.batteryState.scan&&m.batteryState.next>f.time&&scan.site.ammo){
    s.breaks=(s.breaks||0)+1;
    if(s.breaks===2){
      scan.site.active=false;
      toast('Tug jamming shore radar · Battery silent',3);
    }else toast('Lock broken · Break one more to jam radar',2.5);
  }
  if(f.failure)return;
  if(m.index===2)return egress(f,m,s,play,toast);
  if(m.bomb)return guide(f,m,s,dt,ground,play);
  const alt=f.agl*FT;
  if(!m.armed){
    m.button='Arm';m.ready=true;
    if(m.action){
      m.armed=true;m.ready=false;m.action=false;m.button='';
      play('select');toast('T-47 armed');
    }
  }
  if(!m.phase)return approach(f,m,dt,play,alt);
  const second=m.index===1;
  const low=second?1800:900,high=second?2400:1500;
  const band=second?'1,800–2,400 ft':'900–1,500 ft';
  m.ratio=second?.42:.12;
  const wrongWay=second&&Math.cos(f.heading-225*RAD)<Math.cos(50*RAD);
  const turn=wrongWay?'Left to 175°–275°  ·  ':'';
  if(!m.armed){m.text=turn+'Arm  ·  '+band;return}
  m.button='Release';
  const block=wrongWay?turn+band:alt<low?'Climb to '+band:alt>high?'Descend to '+band:'';
  // Story HUD state is cleared every frame. Keep acquisition on the
  // current drop so firing resets both tones for the next run.
  const acquired=m.drop?.acquired;
  releaseCue(f,m,()=>{},block,dt);
  const d=m.drop;
  if(!second&&m.ready&&afterLaunch(f,m,remaining)){
    m.ready=d.aligned=false;m.aim=0;m.code='LATE';m.text='Impact after launch';
  }
  if(m.ready&&!acquired)play('locked');
  if(!m.ready)d.closing=false;
  else if(acquired&&!d.closing&&d.seconds+d.window<=.5){
    d.closing=true;
    if(!m.incoming)play('select');
  }
  d.acquired=m.ready;
  m.ratio+=(second?.25:.13)*m.aim;
  if(m.action&&m.ready){
    launch(f,m,false,play);
    m.armed=false;m.text='Bomb away  ·  Keep ship ahead';
  }else if(m.action)toast(m.text);
  if(!second&&!s.advised&&m.drop?.aligned&&m.drop.seconds<11&&m.drop.seconds>4){
    s.advised=true;
    transmit(m,f,'Tug · They’re swinging the rails toward us. Hold that course.');
  }
}

export default {spec,prepare,tick};
