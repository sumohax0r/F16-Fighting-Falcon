import {craterOffset} from './craters.js';

// A wheel can be on the airport bypass or in its underpass at the same
// coordinates. Index the rendered triangles once, keeping their live
// indices for bridge destruction and replay. No second road mesh or
// raycasts through buildings, and no allocations while rolling.
const cells=new Map();
const cell=x=>Math.floor(x/32);
export function clearRoads(){cells.clear()}

export function indexRoads(g,ranges,origin){
  const p=g.attributes.position.array,index=g.index.array;
  const {x=0,y=0,z=0}=origin??{};
  // Ground-level streets share a mesh with homes and street furniture.
  // Only their driving surfaces can yield to the suspension solver.
  if(!origin)g.roadFaces=new Uint8Array(index.length/3);
  let source;
  for(const {start,end,paved=true,span} of ranges){
    g.roadFaces?.fill(paved?1:2,start/3,end/3);
    if(!paved)continue;
    if(!source||source.span!==span)source={p,index,x,y,z,span};
    for(let k=start;k<end;k+=3){
      const a=3*index[k],b=3*index[k+1],c=3*index[k+2];
      const west=cell(x+Math.min(p[a],p[b],p[c])),east=cell(x+Math.max(p[a],p[b],p[c]));
      const north=cell(z+Math.min(p[a+2],p[b+2],p[c+2])),south=cell(z+Math.max(p[a+2],p[b+2],p[c+2]));
      for(let i=west;i<=east;i++)for(let j=north;j<=south;j++){
        const key=i*65536+j;
        let bucket=cells.get(key);
        if(!bucket)cells.set(key,bucket=[]);
        bucket.push(source,k);
      }
    }
  }
}

// Highest intact pavement under the tire. Allow for compressed struts and
// one step of descent, but never lift a passing aircraft onto a flyover.
export function roadContact(x,z,groundY,wheelY=groundY){
  const list=cells.get(cell(x)*65536+cell(z));
  if(!list)return null;
  let height=null;
  for(let i=0;i<list.length;i+=2){
    const s=list[i],k=list[i+1],{index,p}=s;
    if(s.span?.down||s.span?.destroyed)continue;
    const a=3*index[k],b=3*index[k+1],c=3*index[k+2];
    if(a===b)continue;
    const dx=x-s.x-p[a],dz=z-s.z-p[a+2];
    const ux=p[b]-p[a],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vz=p[c+2]-p[a+2];
    const det=ux*vz-vx*uz;
    if(Math.abs(det)<1e-8)continue;
    const u=(dx*vz-dz*vx)/det;
    if(u<-.000001||u>1.000001)continue;
    const v=(dz*ux-dx*uz)/det;
    if(v<-.000001||u+v>1.000001)continue;
    const y=s.y+p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]);
    if(y>wheelY+1||y<groundY-.08||height!==null&&y<=height)continue;
    if(!s.span){
      // An excavated road exposes the terrain. The raised bypass still
      // carries traffic when a crater opens in the street beneath it.
      const cut=craterOffset(x,z);
      if(Math.abs(cut)>.04&&y<groundY-cut+3)continue;
    }
    height=y;
  }
  return height;
}
