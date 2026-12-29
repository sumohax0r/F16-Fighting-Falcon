// The bow wave lifts loose material in two low, outward-running curls.
// Only new stations sample the ground. The GPU ages their sheets of dust,
// lofted powder and tumbling chaff together in a single instanced draw.
import * as T from './three.module.js';
import {ground,riverWater} from './terrain.js';
import {biomeWeights} from './biomes.js';
import {infield} from './field.js';
import {onDeck} from './airfields.js';
import {nearRoute} from './regional-roads.js';
import {inCity} from './skyline-plan.js';
import {atPort} from './port-site.js';
import {uploadStations,washGeometry} from './wash-geometry.js';

const lifetime=1.7,spacing=[0,0,8,6,4.5];
const capacity=Math.ceil(790*lifetime/spacing[4])+3;
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
export function groundPressure(speed,clearance){
  if(!(clearance>0))return 0;
  const flow=ease((speed-63)/335);
  return ease((speed-63)/98)*(.29+.71*flow)*(1-ease((clearance-2)/(12+21*flow)));
}

function paved(x,z,streets){
  if(infield(x,z)||onDeck(x,z)||inCity(x,z,20)||atPort(x,z,12)||nearRoute(x,z,6))return true;
  if(!streets)return false;
  // Read the vegetation survey, keeping agricultural plots
  // (low red values) but rejecting pavement and occupied lots.
  const i=Math.floor((x+4100)/5),j=Math.floor((z+11800)/5);
  if(i<0||j<0||i>=streets.width||j>=streets.height)return false;
  const k=2*(i+j*streets.width);
  return streets.data[k]>75||streets.data[k+1]>0;
}

