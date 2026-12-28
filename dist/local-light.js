// A tiny horizon probe around the aircraft. Each column stores the local
// skyline angle, wall coverage, water and snow. Rebuild only after moving,
// so looking around a parked jet doesn't redraw a cubemap.
import {Color,DataTexture,LinearFilter,RepeatWrapping,Vector3} from './three.module.js';
import {clamp,damp} from './flight.js';
const samples=64;
const bearings=Array.from({length:samples},(_,i)=>{
  const a=((i+.5)/samples-.5)*2*Math.PI;
  return [Math.sin(a),Math.cos(a)];
});
export function horizonProbe(ground,trace){
  const data=new Uint8Array(samples*4),map=new DataTexture(data,samples,1);
  map.wrapS=RepeatWrapping;
  map.minFilter=map.magFilter=LinearFilter;
  const end=new Vector3(),anchor=new Vector3();
  let last=-1;
  return {map,update(p,t){
    if(last>=0&&t>=last&&t-last<.25&&(t-last<.08||p.distanceToSquared(anchor)<36))return;
    last=t;anchor.copy(p);
    for(let i=0;i<samples;i++){
      const [x,z]=bearings[i];
      let slope=-2,sea=0,snow=0,wall=0;
      for(let r=68;r<8800;r*=2.16){
        const h=ground(p.x+x*r,p.z+z*r);
        slope=Math.max(slope,(Math.max(0,h)-p.y)/r);
        if(r<=150){sea+=h<=0?.5:0;snow+=clamp((h-1700)/940)*.5}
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
      data[i*4]=Math.round((.5+.5*slope/Math.sqrt(1+slope*slope))*255);
      data[i*4+1]=Math.round(255*wall);data[i*4+2]=255*sea;data[i*4+3]=255*snow;
    }
    map.needsUpdate=true;
  }};
}

export function localLighting(ground,trace,jet){
  const probe=horizonProbe(ground,trace),target=new Color(),ray=new Vector3();
  const light={ridge:probe.map,bounce:new Color(.13,.15,.18),direct:1,flash:0,exposure:1};
  const u=jet.reflection;
  u.localRidge.value=probe.map;
  let owner=null,last=-1;
  return (f,w,m,camera,direct,tier,dt,time)=>{
    const {pos}=f;
    const cut=owner!==f||time<last||time-last>.32||dt<=0;
    owner=f;last=time;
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
    const groundY=pos.y-f.agl;
    target.setRGB(.111,.135,.166);
    if(tier>=2&&close>0){
      if(groundY<1)target.setRGB(.076,.175,.222);
      else if(groundY>1900)target.setRGB(.266,.284,.31);
      else target.setRGB(.152,.162,.105);
      target.lerp(w.ambient,.085);
    }
    target.multiplyScalar((.68+.32*direct)*(1-.84*(w.night||0))*(1-.39*(w.storm||0)));
    light.bounce.lerp(target,cut?1:1-Math.exp(-dt*3.4));
    u.localGain.value=tier>=3?(.61+.34*close)*(1-.76*(w.mist||0)):0;
    if(u.localGain.value>0)probe.update(pos,time);
    return light;
  };
}
