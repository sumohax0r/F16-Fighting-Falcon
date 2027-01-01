import {cityPlan,gateways} from './skyline-plan.js';
import {indexRoads} from './road-contact.js';
import * as T from './three.module.js';
import {craterShader} from './craters.js';

// Reuse the cloud field at street level. The shower travels with the
// weather front while the wet trail stays on the blocks that got rain.
// Reconstructing past rainfall here also works on a replay seek.
export const urbanFilm=`
  uniform float urbanDamp;
  float surfaceFilm(vec3 p){
    if(variable<.001||fidelityTier<1.5)return urbanDamp;
    // Match the land shader's rain travel time and wind displacement.
    float fall=.007*max(0.,base-p.y);
    vec2 wind=vec2(14.,4.)*.000063;
    vec2 uv=p.xz*.000063+wind*(clock+fall);
    float water=showerStrength(frontStrength(cloudMap,uv,clock));
    if(fidelityTier>2.5){
      float past=showerStrength(frontStrength(cloudMap,uv-11.*wind,clock-11.));
      water+=.59*past*(1.-water);
      if(fidelityTier>3.5)
        water=max(water,.29*showerStrength(frontStrength(cloudMap,uv-22.*wind,clock-22.)));
    }
    return mix(urbanDamp,water,variable);
  }
  vec3 roadSky(vec3 ray){
    return mix(haze,zenith,smoothstep(.03,.84,ray.y))*(1.-.27*storm);
  }
`;

export const laneArrows=`
  // The two outer lanes can peel off, the centre can run through.
  // For a two-lane approach with three exits, share a through lane.
  float laneArrow(float x,float y,float lane,float count,float exits,float pixel){
    float index=floor(x/lane);
    float side=index<.5?-mod(exits,2.):index>count-1.5?step(4.,exits):0.;
    float through=mod(floor(exits*.5),2.);
    bool straight=through>.5&&(side==0.||(count==2.&&exits==7.&&side>0.));
    if(side==0.&&!straight)return 0.;
    x-=lane*(index+.5);
    float stem=max(abs(x)-.14,y-2.55);
    float ink=max(stem,-y);
    if(straight){
      float head=max(abs(x)-.43*(y+2.55),y+1.08);
      ink=min(ink,min(max(stem,-y-1.25),head));
    }
    if(side!=0.){
      float u=x*side;
      float branch=max(abs(y)-.14,max(-u,u-.64));
      float head=max(abs(y)-.67*(1.42-u),.53-u);
      ink=min(ink,min(branch,head));
    }
    return clamp(.5-ink/pixel,0.,1.)*min(1.,.52/pixel);
  }
`;

