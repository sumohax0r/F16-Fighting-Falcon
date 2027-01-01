import {Group,Mesh,Box3,Sphere,Vector3,BufferGeometry,MeshStandardMaterial,DoubleSide} from './three.module.js';
import {fullMissionGeometry} from './mission-detail.js';

// Split the real shell by its structural joints. Markers are often above
// the object (12 m for Roadblock, 10 m for a mine). Gunboats keep moving
// while hidden, so allow their recorded post-impact travel along the lane.
const sections={
  launcher:(x,y,z)=>y>2.7?(x<0?2:3):z<-1.7?1:0,
  beacon:(x,y)=>y<3?0:y<8?1:y<12?2:3,
  buoy:(x,y)=>y>2.15?3:y>1.14?2:x<0?0:1,
  patrol:(x,y,z)=>y>3.5?3:y>1.55?2:z<0?0:1,
  boat:(x,y,z)=>y>3?3:y>1.3?2:z<0?0:1,
  ferry:(x,y,z)=>y>5?3:y>3?2:z<0?0:1
};
const duration=3.25;

export function surfaceHit(kind,actor,m,time){
  if(!Object.hasOwn(sections,kind))return;
  const p=actor.pos;
  if(kind==='beacon'&&m.burstGround&&m.burst&&time>=m.burstTime&&
      time-m.burstTime<duration&&m.burst.distanceToSquared(p)<256)
    return {time:m.burstTime,pos:p};
  for(let i=(m.impacts?.length??0)-1;i>=0;i--){
    const hit=m.impacts[i],t=time-hit.time;
    if(t<0||t>=duration)continue;
    if(hit.kind!==(kind==='buoy'||kind==='boat'||kind==='ferry'?'water':'ground'))continue;
    const r=kind==='patrol'?2+9*t:2;
    const dx=p.x-hit.pos.x,dz=p.z-hit.pos.z;
    if(Math.abs(p.y-hit.pos.y)>13||dx*dx+dz*dz>r*r)continue;
    return {time:hit.time,pos:kind==='patrol'?hit.pos:p};
  }
}

// Only the indices are new. The darkened two-sided material also shows
// the underside of torn deck plates, with no powered lamp batch.
const scorched=new MeshStandardMaterial({color:0x917d72,vertexColors:true,roughness:.94,side:DoubleSide});
export function splitSurface(kind,source){
  const root=new Group(),split=sections[kind];
  root.name=kind+' wreckage';
  let body;
  source.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.geometry.attributes.color)return;
    if(!body||mesh.geometry.attributes.position.count>body.attributes.position.count)
      body=fullMissionGeometry(mesh.geometry);
  });
  const p=body.attributes.position,indices=body.index?.array;
  const bins=Array.from({length:4},()=>({indices:[],bounds:new Box3()}));
  const a=new Vector3(),b=new Vector3(),c=new Vector3();
  for(let i=0;i<(indices?.length??p.count);i+=3){
    const u=indices?indices[i]:i,v=indices?indices[i+1]:i+1,w=indices?indices[i+2]:i+2;
    a.fromBufferAttribute(p,u);b.fromBufferAttribute(p,v);c.fromBufferAttribute(p,w);
    const bin=bins[split((a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3,(a.z+b.z+c.z)/3)];
    bin.indices.push(u,v,w);
    bin.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }
  for(const {indices,bounds} of bins){
    if(!indices.length)continue;
    const g=new BufferGeometry();
    for(const [key,attr] of Object.entries(body.attributes))g.setAttribute(key,attr);
    g.setIndex(indices);
    // Cull each section by the plates that actually belong to it.
    g.boundingSphere=bounds.getBoundingSphere(new Sphere());
    const mesh=new Mesh(g,scorched),pivot=new Group();
    bounds.getCenter(mesh.position).negate();
    const i=root.children.length,v=i<2?1+i:4+i;
    pivot.userData.fall=(v+Math.sqrt(v*v+19.62*Math.max(0,-mesh.position.y)))/9.81;
    pivot.add(mesh);
    root.add(pivot);
  }
  return root;
}

// Evaluate from the event time, never the previous pose. Scrubbing,
// dropped frames and reusing a wreck slot all yield the same transform.
export function tumbleSurface(model,kind,t){
  const water=kind!=='launcher'&&kind!=='beacon';
  for(let i=0;i<model.children.length;i++){
    const pivot=model.children[i];
    const side=i%2?1:-1,p=pivot.position.copy(pivot.children[0].position).negate();
    const v=i<2?1+i:4+i;
    const fall=pivot.userData.fall;
    const u=Math.min(t,fall),drift=1-Math.exp(-1.85*u);
    const spread=i<2?1.6:4;
    p.x+=side*spread*drift;
    p.z+=(i-1.5)*drift;
    p.y+=v*u-4.905*u*u;
    if(t>fall){
      const age=t-fall;
      // The shell hits the water with momentum, then slows as it sinks.
      // Dry metal rebounds once at a fraction of its impact speed.
      if(water)p.y-=age*(kind==='ferry'?5:2.5)+.42*(1-Math.exp(-age*5));
      else p.y+=Math.max(0,age*(.15*(9.81*fall-v)-4.905*age));
    }
    pivot.rotation.set((i-1.4)*u,side*.6*u,side*(i<2?.7:2.45)*u);
    pivot.scale.setScalar(Math.min(1,(duration-t)*2));
  }
}
