import * as T from './three.module.js';

// A pair of filtered noise fields for the rolling edges and finer wisps.
function grain(){
  const bytes=new Uint8Array(32*32*2);
  let seed=32167;
  for(let i=0;i<bytes.length;i++){
    seed=Math.imul(seed,1664525)+1013904223|0;
    bytes[i]=seed>>>24;
  }
  const map=new T.DataTexture(bytes,32,32,T.RGFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

const vertexShader=`
  attribute vec4 origin,motion,kick;
  varying vec4 state;
  varying vec2 disc,flow;
  void main(){
    float t=origin.w,h=motion.w,seed=kick.w;
    // Integrate drag from the release pose. Hot smoke rises as it slows.
    float slip=1.-exp(-8.*t),coast=.125*slip;
    vec3 p=origin.xyz+(motion.xyz+kick.xyz)*coast;
    p.y+=(.6+4.6*h)*(t-coast);
    vec4 eye=viewMatrix*vec4(p,1.);
    float radius=(.105+.13*h+(.38+1.13*h)*slip+(1.2+2.*h)*t)*(.82+.37*seed);
    // Stretch along projected slip, including perspective in the chase view.
    vec3 v=mat3(viewMatrix)*motion.xyz;
    vec2 drift=slip*(v.xy-eye.xy*v.z/min(-.1,eye.z));
    float speed=length(drift);
    vec2 axis=drift/max(.01,speed);
    disc=position.xy;
    eye.xy+=radius*disc+axis*dot(axis,disc)*min(12.,.016*speed);
    gl_Position=projectionMatrix*eye;
    float turn=seed*6.28+t*(seed*5.-2.5);
    float s=sin(turn),c=cos(turn);
    flow=mat2(c,s,-s,c)*disc*.082+vec2(seed,t*.17-seed);
    float age=t/(.38+1.02*h);
    float fade=smoothstep(1.6+radius,4.+2.*radius,-eye.z)*(1.-smoothstep(.22,1.,age));
    float burn=smoothstep(.42,.92,h)*(1.-smoothstep(.018,.092+.05*seed,t));
    state=vec4(h,burn,fade*(.38+.47*h),age);
  }`;

const fragmentShader=`
  uniform sampler2D grain;
  varying vec4 state;
  varying vec2 disc,flow;
  void main(){
    float r2=dot(disc,disc);
    if(r2>1.)discard;
    vec2 lobes=texture2D(grain,flow).rg-.5;
    vec2 fine=texture2D(grain,flow*4.1+lobes*.09).rg-.5;
    float n=.61*lobes.x+.27*lobes.y+.33*fine.x+.19*fine.y;
    float density=(1.-r2)*(1.+n);
    float alpha=state.z*smoothstep(.08,.9,density);
    float light=clamp(.51+.35*disc.y+.43*lobes.y+.21*fine.y,0.,1.);
    vec3 mist=vec3(.78,.87,.94)*(.63+.57*light);
    vec3 soot=vec3(.016,.017,.021)+vec3(.14,.15,.17)*light*light+.05*state.w;
    vec3 color=mix(mist,soot,smoothstep(.03,.54,state.x));
    // A yellow core breaks into orange tongues before cooling to soot.
    float fire=state.y*(density+.45*n);
    color=mix(color,vec3(2.45,.176,.008),smoothstep(.05,.47,fire));
    color=mix(color,vec3(8.,4.2,.63),smoothstep(.44,1.1,fire));
    gl_FragColor=vec4(color,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function createPlume(scene){
  const capacity=128,g=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);
  g.index=quad.index;g.setAttribute('position',quad.attributes.position);
  const fields=['origin','motion','kick'].map(name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4);
    g.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
    return a;
  });
  const [origin,motion,kick]=fields;
  const mesh=new T.Mesh(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,vertexShader,fragmentShader,uniforms:{grain:{value:grain()}}
  }));
  mesh.name='Damage plume';mesh.renderOrder=8;mesh.frustumCulled=false;
  scene.add(mesh);
  function reset(){mesh.visible=false;g.instanceCount=0}
  reset();
  function emit(pos,vel,normal,heat,random,age){
    if(g.instanceCount===capacity){
      for(const a of fields)a.array.copyWithin(0,4);
      g.instanceCount--;
    }
    const i=g.instanceCount++,speed=3+random()*5;
    origin.setXYZW(i,pos.x,pos.y,pos.z,age);
    motion.setXYZW(i,vel.x,vel.y,vel.z,heat);
    kick.setXYZW(i,normal.x*speed+3*random()-1.5,normal.y*speed+3*random()-1.5,
      normal.z*speed+3*random()-1.5,random());
    for(const a of fields)a.needsUpdate=true;
    mesh.visible=true;
  }
  function step(dt){
    if(!mesh.visible||dt<=0)return;
    // Compact surviving puffs in order so flames draw over their own soot.
    let count=0;
    for(let i=0;i<g.instanceCount;i++){
      const age=origin.getW(i)+dt;
      if(age>=.38+1.02*motion.getW(i))continue;
      if(count!==i)for(const a of fields)a.copyAt(count,a,i);
      origin.setW(count++,age);
    }
    origin.needsUpdate=true;
    if(count!==g.instanceCount)motion.needsUpdate=kick.needsUpdate=true;
    g.instanceCount=count;mesh.visible=count>0;
  }
  return {emit,step,reset};
}

export function damagePlume(scene){
  let plume;
  return {
    emit(pos,vel,normal,heat,random,age=0){
      if(age>=.38+1.02*heat)return;
      (plume??=createPlume(scene)).emit(pos,vel,normal,heat,random,age);
    },
    step(dt){plume?.step(dt)},
    reset(){plume?.reset()}
  };
}