// One texel per six metres. Lots don't overlap, so a demolished tower
// can retire its footprint without redrawing any of its neighbours.
function skyline(city,buildings){
  const size=768,data=new Uint8Array(size*size);
  const map=new T.DataTexture(data,size,size,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  const index=m=>Math.max(0,Math.min(size,Math.round((m+2304)/6)));
  const lots=buildings.map(b=>({
    b,left:index(b.x-city.x-b.w*Math.abs(b.dx)-b.d*Math.abs(b.dz)),
    right:index(b.x-city.x+b.w*Math.abs(b.dx)+b.d*Math.abs(b.dz)),
    top:index(b.z-city.z-b.d*Math.abs(b.dx)-b.w*Math.abs(b.dz)),
    bottom:index(b.z-city.z+b.d*Math.abs(b.dx)+b.w*Math.abs(b.dz))
  }));
  // One 48 m cell stores the tallest possible occluder for each of four
  // minimum sun elevations. Even with the lowest sun the ray ends at
  // 315 m. Include the height map's bilinear footprint on all four sides.
  // These are upper bounds, so knocking down a tower never invalidates
  // the table. The actual hit still comes from the live map below.
  const tiles=size/8,ceilings=new Uint8Array(tiles*tiles*4);
  const rises=[.02,.22,.42,.65];
  for(const {b,left,right,top,bottom} of lots){
    const height=Math.min(255,Math.ceil((b.eaves-city.y)/2));
    for(let channel=0;channel<4;channel++){
      const pad=1+Math.min(315,height*2/rises[channel])/6;
      const x0=Math.max(0,Math.floor((left-pad)/8)),x1=Math.min(tiles,(right+pad)/8);
      const z0=Math.max(0,Math.floor((top-pad)/8)),z1=Math.min(tiles,(bottom+pad)/8);
      for(let z=z0;z<z1;z++)for(let x=x0;x<x1;x++){
        const i=(z*tiles+x)*4+channel;
        if(ceilings[i]<height)ceilings[i]=height;
      }
    }
  }
  const bounds=new T.DataTexture(ceilings,tiles,tiles,T.RGBAFormat);
  bounds.needsUpdate=true;
  function update(){
    let dirty=false;
    for(const lot of lots){
      const b=lot.b,height=b.destroyed?0:Math.min(255,Math.ceil((b.eaves-city.y)/2));
      if(lot.height===height)continue;
      lot.height=height;
      // Houses turn with the road. Stamping the whole axis-aligned box
      // would double the shadow area on a 45-degree bend. Keep at least
      // half a texel diagonal so even the smallest shed has a centre.
      const w=Math.max(b.w+.75,3*Math.SQRT2),d=Math.max(b.d+.75,3*Math.SQRT2);
      for(let j=lot.top;j<lot.bottom;j++){
        if(!height||!b.dx||!b.dz){
          data.fill(height,j*size+lot.left,j*size+lot.right);
          continue;
        }
        const z=city.z+(j+.5)*6-2304-b.z;
        for(let i=lot.left;i<lot.right;i++){
          const x=city.x+(i+.5)*6-2304-b.x;
          if(Math.abs(x*b.dx+z*b.dz)<=w&&Math.abs(z*b.dx-x*b.dz)<=d)
            data[j*size+i]=height;
        }
      }
      dirty=true;
    }
    if(dirty)map.needsUpdate=true;
  }
  update();
  return {map,bounds,update};
}

// The downtown grid crosses long straight segments between survey points.
// Sweep along X once at construction, collecting each crossing only once
// even when several roads end on the same surveyed point.
function streetGraph(roads,[gx,gz,dx,dz]){
  const nodes=new Map(),segments=[],cuts=roads.map(()=>new Map());
  function add(id,x,z,t){
    const key=Math.round(x*100)+','+Math.round(z*100);
    if(!nodes.has(key))nodes.set(key,{x,z,arms:[]});
    cuts[id].set(nodes.get(key),t);
  }
  for(const [id,{line,length}] of roads.entries()){
    add(id,line[0][0],line[0][1],0);
    add(id,line.at(-1)[0],line.at(-1)[1],length);
    for(let i=1;i<line.length;i++){
      const [x,z,t]=line[i-1],[u,v,end]=line[i];
      segments.push({id,x,z,t,dx:u-x,dz:v-z,len:end-t,left:Math.min(x,u),right:Math.max(x,u)});
    }
  }
  segments.sort((a,b)=>a.left-b.left);
  for(let i=0;i<segments.length;i++){
    const a=segments[i];
    for(let j=i+1;j<segments.length&&segments[j].left<=a.right;j++){
      const b=segments[j],det=a.dx*b.dz-a.dz*b.dx;
      if(a.id===b.id||Math.abs(det)<1e-7)continue;
      const u=b.x-a.x,v=b.z-a.z;
      const f=(u*b.dz-v*b.dx)/det,g=(u*a.dz-v*a.dx)/det;
      if(Math.min(f,g)<-1e-7||Math.max(f,g)>1.0000001)continue;
      const x=a.x+f*a.dx,z=a.z+f*a.dz;
      add(a.id,x,z,a.t+a.len*f);
      add(b.id,x,z,b.t+b.len*g);
    }
  }
  const spans=[];
  for(const [id,{line,width}] of roads.entries()){
    const kind=roads[id].district==='rural'?2:roads[id].district==='suburb'?1:0;
    const points=[...cuts[id]].sort((a,b)=>a[1]-b[1]);
    for(let i=1;i<points.length;i++){
      const [start,s]=points[i-1],[end,t]=points[i],len=t-s;
      if(len<.01)continue;
      const arm=(node,at,dir)=>{
        const p=station(line,at+dir*Math.min(15,len*.4));
        const angle=Math.atan2(p.z-node.z,p.x-node.x);
        const a={width,angle,cut:0,limit:len*.43,kind};
        node.arms.push(a);
        return a;
      };
      spans.push({id,width,line,s,t,a:arm(start,s,1),b:arm(end,t,-1)});
    }
  }
  const portal={width:12,angle:Math.atan2(dz,dx),limit:18,cut:18,dx,dz,kind:0};
  nodes.get(Math.round(gx*100)+','+Math.round(gz*100)).arms.push(portal);
  for(const {arms} of nodes.values()){
    arms.sort((a,b)=>a.angle-b.angle);
    for(let i=0;i<arms.length;i++){
      const a=arms[i],b=arms[(i+1)%arms.length];
      const turn=b.angle-a.angle+(i===arms.length-1?2*Math.PI:0);
      // Offset the mouth past both kerb intersections. At an acute fork
      // leave space for a longer return without consuming the next block.
      const angle=Math.max(.33,Math.min(Math.PI/2,turn));
      const setback=(w,v)=>5+(v+5+(w+5)*Math.cos(angle))/Math.sin(angle);
      a.cut=Math.min(a.limit,Math.max(a.cut,setback(a.width,b.width)));
      b.cut=Math.min(b.limit,Math.max(b.cut,setback(b.width,a.width)));
    }
    for(const a of arms){
      if(arms.length===1)a.cut=0;
      a.cross=arms.length>=3&&a.limit-a.cut>6;
      // Look out through the opposite arms from an arriving driver's
      // bearing. A two-way T should never point straight into a block.
      a.turns=0;
      if(a.cross&&a.width>=7)for(const b of arms)if(b!==a){
        const turn=b.angle-a.angle-Math.PI;
        a.turns|=Math.cos(turn)>.68?2:Math.sin(turn)<0?1:4;
      }
    }
  }
  return {nodes,spans,portal};
}

function station(line,t){
  let i=1;
  while(i<line.length-1&&line[i][2]<t)i++;
  const [x,z,s]=line[i-1],[u,v,end]=line[i],dx=(u-x)/(end-s),dz=(v-z)/(end-s);
  return {x:x+dx*(t-s),z:z+dz*(t-s),dx,dz,t};
}

function blockPath({a,b,s,t,line}){
  // A mouth is square to the chord into its junction. A tangent taken
  // from the next sampled bend can fold a kerb back across the fan.
  function mouth(at,cut){
    const p=station(line,at+cut);
    if(cut){
      const centre=station(line,at),x=p.x-centre.x,z=p.z-centre.z;
      const d=Math.hypot(x,z)*Math.sign(cut);
      p.dx=x/d;p.dz=z/d;
    }
    return p;
  }
  const first=mouth(s,a.cut),last=mouth(t,-b.cut),path=[first];
  function extend(q){
    const p=path.at(-1),x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z);
    const turn=Math.hypot(p.dx-q.dx,p.dz-q.dz);
    // Smooth only visible bends. Bound the Hermite midpoint offset to
    // keep the pavement on the same survey as drives and buildings.
    if(d>12&&turn>.07){
      const f=Math.min(d*.125,.58/turn);
      path.push({x:(p.x+q.x)*.5+(p.dx-q.dx)*f,z:(p.z+q.z)*.5+(p.dz-q.dz)*f,
        dx:x/d,dz:z/d,t:(p.t+q.t)*.5});
    }
    path.push(q);
  }
  for(let i=1;i<line.length-1;i++){
    const [x,z,u]=line[i];
    if(u<=first.t+.25||u>=last.t-.25)continue;
    const [px,pz]=line[i-1],[qx,qz]=line[i+1],d=Math.hypot(qx-px,qz-pz);
    // Blend away from the mouth over fourteen metres. Survey vertices
    // can be centimetres from the cut and must share its cross-section.
    const end=u-first.t<last.t-u?first:last;
    const f=Math.min(1,Math.abs(u-end.t)/14);
    const dx=end.dx*(1-f)+(qx-px)/d*f,dz=end.dz*(1-f)+(qz-pz)/d*f;
    const len=Math.hypot(dx,dz);
    extend({x,z,dx:dx/len,dz:dz/len,t:u});
  }
  extend(last);
  return path;
}

