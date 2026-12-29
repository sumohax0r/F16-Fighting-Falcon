// Scope telemetry to live sorties. Previews, replay poses and tests of the
// standalone simulation can use the same weapon functions without reporting.
import {track} from './analytics.js';
import {beginDamage,finishDamage,confirmedKill,flushDamage} from './ga-damage.js';

const sessions=new WeakMap();
const weapons=new Map([
  ['missile','missile'],['missileLite','missile_lite'],['missileHeavy','missile_heavy'],['rocketPod','rocket_pod'],
  ['missileSprint','missile_sprint'],['missileCruise','missile_cruise'],
  ['bombLaser','bomb_laser'],['bombLaserHeavy','bomb_laser_heavy'],
  ['bomb','bomb'],['bombLite','bomb_lite'],['bombGlide','bomb_glide'],['bombHeavy','bomb_heavy'],['bombXL','bomb_xl'],['bombNova','bomb_nova']
]);
const targets=new Map();
for(const [label,kinds] of Object.entries({
  aircraft:['air','aircraft'],drone:['drone'],ship:['ship'],radar:['radar'],
  car:['car','cart','tractor','truck'],train:['train'],tree:['tree'],bridge:['bridge'],
  building:['apartment','barn','boathouse','commercial','hangar','house','office',
    'shop','silo','station','terminal','tower','lighthouse','warehouse','workshop'],
  power_line:['power lines'],airfield_fixture:['gate','mast','sign','windsock'],
  parked_aircraft:['parked jet'],fuel_tank:['fuel tank'],cargo:['cargo'],terrain:['terrain'],water:['water']
}))for(const kind of kinds)targets.set(kind,label);
const endings=new Set(['respawn','restart','exit','failure','complete']);
const onlineWeapon={weapon_type:'missile',aim_mode:'guided'};
const emit=(s,event,params)=>track(event,{...s.context,...params});

export function beginCombat(f,m){
  if(!m||m.replay||f?.replay||sessions.has(m))return;
  const id=Number.isInteger(m.id)&&m.id>=1&&m.id<=11&&!m.online?m.id:0;
  const context={game_mode:m.online?'multiplayer':id?'mission':'free_flight',mission_id:id};
  sessions.set(m,{f,context,shots:new WeakMap(),encounter:null,tags:m.tags||0,
    flareTime:m.flares?.at(-1)?.time??-Infinity,latest:0});
  beginDamage(m);
}

function engage(s,opponent_type){
  if(s.f.crashed||s.f.failure)return;
  const now=s.f.time;
  if(!s.encounter){
    s.encounter={opponent_type,start:now};
    emit(s,'dogfight_start',{opponent_type});
  }
  s.encounter.last=now;
}

function resolve(s,outcome){
  const fight=s.encounter;
  if(!fight)return;
  s.encounter=null;
  emit(s,'dogfight_finish',{opponent_type:fight.opponent_type,outcome,
    duration_seconds:Math.max(0,Math.round(s.f.time-fight.start))});
}

export function finishCombat(m,reason){
  const s=sessions.get(m);
  if(!s)return;
  resolve(s,endings.has(reason)?reason:'exit');
  finishDamage(m);
  sessions.delete(m);
}

// Called only after a round actually leaves the rail. A round can be
// resolved on its launch tick, or survive a switch of weapon or target.
export function weaponReleased(m,shot,manual=false){
  const s=sessions.get(m),weapon_type=weapons.get(shot.store);
  if(!s||m.online||!weapon_type||s.shots.has(shot))return;
  const weapon={weapon_type,aim_mode:manual?'manual':'guided'};
  s.shots.set(shot,weapon);
  const bomb=weapon_type.startsWith('bomb');
  if(!manual&&!bomb)engage(s,m.id===5?'drone':'ai');
  emit(s,bomb?'bomb_dropped':'missile_fired',weapon);
}

