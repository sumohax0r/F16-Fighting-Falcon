import * as T from './three.module.js';

const capacity=24;
function createFlash(scene){
  const quad=new T.PlaneGeometry(2,2),geo=new T.InstancedBufferGeometry();
  geo.setIndex(quad.index);geo.setAttribute('position',quad.attributes.position);
  function attribute(name){
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    geo.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
    return a;
  }
  const center=attribute('anchor'),axis=attribute('axis'),heat=attribute('heat');
  // Two scales of the same small, filtered field break up the cooling edges.
  const pixels=new Uint8Array(32*32);
  let seed=129;
  for(let i=0;i<pixels.length;i++)pixels[i]=(seed=Math.imul(seed,1664525)+1013904223)>>>24;
  const grain=new T.DataTexture(pixels,32,32,T.RedFormat);
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  grain.minFilter=grain.magFilter=T.LinearFilter;grain.needsUpdate=true;
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{grain:{value:grain}},
    vertexShader:`
      attribute vec4 anchor,axis,heat;
      varying vec2 disc,flow;
      varying vec3 burn;
      void main(){
        vec4 p=viewMatrix*vec4(anchor.xyz,1.);
        vec2 dir=(mat3(viewMatrix)*axis.xyz).xy;
        disc=position.xy;
        p.xy+=anchor.w*(disc+axis.w*dir*dot(dir,disc));
        flow=disc*.079+heat.w-dir*heat.x*.09;
        burn=vec3(heat.xy,heat.z*smoothstep(.45,2.1,-p.z));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D grain;
      varying vec2 disc,flow;
      varying vec3 burn;
      void main(){
        float r=dot(disc,disc);
        if(r>=1.)discard;
        float roll=texture2D(grain,flow).r-.5;
        float fine=texture2D(grain,flow*3.7+.06*roll).r-.5;
        float body=(1.-r)*(1.+(.65*roll+.38*fine)*(.36+burn.x));
        float temp=body+.40*burn.y-.83*burn.x;
        vec3 fire=mix(vec3(1.14,.038,.002),vec3(5.1,1.04,.04),smoothstep(.09,.73,temp));
        fire=mix(fire,vec3(10.,7.4,3.6),smoothstep(.76,1.18,temp));
        gl_FragColor=vec4(fire,burn.z*smoothstep(.02,.84,body-.29*burn.x));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  mesh.name='Airframe impact flash';mesh.frustumCulled=false;mesh.renderOrder=9;scene.add(mesh);
  const V=()=>new T.Vector3(),n=V(),u=V(),v=V(),p=V();
  const lobes=Array.from({length:capacity},()=>({pos:V(),vel:V(),dir:V(),age:0,life:0}));
  let next=0;
  function burst(pos,vel,normal,power,random){
    n.copy(normal).normalize();
    if(!n.lengthSq())n.set(0,1,0);
    if(Math.abs(n.y)<.9)u.set(0,1,0);else u.set(1,0,0);
    u.cross(n).normalize();v.crossVectors(n,u);
    const count=Math.floor(7*power),phase=random()*2*Math.PI;
    for(let i=0;i<=count;i++){
      const b=lobes[next++%capacity],core=i===0;
      b.pos.copy(pos);b.vel.copy(vel);b.dir.copy(n);
      if(!core){
        const a=phase+(i+random()*.6)*2*Math.PI/count,spread=.55+random()*2;
        b.dir.addScaledVector(u,spread*Math.cos(a)).addScaledVector(v,spread*Math.sin(a)).normalize();
      }
      b.core=core?1:0;b.seed=random();b.age=0;
      b.life=.046+power*(core?.079:.14+random()*.085);
      b.reach=power*(core?.39:1.2+random()*2.1);
      b.radius=power*(core?1.93:.68+random()*.62);
      b.alpha=(.52+power*.48)*(core?1:.64);
    }
    step(0);
  }
  function step(dt){
    let i=0;
    for(const b of lobes){
      if((b.age+=dt)>=b.life)continue;
      // Integrate drag from the frozen hit pose, independent of frame rate.
      const t=b.age/b.life,spread=1-Math.exp(-4*t);
      p.copy(b.pos).addScaledVector(b.vel,-Math.expm1(-2.5*b.age)/2.5)
        .addScaledVector(b.dir,.04+b.reach*spread);
      center.setXYZW(i,p.x,p.y,p.z,b.radius*(.13+.23*b.core+.84*spread));
      axis.setXYZW(i,b.dir.x,b.dir.y,b.dir.z,b.core?.13:.77);
      heat.setXYZW(i,t,b.core,b.alpha*(1-t*t),b.seed);i++;
    }
    mesh.visible=i>0;geo.instanceCount=i;
    if(i)center.needsUpdate=axis.needsUpdate=heat.needsUpdate=true;
  }
  function reset(){
    for(const b of lobes)b.life=b.age=0;
    next=geo.instanceCount=0;mesh.visible=false;
  }
  return {burst,step,reset,mesh};
}

export function damageFlash(scene){
  let flash;
  return {
    burst(...args){(flash??=createFlash(scene)).burst(...args)},
    step(dt){if(flash?.mesh.visible)flash.step(dt)},
    reset(){flash?.reset()}
  };
}