// Estimate hardscape and cultivation from local frontage, not distance
// to the map label. Use the existing ground vertices. A service court
// spreads parallel to its warehouse, a field runs behind a farmhouse.
function landUse(city,lots,half,step){
  const side=2*half/step+1;
  const yards=new Float32Array(side*side),crops=new Float32Array(side*side);
  for(const l of lots){
    if(l.spur)continue;
    const farm=l.district==='rural',office=l.h>14;
    const dx=l.dx??1,dz=l.dz??0;
    const back=farm?28:0;
    const x=l.x-city.x+half+dz*back,z=l.z-city.z+half-dx*back;
    const w=l.w*.5+(farm?65:l.core?98:office?68:51);
    const d=l.d*.5+(farm?104:l.core?98:office?53:36);
    const weight=farm?1.35:l.core?1.45:office?.78:.17;
    const radius=Math.max(w,d),grid=farm?crops:yards;
    const i0=Math.max(0,Math.ceil((x-radius)/step)),i1=Math.min(side-1,(x+radius)/step);
    const j0=Math.max(0,Math.ceil((z-radius)/step)),j1=Math.min(side-1,(z+radius)/step);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const u=i*step-x,v=j*step-z;
      const a=(u*dx+v*dz)/w,b=(v*dx-u*dz)/d;
      const coverage=Math.max(0,1-a*a-b*b);
      grid[j*side+i]+=coverage*coverage*weight;
    }
  }
  return {side,yards,crops};
}

