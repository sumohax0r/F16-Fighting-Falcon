// The room and the local flight model use the same hulls in metres.
// Wreck IDs follow the route order, then the berths, as in coast.js.
const {abs,cos,sin,hypot,min,max}=Math;
export const routes=[
  [0,3600,1220,720,-.5,.0097],
  [3280,-9800,620,1070,.5,-.011],
  [-19850,-10400,2900,1150,2.7,.0057]
];
// Bow x, centre z, length, beam, freeboard, paint. Bows face west.
export const berths=[
  [869,1200,112,16.6,5.7,0x263f57],
  [887,1117.6,34,10.4,3.1,0xa33f30],
  [933,1372.6,28,9.7,2.78,0x296361]
];
export const ferryHull=[[-69,.6],[-66,3.3],[-57,7.3],[-43,10.1],[-26,11.7],[43,11.7],[59,10.4],[63,8.4]];
export const hullStations=[[0,.06],[.07,.68],[.18,.96],[.30,1],[.84,1],[.97,.89],[1,.69]];
export function containerTiers(i,j,seed){
  const k=seed+11*i+17*j;
  return 1+((k*k+3*j)%7>2?1:0);
}
export function ferryPose(route,time,p={}){
  const [cx,cz,a,b,phase,rate]=route;
  const t=phase+rate*time,s=sin(t),c=cos(t),length=hypot(a*c,b*s);
  const scale=Math.sign(rate)/length;
  p.x=cx+a*s;p.z=cz-b*c;
  p.dx=a*c*scale;p.dz=b*s*scale;
  p.curve=scale*a*b/(length*length);
  p.speed=abs(rate)*length;
  return p;
}

// Clip the segment in the moving craft's frame. Test the deck, bridge and
// mast separately so a low pass over the bow can clear the open foredeck.
export function contact(a,b,x,y,z,dx,dz,travel,boxes,splash,pad=0,half=0){
  const u=-(a.x-x)*dz+(a.z-z)*dx,v=-(a.x-x)*dx-(a.z-z)*dz-travel,h=a.y-y;
  const du=-(b.x-a.x)*dz+(b.z-a.z)*dx,dv=-(b.x-a.x)*dx-(b.z-a.z)*dz+travel,dh=b.y-a.y;
  let near,far,best=Infinity;
  function clip(gap,rate){
    if(rate>0)far=min(far,gap/rate);
    else if(rate<0)near=max(near,gap/rate);
    else if(gap<0)return false;
    return near<=far;
  }
  for(const [width,front,rear,top,bottom=-2,center=0,taper=0] of boxes){
    if(min(h,h+dh)>top+pad||max(h,h+dh)<bottom-pad)continue;
    near=0;far=1;
    // The inclined bulkhead used by shipwreck.fracture in keel coordinates.
    if(half&&!clip(pad+half*(v+.11*u+.16*h),-half*(dv+.11*du+.16*dh)))continue;
    const r=width+pad+(v-front)*taper,off=u-center;
    if(clip(r-off,du-taper*dv)&&clip(r+off,-du-taper*dv)&&clip(rear+pad-v,dv)&&clip(v-front+pad,-dv)&&
       clip(top+pad-h,dh)&&clip(h+pad-bottom,-dh))best=min(best,near);
  }
  // Only an actual detonation can damage by proximity. Leave a near
  // miss at the true water/ground contact, even when the blast scores.
  if(splash&&best>1){
    for(const [width,front,rear,top,bottom=-2,center=0,taper=0] of boxes){
      const at=max(front,min(rear,v+dv));
      const across=max(0,abs(u+du-center)-width-(at-front)*taper),along=v+dv-at;
      const vertical=max(0,h+dh-top,bottom-h-dh);
      if(across*across+along*along+vertical*vertical<=splash*splash)return 1;
    }
  }
  return best;
}
// Each strip is clipped to a pair of angled sides, so a narrow miss at
// the stem no longer registers as a hit on an invisible square corner.
export function hull(stations,deck){
  return stations.slice(1).map(([end,w],i)=>{
    const [start,r]=stations[i];
    return [r,start,end,deck,-2,0,(w-r)/(end-start)];
  });
}
export const ferry=[
  ...hull(ferryHull,8),[3.3,-69,-66,10.61],[6.7,-66,-57,9.58],
  [10,-40.5,46.5,15.8],[10.5,-41,43,16.45,15.55],[8.4,-39.5,1.5,19.35],
  [11.25,-40.5,-27.5,22.37,19],[8,11,37,18.4],[7.81,30,37,19.4,18.4],[4.5,11,21,28.8],
  [.55,-33.5,-32.5,31.2],[3.45,-33.25,-32.75,28.18,27.82],[2.35,-33.25,-32.75,31.18,30.82],
  [.38,52.6,53.4,23],[2,52.8,53.2,20.84,20.56]
];
export const moored=berths.map(([,,length,width,deck])=>{
  const r=length/2,large=length>50,bridge=large?r-12:-.11*length;
  const w=large?5.5:3,h=deck+(large?6:2.4);
  const boxes=hull(hullStations.map(([q,b])=>[q*length-r,b*width*.5]),deck);
  boxes.push([width*.335,bridge-w,bridge+w,h],[width*.455,bridge-w-.37,bridge+w-.37,h+2.51,h],
    [.28,bridge-.28,bridge+.28,h+8,h],[2.35,bridge-.43,bridge+.43,h+7.67,h+7.15],
    [width*.215,bridge+1.14*w,bridge+1.8*w,h+1.62]);
  if(large){
    for(let i=0;i<5;i++)for(let j=0;j<5;j++){
      const x=27-r+i*12.6;
      boxes.push([1.24,x-6.075,x+6.075,deck+2.6*containerTiers(i,j,7),deck,(2-j)*2.73]);
    }
  }else{
    boxes.push([2.2,.22*length-1.25,.22*length+1.25,deck+1.64],
      [3.26,.4*length-.31,.4*length+.31,deck+5.31,deck+4.69]);
  }
  return boxes;
});

