// Pressure wash left by a low pass. Fixed-distance samples stay in the
// world while the jet turns away. Each pair draws both a foam patch and
// the droplets it threw up, using the weather volume for turbulent breakup.
import * as T from './three.module.js';
import {ground,riverWater} from './terrain.js';
import {onDeck} from './airfields.js';
import {washGeometry,uploadStations} from './wash-geometry.js';

const spacing=3.4,lifetime=2.45,capacity=Math.ceil(790*lifetime/spacing)+2;
const ease=x=>(x<=0?0:x>=1?1:x*x*(3-2*x));
export function washPower(speed,height){
  if(!(height>0))return 0;
  const flow=ease((speed-47)/405);
  return (.24+.76*flow)*ease((speed-47)/72)*(1-ease((height-2)/(19+41*flow)));
}

function water(x,z){
  if(onDeck(x,z))return NaN;
  const h=ground(x,z);
  return h<0?0:riverWater(x,z,h)?h:NaN;
}

// Estimate the available water on both sides only once per station.
// Don't push foam around a headland, across the deck or up gravel bars.
function bank(x,z,dx,dz,h){
  for(let r=3;r<=57;r+=6){
    if(!(Math.abs(water(x+dx*r,z+dz*r)-h)<1.55))return Math.max(.4,r-3);
  }
  return 60;
}

const vertexShader=`
  uniform float clock,storm;
  attribute vec4 start,end,flowA,flowB,shore;
  varying vec4 parcel;
  varying vec3 ripple;
  varying float mist;
  void main(){
    mist=abs(position.z);
    // Each pair can outlive its mist and droplets. Skip the turbulence
    // and ballistic work once all four corners of a quad are spent.
    float age=clock-end.w;
    float duration=mist<.5?2.32:(mist<1.5?.78:1.56);
    if(age>=duration){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float air=step(.5,mist);
    // Start each spray burst at its newest endpoint, at zero age.
    float a=mix(position.y,1.,air);
    vec4 sampleAt=mix(start,end,a);
    vec4 current=mix(flowA,flowB,a);
    vec2 limit=mix(shore.xy,shore.zw,a);
    vec2 right=current.xy;
    float t=max(0.,clock-sampleAt.w);
    float power=current.z;
    float delay=1.-exp(-13.*t);
    float pressure=.26+.74*power;
    float fan=pressure*(4.8+11.*delay+26.*(1.-exp(-1.7*t))+6.*t);
    vec3 p=sampleAt.xyz;
    float weight=smoothstep(.0,.019,t)*power;
    if(air<.5){
      float x=position.x*fan;
      p.xz+=right*x;
      // Skim the top of the wave field instead of slicing through
      // the large, coarser wave triangles at a grazing rear angle.
      float crest=1.-smoothstep(.0,.33,abs(abs(position.x)-.68));
      p.y+=(p.y>0. ? .44 : .65+storm*1.08)+crest*.68*power*delay*exp(-2.7*t);
      float edge=x<0.?limit.x:limit.y;
      // A central depressed sheet, two breaking shoulders and a long
      // tail of turbulent foam. Each station rolls out independently.
      weight*=smoothstep(.007,.035,t)*(1.-smoothstep(.06,2.32,t));
      weight*=.35+.65*exp(-2.4*t);
      parcel=vec4(position.x,t,edge-abs(x),weight);
      ripple=vec3(p.xz*.077,clock*.17);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }else{
      float side=sign(position.z);
      float fine=step(1.5,mist);
      float key=fract(current.w*1.71+position.z*.351);
      vec3 seed=fract(vec3(15.923,53.671,23.711)*key);
      float expel=1.-.62*exp(-46.*t)-.38*exp(-9.*t);
      float spread=fan*side*(.27+.27*fine+.31*seed.x)+2.4*side*power*(expel-delay);
      vec2 axis=vec2(right.y,-right.x);
      vec2 wind=-vec2(1.,.29)*(2.2+storm*5.);
      float size=(.45+.55*power)*(.84+expel*(2.8+4.5*seed.z+2.4*fine)+1.5*t);
      float edge=side<0.?limit.x:limit.y;
      vec2 uv=position.xy;
      if(mist>2.5){
        // Short streaks shed by the breaking crest, dragged sideways by
        // the pressure pulse. Each droplet falls back under gravity.
        float kick=(2.3+4.8*seed.y)*sqrt(pressure);
        float coast=(1.-exp(-2.9*t))/2.9;
        float speed=(25.+51.*seed.x)*pressure;
        spread=side*(3.1*pressure+speed*coast);
        p.xz+=right*spread+axis*(seed.z-.5)*9.*coast+wind*(t-coast)*.37;
        p.y+=.38+t*(kick-4.905*t);
        weight*=(1.-smoothstep(.72,1.,t*4.905/kick))*(.44+.52*seed.x);
        size=.049+.106*seed.z;
        vec2 lateral=right*(side*speed*exp(-2.9*t));
        vec2 velocity=(viewMatrix*vec4(lateral.x,kick-9.81*t,lateral.y,0.)).xy;
        vec2 along=velocity/max(.01,length(velocity));
        uv=.44*uv+.047*velocity*dot(uv,along);
      }else{
        float rise=pressure*(.18+expel*(3.6+5.8*seed.y+2.9*fine));
        float roll=power*delay*exp(-3.5*t);
        float phase=t*10.+seed.z*2.;
        spread+=3.1*side*roll*sin(phase);
        p.xz+=right*spread+axis*((seed.z-.5)*4.-3.*roll);
        p.xz+=wind*max(0.,t-.2*(1.-exp(-5.*t)));
        p.y+=rise*exp(-2.05*t)+1.36*roll*(1.-cos(phase));
        weight*=(1.-smoothstep(.055,.78+.78*fine,t))*(.4+.25*seed.y-.27*fine);
        weight*=(.043+.957*exp(-19.*t))*(.47+.53*power);
        vec2 span=(viewMatrix*vec4(right.x*side,.41,right.y*side,0.)).xy;
        uv=(uv+span*dot(uv,span)*.46)*vec2(1.23,.9);
      }
      weight*=smoothstep(.0,size,edge-abs(dot(p.xz-sampleAt.xz,right)));
      vec4 eye=viewMatrix*vec4(p,1.);
      weight*=smoothstep(.5,1.42,-eye.z/size);
      // Collapse spent billboards before rasterization.
      eye.xy+=size*uv*step(.002,weight);
      parcel=vec4(position.xy,t,weight);
      ripple=vec3(key*3.+t*.21,seed.y,seed.z);
      gl_Position=projectionMatrix*eye;
    }
  }
`;

