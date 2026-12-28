// Bake diffuse occlusion into four bits per vertex. The player never
// renders a shadow map for these props. Node 24, no canvas or GPU needed.
import {writeFileSync,readFileSync} from 'node:fs';
import {Scene,Vector3} from '../dist/three.module.js';
import {createSortieLayer} from '../dist/sortie-models.js';

function bake(g){
  const W=768,samples=48;
  g.computeBoundingSphere();
  const {center,radius}=g.boundingSphere;
  const p=g.attributes.position,n=g.attributes.normal,index=g.index?.array;
  const size=p.count,scale=(W/2-4)/radius;
  const depth=new Float32Array(W*W),u=new Float32Array(size),v=u.slice(),z=u.slice();
  const obscured=u.slice(),weight=u.slice();
  // Parallel orthographic projections, evenly spread around a sphere.
  for(let k=0;k<samples;k++){
    const y=(2*k+1)/samples-1,r=Math.sqrt(1-y*y),theta=k*2.39996322973;
    const c=Math.cos(theta),s=Math.sin(theta),dx=r*c,dz=r*s;
    depth.fill(-Infinity);
    for(let i=0;i<size;i++){
      const a=(p.getX(i)-center.x)*scale,b=(p.getY(i)-center.y)*scale,h=(p.getZ(i)-center.z)*scale;
      u[i]=W/2+h*c-a*s;
      v[i]=W/2+b*r-(a*c+h*s)*y;
      z[i]=a*dx+b*y+h*dz;
    }
    const count=index?.length??size;
    for(let j=0;j<count;j+=3){
      const a=index?index[j]:j,b=index?index[j+1]:j+1,d=index?index[j+2]:j+2;
      const x=u[a],y=v[a],bx=u[b]-x,by=v[b]-y,cx=u[d]-x,cy=v[d]-y;
      const det=bx*cy-cx*by;
      if(Math.abs(det)<.06)continue;
      const x0=Math.ceil(Math.min(x,u[b],u[d])),x1=Math.floor(Math.max(x,u[b],u[d]));
      const y0=Math.ceil(Math.min(y,v[b],v[d])),y1=Math.floor(Math.max(y,v[b],v[d]));
      const db=z[b]-z[a],dc=z[d]-z[a];
      for(let row=y0;row<=y1;row++)for(let col=x0;col<=x1;col++){
        const f=((col-x)*cy-(row-y)*cx)/det;
        if(f<0||f>1)continue;
        const t=((row-y)*bx-(col-x)*by)/det;
        if(t<0||t+f>1)continue;
        const id=row*W+col;
        depth[id]=Math.max(depth[id],z[a]+db*f+dc*t);
      }
    }
    for(let i=0;i<size;i++){
      const w=n.getX(i)*dx+n.getY(i)*y+n.getZ(i)*dz;
      if(w<.09)continue;
      weight[i]+=w;
      const dzSample=depth[Math.round(u[i])+W*Math.round(v[i])]-z[i];
      if(dzSample>.86/w)obscured[i]+=w;
    }
  }
  const bytes=Buffer.alloc(Math.ceil(size/2));
  for(let i=0;i<size;i++){
    const shade=weight[i]?obscured[i]/weight[i]:0;
    bytes[i>>1]|=Math.round(15*shade)<<((i&1)*4);
  }
  return bytes;
}

const scene=new Scene(),draw=createSortieLayer(scene);
const models={heli:'heli',fighter:'fighter',bomber:'bomber',boat:'boat',patrol:'boat',tug:'boat',ferry:'ferry',
  pier:'pier',beacon:'beacon',buoy:'beacon',station:'station',truck:'truck',launcher:'launcher'};
const parts=[],table={};
let offset=0;
for(const [key,kind] of Object.entries(models)){
  const actor={kind,hdg:0,pos:new Vector3(),label:key==='tug'?'Tug':key,hostile:key==='patrol'};
  draw({time:0},{storyFlight:{actors:[actor]}});
  const model=scene.children[0];
  let body;
  model.traverse(o=>{
    if(o.isMesh&&o.geometry.attributes.color&&(!body||o.geometry.attributes.position.count>body.attributes.position.count))body=o.geometry;
  });
  const bytes=bake(body);
  table[key]=[offset,body.attributes.position.count];
  offset+=bytes.length;parts.push(bytes);
  console.log(key,bytes.length,'bytes');
}
const data=Buffer.concat([Buffer.from(JSON.stringify(table)+'\n'),...parts]);
const url=new URL('../dist/mission-light.bin',import.meta.url);
if(process.argv.includes('--check')){
  if(!data.equals(readFileSync(url)))throw Error('Regenerate the mission shading using node tools/mission-light.mjs');
}else writeFileSync(url,data);
