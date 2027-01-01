import {Color,Vector3,Vector4} from './three.module.js';
import {blendWeather,weather} from './atmosphere.js';
import {carrier} from './airfields.js';
import {mainAxle,wheelBias} from './wheel-contact.js';

// A few swept patches of rubber, shared by every pavement and paint batch.
// Coordinates are local metres, so the same decal crosses runway joints.
const patches=5;
export const surfaceContactGLSL=`
uniform bool surfaceTracks,surfaceGloss,surfaceReflections;
uniform vec4 treadLine[${patches}],treadStamp[${patches}];
uniform float treadBias[${patches}];
uniform vec4 treadBounds;
float tireMark(vec2 point){
  if(!surfaceTracks||treadBounds.x>treadBounds.z)return 0.;
  vec2 dx=dFdx(point),dy=dFdy(point);
  if(any(lessThan(point,treadBounds.xy))||any(greaterThan(point,treadBounds.zw)))return 0.;
  float area=max(dot(dx,dx),dot(dy,dy));
  if(area>=.53*.53)return 0.;
  float pixel=sqrt(area);
  float ink=0.;
  for(int i=0;i<${patches};i++){
    vec4 stamp=treadStamp[i]; // length, inking at start and stop, fade
    if(stamp.w<=0.)continue;
    vec4 line=treadLine[i];
    vec2 dp=point-line.xy;
    float reach=dot(dp,line.zw);
    float crossTrack=dot(dp,vec2(-line.w,line.z));
    float edge=abs(abs(crossTrack)-1.177);
    if(edge>.32||reach<-.1||reach>stamp.x+.1)continue;
    float rubber=mix(stamp.y,stamp.z,clamp(reach/max(.1,stamp.x),0.,1.));
    rubber*=1.-max(0.,-sign(crossTrack)*treadBias[i]);
    // The main wheels are 208 mm wide with three circumferential grooves.
    // Let loading widen the patch, filtering out the ribs before the edges.
    float radius=.074+.03*rubber,aa=.015+.4*pixel;
    float width=1.-smoothstep(radius-aa,radius+aa,edge);
    // Feather the shoulder of a lightly loaded tire. Average out the
    // three grooves once their spacing is smaller than a pixel.
    float rib=min(edge,abs(edge-.034));
    float grooves=mix(.125,1.-smoothstep(.002,.006,rib),1.-smoothstep(.004,.019,pixel));
    width*=(1.-.58*grooves)*(1.-.31*(1.-rubber)*smoothstep(.044,.10,edge));
    float ends=1.-smoothstep(0.,.1,max(-reach,reach-stamp.x));
    ink=max(ink,width*ends*rubber*stamp.w);
  }
  return ink*(1.-smoothstep(.14,.53,pixel));
}`;

