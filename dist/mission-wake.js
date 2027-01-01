import * as T from './three.module.js';

// Match the height channels of terrain.js seaState. Use the sea's clock
// for displacement even when the mission clock is paused for a camera cut.
const vertexShader=`
uniform sampler2D earth,wave;
uniform float clock,storm,fidelityTier;
attribute vec4 pose,dimensions;
varying vec2 local;
varying vec3 motion;
varying float visibility;
float swellHeight(vec2 p){
  vec2 basin=textureLod(earth,mat2(.79,-.61,.61,.79)*p/57313.+vec2(.19,.63),2.).rg-.5;
  vec2 drift=clock*vec2(-1.,-.33);
  if(fidelityTier<.5){
    vec2 flow=575.*basin;
    float roll=textureLod(wave,(p+flow+drift*9.8)/1190.,1.).b;
    float chop=textureLod(wave,mat2(.8,-.6,.6,.8)*(p-.87*flow+drift*3.6)/304.+vec2(.17,.59),.8).b;
    return (roll-.5+.44*(chop-.5))*(1.27+2.1*storm);
  }
  vec2 eddy=textureLod(earth,(p+basin*3500.)/12479.,3.).rg-.5;
  vec2 flow=510.*basin+236.*eddy;
  vec2 weight=normalize(vec2(.79,.56)+vec2(-.48,.48)*(.68*basin.r+.72*eddy.r));
  float roll=textureLod(wave,(p+flow+drift*9.8)/1190.,1.).b;
  float swell=textureLod(wave,mat2(.919,.394,-.394,.919)*(p+vec2(-flow.y,flow.x)+drift*12.6)/1987.+vec2(.43,.27),1.).b;
  float chop=textureLod(wave,mat2(.8,-.6,.6,.8)*(p-.87*flow+drift*3.6)/304.+vec2(.17,.59),.8).b;
  return (clamp(dot(weight,vec2(roll,swell)-.5),-.5,.5)+.44*(chop-.5))*(1.27+2.1*storm);
}
void main(){
  // Coordinates in half beams, measured aft from the waterline bow.
  float along=mix(-1.7,dimensions.y+33.,position.y);
  local=vec2(position.x*(2.45+.34*max(along,0.)),along);
  vec2 offset=dimensions.x*(local-vec2(0.,.5*dimensions.y));
  vec2 p=pose.xy+pose.zw*offset.x+vec2(-pose.w,pose.z)*offset.y;
  vec3 world=vec3(p.x,0.,p.y);
  float reach=distance(cameraPosition,world);
  if(reach<370.)world.y=swellHeight(p)*(1.-smoothstep(78.,370.,reach));
  world.y+=.038;
  motion=dimensions.yzw;
  visibility=1.-smoothstep(1500.,5100.,reach);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;

const fragmentShader=`
uniform sampler2D wave;
uniform vec3 ambient,sunlight;
uniform float elapsed,storm;
varying vec2 local;
varying vec3 motion;
varying float visibility;
float band(float x,float width){return 1.-smoothstep(0.,width,abs(x));}
void main(){
  float lengthHull=motion.x,power=motion.y,stern=local.y-lengthHull;
  float x=abs(local.x),y=local.y,aft=max(0.,stern);
  // Advect large patches aft, then shear a second, finer froth field
  // across them. The sea texture has mipmaps for distant views.
  vec2 flow=local-vec2(0.,motion.z);
  vec4 a=texture2D(wave,flow*vec2(.096,.052)+elapsed*vec2(.009,-.005));
  vec4 b=texture2D(wave,mat2(.8,.6,-.6,.8)*flow*.293+.17*a.rg+elapsed*vec2(.014,.027));
  float drift=(a.b-.5)*.6+(b.g-.5)*.24;
  float bubbles=clamp(.55+1.3*(b.b-.5)+.95*(a.r-.5)+.48*b.a,0.,1.);
  float hull=1.-pow(1.-clamp(y/(.36*lengthHull),0.,1.),2.);
  float edge=x-hull;
  // Signed distance to the waterline keeps a thin line of white foam
  // along the sides, with a softer shadow underneath the entire hull.
  vec2 hullEdge=vec2(edge,max(-y,stern));
  float contact=length(max(hullEdge,0.))+min(max(hullEdge.x,hullEdge.y),0.)+.17*drift;
  float shade=.68*band(max(contact,0.),1.04);
  float lace=band(contact,.21+.09*bubbles);
  // A bright curled shoulder peels away into two interrupted crests.
  float bow=band(edge-.09+drift*.38,.39)*(1.-smoothstep(1.,lengthHull,y));
  float line=x-.32*y-.37+drift*(.62+.043*y);
  float train=band(line,.29+.032*y)+.41*band(line+.19*y,.21+.019*y);
  // Break the diverging crests into curling scallops with the existing chop.
  train*=.76+.47*smoothstep(.24,.73,a.b+.15*(b.r-.5));
  train*=smoothstep(.45,2.4,y)*(1.-smoothstep(3.,lengthHull+24.,y));
  // Twin propeller streams merge into a widening plume of aerated water.
  float tail=smoothstep(-.68,.12,stern)*(1.-smoothstep(.3,32.,aft));
  float core=band(abs(local.x+drift*(.65+.047*aft))-.47,.53+.11*aft)*tail;
  float wash=band(local.x+drift,1.5+.14*aft)*tail;
  float foam=.13*lace+power*(.82*bow+train*.62+core*.88+.13*wash);
  foam*=smoothstep(-.38,.15,y)*(.24+.88*bubbles);
  float froth=clamp(foam+power*.16*wash,0.,.92);
  float alpha=froth+shade*(1.-froth);
  vec3 light=ambient+sunlight*(.49-.34*storm);
  vec3 tint=mix(vec3(.13,.44,.48),vec3(.86,.96,1.),smoothstep(.04,.58,foam));
  vec3 color=mix(vec3(.004,.022,.03),light*tint,froth/max(.001,alpha));
  gl_FragColor=vec4(color,alpha*visibility);
  #include <colorspace_fragment>
}`;

const nearCount=24*96*6,farCount=8*6;
function batch(sea){
  const g=new T.InstancedBufferGeometry();
  const plane=new T.PlaneGeometry(2,1,24,96);
  plane.translate(0,.5,0);
  // Beyond the sea's displacement radius the wake is flat. Share the
  // outer columns of the same mesh, retaining rows for distance fading.
  const indices=Array.from(plane.index.array);
  for(let i=0;i<8;i++){
    const a=i*12*25,b=a+12*25;
    indices.push(a,b,a+24,b,b+24,a+24);
  }
  g.setIndex(indices);
  g.setAttribute('position',plane.attributes.position);
  for(const key of ['pose','dimensions']){
    g.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(16*4),4).setUsage(T.DynamicDrawUsage));
  }
  const uniforms={elapsed:{value:0}};
  for(const key of ['wave','earth','storm','clock','ambient','sunlight'])uniforms[key]=sea.material.uniforms[key];
  uniforms.fidelityTier=sea.material.uniforms.fidelityTier??{value:2};
  const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true}));
  mesh.name='Mission vessel wakes';
  mesh.frustumCulled=false;
  mesh.renderOrder=-1;
  return mesh;
}

export function createWakes(scene){
  const tracks=new WeakMap();
  let mesh;
  return (f,actors,camera)=>{
    let count=0,near=false;
    if(actors)for(const actor of actors){
      const ferry=actor.kind==='ferry';
      if(!ferry&&actor.kind!=='boat')continue;
      if(actor.hidden){tracks.delete(actor);continue;}
      if(!mesh){
        const sea=scene.getObjectByName('Open water');
        if(!sea)return;
        mesh=batch(sea);
      }
      const {x,z}=actor.pos;
      const beam=ferry?6.7:1.72;
      let track=tracks.get(actor);
      if(!track||f.time<track.time){
        track={x,z,time:f.time,speed:6,phase:(x+z)*.001};
        tracks.set(actor,track);
      }
      const dt=f.time-track.time;
      if(dt>0){
        const travel=Math.hypot(x-track.x,z-track.z);
        const speed=Math.min(40,travel/dt);
        track.speed+=(speed-track.speed)*(1-Math.exp(-dt*(speed>track.speed?9:1.8)));
        track.phase+=speed*dt/beam;
        track.x=x;track.z=z;track.time=f.time;
      }
      const reach=camera.position.distanceTo(actor.pos);
      const {pose,dimensions}=mesh.geometry.attributes;
      if(reach>5500||count>=pose.count)continue;
      // Include the entire stern plume when testing the 370 m wave field.
      if(reach<370+42*beam)near=true;
      pose.setXYZW(count,x,z,Math.cos(actor.hdg),Math.sin(actor.hdg));
      dimensions.setXYZW(count,beam,ferry?8.48:6.24,Math.min(1,track.speed/11),track.phase);
      count++;
    }
    if(!count){mesh?.removeFromParent();return;}
    if(!mesh.parent)scene.add(mesh);
    if(near)mesh.geometry.setDrawRange(0,nearCount);
    else mesh.geometry.setDrawRange(nearCount,farCount);
    mesh.geometry.instanceCount=count;
    mesh.geometry.attributes.pose.needsUpdate=true;
    mesh.geometry.attributes.dimensions.needsUpdate=true;
    mesh.material.uniforms.elapsed.value=f.time;
  };
}