const pose={};
// Trace a swept projectile or query an explosion at its endpoint. A
// projectile stops at first contact, a blast can reach several hulls.
export function vesselContact(a,b,time,dt,wrecks,blast=0,damage){
  if(min(a.y,b.y)>32+blast||max(a.y,b.y)<-2.3-blast)return null;
  const reachX=abs(a.x-b.x)+blast,reachZ=abs(a.z-b.z)+blast;
  let best=Infinity,id;
  for(let i=0;i<routes.length;i++){
    if(wrecks?.[i]!=null)continue;
    const [cx,cz,rx,rz]=routes[i];
    if(abs(cx-b.x)>rx+110+reachX||abs(cz-b.z)>rz+110+reachZ)continue;
    const {x,z,dx,dz,speed}=ferryPose(routes[i],time,pose);
    const travel=speed*dt;
    if(abs(x-b.x)>72+travel+reachX||abs(z-b.z)>72+travel+reachZ)continue;
    const t=contact(a,b,x,.3*sin(1.2*time+i),z,dx,dz,travel,ferry,blast);
    if(t<=1)damage?.(i);
    if(t<best){best=t;id=i}
  }
  for(let j=0;j<berths.length;j++){
    const i=routes.length+j;
    if(wrecks?.[i]!=null)continue;
    const [x,z,length,width]=berths[j];
    if(abs(x+length*.5-b.x)>length*.5+reachX||abs(z-b.z)>width*.5+reachZ)continue;
    const t=contact(a,b,x+length*.5,0,z,-1,0,0,moored[j],blast);
    if(t<=1)damage?.(i);
    if(t<best){best=t;id=i}
  }
  return best<=1?{id,t:best}:null;
}
