import * as T from './three.module.js';

const capacity=192;
const vertexShader=`
attribute vec4 head,trail;
varying vec2 st;
varying float heat,fade;
void main(){
  vec4 p=modelViewMatrix*vec4(head.xyz,1.);
  vec3 v=mat3(modelViewMatrix)*trail.xyz;
  vec2 motion=v.xy-p.xy*v.z/min(-.01,p.z);
  float run=length(motion);
  vec2 axis=run>.0001?motion/run:vec2(1.,0.);
  float radius=max(head.w,-p.z*.00145);
  st=vec2(.5+.5*position.x,position.y);
  p.xy+=axis*(radius*position.x-min(3.2,run)*(1.-st.x))
       +vec2(-axis.y,axis.x)*radius*st.y;
  gl_Position=projectionMatrix*p;
  heat=trail.w;
  fade=smoothstep(.5,2.5,-p.z)*sqrt(head.w/radius);
}`;
const fragmentShader=`
varying vec2 st;
varying float heat,fade;
void main(){
  float t=st.x;
  float edge=abs(st.y)*(1.9-t);
  float core=1.-smoothstep(.05,.47,edge);
  float glow=1.-smoothstep(.12,1.,edge);
  float hot=heat*t*core;
  vec3 tint=mix(vec3(1.,.077,.004),vec3(1.,.95,.61),hot*hot);
  float alpha=(.38*glow+1.18*core)*t*(1.-smoothstep(.79,1.,t));
  gl_FragColor=vec4(tint,alpha*fade*heat);
  #include <colorspace_fragment>
}`;

function createStreaks(scene){
  const geometry=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);
  geometry.setIndex(quad.index);geometry.setAttribute('position',quad.attributes.position);
  function attribute(name){
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    geometry.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
    return a;
  }
  const head=attribute('head'),trail=attribute('trail');
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
  }));
  mesh.name='Airframe sparks';mesh.frustumCulled=false;mesh.renderOrder=18;scene.add(mesh);
  const V=()=>new T.Vector3(),p=V(),v=V();
  const pool=Array.from({length:capacity},()=>({origin:V(),launch:V(),frame:V(),life:0}));
  let next=0,live=false;
  function reset(){
    for(const s of pool)s.life=0;
    next=geometry.instanceCount=0;mesh.visible=live=false;
  }
  mesh.visible=false;geometry.instanceCount=0;
  function burst(pos,vel,normal,power,random){
    // Keep the local coordinates small even on the far side of the map.
    if(!live)mesh.position.copy(pos);
    const count=5+Math.round(45*power);
    for(let i=0;i<count;i++){
      const s=pool[next++%capacity],shard=random()<.08+.17*power;
      const y=2*random()-1,r=Math.sqrt(1-y*y),angle=random()*Math.PI*2;
      v.set(r*Math.cos(angle),y,r*Math.sin(angle));
      v.addScaledVector(normal,.1-2*Math.min(0,v.dot(normal))).normalize();
      s.age=.012*random();
      s.origin.copy(pos).sub(mesh.position).addScaledVector(vel,-s.age);
      s.frame.copy(vel);
      s.launch.copy(vel).addScaledVector(v,(6+power*50)*(.3+.7*random()));
      s.drag=shard?.37+.55*random():1.3+2.2*random();
      s.life=(shard?.65+.8*random():.18+.46*random())*(.52+.48*power);
      s.width=(shard?.044:.017)*(.78+.81*random());
      s.exposure=(shard?.034:.016)*(.68+.57*random());
    }
    live=true;
  }
  function step(dt){
    if(!live)return;
    let n=0;
    for(const s of pool){
      if(!s.life)continue;
      const age=s.age+=dt;
      if(age>=s.life){s.life=0;continue}
      // Solve linear drag with gravity at this age. Only the velocity
      // relative to the launching aircraft should stretch the hot trail.
      const retain=Math.exp(-s.drag*age),run=(1-retain)/s.drag;
      p.copy(s.origin).addScaledVector(s.launch,run);
      p.y-=9.81*(age-run)/s.drag;
      v.copy(s.launch).multiplyScalar(retain).sub(s.frame);
      v.y-=9.81*run;
      v.multiplyScalar(Math.min(age,s.exposure));
      const heat=1-age/s.life;
      head.setXYZW(n,p.x,p.y,p.z,s.width*(.56+.44*heat));
      trail.setXYZW(n++,v.x,v.y,v.z,heat);
    }
    geometry.instanceCount=n;mesh.visible=live=n>0;
    if(n)for(const a of [head,trail]){
      a.clearUpdateRanges();a.addUpdateRange(0,n*4);a.needsUpdate=true;
    }
  }
  return {burst,step,reset};
}

export function damageStreaks(scene){
  let streaks;
  return {
    burst(...args){(streaks??=createStreaks(scene)).burst(...args)},
    step(dt){streaks?.step(dt)},
    reset(){streaks?.reset()}
  };
}
