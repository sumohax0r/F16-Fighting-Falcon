// Four independent facades per tower. Each texel is one patch in the
// wall's horizontal / vertical coordinates. The caller supplies pane centers.
import * as T from './three.module.js';

const patches=4,life=3.6,burst=72,capacity=48;
export const glassGLSL=`
uniform highp sampler2D glassDamage;
float shattered(float glassId,vec3 worldPosition,vec3 outwardNormal){
  if(glassId<0. || abs(outwardNormal.y)>.5)return 0.;
  bool side=abs(outwardNormal.x)>abs(outwardNormal.z);
  int face=side?(outwardNormal.x>0.?1:0):(outwardNormal.z>0.?3:2);
  vec2 pane=vec2(side?worldPosition.z:worldPosition.x,worldPosition.y);
  int id=int(glassId+.5),width=textureSize(glassDamage,0).x;
  ivec2 patchStart=ivec2(id%width,(4*(id/width)+face)*${patches});
  for(int i=0;i<${patches};i++){
    vec4 hole=texelFetch(glassDamage,patchStart+ivec2(0,i),0);
    if(hole.z==0.)break;
    vec2 delta=(pane-hole.xy)*vec2(.74,1.);
    if(dot(delta,delta)>hole.z*hole.z)continue;
    vec3 p=fract(vec3(pane.xyx)*vec3(.1031,.103,.0973)+hole.w);
    p+=dot(p,p.yzx+33.33);
    float edge=.38+.62*fract((p.x+p.y)*p.z);
    if(dot(delta,delta)<edge*hole.z*hole.z)return 1.;
  }
  return 0.;
}`;

