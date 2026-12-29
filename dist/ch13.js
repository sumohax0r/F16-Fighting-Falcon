import {carrier} from './airfields.js';
import {clamp,position,NM,headingText} from './flight.js';
import {actor,burst,clock,nm} from './story-tools.js';
import {startBattle,tickBattle,tickSite} from './story-battle.js';

const deck=[carrier.x,carrier.y+2,carrier.z+carrier.touchdown];
const hold=[7900,420,35300];
const west=[-34400,125,38800];
const spec={
  name:'The Lease Line',call:'',order:'',mode:'Fleet defense',icon:'flight',weather:1,duration:'6–9 min',
  brief:'Cover Vey’s landing. Keep both the helicopter and the deck undamaged to earn fighter cover.',
  story:'The lease expires at sundown. The two governments can extend it only aboard the carrier. Palisade has sent fighters high and cruise missiles just above the waves.',
  lesson:'Center the fighter ahead within 2.7 NM. On green, press Space or Fire. Bank and pull to dodge. Save a missile for the last skimmer.',
  detail:'Two hits close the deck. Turn east as soon as the first skimmer is down. Fly straight to Vey if fuel is low, or join on the north side to meet the raid from 060°. If Kite survived the diversion intact, she’ll take the far fighter.',
  facts:[['Weapons','6 missiles'],['Join','2 NM'],['Final cover','3 NM']],
  steps:['Down the western fighter, then the low missile','Race east to join Vey within 2 NM and stop two fighters','Turn west for the last skimmer. Be within 3 NM of the deck at touchdown'],
  outcome:'The delegation signs the extension on the flight deck. The witness ferry has a port.',
  start:{pos:[-2800,850,34300],hdg:262,speed:202,throttle:.55},
  route:[[-10800,950,35400],west,hold,[-21600,130,35300],deck]
};

function prepare(m,s){
  s.deck={label:'Deck',pos:position(...deck)};
  s.vey=actor(s,'heli','Vey',hold);
  for(const side of [-1,1]){
    const boat=actor(s,'boat','Picket',[carrier.x+side*970,0,carrier.z-620]);
    boat.hdg=side*.32;
  }
  Object.assign(s,{phase:'west',damage:0,intercepts:0,orbit:0,approach:0,reserve:225});
  m.index=0;m.target=m.path[0];
}

function launchSkimmer(m,s,last,play,toast){
  m.index=last?3:1;
  s.phase=last?'final':'skimmer';
  const a=s.skimmer=actor(s,'missile','Sea skimmer',m.path[m.index],true);
  const d=s.deck.pos.clone().sub(a.pos);
  a.hdg=Math.atan2(d.x,-d.z);
  a.pitch=Math.asin(d.y/d.length());
  s.distance=d.length();
  s.speed=last?165:215;
  toast('Picket · Low missile from '+headingText(a.hdg+Math.PI)+'° toward deck',4);
  play('alert');
}

function intercept(f,m,s,dt,play,toast,ground){
  const a=s.skimmer,d=a.pos.distanceTo(s.deck.pos);
  a.pos.lerp(s.deck.pos,clamp(dt*s.speed/Math.max(.01,d)));
  const left=a.pos.distanceTo(s.deck.pos);
  m.ratio=(s.phase==='final'?.65:.13)+.18*(1-left/s.distance);
  if(left<1){
    burst(m,f,a.pos);play('impact');
    // A shot still chasing the round cannot follow the next target.
    m.rockets.length=0;
    if(++s.damage>=2)f.failure='Flight deck closed after two hits. Intercept the low missiles farther west.';
    else toast('Deck hit · One more closes the landing lane');
  }else if(s.phase==='final'&&!s.damage&&!m.loadout.missiles&&!m.rockets.length){
    // With an intact deck, spending the last rail needn't lose the flight.
    m.target=s.deck.pos;s.label='Joint deck';s.status='Deck impact '+clock(left/s.speed);
    m.text='Out of missiles · Cover deck within 3 NM';
    return;
  }else if(tickSite(f,m,s,dt,cue=>play(cue==='splashDrone'?'airBurst':cue),toast,ground,a)){
    m.impacts.at(-1).kind='air';
    s.intercepts++;toast('Sea skimmer destroyed');
  }else{
    s.status='Deck impact '+clock(left/s.speed);
    m.warning=left<35*s.speed?'DECK THREAT · '+clock(left/s.speed):'';
    return;
  }
  a.hidden=true;m.ready=false;m.button='';m.aim=0;
  m.index=s.phase==='final'?4:2;
  s.phase=m.index===4?'cover':'join';
  m.target=m.path[m.index];
  if(s.phase==='join'){
    s.beat=1;
    m.target=s.vey.pos;s.label='Vey';
    m.text='Turn east · Join Vey within 2 NM';
    s.status='Vey fuel '+clock(s.reserve);
  }
}

