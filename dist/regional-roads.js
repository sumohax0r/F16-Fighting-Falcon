// Regional roads share their survey with the chart, forest and bridge meshes.
// Stations follow rounded tangents, with fixed terminal and abutment points.
import {alderRoute,alderBridges} from './alder-route.js';
import {summitRoute} from './summit-route.js';
import {solanaRoute,solanaBridge} from './solana-route.js';
const {min,max,hypot,ceil,floor,round,abs}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
const ease=v=>{const t=min(1,max(0,v));return t*t*(3-2*t)};
const lerp=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
const gap=(a,b)=>hypot(a[0]-b[0],a[1]-b[1]);
export const routes=[
  {name:'Sable Coast',path:alderRoute,spans:alderBridges,grade:.084},
  {name:'Summit Pass',path:summitRoute,spans:[],grade:.104},
  {name:'Solana Sound',path:solanaRoute,spans:[solanaBridge],grade:.082}
];
// The coastal highway hands off to the local pavement at these five
// vertices. Ground under the join can change slope between the two verges.
// Keep any extra vertices introduced by terrain clipping on the same edge.
export function approachHeight(p,u,ground){
  const side=u<0?-1:1,d=min(9.63,abs(u));
  const a=d<6?0:6,b=d<6?6:9.63;
  const at=r=>ground(p.x-p.dz*side*r,p.z+p.dx*side*r);
  return mix(at(a),at(b),(d-a)/(b-a))+.15;
}
function stationing({path,spans}){
  const fixed=new Set(spans.flat());
  const line=[],marks=[];
  function to(pt){
    const [x,z]=pt,a=line.at(-1);
    if(!a){line.push({x,z,s:0});return}
    const len=hypot(x-a.x,z-a.z);
    if(len<.1)return;
    const count=ceil(len/12);
    for(let j=1;j<=count;j++){
      const t=j/count;
      line.push({x:mix(a.x,x,t),z:mix(a.z,z,t),s:a.s+len*t});
    }
  }
  for(let i=0;i<path.length;i++){
    const a=path[i-1],b=path[i],c=path[i+1];
    if(!a||!c||fixed.has(i)){to(b);marks[i]=line.length-1;continue}
    const reach=min(33,gap(a,b)*.44,gap(b,c)*.44);
    const start=lerp(b,a,reach/gap(a,b)),end=lerp(b,c,reach/gap(b,c));
    to(start);
    for(let j=1;j<=4;j++){
      const t=j/4;
      to(lerp(lerp(start,b,t),lerp(b,end,t),t));
    }
  }
  const bridges=spans.map(([u,v])=>[marks[u],marks[v]]);
  for(let i=0;i<line.length;i++){
    const a=line[i-1]??line[i],b=line[i+1]??line[i];
    const len=hypot(b.x-a.x,b.z-a.z);
    line[i].dx=(b.x-a.x)/len;line[i].dz=(b.z-a.z)/len;
  }
  return {line,bridges};
}

// A sparse tile list keeps forest work off all but the actual road corridor.
const bins=new Map(),cell=x=>floor(x/192);
for(const road of routes){
  Object.assign(road,stationing(road));
  for(const p of road.line){
    for(let u=cell(p.x-72);u<=cell(p.x+72);u++)for(let v=cell(p.z-72);v<=cell(p.z+72);v++){
      const id=u*2048+v;
      if(!bins.has(id))bins.set(id,[]);
      bins.get(id).push(p);
    }
  }
}
// Unlike the highway, the small side roads and their frontages are laid
// out only once the detailed terrain is available. Keep the same exclusion
// query for rocks, trees and blast debris beyond the central street atlas.
const parcels=new Map();
export const accessRoads=[];
export function clearAccess(){
  parcels.clear();accessRoads.length=0;
}
export function reserveAccess(x,z,radius){
  const reach=radius+56;
  const circle={x,z,radius};
  for(let i=cell(x-reach);i<=cell(x+reach);i++)for(let j=cell(z-reach);j<=cell(z+reach);j++){
    const key=i*2048+j;
    if(!parcels.has(key))parcels.set(key,[]);
    parcels.get(key).push(circle);
  }
}
export function nearRoute(x,z,pad=0){
  const key=cell(x)*2048+cell(z),points=bins.get(key);
  const r=16+pad;
  if(points)for(const p of points)if((p.x-x)**2+(p.z-z)**2<=r*r+36)return true;
  const homes=parcels.get(key);
  if(homes)for(const p of homes)if((p.x-x)**2+(p.z-z)**2<=(p.radius+pad)**2)return true;
  return false;
}

