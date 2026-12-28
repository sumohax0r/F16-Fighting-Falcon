// Shared metres and bearings for scenery and practice shots. Only these
// civilian craft and the explicit practice site participate in free flight.
import {registerSolids,boxHit} from './solids.js';
import {Vector3,Matrix4} from './three.module.js';
import {damageReporter} from './ga-damage.js';
import {carrier,onDeck} from './airfields.js';
import {disableBase} from './practice-bases.js';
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
// Pairs of port and starboard beacons trace the bend through the deep
// part of the inlet. The final pair marks the separate Lindvik entrance.
export const channel=[
  [382,1975,-1],[554,2011,1],[495,1563,-1],[675,1611,1],
  [672,1180,-1],[727,1364,1],[-1820,6620,-1],[-2012,6655,1]
];
export const ferryHull=[[-69,.6],[-66,3.3],[-57,7.3],[-43,10.1],[-26,11.7],[43,11.7],[59,10.4],[63,8.4]];
export const hullStations=[[0,.06],[.07,.68],[.18,.96],[.30,1],[.84,1],[.97,.89],[1,.69]];
export const gantries=[1200,1260];
export const pierRows=[1100,1220,1390];
export const lighthouseSites=[[-1125,1750],[25,-1680],[1390,-7570],[2090,-9500]];
export const lighthouseLots=new Map();
export const windSites=[];
const fallenTurbines=new Set();
for(let i=0;i<7;i++){
  windSites.push([-17500-i*695,-12500-i*185],[-18300-i*695,-13100-i*185],[-1300-i*680,9480+i*390]);
}
export const rotorAngle=(time,index)=>time*(.63+.013*(index%6))+index*7;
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
function contact(a,b,x,y,z,dx,dz,travel,boxes,splash,pad=0,half=0){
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
const signal=[[13.6,-89,82,10],[11.7,-38,44,17],[9.8,-35,10,25],[10,20,40,25],[5,-24,-12,43]];
const radar=[[13,-13,13,13],[5,-5,5,25],[12,-12,12,31]];
// Each strip is clipped to a pair of angled sides, so a narrow miss at
// the stem no longer registers as a hit on an invisible square corner.
function hull(stations,deck){
  return stations.slice(1).map(([end,w],i)=>{
    const [start,r]=stations[i];
    return [r,start,end,deck,-2,0,(w-r)/(end-start)];
  });
}
const ferry=[
  ...hull(ferryHull,8),[3.3,-69,-66,10.61],[6.7,-66,-57,9.58],
  [10,-40.5,46.5,15.8],[10.5,-41,43,16.45,15.55],[8.4,-39.5,1.5,19.35],
  [11.25,-40.5,-27.5,22.37,19],[8,11,37,18.4],[7.81,30,37,19.4,18.4],[4.5,11,21,28.8],
  [.55,-33.5,-32.5,31.2],[3.45,-33.25,-32.75,28.18,27.82],[2.35,-33.25,-32.75,31.18,30.82],
  [.38,52.6,53.4,23],[2,52.8,53.2,20.84,20.56]
];
const moored=berths.map(([,,length,width,deck])=>{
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
// Sweep the same segment for a tracked drop and a manually aimed store.
// The deck follows the ship's tapered rim. Only an actual crossing counts,
// so a large detonation in the water beside the carrier stays a miss.
export function baseContact(site,a,b,blast=0){
  if(!site?.base||site.disabled||site.friendly)return Infinity;
  if(site.base==='red'){
    if(a.y<carrier.y||b.y>carrier.y)return Infinity;
    const t=a.y===b.y?0:(a.y-carrier.y)/(a.y-b.y);
    return onDeck(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)?t:Infinity;
  }
  if(site.base!=='blue'||!site.bounds||!site.pos)return Infinity;
  const [width,depth,height]=site.bounds,{x,y,z}=site.pos;
  if(min(a.y,b.y)>y+height+blast)return Infinity;
  return contact(a,b,x,y,z,0,-1,0,[[width/2,-depth/2,depth/2,height,0]],blast);
}
export function strikeVessels(m,a,b,blast,time,dt){
  const site=m.site,low=min(a.y,b.y);
  let best=Infinity,id=-1;
  if(site?.base){
    if(!m.online)best=baseContact(site,a,b,blast);
  }else if(site&&!site.disabled&&!site.friendly&&!site.carrier&&site.kind!=='carrier'&&site.pos){
    const {pos,sea,hdg}=site;
    best=contact(a,b,pos.x,pos.y,pos.z,sin(hdg),-cos(hdg),sea?(site.speed??6)*dt:0,
      sea?signal:radar,blast);
  }
  if(low<=32+blast){
    for(let i=0;i<routes.length;i++){
      if(m.wrecks?.[i]!=null)continue;
      const [cx,cz,rx,rz]=routes[i];
      if(abs(cx-b.x)>rx+110+abs(b.x-a.x)||abs(cz-b.z)>rz+110+abs(b.z-a.z))continue;
      const {x,z,dx,dz,speed}=ferryPose(routes[i],time,pose);
      const t=contact(a,b,x,.3*sin(1.2*time+i),z,dx,dz,speed*dt,ferry,blast);
      if(t<best){best=t;id=i}
    }
    for(let j=0;j<berths.length;j++){
      const i=routes.length+j;
      if(m.wrecks?.[i]!=null)continue;
      const [x,z,length]=berths[j];
      const t=contact(a,b,x+length*.5,0,z,-1,0,0,moored[j],blast);
      if(t<best){best=t;id=i}
    }
  }
  if(best>1)return '';
  b.lerp(a,1-best);
  if(id>=0){
    // Copy on impact. Replay frames retain the exact previous set of hulls.
    m.wrecks={...m.wrecks,[id]:time};
    damageReporter(m)?.('ship');
    return 'ship';
  }
  if(site.base){
    disableBase(m,time,b);
    return site.base==='red'?'ship':'hangar';
  }
  site.disabled=true;site.hitTime=time;m.hits=(m.hits||0)+1;
  damageReporter(m)?.(site.sea?'ship':'radar');
  return site.sea?'ship':'radar';
}

// The airport's pier cranes have a navigable opening below each jib.
// Positions are in the same local frame as harbour craft: +v is east.
const crane=[[4,-52.5,26.5,33.5,30.5],[2.45,-30.8,-25.2,30.9,26.6],
  [4.5,3,19,37.5,32.5],[2.5,-5.5,-2.5,58.5,33.5],[.6,-43.5,-38.5,31.5,15.4]];
for(const sign of [-1,1]){
  for(let i=0;i<6;i++){
    const v=sign*(9.2-i*1.66);
    crane.push([1.2,v-1.9,v+1.9,8+5*i,3+5*i,sign*(7.8-.333*i)],
               [1.2,v-1.9,v+1.9,8+5*i,3+5*i,-sign*(7.8-.333*i)]);
    const span=sign<0?-47:28,u=-4+span*(1-i/6),end=u-span/6;
    crane.push([.66,min(u,end),max(u,end),37.5+i*3.83,32.4+i*3.83]);
  }
}
const pier=[[11,-75,75,3.5]];
const buoy=[[1.36,-1.36,1.36,1.46],[.51,-.51,.51,5.08]];
const lighthouse=[[9.5,-9.5,9.5,1,-12],[5.7,-5.7,5.7,8],[5,-5,5,16],
  [4.5,-4.5,4.5,24],[3.9,-3.9,3.9,32],[5,-5,5,33,31],[3.36,-3.36,3.36,38],[.34,-.34,.34,42]];
const tower=[[8,-8,8,10],[5.7,-5.7,5.7,55],[4.74,-4.74,4.74,96],
  [4,-4,4,135],[4.5,-9,9,139.5,130.5],[2.5,-17,-9,138,132.5]];
const blade=[[1.8,-1,1,11,2,.45],[2.75,-.58,.58,28,11,1.22],
  [2,-.56,.56,45,28,1.83],[1.23,-.47,.47,60,45,2.31],[.68,-.38,.38,73,60,2.87]];
const start={},end={};
// Sweep sections of the jet through motion relative to the vessel. The
// broad phase skips all probes outside a single ship's immediate area.
function touches(f,dt,x,y,z,dx,dz,speed,boxes,angle=0){
  const t=f.forward,w=f.right,ds=f.speed*dt;
  const p=f.pos;
  const c=angle?cos(angle):1,s=angle?sin(angle):0;
  for(let i=-5;i<=5;i++){
    const arm=i*.93;
    const front=i?-abs(arm)*.29:7.28,back=i?-2.15:-6.09;
    end.x=p.x+front*t.x+arm*w.x;
    end.y=p.y+front*t.y+arm*w.y-(i?.05:.23+.73*(f.gear||0));
    end.z=p.z+front*t.z+arm*w.z;
    const length=front-back+ds;
    start.x=end.x-length*t.x;
    start.y=end.y-length*t.y;
    start.z=end.z-length*t.z;
    if(angle){
      // Inverse spin of a single blade about its hub. The space between
      // the three rotating blades is open even inside the rotor disc.
      const a=start.x-x,b=start.y-y,u=end.x-x,v=end.y-y;
      start.x=x+c*a+s*b;start.y=y+c*b-s*a;
      end.x=x+c*u+s*v;end.y=y+c*v-s*u;
    }
    if(contact(start,end,x,y,z,dx,dz,dt*speed,boxes,0,i?.48:.88)<=1)return true;
  }
  return false;
}
function obstacle(f,m,dt,time){
  const {x,y,z}=f.pos;
  if((z< -12460&&z> -14250&&x< -17400&&x> -22600)||
     (z>9440&&z<11860&&x< -1200&&x> -5490)){
    for(let i=0;i<windSites.length;i++){
      const [a,b]=windSites[i];
      if(abs(a-x)>91||abs(b-z)>34||fallenTurbines.has(i))continue;
      if(abs(a-x)<24&&touches(f,dt,a,0,b,0,-1,0,tower))return 'wind turbine';
      if(y>51&&abs(b-14-z)<16){
        const spin=rotorAngle(time,i);
        for(let j=0;j<3;j++){
          if(touches(f,dt,a,135,b-14,0,-1,0,blade,spin-j*2*Math.PI/3))return 'turbine blade';
        }
      }
    }
  }
  if(y<120)for(const [a,b] of lighthouseSites){
    if(lighthouseLots.get(a)?.destroyed)continue;
    if(abs(x-a)<26&&abs(z-b)<26&&touches(f,dt,a,(f.ground?.(a,b)||0)+3,b,0,-1,0,lighthouse))
      return 'lighthouse';
  }
  if(y>68)return '';
  if(y<54&&m.ships)for(const ship of m.ships){
    if(ship.disabled||abs(x-ship.pos.x)>108||abs(z-ship.pos.z)>108)continue;
    if(touches(f,dt,ship.pos.x,ship.pos.y,ship.pos.z,sin(ship.hdg),-cos(ship.hdg),ship.speed??6,navalHull))
      return 'signals ship';
  }
  if(y<41)for(let i=0;i<routes.length;i++){
    const [cx,cz,rx,rz]=routes[i];
    if(abs(x-cx)>rx+90||abs(z-cz)>rz+90||m.wrecks?.[i]!=null)continue;
    const p=ferryPose(routes[i],time,pose);
    if(abs(p.x-x)>90||abs(p.z-z)>90)continue;
    if(touches(f,dt,p.x,.3*sin(1.2*time+i),p.z,p.dx,p.dz,p.speed,ferry)){
      m.wrecks={...m.wrecks,[i]:f.time};
      return 'ferry';
    }
  }
  if(y<15&&x>-2040&&x<755&&z>1150&&z<6680){
    for(const [a,b] of channel){
      if(abs(x-a)<16&&abs(z-b)<16&&touches(f,dt,a,0,b,-1,0,0,buoy))return 'channel buoy';
    }
  }
  if(abs(x-937)>135||abs(z-1245)>175)return '';
  for(const b of gantries)if(abs(z-b)<26&&touches(f,dt,1001,0,b,-1,0,0,crane))return 'harbour crane';
  if(y<31)for(let i=0;i<berths.length;i++){
    const [a,b,length]=berths[i],id=i+routes.length;
    if(abs(z-b)>25||m.wrecks?.[id]!=null)continue;
    if(touches(f,dt,a+length*.5,0,b,-1,0,0,moored[i])){
      m.wrecks={...m.wrecks,[id]:f.time};
      return i?'harbour tug':'moored freighter';
    }
  }
  if(y<13)for(const b of pierRows)if(abs(z-b)<27&&touches(f,dt,937,0,b,-1,0,0,pier))return 'pier';
  return '';
}
export function coastalContact(f,m,dt,offset=0){
  if(f.pos.y>220||f.failure||f.grounded||f.crashed)return false;
  const object=obstacle(f,m,dt,f.time+offset);
  if(!object)return false;
  f.failure='Collision with a '+object+'.';
  // Resolve high mast and gantry impacts at the jet, not on the water
  // several storeys below. A low strike throws spray from sea level.
  f.crashed=true;f.surface=f.pos.y>5?'air':'water';
  f.play(f.surface==='water'?'splash':'impact');
  return true;
}

// The scene supplies the tilt, heave, drift and replay pose. Intact ships
// already have relative-motion aircraft tests in coastalContact, which also
// record damage. Follow the separate flooded halves after that handoff.
const inverse=new Matrix4(),localA=new Vector3(),localB=new Vector3();
function localHit(node,a,b,r,boxes,half=0){
  node.updateWorldMatrix(true,false);
  inverse.copy(node.matrixWorld).invert();
  localA.copy(a).applyMatrix4(inverse);localB.copy(b).applyMatrix4(inverse);
  return contact(localA,localB,0,0,0,0,-1,0,boxes,0,r/node.scale.x,half);
}
const navalHull=[
  ...hull([[-91,.09],[-84,3],[-73,7.7],[-57,11.8],[-43,13.1],[-31,13.6],[48,13.6],[70,12.9],[79,11],[82,9.5]],9.2),
  [12,-38,-2,17],[10.38,-35.31,-10.69,23.02],[5,-24,-12,35.7],[2.4,-20.4,-15.6,40.45],
  [10.6,-4,14,16],[3.58,-.8,10.8,25.9,16,-4.4],[3.58,-.8,10.8,25.9,16,4.4],[11.9,15.4,44.6,15.52],[10,28,38,25],
  [2.1,19,23,26.3],[.46,20.54,21.46,32.95],
  [9.83,-17.65,-16.35,35.54,35],[.56,-17.56,-16.44,43.11,35.52,-8.36],[.56,-17.56,-16.44,43.11,35.52,8.36]
];
const scanner=[[8.3,-.82,1.72,2.05,-2.05],[.32,-.32,.32,6.17,1.96],[1.69,-.16,.16,5.12,4.98]];
const radarBase=[[13,-13,13,12.1,-14],[4.6,-4.6,4.6,24.3],[1.15,-1.15,1.15,26.9],
  [4.75,-9.62,-6.08,16.4],[4.75,6.08,9.62,16.4]];
const mounted=new Map();
function bind(key,name,query,surface){
  mounted.get(key)?.();
  mounted.set(key,registerSolids(name,query,surface));
}
export function shipSolid(key,root,shell,id=-1,antenna){
  const boxes=id<0?navalHull:id<routes.length?ferry:moored[id-routes.length];
  bind(key,root.name,(a,b,r,jet)=>{
    const {x,y,z}=root.position;
    if(!root.visible||min(a.y,b.y)>y+62+r||boxHit(a,b,r,x-110,y-90,z-110,x+110,y+62,z+110)>1)return Infinity;
    if(shell.visible){
      const t=jet&&id>=0?Infinity:localHit(root,a,b,r,boxes);
      return antenna?.visible?min(t,localHit(antenna,a,b,r,scanner)):t;
    }
    let best=Infinity;
    for(const child of root.children){
      const half=child.name==='Flooding bow'?-1:child.name==='Flooding stern'?1:0;
      if(half&&child.visible)best=min(best,localHit(child,a,b,r,boxes,half));
    }
    return best;
  },'water');
}
export function radarSolid({base,sweep}){
  bind('practice radar','practice radar',(a,b,r)=>{
    const {x,y,z}=base.position;
    if(!base.visible||boxHit(a,b,r,x-22,y-14,z-22,x+22,y+38,z+22)>1)return Infinity;
    return min(localHit(base,a,b,r,radarBase),localHit(sweep,a,b,r,scanner));
  });
}

export function coastalSolids(ground,port,clock){
  bind('harbour','harbour building or cargo',(a,b,r)=>{
    if(boxHit(a,b,r,850,-100,-450,1330,250,1460)>1)return Infinity;
    let best=Infinity;
    for(const box of port)if(!box.lot?.destroyed)best=min(best,boxHit(a,b,r,...box));
    return best;
  });
  function sites(name,points,shape,reach,height,base){
    bind(name,name,(a,b,r)=>{
      if(min(a.y,b.y)>height+r)return Infinity;
      let best=Infinity;
      for(const [x,z] of points){
        if(points===lighthouseSites&&lighthouseLots.get(x)?.destroyed)continue;
        if(boxHit(a,b,r,x-reach,-12,z-reach,x+reach,height,z+reach)>1)continue;
        best=min(best,contact(a,b,x,base?ground(x,z)+3:0,z,-1,0,0,shape,0,r));
      }
      return best;
    });
  }
  sites('channel buoy',channel,buoy,2,6);
  sites('harbour crane',gantries.map(z=>[1001,z]),crane,54,59);
  sites('lighthouse',lighthouseSites,lighthouse,10,160,true);
  bind('turbine','wind turbine',(a,b,r)=>turbineHit(a,b,r,clock()));
}

// Use the same open rotor gaps for the camera, weapons and nearby blasts.
export function turbineHit(a,b,r,time,blast=0,damage){
  if(min(a.y,b.y)>209+r+blast)return Infinity;
  let best=Infinity;
  for(let i=0;i<windSites.length;i++){
    const [x,z]=windSites[i];
    if(boxHit(a,b,r+blast,x-74,-4,z-17,x+74,209,z+9)>1||fallenTurbines.has(i))continue;
    let t=contact(a,b,x,0,z,0,-1,0,tower,blast,r);
    if(max(a.y,b.y)>=61-r-blast)for(let j=0;j<3;j++){
      const angle=rotorAngle(time,i)-j*2*Math.PI/3,c=cos(angle),s=sin(angle);
      for(const [p,q] of [[a,localA],[b,localB]])
        q.set(c*(p.x-x)+s*(p.y-135),c*(p.y-135)-s*(p.x-x),p.z-z+14);
      t=min(t,contact(localA,localB,0,0,0,0,-1,0,blade,blast,r));
    }
    if(t<=1)damage?.(i);
    best=min(best,t);
  }
  return best;
}

export function turbineDown(i,down){
  if(down)fallenTurbines.add(i);
  else fallenTurbines.delete(i);
}
