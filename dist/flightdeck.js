import * as T from './three.module.js';
import {createInterior} from './interior.js';
import {createPanel} from './panel.js';
import {clamp,damp} from './flight.js';
import {legacyTier} from './fidelity.js';

// Map size, maximum shadow age, reflection width and maximum reflection age.
// Shadow refresh is independent of the wider, more expensive cabin view.
const lighting=[
  [384,1/12,0,0],
  [512,1/20,0,0],
  [768,1/30,320,1/4],
  [1024,1/60,480,1/7],
  [1280,1/90,640,1/10]
];

// One repeating RG tile for dry acrylic. The two channels let the pilot
// switch off polishing marks and dust independently. Keep it in the cabin
// frame so flecks move with the jet during a head turn or a replay.
let finish;
function acrylic(){
  if(finish)return finish;
  const size=512,data=new Uint8Array(size*size*2);
  let seed=7681;
  const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  function stamp(x,y,channel,strength){
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
    for(let b=0;b<2;b++)for(let a=0;a<2;a++){
      const offset=2*(((j+b)&511)*size+((i+a)&511))+channel;
      data[offset]=Math.max(data[offset],strength*(a?u:1-u)*(b?v:1-v));
    }
  }
  // Each wipe leaves broken hairlines on neighbouring arcs. Taper them
  // at both ends, then filter the subpixel lines with the tile's mip chain.
  for(let i=0;i<74;i++){
    const x=random()*size,y=random()*size,angle=random()*Math.PI*2;
    const dx=Math.cos(angle),dy=Math.sin(angle),bend=17*random()-8.5;
    for(let j=0;j<4;j++){
      const span=8+random()*33,offset=random()*7,shift=random()*23;
      const power=42+random()*147;
      for(let k=0;k<span;k++){
        const t=k/span*2-1,u=k+shift,v=offset+bend*t*t;
        stamp(x+dx*u-dy*v,y+dy*u+dx*v,0,power*(1-t*t)*random());
      }
    }
  }
  for(let i=0;i<1150;i++){
    const x=random()*size,y=random()*size,power=52+198*random()**3;
    stamp(x,y,1,power);
    if(power>190)stamp(x+.38,y+.91,1,power*.48);
  }
  finish=new T.DataTexture(data,size,size,T.RGFormat);
  finish.wrapS=finish.wrapT=T.RepeatWrapping;
  finish.generateMipmaps=true;finish.minFilter=T.LinearMipmapLinearFilter;
  finish.magFilter=T.LinearFilter;finish.needsUpdate=true;
  return finish;
}

