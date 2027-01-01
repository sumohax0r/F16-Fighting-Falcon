import {cities,cityLots,districtRadius} from '../dist/skyline-plan.js';
import {pageKey,sampleCrater,cutHeight,craterProfile,craterReach} from '../dist/crater-profile.js';
import {foundationSupport} from '../dist/foundation.js';

// Share the immutable survey between rooms. Index the rotated footprint
// bounds so a low, fast missile only tests lots along its current step.
const span=128;
const cell=x=>Math.floor(x/span);
let districts;
function index(city){
  const lots=cityLots(city),cells=new Map();
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,roof=0;
  for(const [id,l] of lots.entries()){
    const w=(l.wx??l.w)/2,d=(l.wz??l.d)/2;
    const a=cell(l.x-w),b=cell(l.x+w),c=cell(l.z-d),e=cell(l.z+d);
    left=Math.min(left,a);right=Math.max(right,b);
    top=Math.min(top,c);bottom=Math.max(bottom,e);roof=Math.max(roof,l.h);
    for(let i=a;i<=b;i++)for(let j=c;j<=e;j++){
      const k=i*65536+j;
      if(!cells.has(k))cells.set(k,[]);
      cells.get(k).push(id);
    }
  }
  return {city,lots,cells,left,right,top,bottom,roof};
}

// Slab intersection in the lot's street-aligned coordinate system. Treat
// zero velocity explicitly, including vertical drops and grazing contact.
function entry(l,x,y,z,vx,vy,vz){
  const {dx=1,dz=0}=l;
  x-=l.x;z-=l.z;
  let lo=0,hi=1;
  function clip(p,v,size){
    if(!v)return Math.abs(p)<=size;
    const near=(-size-p)/v,far=(size-p)/v;
    lo=Math.max(lo,Math.min(near,far));hi=Math.min(hi,Math.max(near,far));
    return lo<=hi;
  }
  return clip(y-l.h/2,vy,l.h/2)&&clip(x*dx+z*dz,vx*dx+vz*dz,l.w/2)&&
    clip(z*dx-x*dz,vz*dx-vx*dz,l.d/2)?lo:Infinity;
}

// A room needs just the height byte of each affected 6.25 m sample.
// Retain earlier cuts even if no foundation failed on the first pass.
function citySoil(){
  const tiles=new Map();
  const delta=(i,j)=>((tiles.get(pageKey(i>>5,j>>5))?.[(i&31)+(j&31)*32]??128)-128)*.125;
  const offset=(x,z)=>sampleCrater(x,z,delta);
  function stamp(hit){
    for(const [key,{points}] of hit.parts){
      if(!points.length)continue;
      let tile=tiles.get(key);
      if(!tile)tiles.set(key,tile=new Uint8Array(32*32).fill(128));
      for(const [i,j,height,,floor] of points){
        const k=i+j*32;
        tile[k]=cutHeight(tile[k],height,floor);
      }
    }
  }
  return {offset,stamp};
}

export class CityStrikes{
  destroyed=cities.map(()=>new Set());
  history=[];
  strike(start,end,time,radius=0){
    const [x,y,z]=start,[u,v,w]=end;
    if(!districts&&!cities.some(c=>Math.min(x,u)<=c.x+8192&&Math.max(x,u)>=c.x-8192&&
      Math.min(z,w)<=c.z+8192&&Math.max(z,w)>=c.z-8192))return null;
    districts??=cities.map(index);
    let first=Infinity,district,lot;
    for(const [n,d] of districts.entries()){
      if(Math.min(y,v)>d.city.y+d.roof||Math.max(y,v)<d.city.y)continue;
      const a=Math.max(d.left,cell(Math.min(x,u))),b=Math.min(d.right,cell(Math.max(x,u)));
      const c=Math.max(d.top,cell(Math.min(z,w))),e=Math.min(d.bottom,cell(Math.max(z,w)));
      if(a>b||c>e)continue;
      for(let i=a;i<=b;i++)for(let j=c;j<=e;j++){
        const ids=d.cells.get(i*65536+j);
        if(!ids)continue;
        for(const id of ids){
          if(this.destroyed[n].has(id))continue;
          const t=entry(d.lots[id],x,y-d.city.y,z,u-x,v-y,w-z);
          if(t<first){first=t;district=n;lot=id}
        }
      }
    }
    if(first===Infinity)return null;

    // Snapshots may outlive the current simulation step. Append without
    // mutating their history. No client-supplied coordinates or lot IDs.
    const point=start.map((p,i)=>p+(end[i]-p)*first);
    this.area(point,time,radius,district,lot);
    return point;
  }
  // Explosions near a frontage can also open a hole for the next missile,
  // even when the initiating strike was a crash or landed in the street.
  area(point,time,radius,district,lot,cutReach=0){
    const [px,py,pz]=point;
    if(district==null){
      const n=cities.findIndex(c=>Math.abs(px-c.x)<8192&&Math.abs(pz-c.z)<8192);
      if(n<0)return;
      districts??=cities.map(index);
      district=n;
    }
    const d=districts[district],down=this.destroyed[district],hits=[];
    const destroy=id=>{
      const target=d.lots[id];
      const bearing=Math.round(Math.atan2(pz-target.z,px-target.x)*100);
      down.add(id);
      hits.push([district,id,Math.round(time*100),bearing]);
    };
    if(lot!=null)destroy(lot);
    // Secondary failures use the closest point on the oriented building.
    // A strike high on a glass tower leaves the low houses below intact.
    const reach=Math.max(radius,cutReach);
    if(reach>0){
      for(let i=cell(px-reach);i<=cell(px+reach);i++)for(let j=cell(pz-reach);j<=cell(pz+reach);j++){
        const ids=d.cells.get(i*65536+j);
        if(!ids)continue;
        for(const id of ids){
          if(down.has(id))continue;
          const {x,z,h,w,d:depth,dx=1,dz=0}=d.lots[id];
          const a=px-x,b=pz-z;
          const r=Math.max(0,Math.abs(a*dx+b*dz)-w/2),s=Math.max(0,Math.abs(b*dx-a*dz)-depth/2);
          const distance=r*r+s*s,height=Math.max(0,py-d.city.y-h);
          if(distance+height*height<=radius*radius)destroy(id);
          else if(cutReach&&distance<=cutReach*cutReach){
            const slab={x,z,dx,dz,w:w/2,d:depth/2};
            if(foundationSupport(slab,this.soil.offset)?.failed)destroy(id);
          }
        }
      }
    }
    if(hits.length)this.history=this.history.concat(hits);
  }
  // Ground contacts follow previous cuts. The surveyed streets and lots
  // are level at the city elevation, below the server's 100 m maxima.
  // Use the same rounded impact and velocity that pilots receive.
  excavate({kind,pos:[x,y,z],time,surface,radius,velocity}){
    if(surface==='air'||surface==='ship'||surface==='deck')return;
    const district=cities.findIndex(c=>Math.abs(x-c.x)<districtRadius&&Math.abs(z-c.z)<districtRadius);
    if(district<0)return;
    const city=cities[district],soil=this.soil??=citySoil();
    if(surface==='ground')y=city.y+soil.offset(x,z);
    const course=velocity&&{x:velocity[0],y:velocity[1],z:velocity[2]};
    const hit=craterProfile(()=>city.y,soil.offset,{x,y,z},radius,time,kind,course);
    if(!hit)return;
    soil.stamp(hit);
    districts??=cities.map(index);
    this.area([x,y,z],time,radius,district,undefined,craterReach(radius,kind));
  }
}
