// Wheel grooves are centimetres wide. The contact grid is 6.25 m and the
// landscape already needs all 16 WebGL 2 fragment samplers. Draw one batch
// of swept cross sections on the graded infield, using the land grain.
import * as T from './three.module.js';
import {fieldSurface,infield} from './field.js';
import {airport} from './airfields.js';
import {mainAxle} from './wheel-contact.js';

export const rutCapacity=8192;
const reach=320;
const vertex=`
attribute vec4 trackStart,trackEnd,pressure;
uniform float trackTime;
varying vec3 point;
varying vec4 groove;
varying float light;
void main(){
  if(trackTime<=pressure.z||distance(cameraPosition,vec3(trackStart.x,${airport.y}.,trackStart.y))>${reach+5}.){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  // Reveal the swept length on the sortie clock, including during replay.
  float f=position.y*clamp((trackTime-pressure.z)/max(.00001,pressure.w-pressure.z),0.,1.);
  vec4 contact=mix(trackStart,trackEnd,f);
  float load=mix(pressure.x,pressure.y,f);
  vec2 xz=contact.xy+contact.zw*position.x;
  point=vec3(xz.x,${airport.y}.003+position.z*load,xz.y);
  groove=vec4(position.x,load,contact.zw);
  light=cloudShadow(point)*sunlightAt(point);
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(point-cameraPosition),1.);
}`;

const fragment=`
varying vec3 point;
varying vec4 groove;
varying float light;
void main(){
  vec3 toEye=cameraPosition-point;
  float d=length(toEye);
  vec3 eye=toEye/d;
  float halfWidth=length(groove.zw);
  vec2 axis=groove.zw/halfWidth;
  vec4 chips=texture2D(earth,point.xz/5.83);
  float load=groove.y*(.9+.19*chips.g);
  // A tyre compacts the centre and rolls loose earth to both sides. The
  // berm is actual raised geometry. Resolve the shallow cut by shifting
  // its floor along the sightline, keeping the physical field intact.
  float u=groove.x+.088*(chips.r-.5);
  float hollow=1.-smoothstep(.21,.62,abs(u));
  u-=.16*load*hollow*dot(eye.xz,axis)/max(.38,eye.y);
  float r=abs(u);
  float bed=1.-smoothstep(.26,.63,r);
  float rim=1.-smoothstep(.0,.29,abs(r-.7));
  float wallSlope=load*sign(u)*(.76*(1.-smoothstep(.0,.24,abs(r-.44)))
              -.46*(1.-smoothstep(.0,.24,abs(r-.83))));
  float pixel=fwidth(u);
  vec2 tilt=-axis*wallSlope*(1.-smoothstep(.23,1.25,pixel));
  if(terrainNormals)tilt+=(chips.ba-.5)*(.32+.58*rim);
  vec3 normal=normalize(vec3(tilt.x,1.,tilt.y));
  vec3 earthTone=mix(vec3(.083,.059,.034),vec3(.139,.116,.052),rim);
  earthTone*=.85+.56*(chips.r-.38)-.42*bed*load;
  float sunlit=max(0.,dot(normal,sun))*light;
  if(terrainShadows)sunlit*=1.-bed*load*(1.-smoothstep(.05,.54,sun.y));
  float ao=terrainOcclusion?1.-.47*bed*load:1.;
  vec3 lit=earthTone*(ambient*.74*ao+sunlight*sunlit);
  if(terrainRoughness){
    float shine=pow(max(0.,dot(normal,normalize(eye+sun))),mix(18.,92.,bed));
    lit+=sunlight*sunlit*shine*(.009+.088*storm*bed);
  }
  float alpha=(.52+.46*load)*(1.-smoothstep(.58,.97,r));
  alpha*=(1.-smoothstep(.57,2.4,pixel))*(1.-smoothstep(122.,${reach}.,d));
  gl_FragColor=vec4(atmosphere(lit,point),alpha);
  #include <colorspace_fragment>
}`;

// Axle centres in the airframe's horizontal frame, plus the width of
// disturbed soil on either side of each tyre.
const wheels=[-1.177,1.177,0];
const soft=(x,z)=>infield(x,z)&&fieldSurface(x,z)==='grass';
const unit=x=>Math.max(0,Math.min(1,x));

