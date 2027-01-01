// A water strike is a submerged impulse, not a burning target. Each instance
// contains the surface boil, jets of aerated water and their falling spray.
// Trajectories run from event age so scrubbing never has to respawn droplets.
import * as T from './three.module.js';
import {airborne} from './airborne.js';

// Reserve room for simultaneous multiplayer salvos. Only active ranges
// are uploaded, and the particle count stays bounded under heavy fire.
const capacity=64;

function splashGeometry(){
  let seed=23714;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pos=[],profile=[],surface=[],spray=[],jets=[];
  function strip(kind,n,angle,radius,height,width){
    // Keep the two kinds of surface marks together at the front. Once
    // the last column has landed, a shorter draw skips all airborne strips.
    const index=kind===0||kind===5?surface:spray;
    const start=pos.length/3;
    for(let i=0;i<=n;i++){
      for(const edge of [-1,1]){
        pos.push(edge,i/n,kind);
        profile.push(angle,radius,height,width);
      }
      const a=start+2*i;
      if(i)index.push(a-2,a-1,a,a,a-1,a+1);
    }
  }
  strip(0,1,0,0,0,0);
  for(let i=0;i<45;i++){
    jets.push(profile.length);
    const a=i*2.39996+random()*.32;
    if(i<19)strip(1,6,a,.25+.56*random(),.14+.29*random(),.048+.09*random());
    else{
      const spread=random()**1.8;
      strip(2,9,a,.025+.41*spread,(1-.48*spread)*(.61+.39*random()),.041+.079*random());
    }
  }
  // Disconnected, glinting drops follow the jets instead of a uniform cone.
  for(let i=0;i<210;i++){
    const j=jets[i%jets.length];
    strip(3,1,profile[j]+(random()-.5)*.48,profile[j+1]*(.82+.58*random()),
      profile[j+2]*(.83+.46*random()),.0013+.004*random()**3);
  }
  // Build the close pass last so it never changes the original spray seed.
  // Low jets pull thin scalloped membranes out of the surface boil.
  for(const j of jets.slice(0,19))
    strip(4,5,profile[j],profile[j+1],profile[j+2],profile[j+3]);
  // A secondary shower breaks off each jet. Track the largest returning
  // parcel per jet, including its wind drift, to center a surface ripple.
  for(const [k,j] of jets.entries()){
    strip(5,1,profile[j],profile[j+1],k<19?1:0,profile[j+3]);
    for(let i=0;i<9+(k%3===0?1:0);i++){
      strip(6,1,profile[j]+(random()-.5)*.23,profile[j+1]*(.94+.38*random()),
        profile[j+2]*(.68+.39*random()),.0007+.0022*random()**2);
    }
  }
  const g=new T.InstancedBufferGeometry();
  g.setIndex(surface.concat(spray));
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('profile',new T.Float32BufferAttribute(profile,4));
  for(const name of ['center','pulse'])g.setAttribute(name,
    new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));
  g.instanceCount=0;
  return {geometry:g,surfaceCount:surface.length};
}