// Northbound traffic shares Sable Coast with the convoy. Its tires run on
// the paved deck, which can sit a metre above the terrain after grading.
// Include the first few metres of the bend while the lead truck's rear
// wheels are still on the highway and its front wheels enter the fork.
const sable=routes[0].line.filter(p=>Math.abs(p.x+25000)<2.5&&p.z>=-27850&&p.z<=-24560);
export const convoyLane=-25000+6.35;
export function convoyDeck(z,ground){
  let lo=0,hi=sable.length-1;
  while(hi-lo>1){
    const mid=(lo+hi)>>1;
    if(sable[mid].z<z)lo=mid;else hi=mid;
  }
  const a=sable[lo],b=sable[hi];
  if(a.y==null||b.y==null)return ground(convoyLane,z)+.2;
  return mix(a.y,b.y,min(1,max(0,(z-a.z)/(b.z-a.z))))+.2;
}

function profile(road,sample,style){
  const {line,bridges,grade}=road;
  const last=line.length-1;
  const y=line.map(p=>max(5,sample(p.x,p.z)));
  const end=style===1?8:y[last];
  for(const [a,b] of bridges){
    const length=line[b].s-line[a].s;
    const deck=min(45,max(y[a],y[b],14)+min(27,length*.007));
    for(let j=a;j<=b;j++){
      const left=line[j].s-line[a].s,right=length-left;
      y[j]=mix(mix(y[a],y[b],left/length),deck,ease(min(left,right)/min(970,length*.48)));
    }
  }
  // Bounded cut and fill envelopes prevent highway humps on steep cliffs.
  // The first and last grades meet the two existing street surfaces.
  const low=y.slice(),high=y.slice();
  for(const dir of [1,-1]){
    for(let i=dir>0?1:last-1;i>=0&&i<=last;i+=dir){
      const j=i-dir,limit=abs(line[i].s-line[j].s)*grade;
      low[i]=min(low[i],low[j]+limit);high[i]=max(high[i],high[j]-limit);
    }
  }
  const start=y[0];
  for(let i=0;i<=last;i++){
    const p=line[i],before=max(0,p.s-170)*grade,after=max(0,line[last].s-p.s-18)*grade;
    y[i]=max(start-before,end-after,min(start+before,end+after,mix(low[i],high[i],.36)));
  }
  for(let iter=0;iter<12;iter++){
    const prev=y.slice();
    for(let i=1;i<last;i++){
      const t=(line[i].s-line[i-1].s)/(line[i+1].s-line[i-1].s);
      y[i]=mix(prev[i],mix(prev[i-1],prev[i+1],t),.62);
    }
  }
  return y;
}
export function gradeRoutes(heights,n,step,x0,z0){
  const sample=(x,z)=>{
    const u=x0+x/step,v=z0+z/step,i=floor(u)+floor(v)*n,t=u-floor(u);
    return mix(mix(heights[i],heights[i+1],t),mix(heights[i+n],heights[i+n+1],t),v-floor(v));
  };
  for(const [style,road] of routes.entries()){
    const {line,bridges}=road,grade=profile(road,sample,style);
    const cuts=new Map(),radius=step>30?step*1.3:76;
    for(let i=0;i<line.length;i++){
      const p=line[i],y=grade[i];
      if(step===25)p.y=y;
      const over=bridges.some(([a,b])=>i>a&&i<b);

      const u=p.x/step,v=p.z/step,k=radius/step;
      for(let j=ceil(v-k);j<=v+k;j++)for(let m=ceil(u-k);m<=u+k;m++){
        const dx=m*step-p.x,dz=j*step-p.z,dist=dx*dx+dz*dz;
        if(dist>radius*radius)continue;
        const idx=m+x0+(j+z0)*n;
        if(step>30){
          // The host maintains conservative cell maxima for AI visibility.
          heights[idx]=max(heights[idx],ceil(y)+2);
          continue;
        }
        if(cuts.get(idx)?.dist<=dist)continue;
        const gradeAt=y+(dx*p.dx+dz*p.dz)*(grade[min(i+1,line.length-1)]-grade[max(0,i-1)])/
          (line[min(i+1,line.length-1)].s-line[max(0,i-1)].s);
        cuts.set(idx,{dist,gradeAt,over});
      }
    }
    for(const [idx,{dist,gradeAt,over}] of cuts){
      const edge=ease((Math.sqrt(dist)-35)/41);
      // Keep water under the viaduct. Only trim the banks where they
      // would protrude through the beam. The shoulders follow the fill.
      const grade=over?min(heights[idx],gradeAt-3.8):Math.floor(gradeAt-(abs(gradeAt-round(gradeAt))<.001?-.0001:.16));
      heights[idx]=round(mix(grade,heights[idx],edge));
    }
  }
}
