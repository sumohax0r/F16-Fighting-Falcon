// A curved contact strip under the skid or water wake. Reuse the existing
// track draw call. Skip airborne segments and fit both edges to the ground.
import {BufferAttribute,DynamicDrawUsage,Vector3} from './three.module.js';

const segments=48;
export function contactTrack(mesh,pathAt,baseAt){
  const geometry=mesh.geometry;
  const rows=Array.from({length:segments+1},()=>new Vector3());
  const distance=new Float32Array(rows.length),contact=new Uint8Array(rows.length);
  const state={normal:new Vector3()};
  const xyz=new BufferAttribute(new Float32Array(9*rows.length),3).setUsage(DynamicDrawUsage);
  const uv=new BufferAttribute(new Float32Array(6*rows.length),2).setUsage(DynamicDrawUsage);
  const index=new BufferAttribute(new Uint16Array(12*segments),1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position',xyz);
  geometry.setAttribute('uv',uv);
  geometry.deleteAttribute('normal');
  geometry.setIndex(index);
  mesh.frustumCulled=false;

  return function trace(s,t){
    const end=Math.min(t,s.water?4.5:10);
    // Spend more samples early in the skid when the wreck is moving fast.
    for(let i=0;i<=segments;i++){
      const u=i/segments,p=pathAt(rows[i],end*u*(.55+.45*u),state);
      contact[i]=s.water||state.rise<.12;
      if(i)distance[i]=distance[i-1]+p.distanceTo(rows[i-1]);
    }
    const length=Math.max(.01,distance[segments]),width=s.water?6:2.29;
    let n=0;
    for(let i=0;i<=segments;i++){
      const p=rows[i],a=rows[Math.max(0,i-1)],b=rows[Math.min(segments,i+1)];
      const dx=b.x-a.x,dz=b.z-a.z,scale=width/Math.max(.001,Math.hypot(dx,dz));
      const k=i*3;
      for(let j=-1;j<=1;j++){
        const x=p.x-j*dz*scale,z=p.z+j*dx*scale;
        const y=s.water||!j?p.y:baseAt(x,z);
        xyz.setXYZ(k+1+j,x,y+.052,z);
        uv.setXY(k+1+j,.5+.5*j,distance[i]/length);
      }
      if(i&&contact[i]&&contact[i-1]&&distance[i]>distance[i-1]){
        for(let j=k;j<k+2;j++){
          index.array[n++]=j-3;index.array[n++]=j-2;index.array[n++]=j;
          index.array[n++]=j;index.array[n++]=j-2;index.array[n++]=j+1;
        }
      }
    }
    geometry.setDrawRange(0,n);
    xyz.needsUpdate=uv.needsUpdate=index.needsUpdate=true;
  };
}
