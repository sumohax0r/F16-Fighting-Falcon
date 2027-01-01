import * as T from './three.module.js';
import {clamp,position} from './flight.js';
import {cloudLayers} from './atmosphere.js';

// Engine-exhaust ice crystals can persist at altitude long after the
// brief leading-edge vapor has cleared. Samples are in world space, so
// a climbing turn draws an arc that gradually shears in the wind.
const lifetime=28,spacing=.087,count=336;
const smooth=(a,b,v)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)};
const vertexShader=`
  attribute vec4 parcel;
  uniform float nearPlane;
  uniform vec3 sun,tint,sunlight;
  varying vec3 iceLight;
  varying vec4 s;
  void main(){
    s=parcel;
    vec4 local=modelViewMatrix*vec4(position,1.);
    s.w*=smoothstep(nearPlane+1.,nearPlane+65.,-local.z);
    // Ice scatters more light toward the eye when viewed against the sun.
    vec3 ray=position-cameraPosition;
    float glow=max(0.,dot(ray,sun))*inversesqrt(max(1.,dot(ray,ray)));
    glow*=glow;
    iceLight=tint+sunlight*(.46+.27*glow*glow);
    gl_Position=projectionMatrix*local;
  }
`;
const fragmentShader=`
  precision highp sampler3D;
  uniform sampler3D drift;
  varying vec3 iceLight;
  varying vec4 s;
  void main(){
    float u=s.x,age=s.z;
    // Cut obliquely through the weather volume. Successive kilometres
    // of a straight run encounter different pockets of humid air.
    vec3 st=s.y*vec3(.00083,-.000264,.000182)+vec3(0.,age*.43,u*.164);
    vec4 a=texture(drift,st);
    vec4 b=texture(drift,st*vec3(3.13,1.54,2.24)+a.rgb*.093);
    float slip=(a.r-.5)*.67+(b.g-.5)*.43;
    float x=u+slip*(.24+age);
    float core=abs(x);
    float veil=1.-smoothstep(.03,.94,core);
    // A single narrow exhaust plume rolls out into the paired wing
    // vortices before the two cores spread back into diffuse cirrus.
    float roll=smoothstep(.024,.113,age)*(1.-smoothstep(.21,.54,age));
    float curl=a.a-.5;
    float radius=.245+.28*(a.b-.5)+.19*(b.r-.5)+.11*curl;
    float tube=abs(core-radius);
    float strands=1.-smoothstep(.017,.26,tube);
    float lace=.84*(a.g-.5)+.78*(b.a-.5)+.47*(b.b-.5);
    float density=clamp(.71+lace*(.58+age*1.24),0.,1.);
    // Resolve the frozen exhaust spine, the two tight vortex centres
    // and a peeling outer sheet. Fade narrow features below a pixel.
    float detail=1.-smoothstep(.045,.21,fwidth(x));
    float spine=(1.-smoothstep(.018,.155,core))*(1.-smoothstep(.012,.091,age));
    float thread=(1.-smoothstep(.009,.071,tube))*roll;
    // Vary the separation of the outer filaments with the cellular
    // weather field, using the same two volume samples as the cores.
    float sheet=1.-smoothstep(.015,.105,abs(core-radius-.18-.21*(b.b-.5)+.28*curl));
    sheet*=smoothstep(.07,.24,age)*(1.-smoothstep(.36,.82,age));
    float profile=mix(veil*veil,.31*veil*veil+.69*strands,roll);
    profile+=detail*(.21*spine+.22*thread+.18*sheet);
    // Sublimation opens gaps first in dry pockets along the margins,
    // leaving drifting fragments as the older wake disperses.
    float dry=smoothstep(.09,.39,.5-b.g+.34*(.5-a.r)+.22*core);
    float erosion=dry*smoothstep(.16,.73,age);
    float alpha=min(1.,profile)*s.w*density*(1.-erosion);
    alpha*=1.-smoothstep(.76,1.,abs(u));
    if(alpha<.003)discard;
    gl_FragColor=vec4(iceLight*(.89+.19*b.r+.15*strands*roll+.11*detail*(spine+thread)),alpha);
    #include <colorspace_fragment>
  }`;
