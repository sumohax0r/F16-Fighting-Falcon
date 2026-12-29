// A tiny horizon probe around the aircraft. Each column stores the local
// skyline angle, wall coverage, water and snow. Rebuild only after moving,
// so looking around a parked jet doesn't redraw a cubemap.
import {Color,DataTexture,LinearFilter,RepeatWrapping,Vector3} from './three.module.js';
import {clamp,damp} from './flight.js';
import {carrier,onDeck} from './airfields.js';
import {infield,fieldSurface} from './field.js';
const samples=64;
const bearings=Array.from({length:samples},(_,i)=>{
  const a=((i+.5)/samples-.5)*2*Math.PI;
  return [Math.sin(a),Math.cos(a)];
});
export function horizonProbe(ground,trace,riverWater){
  const data=new Uint8Array(samples*4),map=new DataTexture(data,samples,1);
  map.wrapS=RepeatWrapping;
  map.minFilter=map.magFilter=LinearFilter;
  const end=new Vector3(),anchor=new Vector3();
  let last=-1;
  return {map,update(p,t,reset=false){
    const moved=p.distanceToSquared(anchor),age=t-last;
    const cut=reset||last<0||age<0||age>.32||moved>14400;
    if(!cut&&age<.25&&(age<.08||moved<36))return;
    // Smooth changes in adjacent skyline samples as the jet flies past
    // a building. A replay seek or a new aircraft must start cleanly.
    const mix=cut?1:1-Math.exp(-age*12);
    last=t;anchor.copy(p);
    for(let i=0;i<samples;i++){
      const [x,z]=bearings[i];
      let slope=-2,sea=0,snow=0,wall=0;
      for(let r=68;r<8800;r*=2.16){
        const px=p.x+x*r,pz=p.z+z*r,h=ground(px,pz);
        slope=Math.max(slope,(Math.max(0,h)-p.y)/r);
        if(r<=150){
          if(h<=0||riverWater?.(px,pz,h))sea+=.5;
          else snow+=clamp((h-1700)/940)*.5;
        }
      }
      if(p.y<670){
        end.set(p.x+x*560,p.y,p.z+z*560);
        const hit=trace(p,end);
        if(hit){
          wall=clamp(1-p.distanceTo(hit)/560);
          end.y+=340;
          slope=Math.max(slope,trace(p,end)?.61:.16);
        }
      }
      const k=i*4;
      const crest=.5+.5*slope/Math.sqrt(1+slope*slope);
      data[k]=Math.round(data[k]+mix*(255*crest-data[k]));
      data[k+1]=Math.round(data[k+1]+mix*(255*wall-data[k+1]));
      data[k+2]=Math.round(data[k+2]+mix*(255*sea-data[k+2]));
      data[k+3]=Math.round(data[k+3]+mix*(255*snow-data[k+3]));
    }
    map.needsUpdate=true;
  }};
}

