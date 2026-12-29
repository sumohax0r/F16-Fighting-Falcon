import * as T from './three.module.js';
import {parkingReference} from './parking.js';
import {wingmate} from './formation-jet.js';
import {mercy} from './mercy.js';
import {missionDetail} from './mission-detail.js';
import {surfaceHit,splitSurface,tumbleSurface} from './mission-breakup.js';
import {shadeMission} from './mission-light.js';
import {buoy} from './mission-buoy.js';
import {tug} from './mission-tug.js';
import {patrol} from './mission-patrol.js';
import {ferry,boat,pier} from './harbor.js';
import {truck,launcher,station,beacon} from './northstar-ground.js';
import {bomber,interceptor} from './sortie-aircraft.js';
import {metalwork,rocketModel,rocketGeometry} from './pursuit.js';

// Keep the spun projectile at its physical size. Only its luminous wake
// is widened for distant cameras.
function tracerRound(){
  const {hull,finish}=metalwork();
  const brass=0xbb6f32,steel=0x555c63;
  const rings=[[-.119,0,steel],[-.11,.005,steel],[-.091,.011,0xe7c14d],
    [-.073,.015,0xc89426],[-.067,.015,steel],[-.032,.015,steel],
    [-.031,.016,brass],[-.024,.016,brass],[-.023,.015,steel],[-.019,.015,steel],
    [-.018,.016,brass],[-.012,.016,brass],[-.011,.015,steel],[0,.013,steel],
    [0,.009,0x29262a],[-.003,.008,0xff9040],[-.003,0,0xffebac]];
  hull(steel,0,rings.map(([z,r,c])=>[z,0,r,r,1,c]),12);
  return finish('Tracer');
}