// The near camera lives at the pilot's design eye, in metres. A second,
// wider lens captures the live instrument lighting reflected in the bubble.
export function flightDeck(renderer,compact=false){
  const cabin=new T.Scene(),eye=new T.PerspectiveCamera(60,1,.014,4);
  const deck=createPanel(),body=createInterior(compact);
  const key=new T.DirectionalLight(),sky=new T.HemisphereLight(),bounce=new T.PointLight(0x91baef,.13,1.86);
  // The combiner is a projected image at infinity. A reflection of it in
  // the near canopy would make a second, displaced set of aiming marks.
  deck.group.getObjectByName('Collimated flight display').layers.set(1);
  eye.layers.enable(1);
  key.castShadow=true;key.shadow.autoUpdate=false;
  key.shadow.mapSize.setScalar(compact?512:1024);
  Object.assign(key.shadow.camera,{left:-1.37,right:1.37,bottom:-1.37,top:1.37,near:.4,far:6});
  key.shadow.camera.updateProjectionMatrix();key.shadow.bias=-.00015;key.shadow.normalBias=.0015;
  cabin.add(deck.group,body.group,key,key.target,sky,bounce);
  cabin.traverse(o=>{
    if(o.isMesh&&!o.material.transparent&&o.material.isMeshStandardMaterial){
      // The suit and gloves use an opaque print. Only the flat instrument
      // labels can be skipped here, not the fabric casting onto the controls.
      o.castShadow=o.castShadow||!o.material.map;o.receiveShadow=true;
    }
  });
  const inv=new T.Quaternion(),axis=new T.Vector3(1,0,0);
  const probe=new T.PerspectiveCamera(97,1.67,.03,3.5);
  probe.rotation.x=-.59;probe.updateMatrixWorld();
  const reflection=new T.WebGLRenderTarget(1,1,{
    minFilter:T.LinearFilter,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)
  });
  const u={panel:{value:reflection.texture},ray:{value:new T.Matrix4()},day:{value:1},
    panelDepth:{value:reflection.depthTexture},probeRange:{value:new T.Vector2(probe.near,probe.far)},
    aim:{value:new T.Matrix4().multiplyMatrices(probe.projectionMatrix,probe.matrixWorldInverse)},
    up:{value:sky.position},skyLight:{value:new T.Color()},floorLight:{value:sky.groundColor},
    ridgeMap:{value:null},ridgeStrength:{value:0},worldToCabin:{value:new T.Matrix4()},
    solar:{value:new T.Color()},finishMap:{value:null},finishGain:{value:new T.Vector2()},
    sunDir:{value:new T.Vector3()},origin:{value:eye.position}};
  const glass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:false,uniforms:u,
    vertexShader:`varying vec3 sight;
    uniform mat4 ray;
    void main(){
      sight=(ray*vec4(position.xy,1.,1.)).xyz;
      gl_Position=vec4(position.xy,0.,1.);
    }`,
    fragmentShader:`varying vec3 sight;
    uniform mat4 aim,worldToCabin;
    uniform sampler2D panel,ridgeMap,panelDepth,finishMap;
    uniform vec2 probeRange,finishGain;
    uniform vec3 sunDir,origin,up,skyLight,floorLight,solar;
    uniform float day,ridgeStrength;
    float panelDistance(vec2 uv){
      float depth=textureLod(panelDepth,uv,0.).r;
      return probeRange.x*probeRange.y/mix(probeRange.y,probeRange.x,depth);
    }
    void main(){
      vec3 d=normalize(sight);
      // Intersect the eye ray with an ellipsoid, then reflect it back
      // across the glazing to a virtual plane through the instrument stack.
      vec3 axis=vec3(.58,.695,1.53);
      vec3 a=(origin+vec3(0.,.233,.294))/axis;
      vec3 b=d/axis;
      float B=dot(a,b),C=dot(a,a)-1.,A=dot(b,b);
      float t=(-B+sqrt(max(0.,B*B-A*C)))/A;
      vec3 point=origin+d*t;
      // The rail climbs towards the rear. Rays below the seal need no
      // panel reprojection or terrain lookup, even when looking straight down.
      float rail=point.y+.28-.08*point.z;
      vec3 shell=a+t*b;
      vec2 wear=vec2(0.);
      if(finishGain.x+finishGain.y>0.){
        // Unwrap from beneath the bubble. The pole lies below the seal,
        // leaving the crown and both shoulders free of texture seams.
        vec2 st=(point.xz+vec2(0.,.294))*(2.25/max(.32,1.+shell.y));
        wear=texture2D(finishMap,st).rg*finishGain;
      }
      if(rail<-.06){gl_FragColor=vec4(0.);return;}
      vec3 n=normalize(shell/axis);
      vec3 r=reflect(d,n);
      float travel=clamp((.49+point.y)/max(.045,-r.y),.1,1.2);
      vec4 q=aim*vec4(point+r*travel,1.);
      vec2 uv=.5+.5*q.xy/max(.01,q.w);
      float edge=max(abs(uv.x-.5),abs(uv.y-.5));
      float mask=(1.-smoothstep(.34,.5,edge))*smoothstep(.02,.25,q.w)*smoothstep(.08,.37,-r.y);
      // Refine the plane hit against the actual instrument depth. A
      // second check limits parallax to the same bezel or panel, so a
      // bright readout cannot jump across the edge of the glare shield.
      if(mask>.001){
        vec4 stepRay=aim*vec4(r,0.);
        float gap=panelDistance(uv)-q.w;
        vec4 test=q+stepRay*clamp(gap/max(.22,stepRay.w),-.18,.18);
        vec2 tap=.5+.5*test.xy/max(.01,test.w);
        float trust=smoothstep(.2,.55,stepRay.w)*(1.-smoothstep(.1,.27,abs(gap)));
        trust*=1.-smoothstep(.013,.064,abs(panelDistance(tap)-test.w));
        trust*=1.-smoothstep(.42,.5,max(abs(tap.x-.5),abs(tap.y-.5)));
        uv=mix(uv,tap,trust);
      }
      float f=1.-clamp(dot(d,n),0.,1.);
      // Outside the reflected stack, rays cross the other side of the
      // bubble. The reflected horizon rolls in the aircraft's frame.
      float elevation=dot(r,up);
      vec3 environment=mix(floorLight,skyLight,smoothstep(-.32,.48,elevation));
      float side=smoothstep(.08,.83,abs(d.x));
      float horizon=elevation;
      // Reuse the exterior's azimuth probe. Its channels represent
      // horizon elevation, urban walls, sea cover and snow cover.
      if(ridgeStrength>0.&&side>.001&&abs(elevation)<.995){
        vec3 world=r*mat3(worldToCabin);
        vec4 local=textureLod(ridgeMap,vec2(.5+atan(world.x,world.z)/6.2831853,.5),0.);
        float crest=local.r*2.-1.;
        horizon-=crest*side*ridgeStrength;
        float clear=smoothstep(crest-.045,crest+.045,elevation);
        vec3 surface=floorLight*mix(vec3(1.),vec3(.65,.93,1.28),local.b);
        surface=mix(surface,skyLight*.68,.63*local.a)*(1.-.56*local.g);
        environment=mix(environment,mix(surface,skyLight,clear),side*ridgeStrength);
      }
      // Cool overhead reflection, warm conductive coating at oblique
      // angles. Haze follows the reflected ridgeline during a bank.
      float rim=smoothstep(.06,.68,f);
      vec3 coat=mix(vec3(.91,.98,1.08),vec3(1.32,1.,.63),rim);
      float haze=1.-smoothstep(.0,.137,abs(horizon));
      environment+=side*haze*(.34*skyLight+.28*solar*day*max(0.,dot(r,sunDir)));
      vec3 c=coat*environment*(.009+.032*side+.092*f*f)*(1.-mask);
      float sun=clamp(dot(sunDir,d),0.,1.);
      float scatter=pow(sun,12.),core=pow(sun,88.);
      c+=solar*day*(.024*scatter+.039*core);
      float glints=wear.x*(.053*scatter+.12*core)+wear.y*(.014*side+.13*scatter);
      c+=solar*glints*smoothstep(.008,.058,dot(d.xy,d.xy));
      if(mask>.001)c+=coat*sqrt(textureLod(panel,uv,0.).rgb)*mask*(.092+.14*f);
      gl_FragColor=vec4(c*smoothstep(-.06,.053,rail),1.);
    }`
  }));
  glass.frustumCulled=false;
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const home=new T.Vector3(),rest=new T.Vector3();
  const fire=new T.Color(1,.34,.07),view=new T.Vector3(),shadowSun=new T.Vector3();
  let last=-1,owner=null,previous=-1,lastShadow=-1,exposure=1;
  function moveEye(dt,f,cam,vibration){
    inv.setFromAxisAngle(axis,f.aoa).premultiply(f.rot).invert();
    eye.userData.hideGlass=cam.userData.hideGlass;
    eye.fov=cam.fov;eye.aspect=cam.aspect;eye.updateProjectionMatrix();
    eye.quaternion.copy(inv).multiply(cam.quaternion);
    const force=clamp((f.g-1)*.004,-.017,.033);
    home.set(-f.yaw*.014-f.roll*.009,-force+vibration*.0029,-f.brake*.018);
    rest.lerp(home,owner!==f||f.time===0?1:1-Math.exp(-dt*8));
    // Rise and lean forward to see over the headrest. Apply this after
    // the G response so a paused replay and a fast pan have identical
    // clearance, and only the aft hemisphere shifts the design eye.
    const yaw=cam.userData.panX||0,aft=clamp(-Math.cos(yaw));
    const reach=aft*aft*(3-2*aft);
    eye.position.set(rest.x-.12*Math.sin(yaw)*reach,rest.y+.164*reach,rest.z-.10*reach);
    if(owner!==f){previous=-1;owner=f}
    eye.updateMatrixWorld();
    cam.userData.eyeOffset=eye.position;
  }
  function draw(dt,f,m,w,cam,env,flash,vibration,quality,tier=legacyTier(quality),localLight,effects){
    const [mapSize,shadowAge]=lighting[tier]||lighting[2];
    const canopy=effects?.canopyReflections??tier>=2;
    const [,,width,probeAge]=lighting[Math.max(2,tier)]||lighting[2];
    const indirect=effects?.indirect!==false;
    const cut=previous<0||f.time<previous||f.time-previous>.5||!dt;
    previous=f.time;
    const day=1-(w.night||0),gold=w.gold||0;
    const direct=clamp(localLight?.direct??1)*(1-.95*(w.mist||0));
    const blast=clamp(localLight?.flash||0);
    const sun=u.sunDir.value.copy(w.sun).applyQuaternion(inv);
    view.set(0,0,-1).applyQuaternion(cam.quaternion);
    // Adapt reflected and diffuse light on the physical surfaces only.
    // Leave the HUD, illuminated readouts and the outdoor exposure alone.
    const intoSun=Math.pow(clamp(view.dot(w.sun)),8)*day*direct;
    const desired=1.05+.34*gold+.19*(1-direct)+.25*clamp(-view.y)-.12*intoSun;
    exposure=cut?desired:damp(exposure,desired,desired<exposure?4:1.7,dt);
    cabin.environment=env;cabin.environmentRotation.setFromQuaternion(inv);
    cabin.environmentIntensity=effects?.reflections===false?0:(.53+.18*gold)*exposure*(.47+.53*day);
    key.castShadow=effects?.shadows!==false;
    key.position.copy(sun).multiplyScalar(3.5);
    key.color.copy(w.sunlight);key.intensity=3.6*direct;
    // Ground radiance follows the local terrain. A small skylight floor
    // keeps black-painted switchgear legible under the coaming at dawn.
    sky.color.copy(w.ambient).lerp(w.haze,.095*day).lerp(fire,.34*blast);
    sky.groundColor.setRGB(.146,.162,.184).multiplyScalar(.2+.8*day);
    if(indirect&&localLight?.bounce)sky.groundColor.lerp(localLight.bounce,.78);
    sky.groundColor.lerp(fire,.49*blast);
    sky.position.set(0,1,0).applyQuaternion(inv);
    sky.intensity=2.7*exposure+3*flash+1.8*blast;
    bounce.position.set(.24*sun.x*direct,.24,.14);
    bounce.color.copy(sky.color).lerp(sky.groundColor,.38).lerp(w.sunlight,.18*direct).lerp(fire,.72*blast);
    bounce.intensity=(indirect ? .35*exposure : 0)+.84*blast;
    deck.update(dt,f,m,w,eye);body.update(dt,f,m,w,eye,tier);
    cam.userData.seekerOnGlass=eye.userData.seekerOnGlass;
    // The probe and the pilot see the same cabin in this frame. Whichever
    // camera renders first updates the directional light's shadow map.
    if(!key.castShadow)lastShadow=-1;
    else if(key.shadow.mapSize.x!==mapSize){
      key.shadow.mapSize.setScalar(mapSize);
      key.shadow.map?.setSize(mapSize,mapSize);
      lastShadow=-1;
    }
    // Refresh between scheduled frames in a fast roll to prevent a stale
    // shadow sweeping across the panel after the sun has already passed.
    key.shadow.needsUpdate=key.castShadow&&(cut||lastShadow<0||f.time-lastShadow>=shadowAge-1e-6||
      shadowSun.dot(sun)<.9994);
    if(key.shadow.needsUpdate){lastShadow=f.time;shadowSun.copy(sun)}
    renderer.clearDepth();
    if(canopy){
      if(cut||last<0||reflection.width!==width||f.time-last>=probeAge-1e-6){
        last=f.time;
        reflection.setSize(width,width*3/5);
        const target=renderer.getRenderTarget();
        try{
          renderer.setRenderTarget(reflection);renderer.clear();renderer.render(cabin,probe);
        }finally{renderer.setRenderTarget(target)}
      }
      u.ray.value.extractRotation(eye.matrixWorld).multiply(eye.projectionMatrixInverse);
      u.ridgeStrength.value=tier>=3&&localLight?.ridge?1-.76*(w.mist||0):0;
      u.ridgeMap.value=u.ridgeStrength.value?localLight.ridge:null;
      if(u.ridgeStrength.value)u.worldToCabin.value.makeRotationFromQuaternion(inv);
      u.skyLight.value.copy(sky.color).lerp(w.haze,.33);
      u.solar.value.copy(w.sunlight).multiplyScalar(.66);
      u.day.value=day*direct*(1-w.storm);
      u.finishGain.value.set((effects?.wear??tier>=1)?u.day.value:0,(effects?.grime??tier>=2)?u.day.value:0);
      if(u.finishGain.value.lengthSq())u.finishMap.value=acrylic();
      renderer.render(glass,ortho);
    }else last=-1;
    renderer.render(cabin,eye);
  }
  return Object.assign(draw,{moveEye});
}
