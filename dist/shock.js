import * as T from './three.module.js';

const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=(a,b,x)=>{const q=clamp((x-a)/(b-a));return q*q*(3-2*q)};

// The nose is local -Z. A positive offset is ahead of the wing roots.
// Share the same moving world-space apex with the lens distortion pass.
export const machOffset=age=>4.45-age*(8.7+11.4*age);
const fronts=new WeakMap();
export const machFront=f=>fronts.get(f);

// Integrate in planes perpendicular to the sight line. An oblique view
// never grazes the sample planes and each slice still depth-tests against
// the wings, tail and exhaust of the aircraft.
const slices=33;
function shells(){
  const geometry=new T.InstancedBufferGeometry(),unit=new T.PlaneGeometry(2,2);
  geometry.index=unit.index;
  geometry.setAttribute('position',unit.attributes.position);
  geometry.instanceCount=slices;
  return geometry;
}
const shared=`
precision highp sampler3D;
uniform sampler3D volume;
uniform vec3 eye,sun,sky,key,drift;
uniform float span,lengthZ,breakup,power,opening,formation,layers;
varying vec3 localPos;
varying float stepLength;
`;
const vertexShader=shared+`
void main(){
  vec3 center=vec3(0.,0.,lengthZ*.56);
  vec3 delta=eye-center;
  vec3 view=dot(delta,delta)<.00001?vec3(0.,0.,1.):normalize(delta);
  // Work in the same elliptical coordinates as the density field. The
  // slice normal transforms with the scale, keeping each plane square
  // to the sight line in world space. Pad for the 5.2 cm sample jitter.
  vec3 scale=vec3(span,span*.915,lengthZ);
  vec3 normal=view*scale;
  float metres=length(normal);
  normal/=metres;
  float side=length(normal.xy),axial=abs(normal.z);
  vec2 along=side>.00001?normal.xy/side:vec2(1.,0.);
  float zMin=-.125-.23*breakup,zMax=1.24;
  float nose=-axial*zMin+1.18*max(0.,side-.62*axial);
  float aft=axial*zMax+1.18*side;
  float t=(float(gl_InstanceID)+.5)/layers;
  float d=normal.z<0.?mix(-aft,nose,t):mix(-nose,aft,t);
  stepLength=(nose+aft)*metres/layers;

  // Clip each quad to the axial caps, then the widest possible circle
  // in its slice. Narrow tips and grazing chords cost fewer fragments.
  vec2 mid=d*vec2(side,normal.z);
  float lo=-2.,hi=2.;
  if(side>.00001){
    lo=max(lo,(mid.y-zMax)/side);
    hi=min(hi,(mid.y-zMin)/side);
  }
  float reach=clamp((mid.y-side*lo-zMin)/.62,0.,1.18);
  if(axial>.00001){
    float origin=-mid.x/normal.z,halfWidth=reach/axial;
    lo=max(lo,origin-halfWidth);
    hi=min(hi,origin+halfWidth);
  }
  vec2 slope=vec2(normal.z,-side);
  vec2 middle=mid+slope*(.5*(lo+hi));
  float radius=.5*max(0.,hi-lo);
  float nearest=max(0.,abs(middle.x)-radius*axial);
  float width=sqrt(max(0.,reach*reach-nearest*nearest));
  vec2 line=middle+slope*(position.y*radius);
  vec2 across=vec2(-along.y,along.x);
  localPos=scale*vec3(along*line.x+across*(position.x*width),line.y);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(localPos,1.);
}`;
const fragmentShader=shared+`
void main(){
  vec3 toEye=eye-localPos;
  if(dot(toEye,toEye)<.64)discard;
  vec3 view=normalize(toEye);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  // As the front sweeps past the lens the distance between slices can
  // exceed a metre. Limit jitter in world space to keep wisps coherent.
  vec3 p=localPos+view*jitter*min(stepLength*.4,.104-.072*breakup);
  vec2 transverse=p.xy/vec2(span,span*.915);
  float r=length(transverse);
  float z=p.z/lengthZ;
  // Skip the empty volume in front of the sloping pressure surface
  // before the noise lookups, especially as it passes the chase camera.
  if(r>1.16||z<.62*r-.1-.23*breakup||z>1.22||r<.05)discard;
  // The broad billows, rolling edge and ribbons of spray all travel
  // toward the tail at different rates. Warp the small scales by the
  // wake of the larger ones. Each layer wraps its own 3D clock.
  vec4 swirl=textureLod(volume,vec3(transverse*.68,z*.56-drift.x),0.);
  float billow=dot(swirl.rg-.5,vec2(.89,.57));
  float hollow=.11+.18*smoothstep(.39,1.,opening)+.31*breakup;
  float warp=.092+.195*breakup;
  // Bound the remaining two fields before fetching them. Even the
  // strongest roll (.757) and fine strand (.635) cannot fill this gap.
  float coarse=r+warp*billow,margin=.8*warp+.06;
  float inner=max(hollow,coarse-margin);
  if(inner>=.99||coarse+margin<=hollow||z<inner*(.73+.138*inner)-.128-.069*billow)discard;
  vec3 curl=swirl.gbr-vec3(.5,.36,.5);
  vec4 eddies=textureLod(volume,vec3(transverse*1.83,z*1.17-drift.y)+.23*curl,0.);
  vec3 shear=eddies.brg-vec3(.36,.5,.5);
  vec4 strands=textureLod(volume,vec3(transverse*4.42,z*1.56-drift.z)+.19*shear+.24*curl,0.);
  float roll=dot(eddies.rg-.5,vec2(.69,.58))+.19*shear.x;
  float fine=dot(strands.rg-.5,vec2(.61,.66));
  float moisture=billow+.72*roll+.4*fine;
  float radius=r+warp*moisture+.078*roll;
  // Rapid condensation along a pressure front. The downstream face
  // evaporates almost normal to the fuselage and frays into streamers.
  float front=.015+.73*radius+.138*radius*radius+.059*roll-.069*billow;
  float back=.692+.172*radius+.29*billow+.24*roll+.12*fine;
  float rim=smoothstep(hollow,hollow+.204,radius)
    *(1.-smoothstep(.68,.99,radius));
  float face=smoothstep(front-.057,front+.063,z);
  float tail=1.-smoothstep(back-.13,back+.067+.33*breakup,z);
  // The cold leading edge condenses first and catches a hard line of
  // sunlight. Let it disappear as the trailing veil tears into wisps.
  float lip=opening*(1.-breakup)*rim*(1.-smoothstep(.019,.098,abs(z-front)));
  lip*=.58+.91*smoothstep(-.21,.21,roll+.81*fine);
  float core=face*rim*tail;
  // Moisture pulses locally. The broad skirt breathes while narrow,
  // bright shreds independently peel off the rear pressure surface.
  float ragged=smoothstep(-.17,.24,moisture+.36*fine);
  float streak=face*rim*smoothstep(-.05,.32,roll+fine+.34*billow)
    *smoothstep(back-.23,back+.04,z)*(1.-smoothstep(.84,1.22,z));
  float density=core*(.3+1.09*ragged)+.59*lip*tail+.74*streak;
  // Wisps form above the wing roots first. As compression rises, the
  // patches spread up over the spine and meet under the fuselage.
  float dy=abs(transverse.y-.11-.17*moisture);
  float wings=1.-smoothstep(.075+.35*formation,.26+.56*formation,dy);
  float patches=.25+1.22*smoothstep(-.16,.18,moisture);
  density*=mix(wings*patches,1.,formation*formation);
  density*=mix(1.,smoothstep(-.104,.178,moisture+.31*fine),breakup);
  if(density<.004)discard;
  // Use the slope of the curved front and the ellipse's true normal.
  // A grazing view catches more sunlight along the thin, wet lip.
  vec2 radial=transverse/r;
  vec2 slope=(.73+.276*radius)*radial/vec2(1.,.915);
  vec3 N=normalize(vec3(slope,-span/lengthZ)+.37*curl+.22*shear);
  float sunward=dot(N,sun);
  float forward=max(0.,dot(-view,sun));
  float square=forward*forward;
  float silver=square*square*square*forward;
  float grazing=1.-abs(dot(N,view));
  float shade=clamp(.38+.61*sunward+.27*moisture+.15*radial.y,0.,1.);
  vec3 light=sky*(.73+.12*radial.y)+key*(.089+.46*shade+.151*silver)+vec3(.108,.119,.133);
  light+=lip*(.11*sky+key*(.22*shade+.062*silver+.12*grazing*grazing*shade))+.072*streak*key;
  // Broadside rays cross both sides of the collar. Reduce extinction
  // there so the inner shear and the wing beneath remain legible.
  float extinction=.32+.30*smoothstep(.19,.85,abs(view.z));
  float sigma=density*power*stepLength*extinction*smoothstep(.8,2.7,length(toEye));
  gl_FragColor=vec4(light,1.-exp(-sigma));
  #include <colorspace_fragment>
}`;

