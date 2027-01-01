// Integrate the cut under the oriented slab at 25 equal-area cell centres.
// A raised crater lip cannot restore bearing elsewhere under the building.
export function foundationSupport(b,offset){
  let lost=0,depth=0,core=0,momentU=0,momentV=0;
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    const u=.4*i*b.w,v=.4*j*b.d;
    const drop=-offset(b.x+b.dx*u-b.dz*v,b.z+b.dz*u+b.dx*v);
    if(drop<=0)continue;
    depth+=drop;
    // Allow 25 cm of settlement, then lose contact over the next metre.
    const gap=Math.min(1,Math.max(0,drop-.25));
    lost+=gap;
    momentU+=i*gap;
    momentV+=j*gap;
    if(Math.abs(i)<=1&&Math.abs(j)<=1)core+=gap;
  }
  if(!lost)return null;

  // Measure eccentricity in half-spans, then restore the actual aspect
  // ratio for the world-space direction of the unsupported centroid.
  const loss=lost/25,eccentricity=.4*Math.hypot(momentU,momentV)/lost;
  const bias=eccentricity<1e-8?0:Math.min(1,eccentricity);
  const u=momentU*b.w,v=momentV*b.d;
  const length=bias?Math.hypot(u,v):0;
  const nx=length?(b.dx*u-b.dz*v)/length:0;
  const nz=length?(b.dz*u+b.dx*v)/length:0;
  // Less total loss can still tip one side or undercut the central 3×3.
  const failed=loss>=.4||(loss>=.26&&(bias>=.5||core>=6));
  return {loss,nx,nz,depth:depth/25,bias,failed};
}
