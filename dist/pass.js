import {clamp,position,DEG,FT} from './flight.js';
// Each row gives the centre station, half-length and exit heading of a
// bend. Smooth heading transitions let the pilot roll out briefly before
// leaning back into the same bank. The survey step stays exactly 40 m.
const bends=[
  [2220,1090,-30],[4240,900,12],[6380,480,-42],
  [8020,970,4],[10200,700,37],[12160,590,105],
  [13940,1110,53],[15560,340,37],[18540,1240,96],
  [20720,930,52],[22640,635,-21],[25560,1010,27],
  [27800,600,99],[31160,590,33],[34780,845,72]
];
const smoothstep=x=>(x=clamp(x),x*x*(3-2*x));
function riverCourse(){
  let x=14200,z=5050;
  const path=[[x,z]];
  for(let s=20;s<36520;s+=40){
    let heading=19.56;
    for(const [at,half,next] of bends){
      if(s<at-half)break;
      heading+=(next-heading)*smoothstep((s-at+half)/(2*half));
      if(s<at+half)break;
    }
    x+=40*Math.sin(heading/DEG);
    z-=40*Math.cos(heading/DEG);
    path.push([x,z]);
  }
  return path;
}
export const points=riverCourse();

// The ground generator consumes the same points via tools/pass.mjs. The
// profile follows the water divide, including both fjord mouths.
export const length=(points.length-1)*40;
// Alternate pools and concentrated descents over rock ledges. Match
// bedLevel() in fjord.cpp, including the offsets on opposite watersheds.
const drops=[1070,2880,3930,6140,7680,9900,12100];
export function passFloor(s){
  const u=clamp((s-3200)/28100),d=Math.min(u,1-u)*28100;
  let y=22+115*Math.sin(Math.PI*u)**2;
  for(let i=0;i<drops.length;i++){
    const lip=drops[i]+(u>.5?227*Math.cos(i*3.62):0);
    y+=(i===3?13:8)*smoothstep((d-lip)/(61+22*(i%3)));
  }
  return y;
}
export const gateStations=[2120,4240,6380,8020,10200,12160,13940,15560,18540,20720,22640,25560,27800,31160,33600,35840];
export const gateHalfWidth=72;
export const passLimit=235;
export const pursuitCeiling=1000;
// Centre stations and indicated speeds for the five switchbacks.
const switchbacks=[[6380,247],[12160,241],[22640,242],[27800,235],[31160,245]];
export function bendAhead(s){
  return switchbacks.find(([at])=>s>=at-1250&&s<at+220);
}
export function along(s,out=position()){
  const j=clamp(s/40,0,points.length-1),i=Math.min(points.length-2,Math.floor(j)),t=j-i;
  const [x,z]=points[i],[u,v]=points[i+1];
  return out.set(x+(u-x)*t,passFloor(s)+109,z+(v-z)*t);
}
export function direction(s,out=position()){
  const j=clamp(Math.round(s/40),1,points.length-2);
  return out.set(points[j+1][0]-points[j-1][0],passFloor(s+40)-passFloor(s-40),points[j+1][1]-points[j-1][1]).normalize();
}
export const insert={pos:along(0).toArray(),speed:161,throttle:.487,hdg:DEG*Math.atan2(direction(0).x,-direction(0).z)};
export const canyon=gateStations.map(s=>along(s).toArray());
// Find the closest point on the centreline in the horizontal plane. A wing
// over the rising bank must not grant an extra few hundred feet of ceiling.
export function nearest(p){
  let k=0,best=Infinity;
  for(let i=0;i<points.length;i+=8){
    const d=(p.x-points[i][0])**2+(p.z-points[i][1])**2;
    if(d<best){k=i;best=d}
  }
  let station=k*40;
  for(let i=Math.max(0,k-8);i<Math.min(points.length-1,k+8);i++){
    const x=points[i][0],z=points[i][1],dx=points[i+1][0]-x,dz=points[i+1][1]-z;
    const t=clamp(((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz));
    const d=(p.x-x-dx*t)**2+(p.z-z-dz*t)**2;
    if(d<best){station=(i+t)*40;best=d}
  }
  return {station,offset:Math.sqrt(best)};
}
const entry=position(),exit=position();
export function navigate(f,m,dt,play){
  const {station:s,offset}=nearest(f.pos);
  const h=f.alt-passFloor(s);
  m.station=s;
  m.offset=offset;
  m.riverHeight=h;
  const bend=bendAhead(s);
  m.bend=bend?.[1]||0;
  m.lead=along(s+clamp(f.speed*(bend?3.05:3.6),350,680),m.lead);
  direction(s+130,entry);direction(s+880,exit);
  const arc=entry.x*exit.z-entry.z*exit.x;
  m.turn=Math.abs(arc)<.13?'':(arc<0?'Left':'Right')+(Math.abs(arc)>.45?' hard':'');
  m.brakeCue=m.bend&&f.ias>m.bend+12?'Brake to '+m.bend+' kt':'';
  const ceiling=m.id===5?pursuitCeiling:650;
  const wide=offset>158,high=h*FT>ceiling;
  const limit=ceiling===1000?'1,000':'650';
  const old=m.exposure;
  m.exposure=clamp(old+dt*((high||wide)?.25:-.48));
  m.radar=m.exposure>0;
  m.offCourse=wide?'Return to the river':high?'Descend below '+limit+' ft over the river':'';
  if(old<.45&&m.exposure>=.45)play('alert');
  if(m.exposure>=1)f.failure='Radar caught you outside the pass. Follow the river below '+limit+' ft.';
}
export function timedPass(f,m,dt,play,toast){
  navigate(f,m,dt,play);
  if(f.failure)return;
  if(f.time>=passLimit){f.failure='Time expired. Carry more speed through the straights.';return}
  const at=gateStations[m.index],left=at-m.station;
  if(left<=0){
    if(m.offset>gateHalfWidth||m.riverHeight>198){
      f.failure='Missed gate '+(m.index+1)+'. '+(m.riverHeight>198?'Stay below 650 ft above the river.':'Bank earlier and cross between the markers.');
      return;
    }
    play('gate');
    m.index++;
    if(m.index===m.path.length){
      m.target=m.lead=null;
      m.text='All gates clear';
      m.done=true;m.ratio=1;return;
    }
    m.target=m.path[m.index];
    const split=f.time-at/gateStations.at(-1)*passLimit;
    toast('Gate '+m.index+'  ·  '+(split>0?'+':'')+split.toFixed(1)+' s vs pace',1.5);
  }
  const seconds=Math.ceil(passLimit-f.time);
  m.text=m.offCourse||('Gate '+(m.index+1)+' / '+m.path.length+'  ·  '+(m.brakeCue||m.turn||(!m.index&&m.station<900?'Left ahead':'Straight'))+'  ·  '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
  m.ratio=m.station/gateStations.at(-1);
}
