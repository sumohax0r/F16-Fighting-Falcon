import {ignitionSeconds,seatSeconds} from './rescue-limits.js';
import {NOVA_SOUND} from './nova.js';
import {burstMaterial} from './burst-material.js';

// Resolve the bearing at arrival. The aircraft may have passed the source
// or banked through a turn while the pressure front was in flight.
export function playArrival(play,f,pos,meters,scale,material){
  const r=f.right;
  const side=r&&meters>0?((pos.x-f.pos.x)*r.x+(pos.y-f.pos.y)*r.y+(pos.z-f.pos.z)*r.z)/meters:0;
  if(side||material)play('blastWave',meters,scale,{side,material});
  else play('blastWave',meters,scale);
}

// The seat events follow the pilot's clock, including slow playback and
// pauses. The canopy itself is cued by actual inflation, not elapsed time.
export function seatStages(previous,time,play){
  if(previous<ignitionSeconds&&time>=ignitionSeconds)play('seatIgnite');
  if(previous<seatSeconds&&time>=seatSeconds)play('seatDetach');
}

// Listen at the trailing camera during a shot, then at the aircraft.
// Physical pressure fronts still reach and buffet the aircraft while the
// camera is away. Never replay an arrival that the pilot already missed.
export function createImpactAudio(watch,play){
  let aircraft,heard=false,earlyCue=false,rescue,seatTime=0,open=false,landed=false,braking=false,flutter=0,ping=0;
  const airbursts=[];
  function capture(name){
    if(name!=='blastWave'&&name!=='airBurst'&&name!=='splashDrone')return false;
    // A point-blank shot can detonate before the hold is recognized.
    // Keep that instant cue even if the player only tapped Fire.
    if(watch.phase==='arming')earlyCue=true;
    return watch.active;
  }
  function impact(f,m){
    const p=watch.impactPoint;
    if(!p)return;
    const time=f.time-(watch.impactAge||0);
    // Manual stores and guided bombs already have physical fronts. Online
    // kills enter m.impacts one tick before pressure() consumes them.
    const same=(pos,t)=>Math.abs(t-time)<.4&&pos.distanceToSquared(p)<1;
    // NOVA has its own travelling front, even on a guided hit without
    // an ordinary impact record. Only pressure() cues it at the aircraft.
    if(watch.nova??m.novaBlasts?.some(w=>same(w.pos,w.time))){
      if(!earlyCue)play('cameraImpact',NOVA_SOUND);
      return;
    }
    const front=m.fronts?.findLast(w=>same(w.p,w.time));
    const hit=m.impacts?.findLast(h=>same(h.pos,h.time));
    const scale=front?.scale??hit?.scale??watch.impactScale??1;
    const material=front?.material??(hit?.kind?burstMaterial(m,hit):
      m.blast&&same(m.blast,f.time-m.blastAge)?burstMaterial(m):undefined);
    if(!earlyCue){
      if(material)play('cameraImpact',scale,material);
      else play('cameraImpact',scale);
    }
    // A guided missile bursting in the air normally has only an
    // immediate sound. Track that front without applying any new damage.
    if(!front&&!hit&&p.distanceTo(f.pos)>(f.time-time)*340){
      airbursts.push({pos:p.clone(),time,scale,material});
    }
  }
  function update(f,m){
    if(aircraft!==f){aircraft=f;airbursts.length=0;heard=false}
    const watching=watch.phase==='impact';
    if(watching&&!heard)impact(f,m);
    heard=watching;
    // While the new round is still flying, any burst we heard belongs
    // to an earlier launch. Keep only a cue from a real early contact.
    if(watch.phase!=='arming'||!watch.impactPoint)earlyCue=false;
    for(let i=airbursts.length-1;i>=0;i--){
      const wave=airbursts[i],age=f.time-wave.time;
      const meters=f.pos.distanceTo(wave.pos);
      if(age<=22&&age*340<meters)continue;
      airbursts.splice(i,1);
      if(age<=22&&!watch.active&&!f.crashed)playArrival(play,f,wave.pos,meters,wave.scale,wave.material);
    }
    const r=m.rescue;
    if(!r)return;
    if(rescue!==r){
      rescue=r;open=landed=braking=false;seatTime=0;flutter=seatSeconds;ping=.3;
      play('seatRelease');
    }
    if(r.status==='descending'){
      seatStages(seatTime,r.time,play);seatTime=r.time;
      if(!open&&r.deploy>=.45){play('canopyOpen');open=true}
      if(open&&r.brake>.4&&!braking){play('canopyBrake');braking=true}
      if(r.brake<.1)braking=false;
      if(r.time>=flutter){
        const bank=Math.max(-1,Math.min(1,r.bank||0));
        // Use the uncompressed descent rate. A fast-forwarded glide
        // over high terrain should still sound as gentle as final approach.
        play('canopyAir',r.deploy,bank,r.sink);
        flutter=r.time+.49+.14*(r.brake||0)-.1*Math.abs(bank)+.06*Math.sin(r.time*3.25);
      }
    }else{
      if(!landed){
        if(r.status==='cut')play('canopyCut');
        else play('pilotLanding',r.status==='safe');
        landed=true;
      }
      if(r.status==='safe'&&r.elapsed>=ping){
        play('rescueBeacon');
        ping=r.elapsed+1.2;
      }
    }
  }
  // Pausing cancels the camera but freezes the clock and any approaching
  // pressure fronts. A new aircraft identity clears them on the next tick.
  function reset(){heard=earlyCue=false}
  return {capture,update,reset};
}
