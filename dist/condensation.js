import * as T from './three.module.js';
import {clamp} from './flight.js';
import {stationAt,upper} from './wing.js';

// Reuse one cambered surface for all the layers. Concentrate sections
// at the nose where the airfoil and the pressure gradient change fastest.
const layers=5;
function sheet(){
  const pos=[],tex=[],idx=[];
  const bands=20,rows=18;
  for(const side of [-1,1]){
    for(let i=0;i<=bands;i++){
      const x=.79+3.73*i/bands;
      const section=stationAt(x);
      for(let j=0;j<=rows;j++){
        const u=j<=13?.5*(1-Math.cos(Math.PI*j/13)):1+(j-13)*.161;
        const z=section[1]+u*(section[2]-section[1]);
        const h=upper(section,u);
        const n=pos.length/3;
        pos.push(x*side,h,z);
        tex.push(i/bands,u);
        if(i*j)idx.push(n-rows-2,n-rows-1,n,n-rows-2,n,n-1);
      }
    }
  }
  const geo=new T.InstancedBufferGeometry();
  geo.instanceCount=layers;
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('st',new T.Float32BufferAttribute(tex,2));geo.setIndex(idx);
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,.4,2),6.4);
  return geo;
}
const shared=`
precision highp sampler3D;
uniform sampler3D volume;
uniform float clock,wind,pressure,loss,roll,shear;
uniform vec3 tint,sun,key;
varying vec3 coord,loc,peak;
varying float strength,silver;
`;
const vertexShader=shared+`
attribute vec2 st;
void main(){
  float span=st.x,u=st.y,level=(float(gl_InstanceID)+.5)/${layers}.0-.03125;
  float s=sign(position.x);
  float g=clamp(pressure*(1.+.117*s*roll),0.,1.);
  // The pressure minima migrate independently on the two wings. Carry
  // each disturbance aft instead of moving the entire cloud in unison.
  float age=clock-.39*u;
  float surge=sin(6.77*age+1.61*s+1.39*span);
  float ripple=sin(17.81*age+4.72*span-2.17*s);
  float billow=cos(11.46*age+2.57*s+3.74*span);
  float pulse=.871+.083*surge+.058*ripple+.036*billow;
  peak=vec3(.268+.081*g+.043*surge+.019*ripple+.026*s*roll,
    .244+.036*billow+.024*ripple,.69+.33*g+.07*surge);
  float offset=(span-peak.x)/peak.z;
  float bell=exp(-9.62*offset*offset)*smoothstep(.01,.13,span)*(1.-smoothstep(.72,.975,span));
  float onset=smoothstep(.0,.12,u);
  float downstream=smoothstep(.39,1.47,u);
  float roof=onset*(1.-smoothstep(peak.y,1.08,u));
  float flutter=.023*sin(clock*23.-u*15.+15.*span)+.029*billow;
  // The inner edge crests over the leading-edge root extension. At the
  // wing itself the first layer starts a few millimetres from the skin.
  float crown=.102*(1.-smoothstep(.925,1.49,abs(position.x)))*(1.-smoothstep(.36,.93,u));
  float thickness=(.015+(.129+.328*g)*pulse*roof*bell)*g;
  vec3 p=position;
  p.y+=.003+crown+level*thickness+flutter*level*onset*g*bell;
  p.y+=downstream*(.11+.12*level+flutter*1.72)+max(0.,u-1.)*shear;
  p.x+=s*(downstream*(.07+.075*level+.036*ripple)+level*bell*roof*.075*billow);
  coord=vec3(st,level);loc=p;
  strength=g*pulse*smoothstep(.003,.142,span)*(1.-smoothstep(.74,.976,span));
  vec4 eye=modelViewMatrix*vec4(p,1.);
  float toward=max(0.,dot(normalize(eye.xyz),mat3(viewMatrix)*sun));
  silver=toward*toward*toward;
  silver*=silver;
  gl_Position=projectionMatrix*eye;
}`;
const fragmentShader=shared+`
void main(){
  float u=coord.y,span=coord.x,level=coord.z;
  float detail=1.-smoothstep(.009,.032,fwidth(span));
  if(strength<.004||(loss>5.5&&loc.x>0.)||(loss>3.5&&loc.x< -2.82)||(loss>2.5&&loc.x>3.74))discard;
  vec3 uvw=vec3(loc.x*.237,loc.y*.42+.2,loc.z*.113-wind);
  vec4 flow=textureLod(volume,uvw,0.);
  vec4 fine=vec4(.5);
  if(detail>0.){
    vec4 grain=textureLod(volume,uvw*vec3(3.74,2.43,1.59)+flow.bga*.14,0.);
    fine=mix(fine,grain,detail);
  }
  float drift=dot(flow.rgb,vec3(.57,.18,.25))-.5;
  float humid=drift+.36*(fine.g-.5)+.22*(fine.a-.5);
  float downstream=u-peak.y;
  float across=(span-peak.x+.16*(flow.a-.5)+.071*(fine.b-.5)+.069*downstream)/peak.z;
  float along=downstream+.189*(flow.g-.5)+.069*(fine.a-.5);
  // A dense oval over the forward chord, then a widening fan of droplets
  // whose edges erode into wisps. Leave the roots and tips transparent.
  float distance2=across*across*16.8+along*along*(along<0.?29.:10.6);
  float core=exp(-distance2);
  float sheet=exp(-distance2*.59)*smoothstep(-.31,.11,humid-.082*distance2);
  float roof=1.-smoothstep(.105,1.,level+.074*distance2-.47*humid);
  float vapour=(.766*core+.518*sheet)*roof*smoothstep(.005,.131,u+.15*humid);
  float tail=smoothstep(.26,.68,u)*(1.-smoothstep(.63,1.63,u-.47*humid));
  float filament=smoothstep(-.092,.211,humid+.105*detail*sin(89.*span-4.3*u+drift*10.));
  float wake=tail*(.016+.29*filament)*exp(-12.3*across*across)*(1.-level*.82);
  float veil=clamp(.85+2.08*humid,.077,1.27);
  float optical=(vapour+wake)*strength*veil;
  // Preserve the integrated optical depth as the sample count changes.
  // Backlit drops pick up a bright rim along the thinning outer billows.
  float alpha=1.-exp(-(.458*8./${layers}.0)*optical);
  if(alpha<.0015)discard;
  float rim=(1.-core)*(.36+.64*level);
  vec3 scattered=tint*(.722+.236*level+.075*fine.r+.075*flow.b);
  scattered+=key*(.032+.19*silver)*rim;
  gl_FragColor=vec4(scattered,alpha);
  #include <colorspace_fragment>
}`;

