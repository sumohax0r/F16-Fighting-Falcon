import {Vector4} from './three.module.js';

// The lower two tiers retain layered clouds and the same footprint in
// world space. Only the integration and reconstruction density change.
export const airProfiles=[
  {cloudWidth:432,cloudScale:.50,steps:18,shaftWidth:0,shaftScale:0,shaftSteps:0,lights:0},
  {cloudWidth:590,cloudScale:.62,steps:24,shaftWidth:0,shaftScale:0,shaftSteps:0,lights:1},
  {cloudWidth:1060,cloudScale:.73,steps:39,shaftWidth:298,shaftScale:.17,shaftSteps:7,lights:1},
  {cloudWidth:1480,cloudScale:.84,steps:56,shaftWidth:408,shaftScale:.23,shaftSteps:10,lights:2},
  {cloudWidth:1900,cloudScale:.95,steps:76,shaftWidth:560,shaftScale:.28,shaftSteps:14,lights:3}
];

// A point event may appear in both the mission state and the impact
// list. Track the strongest distinct flashes, without retaining references
// to previous frames or depending on the direction of a replay seek.
export function impactLighting(){
  const points=[new Vector4(),new Vector4(),new Vector4()];
  const power=new Float32Array(3);
  const uniforms={pulsePoints:{value:points},pulsePower:{value:power},pulseCount:{value:0}};
  let limit=0,count=0;
  function add(p,age,scale,air){
    if(!p||!(age>=0&&age<1.55&&scale>0))return;
    const heat=.81*Math.exp(-7.6*age)+.19*Math.exp(-1.95*age)*(1-age/1.55);
    const strength=Math.min(2.4,scale)*heat;
    if(strength<.001)return;
    const radius=(air?96:154)*Math.sqrt(scale);
    const y=p.y+(air?0:radius*(.067+.095*age));
    let slot=count;
    for(let i=0;i<count;i++){
      const q=points[i];
      if(Math.abs(q.x-p.x)<2&&Math.abs(q.z-p.z)<2&&Math.abs(q.y-y)<24){
        if(strength<=power[i])return;
        slot=i;break;
      }
    }
    if(slot===limit){
      slot=0;
      for(let i=1;i<count;i++)if(power[i]<power[slot])slot=i;
      if(strength<=power[slot])return;
    }
    if(slot===count)count++;
    points[slot].set(p.x,y,p.z,1/(radius*radius));
    power[slot]=strength;
  }
  function update(m,time,tier){
    count=uniforms.pulseCount.value=0;
    limit=airProfiles[tier].lights;
    if(!limit||!m)return;
    if(m.blast)add(m.blast,m.blastAge,m.groundBlast?1.35:1,!m.groundBlast);
    if(m.burst&&!m.burstWater)add(m.burst,time-m.burstTime,m.bombMiss?.68:.4,!m.burstGround);
    if(m.impacts)for(const hit of m.impacts){
      if(hit.kind==='water'||!hit.kind&&hit.sea)continue;
      add(hit.pos,time-hit.time,hit.scale??1,hit.kind==='air');
    }
    uniforms.pulseCount.value=count;
  }
  return {uniforms,update};
}

