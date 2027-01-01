// Reuse the same indexed triangles for flight, contact and the final heap.
// Every pose is evaluated from impact time so a reverse seek is lossless.
import * as T from './three.module.js';
import {craterOffset,craterRevision} from './craters.js';
const {abs,min,max,hypot,sqrt,sin,cos}=Math;
const g=9.81;

// Capture only the land-supported runs. A later cut under this lot should
// lower the rubble too, without lowering the decks of intact piers.
export function followGround(batch,start){
  (batch.beds??=[]).push({start,end:3*batch.vertexCount});
}

// Heavy members get less kick. On a failed foundation the collapsing
// floors carry much of their mass inward, towards the unsupported side.
export function looseSlab(batch,chunks,b,fall,ground,origin,random,slab){
  const {u,v,a,length,width,thickness,color,roof}=slab;
  const sx=b.x+b.dx*u-b.dz*v,sz=b.z+b.dz*u+b.dx*v;
  const {support,base,height}=fall;
  const bearing=Math.atan2(sz-origin.z,sx-origin.x)+.94*(random()-.5);
  const mass=sqrt(length*width*thickness);
  const push=(.8+random())/(1+.35*mass+hypot(sx-origin.x,sz-origin.z)*.038);
  const reach=(roof?3.7:8.4)*push;
  const sink=support?min(1,support.loss+.4*support.bias):0;
  const drag=roof?.42:.19;
  let dx=cos(bearing)*reach+sink*drag*(b.x-sx+(support?.nx??0)*b.w);
  let dz=sin(bearing)*reach+sink*drag*(b.z-sz+(support?.nz??0)*b.d);
  const scale=min(1,11/max(.001,hypot(dx,dz)));
  dx*=scale;dz*=scale;
  const hitX=sx+dx,hitZ=sz+dz;
  const gx=(ground(hitX+1,hitZ)-ground(hitX-1,hitZ))*.5;
  const gz=(ground(hitX,hitZ+1)-ground(hitX,hitZ-1))*.5;
  // Damped tangential momentum and the local grade set the short skid.
  const slideX=max(-1.6,min(1.6,.11*dx-1.7*gx));
  const slideZ=max(-1.6,min(1.6,.11*dz-1.7*gz));
  const x=hitX+slideX,z=hitZ+slideZ;
  const c=b.dx*cos(a)-b.dz*sin(a),s=b.dx*sin(a)+b.dz*cos(a);
  const w=length*.5,d=width*.5,h=thickness*.5;
  // Fit one plane to the four contacts so that the landed block stays
  // rigid across the lip. Seat it on its highest supporting corner.
  const seat=(u,v)=>ground(x+c*u-s*v,z+s*u+c*v);
  const l=seat(-w,-d),r=seat(w,-d),p=seat(w,d),q=seat(-w,d);
  const pitch=(r+p-l-q)/(2*length),bank=(p+q-l-r)/(2*width);
  const floor=ground(x,z),y=max(floor,(l+p)*.5,(r+q)*.5)+h-.07;
  const P=(u,v,t)=>[x+c*u-s*t,y+v+u*pitch+t*bank,z+s*u+c*t];
  const start=batch.vertexCount*3;
  batch.solid(P,0,-h,0,length,thickness,width,color);
  // The district builder omits buried undersides. These can turn over.
  batch.face(0x38312d,[P(-w,-h,-d),P(-w,-h,d),P(w,-h,d),P(w,-h,-d)]);
  const contact=ground(hitX,hitZ)-floor;
  const level=roof?height*(.65+.28*random()):min(height*.74,max(height*.23,origin.y-base));
  const above=max(.5,max(base+level,ground(sx,sz)+h)-y-contact);
  const speed=roof?push:1.8+5.6*push;
  const incoming=sqrt(speed*speed+2*g*above);
  const duration=(speed+incoming)/g;
  const delay=fall.delay+(roof?max(0,fall.span*.91-duration):0)+.13*random();
  const rebound=min(2.8,incoming*(.22/(1+.3*mass)));
  chunks.push({start,end:3*batch.vertexCount,x,y,z,dx,dz,above,speed,duration,delay,
    bearing,spin:(random()-.5)*12,roll:(random()-.5)*9,contact,slideX,slideZ,rebound});
}