export function iceWake(scene,noise){
  const geo=new T.BufferGeometry(),idx=[];
  const p=new Float32Array(count*6),st=new Float32Array(count*8);
  for(let i=2;i<count*2;i+=2)idx.push(i-2,i-1,i,i,i-1,i+1);
  geo.setIndex(idx);
  geo.setAttribute('position',new T.BufferAttribute(p,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('parcel',new T.BufferAttribute(st,4).setUsage(T.DynamicDrawUsage));
  const tint=new T.Color();
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,
    uniforms:{nearPlane:{value:1},tint:{value:tint},drift:{value:noise},
      sun:{value:null},sunlight:{value:null}},
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide});
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;mesh.name='High altitude ice trail';mesh.visible=false;scene.add(mesh);
  const samples=Array.from({length:count},()=>({v:position(),t:-100,q:0,dist:0,dx:0,dz:0,cos:0,sin:0}));
  const toEye=position(),axis=position(),side=position(),pt=position(),previous=position(),lastEdge=position();
  const eye=position(),head=position(),right=position();
  let builtAt,crashed;
  let owner,last=-1,active=0,first=0,n=0;
  function append(f,w){
    const {x,y,z}=f.pos;
    if(f.time-last<spacing||(y<7910||y>19100)&&f.time>=active)return;
    const moisture=.65+.32*Math.sin(.00076*x+.00036*z)+.24*Math.cos(.00031*x-.00048*z)+.45*w.storm+.23*(w.mist||0);
    const ice=smooth(7910,9880,y)*(1-smooth(15200,19100,y))*clamp(moisture+.17)*f.engine;
    if(ice>0)active=f.time+lifetime;
    if(f.time>=active)return;
    last=f.time;first=(first+count-1)%count;builtAt=undefined;
    const sample=samples[first];
    sample.v.copy(f.pos);
    sample.t=f.time;sample.dist=f.distance;sample.q=ice*(.36+.49*f.throttle);
    // Factor the wind oscillation into a fixed phase per parcel and a
    // shared clock. A full trail otherwise takes 300+ cosines per frame.
    const phase=.0053*sample.dist-.21*sample.t;
    sample.cos=.41*Math.cos(phase);sample.sin=.41*Math.sin(phase);
    // Once detached from the exhaust the particles travel with the
    // surrounding decks. Bake their local wind only on emission.
    const mid=cloudLayers[1],high=cloudLayers[2],blend=smooth(mid.height,high.height,y);
    sample.dx=mid.windX+(high.windX-mid.windX)*blend;
    sample.dz=mid.windZ+(high.windZ-mid.windZ)*blend;
    n=Math.min(count,n+1);
  }
  return (f,w,camera,input)=>{
    if(owner!==f||f.time<last||input.seek||f.time-last>.35&&n){
      owner=f;last=-1;n=first=active=0;builtAt=undefined;
      if(input.replay&&input.trace)input.trace(f.time-lifetime,f.time,append);
    }
    if(!f.crashed)append(f,w);
    const t=f.time+(f.crashTime||0);
    mesh.visible=n>2&&active>t;
    if(!mesh.visible)return;
    material.uniforms.nearPlane.value=camera.near;
    material.uniforms.sun.value=w.sun;
    material.uniforms.sunlight.value=w.sunlight;
    tint.copy(w.ambient).multiplyScalar(.64);
    // A stationary replay still needs fresh lighting and clipping, but
    // its ribbon only changes when the camera moves or the clock advances.
    const sameParcels=t===builtAt&&crashed===f.crashed;
    if(sameParcels&&eye.equals(camera.position)&&head.equals(f.pos)&&right.equals(f.right))return;
    builtAt=t;crashed=f.crashed;eye.copy(camera.position);head.copy(f.pos);right.copy(f.right);
    const cos=Math.cos(.21*t),sin=Math.sin(.21*t);
    let used=0;
    previous.copy(f.pos);
    for(let i=0;i<n;i++){
      const k=(first+i)%count,s=samples[k],age=t-s.t;
      if(age>lifetime)break;
      const fraction=age/lifetime;
      const dz=s.cos*cos-s.sin*sin;
      const wind=age*smooth(.06,2.15,age);
      pt.copy(s.v);pt.x-=wind*(s.dx+dz);pt.z-=wind*(s.dz-1.6*dz);
      pt.y+=age*(.67+.43*dz-1.86/(1.+age*.096));
      toEye.subVectors(camera.position,pt);
      axis.subVectors(pt,previous);
      if(!i&&axis.lengthSq()<.01)axis.subVectors(samples[(k+1)%count].v,pt);
      previous.copy(pt);
      side.crossVectors(toEye,axis);
      if(side.lengthSq()<.01)side.copy(f.right);
      side.normalize();
      if(i&&side.dot(lastEdge)<0)side.negate();
      lastEdge.copy(side);
      const width=(2.6+age*3.53+9.*fraction*fraction)*(1.+dz*.32);
      const index=used*3;
      side.multiplyScalar(width);
      p[index]=pt.x-side.x;p[index+3]=pt.x+side.x;
      p[index+1]=pt.y-side.y;p[index+4]=pt.y+side.y;
      p[index+2]=pt.z-side.z;p[index+5]=pt.z+side.z;
      if(!sameParcels){
        const j=used*4,alpha=s.q*smooth(.069,.243,age)*(1-smooth(.1,1,fraction))*(1.-.35*fraction);
        st[j]=-1;st[j+4]=1;
        st[j+1]=st[j+5]=s.dist;st[j+2]=st[j+6]=fraction;
        st[j+3]=st[j+7]=i===n-1||(!i&&f.crashed)?0:alpha;
      }
      used+=2;
    }
    geo.setDrawRange(0,Math.max(0,used-2)*3);
    upload(geo.attributes.position,used);
    if(!sameParcels)upload(geo.attributes.parcel,used);
  };
}

function upload(attribute,used){
  attribute.clearUpdateRanges();
  if(used<attribute.count)attribute.addUpdateRange(0,used*attribute.itemSize);
  attribute.needsUpdate=true;
}
