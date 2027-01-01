import {NM,clamp} from './flight.js';
import {flyMissile,launch,transmit,visible,aimAt} from './operations.js';
import {actor,clock,facing,nm} from './story-tools.js';
import {createBattery,tickBatteries,killBattery,interceptBatteryMissile} from './batteries.js';

const deadline=140,reach=2.4*NM;
const spec={
  name:'Dead Air',mode:'Air defense suppression',call:'',icon:'eye',weather:1,duration:'2:20',
  brief:'Destroy both missile trucks before Cargo reaches the coast.',
  story:'Ice tore a propeller off a weather transport. The crew can glide to the runway, but two missile trucks have parked under the approach. A mechanic watching from the pump house has a handheld radio.',
  order:'Cargo · We’ve got the runway in sight. No power for a second try.',
  detail:'Center Coast inside 2.4 NM. Press Space or tap Fire on green. When the sight switches to Inbound, fire to intercept or bank hard and pull to dodge. Break a radar scan or dodge without firing to lock the next truck in 0.25 s instead of 1 s. Stay clear of the guns.',
  lesson:'Save one shot per truck. Try clearing both with just two shots and no damage.',
  outcome:'The mechanic talks Cargo through the last mile.',
  facts:[['Time to coast','2:20'],['Fire inside','2.4 NM'],['Missiles','6']],
  steps:['Center Coast','Destroy Coast and Runway','Survive the last missile'],
  start:{pos:[2100,565,12700],hdg:0,speed:210,throttle:.49},
  route:[[2100,128,5500],[3030,50,2300]]
};

function prepare(m,s){
  s.sites=m.path.map((p,i)=>createBattery(s,p.clone(),i?'Runway':'Coast',
    {active:i===0,range:6200,gunRange:1950}));
  s.sites[1].actor.hidden=true;
  for(const site of s.sites)site.name=site.actor.label;
  s.cargo=actor(s,'bomber','Cargo',[2000,1820,20900]);
  s.cargo.pitch=-.08;
  s.label='Coast';
  s.lock=0;
  s.misses=0;s.intercepts=0;s.evades=0;s.breaks=0;
  s.quickLock=false;
}

// Rotate through the queue once. flyMissile advances the front round.
// A defensive shot can fly while a ground strike is still on its way.
function rounds(f,m,s,dt,play,toast,ground){
  for(let left=m.rockets.length;left>0;left--){
    const shot=m.rockets[0],track=shot.track;
    m.target=track.pos;
    const lost=track.hostile&&track!==m.incoming;
    const result=lost?'lost':flyMissile(f,m,dt,ground);
    m.rockets.shift();
    if(!result)m.rockets.push(shot);
    else if(result!=='hit'){
      s.misses++;
      if(!track.hostile&&!m.incoming)toast('Miss · Circle back to '+track.name);
    }else if(track.hostile){
      if(interceptBatteryMissile(m,f,()=>play('airBurst')))s.intercepts++;
      m.warning='';
      const next=s.sites.find(site=>!site.dead);
      if(next)toast('Intercepted · Back to '+next.name,1.6);
    }else{
      killBattery(m,f,track,play);
      if(track===s.sites[0]&&!s.sites[1].dead)transmit(m,f,'Mechanic · Smoke on the bluff. I can still hear the one by the runway.');
    }
  }
}

// Leave time to break before contact. The seeker can turn at about
// 120 m/s², and has less time to correct as the two missiles converge.
function canIntercept(f,track,d,lock){
  const ray=track.pos.clone().sub(f.pos).normalize();
  const closing=f.speed*ray.dot(f.forward)-ray.dot(track.velocity);
  const contact=Math.min(track.duration-track.age,d/Math.max(1,closing));
  const available=contact-(1-lock)/4;
  const flight=d/Math.max(1,closing+500);
  const angle=Math.acos(clamp(ray.dot(f.forward),-1,1));
  return available>.65&&angle<.025+flight*120/(f.speed+450);
}

