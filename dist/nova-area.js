// Advance scenery on the flight clock. Every wave visits the same bands
// once, even when several simulation steps pass between rendered frames.
import {planDistrictWave} from './ruins.js';
import {forestWave} from './blowdown.js';
import {strikeWorld} from './worldDamage.js';
import {damageReporter,flushDamage} from './ga-damage.js';
import {NOVA_RADIUS,NOVA_SPEED} from './nova.js';

// At the current speed each band lasts 50 ms. The separately registered
// traffic and fixture layers are sampled at half that rate.
const last=48,width=NOVA_RADIUS/last;
const waves=new WeakMap();

export function applyNovaArea(event,elapsed,mission){
  const {pos,time}=event;
  if(elapsed<0||!Number.isFinite(elapsed+time+pos.x+pos.y+pos.z))return 0;
  const through=Math.min(last,Math.floor(elapsed*NOVA_SPEED/width+1e-7));
  let wave=waves.get(event);
  if(!wave){
    const center=pos.clone();
    wave={center,next:0,district:planDistrictWave(center,NOVA_RADIUS,width),
      forest:forestWave(center,time,NOVA_RADIUS,NOVA_SPEED,width)};
    waves.set(event,wave);
  }
  if(wave.next>through)return 0;
  const report=mission?damageReporter(mission):undefined;
  let count=0;
  wave.forest?.(through*width);
  while(wave.next<=through){
    const ring=wave.next++,radius=ring*width,at=time+radius/NOVA_SPEED;
    count+=wave.district?.(ring,at,report)??0;
    if(ring%2===0)count+=strikeWorld(wave.center,radius,at,'bombNova',report);
  }
  if(through===last){
    wave.district=wave.forest=null;
    if(report)flushDamage(mission);
  }
  return count;
}