const vertexShader=`
attribute vec4 profile,center,pulse;
uniform vec3 spraySun;
varying vec4 parcel;
varying vec4 grain;
varying float wetHeight;
void main(){
  float age=pulse.x,H=center.w;
  float kind=position.z;
  float side=position.x,u=position.y;
  vec4 eye=viewMatrix*vec4(center.xyz,1.);
  float q=age/pulse.y;
  // All vertices in a strip share the same clock and distance. Clip
  // entire inactive strips before evaluating their trajectory or width.
  gl_Position=vec4(2.,2.,2.,1.);
  float closeDetail=1.;
  if(kind>3.5){
    closeDetail=1.-smoothstep(7.,17.,length(eye.xyz)/max(H,12.));
    if(closeDetail<=0.)return;
  }
  float a=profile.x+pulse.z;
  float seed=fract(profile.x*.7183+profile.w*17.3+pulse.z*.13);
  if(kind<.5){
    if(q>=3.6 || age>=6.08)return;
    vec2 xy=vec2(side,2.*u-1.);
    vec3 foam=vec3(xy.x,pulse.w,xy.y);
    foam.xz*=H*(.065+.41*(1.-exp(-3.*q))+.21*sqrt(q));
    eye+=viewMatrix*vec4(foam,0.);
    parcel=vec4(xy,kind,(1.-smoothstep(.5,3.6,q))*(1.-smoothstep(4.7,6.08,age)));
    grain=vec4(seed,age,.49+.073*sin(q*1.83),dot(xy,spraySun.xz));
    wetHeight=1.;
  }else if(kind>3.5 && kind<5.5){
    vec2 xy=vec2(side,2.*u-1.);
    vec3 offset;
    float strength=closeDetail*(1.-smoothstep(4.7,6.08,age));
    float key;
    if(kind<4.5){
      float t=max(0.,q-seed*.119)*(1.81+.21*seed);
      if(t<=.02 || t>=1.32)return;
      float rise=1.-exp(-4.4*t);
      float travel=profile.y*(1.-exp(-1.51*t));
      float scallop=sin(3.141593*u);
      float rim=.5+.5*side;
      float angle=a+(u-.5)*(.34+profile.w);
      float y=profile.z*rise*(1.-smoothstep(.42,1.35,t));
      offset=H*vec3(0.,y*rim*(.14+.32*scallop),0.);
      vec2 normalXZ=vec2(cos(angle),sin(angle));
      offset.xz=normalXZ*travel*H*(.33+.27*rim+.09*scallop);
      key=dot(normalXZ,spraySun.xz);
      strength*=smoothstep(.02,.18,t)*(1.-smoothstep(.43,1.32,t));
    }else{
      // tip(t)=0 at t≈2.553 for the original low/high jet trajectories.
      float rate=1.02+.21*seed+(profile.z*.79);
      float contact=(2.553/rate+seed*.119)*pulse.y;
      float dt=age-contact;
      if(dt<=0. || dt>=.84)return;
      vec2 radial=vec2(cos(a),sin(a));
      // A returning jet pushes its first ring slightly along its path.
      vec2 ring=xy+radial*dot(xy,radial)*(.22-.24*dt);
      offset.y=pulse.w+.045;
      offset.xz=ring*H*(.012+.095*sqrt(dt));
      offset.xz+=radial*H*profile.y*.9788-vec2(1.,.28)*contact*contact*(.72+1.6*seed);
      key=dot(xy,spraySun.xz);
      strength*=smoothstep(.0,.064,dt)*(1.-smoothstep(.12,.84,dt));
    }
    if(strength<.002)return;
    eye+=viewMatrix*vec4(offset,0.);
    parcel=vec4(xy,kind,strength);
    grain=vec4(seed,age,q,key);
    wetHeight=1.;
  }else{
    bool beads=kind>2.5;
    bool low=kind<1.5;
    float reach=profile.y;
    float t=(q-seed*.119)*(1.02+.21*seed+(low?.79:0.));
    if(t<=0. || t>=2.554 || age>=5.7)return;
    vec2 radial=vec2(cos(a),sin(a));
    // Dense core rises rapidly, brakes, then tears into curtains on descent.
    // Each droplet travels a little further as it peels away from a curtain.
    float rise=exp(-t*4.4),drag=exp(-1.51*t),fall=max(0.,t-.68);
    float crest=1.-rise;
    float tip=profile.z*(crest-.285*fall*fall);
    float r=reach*(1.-drag);
    float strength=smoothstep(0.,.044,t)*(1.-smoothstep(1.12,2.84,t))*(1.-smoothstep(4.1,5.7,age));
    float width=profile.w*H;
    float y=tip;
    vec2 velocity=vec2(reach,profile.z);
    if(beads){
      strength*=smoothstep(.0,.061,y);
      if(kind>5.5)strength*=closeDetail;
      velocity=vec2(reach*1.51*drag,profile.z*(4.4*rise-.57*fall));
      float slide=(u-1.)*.018;
      r+=velocity.x*slide;
      y+=velocity.y*slide;
      width=max(width,-eye.z*.00055);
    }else{
      y=max(.0,tip)*u+(.018+.02*seed)*crest*(1.-u);
      r*=.11+.89*u+.126*u*(1.-u)*t;
      width*=crest*(.93+.39*t)*(1.38-.71*u)*(.82+.18*cos(10.*u+31.*seed-4.*t));
      strength*=smoothstep(.0,.085,tip);
    }
    if(strength<.002)return;
    vec3 offset=H*vec3(radial.x*r,y,radial.y*r);
    // Air carries the finest spray away from the densest column first.
    offset.xz-=vec2(1.,.28)*age*age*(.72+1.6*seed)*(beads?1.:u);
    eye+=viewMatrix*vec4(offset,0.);
    vec3 axis=mat3(viewMatrix)*vec3(radial.x*velocity.x,velocity.y,radial.y*velocity.x);
    vec2 ortho;
    if(beads){
      vec2 dir=normalize(axis.xy+vec2(.00001,0.));
      ortho=vec2(-dir.y,dir.x);
      eye.xy+=dir*width*(2.*u-1.);
    }else{
      vec2 screen=axis.xy-eye.xy*(axis.z/min(-.01,eye.z));
      ortho=normalize(vec2(-screen.y,screen.x)+vec2(.00001,0.));
    }
    vec2 edge=ortho*side*width;
    eye.xy+=edge;
    wetHeight=(offset.y+dot(viewMatrix[1].xy,edge))/max(1.,width);
    strength*=smoothstep(.05,1.6,-eye.z/max(1.,width));
    float key=dot(radial,spraySun.xz);
    parcel=vec4(side,u,kind,strength);
    grain=vec4(seed,age,t,key);
  }
  gl_Position=projectionMatrix*eye;
}`;