export function weaponResolved(m,shot,hit,target){
  const s=sessions.get(m),weapon=s?.shots.get(shot);
  if(!weapon)return;
  s.shots.set(shot,null);
  const target_type=targets.get(target)||'none';
  const down=hit&&(target_type==='aircraft'||target_type==='drone');
  if(down)engage(s,target_type==='drone'?'drone':'ai');
  emit(s,hit?'weapon_impact':'weapon_miss',{...weapon,target_type});
  if(down)resolve(s,'win');
}

// Consume the server's authoritative event stream, never net.fire() or
// interpolated missile poses. Incoming fire affects the encounter only.
export function combatEvent(m,event,frame){
  const s=sessions.get(m);
  if(!s||!m.online||!m.playerId||!Number.isSafeInteger(event.id)||event.id<=s.latest)return;
  s.latest=event.id;
  const own=event.from===m.playerId;
  if(!own&&event.to!==m.playerId)return;
  if(event.type==='baseCity'&&own){
    emit(s,'weapon_impact',{weapon_type:event.kind==='bomb'?'bomb':'missile',aim_mode:'manual',target_type:'building'});
    emit(s,'item_destroyed',{item_type:'building',items_destroyed:event.properties||1});
    return;
  }
  if(own&&['baseBomb','baseMissile','baseHit','baseMiss'].includes(event.type)){
    const weapon={weapon_type:event.kind==='bomb'?'bomb':'missile',aim_mode:'manual'};
    if(event.type==='baseHit'||event.type==='baseMiss'){
      const hit=event.type==='baseHit';
      const target_type=hit?(event.to==='red'?'ship':'airfield_fixture'):'none';
      emit(s,hit?'weapon_impact':'weapon_miss',{...weapon,target_type});
    }else emit(s,event.type==='baseBomb'?'bomb_dropped':'missile_fired',weapon);
    return;
  }
  if(!['fire','kill','miss'].includes(event.type))return;
  const other=frame.actors.find(a=>a.id===(own?event.to:event.from));
  const opponent=other?.npc?'ai':'player';
  if(event.type==='fire'){
    engage(s,opponent);
    if(own)emit(s,'missile_fired',onlineWeapon);
  }else if(event.type==='kill'){
    if(own){
      emit(s,'weapon_impact',{...onlineWeapon,target_type:'aircraft'});
      confirmedKill(m,!!other?.npc);
    }
    resolve(s,own?'win':'loss');
  }else if(own)emit(s,'weapon_miss',{...onlineWeapon,target_type:'none'});
}

function opponent(m){
  if(m.online){
    const actors=m.networkFrame?.actors;
    if(!actors)return;
    const target=m.incoming?.from??(m.aim>=.32?m.targetId:null);
    const other=target?actors.find(a=>a.id===target&&a.alive):
      m.threat>=.32&&actors.find(a=>a.alive&&a.target===m.playerId&&a.lock>=.32);
    if(other)return other.npc?'ai':'player';
  }else if(m.id===5){
    if(m.target&&(m.aim>=.32||m.rockets.length))return 'drone';
  }else if(m.incoming||m.foe&&(m.threat>=.32||m.rockets.length||m.air&&!m.freeAim&&m.aim>=.32))return 'ai';
}

// A selection or a distant spawn is insufficient. Start at a meaningful
// air track or incoming threat and bridge short drops during a break turn.
export function combat(f,m){
  const s=sessions.get(m);
  if(!s||s.f!==f)return;
  flushDamage(m);
  for(const pair of m.flares||[]){
    if(!(pair.time>s.flareTime))continue;
    s.flareTime=pair.time;
    emit(s,'flares_deployed',{flare_count:2});
  }
  if(m.formationWon||m.done)return resolve(s,'complete');
  if(m.code==='CONTACT')return resolve(s,'collision');
  if(!m.online&&m.tags>s.tags){
    s.tags=m.tags;
    resolve(s,'loss');
    return;
  }
  if(f.failure||f.crashed)return resolve(s,'failure');
  if(f.grounded)return resolve(s,'disengaged');
  const other=opponent(m);
  if(other)engage(s,other);
  else if(s.encounter&&f.time-s.encounter.last>=8)resolve(s,'disengaged');
}
