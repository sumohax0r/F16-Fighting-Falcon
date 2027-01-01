// Index small runs of adjacent world-space triangles. Keep references into
// the original buffers so damage and replay edits take effect immediately.
const {min,max,floor,abs}=Math;
const size=32,cell=x=>floor(x/size);
export function districtGrid(){
  const grid=new Map(),rooms=new Map();
  let ceiling=-Infinity,query=0;
  function add(geometry,fragments){
    let fragment=0;
    const p=geometry.attributes.position.array,index=geometry.index?.array;
    const count=index?index.length:p.length/3;
    for(const {q,top,start} of geometry.interiors||[]){
      const [[x,y,z],right,,far]=q;
      const u=right[0]-x,v=right[2]-z,s=far[0]-x,t=far[2]-z;
      const room={x,y,z,top,u,v,s,t,start,index};
      if(geometry.rubbleMargin)room.positions=p;
      for(let i=cell(x+min(0,u)+min(0,s));i<=cell(x+max(0,u)+max(0,s));i++){
        for(let j=cell(z+min(0,v)+min(0,t));j<=cell(z+max(0,v)+max(0,t));j++){
          const key=i*65536+j;
          if(!rooms.has(key))rooms.set(key,[]);
          rooms.get(key).push(room);
        }
      }
    }
    delete geometry.interiors;
    for(let start=0;start<count;){
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      let end=start;
      do{
        for(let j=0;j<3;j++){
          const i=3*(index?index[end]:end);
          x0=min(x0,p[i]);x1=max(x1,p[i]);
          y0=min(y0,p[i+1]);y1=max(y1,p[i+1]);
          z0=min(z0,p[i+2]);z1=max(z1,p[i+2]);
          end++;
        }
        if(end===count||end-start>=36)break;
        const next=3*(index?index[end]:end);
        // Consecutive lots can belong to opposite ends of a district.
        if(p[next]<x0-24||p[next]>x1+24||p[next+2]<z0-24||p[next+2]>z1+24)break;
      }while(x1-x0<48&&z1-z0<48);
      // A roof slab is indexed once along its complete ballistic arc.
      // Narrow-phase triangles still use the current replay positions.
      if(fragments?.length){
        const first=3*(index?index[start]:start),last=3*(index?index[end-1]:end-1);
        while(fragment<fragments.length&&fragments[fragment].end<=first)fragment++;
        for(let j=fragment;j<fragments.length&&fragments[j].start<=last;j++){
          const c=fragments[j];
          x0=min(x0,c.x-c.span);x1=max(x1,c.x+c.span);
          z0=min(z0,c.z-c.span);z1=max(z1,c.z+c.span);
          y0=min(y0,c.low);y1=max(y1,c.high);
        }
      }
      // A later cut or rewind may move the entire heap vertically.
      if(geometry.rubbleMargin){y0-=geometry.rubbleMargin;y1+=geometry.rubbleMargin}
      const run={p,index,roadFaces:geometry.roadFaces,start,end,x0,x1,y0,y1,z0,z1,seen:0};
      ceiling=max(ceiling,y1);
      for(let i=cell(x0);i<=cell(x1);i++)for(let j=cell(z0);j<=cell(z1);j++){
        const key=i*65536+j;
        let list=grid.get(key);
        if(!list)grid.set(key,list=[]);
        list.push(run);
      }
      start=end;
    }
  }
  function hit(a,b,r=0,jet=false,broad=false,flight){
    // Cull an empty, drivable road in the broad pass too. A low pass
    // from below must still encounter the underside of a flyover.
    const wheels=jet&&flight?.gear>=.96;
    const clearance=wheels?(broad?min(a.y,b.y):flight.pos.y+min(0,a.y-b.y))-.65:0;
    const bottom=min(a.y,b.y)-r;
    if(bottom>ceiling||!Number.isFinite(a.x+a.y+a.z+b.x+b.y+b.z+r))return Infinity;
    const candidates=rooms.get(cell(a.x)*65536+cell(a.z));
    if(candidates)for(const room of candidates){
      const y=room.positions?room.positions[3*room.index[room.start]+1]:room.y;
      if(a.y<y||a.y>y+room.top-room.y||!room.index[room.start+1])continue;
      const {u,v,s,t}=room,x=a.x-room.x,z=a.z-room.z;
      const width=x*u+z*v,depth=x*s+z*t;
      if(width>=0&&width<=u*u+v*v&&depth>=0&&depth<=s*s+t*t)return 0;
    }
    const top=max(a.y,b.y)+r,left=min(a.x,b.x)-r,right=max(a.x,b.x)+r,
      back=min(a.z,b.z)-r,front=max(a.z,b.z)+r;
    let first=Infinity;
    query++;
    // Limit each column to the part of the sweep inside it. A diagonal
    // chase-camera move visits a strip of cells instead of an entire city.
    for(let i=cell(left);i<=cell(right);i++){
      let lo=back,hi=front;
      if(b.x!==a.x&&front-back>size){
        const slope=(b.z-a.z)/(b.x-a.x);
        const from=a.z+(i*size-r-a.x)*slope,to=a.z+((i+1)*size+r-a.x)*slope;
        lo=max(lo,min(from,to)-r);hi=min(hi,max(from,to)+r);
      }
      for(let j=cell(lo);j<=cell(hi);j++){
        const list=grid.get(i*65536+j);
        if(!list)continue;
        for(const run of list){
          if(run.seen===query||bottom>run.y1||top<run.y0||left>run.x1||right<run.x0||
            back>run.z1||front<run.z0)continue;
          run.seen=query;
          const {p,index,roadFaces,start,end}=run;
          for(let k=start;k<end;k+=3){
            const u=3*(index?index[k]:k),v=3*(index?index[k+1]:k+1),w=3*(index?index[k+2]:k+2);
            if(u===v)continue; // A destroyed triangle has three zero indices.
            if(left>max(p[u],p[v],p[w])||right<min(p[u],p[v],p[w])||
              back>max(p[u+2],p[v+2],p[w+2])||front<min(p[u+2],p[v+2],p[w+2])||
              bottom>max(p[u+1],p[v+1],p[w+1])||top<min(p[u+1],p[v+1],p[w+1]))continue;
            // Pavement is still solid to cameras, weapons and attacks on
            // the underside. A gear-down landing from above is resolved
            // by the ground solver, including wing scrapes and hard hits.
            if(wheels&&roadFaces?.[k/3]){
              const height=roadFaces[k/3]===2?max:min;
              if(clearance>height(p[u+1],p[v+1],p[w+1]))continue;
            }
            first=min(first,triangleHit(a,b,r,p,u,v,w));
            if(first===0)return 0;
          }
        }
      }
    }
    return first;
  }
  return {add,hit};
}