const fragmentShader=`
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform vec3 light;
  varying vec4 parcel;
  varying vec3 ripple;
  varying float mist;
  void main(){
    if(parcel.w<.002)discard;
    float alpha,shade;
    vec3 tint=vec3(1.);
    if(mist<.5){
      float t=parcel.y;
      float skirt=1.-smoothstep(.68,.99,abs(parcel.x));
      float rim=smoothstep(.05,2.,parcel.z);
      float density=parcel.w*skirt*rim;
      if(density<.002)discard;
      vec4 swirl=texture(noise,ripple*.176);
      vec4 a=texture(noise,ripple+swirl.rbg*.14);
      vec4 b=texture(noise,ripple*3.72+a.bga*.21);
      float x=abs(parcel.x+.43*(swirl.b-.5)+.45*(a.r-.5)+.11*(b.g-.5));
      float crest=1.-smoothstep(.012,.164,abs(x-.63));
      float breaker=1.-smoothstep(.0,.082,abs(x-.81));
      float bubbles=.28*a.g+.32*a.a+.28*b.b+.24*b.r;
      float foam=smoothstep(.28,.82,bubbles+.24*crest+.19*breaker-.09*t);
      float wash=smoothstep(.13,.82,.63*swirl.g+.43*swirl.b+.21*a.g);
      alpha=density*(.07+.44*foam+.27*crest+.16*breaker)*(.28+.85*wash);
      // Aerated water shows through the gaps in the whitecaps, then
      // cools towards the underlying sea as the foam settles.
      tint=mix(vec3(.39,.78,.87),vec3(1.),smoothstep(.06,.82,foam+.23*crest-.08*t));
      shade=.48+.68*foam+.15*crest;
    }else if(mist>2.5){
      float r=dot(parcel.xy,parcel.xy);
      alpha=parcel.w*(1.-smoothstep(.12,1.,r));
      shade=1.04+.56*ripple.y-.36*r;
    }else{
      vec2 uv=parcel.xy;
      if(dot(uv,uv)>1.)discard;
      vec4 cloud=texture(noise,ripple+vec3(uv*.46,0.));
      vec4 jets=texture(noise,ripple.yzx+vec3(uv*1.44,.12)+.23*cloud.gbr);
      vec2 offset=uv+.41*(cloud.rg-.5)+.18*(jets.ab-.5);
      float d=dot(offset,offset);
      float flecks=.51*cloud.g+.47*cloud.b+.31*jets.g+.31*jets.a;
      float lobe=smoothstep(.18,.83,flecks-d*.72);
      alpha=parcel.w*lobe*(1.-smoothstep(.47,1.,dot(uv,uv)));
      shade=.49+.34*jets.r+.32*cloud.a+.22*uv.y;
    }
    gl_FragColor=vec4(light*tint*shade,alpha);
    #include <colorspace_fragment>
  }
`;

