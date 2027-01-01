import * as T from './three.module.js';
import {clamp} from './flight.js';
import {mainAxle,axleRise,wheelBias} from './wheel-contact.js';
import {uploadStations,washGeometry} from './wash-geometry.js';

export {condensation} from './condensation.js';

const spacing=.78,lifetime=1.22,sparkSpacing=.54;
const capacity=Math.ceil(lifetime*135/spacing)+Math.ceil(.4*135/sparkSpacing)+4;

const vertexShader=`
  uniform float clock,wind;
  uniform vec3 light,sun;
  attribute vec4 origin,motion,load,contact;
  varying vec4 parcel;
  varying vec3 tint;
  varying float mist;
  void main(){
    float t=max(0.,clock-origin.w),side=sign(position.z);
    float detail=step(1.5,abs(position.z));
    // Old stations remain in the ring until the next pass over them.
    if(t>1.22){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec3 seed=fract((motion.w+.271*position.z)*vec3(37.19,13.83,61.37));
    vec2 axis=motion.xy,right=vec2(-axis.y,axis.x)*side;
    float speed=motion.z,grass=load.z;
    // Negative surface codes are a single scraping wingtip. Both quads
    // start on that wing, then fan out along separate ballistic paths.
    if(grass<0.){
      float soil=step(1.5,-grass);
      float age=t/(.12+.25*seed.x);
      if(age>1.){gl_Position=vec4(2.,2.,2.,1.);return;}
      float kick=.45+2.6*seed.z;
      vec2 launch=axis*(3.+speed*(6.+21.*seed.y))+right*(.5+4.*seed.x);
      vec3 p=origin.xyz;
      p.xz+=launch*(1.-exp(-4.5*t))/4.5;
      p.y+=.025+max(0.,t*(kick-4.905*t));
      vec4 eye=viewMatrix*vec4(p,1.);
      vec3 velocity=vec3(launch.x,kick-9.81*t,launch.y);
      vec2 projected=(viewMatrix*vec4(velocity,0.)).xy;
      vec2 dir=normalize(projected+vec2(.0001));
      float streak=(.068+length(projected)*.014)*(1.-.7*age);
      vec2 size=mix(vec2(streak,.011+.014*seed.z),vec2(.052,.038)*(1.+seed.z),soil);
      eye.xy+=mat2(dir.x,dir.y,-dir.y,dir.x)*(position.xy*size);
      parcel=vec4(position.xy,0.,load.x*(1.-age*age)*(1.-smoothstep(76.,210.,-eye.z)));
      tint=mix(mix(vec3(3.,1.73,.53),vec3(1.6,.19,.029),age),
        light*vec3(.18,.117,.059),soil);
      mist=0.;
      gl_Position=projectionMatrix*eye;
      return;
    }
    float dry=load.x;
    if(load.w!=0.)dry=max(dry,speed*(side==load.w?.81:.06));
    float wet=load.y/max(.001,load.y+dry);
    float alpha=min(1.,dry+load.y)*(1.-max(0.,-side*contact.x));
    vec3 colour=mix(vec3(.53,.56,.61),vec3(.42,.285,.121),grass);
    colour=mix(colour,vec3(.74,.84,.94),wet*(1.-.38*grass));
    float size,angle=0.,aspect=1.,rise=.13;
    vec3 p=origin.xyz;
    p.xz+=right*1.177;
    p.y+=side*contact.y;
    // Integrate a decaying launch velocity, then let crosswind carry
    // the suspended mist. The contact heading stays fixed through turns.
    float drag=mix(4.8,1.9,detail),coast=(1.-exp(-drag*t))/drag;
    float outward=(1.5+3.2*seed.y+wet*(1.9+6.8*seed.x))*(.4+.6*speed);
    p.xz+=(right*outward+(axis+right*side*contact.z)*speed*(1.2+7.5*seed.x))*coast;
    p.xz-=vec2(1.,.29)*wind*(t-coast)*mix(1.,.25,detail);
    if(detail<.5){
      float age=t/(.86+.35*seed.y-.24*wet);
      float expand=1.-exp(-6.4*t);
      size=(.22+(.46+.44*seed.x)*expand+.94*t)*(.72+.28*speed);
      p.y+=.11+(.28+.71*speed)*(.52+.74*seed.z)*expand+.51*t;
      p.y-=wet*(.31*expand+.57*t*t);
      // Water collects in shallow patches. Skipping a dry seam should
      // interrupt the sheet without breaking the two wheel paths.
      float pool=.73+.17*sin(origin.x*.93+origin.z*1.43+side)
                    +.1*cos(origin.x*.38-origin.z*.56);
      alpha*=mix(.42+.21*seed.x,pool*(.12+.18*seed.y),wet)*(1.-smoothstep(.04,1.,age));
      aspect=.58+.17*seed.y;
      angle=.42*(seed.z-.5)+t*(seed.y-.5);
    }else{
      // Water drops fall back into the film. Grass and gravel skip once
      // at a fraction of the release speed before losing their energy.
      float kick=(1.1+3.35*seed.x)*(.54+.46*speed);
      float flight=kick/4.905,bounce=clamp(t-flight,0.,flight*.28);
      float height=max(0.,t*(kick-4.905*t));
      p.y+=.04+height+(1.-wet)*bounce*(.28*kick-4.905*bounce);
      alpha*=1.-smoothstep(.66,1.28-.28*wet,t/flight);
      size=(.024+.062*seed.z)*(.77+.46*grass);
      size*=1.-.45*wet;
      aspect=.23+.39*seed.y;
      angle=6.28*seed.y+t*(7.+18.*seed.z);
      rise=(kick-9.81*t)/max(8.,speed*45.);
      colour=mix(colour*.32,vec3(.95,1.,1.),wet);
    }
    vec4 eye=viewMatrix*vec4(p,1.);
    alpha*=smoothstep(.32,1.4,-eye.z/size)*(1.-smoothstep(165.,390.,-eye.z));
    if(alpha<.002){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec2 dir=vec2(cos(angle),sin(angle)),radii=vec2(1.,aspect);
    if(wet>0.){
      // Thin jets align with the slipstream. Project the launch direction
      // into the camera so they foreshorten from behind and streak in profile.
      vec2 fan=right*(.08+.31*seed.x)-axis;
      vec2 span=(viewMatrix*vec4(fan.x,rise,fan.y,0.)).xy;
      if(dot(span,dir)<0.)span=-span;
      dir=normalize(mix(dir,normalize(span+.001*dir),wet));
      float lengthAlong=.9+length(span)*(2.1+.78*seed.y+1.8*detail);
      radii=mix(radii,vec2(lengthAlong,(.44+seed.z*.38)*(1.-.53*detail)),wet);
    }
    vec2 uv=mat2(dir.x,dir.y,-dir.y,dir.x)*(position.xy*radii);
    eye.xy+=uv*size;
    parcel=vec4(position.xy,seed.x*6.28+t*(1.+seed.z*2.),alpha);
    mist=wet*(1.-detail);
    float toward=max(0.,dot(normalize(p-cameraPosition),sun));
    float glint=toward*toward*toward;
    tint=colour*light*(.76+.38*seed.y+glint*glint*(.12+.29*wet));
    gl_Position=projectionMatrix*eye;
  }`;