// A compact second volume for sunlight and valley mist, integrated to the
// first solid hit. The channels carry direct / ambient / distance / mist.
// Reuse the low cloud and elevation samplers, including the same wind frame.
export const airGLSL=`
uniform sampler2D relief,previousLight;
uniform mat4 historyClip;
uniform float airWeight,frameOffset;
uniform int shaftSteps;
float elevationAt(vec2 p,float lod){
  vec2 uv=p/102400.+vec2(1608.5,2448.5)/4096.;
  return dot(textureLod(relief,uv,lod).rg,vec2(4080.,15.9375))-224.;
}
float visibility(vec3 p){
  float cover=0.;
  float t=82.;
  for(int k=0;k<7;k++){
    float y=elevationAt(p.xz+sun.xz*t,max(0.,float(k)-1.65));
    cover=max(cover,smoothstep(-.094,.036,(y-p.y-4.)/t-sun.y));
    if(cover>=1.)return 0.;
    t*=1.98;
    if(sun.y>.12&&(sun.y-.12)*t>=3873.-p.y-4.)break;
  }
  float dt=(base+460.-p.y)/max(.125,sun.y);
  if(dt<=0.)return 1.-cover;
  vec3 uv=(p+sun*dt+vec3(clock*14.,0.,clock*4.))*vec3(.000063,.000066,.000063);
  vec4 n=textureLod(noiseTex,cloudParcel(uv),0.);
  float layer=textureLod(noiseTex,uv*vec3(.36,.12,.36)-.32,0.).g;
  float coverage=cloudFront(noiseTex,uv.xz,clock,variable,vec2(cloud,storm)).x;
  float density=n.r*.71+n.g*.29+layer*.32-.968+.49*coverage+.16*(n.b-.51);
  return (1.-cover)*(1.-.89*smoothstep(-.045,.119,density)*smoothstep(0.,420.,dt));
}
float basinMist(vec3 p){
  // On a plain or in open water the broad and local heights agree.
  // A hollow between ridges has significantly higher surrounding land.
  float floorY=max(0.,elevationAt(p.xz,1.));
  float gap=p.y-floorY;
  if(gap>490.)return 0.;
  float basin=smoothstep(34.,330.,elevationAt(p.xz,6.)-floorY);
  if(basin<.01)return 0.;
  vec2 drift=p.xz+vec2(5.,1.8)*clock;
  vec3 moisture=textureLod(noiseTex,vec3(drift.x*.00032,p.y*.00045,drift.y*.00032),0.).rgb;
  float bank=smoothstep(.30,.74,.62*moisture.r+.38*moisture.g+.09*gold+.18*storm);
  float cap=82.+bank*320.+42.*moisture.z;
  return basin*bank*(1.-smoothstep(0.,cap,gap))*(1.-smoothstep(1230.,2280.,p.y));
}
void main(){
  vec3 ray=rayDir();
  float reach=min(4900.,depth()*length(ray));
  vec3 d=normalize(ray);
  float rnd=fract(hash(gl_FragCoord.xy)+frameOffset);
  vec3 amount=vec3(0.);
  for(int i=0;i<14;i++){
    if(i>=shaftSteps)break;
    float t=(float(i)+.19+.62*rnd)/float(shaftSteps);
    vec3 p=eye+d*(t*t*reach);
    float optical=(1.-smoothstep(120.,3650.,p.y))*t*exp(-.00028*t*t*reach);
    if(optical<=.001)continue;
    float light=visibility(p);
    float fog=detailTier>=3.&&p.y<2280.?basinMist(p):0.;
    amount+=optical*vec3(light,1.,fog*(.6+.4*light));
  }
  amount*=1.9/float(shaftSteps);
  float range=sqrt(reach/4900.);
  if(airWeight>0.){
    vec4 old=historyClip*vec4(eye+d*(.56*reach),1.);
    vec2 uv=old.xy/max(.001,2.*old.w)+.5;
    vec4 previous=textureLod(previousLight,uv,0.);
    float edge=max(abs(uv.x-.5),abs(uv.y-.5));
    float valid=step(.01,old.w)*(1.-smoothstep(.46,.5,edge));
    valid*=1.-smoothstep(.007,.049,abs(range-previous.b));
    vec3 delta=previous.rga-amount;
    float confidence=1.-smoothstep(.044,.22,max(abs(delta.r),abs(delta.b)));
    amount+=delta*(airWeight*valid*confidence);
  }
  gl_FragColor=vec4(amount.xy,range,amount.z);
}
`;

export const scatterGLSL=`
vec3 scatterAir(vec3 col,vec2 uv,float range,vec3 d){
  vec4 volumeLight=textureLod(lightVolume,uv,0.);
  float travel=min(range,4900.)/4900.;
  float matchDepth=1.-smoothstep(.02,.18,abs(sqrt(travel)-volumeLight.z));
  float light=volumeLight.x*travel*matchDepth;
  float angle=max(0.,dot(sun,d));
  float forward=pow(angle,10.);
  float strength=(1.-smoothstep(3700.,5700.,eye.y))*(1.-.8*night)
    *(1.-storm)*(1.-smoothstep(.09,.49,d.y));
  float scatter=.029+.067*gold+.415*forward;
  // Modulate local contrast rather than washing the entire scene in mist.
  float broken=light-.5*volumeLight.y*travel*matchDepth;
  vec3 veil=vec3(.016,.023,.031)*volumeLight.y+sunlight*light*scatter;
  veil+=sunlight*max(0.,broken)*(.031+.19*gold+.22*forward);
  float shade=volumeLight.y*travel*.092;
  vec3 result=col+strength*.57*(veil*vec3(.94,.95,1.)*sqrt(travel)-col*shade);
  if(detailTier>=3.){
    float pool=volumeLight.a*matchDepth*travel*(.18+.23*gold+.17*storm);
    vec3 waterAir=ambient*(.68+.12*storm)+sunlight*(.13+.16*forward);
    result=mix(result,waterAir,pool*(1.-smoothstep(3700.,5700.,eye.y)));
  }
  return result;
}
`;