// Sweep an axis-aligned probe continuously. The separating axes for box
// versus triangle are XYZ, the face normal and each edge crossed with XYZ.
// Intersect their time intervals so a thin mast cannot fall between steps.
export function triangleHit(a,b,r,p,u,v,w){
  const x=p[u]-a.x,y=p[u+1]-a.y,z=p[u+2]-a.z;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const ex=p[v]-p[u],ey=p[v+1]-p[u+1],ez=p[v+2]-p[u+2];
  const fx=p[w]-p[u],fy=p[w+1]-p[u+1],fz=p[w+2]-p[u+2];
  let enter=0,exit=1;
  function axis(i,j,k){
    const center=i*x+j*y+k*z,rate=i*dx+j*dy+k*dz;
    const e=i*ex+j*ey+k*ez,f=i*fx+j*fy+k*fz;
    const pad=(abs(i)+abs(j)+abs(k))*(r+1e-8);
    const lo=center+min(0,e,f)-pad,hi=center+max(0,e,f)+pad;
    if(rate===0)return lo<=0&&hi>=0;
    enter=max(enter,(rate>0?lo:hi)/rate);
    exit=min(exit,(rate>0?hi:lo)/rate);
    return enter<=exit;
  }
  function edge(i,j,k){return axis(0,k,-j)&&axis(-k,0,i)&&axis(j,-i,0)}
  return axis(1,0,0)&&axis(0,1,0)&&axis(0,0,1)&&axis(ey*fz-ez*fy,ez*fx-ex*fz,ex*fy-ey*fx)
    &&edge(ex,ey,ez)&&edge(fx,fy,fz)&&edge(fx-ex,fy-ey,fz-ez)?enter:Infinity;
}
