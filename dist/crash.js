// Crash shot. All motion is relative to the point of impact, computed from
// elapsed time and a frozen snapshot. The live flight model is left untouched.
import * as T from './three.module.js';
import {clamp,position,gearY} from './flight.js';
const {sin,cos,abs,min,max,exp,sqrt,PI,floor}=Math;
const tau=2*PI,up=position(0,1,0),unitX=position(1,0,0),unitZ=position(0,0,1);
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
  groupInfo=state;
  opacity=anchor.w*smoothstep(.2,2.6,-mv.z);
  gl_Position=projectionMatrix*mv;
}`;
const puffFragment=`
uniform sampler2D grain;
varying vec4 groupInfo;
varying float opacity;
varying vec2 vUv,local,lightSlope;
void main(){
  float r2=dot(vUv,vUv);
  if(r2>1.)discard;
  float kind=groupInfo.x,age=groupInfo.y,seed=groupInfo.z,heat=groupInfo.w;
  vec2 p=local*.61+vec2(seed,-seed);
  vec2 detail=texture2D(grain,p*.38+vec2(.09*age,-.26*age)).xy;
  vec4 cloud=texture2D(grain,p+detail*.24-vec2(.05*age,.17*age));
  float relief=dot(cloud.ba-.5,lightSlope);
  float n=detail.x*.36+cloud.x*.4+cloud.y*.24;
  float radius=sqrt(r2);
  float density=1.-smoothstep(.28,.96,radius+.6*(.53-n));
  float a=opacity*density;
  if(a<.006)discard;
  float edge=smoothstep(.22,.78,n);
  float lit=clamp(.49+.38*vUv.y-.19*vUv.x+.56*(cloud.y+detail.x-1.)+.73*relief,0.,1.);
  vec3 col;
  if(kind<.5){
    // Heavy, almost opaque fuel smoke. Ambient skylight scatters at the top.
    col=mix(vec3(.015,.016,.018),vec3(.185,.197,.208),lit*lit);
    col=mix(col,vec3(.32,.34,.37),.16*age);
    col+=vec3(.61,.103,.014)*heat*(1.-lit)*(.3+edge)*(.91-.43*vUv.y);
    a*=.55+.45*edge;
  }else if(kind<1.5){
    // Dust, pulverized soil and brake smoke.
    col=mix(vec3(.083,.058,.034),vec3(.51,.394,.232),lit);
    col=mix(col,vec3(.19,.209,.238)*(.65+lit),heat);
    a*=.34+.64*edge;
  }else if(kind<2.5){
    // Spray, catching the sky near the crown and darker at the base.
    col=mix(vec3(.119,.254,.329),vec3(1.42,1.58,1.78),lit*.57+.28+.15*age);
    a*=.36+.64*edge;
  }else{
    float temp=clamp(heat*1.23+n*.99-radius*.58-.23+.19*relief-.083*vUv.y,0.,1.);
    vec3 ember=mix(vec3(.035,.016,.012),vec3(1.91,.106,.007),smoothstep(.175,.493,temp));
    vec3 flame=mix(ember,vec3(5.71,1.53,.068),smoothstep(.446,.803,temp));
    col=mix(flame,vec3(10.2,6.55,2.14),smoothstep(.731,.998,temp));
    a*=smoothstep(.068,.46,temp);
  }
  if(a<.006)discard;
  gl_FragColor=vec4(col,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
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

// One textured contact patch follows the sliding jet, a second records
// the strike and expanding pressure wave. They also work on sloping terrain.
function patch(parent,uniforms,mode){
  const mat=new T.ShaderMaterial({
    uniforms:{...uniforms,mode:{value:mode},wet:{value:0},power:{value:0},fade:{value:0}},
    transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float seconds,wet,mode,power,fade;
      varying vec2 st;
      void main(){
        vec2 p=st*2.-1.;
        // A dry scar only uses the center of the water ripple footprint.
        if(mode<.5&&wet<.5&&dot(p,p)>.37)discard;
        vec2 fb=texture2D(grain,p*.68).rg;
        float n=texture2D(grain,p*2.1+.13*fb).x;
        float r=length(p)+.088*(fb.x-.5)+.038*(n-.5);
        float a=0.;
        vec3 col=vec3(.017,.014,.011);
        if(mode>1.5){
          float offset=(abs(p.x)-.54)*9.2;
          float tracks=exp(-offset*offset)*.72+exp(-p.x*p.x*52.)*.43;
          float wear=(.43+.55*n)*smoothstep(.0,.18,st.y)*(1.-smoothstep(.7,1.,abs(p.x)));
          a=(tracks+.18)*wear;
          if(wet>.5){col=vec3(.63,.84,.92);a*=.72;}
        }else if(mode>.5){
          a=(1.-smoothstep(.09,.93,r))*(.68+n*.22);
          if(wet>.5){col=vec3(.046,.172,.194);a*=.62;}
        }else if(wet>.5){
          float front=1.-exp(-seconds*.89);
          float wave=sin((r-front)*67.+1.32*(n-.5))*.5+.5;
          float ring=exp(-abs(r-front)*20.);
          float foam=(1.-smoothstep(.02,front*.64+.03,r))*(.36+.64*smoothstep(.31,.76,n+.18*fb.y));
          col=mix(vec3(.045,.174,.235),vec3(.81,1.19,1.41),max(wave,foam));
          a=clamp(foam+ring*(.23+.7*wave)+(1.-smoothstep(.12,.99,r))*.14,0.,1.);
          a*=1.-smoothstep(.84,1.,length(p));
        }else{
          float ash=1.-smoothstep(.004,.1+.27*power,r);
          float heat=exp(-seconds*3.75)*(1.-smoothstep(.001,.54,r));
          col+=vec3(3.1,.38,.038)*heat*power;
          a=ash*(.63+.26*n)+heat*power;
        }
        gl_FragColor=vec4(col,clamp(a*fade,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2).rotateX(-PI/2),mat);
  mesh.renderOrder=3;mesh.name=['impact mark','contact shadow','skid marks'][mode];parent.add(mesh);
  return mesh;
}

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
  const shards=fragments(fx);
  const vapor=sheet(fx,'spray and smoke',160,puffVertex,puffFragment,uni,14);
  const fire=sheet(fx,'burning fuel',68,puffVertex,puffFragment,uni,15);
  const glare=sheet(fx,'firelight',16,puffVertex,glowFragment,uni,16,true);
  const streaks=sheet(fx,'splash and embers',540,streakVertex,streakFragment,uni,17);
  const q=new T.Quaternion(),pose=new T.Object3D(),attitude=new T.Euler();
  const groundTilt=new T.Quaternion(),surfaceNormal=position(),restRotation=new T.Quaternion();
  const p=position(),v=position(),focus=position(),center=position(),trail=position();
  const pieces=[],flares=[],wisps=[];
  let sequence;
  // All vectors used by effects are in metres relative to fx.position. This
  // preserves subpixel spark motion far from the origin of the terrain mesh.
  function baseAt(x,z){
    const s=sequence;
    if(s.air)return -1e6;
    return max(0,s.ground(x+fx.position.x,z+fx.position.z))-fx.position.y;
  }
  function aimAtSurface(q,x,z){
    surfaceNormal.set(baseAt(x-2,z)-baseAt(x+2,z),4,baseAt(x,z-2)-baseAt(x,z+2)).normalize();
    q.setFromUnitVectors(up,surfaceNormal);
  }
  function pathAt(out,t){
    const s=sequence;
    if(s.air){
      out.copy(s.forward).multiplyScalar(drag(t,1.3)*s.velocity);
      out.y-=3.2*t*t;
      return out;
    }
    const dist=drag(t,s.slow)*s.velocity;
    out.copy(s.course).multiplyScalar(dist);
    out.addScaledVector(s.right,s.sign*s.slide*(1-exp(-.75*t*t)));
    out.y=baseAt(out.x,out.z);
    return out;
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
    const speed=max(0,f.speed),impact=abs(f.vs??f.climb??f.speed*f.forward.y);
    const water=f.surface==='water'||/Water impact/i.test(f.failure);
    const air=!water&&(f.surface==='air'||/breakup/i.test(f.failure));
    const structure=/structure|building|collision/i.test(f.failure);
    const pavement=f.surface==='runway'||f.surface==='pavement';
    const scrape=!water&&!air&&!structure&&speed<115&&impact<16&&abs(f.bank)<1.08;
    const blast=!water&&!scrape&&(air||speed>=145||impact>=23||structure&&speed>46||
      f.surface==='rock'&&speed>92||abs(f.bank)>1.23);
    const shock=air?1:clamp(max((speed-49)/204,(impact-4)/44,structure?.57:0,abs(f.bank)*.45));
    const radius=water?3+shock*6:blast?4.3+shock*6.3:1.1+shock*1.6;
    const ground=f.ground||(()=>f.pos.y-gearY);
    const elevation=air?f.pos.y:water?0:max(0,ground(f.pos.x,f.pos.z));
    const sign=abs(f.bank)>.04?Math.sign(f.bank):randomN()>.5?1:-1;
    const course=position(f.forward.x,0,f.forward.z);
    if(course.lengthSq()<.001)course.set(0,0,-1);
    course.normalize();
    const right=position().crossVectors(course,up).normalize();
    const horiz=min(speed,Math.hypot(f.forward.x,f.forward.z)*speed);
    const velocity=air?min(133,speed*.48):water?min(61,horiz*.42):
      blast?min(62,horiz*(structure?.14:.26)):horiz*(pavement?.87:.67);
    const slow=water?2.99:blast?3.78:structure?2.73:pavement?.76:1.28;
    const slide=blast||water?0:min(5.7,.049*speed);
    const m=jet.group;
    fx.position.set(f.pos.x,elevation,f.pos.z);
    const s=sequence={
      jet,water,air,blast,structure,shock,ground,pavement,radius,scrape,course,right,velocity,slow,
      sign,slide,speed,forward:f.forward.clone(),startHeight:f.pos.y-elevation,gear:f.gear,
      originalRot:f.rot.clone(),heading:atanHeading(course),bank:f.bank||0,
      visible:m.visible,location:m.position.clone(),rotation:m.quaternion.clone(),scale:m.scale.clone(),lamps:[]
    };
    m.traverse(o=>{if(o.isSprite||o.name==='afterburner')s.lamps.push({object:o,visible:o.visible})});
    fx.visible=true;groundTilt.identity();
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
      wisps.push({kind,start,life,origin,vel,size,aspect,density,gravity,dragK,
        rot:between(0,tau),spin:between(-1,1),seed:between(0,19)});
    }
    if(water){
      // Long radial toes, a steep crown and a slower white cloud of spindrift.
      for(let i=0;i<35;i++){
        const a=i*tau/35+between(-.18,.18);
        puff(2,between(0,.065),between(.8,1.95),originAt(0,.8),
          radial(a,between(6,19)*(1+shock),between(3,9),velocity*.37),
          between(1.5,3.7)*(1+shock*.53),between(.56,1.05),between(.55,.86),8,1.05);
      }
      for(let i=0;i<50;i++){
        const t=between(0,.27);
        puff(2,t,between(1.46,3.2),originAt(t,.77),
          radial(between(0,tau),between(1,7),between(7,15)*(1+.91*shock),velocity*.14),
          between(1.19,3.42)*(1+.73*shock),between(1.14,2.29),between(.54,.89),7.64,.74);
      }
      for(let i=0;i<31;i++){
        const t=between(.12,.65);
        puff(2,t,between(2.16,4.3),originAt(t,1.58),
          radial(between(0,tau),between(1,4.5),between(2.4,6.3),.92),
          between(3,6.99)*(1+.31*shock),between(.5,.91),between(.16,.4),.18,.83);
      }
    }else if(blast){
      // Primary flash, overlapping flame lobes and slower secondary ignition.
      for(let i=0;i<24;i++){
        const t=i?between(.005,.129):0;
        puff(3,t,between(.56,1.3),originAt(t,1.4,originHeight),
          radial(between(0,tau),between(.15,1.59)*radius,between(1,10),air?velocity*.51:2.6),
          radius*between(.41,.96),between(.79,1.28),between(.72,.98),0,1.52);
      }
      for(let i=0;i<29;i++){
        const t=between(.24,air?1.4:3.35);
        puff(3,t,between(.48,1.32),originAt(t,2.2,air?0:.526),
          radial(between(0,tau),between(1,4.8),between(2,6),air?15:2.6),
          radius*between(.21,.55),between(.78,1.64),between(.47,.94));
      }
      for(let i=0;i<61;i++){
        const t=between(.015,air?1.18:2.59);
        puff(0,t,between(2.41,5.01),originAt(t,1.92,originHeight),
          radial(between(0,tau),between(1,5.2),between(3.4,9.48),air?velocity*.29:1.68),
          radius*between(.66,1.31),between(.79,1.27),between(.57,.94),0,1.255);
      }
      if(!air)for(let i=0;i<32;i++){
        puff(1,between(0,.072),between(1.29,3.12),originAt(0,.57,.14),
          radial(i*tau/32,between(9.6,31),between(.07,2.58)),radius*between(.37,1.01),
          between(.21,.64),between(.28,.61),0,.97);
      }
    }else{
      const num=min(111,22+floor(speed*.89));
      for(let i=0;i<num;i++){
        const t=i===0?0:between(.003,3);
        const v=velocity*exp(-t*slow);
        puff(1,t,between(1,2.83),originAt(t,1.34,.1),
          radial(between(0,tau),between(1,5.5),between(.32,2.24),v*.15),
          between(1.54,3.75)*(.61+min(.7,v/50)),between(.58,1.1),between(.31,.77)*(.37+clamp(v/22)));
      }
      if(!scrape){
        for(let i=0;i<23;i++){
          const t=between(0,3.4);
          puff(0,t,between(.97,2.1),originAt(t,1,1),radial(i,1.76,2.47),between(1.72,3.57),1.18,.58);
          if(i<14)puff(3,t,.83,originAt(t,1,.56),radial(i,.77,1.65),between(.78,1.55),1.11,.71);
        }
      }
    }
    const sprays=water?480:blast?385:pavement?406:218;
    for(let j=0;j<sprays;j++){
      const t=water?between(.003,.26):blast?between(0,j%4===0?1.6:.28):between(0,3.12);
      const v=velocity*exp(-t*slow);
      const a=between(0,tau);
      let vel,life,width,dragK,gravity;
      if(water){
        const impulse=between(5,18)*(1+.62*shock);
        vel=radial(a,impulse*between(.1,1.54),impulse*between(.24,1.44),v*.19);
        life=between(.92,2.57);width=between(.013,.072);dragK=.81;gravity=14.8;
      }else if(blast){
        vel=radial(a,between(6,58),between(air?-31:1,32),air?velocity*.63:between(-2,23));
        life=between(.66,2.24);width=between(.014,.057);dragK=between(.58,1.72);gravity=10.33;
      }else{
        if(v<3)continue;
        vel=radial(a,between(.72,8.82),between(.65,5.3),v*between(.05,.65));
        life=between(.19,.83);width=between(.011,.032);dragK=between(.89,2.2);gravity=13.52;
      }
      flares.push({vel,life,width,dragK,gravity,start:t,origin:originAt(t,blast?1.15:1.42,blast?originHeight:.132),
        ember:j%4===0,seed:randomN()});
    }
    const count=water?19:blast?84:9+floor(shock*35);
    for(let j=0;j<count;j++){
      const t=between(0,blast?.29:.61);
      const size=blast?between(.045,j<12?.942:.366):between(.038,.192);
      pieces.push({origin:originAt(t,1.82,blast?originHeight:.51),start:t,
        velocity:radial(between(0,tau),between(1,blast?31:9),between(air?-27:1,blast?24:7),
          air?velocity*.62:between(0,velocity*.75)),
        size,scale:between(.324,1.415),spin:between(3,22),dragK:between(.37,1.167),
        axis:position(randomN()-.5,randomN()-.5,randomN()-.5).normalize()});
    }
    // Treat the initial frame exactly like every following time sample.
    return update(0,0,f,jet);
  }
  function atanHeading(course){return Math.atan2(course.x,-course.z)}

  function wreck(t,f){
    const s=sequence,jet=s.jet,m=jet.group;
    pathAt(center,t);
    const rise=exp(-t*5);
    m.visible=s.water?t<(s.shock>.43?.4:1.11):s.blast?t<(s.air?.51:.32):true;
    m.position.copy(fx.position).add(center);
    m.quaternion.copy(s.originalRot);
    if(s.air){
      m.quaternion.multiply(q.setFromAxisAngle(unitX,-t*2.93)).multiply(q.setFromAxisAngle(unitZ,t*s.sign*4.8));
    }else if(s.water){
      m.position.y+=s.startHeight*rise-t*(1.1+5.7*s.shock);
      m.quaternion.multiply(q.setFromAxisAngle(unitX,-.38*t)).multiply(q.setFromAxisAngle(unitZ,s.sign*.72*t));
    }else{
      const wave=exp(-t*2.6)*abs(sin(10*t));
      const bounce=(.218+.82*s.shock)*wave;
      const height=1.02+(s.startHeight-1.02)*rise+bounce;
      m.position.y+=height;
      const yaw=-s.heading-s.sign*(1-exp(-t*1.13))*min(.92,.15+s.shock*1.11+abs(s.bank));
      aimAtSurface(groundTilt,center.x,center.z);
      const roll=clamp(-s.bank,-.27,.27)*(.35+.65*rise)+s.sign*.056*wave;
      q.setFromEuler(attitude.set(-.013+.049*wave,yaw,roll,'YXZ')).premultiply(groundTilt);
      m.quaternion.slerp(q,smooth(t/.43));
      if(s.blast)m.quaternion.multiply(q.setFromAxisAngle(unitZ,s.sign*t*2.27));
    }
    // The undercarriage compresses before failure. A collision has no thrust.
    if(m.visible){
      jet.update(0,{time:f.time+t,gear:s.gear*(1-smooth(t/.46)),throttle:0,burner:0,brake:0});
      for(const item of s.lamps)item.object.visible=false;
    }
    if(!s.air){
      const len=hypot2(center);
      if(s.water){
        mark.material.uniforms.fade.value=1-smooth((t-1.4)/3.6);
        mark.visible=t<5;
      }
      shadow.visible=m.visible;
      shadow.position.copy(center);shadow.position.y+=.06;
      shadow.quaternion.setFromAxisAngle(up,-s.heading).premultiply(groundTilt);
      shadow.scale.set(6.2,1,8.25);
      shadow.material.uniforms.fade.value=s.water?.34:.75;
      track.visible=len>.5&&!s.blast&&(!s.water||t<1.15/.263);
      if(track.visible){
        track.position.copy(center).multiplyScalar(.5);
        track.position.y+=.052;
        track.quaternion.setFromAxisAngle(up,-atanHeading(center)).premultiply(groundTilt);
        track.scale.set(s.water?6:2.29,1,len*.5);
        track.material.uniforms.fade.value=s.water?clamp(1.15-t*.263):s.pavement?.78:.59;
      }
    }
    focus.copy(center);
    if(s.blast)focus.multiplyScalar(s.air?.706:.68);
    focus.y+=s.water?1.18+3.6*sin(clamp(t/3.7)*PI):s.blast?1.38+min(t*3.5,8.65):1.12;
    focus.add(fx.position);
  }
  function hypot2(a){return Math.hypot(a.x,a.z)}

  function particles(t){
    const s=sequence;
    vapor.begin();fire.begin();glare.begin();streaks.begin();
    for(const item of wisps){
      const age=t-item.start,a=age/item.life;
      if(a<0||a>=1)continue;
      const alpha=smooth(age/.091)*(1-smooth((a-.37)/.63))*item.density;
      if(alpha<.006)continue;
      p.copy(item.origin).addScaledVector(item.vel,drag(age,item.dragK));
      let r=item.size*(.245+.801*sqrt(a));
      let heat=s.pavement?.96:.08;
      if(item.kind===2){
        p.y-=.5*item.gravity*age*age;
        if(p.y<-.275)continue;
        r=item.size*(.29+.75*smooth(age*1.67));
      }else if(item.kind===3){
        heat=clamp(1.033-a*.918+.061*sin(age*19+item.seed));
        r=item.size*(.11+.9*smooth(age*4.03));
        p.y+=age*.72;
        fire.emit(p,alpha,r,r*item.aspect,item.rot+item.spin*age,0,3,a,item.seed,heat);
        continue;
      }else if(item.kind===0){
        p.y+=age*(s.air?1.2:3.15)+.61*age*age;
        p.x+=1.36*age+.87*age*sin(item.seed+.8*age);
        heat=clamp(.92-age*.771);
      }
      if(!s.air)p.y=max(p.y,baseAt(p.x,p.z)+r*.193);
      vapor.emit(p,alpha,r,r*item.aspect,item.rot+item.spin*age*.62,0,item.kind,a,item.seed,heat);
    }
    if(s.blast&&t<4.6){
      const strength=exp(-t*5.61);
      const r=(8+1.89*s.radius)*(.54+.46*smooth(t/.16));
      p.copy(center).multiplyScalar(.6);p.y+=1.61;
      glare.emit(p,.9*strength,r,r*.65,0,0,0,1.52,.59,.185);
      glare.emit(p,strength,r*1.22,r*.082,0,0,0,1.48,.711,.276);
      if(!s.air)glare.emit(p,(.16+.038*sin(29*t))*(1-smooth((t-2.6)/2)),r*.47,r*.32,0,0,0,1.21,.29,.062);
    }
    let active=0;
    for(let index=0;index<pieces.length;index++){
      const part=pieces[index];
      const age=t-part.start;
      if(age<0)continue;
      const d=drag(age,part.dragK);
      p.copy(part.origin).addScaledVector(part.velocity,d);
      p.y-=4.905*age*age;
      const floorY=baseAt(p.x,p.z);
      let spinTime=age,settle=0;
      if(p.y<floorY){
        if(s.water)continue;
        const penetration=floorY-p.y;
        const fall=penetration/max(2,9.81*age-part.velocity.y*exp(-age*part.dragK));
        settle=smooth(fall*2.5);
        p.y=floorY+part.size*(.28+abs(sin(fall*19))*exp(-fall*5));
        spinTime-=fall;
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
        if(part.size>.38){
          aimAtSurface(q,p.x,p.z);
          restRotation.premultiply(q);
        }
        pose.quaternion.slerp(restRotation,settle);
      }
      pose.scale.set(part.size,part.size*.45,part.size*part.scale);
      pose.updateMatrix();shards.setMatrixAt(active++,pose.matrix);
      if(s.blast&&age<1.88&&part.size>.38){
        // Residual fuel burns at the peeled tab, then gutters out on landing.
        trail.set(.65,-.51,.43).applyMatrix4(pose.matrix);
        const flame=part.size*(.67+.12*sin(31*age+index));
        fire.emit(trail,(1-settle)*clamp(1.6-age)*.88,flame,flame*1.68,
          part.spin+age,0,3,age*.6,index,.79-.32*age);
        // Fuel-smudged trails follow the individual tumbling panels.
        for(let j=1;j<=4;j++){
          const d=age-j*.059;
          if(d<0)continue;
          trail.copy(part.origin).addScaledVector(part.velocity,drag(d,part.dragK));
          trail.y-=4.905*d*d;
          if(trail.y<baseAt(trail.x,trail.z))continue;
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
      const h=baseAt(p.x,p.z);
      if(p.y<h&&(s.water||p.y<h-3))continue;
      v.copy(item.vel).multiplyScalar(decay);v.y-=age*item.gravity;
      if(p.y<h){
        p.y=h+.022+abs(sin(age*23))*item.width*3;
        v.y=.46*sin(age*45);
      }
      const k=clamp((1-a)*1.731);
      if(s.water)streaks.emit(p,k*.83,v.x,v.y,v.z,item.width,.019,.79,1.11,1.28);
      else if(!s.pavement&&!s.blast&&!item.ember)streaks.emit(p,k*.8,v.x,v.y,v.z,item.width,.011,.068,.042,.018);
      else streaks.emit(p,k,v.x,v.y,v.z,item.width,item.ember?.003:.019,4.13,1.872*k,.142+.3*item.seed);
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
