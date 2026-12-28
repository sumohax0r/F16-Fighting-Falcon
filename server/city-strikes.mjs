import {cities,cityLots} from '../dist/skyline-plan.js';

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
    const d=districts[district],down=this.destroyed[district],hits=[];
    const [px,py,pz]=point;
    const destroy=id=>{
      const target=d.lots[id];
      const bearing=Math.round(Math.atan2(pz-target.z,px-target.x)*100);
      down.add(id);
      hits.push([district,id,Math.round(time*100),bearing]);
    };
    destroy(lot);
    // Secondary failures use the closest point on the oriented building.
    // A strike high on a glass tower leaves the low houses below intact.
    if(radius>0){
      for(let i=cell(px-radius);i<=cell(px+radius);i++)for(let j=cell(pz-radius);j<=cell(pz+radius);j++){
        const ids=d.cells.get(i*65536+j);
        if(!ids)continue;
        for(const id of ids){
          if(down.has(id))continue;
          const {x,z,h,w,d:depth,dx=1,dz=0}=d.lots[id];
          const a=px-x,b=pz-z;
          const r=Math.max(0,Math.abs(a*dx+b*dz)-w/2),s=Math.max(0,Math.abs(b*dx-a*dz)-depth/2);
          const height=Math.max(0,py-d.city.y-h);
          if(r*r+s*s+height*height<=radius*radius)destroy(id);
        }
      }
    }
    this.history=this.history.concat(hits);
    return point;
  }
}