export function wheelRuts(scene,uniforms,common,shadows){
  const geo=new T.InstancedBufferGeometry(),vertices=[],indices=[];
  // Cross sections share exact endpoints through turns. The two outer
  // crests rise above the flattened floor of each wheel path.
  for(const x of [-1,-.7,-.49,.49,.7,1]){
    const i=vertices.length/3,h=Math.abs(x)===.7?.022:0;
    vertices.push(x,0,h,x,1,h);
    if(i)indices.push(i-2,i-1,i,i,i-1,i+1);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setIndex(indices);
  const fields=['trackStart','trackEnd','pressure'].map(name=>{
    const field=new T.InstancedBufferAttribute(new Float32Array(rutCapacity*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(name,field);
    return field;
  });
  const [start,end,pressure]=fields;
  const trackTime={value:0};
  const mat=new T.ShaderMaterial({uniforms:{...uniforms,trackTime},
    vertexShader:common+shadows+vertex,fragmentShader:common+fragment,side:T.DoubleSide,
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1});
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Infield wheel ruts';
  mesh.frustumCulled=false;
  scene.add(mesh);
  const bounds=new T.Box3(),axis=new T.Vector3(),axle=new T.Vector3();
  const cursor=wheels.map(()=>({active:-1}));
  let serial,write,latest,previous;
  function reset(next){
    serial=next;write=geo.instanceCount=0;latest=previous=-Infinity;
    mesh.visible=false;
    bounds.makeEmpty();
    for(const c of cursor)c.active=-1;
  }
  reset(0);

  // Extend a nearly straight run in place. Cornering, a change in brake
  // pressure or a break in contact starts a fresh section.
  function roll(c,x,z,rx,rz,load,time){
    let i=c.active;
    if(i<0||Math.hypot(x-start.getX(i),z-start.getY(i))>2.5||
      Math.abs(rx*start.getW(i)-rz*start.getZ(i))>.035*(rx*rx+rz*rz)||
      Math.abs(load-pressure.getX(i))>.12){
      i=c.active=write;
      write=(write+1)%rutCapacity;
      geo.instanceCount=Math.min(rutCapacity,geo.instanceCount+1);
      start.setXYZW(i,c.x,c.z,c.rx,c.rz);
      pressure.setXYZW(i,c.load,load,c.time,time);
      bounds.min.y=bounds.max.y=airport.y;
    }else pressure.setXYZW(i,pressure.getX(i),load,pressure.getZ(i),time);
    end.setXYZW(i,x,z,rx,rz);
    bounds.min.x=Math.min(bounds.min.x,c.x,x);
    bounds.min.z=Math.min(bounds.min.z,c.z,z);
    bounds.max.x=Math.max(bounds.max.x,c.x,x);
    bounds.max.z=Math.max(bounds.max.z,c.z,z);
    for(const field of fields){
      // A skipped pass can leave ranges pending. Bound that queue too.
      if(field.updateRanges.length>=24){
        field.clearUpdateRanges();field.addUpdateRange(0,geo.instanceCount*4);
      }else field.addUpdateRange(i*4,4);
      field.needsUpdate=true;
    }
  }
  function record(f,time,wet){
    if(!f?.grounded||f.rebound||f.crashed||f.gear<.96||!f.pos||
      f.surface==='carrier'||f.surface==='water'||!infield(f.pos.x,f.pos.z)){
      previous=-Infinity;return;
    }
    const dt=time-previous;
    previous=time;
    if(f.forward)axis.copy(f.forward);
    else if(f.rot)axis.set(0,0,-1).applyQuaternion(f.rot);
    else axis.set(Math.sin(f.heading||0),0,-Math.cos(f.heading||0));
    const noseDown=axis.y*3.006<.067;
    axis.y=0;axis.normalize();
    mainAxle(f,axis,axle);
    // Subdivide even a fast touchdown, so a runway or taxi lane cannot
    // be bridged by a single strip after a slow render frame.
    for(let k=0;k<wheels.length;k++){
      const side=wheels[k],c=cursor[k],width=side?.26:.17;
      const x=side?axle.x-side*axis.z:f.pos.x+3.006*axis.x;
      const z=side?axle.z+side*axis.x:f.pos.z+3.006*axis.z;
      const rx=-axis.z*width,rz=axis.x*width;
      const flat=f.gearFailure==='tire'&&Math.sign(side)===f.gearSide;
      const load=unit(.46+.2*wet+.34*(f.brake||0)+.24*(f.touch||0)+(flat?.3:0))*(side?1:.68);
      const distance=Math.hypot(x-c.x,z-c.z);
      const follow=dt>0&&dt<=.32&&distance>.001&&distance<=dt*110+.38;
      const steps=follow?Math.ceil(distance/.46):1;
      for(let j=steps;j>0;j--){
        const px=j===1?x:c.x+(x-c.x)/j,pz=j===1?z:c.z+(z-c.z)/j;
        const t=j===1?time:c.time+(time-c.time)/j;
        const grass=(side!==0||noseDown)&&soft(px,pz);
        if(follow&&c.soft&&grass)roll(c,px,pz,rx,rz,load,t);
        else c.active=-1;
        c.x=px;c.z=pz;c.rx=rx;c.rz=rz;c.load=load;c.time=t;c.soft=grass;
      }
    }
  }
  return (camera,time,weather,f,enabled,epoch)=>{
    if(serial!==epoch)reset(epoch);
    trackTime.value=time;
    if(time>latest){
      if(enabled)record(f,time,unit(weather.rain??weather.storm??0));
      else previous=-Infinity;
      latest=time;
    }
    mesh.visible=enabled&&geo.instanceCount>0&&bounds.distanceToPoint(camera.position)<reach;
  };
}