// Reconstruct the receiving position and shade in the opaque world only.
// The most expensive case, contact shadows on illuminated nearby surfaces,
// is localized to the footprint of a burst. No extra lights in the scene.
export const impactGLSL=`
uniform int pulseCount;
uniform vec4 pulsePoints[3];
uniform float pulsePower[3];
uniform mat4 worldToClip;
vec3 impactLight(vec3 p,vec3 normal,vec3 albedo){
  float energy=0.;
  for(int i=0;i<3;i++){
    if(i>=pulseCount)break;
    vec3 span=pulsePoints[i].xyz-p;
    float r2=dot(span,span)*pulsePoints[i].w;
    if(r2>=1.)continue;
    float diffuse=max(0.,dot(normal,span)*inversesqrt(max(.001,dot(span,span))));
    float attenuation=(1.-r2)*(1.-r2)/(1.+18.*r2);
    float light=pulsePower[i]*attenuation*(.25+.75*diffuse);
    if(shadowsEnabled&&detailTier>3.5&&light>.007){
      for(int k=1;k<=4;k++){
        vec4 sampleRay=worldToClip*vec4(p+span*(.167*float(k)),1.);
        vec2 coord=.5+.5*sampleRay.xy/max(.01,sampleRay.w);
        if(sampleRay.w<=nearZ||max(abs(coord.x-.5),abs(coord.y-.5))>.499)break;
        float z=nearZ*farZ/(farZ-readDepth(coord)*(farZ-nearZ));
        float delta=sampleRay.w-z;
        if(delta>max(.55,.002*z)&&delta<52.){light*=.22;break;}
      }
    }
    energy+=light;
  }
  return vec3(1.,.416,.098)*min(energy,1.7)*(.29+1.96*albedo+.31*night);
}
`;

// Inverse depth is affine across a projected plane. Use the raw depth
// differences to cancel the two horizons even on an inclined runway.
// Opposite integer offsets also stay paired during a dynamic upscale.
export const horizonGLSL=`
vec2 horizons(vec2 uv,vec2 delta,float raw,float depthScale,float width,float z){
  vec2 edge=min(uv,1.-uv);
  if(any(lessThanEqual(edge,abs(delta))))return vec2(-1.);
  vec2 tap=vec2(readDepth(uv-delta),readDepth(uv+delta));
  vec2 slope=(raw-tap)*depthScale;
  float gap=max(abs(slope.x),abs(slope.y));
  // Reject a disconnected foreground object or sky on either side.
  // Bound the test in metres as well as pixels near the horizon.
  float valid=1.-smoothstep(min(3.5*width,2.5/z),min(8.*width,9./z),gap);
  valid*=1.-step(1.,max(tap.x,tap.y));
  vec2 angles=slope*inversesqrt(slope*slope+width*width);
  // One D24 quantization step could otherwise shadow a flat apron with
  // the close near plane used between towers.
  float bias=min(.42,6.e-8*depthScale/width);
  return mix(vec2(-1.),angles-bias,valid);
}
float sliceOcclusion(vec2 uv,vec2 delta,float raw,float depthScale,float width,float z){
  vec2 close=horizons(uv,delta,raw,depthScale,width,z);
  // Resolve one-texel contacts under wheels and railings. Fade the
  // wider ring when its taps span separate buildings on the ground.
  float reach=1.-smoothstep(2.5,10.,6.*width*z);
  if(reach>0.){
    vec2 outer=horizons(uv,delta*6.,raw,depthScale,width*6.,z);
    close=mix(close,max(close,outer-.083),reach);
  }
  return clamp(close.x+close.y-.072,0.,1.);
}
float contactLight(vec2 uv,float z){
  vec2 pix=2.*sceneEdge/sceneArea;
  vec2 center=(floor(uv/pix)+.5)*pix;
  float raw=readDepth(uv);
  float depthScale=z*(1./nearZ-1./farZ);
  float unit=2.*length(rayMatrix[1].xyz)*pix.y;
  float cavity=sliceOcclusion(center,vec2(pix.x,0.),raw,depthScale,unit,z);
  float weight=.28;
  if(detailTier>2.5&&detailTier<3.5){
    cavity+=sliceOcclusion(center,pix*vec2(1.,2.),raw,depthScale,unit*2.236068,z);
    cavity+=sliceOcclusion(center,pix*vec2(-1.,2.),raw,depthScale,unit*2.236068,z);
    weight=.19;
  }else{
    cavity+=sliceOcclusion(center,vec2(0.,pix.y),raw,depthScale,unit,z);
    if(detailTier>3.5){
      cavity+=sliceOcclusion(center,pix,raw,depthScale,unit*1.414214,z);
      cavity+=sliceOcclusion(center,vec2(-pix.x,pix.y),raw,depthScale,unit*1.414214,z);
      weight=.145;
    }
  }
  return 1.-min(.48,cavity*weight)*(1.-smoothstep(410.,3350.,z));
}
`;
