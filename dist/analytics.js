// Only anonymous game metrics may leave the game. The loader connects
// after settings resolve and the configured Google tag actually loads.
let destination=null,started=false,pending=[];
const deadline=Date.now()+10000;
const privateMode=value=>value==='1'||value===1||value===true||value==='yes';
function blocked(id){
  if(typeof window==='undefined')return true;
  const browser=window.navigator||globalThis.navigator;
  return !!(browser?.globalPrivacyControl||privateMode(browser?.doNotTrack)||
    privateMode(window.doNotTrack)||privateMode(browser?.msDoNotTrack)||id&&window['ga-disable-'+id]);
}
function emit(name,params){
  window.gtag('event',name,{...params,send_to:destination});
}
export async function connectAnalytics(install){
  if(started)return;
  started=true;
  try{
    if(blocked())return;
    const id=await install(blocked);
    if(typeof id!=='string'||!/^G-[A-Z0-9]{6,16}$/.test(id)||blocked(id))return;
    destination=id;
    emit('game_open');
    if(Date.now()<=deadline)for(const [name,params] of pending)emit(name,params);
  }catch{destination=null}
  finally{pending=null}
}
// Every event has a fixed set of fields. Unlisted labels (including user
// text, invite codes, URLs and raw error messages) never enter the queue.
const events=new Map(),labels=Object.create(null);
// IDs here are small indices into bundled missions, weather and locations.
// A PIN or numbered invitation must never be mistaken for a selection.
const indices=new Set(['mission_id','weather_id','location_id','option','runway','ai_count','ai_respawn_s','player_count','separation_km']);
function allow(names,fields=''){
  const keys=fields?fields.split(' '):[];
  for(const name of names.split(' '))events.set(name,keys);
}
function values(key,choices){labels[key]=new Set(choices.split(' '))}
const mission='mission_id game_mode ';
const weapons='missile missile_lite missile_heavy missile_sprint missile_cruise rocket_pod bomb_laser bomb_laser_heavy bomb_lite bomb bomb_glide bomb_heavy bomb_xl';
allow('flight_start',mission+'location_id weather_id camera_view surface');
allow('flight_progress',mission+'distance_miles nautical_miles flight_seconds afterburner_seconds airborne_seconds supersonic_seconds');
allow('flight_end',mission+'end_reason peak_speed_mph peak_altitude_ft peak_mach peak_g takeoffs landings crashes respawns');
allow('takeoff',mission+'surface speed_mph');
allow('landing',mission+'surface speed_mph sink_rate_fps runway');
allow('player_crash mach_crossing',mission+'surface speed_mph altitude_ft');
allow('gear_change',mission+'gear_position');
allow('resupply',mission+'resupply_type surface');
allow('tank_jettison',mission.trim());
allow('camera_change',mission+'camera_view');
values('game_mode','mission free_flight multiplayer');
values('end_reason','quit disconnect lobby restart complete failed crash pagehide');
values('camera_view','chase cockpit wide');
values('gear_position','up down');
values('surface','carrier runway pavement grass water air terrain');
values('resupply_type','manual base');

allow('menu_open','menu');
allow('mission_select map_open replay_open flight_restart mission_continue','mission_id from_result');
allow('setting_change','setting option');
allow('loadout_preset','preset');
allow('loadout_change','rail store');
allow('control_guide','guide');
allow('mobile_control','control');
allow('map_action replay_action','action');
allow('aircraft_view','angle');
allow('load_error','stage error_kind');
allow('load_cancel feedback_open github_open');
allow('feedback_submit','result');
values('result','sent failed');
allow('flight_result','mission_id won');
allow('personal_best','mission_id seconds');
values('menu','free_flight story missions loadout settings graphics flight controls audio aircraft pause weather location mixer install');
values('setting','theme menu_sound motion_blur enemies difficulty targets target_type stats native_resolution flight_limit adaptive_scenery adaptive_clouds touch '+
  'location weather volume music_volume lobby_music flight_music mute assist invert radio shake quality view hints fullscreen');
values('preset','ultralight dogfight bombing_run long_range');
values('rail','tip outer inner');
values('store',weapons+' tank_lite tank tank_xl recon jammer empty');
values('guide','keyboard mouse_touch gamepad');
values('control','tilt_request joystick recenter');
values('action','in out aircraft fit overview clear camera speed photo clean bookmark playback seek');
values('angle','airframe pilot exhaust cockpit');
values('stage','title aircraft flight loadout briefing');
values('error_kind','webgl asset');

allow('missile_fired bomb_dropped weapon_impact weapon_miss',mission+'weapon_type aim_mode target_type');
allow('flares_deployed',mission+'flare_count');
allow('dogfight_start dogfight_finish',mission+'opponent_type duration_seconds outcome');
allow('item_destroyed',mission+'item_type items_destroyed');
values('weapon_type',weapons);
values('aim_mode','manual guided');
values('target_type','aircraft drone ship radar car train tree bridge building terrain water power_line parked_aircraft fuel_tank cargo airfield_fixture none');
values('opponent_type','ai player drone');
values('outcome','win loss collision disengaged exit restart respawn complete failure');
values('item_type','building tree boat vehicle train_car parked_aircraft aircraft interceptor drone radar bridge_section power_line_section fuel_tank cargo airfield_fixture');

const room='room_mode room_access room_role room_scenario player_count separation_km ai_count ai_respawn_s';
allow('room_create room_join',room+' room_source');
allow('room_start',room);
allow('room_exit',room+' room_result');
allow('room_round_end',room+' room_result round_seconds');
allow('multiplayer_menu','room_action');
allow('room_queue','queue_stage queue_reason queue_seconds');
allow('room_error','room_action room_error_type');
values('room_mode','coop teams dogfight hill');
values('room_access','private public');
values('room_role','host pilot');
values('room_scenario','low high sea');
values('room_source','direct queue list invite takeover');
values('room_action','open open_invite close create join refresh invite_copy invite_manual configure move start list wait claim stream state');
values('queue_stage','entered ready claimed cancelled expired disconnected page_exit');
values('queue_reason','capacity rooms line');
values('room_result','victory defeat lobby leave removed disconnected page_exit restarted');
values('room_error_type','invalid denied unavailable conflict expired rate_limit server network');

export function track(name,params={}){
  try{
    if(!destination&&(!pending||pending.length>=24||Date.now()>deadline))return;
    const keys=events.get(name);
    if(!keys)return;
    if(blocked(destination)){
      if(destination)window['ga-disable-'+destination]=true;
      destination=null;
      if(pending)pending.length=0;
      return;
    }
    const clean={};
    let count=0;
    for(const key of keys){
      if(!Object.hasOwn(params,key))continue;
      const value=params[key];
      if(labels[key]){
        if(!labels[key].has(value))continue;
        clean[key]=value;
      }else if(typeof value==='boolean')clean[key]=Number(value);
      else{
        if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)continue;
        if(indices.has(key)&&(!Number.isInteger(value)||value< -1||value>255))continue;
        clean[key]=value;
      }
      if(++count===24)break; // Reserve one of GA4's 25 slots for send_to.
    }
    if(destination)emit(name,clean);
    else pending.push([name,clean]);
  }catch{}
}