const fragmentShader=`
uniform sampler2D eddy;
uniform vec3 sprayAmbient,sprayDirect;
varying vec4 parcel;
varying vec4 grain;
varying float wetHeight;
void main(){
  vec2 p=parcel.xy;
  float kind=parcel.z,opacity=parcel.w;
  float seed=grain.x,age=grain.y,t=grain.z,sideLight=grain.w;
  float shade;
  if(kind<.5){
    if(dot(p,p)>1.)discard;
    vec2 cell=p*1.68+vec2(seed,-age*.066);
    vec2 a=texture2D(eddy,cell*.38).rg;
    vec2 b=texture2D(eddy,cell+.142*a).rg;
    vec2 c=texture2D(eddy,cell*3.1+.2*b).rg;
    float r=length(p+.17*(a-.5)+.076*(b-.5));
    float foam=dot(b,vec2(.34,.23))+.23*c.r+.2*a.g;
    float lip=1.-smoothstep(.017,.135,abs(r-.79));
    float wake=1.-smoothstep(.02,.127,abs(r-t));
    // Warm highlights follow the sun around the churned outer lip.
    // The same fine eddies break up the white crest and darker trough.
    float fleck=smoothstep(.38,.84,c.g+.2*(b.x-.5));
    shade=.22+.72*foam+lip*(.14+.22*sideLight+.28*fleck)+.09*wake*fleck;
    opacity*=(1.-smoothstep(.71,.99,r))*smoothstep(.31,.82,foam+.27*lip+.12*wake+.18*(1.-r));
  }else if(kind>4.5 && kind<5.5){
    float r=length(p);
    float rim=1.-smoothstep(.016,.13,abs(r-.79));
    float echo=1.-smoothstep(.02,.18,abs(r-.49));
    opacity*=(.68*rim+.24*echo)*(.86+.14*seed+.11*sideLight);
    shade=.59+.31*sideLight+.22*rim;
  }else if(kind>3.5 && kind<4.5){
    vec2 flow=texture2D(eddy,p*vec2(.17,.57)+vec2(seed-t*.26,seed)).rg;
    float rim=smoothstep(.64,1.,p.x+.26*(flow.x-.5));
    float lace=smoothstep(.21,.64,flow.y+.26*rim);
    opacity*=lace*(.33+.56*rim)*(1.-smoothstep(.64,1.,abs(p.y)));
    shade=.49+.27*sideLight+.4*rim+.29*flow.x;
  }else if(kind>2.5){
    float d=dot(vec2(p.x,2.*p.y-1.),vec2(p.x,2.*p.y-1.));
    opacity*=1.-smoothstep(.02,1.,d);
    shade=.95+.39*seed+.16*sideLight;
  }else{
    vec2 cell=vec2(p.x*.186,p.y*.678)+vec2(seed*2.21,seed*4.55-.187*t);
    vec2 a=texture2D(eddy,cell).rg;
    vec2 b=texture2D(eddy,cell*2.22+.125*a).rg;
    vec2 c=texture2D(eddy,cell*vec2(8.7,4.6)+.214*b).rg;
    float turbulence=dot(a-.5,vec2(.71,.32))+dot(b-.5,vec2(.34,.38))+dot(c-.5,vec2(.36,.24));
    float edge=abs(p.x+.32*(a.g-.5)+.18*(b.r-.5));
    float tip=smoothstep(.69,1.,p.y);
    float mass=.69-.42*tip+.65*turbulence-.18*smoothstep(.89,1.89,t);
    float body=smoothstep(-.19,.26,mass-edge);
    float spray=smoothstep(.27,.77,.56*c.g+.44*b.r)*(1.-smoothstep(.55,1.,edge));
    opacity*=smoothstep(.03,.44,wetHeight)*smoothstep(0.,.12,p.y)*(1.-smoothstep(.82,1.,p.y))*(.84*body+.38*spray);
    shade=clamp(.48+.37*p.y+.17*edge+.21*sideLight+.72*turbulence,.07,1.38);
  }
  vec3 color=sprayAmbient*vec3(.47,.63,.81)+sprayDirect*shade;
  gl_FragColor=vec4(color,opacity);
  #include <colorspace_fragment>
}`;