function patch(){
  const verts=[],index=[];
  for(let i=0;i<=8;i++){
    const x=i*.25-1,j=i*2;
    verts.push(x,0,0,x,1,0);
    if(i)index.push(j-2,j-1,j,j,j-1,j+1);
  }
  return washGeometry(capacity,['start','end','flowA','flowB','shore'],4,verts,index);
}

export function waterWake(scene,noise,compact=false){
  const uniforms={clock:{value:0},storm:{value:0},noise:{value:noise},light:{value:new T.Color()}};
  const geo=patch(),attr=geo.attributes,keyLight=new T.Color();
  const dynamic=[attr.start,attr.end,attr.flowA,attr.flowB,attr.shore];
  const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,
    depthWrite:false,forceSinglePass:true,side:T.DoubleSide});
  const mesh=new T.Mesh(geo,mat);
  mesh.visible=mesh.frustumCulled=false;
  mesh.name='Low pass • spray and foam';mesh.renderOrder=3;
  scene.add(mesh);
  const station={};
  const prev=new T.Vector3();
  let owner,last=-1,written=0,carry=0,linked=false,prevSpeed=0,until=0;

  function sample(x,y,z,dx,dz,speed,t){
    // Compression begins under the nose, ahead of the wing.
    x+=dx*4.8;z+=dz*4.8;
    const h=water(x,z),power=washPower(speed,y-h);
    if(!(power>.003)){linked=false;return}
    const s=station;
    const left=bank(x,z,dz,-dx,h),right=bank(x,z,-dz,dx,h);
    const seed=Math.sin(x*2.39+z*.31)*.5+.5;
    // The shader ages each pair in place. Only newly linked endpoints
    // need writing, even during a sustained high-speed pass.
    if(linked&&t-s.t<lifetime){
      const i=written++%capacity;
      attr.start.setXYZW(i,s.x,s.y,s.z,s.t);
      attr.end.setXYZW(i,x,h,z,t);
      attr.flowA.setXYZW(i,s.rx,s.rz,s.power,s.seed);
      attr.flowB.setXYZW(i,-dz,dx,power,seed);
      attr.shore.setXYZW(i,s.left,s.right,left,right);
      until=t+lifetime;
    }
    s.x=x;s.y=h;s.z=z;s.t=t;
    s.power=power;s.rx=-dz;s.rz=dx;
    s.left=left;s.right=right;s.seed=seed;linked=true;
  }
  function append(f){
    const t=f.time+(f.crashTime||0),dt=t-last;
    const {x,y,z}=f.pos;
    const dx=x-prev.x,dz=z-prev.z,length=Math.hypot(dx,dz);
    // Keep the crash clock running to leave the water settling naturally.
    if(f.crashed||f.grounded||f.speed<47||y>300||last<0||dt>.35||length>dt*830+5){
      carry=0;linked=false;
    }else if(length>.0001){
      for(let d=spacing-carry;d<=length;d+=spacing){
        const u=d/length;
        sample(prev.x+dx*u,prev.y+(y-prev.y)*u,prev.z+dz*u,dx/length,dz/length,
          prevSpeed+(f.speed-prevSpeed)*u,last+dt*u);
      }
      carry=(carry+length)%spacing;
    }
    last=t;prev.copy(f.pos);prevSpeed=f.speed;
  }
  return (f,w,input={},effects)=>{
    if(effects?.spray===false){
      owner=null;mesh.visible=false;geo.instanceCount=0;return;
    }
    const layers=effects?.particles?(compact?3:4):(compact?1:2);
    geo.setDrawRange(0,8*6+layers*12);
    const time=f.time+(f.crashTime||0);
    const reset=owner!==f||time<last||input.seek||time-last>.35;
    if(reset){
      owner=f;written=carry=until=0;linked=false;last=-1;
    }
    const start=written;
    if(reset&&input.replay&&input.trace)input.trace(time-lifetime,time,append);
    if(time!==last)append(f);
    if(time>=until)written=0;
    geo.instanceCount=Math.min(written,capacity);
    mesh.visible=written>0;
    if(!written)return;
    // A seek can reconstruct an entire ring before the next draw.
    if(written-start>=capacity)uploadStations(geo,dynamic,0,capacity);
    else uploadStations(geo,dynamic,start%capacity,written%capacity);
    uniforms.clock.value=time;uniforms.storm.value=w.storm||0;
    uniforms.light.value.copy(w.ambient).multiplyScalar(.91).add(keyLight.copy(w.sunlight).multiplyScalar(.39));
  };
}
