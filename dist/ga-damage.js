import {track} from './analytics.js';

// Only the live combat session owns this collector. Scene previews, saved
// replay poses and renderer-side restores never receive a reporting hook.
let active,collect;
const totals=new Map();
const types=new Map();
for(const [category,kinds] of Object.entries({
  building:['apartment','barn','boathouse','commercial','hangar','house','office','shop',
    'silo','station','terminal','tower','lighthouse','warehouse','workshop'],
  vehicle:['car','cart','tractor','truck'],
  airfield_fixture:['gate','mast','sign','windsock'],
  tree:['tree'],boat:['ship'],train_car:['train'],parked_aircraft:['parked jet'],
  aircraft:['air'],drone:['drone'],radar:['radar'],bridge_section:['bridge'],power_line_section:['power lines'],
  fuel_tank:['fuel tank'],cargo:['cargo']
}))for(const kind of kinds)types.set(kind,category);

function add(type,count){
  if(type&&Number.isSafeInteger(count)&&count>0)totals.set(type,(totals.get(type)||0)+count);
}
export function beginDamage(m){
  if(!m||m.replay||active===m)return;
  if(active)finishDamage(active);
  active=m;
  if(!m.online)collect=(kind,count=1)=>{
    if(active===m)add(types.get(kind),count);
  };
}
export function damageReporter(m){
  if(active===m)return collect;
}
// The combat stream filters by shooter and consumes each server event ID
// once. Never infer a kill from a disappearing actor or a scoreboard.
export function confirmedKill(m,isNPC){
  if(active===m&&m?.online&&typeof isNPC==='boolean')add(isNPC?'interceptor':'aircraft',1);
}
export function flushDamage(m){
  if(!totals.size||active!==m)return;
  const game_mode=m.online?'multiplayer':m.id===0?'free_flight':'mission';
  for(const [item_type,items_destroyed] of totals){
    const data={item_type,items_destroyed,game_mode};
    if(Number.isSafeInteger(m.id)&&m.id>=0)data.mission_id=m.id;
    track('item_destroyed',data);
  }
  totals.clear();
}
export function finishDamage(m){
  if(active!==m)return;
  flushDamage(m);
  active=collect=undefined;
}