export function sonic(scene,volume){
  const u={volume:{value:volume}};
  for(const n of ['eye','sun','drift'])u[n]={value:new T.Vector3()};
  for(const n of ['sky','key'])u[n]={value:new T.Color()};
  for(const n of ['span','lengthZ','breakup','power','opening','formation','layers'])u[n]={value:0};
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms:u,transparent:true,side:T.DoubleSide,
    depthTest:true,depthWrite:false,forceSinglePass:true,toneMapped:false
  });
  const veil=new T.Mesh(shells(),material);
  veil.name='Transonic condensation';veil.visible=false;
  veil.frustumCulled=false;veil.renderOrder=8;
  scene.add(veil);
  const inverse=new T.Quaternion(),crossing=new T.Quaternion();
  const direction=new T.Vector3(),start=new T.Vector3(),shift=new T.Vector3();
  const front={origin:veil.position,direction};
  let owner=null,previous=Infinity,lastTime=0;
  return (jet,f,w,camera)=>{
    const age=f.boomAge??Infinity;
    const pulse=age>=0&&age<1.32;
    const build=pulse?1:clamp(f.sonicBuild||0);
    const active=!f.crashed&&!f.grounded&&build>.005;
    veil.visible=active&&(!pulse||age<1.16);
    if(owner&&(!active||!pulse||owner!==f))fronts.delete(owner);
    if(!active){owner=null;previous=Infinity;return}
    const clock=f.time??0,dt=clock-lastTime;
    const t=pulse?age:0;
    // Capture the velocity frame, excluding visual angle of attack and
    // rudder animation. The departing ring cannot pivot with a later roll.
    const seek=f!==owner||dt<0||dt>.25;
    if(!pulse||f!==owner||dt<0||age<previous){
      crossing.copy(f.rot||jet.quaternion);
      direction.set(0,0,-1).applyQuaternion(crossing);
      start.copy(jet.position);
    }
    previous=age;owner=f;lastTime=clock;
    const release=smooth(.095,.58,t),open=smooth(0,.24,t);
    veil.quaternion.copy(crossing);
    veil.position.copy(jet.position);
    if(pulse){
      shift.subVectors(jet.position,start);
      shift.addScaledVector(direction,-shift.dot(direction));
      veil.position.addScaledVector(shift,-release);
      fronts.set(f,front);
    }
    veil.position.addScaledVector(direction,machOffset(t));
    // Keep tracking the final pressure ripple after the vapour has gone.
    if(!veil.visible)return;
    const fade=1-smooth(.42,1.16,t);
    const wet=clamp((w.wet||0)*.53+(w.mist||0)*.46+(w.storm||0)*.21);
    // Match the last frame of compression exactly at release. For the
    // next quarter second the veil thickens and the centre opens up,
    // then the front radiates out and peels back along the slipstream.
    const quiver=.94+.044*Math.sin(clock*14.72)+.03*Math.cos(clock*9.3);
    const air=.58+.42*clamp((f.density??1)*1.78);
    const spread=build*(1.42-.42*build);
    u.power.value=(.84*spread+.88*smooth(0,.13,t))*fade*quiver*(.90+.28*wet)*air;
    u.breakup.value=smooth(.23,1.06,t);
    u.formation.value=smooth(.088,.915,build);
    u.opening.value=.38*build+.62*open;
    // The texture has four dominant cells per axis. Limit the finest
    // field to a quarter-cell per frame on slow displays. Accumulate
    // simulated time only, so pausing or changing cadence cannot pop it.
    const flow=u.drift.value;
    if(seek)flow.set((clock*.91)%1,(clock*2.63)%1,(clock*4.93)%1);
    else{
      flow.x=(flow.x+Math.min(.039,dt*(.72+.27*spread)))%1;
      flow.y=(flow.y+Math.min(.049,dt*(1.7+1.09*spread+.31*open)))%1;
      flow.z=(flow.z+Math.min(.0625,dt*(3.1+2.21*spread+.74*open)))%1;
    }
    u.span.value=2.95+2.28*spread+open*(3.22-.71*u.breakup.value)+t*t*5.9;
    u.lengthZ.value=3.95+1.41*spread+.97*open+.71*release;
    // Spend the full slice budget only on the opaque collar. Integrating
    // actual distance per slice keeps opacity independent of sample count.
    // Round only at submission so the interior samples slide continuously.
    u.layers.value=slices-16*(1-build)-18*smooth(.31,.93,t);
    veil.geometry.instanceCount=Math.round(u.layers.value);
    inverse.copy(veil.quaternion).invert();
    u.eye.value.subVectors(camera.position,veil.position).applyQuaternion(inverse);
    u.sun.value.copy(w.sun).applyQuaternion(inverse);
    u.sky.value.copy(w.ambient);
    u.key.value.copy(w.sunlight).multiplyScalar(1-.43*(w.mist||0));
  };
}