function flyDelegation(s,dt){
  const h=s.vey;
  if(s.beat!==2){
    // Hold clear of the ship while the fighters are still engaged.
    s.orbit+=dt*.067;
    h.pos.set(hold[0]+840*Math.cos(s.orbit),hold[1],hold[2]+840*Math.sin(s.orbit));
    h.hdg=Math.PI+s.orbit;h.bank=.36;
    return;
  }
  const p=s.deck.pos;
  s.approach+=dt;
  const t=clamp(s.approach/s.transit);
  const course=Math.atan2(p.x-h.pos.x,h.pos.z-p.z);
  h.hdg+=clamp(Math.atan2(Math.sin(course-h.hdg),Math.cos(course-h.hdg)),-dt*.8,dt*.8);
  h.bank=Math.max(0,h.bank-dt*.35);
  // Flare to a hover over the stern before settling onto the deck.
  const u=t<.9?t/.95:1-(1-t)**2/.19;
  h.pos.lerpVectors(s.startFinal,p,u);
  h.pos.y+=Math.sin(Math.PI*t)*24;
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  flyDelegation(s,dt);
  if(s.phase==='join'){
    const distance=f.pos.distanceTo(s.vey.pos);
    m.target=s.vey.pos;s.label='Vey';s.reserve-=dt;s.status='Vey fuel '+clock(s.reserve)+' · Raid from 060°';
    if(s.reserve<=0){f.failure='Vey reached diversion fuel. Turn east as soon as the first skimmer is down.';return}
    m.text='Join Vey within 2 NM · '+nm(distance)+(s.reserve>45?' · North side for early shots':' · Fly direct');
    m.ratio=.31+.2*clamp(1-distance/28000);
    if(distance>2*NM)return;
    s.phase='east';
    // Anchor the inbound corridor to Vey. A northern join shortens the
    // intercept without turning the raid to match the player's heading.
    const b=startBattle(f,m,s,{count:2,wingman:!!s.flags.c08,escort:s.vey,escortHP:2,range:5400,bearing:Math.PI/3});
    for(const jet of b.jets){
      jet.pos.x+=s.vey.pos.x-f.pos.x;
      jet.pos.z+=s.vey.pos.z-f.pos.z;
      jet.pos.y=Math.max(jet.pos.y,450+ground(jet.pos.x,jet.pos.z));
    }
    toast(b.wing?'Two raiders · Kite takes Raider 2':'Two raiders · Protect Vey',4);
  }
  if(s.phase==='west'||s.phase==='east'){
    const east=s.phase==='east';
    if(!s.battle)startBattle(f,m,s,{count:1,range:8300,escort:s.deck,escortHP:2});
    const b=s.battle;
    const clear=tickBattle(f,m,s,dt,cue=>{
      if(cue!=='splashDrone'||b.remaining)play(cue);
    },toast,ground);
    const threat=b.remaining+' hostile'+(b.remaining===1?'':'s');
    const asset=b.escort.label+' '+(b.escortHP-b.escortHits)+'/2';
    s.status=(east&&b.remaining&&b.launches%2?'Targeting '+asset:threat+' · '+asset)+' · Raid '+clock(b.limit-b.elapsed);
    m.ratio=(east?.51:0)+.13*(1-s.battle.remaining/s.battle.jets.length);
    if(!clear)return;
    if(east){
      s.beat=2;
      s.startFinal=s.vey.pos.clone();
      s.transit=s.startFinal.distanceTo(s.deck.pos)/68;
    }else s.damage+=s.battle.escortHits;
    launchSkimmer(m,s,east,play,toast);
  }
  if(s.phase==='skimmer'||s.phase==='final')intercept(f,m,s,dt,play,toast,ground);
  if(f.failure)return;
  if(s.phase==='final'&&s.approach>=s.transit){
    f.failure='Vey diverted with a missile still inbound. Turn west immediately after the raid.';
    return;
  }
  if(s.phase==='cover'){
    const d=f.pos.distanceTo(s.deck.pos);
    m.target=m.path[4];s.label='Joint deck';
    s.status='Touchdown '+clock(s.transit-s.approach);
    m.ratio=.83+.17*clamp(s.approach/s.transit);
    m.text=(d>3*NM?'Return to deck':'Orbit over deck')+' · Within 3 NM · '+nm(d);
    if(s.approach<s.transit)return;
    if(d>3*NM){
      f.failure='Vey diverted without top cover. Return within 3 NM of the deck before touchdown.';
      return;
    }
    m.done=true;s.status='Vey aboard';m.text='Deck secured';
    s.clean=!s.damage&&!s.battle.escortHits;
    toast('Vey aboard · Deck secured');
    s.reward=(s.damage?'Deck hit. ':'Deck intact. ')+(s.battle.escortHits?'Vey hit. ':'Vey safe. ')+
      (s.clean?'Naval fighters can cover the air bridge.':'Repairs delay fighter cover.');
  }
}

export default {spec,prepare,tick};
