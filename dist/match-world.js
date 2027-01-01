// Per-match cursor, independent of the jet's life and the five-second FX
// feed. Every pilot replays the same ordered strikes on the same map.
import {Vector3} from './three.module.js';
import {ground,damageTerrain,riverWater} from './terrain.js';
import {craterReach} from './craters.js';
import {damageScenery} from './ruins.js';
import {cities,cityLots} from './skyline-plan.js';
import {applyGlassPass} from './skyline.js';
import {strikeWorld} from './worldDamage.js';

function lotHit([district,index,stamp,bearing],time=stamp/100){
  const city=cities[district],lot=city&&cityLots(city)[index];
  if(!lot)return;
  // Preserve the server's direct hit even on a roof whose rendered slope
  // falls below the simpler collision hull. Never start a second blast.
  const p=new Vector3(lot.x+Math.cos(bearing/100),city.y+lot.h/2,lot.z+Math.sin(bearing/100));
  damageScenery(p,.05,time);
}

function strike(record){
  const {kind,time,surface,radius,velocity,lots}=record;
  const p=new Vector3().fromArray(record.pos);
  // The server's survey takes a maximum across 100 m. A real ground hit
  // belongs on the client's common 6.25 m mesh, including previous cuts.
  const y=ground(p.x,p.z);
  if(surface==='ground')p.y=Math.max(0,y);
  const wet=y<=0||riverWater(p.x,p.z,y);
  const terrain=!wet&&surface!=='ship'&&surface!=='deck'&&surface!=='air';
  // Sample vehicles before excavating the road under their wheels.
  strikeWorld(p,radius,time,kind);
  const cut=terrain&&damageTerrain(p,radius,time,kind,velocity&&new Vector3().fromArray(velocity));
  damageScenery(p,radius,time,null,false,cut?craterReach(radius,kind):0);
  if(lots)for(const lot of lots)lotHit(lot,time);
}

export function matchWorld(){
  let applied=0,buildings=0;
  const wrecks={};
  return function sync(m,frame,dt,play,observer,quiet=false){
    const now=frame.time;
    // Move smoothly between 10 Hz samples. Freeze with a stalled stream.
    m.worldTime=Math.max(now,Math.min(now+.12,(m.worldTime??now)+dt));
    const records=frame.worldDamage;
    if(records){
      while(applied<records.length){
        const hit=records[applied++];
        if(hit.kind==='vessel')wrecks[hit.id]=hit.time;
        else if(hit.kind==='glass'){
          if(applyGlassPass(hit)&&!quiet&&now-hit.time<.4&&observer&&
            Math.hypot(hit.pos[0]-observer.x,hit.pos[1]-observer.y,hit.pos[2]-observer.z)<185)play('glass');
        }else strike(hit);
      }
    }else{
      // Full city-only snapshots from the previous wire format.
      while(buildings<(frame.cityDamage?.length??0))lotHit(frame.cityDamage[buildings++]);
    }
    m.wrecks=wrecks;
  };
}
