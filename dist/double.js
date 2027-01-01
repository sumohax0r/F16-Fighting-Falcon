import {position,clamp,NM} from './flight.js';
import {Quaternion} from './three.module.js';
import {actor,burst,facing} from './story-tools.js';
import {flyMissile,transmit,visible} from './operations.js';
import {stepSalvo} from './air-salvo.js';
import {scanSortie,nextTrack,cycleSortie,designate,releaseTrack} from './sortie-tracks.js';
import {pilotSkill} from './difficulty.js';

const start=[-23000,2850,37000];
const spec={
  name:'Double or Nothing',call:'',icon:'target',mode:'Two against four',weather:0,duration:'3–5 min',
  brief:'Down all four stolen trainers before they reach the shipping lanes. Finch has one shot. She’ll take Gold if you down Red on the first pass. Otherwise she’ll use it on Red.',
  story:'Customs sent two jets to escort the thieves back to the field. Then a missile went through Finch’s left engine. The trainers flew a weapons test this morning. Nobody unloaded them.',
  order:'Finch · Left engine’s gone. Take their lead before he passes and I can reach the far pair.',
  detail:'Press Space or tap Fire on lock. Stay within 2 NM of Finch until she shoots at Gold. Keep her flying for a clean sweep. Bank hard on warnings or use Switch target (T) to intercept an incoming missile on lock. Each intercept costs a shot. A second hit ends your flight.',
  outcome:'The shipping lanes are clear.',
  lesson:'Down Red early and Finch takes Gold. If Red gets through, Finch covers your tail instead.',
  facts:[['Hostiles','4 trainers'],['Lock','2 NM'],['Stores','6 AIM-9s']],
  steps:['Choose who takes Red inside 2 NM','Fire on Blue at first lock','Down the rest and evade incoming missiles'],
  start:{pos:start,hdg:0,speed:245,throttle:.52},
  route:[start,[-23000,2850,24000],[-21500,3000,18000],[-21000,3000,500],[-4000,2900,-16500]]
};

function prepare(m,s){
  const finch=actor(s,'fighter','Finch',[-22750,2890,37560]);
  const jets=[
    ['Red',-23200,2760,14000],['Blue',-19300,3030,2800],
    ['Gold',-30500,3120,-22400],['Grey',-12000,2740,-18000]
  ].map(([label,x,y,z],i)=>{
    const jet=actor(s,'fighter',label,[x,y,z],true);
    return Object.assign(jet,{hdg:i<2?Math.PI:Math.PI/2,rounds:2,slot:i});
  });
  // One live rail on the good wing. Finch can cover a missed pass or
  // take the far lead, never finish the intercept for an idle player.
  finch.rounds=1;
  Object.assign(s,{finch,jets,flights:[],hits:0,kills:0,intercepts:0,lock:0,focus:jets[0],label:'Red'});
  m.target=s.focus.pos;
}

const delta=position(),station=position();
function steer(jet,goal,speed,rate,dt){
  delta.subVectors(goal,jet.pos);
  const err=Math.atan2(delta.x,-delta.z)-jet.hdg;
  const turn=clamp(Math.atan2(Math.sin(err),Math.cos(err)),-rate,rate);
  jet.bank+=(Math.atan(speed*turn/9.81)-jet.bank)*clamp(dt*2);
  jet.hdg+=turn*dt;
  jet.pitch=clamp(delta.y/2300,-.16,.16);
  const step=speed*dt*Math.cos(jet.pitch);
  jet.pos.x+=step*Math.sin(jet.hdg);
  jet.pos.z-=step*Math.cos(jet.hdg);
  jet.pos.y+=speed*dt*Math.sin(jet.pitch);
}