// Short-lived ribbons advect away from the swept trailing edge. History
// is stored in world space so a fragment can visibly separate in a turn.
function wake(scene,uniforms){
  const count=14,segments=15,p=new Float32Array(count*segments*6),st=new Float32Array(count*segments*6);
  // Group ribbons by age so retired sections leave the draw range
  // together. Only the live prefix needs to be uploaded.
  const idx=[],stride=count*2;
  for(let i=1;i<segments;i++)for(let k=0;k<count;k++){
    const n=i*stride+2*k;
    idx.push(n-stride,n-stride+1,n,n-stride+1,n,n+1);
  }
  const g=new T.BufferGeometry();
  const fields=[new T.BufferAttribute(p,3),new T.BufferAttribute(st,3)];
  g.setAttribute('position',fields[0].setUsage(T.DynamicDrawUsage));
  g.setAttribute('life',fields[1].setUsage(T.DynamicDrawUsage));
  g.setIndex(idx);
  const mat=new T.ShaderMaterial({transparent:true,forceSinglePass:true,side:T.DoubleSide,depthWrite:false,uniforms,
    vertexShader:`attribute vec3 life;
    varying vec3 flow;
    void main(){flow=life;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 flow;
    uniform vec3 tint;
    void main(){
      float edge=1.-smoothstep(.04,1.,abs(flow.x));
      gl_FragColor=vec4(tint,flow.z*edge*edge*(1.-smoothstep(.02,.92,flow.y)));
      #include <colorspace_fragment>
    }`});
  const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;scene.add(mesh);
  const v=()=>new T.Vector3(),drift=v(),tmp=v();
  const streams=Array.from({length:count},(_,k)=>{
    const x=1.37+.265*Math.floor(k/2),row=stationAt(x);
    return {x,side:k%2?1:-1,y:upper(row,1)+.125,z:row[2]-.25};
  });
  const history=Array.from({length:segments},()=>({
    span:v(),life:0,points:Array.from({length:count},v),weight:new Float32Array(count)
  }));
  let prev=-1,origin=null,n=0;
  return (jet,f,visible)=>{
    const t=f.time,dt=t-prev;
    if(!visible||f!==origin||dt<0||dt>.16)n=0;
    origin=f;prev=t;
    if(!visible){mesh.visible=false;return}
    if(!dt&&n)return;
    const duration=Math.min(.118,18/Math.max(120,f.speed));
    history.unshift(history.pop());
    n=Math.min(n+1,segments);
    const first=history[0];
    first.life=0;
    first.span.set(1,0,0).applyQuaternion(jet.quaternion);
    drift.set(0,dt*1.45,0).applyQuaternion(jet.quaternion).addScaledVector(f.forward,dt*f.speed*.59);
    for(let k=0;k<count;k++){
      const {x,y,z,side}=streams[k];
      const pulse=clamp(.31+.52*Math.sin(x*15.43+t*17+side)+.32*Math.cos(x*11.3-t*26.71));
      const offset=x-1.97-.119*Math.sin(6.77*t+1.61*side);
      const lost=side<0?f.losses>=4&&x>=2.82:f.losses>=6;
      first.weight[k]=lost?0:.071*Math.exp(-2.13*offset*offset)*f.vapor*pulse;
      first.points[k].set(x*side,y+.035*pulse,z).applyQuaternion(jet.quaternion).add(f.pos);
    }
    mesh.visible=n>1;
    if(!mesh.visible)return;
    let j=0;
    for(let i=0;i<n;i++){
      const row=history[i],span=row.span;
      if(i)row.life+=dt/duration;
      // Terminate the strip downstream at zero opacity. Folding expired
      // vertices back onto the wing doubles the tail during banking.
      if(row.life>=.92)n=i+1;
      const width=.111+Math.min(row.life,1)*.22;
      for(let k=0;k<count;k++){
        const point=row.points[k];
        if(i)point.add(drift).addScaledVector(span,streams[k].side*dt*.75);
        for(let s=-1;s<=1;s+=2){
          tmp.copy(point).addScaledVector(span,width*s).toArray(p,j);
          st[j++]=s;st[j++]=row.life;st[j++]=row.weight[k];
        }
      }
    }
    g.setDrawRange(0,(n-1)*count*6);
    for(const field of fields){
      field.clearUpdateRanges();
      field.addUpdateRange(0,j);
      field.needsUpdate=true;
    }
  };
}
export function condensation(scene,map){
  const u={volume:{value:map},sun:{value:new T.Vector3()},key:{value:new T.Color()},
    clock:{value:0},wind:{value:0},pressure:{value:0},loss:{value:0},
    roll:{value:0},shear:{value:0},tint:{value:new T.Color()}};
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms:u,vertexShader,fragmentShader});
  const mist=new T.Mesh(sheet(),mat);scene.add(mist);
  const shed=wake(scene,u);
  return (jet,f,w)=>{
    mist.visible=!f.crashed&&f.vapor>.008&&f.losses<7;
    if(mist.visible){
      mist.position.copy(f.pos);mist.quaternion.copy(jet.quaternion);
      u.roll.value=f.roll;
      u.pressure.value=f.vapor;
      u.shear.value=.4*f.aoa;
      u.clock.value=f.time;
      u.wind.value=f.distance*.00195+f.time*.097;
      u.loss.value=f.losses;
      if(w.sun)u.sun.value.copy(w.sun);
      u.key.value.copy(w.sunlight);
      u.tint.value.copy(w.ambient).multiplyScalar(1.23);
      u.tint.value.r+=.38*w.sunlight.r;u.tint.value.g+=.38*w.sunlight.g;u.tint.value.b+=.38*w.sunlight.b;
    }
    shed(jet,f,mist.visible);
  };
}
