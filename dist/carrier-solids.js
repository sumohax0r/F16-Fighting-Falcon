import {carrier} from './airfields.js';
import {tractorPositions} from './carrier-tractors.js';
import {registerSolids,boxHit} from './solids.js';

const {scale}=carrier;
// Model-space bounds of the bridge galleries, stacks, directors and yardarms.
// Keep the launch lanes open even with both wingtips swept along the deck.
const island=[
  [28.5,0,-25,40.7,8,21],[29.5,8,-22.9,39.9,12.45,11.8],
  [28.2,12.45,-23.6,41.2,16.7,11.8],[28.8,16.7,-22,40.6,20.95,0],
  [31.25,16.7,1.75,38.75,23.8,10.25],[31.7,20.95,-16.5,38.3,28,-7.5],
  [31.36,30.4,-10.55,38.64,32.62,-10],[34.75,40,-12.25,35.25,46,-11.75]
];
for(const s of [-1,1]){
  const x=34.7+s*3.62;
  island.push([x-1.56,20.9,-5.66,x+1.56,25,-2.54],[x-.12,20.9,-18.62,x+.12,28.9,-18.38],
    [33.64+s*1.62,23.8,4.64,36.36+s*1.62,24.93,7.36]);
}
for(let j=0;j<4;j++){
  const y=28+3*j,w=1.82-j*.36;
  island.push([35-w,y,-12-w,35+w,y+3,-12+w]);
}
for(const [y,w] of [[29,11],[34,8.8],[38.4,5]]){
  island.push([35-w/2,y-.16,-12.33,35+w/2,y+.16,-11.67]);
  for(const s of [-1,1]){
    const x=35+s*w*.47;
    island.push([x-.12,y,-12.12,x+.12,y+(y>38?1.56:2.76),-11.88]);
  }
}
// Shared by weapon traces and the aircraft/camera sweeps. Deck and
// hull remain permanent even after the entire topside is disabled.
export const carrierFixtures=new Map();
function fittings(key,name,boxes,offset={x:0,z:0}){
  const cx=carrier.x+offset.x,cz=carrier.z+offset.z;
  const bounds=boxes.map(([x,y,z,u,v,w])=>[x+cx,y+carrier.y,z+cz,u+cx,v+carrier.y,w+cz]);
  const envelope=bounds.reduce((a,b)=>a.map((n,i)=>i<3?Math.min(n,b[i]):Math.max(n,b[i])));
  const part={bounds,broken:false};
  carrierFixtures.set(key,part);
  function query(a,b,r){
    if(part.broken||Math.min(a.y,b.y)>envelope[4]+r||boxHit(a,b,r,...envelope)>1)return Infinity;
    let best=Infinity;
    for(const box of bounds)best=Math.min(best,boxHit(a,b,r,...box));
    return best;
  }
  part.query=query;
  registerSolids(name,query,'carrier');
}
fittings('island','carrier island',island,carrier.islandShift);
fittings('lights','landing lights',[[-31.55,2.15,119.67,-26.05,2.95,120.36],
  [-29.24,0,119.6,-28.36,3.52,120.6],[-29.9,0,119.39,-27.7,.36,120.61]],carrier.lightsShift);
tractorPositions.forEach(([x,z,d],i)=>fittings(i,'deck tug',[
  [x-1.3,0,z-2.36,x+1.3,1.01,z+2.36],
  [x-.48*d-.69,1,z-.85*d-.91,x-.48*d+.69,1.87,z-.85*d+.91]
]));

const hull=[[-155,1],[-146,7],[-127,13],[-99,18],[-77,20],[96,20],[124,19],[152,16]]
  .map(([z,width])=>[z*scale,width*scale]);
const galleries=[[-13,-12.93,151.2,13,-12.23,157.9],[-4,-12.23,153.91,4,-9.95,156.09],
  [-16,-5.2,150.8,16,-4.6,157.4],[-15,-4.7,153,15,-1.5,155.8]];
for(const side of [-1,1]){
  galleries.push([12*side-1.1,-12.2,151.55,12*side+1.1,-5.2,157.45],
    [22.5*side-2.15,-8.38,-80,22.5*side+2.15,-3.75,100]);
}
const galleryBounds=galleries.map(([x,y,z,u,v,w])=>[carrier.x+x*scale,carrier.y+y,carrier.z+z*scale,
  carrier.x+u*scale,carrier.y+v,carrier.z+w*scale]);
const port=Math.max(...carrier.rim.map(row=>row[1])),starboard=Math.max(...carrier.rim.map(row=>row[2]));
// Clip against the sloped sides of each deck strip. Flight handles the deck
// itself, including arrested landings and the fall on leaving its edge.
registerSolids('flight deck',(a,b,r,jet)=>{
  if(jet||boxHit(a,b,r,carrier.x-port,carrier.y-25,carrier.z-carrier.halfLength,
      carrier.x+starboard,carrier.y,carrier.z+carrier.halfLength)>1)return Infinity;
  const x=a.x-carrier.x,y=a.y-carrier.y,z=a.z-carrier.z;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  let best=Infinity,near,far;
  function clip(value,delta){
    if(delta>0)near=Math.max(near,(-r-value)/delta);
    else if(delta<0)far=Math.min(far,(-r-value)/delta);
    else if(value< -r)return false;
    return near<=far;
  }
  function strip([start,left,right=left],[end,l,u=l],bottom,top){
    near=0;far=1;
    if(!clip(y-bottom,dy)||!clip(top-y,-dy)||!clip(z-start,dz)||!clip(end-z,-dz))return;
    const port=(l-left)/(end-start),starboard=(u-right)/(end-start);
    if(clip(left+port*(z-start)+x,port*dz+dx)&&clip(right+starboard*(z-start)-x,starboard*dz-dx))
      best=Math.min(best,near);
  }
  for(const box of galleryBounds)best=Math.min(best,boxHit(a,b,r,...box));
  for(let i=1;i<carrier.rim.length;i++)strip(carrier.rim[i-1],carrier.rim[i],-1.6,0);
  for(let i=1;i<hull.length;i++)strip(hull[i-1],hull[i],-25,-1.6);
  return best;
},'carrier');