// Repeat each launch record for a whole burst. Stable per-shard seeds keep
// trajectories unchanged when earlier bursts expire or the tape rewinds.
function shards(parent){
  const geo=new T.InstancedBufferGeometry();
  // A clipped corner and two broken points. Only perimeter edges catch
  // light. The third triangle's shared diagonals stay optically continuous.
  const a=[-.45,-.38,0],b=[.36,-.29,0],c=[.53,-.09,0],d=[-.2,.71,0],e=[-.42,.17,0];
  geo.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...c,...d,...e,...a,...c,...e],3));
  geo.setAttribute('rim',new T.Float32BufferAttribute([
    1,0, 0,0, 0,1,  1,0, 0,0, 0,1,  0,1, 1,1, 0,1
  ],2));
  for(const key of ['origin','wall','limits'])
    geo.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4,false,burst).setUsage(T.DynamicDrawUsage));
  const mat=new T.ShaderMaterial({
    uniforms:{clock:{value:0}},side:T.DoubleSide,
    vertexShader:`
    uniform float clock;
    attribute vec4 origin,wall,limits;
    attribute vec2 rim;
    varying vec2 edges;
    varying vec3 tint;
    void main(){
      float id=float(gl_InstanceID%${burst})+wall.w;
      vec4 r=fract(sin(id*vec4(3.17,9.51,4.81,1.97))*43758.5453);
      vec2 n=wall.xy,u=vec2(-n.y,n.x);
      float a=r.x*6.2831853;
      vec2 offset=vec2(cos(a)*1.32,sin(a))*sqrt(r.y)*wall.z*.8;
      vec3 p=origin.xyz;
      p.xz+=u*(clamp(dot(p.xz,u)+offset.x,limits.x,limits.y)-dot(p.xz,u));
      p.y=clamp(p.y+offset.y,limits.z,limits.w);
      // Fine chips lead the pressure front. Broad pieces release last
      // and tumble slowly, with thin splinters between the two.
      float kind=mod(float(gl_InstanceID),6.);
      float chip=1.-step(2.,kind),plate=step(5.,kind);
      float t=clock-origin.w-.085*r.y-.11*plate;
      if(t<0.){gl_Position=vec4(2.,2.,2.,1.);return;}
      float resistance=1.55+.85*chip-.42*plate;
      float travel=(1.-exp(-resistance*t))/resistance;
      p.xz+=n*(.15+travel*(5.+15.*r.z+9.*chip))+u*travel*(r.w-.5)*13.;
      p.y+=travel*(r.x*11.-3.)-4.9*t*t;
      float spin=t*(7.+18.*r.w)*(1.+.55*chip-.55*plate);
      vec2 size=chip>.5?vec2(.19,.27):plate>.5?vec2(1.12,1.4):vec2(.29,1.);
      vec2 sheet=position.xy*size*(.68+.55*r.z)*(1.-smoothstep(1.95,${life},t));
      // Rotate in the wall plane, then pitch about its horizontal axis.
      float roll=a+t*(r.x-.5)*9.;
      sheet=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*sheet;
      vec3 normal=vec3(n.x*cos(spin),-sin(spin),n.y*cos(spin));
      vec3 vertex=p;
      vertex.xz+=u*sheet.x+n*sheet.y*sin(spin);
      vertex.y+=sheet.y*cos(spin);
      vec3 view=normalize(cameraPosition-p);
      float sky=smoothstep(-.12,.28,reflect(-view,normal).y);
      tint=mix(vec3(.052,.105,.14),vec3(.53,.78,.96),sky);
      tint+=pow(1.-min(1.,abs(dot(view,normal))),4.)*.76;
      edges=rim;
      gl_Position=p.y<limits.z-1.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vertex,1.);
    }`,
    fragmentShader:`
    varying vec3 tint;
    varying vec2 edges;
    void main(){
      float edge=1.-smoothstep(0.,.085,min(edges.x,edges.y));
      gl_FragColor=vec4(tint+edge*vec3(.27,.63,.59),1.);
      #include <colorspace_fragment>
    }`
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Falling window glass';
  mesh.visible=mesh.frustumCulled=false;
  parent.add(mesh);
  let start=0,end=0;
  return (time,events,head)=>{
    mat.uniforms.clock.value=time;
    let first=head;
    while(first>0&&head-first<capacity&&events[first-1].time>time-life)first--;
    if(first===start&&head===end)return;
    start=first;end=head;
    mesh.visible=head>first;
    geo.instanceCount=(head-first)*burst;
    const {origin,wall,limits}=geo.attributes;
    for(let i=first;i<head;i++){
      const {b,x,y,z,nx,nz,time,radius,seed,half}=events[i],j=i-first;
      origin.setXYZW(j,x,y,z,time);
      wall.setXYZW(j,nx,nz,radius,seed);
      const mid=-nz*b.x+nx*b.z;
      limits.setXYZW(j,mid-half+.3,mid+half-.3,b.bottom+1,b.eaves-.5);
    }
    origin.needsUpdate=wall.needsUpdate=limits.needsUpdate=true;
  };
}

export function createGlass(parent,buildings){
  const count=buildings.reduce((size,b)=>Math.max(size,b.glassId+1),1);
  // The city survey is fixed. Index each facade in the flight cells
  // touched by its 96 m broad phase, in survey order so simultaneous
  // hits and the 48 most recent shard launches replay identically.
  const cells=new Map(),range=96,cell=128;
  for(const b of buildings){
    const x0=Math.floor((b.x-range)/cell),x1=Math.floor((b.x+range)/cell);
    const z0=Math.floor((b.z-range)/cell),z1=Math.floor((b.z+range)/cell);
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){
      const key=i*65536+j,near=cells.get(key);
      if(near)near.push(b);
      else cells.set(key,[b]);
    }
  }
  const width=Math.min(count,2048),height=4*patches*Math.ceil(count/width);
  const data=new Float32Array(width*height*4);
  const texture=new T.DataTexture(data,width,height,T.RGBAFormat,T.FloatType);
  texture.needsUpdate=true;
  const events=[],draw=shards(parent);
  let head=0;
  function apply(e,on){
    if(on)data.set([e.along,e.y,e.radius,e.seed],e.index);
    else data.fill(0,e.index,e.index+4);
  }
  function update(time){
    const before=head;
    while(head&&events[head-1].time>time+.0001)apply(events[--head],false);
    while(head<events.length&&events[head].time<=time+.0001)apply(events[head++],true);
    if(before!==head)texture.needsUpdate=true;
    draw(time,events,head);
  }
  function reset(){
    events.length=head=0;
    data.fill(0);texture.needsUpdate=true;
    draw(0,events,0);
  }
  function hit(b,axis,sign,offset,y,power,time){
    const X=b.dx??1,Z=b.dz??0;
    const nx=sign*(axis?X:-Z),nz=sign*(axis?Z:X);
    const half=axis?b.d:b.w,reach=axis?b.w:b.d;
    const u=Math.max(-half,Math.min(half,offset))*sign*(axis?1:-1);
    const x=b.x+reach*nx-u*nz,z=b.z+reach*nz+u*nx;
    const side=Math.abs(nx)>Math.abs(nz);
    const face=side?(nx>0?1:0):(nz>0?3:2),along=side?z:x;
    const row=(4*Math.floor(b.glassId/width)+face)*patches;
    let index=(row*width+b.glassId%width)*4;
    for(let i=0;i<patches;i++,index+=width*4){
      const r=data[index+2];
      if(r){
        if(((along-data[index])*.74)**2+(y-data[index+1])**2<r*r)return 0;
        continue;
      }
      const untiledIndex=((face*patches+i)*count+b.glassId)*4;
      const e={time,index,b,nx,nz,x,y,z,along,half,
        radius:6+power*13,seed:(untiledIndex%997+1)/997};
      events.push(e);apply(e,true);head++;
      return 1;
    }
    return 0;
  }
  function buzz(f,time){
    if(f.grounded||!(f.speed>105)||(events.length&&time<events.at(-1).time))return 0;
    if(head<events.length)update(time);
    const {x,y,z}=f.pos,near=cells.get(Math.floor(x/cell)*65536+Math.floor(z/cell));
    if(!near)return 0;
    const flow=Math.min(1,(f.speed-105)/230),reach=9+32*flow;
    let count=0;
    for(const b of near){
      if(Math.abs(x-b.x)>range||Math.abs(z-b.z)>range)continue;
      const X=b.dx??1,Z=b.dz??0;
      const u=(x-b.x)*X+(z-b.z)*Z,v=(z-b.z)*X-(x-b.x)*Z;
      const dx=Math.abs(u)-b.w,dz=Math.abs(v)-b.d;
      if(b.destroyed||dx>reach||dz>reach||y<b.bottom||y>b.eaves+reach)continue;
      const height=Math.min(b.eaves-1,Math.max(b.bottom+1,y));
      const distance=Math.hypot(Math.max(dx,0),Math.max(dz,0),y-height);
      if(distance>reach)continue;
      const power=(.45+.55*flow)*(1-.65*distance/reach);
      if(dx>=0&&dz<=5)count+=hit(b,true,u>0?1:-1,v,height,power,time);
      if(dz>=0&&dx<=5)count+=hit(b,false,v>0?1:-1,u,height,power,time);
    }
    if(count)texture.needsUpdate=true;
    return count;
  }
  return {uniforms:{glassDamage:{value:texture}},update,reset,buzz};
}
