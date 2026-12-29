// NOVA's animated plume lives in the landscape. The pod and flight camera
// see the same volumes from different directions. No frame history is
// required when the replay clock jumps into the middle of a cloud.
import * as T from './three.module.js';
import {airborne} from './airborne.js';
import {NOVA_SPEED,NOVA_REACH,NOVA_LIFE} from './nova.js';

const {cos,sin,exp,max,min,PI}=Math;
const tau=2*PI,capacity=4;
const fade=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
function dynamic(g,name,size,instances=false){
  const Attribute=instances?T.InstancedBufferAttribute:T.BufferAttribute;
  const attr=new Attribute(new Float32Array(size*4),4).setUsage(T.DynamicDrawUsage);
  g.setAttribute(name,attr);
  return attr;
}
function upload(attr,count){
  attr.clearUpdateRanges();attr.addUpdateRange(0,4*count);attr.needsUpdate=true;
}
function batch(parent,name,geometry,shader,order){
  const material=new T.ShaderMaterial({...shader,transparent:true,depthWrite:false,toneMapped:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;mesh.renderOrder=order;mesh.visible=false;mesh.frustumCulled=false;
  parent.add(mesh);airborne(mesh);
  return mesh;
}

// Rotate the noise field about each billow's horizontal tangent. At the
// crown it spills outwards and folds underneath, while the pillar draws
// fresh eddies straight up through the middle. Use displaced geometry so
// even the profile against the sky has relief and the rocks occlude it.
const cloudVertex=`
uniform highp sampler3D volume;
attribute vec4 origin,shape,flow,body;
varying vec3 cell,normalWorld,eye;
varying vec4 state;
void main(){
  vec2 outward=vec2(cos(flow.x),sin(flow.x));
  vec2 turn=vec2(cos(flow.y),sin(flow.y));
  vec2 local=vec2(dot(position.xz,outward),position.y);
  vec2 roll=mat2(turn.x,turn.y,-turn.y,turn.x)*local;
  vec3 q=vec3(roll,dot(position.xz,vec2(-outward.y,outward.x)));
  cell=q*.395+vec3(flow.z,flow.z*.59-flow.w,flow.z*.38);
  vec4 curls=textureLod(volume,cell,0.);
  float bulk=1.+.48*(curls.r-.5)+.26*(curls.b-.33)+.18*(curls.g-.5);
  vec3 stretch=vec3(1.,shape.x,1.);
  vec3 point=origin.xyz+position*origin.w*stretch*bulk;
  normalWorld=position/stretch;
  eye=cameraPosition-point;
  float nearFade=smoothstep(.94,1.47,length((cameraPosition-origin.xyz)/stretch)/origin.w);
  // Render the layers inside out. Fade the back of each shell where it
  // passes behind its core. Two overlapping curls can trade places without
  // a one-frame pop from swapping the order of entire transparent meshes.
  if(body.w>0.){
    vec3 core=(body.xyz-point)/body.w;
    vec3 sight=normalize(eye);
    float along=dot(core,sight);
    float offset=length(core-sight*along);
    nearFade*=1.-smoothstep(-.55,.17,along)*(1.-smoothstep(.59,1.,offset));
  }
  state=vec4(shape.yz,shape.w*nearFade,origin.w);
  gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}`;

const cloudFragment=`
uniform highp sampler3D volume;
uniform vec3 sun,sunlight,ambient,haze;
uniform float fog;
varying vec3 cell,normalWorld,eye;
varying vec4 state;
void main(){
  vec3 n=normalize(normalWorld);
  float face=dot(n,normalize(eye));
  if(face<.01||state.z<.002)discard;
  vec4 low=texture(volume,cell);
  vec3 curled=cell*2.57+low.gbr*.19;
  vec4 mid=texture(volume,curled);
  vec4 fine=texture(volume,3.24*curled+mid.agr*.26);
  float lumps=dot(low-vec4(.5,.5,.34,.34),vec4(.71,.21,.44,.19))
             +dot(mid-vec4(.5,.5,.34,.34),vec4(.32,.34,.28,.2))
             +dot(fine.rgb-vec3(.5,.5,.34),vec3(.14,.14,.14));
  float density=smoothstep(.04,.79,face+.69*lumps)*state.z;
  float distanceToEye=length(eye);
  density*=smoothstep(65.,145.+.15*state.w,distanceToEye);
  if(density<.003)discard;

  // Daylight on the rim, warm reflected light in the folds and a hot
  // interior that breaks through the cooling ash at different rates.
  float light=clamp(.42+.39*dot(n,sun)+.22*n.y+.96*lumps,0.,1.);
  float ash=clamp(state.y,0.,1.);
  float heat=state.x;
  vec3 shadow=ambient*mix(vec3(.041,.047,.068),vec3(.23,.184,.164),ash);
  vec3 lit=(.35*ambient+.46*sunlight)*mix(vec3(.37,.314,.293),vec3(1.,.91,.74),ash);
  float mist=clamp(-state.y,0.,1.);
  shadow=mix(shadow,.49*ambient,mist);
  lit=mix(lit,.87*ambient+.51*sunlight,mist);
  vec3 smoke=mix(shadow,lit,light*light);
  float fire=heat*(1.+.93*lumps-.21*n.y+.14*(mid.a-fine.r));
  vec3 color=mix(smoke,vec3(.71,.073,.008),smoothstep(.09,.42,fire));
  color=mix(color,vec3(2.2,.49,.033),smoothstep(.32,.72,fire));
  color=mix(color,vec3(3.1,1.42,.31),smoothstep(.66,1.09,fire));
  color=mix(color,vec3(4.2,3.6,1.95),smoothstep(.98,1.79,fire));
  float fogDepth=distanceToEye*fog;
  gl_FragColor=vec4(mix(haze,color,exp(-fogDepth*fogDepth)),density);
  #include <colorspace_fragment>
}`;

function billows(parent,uniforms){
  const count=capacity*160;
  const sphere=new T.SphereGeometry(1,18,12),g=new T.InstancedBufferGeometry();
  g.index=sphere.index;
  g.setAttribute('position',sphere.attributes.position);
  const origin=dynamic(g,'origin',count,true),shape=dynamic(g,'shape',count,true),flow=dynamic(g,'flow',count,true);
  const body=dynamic(g,'body',count,true);
  const mesh=batch(parent,'NOVA • fire and ash',g,{
    uniforms,vertexShader:cloudVertex,fragmentShader:cloudFragment
  },7);
  let n=0;
  return {
    clear(){n=g.instanceCount=0;mesh.visible=false},
    add(x,y,z,size,scale,heat,ash,alpha,angle,roll,seed,rise,cx=0,cy=0,cz=0,radius=0){
      if(alpha<.003||n===count)return;
      origin.setXYZW(n,x,y,z,size);
      shape.setXYZW(n,scale,heat,ash,alpha);
      flow.setXYZW(n,angle,roll,seed,rise);
      body.setXYZW(n,cx,cy,cz,radius);
      n++;
    },
    end(){
      if(!n)return;
      mesh.visible=true;g.instanceCount=n;
      for(const a of [origin,shape,flow,body])upload(a,n);
    }
  };
}

// The visible rim of the spherical front depends on the observing camera.
// Evaluate it in the shader for both the main lens and the targeting pod.
// A second strip hugs the relief, even where the wave crosses a shoreline.
function fronts(parent,uniforms){
  const segments=256,rows=3,bands=capacity*3,vertices=(segments+1)*rows;
  const g=new T.BufferGeometry(),indices=[];
  const pos=new T.BufferAttribute(new Float32Array(bands*vertices*3),3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',pos);
  const crest=dynamic(g,'crest',bands*vertices);
  for(let i=0;i<bands;i++)for(let j=0;j<segments;j++)for(let k=0;k<rows-1;k++){
    const a=i*vertices+j*rows+k,b=a+rows;
    indices.push(a,b,b+1,a,b+1,a+1);
  }
  g.setIndex(indices);
  const mesh=batch(parent,'NOVA • pressure front',g,{
    uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 crest;
      varying vec4 band;
      void main(){
        vec3 p=position;
        float strength=crest.z;
        if(crest.w<0.){
          float r=-crest.w;
          vec3 aim=cameraPosition-p;
          float d=length(aim);
          if(d<=r){gl_Position=vec4(2.,2.,2.,1.);return;}
          aim/=d;
          vec3 side=cross(aim,vec3(0.,1.,0.));
          if(length(side)<.005)side=cross(aim,vec3(1.,0.,0.));
          side=normalize(side);
          vec3 axis=side*cos(crest.y)+cross(aim,side)*sin(crest.y);
          float edge=sqrt(max(0.,1.-r*r/(d*d)));
          p+=aim*(r*r/d)+axis*edge*(r-crest.x*min(.31*r,34.+.054*r));
          strength*=smoothstep(.08,.41,edge);
        }
        band=vec4(crest.xy,strength,crest.w);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D eddy;
      uniform vec3 ambient,sunlight;
      varying vec4 band;
      void main(){
        float u=band.x;
        vec2 q=vec2(band.y*3.81972,u*.194);
        float grain=texture2D(eddy,q).r+.54*texture2D(eddy,3.13*q).g;
        bool air=band.w<0.;
        float h=u+(air?.035:.159)*(grain-.77);
        float lip=exp(-abs(h-.135)*32.)+exp(-abs(h-.27)*41.)*.26;
        float mist=exp(-abs(h-.39)*4.8)*smoothstep(.17,1.32,grain);
        float strength=band.z*smoothstep(.0,.08,u)*(1.-smoothstep(.74,1.,u));
        vec3 tint=band.w==0.?vec3(.86,.64,.48):vec3(.83,.95,1.);
        vec3 light=.69*ambient+.45*sunlight+.33;
        gl_FragColor=vec4(tint*light,strength*(lip*.87+mist*1.22));
        #include <colorspace_fragment>
      }`
  },5);
  let n=0;
  function band(x,y,z,r,width,alpha,kind,ground){
    if(alpha<.002||r<1)return;
    for(let i=0;i<=segments;i++){
      const a=tau*i/segments,dx=cos(a),dz=sin(a);
      for(let j=0;j<rows;j++){
        const index=n*vertices+i*rows+j,u=j===1?.32:j*.5;
        if(kind<0)pos.setXYZ(index,x,y,z);
        else{
          const radius=r-u*width;
          const X=x+dx*radius,Z=z+dz*radius;
          if(kind===2)pos.setXYZ(index,X,y+width*(.13*sin(3*a)+.07*sin(11*a)+.18*u),Z);
          else{
            const h=ground?.(X,Z)??y;
            const lift=j===1?min(124,.235*width)*(.78+.16*sin(19*a)+.12*sin(37*a)):0;
            pos.setXYZ(index,X,max(0,h)+6+lift,Z);
            crest.setXYZW(index,u,a,alpha,h<=0?1:0);
            continue;
          }
        }
        crest.setXYZW(index,u,a,alpha,kind);
      }
    }
    n++;
  }
  return {
    clear(){n=0;mesh.visible=false},
    add(p,t,x,y,z,radius,ground){
      const r=NOVA_SPEED*t;
      if(r<NOVA_REACH){
        const front=1-fade(.82*NOVA_REACH,NOVA_REACH,r);
        band(p.x,p.y,p.z,r,0,.43*front,-r);
        band(p.x,p.y,p.z,r,min(.6*r,120+.072*r),.99*front,0,ground);
      }
      // A thin, cool collar spreads out under the crown as it overturns.
      const veil=fade(3,7,t)*(1-fade(12,21,t));
      band(x,y,z,radius*(.57+.032*t),radius*.31,.52*veil,2);
    },
    end(){
      if(!n)return;
      mesh.visible=true;g.setDrawRange(0,n*segments*(rows-1)*6);
      upload(crest,n*vertices);
      pos.clearUpdateRanges();pos.addUpdateRange(0,n*vertices*3);pos.needsUpdate=true;
    }
  };
}

export function novaEffects(parent,volume,eddy,glow){
  const uniforms={volume:{value:volume},eddy,sun:{value:new T.Vector3(-.8,.55,-.24)},
    sunlight:{value:new T.Color()},ambient:{value:new T.Color()},
    haze:{value:new T.Color(0xc1e2ff)},fog:{value:0}};
  const cloud=billows(parent,uniforms),waves=fronts(parent,uniforms);
  const tip=new T.Vector3(),tail=new T.Vector3();
  let seed=3187713;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const knots=Array.from({length:160},()=>({u:random(),v:random(),w:random(),noise:random()*11}));
  function plume({pos:p,sea},t,ground){
    const phase=sin(p.x*.081+p.z*.036)*PI;
    const h=45+650*(1-exp(-t/1.4))+3900*(1-exp(-t/10))+17*t;
    const r=65+865*(1-exp(-t/.9))+1280*(1-exp(-t/7))+13*t;
    const x=p.x-14*t,y=p.y+h,z=p.z-5*t;
    const age=1-fade(26,NOVA_LIFE,t);
    const flatten=fade(.7,5.8,t);
    const heat=(1.45*exp(-4*t*t)+.87)*(1-fade(1,13,t));
    const roll=.45*t+.9*(1-exp(-t));
    waves.add(p,t,p.x-8*t,p.y+.61*h,p.z-3*t,r,ground);

    // Each side of the column narrows at mid-height then fans into the
    // cap. Staggered eddies move through both ends of the column.
    const column=fade(.45,2.3,t)*(1-fade(23,38,t));
    if(column>0)for(let i=0;i<38;i++){
      const {u,v,w,noise}=knots[64+i];
      const core=i<15;
      const q=core?i/15:(u+t*(.056+.019*w))%1;
      const a=phase+i*2.39996+.48*sin(.61*t+noise);
      const size=r*(.142+.53*(q-.41)**2+.053*w);
      const reach=size*(core?.24:.75+.5*v);
      const alpha=column*(core?1:.78*fade(0,.1,q)*(1-fade(.81,1,q)));
      cloud.add(p.x-14*t*q*q+reach*cos(a),p.y+h*q,p.z-5*t*q*q+reach*sin(a),
        size*(core?1:.69),core?1.49:1.86,heat*(.29+q*.47+.23*v),.21+.13*w,
        alpha,a,.15*sin(roll+noise),noise,t*.104,p.x-14*t*q*q,p.y+h*q,p.z-5*t*q*q,core?0:size);
    }

    // A slower, dense skirt chases the much faster pressure front.
    // Foot each billow individually on the height field across the bay.
    const edge=2650*(1-exp(-t*.37));
    const skirt=fade(.06,.55,t)*(1-fade(10,29,t));
    if(skirt>0)for(let i=0;i<55;i++){
      const {u,v,w,noise}=knots[102+i],jet=i>=39;
      const a=phase+i*2.39996;
      const distance=edge*(jet?.27+.48*u:.56+.4*u);
      const X=p.x+distance*cos(a),Z=p.z+distance*sin(a);
      const floor=ground?.(X,Z)??p.y;
      const wet=sea?1-fade(0,12,floor-p.y):1-fade(-9,4,floor);
      const leap=jet?fade(.1,1.2,t)*(1-fade(1.2,4.26,t)):0;
      const size=jet?(.26+.15*v)*(1-.68*leap)*edge+14:(.16+.071*v)*edge+14;
      const stretch=jet?.42+leap*(1.05+wet*1.7):.53+.35*w;
      const lift=jet?.56*stretch:.34+.24*w;
      cloud.add(X,max(0,floor)+size*lift,Z,size,stretch,
        heat*(jet?.23:.17)*(1-.62*wet),.56-1.56*wet,skirt*(jet?.49+.32*leap:.74),
        a,roll*.54+w,noise,t*.044,p.x,p.y,p.z,.48*edge);
    }

    // The central fireball swells into a broad dome. Smaller curls start
    // just inside the rim and peel off as the shoulders roll over.
    cloud.add(x,y,z,r*.84,1.08-.45*flatten,heat*1.21,.66,age,phase,0,2,t*.031);
    for(let j=0;j<64;j++){
      const i=j<23?j+12:j<35?j-23:j;
      const {u,v,w,noise}=knots[i];
      const a=phase+i*2.399963+.16*(u-.5);
      const top=i<12,wisp=i>=35;
      const spin=v*tau+roll*(.39+.36*w);
      const ring=.65+.096*sin(spin)+.089*(u-.5);
      const reach=r*(top?.52*Math.sqrt(i===11?.016:u):ring+(wisp?.20:0));
      const size=r*(top?.38+v*.14:wisp?.13+u*.115:.295+u*.134);
      const level=top?.13+.1*flatten+.13*w:.126*cos(spin)+.142*(w-.5)-.078;
      const loft=1.12-.25*flatten;
      const lit=top?.71:1.04-.27*cos(spin);
      const fire=heat*(lit*(.82+.22*v)*(wisp?.61:1)+.065*(1-flatten));
      const alpha=age*(wisp?.66*fade(.41,2.4,t):.98);
      cloud.add(x+reach*cos(a),y+r*level*loft,z+reach*sin(a),
        size,loft,fire,top?.79:.33+.25*cos(spin),alpha,a,spin,noise,t*.018,x,y,z,r*(.78-.15*flatten));
    }

    // Piggyback on the existing additive batch. The bloom and tossed
    // embers are occluded by the terrain just like the heated cloud.
    if(heat>0){
      tip.set(x,y,z);
      glow.add(tip,r*2.81,.26*heat,1,.24,.051);
      tip.y-=r*.35;
      glow.add(tip,r*1.49,.21*heat,1,.31,.056);
      glow.add(p,3*r,.32*heat*exp(-t*.39),1,.25,.049);
    }
    if(t<4.3)for(let i=0;i<76;i++){
      const {u,v,w}=knots[i],a=phase+i*2.39996;
      const q=t/(2.1+2.2*w);
      if(q>=1)continue;
      const d=(1930+1900*u)*(1-exp(-3.3*q)),height=2400*(.29+.94*v);
      const dx=cos(a),dz=sin(a);
      tip.set(p.x+dx*d,p.y+height*q*(1-q),p.z+dz*d);
      const length=28+145*v;
      tail.set(tip.x-dx*length,tip.y-length*(.5-q),tip.z-dz*length);
      glow.add(tip,6+11*w,fade(0,.14,q)*(1-fade(.51,1,q)),1,sea?.89:.36,sea?.92:.067,1,tail);
    }
  }
  const active=[];
  function reset(){active.length=0;cloud.clear();waves.clear()}
  function draw(events,time,cam,ground,weather){
    reset();
    if(!events?.length)return;
    if(weather.sun)uniforms.sun.value.copy(weather.sun);
    if(weather.haze)uniforms.haze.value.copy(weather.haze);
    uniforms.fog.value=weather.fog||0;
    uniforms.sunlight.value.copy(weather.sunlight);
    uniforms.ambient.value.copy(weather.ambient);
    for(let i=events.length-1;i>=0&&active.length<capacity;i--){
      const e=events[i],age=time-e.time;
      if(!(age>=0&&age<NOVA_LIFE))continue;
      active.push(e);
    }
    if(active.length>1)active.sort((a,b)=>cam.position.distanceToSquared(b.pos)-cam.position.distanceToSquared(a.pos));
    for(const e of active)plume(e,time-e.time,ground);
    cloud.end();waves.end();
  }
  return {draw,reset};
}
