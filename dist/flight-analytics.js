import {serviceSeconds} from './ground-crew.js';
import {track} from './analytics.js';

const mile=1609.344,nm=1852,feet=3.28084,mph=3600/mile;
const cameraViews=['chase','cockpit','wide'];
const surfaces=new Set(['air','carrier','runway','pavement','road','grass','water']);
const surface=value=>surfaces.has(value)?value:'terrain';
const round=n=>Math.round(n*100)/100;
const progressInterval=30;
const onWheels=f=>!!(f.grounded||f.settling);
const serviced=m=>m.online?m.code==='BASE'&&m.ratio===1:m.parking?.elapsed>=serviceSeconds;

// One session covers the entire match. Its clock follows live physics,
// independently of time spent paused, reviewing footage or awaiting respawn.
export function flightAnalytics(send=track){
  let session=null;
  function emit(name,params){
    if(session)send(name,{game_mode:session.mode,mission_id:session.id,...params});
  }
  function peaks(s,f){
    s.peakMph=Math.max(s.peakMph,f.speed*mph);
    s.peakMach=Math.max(s.peakMach,f.mach);
    s.peakFeet=Math.max(s.peakFeet,f.alt*feet);
    s.peakG=Math.max(s.peakG,f.g);
  }
  function bind(s,f,m){
    s.f=f;s.m=m;
    s.at=f.time;s.distance=f.distance;
    s.ground=s.wheels=onWheels(f);s.surface=surface(f.surface);
    s.subsonic=f.mach<1;s.serviced=serviced(m);s.crashed=false;
    peaks(s,f);
  }
  function start(f,m,view,location){
    if(session)return;
    const mode=m.online?'multiplayer':m.id?'mission':'free_flight';
    session={mode,id:m.id,seconds:0,meters:0,afterburner:0,airborne:0,supersonic:0,
      sent:{},lastFlush:0,peakMph:0,peakMach:0,peakFeet:0,peakG:0,
      takeoffs:0,landings:0,crashes:0,respawns:0};
    bind(session,f,m);
    const params={camera_view:cameraViews[view],weather_id:m.weather,surface:session.surface};
    if(mode==='free_flight'&&Number.isInteger(location))params.location_id=location;
    emit('flight_start',params);
  }
  function respawn(f,m){
    if(!session)return;
    session.respawns++;
    bind(session,f,m);
  }
  function flush(){
    const s=session;
    if(!s)return;
    // Subtract previously reported rounded totals. Short visibility
    // changes therefore cannot accumulate rounding error or double-count.
    const delta={distance_miles:s.meters/mile,nautical_miles:s.meters/nm,
      flight_seconds:s.seconds,afterburner_seconds:s.afterburner,
      airborne_seconds:s.airborne,supersonic_seconds:s.supersonic};
    let changed=false;
    for(const key in delta){
      const total=Math.round(delta[key]*1e6);
      delta[key]=(total-(s.sent[key]||0))/1e6;
      s.sent[key]=total;
      if(delta[key]>0)changed=true;
    }
    s.lastFlush=s.seconds;
    if(changed)emit('flight_progress',delta);
  }
  // Measure each physics interval so that taxi, launch and rollout
  // distance stay out of the miles flown, including low-FPS frames that
  // straddle a landing. Suspension rebounds belong to the same rollout.
  function step(){
    const s=session;
    if(!s||s.crashed)return;
    const f=s.f;
    if(f.time===s.at&&f.distance===s.distance)return;
    const dt=Math.max(0,f.time-s.at);
    s.seconds+=dt;
    if(!s.wheels){
      s.meters+=Math.max(0,f.distance-s.distance);
      s.airborne+=dt;
    }
    s.wheels=onWheels(f);
    s.at=f.time;s.distance=f.distance;
    if(f.burner>=.5)s.afterburner+=dt;
    if(f.mach>=1)s.supersonic+=dt;
    peaks(s,f);
  }
  function sample(){
    const s=session;
    if(!s||s.crashed)return;
    // Also covers a last sample on exit or a network state correction.
    step();
    const f=s.f,m=s.m;
    if(f.crashed){
      s.crashed=true;s.crashes++;
      emit('player_crash',{surface:surface(f.surface),speed_mph:round(f.speed*mph),altitude_ft:Math.round(f.alt*feet)});
    }else{
      const ground=onWheels(f);
      if(ground!==s.ground&&!f.deckDeparture){
        if(ground){
          s.landings++;
          emit('landing',{surface:surface(f.landingSurface??f.surface),speed_mph:round((f.landSpeed??f.speed)*mph),
            sink_rate_fps:round((f.landRate??0)*feet),runway:f.landingRunway||0});
        }else{
          s.takeoffs++;
          emit('takeoff',{surface:s.surface,speed_mph:round(f.speed*mph)});
        }
        s.ground=ground;
      }
      if(f.grounded)s.surface=surface(f.surface);
      if(s.subsonic&&f.mach>=1&&!ground){
        s.subsonic=false;
        emit('mach_crossing',{speed_mph:round(f.speed*mph),altitude_ft:Math.round(f.alt*feet)});
      }else if(f.mach<1&&f.boomArmed!==false)s.subsonic=true;
      const full=serviced(m);
      if(full&&!s.serviced)resupply('base');
      s.serviced=full;
    }
    if(s.seconds-s.lastFlush>=progressInterval)flush();
  }
  function end(reason){
    const s=session;
    if(!s)return;
    sample();
    flush();
    emit('flight_end',{end_reason:reason,peak_speed_mph:round(s.peakMph),peak_mach:round(s.peakMach),
      peak_altitude_ft:Math.round(s.peakFeet),peak_g:round(s.peakG),takeoffs:s.takeoffs,
      landings:s.landings,crashes:s.crashes,respawns:s.respawns});
    session=null;
  }
  function resupply(type){
    if(session)emit('resupply',{resupply_type:type,surface:surface(session.f.surface)});
  }
  return {start,respawn,step,sample,flush,end,resupply,
    get active(){return !!session},
    camera(view){emit('camera_change',{camera_view:cameraViews[view]})},
    gear(down){emit('gear_change',{gear_position:down?'down':'up'})},
    jettison(){emit('tank_jettison')}
  };
}