// Actor shots can change slots while scrubbing the tape. Keep the streak
// attached to the local +Z axis so it never joins two different rounds.
function projectile(missile){
  const model=missile?rocketModel(Infinity):tracerRound();
  model.name=missile?'Intercept missile':'Tracer';
  const length=missile?32:19;
  const radius=missile?.45:.18;
  const positions=[],colors=[],indices=[];
  // Each profile gives axial fraction, radius and radiance. Keep the hot
  // throat concentric while the cooling margins curl away from the axis.
  function plume(sides,profile,heat,phase=0,drift=0){
    let j=0;
    for(const [t,r,alpha] of profile){
      const start=positions.length/3;
      const angle=phase+t*2.4;
      const offset=drift*(.12+t);
      const h=heat*(1-t)**3;
      for(let i=0;i<sides;i++){
        const a=i*2*Math.PI/sides;
        const eddy=Math.sin(3*a+13*t+phase)+.5*Math.sin(5*a-24*t);
        const size=r*(1+.19*t*eddy);
        positions.push(radius*(size*Math.cos(a)+offset*Math.cos(angle)),
          radius*(size*Math.sin(a)+offset*Math.sin(angle)),t*length);
        colors.push(1,.083+.84*h,.009+.74*h*h,alpha*(1+.27*t*eddy));
        if(j){
          const k=start+i,n=start+(i+1)%sides;
          indices.push(k-sides,n-sides,n,k-sides,n,k);
        }
      }
      j++;
    }
  }
  // Short expansion cells in the exhaust, smooth decay on gun rounds.
  plume(10,missile?[
    [0,.12,.95],[.025,.39,1],[.059,.22,.84],[.095,.37,.97],[.14,.21,.68],
    [.185,.32,.8],[.235,.19,.51],[.29,.27,.6],[.38,.21,.42],[.51,.15,.27],
    [.64,.11,.14],[.8,.04,0]
  ]:[
    [0,.04,.7],[.006,.35,1],[.019,.45,1],[.05,.43,.98],[.13,.38,.87],
    [.24,.34,.72],[.37,.3,.58],[.51,.24,.41],[.67,.19,.25],[.82,.13,.11],[1,.03,0]
  ],1);
  plume(10,[[0,.14,.18],[.025,.69,.54],[.068,.88,.5],[.13,.75,.37],[.21,.81,.36],
    [.32,.71,.28],[.45,.67,.2],[.54,.54,.14],[.69,.44,.096],[.84,.31,.052],[1,.16,0]],.49);
  plume(10,[[0,.23,0],[.03,1.32,.16],[.094,1.91,.19],[.2,1.65,.13],[.34,1.83,.1],
    [.49,1.58,.069],[.64,1.31,.044],[.76,1.26,.024],[.94,.72,0]],.2);
  for(let i=0;i<5;i++){
    const t=.09+.057*i;
    plume(5,[[t,.05,0],[t+.105,.16,.18],[t+.26,.11,.095],[t+.46,.035,0]],.44,i*2.4,.86+.13*i);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Approximate optical thickness across each shell. Fade at grazing
  // angles and soften the effect when looking straight up the plume.
  const trail=new T.Mesh(geometry,new T.ShaderMaterial({
    vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`
      varying vec4 heat;
      varying vec3 surface,eye;
      varying float axial;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        surface=normalize(normalMatrix*normal);
        eye=-p.xyz;
        axial=abs(dot(normalize(modelViewMatrix[2].xyz),normalize(eye)));
        heat=color;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec4 heat;
      varying vec3 surface,eye;
      varying float axial;
      void main(){
        float facing=max(0.,dot(normalize(surface),normalize(eye)));
        float depth=mix(facing*facing,1.,pow(axial,8.));
        gl_FragColor=vec4(heat.rgb,heat.a*depth*smoothstep(.15,1.5,eye.z));
        #include <colorspace_fragment>
      }`
  }));
  trail.position.z=missile?1.61:0;
  model.add(trail);
  return model;
}

// Four ripped aft casing quarters, each still holding its own fin. They
// inherit the incoming heading. Absolute time makes rewinding reversible.
function casingBurst(){
  const {surface,panel,finish}=metalwork();
  const tears=[.042,-.028,.016,-.055,.031];
  surface(0xd0c9ba,4,4,(u,v,i,j)=>{
    const a=(u-.5)*Math.PI/2,r=j===0?.114:.098;
    const z=[-.35+tears[i],-.29,-.24,.24,.29][j];
    return [r*Math.sin(a),r*Math.cos(a),z,[0x292729,0x9f3929,0xd0c9ba,0x686564,0x302b29][j]];
  });
  panel(0x48515a,[0,.095,-.17],[0,.095,.27],[0,.25,.25],[0,.25,.072]);
  panel(0xb8b7ad,[0,.25,.072],[0,.25,.25],[.04,.31,.24],[.04,.31,.167]);
  const shell=finish('Aft skin');
  const shards=new T.InstancedMesh(shell.geometry,shell.material,4);
  shards.name='Split missile casing';
  shards.frustumCulled=false;
  const piece=new T.Object3D();
  shards.userData.animate=t=>{
    for(let i=0;i<4;i++){
      const angle=i*Math.PI/2+Math.PI/4;
      const travel=(1-Math.exp(-2.8*t))/2.8,r=(23+7*i)*travel;
      piece.position.set(-Math.sin(angle)*r,Math.cos(angle)*r,(60-9*i)*-travel);
      piece.rotation.set(t*(8+i),t*(i-1.5)*7,angle+4*t);
      piece.scale.setScalar(Math.min(1,(1.25-t)*4));
      piece.updateMatrix();
      shards.setMatrixAt(i,piece.matrix);
    }
    shards.instanceMatrix.needsUpdate=true;
  };
  return shards;
}

// Conservative distances from the actor pivot, including moving blades,
// wing lights, projectile plumes and the entire sliding pier leaf.
const radius={heli:16,fighter:14,kite:13,bomber:36,ferry:36,boat:9,patrol:9,
  tug:9,buoy:7,pier:66,truck:10,launcher:8,station:44,beacon:18,missile:42,tracer:26,casing:34};

// The same scene supplies both the pilot view and electro-optical sight.
// Pool by type, not by actor identity, so seeking or retrying a sortie
// cannot accumulate discarded models. Detach inactive models completely.
export function createSortieLayer(scene,jet){
  const factories={heli:mercy,fighter:interceptor,kite:()=>parkingReference(jet)?wingmate(jet):interceptor(),bomber,ferry,boat,patrol,tug,buoy,pier,truck,launcher,station,beacon,
    missile:()=>projectile(true),tracer:()=>projectile(false),casing:casingBurst};
  const pools=new Map();
  const frustum=new T.Frustum(),clip=new T.Matrix4(),bounds=new T.Sphere();
  const sight=new T.Vector3(),offset=new T.Vector3();
  let active=false;
  return (f,m,camera,height)=>{
    const actors=m?.storyFlight?.actors??m?.opposition?.actors;
    if(!active&&!actors?.length)return;
    const footprint=camera&&height?2*Math.tan(camera.fov*Math.PI/360)/(height*(camera.zoom||1)):0;
    const cull=footprint&&camera.isPerspectiveCamera;
    if(cull)frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    // Keep the targeting display independent of the pilot's view. Enclose
    // its entire diagonal, including the temporary zoom-out after a hit.
    // Without a known sight direction retain the full-resolution scene.
    let spread=Infinity;
    if(m?.sensor?.isVector3&&f.pos){
      const distance=sight.subVectors(m.sensor,f.pos).length();
      const width=Math.max(400,m.strike?.optics?m.strike.span??560:0);
      spread=Math.max(.008,width*(m.blastAge<2.8?3.5:1)/Math.max(1,distance));
      sight.normalize();
    }
    active=false;
    for(const pool of pools.values())pool.used=0;
    if(actors)for(const actor of actors){
      if(!actor.pos)continue;
      let kind=actor.kind;
      let burst;
      if(actor.hidden&&kind==='missile'){
        // Hidden also means expired or withdrawn. Require a recorded
        // air strike at this round's terminal position, including the
        // small overshoot of a swept hit during the last physics step.
        burst=m.impacts?.find(hit=>hit.kind==='air'&&f.time>=hit.time&&
          f.time-hit.time<1.25&&hit.pos.distanceToSquared(actor.pos)<24*24);
        if(!burst)continue;
        kind='casing';
      }
      if(kind==='fighter'&&/^kite\b/i.test(actor.label))kind='kite';
      if(kind==='beacon'&&/buoy/i.test(actor.label))kind='buoy';
      if(kind==='boat'&&actor.label==='Tug')kind='tug';
      if(kind==='boat'&&(actor.hostile||/cutter|picket/i.test(actor.label)))kind='patrol';
      if(!Object.hasOwn(factories,kind))continue;
      const hit=actor.hidden&&!burst&&surfaceHit(kind,actor,m,f.time);
      if(actor.hidden&&!burst&&!hit)continue;
      const origin=hit?.pos??burst?.pos??actor.pos;
      const reach=radius[kind]+(hit?24:0);
      let scoped=!!m.sensor;
      if(scoped&&Number.isFinite(spread)){
        const along=offset.subVectors(origin,f.pos).dot(sight);
        const margin=reach+3;
        scoped=along>=-margin&&offset.addScaledVector(sight,-along).lengthSq()<=
          (margin+spread*(along+margin))**2;
      }
      // Cull before allocating, deforming or simplifying a pooled model.
      // The animated poses below are absolute and can resume on any frame.
      if(cull&&!scoped&&!frustum.intersectsSphere(bounds.set(origin,reach)))continue;
      const key=hit?'wreck:'+kind:kind;
      let pool=pools.get(key);
      if(!pool)pools.set(key,pool={models:[],used:0});
      const slot=pool.used++;
      let model=pool.models[slot];
      if(!model){
        const first=pool.models[0];
        if(first&&!first.userData.animate)model=first.clone();
        else if(hit)model=splitSurface(kind,pools.get(kind)?.models[0]??factories[kind]());
        else model=factories[kind]();
        pool.models.push(model);
      }
      if(!model.parent)scene.add(model);
      model.position.copy(origin);
      model.rotation.set(actor.pitch||0,-(actor.hdg||0),-(actor.bank||0),'YXZ');
      if(hit){
        tumbleSurface(model,kind,f.time-hit.time);
        active=true;
        continue;
      }
      if(burst){
        const age=f.time-burst.time;
        model.position.y-=4.905*age*age;
        model.userData.animate(age);
        active=true;
        continue;
      }
      if(kind==='missile'||kind==='tracer'){
        if(kind==='missile')model.geometry=rocketGeometry(scoped?0:camera?.position.distanceTo(actor.pos)??0);
        const distance=f.pos?.distanceTo(actor.pos)??0;
        const width=1+Math.min(9,distance*.002);
        model.children[0].scale.set(width,width,1+.12*Math.sin(91*f.time+slot));
      }
      model.userData.animate?.(f.time,actor,f,m?.storyFlight,m);
      // A zoomed optical sight shares this scene. Keep its subjects sharp.
      if(kind!=='missile'&&kind!=='tracer'){
        const detail=footprint&&!scoped?footprint*camera.position.distanceTo(actor.pos):0;
        shadeMission(model,kind);
        missionDetail(model,detail);
      }
      active=true;
    }
    for(const {models,used} of pools.values()){
      for(let i=used;i<models.length;i++)models[i].removeFromParent();
    }
  };
}
