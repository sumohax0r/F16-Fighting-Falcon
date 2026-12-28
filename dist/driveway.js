import {cityPlan,gateways} from './skyline-plan.js';
import {parkedCar} from './traffic.js';
import {track} from './ruins.js';

// The low two paint bits select the parked body's roof and backlight.
const paint=[0xe5e4df,0x9fa6a9,0xc4c8ca,0x394556,0x29526d,0x323537,
  0x922b24,0x527265,0xb7a486,0x843a32,0x4b5050,0xdaae61];
const parking=new WeakMap();
const cell=x=>Math.floor(x/32);

// Reject drives along bends, at junctions and beside later infill. Keep
// only the accepted addresses after the one-time clearance survey.
function survey(city){
  const {roads,lots,trees}=cityPlan(city),grid=new Map(),spaces=new Map();
  function add(x,z,w,d,test){
    for(let i=cell(x-w);i<=cell(x+w);i++)for(let j=cell(z-d);j<=cell(z+d);j++){
      const key=i*65536+j;
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(test);
    }
  }
  function segment(x,z,a,b,r){
    x+=city.x;z+=city.z;
    const len=a*a+b*b;
    add(x+a/2,z+b/2,Math.abs(a)/2+r,Math.abs(b)/2+r,(u,v)=>{
      const t=Math.max(0,Math.min(1,((u-x)*a+(v-z)*b)/len));
      return (u-x-t*a)**2+(v-z-t*b)**2<r*r;
    });
  }
  for(const {line,width} of roads)for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1];
    segment(x,z,line[i][0]-x,line[i][1]-z,width+(width>7?5.5:3)+2.6);
  }
  const [gx,gz,tx,tz]=gateways[city.style];
  segment(gx,gz,tx*260,tz*260,19);
  for(const l of lots){
    const w=(l.wx??l.w)/2+5.3,d=(l.wz??l.d)/2+5.3;
    add(l.x,l.z,w,d,(x,z,owner)=>owner!==l&&Math.abs(x-l.x)<w&&Math.abs(z-l.z)<d);
  }
  for(const [x,,z] of trees)add(x,z,3.3,3.3,(a,b)=>(x-a)**2+(z-b)**2<10.89);
  for(const l of lots){
    if(!l.entry||l.spur||l.core||l.h>=13||l.w>=24)continue;
    if(city.style===0&&l.x-city.x< -430&&Math.abs(l.z-city.z)<510&&l.design!==0)continue;
    const seed=Math.imul(Math.round(l.x*16),73856093)^Math.imul(Math.round(l.z*16),19349663);
    const k=Math.imul(seed^(seed>>>16),0x45d9f3b)>>>0;
    if(k%100>=30)continue;
    const reach=Math.hypot(l.entry[0]+city.x-l.x,l.entry[1]+city.z-l.z);
    const stop=Math.min(reach-l.streetWidth-(l.streetWidth>7?5.5:3)-2.65,
      l.turn===undefined?Infinity:l.turn-6.2);
    // Reserve 2.8 metres for steps and porch columns before the bumper.
    const start=l.d/2+5.25;
    if(stop<start)continue;
    const v=start+Math.min(5,stop-start)*((k>>>11)&255)/255;
    const u=((k>>>19)&255)/255-.5;
    const x=l.x+l.dx*u-l.dz*v,z=l.z+l.dz*u+l.dx*v;
    if(grid.get(cell(x)*65536+cell(z))?.some(block=>block(x,z,l)))continue;
    add(x,z,5,5,(a,b)=>(a-x)**2+(b-z)**2<25);
    spaces.set(l,{x,z,k});
  }
  return spaces;
}

export function parkDriveway(layer,register,lot,city){
  if(!parking.has(city))parking.set(city,survey(city));
  const space=parking.get(city).get(lot);
  if(!space)return;
  const {x,z,k}=space,colour=paint[(k>>>5)%paint.length];
  const angle=((k>>>27)-15.5)*.003,dir=k&1?1:-1;
  const a=dir*Math.cos(angle),b=dir*Math.sin(angle);
  const dx=lot.dx*a-lot.dz*b,dz=lot.dz*a+lot.dx*b;
  const length=(colour&3)===2?.91:(colour&3)===1?1.06:1;
  const y=city.y+.11,height=(colour&3)===1?1.55:1.476;
  const car=register(x,z,2,4.42*length,y+height,0,dx,dz);
  const done=track(car,y,'car',[layer]);
  const P=(u,h,v)=>[x+dx*u-dz*v*length,y+h,z+dz*u+dx*v*length];
  // The frontage shader interprets street paint codes as glazed offices
  // and beacons. Use plain faces, with real tyre and rim outlines instead.
  const face=(c,q)=>layer.face(c,q);
  parkedCar({face},P,colour);
  for(const side of [-1,1])for(const axle of [-1.39,1.38]){
    const edge=(u,h,v)=>P(side*u,h,axle+v/length);
    const row=(h,r)=>[edge(h===.66?.9:.926,h,-r),edge(h===.66?.9:.926,h,r)];
    let prev=row(0,.14);
    for(const [h,r] of [[.19,.33],[.47,.33],[.66,.14]]){
      const next=row(h,r);
      face(0x191b1c,[...prev,next[1],next[0]]);prev=next;
    }
    face(0x949ba0,[edge(.934,.16,0),edge(.934,.33,.17),edge(.934,.5,0),edge(.934,.33,-.17)]);
  }
  done();
  return car;
}
