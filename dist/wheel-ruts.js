// Wheel grooves are centimetres wide. The contact grid is 6.25 m and the
// landscape already needs all 16 WebGL 2 fragment samplers. Draw one batch
// of swept cross sections following the terrain and the surveyed roads.
import * as T from './three.module.js';
import {fieldSurface,infield} from './field.js';
import {airport} from './airfields.js';
import {mainAxle} from './wheel-contact.js';
import {roadContact} from './road-contact.js';

export const rutCapacity=8192;
const reach=320;
const vertex=`
attribute vec4 trackStart,trackEnd,pressure,support;
uniform float trackTime;
uniform bool drawGrooves,drawRubber;
varying vec3 point;
varying vec4 groove;
varying float light;
void main(){
  bool rubber=pressure.x<0.;
  if((rubber?!drawRubber:!drawGrooves)||trackTime<=pressure.z||
       distance(cameraPosition,vec3(trackStart.x,support.x,trackStart.y))>${reach+5}.){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  // Reveal the swept length on the sortie clock, including during replay.
  float f=position.y*clamp((trackTime-pressure.z)/max(.00001,pressure.w-pressure.z),0.,1.);
  vec4 contact=mix(trackStart,trackEnd,f);
  float load=mix(pressure.x,pressure.y,f);
  vec2 xz=contact.xy+contact.zw*position.x;
  vec2 surface=mix(support.xy,support.zw,f);
  point=vec3(xz.x,surface.x+position.x*surface.y+.004+position.z*max(0.,load),xz.y);
  groove=vec4(position.x,load,contact.zw);
  light=rubber?1.:cloudShadow(point)*sunlightAt(point);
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
  float pixel=fwidth(groove.x);
  if(groove.y<0.){
    float edge=abs(groove.x);
    float rib=min(edge,abs(edge-.31));
    float cut=(1.-smoothstep(.018,.058,rib))*(1.-smoothstep(.05,.22,pixel));
    float ink=-groove.y*(1.-.56*cut)*(1.-smoothstep(.7,1.,edge));
    ink*=(1.-smoothstep(.54,1.75,pixel))*(1.-smoothstep(70.,190.,d));
    gl_FragColor=vec4(atmosphere(vec3(.018,.016,.015),point),.78*ink);
    #include <colorspace_fragment>
    return;
  }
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
  const fields=['trackStart','trackEnd','pressure','support'].map(name=>{
    const field=new T.InstancedBufferAttribute(new Float32Array(rutCapacity*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(name,field);
    return field;
  });
  const [start,end,pressure,support]=fields;
  const trackTime={value:0},drawGrooves={value:false},drawRubber={value:false};
  const mat=new T.ShaderMaterial({uniforms:{...uniforms,trackTime,drawGrooves,drawRubber},
    vertexShader:common+shadows+vertex,fragmentShader:common+fragment,side:T.DoubleSide,
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1});
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Infield wheel ruts';
  mesh.frustumCulled=false;
  scene.add(mesh);
  const bounds=new T.Box3(),axis=new T.Vector3(),axle=new T.Vector3();
  const cursor=wheels.map(()=>({active:-1}));
  let serial,write,latest,previous,hasRubber,hasSoil;
  function reset(next){
    serial=next;write=geo.instanceCount=0;latest=previous=-Infinity;
    hasRubber=hasSoil=false;
    mesh.visible=false;
    bounds.makeEmpty();
    for(const c of cursor)c.active=-1;
  }
  reset(0);

  // Extend a nearly straight run in place. Cornering, a change in brake
  // pressure or a break in contact starts a fresh section.
  function roll(c,x,z,y,rise,rx,rz,load,time){
    let i=c.active;
    const gradientBreak=i>=0&&(y!==c.y||c.y!==support.getX(i))&&Math.abs(y-c.y-(c.y-support.getX(i))*Math.hypot(x-c.x,z-c.z)/
      Math.max(.001,Math.hypot(c.x-start.getX(i),c.z-start.getY(i))))>.012;
    if(i<0||gradientBreak||Math.hypot(x-start.getX(i),z-start.getY(i))>2.5||
      Math.abs(rx*start.getW(i)-rz*start.getZ(i))>.035*(rx*rx+rz*rz)||
      Math.abs(load-pressure.getX(i))>.12){
      i=c.active=write;
      write=(write+1)%rutCapacity;
      geo.instanceCount=Math.min(rutCapacity,geo.instanceCount+1);
      start.setXYZW(i,c.x,c.z,c.rx,c.rz);
      pressure.setXYZW(i,c.load,load,c.time,time);
      support.setX(i,c.y);support.setY(i,c.rise);
      if(load<0)hasRubber=true;
      else hasSoil=true;
    }else pressure.setXYZW(i,pressure.getX(i),load,pressure.getZ(i),time);
    end.setXYZW(i,x,z,rx,rz);
    support.setZ(i,y);support.setW(i,rise);
    bounds.min.y=Math.min(bounds.min.y,c.y,y);
    bounds.max.y=Math.max(bounds.max.y,c.y,y);
    bounds.min.x=Math.min(bounds.min.x,c.x,x);
    bounds.min.z=Math.min(bounds.min.z,c.z,z);
    bounds.max.x=Math.max(bounds.max.x,c.x,x);
    bounds.max.z=Math.max(bounds.max.z,c.z,z);
    for(const field of fields){
      // Slow frames can extend a segment several times. Do not queue
      // another upload for vertices already waiting to be drawn.
      const range=field.updateRanges.at(-1);
      if(range&&i*4>=range.start&&i*4<=range.start+range.count){
        range.count=Math.max(range.count,i*4+4-range.start);
      }else if(field.updateRanges.length>=24){
        field.clearUpdateRanges();field.addUpdateRange(0,geo.instanceCount*4);
      }else field.addUpdateRange(i*4,4);
      field.needsUpdate=true;
    }
  }
  function record(f,time,wet){
    if(!f?.grounded||f.rebound||f.crashed||f.gear<.96||!f.pos||
      f.surface==='carrier'||f.surface==='water'){
      previous=-Infinity;return;
    }
    const dt=time-previous;
    previous=time;
    if(f.forward)axis.copy(f.forward);
    else if(f.rot)axis.set(0,0,-1).applyQuaternion(f.rot);
    else axis.set(Math.sin(f.heading||0),0,-Math.cos(f.heading||0));
    const noseDown=f.noseLoaded??(axis.y*3.006<.067);
    axis.y=0;axis.normalize();
    mainAxle(f,axis,axle);
    const skid=unit(f.skid||0),caster=.114*Math.sin(f.steer||0);
    // Subdivide even a fast touchdown, so a runway or taxi lane cannot
    // be bridged by a single strip after a slow render frame.
    for(let k=0;k<wheels.length;k++){
      const side=wheels[k],c=cursor[k];
      const loaded=side<0?f.leftLoaded!==false:side>0?f.rightLoaded!==false:noseDown;
      if(!loaded){c.active=-1;c.material=0;continue}
      const width=(side?.26:.17)*(1+.28*skid);
      const x=side?axle.x-side*axis.z:f.pos.x+3.006*axis.x+caster*axis.z;
      const z=side?axle.z+side*axis.x:f.pos.z+3.006*axis.z-caster*axis.x;
      const flat=f.gearFailure==='tire'&&Math.sign(side)===f.gearSide;
      const load=unit(.46+.2*wet+.34*(f.brake||0)+.24*(f.touch||0)+.26*skid+(flat?.3:0))*(side?1:.68);
      const rubber=unit((f.touch||0)*1.5+.48*(f.brake||0)+.93*skid+(flat?.68:0))*
        unit(((f.speed||0)-4)/22)*(1-.52*wet)*(side?1:.48);
      const distance=Math.hypot(x-c.x,z-c.z);
      const follow=c.material&&dt>0&&dt<=.32&&distance>.001&&distance<=dt*135+.38;
      const steps=follow?Math.ceil(distance/.46):1;
      for(let j=steps;j>0;j--){
        const px=j===1?x:c.x+(x-c.x)/j,pz=j===1?z:c.z+(z-c.z)/j;
        const t=j===1?time:c.time+(time-c.time)/j;
        const field=f.surface!=='road'&&infield(px,pz);
        const ground=field?airport.y:f.ground?.(px,pz);
        const road=!field&&ground!=null?roadContact(px,pz,ground,axle.y):null;
        const y=road??ground,paved=road!=null;
        const stamp=paved?-rubber:load;
        const material=paved?(drawRubber.value&&rubber>.035?2:0):
          (drawGrooves.value&&y>0&&(!field||fieldSurface(px,pz)==='grass')?1:0);
        const w=paved?width*.435:width;
        const rx=-axis.z*w,rz=axis.x*w;
        let rise=0;
        if(material&&!field){
          const h=f.ground(px+rx,pz+rz);
          const edge=paved?roadContact(px+rx,pz+rz,h,axle.y):h;
          if(edge!=null&&Math.abs(edge-y)<.17)rise=edge-y;
        }
        if(follow&&material&&c.material===material&&Math.abs(y-c.y)<.26)
          roll(c,px,pz,y,rise,rx,rz,stamp,t);
        else c.active=-1;
        c.x=px;c.z=pz;c.y=y;c.rise=rise;c.rx=rx;c.rz=rz;c.load=stamp;c.time=t;c.material=material;
      }
    }
  }
  return (camera,time,weather,f,enabled,epoch,tracks=false)=>{
    if(serial!==epoch)reset(epoch);
    trackTime.value=time;
    drawGrooves.value=enabled;
    drawRubber.value=tracks;
    if(time>latest){
      if(enabled||tracks)record(f,time,unit(weather.rain??weather.storm??0));
      else previous=-Infinity;
      latest=time;
    }
    mesh.visible=(enabled&&hasSoil||tracks&&hasRubber)&&bounds.distanceToPoint(camera.position)<reach;
  };
}