function sight(f,m,s,dt,play,ground,site){
  const track=m.incoming||site;
  if(s.track!==track){s.lock=0;s.track=track}
  const incoming=!!m.incoming;
  m.target=track.pos;
  s.label=incoming?'Inbound':site.name;
  for(const battery of s.sites)battery.actor.label=battery===track?'':battery.name;
  const d=f.pos.distanceTo(track.pos);
  const armed=m.loadout.missiles>0&&!f.grounded;
  const away=m.rockets.some(r=>r.track===track);
  const reserve=incoming&&m.loadout.missiles<=s.sites.filter(b=>!b.dead&&!m.rockets.some(r=>r.track===b)).length;
  if(incoming&&(track.duration-track.age<=.65||!away&&(!armed||reserve||!canIntercept(f,track,d,s.lock)))){
    s.lock=0;
    m.warning='BREAK • BANK + PULL';
    m.text=armed&&reserve?'Save rounds for trucks · Bank and pull':'Bank and pull · Evade missile';
    return;
  }
  if(away){
    if(incoming)m.warning='MISSILE • INTERCEPT AWAY';
    m.text=incoming?'Intercept away · Break if it misses':'Missile away · Watch for return fire';
    return;
  }
  if(incoming)m.warning='MISSILE • FIRE OR BREAK';
  const close=d<=reach,aligned=facing(f,track.pos)>(incoming?.92:.982);
  const clear=close&&aligned&&visible(f.pos,track.pos,ground);
  m.aim=s.lock;
  aimAt(f,m,dt,armed&&clear,(incoming||s.quickLock)?.25:1,play,2);
  s.lock=m.aim;
  m.button=armed?'Fire':'';
  const cue=m.ready?'Fire':!close?'Close to 2.4 NM':!aligned?'Center':!clear?'Masked · Climb':'Tracking';
  m.text=cue+' · '+s.label+' · '+nm(d);
  if(m.ready&&m.action){
    launch(f,m,true,play);
    m.rockets.at(-1).track=track;
    if(incoming)track.engaged=true;
    else s.quickLock=false;
    s.lock=0;
  }
}

function tick(f,m,dt,play,toast,ground,s){
  const left=deadline-f.time;
  s.cargo.pos.set(2000,560+9*left,5500+110*left);
  if(!s.placed){
    s.sites.forEach((site,i)=>{
      const p=site.actor.pos;
      p.y=ground(p.x,p.z);
      site.pos=m.path[i].copy(p);
      site.pos.y+=9;
    });
    s.placed=true;
  }
  const [coast,runway]=s.sites;
  if(!s.report&&f.time>=6){
    s.report=true;
    transmit(m,f,'Mechanic · First truck’s up on the bluff. Follow its radar.');
  }
  if(!runway.dead&&!runway.active&&(m.rockets.some(r=>r.track===coast)||f.pos.distanceTo(coast.pos)<3000)){
    runway.active=true;
    runway.actor.hidden=false;
    transmit(m,f,'Cargo · New radar! Right off the end of the strip.');
  }
  const scan=m.batteryState?.scan,inbound=m.incoming,damage=f.damage;
  tickBatteries(f,m,s,s.sites,dt,play,toast,ground);
  if(f.failure||f.crashed)return;
  // A turn starts a recovery window. Simply leaving radar range doesn't.
  // Inspect the inbound before rounds() resolves any player intercept.
  const broke=scan&&!scan.gun&&!m.batteryState.scan&&m.batteryState.next>f.time;
  const evaded=inbound&&!m.incoming&&damage===f.damage;
  if(broke)s.breaks++;
  if(evaded)s.evades++;
  rounds(f,m,s,dt,play,toast,ground);
  const site=coast.dead?runway.dead?null:runway:coast;
  if(!site)s.clearance??=left;
  if((broke||evaded&&!inbound.engaged)&&m.loadout.missiles&&
      s.sites.some(b=>!b.dead&&!m.rockets.some(r=>r.track===b))){
    s.quickLock=true;
    toast((broke?'Lock broken':'Missile evaded')+' · Next truck locks in 0.25 s',2.5);
  }
  m.index=coast.dead?1:0;
  m.ratio=site?m.index*.45:.9;
  s.status='Cargo '+clock(left)+' · '+(!coast.dead?'0/2 silent':runway.dead?'Both silent':'Coast down');
  if(s.quickLock&&site)s.status+=' · Quick lock';
  if(site&&left<=0){
    f.failure='Cargo reached the coast under fire. Silence both radars before the clock runs out.';
  }else if(!site&&!m.incoming&&m.batteryState?.volley){
    m.text='Break clear of the guns';m.target=s.cargo.pos;s.label='Cargo';
  }else if(!site&&!m.incoming){
    m.done=true;m.warning='';m.threat=0;
    m.target=s.cargo.pos;s.label='Cargo';
    m.text='Approach clear';
    s.clean=!f.damage&&!s.misses;
    const result=s.clean?(m.shots===2?'Two-shot rescue! No damage.':'Every shot hit. No damage.'):
      s.misses+' missed · '+Math.ceil(100*f.damage)+'% damage.';
    s.reward='Cargo clear with '+clock(s.clearance)+' to spare. '+result+' '+
      'Scans broken '+s.breaks+' · Dodges '+s.evades+' · Intercepts '+s.intercepts+' · Missiles left '+m.loadout.missiles+'.';
    transmit(m,f,'Mechanic · Both quiet. Cargo, you’re clear. I’ll meet you on the pavement.');
    play('gate');
  }else if(site&&!m.loadout.missiles&&!m.rockets.length){
    f.failure='Out of missiles. Save a round for each launcher and break hard to dodge incoming fire.';
  }else{
    if(!s.short&&left<30&&site&&!m.incoming&&!(m.until>f.time)){
      s.short=true;
      transmit(m,f,'Cargo · Wheels down. We’re committed now.');
    }
    sight(f,m,s,dt,play,ground,site);
  }
}

export default {spec,prepare,tick};