const fragmentShader=`
  varying vec4 parcel;
  varying vec3 tint;
  varying float mist;
  void main(){
    vec2 p=parcel.xy;
    float r=dot(p,p),pixel=fwidth(p.y),footprint=max(pixel,fwidth(p.x));
    if(r>1.)discard;
    float curls=0.;
    if(footprint<.34)curls=sin(8.*p.x+parcel.z)*cos(7.*p.y-parcel.z)*(1.-smoothstep(.11,.34,footprint));
    float alpha=(1.-smoothstep(.02,1.,r+.15*curls))*parcel.w;
    if(mist>.01&&pixel<.064){
      float film=18.*p.y+parcel.z+curls;
      float threads=sin(film+2.*p.x)*cos(film*1.68-p.x);
      alpha*=1.+mist*.32*threads*(1.-smoothstep(.018,.064,pixel));
    }
    alpha*=1.+mist*.38*curls;
    gl_FragColor=vec4(tint*(.94+.13*p.y+.09*curls),alpha);
    #include <colorspace_fragment>
  }`;

// The two main wheels share one sample along the axle path. The GPU ages
// the clouds and individual drops in place, including after liftoff.
export function tireWake(scene){
  const geo=washGeometry(capacity,['origin','motion','load','contact'],3);
  const {origin,motion,load,contact}=geo.attributes,fields=[origin,motion,load,contact];
  const uniforms={clock:{value:0},wind:{value:0},sun:{value:new T.Vector3()},light:{value:new T.Color()}};
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,vertexShader,fragmentShader});
  const fx=new T.Mesh(geo,mat);
  fx.name='Wheel spray, dust and rubber';
  fx.visible=fx.frustumCulled=false;scene.add(fx);
  const axis=new T.Vector3(),axle=new T.Vector3(),prev=new T.Vector3(),sun=new T.Color();
  const tip=new T.Vector3(),lastTip=new T.Vector3();
  let sparkSide=0,sparkCarry=0;
  let owner,last=-1,write=0,until=0,carry=0,linked=false,mode=0;
  function clear(){
    write=until=carry=geo.instanceCount=0;
    sparkSide=sparkCarry=0;
    linked=fx.visible=false;
  }
  return (f,dt,w,h,show,effects)=>{
    const dirt=effects?.dirt!==false,spray=effects?.spray!==false;
    const next=(dirt?1:0)+(spray?2:0),t=f.time,elapsed=t-last;
    if(!show||!next||f.crashed){clear();owner=null;return}
    const reset=owner!==f||next!==mode||elapsed<0||elapsed>.35;
    if(reset)clear();
    owner=f;last=t;mode=next;
    geo.setDrawRange(0,effects?.particles?36:12);
    if(!reset&&elapsed===0)return;
    const start=write;
    const speed=f.grounded&&!f.rebound&&(f.leftLoaded!==false||f.rightLoaded!==false)?clamp((f.speed-4)/43):0;
    const rain=clamp(w.rain??w.storm??0),grass=f.surface==='grass';
    const slip=clamp(f.skid||0);
    const skid=clamp((f.touch||0)*1.52+(f.brake||0)**2*.39+(f.arrest?.21:0)+slip*.92);
    const dry=dirt?Math.max(speed,slip*clamp((f.speed-4)/22))*
      (grass?(.63+.37*skid)*(1-.71*rain):skid*(1-rain)):0;
    const wet=spray?speed*rain:0;
    const flat=dirt&&f.gearFailure==='tire'?f.gearSide||0:0;
    const rolling=speed>0&&(dry+wet>.01||flat);
    const scrape=dirt&&f.grounded&&!f.rebound&&f.scrapeSide&&f.speed>3&&f.scrape>.035?clamp(f.scrape):0;
    if(rolling||scrape){
      if(f.forward)axis.set(f.forward.x,0,f.forward.z).normalize();
      else axis.set(Math.sin(f.heading||0),0,-Math.cos(f.heading||0));
      mainAxle(f,axis,axle);
    }
    if(rolling){
      const bias=wheelBias(f),rise=axleRise(f),slide=Math.sin(f.slip||0);
      let length=axle.distanceTo(prev);
      if(!linked||length>elapsed*f.speed*1.6+2){
        prev.copy(axle);length=carry=0;linked=false;
      }
      for(let d=linked?spacing-carry:0;d<=length;d+=spacing){
        const u=length?d/length:1;
        const x=prev.x+(axle.x-prev.x)*u,z=prev.z+(axle.z-prev.z)*u;
        origin.setXYZW(write,x,prev.y+(axle.y-prev.y)*u,z,t-elapsed*(1-u));
        motion.setXYZW(write,axis.x,axis.z,speed,.5+.5*Math.sin(x*.923+z*1.729));
        load.setXYZW(write,dry,wet,+grass,flat);
        contact.setXYZW(write,bias,rise,slide,0);
        write=(write+1)%capacity;
        geo.instanceCount=Math.min(capacity,geo.instanceCount+1);
        until=t+lifetime;
      }
      carry=(carry+length)%spacing;prev.copy(axle);linked=true;
    }else linked=false;
    if(scrape){
      const side=f.scrapeSide;
      tip.copy(f.pos).addScaledVector(axis,-2.04);
      if(f.right)tip.addScaledVector(f.right,side*4.83);
      else{tip.x-=side*4.83*axis.z;tip.z+=side*4.83*axis.x}
      const patch=f.contactPatch;
      tip.y=patch&&patch.type===f.surface?(side>0?patch.right:patch.left):
        grass&&f.ground?f.ground(tip.x,tip.z):axle.y;
      let length=tip.distanceTo(lastTip);
      if(side!==sparkSide||length>elapsed*f.speed*1.7+2){
        lastTip.copy(tip);length=sparkCarry=sparkSide=0;
      }
      for(let d=sparkSide?sparkSpacing-sparkCarry:0;d<=length;d+=sparkSpacing){
        const u=length?d/length:1;
        const x=lastTip.x+(tip.x-lastTip.x)*u,z=lastTip.z+(tip.z-lastTip.z)*u;
        origin.setXYZW(write,x,lastTip.y+(tip.y-lastTip.y)*u,z,t-elapsed*(1-u));
        motion.setXYZW(write,axis.x,axis.z,clamp(f.speed/60),Math.sin(x*1.33+z*2.769));
        load.setXYZW(write,.35+.65*scrape,0,grass?-2:-1,side);
        contact.setXYZW(write,0,0,0,0);
        write=(write+1)%capacity;
        geo.instanceCount=Math.min(capacity,geo.instanceCount+1);
        until=Math.max(until,t+.4);
      }
      sparkCarry=(sparkCarry+length)%sparkSpacing;lastTip.copy(tip);sparkSide=side;
    }else sparkSide=0;
    if(t>=until){clear();return}
    uploadStations(geo,fields,start,write);
    fx.visible=true;
    uniforms.clock.value=t;uniforms.wind.value=1.8+3.4*rain;
    if(w.sun)uniforms.sun.value.copy(w.sun);
    if(w.ambient&&w.sunlight)
      uniforms.light.value.copy(w.ambient).multiplyScalar(.91).add(sun.copy(w.sunlight).multiplyScalar(.39));
  };
}