// Estimate the diffuse light reaching the underside from a footprint
// that grows with height. Two rings resolve a shoreline, runway edge or
// ship deck without taking a colour sample from a previous camera view.
function groundLight(ground,trace,riverWater){
  const anchor=new Vector3(),normal=new Vector3(),end=new Vector3();
  const surface=new Color(),radiance=new Color(),snow=new Color(.43,.48,.54);
  let last=-1,open=1;
  return (pos,agl,time,reset,w,direct)=>{
    const age=time-last,moved=pos.distanceToSquared(anchor);
    if(reset||last<0||age<0||age>.3||moved>14400||(age>=.08&&moved>16)){
      last=time;anchor.copy(pos);
      const center=onDeck(pos.x,pos.z)?carrier.y:Math.max(0,ground(pos.x,pos.z));
      surface.setRGB(0,0,0);normal.set(0,1,0);
      open=1;
      for(let i=0;i<16;i++){
        const [x,z]=bearings[(i%8)*8+(i<8?0:4)];
        const r=(7+.43*agl)*(i<8?1:3.2);
        const px=pos.x+r*x,pz=pos.z+r*z;
        const deck=onDeck(px,pz),h=deck?carrier.y:ground(px,pz);
        const slope=clamp((Math.max(0,h)-center)/r,-1,1);
        const weight=(i<8?.6:.4)/8;
        normal.x-=2*weight*slope*x;normal.z-=2*weight*slope*z;
        if(deck)radiance.setRGB(.14,.145,.151);
        else if(h<=0)radiance.setRGB(.052,.146,.216);
        else if(riverWater?.(px,pz,h))radiance.setRGB(.05,.194,.177);
        else if(infield(px,pz)&&fieldSurface(px,pz)!=='grass')radiance.setRGB(.202,.192,.176);
        else{
          const rock=clamp(Math.abs(slope)*1.6+(h-850)/960);
          radiance.setRGB(.154+.062*rock,.192+.01*rock,.102+.078*rock);
          radiance.lerp(snow,clamp((h-1430)/790-.32*Math.abs(slope)));
        }
        surface.add(radiance.multiplyScalar(weight));
        // Higher opposing slopes and nearby buildings reduce the
        // fraction of skylight available to illuminate this patch.
        const rise=Math.max(0,(h-pos.y)/r);
        open-=weight*rise*rise/(1+rise*rise);
        if(i<8&&pos.y<670){
          end.set(pos.x+x*135,pos.y,pos.z+z*135);
          const wall=trace(pos,end);
          if(wall)open-=.085*clamp(1-pos.distanceTo(wall)/135);
        }
      }
      normal.normalize();
      open=clamp(open,.22,1);
    }
    // Colour follows the current sky and the illumination of the slope,
    // even when stationary under a changing weather front.
    const sun=clamp(normal.dot(w.sun))*direct*(1-.78*(w.mist||0));
    radiance.copy(w.sunlight).multiplyScalar(.76*sun).add(w.ambient);
    return radiance.multiply(surface).multiplyScalar(.36+.64*open);
  };
}

export function localLighting(ground,trace,jet,riverWater){
  const probe=horizonProbe(ground,trace,riverWater),target=new Color(),ray=new Vector3();
  const reflected=groundLight(ground,trace,riverWater),previous=new Vector3();
  const light={ridge:null,bounce:new Color(.13,.15,.18),direct:1,flash:0,exposure:1};
  const u=jet.reflection;
  u.localRidge.value=probe.map;
  let owner=null,last=-1;
  return (f,w,m,camera,direct,tier,dt,time,effects)=>{
    const {pos}=f;
    const reset=owner!==f||time<last||time-last>.32||previous.distanceToSquared(pos)>14400;
    const cut=reset||dt<=0;
    owner=f;last=time;previous.copy(pos);
    const close=clamp(1-(f.agl-90)/1700);
    let energy=0;
    function flash(p,age,scale=1){
      if(!p||!(age>=0&&age<1))return;
      energy=Math.max(energy,Math.min(1,scale*1.3)*Math.exp(-age*5)/(1+pos.distanceToSquared(p)/78000));
    }
    flash(m.blast,m.blastAge);
    if(m.impacts)for(const hit of m.impacts)flash(hit.pos,time-hit.time,hit.scale);
    const exposure=1+.085*(1-direct)+.027*(w.storm||0)-
      .071*clamp((camera.getWorldDirection(ray).dot(w.sun)-.72)/.28)*direct;
    light.exposure=tier===0?1:cut?exposure:damp(light.exposure,exposure,exposure<light.exposure?5:1.7,dt);
    light.direct=direct;light.flash=energy;
    const indirect=effects?.indirect??tier>=2;
    target.setRGB(.111,.135,.166).multiplyScalar((.68+.32*direct)*(1-.84*(w.night||0))*(1-.39*(w.storm||0)));
    if(indirect&&close>0){
      const local=reflected(pos,f.agl,time,reset,w,direct);
      target.lerp(local,close*close*(3-2*close)*(1-.74*(w.mist||0)));
    }
    light.bounce.lerp(target,cut||!indirect?1:1-Math.exp(-dt*4.6));
    const mirror=tier>=3&&effects?.reflections!==false;
    const glass=tier>=3&&effects?.canopyReflections!==false;
    u.localGain.value=mirror?(.61+.34*close)*(1-.76*(w.mist||0)):0;
    if(mirror||glass)probe.update(pos,time,reset||!light.ridge);
    light.ridge=mirror||glass?probe.map:null;
    return light;
  };
}
