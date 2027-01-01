// Keep the real facade and roof for the short interval between losing a
// support and hitting the ground. Only occupied index ranges are copied,
// and only while the collapse is in view. Replay reconstructs from the
// same immutable vertex arrays, including after the original lot is hidden.
import * as T from './three.module.js';
import {boxHit} from './solids.js';
import {triangleHit} from './district-solids.js';
import {fracture} from './collapse-sections.js';

const {min,max,abs,sqrt,hypot,cos,sin}=Math;
const sat=x=>min(1,max(0,x));
export function fallProfile(b,p,ground,support=null){
  const base=max(b.bottom,support?.grade??ground(b.x,b.z));
  let roof=b.eaves+b.rise;
  for(const cap of b.crown||[])roof=max(roof,cap.eaves);
  const height=max(1,roof-base);
  const ox=p.x-b.x,oz=p.z-b.z,range=hypot(ox,oz);
  // An eccentric cut pulls the frame towards the missing footings.
  // A symmetric cut has no preferred direction, so retain the strike axis.
  const tilt=sat((support?.bias??0)*2.5)*sat((support?.loss??0)*4);
  let nx=range>.5?ox/range:b.dx,nz=range>.5?oz/range:b.dz;
  if(tilt){
    nx+=(support.nx-nx)*tilt;nz+=(support.nz-nz)*tilt;
    const norm=hypot(nx,nz);
    if(norm>.001){nx/=norm;nz/=norm}
    else{nx=support.nx;nz=support.nz}
  }
  const delay=min(.39,max(0,range-min(b.w,b.d))*.009);
  let depth=support?.depth??0;
  if(support?.floor)for(const u of [-b.w,0,b.w])for(const v of [-b.d,0,b.d]){
    depth=max(depth,base-support.floor(b.x+b.dx*u-b.dz*v,b.z+b.dz*u+b.dx*v));
  }
  // Allow the full gravity drop into the deepest cell. Compress time only
  // for exceptionally tall skyline landmarks to bound their active life.
  const gravity=max(9.81,2*(height+depth)/(8.8**2));
  const strike=support?.failed?0:sat(((p.y??base)-base)/height);
  return {base,height,nx,nz,delay,support,gravity,strike,span:.72+sqrt(2*(height+depth)/gravity),
    width:max(1,abs(nx*b.dx+nz*b.dz)*b.w+abs(nz*b.dx-nx*b.dz)*b.d)};
}

function releaseTime(b,f,x,z,q,gap){
  const along=((x-b.x)*f.nx+(z-b.z)*f.nz)/f.width;
  const across=.32*sat(.5-.5*along)*(1-.55*(f.support?.loss??0));
  // Frame connections transfer the failure across the footprint and
  // between storeys. Exposed footings release before supported neighbours.
  return f.delay+(across+.14*abs(q-f.strike))*(1-.7*sat(gap/2));
}
const clearance=(f,x,z)=>max(0,f.base-(f.support?.floor?.(x,z)??f.base));
const fallTime=(f,q,gap)=>sqrt(2*(f.height*q+gap)/f.gravity);

// Used by perimeter dust vents as well as the moving wall sections.
// The bearing samples belong to this strike even after replay seeks.
export function sectionImpact(b,f,x,z,q){
  const gap=clearance(f,x,z);
  return releaseTime(b,f,x,z,q,gap)+fallTime(f,q,gap);
}

function copyLot(group,b,part){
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
  return {start,end:group.xyz.length,x:b.x,z:b.z,level:0,levels:1};
}

function motion(section,b,f){
  const {x,z,level,levels}=section;
  const top=(level+1)/levels;
  const seed=sin(2.7*x+z*1.17+5.3*level);
  const gap=clearance(f,x,z);
  const onset=releaseTime(b,f,x,z,top,gap);
  const flight=fallTime(f,top,gap);
  const finish=onset+flight+.24;
  const loss=f.support?.loss??0,bias=f.support?.bias??0;
  const draw=.23+.77*sat(loss+gap*.19);
  // On a broad symmetric cut, opposing sides fold in towards the centre.
  // On an eccentric cut the failed side pulls the other bays with it.
  const inward=1.45*draw/max(1,hypot(x-b.x,z-b.z));
  const pull=1-loss*(1-bias)+inward*f.width*bias*sat(4*loss);
  let nx=f.nx*pull+(b.x-x)*inward-f.nz*seed*.34;
  let nz=f.nz*pull+(b.z-z)*inward+f.nx*seed*.34;
  const norm=hypot(nx,nz);
  if(norm>.001){nx/=norm;nz/=norm}else{nx=f.nx;nz=f.nz}
  const band=f.height/levels;
  const angle=min(.62+.18*seed,11/band,(.33*band+1)/f.width);
  const slide=min(7,f.width*.61,(.67+.72*draw+.35*seed)*flight);
  return {...section,nx,nz,angle,slide,onset,flight,finish,
    pivot:f.base+band*level,fall:f};
}

