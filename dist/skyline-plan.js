import {terraces} from './city-terraces.js';
import {extendDistricts} from './outer-districts.js';
import {alderPlan} from './alder-plan.js';
import {summitPlan} from './summit-plan.js';
import {solanaPlan} from './solana-plan.js';

// All three divided approaches meet an existing cross street. Keep the
// outbound shoulder clear of driveways before the first highway bend.
export const gateways=[[1490,310,1,0],[-340,1860,0,1],[330,-1500,0,-1]];
// Survey coordinates in metres, shared by the relief, forest, traffic,
// buildings, road paint and navigation chart. Negative Z is north.
export const cities=[
  {name:'Port Alder',style:0,x:-31000,z:-30600,y:82},
  {name:'Summit City',style:1,x:46800,z:-13400,y:174},
  {name:'Solana',style:2,x:-8600,z:27800,y:57}
];

// Include the entire slope back to the native terrain in the distance
// field, even where the end of a farm road approaches the survey edge.
export const districtRadius=2800,districtCell=20;
export const districtWidth=2*districtRadius/districtCell+1;
// Sample the ground before any street or foundation has changed it.
// Several adjacent frontages share the same bench or valley opening.
function suitability(style,x,z){
  const grid=terraces[style],a=x*.01+23,b=z*.01+23;
  const i=Math.floor(a),j=Math.floor(b);
  if(i<0||j<0||i>=46||j>=46)return 0;
  const sample=(r,c)=>parseInt(grid[r][c],16);
  const u=sample(j,i)*(1-a+i)+sample(j,i+1)*(a-i);
  const v=sample(j+1,i)*(1-a+i)+sample(j+1,i+1)*(a-i);
  return 1-(u*(1-b+j)+v*(b-j))/15;
}
// Secondary centres on the wharf, at the highway approaches, along the
// valley floor and around the seaside market. Their reach falls away
// across steep terrain. Coordinates and catchments are in town metres.
const centres=[
  [[-1080,98,510,315],[1100,286,580,285],[-430,-825,381,364],[498,1040,300,201]],
  [[-302,1130,334,720],[988,105,423,389],[189,-908,400,302]],
  [[-889,488,478,329],[576,173,337,525],[369,-1034,305,473]]
];
function frontage(style,x,z,fit){
  let demand=0;
  for(const [a,b,w,d] of centres[style]){
    const u=(x-a)/w,v=(z-b)/d;
    demand=Math.max(demand,1.-u*u-v*v);
  }
  return demand*(.36+.64*fit);
}
function plan(city){
  const lots=[],roads=[],segments=[];
  const {style}=city;
  let seed=7349+style;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function road(width,...points){
    const line=[[...points[0],0]];
    let length=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-2]??points[i-1],b=points[i-1],c=points[i],d=points[i+1]??c;
      const curve=b[0]!==c[0]&&b[1]!==c[1];
      const steps=curve?Math.ceil(Math.hypot(b[0]-c[0],b[1]-c[1])/38):1;
      for(let j=1;j<=steps;j++){
        const t=j/steps,q=t*(1-t)*.5;
        const interp=k=>b[k]+(c[k]-b[k])*t+(curve?q*((1-t)*(2*b[k]-c[k]-a[k])+t*(2*c[k]-b[k]-d[k])):0);
        const x=interp(0),z=interp(1),[px,pz]=line.at(-1);
        const len=Math.hypot(x-px,z-pz);
        if(len<.01)continue;
        segments.push({x:px,z:pz,dx:(x-px)/len,dz:(z-pz)/len,len,width});
        length+=len;
        line.push([x,z,length]);
      }
    }
    roads.push({line,width,length});
  }
  [alderPlan,summitPlan,solanaPlan][style](road);
  const [gx,gz,tx,tz]=gateways[style];
  segments.push({x:gx,z:gz,dx:tx,dz:tz,len:260,width:16});
  // One address per office block. The centre cross stays clear for passes.
  const [a,b,c,d]=[[-3,3,-2,2],[-2,2,-3,4],[-3,3,-2,2]][style];
  for(let i=a;i<=b;i++)if(i)road(Math.abs(i)===1?8:6,[i*120,c*120],[i*120,d*120]);
  for(let j=c;j<=d;j++)if(j)road(Math.abs(j)===1?8:6,[a*120,j*120],[b*120,j*120]);
  for(let i=a;i<b;i++)for(let j=c;j<d;j++){
    const u=i+.5,v=j+.5;
    if(Math.abs(u)>1&&Math.abs(v)>1&&rand()<.23)continue;
    const strength=Math.max(0,1-Math.hypot(u,v)/4.8);
    const floors=i===-1&&j===-1?[118,113,101][style]:
      Math.round(10+rand()*15+strength**1.3*(34+rand()*64));
    const w=2.8*Math.floor(14+rand()*13),depth=2.8*Math.floor(13+rand()*13);
    let design=Math.floor(rand()*4);
    if(i===-1&&j===-1)design=style===0?0:3;
    if(i===0&&j===-1&&design===lots.find(l=>l.x===city.x-60&&l.z===city.z-60)?.design)
      design=(design+1)%4;
    lots.push({x:city.x+120*u,z:city.z+120*v,w,d:depth,h:floors*3.8,design,core:true});
  }
  extendDistricts(style,(width,district,points)=>{
    road(width,...points);
    roads.at(-1).district=district;
  });
  // Bound local frontage checks to a few neighbouring streets, even when
  // the outer loops reach the foothills. Keep the survey order deterministic.
  const bucket=(x,z)=>Math.floor(x/96)*65536+Math.floor(z/96);
  const streets=new Map(),blocks=new Map();
  function add(grid,key,item){
    const items=grid.get(key);
    if(!items)grid.set(key,[item]);
    // Consecutive samples of a long street share several buckets.
    else if(items[items.length-1]!==item)items.push(item);
  }
  function occupy(l){
    const key=bucket(l.x-city.x,l.z-city.z);
    for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++)add(blocks,key+u*65536+v,l);
  }
  for(const l of lots)occupy(l);
  for(const s of segments){
    const n=Math.ceil(s.len/80);
    for(let k=0;k<n;k++){
      const x=s.x+s.dx*s.len*(k+.5)/n,z=s.z+s.dz*s.len*(k+.5)/n;
      const key=bucket(x,z);
      for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++)add(streets,key+u*65536+v,s);
    }
  }
  // Place frontage on real links, leaving gaps at junctions and along
  // greenways. Keep the wings of each building clear of advancing roads.
  function nearStreet(x,z,pad){
    const links=streets.get(bucket(x,z));
    if(!links)return false;
    // All callers need only a clearance threshold. Stop at the first
    // obstruction and avoid measuring a length for every nearby street.
    for(const s of links){
      const u=x-s.x,v=z-s.z,r=s.width+pad;
      if(Math.abs(u)>s.len+r||Math.abs(v)>s.len+r)continue;
      const t=Math.min(s.len,Math.max(0,u*s.dx+v*s.dz));
      const dx=u-t*s.dx,dz=v-t*s.dz;
      if(dx*dx+dz*dz<r*r)return true;
    }
    return false;
  }
  for(const {line,width,length,district} of roads){
    const rural=district==='rural',homes=district==='suburb';
    // On a broad shelf, retain the smaller plots and deeper terraces.
    // Hill roads get wider, more uneven lots with breaks for vegetation.
    let fit=.5;
    const gap=()=>rural?58+rand()*104+31*(1-fit):homes?18+rand()*13+7*(1-fit):24+rand()*24;
    for(const side of [-1,1]){
      let j=1;
      for(let dist=21+rand()*22;dist<length;dist+=gap()){
        while(j<line.length-1&&line[j][2]<dist)j++;
        const [bx,bz,t]=line[j],[ax,az,s]=line[j-1];
        const dx=(bx-ax)/(t-s),dz=(bz-az)/(t-s);
        const px=ax+dx*(dist-s),pz=az+dz*(dist-s);
        const r=Math.hypot(px,pz);
        fit=suitability(style,px,pz);
        const slope=1-fit,bluff=slope*slope*slope;
        if(rand()<(rural?.135+.26*bluff:homes?.023+.49*bluff:.055+.23*bluff+Math.max(0,r-720)*.00028))continue;
        const demand=rural?0:frontage(style,px,pz,fit);
        const urban=!district&&r<465+rand()*239+fit*182;
        const terrace=homes&&width>=7&&rand()<.065+.24*fit+.65*demand;
        const w=urban?18+rand()*24:terrace?20+rand()*7:rural?14+rand()*7:homes?10+rand()*7+10*demand:11+rand()*13+10*demand;
        const depth=urban?17+rand()*18:rural?11+rand()*6:homes?10+rand()*7+16*demand:11+rand()*13+15*demand;
        const size=Math.hypot(w,depth)*.5;
        const reach=size+width+(rural?17+rand()*22:homes?5+rand()*6+9*slope:6+rand()*12);
        const x=px+side*dz*reach,z=pz-side*dx*reach;
        if(x>a*120-8&&x<b*120+8&&z>c*120-8&&z<d*120+8)continue;
        const wx=Math.abs(dx)*w+Math.abs(dz)*depth,wz=Math.abs(dz)*w+Math.abs(dx)*depth;
        if(Math.abs(x)<wx/2+21||Math.abs(z)<wz/2+21||nearStreet(x,z,size+4))continue;
        const X=x+city.x,Z=z+city.z;
        if(blocks.get(bucket(x,z))?.some(l=>Math.abs(X-l.x)<(wx+(l.wx??l.w))/2+5&&Math.abs(Z-l.z)<(wz+(l.wz??l.d))/2+5))continue;
        // Long drives must not run through the house on the next bend.
        if(district){
          let obstructed=false;
          for(let t=width+4;t<reach-depth/2-3;t+=4){
            const fx=px+side*dz*t,fz=pz-side*dx*t;
            if(nearStreet(fx,fz,2.8)||blocks.get(bucket(fx,fz))?.some(l=>
              Math.abs(fx+city.x-l.x)<(l.wx??l.w)/2+3&&Math.abs(fz+city.z-l.z)<(l.wz??l.d)/2+3)){
              obstructed=true;break;
            }
          }
          if(obstructed)continue;
        }
        const floors=terrace?3+Math.floor(rand()*3):district?1+Math.floor(rand()**1.28*(rural?2:3)):
          urban?3+Math.floor(rand()**1.5*(r<575?21:10)):1+Math.floor(rand()*3);
        const h=3.8*(floors+Math.round(demand*(width>=7?10:6)));
        lots.push({x:X,z:Z,w,d:depth,h,wx,wz,dx:dx*side,dz:dz*side,design:Math.floor(4*rand()),entry:[px,pz],streetWidth:width,core:false,district});
        occupy(lots.at(-1));
      }
    }
  }

  // Plant roadside clusters in open verges and courtyards. Leave safe
  // gaps at doors and fly-through approaches. These become normal trees
  // in the same wind, collision and destruction system as the forest.
  const trees=[];
  for(const l of lots){
    const x=l.x-city.x,z=l.z-city.z;
    for(let j=0;j<(l.core?9:3);j++){
      if(rand()<.21)continue;
      const u=(l.core?43:l.w/2+3+rand()*4)*(j%2?1:-1);
      const v=(rand()-.5)*(l.core?82:l.d+11);
      const dx=l.dx??1,dz=l.dz??0;
      const a=x+dx*u-dz*v,b=z+dz*u+dx*v;
      if(Math.min(Math.abs(a),Math.abs(b))<24||nearStreet(a,b,3.6))continue;
      if(blocks.get(bucket(a,b))?.some(m=>m!==l&&Math.abs(m.x-city.x-a)<(m.wx??m.w)/2+3&&Math.abs(m.z-city.z-b)<(m.wz??m.d)/2+3))continue;
      const height=5+rand()*6.5;
      trees.push([a+city.x,city.y,b+city.z,height,height*.76,rand()]);
    }
  }

  // A machine shed faces the family drive. Reserve both the shed and
  // its turning apron after planting, without moving older addresses.
  const plantings=new Map();
  for(const [x,,z] of trees)add(plantings,bucket(x-city.x,z-city.z),[x,z]);
  const count=lots.length;
  for(let n=0;n<count;n++){
    const l=lots[n];
    if(l.district!=='rural'||n%7===4)continue;
    const len=Math.hypot(l.x-city.x-l.entry[0],l.z-city.z-l.entry[1]);
    const turn=l.d*.5+10+(n%3);
    const u=l.x-city.x-l.dz*turn,v=l.z-city.z+l.dx*turn;
    const w=9+(n*7%6),depth=6+(n*3%5);
    if(len-turn<l.streetWidth+w/2+5)continue;
    for(const side of [n%2?1:-1,n%2?-1:1]){
      const dx=-side*l.dz,dz=side*l.dx,r=17+n%9;
      const x=u+dz*r,z=v-dx*r;
      const wx=Math.abs(dx)*w+Math.abs(dz)*depth,wz=Math.abs(dz)*w+Math.abs(dx)*depth;
      const key=bucket(x,z),size=Math.hypot(w,depth)*.5;
      if(nearStreet(x,z,size+5)||Math.min(Math.abs(x),Math.abs(z))<size+22)continue;
      const X=x+city.x,Z=z+city.z;
      if(blocks.get(key)?.some(m=>Math.abs(m.x-X)<(wx+(m.wx??m.w))/2+5&&
        Math.abs(m.z-Z)<(wz+(m.wz??m.d))/2+5))continue;
      let blocked=false;
      for(let i=-1;i<=1&&!blocked;i++)for(let j=-1;j<=1&&!blocked;j++){
        for(const [tx,tz] of plantings.get(key+i*65536+j)||[]){
          const a=(tx-X)*dx+(tz-Z)*dz,b=(tz-Z)*dx-(tx-X)*dz;
          if((Math.abs(a)<w/2+3&&Math.abs(b)<depth/2+3)||
              (Math.abs(a)<5&&b>0&&b<r+2)){blocked=true;break}
        }
      }
      for(let t=0;t<r&&!blocked;t+=3){
        const ax=u+dz*t,az=v-dx*t;
        blocked=nearStreet(ax,az,4)||blocks.get(bucket(ax,az))?.some(m=>m!==l&&
          Math.abs(m.x-city.x-ax)<(m.wx??m.w)/2+4&&Math.abs(m.z-city.z-az)<(m.wz??m.d)/2+4);
      }
      if(blocked)continue;
      const rise=(style===1?.49:style===0?.32:.21)*depth*.5;
      l.turn=turn;
      l.shedSide=side;
      lots.push({x:X,z:Z,w,d:depth,h:3.8+.35*(n%3)+rise,rise,wx,wz,dx,dz,
        design:n%4,entry:l.entry,spur:[u,v],streetWidth:l.streetWidth,core:false,district:'farm',farmId:n});
      occupy(lots.at(-1));
      break;
    }
  }

  // Small distance field for tree placement and grading, computed once
  // in local coordinates. Include even the narrowest road and drive.
  const step=districtCell,n=districtWidth,mid=(n-1)/2,field=new Float32Array(n*n).fill(1020);
  function stamp(x,z,w,d){
    const i=Math.round(x/step)+mid,j=Math.round(z/step)+mid;
    const pad=Math.ceil((Math.max(w,d)+25)/step);
    for(let v=Math.max(0,j-pad);v<=Math.min(n-1,j+pad);v++)for(let u=Math.max(0,i-pad);u<=Math.min(n-1,i+pad);u++){
      const dx=Math.max(0,Math.abs((u-mid)*step-x)-w);
      const dz=Math.max(0,Math.abs((v-mid)*step-z)-d);
      field[v*n+u]=Math.min(field[v*n+u],Math.sqrt(dx*dx+dz*dz));
    }
  }
  for(const l of lots)stamp(l.x-city.x,l.z-city.z,(l.wx??l.w)*.5+4,(l.wz??l.d)*.5+4);
  for(const {x,z,dx,dz,len,width} of segments){
    for(let i=0;i<=len;i+=10)stamp(x+i*dx,z+i*dz,width+3,width+3);
  }
  // Two chamfer passes extend the clearance through the surrounding hills.
  for(const sign of [1,-1]){
    for(let k=sign===1?n+1:n*(n-1)-2;k>n&&k<n*(n-1)-1;k+=sign){
      const near=k-sign*n;
      field[k]=Math.min(field[k],field[k-sign]+step,field[near]+step,
        field[near-1]+step*Math.SQRT2,field[near+1]+step*Math.SQRT2);
    }
  }
  function distance(x,z){
    const i=x/step+mid,j=z/step+mid,u=Math.floor(i),v=Math.floor(j);
    if(u<0||v<0||u>=n-1||v>=n-1)return 1020;
    const a=v*n+u,b=a+n,f=i-u;
    return (field[a]*(1-f)+field[a+1]*f)*(1-(j-v))+(field[b]*(1-f)+field[b+1]*f)*(j-v);
  }
  return {lots,roads,distance,trees};
}
const cache=new Map();
export function cityPlan(city){
  if(!cache.has(city.style))cache.set(city.style,plan(city));
  return cache.get(city.style);
}
export function cityLots(city){return cityPlan(city).lots}

