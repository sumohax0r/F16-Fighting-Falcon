// Freeze the crater under the slab so later impacts can't change a replay.
export function foundationFloor(b,ground){
  const {x,z,dx,dz,w,d}=b,heights=[];
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const u=i*w,v=j*d;
    heights.push(ground(x+dx*u-dz*v,z+dz*u+dx*v));
  }
  const iw=w?1/w:0,id=d?1/d:0;
  return function floor(px,pz){
    const rx=px-x,rz=pz-z;
    // Clamp in slab coordinates, then interpolate in one of four cells.
    const u=Math.max(0,Math.min(2,1+(rx*dx+rz*dz)*iw));
    const v=Math.max(0,Math.min(2,1+(rz*dx-rx*dz)*id));
    const i=u>=1?1:0,j=v>=1?1:0,k=3*j+i,s=u-i,t=v-j;
    const a=heights[k]+s*(heights[k+1]-heights[k]);
    const c=heights[k+3]+s*(heights[k+4]-heights[k+3]);
    return a+t*(c-a);
  };
}