function pose(body,age,rest,a){
  const {fall:f,start,end,nx,nz,x,z,pivot,flight}=body;
  const t=age-body.onset;
  if(t<=0){a.set(rest.subarray(start,end),start);return}
  // Release the transient shell into the permanent wreck. Degenerate
  // its triangles once to avoid flattened roof textures over the crater.
  if(age>=body.finish){
    const y=f.support?.floor?.(x,z)??f.base;
    for(let i=start;i<end;i+=3){a[i]=x;a[i+1]=y;a[i+2]=z}
    return;
  }
  const drop=.5*f.gravity*t*t;
  // Torque builds during the first 120 ms. Detached sections retain
  // angular momentum until their lower edges meet the debris bed.
  const turn=t<.12?t*t/.24:t-.06;
  const lean=body.angle*sat(turn/max(.16,flight-.06)),c=cos(lean),s=sin(lean);
  const shift=body.slide*sat(t/max(.16,flight));
  const crush=sat((t-flight)/.24);
  for(let i=start;i<end;i+=3){
    const rx=rest[i],rz=rest[i+2],h=rest[i+1]-pivot;
    const u=(rx-x)*nx+(rz-z)*nz;
    const slip=h*s+u*(c-1)+shift;
    const px=rx+slip*nx,pz=rz+slip*nz;
    const y=pivot+h*c-u*s-drop;
    // Preserve the rigid span until contact. Lower courses then stop
    // against the sampled bowl while the upper ones crush down over them.
    const floor=min(rest[i+1],(f.support?.floor?.(px,pz)??f.base)-.08);
    a[i]=px;
    a[i+1]=floor+max(0,y-floor)*(1-crush*crush);
    a[i+2]=pz;
  }
}

function build(parent,hits,mat,shellOnly){
  const batches=new Map(),meshes=[];
  // Keep the wave's existing index limit. A local strike gets a bounded
  // fracture pass, sharing one draw per material with the simpler shells.
  let remaining=shellOnly?0:128,indices=48000;
  for(const {b,fall} of hits){
    const material=b.facade??mat;
    if(!batches.has(material))batches.set(material,{xyz:[],paint:[],panel:[],index:[],lots:[],material});
    const group=batches.get(material);
    const parts=b.parts.filter(part=>part.geometry&&part.saved?.length);
    if(!parts.length)continue;
    const levels=min(6,max(2,Math.ceil(fall.height/7)));
    let sections;
    if(remaining>=levels*4&&parts[0].saved.length<=indices){
      const detail=[];
      for(const part of parts){
        if(part.saved.length>indices)break;
        detail.push(part);indices-=part.saved.length;
      }
      sections=fracture(group,b,fall,detail,levels);
      remaining-=sections.length;
    }else sections=[copyLot(group,b,parts[0])];
    for(const section of sections)group.lots.push(motion(section,b,fall));
  }
  for(const {xyz,paint,panel,index,lots,material} of batches.values()){
    if(!lots.length)continue;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color',new T.Float32BufferAttribute(paint,3));
    geo.setAttribute('surface',new T.Float32BufferAttribute(panel,3));
    geo.setIndex(index);geo.computeBoundingSphere();geo.boundingSphere.radius+=40;
    const mesh=new T.Mesh(geo,material);
    mesh.name='Failing walls and roof';
    parent.add(mesh);
    // Corner indices never cross a fracture. Keep one view of each
    // body for swept contact, updated only when its pose changes.
    if(!shellOnly){
      let cursor=0;
      for(const body of lots){
        body.first=cursor;
        while(cursor<index.length&&index[cursor]*3<body.end)cursor+=3;
        body.limit=cursor;
        body.xyz=geo.attributes.position.array.subarray(body.start,body.end);
        body.bounds=new T.Box3().setFromArray(body.xyz);
      }
    }
    meshes.push({mesh,lots,rest:geo.attributes.position.array.slice()});
  }
  return meshes;
}

export function collapse(parent,targets,mat,shellOnly=false){
  const hits=targets.filter(t=>t.fall);
  if(!hits.length)return;
  // Spend the fracture budget first on undermined and directly hit lots.
  if(!shellOnly)hits.sort((a,b)=>(b.fall.support?.loss??0)-(a.fall.support?.loss??0)
    ||a.fall.delay-b.fall.delay);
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
    if(age<-.0001||age>=duration){release();return}
    if(age===last)return;
    pieces??=build(parent,hits,mat,shellOnly);
    for(const {mesh,lots,rest} of pieces){
      const attr=mesh.geometry.attributes.position,a=attr.array;
      let dirty=false;
      for(const body of lots){
        if(age<=body.onset&&(last===undefined||last<=body.onset))continue;
        if(age>=body.finish&&last>=body.finish)continue;
        pose(body,age,rest,a);
        if(body.bounds&&age<body.finish)body.bounds.setFromArray(body.xyz);
        dirty=true;
      }
      if(dirty)attr.needsUpdate=true;
    }
    last=age;
  }
  function hit(a,b,r=0){
    if(!pieces||shellOnly)return Infinity;
    let first=Infinity;
    for(const {mesh,lots} of pieces){
      const g=mesh.geometry,p=g.attributes.position.array,indices=g.index.array;
      for(const body of lots){
        if(last>=body.finish)continue;
        const {min:lo,max:hi}=body.bounds;
        if(boxHit(a,b,r,lo.x,lo.y,lo.z,hi.x,hi.y,hi.z)>=first)continue;
        for(let i=body.first;i<body.limit;i+=3){
          first=min(first,triangleHit(a,b,r,p,3*indices[i],3*indices[i+1],3*indices[i+2]));
          if(first===0)return 0;
        }
      }
    }
    return first;
  }
  return {update,release,duration,hit};
}