const vertexShader=`
attribute vec4 origin,gust,cover;
uniform float clock,wind,nearPlane;
uniform vec3 light,sun;
varying vec4 parcel;
varying vec3 colour,grain;
void main(){
  float t=max(0.,clock-origin.w),side=sign(position.z);
  float fine=step(1.5,abs(position.z)),fleck=step(2.5,abs(position.z));
  float power=gust.z,snow=cover.y,grass=cover.x;
  vec3 seed=fract((gust.w+.333*position.z)*vec3(27.283,67.451,9.913));
  float fan=1.-exp(-10.5*t);
  float lift=(1.-.68*exp(-9.*t)-.32*exp(-46.*t))*exp(-1.2*t);
  float intensity=.4+.6*power;
  // The first sheet rolls up and back in on itself. Finer powder lofts
  // higher, loses its outward momentum sooner and drifts further downwind.
  float phase=t*(7.5+seed.x*3.)+seed.y*2.4;
  float roll=fan*exp(-1.7*t)*intensity;
  float outward=side*(1.9+intensity*(8.+seed.x*5.+3.*fine)*fan+5.*t+2.1*roll*sin(phase));
  vec3 p=origin.xyz;
  vec2 axis=vec2(gust.y,-gust.x);
  p.xz+=gust.xy*outward+axis*((seed.z-.5)*4.-roll*(2.+3.*seed.y));
  p.xz-=vec2(1.,.29)*wind*t*fan*(.61+.39*fine);
  float h=lift*intensity*(2.+2.*seed.z+1.6*fine+1.4*snow)+.85*roll*(1.-cos(phase));
  p.y+=.16+h+outward*cover.w*exp(-3.*t);
  float size=intensity*(1.25+fan*(1.6+seed.z+fine)+1.8*t);
  float opacity=power*smoothstep(.0,.016,t);
  float life=.73+.29*seed.x+.4*fine+.28*snow;
  opacity*=(1.-smoothstep(.12,life,t))*(.53-.29*fine)*(.84+.28*seed.x);
  vec3 tint=mix(vec3(.37,.264,.129),vec3(.79,.525,.295),cover.z);
  tint=mix(tint,vec3(.26,.264,.109),grass);
  tint=mix(tint,vec3(.71,.826,.965),snow);
  if(fleck>.5){
    // Heavy grains fall quickly. Stalks tumble, and light snow flakes
    // follow the wind between the two sheets for much longer.
    float lightness=.65*grass+snow;
    float kick=(1.95+3.76*seed.x)*intensity;
    float fall=4.905-1.42*lightness;
    float drift=(1.-exp(-2.7*t))/2.7;
    float travel=side*(1.9+intensity*(22.+32.*seed.y)*drift);
    float flutter=lightness*sin(2.4*phase)*t;
    p.xz=origin.xz+gust.xy*(travel+flutter)+axis*(seed.z-.68)*12.*drift;
    p.xz-=vec2(1.,.29)*wind*(t-drift)*lightness;
    p.y=origin.y+.08+t*(kick-fall*t)+.24*flutter+travel*cover.w*exp(-2.*t);
    size=(.04+.068*seed.z+.064*grass)*mix(1.,.65,step(3.5,abs(position.z)));
    opacity=power*(.56+.35*grass)*smoothstep(.0,.016,t)*(1.-smoothstep(.64,1.,t*fall/kick));
    tint*=.52+.48*snow+.2*seed.y;
  }
  vec4 eye=viewMatrix*vec4(p,1.);
  opacity*=smoothstep(nearPlane+.56*size,nearPlane+2.1*size,-eye.z);
  opacity*=1.-smoothstep(440.,1100.,-eye.z);
  vec2 uv=position.xy;
  if(fleck>.5){
    float a=seed.y*6.+t*(7.+seed.z*17.);
    uv.x*=.48+.28*abs(cos(a))-.33*grass;
    uv=mat2(cos(a),sin(a),-sin(a),cos(a))*uv;
  }else{
    vec2 span=(viewMatrix*vec4(gust.x*side,.35,gust.y*side,0.)).xy;
    uv=(uv+.42*span*dot(uv,span))*vec2(1.27,.52+.19*fine);
  }
  eye.xy+=uv*size*step(.002,opacity);
  float toward=max(0.,dot(normalize(p-cameraPosition),sun));
  colour=tint*light*(.87+.31*seed.y+.43*pow(toward,6.));
  parcel=vec4(position.xy,fleck,opacity);
  grain=seed+vec3(.31*t,-.16*t,.1*t);
  gl_Position=projectionMatrix*eye;
}`;
const fragmentShader=`
precision highp sampler3D;
uniform sampler3D drift;
varying vec4 parcel;
varying vec3 colour,grain;
void main(){
  vec2 uv=parcel.xy;
  float r=dot(uv,uv);
  if(r>1.)discard;
  float alpha=parcel.w*(1.-smoothstep(.21,1.,r));
  float value=.89+.15*uv.y;
  #ifdef WASH_NOISE
    if(parcel.z<.5){
      vec4 curl=texture(drift,grain+vec3(uv*.38,0.));
      vec4 grit=texture(drift,grain.zxy+vec3(uv*1.32,.13)+.17*curl.bgr);
      alpha*=smoothstep(.19,.71,.57*curl.r+.43*curl.b+.39*grit.g-.49*r);
      value+=.3*grit.r;
    }
  #endif
  gl_FragColor=vec4(colour*value,alpha);
  #include <colorspace_fragment>
}`;

