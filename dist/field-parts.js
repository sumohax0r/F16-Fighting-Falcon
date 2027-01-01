// Local spatial index for the airfield batches and listening post. Read
// live instance matrices on contact, including collapse shear and replay.
import {Box3,Vector3,Matrix4} from './three.module.js';
import {boxHit} from './solids.js';

const cell=x=>Math.floor(x/16);
const lo=new Vector3(),hi=new Vector3(),extent=new Box3(),matrix=new Matrix4();
const a=new Vector3(),b=new Vector3(),u=new Vector3(),v=new Vector3();
export function fieldParts(origin){
  const grid=new Map(),bounds=new Box3();
  let query=0;
  function add(g,m,mesh,i){
    if(!g.boundingBox)g.computeBoundingBox();
    const shape=g.boundingBox;
    extent.copy(shape).applyMatrix4(m);
    // Pavement, ground markings and hangar floors are wheel surfaces.
    if(mesh&&extent.max.y<.27)return;
    // Collapse can scatter the centre by four metres and shear tall poles.
    if(mesh){
      extent.expandByScalar(4+.1*(extent.max.y-extent.min.y));
      extent.min.y=Math.min(0,extent.min.y);
    }
    bounds.union(extent);
    const item={region:extent.clone(),shape,mesh,i,inverse:mesh?null:m.clone().invert(),
      round:g.type==='CylinderGeometry',sphere:g.type==='SphereGeometry',seen:0};
    for(let x=cell(extent.min.x);x<=cell(extent.max.x);x++)
      for(let z=cell(extent.min.z);z<=cell(extent.max.z);z++){
        const key=x*4096+z;
        if(!grid.has(key))grid.set(key,[]);
        grid.get(key).push(item);
      }
  }
  function hit(start,end,r){
    a.copy(start).sub(origin);b.copy(end).sub(origin);
    const {min,max}=bounds;
    if(boxHit(a,b,r,min.x,min.y,min.z,max.x,max.y,max.z)===Infinity)return Infinity;
    query++;
    lo.copy(a).min(b).addScalar(-r).max(min);
    hi.copy(a).max(b).addScalar(r).min(max);
    let best=Infinity;
    const endX=cell(hi.x),endZ=cell(hi.z),startZ=cell(lo.z);
    for(let x=cell(lo.x);x<=endX;x++)for(let z=startZ;z<=endZ;z++){
      const list=grid.get(x*4096+z);
      if(!list)continue;
      for(const item of list){
        if(item.seen===query)continue;
        item.seen=query;
        const {min:l,max:h}=item.region;
        if(hi.x<l.x||hi.y<l.y||hi.z<l.z||lo.x>h.x||lo.y>h.y||lo.z>h.z)continue;
        const {min:p,max:q}=item.shape;
        let inverse=item.inverse;
        if(item.mesh){
          item.mesh.getMatrixAt(item.i,matrix);
          const e=matrix.elements;
          // Most intact hangar panels are aligned with the field. Clip in
          // field space until a collapse introduces rotation or shear.
          if(!item.round&&!item.sphere&&e[0]>0&&e[5]>0&&e[10]>0&&
             !(e[1]||e[2]||e[4]||e[6]||e[8]||e[9])){
            best=Math.min(best,boxHit(a,b,r,e[12]+p.x*e[0],e[13]+p.y*e[5],e[14]+p.z*e[10],
              e[12]+q.x*e[0],e[13]+q.y*e[5],e[14]+q.z*e[10]));
            if(best===0)return 0;
            continue;
          }
          inverse=matrix.invert();
        }
        u.copy(a).applyMatrix4(inverse);v.copy(b).applyMatrix4(inverse);
        const e=inverse.elements;
        const rx=r&&r*Math.hypot(e[0],e[4],e[8]),ry=r&&r*Math.hypot(e[1],e[5],e[9]),rz=r&&r*Math.hypot(e[2],e[6],e[10]);
        let t=boxHit(u,v,0,p.x-rx,p.y-ry,p.z-rz,q.x+rx,q.y+ry,q.z+rz);
        if(t>=best)continue;
        // Solve entry into the radome or a cylindrical wall after
        // clipping against its caps. Cylinders ignore axial distance.
        if(item.round||item.sphere){
          const y=item.sphere?u.y:0,dy=item.sphere?v.y-u.y:0;
          const dx=v.x-u.x,dz=v.z-u.z,R=1+Math.max(rx,rz,item.sphere?ry:0);
          if((u.x+t*dx)**2+(y+t*dy)**2+(u.z+t*dz)**2>R*R){
            const A=dx*dx+dy*dy+dz*dz,B=u.x*dx+y*dy+u.z*dz,C=u.x*u.x+y*y+u.z*u.z-R*R;
            if(!A||B*B<A*C)continue;
            const entry=(-B-Math.sqrt(B*B-A*C))/A;
            if(entry<t||entry>1||item.round&&Math.abs(u.y+entry*(v.y-u.y))>.5+ry)continue;
            t=entry;
          }
        }
        if(t===0)return 0;
        best=Math.min(best,t);
      }
    }
    return best;
  }
  return {add,hit};
}