export function inCity(x,z,padding=0){
  for(const c of cities){
    const dx=x-c.x,u=Math.abs(dx);
    if(u>2350+padding)continue;
    const dz=z-c.z,v=Math.abs(dz);
    if(v>2350+padding)continue;
    // Protect the two marked low-level approaches from isolated treetops.
    if(Math.min(u,v)<20+padding&&Math.max(u,v)<820+padding)return true;
    if(padding>480||cityPlan(c).distance(dx,dz)<padding+12)return true;
  }
  return false;
}

export function trafficHeight(x,z,height){
  for(const c of cities){
    const dx=x-c.x,dz=z-c.z;
    if(Math.abs(dx)>=3200||Math.abs(dz)>=3200)continue;
    const d=Math.hypot(dx,dz);
    if(d<3200)height=Math.max(height,c.y+Math.max(55,510-.33*Math.max(0,d-750)));
  }
  return height;
}

export function gradeCities(heights,n,step,x0,z0){
  const extent=Math.floor(districtRadius/step);
  for(const c of cities){
    const {distance}=cityPlan(c);
    for(let j=-extent;j<=extent;j++)for(let i=-extent;i<=extent;i++){
      // The town occupies terraces along the street network. Leave the
      // spaces between roads to the original gullies, hillocks and coves.
      const gap=distance(i*step,j*step);
      if(gap>=510)continue;
      const k=x0+c.x/step+i+(z0+c.z/step+j)*n;
      const rise=Math.abs(heights[k]-c.y);
      const shoulder=110+Math.min(310,rise*1.48);
      const t=Math.max(0,(gap-Math.max(69,step*1.47))/shoulder);
      if(t>=1)continue;
      heights[k]=Math.round(c.y+(heights[k]-c.y)*t*t*(3-2*t));
    }
  }
}