function pavement(city){
  const pos=[],attr=[],indices=[];
  function pair(x,z,nx,nz,v,width,tag,y){
    const i=pos.length/3;
    for(const s of [-1,1]){
      pos.push(x+nx*s,y,z+nz*s);
      attr.push(Math.hypot(nx,nz)*s,v,width,tag);
    }
    return i;
  }
  const join=(a,b)=>indices.push(a,b,a+1,a+1,b,b+1);
  function link(x,z,u,v,r,tag,y){
    const d=Math.hypot(u-x,v-z);
    if(!d)return;
    const dx=(v-z)*r/d,dz=(x-u)*r/d;
    join(pair(x,z,dx,dz,0,-r,tag,y),pair(u,v,dx,dz,d,-r,tag,y));
  }
  const {lots,roads,distance}=cityPlan(city);
  // Continuous ground beneath the buildings lets long shadows reach the
  // next street. Dissolve the turf back into the natural forest at the edge.
  const step=32,half=2240;
  const {side,yards,crops}=landUse(city,lots,half,step);
  // Share the four corners between adjacent blocks. This also keeps the
  // combined ground and road draw within 16-bit indices for these cities.
  const corners=new Int32Array(side*side).fill(-1),gap=new Float32Array(side*side);
  for(let j=0;j<side;j++)for(let i=0;i<side;i++)
    gap[j*side+i]=distance(i*step-half,j*step-half);
  function verge(k,x,z){
    if(corners[k]!==-1)return corners[k];
    corners[k]=pos.length/3;
    pos.push(x,.048,z);
    attr.push(gap[k],Math.min(1,yards[k]),0,Math.min(1,crops[k]));
    return corners[k];
  }
  for(let j=0;j<side-1;j++)for(let i=0;i<side-1;i++){
    const k=j*side+i;
    const r00=gap[k],r10=gap[k+1],r01=gap[k+side],r11=gap[k+side+1];
    if(Math.min(r00,r10,r01,r11)>48)continue;
    const x=i*step-half,z=j*step-half;
    const a=verge(k,x,z),b=verge(k+1,x+step,z);
    const c=verge(k+side,x,z+step),d=verge(k+side+1,x+step,z+step);
    indices.push(a,c,b,b,c,d);
  }
  const gardens=[];
  for(const l of lots){
    const x=l.x-city.x,z=l.z-city.z;
    const edge=l.core?0:l.h>14?4.3:.65;
    const w=l.core?51:l.w/2+edge,d=l.core?51:l.d/2+edge;
    const u=(l.dz??0)*d,v=(l.dx??1)*d;
    link(x-u,z+v,x+u,z-v,w,l.core?1:2,.09);
    if(l.spur){
      // A short concrete apron tees into the longer shared drive.
      link(x,z,...l.spur,3.6,3,.103);
    }else if(l.entry){
      const len=Math.hypot(l.entry[0]-x,l.entry[1]-z);
      const r=l.h>14?3.8:2.3;
      if(l.district){
        // Cross the planted verge above its 14 cm grass bed, then tuck
        // under the 18 cm carriageway. The drive opens slightly where
        // wheels turn in. Retain the flat parking pad beside the house.
        const verge=l.streetWidth>7?5.5:3,run=verge+1.5;
        const mouth=len-l.streetWidth-verge;
        const cross=(s,w,y)=>pair(x-s*l.dz,z+s*l.dx,w*l.dx,w*l.dz,s,-w,3,y);
        const start=cross(0,r,.11);
        const apron=mouth>2*run+.05?cross(mouth-2*run,r,.11):start;
        if(apron!==start)join(start,apron);
        join(apron,cross(mouth+run,r+.53,.164));
      }else link(x,z,...l.entry,r,3,.11);
      // A shop forecourt already has its own stone paving. Avoid
      // painting a rectangular lawn into each gap between storefronts.
      if(l.h>14)continue;
      const edge=len-l.streetWidth-5.6,back=-l.d*.5-4.5;
      const px=x-back*l.dz,pz=z+back*l.dx;
      if(edge>l.d/2+1){
        const far=l.district==='rural';
        const tag=far?8+l.design:4+l.design;
        gardens.push(pos.length/3);
        link(px,pz,x-edge*l.dz,z+edge*l.dx,l.w*.5+2.35,tag,.068);
      }
    }
  }
  const {nodes,spans,portal}=streetGraph(roads,gateways[city.style]);
  const markerOffset=pos.length/3*2;
  const markers=[];
  for(const span of spans)span.path=blockPath(span);
  // Emit the entire sidewalk bed before any carriageway. Index order
  // preserves asphalt priority even where depth rounds to the same value.
  // Negative route IDs distinguish junction stone (-1), bare asphalt
  // (-2), and sidewalk strips (-3 - road ID) sharing the road lamp phase.
  // Two bits for lane type, then the road ID, then three direction bits
  // per approach. The sidewalk keeps the same ID for its lamp phase.
  let asphalt;
  for(const walk of [true,false]){
    if(!walk)asphalt=indices.length;
    const y=walk?.14:.18;
    for(const {id,width,path,a,b} of spans){
      const r=width+(walk?(width>7?5.5:3):0),code=4*id+a.kind;
      const tag=walk?-12-code:code+512*(a.turns+8*b.turns);
      let prev;
      for(const {x,z,dx,dz,t} of path){
        const cur=pair(x,z,dz*r,-dx*r,t,width,tag,y);
        const da=a.cross?t-path[0].t:999,db=b.cross?path.at(-1).t-t:999;
        markers.push(da,db,da,db);
        if(prev!==undefined)join(prev,cur);
        prev=cur;
        if(t===path[0].t)Object.assign(a,{left:cur,right:cur+1,dx,dz});
        else if(t===path.at(-1).t)Object.assign(b,{left:cur+1,right:cur,dx:-dx,dz:-dz});
      }
    }
    // A single fan meets the exact end vertices of every approach.
    // Cubic kerb returns leave long, nearly straight sides on T junctions.
    let junction=0,bend;
    const vertex=(x,z,edge=0)=>{
      const i=pos.length/3;
      pos.push(x,y,z);
      attr.push(edge,bend?.radius??0,1,(walk?-4:-8)-junction);
      if(bend)markers.push(x-bend.x,z-bend.z);
      else markers.push(999,999);
      return i;
    };
    // The highway and both shoulders start at this exact cross-section.
    const [gx,gz,dx,dz]=gateways[city.style];
    const r=portal.width+(walk?5.5:0);
    portal.left=vertex(gx+portal.cut*dx-dz*r,gz+portal.cut*dz+dx*r);
    portal.right=vertex(gx+portal.cut*dx+dz*r,gz+portal.cut*dz-dx*r);
    const copy=i=>i===portal.left||i===portal.right?i:vertex(pos[i*3],pos[i*3+2]);
    for(const {x,z,arms} of nodes.values()){
      if(arms.length<2)continue;
      junction=Math.min(...arms.map(a=>a.kind));
      // Two equal approaches on a single-lane bend share one centre
      // stripe. The circle tangent to both mouths lies on the bisector.
      bend=null;
      if(!walk&&arms.length===2){
        const [a,b]=arms,dot=a.dx*b.dx+a.dz*b.dz;
        if(a.width===b.width&&a.width>=6&&a.width<7&&a.cut===b.cut&&Math.abs(dot)<.8){
          const k=a.cut/(1+dot);
          bend={x:x+(a.dx+b.dx)*k,z:z+(a.dz+b.dz)*k,radius:k*Math.sqrt(1-dot*dot)};
        }
      }
      const centre=vertex(x,z);
      // Carry a narrow gutter around the returns only. The separate
      // centre leaves each mouth unpainted across its entire width.
      const rim=walk?centre:vertex(x,z,Math.min(...arms.map(a=>a.width))+4);
      // The end of each kerb return is also the next mouth's corner.
      for(const a of arms)a.corner=copy(a.right);
      for(let i=0;i<arms.length;i++){
        const a=arms[i],b=arms[(i+1)%arms.length];
        const start=copy(a.left),end=b.corner;
        indices.push(centre,a.corner,start);
        const ax=pos[start*3],az=pos[start*3+2],bx=pos[end*3],bz=pos[end*3+2];
        const outer=a.dx*b.dz-a.dz*b.dx<0;
        const d=Math.hypot(ax-bx,az-bz)*(outer?.62:.43);
        const u=outer?d:Math.min(d,a.cut*.8),v=outer?d:Math.min(d,b.cut*.8);
        let prev=start;
        for(let j=1;j<=8;j++){
          const t=j/8,q=1-t,f=t*t*(3-2*t),m=3*t*q*q*u,n=3*q*t*t*v;
          const cur=j===8?end:vertex(ax+(bx-ax)*f-m*a.dx-n*b.dx,az+(bz-az)*f-m*a.dz-n*b.dz);
          indices.push(rim,prev,cur);
          prev=cur;
        }
      }
    }
  }
  const approach=new Float32Array(pos.length/3*2);
  // The crossing coordinates are spare on garden polygons. Store the
  // end of the lawn and neighbouring paving coverage at each corner.
  for(const first of gardens)for(let i=first;i<first+4;i++){
    const col=Math.round((pos[3*i]+half)/step),row=Math.round((pos[3*i+2]+half)/step);
    approach[i*2]=attr[(first+2)*4+1];
    approach[i*2+1]=Math.min(1,yards[row*side+col]??0);
  }
  approach.set(markers,markerOffset);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('course',new T.Float32BufferAttribute(attr,4));
  g.setAttribute('approach',new T.BufferAttribute(approach,2));
  g.setIndex(indices);
  indexRoads(g,[{start:asphalt,end:indices.length}],city);
  return g;
}

