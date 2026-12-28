import * as T from './three.module.js';
import {boxHit,registerSolids} from './solids.js';

// The two mouths share a shelf, with a rock cut separating the foundations.
export const vent=new T.Vector3(-4906,2700,5375);
export const hatch=new T.Vector3(-4844,2700,5375);
export function quarryContact(a,b,r){
  let first=Infinity;
  for(const {x,y,z} of [vent,hatch]){
    first=Math.min(first,boxHit(a,b,r,x-23,y-125,z-23,x+23,y-2,z+23),
      boxHit(a,b,r,x-14,y-2,z-14,x+14,y,z+14));
  }
  return first;
}

function plant(site,lid,paint){
  const fixed=[],moving=[];
  const steel=0x777d79,black=0x202328,ochre=0xec9b26,white=0xfffff3,edge=0xa2a79e;
  const box=(x,y,z,w,h,d,tint,angle=0)=>fixed.push({x,y,z,w,h,d,tint,angle});
  // Leave a recessed well beneath the lid. The foundation stays put on impact.
  box(0,-70,0,46,111,46,0x948d7e);
  box(0,-14.45,0,24,.2,24,0x101518);
  for(const sign of [-1,1]){
    for(const [y,h,tint] of [[-9.05,10.9,0x948d7e],[-2.8,1.6,steel]]){
      box(0,y,17.5*sign,46,h,11,tint);
      box(17.5*sign,y,0,11,h,24,tint);
    }
    box(0,-8,12*sign,24,13,.35,black);
    box(12*sign,-8,0,.35,13,24,black);
    for(let i=-2;i<=2;i++){
      const x=9*i;
      // Buttresses, cap plates and recessed tie sockets on all four faces.
      box(x,-20,23*sign,3,34,1,steel);
      box(23*sign,-20,x,1,34,3,steel);
      box(x,-4,23*sign,4,1.2,1.7,edge);
      box(23*sign,-4,x,1.7,1.2,4,edge);
      for(const y of [-7,-17,-27]){
        box(x,y,23.5*sign,.85,.85,.14,black);
        box(23.5*sign,y,x,.14,.85,.85,black);
      }
      box(x,-1.9,21*sign,6,.23,1.3,ochre);
      box(x,-1.97,19*sign,.12,.1,7.8,black);
    }
    // Side intake grilles with longitudinal rails and bolted slats.
    box(sign*20,-1,0,3,2,31,black);
    for(const side of [-1,1])box(sign*20+side*1.4,.02,0,.25,.32,31,edge);
    for(let i=-6;i<=6;i++){
      box(sign*20,.02,i*2.3,2.6,.22,.7,steel);
      for(const side of [-1,1])box(sign*20+side,.18,i*2.3,.3,.14,.32,black);
    }
  }
  for(let i=0;i<32;i++){
    const a=Math.PI*i/16,s=Math.sin(a),c=Math.cos(a);
    const ring=(r,y,w,h,d,tint)=>box(r*s,y,r*c,w,h,d,tint,a);
    ring(15.7,-1,3.22,2,2,i%2?ochre:black);
    ring(14,-1.16,2.8,1.7,1.6,black);
    ring(12.7,-1.26,2.53,1.54,1.35,steel);
    ring(14,-.24,.95,.26,1.12,steel);
    ring(14,-.05,.46,.18,.46,edge);
    // Inner locking dogs shear from their seats and tumble into the shaft.
    moving.push({x:12.7*s,y:-.27,z:12.7*c,w:1.24,h:.44,d:1.32,tint:edge,angle:a,dog:i});
  }
  for(let i=-5;i<=5;i++){
    const w=2*Math.sqrt(144-4*i*i);
    const slat=(x,y,width,h,d,tint)=>moving.push({x,y,z:2*i,w:width,h,d,tint,angle:0,row:i});
    slat(0,-.55,w,.9,1.86,0x353a38);
    slat(0,-1.16,w-.6,.32,.54,steel);
    for(const side of [-1,1])slat(side*(w/2-.7),-.04,.37,.14,.37,edge);
  }
  if(paint){
    moving.push({x:0,y:0,z:0,w:4.3,h:.25,d:22,tint:white,angle:0,mark:true},
      {x:0,y:.01,z:0,w:22,h:.25,d:4.3,tint:white,angle:0,mark:true});
  }
  const geometry=new T.BoxGeometry(),material=new T.MeshStandardMaterial();
  const o=new T.Object3D(),color=new T.Color();
  function render(mesh,parts,t){
    const drop=12*t;
    mesh.position.copy(lid);mesh.position.y-=drop;
    parts.forEach(({x,y,z,w,h,d,tint,angle,row,dog,mark},i)=>{
      o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.set(0,angle,0,'YXZ');
      if(row!=null){
        const roll=t*Math.sin(row*4+1)*.39;
        // Rotate each beam and its fittings about the same local axis.
        o.position.x=x*Math.cos(roll)-(y+.55)*Math.sin(roll);
        o.position.y=-.55+x*Math.sin(roll)+(y+.55)*Math.cos(roll)-t*(2.1-.04*Math.abs(row));
        o.rotation.z=roll;
      }else if(dog!=null){
        const inward=t*(3.8+1.6*Math.cos(dog*7));
        o.position.x-=inward*Math.sin(angle);o.position.z-=inward*Math.cos(angle);
        o.position.y+=t*(-2.1+.32*Math.sin(dog*4));
        o.rotation.x=t*(2+dog%4);
      }else if(mark)o.scale.multiplyScalar(Math.max(0,1-50*t));
      o.updateMatrix();mesh.setMatrixAt(i,o.matrix);
      mesh.setColorAt(i,color.setHex(tint).multiplyScalar(1-.88*t));
    });
    mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
  }
  const frame=new T.InstancedMesh(geometry,material,fixed.length);
  const mesh=new T.InstancedMesh(geometry,material,moving.length);
  mesh.name=paint?'Pressure vent':'Road service hatch';
  frame.name=mesh.name+' foundation';
  render(frame,fixed,0);render(mesh,moving,0);site.add(mesh,frame);
  let last=0;
  return age=>{
    const t=Math.max(0,Math.min(1,age/1.4));
    if(t===last)return;
    last=t;render(mesh,moving,t*t);
  };
}

let detach;
export function createQuarry(scene){
  let site,marked,plain;
  detach?.();
  detach=registerSolids('quarry',(a,b,r)=>site?.visible?quarryContact(a,b,r):Infinity);
  return m=>{
    if(m.id!==24){if(site)site.visible=false;return}
    if(!site){
      site=new T.Group();site.name='Quarry';
      marked=plant(site,vent,true);plain=plant(site,hatch,false);scene.add(site);
    }
    site.visible=true;
    marked(m.blast?m.blastAge??0:0);
    const road=m.bombMiss&&m.burst&&Math.hypot(m.burst.x-hatch.x,m.burst.z-hatch.z)<24;
    plain(road?m.burstAge??0:0);
  };
}