// A single instanced draw covers every simultaneous water strike, with
// only two vec4s uploaded per hit. No geometry work when there is no spray.
export function waterImpacts(parent,eddy){
  const {geometry,surfaceCount}=splashGeometry(),{center,pulse}=geometry.attributes;
  const uniforms={eddy,spraySun:{value:new T.Vector3(-.83,.52,-.4)},
    sprayAmbient:{value:new T.Color()},sprayDirect:{value:new T.Color()}};
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Impact • water column';mesh.frustumCulled=mesh.visible=false;mesh.renderOrder=8;
  parent.add(mesh);airborne(mesh);
  let count=0,airborneSpray=false;
  return {
    begin(){count=0;airborneSpray=false;mesh.visible=false;geometry.instanceCount=0},
    add(p,age,height,peak,phase,weather){
      if(count>=capacity)return;
      if(!count){
        if(weather.sun)uniforms.spraySun.value.copy(weather.sun);
        uniforms.sprayAmbient.value.copy(weather.ambient);
        uniforms.sprayDirect.value.copy(weather.sunlight).multiplyScalar(.425);
      }
      center.setXYZW(count,p.x,p.y,p.z,height);
      pulse.setXYZW(count,age,peak,phase,.53+(weather.storm||0)*.89);
      // Latest possible return, including the longest random launch delay.
      if(age<5.7 && age<peak*(2.554/1.02+.119))airborneSpray=true;
      count++;
    },
    end(){
      if(!count)return;
      mesh.visible=true;geometry.instanceCount=count;
      geometry.setDrawRange(0,airborneSpray?geometry.index.count:surfaceCount);
      for(const a of [center,pulse]){
        a.clearUpdateRanges();a.addUpdateRange(0,count*4);a.needsUpdate=true;
      }
    }
  };
}
