// The room and the local flight model use the same pressure wave and
// window footprints. Only the renderer needs the texture or shard meshes.
export const patches=4;

export function indexGlass(buildings){
  // Preserve survey order when several walls break on the same step.
  const cells=new Map(),range=96,cell=128;
  for(const b of buildings){
    const x0=Math.floor((b.x-range)/cell),x1=Math.floor((b.x+range)/cell);
    const z0=Math.floor((b.z-range)/cell),z1=Math.floor((b.z+range)/cell);
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){
      const key=i*65536+j,near=cells.get(key);
      if(near)near.push(b);
      else cells.set(key,[b]);
    }
  }
  return (x,y,z,speed,hit)=>{
    const near=cells.get(Math.floor(x/cell)*65536+Math.floor(z/cell));
    if(!near||!(speed>105))return 0;
    const flow=Math.min(1,(speed-105)/230),reach=9+32*flow;
    let count=0;
    for(const b of near){
      if(Math.abs(x-b.x)>range||Math.abs(z-b.z)>range)continue;
      const X=b.dx??1,Z=b.dz??0;
      const u=(x-b.x)*X+(z-b.z)*Z,v=(z-b.z)*X-(x-b.x)*Z;
      const dx=Math.abs(u)-b.w,dz=Math.abs(v)-b.d;
      if(b.destroyed||dx>reach||dz>reach||y<b.bottom||y>b.eaves+reach)continue;
      const height=Math.min(b.eaves-1,Math.max(b.bottom+1,y));
      const distance=Math.hypot(Math.max(dx,0),Math.max(dz,0),y-height);
      if(distance>reach)continue;
      const radius=6+13*(.45+.55*flow)*(1-.65*distance/reach);
      if(dx>=0&&dz<=5)count+=hit(b,u>0?1:-1,v,height,radius);
      if(dz>=0&&dx<=5)count+=hit(b,v>0?2:-2,u,height,radius);
    }
    return count;
  };
}

// Signed local wall numbers (±1 along X, ±2 along Z) also describe
// rotated lots. The shader addresses each face by its dominant world axis.
export function glassPatch(b,wall,offset,y,radius){
  const axis=Math.abs(wall)===1,sign=Math.sign(wall);
  const X=b.dx??1,Z=b.dz??0;
  const nx=sign*(axis?X:-Z),nz=sign*(axis?Z:X);
  const half=axis?b.d:b.w,reach=axis?b.w:b.d;
  const u=Math.max(-half,Math.min(half,offset))*sign*(axis?1:-1);
  const x=b.x+reach*nx-u*nz,z=b.z+reach*nz+u*nx;
  const side=Math.abs(nx)>Math.abs(nz);
  const face=side?(nx>0?1:0):(nz>0?3:2),along=side?z:x;
  return {b,nx,nz,x,y,z,along,half,radius,face};
}

// Read either the room's sparse per-wall entries or a column of the
// paged texture. Keep overlapping hits from launching a second burst.
export function freePatch({along,y},data,index=0,stride=4){
  for(let i=0;i<patches;i++,index+=stride){
    const r=data[index+2];
    if(!r)return i;
    if(((along-data[index])*.74)**2+(y-data[index+1])**2<r*r)return -1;
  }
  return -1;
}