// Each non-player seeker has its own track so turning away, changing
// selection or shooting the launcher never diverts an airborne weapon.
function fire(f,m,s,jet,victim,dt,ground,play){
  if(!jet.rounds||f.time<jet.next)return;
  const range=jet.pos.distanceTo(victim.pos);
  const dir=delta.subVectors(victim.pos,jet.pos).normalize();
  const ahead=Math.sin(jet.hdg)*dir.x-Math.cos(jet.hdg)*dir.z;
  const skill=pilotSkill(m.difficulty);
  // Blue paints Finch well before reaching firing range. Warn once,
  // while a first-lock shot can still stop the launch.
  if(victim===s.finch&&jet.slot===1&&range<2.9*NM&&ahead>.93&&visible(jet.pos,victim.pos,ground)){
    if(!jet.warned){play('rescueBeacon');jet.warned=true}
    m.warning='BLUE TRACKING FINCH';
  }
  // Crossing the screen boundary makes Gold acquire a fresh track.
  if(jet.trackingFinch!==(victim===s.finch)){jet.trackingFinch=victim===s.finch;jet.track=0}
  const screening=jet.slot===2&&s.role==='attack'&&!s.finch.hidden&&s.finch.rounds;
  const reach=!jet.hostile?2.7:screening?4.2:victim===s.finch?1.6:2.19;
  if(range>reach*NM||range<800||ahead<.93||!visible(jet.pos,victim.pos,ground)){
    jet.track=0;return;
  }
  jet.track=(jet.track||0)+dt;
  if(jet.track<(jet.hostile?1.9*skill.reaction:s.role==='cover'?.4:1))return;
  const missile=actor(s,'missile',jet.hostile?'Inbound':'Finch shot',jet.pos,jet.hostile);
  const shot={pos:missile.pos,dir:dir.clone(),rot:new Quaternion(),motion:position(),previous:victim.pos.clone(),
    age:0,arc:0,store:screening?'missileHeavy':'missile',launchSpeed:190,trace:victim===f?.26*skill.aim:1};
  s.flights.push({missile,victim,source:jet.label,target:victim.pos,rockets:[shot]});
  jet.next=f.time+17;jet.rounds--;jet.track=0;
  if(!jet.hostile){
    if(s.role==='attack')transmit(m,f,'Finch · Missile away. That was my last round. The rest are yours.');
    play('missile');
  }
}

function missiles(f,m,s,dt,ground,play,toast){
  for(let i=s.flights.length-1;i>=0;i--){
    const flight=s.flights[i],{victim,missile,rockets:[shot]}=flight;
    const result=flyMissile(f,flight,dt,ground);
    missile.hdg=Math.atan2(shot.dir.x,-shot.dir.z);
    missile.pitch=Math.asin(clamp(shot.dir.y,-1,1));
    if(!result&&!victim.hidden){
      if(victim===f)m.warning='MISSILE  ·  BANK HARD';
      else if(victim===s.finch&&!m.warning?.includes('BANK'))m.warning='FINCH UNDER FIRE';
      continue;
    }
    missile.hidden=true;
    s.flights.splice(i,1);
    if(victim.hidden)continue;
    if(result!=='hit'){
      if(victim===f)toast('Missile defeated');
      continue;
    }
    burst(m,f,missile.pos);
    if(victim===f){
      play('impact');
      if(++s.hits>=2)f.failure='A second missile caught you. Bank hard as soon as the launch warning sounds.';
      else toast('Hit  ·  One more ends the flight',3);
    }else{
      victim.hidden=true;
      if(victim===s.finch){
        play('impact');
        s.lostTo=flight.source;
        transmit(m,f,'Finch · Both engines out. I’m getting out. They’re all coming for you.');
        toast('Finch ejected  ·  Clean sweep lost',3);
      }else{s.finchKill=victim.label;play('splashDrone');toast('Finch downed '+victim.label)}
    }
  }
}