// Store heights before any crater offset, with enough precision to return
// the exact original float on rewind. Moving blocks follow one centre of
// support, while stationary fill and broken footings follow every vertex.
function trackGround(beds,chunks,a){
  const fixed=[],loose=[];
  function fill(start,end){
    if(start>=end)return;
    const heights=new Float64Array((end-start)/3);
    for(let i=start;i<end;i+=3)heights[(i-start)/3]=a[i+1]-craterOffset(a[i],a[i+2]);
    fixed.push({start,end,heights});
  }
  let n=0;
  for(let {start,end} of beds){
    while(n<chunks.length&&chunks[n].end<=start)n++;
    while(n<chunks.length&&chunks[n].start<end){
      const c=chunks[n++];
      fill(start,c.start);
      c.cut=craterOffset(c.x,c.z);
      loose.push(c);
      start=c.end;
    }
    fill(start,end);
  }
  return ()=>{
    let changed=false;
    for(const c of loose){
      const shift=craterOffset(c.x,c.z)-c.cut;
      if(shift!==c.shift){changed=true;c.shift=shift}
    }
    for(const {start,end,heights} of fixed){
      for(let i=start;i<end;i+=3){
        const y=Math.fround(heights[(i-start)/3]+craterOffset(a[i],a[i+2]));
        if(y!==a[i+1]){a[i+1]=y;changed=true}
      }
    }
    return changed;
  };
}

export function tumblingSlabs(geometry,chunks,beds){
  if(!chunks.length&&!beds)return null;
  const attr=geometry.attributes.position,array=attr.array;
  const matrix=new T.Matrix4(),euler=new T.Euler(),v=new T.Vector3();
  const bounds=geometry.boundingBox;
  let last=-1,end=0,revision=craterRevision;
  const refit=beds&&trackGround(beds,chunks,array);
  // Static interiors would block a chunk's future landing spot while
  // it is airborne. Sweeps use its actual, changing triangle positions.
  if(geometry.interiors?.length){
    let n=0;
    geometry.interiors=geometry.interiors.filter(({start})=>{
      const k=3*geometry.index.array[start];
      while(n<chunks.length&&chunks[n].end<=k)n++;
      return n===chunks.length||k<chunks[n].start;
    });
  }
  for(const c of chunks){
    c.rest=array.slice(c.start,c.end);
    c.shift=0;
    c.stop=c.duration+2*(c.rebound||0)/g;
    end=max(end,(c.delay||0)+c.stop);
    // Include high roofs and long bridge pieces in both broad phases.
    let radius=0;
    for(let k=0;k<c.rest.length;k+=3)
      radius=max(radius,hypot(c.rest[k]-c.x,c.rest[k+1]-c.y,c.rest[k+2]-c.z));
    c.span=radius+max(abs(c.dx),abs(c.dz))+max(abs(c.slideX||0),abs(c.slideZ||0));
    c.low=c.y-radius+min(0,c.contact||0);
    c.high=c.y+radius+max(0,c.contact||0)+c.above+c.speed*c.speed/(2*g);
    bounds.expandByPoint(v.set(c.x-c.span,c.low,c.z-c.span));
    bounds.expandByPoint(v.set(c.x+c.span,c.high,c.z+c.span));
  }
  if(beds){
    // The deformation atlas holds offsets from -16 m to +3.5 m.
    geometry.rubbleMargin=20;
    bounds.min.y-=geometry.rubbleMargin;bounds.max.y+=geometry.rubbleMargin;
  }
  bounds.getBoundingSphere(geometry.boundingSphere);
  if(chunks.length)attr.setUsage(T.DynamicDrawUsage);
  return age=>{
    const changed=refit&&revision!==craterRevision&&refit();
    revision=craterRevision;
    if(!changed&&(last===age||age>=end&&last>=end))return;
    let dirty=changed;
    for(const c of chunks){
      const t=age-(c.delay||0);
      if(!changed&&t>=c.stop&&last-(c.delay||0)>=c.stop)continue;
      dirty=true;
      if(t>=c.stop){
        array.set(c.rest,c.start);
        if(c.shift)for(let i=c.start+1;i<c.end;i+=3)array[i]+=c.shift;
        continue;
      }
      const flight=max(0,min(t,c.duration));
      const remaining=1-flight/c.duration;
      let lift=c.above+flight*(c.speed-.5*g*flight);
      let slide=1;
      if(t>=c.duration){
        const tau=t-c.duration;
        lift=tau*(c.rebound-.5*g*tau);
        slide=(1-tau/(c.stop-c.duration))**2;
      }
      matrix.makeRotationFromEuler(euler.set(c.spin*remaining,c.bearing*remaining,(c.roll??4.12)*remaining));
      matrix.setPosition(c.x-c.dx*remaining-(c.slideX||0)*slide,
        c.y+lift+(c.contact||0)*slide+c.shift*(1-remaining),c.z-c.dz*remaining-(c.slideZ||0)*slide);
      for(let k=0;k<c.rest.length;k+=3){
        v.set(c.rest[k]-c.x,c.rest[k+1]-c.y,c.rest[k+2]-c.z);
        v.applyMatrix4(matrix).toArray(array,c.start+k);
      }
    }
    last=age;
    if(dirty)attr.needsUpdate=true;
  };
}
