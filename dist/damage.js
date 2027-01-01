import * as T from './three.module.js';
import {position,clamp} from './flight.js';
import {wingPanels} from './panels.js';
import {releasePart,movePart} from './damage-release.js';
import {damageFlash} from './damage-flash.js';
import {damageStreaks} from './damage-streaks.js';
import {damagePlume} from './damage-plume.js';

// The burst starts on the remaining side of each break. The detached
// section has its own centre of mass, usually well outboard of the joint.
const joints=[
  [-2.158,-.29,.13],[2.158,-.29,.13],
  [3.74,.10,1.61],[-2.82,.12,1.37],[0,.73,4.92],
  [1.39,.16,1.04],[-1.39,.16,1.04]
];
function sequence(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

export function damageModel(scene,jet){
  const panels=wingPanels(scene,jet),debris=[];
  const effects=new T.Group();
  effects.name='Airframe damage';scene.add(effects);
  const flash=damageFlash(effects),sparks=damageStreaks(effects),plume=damagePlume(effects);
  const point=position(),velocity=position(),normal=position(),birth=position();
  let count=0,clock=-1,seed,damage=0,strike=0,vent=null;

  function anchor(site){
    const [x,y,z]=site;
    point.set(x,y,z).applyQuaternion(jet.group.quaternion).add(jet.group.position);
    normal.set(Math.sign(x),y<0?-1.5:.81,.27).normalize().applyQuaternion(jet.group.quaternion);
  }
  function rupture(site,power,id,duration){
    anchor(site);
    const random=sequence(seed^Math.imul(id+1,0x513a17));
    flash.burst(point,velocity,normal,power,random);
    sparks.burst(point,velocity,normal,power,random);
    if(duration)vent={site,last:point.clone(),start:clock,next:clock,duration,random};
  }
  function hitSite(f,power){
    // Replays before strikeRoll can still identify the impacted wing from
    // the odd/even slots in the original fracture mask.
    const side=Math.sign(f.strikeRoll)||(f.skinMask&42?1:f.skinMask&21?-1:seed&1?1:-1);
    const innerLost=count>(side>0?5:6);
    const span=innerLost?1.18:Math.min(3.38-power*2.1,count>=4?2.62:3.38);
    return [side*span,.15,1.23+power*.73];
  }
  function trail(f,now,step,severity){
    const burning=severity>=.48;
    if(!vent){
      // Resume a sustained fire after seeking without replaying the strike.
      if(!burning||!step)return;
      const site=count>=4?joints[count-1]:hitSite(f,severity);
      anchor(site);
      vent={site,last:point.clone(),start:now-1,next:now,duration:0,random:sequence(seed^count)};
    }
    const v=vent;
    if(!burning&&now-v.start>v.duration){vent=null;return}
    anchor(v.site);
    // Use the actual motion of the wound, including the slow departure
    // from the seat rails. Space emissions in flight time across each frame.
    if(step>0&&v.next<now)velocity.subVectors(point,v.last).multiplyScalar(1/step);
    v.next=Math.max(v.next,now-.18);
    for(;v.next<=now;v.next+=1/75){
      const age=now-v.next;
      birth.lerpVectors(point,v.last,step?age/step:0);
      const ignite=clamp((v.next-v.start-.075)*6);
      const heat=burning?ignite*(.52+.48*clamp((severity-.48)*2.6)):0;
      plume.emit(birth,velocity,normal,heat,v.random,age);
    }
    v.last.copy(point);
  }
  function scatter(piece,f,airborne){
    const group=jet.parts[piece];
    if(!group)return;
    // Empty racks still throw sparks. Never duplicate a jettisoned tank.
    const bare=piece<2&&!group.visible;
    if(!bare){
      const obj=group.clone(true);
      group.getWorldPosition(obj.position);group.getWorldQuaternion(obj.quaternion);
      obj.traverse(o=>{if(o.isSprite)o.visible=false});
      scene.add(obj);
      debris.push(releasePart(obj,piece,f,sequence(seed^Math.imul(piece+1,0x37a91))));
    }
    group.visible=false;
    if(airborne){
      const tank=piece<2&&!bare&&(!f.loadout||f.loadout.extra);
      const power=piece<2?.25:piece<4?.41:.65;
      rupture(joints[piece],power,piece,tank?.48:piece>=2?.74:0);
    }
  }
  function reset(){
    count=0;vent=null;
    for(const part of jet.parts)part.visible=true;
    for(const d of debris)scene.remove(d.obj);
    debris.length=0;
    flash.reset();sparks.reset();plume.reset();
  }
  return (f,dt,snap=false,abandoned=false)=>{
    // After ejection the flight clock stops but the released jet continues
    // moving. The crash renderer takes over the explosion once it breaks up.
    const now=f.time+(f.crashTime||0);
    const wreck=f.crashed&&!abandoned;
    const breakup=wreck&&f.surface!=='water'&&(f.surface==='air'||f.speed>=145||Math.abs(f.climb)>23);
    const lost=breakup?jet.parts.length:f.losses||0;
    const restore=snap||clock>now||lost<count||clock<0||seed!==f.skinSeed;
    const step=now-clock,delta=(f.damage||0)-damage,hit=(f.strike||0)-strike;
    clock=now;seed=f.skinSeed;damage=f.damage||0;strike=f.strike||0;
    if(restore)reset();
    panels(f,dt,restore);
    if(restore){
      while(count<lost)jet.parts[count++].visible=false;
      return;
    }
    if(step>0){
      flash.step(step);sparks.step(step);plume.step(step);
      for(let i=debris.length-1;i>=0;i--){
        const d=debris[i];
        const expired=d.t+step>=6;
        if(!expired)movePart(d,f,step);
        if(expired||d.obj.position.distanceToSquared(f.pos)>290000){
          scene.remove(d.obj);debris.splice(i,1);
        }
      }
    }
    const airborne=!wreck&&!f.grounded&&jet.group.visible;
    // A scrape or general fatigue can change damage without a weapon hit.
    const legacy=f.strike==null&&!f.scrapeSide&&!f.scrape;
    const legacyHit=legacy&&lost===count&&delta>.11;
    const impact=legacyHit?delta:Math.max(0,hit);
    const separating=lost>count;
    // Abrasion on both tips can total 48% damage. Only combat strikes
    // and a broken wing expose enough fuel to sustain a fire.
    const severity=lost>=4?Math.max(.5,damage):legacy?damage:strike;
    if(!airborne)vent=null;
    if(!separating&&(!airborne||(!impact&&!vent&&severity<.48)))return;
    velocity.copy(f.forward).multiplyScalar(f.speed);
    if(separating)jet.group.updateMatrixWorld(true);
    while(count<lost)scatter(count++,f,airborne);
    if(!airborne)return;
    if(impact){
      const power=clamp(.25+impact*.97);
      rupture(hitSite(f,power),power,17+Math.round(strike*1000),.24+power*.83);
    }
    if(impact||separating)sparks.step(0);
    trail(f,now,step,severity);
  };
}