function formation(f,m,s,dt,ground,play){
  const {finch,jets:[red,blue,gold,grey]}=s;
  if(!s.role&&(red.hidden||red.pos.z>=f.pos.z||!m.rockets.some(shot=>shot.track===red)&&red.pos.distanceTo(f.pos)<NM||f.time>110)){
    s.role=red.hidden?'attack':'cover';
    if(s.role==='attack')transmit(m,f,'Finch · There’s my gap. I’ll take Gold. Get Blue off my tail!');
    else transmit(m,f,'Finch · Red got through. I’ll stay back and clear your tail. You take Blue.');
  }
  if(!finch.hidden){
    const mark=s.role==='attack'?gold:red;
    const hunting=s.role&&!mark.hidden&&(finch.rounds||s.flights.some(a=>a.victim===mark));
    const goal=hunting?mark.pos:station.copy(f.pos).addScaledVector(f.forward,-520);
    if(!hunting){goal.x+=290;goal.y=Math.max(2550,f.pos.y+70)}
    steer(finch,goal,hunting?220:clamp(f.speed+(goal.z<finch.pos.z?10:-10),155,255),.105,dt);
    if(hunting)fire(f,m,s,finch,mark,dt,ground,play);
  }
  for(const jet of s.jets){
    if(jet.hidden)continue;
    const far=jet===gold||jet===grey;
    if(far&&!finch.hidden&&(!s.role||jet===grey&&!gold.hidden&&!blue.hidden&&jet.pos.x<13800)){
      steer(jet,station.copy(jet.pos).setX(jet.pos.x+1000),168,.1,dt);
      continue;
    }
    const protectedWing=finch.pos.distanceTo(f.pos)<2*NM;
    const victim=!finch.hidden&&s.role==='attack'&&(jet===blue||jet===gold&&finch.rounds&&!protectedWing)?finch:f;
    // Keep the second element spread until its leader commits.
    const goal=station.copy(victim.pos);
    if((jet===blue&&!s.role)||(jet===grey&&!gold.hidden&&protectedWing))goal.x+=3900;
    goal.y=clamp(goal.y,2500,4200)+(jet.slot%2?110:-110);
    const closing=jet===grey&&jet.pos.distanceTo(f.pos)>6*NM;
    steer(jet,goal,closing?290:far?205:180,.07*pilotSkill(m.difficulty).turn,dt);
    fire(f,m,s,jet,victim,dt,ground,play);
  }
}

const sight={cone:.98,minimum:320,reach:2*NM,seconds:.95};
const interceptAssist={response:.1,turn:158,boost:.45};
function weapons(f,m,s,alive,dt,ground,play){
  const [red,,gold]=s.jets;
  const assigned=s.finch.hidden?null:s.role==='attack'?gold:s.role==='cover'?red:null;
  const covered=assigned&&(s.finch.rounds||s.flights.some(a=>a.victim===assigned));
  const eligible=alive.filter(j=>!covered||j!==assigned);
  // Keep defense opt-in. The first switch picks the incoming shot, but
  // neither an automatic handoff nor a held trigger can spend a spare.
  const inbound=s.flights.find(a=>a.victim===f&&a.missile.pos.distanceTo(f.pos)<=sight.reach)?.missile;
  if(inbound&&eligible.length&&m.loadout.missiles)eligible.push(inbound);
  const tracks=scanSortie(f,m,eligible,dt,ground,sight);
  const current=tracks.find(t=>t.target===s.focus),cycle=m.switchTarget;
  const threat=inbound&&tracks.find(t=>t.target===inbound);
  const offer=threat?.valid&&current!==threat;
  if(cycle&&offer){s.manualTrack=threat;m.switchTarget=false}
  const manual=cycleSortie(m,s,tracks);
  if(threat&&manual!==threat)threat.valid=false;
  const t=manual||(current?.valid?current:nextTrack(tracks)||current||tracks[0]);
  if(!t){
    s.lock=0;s.tracking=null;s.lockReady=false;
    s.focus=alive[0];m.target=s.focus.pos;s.label=s.focus.label;
    m.text='Cover Finch  ·  '+s.label;
    return;
  }
  const jet=s.focus=t.target;
  const fire=designate(f,m,s,t,play);
  const order=!s.role&&jet===red?(m.order?.code==='rear'?'Leave Red for Finch':'Split Red'):jet===s.jets[1]&&s.role==='attack'&&!s.finch.hidden?'Save Finch':'Hunt '+jet.label;
  m.text=order+'  ·  '+(m.ready?'Fire on '+jet.label:t.range<=sight.minimum?'Extend and turn back':
    !t.centered?'Center '+jet.label:!t.clear?'Close to 2 NM':t.lock===1?'Next shot':'Hold for lock');
  if(t===threat)m.text=m.ready?'Fire  ·  Intercept':t.valid?'Hold for intercept':'Break away  ·  Bank hard';
  if(fire&&!cycle){
    const next=releaseTrack(f,m,s,t,play,t===threat?interceptAssist:undefined);
    if(next){s.focus=next.target;m.text='Next  ·  '+next.id}
  }
  if(t.away&&t.selected)m.text='Missile away  ·  '+jet.label;
  if(offer&&!m.ready&&t!==threat)m.text='Switch target  ·  Intercept';
}