export function groundWash(scene,noise,streets){
  const geo=washGeometry(capacity,['origin','gust','cover'],4);
  const {origin,gust,cover}=geo.attributes,fields=[origin,gust,cover];
  const uniforms={drift:{value:noise},clock:{value:0},wind:{value:0},nearPlane:{value:0},
    light:{value:new T.Color()},sun:{value:new T.Vector3()}};
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,defines:noise?{WASH_NOISE:1}:{},
    transparent:true,depthWrite:false});
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Low pass • grit, grass and powder';
  mesh.visible=mesh.frustumCulled=false;mesh.renderOrder=3;scene.add(mesh);
  const region={},previous=new T.Vector3(),sun=new T.Color();
  let owner,last=-1,prevSpeed=0,prevHeight=0,carry=0,step=0,write=0,until=0;

  function emit(x,y,z,rx,rz,speed,time,wet){
    const h=ground(x,z);
    if(h<1.8||riverWater(x,z,h)||paved(x,z,streets))return;
    let power=groundPressure(speed,y-h);
    if(!(power>.01))return;
    // Retain the local cross slope for the first fraction of the plume,
    // leaving vertical rock faces and the very edge of a cliff bare.
    const a=ground(x+rx*5,z+rz*5),b=ground(x-rx*5,z-rz*5);
    const ahead=ground(x+rz*5,z-rx*5);
    const slope=Math.hypot(Math.max(Math.abs(h-a),Math.abs(b-h)),ahead-h)/5;
    power*=1-ease((slope-.2)/.31);
    if(power<.01)return;
    const zone=biomeWeights(x,z,region);
    const line=1104+1060*(1-1/Math.hypot(1,slope))+
      2500*(zone.desert+zone.tropical)+920*zone.forest-1580*zone.frozen-285*zone.alpine;
    const snow=ease((h-line+85)/170);
    const sand=Math.max(zone.desert,1-ease((h-3)/12));
    const grass=(1-snow)*(1-sand)*(1-ease((h-420-zone.forest*920)/570));
    power*=(1-.48*grass)*(1-ease(wet/.56));
    if(power<.01)return;
    const seed=.5+.5*Math.sin(x*1.913+z*.273);
    origin.setXYZW(write,x,h,z,time);
    gust.setXYZW(write,rx,rz,power,seed);
    cover.setXYZW(write,grass,snow,sand,(a-b)*.1);
    geo.instanceCount=Math.min(capacity,geo.instanceCount+1);
    write=(write+1)%capacity;
    until=time+lifetime;
  }
  function append(f,w){
    const t=f.time+(f.crashTime||0),elapsed=t-last;
    const {x,y,z}=f.pos;
    if(last<0||elapsed>.35||f.grounded||f.crashed||f.speed<63||Math.min(prevHeight,f.agl)>36){
      carry=0;
    }else{
      const dx=x-previous.x,dz=z-previous.z,len=Math.hypot(dx,dz);
      if(len>830*elapsed+5)carry=0;
      else if(len>.0001){
        const wet=w?.rain??w?.storm??0;
        for(let i=step-carry;i<=len;i+=step){
          const u=i/len;
          emit(previous.x+dx*u,previous.y+(y-previous.y)*u,previous.z+dz*u,
            -dz/len,dx/len,prevSpeed+(f.speed-prevSpeed)*u,last+elapsed*u,wet);
        }
        carry=(carry+len)%step;
      }
    }
    last=t;previous.copy(f.pos);prevSpeed=f.speed;prevHeight=f.agl;
  }
  return (f,w,dt,camera,tier,input,effects)=>{
    const level=effects?.dirt?Math.max(2,tier):tier;
    if(effects?.dirt===false||!spacing[level]){
      owner=null;mesh.visible=false;geo.instanceCount=0;return;
    }
    const t=f.time+(f.crashTime||0);
    if(owner!==f||t<last||t-last>.35||input?.seek){
      owner=f;write=carry=until=geo.instanceCount=0;last=-1;
    }
    if(step!==spacing[level]){step=spacing[level];carry=0}
    const layers=effects?.particles===true?(level===4?4:3):
      effects?.particles===false?Math.min(2,level-1):level-1;
    geo.setDrawRange(0,12*layers);
    const start=write;
    if(last<0&&input?.replay&&input.trace)input.trace(t-lifetime,t,append);
    if(last!==t)append(f,w);
    mesh.visible=t<until&&geo.instanceCount>0;
    if(!mesh.visible){geo.instanceCount=write=0;return}
    uploadStations(geo,fields,start,write);
    uniforms.clock.value=t;uniforms.nearPlane.value=camera.near;
    uniforms.sun.value.copy(w.sun);
    uniforms.wind.value=2.5+5*(w.storm||0);
    uniforms.light.value.copy(w.ambient).multiplyScalar(.91).add(sun.copy(w.sunlight).multiplyScalar(.39));
  };
}
