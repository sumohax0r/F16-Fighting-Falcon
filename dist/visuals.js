import {seekCraters} from './craters.js';
import {mainViewMask} from './view-culling.js';
import {profiles,sceneryRange} from './fidelity.js';
import {graphicsEffects} from './render-options.js';
import {atlasTraffic} from './atlas-traffic.js';
import {inCity} from './skyline-plan.js';
import {clearEye} from './camera-clearance.js';
import {cameraActors} from './actor-solids.js';
import {performanceMeter,cloudBudget,sceneryBudget,outputSize} from './instrumentation.js';
import * as T from './three.module.js';
import {createTerrain,ground,riverWater} from './terrain.js';
import {sampleCloud,createAtmosphere,environment,fronts,observerWeather} from './atmosphere.js';
import {cameraMotion,createChase,followYaw,speedRush,clearDeck,protectCamera} from './chase.js';
import {cascades,waterfallSpray} from './cascades.js';
import {sprayFilm} from './windscreen.js';
import {buildCrossings} from './crossings.js';
import {waterWake} from './water-wake.js';
import {groundWash} from './ground-wash.js';
import {waterProbe} from './water-probe.js';
import {worldShadows} from './world-shadows.js';
import {localLighting} from './local-light.js';
import {traceBuildings} from './ruins.js';
import {iceWake} from './ice.js';
import {lightning} from './lightning.js';
import {novaFlash} from './nova-flash.js';
import {sonic} from './shock.js';
import {precipitation} from './rain.js';
import {condensation,tireWake} from './airflow.js';
import {createCrash} from './crash.js';
import {preparing} from './assets.js';
import {flightDeck} from './flightdeck.js';
import {damageModel} from './damage.js';
import {fleet} from './fleet.js';
import {makeCarrier} from './carrier.js';
import {carrier} from './airfields.js';
import {outpost} from './outpost.js';
import {pursuit,inboundLayer} from './pursuit.js';
import {defensiveFlares} from './flares.js';
import {stores} from './stores.js';
import {createBaseDamage} from './base-damage.js';
import {createSeatRelease} from './seat-release.js';
import {createRescueRig} from './rescue-rig.js';
import {createStrikeSite} from './strike-campaign.js';
import {targetingCamera} from './sensor.js';
import {createJet} from './airframe.js';
import {parking} from './parking.js';
import {createMissionContact} from './mission-contact.js';
import {createWakes} from './mission-wake.js';
import {createSortieLayer} from './sortie-models.js';
import {createTrafficLayer} from './wingmen.js';
import {createAirport} from './airport.js';
import {clamp,damp,RAD,position} from './flight.js';
const {sin,cos,max,min,abs,PI}=Math;
const Y=position(0,1,0),X=position(1,0,0);
const q=new T.Quaternion(),a=position();
function lighting(scene,close=false,compact=false){
  const sun=new T.DirectionalLight(),fill=new T.HemisphereLight();
  scene.add(sun,fill);
  if(close){
    sun.castShadow=true;
    sun.shadow.mapSize.setScalar(compact?768:1536);
    Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.25,far:52});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias=-.00017;sun.shadow.normalBias=.014;
    scene.add(sun.target);
  }
  return (w,fl,f,exposure=1,local,tier,effects)=>{
    const inCloud=1-(w.mist||0)*.91;
    sun.position.copy(w.sun);sun.color.copy(w.sunlight);sun.intensity=(close?3.4:3.14)*inCloud*exposure;
    if(close){sun.target.position.copy(f.pos);sun.position.multiplyScalar(24).add(f.pos)}
    fill.color.copy(w.ambient);fill.groundColor.set(.115,.134,.178).multiplyScalar(1-.78*(w.night||0));
    fill.intensity=(close?1.53:2.28)+fl*3.5;
    if(close){
      sun.castShadow=effects.shadows;
      const size=[384,640,1024,1536,2048][tier];
      if(size&&sun.shadow.mapSize.x!==size){
        sun.shadow.map?.dispose();sun.shadow.map=null;
        sun.shadow.mapSize.setScalar(size);
      }
      if(local){
        if(effects.indirect)fill.groundColor.copy(local.bounce);
        fill.color.r+=local.flash*.53;fill.color.g+=local.flash*.19;
      }
      fill.groundColor.lerp(w.haze,.082*(1-exposure));
      fill.color.lerp(w.haze,(1-exposure)*.17);
    }
  };
}
function shadow(scene){
  const c=document.createElement('canvas');c.width=c.height=256;
  const g=c.getContext('2d');g.translate(128,128);g.scale(12,12);g.filter='blur(4px)';
  g.beginPath();g.moveTo(0,-8);
  for(const s of [-1,1]){
    const outline=[[.8,-5],[1,-2],[4.8,1],[4.8,2],[1.4,2.4],[3.05,5.5],[3.05,6.5],[.6,5.9],[0,6.7]];
    if(s===1)outline.reverse();
    for(const p of outline)g.lineTo(p[0]*s,p[1]);
  }
  g.closePath();g.fill();
  const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const plane=new T.Mesh(new T.PlaneGeometry(21,21).rotateX(-PI/2),mat);
  scene.add(plane);
  return (f,w,projected)=>{
    plane.visible=!projected&&!f.crashed&&f.agl<160;
    if(!plane.visible)return;
    const shift=min(f.agl+1.1,100)/max(w.sun.y,.22);
    plane.position.copy(f.pos).addScaledVector(w.sun,-shift);
    plane.position.y=max(0,ground(plane.position.x,plane.position.z))+.33;
    plane.rotation.y=-f.heading;
    mat.opacity=.54*Math.exp(-f.agl/48)*(1-.71*w.storm);
  };
}
// Wingtip vortices are sampled in inertial space, so a pull-up leaves a curved wake.
function trails(scene){
  const ribbons=[-1,1].map(side=>{
    const N=60,p=new Float32Array(6*N),alpha=new Float32Array(2*N),index=[];
    for(let i=1;i<N;i++){let j=i*2;index.push(j-2,j-1,j,j,j-1,j+1)}
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(p,3));
    geo.setAttribute('weight',new T.BufferAttribute(alpha,1));geo.setIndex(index);
    const material=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,
      vertexShader:'attribute float weight; varying float density;void main(){density=weight;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying float density;void main(){gl_FragColor=vec4(.89,.95,1.,density);}'});
    const strip=new T.Mesh(geo,material);strip.frustumCulled=false;scene.add(strip);
    let prev=-1,origin,lastVapor=-Infinity;
    const track=Array.from({length:N},()=>({v:position(),time:-5,weight:0}));
    return (jet,cam,f)=>{
      strip.visible=!f.crashed;
      if(!strip.visible)return;
      const t=f.time;
      if(origin!==f||prev>t||prev<0||t-prev>.21){track.forEach(pt=>{pt.time=-5;pt.weight=0});origin=f;prev=-1;lastVapor=-Infinity}
      if(t-prev>.013||prev>t||prev<0){track.unshift(track.pop());prev=t}
      const head=track[0];
      const half=f.losses>(side===1?5:6)?1.39:(side===1&&f.losses>2)?3.74:(side===-1&&f.losses>3)?2.82:4.74;
      head.v.set(half*side,.02,2.79).applyQuaternion(jet.quaternion).add(f.pos);
      head.time=t;head.weight=clamp((abs(f.g)-1.97)/3.8+.31*Math.exp(-Math.pow((f.mach-1)*13,2)))*clamp(f.density*1.43);
      head.weight*=.77+.13*sin(t*43.9+side*2.3)+.1*sin(t*24.-side*.8);
      // Continue recording positions while invisible so onset and rewind
      // never draw a line back to an old maneuver.
      if(head.weight>.0001)lastVapor=t;
      strip.visible=t-lastVapor<1/1.85;
      if(!strip.visible)return;
      const right=a.set(1,0,0).applyQuaternion(cam.quaternion);
      for(let i=0;i<N;i++){
        const pt=track[i],age=max(0,t-pt.time),v=pt.time<0?track[max(0,i-1)].v:pt.v;
        if(pt.time<0)pt.v.copy(v);
        const r=.021+.198*min(age,1);
        for(let k=0;k<2;k++){
          const offset=(k*2-1)*r,j=i*2+k;
          p[j*3]=v.x+offset*right.x;p[j*3+1]=v.y+offset*right.y;p[j*3+2]=v.z+offset*right.z;
          alpha[j]=pt.weight*.41*clamp(1-age*1.85)**2*clamp((N-i-1)*.1);
        }
      }
      geo.attributes.position.needsUpdate=geo.attributes.weight.needsUpdate=true;
    };
  });
  return (...args)=>ribbons.forEach(update=>update(...args));
}
export async function makeGraphics(canvas,settings){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const stats=performanceMeter(renderer),budget=cloudBudget(),scenery=sceneryBudget();
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;
  renderer.autoClear=false;renderer.setClearColor(0x000000,1);
  const novaPulse=novaFlash(renderer);
  const landscape=new T.Scene(),planeScene=new T.Scene(),camera=new T.PerspectiveCamera(49,1,1.2,sceneryRange.far),closeCam=new T.PerspectiveCamera();
  const atmosphere=createAtmosphere(renderer),viewMask=mainViewMask(landscape);
  const terrain=createTerrain(landscape,atmosphere.noiseTex,renderer.capabilities.getMaxAnisotropy()||1);
  const support=atlasTraffic(landscape);
  const worldShade=worldShadows(renderer),reflection=waterProbe(renderer);
  terrain.useWaterProbe(reflection.uniforms);
  atmosphere.useShadows(worldShade.uniforms);
  // Observe both downloads immediately. They can reject while cockpit
  // assembly yields to the browser, before we reach the scenery wait.
  const sceneryReady=Promise.all([terrain.ready,atmosphere.ready]).then(()=>null,error=>error);
  await preparing('Building the F-16C');
  const airport=createAirport(landscape,atmosphere.noiseTex),strike=lightning(landscape),ice=iceWake(landscape,atmosphere.noiseTex);
  const compact=settings.quality===0;
  const wash=waterWake(landscape,atmosphere.noiseTex,compact);
  const washLand=groundWash(landscape,atmosphere.noiseTex,terrain.streets);
  const sunlight=lighting(landscape),key=lighting(planeScene,true,compact),shade=shadow(landscape),vortex=trails(planeScene);
  const jet=createJet(compact);
  const localLightingAt=localLighting(ground,traceBuildings,jet,riverWater);
  const ramp=parking(landscape,jet);
  const traffic=createTrafficLayer(landscape,jet);
  const contacts=createMissionContact(landscape,ground);
  const sortieLayer=createSortieLayer(landscape,jet),shipWakes=createWakes(landscape);
  await preparing('Assembling cockpit instruments');
  const deck=flightDeck(renderer,compact);
  const rim=new T.DirectionalLight(0xf4f7ff,.86);
  rim.position.set(-.32,.55,-.83);planeScene.add(rim);
  planeScene.add(jet.group);
  const damage=damageModel(planeScene,jet);
  const rain=precipitation(planeScene),shock=sonic(planeScene,atmosphere.noiseTex);
  const crash=createCrash(planeScene),vapor=condensation(planeScene,atmosphere.noiseTex),wake=tireWake(planeScene);
  let wreck=null,owner=null,direct=1;
  function lightAtJet(f,w,dt,worldTime){
    const {x,y,z}=f.pos;
    const dir=w.sun;
    let rise=-1;
    if(y<3900)for(let d=64;d<9000;d*=1.58)
      rise=max(rise,(ground(x+dir.x*d,z+dir.z*d)-y-3)/d);
    const t=max(0,w.base+460-y)/max(.125,dir.y);
    const cloud=t>0?sampleCloud(atmosphere.noiseTex,x+dir.x*t,w.base+460,z+dir.z*t,worldTime,w):0;
    const sunlit=clamp(.5+7*(dir.y-rise));
    const target=.14+.86*sunlit*(1-.73*cloud);
    direct=dt&&owner===f?damp(direct,target,9,dt):target;
    return direct;
  }
  const chase=position(),cross=position();
  const release=createSeatRelease(planeScene,jet);
  function crashCamera(f,dt){
    const t=f.crashTime,air=f.surface==='air',water=f.surface==='water';
    const major=air||f.speed>=145||abs(f.climb)>23;
    if(wreck!==f){
      wreck=f;crash.begin(f,jet);
      chase.copy(f.forward);chase.y=0;
      if(chase.lengthSq()<.02)chase.set(0,0,-1);
      chase.normalize();cross.crossVectors(chase,Y);
    }
    const aim=crash.update(t,dt,f,jet);
    const r=(water?44:major?59:29)*(1-.566*Math.exp(-2.09*t));
    const angle=.44+1.06*(1-Math.exp(-t*.75));
    const shake=settings.shake?(major?.61:.24)*Math.exp(-3.6*t):0;
    camera.position.copy(aim).addScaledVector(chase,-r*cos(angle)).addScaledVector(cross,r*sin(angle)+shake*sin(59*t));
    camera.position.y+=r*(.39+.065*t)+shake*sin(94*t);
    if(f.deckDeparture)clearDeck(camera,f);
    const floor=max(0,ground(camera.position.x,camera.position.z))+3.2;
    camera.position.y=max(floor,camera.position.y);
    camera.up.copy(Y);camera.lookAt(aim);camera.rotateX(.039);camera.fov=56;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return aim;
  }
  jet.group.traverse(o=>{if(o.isMesh && !o.material.transparent){o.castShadow=true;o.receiveShadow=true}});
  const maps=fronts.map(environment);
  let coverLight;
  planeScene.environment=maps[0];planeScene.environmentIntensity=.46;
  landscape.fog=new T.FogExp2(0xc6dded,.000048);
  const baseDamage=createBaseDamage(landscape,atmosphere.noiseTex);
  const rescueRig=createRescueRig(landscape,planeScene),strikeSite=createStrikeSite(landscape);
  const ships=fleet(landscape),station=outpost(landscape),drone=pursuit(landscape,planeScene,atmosphere.noiseTex);
  const deckShip=makeCarrier(atmosphere.noiseTex);
  deckShip.position.set(carrier.x,carrier.y,carrier.z);
  landscape.add(deckShip);
  terrain.useCarrier(deckShip);
  const flares=defensiveFlares(landscape,planeScene,atmosphere.noiseTex);
  const mounts=stores(landscape,planeScene,jet),sensor=targetingCamera(renderer,landscape);
  const track=createChase(camera,ground),motion={};
  let width=0,height=0,orbitX=0,orbitY=0,lastView=-1;
  let tier,effects;
  // Apply the same resolved switches before a benchmark draw, a manual
  // profile change and an adaptive in-flight resize. Never set per-mesh
  // flags by traversing the scene in the render loop.
  function applyEffects(){
    tier=settings.fidelity??settings.quality*2;
    effects=graphicsEffects(settings,tier);
    atmosphere.renderOptions(effects);
    renderer.shadowMap.enabled=effects.shadows;
  }
  applyEffects();
  function resize(scale=1,viewportWidth=innerWidth,viewportHeight=innerHeight){
    applyEffects();
    width=viewportWidth;height=viewportHeight;
    budget.reset();scenery.reset();
    const [w,h]=outputSize(width,height,devicePixelRatio||1,settings.quality,settings.nativeResolution,scale);
    renderer.setSize(w,h,false);
    atmosphere.resize(w,h,settings.quality,tier);
    camera.aspect=width/height;
  }
  await preparing('Preparing the North Coast');
  const sceneryError=await sceneryReady;
  if(sceneryError)throw sceneryError;
  atmosphere.useElevation(terrain.elevation.value);
  const waterfalls=cascades(landscape,ground,atmosphere.noiseTex),spray=sprayFilm();
  const crossings=buildCrossings(landscape);
  function updateCamera(f,m,input,dt,view,w){
    const cockpit=view===1,wide=view===2,cut=lastView!==view;
    lastView=view;
    if(view===4){
      const range=17.1*input.range/Math.min(1,Math.sqrt(camera.aspect));
      camera.position.set(0,0,range).applyAxisAngle(X,-input.orbitY).applyAxisAngle(Y,input.orbitX).applyQuaternion(f.rot).add(f.pos);
      camera.position.y=max(camera.position.y,max(0,ground(camera.position.x,camera.position.z))+.84);
      camera.up.copy(f.up);camera.lookAt(f.pos);
      if(input.replay&&height<=540)camera.rotateX(-.072*clamp((input.range-.6)*2.5));
      camera.fov=44;camera.updateProjectionMatrix();camera.updateMatrixWorld();return 1;
    }
    if(view===3&&input.angle===3){
      camera.position.copy(f.pos).addScaledVector(f.forward,4.1).addScaledVector(f.up,.88);
      camera.quaternion.copy(f.rot).multiply(q.setFromAxisAngle(Y,input.orbitX)).multiply(q.setFromAxisAngle(X,-.46+input.orbitY));
      camera.fov=clamp(70*input.range,36,94);camera.updateProjectionMatrix();camera.updateMatrixWorld();return 1;
    }
    if(view===3){
      camera.fov=20.9;
      if(input.angle){
        const front=input.angle===1;
        const eye=front?position(-1.33,1.915,-6.49):position(-4.25,1.65,12.9);
        const aim=front?position(0,.722,-4.076):position(0,.21,5.1);
        const move=eye.sub(aim).multiplyScalar(input.range*(front?.67:1)/Math.min(1,Math.sqrt(camera.aspect)));
        move.applyAxisAngle(X,input.orbitY*(front?-1:1)).applyAxisAngle(Y,input.orbitX);
        camera.position.copy(aim).add(move).applyQuaternion(f.rot).add(f.pos);
        camera.up.copy(f.up);
        camera.lookAt(aim.applyQuaternion(f.rot).add(f.pos));camera.fov=front?34:43;
        camera.updateProjectionMatrix();camera.updateMatrixWorld();return 1;
      }
      const bias=Math.min(1,camera.aspect/1.63);
      camera.position.set(-9.31,1.22,12.63).multiplyScalar(input.range/bias).applyQuaternion(input.transform).applyAxisAngle(X,input.orbitY).applyAxisAngle(Y,input.orbitX).add(f.pos);
      camera.up.copy(Y);
      camera.lookAt(f.pos);
      if(input.menu){
        camera.rotateY(camera.aspect<.9?.012:Math.min(.16,camera.aspect*(.087-.027*input.wide)));
        camera.rotateX(camera.aspect<.9?-.079:.002-.049*input.dispatch);
      }else{camera.rotateY(.172*bias*bias);camera.rotateX(-.021*bias)}
      camera.rotateZ(.107);
      camera.updateProjectionMatrix();camera.updateMatrixWorld();
      return 1;
    }
    if(f.time<.0001||cut||input.seek)orbitX=orbitY=0;
    const {bump,shockPulse}=cameraMotion(motion,f,w.storm,settings.shake);
    camera.userData.shudder=bump*6.1;
    let orbit;
    if(cockpit){
      orbitX=followYaw(orbitX,input,dt,cut||input.seek,0,11);
      orbitY=input.replay?input.orbitY*1.19:damp(orbitY,input.orbitY*1.19,11,dt);
      camera.quaternion.copy(f.rot).multiply(q.setFromAxisAngle(X,f.aoa))
        .multiply(q.setFromAxisAngle(Y,orbitX))
        .multiply(q.setFromAxisAngle(X,-.103-orbitY-.52*f.aoa+.046*bump));
      camera.userData.panX=orbitX;
      camera.userData.panY=orbitY;
      camera.position.copy(f.pos).addScaledVector(f.forward,4.1).addScaledVector(f.up,.88);
      camera.fov=(input.replay?clamp(input.range*60,32,90):60)+shockPulse*2.64;
      orbit=clamp(abs(Math.atan2(Math.sin(orbitX),Math.cos(orbitX)))*2.8+abs(orbitY)*2.5);
      // Keep the combiner's calibrated field of view. Only the scenery
      // outside the canopy receives the peripheral motion cue.
      const target=.82*(1-orbit)*speedRush(f,camera.userData.motionBlur);
      camera.userData.speedRush=input.seek||input.replay||!camera.userData.motionBlur?0:
        cut?target:damp(camera.userData.speedRush||0,target,3.6,dt);
    }else orbit=track(f,m,input,dt,wide,cut,motion);
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return orbit;
  }
  function draw(f,m,input,dt,view,w,flash){
    cameraActors(m);
    // The startup probe owns TIME_ELAPSED_EXT. WebGL permits only
    // one active query for that target, even if Stats was saved on.
    const metered=settings.stats&&!input.benchmark;
    if(metered)stats.start();
    if(owner!==f){owner=f;lastView=-1;camera.userData.shudder=0}
    const groundWeather=w;
    w=observerWeather(w,m.rescue?.pos.y??f.alt);
    if(input.seek)seekCraters(f.time+(f.crashed?f.crashTime||0:0));
    if(wreck&&(!f.crashed||wreck!==f||input.seek)){crash.reset();wreck=null}
    if(f.crashed)view=2;
    camera.userData.motionBlur=effects.motionBlur;
    camera.userData.flightView=view<3&&!f.crashed&&!m.rescue&&!input.replay&&!input.missionFilm;
    jet.surfaceEffects(effects,f,w,dt,effects.grime&&f.agl<600?waterfallSpray(f.pos):0);
    const orbit=f.crashed?0:updateCamera(f,m,input,dt,view,w);
    // Continue updating the selected aircraft camera underneath the
    // weapon view, so the return ends on its current pose and lens.
    const follow=!f.crashed&&view<3&&!input.seek&&!input.replay&&input.weaponCamera?.apply(camera);
    if(follow)w=observerWeather(groundWeather,camera.position.y);
    camera.userData.moving=dt>0&&view<3&&!input.seek&&!input.replay&&!f.crashed&&!follow;
    const cockpit=!follow&&(view===1||view===3&&input.angle===3);
    rim.visible=view===3&&input.angle===1;
    if(rim.visible){
      rim.intensity=1.07;
      rim.position.copy(camera.position).sub(f.pos).applyQuaternion(q.copy(f.rot).invert())
        .sub(a.set(0,.722,-4.076)).normalize().add(a.set(-.92,.16,-.62)).normalize().applyQuaternion(f.rot);
    }
    jet.group.position.copy(f.pos);
    jet.group.quaternion.copy(f.rot).multiply(q.setFromAxisAngle(X,f.aoa)).multiply(q.setFromAxisAngle(Y,f.grounded?0:-.03*f.yaw));
    jet.update(dt,f,camera,canvas.height);
    const wreckTime=release(f,m.rescue);
    let focus=f.pos;
    damage(f,dt,!!input.seek,wreckTime<0);
    if(m.rescue){
      if(wreckTime>=0){
        if(wreck!==f){
          wreck=f;
          crash.begin({...f,pos:jet.group.position.clone(),rot:jet.group.quaternion.clone()},jet);
        }
        crash.update(wreckTime,dt,f,jet);
      }
    }else if(f.crashed)focus=crashCamera(f,dt);
    rescueRig(m.rescue,camera,dt,m.networkFrame,m.playerId,w,f);
    if(input.missionFilm||!follow&&!m.rescue&&!cockpit&&(f.crashed||view>=3)){
      if(input.missionFilm==='impact')clearEye(camera.position);
      else protectCamera(camera,focus,ground);
      camera.updateMatrixWorld();
    }
    shock(jet.group,f,w,camera);
    vapor(jet.group,f,w);
    wake(f,dt,w,canvas.height,!cockpit,effects);
    rain(f,w,canvas.width,canvas.height,!cockpit,m.rescue);
    mounts(f,m,dt,camera,w);
    ships(f,m,dt,camera,groundWeather);
    strikeSite(m);
    deckShip.visible=camera.position.distanceToSquared(deckShip.position)<(m.battle||settings.quality?42000:25000)**2;
    baseDamage(m,f,camera);
    // Water, weather and ground traffic keep moving after the jet is lost.
    const sceneTime=f.time+(m.rescue||f.crashed?f.crashTime||0:0);
    // Traffic, terrain and scenery use the room epoch across pilot lives.
    // The jet, its effects and the player's audio have their own clock.
    const landscapeTime=m.worldTime??sceneTime;
    deckShip.userData.updateDamage(landscapeTime);
    if(deckShip.visible)deckShip.userData.updateSurface(landscapeTime,groundWeather,tier,f,effects);
    station(landscapeTime,camera,groundWeather);
    // Height above the street overestimates clearance beside a glass wall.
    if(!m.rescue){
      const p=camera.position;
      const betweenTowers=p.y<760&&inCity(p.x,p.z,150);
      camera.near=(follow||betweenTowers) ? .55 : Math.max(1.2,Math.min(m.online?4:75,f.agl*.054));
    }
    const tankerNear=support(m,f,camera,sceneTime,!follow&&!cockpit&&!m.rescue);
    if(tankerNear<camera.near)camera.near=tankerNear;
    const closeThreat=drone(f,m,dt,camera,w);
    traffic(f,input.menu?null:m,dt,camera);
    sortieLayer(f,m,camera,canvas.height);
    const missionActors=m?.storyFlight?.actors??m?.opposition?.actors;
    shipWakes(f,missionActors,camera);
    contacts(missionActors,camera);
    landscape.fog.color.copy(groundWeather.haze);landscape.fog.density=groundWeather.fog*1.05;
    const inspection=view===3&&!input.menu;
    const profile=m.online?0:input.menu?m.weather:settings.weather;
    const worldTime=landscapeTime+(groundWeather.startTime||0);
    const exposure=inspection||!effects.shadows?1:lightAtJet(f,w,dt,worldTime);
    const localLight=localLightingAt(f,w,m,camera,exposure,tier,dt,sceneTime,effects);
    renderer.toneMappingExposure=.92*localLight.exposure;
    atmosphere.exposure(localLight.exposure);
    atmosphere.effects(m,sceneTime,follow?input.weaponCamera:null);
    camera.userData.focusDistance=(input.replay||input.missionFilm)&&!cockpit?
      camera.position.distanceTo(input.missionFilm==='impact'&&m.blast||focus):0;
    sunlight(groundWeather,flash,f);key(w,flash,f,exposure,localLight,tier,effects);
    if(inspection&&!coverLight)coverLight=environment(w);
    planeScene.environment=inspection?coverLight:maps[w.deckStorm&&w.storm<.32?0:profile];
    planeScene.environmentIntensity=effects.reflections?(inspection?.68:.54+.31*(1-exposure)):0;
    landscape.environment=maps[inspection?1:profile];landscape.environmentIntensity=effects.reflections?.34:0;
    ramp(camera,settings.quality,landscapeTime,groundWeather);
    camera.updateProjectionMatrix();
    flares(f,m,camera,w,cockpit);
    // Pick an instant in the same moving weather field for the opening
    // formation. Keep the water, cloud volume and ground shadows in sync.
    terrain.update(camera,worldTime,groundWeather,settings.quality,tier,f,effects);
    waterfalls(sceneTime,groundWeather);
    crossings(camera,landscapeTime);
    const plume=effects.spray&&view!==3&&!f.crashed?waterfallSpray(camera.position):0;
    // Clear lingering spray once. A reset also restarts cockpit rain.
    const clearSpray=!effects.spray&&camera.userData.spray?.film>0;
    camera.userData.spray=spray(f,view,plume,clearSpray||input.seek||!!f.crashed);
    strike(f,w,flash,settings.quality);
    ice(f,w,camera,input);
    wash(f,groundWeather,input,effects);
    washLand(f,groundWeather,dt,camera,tier,input,effects);
    airport.update(camera,landscapeTime,groundWeather,f,tier,effects);
    const projected=worldShade.render(landscape,camera,f,groundWeather,jet.group,effects.shadows?Math.max(2,tier):0,sceneTime);
    shade(f,groundWeather,!effects.shadows||projected);
    if(cockpit)deck.moveEye(dt,f,camera,camera.userData.shudder||0);
    // Avoid a second terrain render for an invisible targeting display.
    const pod=!!m.strike?.optics&&!m.strike.pilotView&&!follow&&!input.replay&&!f.crashed;
    const inset=!f.crashed&&!follow&&!cockpit&&!input.replay&&!camera.userData.hideGlass&&sensor.insetSize(width,height)>0;
    reflection.uniforms.waterHistoryMix.value=0;
    sensor.take(f,m,w,view,settings.quality,pod||cockpit||inset);
    reflection.prepare(camera,tier,f,sceneTime,effects);
    // The live title is paced like a flight. Keep stills and the
    // inspection camera full quality and let the idle flyby adapt.
    const still=view===3&&(!input.menu||dt===0)||input.replay;
    const sceneScale=still||!settings.adaptiveScenery?1:scenery.scale*(tier===0?.72:tier===1?.9:1);
    let cloudWidth;
    viewMask.begin(camera);
    try{
      cloudWidth=atmosphere.render(landscape,camera,worldTime,w,flash,f,cockpit,inspection||still&&dt===0,follow||m.rescue?null:jet.group,still?1:budget.scale,settings.adaptiveClouds!==false,sceneScale);
    }finally{viewMask.end()}
    if(!cockpit||orbit>.2||closeThreat){
      closeCam.copy(camera);closeCam.near=cockpit?2.41:.095;closeCam.far=600;closeCam.updateProjectionMatrix();
      if(cockpit&&orbit<=.2)closeCam.layers.set(inboundLayer);
      renderer.clearDepth();
      if(!cockpit)vortex(jet.group,closeCam,f);
      // The released store can share the near pass with its launch
      // aircraft. Keep it visible even just below the wing.
      const showJet=jet.group.visible;
      if(follow&&(input.weaponCamera.phase!=='return'||camera.position.distanceTo(f.pos)<10))jet.group.visible=false;
      renderer.render(planeScene,closeCam);
      jet.group.visible=showJet;
      if(!cockpit&&camera.userData.spray.film)atmosphere.lens();
    }
    if(cockpit){
      deck(dt,f,m,w,camera,planeScene.environment,flash,camera.userData.shudder||0,settings.quality,tier,localLight,effects);
    }
    if(inset||pod)sensor.show(m,width,height,settings.touch,input.bounds);
    if(m.novaBlasts?.length)novaPulse(m.novaBlasts,f.time+(f.crashTime||0),camera);
    if(metered)stats.end(cloudWidth,atmosphere.sceneryWidth,(settings.autoQuality?'Auto · ':'')+profiles[tier]);
    return orbit;
  }
  function sampleFrame(seconds){
    if(settings.adaptiveClouds!==false)budget.sample(seconds);
    if(settings.adaptiveScenery&&(settings.adaptiveClouds===false||budget.scale<1||scenery.scale<1))scenery.sample(seconds);
  }
  let bay;
  function hangar(){
    return bay??=import('./hangar.js').then(({makeBay})=>makeBay(renderer,jet,mounts,coverLight||maps[0],()=>effects)).catch(err=>{bay=null;throw err});
  }
  return {draw,resize,camera,stats,sampleFrame,hangar,noise:atmosphere.noiseTex,
    renderInfo:renderer.info,
    sceneryStats:terrain.sceneryStats,settleScenery:terrain.settleScenery,
    get unscaled(){return budget.scale===1&&scenery.scale===1},
    get sceneryWidth(){return atmosphere.sceneryWidth}};
}
