// Crash shot. All motion is relative to the point of impact, computed from
// elapsed time and a frozen snapshot. The live flight model is left untouched.
import * as T from './three.module.js';
import {coreFuel} from './payload.js';
import {puffFragment} from './crash-puff.js';
import {patch} from './crash-surface.js';
import {scheduleWater} from './crash-water.js';
import {scheduleStreaks} from './crash-streaks.js';
import {clamp,position,gearY} from './flight.js';
import {carrier,onDeck} from './airfields.js';
import {riverWater} from './terrain.js';
import {crashImpact} from './crash-impact.js';
import {createDebrisFlight} from './crash-debris.js';
import {createSkid} from './crash-skid.js';
import {sampleDitch} from './crash-ditch.js';
import {contactTrack} from './crash-track.js';
const {sin,cos,abs,min,max,exp,sqrt,PI,floor}=Math;
const tau=2*PI,up=position(0,1,0);
// Support stations in the jet's local frame. The fourth column identifies
// breakaway parts, so a missing wingtip cannot hold up a rolling wreck.
const supports=[
  [0,-.275,-8.35],[0,-1.114,-3.506],[0,-1.123,-3.076],[0,-.721,5.05],
  [-.758,-1.394,2.89],[.758,-1.394,2.89],[-2.92,-.315,6.05],[2.92,-.315,6.05],
  [-4.8,-.032,1.45,3],[4.8,-.032,1.45,2],[-2.16,-1.033,.06,0],[2.16,-1.033,.06,1],
  [0,3.313,5.8,4],[0,1.15,-3.89]
];
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const drag=(t,k)=>(1-exp(-k*t))/k;
function random(seed) {
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

// Seamless octave noise for the rolling soot, the expanding water mist and
// the wet wake. The second channel carries finer detail at the turbulent edges.
function turbulence(){
  const n=192, pixels=new Uint8Array(n*n*4),rand=random(78219);
  const cell=new Uint16Array(n),next=new Uint16Array(n),weight=new Float64Array(n);
  for(let ch=0;ch<2;ch++){
    const field=new Float32Array(n*n);
    for(let j=0;j<6;j++){
      const size=(ch===0?4:6)<<j,amplitude=.59**j;
      const grid=new Float32Array(size*size);
      for(let i=0;i<grid.length;i++)grid[i]=rand();
      for(let i=0;i<n;i++){
        const x=i/n*size;
        cell[i]=floor(x);next[i]=(cell[i]+1)%size;
        weight[i]=smooth(x-cell[i]);
      }
      for(let y=0;y<n;y++){
        const b=cell[y]*size,d=next[y]*size,ty=weight[y];
        for(let x=0;x<n;x++){
          const a=cell[x],c=next[x],tx=weight[x];
          const f0=(1-tx)*grid[a+b]+tx*grid[c+b];
          const f1=(1-tx)*grid[a+d]+tx*grid[c+d];
          field[y*n+x]+=((1-ty)*f0+ty*f1-.5)*amplitude;
        }
      }
    }
    for(let i=0;i<n*n;i++)pixels[i*4+ch]=255*clamp(.5+.68*field[i]);
  }
  // Store the local billow slope in BA. Mip filtering then softens both
  // density and relief together without a third dependent texture fetch.
  function height(x,y){
    const i=4*((x+n)%n+n*((y+n)%n));
    return .64*pixels[i]+.36*pixels[i+1];
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x);
    pixels[i+2]=clamp(128+1.75*(height(x+3,y)-height(x-3,y)),0,255);
    pixels[i+3]=clamp(128+1.75*(height(x,y+3)-height(x,y-3)),0,255);
  }
  const tex=new T.DataTexture(pixels,n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}

// Each batch renders all particles of one family in a single draw call.
function sheet(parent,name,count,vertexShader,fragmentShader,uniforms,order,add=false){
  const g=new T.InstancedBufferGeometry();
  if(vertexShader===puffVertex){
    // Clip the empty corners before rasterizing large overlapping clouds.
    // The octagon encloses the entire unit circle, including the soft rim.
    const k=Math.SQRT2-1;
    g.setAttribute('position',new T.Float32BufferAttribute([
      -k,-1,0,k,-1,0,1,-k,0,1,k,0,k,1,0,-k,1,0,-1,k,0,-1,-k,0
    ],3));
    g.setIndex([0,1,2,0,2,3,0,3,4,0,4,5,0,5,6,0,6,7]);
  }else{
    const base=new T.PlaneGeometry(2,2);
    g.index=base.index;g.attributes.position=base.attributes.position;g.attributes.uv=base.attributes.uv;
  }
  const anchors=new T.InstancedBufferAttribute(new Float32Array(4*count),4);
  const sizes=new T.InstancedBufferAttribute(new Float32Array(4*count),4);
  const meta=new T.InstancedBufferAttribute(new Float32Array(4*count),4);
  for(const a of [anchors,sizes,meta])a.setUsage(T.DynamicDrawUsage);
  g.setAttribute('anchor',anchors);g.setAttribute('shape',sizes);g.setAttribute('state',meta);
  const m=new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,
    blending:add?T.AdditiveBlending:T.NormalBlending
  });
  const mesh=new T.Mesh(g,m);
  mesh.name=name; mesh.renderOrder=order;mesh.frustumCulled=false;parent.add(mesh);
  let n=0;
  return {
    begin(){n=0},
    emit(p,alpha,x,y,z,w,a,b,c,d){
      if(alpha<.004||n>=count)return;
      anchors.setXYZW(n,p.x,p.y,p.z,alpha);
      sizes.setXYZW(n,x,y,z,w);
      meta.setXYZW(n,a,b,c,d);n++;
    },
    end(){
      g.instanceCount=n;mesh.visible=n>0;
      if(!n)return;
      for(const attr of [anchors,sizes,meta]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,n*4);attr.needsUpdate=true;
      }
    }
  };
}
const puffVertex=`
attribute vec4 anchor,shape,state;
varying vec4 groupInfo;
varying float opacity;
varying vec2 vUv,local,lightSlope;
void main(){
  vec4 mv=modelViewMatrix*vec4(anchor.xyz,1.);
  vec2 q=position.xy;
  float s=sin(shape.z),c=cos(shape.z);
  mat2 twist=mat2(c,s,-s,c);
  local=twist*q;vUv=q;
  lightSlope=twist*vec2(.45,-.89);
  mv.xy+=q*shape.xy;
  // Project the horizontal throw onto camera right so a rising sheet
  // leans away from the burst through the whole orbit.
  mv.x+=dot(vec2(modelViewMatrix[0].x,modelViewMatrix[2].x),vec2(c,s))*shape.w*q.y;
  groupInfo=state;
  opacity=anchor.w*smoothstep(.2,2.6,-mv.z);
  gl_Position=projectionMatrix*mv;
}`;
const glowFragment=`
varying vec4 groupInfo;
varying float opacity;
varying vec2 vUv;
void main(){
  float r2=dot(vUv,vUv);
  float a=opacity*(.54*exp(-r2*7.)+.46*exp(-r2*26.))*(1.-smoothstep(.5,1.,r2));
  if(a<.002)discard;
  gl_FragColor=vec4(groupInfo.yzw,a);
  #include <colorspace_fragment>
}`;
const streakVertex=`
attribute vec4 anchor,shape,state;
varying vec2 st;
varying vec4 color;
void main(){
  vec4 p=modelViewMatrix*vec4(anchor.xyz,1.);
  vec3 v=mat3(modelViewMatrix)*shape.xyz;
  vec2 velocity=v.xy-p.xy*v.z/min(-.01,p.z);
  float lengthV=length(velocity);
  vec2 axis=lengthV>.005?velocity/lengthV:vec2(0.,1.);
  vec2 perp=vec2(axis.y,-axis.x);
  float width=max(shape.w,-p.z*.00067);
  float extent=max(width*1.44,min(2.9,lengthV*state.x));
  p.xy+=axis*extent*position.y+perp*width*position.x;
  gl_Position=projectionMatrix*p;
  color=vec4(state.yzw,anchor.w*smoothstep(.3,1.66,-p.z));st=uv;
}`;
const streakFragment=`
varying vec2 st;
varying vec4 color;
void main(){
  float head=st.y*st.y;
  float fade=4.*st.y*(1.-st.y)*smoothstep(0.,.42,st.y);
  float k=1.-smoothstep(.01,.29+.21*st.y,abs(st.x-.5));
  gl_FragColor=vec4(color.rgb*(.76+.82*head),color.a*fade*k);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function fragments(parent){
  // Torn skin, rolled seam and flanged stiffener share one instance transform.
  const xyz=[],tones=[];
  function face(a,b,c,value){
    xyz.push(...a,...b,...c);
    for(let i=0;i<3;i++)tones.push(value,value,value);
  }
  function strip(a,b,c,d,value){
    face(a,b,c,value);face(a,c,d,value);
  }
  const a=[-1,0,-.58],b=[-.26,.34,-.92],c=[.98,.11,-.64],
    d=[.34,-.12,.62],e=[-.73,.15,.96],f=[.05,-.34,.75];
  face(a,c,b,.68);face(a,d,c,1);face(a,e,d,.85);face(e,f,d,.52);
  // Exposed metal at the curled leading edge.
  const lip=[-.26,.59,-.89];
  strip(a,b,lip,[-.97,.14,-.56],1.88);
  strip(b,c,[.93,.32,-.6],lip,1.55);
  // Channel under the diagonal crease, twisted open at the fracture.
  const left=[-.95,-.36,-.55],right=[.31,-.58,.63];
  strip(a,d,right,left,.41);
  strip(left,right,[.47,-.63,.51],[-.86,-.36,-.67],1.44);
  // Two peeled tabs with a shear notch between them.
  const notch=[.66,-.005,-.01];
  face(c,notch,[1.08,.37,-.21],1.32);
  face(notch,d,[.65,-.51,.43],.71);
  const src=new T.BufferGeometry();
  src.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  src.setAttribute('color',new T.Float32BufferAttribute(tones,3));
  src.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.53,roughness:.41,side:T.DoubleSide});
  const shards=new T.InstancedMesh(src,material,86);
  shards.name='spinning skin fragments';shards.frustumCulled=false;shards.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const palette=[0x242521,0x626769,0x8c9397,0x29211b,0x413730,0x3c4b53];
  for(let i=0;i<86;i++)shards.setColorAt(i,new T.Color(palette[i%palette.length]));
  parent.add(shards);
  return shards;
}

export function createCrash(scene){
  const fx=new T.Group();fx.name='impact';fx.visible=false;scene.add(fx);
  const uni={grain:{value:turbulence()},seconds:{value:0}};
  const mark=patch(fx,uni,0),shadow=patch(fx,uni,1),track=patch(fx,uni,2);
  const trace=contactTrack(track,pathAt,baseAt);
  const shards=fragments(fx);
  shards.material.emissive.setRGB(.48,.094,.012);
  const vapor=sheet(fx,'spray and smoke',160,puffVertex,puffFragment,uni,14);
  const fire=sheet(fx,'burning fuel',68,puffVertex,puffFragment,uni,15);
  const glare=sheet(fx,'firelight',16,puffVertex,glowFragment,uni,16,true);
  const streaks=sheet(fx,'splash and embers',540,streakVertex,streakFragment,uni,17);
  const q=new T.Quaternion(),pose=new T.Object3D(),attitude=new T.Euler();
  const groundTilt=new T.Quaternion(),surfaceNormal=position(),restRotation=new T.Quaternion();
  const contact={normal:position()},fragment={normal:position()};
  const p=position(),v=position(),focus=position(),center=position(),trail=position();
  const pieces=[],flares=[],wisps=[];
  let sequence;
  // All vectors used by effects are in metres relative to fx.position. This
  // preserves subpixel spark motion far from the origin of the terrain mesh.
  function baseAt(x,z){
    const s=sequence;
    x+=fx.position.x;z+=fx.position.z;
    const h=!s.water&&onDeck(x,z)?carrier.y:max(0,s.ground(x,z));
    return h-fx.position.y;
  }
  function waterAt(x,z){
    x+=fx.position.x;z+=fx.position.z;
    if(onDeck(x,z))return false;
    const h=sequence.ground(x,z);
    return h<=0||riverWater(x,z,h);
  }
  function aimAtSurface(q,x,z){
    if(sequence.water||onDeck(fx.position.x+x,fx.position.z+z))return q.identity();
    surfaceNormal.set(baseAt(x-2,z)-baseAt(x+2,z),4,baseAt(x,z-2)-baseAt(x,z+2)).normalize();
    q.setFromUnitVectors(up,surfaceNormal);
  }
  function pathAt(out,t,state){
    const s=sequence;
    if(s.air){
      const k=s.structure?2.5:1.3,d=drag(t,k);
      out.copy(s.forward).multiplyScalar(d*s.velocity);
      out.y=max(baseAt(out.x,out.z),out.y-9.81*(t-d)/k);
      return out;
    }
    return s.water?sampleDitch(s,out,t,state):s.skid(out,t,state);
  }
  function reset(){
    if(sequence){
      const s=sequence,m=s.jet.group;
      m.visible=s.visible;
      m.position.copy(s.location);m.quaternion.copy(s.rotation);m.scale.copy(s.scale);
      for(const item of s.lamps)item.object.visible=item.visible;
      sequence=null;
    }
    fx.visible=false;
    wisps.length=flares.length=pieces.length=0;
  }

  function begin(f,jet){
    reset();
    const randomN=random(172908+floor(f.speed*27+f.time*71));
    const between=(a,b)=>a+(b-a)*randomN();
    const params=crashImpact(f);
    const {speed,bank,course,horiz,water,air,elevated,structure,pavement,blast,scrape,shock,elevation}=params;
    const sign=abs(bank)>.04?Math.sign(bank):randomN()>.5?1:-1;
    const right=position().crossVectors(course,up).normalize();
    const ground=f.ground||(()=>f.pos.y-gearY);
    const radius=water?3+shock*6:blast?4.3+shock*6.3:1.1+shock*1.6;
    const velocity=air?min(133,speed*(elevated?.12:.48)):water?min(61,horiz*.42):
      blast?min(62,horiz*(structure?.14:.26)):horiz*(pavement?.87:.67);
    const m=jet.group;
    fx.position.set(f.pos.x,elevation,f.pos.z);
    const s=sequence={
      ...params,jet,ground,radius,right,velocity,sign,forward:f.forward.clone(),gear:f.gear||0,
      heading:atanHeading(course),surface:f.surface,yawRate:f.yawRate||0,startHeight:f.pos.y-elevation,
      visible:m.visible,location:m.position.clone(),rotation:m.quaternion.clone(),scale:m.scale.clone(),lamps:[]
    };
    if(!air&&!water)s.skid=createSkid(s,baseAt);
    s.supports=supports.filter(a=>jet.parts?.[a[3]]?.visible!==false);
    function speedAt(t){
      if(air)return velocity*exp(-t*(structure?2.5:1.3));
      pathAt(p,t,contact);
      if(!water&&contact.rise>.18)return 0;
      return contact.speed;
    }
    m.traverse(o=>{if(o.isSprite||o.name==='afterburner')s.lamps.push({object:o,visible:o.visible})});
    fx.visible=true;groundTilt.identity();
    // A dry tank leaves a brief flash and hot fragments, with no sustained
    // pool fire. Use the fuel mass recorded by the flight recorder.
    s.fuel=f.dry?0:sqrt(clamp((f.fuel??coreFuel)/coreFuel));
    s.driftX=between(.7,2.1);s.driftZ=between(-1.3,1.3);
    mark.material.uniforms.blast.value=blast?1:0;
    for(const item of [mark,track,shadow]){
      item.visible=!air;item.material.uniforms.power.value=shock;
      item.material.uniforms.wet.value=water?1:0;
      item.material.uniforms.fade.value=1;
    }
    if(!air){
      aimAtSurface(mark.quaternion,0,0);
      mark.scale.setScalar(water?11+shock*21:blast?15+shock*17:5.6);
      mark.position.set(0,.098,0);
    }
    // A packet is scheduled once. Delayed packets originate at the moving
    // contact, rather than expanding from the initial point of touchdown.
    function originAt(t,width,raise=0){
      const start=pathAt(position(),t);
      start.addScaledVector(right,between(-width,width));
      start.y+=raise;
      return start;
    }
    function radial(angle,v,y,along=0){
      return position(v*cos(angle),y,v*sin(angle)).addScaledVector(air?s.forward:course,along);
    }
    const originHeight=air?0:structure?min(s.startHeight*.65,9):min(2.7,s.startHeight*.23);
    function puff(kind,start,life,origin,vel,size,aspect,density,gravity=0,dragK=1.23){
      if(s.deck&&origin.y<-.5)return;
      const lean=kind===3||kind===2&&aspect>1?
        min(kind===3?.36:.59,Math.hypot(vel.x,vel.z)/max(3,abs(vel.y))):0;
      wisps.push({kind,start,life,origin,vel,size,aspect,density,gravity,dragK,lean,
        rot:lean?Math.atan2(vel.z,vel.x):between(0,tau),spin:between(-1,1),seed:between(0,19)});
    }
    s.originHeight=originHeight;
    if(water){
      scheduleWater({shock,velocity,speedAt,puff,radial,originAt,between});
    }else if(blast){
      // Each breach throws a tongue of fuel, followed by rolling soot along
      // the same vector. Airborne jets also expand below the fuselage.
      const span=radius*(.48+.52*s.fuel),phase=between(0,tau);
      const jets=4+Math.round(shock*2);
      const carry=velocity*(air?.56:.16);
      puff(3,0,.29+.24*s.fuel,originAt(0,.3,originHeight),
        radial(phase,1,2,carry),span*1.17,.89,1,0,1.79);
      for(let i=0;i<jets;i++){
        const angle=phase+tau*(i+between(-.29,.29))/jets;
        const start=between(.005,.088),source=originAt(start,1.38,originHeight);
        const out=span*between(.96,2.32),lift=span*between(air?-1.26:.14,1.38);
        for(let j=0;j<3;j++){
          const k=1-.28*j;
          puff(3,start+j*.035,between(.46,.86)*(.58+.84*s.fuel),source,
            radial(angle+between(-.16,.16),out*k,lift*k,carry),
            span*between(.43,.75),between(.83,1.34),between(.68,.98),0,1.64);
          puff(0,start+.06+j*.047,between(2.09,4.06),source,
            radial(angle,out*k*.74,lift*k*.72,carry*.8),span*between(.64,1.22),
            between(.81,1.23),between(.57,.9),0,1.37);
        }
      }
      // Hot pockets continue lighting along the tumble path. On the ground
      // fuel pools near the wreck, producing slower, taller tongues.
      const pockets=Math.round((air?11:14)*s.fuel);
      for(let i=0;i<pockets;i++){
        const t=.15+(i+between(0,.69))/pockets*(air?1.19:3.2)*s.fuel;
        const source=originAt(t,2.46,air?0:.48),a=between(0,tau);
        const drive=speedAt(t)*(air?.49:.17);
        for(let j=0;j<2;j++){
          const angle=a+j*1.53;
          puff(3,t+j*.086,between(.64,1.19),source,
            radial(angle,between(1.65,6.3),between(1.9,5.03),drive),
            span*between(.21,.46),between(.91,air?1.44:1.96),between(.59,.93));
          puff(0,t+j*.13,between(2.41,4.87),source,
            radial(angle,between(1,4.66),between(3.4,8.12),drive*.69),
            span*between(.69,1.19),between(.76,1.29),between(.59,.87));
        }
      }
      if(!air)for(let i=0;i<30;i++){
        const angle=phase+tau*(i+between(-.34,.34))/30;
        puff(1,between(0,.072),between(1.29,3.12),originAt(0,.57,.14),
          radial(angle,between(1.7,3.5)*radius,between(.07,2.58),velocity*.16),
          radius*between(.37,1.01),between(.21,.64),between(.28,.61),0,.97);
      }
    }else{
      const num=min(111,22+floor(speed*.89));
      for(let i=0;i<num;i++){
        const t=i===0?0:between(.003,3);
        const v=speedAt(t);
        if(v<1&&t>.18)continue;
        puff(1,t,between(1,2.83),originAt(t,1.34,.1),
          radial(between(0,tau),between(1,5.5),between(.32,2.24),v*.15),
          between(1.54,3.75)*(.61+min(.7,v/50)),between(.58,1.1),between(.31,.77)*(.37+clamp(v/22)));
      }
      if(!scrape){
        for(let i=0;i<23;i++){
          const t=between(0,3.4);
          puff(0,t,between(.97,2.1),originAt(t,1,1),radial(i,1.76,2.47),between(1.72,3.57),1.18,.58);
          if(i<14*s.fuel)puff(3,t,.83,originAt(t,1,.56),radial(i,.77,1.65),between(.78,1.55),1.11,.71);
        }
      }
    }
    scheduleStreaks({water,air,blast,scrape,pavement,shock,velocity,speedAt,
      originHeight,radial,originAt,between,flares});
    if(s.deck)for(let i=flares.length-1;i>=0;i--){
      if(flares[i].origin.y<-.5)flares.splice(i,1);
    }
    const count=water?19:blast?84:9+floor(shock*35);
    for(let j=0;j<count;j++){
      const t=between(0,blast?.29:.61);
      const size=blast?between(.045,j<12?.942:.366):between(.038,.192);
      const origin=originAt(t,1.82,blast?originHeight:.51);
      if(s.deck&&origin.y<-.5)continue;
      // Heavier folded pieces keep more forward momentum and tumble more
      // slowly than small torn flakes. Both leave at the current skid speed.
      const mass=clamp(size/.7),carry=speedAt(t);
      const part={origin,start:t,
        velocity:radial(between(0,tau),between(1,blast?31:9),between(air?-27:1,blast?24:7),
          carry*(air?.56+.24*mass:between(.09,.56)+.29*mass)),
        size,scale:between(.324,1.415),spin:between(3,22)*(1-.47*mass),dragK:between(.58,1.31)*(1-.52*mass),
        axis:position(randomN()-.5,randomN()-.5,randomN()-.5).normalize()};
      part.sample=createDebrisFlight(part,baseAt,water,pavement,waterAt);
      pieces.push(part);
    }
    // Treat the initial frame exactly like every following time sample.
    return update(0,0,f,jet);
  }
  function atanHeading(course){return Math.atan2(course.x,-course.z)}

  function supportHeight(s,rotation){
    let height=0;
    for(const station of s.supports){
      p.fromArray(station).multiply(s.scale).applyQuaternion(rotation);
      height=max(height,baseAt(center.x+p.x,center.z+p.z)-center.y-p.y);
    }
    return height;
  }
  function wreck(t,f){
    const s=sequence,jet=s.jet,m=jet.group;
    pathAt(center,t,contact);
    m.visible=s.water?contact.visible:s.blast?t<(s.air?.51:.32):true;
    const overboard=s.deck&&center.y<-.5;
    if(overboard&&contact.sunk)m.visible=false;
    m.position.copy(fx.position).add(center);
    m.quaternion.copy(s.rotation);
    let gear=s.gear,strut=0;
    if(s.air){
      const tumble=drag(t,.68);
      m.rotateX(-tumble*2.93).rotateZ(-s.sign*tumble*4.8);
    }else if(s.water){
      m.position.y+=contact.height;
      m.rotateX(contact.pitch).rotateZ(contact.roll);
      m.quaternion.premultiply(q.setFromAxisAngle(up,contact.yaw));
    }else{
      groundTilt.setFromUnitVectors(up,contact.normal);
      const yaw=-s.heading+contact.yaw;
      // Rest on the inlet lip and ventral fins. Resolve support again as
      // the wreck rotates so the low wing pivots instead of cutting through.
      q.setFromEuler(attitude.set(contact.pitch-.04378,yaw,contact.roll,'YXZ')).premultiply(groundTilt);
      m.quaternion.slerp(q,smooth(t/(s.blast?.28:.43)));
      if(s.blast)m.rotateZ(-s.sign*t*2.27);
      const collapse=.17-.08*s.shock;
      strut=.31*smooth(t/collapse);
      if(t>=collapse)gear=0;
      const gearHeight=(gearY-strut)*s.gear*(1-smooth((t-collapse)/.23));
      const seat=max(max(gearHeight,1.266)+contact.rise,supportHeight(s,m.quaternion));
      // Fresh craters can lower the ground between contact and the first
      // frame. Release the aircraft from its actual altitude into the bowl.
      const initial=s.startHeight-center.y;
      m.position.y+=initial+(seat-initial)*smooth(t/.12);
    }
    // The undercarriage compresses before failure. A collision has no thrust.
    if(m.visible){
      jet.update(0,{time:f.time+t,gear,strut,throttle:0,burner:0,brake:0});
      for(const item of s.lamps)item.object.visible=false;
    }
    if(!s.air){
      const len=hypot2(center);
      if(s.water){
        mark.material.uniforms.fade.value=1-smooth((t-1.4)/3.6);
        mark.visible=t<5;
      }
      shadow.visible=m.visible&&!overboard;
      shadow.position.copy(center);shadow.position.y+=.06;
      shadow.quaternion.setFromAxisAngle(up,-s.heading+contact.yaw).premultiply(groundTilt);
      shadow.scale.set(6.2,1,8.25);
      shadow.material.uniforms.fade.value=s.water?.34:.75;
      track.visible=len>.5&&!s.blast&&!overboard&&(!s.water||t<1.15/.263);
      if(track.visible){
        trace(s,t);
        track.material.uniforms.fade.value=s.water?clamp(1.15-t*.263):s.pavement?.78:.59;
      }
    }
    focus.copy(center);
    if(s.blast)focus.multiplyScalar(s.air?.706:.68);
    else if(!s.water)focus.y+=contact.rise;
    focus.y+=s.water?1.18+3.6*sin(clamp(t/3.7)*PI):s.blast?1.38+min(t*3.5,8.65):1.12;
    focus.add(fx.position);
  }
  function hypot2(a){return Math.hypot(a.x,a.z)}

  function particles(t){
    const s=sequence;
    vapor.begin();fire.begin();glare.begin();streaks.begin();
    // Rescue can continue for minutes. Retire spent airborne batches and
    // their tumbling fragments, keeping the schedule intact for rewind.
    if(s.air&&t>=7){
      shards.visible=false;shards.count=0;shards.material.emissiveIntensity=0;
      vapor.end();fire.end();streaks.end();glare.end();
      return;
    }
    for(const item of wisps){
      const age=t-item.start,a=age/item.life;
      if(a<0||a>=1)continue;
      const alpha=smooth(age/(item.kind===3?.048:.091))*(1-smooth((a-.37)/.63))*item.density;
      if(alpha<.006)continue;
      p.copy(item.origin).addScaledVector(item.vel,drag(age,item.dragK));
      let r=item.size*(.245+.801*sqrt(a));
      let heat=s.pavement?.96:.08;
      if(item.kind===2){
        p.y-=.5*item.gravity*age*age;
        if(p.y<-.275)continue;
        r=item.size*(.29+.75*smooth(age*1.67));
      }else if(item.kind===3){
        const flicker=sin(age*19+item.seed);
        heat=clamp(1.014-a*.926+.058*flicker);
        r=item.size*(.14+.88*smooth(age*5.38))*(1-.32*a*a);
        p.y+=age*(.64+1.91*a);
        const height=r*item.aspect*(1+.27*a+.051*flicker);
        if(!s.air||s.clearance<150)p.y=max(p.y,baseAt(p.x,p.z)+height*.41);
        fire.emit(p,alpha,r,height,item.rot+item.spin*a*.24,height*item.lean*(1-a),3,a,item.seed,heat);
        // Brief afterglows travel with secondary fuel ignitions.
        if(s.blast&&item.start>.16&&age<.32){
          glare.emit(p,.078*alpha*(1-smooth((age-.091)/.229)),r*2.18,height*1.56,0,0,0,1.24,.29,.04);
        }
        continue;
      }else if(item.kind===0){
        // Neighboring billows drift together, then roll outward as they cool.
        const curl=item.seed+item.spin*age*1.66;
        p.y+=age*((s.air?1.36:2.74)+.57*age);
        p.x+=age*(s.driftX+.85*sin(curl));
        p.z+=age*(s.driftZ+.85*cos(curl));
        heat=clamp(.91-age*.83)*(.25+.75*s.fuel);
      }
      if(!s.air)p.y=max(p.y,(s.water?0:baseAt(p.x,p.z))+r*.193);
      const angle=item.lean?item.rot:item.rot+item.spin*age*.62;
      vapor.emit(p,alpha,r,r*item.aspect,angle,r*item.aspect*item.lean*(1-a),item.kind,a,item.seed,heat);
    }
    // The brief flash lights the exposed metal without a scene-wide light.
    const flash=s.blast?(.53+.47*s.shock)*(.56+.44*s.fuel)*exp(-t*5.85):0;
    shards.material.emissiveIntensity=flash;
    if(s.blast&&t<4.6){
      const r=(8+1.89*s.radius)*(.54+.46*smooth(t/.16))*(.65+.35*s.fuel);
      p.copy(center).multiplyScalar(.6);p.y+=.89+s.originHeight;
      glare.emit(p,.71*flash,r,r*.74,0,0,0,1.52,.59,.185);
      glare.emit(p,.47*flash,r*1.22,r*.082,0,0,0,1.48,.711,.276);
      if(!s.air){
        const burn=s.fuel*(1-smooth((t-2.6*s.fuel)/1.83));
        p.copy(center);p.y+=1.03;
        glare.emit(p,burn*(.15+.031*sin(29*t)),r*.47,r*.32,0,0,0,1.21,.29,.062);
      }
    }
    let active=0;
    for(let index=0;index<pieces.length;index++){
      const part=pieces[index];
      const age=t-part.start;
      if(!part.sample(p,age,fragment))continue;
      const {fall,spinTime,settle,hitSpeed}=fragment;
      if(hitSpeed>3){
        if(s.blast&&part.size>.38&&fall<.16){
          // Sparks fan out as the spar makes its first ground contact.
          for(let j=-1;j<=1;j++){
            const angle=part.spin+j*.87;
            streaks.emit(p,1-fall/.16,8*cos(angle),4-18*fall,8*sin(angle),.029,.022,4,1.45,.16);
          }
        }
      }
      pose.position.copy(p);
      pose.quaternion.setFromAxisAngle(part.axis,spinTime*part.spin);
      if(settle>0){
        restRotation.setFromAxisAngle(up,part.spin);
        restRotation.premultiply(q.setFromUnitVectors(up,fragment.normal));
        pose.quaternion.slerp(restRotation,settle);
      }
      pose.scale.set(part.size,part.size*.45,part.size*part.scale);
      pose.updateMatrix();shards.setMatrixAt(active++,pose.matrix);
      if(s.blast&&age<1.88&&part.size>.38){
        // Residual fuel burns at the peeled tab, then gutters out on landing.
        trail.set(.65,-.51,.43).applyMatrix4(pose.matrix);
        const flame=part.size*(.67+.12*sin(31*age+index));
        fire.emit(trail,(1-settle)*clamp(1.6-age)*.88*s.fuel,flame,flame*1.68,
          part.spin+age,0,3,age*.6,index,.79-.32*age);
        // Fuel-smudged trails follow the individual tumbling panels.
        for(let j=1;j<=4;j++){
          const d=age-j*.059;
          if(d<0)continue;
          if(!part.sample(trail,d))continue;
          const r=part.size*(1+j*.37);
          vapor.emit(trail,.43*(1-j*.14)*clamp(1.74-age),r,r*1.14,part.spin*.16,0,0,j*.14,part.spin,.65-j*.112);
        }
      }
    }
    shards.count=active;shards.visible=active>0;
    if(active){
      const attr=shards.instanceMatrix;
      attr.clearUpdateRanges();attr.addUpdateRange(0,active*16);attr.needsUpdate=true;
    }
    for(const item of flares){
      const age=t-item.start,a=age/item.life;
      if(a<0||a>=1)continue;
      const decay=exp(-age*item.dragK);
      p.copy(item.origin).addScaledVector(item.vel,(1-decay)/item.dragK);
      p.y-=.5*item.gravity*age*age;
      const h=s.water?0:s.air&&s.clearance>150?-Infinity:baseAt(p.x,p.z);
      if(p.y<h&&(s.water||p.y<h-3))continue;
      v.copy(item.vel).multiplyScalar(decay);v.y-=age*item.gravity;
      if(p.y<h){
        p.y=h+.022+abs(sin(age*23))*item.width*3;
        v.y=.46*sin(age*45);
      }
      const k=clamp((1-a)*1.731);
      if(s.water)streaks.emit(p,k*.83,v.x,v.y,v.z,item.width,.019,.79,1.11,1.28);
      else if(!s.pavement&&!s.blast&&!item.ember)streaks.emit(p,k*.8,v.x,v.y,v.z,item.width,.011,.068,.042,.018);
      else{
        // Longer streaks whiten at launch and cool through orange to red.
        const hot=(1-a)*(.77+.23*item.seed);
        streaks.emit(p,k,v.x,v.y,v.z,item.width,item.ember?.003:.019,
          1.51+3.23*hot,.094+1.97*hot*hot,.019+.57*hot*hot*hot);
      }
    }
    vapor.end();fire.end();streaks.end();glare.end();
  }
  function update(elapsed,dt,f,jet){
    if(!sequence)return focus.copy(f.pos);
    const t=max(0,elapsed);
    uni.seconds.value=t;
    wreck(t,f);particles(t);
    return focus;
  }
  return {begin,update,reset};
}