const unit=x=>Math.max(0,Math.min(1,x));
export function surfaceClimate(site,noiseTexture){
  const lines=Array.from({length:patches},()=>new Vector4());
  const stamps=Array.from({length:patches},()=>new Vector4(0,0,0,0));
  const bias=new Float32Array(patches);
  const bounds=new Vector4(1,1,-1,-1);
  const uniforms={
    surfaceTier:{value:2},surfaceWet:{value:0},surfaceRain:{value:0},surfaceClock:{value:0},
    surfaceTracks:{value:true},surfaceGloss:{value:true},surfaceReflections:{value:site!==carrier},
    surfaceHaze:{value:new Color(0xc6dded)},surfaceZenith:{value:new Color(0x003568)},
    treadLine:{value:lines},treadStamp:{value:stamps},treadBias:{value:bias},treadBounds:{value:bounds}
  };
  const markedAt=new Float64Array(patches);
  const axis=new Vector3(),axle=new Vector3();
  let head=-1,writing=false,alive=false,fadeAt=Infinity;

  function contact(time,dt,f){
    const paved=site===carrier?f?.surface==='carrier':f?.surface==='runway'||f?.surface==='pavement';
    const rolling=paved&&f.grounded&&!f.rebound&&!f.crashed&&f.speed>5&&
      (f.leftLoaded!==false||f.rightLoaded!==false);
    const flat=rolling&&f.gearFailure==='tire';
    const skid=rolling?unit(f.skid||0):0;
    const load=rolling?unit((f.touch||0)*1.75+(f.brake||0)*.48+(f.strut||0)*.54+(f.arrest?.26:0)+skid*.84):0;
    // Water reduces rubber transfer. A dragging flat darkens only its side.
    const peak=flat?unit(load+.68):load;
    const press=rolling?peak*unit(Math.max((f.speed-12)/36,skid*(f.speed-5)/14))*(1-.48*uniforms.surfaceWet.value):0;
    if(press>.035){
      const balance=wheelBias(f);
      const imbalance=flat?balance+(f.gearSide||0)*(1-load/peak)*(1-Math.abs(balance)):balance;
      if(f.forward)axis.copy(f.forward);
      else if(f.rot)axis.set(0,0,-1).applyQuaternion(f.rot);
      else axis.set(Math.sin(f.heading||0),0,-Math.cos(f.heading||0));
      axis.y=0;axis.normalize();
      mainAxle(f,axis,axle);
      // During a drift the outer tyre can move diagonally for several
      // metres. Merge samples along its path, not the aircraft heading.
      if(f.slip){
        const c=Math.cos(f.slip),s=Math.sin(f.slip);
        axis.set(axis.x*c-axis.z*s,0,axis.z*c+axis.x*s);
      }
      const x=axle.x-site.x,z=axle.z-site.z;
      const cur=lines[head],stamp=stamps[head];
      let sx=x-axis.x*Math.min(2,dt*f.speed),sz=z-axis.z*Math.min(2,dt*f.speed),strength=press;
      if(writing&&dt<=.15){
        const ex=cur.x+cur.z*stamp.x,ez=cur.y+cur.w*stamp.x;
        if(Math.hypot(x-ex,z-ez)<dt*f.speed*1.5+.6){
          if(stamp.x<44&&axis.x*cur.z+axis.z*cur.w>.99992&&Math.abs(press-stamp.y)<.42&&
              Math.abs(imbalance-bias[head])<.2){
            sx=cur.x;sz=cur.y;strength=stamp.y;
          }else{
            sx=ex;sz=ez;strength=stamp.z;writing=false;
          }
        }else writing=false;
      }else writing=false;
      const len=Math.hypot(x-sx,z-sz);
      if(len>.001){
        if(!writing){head=(head+1)%patches;bias[head]=imbalance}
        lines[head].set(sx,sz,(x-sx)/len,(z-sz)/len);
        stamps[head].set(len,strength,press,1);
        markedAt[head]=time;
        writing=alive=true;
      }
    }else writing=false;
    // Stationary stamps retain their exact opacity and bounds for 75 s.
    if(!alive||(!writing&&time<fadeAt))return;
    bounds.set(Infinity,Infinity,-Infinity,-Infinity);
    fadeAt=Infinity;
    alive=false;
    for(let i=0;i<patches;i++){
      const mark=stamps[i];
      if(mark.w<=0)continue;
      mark.w=unit((120-(time-markedAt[i]))/45);
      if(mark.w<=0)continue;
      fadeAt=Math.min(fadeAt,markedAt[i]+75);
      const line=lines[i],x=line.x+line.z*mark.x,z=line.y+line.w*mark.x;
      bounds.x=Math.min(bounds.x,line.x-1.6,x-1.6);
      bounds.y=Math.min(bounds.y,line.y-1.6,z-1.6);
      bounds.z=Math.max(bounds.z,line.x+1.6,x+1.6);
      bounds.w=Math.max(bounds.w,line.y+1.6,z+1.6);
      alive=true;
    }
    if(!alive)bounds.set(1,1,-1,-1);
  }

  // Sample rain at the field, not on the canopy a few kilometres above it.
  // A four-hertz sample of the existing volume is enough for moving fronts.
  const local=weather(3),probe={pos:site,time:0};
  let last=-Infinity,checkAt=-Infinity;
  function update(time,w={},tier=2,f,effects){
    const dt=time-last,reset=dt<0||!Number.isFinite(dt)||time===0;
    last=time;
    // Without overrides the low presets keep their broad wet sheen and
    // retain the skid history for a later switch to a higher preset.
    uniforms.surfaceTracks.value=effects?.tracks??(tier>=2);
    uniforms.surfaceGloss.value=effects?.reflections!==false;
    uniforms.surfaceReflections.value=effects?.reflections??(tier>=(site===carrier?3:2));
    if(reset)checkAt=-Infinity;
    if(reset||alive&&effects?.tracks===false){
      for(const stamp of stamps)stamp.w=0;
      bounds.set(1,1,-1,-1);
      head=-1;writing=alive=false;
    }
    const field=w.variable>0&&noiseTexture?.image?.data;
    if(field&&time>=checkAt){
      probe.time=time+(w.startTime||0);
      blendWeather(local,3,30,probe,noiseTexture);
      checkAt=time+.25;
    }
    const rain=unit(Math.max(w.rain||0,w.storm||0));
    const amount=field?rain+(local.rain-rain)*w.variable:rain;
    const now=uniforms.surfaceWet.value;
    // Rain fills the low spots quickly. Draining pavement stays glossy
    // after the cloud moves on, with slower drying in low sunlight.
    const target=unit(amount*1.36),speed=target>now?1.6:.022+.038*unit(w.sun?.y||0)*(1-(w.night||0));
    if(reset||dt>120){
      uniforms.surfaceRain.value=amount;
      uniforms.surfaceWet.value=target;
    }else{
      uniforms.surfaceRain.value+=(amount-uniforms.surfaceRain.value)*(1-Math.exp(-dt*3));
      uniforms.surfaceWet.value+=(target-now)*(1-Math.exp(-dt*speed));
    }
    uniforms.surfaceClock.value=time;
    uniforms.surfaceTier.value=tier;
    if(w.zenith)uniforms.surfaceZenith.value.copy(w.zenith);
    if(w.haze)uniforms.surfaceHaze.value.copy(w.haze);
    if(dt!==0&&effects?.tracks!==false)contact(time,reset?0:dt,f);
  }
  return {uniforms,update};
}
