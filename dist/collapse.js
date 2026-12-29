// Keep the real facade and roof for the short interval between losing a
// support and hitting the ground. Only occupied index ranges are copied,
// and only while the collapse is in view. Replay reconstructs from the
// same immutable vertex arrays, including after the original lot is hidden.
import * as T from './three.module.js';

const {min,max,abs,sqrt,hypot,cos,sin}=Math;
const sat=x=>min(1,max(0,x));
export function fallProfile(b,p,ground){
  const base=max(b.bottom,ground(b.x,b.z));
  let roof=b.eaves+b.rise;
  for(const cap of b.crown||[])roof=max(roof,cap.eaves);
  const height=max(1,roof-base);
  const ox=p.x-b.x,oz=p.z-b.z,range=hypot(ox,oz);
  const nx=range>.5?ox/range:b.dx,nz=range>.5?oz/range:b.dz;
  const delay=min(.39,max(0,range-min(b.w,b.d))*.009);
  // The crown falls as a single mass first. The lower storeys reach the
  // pile earlier and stop, progressively swallowing the falling wall.
  return {base,height,nx,nz,delay,span:min(4.9,.44+.228*sqrt(height)),
    width:max(1,abs(nx*b.dx+nz*b.dz)*b.w+abs(nz*b.dx-nx*b.dz)*b.d)};
}

function copyLot(group,part,material){
  const {geometry:g,saved}=part;
  // Each property owns consecutive, disjoint vertices in its batch.
  let lo=Infinity,hi=0;
  for(const v of saved){lo=min(lo,v);hi=max(hi,v)}
  const start=group.xyz.length,end=(hi+1)*3;
  const {position,color,surface}=g.attributes;
  for(let n=lo*3;n<end;n++){
    group.xyz.push(position.array[n]);
    group.paint.push(color.array[n]);
    group.panel.push(surface?.array[n]??0);
  }
  for(const i of saved)group.index.push(i-lo+start/3);
  group.material=material;
  return [start,group.xyz.length];
}

function build(parent,hits,mat,shellOnly){
  const batches=new Map(),meshes=[];
  for(const {b,fall} of hits){
    const material=b.facade??mat;
    if(!batches.has(material))batches.set(material,{xyz:[],paint:[],panel:[],index:[],lots:[]});
    const group=batches.get(material);
    for(const part of b.parts){
      if(!part.geometry||!part.saved?.length)continue;
      const [start,end]=copyLot(group,part,material);
      group.lots.push({b,fall,start,end});
      if(shellOnly)break;
    }
  }
  for(const {xyz,paint,panel,index,lots,material} of batches.values()){
    if(!lots.length)continue;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color',new T.Float32BufferAttribute(paint,3));
    geo.setAttribute('surface',new T.Float32BufferAttribute(panel,3));
    geo.setIndex(index);geo.computeBoundingSphere();geo.boundingSphere.radius+=18;
    const mesh=new T.Mesh(geo,material);
    mesh.name='Failing walls and roof';
    parent.add(mesh);
    meshes.push({mesh,lots,rest:geo.attributes.position.array.slice()});
  }
  return meshes;
}

export function collapse(parent,targets,mat,shellOnly=false){
  const hits=targets.filter(t=>t.fall);
  if(!hits.length)return;
  const duration=Math.max(...hits.map(({fall:f})=>f.delay+f.span));
  let pieces,last;
  function release(){
    if(!pieces)return;
    for(const {mesh} of pieces){
      parent.remove(mesh);
      mesh.geometry.dispose();
    }
    pieces=last=undefined;
  }
  function update(age){
    if(age<0||age>=duration){release();return}
    if(age===last)return;
    last=age;
    pieces??=build(parent,hits,mat,shellOnly);
    for(const {mesh,lots,rest} of pieces){
      const attr=mesh.geometry.attributes.position,a=attr.array;
      for(const {b,fall,start,end} of lots){
        const {base,height,nx,nz,delay,span,width}=fall,t=sat((age-delay)/span);
        const lean=min(.24,.26*width/height)*t*(2-t),c=cos(lean),s=sin(lean);
        const drop=t*t*(height+width*.4+2);
        const sink=base-1.5;
        for(let i=start;i<end;i+=3){
          const x=rest[i],z=rest[i+2],h=rest[i+1]-base;
          // An eccentric hit shears the near edge first. The crown tips
          // into the failed side, then grinds down through the dust front.
          const u=(x-b.x)*nx+(z-b.z)*nz;
          const y=h*c-u*s-drop;
          const slip=(h*s+u*(c-1))*sat((y+1.5)/max(1.5,h*.2));
          a[i]=x+slip*nx;
          a[i+1]=t===1?sink:max(sink,base+y);
          a[i+2]=z+slip*nz;
        }
      }
      attr.needsUpdate=true;
    }
  }
  return {update,release,duration};
}
