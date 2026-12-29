import {voxels} from './cloud-noise.js';
import {frontStrength,frontStorm,frontCover,showerStrength,weatherFieldGLSL} from './weather-field.js';
import * as T from './three.module.js';
import {windshield} from './windscreen.js';
import {clamp,damp} from './flight.js';
import {cinematicGain} from './chase.js';
import {machFront,machOffset} from './shock.js';
import {cities} from './skyline-plan.js';
import {separateParticles,restoreParticles} from './airborne.js';
import {airProfiles,airGLSL,horizonGLSL,scatterGLSL,impactLighting,impactGLSL} from './air-light.js';
import {selectiveBloom,bloomGLSL} from './selective-bloom.js';
import {sceneAA} from './scene-aa.js';
import {effectTiers} from './render-options.js';
import {sceneryRange} from './fidelity.js';
import {worldShadowsGLSL,shadowUniforms} from './world-shadows.js';
const v=(...a)=>new T.Vector3(...a).normalize();
const c=(...a)=>new T.Color(...a);
export const fronts=[
  {name:'Fair weather',brief:'Sunlit ridges and scattered clouds',icon:'sun',sun:v(-.83,.52,-.4),sunlight:c(1.52,1.406,1.265),ambient:c(.427,.471,.539),haze:c(0xc1e2ff),zenith:c(0x002464),fog:.000024,storm:0,cloud:.457,base:2260,gold:0},
  {name:'Golden hour',brief:'Low sun and long shadows',icon:'sunset',sun:v(-.39,.135,-.91),sunlight:c(1.86,1.026,.495),ambient:c(.357,.339,.406),haze:c(0xf7d9bc),zenith:c(0x233862),fog:.000033,storm:0,cloud:.495,base:2440,gold:1},
  {name:'Thunderstorm',brief:'Heavy rain, lightning and turbulence',icon:'storm',sun:v(-.6,.32,-.7),sunlight:c(.24,.22,.22),ambient:c(.32,.39,.49),haze:c(0x738596),zenith:c(0x202b3c),fog:.000155,storm:1,cloud:.95,base:990,gold:0},
  {name:'Variable',brief:'Moving fronts, sun breaks and local rain',icon:'variable',sun:v(-.83,.52,-.4),sunlight:c(1.52,1.406,1.265),ambient:c(.427,.471,.539),haze:c(0xc1e2ff),zenith:c(0x002464),fog:.000025,storm:0,cloud:.42,base:2260,gold:0},
  {name:'Alpenglow',brief:'Peach skies and sunlit peaks',icon:'sunset',sun:v(.71,.345,.604),sunlight:c(2.00,1.33,.718),ambient:c(.427,.441,.52),haze:c(0xcdc1bf),zenith:c(0x244879),fog:.000025,storm:0,cloud:.414,base:2350,gold:.684},
  {name:'Moonlit night',brief:'Bright moon, stars and runway lights',icon:'moon',sun:v(.284,.222,-.934),sunlight:c(.19,.27,.42),ambient:c(.048,.075,.14),haze:c(0x506687),zenith:c(0x03091e),fog:.000032,storm:0,cloud:.284,base:2860,gold:0,night:1}
];
export function weather(id){
  const w={night:0,...fronts[id],variable:id===3?1:0};
  for(const k of ['sun','sunlight','ambient','haze','zenith'])w[k]=w[k].clone();
  return w;
}
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)};
// Keep the storm, rain and radar-altitude weather intact underneath the
// aircraft. Only the observer and the illuminated tops leave the shadow.
const highSky=weather(0);
export function observerWeather(w,altitude){
  const inStorm=(w.mist||0)*liquidFraction(w,altitude);
  const exposure=smooth(w.base+2350,w.base+4650,altitude)*(1-.87*inStorm);
  const factor=exposure*w.storm;
  if(factor<.001)return w;
  for(const k of ['sunlight','ambient','haze','zenith'])highSky[k].copy(w[k]).lerp(fronts[0][k],factor);
  highSky.sun.copy(w.sun);
  highSky.sun.y+=.235*factor*(1-(w.variable||0));highSky.sun.normalize();
  highSky.storm=w.storm*(1-exposure);highSky.deckStorm=w.storm;
  highSky.fog=w.fog+(fronts[0].fog-w.fog)*factor;
  for(const k of ['mist','wet','rain','cloud','base','gold','night','condition','variable'])highSky[k]=w[k];
  return highSky;
}
const keys=['sun','sunlight','ambient','haze','zenith'];
const numbers=['fog','storm','cloud','base','gold'];
const localWeather=weather(3);
// The elevated decks share the small weather volume, but have different
// winds, aspect ratios and world bearings. Keep the flight sampler and the
// three optical layers above the local cumulus on the same footprints.
export const cloudLayers=[
  {height:6630,radius:580,reach:85000,windX:21,windZ:1},
  {height:8010,radius:780,reach:119000,windX:29,windZ:-8},
  {height:10800,radius:430,reach:174000,windX:52,windZ:11}
];
const upperBase=cloudLayers[0].height-cloudLayers[0].radius;
function liquidFraction(w,y){
  const top=Math.min(w.base+5340,upperBase);
  return 1-smooth(top-1090,top,y);
}
function upperDensity(sample,x,y,z,t,cloud,index){
  const layer=cloudLayers[index],ice=index===2,bank=index===0;
  const h=(y-layer.height)/layer.radius;
  if(Math.abs(h)>=1)return 0;
  x+=t*layer.windX;z+=t*layer.windZ;
  const u=x*.0000167+z*.00000912,v=.17+x*.0000047-z*.00000635,r=z*.0000121-x*.0000065;
  const a=u+(ice?.43:bank?.83:0),b=v+(ice?.61:bank?.18:0),c=r+(ice?.11:bank?.37:0);
  const band=sample(a,b,c,0),moist=sample(a,b,c,1),curl=sample(a,b,c,2);
  const front=smooth(bank?.527:.49,.724,.62*moist+.38*band+.11*(cloud-.46));
  if(!ice&&front<(bank?.11:.012))return 0;
  const q=u*(ice?2.91:bank?2.63:3.43)+.24*(moist-.5);
  const s=v*(bank?3.63:2.83)+.16*(curl-.5)+(ice?0:.077*h);
  const j=r*(ice?7.7:bank?3.64:4.81)+.38*(band-.5);
  const f=sample(q,s,j,0),g=sample(q,s,j,1),p=sample(q,s,j,2);
  const lace=sample(q*5.81+.17*g,s*5.14+.17*p,j*6.57+.17*f,1);
  if(ice)return .09*smooth(.583,.756,.56*band+.44*moist+.48*(g-.5)+.28*(lace-.5)+.1*(cloud-.46))*(1-smooth(.23,.98,Math.abs(h)));
  const crest=.88*(band-.5)+.6*(curl-.49);
  const depth=(1-smooth(.16+.16*front,.42+.43*front,Math.abs(h-crest)))*(1-smooth(.8,1,Math.abs(h)));
  const field=.72*f+.28*g+.42*(p-.49)+.39*(lace-.5);
  return bank?smooth(.11,.84,front)*depth*smooth(.543,.67,field):.8*front*depth*smooth(.503,.68,field);
}
// Quantities are looked up in the same periodic field that the GPU raymarches.
function cloudSampler(tex){
  const data=tex.image.data,N=64;
  return (x,y,z,ch)=>{
    const a=x*N-.5,b=y*N-.5,d=z*N-.5;
    const i=Math.floor(a),j=Math.floor(b),k=Math.floor(d),fx=a-i,fy=b-j,fz=d-k;
    let f=0;
    for(let dx=0;dx<2;dx++)for(let dy=0;dy<2;dy++)for(let dz=0;dz<2;dz++){
      const n=((i+dx)&63)+N*(((j+dy)&63)+N*((k+dz)&63));
      f+=data[n*4+ch]*(dx?fx:1-fx)*(dy?fy:1-fy)*(dz?fz:1-fz);
    }
    return f/255;
  };
}
export function sampleCloud(tex,x,y,z,t,w){
  return densityAt(cloudSampler(tex),x,y,z,t,w);
}
function densityAt(sample,x,y,z,t,w,local){
  if(y<=w.base)return 0;
  const u=(x+14*t)*.000063,v=y*.000066,r=(z+4*t)*.000063;
  let cloud=w.cloud,storm=w.deckStorm??w.storm;
  if(w.variable){
    const front=local??frontStrength(sample,u,r,t);
    cloud+=(frontCover(front)-cloud)*w.variable;
    storm+=(frontStorm(front)-storm)*w.variable;
  }
  if(y>=upperBase)return upperDensity(sample,x,y,z,t,cloud,
    y>cloudLayers[2].height-cloudLayers[2].radius?2:y>cloudLayers[1].height-cloudLayers[1].radius?1:0);
  const h=(y-w.base)/5340;
  if(h<=0||h>=1)return 0;
  const cover=sample(u*.36-.32,v*.12-.32,r*.36-.32,1);
  const type=sample(u*.36-.32,v*.12-.32,r*.36-.32,0);
  const shear=smooth(.12,.38,h);
  const q=u+shear*.19*(type-.5);
  const j=r+shear*.27*(sample(u*.36-.32,v*.12-.32,r*.36-.32,3)-.5);
  const s=v+.137-.393*q-.208*j+shear*.13*(sample(u*.36-.32,v*.12-.32,r*.36-.32,2)-.5);
  const billow=sample(q,s,j,2);
  // Vary the condensation level within each cell, including the low,
  // broad sides visible when flying almost level with the cloud floor.
  const skirt=.045*(1-smooth(.21,.68,billow));
  const field=sample(q,s,j,0)*.71+sample(q,s,j,1)*.29+cover*.32-.968+.49*cloud+.16*(billow-.51);
  const tower=smooth(.31,.735,type+.115*storm);
  let foot=(.007+.041*(1-tower)+.033*(1-cover))*(1-.68*storm);
  if(w.variable){
    // Growth spreads over the existing floor. The base does not sink
    // toward the ground as the heart of the tower fills in overhead.
    const floorTower=smooth(.31,.735,type);
    foot+=((.007+.041*(1-floorTower)+.033*(1-cover))*.62-foot)*w.variable;
  }
  const depth=.24+.51*tower+.115*storm+.13*cover;
  const p=smooth(foot+skirt,foot+skirt+.071,h)*(1-smooth(.24*depth,depth,h));
  return smooth(-.022,.082,field*p-.146*(1-p));
}
export function blendWeather(w,id,dt,f,tex){
  const {x,y,z}=f.pos,t=f.time,sample=cloudSampler(tex);
  let target=fronts[id],front=0;
  const variable=id===3?1:0,a=1-Math.exp(-dt*(variable?.42:.93));
  // Fade a manually changed preset. Traversing a storm does not change
  // this weight, or move the entire sky to the pilot's local weather.
  const night=target.night||0;
  w.night=(w.night||0)+(night-(w.night||0))*a;
  if(Math.abs(w.night-night)<.0001)w.night=night;
  w.variable=(w.variable||0)+(variable-(w.variable||0))*a;
  if(Math.abs(w.variable-variable)<.0001)w.variable=variable;
  if(w.variable)front=frontStrength(sample,(x+14*t)*.000063,(z+4*t)*.000063,t);
  if(id===3){
    // Keep the sun and deck altitude anchored. Thicken the parcel in
    // place while the light at the observer responds to its own column.
    target=localWeather;
    const storm=frontStorm(front);
    for(const k of ['sunlight','ambient','haze','zenith'])
      target[k].copy(fronts[3][k]).lerp(fronts[2][k],storm*.88);
    target.fog=fronts[3].fog+(fronts[2].fog-fronts[3].fog)*storm*.71;
    target.cloud=frontCover(front);
    target.storm=storm;
  }
  for(const k of keys)w[k].lerp(target[k],a);
  w.sun.normalize();
  for(const k of numbers)w[k]+=(target[k]-w[k])*a;
  const cloud=densityAt(sample,x,y,z,t,w,front);
  w.mist=(w.mist||0)+(cloud-(w.mist||0))*(1-Math.exp(-dt*6.3));
  let rain=0;
  if(w.variable<1&&w.storm>.18){
    const ceiling=densityAt(sample,x,w.base+530,z,t,w,front);
    rain=smooth(.18,.86,w.storm)*(.35+.65*ceiling);
  }
  if(w.variable){
    // Trace the visible slant of the shower back upwind to its source.
    // The floor and heart of a tower can both feed the same rain shaft.
    const drift=.007*Math.max(0,w.base-y),px=x+14*drift,pz=z+4*drift;
    const source=drift?frontStrength(sample,(px+14*t)*.000063,(pz+4*t)*.000063,t):front;
    const intensity=showerStrength(source);
    let column=0;
    if(intensity>0){
      column=densityAt(sample,px,w.base+530,pz,t,w,source);
      if(column<.68)column=Math.max(column,densityAt(sample,px,w.base+1180,pz,t,w,source));
    }
    rain+=(intensity*smooth(.025,.68,column)-rain)*w.variable;
  }
  rain*=1-smooth(w.base+750,w.base+2080,y);
  w.rain=(w.rain||0)+(rain-(w.rain||0))*(1-Math.exp(-dt*(2.5-1.5*w.variable)));
  // Ice crystals in the upper decks soften visibility without
  // reapplying the rain film or putting a sunlit jet back in the storm.
  const liquid=Math.max(w.mist*liquidFraction(w,y),w.rain);
  w.wet=(w.wet||0)+(liquid-(w.wet||0))*(1-Math.exp(-dt*(liquid>(w.wet||0)?1.45:.38)));
  w.condition=w.mist>.38?'In cloud':y>cloudLayers[2].height+cloudLayers[2].radius?'Above clouds':y>=upperBase?'High clouds':w.rain>.68?'Thunderstorm':w.rain>.17?'Rain':w.night>.5?'Moonlit night':w.cloud>.57?'Overcast':w.gold>.52?'Golden hour':w.cloud>.445?'Scattered clouds':'Clear';
}
export function volume(vox=voxels()){
  const N=64;
  const tex=new T.Data3DTexture(vox,N,N,N);
  tex.format=T.RGBAFormat;tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.wrapR=tex.wrapS=tex.wrapT=T.RepeatWrapping;if(vox)tex.needsUpdate=true;
  return tex;
}
// Prepare the shared weather field in parallel with geometry and texture
// loads. The simulation, terrain and shaders all use the same byte array.
function buildWeatherTexture(texture){
  return new Promise(resolve=>{
    let worker,timeout,finished=false;
    function complete(bytes){
      if(finished)return;
      finished=true;clearTimeout(timeout);worker?.terminate();
      texture.image.data=bytes instanceof Uint8Array&&bytes.length===64**3*4?bytes:voxels();
      texture.needsUpdate=true;
      resolve();
    }
    try{
      worker=new Worker(new URL('./cloud-worker.js',import.meta.url),{type:'module'});
      worker.onmessage=e=>complete(e.data);
      worker.onerror=e=>{e.preventDefault();complete()};
      worker.onmessageerror=()=>complete();
      timeout=setTimeout(complete,2400);
    }catch{complete()}
  });
}
const vert=`
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const common=`
precision highp sampler3D;
varying vec2 vUv;
uniform mat4 rayMatrix;
uniform vec3 eye,sun,haze,zenith,sunlight,ambient;
uniform float clock,storm,cloud,base,gold,flash,nearZ,farZ;
uniform float variable,night,detailTier;
uniform sampler2D depthMap;
uniform vec2 sceneArea,sceneEdge;
// Coordinates outside the active viewport must never fetch a stale
// strip from the preceding frame, including through a wet canopy.
vec2 sceneUV(vec2 p){
  return clamp(p*sceneArea,sceneEdge,sceneArea-sceneEdge);
}
float readDepth(vec2 p){return textureLod(depthMap,sceneUV(p),0.).r;}
uniform sampler3D noiseTex;
${weatherFieldGLSL}
// Slice across the voxel cube on a bias. Adjacent 15.9 km tiles now
// resolve different cells at every height, even just above the cloud base.
vec3 cloudParcel(vec3 uv){
  uv.y+=.137-dot(uv.xz,vec2(.393,.208));
  return uv;
}
vec3 cloudWind(float y){
  if(y<6050.)return vec3(14.,0.,4.);
  if(y<7230.)return vec3(21.,0.,1.);
  return y<10370.?vec3(29.,0.,-8.):vec3(52.,0.,11.);
}
float depth(){
  float z=readDepth(vUv);
  return nearZ*farZ/(farZ-z*(farZ-nearZ));
}
vec3 rayDir(){return (rayMatrix*vec4(vUv*2.-1.,1.,1.)).xyz;}
float hash(vec2 uv){return fract(52.982*fract(dot(uv,vec2(.06711056,.00583715))));}
`;
export const clouds=common+`
uniform float steps,deckStorm,frameOffset,historyWeight,historyTime;
layout(location=1) out highp vec4 rayTravel;
uniform mat4 historyClip;
uniform vec2 previousArea;
uniform sampler2D historyMap;
// The coarse volume defines the layer floor, height and local weather.
// Shadow probes share the large-scale weather of the primary sample.
const vec3 frequency=vec3(.000063,.000066,.000063);
vec3 verticalExtent(vec2 fronts,vec2 local){
  float tower=smoothstep(.31,.735,fronts.r+.115*local.y);
  float foot=(.007+.041*(1.-tower)+.033*(1.-fronts.g))*(1.-.68*local.y);
  if(variable>0.){
    float floorTower=smoothstep(.31,.735,fronts.r);
    foot=mix(foot,(.007+.041*(1.-floorTower)+.033*(1.-fronts.g))*.62,variable);
  }
  float height=.24+.51*tower+.115*local.y+.13*fronts.g;
  return vec3(foot,height,local.x);
}
float shape(vec3 uv,float humidity,vec3 bounds,float h){
  // No lookup can change the result beyond the local cloud's top and foot.
  if(h<=bounds.x||h>=bounds.y)return -.146;
  float profile=smoothstep(bounds.x,bounds.x+.071,h)*(1.-smoothstep(.24*bounds.y,bounds.y,h));
  // Even a completely full voxel cannot influence the densest sun
  // probe when the vertical envelope attenuates it this far.
  if(profile*(.2564+.32*humidity+.49*bounds.z)<.034)return -.146;
  vec4 n=textureLod(noiseTex,cloudParcel(uv),0.);
  if(h<bounds.x+.116){
    float skirt=.045*(1.-smoothstep(.21,.68,n.b));
    profile=smoothstep(bounds.x+skirt,bounds.x+skirt+.071,h)*(1.-smoothstep(.24*bounds.y,bounds.y,h));
  }
  float field=n.x*.71+n.y*.29+humidity*.32-.968+.49*bounds.z+.16*(n.b-.51);
  return field*profile-.146*(1.-profile);
}
float shadowProbe(vec3 uv,float humidity,vec3 bounds,float h,float dist){
  return shape(uv+sun*frequency*dist,humidity,bounds,h+dist*sun.y/5340.);
}
vec3 upperUV(vec2 pos){
  return vec3(dot(pos,vec2(.0000167,.00000912)),.17+dot(pos,vec2(.0000047,-.00000635)),dot(pos,vec2(-.0000065,.0000121)));
}
// Intersect the near side of each curved cloud shell. The stable quadratic
// form works for tangent rays and for a camera flying inside the bank.
// The first surface hit bounds the ray, even in the highest layer.
vec2 shell(float center,float radius,float y,float limit){
  float signY=y<0.?-1.:1.;
  float delta=(center-eye.y)*signY;
  vec2 h=vec2(max(0.,delta-radius),delta+radius);
  if(h.y<=0.||h.x>=limit)return vec2(0.);
  vec2 disc=y*y+h*(signY*(2./6371000.));
  if(disc.x<0.)return vec2(0.);
  vec2 t=2.*h/max(vec2(.0001),abs(y)+sqrt(max(vec2(0.),disc)));
  // When flying in the layer and looking just below horizontal, the
  // lower surface may curve away completely. Exit through the top.
  if(disc.y<0.){
    float upper=y*y+(center+radius-eye.y)*(2./6371000.);
    t.y=6371000.*(sqrt(max(0.,upper))-y);
  }
  return vec2(t.x,min(limit,t.y));
}
void absorb(float opacity,float t,vec3 lit,inout vec3 light,inout float T,inout float moment){
  float amount=T*opacity;
  light+=amount*lit;
  moment+=amount*min(50000.,t);
  T-=amount;
}
// Visible showers occupy only the space between their parent cell and
// the first solid surface. Use the same moving columns as the rain on
// the glass. A slight downwind lean breaks up the edges of the curtains.
void showers(vec3 d,float limit,float jitter,inout vec3 light,inout float T,inout float moment){
  if(T<.025)return;
  float ceiling=base+470.;
  float top=(ceiling-eye.y)/max(abs(d.y),.0001);
  float start=d.y<0.?max(0.,-top):0.;
  float end=min(min(16500.,limit),d.y<0.?eye.y/max(-d.y,.0001):top);
  if(end<=start+80.)return;
  // A few stratified samples at cloud resolution. Clear columns skip
  // the entire ceiling test. No extra geometry or screen pass.
  float width=(end-start)*.2;
  float total=0.,weighted=0.;
  for(int i=0;i<5;i++){
    float t=start+(float(i)+.5+.34*(fract(jitter+.618*float(i))-.5))*width;
    vec3 p=eye+d*t;
    vec2 source=p.xz+vec2(14.,4.)*(clock+.007*max(0.,base-p.y));
    vec2 uv=source*.000063;
    float front=frontStrength(noiseTex,uv,clock);
    float rain=showerStrength(front);
    if(rain<.01)continue;
    vec3 probe=vec3(uv.x,(base+530.)*.000066,uv.y);
    vec4 broad=textureLod(noiseTex,probe*vec3(.36,.12,.36)-.32,0.);
    vec3 bounds=verticalExtent(broad.rg,stormColumn(front));
    float density=shape(probe,broad.g,bounds,530./5340.);
    if(density<.06){
      probe.y+=650.*.000066;
      vec3 shear=(broad.rba-.5)*vec3(.19,.13,.27)*smoothstep(.12,.38,1180./5340.);
      density=max(density,shape(probe+shear,broad.g,bounds,1180./5340.));
    }
    rain*=smoothstep(.025,.68,smoothstep(-.022,.082,density));
    rain*=1.-smoothstep(base+120.,ceiling,p.y);
    rain*=1.-smoothstep(8500.,16500.,t);
    total+=rain;weighted+=t*rain;
  }
  if(total<.01)return;
  vec3 color=.43*ambient+vec3(.042,.055,.076)+.08*sunlight*max(0.,dot(d,sun));
  absorb(variable*(1.-exp(-total*width*.000115)),weighted/total,color,light,T,moment);
}
// Continue the low cloud volume around the curved horizon at a coarser
// spacing. Use the same wind and field through the overlap with the local
// march. Large weather fronts change coverage without stretching the cells.
void distantDeck(vec3 d,float limit,float reach,float jitter,inout vec3 light,inout float T,inout float moment){
  if(T<.015||limit<=reach*.69)return;
  float rangeLimit=148000.+mix(deckStorm,.45,variable)*70000.;
  vec2 span=shell(base+1710.,1670.,d.y,rangeLimit);
  float start=max(span.x,.69*reach),end=span.y;
  if(start>=min(limit,end))return;
  int count=detailTier>=4.?6:detailTier>=3.?5:detailTier<1.?3:4;
  float width=(end-start)/float(count);
  float offset=.5+.075*min(1.,1600./width)*(jitter-.5);
  vec3 drift=eye+vec3(14.,0.,4.)*clock;
  for(int k=0;k<6;k++){
    if(k>=count||T<.015)break;
    float t=start+width*(float(k)+offset);
    // Anchor samples to the cloud itself. A nearer ridge should only
    // hide the part behind it, without shifting every visible sample.
    if(t>=limit)break;
    vec3 pos=drift+d*t;
    pos.y+=t*t/12742000.;
    vec3 uv=pos*frequency;
    float h=(pos.y-base)/5340.;
    vec4 fronts=textureLod(noiseTex,uv*vec3(.36,.12,.36)-.32,0.);
    vec2 local=cloudFront(noiseTex,uv.xz,clock,variable,vec2(cloud,deckStorm));
    vec3 bounds=verticalExtent(fronts.rg,local);
    if(h<=bounds.x||h>=bounds.y)continue;
    float coverage=smoothstep(.69*reach,reach,t)*smoothstep(0.,min(1800.,width),limit-t);
    float farBlend=smoothstep(31000.,87000.,t);
    vec3 shear=(fronts.rba-.5)*vec3(.19,.13,.27)*smoothstep(.12,.38,h);
    uv=cloudParcel(uv+shear);
    vec3 n=textureLod(noiseTex,uv,0.).rgb;
    float skirt=.045*(1.-smoothstep(.21,.68,n.b));
    float profile=smoothstep(bounds.x+skirt,bounds.x+skirt+.071,h)*(1.-smoothstep(.24*bounds.y,bounds.y,h));
    float field=dot(n,vec3(.71,.29,.16))+.32*fronts.g+.49*local.x-1.0496;
    field=field*profile-.146*(1.-profile);
    vec2 axis=mat2(.823,.568,-.568,.823)*uv.xz;
    vec2 synoptic=textureLod(noiseTex,vec3(axis.x*.089,dot(axis,vec2(.052,-.069)),axis.y*.147)+vec3(.53,.11,.62),0.).rg;
    field+=coverage*profile*(dot(synoptic-.5,vec2(.31,.18))-.038+.03*local.y);
    if(field<-.14)continue;
    vec3 fine=uv*4.07+.123*n.gbr;
    vec3 f=farBlend==1.?vec3(.5):textureLod(noiseTex,fine,0.).rgb;
    field+=(1.-farBlend)*dot(f-.5,vec3(.10,.07,.067));
    float density=smoothstep(-.026-.044*farBlend,.085+.062*farBlend,field);
    if(density<.002)continue;
    float opacity=coverage*(1.-exp(-density*min(9.6/float(count),width*.0045)))*(1.-smoothstep(46000.,rangeLimit,t));
    vec3 lit=farBlend==1.?vec3(.5):textureLod(noiseTex,fine+.045*sun,0.).rgb;
    float relief=dot(f-lit,vec3(.69,.49,.56));
    float top=clamp(.08+.46*h/bounds.y+1.04*field+.24*(n.b-.5)+(1.-farBlend)*(.18*(f.g-.5)+.85*relief)+local.y*.055,0.,1.);
    vec3 shade=ambient*.57+vec3(.045,.063,.084)*(1.-.94*night);
    vec3 sunlit=sunlight*.81+vec3(.16,.19,.22)*(1.-.94*night);
    vec3 col=mix(shade,sunlit,top);
    col=mix(col,haze,1.-exp(-t*.000013));
    absorb(opacity,t,col,light,T,moment);
  }
}
// A broken deck of piled banks, a more diffuse mid-level stratum and
// a thin, fast ice veil. Trace only the portions inside a humid front.
void upperDeck(int level,vec3 d,float limit,float jitter,inout vec3 light,inout float T,inout float moment){
  if(T<.015)return;
  bool ice=level==2,bank=level==0;
  vec3 layer=ice?vec3(10800.,430.,174000.):bank?vec3(6630.,580.,85000.):vec3(8010.,780.,119000.);
  vec2 span=shell(layer.x,layer.y,d.y,min(limit,layer.z));
  if(span.y<=span.x)return;
  vec2 wind=ice?vec2(52.,11.):bank?vec2(21.,1.):vec2(29.,-8.);
  vec2 origin=eye.xz+wind*clock;
  // Anchor shallow rays to the nearby part of the bank. An unbounded
  // midpoint can move tens of kilometres as the horizon turns one pixel.
  float path=min(span.y-span.x,22000.);
  float bend=smoothstep(4200.,14000.,path)*(1.-smoothstep(0.,14000.,span.x));
  vec2 center=d.xz*(span.x+path*(.5-.25*bend));
  vec3 uv=upperUV(origin+center);
  vec2 column=(eye.xz+center+vec2(14.,4.)*clock)*.000063;
  float cover=cloudFront(noiseTex,column,clock,variable,vec2(cloud,deckStorm)).x;
  vec3 band=textureLod(noiseTex,uv+(ice?vec3(.43,.61,.11):bank?vec3(.83,.18,.37):vec3(0.)),0.).rgb;
  float front=smoothstep(bank?.527:.49,.724,dot(band.rg,vec2(.38,.62))+.11*(cover-.46));
  if(!ice&&front<(bank?.11:.012))return;
  float crest=.88*(band.r-.5)+.6*(band.b-.49);
  int count=ice?1:(detailTier>=4.?6:detailTier>=3.?5:detailTier<1.?3:4);
  float width=path/float(count);
  float offset=.5+(ice?0.:.11*min(1.,1800./width)*(jitter-.5));
  vec3 shade=ambient*.62+sunlight*.12;
  vec3 bright=vec3(.17,.2,.25)*(1.-.94*night)+sunlight*.73;
  for(int k=0;k<6;k++){
    if(k>=count)break;
    float f=(float(k)+offset)/float(count);
    float t=span.x+path*mix(f,f*f,bend);
    float h=((d.y+t/12742000.)*t+eye.y-layer.x)/layer.y;
    float profile=ice?1.:(1.-smoothstep(.16+.16*front,.42+.43*front,abs(h-crest)))*(1.-smoothstep(.8,1.,abs(h)));
    if(profile<.01)continue;
    vec3 parcel=ice?uv:upperUV(origin+d.xz*t);
    vec3 flow=parcel*(ice?vec3(2.91,2.83,7.7):bank?vec3(2.63,3.63,3.64):vec3(3.43,2.83,4.81))+(band.gbr-.5)*vec3(.24,.16,.38);
    if(!ice)flow.y+=.077*h;
    vec3 cell=textureLod(noiseTex,flow,0.).rgb;
    float lace=textureLod(noiseTex,flow*vec3(5.81,5.14,6.57)+.17*cell.gbr,0.).g;
    float field=dot(cell.rg,vec2(.72,.28))+.42*(cell.b-.49)+.39*(lace-.5);
    float density=ice?.105*smoothstep(.583,.756,dot(band.rg,vec2(.56,.44))+.48*(cell.g-.5)+.28*(lace-.5)+.1*(cover-.46)):
      bank?5.5*smoothstep(.11,.84,front)*profile*smoothstep(.543,.67,field):1.72*front*profile*smoothstep(.503,.68,field);
    if(density<.002)continue;
    float ds=width*mix(1.,2.*f,bend);
    float opacity=1.-exp(-density*min(ice?1.63:3.64/float(count),ds/(layer.y*2.)));
    opacity*=1.-smoothstep(.41*layer.z,layer.z,t);
    // A distant grazing ray covers many cells per pixel. Suppress the
    // narrow projected bands without thinning a cloud around the camera.
    opacity*=1.-.76*(1.-smoothstep(.004,.066,abs(d.y)))*smoothstep(16000.,44000.,t);
    float loft=ice?.81:smoothstep(-.52,.67,h-crest-.17*d.y+.59*(cell.b-.5)+.63*(lace-.5));
    vec3 lit=mix(shade,bright,loft)*(.84+.26*cell.b+.29*(lace-.5));
    if(detailTier>=3.&&!ice&&t<53000.){
      // Approximate optical thickness along the solar ray. One nearby
      // density step gives the upper banks a shaded lee and a lit edge.
      vec3 offset=upperUV(sun.xz*740.)-vec3(0.,.17,0.);
      vec3 lee=textureLod(noiseTex,flow+offset*(bank?vec3(2.63,3.63,3.64):vec3(3.43,2.83,4.81))
        +vec3(0.,.077*sun.y,0.),0.).rgb;
      float grad=dot(cell-lee,vec3(.72,.28,.42));
      float shapeLight=clamp(grad*1.55,-.29,.43);
      lit*=1.+shapeLight*(1.-smoothstep(23000.,53000.,t));
    }
    lit=mix(lit,haze,1.-exp(-t*.000018));
    absorb(opacity,t,lit,light,T,moment);
  }
}
void main(){
  vec3 un=rayDir(),d=normalize(un);
  rayTravel=vec4(0.);
  // Looking away from the entire atmosphere needs no depth fetch.
  bool missesSky=(d.y<0.&&eye.y<base&&variable<=0.)||(d.y>=0.&&eye.y>11230.);
  if(missesSky){gl_FragColor=vec4(0.);return;}
  float invY=(d.y<0.?-1.:1.)/max(1.e-6,abs(d.y));
  float lo=(base-eye.y)*invY,hi=(min(6050.,base+5340.)-eye.y)*invY;
  // Keep the horizontal reach fixed during a zoom climb. A slant range
  // that grows with altitude caused a second bank to emerge ahead.
  // Do not slide the coarse/fine handoff as the aircraft crosses a front.
  float reach=mix(26400.,49800.,mix(deckStorm,.45,variable));
  float maxDist=min(50000.,reach/max(.41,length(d.xz)));
  float a=max(0.,min(lo,hi)),endCloud=min(maxDist,max(lo,hi));
  float raw=readDepth(vUv);
  float limit=raw>=1.?220000.:nearZ*farZ/(farZ-raw*(farZ-nearZ))*length(un);
  float b=min(limit,endCloud);
  bool below=eye.y<base;
  if(!(below&&variable>0.)&&(limit<max(base-eye.y,eye.y-11230.)||(b<=a&&below&&limit<maxDist*.69))){
    gl_FragColor=vec4(0.);return;
  }
  // Scramble along the viewing ray. The strata are anchored at cloud
  // entry, so a mountain crossing the ray doesn't shift the whole bank.
  vec2 pair=mod(floor(gl_FragCoord.xy),2.);
  vec3 seed=fract(floor(gl_FragCoord.xyx*.5)*vec3(.1031,.1030,.0973));
  seed+=dot(seed,seed.yzx+33.33);
  float jitter=fract((seed.x+seed.y)*seed.z+frameOffset+.5*abs(pair.x-pair.y)+pair.y*.25);
  float rangeMoment=0.,t=a,T=1.;
  vec3 light=vec3(0.);
  if(variable>0.&&below)showers(d,limit,jitter,light,T,rangeMoment);
  if(d.y<0.&&eye.y>6050.){
    for(int k=2;k>=0;k--)upperDeck(k,d,limit,jitter,light,T,rangeMoment);
  }
  float phase=max(dot(sun,d),0.);
  float forward=pow(phase,8.)+.93*pow(phase,64.);
  vec3 high=mix(vec3(.405,.478,.619),vec3(.32,.305,.413),gold);
  vec3 low=mix(vec3(.087,.122,.193),vec3(.065,.065,.125),gold);
  vec3 drift=vec3(clock*14.,0.,clock*4.);
  // Near samples should resolve detail. At 20 km the same spatial
  // resolution would cost hundreds of steps per pixel. Geometric spacing
  // spends work near the observer even when looking down across the deck.
  float first=mix(46.,121.,smoothstep(0.,5800.,a));
  float span=max(0.,endCloud-a);
  float scale=max(850.,first*steps*.68);
  // Stagger the coarse boundaries too. Otherwise the neighbouring rays
  // use the same altitude slices, leaving rings across a distant storm.
  float logStep=log2(1.+span/scale)/steps;
  float shift=fract(jitter+.31*pair.x+.73*pair.y)-.5;
  float maxStorm=mix(deckStorm,1.,variable);
  for(int i=0;i<128;i++){
    if(t>=b||T<.012||float(i)>=steps)break;
    float bin=float(i)+1.;
    float nextT=bin>=steps?b:min(b,a+scale*(exp2(logStep*(bin+shift))-1.));
    float dt=nextT-t;
    vec3 center=(eye+drift+d*(t+.5*dt))*frequency;
    float levelAtCenter=(center.y/.000066-base)/5340.;
    if(levelAtCenter<=.007*(1.-.68*maxStorm)||levelAtCenter>=.88+.115*maxStorm){t=nextT;continue;}
    // Reuse one local weather lookup for the entire segment, including
    // the fine-density samples and all three shadow taps in each.
    vec2 local=cloudFront(noiseTex,center.xz,clock,variable,vec2(cloud,deckStorm));
    vec4 fronts=textureLod(noiseTex,center*vec3(.36,.12,.36)-.32,0.);
    vec3 bounds=verticalExtent(fronts.rg,local);
    vec3 shear=(fronts.rba-.5)*vec3(.19,.13,.27)*smoothstep(.12,.38,levelAtCenter);
    float coarse=shape(center+shear,fronts.g,bounds,levelAtCenter);
    if(coarse<(dt<49.?-.073:-.105)){t=nextT;continue;}
    int count=dt>610.?3:dt>255.?2:1;
    float ds=dt/float(count);
    for(int k=0;k<3;k++){
      if(k>=count||T<.012)break;
      float travel=t+ds*(float(k)+fract(jitter+.618034*float(i)+.414214*float(k)));
      vec3 p=eye+d*travel;
      float level=(p.y-base)/5340.;
      vec3 uv=(p+drift)*frequency+shear;
      float f=dt<49.?coarse:shape(uv,fronts.g,bounds,level);
      if(f<-.073)continue;
      float rangeFade=1.-smoothstep(6700.,23500.,travel);
      vec3 flow=(p+drift+vec3(.36*clock,-.58*clock,0.))*.000198;
      vec4 cell=textureLod(noiseTex,flow,0.);
      // Uneven updrafts curl a few large warm domes out of a flatter
      // shelf. Warp smaller eddies into the rim instead of piling on
      // equally bright, equally spaced cellular lobes over every face.
      vec3 warp=vec3(cell.y-cell.x,cell.b-.48,cell.g-cell.a);
      vec3 whorl=flow*3.19+.152*warp;
      // At 23.5 km all three fine-noise terms have exactly zero weight.
      vec4 curl=rangeFade==0.?vec4(0.):textureLod(noiseTex,whorl,0.);
      float plume=smoothstep(.29,.72,cell.r+.14*fronts.g);
      float rise=(cell.b-.49)*(.069+.076*plume)+.083*(cell.g-.5)+.045*(cell.r-.5);
      float frill=.068*(curl.b-.52)+.032*(curl.a-.51)+.054*(curl.g-.47);
      vec4 lace=detailTier<1.?vec4(.5):rangeFade==0.?vec4(0.):textureLod(noiseTex,whorl*4.28+.22*curl.gbr,0.);
      float fringe=.037*(lace.a-.5)+.039*(lace.r-.5)+.021*(lace.b-.51);
      float edge=rise+rangeFade*(frill+fringe);
      float dense=smoothstep(-.004,.097,f+edge);
      if(dense<.0001)continue;
      float segment=1.-exp(-dense*ds*.0091);
      float h=clamp(level*1.54,0.,1.);
      float nearLobe=textureLod(noiseTex,flow+sun*.016,0.).b;
      vec4 inner=rangeFade==0.?vec4(0.):textureLod(noiseTex,whorl+sun*.031,0.);
      float lip=.125*(nearLobe-.49)+(.063*(inner.b-.52)+.035*(inner.a-.5))*rangeFade;
      float nearShadow=max(0.,shadowProbe(uv,fronts.g,bounds,level,83.)+lip);
      float midShadow=max(0.,shadowProbe(uv,fronts.g,bounds,level,310.)+.45*rise);
      float farShadow=detailTier<1.?midShadow:max(0.,shadowProbe(uv,fronts.g,bounds,level,940.));
      float depthSun=nearShadow*11.3+midShadow*13.4+farShadow*19.7;
      float scatter=exp(-depthSun),bounce=exp(-.31*depthSun);
      float relief=(cell.b-nearLobe)*1.65+rangeFade*((curl.b-inner.b)*.99+(curl.a-inner.a)*.59+fringe*4.35);
      relief+=rangeFade*.42*(curl.g-inner.g);
      vec3 indirect=mix(low,high,smoothstep(.015,.853,h)*(.71+.26*bounce));
      indirect*=(.76+.35*bounce+.12*relief)*(1.-storm*.58);
      float powder=1.-exp(-dense*3.6);
      float rim=(1.-exp(-depthSun*5.))*exp(-depthSun*.77);
      vec3 direct=sunlight*(.009+.106*bounce+(.069+powder*.68+forward*.45)*scatter+(.16+forward*.43)*rim);
      direct*=clamp(1.+relief+edge*.91,.41,1.63);
      vec3 col=indirect*(1.-.92*night)+direct*(1.-.44*night);
      col*=1.-max(0.,local.y-storm)*.62*(1.-smoothstep(.32,.88,h));
      col+=vec3(.71,.77,1.)*flash*(.12+scatter*.6);
      col=mix(col,haze*.88,1.-exp(-max(travel-600.,0.)*.000031));
      segment*=1.-smoothstep(maxDist*.59,maxDist,travel);
      rangeMoment+=T*segment*travel;
      light+=T*segment*col;
      T*=1.-segment;
    }
    t=nextT;
  }
  distantDeck(d,limit,maxDist,jitter,light,T,rangeMoment);
  if(variable>0.&&!below&&d.y<0.)showers(d,limit,jitter,light,T,rangeMoment);
  if(d.y>=0.&&T>=.015&&limit+12.>6050.-eye.y){
    for(int k=0;k<3;k++)upperDeck(k,d,limit,jitter,light,T,rangeMoment);
  }
  vec4 cloudColor=vec4(light*.5,1.-T);
  // Keep the absorption-weighted distance on full and staggered frames.
  // Clear neighbours contribute neither range nor coverage when filtered.
  rayTravel=vec4(sqrt(rangeMoment*(1.-T)/50000.),1.-T,0.,1.);
  #ifndef SPARSE_RAYS
  // Reproject only the water droplets, in the moving cloud frame. This
  // integrates sub-pixel billows without ghosting the jet, horizon or HUD.
  if(historyWeight>0. && T<.988){
    vec3 parcel=eye+d*rangeMoment/(1.-T);
    parcel+=cloudWind(parcel.y)*historyTime;
    vec4 clip=historyClip*vec4(parcel,1.);
    vec2 uv=clip.xy/(2.*max(.01,clip.w))+.5;
    vec4 prev=texture2D(historyMap,uv*previousArea);
    vec2 border=min(uv,1.-uv);
    float valid=smoothstep(.001,.024,min(border.x,border.y))*step(.0,clip.w);
    float error=max(abs(prev.a-cloudColor.a),1.55*abs(prev.g-cloudColor.g));
    float confidence=historyWeight*valid*(1.-smoothstep(.143,.57,error));
    cloudColor=mix(cloudColor,prev,confidence);
  }
  #endif
  gl_FragColor=cloudColor;
}`;
// Update one pixel in each 2x2 cell. Reconstruct at the original cloud
// resolution with depth-aware motion, avoiding a full march for each pixel.
const staggeredVertex=`
varying vec2 vUv;
uniform vec2 sampleShift;
void main(){vUv=uv+sampleShift;gl_Position=vec4(position.xy,0.,1.);}
`;
const reconstruct=common+`
layout(location=1) out highp vec4 rayTravel;
uniform sampler2D rays,distances,historyMap;
uniform vec2 traceArea,sampleShift,previousArea;
uniform mat4 historyClip;
uniform float historyTime;
void main(){
  rayTravel=vec4(0.);
  vec2 halfPixel=.5/vec2(textureSize(rays,0));
  vec2 coord=clamp((vUv-sampleShift)*traceArea,halfPixel,traceArea-halfPixel);
  vec4 now=texture2D(rays,coord);
  if(now.a<.004){gl_FragColor=vec4(0.);return;}
  vec3 ray=rayDir();
  float raw=readDepth(vUv);
  float limit=raw>=1.?220000.:nearZ*farZ/(farZ-raw*(farZ-nearZ))*length(ray);
  vec3 dir=normalize(ray);
  float invY=(dir.y<0.?-1.:1.)/max(1.e-6,abs(dir.y));
  // The sparse trace contains the rain below the cloud floor too.
  // Clipping that volume at the deck would leave a hard horizon line.
  float floorY=variable>0.?0.:base;
  float lo=(floorY-eye.y)*invY,hi=(11230.-eye.y)*invY;
  if(limit<=max(0.,min(lo,hi))){gl_FragColor=vec4(0.);return;}
  float moment=texture2D(distances,coord).r;
  // Filter premultiplied square-root range. A thin edge shares a texel
  // with clear sky, which must not pull that edge toward the aircraft.
  float root=moment/max(.004,now.a);
  float travel=clamp(50000.*root*root,2.,50000.);
  // A sky ray next to a ridge may contribute to this interpolated
  // pixel. Discard the sample before it can enter the history buffer.
  if(travel>1.09*limit+90.){gl_FragColor=vec4(0.);return;}
  rayTravel=vec4(moment,now.a,0.,1.);
  vec3 parcel=eye+dir*min(travel,limit);
  parcel+=cloudWind(parcel.y)*historyTime;
  vec4 prev=historyClip*vec4(parcel,1.);
  vec2 uv=.5+.5*prev.xy/max(.01,prev.w);
  vec2 border=min(uv,1.-uv);
  float valid=step(.01,prev.w)*smoothstep(.001,.018,min(border.x,border.y));
  vec4 last=texture2D(historyMap,uv*previousArea);
  // Trust the fresh intersection more near the cockpit or a sharp edge.
  // Sparse sampling must never leave cloud silhouettes on the hills.
  float difference=max(abs(now.a-last.a),1.68*abs(now.g-last.g));
  // In mottled regions one primary ray can undersample a thin cloud.
  // Give the history room to converge if nearby rays support it.
  if(difference>.06){
    vec2 dx=vec2(1.8*halfPixel.x,0.),dy=vec2(0.,1.8*halfPixel.y);
    vec2 cap=traceArea-halfPixel;
    vec4 mean=.25*(texture2D(rays,min(cap,coord+dx))+texture2D(rays,max(halfPixel,coord-dx))
                 +texture2D(rays,min(cap,coord+dy))+texture2D(rays,max(halfPixel,coord-dy)));
    float agreement=max(abs(mean.a-last.a),1.68*abs(mean.g-last.g));
    float support=smoothstep(.06,.37,difference)*(1.-smoothstep(.08,.43,agreement));
    now=mix(now,mean,.32*support);
    difference=mix(difference,agreement,.85*support);
  }
  float nearEye=smoothstep(25.,380.,travel);
  float trust=valid*mix(.42,.84,nearEye)*(1.-smoothstep(.139,.55,difference));
  vec2 center=fract(coord/(halfPixel*2.))-.5;
  float exact=1.-smoothstep(.05,.45,length(center));
  trust*=1.078-.22*exact;
  gl_FragColor=mix(now,last,trust);
}`;
const shafts=common+airGLSL;

// The front, weaker tail and final wake each have time to cross a wide
// display before this branch and its aircraft-space transform switch off.
const shockDuration=1.32;
const composite=common+`
uniform sampler2D lightVolume;
uniform float airEnabled,sceneExposure;
uniform bool shadowsEnabled,occlusionEnabled,indirectEnabled,filmGrade;
uniform float focusDistance,aperture;
uniform vec3 turnAngle;
uniform vec2 projectionScale;
uniform vec3 sunClip;
uniform sampler2D landscape,skyMap;
uniform sampler2D skyRange,particles,particleDepth;
uniform bool hasParticles;
uniform float afterburner,stress,darkness,deckStorm;
uniform vec2 skyTexel,skyArea;
uniform vec4 shutter;
uniform float rush,speedGain;
uniform bool cinematic;
uniform float wet,rain,mist,aspect,glass,spray;
uniform mat3 localRay;
uniform vec4 pressureFront,strikeVector;
uniform sampler2D waterFilm;
uniform vec2 shockCenter;
uniform vec4 shockPlane;
uniform vec3 shockAxis;
uniform float compressionTime;
uniform vec3 nozzle,exhaustDir;
uniform float engineHeat;
uniform float shockAge;
uniform vec3 compression;
uniform vec3 noseView;
uniform vec4 liftVapor;
// Project through the south pole. The star atlas has no seam above the
// horizon and remains fixed to the world when the aircraft rolls.
vec3 starlight(vec3 d,float altitude){
  vec2 tile=78.*d.xz/(1.+d.y);
  vec3 seed=fract(floor(tile).xyx*vec3(.1031,.1030,.0973));
  seed+=dot(seed,seed.yzx+33.33);
  vec3 star=fract((seed.xxy+seed.yzz)*seed.zyx);
  vec2 q=fract(tile)-.17-.66*star.xy;
  // Hold a subpixel core at wide fields of view. Integrate its brightness
  // over the angular footprint of one display pixel.
  float radius=clamp(69.*sceneEdge.y*length(rayMatrix[1].xyz)/(1.+d.y),.031,.113);
  float power=exp2(-dot(q,q)/(radius*radius))*(.045+.44*pow(star.z,9.));
  return power*mix(vec3(.61,.79,1.),vec3(1.,.83,.64),star.x)
    *smoothstep(.012,.29-.14*altitude,d.y);
}
vec3 moonlight(vec3 d,float height,float alt){
  float r=length(d-sun);
  vec3 sky=mix(zenith*(1.-.64*alt),vec3(.084,.135,.239),exp(-height*(8.+alt*5.)));
  sky+=vec3(.33,.58,1.)*(.065/(1.+107.*r*r)+.24/(1.+2400.*r*r));
  if(d.y>.012)sky+=starlight(d,alt)*smoothstep(.036,.28,r);
  if(r<.026){
    // Subtle maria and limb falloff. Fix the texture in the lunar plane.
    vec3 east=normalize(vec3(-sun.z,0.,sun.x));
    vec2 p=vec2(dot(d,east),dot(d,cross(east,sun)))/.019;
    float z=sqrt(max(0.,1.-dot(p,p)));
    vec3 samplePos=vec3(p,z);
    float rock=textureLod(noiseTex,samplePos*.065,0.).r;
    rock+=.43*textureLod(noiseTex,samplePos*.221,0.).g;
    float albedo=(.62+.39*z)*(.67+.33*smoothstep(.61,.82,rock));
    float edge=clamp(sceneEdge.y*length(rayMatrix[1].xyz),.00018,.004);
    sky=mix(sky,vec3(.98,1.,1.04)*albedo,1.-smoothstep(.019-edge,.019+edge,r));
  }
  return sky;
}
vec3 clearSky(vec3 d){
  float alt=smoothstep(500.,16200.,eye.y);
  // Atmospheric path length shrinks quickly above the tropopause.
  // Blend toward a deep blue zenith and keep the brightest band below it.
  float upper=smoothstep(5400.,16600.,eye.y);
  // Horizontal rays above the sea still look through the atmosphere.
  // Round off the optical horizon, then continue into scattered surface
  // light instead of filling every ray below the skyline with one blue.
  float dip=sqrt(max(0.,eye.y)*2./6371000.);
  float tangent=d.y+dip;
  float height=.5*(tangent+sqrt(tangent*tangent+.0014));
  float forwardLight=max(0.,dot(sun,d));
  float az=.5+.5*dot(normalize(sun.xz),normalize(d.xz+vec2(1.e-5)));
  vec3 horizon=mix(haze,haze*vec3(.72,.78,.95),gold*(1.-az));
  // Each colour channel falls away at a different rate. A linear mix
  // between a single horizon colour and the zenith produced grey mids.
  float day=(1.-storm)*(1.-gold*.86);
  float path=height*(.92+.24*alt+.13*upper);
  vec3 blue=vec3(.001,.016,.088)*(1.-.67*alt)
    +vec3(.665,.828,1.17)*exp(-vec3(15.6,8.08,5.23)*path);
  vec3 col=mix(horizon,zenith*(1.-.68*alt),1.-exp(-height*(6.2+alt*2.9+upper*1.7)));
  col=mix(col,blue,day);
  float groundPath=smoothstep(-.016,.074+.17*dip,-tangent);
  vec3 distantSea=mix(vec3(.014,.082,.142),vec3(.06,.083,.118),gold);
  col=mix(col,mix(distantSea,horizon,.52-.25*upper+.29*storm),groundPath);
  col=mix(col,horizon,.071*gold*smoothstep(.17,.57,height)*(1.-upper));
  // Angular distance from the solar axis, independent of the camera lens.
  // Keep a defined photosphere inside the glare instead of clipping the
  // entire broad forward scattering lobe to white. Clouds occult it below.
  col+=sunlight*(.039*pow(forwardLight,4.)+.124*pow(forwardLight,27.))*(1.-storm);
  if(forwardLight>.963&&storm<.998){
    vec3 offset=d-sun;
    float r=length(offset);
    float disc=1.-smoothstep(.0063,.0078,r);
    float glare=.59/(1.+900.*r*r)+.51/(1.+96.*r);
    // Short on-axis veiling flare. Keep the halo circular at every angle.
    vec2 lens=sunClip.xy*vec2(aspect,1.);
    float axis=1.-smoothstep(.0006,.018,dot(lens,lens)/max(.01,sunClip.z*sunClip.z));
    glare+=axis*(.94/(1.+3600.*r*r)+.16/(1.+290.*r*r));
    vec3 centre=mix(vec3(1.,.995,.969),vec3(1.,.91,.745),gold);
    col+=(centre*disc*5.4+mix(centre,sunlight,.41)*glare)
      *((1.-storm)*(1.-smoothstep(.176,.27,r)));
  }
  if(night>0.){
    vec3 stars=moonlight(d,height,alt);
    col=mix(col,mix(stars,vec3(.025,.051,.094),groundPath),night);
  }
  return col;
}
${horizonGLSL}
${scatterGLSL}
${impactGLSL}
${worldShadowsGLSL}
${bloomGLSL}
// The sightline stays sharp in flight. Authored shots use the full lens
// and six taps. Skip defocus where motion blur already spreads the pixels.
vec3 cinemaFocus(vec2 uv,float raw,float z,vec3 center,float motion){
  float coc=smoothstep(.2,1.7,abs(z-focusDistance)/max(1.,min(z,focusDistance)));
  bool flight=aperture<1.;
  if(flight){
    vec2 axis=(vUv-.5)*vec2(max(1.,aspect),max(1.,1./aspect));
    coc*=smoothstep(.0225,.23,dot(axis,axis))*(1.-smoothstep(.15,.74,motion));
  }
  if(coc<.12)return center;
  vec2 r=sceneEdge*(coc*aperture*(detailTier>3.5?5.8:4.2))/sceneArea;
  vec3 sum=center;
  float weight=1.;
  float depthScale=z*(farZ-nearZ)/(nearZ*farZ);
  for(int i=0;i<6;i++){
    if(flight&&i==4)break;
    float f=float(i);
    vec2 tap=uv+r*sqrt((f+.7)/(flight?4.:6.))*vec2(cos(f*2.4),sin(f*2.4));
    float gap=abs(readDepth(tap)-raw)*depthScale;
    vec4 color=textureLod(landscape,sceneUV(tap),0.);
    float valid=color.a*(1.-smoothstep(.055,.22,gap));
    sum+=color.rgb*valid;
    weight+=valid;
  }
  return mix(center,sum/weight,coc*.78*aperture);
}
// Work in linear light before the highlight shoulder. Cooler shadow
// colour and warm sunlit midtones taper off at night and at display white.
vec3 gradeScene(vec3 col){
  float y=dot(col,vec3(.2126,.7152,.0722));
  float low=1.-smoothstep(.025,.32,y);
  float high=smoothstep(.2,.7,y);
  vec3 tint=low*vec3(-.047,.004,.062)+high*vec3(.048,.009,-.051);
  float strength=(1.-.76*night)*(1.-.52*storm)*(1.-stress)*(1.-smoothstep(.72,1.1,y));
  return col*(1.+strength*(tint+.074*(high-.76*low)));
}
// Fill the gap between the terrain shadow field and small occluders in
// the camera depth buffer. Project a short ray towards the solar disc.
// Fade at frame borders and reject large foreground depth discontinuities.
float sunContact(vec2 uv,float z){
  vec2 screen=uv-.5;
  vec2 pixels=.5*sceneArea/sceneEdge;
  vec2 drift=sunClip.xy-screen*sunClip.z;
  float density=length(drift*pixels);
  if(density<=87.)return 1.;
  float unit=z/density;
  float reach=min(34.,unit*24.);
  float occ=0.;
  for(int i=0;i<6;i++){
    float t=float(i+1)/6.;
    float travel=reach*(.17*t+.83*t*t);
    float depthSun=z+travel*sunClip.z;
    vec2 sampleUV=uv+drift*(travel/max(nearZ,depthSun));
    vec2 edge=min(sampleUV,1.-sampleUV);
    float margin=smoothstep(.0,.019,min(edge.x,edge.y));
    float probe=readDepth(sampleUV);
    float gap=depthSun-nearZ*farZ/(farZ-probe*(farZ-nearZ));
    float bias=.028+unit*.71+.084*travel;
    float block=smoothstep(bias,2.2*bias,gap)*(1.-smoothstep(.45,1.2,gap/(travel+.14)));
    occ=max(occ,margin*block*(1.-.56*t));
  }
  return 1.-occ*.39*smoothstep(87.,525.,density)*(1.-smoothstep(440.,1700.,z))*(1.-storm);
}
// Integrate the shutter only in the current landscape buffer. Projecting
// translation through each pixel's depth gives the near bank more travel
// than the far wall, even with the camera turned across the flight path.
vec3 exposeTerrain(vec2 uv,float raw,float z,float radius,vec3 center,vec2 turn,out float amount){
  vec2 drift=(uv-.5)*shutter.z-shutter.xy;
  vec2 span=drift/(z+8.)+turn;
  float height=.5*sceneArea.y/sceneEdge.y;
  vec2 pixels=span*vec2(aspect,1.)*height;
  float len2=dot(pixels,pixels);
  amount=shutter.w*(1.-smoothstep(435.,1180.,z))
    *smoothstep(.16,4.84,len2)*(.13+.87*smoothstep(.003,.118,radius));
  if(amount<.005)return center;
  // A soft limit near the ground avoids long, visibly repeated copies of
  // individual branches. Interleave subpixel locations without time noise.
  float cap=min(.0165*height,23.);
  span*=inversesqrt(1.+len2/(cap*cap));
  float jitter=(hash(gl_FragCoord.xy)-.5)*.146;
  float depthScale=z*(farZ-nearZ)/(nearZ*farZ);
  vec2 clearPath=vec2(1.);
  float mass=1.;
  vec3 result=center;
  for(int i=0;i<4;i++){
    float t=.185+.237*float(i)+jitter;
    vec2 a=uv+t*span,b=uv-t*span;
    // Depth is affine in 1/z. Compare a relative separation in one
    // multiply, and stop each half independently at its first silhouette.
    vec2 gap=abs(vec2(readDepth(a),readDepth(b))-raw)*depthScale;
    clearPath=min(clearPath,1.-smoothstep(vec2(.065),vec2(.246),gap));
    vec2 w=clearPath*(1.-.63*t*t);
    result+=w.x*textureLod(landscape,sceneUV(a),0.).rgb
      +w.y*textureLod(landscape,sceneUV(b),0.).rgb;
    mass+=w.x+w.y;
  }
  return mix(center,result/mass,amount);
}
// Project the angular velocity of the camera at each ray. A roll curves
// the blur around the sight, while yaw and pitch cross the screen. Keep
// it out of the centre even when looking across the flight path.
vec2 rotationBlur(){
  vec2 screen=vUv-.5;
  vec2 xy=screen/projectionScale;
  vec3 delta=cross(turnAngle,vec3(xy,-1.));
  vec2 drift=-projectionScale*(delta.xy+xy*delta.z);
  return drift*smoothstep(.022,.18,dot(screen,screen));
}
vec4 cloudTap(vec2 uv){
  return textureLod(skyMap,clamp(uv,.5*skyTexel,skyArea-.5*skyTexel),0.);
}
void main(){
  vec2 uv=vUv;
  vec3 bead=vec3(0.);
  float vapor=0.,splash=0.;
  if(wet>.004 && (glass>.5 || spray>.0)){
    vec3 local=glass>.5?normalize(localRay*rayDir()):normalize(vec3((uv-.5)*vec2(aspect,1.),-.87));
    float azimuth=atan(local.x,-local.z);
    float elevation=asin(clamp(local.y,-1.,1.));
    vec2 p=vec2(azimuth,elevation);
    float l=length(p*vec2(1.,1.2));
    float edge=smoothstep(.14,.78,l);
    vec4 film=texture2D(waterFilm,uv);
    bead=vec3(film.rg*2.-film.a,film.a);
    splash=film.b;
    float noise=texture(noiseTex,vec3(p*1.95,clock*.011)).r;
    vapor=wet*(.38+.62*mist)*smoothstep(.16,1.,edge+.33*(noise-.62))*.46;
    vapor+=spray*(.056+.19*edge)*smoothstep(.12,.86,noise);
    uv+=bead.xy*(.011+.009*spray)+vec2(noise-.5)*vapor*.007;
    if(glass<.5){bead=vec3(0.);splash=0.;}
  }
  // Closest approach of each camera ray to the hot jet behind the nozzle.
  // Refract only scenery seen through the exhaust. The airframe is drawn
  // later, keeping the rear fuselage, petals and shock diamonds sharp.
  if(engineHeat>.002){
    vec3 ray=normalize(rayDir());
    float parallel=dot(exhaustDir,ray);
    float axial=(dot(nozzle,ray)*parallel-dot(nozzle,exhaustDir))/max(.0001,1.-parallel*parallel);
    float along=clamp(axial,.03,22.);
    vec3 stem=nozzle+exhaustDir*along;
    float reach=dot(stem,ray);
    vec3 offset=ray*reach-stem;
    float radius=.59+along*(.083+.023*afterburner);
    float mask=1.-smoothstep(.08,1.,dot(offset,offset)/(radius*radius));
    mask*=smoothstep(1.5,5.,reach)*smoothstep(.0,.85,along)*(1.-smoothstep(8.,22.,along));
    if(mask>.001){
      // Advect fine shear separately. Scaling the time coordinate with the
      // small eddies would turn the heat haze into flicker at 30 Hz.
      vec3 p=offset*.24+exhaustDir*(along*.075-clock*1.85);
      vec3 q=offset*.72+exhaustDir*(along*.17-clock*2.43);
      vec2 distortion=textureLod(noiseTex,p,0.).rg-.5;
      distortion+=.48*(textureLod(noiseTex,q,0.).ba-.5);
      uv+=vec2(1./aspect,1.)*distortion*mask*engineHeat*.029;
    }
  }
  float pressure=0.,rarefaction=0.,collar=0.,silverRim=0.;
  if((shockAge<${shockDuration}&&(glass>.5||shockPlane.w>0.))||compression.y>.001){
    // Inside, use a cone measured in aircraft coordinates. The front
    // crosses the side windows later than the windscreen. Looking left
    // or right must carry the wave off-axis with the nose.
    vec2 radial=(vUv-shockCenter)*vec2(aspect,1.);
    float r=length(radial);
    float age=shockAge;
    float eddy=0.;
    if(glass>.5){
      vec3 ray=normalize(rayDir());
      vec3 local=localRay*ray;
      r=acos(clamp(dot(ray,shockAxis),-1.,1.));
      radial=(vUv-.5)*vec2(aspect,1.)*(-noseView.z)-noseView.xy;
      // Approach haze follows the azimuth of each ray. Pull the wet
      // front out past the canopy on release, shedding wisps behind it.
      float release=compression.z;
      vec3 wind=vec3(.89,2.41,4.42)*compressionTime+release*vec3(.75,1.2,1.63);
      vec3 p=vec3(local.xy*(.82-.26*release),local.z*.6);
      vec4 curl=textureLod(noiseTex,p-vec3(0.,0.,wind.x),0.);
      vec4 wisps=textureLod(noiseTex,2.8*p+.21*curl.rgr-vec3(0.,0.,wind.y),0.);
      float fine=textureLod(noiseTex,p*7.1+wisps.grr*.22-vec3(0.,0.,wind.z),0.).r;
      eddy=dot(curl.rg-.5,vec2(.77,.43))+.44*(wisps.g-.5)+.23*(fine-.5);
      float edge=r-compression.x+.14*eddy;
      float veil=smoothstep(-.06,.245,edge)*(1.-smoothstep(.54,1.43,edge));
      float opacity=compression.y*(.74+.23*wet+.16*mist);
      float torn=smoothstep(-.4+.48*release,.21+.51*release,eddy);
      collar=clamp(veil*opacity*(.19+.92*torn+.18*fine),0.,.86);
      silverRim=(1.-smoothstep(.018,.138,abs(edge-.074)))*opacity*torn;
    }else{
      // Compress the ring along the projected flight axis in profile.
      // Refract along the ellipse normal, perpendicular to its crest.
      vec2 axial=shockPlane.xy*dot(radial,shockPlane.xy);
      vec2 plane=(radial+axial*(shockPlane.z-1.))*shockPlane.w;
      r=length(plane);
      radial+=axial*(shockPlane.z*shockPlane.z-1.);
      eddy=textureLod(noiseTex,vec3(plane*.89,age*1.73),0.).r-.5;
    }
    if(age<${shockDuration}){
      // A broad front accelerates over the canopy, followed by two
      // weaker rebounds. Widen it with speed so it reads even at 30 Hz.
      float kick=0.;
      for(int i=0;i<3;i++){
        float t=age-(i==0?0.:i==1?.17:.335);
        if(t<0.)continue;
        float strength=(i==0?1.:i==1?.56:.28)*smoothstep(0.,.022,t)
          *(1.-smoothstep(.68,.96,t));
        if(glass<.5)strength/=max(1.,shockPlane.w);
        float front=r-(glass>.5?.236+t*(1.22+1.8*t):.057+t*(1.18+1.31*t));
        front+=eddy*(.041+.032*t);
        float u=front/(.048+.083*t+.008*float(i));
        float peak=exp(-u*u);
        kick+=strength*2.16*u*peak;
        pressure+=strength*peak*(.58+.73*peak)*(1.+eddy*.48);
        rarefaction+=strength*max(0.,-u*peak);
      }
      uv+=radial/max(.003,length(radial))*vec2(1./aspect,1.)*kick*(glass>.5?.041:.051);
      uv=clamp(uv,vec2(.0005),vec2(.9995));
    }
  }
  // Stretch the edge of the image along true optical flow. The centre
  // remains rectilinear for aiming. Reuse the nine cloud-filter taps.
  vec2 smear=vec2(0.);
  float edgeSpeed=0.;
  if(rush>.002){
    vec2 p=vUv-.5;
    vec2 flow=p-shutter.xy/max(.01,shutter.z);
    edgeSpeed=rush*smoothstep(.024,.255,dot(p,p));
    // Keep filter weights normalized. Scale only the shutter travel.
    uv-=.056*speedGain*edgeSpeed*flow;
    smear=.023*speedGain*edgeSpeed*flow;
  }
  vec2 turn=vec2(0.);
  if(cinematic&&shutter.w>0.){
    turn=rotationBlur();
    smear+=1.8*turn;
    float travel=length(turn*vec2(aspect,1.));
    edgeSpeed=max(edgeSpeed,shutter.w*smoothstep(.0005,.005,travel));
  }
  float strikeFlash=0.;
  if(pressureFront.w>0.){
    vec2 span=vec2(aspect,1.);
    vec2 offset=(uv-pressureFront.xy)*span;
    vec2 dir=offset/max(length(offset),.002);
    // Tangency to the same expanding sphere as the visible 3D ring.
    // A side view, zoom or camera pullback must move both together.
    vec3 ray=normalize((rayMatrix*vec4(uv*2.-1.,1.,1.)).xyz);
    float age=pressureFront.z,r=length(cross(ray,strikeVector.xyz));
    float raw=readDepth(pressureFront.xy);
    float surface=nearZ*farZ/(farZ-raw*(farZ-nearZ));
    float occlusion=smoothstep(3.,12.+.015*strikeVector.w,strikeVector.w-surface);
    float amp=pressureFront.w*exp(-1.46*age)*(1.-occlusion)
      *smoothstep(0.,6.,dot(ray,strikeVector.xyz));
    float pulse=0.;
    for(int i=0;i<3;i++){
      float t=age-float(i)*.083;
      float radius=340.*max(t,0.);
      float front=(r-radius)/(2.8+.048*radius+.004*strikeVector.w+1.7*float(i));
      float rim=exp(-front*front);
      float fade=smoothstep(-.012,.025,t)/(1.+float(i));
      pulse+=fade*front*rim;
      strikeFlash+=amp*fade*rim;
    }
    uv=clamp(uv+dir/span*(.071*pulse*amp),vec2(.001),vec2(.999));
  }
  // Sample distance on the same ray as depth, including the speed lens,
  // heat distortion and pressure waves.
  vec3 viewRay=(rayMatrix*vec4(uv*2.-1.,1.,1.)).xyz;
  float rayLength=length(viewRay);
  vec3 d=viewRay/rayLength;
  // The active rectangle can shrink without reallocating either
  // history texture. Keep all nine filter taps inside the new rectangle.
  vec2 centerUV=clamp(uv*skyArea,vec2(0.),skyArea-1.6*skyTexel);
  vec2 dp=skyTexel*.68;
  vec2 reach=smear*skyArea;
  vec2 a=dp+.24*reach,b=dp*vec2(-1.,1.)+.51*reach;
  vec2 c=vec2(dp.x*1.6,0.)+.79*reach,e=vec2(0.,dp.y*1.6)+reach;
  vec4 cl=cloudTap(centerUV)*(.58-.28*edgeSpeed);
  cl+=(cloudTap(centerUV+a)+cloudTap(centerUV-a)+cloudTap(centerUV+b)+cloudTap(centerUV-b))*(.08+.03*edgeSpeed);
  cl+=(cloudTap(centerUV+c)+cloudTap(centerUV-c)+cloudTap(centerUV+e)+cloudTap(centerUV-e))*(.025+.04*edgeSpeed);
  float terrainDepth=readDepth(uv);
  bool isSky=terrainDepth>=1.;
  vec4 terrain=texture2D(landscape,sceneUV(uv));
  float z=nearZ*farZ/(farZ-terrainDepth*(farZ-nearZ));
  float range=z*rayLength;
  float radius=dot(vUv-.5,vUv-.5);
  float shutterMix=0.;
  if(cinematic){
    if(!isSky&&shutter.w>0.&&z<1180.)
      terrain.rgb=exposeTerrain(uv,terrainDepth,z,radius,terrain.rgb,turn,shutterMix);
  }else if(!isSky&&shutter.w>0.&&radius>.035&&z<6200.){
    // Original three-tap Subtle setting.
    vec2 flow=((uv-.5)*shutter.z-shutter.xy)/(z+42.);
    vec2 span=flow*vec2(aspect,1.);
    flow*=inversesqrt(1.+170000.*dot(span,span));
    vec4 a=textureLod(landscape,sceneUV(uv+flow),0.);
    vec4 b=textureLod(landscape,sceneUV(uv-flow),0.);
    float weight=shutter.w*smoothstep(.035,.24,radius)*(1.-smoothstep(2700.,6200.,z));
    terrain.rgb=mix(terrain.rgb,.5*(a.rgb+b.rgb),weight*a.a*b.a);
  }
  // Where the near-field shutter falls off, add a short two-tap trail
  // to distant ground. Reject transparent sky texels at mountain edges.
  if(!isSky&&edgeSpeed>.015&&z>430.){
    vec4 nearTap=textureLod(landscape,sceneUV(uv-.49*smear),0.);
    vec4 farTap=textureLod(landscape,sceneUV(uv+.49*smear),0.);
    float mixIn=.74*smoothstep(430.,1140.,z)*edgeSpeed*nearTap.a*farTap.a;
    vec3 trail=.5*(nearTap.rgb+farTap.rgb);
    if(cinematic&&edgeSpeed>.12){
      // A corner of a tower against a mountain has opaque coverage on
      // both sides. Reject a trail crossing the depth break as well.
      vec2 outer=vec2(readDepth(uv-.49*smear),readDepth(uv+.49*smear));
      float gap=max(abs(outer.x-terrainDepth),abs(outer.y-terrainDepth));
      mixIn*=1.-smoothstep(.07,.26,gap*z*(farZ-nearZ)/(nearZ*farZ));
      vec4 innerA=textureLod(landscape,sceneUV(uv-.21*smear),0.);
      vec4 innerB=textureLod(landscape,sceneUV(uv+.21*smear),0.);
      trail=mix(trail,.5*(innerA.rgb+innerB.rgb),.61*innerA.a*innerB.a);
    }
    terrain.rgb=mix(terrain.rgb,trail,mixIn);
  }
  float horizonFade=isSky?1.:smoothstep(${sceneryRange.fadeStart}.,${sceneryRange.fadeEnd}.,range);
  vec3 skyColor=vec3(0.);
  // A temporally resolved edge can contain both foreground and sky.
  // Shade only the world contribution, then put the sky back behind it.
  if(horizonFade>0.||terrain.a<.999)skyColor=clearSky(d);
  vec3 point=eye+viewRay*z;
  vec3 face=vec3(0.,1.,0.);
  if(pulseCount>0){
    vec3 n=cross(dFdx(point),dFdy(point));
    face=n*inversesqrt(max(1.e-12,dot(n,n)));
  }
  if(!isSky){
    if(focusDistance>0.&&terrain.a>.98)
      terrain.rgb=cinemaFocus(uv,terrainDepth,z,terrain.rgb,max(edgeSpeed,shutterMix));
    if(shadowsEnabled){
      terrain.rgb*=worldShadow(point,range);
      if(detailTier>2.5&&z<1700.&&storm<.93)terrain.rgb*=sunContact(uv,z);
    }
    if(occlusionEnabled&&z<3350.)terrain.rgb*=contactLight(uv,z);
    if(indirectEnabled&&z<3350.){
      float fill=1.-smoothstep(1400.,3350.,range);
      float luminance=dot(terrain.rgb,vec3(.2126,.7152,.0722));
      terrain.rgb*=1.+.21*fill*(1.-smoothstep(.08,.59,luminance))*(1.-storm);
    }
    if(pulseCount>0)terrain.rgb+=terrain.a*impactLight(point,face,terrain.rgb);
  }
  vec3 litTerrain=terrain.rgb+(1.-terrain.a)*skyColor;
  vec3 col=isSky?litTerrain:mix(litTerrain,skyColor,horizonFade);
  if(airEnabled>.5&&eye.y<5700.&&storm<.97)col=scatterAir(col,uv,range,d);
  col+=localBloom(uv);
  // Hold the shadows blue, but let direct daylight turn the illuminated
  // tops white. Preserve gold-hour colour and the dark storm underbelly.
  float daylight=(1.-night)*(1.-gold)*(1.-storm);
  vec3 cloudLight=2.*cl.rgb;
  cloudLight-=.24*max(vec3(0.),cloudLight-.45*cl.a)*daylight;
  float cloudWhite=smoothstep(.28,.90,cloudLight.g/max(.005,cl.a));
  vec3 sunlit=vec3(dot(cloudLight,vec3(.21,.72,.07)))*vec3(.993,1.,1.018);
  vec3 skyLight=mix(cloudLight,sunlit,.79*cloudWhite*daylight);
  vec3 covered=col*(1.-cl.a)+skyLight;
  if(hasParticles){
    // Compare distances along the *same* refracted ray. Composite each
    // stack only once, so overlapping smoke never burns through a cloud
    // ahead of it. A soft transition lets a plume emerge from a bank.
    vec4 fx=textureLod(particles,uv,0.);
    if(any(greaterThan(fx,vec4(0.)))){
      vec2 plume=textureLod(particleDepth,uv,0.).rg;
      float root=plume.r/max(.001,plume.g);
      float metres=50000.*root*root*rayLength;
      vec2 bank=textureLod(skyRange,centerUV,0.).rg;
      float skyRoot=bank.x/max(.001,bank.y);
      float delta=metres-50000.*skyRoot*skyRoot;
      float spread=58.+.048*metres;
      float ahead=smoothstep(-spread,spread,delta)*smoothstep(.0,.04,bank.y);
      vec3 front=fx.rgb+(1.-fx.a)*covered;
      vec3 behind=(fx.rgb+(1.-fx.a)*col)*(1.-cl.a)+skyLight;
      covered=mix(front,behind,ahead);
    }
  }
  col=covered;
  float toward=max(dot(d,sun),0.);
  col+=sunlight*.029*pow(toward,14.)*(1.-storm);
  col+=vec3(.52,.68,1.)*flash*.125;
  if(collar>0.){
    vec3 cloud=vec3(.51,.59,.68)+sunlight*(.21+.29*toward)+.23*silverRim;
    col=mix(col,cloud,collar);
  }
  col=col*(1.-.52*rarefaction)+(pressure*(.095+.24*col)+.14*silverRim)*vec3(.93,.981,1.);
  if(liftVapor.x>.003){
    // Follow the leading-edge extensions in aircraft space. The eye can
    // pan through the wisps without pulling them across the gunsight.
    vec3 local=normalize(localRay*rayDir());
    float side=sign(local.x);
    float angle=atan(abs(local.x),-local.z);
    float span=smoothstep(.19,.89,angle);
    float pull=liftVapor.x*(1.+.117*side*liftVapor.z);
    float center=-.215+.119*span+.037*pull;
    float dy=local.y-center;
    if(angle>.19&&angle<1.98&&abs(dy)<.33&&(side<0.||liftVapor.w<5.5)){
      // Use the same distance-based advection as the exterior wing sheet,
      // stretching the small eddies along the direction of the airflow.
      float wind=liftVapor.y*1.32;
      vec3 p=vec3(.79*angle-.65*wind,dy*2.6,side*.23+clock*.061);
      vec4 eddy=textureLod(noiseTex,p,0.);
      vec4 fine=textureLod(noiseTex,p*vec3(1.72,3.74,2.3)+eddy.gra*.162,0.);
      float flow=dot(eddy.rgb-.5,vec3(.64,.43,.26))+.32*(fine.a-.5)+.21*(fine.r-.5);
      float breadth=(.021+.126*span)*(.62+.44*pull);
      float across=(dy+.081*flow+.028*(fine.g-.5))/breadth;
      float veil=exp(-1.86*across*across);
      float strand=exp(-19.*abs(across-.48-.37*flow));
      float torn=smoothstep(-.27,.28,flow+.138*(fine.b-.5));
      float edge=smoothstep(.19,.47,angle)*(1.-smoothstep(1.08,1.98,angle));
      float opacity=.5*edge*pull*(.62*veil*(.22+.78*torn)+.138*strand);
      vec3 lit=ambient*1.08+sunlight*(.28+.17*toward)+vec3(.064,.069,.076)*(1.-.94*night);
      col=mix(col,lit*(.93+.29*flow),opacity);
    }
  }
  col*=sceneExposure*(1.-radius*(.22+.13*afterburner+stress));
  col=mix(col,vec3(dot(col,vec3(.21,.72,.07))),stress*.64);
  float chroma=mix(.085*(1.-.6*storm),.01,horizonFade);
  col=mix(col,vec3(dot(col,vec3(.21,.72,.07))),-chroma*(1.-stress));
  col=pow(max(vec3(0.),col),vec3(1.055));
  if(filmGrade)col=gradeScene(col);
  // Ease cloud and sun highlights toward display white in the existing
  // composition pass. The landscape uses a standard 8-bit target.
  vec3 aboveWhite=max(col-.72,vec3(0.));
  col=min(col,vec3(.72))+.28*(1.-exp(-aboveWhite/.28));
  col=mix(col,vec3(.56,.67,.75),vapor);
  col*=1.-min(.81,bead.z*.58);
  col+=vec3(.68,.82,1.)*.65*splash;
  col+=vec3(.59,.76,.91)*(max(0.,dot(bead.xy,vec2(.43,-.68)))*.44+pow(bead.z,3.)*.11);
  col+=strikeFlash*(vec3(.24,.217,.179)+col*.25);
  col*=1.-darkness*.8;
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=vec3((hash(gl_FragCoord.xy+clock)-.5)*.012);
}`;
// Half-exposure displacement in metres, independent of frame cadence.
// A direction (w=0) keeps world position out of the velocity.
export function sceneShutter(out,cam,f,mode=cam.userData.motionBlur??2){
  if(!mode||!cam.userData.moving||f.speed<=(mode===2?70:85))return out.set(0,0,0,0);
  // At avenue distance the entire side of a tower can cross the frame
  // in a second. Use a shorter exposure here so window damage stays visible.
  // Ease back to the open-air shutter as the towers recede below / behind.
  let exposure=1;
  for(const city of cities){
    const edge=Math.max(Math.abs(city.x-cam.position.x),Math.abs(city.z-cam.position.z),
      cam.position.y-city.y+240);
    if(edge<1500){
      exposure=.38+.62*smooth(730,1500,edge);
      break;
    }
  }
  const s=exposure*(mode===2?.0136*cinematicGain(f,mode):.0038)*f.speed,p=cam.projectionMatrix.elements;
  const weight=(.38+.62*exposure)*(mode===2?.986*smooth(70,149,f.speed):.56*smooth(85,300,f.speed));
  out.set(f.forward.x,f.forward.y,f.forward.z,0).applyMatrix4(cam.matrixWorldInverse);
  return out.set(.5*p[0]*s*out.x,.5*p[5]*s*out.y,-s*out.z,weight);
}
// A handful of glints in the air read as motion even above a uniform
// cloud deck. One instanced draw on boost, no CPU particle loop or history.
// The jet, flight deck and HUD are rendered after this layer.
function airStreaks({rush,shutter,sceneEdge,aspect,speedGain}){
  const geometry=new T.InstancedBufferGeometry();
  const quad=new T.PlaneGeometry(2,2);
  geometry.setAttribute('position',quad.getAttribute('position'));
  geometry.index=quad.index;geometry.instanceCount=76;
  const material=new T.ShaderMaterial({
    uniforms:{rush,shutter,sceneEdge,aspect,speedGain,travel:{value:0}},transparent:true,
    depthTest:false,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform vec4 shutter;
      uniform vec2 sceneEdge;
      uniform float rush,aspect,travel,speedGain;
      varying vec2 xy;
      varying float alpha;
      void main(){
        float i=float(gl_InstanceID)+.5;
        vec3 seed=fract(vec3(.75487767,.5698403,.365411)*i);
        float run=travel*(.0024+.0026*seed.y)+seed.x;
        float id=floor(run)+i*51.;
        float angle=6.2831853*fract(52.982*fract(id*.06711056));
        vec2 axis=vec2(cos(angle),sin(angle));
        // Perspective acceleration. The next sample wraps while invisible.
        float age=fract(run),z=1.-.857*age;
        vec2 ray=axis*(.105+.073*seed.z)/z;
        vec2 uv=shutter.xy/shutter.z+ray;
        float edge=dot(uv,uv);
        alpha=(.185+.32*seed.y)*rush*smoothstep(.046,.206,edge)
          *smoothstep(.03,.44,age)*(1.-smoothstep(.94,1.,age));
        alpha*=clamp(76.*speedGain-i+.5,0.,1.);
        float extent=(.007+.018*seed.z)*(.43+.57*rush)*(1.+.22*(speedGain-1.))/z;
        vec2 tangent=axis*vec2(aspect,1.);
        vec2 normal=normalize(vec2(-tangent.y,tangent.x));
        float width=max(1.28,.0013*.5/sceneEdge.y)*(.8+.69*seed.x);
        xy=position.xy;
        gl_Position=vec4(2.*(uv+ray*extent*xy.y+normal*width*sceneEdge*2.*xy.x),0.,1.);
      }`,
    fragmentShader:`
      varying vec2 xy;
      varying float alpha;
      void main(){
        float width=max(0.,1.-abs(xy.x));
        gl_FragColor=vec4(.89,.95,1.,alpha*width*width*(1.-xy.y*xy.y));
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.visible=false;mesh.frustumCulled=false;mesh.name='High-speed airflow';
  return mesh;
}
export function createAtmosphere(renderer){
  const noise=volume(null);
  const ready=buildWeatherTexture(noise);
  const film=windshield(renderer),projected=new T.Vector3(),inv=new T.Quaternion(),matrix=new T.Matrix4(),pitch=new T.Vector3(1,0,0);
  const land=new T.WebGLRenderTarget(2,2,{depthTexture:new T.DepthTexture(2,2,T.UnsignedIntType)});
  const aa=sceneAA(renderer,land),bloom=selectiveBloom(renderer),events=impactLighting();
  let cloudsRT=new T.WebGLRenderTarget(2,2,{depthBuffer:false,count:2});
  cloudsRT.textures[1].format=T.RGFormat;
  let history=cloudsRT.clone();
  const trace=new T.WebGLRenderTarget(2,2,{depthBuffer:false,count:2});
  trace.textures[1].format=T.RedFormat;
  let phase=0;
  let air=new T.WebGLRenderTarget(2,2,{depthBuffer:false}),previousAir=air.clone(),airValid=false;
  const origin=new T.Vector3(),previousView=new T.Quaternion();
  let owner,last=-1,light=0,offset=0,lastFov=0,lastBase=0,lastCloud=0,lastVariable=0;
  const lastSun=new T.Color(),lastAmbient=new T.Color();
  function changed(a,b,threshold){
    return Math.max(Math.abs(a.r-b.r),Math.abs(a.g-b.g),Math.abs(a.b-b.b))>=threshold;
  }
  const uniforms={};
  Object.assign(uniforms,events.uniforms,bloom.uniforms,shadowUniforms());
  uniforms.detailTier={value:1};uniforms.shaftSteps={value:0};
  uniforms.shadowsEnabled={value:false};uniforms.occlusionEnabled={value:false};
  uniforms.indirectEnabled={value:false};uniforms.filmGrade={value:false};
  uniforms.sceneExposure={value:1};uniforms.focusDistance={value:0};uniforms.aperture={value:0};
  uniforms.turnAngle={value:new T.Vector3()};uniforms.projectionScale={value:new T.Vector2()};
  uniforms.previousLight={value:null};uniforms.airWeight={value:0};
  uniforms.worldToClip={value:new T.Matrix4()};
  for(const [k,value] of Object.entries({...fronts[0],noiseTex:noise,landscape:land.texture,depthMap:land.depthTexture,skyMap:cloudsRT.texture,historyMap:history.texture,historyClip:new T.Matrix4(),frameOffset:0,historyWeight:0,historyTime:0,steps:29,deckStorm:0,skyTexel:new T.Vector2(),shutter:new T.Vector4(),waterFilm:film.texture,spray:0,engineHeat:0,nozzle:new T.Vector3(),exhaustDir:new T.Vector3(),shockAge:10,shockCenter:new T.Vector2(),localRay:new T.Matrix3(),mist:0,wet:0,rain:0,glass:0,aspect:1,clock:0,nearZ:0,farZ:0,eye:v(0,0,0),rayMatrix:new T.Matrix4(),flash:0,afterburner:0,stress:0,darkness:0}))uniforms[k]={value};
  uniforms.sceneArea={value:new T.Vector2(1,1)};uniforms.sceneEdge={value:new T.Vector2(.25,.25)};
  uniforms.sunClip={value:new T.Vector3()};
  uniforms.pressureFront={value:new T.Vector4(0,0,0,0)};
  uniforms.strikeVector={value:new T.Vector4()};
  uniforms.shockPlane={value:new T.Vector4(1,0,1,0)};
  uniforms.shockAxis={value:new T.Vector3()};
  uniforms.compressionTime={value:0};
  uniforms.cinematic={value:false};
  uniforms.rush={value:0};
  uniforms.speedGain={value:1};
  uniforms.compression={value:new T.Vector3()};uniforms.noseView={value:new T.Vector3()};
  uniforms.liftVapor={value:new T.Vector4()};
  uniforms.airEnabled={value:0};uniforms.relief={value:null};uniforms.lightVolume={value:air.texture};
  uniforms.previousArea={value:new T.Vector2(1,1)};uniforms.skyArea={value:new T.Vector2(1,1)};
  uniforms.rays={value:trace.textures[0]};uniforms.distances={value:trace.textures[1]};
  uniforms.hasParticles={value:false};uniforms.skyRange={value:null};
  uniforms.particles={value:null};uniforms.particleDepth={value:null};
  uniforms.traceArea={value:new T.Vector2(1,1)};uniforms.sampleShift={value:new T.Vector2()};
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  function quad(frag,vertexShader=vert){
    const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({vertexShader,fragmentShader:frag,uniforms,depthTest:false,depthWrite:false}));
    mesh.frustumCulled=false;return mesh;
  }
  uniforms.variable={value:0};uniforms.night={value:0};
  const pass=quad(clouds),compose=quad(composite),fogPass=quad(shafts);
  const flecks=airStreaks(uniforms);
  compose.add(flecks);
  // Surface highlights are also visible over the jet itself. Only draw
  // this transparent pass for the brief interval that the lens is wet.
  const lens=quad(`
    varying vec2 vUv;
    uniform sampler2D waterFilm;
    void main(){
      vec4 f=texture2D(waterFilm,vUv);
      if(f.a<.004)discard;
      vec2 n=2.*f.rg-f.a;
      float glint=.84*f.b+.64*max(0.,dot(n,vec2(.43,-.68)));
      gl_FragColor=vec4(vec3(.034,.06,.092)+glint/max(.01,f.a)*vec3(1.1,1.36,1.55),.64*f.a);
      #include <colorspace_fragment>
    }`);
  lens.material.transparent=true;
  const sparse=quad('#define SPARSE_RAYS\n'+clouds,staggeredVertex),resolve=quad(reconstruct);
  let mission,sceneTime,weaponCamera,best;
  let options={},aaTier,bloomTier,focusEnabled=false,focusMode=null;
  // Change only the resources used by the affected filter. Changing
  // colour or focus mid-flight must not restart the AA or shaft history.
  function filters(resize=false){
    const u=uniforms,tier=u.detailTier.value,w=land.width,h=land.height;
    const enabled=key=>options[key]??tier>=effectTiers[key];
    u.shadowsEnabled.value=enabled('shadows');
    u.occlusionEnabled.value=enabled('occlusion');
    u.indirectEnabled.value=enabled('indirect');
    u.filmGrade.value=enabled('color');
    focusEnabled=enabled('focus');
    // The water probe borrows the temporal resolve's depth and colour.
    const resolveTier=enabled('waterReflections')?Math.max(tier,3):tier;
    const glow=enabled('bloom')?Math.max(2,tier):0;
    if(resize||aaTier!==resolveTier)aa.resize(w,h,resolveTier);
    if(resize||bloomTier!==glow)bloom.resize(w,h,glow);
    aaTier=resolveTier;bloomTier=glow;
    const preset=airProfiles[enabled('shafts')?Math.max(2,tier):0];
    if(resize||u.shaftSteps.value!==preset.shaftSteps){
      u.shaftSteps.value=preset.shaftSteps;
      u.airEnabled.value=u.relief.value&&preset.shaftSteps?1:0;
      const factor=Math.min(preset.shaftScale,preset.shaftWidth/Math.max(w,h));
      air.setSize(Math.max(1,Math.ceil(w*factor)),Math.max(1,Math.ceil(h*factor)));
      previousAir.setSize(air.width,air.height);airValid=false;
    }
  }
  // Camera-space Z is the same quantity reconstructed by the shader.
  // Track geometry already known to the simulation without reading a
  // depth pixel back from the GPU. No re-focusing during pause or a seek.
  function updateFocus(cam,f,glass,continuous,elapsed){
    const u=uniforms,p=cam.userData;
    let mode=null,depth=0,aperture=0;
    if(focusEnabled&&p.focusDistance>0){
      depth=p.focusDistance;aperture=1;
    }else if(focusEnabled&&((p.flightView??p.moving)||weaponCamera)&&!f.crashed&&!mission?.rescue){
      const follow=weaponCamera&&weaponCamera.phase!=='return';
      if(follow||!glass){
        const point=follow?weaponCamera.focusPoint:f.pos;
        if(point){
          depth=-projected.copy(point).applyMatrix4(cam.matrixWorldInverse).z;
          aperture=follow?.76:.55;
          mode=follow?weaponCamera.phase:'chase';
        }
      }else{
        // A pilot looks through the sight at a contact or along the
        // ground ahead. Ease away from a contact as it leaves the sight.
        mode='cockpit';aperture=.42;
        depth=clamp((f.agl||0)/Math.max(.08,cam.matrixWorld.elements[9]),160,4500);
        if(mission?.target?.isVector3){
          const target=projected.copy(mission.target).applyMatrix4(cam.matrixWorldInverse);
          if(-target.z>cam.near){
            const range=-target.z;
            target.applyMatrix4(cam.projectionMatrix);
            depth+=(range-depth)*(1-smooth(.15,.55,Math.max(Math.abs(target.x),Math.abs(target.y))));
          }
        }
      }
      if(depth>0){
        depth=clamp(depth,4,cam.far);
        if(continuous&&mode===focusMode&&u.focusDistance.value>0)
          depth=damp(u.focusDistance.value,depth,follow?13:6,elapsed);
        if(!follow)aperture*=1-.54*(f.gear||0);
      }else depth=0;
    }
    focusMode=mode;
    u.focusDistance.value=depth;u.aperture.value=aperture;
  }
  function updateTurn(cam,continuous,elapsed){
    const u=uniforms,angle=u.turnAngle.value,p=cam.projectionMatrix.elements;
    u.projectionScale.value.set(.5*p[0],.5*p[5]);
    if(!continuous||!elapsed||!u.cinematic.value||!u.shutter.value.w){
      angle.set(0,0,0);return;
    }
    // Angular displacement over a short, fixed exposure. Damping removes
    // airframe vibration. Cap sudden head pans and follow quaternion sign
    // changes across the seam without changing blur direction.
    const delta=inv.copy(previousView).invert().multiply(cam.quaternion);
    projected.set(delta.x,delta.y,delta.z)
      .multiplyScalar(Math.sign(delta.w)*.018/elapsed).clampLength(0,.009);
    angle.lerp(projected,1-Math.exp(-22*elapsed));
  }
  function projectBlast(cam,p,age,power=1){
    if(!p||!(age>=0&&age<2.5&&power>0))return;
    projected.copy(p).applyMatrix4(cam.matrixWorldInverse);
    const depth=-projected.z;
    if(!(depth>cam.near&&depth<cam.far))return;
    const distance=projected.length();
    // Both rebounds have passed the lens. The physical kick and audio
    // at the jet are handled independently, even for an unseen strike.
    if(age>distance/340+.24)return;
    projected.applyMatrix4(cam.projectionMatrix);
    const edge=Math.max(Math.abs(projected.x),Math.abs(projected.y));
    if(edge>=1)return;
    const strength=Math.min(1.6,power)*(1-smooth(.95,1,edge))/(1+(distance/920)**1.55);
    const rank=strength*Math.exp(-1.46*age);
    if(rank<=best)return;
    best=rank;
    uniforms.pressureFront.value.set(.5+.5*projected.x,.5+.5*projected.y,age,strength);
    uniforms.strikeVector.value.set(p.x-cam.position.x,p.y-cam.position.y,p.z-cam.position.z,depth);
  }
  function pressure(cam,f){
    uniforms.pressureFront.value.w=0;
    best=.002;
    if(weaponCamera){
      if(weaponCamera.phase==='impact')
        projectBlast(cam,weaponCamera.impactPoint,weaponCamera.impactAge,weaponCamera.impactScale);
      return;
    }
    // Use the time and place of detonation. waveTime is the later
    // arrival at the aircraft, and the weather clock has its own epoch.
    const m=mission;
    if(!m){
      projectBlast(cam,f.waveOrigin,f.time-f.waveTime,f.wavePower);
      return;
    }
    if(m.blast)projectBlast(cam,m.blast,m.blastAge,m.groundBlast?1.35:1);
    if(m.burst)projectBlast(cam,m.burst,sceneTime-m.burstTime,m.bombMiss?.68:.4);
    if(m.impacts)for(const hit of m.impacts)projectBlast(cam,hit.pos,sceneTime-hit.time,hit.scale);
    if(m.fronts)for(const wave of m.fronts)projectBlast(cam,wave.p,sceneTime-wave.time,wave.scale);
  }
  function machLens(cam,f,glass){
    const front=machFront(f),axis=uniforms.shockAxis.value.copy(front?.direction||f.forward);
    const view=uniforms.noseView.value.copy(axis).transformDirection(cam.matrixWorldInverse);
    const projection=cam.projectionMatrix.elements;
    if(glass){
      view.x*=.5*projection[0]*cam.aspect;
      view.y*=.5*projection[5];
      return;
    }
    // The vapour volume and its refraction share a moving world-space
    // apex and the flight direction captured at Mach 1. A later turn
    // must not drag the wake around the aircraft.
    if(front)projected.copy(front.origin);
    else projected.copy(f.pos).addScaledVector(axis,machOffset(f.boomAge));
    projected.applyMatrix4(cam.matrixWorldInverse);
    const depth=-projected.z;
    if(depth<=cam.near||depth>=cam.far)return;
    const axial=Math.abs(projected.dot(view))/projected.length();
    const x=view.x+projected.x/depth*view.z,y=view.y+projected.y/depth*view.z;
    const length=Math.hypot(x,y);
    // Use screen-height units for both axes. A finite thickness keeps
    // the crest visible at grazing angles, including a side-on flyby.
    uniforms.shockPlane.value.set(length?x/length:1,length?y/length:0,
      1/Math.sqrt(.065+.935*axial*axial),2*depth/(projection[5]*22));
    projected.applyMatrix4(cam.projectionMatrix);
    uniforms.shockCenter.value.set(.5+.5*projected.x,.5+.5*projected.y);
  }
  return {
    noiseTex:uniforms.noiseTex.value,ready,
    get sceneryWidth(){return land.viewport.z},
    lens(){renderer.render(lens,ortho)},
    useElevation(map){uniforms.relief.value=map;uniforms.airEnabled.value=map&&uniforms.shaftSteps.value?1:0},
    useShadows(values){Object.assign(uniforms,values)},
    exposure(value){uniforms.sceneExposure.value=value},
    renderOptions(values={}){options=values;filters()},
    effects(m,time,follow=null){
      mission=m;sceneTime=time;weaponCamera=follow;
      events.update(m,time,uniforms.detailTier.value);
    },
    resize(w,h,quality,tier=[1,2,4][quality]){
      const preset=airProfiles[tier];
      uniforms.detailTier.value=tier;
      uniforms.pulseCount.value=0;
      const length=Math.max(w,h);
      land.setSize(w,h);filters(true);film.resize(w,h);
      uniforms.sceneEdge.value.set(.5/w,.5/h);
      const scale=Math.min(preset.cloudWidth/length,preset.cloudScale);
      cloudsRT.setSize(Math.max(2,Math.floor(w*scale)),Math.max(2,Math.floor(h*scale)));
      history.setSize(cloudsRT.width,cloudsRT.height);owner=null;
      trace.setSize(Math.ceil(cloudsRT.width*.5),Math.ceil(cloudsRT.height*.5));
      uniforms.steps.value=preset.steps;
      uniforms.skyTexel.value.set(1/cloudsRT.width,1/cloudsRT.height);
    },
    render(scene,cam,time,w,flash,f,glass,still=false,airframe=null,cloudScale=1,adaptive=true,sceneScale=1){
      const u=uniforms;
      cam.updateMatrixWorld();
      for(const k in w)if(k in u)u[k].value=w[k];
      u.deckStorm.value=w.deckStorm??w.storm;
      u.variable.value=w.variable||0;u.night.value=w.night||0;
      u.eye.value.copy(cam.position);
      u.nearZ.value=cam.near;
      u.farZ.value=cam.far;
      u.clock.value=time;
      u.glass.value=glass?1:0;u.aspect.value=cam.aspect;
      const flying=!f.crashed&&!f.grounded&&!weaponCamera&&!mission?.rescue;
      const crossing=flying&&f.boomAge>=0&&f.boomAge<shockDuration;
      const buildup=glass&&flying?(crossing?1:clamp(f.sonicBuild||0)):0;
      const cone=u.compression.value;
      if(buildup){
        // The same approach envelope drives the exterior cone. Grow from
        // peripheral wisps to a dense collar with an open sightline. At
        // Mach 1 the release starts at that exact radius and opacity.
        const t=crossing?f.boomAge:0;
        const opening=.485-.249*buildup+t*(.71+1.96*t);
        const vapor=.157*smooth(0,.255,buildup)+buildup*(.484+.066*buildup);
        cone.set(opening,(vapor+.55*smooth(0,.098,t))*(1-smooth(.286,.71,t)),t);
      }else cone.set(0,0,0);
      const lift=glass&&!f.crashed&&!f.grounded&&f.losses<7?
        smooth(.056,.86,f.vapor)*(.57+.43*smooth(90,281,f.speed)):0;
      u.liftVapor.value.set(lift,(f.distance||0)*.00195+time*.097,f.roll||0,f.losses||0);
      pressure(cam,f);
      const spray=cam.userData.spray;
      u.spray.value=spray?.film||0;
      const wet=Math.max(glass?w.wet||0:0,u.spray.value);
      if(glass&&(wet>.004||buildup||crossing||lift>.003)){
        inv.setFromAxisAngle(pitch,f.aoa).premultiply(f.rot);
        u.localRay.value.setFromMatrix4(matrix.makeRotationFromQuaternion(inv)).transpose();
      }
      if(wet>.004)film.draw(f,w,cam,glass,spray,wet);
      u.engineHeat.value=glass||f.crashed||!airframe?0:.047*f.engine+.46*f.throttle**2+f.burner*.74;
      if(u.engineHeat.value>.002){
        u.nozzle.value.set(0,-.055,6.365).applyQuaternion(airframe.quaternion).add(f.pos).sub(cam.position);
        u.exhaustDir.value.set(0,0,1).applyQuaternion(airframe.quaternion);
      }
      u.shockAge.value=crossing?f.boomAge:10;
      u.shockPlane.value.w=0;
      u.compressionTime.value=f.time||0;
      if(crossing||buildup)machLens(cam,f,glass);
      u.rain.value=w.rain||0;u.wet.value=wet;
      u.flash.value=flash;
      u.afterburner.value=f.burner;
      u.stress.value=f.greyout||0;
      u.darkness.value=f.impact;
      u.worldToClip.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
      const blur=still?0:cam.userData.motionBlur??2;
      u.cinematic.value=blur===2;
      u.speedGain.value=cinematicGain(f,blur);
      sceneShutter(u.shutter.value,cam,f,blur);
      // The vanishing point can sweep off screen while looking behind.
      // Suppress foreshortened trails before the projection turns singular.
      const flow=u.shutter.value;
      u.rush.value=flow.z>.01&&flow.w>0&&cam.userData.speedRush?
        cam.userData.speedRush*(1-smooth(.042,.192,(flow.x*flow.x+flow.y*flow.y)/(flow.z*flow.z))):0;
      flecks.visible=u.rush.value>.025&&(w.rain||0)<.28;
      if(flecks.visible){
        flecks.geometry.instanceCount=Math.ceil(76*u.speedGain.value);
        flecks.material.uniforms.travel.value=f.distance;
      }
      u.rayMatrix.value.extractRotation(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
      const S=u.sunClip.value.copy(w.sun).transformDirection(cam.matrixWorldInverse);
      S.set(S.x*cam.projectionMatrix.elements[0]*.5,S.y*cam.projectionMatrix.elements[5]*.5,-S.z);
      const sw=Math.max(2,Math.round(land.width*sceneScale)),sh=Math.max(2,Math.round(land.height*sceneScale));
      land.viewport.set(0,0,sw,sh);
      u.sceneArea.value.set(sw/land.width,sh/land.height);
      renderer.setRenderTarget(land);
      renderer.setClearAlpha(0);renderer.clear();renderer.setClearAlpha(1);
      const batch=separateParticles(scene);
      aa.begin(cam,still);
      try{renderer.render(scene,cam)}finally{aa.end(cam);restoreParticles(batch)}
      const elapsed=time-last;
      // Cutting to another camera or changing illumination must not
      // reproject the preceding weather into the new view.
      const continuous=owner===f&&!still&&elapsed>=0&&elapsed<.105&&origin.distanceToSquared(cam.position)<4900&&
        Math.abs(previousView.dot(cam.quaternion))>.985&&Math.abs(lastFov-cam.fov)<6;
      updateFocus(cam,f,glass,continuous,elapsed);
      updateTurn(cam,continuous,elapsed);
      const stable=continuous&&elapsed>0&&Math.abs(flash-light)<.14&&
        Math.abs(lastBase-w.base)<120&&Math.abs(lastCloud-w.cloud)<.075&&Math.abs(lastVariable-u.variable.value)<.075&&
        !changed(w.sunlight,lastSun,.18)&&!changed(w.ambient,lastAmbient,.074);
      u.landscape.value=aa.resolve(cam,stable,still);
      bloom.render(u.landscape.value,u.sceneArea.value,w.night);
      offset=stable?(offset+.61803399)%1:0;
      u.historyWeight.value=stable?.813:0;
      u.frameOffset.value=offset;
      u.historyTime.value=elapsed;
      if(u.airEnabled.value&&cam.position.y<5700&&w.storm<.97){
        u.previousLight.value=previousAir.texture;
        u.airWeight.value=stable&&airValid?.72:0;
        renderer.setRenderTarget(air);renderer.render(fogPass,ortho);
        u.lightVolume.value=air.texture;
        const swap=air;air=previousAir;previousAir=swap;airValid=true;
      }else airValid=false;
      u.historyMap.value=history.texture;
      u.skyMap.value=cloudsRT.texture;
      const active=still?1:cloudScale;
      const cw=Math.max(2,Math.round(cloudsRT.width*active)),ch=Math.max(2,Math.round(cloudsRT.height*active));
      cloudsRT.viewport.set(0,0,cw,ch);
      u.previousArea.value.copy(u.skyArea.value);
      u.skyArea.value.set(cw/cloudsRT.width,ch/cloudsRT.height);
      const interleave=stable&&adaptive;
      if(interleave){
        const tw=Math.ceil(cw*.5),th=Math.ceil(ch*.5);
        trace.viewport.set(0,0,tw,th);
        phase=(phase+1)%4;
        u.sampleShift.value.set(((phase&1) ? .25 : -.25)/tw,(phase===0||phase===3?-.25:.25)/th);
        u.traceArea.value.set(tw/trace.width,th/trace.height);
        renderer.setRenderTarget(trace);
        renderer.render(sparse,ortho);
      }else phase=0;
      renderer.setRenderTarget(cloudsRT);
      const normalSteps=u.steps.value;
      if(still)u.steps.value=120;
      renderer.render(interleave?resolve:pass,ortho);
      // Reprojection has finished reading the previous history. Reuse
      // it for transparent FX, leaving the new history free of particles.
      u.hasParticles.value=!!batch;
      u.skyRange.value=cloudsRT.textures[1];
      if(batch){
        batch.solidDepth.value=land.depthTexture;
        batch.depthScale.value.set(u.sceneArea.value.x/history.width,u.sceneArea.value.y/history.height);
        history.viewport.set(0,0,history.width,history.height);
        renderer.setRenderTarget(history);
        renderer.setClearAlpha(0);renderer.clear();renderer.setClearAlpha(1);
        renderer.render(batch.group,cam);
        u.particles.value=history.texture;u.particleDepth.value=history.textures[1];
      }
      u.historyClip.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
      owner=f;last=time;light=flash;origin.copy(cam.position);previousView.copy(cam.quaternion);lastFov=cam.fov;
      lastSun.copy(w.sunlight);lastAmbient.copy(w.ambient);lastBase=w.base;lastCloud=w.cloud;lastVariable=u.variable.value;
      const swap=history;history=cloudsRT;cloudsRT=swap;
      u.steps.value=normalSteps;
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(compose,ortho);
      return interleave?Math.ceil(cw*.5):cw;
    }
  };
}
// A low-frequency equirectangular environment gives the canopy and bare metal
// broad sky reflections while the sun stays sharp in the directional light.
export function environment(w){
  const W=384,H=192,d=new Uint8Array(W*H*4);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const phi=(x/W-.5)*2*Math.PI,theta=(y/H-.5)*Math.PI;
    const dir=v(Math.cos(phi)*Math.cos(theta),Math.sin(theta),Math.sin(phi)*Math.cos(theta));
    const rgb=theta<0?c(.05,.08,.1).lerp(w.haze,.48*Math.exp(theta*8)):w.haze.clone().lerp(w.zenith,1-Math.exp(-theta*3));
    if(theta<0&&w.night)rgb.multiplyScalar(1-.73*w.night);
    rgb.add(w.sunlight.clone().multiplyScalar(Math.pow(Math.max(0,dir.dot(w.sun)),72)));
    d.set([clamp(rgb.r)*255,clamp(rgb.g)*255,clamp(rgb.b)*255,255],(y*W+x)*4);
  }
  const t=new T.DataTexture(d,W,H);t.mapping=T.EquirectangularReflectionMapping;
  t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;return t;
}
