import * as T from './three.module.js';
import {position,clamp} from './flight.js';
import {wingPanels} from './panels.js';

// Disconnected airframe sections keep their release velocity. Bluff-body drag
// pulls them back into the slipstream as their inertia carries them outward.
export function damageModel(scene,jet){
  const panels=wingPanels(scene,jet);
  const debris=[];
  const max=160,locations=new Float32Array(max*3),colors=new Float32Array(max*3);
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(locations,3).setUsage(T.DynamicDrawUsage));
  geom.setAttribute('color',new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage));
  const sparks=new T.Points(geom,new T.PointsMaterial({size:.079,vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
  sparks.visible=false;sparks.frustumCulled=false;scene.add(sparks);
  const particles=Array.from({length:max},()=>({pos:position(),vel:position(),age:3}));
  let count=0,prev=-1,start=0,live=0;
  function scatter(piece,origin){
    const group=jet.parts[piece];
    if(!group)return;
    // Follow the same seeded spin and sparks on a replay. Bare pylons
    // can shed hot fragments but cannot shed a second copy of a tank.
    let state=(origin.skinSeed|0)^Math.imul(piece+1,0x513a17);
    const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
    const bare=piece<2&&!group.visible;
    const obj=bare?new T.Object3D():group.clone(true);
    group.getWorldPosition(obj.position);group.getWorldQuaternion(obj.quaternion);
    const v=origin.forward.clone().multiplyScalar(origin.speed);
    if(origin.crashed&&origin.surface!=='air'){
      v.multiplyScalar(.095+random()*.085);
      v.y=6+random()*15;
    }
    const side=piece===4?0:Math.sign(group.position.x)||1;
    v.addScaledVector(origin.right,side*(piece<2?2.4:9)).addScaledVector(origin.up,piece<2?-3:piece===4?7:2);
    const spin=position(random()-.5,random()-.5,random()-.5).normalize();
    group.visible=false;
    if(bare)obj.position.addScaledVector(origin.up,.411);
    else{
      scene.add(obj);debris.push({obj,v,spin,t:0,drag:piece<2?.00022:.00056});
    }
    for(let j=0;j<40;j++){
      const spark=particles[start++%max];
      spark.pos.copy(obj.position);spark.vel.copy(v).multiplyScalar(.93+random()*.067);
      spark.vel.addScaledVector(origin.up,random()*19-9).addScaledVector(origin.right,random()*17-8);
      spark.age=0;
    }
    live=Math.min(max,live+40);
  }
  function reset(){
    count=start=live=0;
    for(const part of jet.parts)part.visible=true;
    for(const d of debris)scene.remove(d.obj);
    debris.length=0;particles.forEach(p=>p.age=3);sparks.visible=false;
  }
  return (f,dt,snap=false,abandoned=false)=>{
    const lost=!abandoned&&f.crashed&&f.surface!=='water'&&(f.speed>=145||Math.abs(f.climb)>23)?7:f.losses;
    const restore=snap||prev>f.time||lost<count||prev<0;
    if(restore)reset();
    panels(f,dt,restore);
    prev=f.time;
    if(lost===0)return;
    if(restore){
      while(count<lost)jet.parts[count++].visible=false;
      return;
    }
    if(count<lost)jet.group.updateMatrixWorld(true);
    while(count<lost)scatter(count++,f);
    for(let i=debris.length-1;i>=0;i--){
      const d=debris[i];d.t+=dt;
      d.v.y-=dt*9.81;
      d.v.multiplyScalar(1-clamp(d.drag*d.v.length()*dt));
      d.obj.position.addScaledVector(d.v,dt);
      if(d.drag)d.obj.rotateOnAxis(d.spin,(d.drag>.0003?6.3:2.8)*dt);
      const floor=Math.max(0,f.ground(d.obj.position.x,d.obj.position.z))+.29;
      if(d.obj.position.y<floor){
        d.v.x*=.76;d.v.z*=.76;d.v.y=Math.abs(d.v.y)*.26;
        d.obj.position.y=floor;
        if(d.v.lengthSq()<1.21)d.drag=0;
      }
      if(d.t>6 || d.obj.position.distanceToSquared(f.pos)>290000){scene.remove(d.obj);debris.splice(i,1)}
    }
    if(!live)return;
    // The newest embers occupy the tail of the ring. Once the first
    // cold one is reached all older slots are cold too.
    const decay=Math.exp(-dt*.44);
    let n=0;
    for(;n<live;n++){
      const p=particles[(start-1-n)%max];
      p.age+=dt;
      if(p.age>=1/1.12)break;
      p.vel.multiplyScalar(decay);p.vel.y-=dt*9.81;
      p.pos.addScaledVector(p.vel,dt);
      p.pos.toArray(locations,n*3);
      const fire=clamp(1-p.age*1.12);
      const hot=fire*fire,white=hot*hot;
      colors[n*3]=fire*2;colors[n*3+1]=hot*.75+white*.32;colors[n*3+2]=white*.41;
    }
    live=n;
    geom.setDrawRange(0,n);sparks.visible=n>0;
    if(n)for(const attr of [geom.attributes.position,geom.attributes.color]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,n*3);attr.needsUpdate=true;
    }
  };
}