export function createStreets(parent,city,uniforms,common,buildings){
  const {map,bounds,update}=skyline(city,buildings);
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,towerMap:{value:map},roofBounds:{value:bounds},cityStyle:{value:city.style}},
    side:T.DoubleSide,polygonOffset:true,polygonOffsetUnits:-2,
    vertexShader:`
      attribute vec4 course;
      attribute vec2 approach;
      varying vec2 localPoint;
      varying vec4 route;
      varying vec2 crossing;
      varying vec3 worldPoint;
      void main(){
        localPoint=position.xz;route=course;crossing=approach;
        worldPoint=(modelMatrix*vec4(position,1.)).xyz;
        // Apply projection after subtracting the eye. Precomposing
        // clip coordinates loses depth precision at the ends of the map.
        vec4 eye=vec4(mat3(viewMatrix)*(worldPoint-cameraPosition),1.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:common+craterShader+urbanFilm+`
      uniform sampler2D towerMap,roofBounds;
      uniform float cityStyle;
      varying vec2 localPoint;
      varying vec4 route;
      varying vec2 crossing;
      varying vec3 worldPoint;

      float stripe(float d,float radius,float pixel){
        return clamp(.5+(radius-abs(d))/pixel,0.,1.)*min(1.,2.*radius/pixel);
      }
      ${laneArrows}
      float streetShade(vec2 p){
        float shade=0.,travel=3.;
        float rise=max(.02,sun.y);
        vec4 heights=textureLod(roofBounds,p/4608.+.5,0.);
        float highest=510.*(rise>=.65?heights.a:rise>=.42?heights.b:rise>=.22?heights.g:heights.r);
        // The coarsest profiles trade penumbra detail for fewer samples.
        float stride=fidelityTier<.5?2.4:fidelityTier<1.5?1.55:1.;
        for(int i=0;i<16;i++){
          if(rise*travel>=highest)break;
          vec2 uv=(p+sun.xz*travel)/4608.+.5;
          if(any(greaterThan(abs(uv-.5),vec2(.5))))break;
          float h=textureLod(towerMap,uv,0.).r*510.;
          shade=max(shade,smoothstep(0.,5.+travel*.08,h-rise*travel));
          if(shade>.98)break;
          travel+=stride*(travel*.12+7.);
          if(travel>315.)break;
        }
        return shade;
      }
      // Only wet, resolved patches trace the skyline. Use the same live
      // building heights as street shadows, so ruins drop out of both.
      vec3 wetMirror(vec2 p,vec3 ray,float rough){
        vec3 sky=roadSky(ray);
        if(fidelityTier<2.5)return sky;
        float cover=0.,t=6.;
        for(int i=0;i<8;i++){
          vec2 uv=(p+ray.xz*t)/4608.+.5;
          if(any(greaterThan(abs(uv-.5),vec2(.5))))break;
          float h=textureLod(towerMap,uv,0.).r*510.;
          cover=max(cover,smoothstep(0.,4.+rough*t,h-t*ray.y));
          if(cover>.98||i==4&&fidelityTier<3.5)break;
          t=t*1.57+5.;
        }
        vec3 wall=(ambient+.16*sunlight)*vec3(.12,.143,.17);
        return mix(sky,wall,cover);
      }
      void main(){
        vec2 p=localPoint;
        vec2 fw=max(fwidth(p),vec2(.01));
        float pixel=max(fw.x,fw.y);
        vec4 grain=texture2D(earth,p/9.);
        vec2 grit=grain.rg;
        vec2 stain=texture2D(earth,p/47.).rg;
        float burn=craterSample(worldPoint.xz).y;
        float lip=.18+.13*(grit.r-.5)-burn;
        if(lip<0.)discard;
        float a=abs(route.x),s=route.y,halfRoad=route.z,id=route.w;
        float fine=1.-smoothstep(.5,2.,pixel);
        vec3 paint;
        float glow=0.,gutter=0.,rut=0.;
        vec2 pavement=abs(mod(p+1.5,3.)-1.5);
        float joint=stripe(min(pavement.x,pavement.y),.038,pixel);
        vec3 stone=vec3(.22,.223,.21)*(.61+.41*grit.g+.26*stain.x-.31*joint);
        vec3 tar=vec3(.060,.065,.072)*(.70+.34*grit.x+.27*stain.y);
        // The two short scales resolve aggregate, the broad one keeps
        // whole blocks distinct after tiny gardens have shrunk to pixels.
        vec2 district=texture2D(earth,mat2(.8,-.6,.6,.8)*worldPoint.xz/579.).rg;
        float dry=smoothstep(.33,.72,.66*district.y+.34*stain.x);
        vec3 meadow=cityStyle<.5?vec3(.043,.092,.029):
                    cityStyle<1.5?vec3(.037,.075,.039):vec3(.062,.131,.037);
        vec3 lawn=mix(meadow,vec3(.132,.134,.048),dry*.71)*(.36+.75*stain.y+.52*grit.x+.26*district.x);
        float kind=0.,turns=0.;
        if(halfRoad>0.){
          float code=floor(abs(id)+.5);
          turns=floor(code/512.);
          code=mod(code,512.);
          kind=mod(code,4.);
          id=sign(id)*floor(code*.25);
          // Worn stone shoulders, then a compacted gravel verge as the
          // last blocks give way to the farm roads. Keep junctions joined.
          if(kind>1.5){
            stone=mix(lawn,vec3(.143,.114,.075)*(.48+.81*grit.g),.33+.38*stain.y);
            tar=mix(tar,stone,.15+.34*district.x);
          }else if(kind>.5){
            stone*=.63+.23*district.g;
            tar*=.83+.36*district.x;
          }
        }
        float enamel=fine*(.63+.32*grit.g);
        if(halfRoad==0.||halfRoad<0.&&id>=4.){
          bool plot=halfRoad<0.;
          if(!plot&&a>14.+17.*stain.g+8.*grit.x+10.*district.r)discard;
          float court=smoothstep(.03,.79,(plot?crossing.y:s)+.41*(stain.y-.5));
          float planted=smoothstep(.07,.84,(plot?step(7.5,id):id)+.35*(stain.g-.5));
          vec3 hay=mix(vec3(.086,.139,.032),vec3(.206,.154,.061),dry);
          lawn=mix(lawn,hay*(.52+.67*stain.r+.35*grit.x),planted*.84);
          paint=mix(lawn,mix(tar,stone,.17+.49*district.x),court*.86);
          if(plot){
            // Let grass and crop rows run out naturally into the broad
            // ground cover, on the sides and at both ends of each yard.
            float margin=min(min(s,crossing.x-s),-halfRoad-a);
            float coverage=smoothstep(.24,2.56,margin+.87*(grit.y-.5)+1.1*(stain.x-.5));
            float tone=mod(id,4.)/3.;
            lawn=mix(lawn,mix(meadow*1.13,vec3(.145,.166,.068),tone),.47);
            float cut=1.+.074*(smoothstep(.15,.85,fract((s+stain.x*.11)/3.2))-.5)*fine;
            if(id>7.){
              // Cultivation runs with the long axis of each irregular
              // homestead. Access tracks and field margins stay unplanted.
              float bed=smoothstep(3.1,4.25,a)*smoothstep(.8,2.,s);
              float rows=smoothstep(.1,.46,abs(fract(.87*route.x+.11*stain.y)-.5));
              vec3 earthTone=mix(vec3(.087,.059,.031),vec3(.157,.12,.058),tone);
              vec3 crop=mix(lawn*1.14,earthTone,.22+.38*dry+rows*fine*.27);
              lawn=mix(lawn,crop,bed);
            }
            paint=mix(paint,lawn*cut*(.64+.41*stain.y+.32*grit.r),coverage);
          }
        }else if(halfRoad<0.){
          paint=mix(stone,tar,id==2.?.67:.45);
          if(id==3.){
            // Front paths vary by neighbourhood. Compacted wheel tracks
            // remain visible on longer unsealed approaches.
            float track=stripe(a-.86,.32,pixel);
            float edge=stripe(a+halfRoad+.16,.09,pixel);
            paint=mix(tar,stone,.42+.45*district.g)*(.99+.21*stain.y-.24*track-.18*edge);
          }else if(id==1.){
            // Granite borders and inset bands around the tower forecourts.
            float edge=max(a,abs(s-51.));
            float band=stripe(edge-45.,.75,pixel)+stripe(edge-48.,.22,pixel);
            paint=stone*mix(vec3(1.,.99,.95),vec3(.62,.69,.74),band);
          }else if(id==2.&&halfRoad< -15.){
            float bay=stripe(mod(s,2.65)-1.325,.11,pixel)*step(-halfRoad-5.2,a);
            paint+=vec3(.29,.255,.18)*bay*fine;
          }
        }else if(id<0.&&id> -2.5){
          paint=id< -1.5?tar:stone;
          if(s>0.)paint=mix(paint,vec3(.78,.48,.10),enamel*stripe(length(crossing)-s,.085,pixel));
          if(route.x>0.&&kind<1.5){
            gutter=stripe(route.x-.36,.28,pixel);
            paint*=1.-.32*fine*gutter;
            paint+=.095*fine*stripe(route.x-.085,.085,pixel);
          }
        }else{
          float kerb=a-halfRoad;
          float nearEnd=min(crossing.x,crossing.y);
          float openRoad=smoothstep(5.,5.6,nearEnd);
          // Sidewalk and carriageway share a batch and lamp stations.
          // Only the asphalt needs lane masks, markings and repair detail.
          paint=stone;
          if(id>=0.){
            float lanes=halfRoad>=10.?3.:halfRoad>=7.?2.:1.;
            float lane=(halfRoad-.6)/lanes;
            float wear=abs(mod(a,lane)-lane*.5);
            float dash=stripe(mod(s+5.,10.)-5.,1.65,pixel);
            float divider=stripe(a-lane,.09,pixel)*step(2.,lanes);
            divider+=stripe(a-2.*lane,.09,pixel)*step(3.,lanes);
            float trim=stripe(kerb+.61,.085,pixel)*step(7.,halfRoad);
            float centre=halfRoad>=10.?stripe(a-.17,.075,pixel):
              stripe(a,.085,pixel)*step(6.,halfRoad);
            // The stop bar faces incoming traffic only, on opposite
            // halves of the road at the two ends of the block.
            float incoming=crossing.x<crossing.y?route.x:-route.x;
            float stopBar=stripe(nearEnd-4.65,.23,pixel)*step(.16,incoming);
            float zebra=stripe(nearEnd-2.05,1.4,pixel)*stripe(mod(a,1.2)-.6,.3,pixel);
            float white=max(stopBar,zebra)*step(a,halfRoad-.55)*(1.-step(1.5,kind));
            white=max(white,max(trim,divider*dash)*openRoad);
            if(turns>0.&&incoming>0.&&kerb<-.6&&abs(nearEnd-15.)<3.5&&pixel<1.4){
              float exits=crossing.x<crossing.y?mod(turns,8.):floor(turns*.125);
              white=max(white,laneArrow(incoming,nearEnd-15.,lane,lanes,exits,pixel));
            }
            float track=stripe(wear-.88,.32,pixel);
            tar*=1.-.14*track-.21*stripe(kerb+.27,.2,pixel);
            // Stagger resurfacing by lane. Weathered lifts fade to warm grey,
            // with an irregular sealed joint where the next pour starts.
            if(fidelityTier>1.5&&kind<1.5&&pixel<4.){
              float strip=min(lanes-1.,floor(a/lane))+id*3.+step(0.,route.x)*.73;
              float run=s*.014+fract(strip*.382)+.013*(grit.y-.5)+.031*(stain.x-.5);
              float age=fract(strip*.7549+floor(run)*.618);
              float blend=(1.-smoothstep(.6,4.,pixel))*openRoad;
              float jointDist=min(abs(fract(run+.5)-.5)/.014,lane*.5-wear);
              float seal=stripe(jointDist,.044,pixel);
              tar*=1.+blend*((age-.5)*vec3(.32,.24,.15)-.49*seal);
              rut=blend*track*(.31+.69*age);
            }
            gutter=stripe(kerb+.45,.35,pixel)*openRoad;
            if(fidelityTier>1.5&&pixel<1.){
              // Rubber accumulates just before a stop. Worn paint reveals
              // the same asphalt as the unmarked part of that lane.
              float brake=step(.16,incoming)*smoothstep(3.,5.,nearEnd)*
                (1.-smoothstep(6.,23.+11.*stain.g,nearEnd));
              float tread=stripe(wear-.81,.21,pixel);
              float resolved=1.-smoothstep(.16,1.,pixel);
              enamel*=1.-resolved*clamp(.51*brake*tread+.81*smoothstep(.69,.97,grit.r),0.,.86);
              tar*=1.-resolved*(.39*brake*tread*(.52+.67*grit.y)+.18*gutter);
              if(fidelityTier>2.5){
                // Lengthwise utility repairs with a bitumen edge. Vary the
                // repair interval and length independently on either side.
                float slot=s+id*3.4+sign(route.x)*19.;
                float section=floor(slot/53.);
                float seed=fract((section+id*1.72)*.618034);
                float cut=max(abs(mod(slot,53.)-27.)-3.-12.*seed,
                  abs(kerb+1.7+seed)-.53)+.12*(grit.g-.5);
                float repair=(1.-smoothstep(-pixel,pixel,cut))*openRoad*resolved;
                tar*=1.-repair*(.13+.25*stain.r)-.41*stripe(cut,.066,pixel)*openRoad*resolved;
                // Cast iron covers occupy a subset of the repaired trenches.
                // Keep lifting slots and the diamond tread off the paint.
                if(seed>.42&&kind<1.5&&nearEnd>19.&&pixel<.46){
                  vec2 lid=vec2(kerb+1.7+seed,mod(slot,53.)-27.);
                  float radius=length(lid);
                  if(radius<.72){
                    vec2 mesh=abs(mod(vec2(lid.x+lid.y,lid.x-lid.y),.121)-.0605);
                    float ridges=stripe(min(mesh.x,mesh.y),.015,pixel);
                    float ring=stripe(radius-.32,.028,pixel);
                    float key=stripe(abs(lid.x)-.22,.045,pixel)*stripe(lid.y,.063,pixel);
                    vec3 iron=vec3(.063,.065,.066)*(.69+.58*ridges+.94*ring-.59*key);
                    tar=mix(tar,iron,stripe(radius,.39,pixel)*(1.-smoothstep(.08,.46,pixel)));
                  }
                }
              }
            }
            tar=mix(tar,vec3(.78,.48,.10),centre*enamel*openRoad);
            tar=mix(tar,vec3(.66,.65,.59),white*enamel);
            // Raised reflectors sit in the gaps in the dashed lines.
            // The amber pair follows the double yellow down the avenue.
            if(halfRoad>=7.&&pixel<.65){
              float bead=stripe(mod(s,10.)-5.,.105,pixel)*openRoad*(1.-smoothstep(.16,.65,pixel));
              float amber=stripe(a-.36,.074,pixel)*step(10.,halfRoad);
              float lens=max(amber,divider)*bead;
              tar=mix(tar,mix(vec3(.72,.72,.68),vec3(.84,.42,.055),amber),lens);
              glow+=.25*night*lens;
            }
            // Saw-cut induction loops sit behind the incoming stop line.
            if(pixel<.45&&incoming>0.&&lanes>=2.&&nearEnd<10.&&kerb<-.6){
              float loopEdge=max(wear-.31*lane,abs(nearEnd-7.6)-1.65);
              tar*=1.-.63*stripe(loopEdge,.042,pixel)*(1.-smoothstep(.18,.45,pixel));
            }
            paint=tar;
          }
          paint+=.10*stripe(kerb-.17,.18,pixel);
          // Warmer pools on side streets. Vary spacing, side, brightness
          // and unlit stretches instead of drawing a continuous row of dots.
          id=id<0.?-id-3.:id;
          float period=halfRoad>9.?39.:51.+mod(id*13.,16.);
          float phase=s+id*13.4+step(0.,route.x)*period*.43;
          vec2 gap=vec2(kerb-.75,mod(phase,period)-period*.5);
          // Road coordinates stay in metres round bends. Share the light
          // spacing with the pole sockets and the adjacent gutter inlets.
          if(pixel<1.&&abs(kerb)<2.&&kind<1.5){
            float detail=1.-smoothstep(.22,1.,pixel);
            if(route.w>=0.){
              float inlet=max(abs(kerb+.28)-.235,abs(gap.y)-.54);
              float slots=stripe(mod(gap.y+.09,.18)-.09,.05,pixel);
              vec3 iron=vec3(.09,.095,.10)*(1.-.92*slots*step(inlet,-.055));
              paint=mix(paint,iron,detail*openRoad*clamp(.5-inlet/pixel,0.,1.));
            }else{
              float apron=stripe(nearEnd-2.05,1.4,pixel);
              float seam=stripe(mod(s,.95)-.475,.022,pixel);
              paint*=1.-detail*stripe(kerb-.18,.18,pixel)*(.48*seam+.38*apron);
              // The dropped kerb and studded warning strip line up with
              // the zebra crossing on either side of the street.
              float studs=length(mod(vec2(kerb,nearEnd),.15)-.075);
              vec3 caution=vec3(.52,.28,.055)*(1.+.38*stripe(studs,.04,pixel));
              paint=mix(paint,caution,detail*apron*stripe(kerb-.73,.36,pixel));
              float flange=max(abs(gap.x),abs(gap.y));
              paint=mix(paint,vec3(.072,.083,.09),detail*openRoad*stripe(flange,.29,pixel));
              paint+=detail*openRoad*.13*stripe(length(gap)-.16,.044,pixel);
            }
          }
          if(kind>.5){
            // A narrow pavement beside the houses. Farther out the
            // kerb disappears beneath grass and gravel.
            float edge=kerb+.66*(stain.r-.5)+.27*(grit.r-.5);
            float verge=kind>1.5?smoothstep(-.63,1.78,edge):smoothstep(1.38,1.92,edge);
            paint=mix(paint,lawn,verge);
          }
          if(night>0.){
            float lamp=floor(phase/period);
            float bulb=fract(sin(lamp*31.72+id*5.62+cityStyle+sign(route.x))*820.16);
            float power=smoothstep(.08,.38,bulb)*(halfRoad>9.?.68:.84);
            if(kind>1.5)power*=.16*smoothstep(.52,.78,bulb);
            float radius2=dot(gap,gap);
            glow+=night*power*smoothstep(1.,5.,nearEnd)*(.23*exp(-.015*radius2)+
              .98*exp(-radius2/(2.+.3*pixel*pixel))/(1.+.11*pixel*pixel));
          }
        }
        // Spall the painted surface down to aggregate at the torn edge.
        // The same disturbance field extinguishes lights inside the scar.
        if(burn>0.){
          float charred=smoothstep(.025,.16,burn);
          paint=mix(paint,vec3(.19,.16,.13)*(.35+grit.g),
            fine*charred*(1.-smoothstep(.01,.085,lip)));
          paint*=1.-.79*smoothstep(.025,.22,burn);
          glow*=1.-smoothstep(.008,.085,burn);
        }

        float shade=streetShade(p);
        vec3 eye=normalize(cameraPosition-worldPoint);
        bool hard=halfRoad>0.||(halfRoad<0.&&route.w<4.);
        float water=hard?surfaceFilm(worldPoint):0.;
        float basin=water*smoothstep(.48,.77,.7*stain.g+.3*grit.x+.28*gutter+.17*rut);
        paint*=1.-.24*water-.12*basin;
        float shine=(.012+.056*water+.115*basin)*pow(max(0.,normalize(sun+eye).y),16.);
        vec3 lit=paint*ambient*(.88-.2*shade)
                +sunlight*(paint*(.06+.77*max(0.,sun.y))+shine)*(1.-shade);
        if(fidelityTier>1.5&&water>.005&&fine>0.&&burn<.13){
          vec2 slope=(grain.ba-.5)*(.135-.111*basin);
          vec3 ray=reflect(-eye,normalize(vec3(slope.x,1.,slope.y)));
          float grazing=pow(1.-max(.0,eye.y),4.);
          float weight=water*fine*(.019+.42*grazing)*(.23+.77*basin);
          weight*=1.-smoothstep(0.,.13,burn);
          if(weight>.003){
            vec3 mirror=wetMirror(p,ray,.18-.14*basin);
            lit=mix(lit,mirror,weight);
          }
          glow*=1.+.63*basin*grazing;
        }
        lit+=mix(vec3(1.,.52,.19),vec3(.88,.81,.69),step(10.,halfRoad))*glow;
        gl_FragColor=vec4(atmosphere(lit,worldPoint),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(pavement(city),material);
  mesh.name='Downtown streets';
  mesh.position.set(city.x,city.y,city.z);
  mesh.updateMatrix();mesh.matrixAutoUpdate=false;
  mesh.userData.update=update;
  parent.add(mesh);
  return mesh;
}