function playerMissiles(f,m,s,dt,ground,play,toast){
  stepSalvo(f,m,dt,ground,(shot,result)=>{
    const jet=shot.track;
    if(result==='hit'){
      jet.hidden=true;burst(m,f,jet.pos);
      const index=m.airTracks.findIndex(t=>t.target===jet);
      if(index>=0)m.airTracks.splice(index,1);
      m.impacts.at(-1).serial=shot.serial;
      if(jet.kind==='missile'){
        s.flights=s.flights.filter(a=>a.missile!==jet);
        if(!s.flights.some(a=>a.victim===f))m.warning='';
        s.intercepts++;play('airBurst');toast('Intercept  ·  '+m.loadout.missiles+' shots left');
      }else{s.kills++;play('splashDrone');toast(jet.label+' down')}
    }else if(result==='miss'){play('airBurst');toast('Miss  ·  Reacquire '+jet.label)}
  });
}

function tick(f,m,dt,play,toast,ground,s){
  if(!s.called&&f.time>16&&m.order?.code!=='rear'){
    s.called=true;
    transmit(m,f,'Finch · Those stolen trainers are carrying live rounds. Drop Red before we cross.');
  }
  formation(f,m,s,dt,ground,play);
  missiles(f,m,s,dt,ground,play,toast);
  if(f.failure)return;

  const alive=s.jets.filter(j=>!j.hidden);
  const [,blue,gold,grey]=s.jets;
  if(blue.hidden&&!grey.hidden&&!s.crossing&&!gold.hidden&&!s.finch.hidden){
    s.crossing=true;
    toast('Grey turning in from the east',4);
  }
  const escort=s.role==='attack'&&blue.hidden&&!s.finch.hidden&&!gold.hidden&&s.finch.rounds&&!m.rockets.length&&gold.pos.distanceTo(f.pos)>2*NM;
  if(escort){
    if(!s.join){
      s.join=position();
      if(!s.flights.some(a=>a.victim===s.finch))transmit(m,f,'Finch · Gold has me on his scope. Stay within two miles and draw his fire while I shoot.');
    }
    const distance=f.pos.distanceTo(s.finch.pos)/NM;
    const spacing=distance.toFixed(1)+' / 2 NM';
    if(distance>=2&&!grey.hidden&&facing(f,grey.pos)>.9){
      weapons(f,m,s,alive,dt,ground,play);
      if(!m.rockets.length&&!m.ready)m.text='Finch exposed  ·  '+spacing;
    }else{
      if(m.airTracks)m.airTracks.length=0;
      s.manualTrack=null;m.switchTarget=false;
      s.tracking=null;s.lock=0;s.lockReady=false;
      m.target=s.join.copy(s.finch.pos);
      m.target.x+=420;
      s.label='Finch wing';
      m.text=(distance<2?'Cover Finch  ·  375 kt':'Rejoin Finch')+'  ·  '+spacing;
    }
  }else if(alive.length)weapons(f,m,s,alive,dt,ground,play);
  if(m.rockets.length)playerMissiles(f,m,s,dt,ground,play,toast);
  const left=s.jets.filter(j=>!j.hidden).length;
  m.ratio=1-left/4;
  m.index=4-left;
  const duty=s.finch.hidden?'out':!s.role?'· 1 shot':s.finch.rounds?(s.role==='attack'?'→ Gold':'→ Red'):'· 0 shots';
  const count=escort&&!grey.hidden?'Grey '+(grey.pos.distanceTo(f.pos)/NM).toFixed(1)+' NM':left+' left';
  s.status=count+' · Finch '+duty+(s.hits?' · HIT':'');
  if(!left){
    if(s.flights.some(a=>a.missile.hostile)){m.text='All four down  ·  Evade the last shot';return}
    if(!s.kills){f.failure='You must down a trainer yourself.';return}
    m.done=true;
    s.clean=!s.finch.hidden;
    s.reward=s.clean?'All four down. Finch made it home on one engine.':s.lostTo+' hit Finch. Rescue has her beacon.';
    s.reward+=' Intercepts '+s.intercepts+' · Hits taken '+s.hits+' · Shots left '+m.loadout.missiles;
    m.text='Shipping lanes clear';
    if(s.clean)transmit(m,f,'Finch · I can see the ferries again. Fly my left side on the way home.');
  }else if(!m.loadout.missiles&&!m.rockets.length&&!(left===1&&s.flights.some(a=>!a.missile.hostile))){
    f.failure='Out of missiles with trainers still flying. Wait for a straight pass before firing.';
  }
}
export default {spec,prepare,tick};
