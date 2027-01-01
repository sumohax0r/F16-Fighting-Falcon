// A 102.4 km coastal range. The elevation field is a metre-quantized, eroded
// height map on a 25 m grid. GPU and collision queries share the same samples.
import {flightResource,skyImage} from './assets.js';
import {sceneryRange} from './fidelity.js';
import * as T from './three.module.js';
import {coast,streetMap} from './coast.js';
import {gradeRoads} from './roads.js';
import {levee} from './levee.js';
import {gradeRoutes} from './regional-roads.js';
import {gradeAccess} from './roadside.js';
import {gradePort} from './port-site.js';
import {cityPlan,gradeCities,cities,districtRadius,districtWidth,districtCell} from './skyline-plan.js';
import {crosswind,crosswindEdge} from './field.js';
import {craterShader,craterUniforms,stampCrater,craterOffset,seekCraters,resetTerrain as resetCraters} from './craters.js';
import {wheelRuts} from './wheel-ruts.js';
import {spanShadow,spanGLSL} from './span-damage.js';
import {biomeGLSL,biomePixels,biomeSize} from './biomes.js';
import {weatherFieldGLSL} from './weather-field.js';
import {forestSurveyMap,forestSurveyGLSL} from './forest-survey.js';
import {createSceneryStream,sceneryGLSL} from './scenery-stream.js';
import {forestPaletteGLSL} from './forest-palette.js';
import {createRegionalMaterial,regionalGLSL} from './regional-material.js';

let sortie=0;
export function resetTerrain(){
  resetCraters();
  sortie++;
}

// The outer survey samples are uniformly deep water. Extend that seabed
// beyond the grid for both collision and the fine terrain mesh.
const N=4096, STEP=25, X0=1608, Z0=2448, seabed=-206;
let relief, loading, streamTexture, breakerTexture, rockDetail;

// Surveys read exclusively with textureLod(..., 0.) need only their base level.
function makeMap(data,n,repeat=true,mips=true){
  const t=new T.DataTexture(data,n,n);
  if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;
  t.minFilter=mips?T.LinearMipMapLinearFilter:T.LinearFilter;
  t.magFilter=T.LinearFilter;
  t.generateMipmaps=mips;
  t.needsUpdate=true;
  return t;
}

// A short distance transform keeps the incoming surf parallel to every
// headland and island even where the shelf itself is almost level.
function shoreline(heights){
  const n=N/2,d=new Uint8Array(n*n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const a=j*N*2+i*2;
    const count=(heights[a]>=0)+(heights[a+1]>=0)+(heights[a+N]>=0)+(heights[a+N+1]>=0);
    d[j*n+i]=count?(4-count)*4:255;
  }
  for(let i=n+1;i<d.length-n-1;i++)if(d[i]){
    d[i]=Math.min(d[i],d[i-1]+32,d[i-n]+32,d[i-n-1]+45,d[i-n+1]+45);
  }
  for(let i=d.length-n-2;i>n;i--)if(d[i]){
    d[i]=Math.min(d[i],d[i+1]+32,d[i+n]+32,d[i+n-1]+45,d[i+n+1]+45);
  }
  const map=makeMap(d,n,false);
  map.format=T.RedFormat;
  return map;
}

// Grade the apron in the survey before deriving normals or collision
// samples. Include the full 25 m triangle crossing each oblique edge.
function gradeCrosswind(heights){
  const {x,z,sin,cos,clearLength,clearWidth}=crosswind;
  const pad=STEP*(Math.abs(sin)+Math.abs(cos)),blend=150;
  const radius=Math.hypot(clearLength+pad+blend,clearWidth+pad+blend);
  for(let j=Math.floor((z-radius)/STEP);j<=(z+radius)/STEP;j++){
    for(let i=Math.floor((x-radius)/STEP);i<=(x+radius)/STEP;i++){
      const edge=crosswindEdge(i*STEP,j*STEP)-pad;
      if(edge>=blend)continue;
      const k=i+X0+(j+Z0)*N,t=Math.max(0,edge/blend);
      heights[k]=Math.round(35+(heights[k]-35)*t*t*(3-2*t));
    }
  }
}

async function loadRelief(){
  const response=await flightResource('fjord.bin');
  if(!response.ok)throw new Error('Unable to load the islands');
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
  // Each sample is predicted by its three neighbours. Zigzag residuals fit
  // in a byte almost everywhere except at the sharpest cliffs.
  const heights=new Int16Array(N*N);
  let i=0;
  for(let z=0;z<N;z++){
    let diff=0;
    for(let j=z*N;j<(z+1)*N;j++){
      let k=bytes[i++];
      if(k===255)k=bytes[i++]|(bytes[i++]<<8);
      diff+=(k>>>1)^-(k&1);
      heights[j]=diff+(z?heights[j-N]:0);
    }
  }
  const channels=(bytes.length-i)/1048576;
  if(![0,1,4].includes(channels)||heights[Z0*N+X0+80]!==35)throw new Error('Incomplete elevation map');
  // The four planar river fields compress well separately. Interleave
  // once, for one filtered texture lookup of coverage, flow, depth, level.
  const channel=new Uint8Array(4194304);
  for(let j=0;j<channels;j++){
    for(let k=j;k<channel.length;k+=4)channel[k]=bytes[i++];
  }
  streamTexture=makeMap(channel,1024,false,false);
  gradeRoads(heights,N,STEP,X0,Z0);
  gradeCities(heights,N,STEP,X0,Z0);
  gradeRoutes(heights,N,STEP,X0,Z0);
  gradeAccess(heights,N,STEP,X0,Z0);
  gradePort(heights,N,STEP,X0,Z0);
  gradeCrosswind(heights);
  breakerTexture=shoreline(heights);
  // RG carry elevation, BA are the slope. The low byte covers 16 metres,
  // avoiding visible terracing when hardware mips are sampled far away.
  const pixels=new Uint8Array(N*N*4);
  for(let j=0;j<N*N;j++){
    const y=heights[j]+224;
    const x=(heights[j-1]-heights[j+1])||0;
    const z=(heights[j-N]-heights[j+N])||0;
    pixels[4*j]=y>>4;
    pixels[4*j+1]=(y&15)<<4;
    pixels[4*j+2]=Math.min(255,Math.max(0,128+x));
    pixels[4*j+3]=Math.min(255,Math.max(0,128+z));
  }
  relief=pixels;
  return makeMap(pixels,N,false);
}

function heightAt(i){
  return (relief[i]<<4)+(relief[i+1]>>4)-224;
}

// The aircraft is always inside the 6.25 m mesh. Reproduce its vertices
// from the same three survey samples and rock grain as fineElevation().
// Suppress displacement on the runway, in towns and on gentle slopes.
function fineHeight(x,z){
  if(x<0||z<0||x>=4*(N-1)||z>=4*(N-1))return seabed;
  const i=x>>2,j=z>>2;
  const a=(x&3)*.25,b=(z&3)*.25,second=a+b>1;
  const ix=i*4,iz=j*N*4;
  const nextX=ix+4,nextZ=iz+N*4;
  const l=nextX+iz,r=ix+nextZ,s=second?nextX+nextZ:ix+iz;
  const u=second?1-b:a,v=second?1-a:b,w=1-u-v;
  const h=heightAt(l)*u+heightAt(r)*v+heightAt(s)*w;
  if(!rockDetail||h<24||(a===0&&b===0))return h;
  const px=relief[l+2]*u+relief[r+2]*v+relief[s+2]*w-128;
  const pz=relief[l+3]*u+relief[r+3]*v+relief[s+3]*w-128;
  const steep=Math.min(1,Math.max(0,(px*px+pz*pz-2500)/6700));
  const grain=rockDetail[((x*11&511)+(z*13&511)*512)*4+1];
  return h+(grain/255-.5)*11*steep*Math.min(1,(h-24)/18);
}
export function baseGround(x,z){
  if(!relief)return (Math.abs(x-2000)<725&&Math.abs(z)<2125)||crosswindEdge(x,z)<=0?35:-215;
  const u=(x/STEP+X0)*4,v=(z/STEP+Z0)*4;
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
  // Same diagonal as the innermost mesh. This also works on steep ledges.
  const l=fineHeight(i+1,j),r=fineHeight(i,j+1);
  return a+b<=1 ? l*a+r*b+fineHeight(i,j)*(1-a-b)
    :fineHeight(i+1,j+1)*(a+b-1)+l*(1-b)+r*(1-a);
}
export function ground(x,z){
  return baseGround(x,z)+craterOffset(x,z);
}
// Use the same filtered coverage and water level as the glacial channel.
// A high gravel bar can sit inside a wet cell without being submerged.
export function riverWater(x,z,h){
  const data=streamTexture?.image.data;
  x=(x-10200)/25;z=(z+18400)/25;
  if(!data||x<0||z<0||x>=1023||z>=1023)return false;
  const i=4*(Math.floor(x)+1024*Math.floor(z)),u=x%1,v=z%1;
  const sample=k=>(data[k]*(1-u)+data[k+4]*u)*(1-v)+(data[k+4096]*(1-u)+data[k+4100]*u)*v;
  return sample(i)>111&&h<sample(i+3)-30.8;
}
export function damageTerrain(p,radius=43,time=0,store='bomb',velocity){
  if(!relief||!p||riverWater(p.x,p.z,ground(p.x,p.z)))return false;
  return stampCrater(baseGround,p,radius,time,store,velocity);
}

function randomSequence(){
  let seed=756907;
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

// Tileable fields for the broad tint of the hills, granite striations,
// weathering and the much smaller normals of exposed stone.
function earthDetail(){
  const rand=randomSequence();
  const n=512,pix=new Uint8ClampedArray(n*n*4);
  const f=new Float32Array(n*n),r=new Float32Array(n*n);
  for(let s=4;s<=n;s*=2){
    const values=Float32Array.from({length:s*s},rand);
    const weight=Math.pow(4/s,.48);
    for(let z=0;z<n;z++){
      const y=z*s/n,ia=Math.floor(y)*s,ib=(ia+s)%(s*s);
      let t=y-Math.floor(y);t=t*t*(3-2*t);
      for(let x=0;x<n;x++){
        const u=x*s/n,a=Math.floor(u),b=(a+1)%s;
        let m=u-a;m=m*m*(3-2*m);
        const v=(values[ia+a]*(1-m)+values[ia+b]*m)*(1-t)+(values[ib+a]*(1-m)+values[ib+b]*m)*t;
        const k=z*n+x;
        f[k]+=(v-.5)*weight;
        r[k]+=(.17-Math.abs(v-.5))*Math.sqrt(weight);
      }
    }
  }
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const k=z*n+x;
    pix[4*k]=128+f[k]*166;
    pix[4*k+1]=125+r[k]*242;
    pix[4*k+2]=128+548*(f[z*n+((x-1)&511)]-f[z*n+((x+1)&511)]);
    pix[4*k+3]=128+548*(f[((z-1)&511)*n+x]-f[((z+1)&511)*n+x]);
  }
  rockDetail=new Uint8Array(pix.buffer);
  return makeMap(rockDetail,n);
}

// Pack a second, independent relief into the spare canopy channel. Each
// stone has a tilted face and a bevel that falls to zero where its two
// nearest centres are equidistant. Scatter the centres freely and wrap
// pixel addresses so joints continue across tile edges.
function stoneChips(pixels,nearest,rand){
  const next=new Float32Array(nearest.length);
  nearest.fill(18*18);
  next.fill(18*18);
  for(let i=0;i<4096;i++){
    const x=rand()*512,z=rand()*512,h=132+97*rand(),tilt=(rand()-.5)*16;
    for(let j=Math.ceil(z-18);j<=z+18;j++)for(let k=Math.ceil(x-18);k<=x+18;k++){
      const p=(j&511)*512+(k&511);
      const dx=k-x,dz=j-z,d=dx*dx+dz*dz;
      if(d<nearest[p]){
        next[p]=nearest[p];
        nearest[p]=d;
        pixels[p*4+3]=h+(dx-.7*dz)*tilt;
      }else if(d<next[p])next[p]=d;
    }
  }
  for(let p=0;p<next.length;p++){
    const edge=Math.min(1,(next[p]-nearest[p])/32);
    pixels[p*4+3]=12+edge*(2-edge)*pixels[p*4+3];
  }
}

// Fine canopy crowns break up the ground texture before the nearer
// stand silhouettes become visible. A height map gives each tree its own
// small-scale lighting as the weather and sun angle change.
function foliage(){
  const n=512,pixels=new Uint8ClampedArray(n*n*4),crown=new Float32Array(n*n);
  const rand=randomSequence();
  for(let i=0;i<9500;i++){
    const x=rand()*n,z=rand()*n,r=1.8+rand()*3.4,h=2+rand()*3;
    for(let j=Math.floor(z-r);j<=z+r;j++)for(let k=Math.floor(x-r);k<=x+r;k++){
      const p=((j&511)*n)+(k&511);
      const d=Math.sqrt((j-z)**2+(k-x)**2);
      crown[p]=Math.max(crown[p],h*(1.-d/r)+rand()*.7);
    }
  }
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const p=z*n+x;
    pixels[p*4]=128+45*(crown[z*n+((x-1)&511)]-crown[z*n+((x+1)&511)]);
    pixels[p*4+1]=128+45*(crown[((z-1)&511)*n+x]-crown[((z+1)&511)*n+x]);
    pixels[p*4+2]=crown[p]*54;
  }
  stoneChips(pixels,crown,rand);
  return makeMap(new Uint8Array(pixels.buffer),n);
}

// Inverse discrete Fourier transform, first across the rows and then the
// columns. Scale is immaterial here because we normalize the result below.
function spectrumToField(re,im,n){
  const cs=Float32Array.from({length:n},(_,i)=>Math.cos(i*2*Math.PI/n));
  const sn=Float32Array.from({length:n},(_,i)=>Math.sin(i*2*Math.PI/n));
  const swap=new Uint16Array(n);
  for(let i=1;i<n;i++)swap[i]=(swap[i>>1]>>1)|((i&1)*(n>>1));
  for(const step of [1,n])for(let j=0;j<n;j++){
    const start=step===1?j*n:j;
    for(let i=0;i<n;i++)if(i<swap[i]){
      const a=start+i*step,b=start+swap[i]*step;
      const r=re[a],s=im[a];
      re[a]=re[b];im[a]=im[b];re[b]=r;im[b]=s;
    }
    for(let len=2;len<=n;len*=2){
      const half=len/2;
      for(let k=0;k<n;k+=len)for(let i=0;i<half;i++){
        const a=start+(i+k)*step,b=a+half*step,w=i*n/len;
        const r=re[b]*cs[w]-im[b]*sn[w],s=re[b]*sn[w]+im[b]*cs[w];
        re[b]=re[a]-r;im[b]=im[a]-s;
        re[a]+=r;im[a]+=s;
      }
    }
  }
}

// Sample a wind-driven wave spectrum, with short chop and a reduction of
// energy perpendicular to the wind. Pack both slopes into one complex field.
function seaDetail(){
  const n=256,pix=new Uint8ClampedArray(n*n*4),rand=randomSequence();
  const a=new Float32Array(n*n),b=new Float32Array(n*n);
  const h=new Float32Array(n*n),d=new Float32Array(n*n);
  for(let y=-127;y<=127;y++)for(let x=0;x<128;x++){
    if(x===0&&y<=0)continue;
    const i=(y&255)*n+x,j=((-y)&255)*n+((-x)&255);
    const k2=x*x+y*y,w=Math.abs(.93*x+.36*y)/Math.sqrt(k2);
    const scale=Math.exp(-54/k2-k2*.000064)*(.26+.74*w*w)/k2;
    const amplitude=Math.sqrt(-2*Math.log(1-rand()))*scale;
    const angle=2*Math.PI*rand();
    const r=amplitude*Math.cos(angle),s=amplitude*Math.sin(angle);
    h[i]=h[j]=r;d[i]=s;d[j]=-s;
    a[i]=-s*x-r*y;b[i]=r*x-s*y;
    a[j]=-s*x+r*y;b[j]=-r*x-s*y;
  }
  spectrumToField(a,b,n);
  spectrumToField(h,d,n);
  // The fourth component stores a seamless cellular network for light
  // focused through shallow water and the broken edge of a breaker.
  const seed=Float32Array.from({length:512},rand);
  for(let i=0;i<n*n;i++){
    pix[4*i]=128+18*a[i];
    pix[4*i+1]=128+26*b[i];
    pix[4*i+2]=128+290*h[i];
    const u=(i&255)/16,v=(i>>8)/16;
    let first=4,second=4;
    for(let y=(v|0)-1;y<=(v|0)+1;y++)for(let x=(u|0)-1;x<=(u|0)+1;x++){
      const k=((y&15)*16+(x&15))*2;
      const dx=x+.08+.84*seed[k]-u,dy=y+.08+.84*seed[k+1]-v;
      const d2=dx*dx+dy*dy;
      second=Math.min(second,Math.max(d2,first));
      first=Math.min(first,d2);
    }
    pix[4*i+3]=255*Math.exp(-8*(Math.sqrt(second)-Math.sqrt(first)));
  }
  return makeMap(new Uint8Array(pix.buffer),n);
}

// All rings snap to the same elevation grid. Partition each annulus into
// angular sectors so we can spend more resolution on the visible terrain.
// The innermost cells stay in every view, including steep climbs and dives.
const sectorCount=32,turn=Math.PI*2;
function rings(outer,levels,inner){
  const g=new T.BufferGeometry(),sectors=Array.from({length:sectorCount+1},()=>[]);
  const ringEnds=[],minimumRadius=[],maximumRadius=[];
  const count=2*(inner*2+1)**2+levels*(outer*2+1)**2;
  const pos=new Float32Array(count*3);
  let cursor=0;
  for(let l=-2;l<levels;l++){
    const half=l<0?inner:outer,hole=l<1?inner*.5:outer*.5;
    const first=cursor/3,n=half*2+1;
    for(let z=-half;z<=half;z++)for(let x=-half;x<=half;x++){
      pos[cursor++]=x;pos[cursor++]=l;pos[cursor++]=z;
    }
    // A sector owns whole 2x2 patches, with a guard for grid snapping.
    // Keep two patches across in flight. Adjacent rows then reuse the
    // just transformed ridge vertices, including their skyline samples.
    for(let left=1-half;left<half;left+=4)
    for(let z=1-half;z<half;z+=2)for(let x=left;x<Math.min(half,left+4);x+=2){
      const radius=Math.max(Math.abs(x),Math.abs(z));
      if(l> -2&&radius<hole)continue;
      const id=radius<32?0:1+(Math.floor(Math.atan2(x,-z)*sectorCount/turn)+sectorCount)%sectorCount;
      sectors[id].push(first+(z+half-1)*n+x+half-1,n);
    }
    ringEnds.push(sectors.map(list=>list.length*12));
    minimumRadius.push(l===-2?0:(hole-3)*25*2**l);
    maximumRadius.push(Math.SQRT2*(half+3)*25*2**l);
  }
  const total=12*inner*inner+(6*levels+2)*outer*outer;
  // WebGL reserves 0xffff for primitive restart. Keep a wider index
  // when the last vertex could use that value.
  const IndexArray=count<=65535?Uint16Array:Uint32Array;
  const source=new IndexArray(total*3),starts=[];
  let k=0;
  for(const patches of sectors){
    for(let i=0;i<patches.length;i+=2){
      const a=patches[i],n=patches[i+1];
      for(let j=0;j<4;j++){
        const b=a+(j&1)+(j>>1)*n;
        source[k++]=b;source[k++]=b+n;source[k++]=b+1;
        source[k++]=b+1;source[k++]=b+n;source[k++]=b+n+1;
      }
    }
    starts.push(k);
  }
  g.setAttribute('position',new T.BufferAttribute(pos,3));
  g.sectors={source,starts,ringEnds,minimumRadius};
  // The compact tier is small enough to leave resident and unchanged.
  if(inner<32){
    g.setIndex(new T.BufferAttribute(source,1));
    g.selectView=()=>{};
    return g;
  }
  const index=new T.BufferAttribute(source.slice(),1).setUsage(T.DynamicDrawUsage);
  g.setIndex(index);
  // One draw, with the shared core followed by whole pages and a packed
  // tail. Pages contain 64 complete patches. Every selected page occupies
  // a distinct source interval, so its start / page is a collision-free
  // lookup key even when the first visible ring changes.
  const core=starts[0],page=64*24;
  const wanted=new Uint32Array(Math.ceil(source.length/page));
  const slots=new Uint32Array(wanted.length),tails=new Uint32Array(2*sectorCount);
  let resident=0;
  const rays=Array.from({length:4},()=>new T.Vector3()),angles=[0,0,0,0];
  let lastStart=0,lastCount=sectorCount,lastLevel=ringEnds.length-1,lastFirst=0;
  g.selectView=camera=>{
    if(!camera.isPerspectiveCamera)return;
    let down=0,up=0;
    for(let j=0;j<4;j++){
      const ray=rays[j];
      ray.set(j&1?1:-1,j&2?1:-1,0).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
      angles[j]=Math.atan2(ray.x,-ray.z);
      const horizontal=Math.sqrt(ray.x*ray.x+ray.z*ray.z);
      down=ray.y<0?Math.max(down,horizontal/-ray.y):Infinity;
      up=ray.y>0?Math.max(up,horizontal/ray.y):Infinity;
    }
    // Looking steeply down or up can expose every compass direction.
    // Intersect the corner rays with the limits of the height encoding
    // (-224 to 3871 m) to omit whole rings beyond the last visible cell.
    const reach=Math.min(down*Math.max(1,camera.position.y+240),up*Math.max(1,3890-camera.position.y));
    let level=ringEnds.length-1;
    while(level>0&&minimumRadius[level]>reach)level--;
    angles.sort((a,b)=>a-b);
    let gap=0,begin=0;
    for(let j=0;j<4;j++){
      const next=j<3?angles[j+1]:angles[0]+turn;
      if(next-angles[j]>gap){gap=next-angles[j];begin=next}
    }
    // If the projected corners surround the origin, the view includes
    // straight up or down. Otherwise all rays lie in the complementary
    // arc. Even at radius 32, a patch corner can move less than 8 degrees
    // under the combined camera snap, 2x2 footprint and coarsening morph.
    let start=0,count=sectorCount;
    if(gap>Math.PI){
      const a=(begin-.17)*sectorCount/turn,b=(begin+turn-gap+.17)*sectorCount/turn;
      start=(Math.floor(a)+sectorCount)%sectorCount;
      count=Math.ceil(b)-Math.floor(a);
    }
    // Above the highest summit, even the closest possible terrain point
    // can lie beyond several rings. Project the four rays on the bisector
    // of their horizontal arc. If all point forward, the smallest forward
    // distance per metre of descent bounds every ray inside the frustum.
    // Keep the complete inner span whenever the view includes the nadir.
    let first=0;
    if(camera.position.y>3890&&gap>Math.PI+.002){
      const heading=begin+(turn-gap)*.5;
      const x=Math.sin(heading),z=-Math.cos(heading);
      let ratio=Infinity;
      for(const ray of rays)if(ray.y<0)ratio=Math.min(ratio,(x*ray.x+z*ray.z)/-ray.y);
      const nearest=(camera.position.y-3890)*ratio*.998;
      while(first<level&&maximumRadius[first]<nearest)first++;
    }
    if(start===lastStart&&count===lastCount&&level===lastLevel&&first===lastFirst)return;
    lastStart=start;lastCount=count;lastLevel=level;lastFirst=first;
    let pages=0,tail=0;
    for(let i=0;i<count;i++){
      const sector=(i+start)%sectorCount;
      const skip=first?ringEnds[first-1][sector+1]:0;
      const end=starts[sector]+ringEnds[level][sector+1];
      let offset=starts[sector]+skip;
      for(;offset+page<=end;offset+=page){
        wanted[Math.floor(offset/page)]=offset;
        pages++;
      }
      if(offset<end){tails[tail++]=offset;tails[tail++]=end}
    }
    // Retain overlapping sectors in their current slots. Slots beyond
    // the new draw limit are evicted, as the tail can overwrite them.
    for(let i=0;i<pages;i++){
      const src=slots[i],key=Math.floor(src/page);
      if(i<resident&&wanted[key]===src)wanted[key]=0;
      else slots[i]=0;
    }
    resident=pages;
    const pending=index.updateRanges.length>0;
    let key=0;
    for(let i=0;i<pages;){
      if(slots[i]){i++;continue}
      // Fill a run of empty slots with one copy per contiguous source span.
      const begin=i;
      while(i<pages&&!slots[i]){
        while(!wanted[key])key++;
        const from=wanted[key],dest=core+i*page;
        let end=from;
        do{
          slots[i++]=end;wanted[key++]=0;end+=page;
        }while(i<pages&&!slots[i]&&wanted[key]===end);
        index.array.set(source.subarray(from,end),dest);
      }
      index.addUpdateRange(core+begin*page,(i-begin)*page);
    }
    let next=core+pages*page;
    for(let i=0;i<tail;i+=2){
      const from=tails[i],end=tails[i+1];
      index.array.set(source.subarray(from,end),next);
      next+=end-from;
    }
    if(tail)index.addUpdateRange(core+pages*page,next-core-pages*page);
    // A culled frame may have left edits unsent. In that case refresh
    // the whole active span, including retained pages from that frame.
    if(pending){
      index.clearUpdateRanges();
      if(next>core)index.addUpdateRange(core,next-core);
    }
    if(index.updateRanges.length)index.needsUpdate=true;
    g.setDrawRange(0,next);
  };
  return g;
}

const common=`
precision highp sampler3D;
uniform sampler2D relief,earth,wave,woods,street;
uniform sampler3D cloudMap;
// Low deck coordinates shared with the cloud and light-shaft passes.
vec3 cloudParcel(vec3 uv){
  uv.y+=.137-dot(uv.xz,vec2(.393,.208));
  return uv;
}
uniform vec3 sun,haze,ambient,sunlight,zenith;
uniform float fog,storm,clock,base,cloud,gold,quality,variable,night;
uniform float fidelityTier;
uniform bool terrainNormals,terrainRoughness,terrainWear,terrainShadows;
uniform bool terrainOcclusion,terrainIndirect,terrainReflections,terrainWaterReflections;
uniform bool terrainTrace,terrainMicro;
${weatherFieldGLSL}
${biomeGLSL}
float columnCover(vec2 uv){
  return cloudFront(cloudMap,uv,clock,variable,vec2(cloud,storm)).x;
}
vec2 atlas(vec2 xz){return xz/102400.+vec2(1608.5,2448.5)/4096.;}
float heightOf(vec2 rg){return dot(rg,vec2(4080.,15.9375))-224.;}
// No filtered texel, including the highest mip, exceeds 3871.9375 m.
const float fieldCeiling=3873.;
float field(vec2 p,float lod){return heightOf(textureLod(relief,atlas(p),lod).rg);}
vec2 slope(vec4 fieldData){return (fieldData.ba*255.-128.)*.02;}
vec2 roadUV(vec2 p){return (p+vec2(4100.,11800.))/vec2(10240.,20480.);}
const vec2 stripAxis=vec2(${crosswind.cos},${crosswind.sin});
const vec2 stripCentre=vec2(${crosswind.x}.,${crosswind.z}.);
vec2 stripDistance(vec2 q){
  return abs(vec2(dot(q,stripAxis),dot(q,vec2(stripAxis.y,-stripAxis.x))));
}
float airfield(vec2 p){
  vec2 d=abs(p-vec2(2000.,0.))-vec2(560.,1940.);
  vec2 edge=stripDistance(p-stripCentre)-vec2(${crosswind.clearLength}.,${crosswind.clearWidth}.);
  return 1.-smoothstep(0.,210.,min(max(d.x,d.y),max(edge.x,edge.y)));
}
float cover(vec3 p,float up,float patches,float lift){
  return smoothstep(.373,.712,up)*smoothstep(5.,29.,p.y)
    *(1.-smoothstep(620.,1140.,p.y+patches*335.-lift))*(1.-airfield(p.xz))
    *smoothstep(.061,.385,patches);
}
// Shared by nearby firs, distant crown clusters and the terrain beneath.
vec3 conifer(float tone){
  vec3 needles=mix(vec3(.010,.030,.021),vec3(.064,.093,.038),tone);
  return needles*(1.+(1.-storm)*(1.-.61*gold)*vec3(-.04,.19,-.09));
}
vec3 autumn(vec3 evergreen,float leaf){
  vec3 warm=mix(vec3(.105,.159,.028),vec3(.252,.142,.027),smoothstep(.50,1.,leaf));
  return mix(evergreen,warm,smoothstep(.08,.91,leaf));
}
vec3 atmosphere(vec3 light,vec3 p){
  vec3 delta=p-cameraPosition;
  float d=length(delta);
  float altitude=smoothstep(1200.,13500.,.55*cameraPosition.y+.45*p.y);
  float facing=max(0.,dot(delta/d,sun));
  float sunward=pow(facing,8.)*(1.-storm);
  float amount=1.-exp(-fog*max(0.,d-180.)*(1.-.56*altitude));
  float reach=smoothstep(15400.,57800.,d);
  float fringe=smoothstep(50000.,${sceneryRange.fadeEnd}.,d);
  amount=mix(amount,1.,fringe);
  // Near haze comes chiefly from skylight in the valleys, grading to a
  // brighter veil of forward-scattered sunlight along the distant horizon.
  vec3 valley=mix(vec3(.042,.082,.118),vec3(.055,.069,.103),gold);
  valley=mix(valley,vec3(.144,.193,.242),storm);
  valley=mix(valley,ambient*.32,night);
  valley+=sunlight*(.031+.08*gold)*sunward*sunward;
  vec3 mist=mix(valley,haze,min(1.,reach+.37*fringe+.21*sunward*smoothstep(2300.,28000.,d)));
  return mix(light,mist,amount);
}
`;

const shadows=`
// Long-range occlusion from the mountain skyline. A wider cone is sampled
// further uphill, so distant penumbrae are softer than local shadows.
float sunlightAt(vec3 p){
  if(!terrainShadows)return 1.;
  float rise=-1.;
  float dist=quality>1.5?24.:42.;
  float penumbra=quality>1.5?.033:quality>.5?.046:.069;
  for(int i=0;i<14;i++){
    float lod=quality>1.5?float(i)*.61-2.65:float(i)*.77-2.16;
    float sampleY=field(p.xz+sun.xz*dist,max(0.,lod));
    rise=max(rise,(sampleY-p.y-5.)/dist);
    // The skyline can only rise. Stop if the whole disc is hidden or
    // if even the lowest edge clears all remaining possible peaks.
    if(rise>=sun.y+penumbra)return 0.;
    dist*=quality>1.5?1.625:1.85;
    if(sun.y>penumbra&&(sun.y-penumbra)*dist>=fieldCeiling-p.y-5.)break;
    if((quality<.5&&i==6)||(quality<1.5&&i==9))break;
  }
  return 1.-smoothstep(sun.y-penumbra,sun.y+penumbra,rise);
}
float cloudShadow(vec3 p){
  if(!terrainShadows||p.y>=base+1900.)return 1.;
  vec3 fieldPos=p+sun*max(0.,base+460.-p.y)/max(.125,sun.y);
  vec3 uv=(fieldPos+vec3(clock*14.,0.,clock*4.))*vec3(.000063,.000066,.000063);
  vec4 n=textureLod(cloudMap,cloudParcel(uv),0.);
  float cover=textureLod(cloudMap,uv*vec3(.36,.12,.36)-.32,0.).g;
  float density=n.r*.71+n.g*.29+cover*.32-.968+.49*columnCover(uv.xz)+.16*(n.b-.51);
  return 1.-.79*smoothstep(-.05,.13,density)*(1.-smoothstep(base+550.,base+1900.,p.y));
}
`;

const localSurface=`
float fineElevation(vec2 p){
  vec2 grid=p/25.+vec2(1608.,2448.);
  if(any(lessThan(grid,vec2(0.)))||any(greaterThanEqual(grid,vec2(${N-1}.))))return ${seabed}.;
  ivec2 uv=ivec2(floor(grid));
  vec2 w=fract(grid);
  bool second=w.x+w.y>1.;
  if(second)w=1.-w.yx;
  vec4 a=texelFetch(relief,uv+ivec2(1,0),0);
  vec4 b=texelFetch(relief,uv+ivec2(0,1),0);
  vec4 c=texelFetch(relief,uv+ivec2(second?1:0),0);
  vec4 q=a*w.x+b*w.y+c*(1.-w.x-w.y);
  float h=heightOf(q.rg);
  vec2 v=q.ba*255.-128.;
  float steep=clamp((dot(v,v)-2500.)/6700.,0.,1.);
  float edge=clamp(4.*max(w.x,w.y),0.,1.);
  edge*=clamp((1.-max(w.x,w.y))*4.,0.,1.);
  if(steep==0.||edge==0.||h<=24.)return h;
  ivec2 vertex=ivec2(floor(grid*4.+.5));
  float grain=texelFetch(earth,(vertex*ivec2(11,13))&511,0).g-.5;
  return h+grain*11.*steep*clamp((h-24.)/18.,0.,1.)*edge;
}
`;
// Distances stay in survey space while the terrain grid changes resolution.
// Pack three independent street and parcel footprints into a single map.
function districtSurvey(){
  const size=districtWidth,bytes=new Uint8Array(4*size*size);
  for(const c of cities){
    const {distance}=cityPlan(c);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++)
      bytes[4*(i+j*size)+c.style]=Math.min(255,Math.round(distance(i*districtCell-districtRadius,j*districtCell-districtRadius)*.25));
  }
  const t=new T.DataTexture(bytes,size,size);
  t.magFilter=t.minFilter=T.LinearFilter;
  t.needsUpdate=true;
  return t;
}
const landVertex=common+shadows+localSurface+craterShader+`
uniform sampler2D districtSurvey;
uniform float halfSize;
varying vec3 world;
varying vec3 exposure;
varying float shoreY;
void main(){
  float level=position.y;
  float stride=25.*exp2(level);
  // The normal terrain has no translation. The imaging pod offsets its
  // small survey grid to the ground site, retaining the aircraft eye for
  // projection, haze and lighting.
  vec2 origin=cameraPosition.xz+modelMatrix[3].xz;
  vec2 point=(floor(origin/stride)+position.xz)*stride;
  vec2 rel=abs(point-origin)/stride;
  float extent=level<0.?(quality<.5?24.:(quality<1.5?64.:88.)):halfSize;
  float morph=smoothstep(extent*.648,extent-1.,max(rel.x,rel.y));
  vec2 coarser=point-mod(point,2.*stride);
  float band=level+morph;
  float y=0.;
  if(level<0.){
    y=fineElevation(point);
    if(morph>0.)y=mix(y,level< -1.?fineElevation(coarser):field(coarser,0.),morph);
  }
  point=mix(point,coarser,morph);
  // Resolve the crest before filtering across a saddle. At the outer edge
  // of a ring both levels query the same coordinate and identical mip.
  if(level>=0.)y=field(point,max(0.,band-1.87));
  // A distant triangle can straddle the hill and the east threshold.
  // Test its footprint on both pairs of axes so only vertices that
  // can reach the strip get lowered. The near survey stays untouched.
  vec2 offset=point-stripCentre;
  if(band>1.&&y>35.&&all(lessThan(abs(offset),vec2(2050.,1400.)))){
    const vec2 halfStrip=vec2(${crosswind.half}.,${crosswind.width/2}.);
    vec2 bounds=vec2(dot(halfStrip,stripAxis),dot(halfStrip,stripAxis.yx));
    float reach=min(800.,stride*(1.+morph));
    vec2 worldGap=abs(offset)-bounds-reach;
    vec2 localGap=stripDistance(offset)-halfStrip-reach*(stripAxis.x+stripAxis.y);
    vec2 gap=max(worldGap,localGap);
    float overlap=1.-smoothstep(0.,48.,max(gap.x,gap.y));
    y=mix(y,35.,overlap*smoothstep(1.,2.,band));
  }
  // A coarse triangle can have a street through its middle and all its
  // corners on the hillside. Clamp its supporting vertices to the paved
  // grade, accounting for the extra reach while the grid morphs. Do not
  // modify the collision survey or fill in bomb craters.
  float reach=25.*exp2(band);
  ${cities.map(({x,z,y,style})=>`{
    vec2 q=point-vec2(${x}.,${z}.);
    if(max(abs(q.x),abs(q.y))<${districtRadius}.+1.65*reach){
      float gap=textureLod(districtSurvey,q/${districtWidth*districtCell}.+.5,0.)[${style}]*1020.;
      gap+=length(max(abs(q)-${districtRadius}.,vec2(0.)));
      float inside=1.-smoothstep(55.,112.,gap-min(880.,1.55*reach));
      y=mix(y,min(y,${y}.-.035),inside);
    }
  }`).join('\n  ')}
  // Both edges of a morphing ring share the same point and band. Fade
  // sub-grid displacements before one vertex can pull down a whole hill.
  if(band<1.5)y+=craterHeight(point)*(1.-smoothstep(-1.,1.5,band));
  shoreY=y;
  // At high altitude, retain the sub-grid coastal outline even where a
  // distant triangle spans a headland and the ocean on either side.
  world=vec3(point.x,mix(y,max(0.,y),smoothstep(2100.,5900.,cameraPosition.y)),point.y);
  // A spur inside a deep valley still catches skylight on its crest.
  // Limit each contribution separately so the broad valley cannot bury it.
  float ao=1.;
  if(terrainOcclusion){
    float spur=clamp((y-field(point,4.1))*.00265,-.35,.18);
    float valley=clamp((y-field(point,5.4))*.00053,-.21,.13);
    ao=clamp(.91+spur+valley,.41,1.);
    if(level<2.)ao*=1.-.23*smoothstep(3.,43.,field(point,1.79)-y)*(1.-smoothstep(.6,2.,band));
  }
  exposure=vec3(ao,sunlightAt(world),cloudShadow(world));
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(world-cameraPosition),1.);
}
`;

import {reflectedViewGLSL} from './water-probe.js';
const riverLight=reflectedViewGLSL+forestSurveyGLSL+forestPaletteGLSL+spanGLSL+`
// Suspended sediment and vegetation follow the Sable floodplain to
// the two tidal outlets. Fade the material away before the open ocean.
float floodplain(vec2 xz){
  vec2 delta=(xz-vec2(-27800.,-28100.))/vec2(7450.,11100.);
  vec2 mouth=(xz-vec2(-25700.,-33700.))/vec2(3880.,6840.);
  return 1.-smoothstep(.59,1.12,min(dot(delta,delta),dot(mouth,mouth)));
}
uniform sampler2D runoff;
uniform vec4 bridgeDeck,bridgeSpan;
// Trace from the wave so slopes outside the camera's field of view
// can reflect onto the side of the channel below the aircraft.
// Each farther step uses a wider footprint on the elevation pyramid.
vec4 reflectedBank(vec3 origin,vec3 ray,float cloudLight){
  float t=32.,previous=0.,gap=-4.,hit=0.,peak=-1.;
  float rise=max(.008,ray.y);
  for(int i=0;i<12;i++){
    vec2 point=origin.xz+ray.xz*t;
    float mip=max(0.,float(i)*.32-1.24);
    float altitude=field(point,mip);
    float delta=altitude-origin.y-3.-rise*t;
    float slopeGap=delta/t;
    if(slopeGap>peak){
      peak=slopeGap;
      hit=mix(previous,t,clamp(-gap/max(.01,delta-gap),.0,1.));
      // Refine the first crossing on steep faces. A single linear
      // estimate can land in the woods below a near-vertical rock wall.
      if(quality>1.5&&gap<0.&&delta>.0){
        float mid=field(origin.xz+ray.xz*hit,mip)-origin.y-3.-rise*hit;
        if(mid>0.)hit=mix(previous,hit,-gap/(mid-gap));
        else hit=mix(hit,t,-mid/(delta-mid));
      }
    }
    if(slopeGap>.036||(quality<1.5&&i==9))break;
    previous=t;gap=delta;t*=quality>1.5?1.665:1.75;
    if(rise>.034&&(rise-.034)*t>=fieldCeiling-origin.y-3.)break;
  }
  if(peak<-.034)return vec4(0.);
  float lod=max(0.,log2(max(1.,hit/371.))*.69);
  vec2 xz=origin.xz+ray.xz*hit;
  vec4 sampleData=textureLod(relief,atlas(xz),lod);
  float y=heightOf(sampleData.rg);
  vec2 s=slope(sampleData);
  vec3 n=normalize(vec3(s.x,1.,s.y));
  vec2 climate=textureLod(earth,xz/24318.,lod).rg-.5;
  vec2 patches=textureLod(earth,(xz+410.*climate)/3540.,lod+1.).rg;
  vec3 crowns=textureLod(woods,(xz+36.*climate)/636.,lod+1.2).rgb;
  vec4 zone=biomeAt(xz);
  float trees=cover(vec3(xz.x,y,xz.y),n.y+.26*(crowns.r-.5),patches.x,treelineLift(zone));
  vec4 stand=surveyedForest(xz,25.*exp2(lod));
  stand=valleyShelter(stand,y,dot(s,s),xz);
  trees*=surveyedCover(1.,stand);
  float snow=smoothstep(1250.,1640.,y-treelineLift(zone)+710.*(n.y-.85)+274.*(patches.x-.5));
  vec3 cliff=mix(vec3(.104,.112,.117),vec3(.34,.31,.259),patches.y);
  vec3 spruce=mix(vec3(.012,.035,.016),vec3(.081,.157,.042),crowns.b);
  if(origin.y>3.)spruce=autumn(spruce,smoothstep(.45,.70,.5*patches.y+.32*crowns.b+.18*crowns.g));
  else spruce=autumn(spruce,.86*groveSeason(y,n.y,zone,patches.y,crowns.b,crowns.g,stand.b,stand.a));
  cliff=mix(cliff,vec3(.43,.197,.081),zone.g);
  spruce=mix(spruce,vec3(.035,.164,.056),zone.r);
  spruce=surveyedTint(spruce,stand);
  snow=clamp(snow+zone.b*smoothstep(.43,.84,n.y),0.,1.)*(1.-zone.g)*(1.-zone.r);
  vec3 tint=mix(mix(cliff,spruce,trees*(1.-zone.g)),vec3(.74,.8,.87),snow);
  float nearShade=field(xz+sun.xz*215.,1.)-y-sun.y*215.;
  float farShade=field(xz+sun.xz*861.,2.7)-y-sun.y*861.;
  float direct=cloudLight*max(0.,dot(sun,n));
  if(terrainShadows)direct*=1.-smoothstep(-17.,25.,max(nearShade,.26*farShade));
  vec3 color=tint*(ambient*(.36+.39*n.y)+sunlight*direct);
  color=mix(color,haze,.085*smoothstep(450.,6700.,hit));
  return vec4(color,smoothstep(-.034,.033,peak));
}
// The same spectral extinction profile as the low-altitude daytime sky.
// A grazing ray must retain the bright horizon. At a steeper angle the
// red and green channels fall off much sooner than blue.
vec3 reflectedSky(float height){
  float path=max(0.,height)*.92;
  vec3 blue=vec3(.001,.016,.088)+vec3(.665,.828,1.17)*exp(-vec3(15.6,8.08,5.23)*path);
  vec3 sky=mix(zenith,haze,exp(-path*5.3));
  return mix(sky,blue,(1.-night)*(1.-storm)*(1.-.86*gold));
}
vec4 glacialWater(vec3 p,vec3 view,vec3 mid,vec3 exposure,float range,vec4 river,
                  vec2 grain,vec2 grit,float patches){
  float lodW=clamp(log2(max(1.,range/780.)),0.,4.);
  float theta=(river.g*255.-34.)*.025;
  vec2 current=vec2(sin(theta),-cos(theta));
  float distant=smoothstep(955.,2600.,range);
  // Long deposits of shingle taper into the shallows. Anchor them to the
  // bed, letting small side streams cut through the bars at low points.
  // Only the last few metres are wet by a passing wave.
  vec2 bars=textureLod(earth,mat2(.83,-.56,.56,.83)*(p.xz+37.*(grain-.5))/vec2(194.,577.),lodW).rg;
  float bar=smoothstep(.47,.76,.71*bars.r+.29*grain.g+.17*(bars.g-.5));
  float margin=river.b+.21*(river.r-.66)-.255*bar+.17*(bars.g-.5)+.10*(grit.r-.5);
  float shoal=clamp(1.-river.b+.23*(grain.r-.5)+.22*bar+.12*(patches-.5),0.,1.);
  // Survey the fall along the current, independently of the bank normal.
  // This follows the physical rock steps even underneath a small ripple.
  vec2 st=(p.xz-vec2(10187.5,-18412.5))/25600.;
  vec2 span=current*(21./25600.);
  float upstream=textureLod(runoff,st-span,0.).a;
  float downstream=textureLod(runoff,st+span,0.).a;
  float grade=clamp((upstream-downstream)*(255./42.),0.,.29);
  float rapid=smoothstep(.042,.174,grade);
  // Water accelerates over each lip. Bubbles persist on the downstream
  // side even after the slope levels out. Offset the two advection phases
  // along the river so neighboring runs never pulse in unison.
  float tail=smoothstep(.028,.16,(upstream-river.a)*(255./21.));
  float phase=fract(clock*.168+.73*patches+.13*grain.r);
  float phaseB=fract(phase+.5);
  float mixFlow=abs(2.*phase-1.);
  vec2 curl=19.*(grain-.5)+6.*(grit-.5);
  vec2 flow=current*(25.+10.*rapid-shoal*11.)+curl*.36;
  vec2 a=p.xz+curl*.38-phase*flow,b=p.xz+curl*.38-phaseB*flow;
  vec4 swell=mix(textureLod(wave,a/273.,lodW),textureLod(wave,b/273.,lodW),mixFlow);
  vec4 chop=mix(textureLod(wave,a/66.,lodW+.4),textureLod(wave,b/66.,lodW+.4),mixFlow);
  float lap=.085*(swell.b-.5)+.052*(chop.b-.5);
  float bank=river.r+.37*(bars.r+grit.g-1.)+.27*(grain.r-.5)+lap;
  float bankH=p.y-max(.0,river.a*255.-32.);
  // Test the unmipped datum so reflections cannot climb the dry walls.
  float bankCut=smoothstep(.38,1.64,bankH+.64*(grit.r-.5)-.48*river.r-2.*lap);
  float edge=smoothstep(.14,.49,bank)*(1.-bankCut)*smoothstep(.045,.21,river.r);
  // Keep the surveyed main current connected through shallow pinches.
  edge*=max(smoothstep(.83,.98,river.r),smoothstep(-.044-.06*distant,.046+.07*distant,margin+lap));
  if(edge<=0.)return vec4(0.);
  // Resolve eddies between the longer crests only on visible water.
  vec4 eddy=vec4(.5,.5,.5,.25);
  if(quality>.5&&range<850.){
    vec2 twist=.86*(chop.rb-.5)+1.64*(swell.gb-.5);
    float lod=clamp(log2(max(1.,range/126.)),0.,3.);
    vec4 filaments=mix(textureLod(wave,(a.yx+twist)/23.,lod),textureLod(wave,(b.yx+twist)/23.,lod),mixFlow);
    eddy=mix(eddy,filaments,1.-smoothstep(480.,850.,range));
  }
  // The quiet tail of a pool mirrors the walls. The surface breaks up
  // over a shallow shelf and again as it accelerates down the next step.
  float pool=(1.-smoothstep(.016,.078,grade))*(1.-smoothstep(.19,.87,shoal));
  pool*=1.-.64*storm;
  vec2 ripple=(swell.rg-.5)*.39+(chop.rg-.5)*.29+(eddy.gr-.5)*.18;
  float breaking=smoothstep(.46,.76,.55*grain.r+.36*patches+.28*shoal+.11*chop.a);
  float crestLine=smoothstep(.47,.81,swell.b+.21*(chop.a-.5)+.24*(grit.r-.5));
  float catspaw=smoothstep(.42,.76,.57*swell.b+.43*grain.g+.13*(chop.b-.5));
  ripple*=(1.-.64*distant)*(1.+.81*rapid-(.72-.23*catspaw)*pool);
  breaking*=1.-.91*pool;
  vec2 bankFall=current*(grade+.125*rapid*(crestLine-.38));
  vec3 surface=normalize(vec3(ripple.x+bankFall.x,1.,ripple.y+bankFall.y));
  // The broad ripple steers the reflected view. The shorter chop
  // scatters the direct sun over a much wider cone of normals.
  vec2 undulation=ripple*(.23+.26*breaking+.22*storm)+bankFall;
  vec3 facet=normalize(vec3(undulation.x,1.,undulation.y));
  vec3 reflected=reflect(-view,facet);
  // The compact tier and distant water use one slope sample. Keep the
  // same sky and bank lighting as the full trace through the transition.
  float mu=clamp(dot(view,facet),0.,1.);
  float weight=(1.-smoothstep(1660.,2700.,range))*(1.-smoothstep(.49,.78,mu));
  vec3 sky=reflectedSky(reflected.y)*.79;
  vec3 mirror=sky;
  if(terrainReflections&&(!terrainTrace||weight<1.)){
    vec4 opposite=textureLod(relief,atlas(p.xz+reflected.xz*285.),.7);
    float crest=(heightOf(opposite.rg)-p.y)/285.;
    vec2 incline=slope(opposite);
    vec3 normalBank=normalize(vec3(incline.x,1.,incline.y));
    float sunBank=max(0.,dot(normalBank,sun))*exposure.z;
    vec3 stone=mix(vec3(.18,.16,.13),vec3(.04,.089,.03),smoothstep(.42,.89,normalBank.y));
    mirror=mix(stone*(.66*ambient+sunlight*sunBank),sky,smoothstep(crest-.13,crest+.14,reflected.y));
  }
  float fresnel=.048+(.59-.15*distant)*pow(1.-mu,3.);
  if(terrainTrace&&weight>0.){
    vec4 bankImage=reflectedBank(p,reflected,exposure.z);
    float sunGlow=pow(max(0.,dot(reflected,sun)),18.);
    if(bankImage.a<1.&&reflected.y>.023){
      vec3 center=p+reflected*(base+460.-p.y)/max(.105,reflected.y);
      vec3 uv=(center+vec3(clock*14.,0.,clock*4.))*vec3(.000063,.000066,.000063);
      vec4 shape=textureLod(cloudMap,cloudParcel(uv),0.);
      float broad=textureLod(cloudMap,uv*vec3(.36,.12,.36)-.32,0.).g;
      float density=dot(shape.rgb,vec3(.71,.29,.16))+.32*broad+.49*columnCover(uv.xz)-1.05;
      float over=smoothstep(-.022,.139,density)*smoothstep(.023,.219,reflected.y);
      vec3 veil=ambient*.49+sunlight*(.32+.25*sunGlow);
      sky=mix(sky,veil,over*(.56+.13*sunGlow));
    }
    sky+=sunlight*sunGlow*(.17+.38*gold);
    mirror=mix(mirror,mix(sky,bankImage.rgb,bankImage.a),weight);
    fresnel=mix(fresnel,.105+.843*pow(1.-mu,2.75),weight);
    // Water under the reflected bank receives less diffuse skylight
    // from that side. Let its darker face read through the blue body.
    fresnel+=(.32+.28*pool)*weight*bankImage.a*(1.-fresnel);
  }
  if(terrainWaterReflections&&weight>.01){
    // Carry the real bridge, the trees and their changing light into
    // smooth pools. Riffles keep the broad terrain reflection instead.
    float calm=(.32+.59*pool)*(1.-.65*breaking)*(1.-.66*rapid);
    vec4 detail=reflectedView(p,reflected,weight*calm);
    mirror=mix(mirror,detail.rgb,detail.a);
    fresnel+=detail.a*.19*(1.-fresnel);
  }
  // Glacial flour hangs in the turbulent shallows. Darker streaks and
  // cool reflected light mark the deeper channel beneath each bend.
  vec3 tint=mix(vec3(.018,.148,.166),vec3(.051,.269,.274),shoal);
  tint+=mix(vec3(-.007,.028,.048),vec3(-.015,.069,.046),shoal)*(1.-storm)*(1.-.56*gold);
  float shelf=1.-smoothstep(.015,.31,margin+.42*ripple.x+.18*(grit.g-.5));
  vec3 gravel=mix(vec3(.033,.067,.068),vec3(.216,.225,.168),smoothstep(.18,.81,grit.r+.49*(bars.g-.5)));
  tint=mix(tint,gravel,shelf*(.84-.43*rapid));
  tint*=mix(vec3(1.),vec3(.58,.66,.47),pool);
  tint*=.97+.34*(grain.r-.5)+.34*(swell.b-.5)+.27*breaking;
  float sunlit=exposure.y*exposure.z;
  if(terrainShadows&&bridgeSpan.z>0.){
    vec2 hit=p.xz-bridgeDeck.xy+sun.xz*((bridgeSpan.z-p.y)/max(.10,sun.y));
    float along=abs(dot(hit,bridgeDeck.zw));
    float across=dot(hit,vec2(-bridgeDeck.w,bridgeDeck.z));
    float deck=(1.-smoothstep(5.,8.,along))*
      (1.-smoothstep(-1.,3.,max(bridgeSpan.x-across,across-bridgeSpan.y)));
    deck*=bridgeShade(1,(across-bridgeSpan.x)/(bridgeSpan.y-bridgeSpan.x));
    sunlit*=1.-.94*deck;
  }
  float light=sunlit*max(.0,dot(surface,sun));
  vec3 waterLight=ambient*(.81+.63*exposure.x)+.63*sunlight*light;
  tint*=1.+light*(1.-distant)*(.46*shoal*chop.a+.26*pool*catspaw*(chop.r-.5));
  vec3 water=mix(tint*waterLight,mirror,fresnel*(1.-.24*breaking-.26*shelf));
  // A submerged plume extends past the drop. Narrow white filaments
  // ride its leading crests and curl around exposed gravel on the sides.
  float bubbles=.44*chop.a+.37*eddy.a+.19*swell.a;
  float boil=max(rapid,tail*.83);
  float lip=1.-smoothstep(.012,.115,abs(margin+lap-.068));
  float froth=.56*swell.b+.34*chop.b+.23*swell.r+.24*bubbles+.19*breaking+.052*shoal;
  froth+=.16*tail+.26*rapid*crestLine+.17*lip+.19*(eddy.b-.5)-.27*pool;
  float plume=smoothstep(.62,1.09,froth)*(.12+.34*boil+.09*lip);
  water=mix(water,vec3(.24,.54,.56)*waterLight,plume);
  float foam=smoothstep(.89,1.18,froth+.11*(grit.r-.5));
  foam*=.41+.57*max(breaking,boil);
  vec3 white=vec3(.78,.93,.98)*(waterLight+.13)*(.71+.63*bubbles+.24*eddy.b);
  water=mix(water,white,foam*(1.-.56*distant));
  // A pixel can cover several crests when looking down the channel.
  // Spread that energy over a broader lobe instead of flashing on or off.
  float resolved=1.-.66*smoothstep(160.,1410.,range/max(.22,mu));
  water+=sunlight*pow(max(0.,dot(surface,mid)),265.*resolved)*light*1.26*resolved*(1.-foam);
  return vec4(water,edge);
}
`;

// Colour is filtered before compositing, but depth uses the nearest sample.
// Match the clear sky's premultiplied RGBA beyond the fade so bright haze
// cannot leak into sky pixels at the clip plane. Keep writing depth for
// cloud occlusion, and leave real mountain silhouettes available to AA.
const clearBeyondHorizon=distance=>`if(${distance}>=${sceneryRange.clear}.){gl_FragColor=vec4(0.);return;}`;

const landFragment=common+riverLight+craterShader+sceneryGLSL+regionalGLSL+`
uniform sampler2D graniteMap;
// Project centimetre-scale grain onto each visible face, including the
// steep sides of outcrops. BA encode the signed gradient. The same texel's
// grain and fracture channels vary the roughness of the mineral surface.
// Explicit world derivatives keep each projection filtered at a grazing angle.
vec4 landGrain(vec3 p,vec3 n,vec3 dx,vec3 dy,float stone,float snow){
  vec3 w=n*n;
  w=max(w*w-.018,vec3(0.));
  w/=dot(w,vec3(1.));
  vec3 tilt=vec3(0.);
  float pores=0.;
  if(w.y>0.){
    vec4 a=textureGrad(earth,p.xz/8.13,dx.xz/8.13,dy.xz/8.13)-128./255.;
    tilt.xz+=a.ba*w.y;
    pores+=dot(a.rg,vec2(.64,.36))*w.y;
  }
  if(w.x>0.){
    vec2 scale=vec2(17.8,8.43);
    vec4 a=textureGrad(earth,p.zy/scale,dx.zy/scale,dy.zy/scale)-128./255.;
    tilt.zy+=a.ba*w.x;
    pores+=dot(a.rg,vec2(.64,.36))*w.x;
  }
  if(w.z>0.){
    vec2 scale=vec2(15.3,7.72);
    vec4 a=textureGrad(earth,p.xy/scale,dx.xy/scale,dy.xy/scale)-128./255.;
    tilt.xy+=a.ba*w.z;
    pores+=dot(a.rg,vec2(.64,.36))*w.z;
  }
  tilt-=n*dot(tilt,n);
  return vec4(tilt*(.36+.38*stone)*(1.-.72*snow),pores);
}
// Filter the specular lobe by unresolved normal variance. Smooth films
// retain a tight highlight nearby instead of flickering as they recede.
float landSpecular(vec3 n,vec3 view,vec3 mid,float rough){
  vec3 u=dFdx(n),v=dFdy(n);
  float alpha=rough*rough;
  float a2=min(1.,alpha*alpha+min(.28,.34*(dot(u,u)+dot(v,v))));
  float nh=clamp(dot(n,mid),0.,1.);
  float den=1.+nh*nh*(a2-1.);
  float nv=max(.0,dot(n,view)),nl=max(.0,dot(n,sun));
  float k=.125*(rough+1.)*(rough+1.);
  float visibility=.25/(mix(nv,1.,k)*mix(nl,1.,k));
  float fresnel=.04+.96*pow(1.-clamp(dot(mid,view),0.,1.),5.);
  return min(1.35,.31831*a2*visibility*fresnel/(den*den));
}
// Take derivatives before the per-pixel weight test. Scaling both gradients
// by 2^bias keeps the original mip bias and anisotropic footprint.
vec3 stoneLayer(vec2 uv,vec2 offset,float bias,float weight){
  vec2 dx=dFdx(uv)*exp2(bias),dy=dFdy(uv)*exp2(bias);
  if(weight<=0.)return vec3(0.);
  return textureGrad(graniteMap,uv+offset,dx,dy).rgb*weight;
}
// A common geological frame for all three projections. On a steep
// face the second coordinate is elevation, so the fine texture keeps
// its scale even where a top-down projection would stretch to a line.
vec3 strata(vec3 p,vec3 n,vec3 view,vec2 fold,vec2 drift,float range,float footprint,float needed){
  mat2 axis=mat2(.948,.318,-.318,.948);
  vec2 q=axis*p.xz;
  n.xz=axis*n.xz;
  // The dot with each projection normal measures its area on the wall.
  // Use the survey normal rather than the triangle normal to carry the
  // blend smoothly around a shoulder. Fade to the mean if both stretch.
  const float mean=.38;
  vec2 seam=vec2(.57*q.x-.88*q.y-.19*p.y,p.y-.32*q.x-.31*q.y)+drift*.21+fold*.17;
  vec2 section=vec2(.87*q.x+.48*q.y,p.y+.18*q.x-.11*q.y)+drift.yx*.11-fold*.08;
  float first=smoothstep(.06,.38,abs(dot(n,vec3(.809,.395,.439))));
  float second=(1.-first)*smoothstep(.06,.32,abs(dot(n,vec3(-.475,.181,.861))));
  vec3 ledge=stoneLayer(seam/vec2(619.,-782.),vec2(0.),-.32,needed*first)
    +stoneLayer(section/vec2(351.,-421.),vec2(0.),-.24,needed*second)
    +vec3(mean*(1.-first-second));
  // Ultra Low uses only this broad rock plate. Keep its mean and the
  // scale of the snow drift consistent across tiers.
  if(fidelityTier<.5){
    if(needed==0.)return vec3(0.);
    return vec3(clamp((ledge.g-mean)*1.56,-.42,.43),1.-smoothstep(.128,.284,ledge.g),
                smoothstep(.017,.089,1.47*(ledge.r-ledge.b)));
  }
  vec3 weights=n*n;
  weights*=weights;
  // Taper negligible projections continuously to zero and renormalize.
  weights=max(vec3(0.),weights-.012*dot(weights,vec3(1.)));
  weights*=needed/dot(weights,vec3(1.));
  // Shear all three projections together before wrapping the photograph.
  // These folds cross both tile axes at oblique angles. Broad bands can
  // continue around an outcrop without mirroring their neighbours.
  vec3 mass=vec3(q.x,p.y,q.y);
  vec3 hinge=fract((mass.yzx+.43*mass.zxy-.24*mass)/vec3(449.,317.,563.))-.5;
  mass+=hinge*hinge*vec3(86.,-63.,108.);
  vec2 tilt=vec2(mass.z-.085*mass.y+.052*mass.x,mass.y+.129*mass.z-.067*mass.x);
  vec2 dip=vec2(mass.x+.135*mass.y+.065*mass.z,mass.y-.13*mass.x+.074*mass.z);
  vec2 warp=drift*.106+fold*.14;
  vec2 crown=mass.xz+vec2(.1,-.22)*mass.y;
  vec3 face=stoneLayer((tilt+warp)/vec2(181.,217.),vec2(0.),-.38,weights.x);
  vec3 side=stoneLayer((dip-warp.yx)/vec2(-159.,184.),vec2(0.),-.38,weights.z);
  vec3 cap=stoneLayer((crown+.62*warp.yx)/vec2(151.,139.),vec2(0.),-.34,weights.y);
  vec3 block=face+cap+side;
  // Green-channel mean of the granite plate. Receding mips should lose
  // contrast without darkening distant rock or shifting the snowline.
  float grain=mean;
  if(fidelityTier>1.5){
    // Fade by metres per pixel as well as range. Looking along a slope can
    // cover metres of rock in a pixel at only a few hundred metres distance.
    float fine=(1.-smoothstep(1570.,3570.,range))*(1.-smoothstep(.49,2.35,footprint));
    vec3 parallax=vec3(0.);
    if(terrainNormals&&fidelityTier>3.5&&footprint<.44&&needed>0.){
      // Offset the flakes over their parent slab, in the tangent plane.
      // Height is at most 16 cm. Limit grazing travel and fade it away as
      // the slab becomes subpixel. Keep derivatives on the unshifted plate
      // so a deep fissure doesn't suddenly pull the texture out of focus.
      view.xz=axis*view.xz;
      float facing=dot(n,view);
      float height=clamp((block.g-mean)*.82+(ledge.g-mean)*.19,-.16,.16);
      parallax=(view-n*facing)*(height/max(.36,facing))*smoothstep(.06,.35,facing)
        *(1.-smoothstep(.08,.44,footprint));
    }
    mat2 veins=mat2(.873,-.488,.488,.873);
    // The third projection keeps horizontal ledges and scree beds sharp.
    // In Medium use two reads at most, reserving the cap for higher tiers.
    if(fidelityTier<2.5){
      float blend=smoothstep(-.27,.27,abs(n.z)-abs(n.x));
      weights=vec3(1.-blend,0.,blend)*needed;
    }
    vec2 scaleX=vec2(-31.,33.),scaleZ=vec2(34.,27.);
    float a=stoneLayer(veins*(tilt-.09*fold+drift*.031)/scaleX,veins*parallax.zy/scaleX,
                       -.19,fine*weights.x).g;
    float b=stoneLayer((dip+.12*fold-drift*.044)/scaleZ,parallax.xy/scaleZ,-.19,fine*weights.z).g;
    float c=stoneLayer((crown-.08*fold+.053*drift.yx)/19.,parallax.xz/19.,-.13,fine*weights.y).g;
    grain=mean*(1.-fine)+a+b+c;
  }
  if(needed==0.)return vec3(0.);
  float wall=smoothstep(.25,.84,1.-n.y);
  float height=(block.g-mean)*1.03+(ledge.g-mean)*(.89+.24*wall)+(grain-mean)*.58;
  // Dark broken joints, pale exposed feldspar and streaks of iron oxide.
  float crack=1.-smoothstep(.132,.31,min(block.g,ledge.g*.93+.034));
  float oxide=smoothstep(.017,.089,block.r-block.b+.47*(ledge.r-ledge.b));
  return vec3(clamp(height,-.42,.43),crack,oxide);
}
// Nested joints in the same world-space rock mass. Long buttresses
// divide into tilted slabs. A fracture stops where it meets intact stone.
// An asymmetric ramp on each side produces a cut face and a shallow shelf.
float narrowest(vec3 w){return min(w.x,min(w.y,w.z));}
vec4 cleave(vec3 p,vec2 fold,vec2 chips,float grain,float nearRock,float footprint,vec3 bedding){
  vec3 bed=vec3(dot(p,vec3(.68,-.23,.74)),dot(p,vec3(.57,.29,-.86)),dot(p,vec3(-.349,.93,.158)));
  vec3 bend=vec3(fold.x,fold.y,fold.x-fold.y);
  // The first two joints curve into buttresses. The third follows the
  // dip of a local bed, with a different pitch on the next escarpment.
  bed.xy+=bedding.xy;
  bed.z=mix(bed.z,bedding.z,.45);
  // Vary the dominant fracture family across the valley. Massive granite
  // tends to break along steep joints, while weaker bands split into beds.
  float layers=smoothstep(-24.,24.,bedding.x-.62*bedding.y+.54*fold.x);
  vec3 phase=(bed+.46*bend+vec3(chips.y,grain,chips.x)*6.9)/vec3(187.,132.,91.);
  vec3 shift=abs(fract(phase.yzx*.473+phase.zxy*.217+phase*.31)-.5);
  vec3 fault=fract(phase+.62*shift+.32*shift.zxy);
  vec3 tooth=min(1.66*fault,1.-fault);
  vec3 filler=max(vec3(0.),.26-shift.zxy);
  vec3 slab=tooth+filler*filler*5.4;
  float valley=narrowest(slab);
  vec3 prominence=mix(vec3(.71,.38,.13),vec3(.23,.28,.64),layers);
  // Joints die away inside the intact rock. A curved bevel on the
  // remaining faces lets the reflected light roll off each shoulder.
  vec3 facets=tooth*(1.56-1.31*tooth)-.316;
  float plane=.26+dot(facets,prominence*(1.-filler*3.6));
  float cavity=(1.-smoothstep(.002,.117,valley))*(.81+.49*chips.y);
  float gap=0.,shelf=0.;
  if(nearRock>0.){
    // Break and infill the seam along its length. Vary the interval
    // between beds as well as their dip, especially on sheer faces.
    vec3 local=(bed+.17*bend+vec3(chips.x,grain,chips.y)*4.2)/vec3(26.7,53.1,32.4);
    local+=1.09*shift.zxy+.51*abs(fract(local.zxy*.47+local*.37)-.5);
    local.z+=.132*grain+.17*chips.y;
    vec3 cut=fract(local);
    vec3 intact=abs(fract(local.yzx*.527+local.zxy*.13+local*.318)-.5);
    vec3 infill=max(vec3(0.),.31-intact);
    vec3 lip=min(cut*1.85,1.-cut)+infill*infill*5.7;
    float edge=narrowest(lip);
    float openJoint=nearRock*clamp(.65-1.09*grain+.63*chips.y,.11,1.);
    gap=openJoint*(1.-smoothstep(.001,.035,edge));
    cavity+=openJoint*(1.-smoothstep(.0,.16,edge))*.68;
    // Shallow slivers peel off the exposed face. Keep relief continuous at
    // the fracture itself so the normal reconstruction never sees a step.
    float flake=smoothstep(.0,.29,edge)-.65;
    plane+=openJoint*(.108*flake-.025*(1.-smoothstep(.0,.084,edge)));
    // The upper face of each bed catches the sky and the lower edge
    // shades a shelf of fractured rock directly below the break.
    float intactBed=smoothstep(.13,.35,intact.z)*openJoint;
    float lipY=cut.z-.5;
    shelf=intactBed*lipY*(1.-smoothstep(.0,.22,.5-abs(lipY)))*(1.28+1.78*layers);
    // Thin beds and cross-joints break off within the larger slabs.
    // Follow the local dip, taper into infill, and drop subpixel splits
    // before the normal reconstruction can turn them into sparkles.
    if(fidelityTier>2.5&&footprint<1.65){
      vec2 splinter=fract(local.xz*vec2(3.61,4.29)+.53*intact.yx+.21*chips);
      vec2 bevel=min(1.54*splinter,1.-splinter)+3.7*infill.zx*infill.zx;
      float seam=min(bevel.x,bevel.y);
      float cutout=openJoint*(1.-smoothstep(.26,1.65,footprint));
      float seamShade=1.-smoothstep(.01,.14,seam);
      float rim=smoothstep(.05,.19,seam)*(1.-smoothstep(.19,.37,seam));
      gap+=cutout*seamShade;
      plane+=cutout*(.008*rim-.016*seamShade);
      shelf+=cutout*(.57*rim-.23*seamShade);
    }
  }
  return vec4(plane,cavity,gap,shelf);
}
// The weather front travels across fixed terrain. Rain on a cliff depends
// on the column above that cliff, even while the pilot is above the clouds.
float surfaceRain(vec3 p,float range){
  float film=storm;
  if(variable>0.&&range<9700.){
    float fall=.007*max(0.,base-p.y);
    vec2 source=(p.xz+vec2(14.,4.)*(clock+fall))*.000063;
    float here=showerStrength(frontStrength(cloudMap,source,clock));
    if(fidelityTier>2.5){
      // Moisture lingers on the trailing edge of a shower. Sample the
      // same location eleven seconds earlier so replay and cuts agree.
      float old=frontStrength(cloudMap,source-vec2(14.,4.)*(11.*.000063),clock-11.);
      here+=.59*showerStrength(old)*(1.-here);
    }
    film=mix(film,here,variable*(1.-smoothstep(5500.,9700.,range)));
  }
  return film*(1.-smoothstep(base+750.,base+2080.,p.y));
}
varying vec3 world;
varying vec3 exposure;
varying float shoreY;
void main(){
  vec3 p=world;
  float range=distance(cameraPosition,p);
  ${clearBeyondHorizon('range')}
  // Retain surveyed ridge normals beyond the geometry rings. The compact
  // tier keeps its original filter and all tiers keep the contact mesh.
  float ridgeRange=quality<.5?12200.:(quality<1.5?20700.:27450.);
  float lod=clamp(log2(max(1.,range/ridgeRange)),0.,2.5);
  vec4 shape=textureLod(relief,atlas(p.xz),lod);
  float high=smoothstep(2100.,5900.,cameraPosition.y);
  float bankLevel=mix(shoreY,heightOf(shape.rg),high);
  // On shallow shelves a whole row of 25 m vertices can round to zero.
  // Trace the strand just above that plateau, blending a filtered contour
  // with the full-resolution field. Discard only the water side. A small
  // amount of wash breaks up the joins without displacing dry geometry.
  if(abs(bankLevel)<3.){
    float datum=heightOf(shape.rg);
    vec2 wash=textureLod(earth,p.xz/143.,clamp(log2(max(1.,range/325.)),0.,5.)).rg;
    // An overlapping filter avoids hard corners between adjacent blocks of
    // the elevation mip. Bound the influence of deep water below a cliff.
    vec2 u=p.xz+9.*(wash-.5);
    vec2 dx=vec2(14.,0.),dz=dx.yx;
    vec4 taps=vec4(field(u+dx+dz,lod),field(u+dx-dz,lod),
                   field(u-dx+dz,lod),field(u-dx-dz,lod));
    float shelf=dot(clamp(taps,vec4(-4.),vec4(4.)),vec4(.25));
    float swash=.49+.49*(wash.r-.5)+.28*(wash.g-.5);
    float strand=mix(datum,shelf,.74)-swash;
    bankLevel=mix(bankLevel,clamp(strand,bankLevel-1.6,bankLevel+.55),1.-smoothstep(1.,3.,abs(bankLevel)));
  }
  if(bankLevel<0.)discard;
  vec2 s=slope(shape);
  // A convex ridge sheds snow. Concave terrain traps it in the channels
  // carved into the DEM, even below the main snowline.
  vec4 local=textureLod(relief,atlas(p.xz),2.27+lod*.7);
  float hollow=heightOf(local.rg)-heightOf(shape.rg);
  float alpine=smoothstep(315.,720.,p.y);
  float basin=clamp(hollow*.033,-1.,1.)*alpine;
  vec2 facets=s+(.28+.22*smoothstep(1600.,8200.,range))*alpine*(s-slope(local));
  vec3 normalM=normalize(vec3(facets.x,1.,facets.y));
  vec2 tr=p.xz+vec2(.32,-.43)*p.y;
  vec4 climate=texture2D(earth,p.xz/24318.,-.4);
  vec4 zone=biomeAt(p.xz);
  float tropics=zone.r,desert=zone.g,frost=zone.b,woodland=zone.a;
  float peaks=highCountry(p.xz);
  vec4 region=texture2D(earth,(p.xz+410.*(climate.rg-.5))/3540.,-.63);
  vec2 folding=62.*(region.rg-.5);
  // Chipped and layered strata run across the contour of each escarpment.
  vec2 slab=vec2(p.x*.89+p.z*.67,.39*p.y+.08*p.x-.11*p.z);
  vec4 crag=texture2D(earth,(slab+folding*.6)/1700.,-.85);
  // Regional folds extend through both walls. Unequal horizontal and
  // vertical wavelengths give the exposed beds long, dipping edges.
  vec2 buckle=176.*(climate.rg-.5);
  float dip=p.y+.148*p.x+.137*p.z+.67*buckle.y-.28*buckle.x+.29*folding.y;
  vec2 section=vec2(.71*p.x-.63*p.z+.13*p.y+buckle.x,dip+.73*(crag.r-.5));
  vec4 stratum=texture2D(earth,section/vec2(1379.,247.),-.61);
  vec4 grain=texture2D(earth,(tr+folding)/367.,-.92);
  vec4 grit=texture2D(earth,p.xz/48.,-.9);
  float noise=(region.r-.5)*.73+(stratum.g-.5)*.8+(grain.r-.5)*.61+(grit.g-.5)*.36;
  float altitude=p.y+noise*270.+(region.g-.5)*278.+(climate.r-.5)*323.;
  float steep=1.-normalM.y;
  // Carry the groves beyond the instancing radius with the same density
  // fields as plantTile. Avoid a hard transition to uniform grass.
  // A low flyby can cover more ground per pixel than a top-down view
  // from higher up. Filter the stands by that footprint, preserving
  // the same broad openings as the planted trees at either angle.
  vec3 dx=dFdx(p),dy=dFdy(p);
  float area=max(.00001,length(cross(dx,dy)));
  float footprint=sqrt(area);
  float woodLod=clamp(log2(max(1.,max(range/1450.,footprint*1.18))),0.,6.);
  float stands=textureLod(earth,p.xz/311.,woodLod).r;
  float groves=textureLod(earth,p.xz/109.,1.24+woodLod).r;
  vec4 river=textureLod(runoff,(p.xz-vec2(10187.5,-18412.5))/25600.,0.);
  float gorge=step(.01,river.a);
  // Use the surveyed slope for vegetation. Enhancing a ridge normal
  // for lighting must not strip the ground cover from planted ledges.
  float grade=dot(s,s),up=inversesqrt(1.+grade);
  float cleft=smoothstep(.39,1.45,grade)*(.71*(stands-.45)+.27*(groves-.44))*gorge;
  // Fade the woodland texture under the avenues as the last tree
  // cards give way to pavement. The grade survey owns these centres.
  float cityEdge=1.;
  ${cities.map(({x,z})=>`{
    vec2 d=abs(p.xz-vec2(${x}.,${z}.));
    cityEdge=min(cityEdge,smoothstep(235.,560.,length(d)+75.*(groves-.5)));
  }`).join('\n  ')}
  float lift=treelineLift(zone);
  float forest=cover(p,up+.53*(groves-.47)+cleft,region.r,lift)*(1.-smoothstep(3.86,5.4,grade));
  float clusters=smoothstep(.16,.61,.46*stands+.29*groves+.25*region.g);
  float cropland;
  vec4 timber=surveyedForest(p.xz,footprint,vec2(stands,groves),cropland);
  timber=valleyShelter(timber,p.y,grade,p.xz);
  forest*=surveyedCover(mix(smoothstep(.20,.54,.45*stands+.55*groves),clusters,gorge),timber);
  forest=cityEdge*min(1.,forest*(1.+.17*woodland))*(1.-.97*desert)*(1.-.65*frost)*(1.-.30*peaks);
  vec4 canopy=texture2D(woods,(p.xz+36.*(climate.rg-.5)+.19*folding)/636.,-.34);
  float stripe=(stratum.g-.5)*.46+(grain.g-.5)*.36;
  vec2 fine=(crag.ba-.5)*.83+(region.ba-.5)*1.05+(stratum.ba-.5)*.93+(grain.ba-.5)*.85+(grit.ba-.5)*.58;
  float cliff=smoothstep(.03,.27,steep);
  fine=mix((region.ba-.5)*1.2+(grain.ba-.5)*2.2+(canopy.rg-.5)*forest*1.68,fine,cliff);
  float fracture=clamp(fine.x*.89+fine.y*.6+(crag.b-.5)*cliff,-.68,.72);
  float joint=1.-smoothstep(.0,.105,abs(crag.r-.5+stripe*.37));
  float windward=.69*normalM.x+.43*normalM.z;
  float incline=1.-up;
  // Compare drainage-scale hollows with the broader basin. Narrow
  // gullies carry snow below the main drift, even on steep slopes.
  float chute=0.;
  if(p.y>570.)chute=clamp((field(p.xz,1.33+lod*.8)-heightOf(shape.rg))*.095,-1.,1.)*smoothstep(570.,690.,p.y);
  // A knife edge has convex relief on both scales. A narrow ravine
  // cutting across that crest can still shelter a tongue of snow.
  float crest=smoothstep(.09,.84,-.48*basin-.52*chute);
  float gully=smoothstep(.08,.79,.72*chute+.28*basin);
  float pocket=basin*.53+chute*.52+(crag.g-.5)*.39-.35*windward;
  float fluting=clamp(.86*(stratum.r-.47)+.37*(crag.g-.45)+.23*(grain.r-.5),-.48,.48);
  float bedding=smoothstep(.24,.69,.58*region.r+.42*climate.g+.24*fluting);
  float ledges=fluting*bedding;
  float snowline=1305.+(incline-.19)*1060.-310.*pocket+52.*crest-59.*gully;
  // Persistent snow reaches the fjords on the north coast. Dry mesas
  // and humid southern peaks stay free of the central range's ice cap.
  snowline+=2500.*(desert+tropics)+920.*woodland-1580.*frost-285.*peaks;
  float rock=smoothstep(.061,.255,steep*(1.-.43*woodland-.32*tropics)+.073*noise+.053*fracture+.21*smoothstep(600.,1220.,altitude-lift));
  // Rock relief also affects adjacent pixels and the snowline. Preserve
  // the derivative fringe and allow the full .42*313 m snow displacement.
  float driftBase=altitude-snowline+159.*stripe+57.*fracture+112.*ledges;
  float needed=(rock+fwidth(rock)>0.||driftBase> -196.)?1.:0.;
  vec3 view=normalize(cameraPosition-p);
  vec3 mineral=strata(p,normalM,view,folding,(climate.rg-.5)*895.,range,footprint,needed);
  float detail=mineral.x;
  float drift=driftBase+detail*313.;
  // Thin drainage channels join the broader hollows in the survey. Draw
  // their lines down the face rather than along the tilted bedding. A
  // second projection keeps them narrow through turns in a canyon.
  float wash=0.;
  if(terrainWear&&fidelityTier>2.5){
    vec3 run=vec3(p.x+.14*p.z,p.z-.14*p.x,p.y*.17)+vec3(folding+.16*buckle,folding.y)*.46;
    run.xy+=vec2(.58,-.37)*run.z*.14+3.1*(crag.rg-.5);
    run/=238.;
    vec3 u=dFdx(run),v=dFdy(run);
    float resolved=(1.-smoothstep(1.,5.,footprint))*(1.-smoothstep(1700.,6300.,range));
    if(resolved>0.&&rock>.0){
      float blend=smoothstep(-.37,.37,abs(normalM.z)-abs(normalM.x));
      vec2 channel=vec2(0.);
      if(blend<1.)channel=textureGrad(earth,run.yz,u.yz,v.yz).rg;
      if(blend>0.)channel=mix(channel,textureGrad(earth,run.xz,u.xz,v.xz).rg,blend);
      float furrow=1.-smoothstep(.006,.085,abs(channel.r-.49+.14*(channel.g-.5)));
      wash=furrow*resolved*rock*smoothstep(.07,.31,incline)*
        clamp(.48+.52*gully+.23*mineral.y+.43*(stratum.g-.5)-.38*crest,0.,1.);
      drift+=66.*wash;
    }
  }
  float snow=smoothstep(-64.,63.,drift);
  float adhesion=.245+.133*smoothstep(1280.,2440.,p.y)+.223*pocket+.143*ledges+.043*gully+.091*wash;
  snow*=1.-smoothstep(adhesion-.062,adhesion+.098,incline-noise*.096-.097*fracture-.295*detail);
  float shore=1.-smoothstep(2.,14.+9.*tropics,p.y-10.*noise);
  float wall=rock*(1.-snow)*(1.-smoothstep(1400.,2100.,p.y));
  float exposed=rock*(1.-snow*.62)*(1.-smoothstep(.39*ridgeRange,.80*ridgeRange,range));
  float nearWall=(1.-smoothstep(810.,3500.,range))*clamp(.95+.53*(stratum.r-.5),.51,1.)
    *(1.-smoothstep(.57,3.7,footprint));
  vec4 scar=vec4(.26,0.,0.,0.);
  if(fidelityTier>.5&&exposed>.001)
    scar=cleave(p,folding,crag.rg-.5,grain.r-.5,fidelityTier>1.5?nearWall:0.,footprint,vec3(buckle,dip));
  float localRock=exposed*(1.-.58*smoothstep(750.,4300.,range));
  float shelterRock=clamp((.51*scar.y+.28*scar.z)*localRock+.34*mineral.y*exposed,0.,1.);
  float clearDay=(1.-night)*(1.-storm)*(1.-.61*gold);
  // Exposed knolls dry to straw. The same topographic hollows that
  // hold drifts in the high country retain cooler turf in the valley.
  float drainage=clamp(hollow*.077,-1.,1.);
  float dryGrass=smoothstep(.23,.79,.45*region.g+.34*climate.r+.21*climate.g
    -.19*drainage-.12*windward+.13*(grain.r-.5)+.08*(groves-.5)+.084*(canopy.a-.5));
  vec3 meadow=mix(vec3(.043,.096,.039),vec3(.208,.168,.069),dryGrass);
  float scrub=smoothstep(415.,895.,altitude-lift+130.*(stands-.5));
  meadow=mix(meadow,vec3(.131,.107,.069),scrub*(.58+.29*dryGrass));
  vec3 spruce=conifer(clamp(.5+1.24*(.43*stands+.34*groves+.23*grain.r-.5),0.,1.))*1.16;
  // Keep yellowing larches on the benches and moist banks. On a steep
  // wall the overhead grove texture would stretch into vertical lines.
  float riverRise=p.y-(river.a*255.-32.);
  float bank=1.-smoothstep(8.,37.,riverRise);
  float shelfUp=min(up,normalM.y+.062);
  float bench=smoothstep(.51,.78,shelfUp+.13*detail+.08*(stratum.r-.5));
  float season=smoothstep(.45,.70,.5*region.g+.32*stands+.18*groves+.043*bank)
    *gorge*(1.-smoothstep(305.,583.,p.y))*bench;
  spruce*=1.+vec3(.28,.095,-.16)*(dryGrass-.5);
  season=max(season,(1.-gorge)*groveSeason(p.y,up,zone,region.g,stands,groves,timber.b,timber.a));
  spruce=autumn(spruce,season*.86);
  meadow=mix(meadow,vec3(.193,.144,.047),season*.59*gorge);
  meadow*=1.+clearDay*vec3(.013,.21,-.11)*(1.-scrub);
  vec3 granite=mix(vec3(.082,.092,.108),vec3(.224,.205,.179),smoothstep(.04,.96,region.g+stripe));
  granite*=max(.38,.92+.35*stripe+.16*(grain.r-.5)+.13*(grit.g-.5)+.16*(crag.g-.5)-.055*joint);
  float tint=1.+detail*1.59;
  granite*=tint*tint*vec3(.887,.92,.978);
  granite*=1.-.19*basin-.13*alpine*joint+.13*(stratum.r-.5);
  granite*=mix(vec3(1.),vec3(1.39,1.49,1.57),wall);
  granite*=max(.48,1.+(.64*(scar.x-.26)+.32*scar.w)*localRock-(terrainOcclusion?.49:0.)*shelterRock);
  // Slate in recesses, iron-rich seams and sun-bleached upper shelves.
  // A bed changes colour along its length as the surface erodes.
  granite*=1.+vec3(.68,.48,.31)*ledges+vec3(-.106,.012,.122)*bedding;
  if(terrainWear)granite*=1.+vec3(.54,.083,-.244)*mineral.z;
  // Broad units of pale granite and darker, bluer schist cross the
  // folds. Bleached spurs stand out against water-stained recesses.
  float pale=smoothstep(.26,.69,.58*climate.r+.42*region.r+.21*fluting);
  granite*=mix(vec3(.78,.87,.98),vec3(1.16,1.09,1.015),pale);
  granite*=1.+vec3(.15,.17,.21)*crest-vec3(.23,.17,.095)*gully-vec3(.31,.25,.17)*wash;
  // Keep cool slate in wet gullies and warm the exposed feldspar.
  granite*=1.+clearDay*mix(vec3(.079,.034,-.045),vec3(.224,.083,-.116),
                           smoothstep(.22,.79,region.g+.24*mineral.z-.19*basin));
  // Broadleaf canopy over volcanic rock in the south, cooler spruce
  // and moss in the northwest. Keep the existing crown illumination.
  meadow=mix(meadow,mix(vec3(.018,.118,.046),vec3(.174,.264,.051),dryGrass),tropics);
  spruce=mix(spruce,mix(vec3(.007,.054,.033),vec3(.068,.214,.047),groves),tropics);
  meadow*=1.+vec3(-.39,.06,-.19)*woodland;
  spruce*=1.+vec3(-.34,.21,.11)*woodland;
  spruce=surveyedTint(spruce,timber);
  granite*=1.+vec3(-.43,-.34,-.29)*tropics+vec3(-.24,-.02,.18)*frost
            +vec3(.16,.23,.29)*peaks;
  if(desert>.0){
    // Drifting sand fills the flats. More resistant, tilted iron beds
    // follow the cliff contour, breaking through on eroded escarpments.
    float dust=smoothstep(.17,.84,.63*region.g+.37*stands-.25*drainage+.18*noise);
    float bands=.5+.5*sin(.139*dip+2.2*stratum.r+3.1*crag.g);
    bands=mix(bands,.5,smoothstep(6.,23.,footprint));
    vec3 dune=mix(vec3(.415,.175,.057),vec3(.794,.546,.252),dust);
    float ripples=sin(dot(p.xz,vec2(.78,1.64))+7.*grain.g+2.*grit.g);
    dune*=1.+.065*ripples*(1.-smoothstep(.4,1.8,footprint));
    meadow=mix(meadow,dune,desert);
    granite*=mix(vec3(1.),mix(vec3(1.61,.53,.27),vec3(2.48,1.44,.76),
                             .67*bands+.33*dust),desert);
  }
  // The aerial mosaic contains reflectance differences around mid-grey.
  // Re-light them with our sun and relief. Preserve local treelines,
  // shorelines, snow, road markings and damage in their own layers.
  vec4 survey=scenerySample(p.xz);
  if(survey.a<1.&&regionStrength>0.&&footprint<95.){
    vec3 material=regionalColour(p,footprint,zone,climate.rg,region.rg);
    float gain=(1.-survey.a)*regionStrength*.81;
    survey=vec4(mix(survey.rgb,material,gain/(survey.a+gain)),survey.a+gain);
  }
  if(survey.a>0.){
    vec3 dye=survey.rgb-vec3(128./255.);
    float tone=dot(dye,vec3(.25,.60,.15));
    vec3 hue=dye-tone;
    float amount=survey.a*(1.-smoothstep(29.,95.,footprint));
    float lowland=amount*smoothstep(.35,.85,up);
    vec3 pasture=clamp(1.+tone*2.45+hue*1.52,vec3(.43),vec3(1.95));
    meadow*=mix(vec3(1.),pasture,lowland);
    // Spectral colour separates cut barley from young green fields.
    // Vary the planted area with the satellite channel rather than
    // inventing square property lines across the fictional slopes.
    float harvest=lowland*smoothstep(.91,.985,up)*cityEdge
                 *smoothstep(.13,.8,cropland+.58*tone)*(1.-shore);
    float straw=smoothstep(-.05,.23,dye.r-dye.g+.55*tone);
    vec3 crop=mix(vec3(.047,.116,.037),vec3(.319,.217,.080),straw);
    meadow=mix(meadow,crop*clamp(1.+1.4*tone,.67,1.32),.84*harvest);
    spruce*=mix(vec3(1.),clamp(1.+tone*1.88+hue*1.12,vec3(.51),vec3(1.73)),amount);
    // Ease vertical projections out of sheer faces to prevent stretched
    // parcels. Small-scale relief and strata still follow the cliff.
    granite*=mix(vec3(1.),clamp(1.+tone*1.49+hue*.64,vec3(.58),vec3(1.48)),
                 amount*smoothstep(.11,.58,up));
  }
  granite*=1.-.45*wall*shore;
  float crown=clamp(canopy.b+.42*dot(canopy.rg-.5,sun.xz),0.,1.);
  spruce*=.39+1.51*crown;
  vec3 c=mix(mix(meadow,spruce,forest),granite,rock);
  float scree=0.;
  if(fidelityTier>1.5){
    // Talus collects on sheltered benches where the rock meets the
    // meadow. Soil between the chips follows the region's parent stone.
    float benchRock=4.*rock*(1.-rock)*smoothstep(.025,.14,incline)*(1.-forest);
    float debris=.43*grain.r+.26*grit.g+.31*stands+.17*gully+.11*drainage-.13*crest+.16*(canopy.a-.5);
    scree=benchRock*smoothstep(.38,.72,debris)*(1.-.69*tropics);
    vec3 soil=mix(vec3(.133,.103,.066),vec3(.18,.159,.125),pale);
    soil*=1.+vec3(.81,.28,-.18)*desert;
    vec3 chips=mix(soil,granite,smoothstep(.28,.76,grit.r+.38*detail));
    c=mix(c,chips*(.67+.37*grain.r+.31*grit.g),.75*scree);
  }
  // Lichen and scrub darken the shelves where roots can take hold.
  // Leave pale rock exposed in the vertical gullies between each patch.
  float screePines=smoothstep(.054,.63,forest)*rock*bench;
  float moss=smoothstep(.44,.76,shelfUp+.21*(stratum.r-.5)+.17*(crag.g-.5)-.14*detail);
  moss*=smoothstep(.24,.59,.65*stands+.35*grain.r)*rock*(1.-smoothstep(580.,960.,p.y));
  moss*=1.-desert;
  vec3 lichens=mix(vec3(.033,.052,.028),vec3(.116,.112,.059),grain.r);
  lichens*=1.+clearDay*vec3(.04,.11,-.08);
  c=mix(c,lichens*(.75+.48*canopy.b),.79*moss*smoothstep(.09,.66,.33+shelterRock*.5-.94*detail+.28*(crag.r-.5)));
  c=mix(c,spruce,screePines*clamp(.65+.41*shelterRock+.36*(crown-.39)-1.22*detail,.27,.94));
  float wetSand=0.,deposit=scree;
  if(shore>0.){
    // The last swash darkens the sand. Wrack and outcrops interrupt
    // the strand, including where steep headlands meet the sea.
    float tide=p.y-1.47*(grain.r-.5)-.76*(grit.g-.5);
    wetSand=1.-smoothstep(.36,2.28+.93*storm,tide);
    float wrack=1.-smoothstep(.12,.76,abs(tide-2.21-.74*(grit.r-.5)));
    vec3 sand=vec3(.39,.34,.24)+clearDay*vec3(.12,.068,-.013);
    sand=mix(sand,vec3(.825,.738,.512),tropics);
    sand=mix(sand,vec3(.617,.317,.112),desert);
    // Floodplain margins are wet, with narrower, interrupted gravel
    // beaches. Exposed sand survives on broad deposits inside a bend.
    float tidal=floodplain(p.xz);
    float gravel=smoothstep(.29,.68,.63*region.g+.37*grain.r+.21*(grit.g-.5));
    float terrace=smoothstep(.93,1.,up)*gravel;
    sand=mix(sand,mix(vec3(.063,.078,.042),vec3(.36,.30,.181),terrace),tidal);
    shore*=1.-tidal*smoothstep(.5,3.4+5.*terrace,tide)*(.95-.36*terrace);
    // Dark shingle gathers in interrupted lines above the wet strand.
    // Keep the wide pale deposits of the lagoons clear of heavy gravel.
    float berm=1.-smoothstep(.31,1.86,abs(tide-3.48+2.3*(grain.g-.5)));
    float stones=gravel*min(1.,.31+.61*berm+.37*wrack)*(1.-.81*tropics);
    float patchy=smoothstep(.21,.81,canopy.a+.41*(grit.r-.5));
    deposit=max(deposit,shore*stones);
    sand=mix(sand,vec3(.151,.147,.129),stones*(.26+.57*patchy));
    sand*=1.-vec3(.46,.37,.23)*wetSand-.47*wrack*smoothstep(.35,.7,grain.g);
    c=mix(c,mix(sand,granite,clamp(.93*rock+.25*wetSand,0.,1.)),shore);
  }
  float rise=riverRise+3.7*(grain.r-.5)+1.8*(grit.g-.5);
  float strand=gorge*(1.-smoothstep(3.,12.,rise));
  if(strand>0.){
    deposit=max(deposit,strand);
    float dry=smoothstep(.05,5.7,rise+.87*(grit.r-.5));
    vec3 slate=mix(vec3(.067,.081,.091),vec3(.181,.196,.207),dry);
    vec3 shingle=mix(slate,vec3(.231,.205,.166),smoothstep(.27,.79,grain.g+.26*(grit.g-.5))*.68);
    c=mix(c,shingle*max(.29,.62+1.16*detail+.69*grain.r+1.28*(grit.r-.5)),strand);
  }
  // Use the same chipped relief at cobble scale on exposed gravel. Use
  // the original footprint even where grain bends the bars.
  float cobble=0.,pieces=0.;
  if(fidelityTier>1.5&&deposit>0.&&footprint<.7){
    vec2 uv=(p.xz+.56*(grain.rg-.5))/48.;
    float chips=textureGrad(woods,uv,dx.xz/48.,dy.xz/48.).a;
    pieces=deposit*smoothstep(.63,.94,up)*(1.-smoothstep(.13,.7,footprint));
    cobble=pieces*(chips-.496);
    c*=1.+cobble*vec3(.85,.96,1.07);
  }
  c*=max(.24,1.+.36*noise+.24*(grain.g-.5)+.29*(grit.r-.5)+(.38-.21*rock)*fracture);
  // Thin rock seams appear through the wind-scoured cover on exposed
  // edges. The sheltered hollows are bluer under compressed snow.
  float moraine=smoothstep(.22,.54,incline-.19*pocket-.20*detail);
  float gravel=moraine*smoothstep(.12,.29,-detail-.26*stripe-.05*noise);
  vec3 ice=mix(vec3(.78,.82,.88),vec3(.42,.57,.74),clamp(.55*basin+.22*chute+.22*gully,0.,1.));
  // Wind-scoured blue ice in the hollows between white drifts.
  ice=mix(ice,vec3(.235,.545,.719),frost*smoothstep(.17,.87,.55*drainage+.28*windward+.48*stripe+.42*detail));
  c=mix(c,ice*(.98+stripe*.17+.37*detail+.069*fracture+.105*ledges),snow*(1.-gravel*.74));
  vec2 streetUV=roadUV(p.xz);
  vec2 streets=texture2D(street,streetUV,-.35).rg;
  float pave=streets.r;
  float plot=smoothstep(.05,.22,pave);
  c=mix(c,vec3(.103,.113,.066)*(.84+.34*grain.r),plot*.75);
  float cultivated=0.;
  // A crop occupies a patch at both resolutions. A roadside falloff can
  // have the same byte at one scale, creating a yellow fringe around lots.
  if(p.x>640.&&p.x<3900.&&p.y<305.&&pave>.09&&pave<.265){
    float r=pave*255.,parcel=27.+12.*floor((r-21.)/12.);
    float patchMean=textureLod(street,streetUV,2.1).r*255.;
    cultivated=1.-smoothstep(.85,3.6,abs(parcel-r)+.34*abs(patchMean-parcel));
    vec3 hay=mix(vec3(.080,.157,.049),vec3(.337,.234,.086),step(33.,parcel));
    vec3 pasture=mix(vec3(.106,.135,.038),vec3(.186,.104,.056),step(57.,parcel));
    vec3 crop=mix(hay,pasture,step(45.,parcel));
    // Reconstruct the two main field surveys from plantCrops. Keep
    // colour, mowing passes and turning strips tied to each enclosure.
    bool north=p.z< -2975.&&p.z> -4930.&&p.x<2425.;
    bool south=p.z>5190.&&p.z<6710.&&p.x>1840.&&p.x<2460.;
    vec2 axis=north?vec2(.96,-.28):vec2(.991,.134);
    if(!north&&!south){
      // Outlying crofts run with the hillside on either side of town.
      axis=p.z< -6000.?(p.x<2400.?vec2(.969,-.247):vec2(.997,.080)):
        (p.z>2100.?vec2(.954,-.300):p.z>0.?vec2(.978,-.208):vec2(.987,.159));
    }
    float crossRow=dot(p.xz,axis)+13.*sin(p.z*.012);
    float downRow=dot(p.zx,axis*vec2(1.,-1.))+22.*sin(p.x*.009);
    float i=floor(crossRow/193.);
    float depth=157.*(.84+.061*mod(i*i+(south?3.:0.),7.));
    vec2 localRow=vec2(crossRow-i*193.,mod(downRow+i*85.,depth));
    float j=floor((downRow+i*85.)/depth);
    float fieldTint=north||south?fract(i*.31+j*.711+i*j*.146):fract(parcel*.177);
    float seed=fieldTint-.5;
    crop*=1.+vec3(.44,.26,-.09)*seed+vec3(.31,.046,-.12)*(dryGrass-.5);
    float row=mix(crossRow,downRow,step(45.,parcel));
    float turning=0.;
    if(north||south){
      vec2 edge=min(localRow-5.,vec2(193.,depth)-localRow);
      turning=1.-smoothstep(5.,10.,min(edge.x,edge.y));
      row=mix(localRow.x,localRow.y,step(45.,parcel));
    }
    // A mower leaves alternating wide swaths. The paired wheel ruts
    // and finer drill marks vanish once their spacing is subpixel.
    float width=14.8+6.1*seed;
    float lane=abs(fract(row/width)-.5);
    float mow=smoothstep(.204,.296,lane)-.5;
    float rut=1.-smoothstep(.14,.49,abs(lane*width-.89));
    float furrow=sin((5.1+.8*seed)*row)*(1.-smoothstep(.19,.62,footprint));
    float swath=(.083+.064*groves-.04*step(57.,parcel))*mow*(1.-smoothstep(1.8,6.,footprint));
    float wheels=.32*rut*(1.-smoothstep(.22,1.1,footprint));
    crop*=1.+.32*(grain.g-.5)+.25*noise+.21*(grit.r-.5)+.23*(groves-.5)-.13*turning+
      (1.-turning)*(swath-wheels+.082*furrow);
    c=mix(c,crop,cultivated*.97);
  }
  float shoulder=smoothstep(.37,.56,pave);
  vec3 asphalt=mix(vec3(.236,.221,.177),vec3(.083,.083,.081),smoothstep(.65,.76,pave));
  asphalt+=vec3(.14,.12,.075)*smoothstep(.86,.97,pave);
  c=mix(c,asphalt,shoulder);
  // A tilled field has no overhead fir crowns. Reduce the inherited
  // woodland normal so distant rows read as continuous swaths.
  float roughness=(.29+.092*rock+.45*forest)*(1.-.68*snow)*(1.-shoulder)*(1.-.77*cultivated);
  vec3 normal=normalize(normalM+roughness*vec3(fine.x,0.,fine.y)*.63);
  // Recover subpixel relief as a screen-space surface gradient. Normalize
  // using the differential patch area to keep the scale stable at distance.
  // Use the continuous survey normal to transport the height gradient
  // across triangles with different tangents.
  vec3 du=cross(dy,normalM),dv=cross(normalM,dx);
  float height=detail*clamp(.095+range*.00063,.12,1.67)+(scar.x-.26)*18.*localRock-shelterRock*.59;
  height+=ledges*(1.76+2.15*cliff)*exposed-.62*wash+.095*cobble;
  vec3 reliefN=(dFdx(height)*du+dFdy(height)*dv)/area;
  // At grazing angles a pixel covers a long strip of the wall. Preserve
  // its pigment but de-emphasize relief too fine for the derivative quad.
  float strength=mix(.31,1.,smoothstep(.07,.66,dot(view,normalM)));
  reliefN*=strength*inversesqrt(1.+dot(reliefN,reliefN)*1.86);
  normal=normalize(normal-reliefN*max(rock,pieces*(1.-shoulder))*(1.-.64*snow)+
    vec3(grit.b-.5,0.,grit.a-.5)*(.19*scree+.049*snow)*(1.-shoulder));
  if(!terrainNormals)normal=normalM;
  float pores=0.;
  if((terrainMicro||terrainRoughness)&&footprint<.36&&range<850.){
    vec4 fines=landGrain(p,normalM,dx,dy,rock,snow);
    fines*=(1.-smoothstep(.072,.36,footprint))*(1.-smoothstep(420.,850.,range));
    if(terrainMicro)normal=normalize(normal+fines.xyz*(1.-.64*shoulder));
    pores=fines.w;
  }
  if(terrainWear&&shoulder>.0){
    // A broken, dusty edge blends the road into the surrounding soil.
    float edge=4.*shoulder*(1.-shoulder);
    float chips=smoothstep(.34,.78,.57*grit.r+.43*grain.g);
    c*=1.-.21*edge*chips+.17*shoulder*(grit.g-.5);
  }
  vec4 cut=craterSample(p.xz);
  if(cut.y>0.){
    // Exposed earth, freshly split stone and a blackened central pit.
    // Break up the ejecta with the same grains as the surrounding rock.
    float debris=grit.r*.67+grain.g*.33;
    float coverBurn=smoothstep(.02,.33,cut.y+.28*(debris-.5));
    float charred=smoothstep(.4,.94,cut.y+.13*(grit.g-.5));
    vec3 soil=mix(vec3(.194,.116,.061),vec3(.19,.173,.155),max(rock,alpine));
    vec3 rubble=mix(soil,vec3(.024,.019,.017),charred);
    rubble*=.52+.91*debris+.18*noise+.68*max(0.,cut.x);
    c=mix(c,rubble,coverBurn);
    normal=normalize(normal+vec3(cut.z,0.,cut.w)*normal.y);
  }
  float beam=exposure.y*exposure.z*max(0.,dot(normal,sun));
  if(terrainShadows)beam*=1.-.46*shelterRock;
  float shelter=1.-.39*max(0.,basin)+.13*max(0.,-basin);
  shelter*=1.-.17*shelterRock-.09*alpine*chute;
  if(!terrainOcclusion)shelter=1.;
  float bounce=.32+.43*max(0.,normal.y)+.09*alpine*dot(normal,vec3(-.46,.27,.84));
  vec3 skylight=ambient*bounce*exposure.x*shelter*(.63+.37*exposure.z);
  // Light returned by opposing slopes warms the bottoms of shadowed
  // ravines. Keep the blue skylight on snow and retain storm contrast.
  if(terrainIndirect){
    skylight+=ambient*wall*vec3(.081,.096,.116)*(.75+.25*exposure.z);
    skylight*=1.+vec3(.24,.104,-.10)*clearDay*(1.-snow)*(1.-.62*beam);
  }
  skylight*=1.+clamp((normal.y-normalM.y)*.87,-.32,.45)*exposed;
  // Project the roof heights stored beside the road mask. Sample only
  // locally, using longer strides for the tail of a sunset shadow.
  if((terrainShadows||terrainOcclusion)&&abs(p.x)<3200. && abs(p.z)<10600. && p.y<250. && range<5300.){
    float shade=0.;
    vec2 ray=sun.xz/vec2(10240.,20480.);
    for(int i=0;i<6;i++){
      float along=3.9+float(i)*(5.+.42*float(i));
      float roof=textureLod(street,streetUV+ray*along,0.).g*24.;
      shade=max(shade,smoothstep(-.32,.87,roof-along*sun.y));
      if(i==2 && (quality<.5||sun.y>.39))break;
    }
    float nearTown=1.-smoothstep(2600.,5300.,range);
    if(terrainShadows)beam*=1.-.93*shade*nearTown;
    if(terrainOcclusion)skylight*=1.-nearTown*(.14*shade+.32*smoothstep(.03,.28,streets.g));
  }
  // Low amber sunlight on snow and pale feldspar. Shade stays cool and
  // any intervening ridge still blocks all of the direct illumination.
  float summit=smoothstep(770.,1710.,p.y)*(1.-storm);
  float glow=summit*(1.-night)*(.28+.72*gold)*smoothstep(.02,.47,beam);
  vec3 warm=sunlight*(1.+vec3(.68,.21,-.083)*glow);
  float film=0.;
  if((fidelityTier>1.5||terrainRoughness||terrainTrace)&&range<13100.&&(storm>0.||variable>0.)){
    float rain=surfaceRain(p,range);
    // Absorption darkens fine soil first. Water shines most on broken
    // slate, damp gullies and bare gravel, least under foliage and ice.
    float capture=clamp(.73+.23*drainage+.42*wash+.11*(grit.g-.5)-.28*crest,0.,1.);
    film=rain*capture*(1.-snow)*(1.-.76*forest)*(1.-.82*desert)*(1.-smoothstep(8100.,13100.,range));
    c*=1.-film*vec3(.37,.32,.26);
  }
  vec3 lit=c*(skylight+warm*beam);
  vec3 mid=normalize(sun+view);
  if(terrainRoughness){
    float rough=mix(.86,.59,rock)+.11*forest-.19*shoulder+.14*scree;
    rough=mix(rough,.46,snow);
    rough+=.28*pores+.19*(grit.g-.5)+.16*shelterRock;
    float wet=max(film,max(wetSand,.74*strand));
    rough=mix(rough,.25+.14*(grit.r-.5),wet);
    lit+=sunlight*beam*landSpecular(normal,view,mid,clamp(rough,.23,1.));
  }else{
    float spec=pow(max(dot(normal,mid),.0),19.)*beam;
    lit+=sunlight*spec*(.006+(fidelityTier>1.5?film:storm)*.075+.029*snow+.14*strand+.19*wetSand);
  }
  if(terrainReflections&&film>.001){
    float grazing=1.-clamp(dot(normal,view),0.,1.);
    float fresnel=.036+.64*grazing*grazing*grazing*grazing;
    float polish=clamp(.28+.67*rock+.22*wash+.41*strand+.51*shoulder,0.,1.);
    vec3 reflected=reflect(-view,normal);
    vec3 returnLight=mix(haze,zenith,smoothstep(.012,.72,reflected.y));
    lit+=returnLight*film*polish*fresnel*exposure.x*shelter*smoothstep(-.07,.16,reflected.y)
      *(.72-.52*storm)*(1.-.9*night);
  }
  if(river.r>.045&&p.y<river.a*255.-29.8){
    // Use the actual rasterised triangle here. A smoothed survey normal
    // also contains the adjacent wall and can erase a narrow reach.
    float up=abs(cross(dx,dy).y)/max(1e-10,length(cross(dx,dy)));
    vec4 water=glacialWater(p,view,mid,exposure,range,river,grain.rg,grit.rg,region.g);
    lit=mix(lit,water.rgb,water.a*smoothstep(.68,.94,up));
  }
  gl_FragColor=vec4(atmosphere(lit,p),1.);
  #include <colorspace_fragment>
}
`;

// Use the same world-space phase on the displaced mesh and its reflection.
// The mesh samples explicit mips. The pixel shader filters each band by
// its own projected footprint, even at a grazing angle.
const seaWaves=`
vec2 seaDrift(){return clock*vec2(-1.,-.33);}
vec3 seaState(vec2 p,out vec2 current,out vec2 flow,out vec4 chop){
  // Two stationary, low-pass fields bend the wave trains. Fixed mips keep
  // the bends smooth and prevent the pattern shifting as the camera moves.
  vec2 basin=textureLod(earth,mat2(.79,-.61,.61,.79)*p/57313.+vec2(.19,.63),2.).rg-.5;
  if(fidelityTier<.5){
    // Keep the same moving offshore ridges on the cheapest profile,
    // but omit the second current and the crossing swell.
    current=.5+.79*basin;
    flow=575.*basin;
    chop=seaBand(mat2(.8,-.6,.6,.8)*(p-.87*flow+seaDrift()*3.6)/304.+vec2(.17,.59),.8,-.4);
    chop.rg=(chop.rg-.5)*mat2(.8,-.6,.6,.8)+.5;
    return seaBand((p+flow+seaDrift()*9.8)/1190.,1.,-.33).rgb;
  }
  vec2 eddy=textureLod(earth,(p+basin*3500.)/12479.,3.).rg-.5;
  current=.5+.68*basin+.72*eddy;
  flow=510.*basin+236.*eddy;

  vec2 drift=seaDrift();
  const mat2 crossing=mat2(.919,.394,-.394,.919);
  const mat2 shortAxis=mat2(.8,-.6,.6,.8);
  vec3 roll=seaBand((p+flow+drift*9.8)/1190.,1.,-.54).rgb-.5;
  vec3 swell=seaBand(crossing*(p+vec2(-flow.y,flow.x)+drift*12.6)/1987.+vec2(.43,.27),1.,-.43).rgb-.5;
  chop=seaBand(shortAxis*(p-.87*flow+drift*3.6)/304.+vec2(.17,.59),.8,-.68);
  // Transform the two slope channels back to world axes. Unit-length
  // weights preserve wave energy as the dominant swell changes.
  swell.xy=swell.xy*crossing;
  chop.rg=(chop.rg-.5)*shortAxis+.5;
  vec2 weight=normalize(vec2(.79,.56)+vec2(-.48,.48)*(current.r-.5));
  return clamp(.5+weight.x*roll+weight.y*swell,0.,1.);
}
`;

const seaVertex=common+shadows+`
#define seaBand(uv,lod,bias) textureLod(wave,uv,lod)
`+seaWaves+`
varying vec3 world;
varying vec3 skyLight;
varying vec3 mountain;
void main(){
  vec2 a=abs(position.xy);
  float m=max(a.x,a.y);
  world=vec3(cameraPosition.x,0.,cameraPosition.z);
  float span=mix(139.,3980.,smoothstep(15.,1250.,cameraPosition.y));
  world.xz+=position.xy*(span+81000.*pow(m,5.));
  // Resolve actual wave silhouette and parallax on a low pass over water.
  float nearWater=(1.-smoothstep(78.,370.,distance(cameraPosition,world)));
  if(nearWater>0.){
    vec2 current,flow;
    vec4 chop;
    vec3 roll=seaState(world.xz,current,flow,chop);
    float depth=-field(world.xz,0.);
    world.y=(roll.b-.5+.44*(chop.b-.5))*(1.27+2.1*storm)*nearWater*smoothstep(.0,3.5,depth);
  }
  vec2 view=world.xz-cameraPosition.xz;
  vec2 direction=normalize(view+vec2(.001));
  // Trace the mountain skyline into the reflection, keeping the slope,
  // colour and sunlit side of its highest point. This uses the existing
  // coastal mesh and needs no additional camera or reflection render.
  float rise=0.,dist=97.,landY=0.;
  vec2 bank=vec2(0.),skyline=world.xz;
  for(int i=0;i<8;i++){
    vec4 sampleData=textureLod(relief,atlas(world.xz+direction*dist),max(.0,float(i)*.81-1.1));
    float y=heightOf(sampleData.rg);
    if(y>rise*dist){
      rise=y/dist;
      landY=y;
      bank=slope(sampleData);
      skyline=world.xz+direction*dist;
    }
    dist*=2.03;
    if(rise*dist>=fieldCeiling)break;
  }
  vec3 hillside=normalize(vec3(bank.x,1.,bank.y));
  vec3 tint=mix(vec3(.024,.045,.031),vec3(.095,.095,.107),smoothstep(290.,1010.,landY));
  vec4 zone=biomeAt(skyline);
  float snow=smoothstep(1390.,1950.,landY-treelineLift(zone)-760.*(1.-hillside.y));
  tint=mix(tint,vec3(.024,.093,.036),zone.r);
  tint=mix(tint,vec3(.306,.133,.047),zone.g);
  snow=mix(snow,smoothstep(.4,.91,hillside.y),zone.b)*(1.-zone.r)*(1.-zone.g);
  vec3 direct=sunlight*max(0.,dot(hillside,sun));
  mountain=mix(tint,vec3(.48,.55,.61),snow)*(ambient*.74+direct*.72)+vec3(.008,.019,.032);
  skyLight=vec3(sunlightAt(world),cloudShadow(world),rise);
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(world-cameraPosition),1.);
}
`;

import {carrier} from './airfields.js';
const seaFragment=common+riverLight+`
#define seaBand(uv,lod,bias) texture2D(wave,uv,bias)
`+seaWaves+`
uniform vec4 ferries[3];
uniform vec4 patrol[2];
uniform vec2 patrolPower;
uniform vec3 curve;
uniform vec3 ferryPower;
uniform vec3 mooredShadow;
uniform bool carrierVisible;
uniform sampler2D breakers;
varying vec3 world;
varying vec3 skyLight;
varying vec3 mountain;
// The moored carrier has a much narrower waterline than its flight deck.
// Approximate the lofted sections between the stem and the transom.
const float deckScale=${carrier.scale.toFixed(3)};
float carrierSide(vec2 offset){
  offset/=deckScale;
  float bow=clamp((offset.y+145.)/74.,0.,1.);
  float beam=17.*bow*(2.-bow)-3.*smoothstep(97.,152.,offset.y);
  return deckScale*max(abs(offset.x)-beam,abs(offset.y-3.5)-148.5);
}
void main(){
  vec3 p=world;
  vec3 toEye=cameraPosition-p;
  vec3 view=normalize(toEye);
  float reach=length(toEye);
  ${clearBeyondHorizon('reach')}
  vec2 shore=atlas(p.xz);
  vec4 floorData=texture2D(relief,shore);
  float depth=max(0.,-heightOf(floorData.rg));
  float coast=max(0.,texture2D(breakers,shore,-.41).r*398.-13.);
  // Account for screen foreshortening. A pilot at mast height can see both
  // metre-scale wash and unresolved surf along the distant coast at once.
  vec2 footprint=fwidth(p.xz);
  float pixel=max(footprint.x,footprint.y);
  vec2 current,flow;
  vec4 chop;
  vec3 roll=seaState(p.xz,current,flow,chop);
  vec2 drift=seaDrift();
  // Streaks of smooth water trail the wind. Distort the long and short
  // axes separately so individual gusts cross the larger wave trains.
  vec2 gust=mat2(.342,.94,-.94,.342)*(p.xz+drift*17.4+1.4*flow);
  vec4 wind=texture2D(earth,(gust+flow.yx*vec2(.44,-.82))/vec2(1067.,4103.),-.33);
  vec2 twist=(chop.rb-.5)*2.74+(roll.gb-.5)*4.28;
  vec4 ripple=fidelityTier<.5?mix(vec4(.5,.5,.5,.24),chop,.68):
    texture2D(wave,(p.zx+.83*flow.yx-drift*1.1+twist)/51.,-.67);
  vec2 rough=(roll.rg-.5)*.224+(chop.rg-.5)*.258+(ripple.gr-.5)*.35+(wind.ba-.5)*.076;
  float windSpeed=smoothstep(.21,.75,.47*wind.r+.20*wind.g+.33*current.g);
  float shelter=.68+.32*smoothstep(0.,152.,coast);
  // A tall bank cuts some of the wind before it reaches the water.
  // Leave the long swells intact; only the short crests lose energy.
  float enclosure=max(smoothstep(.041,.29,skyLight.z),1.-smoothstep(15.,340.,coast));
  float lee=enclosure*(1.-.75*storm)*(1.-.65*windSpeed);
  float energy=(.31+.97*windSpeed)*(1.+storm*.84)*shelter;
  rough=mix(rough,(roll.rg-.5)*.224,.54*lee)*energy;
  vec2 longSlope=rough;
  if(fidelityTier>3.5&&pixel<.42&&reach<360.){
    // Capillary waves move across the larger crests and vanish as
    // soon as their footprint is too small to resolve.
    vec2 shortFlow=(p.xz+vec2(-.13,.45)*clock+.14*twist+flow*.07)/11.71;
    float lod=clamp(log2(max(1.,pixel*39.)),0.,5.);
    vec2 capillary=textureLod(wave,shortFlow,lod).rg-.5;
    rough+=capillary*.15*energy*(1.-smoothstep(.09,.42,pixel))*(1.-smoothstep(180.,360.,reach));
  }
  // The variance of the resolved slopes estimates the portion of the
  // sun's reflection that would otherwise sparkle at subpixel scale.
  vec2 rx=dFdx(rough),ry=dFdy(rough);
  float variance=min(.006,.34*(dot(rx,rx)+dot(ry,ry)));
  vec3 n=normalize(vec3(rough.x,1.,rough.y));
  float mu=clamp(dot(view,n),0.,1.);
  float fresnel=.026+.83*pow(1.-mu,4.7);
  float clearDay=(1.-night)*(1.-storm)*(1.-.66*gold);
  // Use a wider footprint for the reflected landscape than for the
  // sun glints, especially in the quiet water at the back of a fjord.
  vec2 mirrorSlope=longSlope*(1.-.62*lee);
  vec3 ray=reflect(-view,normalize(vec3(mirrorSlope.x,1.,mirrorSlope.y)));
  float rayY=max(0.,ray.y);
  float blocked=smoothstep(-.032,.058,skyLight.z*length(ray.xz)-rayY)*smoothstep(0.,.032,skyLight.z);
  vec3 reflection=reflectedSky(rayY)*.69;
  float sunCloud=pow(max(0.,dot(ray,sun)),13.);
  reflection+=sunlight*sunCloud*(.066+.104*gold);
  if(terrainTrace&&mu<.75){
    // Clouds occupy a shell above the water. A blurred sample of the sky
    // volume supplies the movement of their reflection between the swells.
    vec3 skyPos=p+ray*(base+435.)/max(.125,rayY);
    vec3 coords=(skyPos+vec3(clock*14.,0.,clock*4.))*vec3(.000063,.000066,.000063);
    vec4 sky=textureLod(cloudMap,cloudParcel(coords),0.);
    float over=smoothstep(.306,.67,dot(sky.rgb,vec3(.64,.27,.09))+.45*(columnCover(coords.xz)-.49));
    vec3 veil=ambient*.47+sunlight*(.37+.15*sunCloud);
    float reflected=over*(.28+.24*sunCloud)*smoothstep(.015,.22,rayY);
    reflection=mix(reflection,veil,reflected*(1.-smoothstep(.56,.75,mu)));
  }
  float cloudLight=skyLight.y,light=skyLight.x*cloudLight;
  float pier=0.,pierFoam=0.,bridgeWater=0.;
  // Skala Bridge. Use the arched deck and tower stations from landmarks.js
  // so the shadow stays attached to each pier as the sun moves.
  if(p.x> -310.&&p.x<4100.&&p.z> -8980.&&p.z< -4100.){
    const float span=1860.108;
    const mat2 axes=mat2(1500.,-1100.,1100.,1500.)/span;
    vec2 local=axes*(p.xz-vec2(1100.,-7550.));
    bridgeWater=1.-smoothstep(95.,575.,max(abs(local.y),abs(local.x-span*.5)-span*.5));
    vec2 sunSlope=axes*sun.xz/max(.1,sun.y);
    float t=clamp((local.x+sunSlope.x*134.)/span,0.,1.);
    vec2 deck=local+sunSlope*(116.6+5.*t+68.*t*(1.-t));
    float shade=1.-smoothstep(9.5,15.5,max(abs(deck.y),abs(deck.x-span*.5)-span*.5+12.5));
    shade*=bridgeShade(0,deck.x/span);
    float inv=1./max(.001,dot(sunSlope,sunSlope));
    for(int i=0;i<2;i++){
      vec2 basePos=local-vec2(span*(i==0?.225:.775),0.);
      if(bridgeShade(0,i==0?.225:.775)<.5)continue;
      for(int j=0;j<2;j++){
        vec2 leg=basePos-vec2(0.,j==0?-14.5:14.5);
        float h=clamp(-dot(leg,sunSlope)*inv,0.,320.);
        float d=length(leg+sunSlope*h);
        shade=max(shade,1.-smoothstep(3.8,7.4+.008*h,d));
      }
    }
    if(terrainShadows)light*=1.-.91*shade;
    float u=min(local.x,span-local.x);
    float caisson=max(abs(u-.225*span)-13.,abs(local.y)-24.5);
    float strut=max(min(abs(u-151.),abs(u-286.))-5.5,abs(abs(local.y)-7.)-3.55);
    float footing=min(caisson,strut);
    pier=1.-smoothstep(-2.,19.,footing+18.*rough.x);
    pierFoam=(1.-smoothstep(.2,6.,footing+5.*(chop.b-.5)))*smoothstep(.28,.77,.61*ripple.b+.39*chop.a);
  }
  if(terrainReflections){
    reflection=mix(reflection,mountain*(.71+.29*cloudLight),blocked*.94);
    fresnel+=.24*lee*blocked*(1.-fresnel);
  }
  // Where a headland fills the horizon, resolve its near reflection
  // against the same relief as the river. Open ocean and elevated views
  // continue using the coarser skyline already traced by the vertices.
  if(terrainTrace&&skyLight.z>.086&&reach<2050.&&mu<.57){
    vec2 tilt=longSlope*(.36+.27*windSpeed+.32*storm);
    vec3 reflected=reflect(-view,normalize(vec3(tilt.x,1.,tilt.y)));
    vec4 bankImage=reflectedBank(p,reflected,cloudLight);
    float weight=smoothstep(.086,.22,skyLight.z)*(1.-smoothstep(.36,.57,mu))
                *(1.-smoothstep(970.,2050.,reach))*bankImage.a;
    reflection=mix(reflection,bankImage.rgb,weight);
    fresnel=mix(fresnel,.052+.866*pow(1.-mu,3.85),weight);
  }
  // Broad water masses mix across the island sound and the two mouths
  // of the glacier pass. Use the stationary low-frequency currents for
  // their boundaries so the colour stays anchored to the coastline.
  vec2 waterway=p.xz+3.4*flow;
  vec2 islands=(waterway-vec2(220.,-1760.))/vec2(4870.,15200.);
  vec2 southArm=(waterway-vec2(14740.,2200.))/vec2(5860.,8450.);
  vec2 northArm=(waterway-vec2(27240.,-16000.))/vec2(8640.,6720.);
  float sound=1.-smoothstep(.11,1.04,dot(islands,islands));
  float glacier=1.-smoothstep(.045,1.12,min(dot(southArm,southArm),dot(northArm,northArm)));

  // Refract the seabed under the waves. Two differently oriented,
  // stretched bands give long sand ribbons and smaller broken reefs.
  vec2 bottom=p.xz+min(depth,17.)*(1.6*rough-.53*view.xz);
  vec2 driftBed=bottom+1.62*vec2(-flow.y,flow.x)+302.*(current-.5);
  vec4 sand=texture2D(earth,mat2(.83,-.56,.56,.83)*driftBed/vec2(1877.,2457.),.28);
  // Warp a second scale by the first to break up rows of reef heads.
  // A stationary current map keeps the seabed anchored through gusts.
  vec2 scour=sand.rg-.46;
  vec2 shoals=bottom+1.16*flow+vec2(113.,87.)*scour+45.*vec2(scour.y,-scour.x);
  vec4 reef=texture2D(earth,mat2(.38,-.925,.925,.38)*shoals/vec2(329.,437.),.19);
  float gradient=length(slope(floorData));
  float rock=smoothstep(.066,.33,gradient+.067*(sand.g-.5));
  float sheltered=(1.-rock)*(1.-smoothstep(75.,332.,coast))*(1.-smoothstep(9.,25.,depth));
  float mineral=(.30*(sand.g-.5)+.18*(sand.r-.5))*(1.-.54*smoothstep(28.,112.,depth))+.19*(current.g-.5);
  float sediment=mineral+.16*(reef.g-.5)+.12*(reef.r-.5);
  float bed=depth*clamp(1.-.68*mineral+.22*(current.g-.5)+.14*rock,.64,1.43);
  float shoal=exp(-.074*bed),shelf=exp(-.027*bed),basin=exp(-.009*bed);
  vec3 marine=vec3(.0014,.008,.022)+vec3(.001,.022,.057)*basin;
  marine+=vec3(.002,.059,.059)*shelf;
  marine+=mix(vec3(.004,.111,.096),vec3(.049,.26,.197),smoothstep(-.18,.24,sediment))*shoal;
  marine+=vec3(.233,.186,.115)*exp(-.32*bed)*(.45+.79*sand.r);
  // Blue penetrates open water, green drops away on the shelf. The
  // sandy bottom returns more turquoise than the submerged rock beds.
  vec3 clarity=vec3(0.,.005,.052)+vec3(0.,.024,.064)*basin;
  clarity+=mix(vec3(-.001,.085,.064),vec3(.001,.189,.067),
               smoothstep(-.24,.25,sediment))*shelf;
  marine+=clearDay*clarity*(.89+.22*current.g);
  marine*=1.+mineral*.39+.22*(current.r-.5);
  // Deep cobalt currents meet lighter water over the shelf. Sand and
  // suspended sediment brighten the sound and sheltered inlets.
  float front=smoothstep(.27,.74,current.r+.34*(current.g-.5)+.25*mineral);
  vec3 blue=mix(vec3(.82,.68,.95),vec3(1.,.98,1.11),front);
  marine*=mix(blue,vec3(1.,1.03,1.),sound);
  marine+=shelf*(vec3(.014,.048,.046)*sound+vec3(.036,.035,.009)*sheltered);
  if(depth<43.){
    // The surveyed gradient separates rocky shelves from broad flats.
    // Leave sinuous gaps scoured by the tide through the grass beds.
    float bar=abs(.65*scour.x+.27*scour.y+.12*(reef.r-.5)+.35*(current.r-.5)+.013*(depth-15.));
    float gap=1.-smoothstep(.018,.12,bar);
    float blades=mix(reef.r,reef.g,.51+.81*scour.x)+.23*scour.y+.47*(current.g-.5);
    float grass=smoothstep(.33,.69,blades+.53*min(.27,bar))*(1.-gap);
    float kelp=smoothstep(.32,.76,.44*reef.r+.56*sand.g+.23*(reef.g-.5)+.25*rock);
    float habitat=(1.-smoothstep(12.,43.,depth))*(1.-smoothstep(3.,71.,pixel));
    float dark=mix(grass,kelp,rock)*habitat*smoothstep(1.4,5.4,depth)*(1.-.44*smoothstep(1800.,12000.,reach));
    float chalk=gap*(1.-rock)*shelf*habitat*(.45+.55*clearDay);
    marine+=chalk*vec3(.034,.088,.043);
    marine*=1.-dark*mix(vec3(.49,.70,.67),vec3(.71,.81,.72),rock);
  }
  // Glacial flour cools the blue at the outlets, becoming a milky
  // blue-grey over shallows before blending into the river itself.
  vec3 glacial=marine*vec3(.76,.69,.68)+vec3(.005,.029,.032);
  glacial+=shelf*vec3(.031,.053,.054);
  marine=mix(marine,glacial,glacier);
  // Bright carbonate banks, broken by reef heads, only in tropical
  // shallows. Let the deep ocean and the wave highlights show through.
  vec4 zone=biomeAt(p.xz);
  float lagoon=zone.r*exp(-.019*bed);
  float coral=smoothstep(.35,.72,.52*reef.r+.48*sand.g+.24*rock);
  marine=mix(marine,mix(vec3(.045,.632,.517),vec3(.012,.232,.249),coral),
             lagoon*(.95-.34*storm));
  marine+=zone.r*vec3(.0,.053,.077)*basin;
  marine+=zone.g*vec3(.097,.061,.016)*shoal;
  marine=mix(marine,marine*vec3(.76,.78,.92)+vec3(.072,.163,.187)*shelf,zone.b);
  // The bright offshore shoals give way to a silt-green channel with
  // visible gravel shelves. Preserve reef detail at the tidal mouths.
  float tidalSilt=floodplain(waterway)*(1.-smoothstep(46.,103.,depth));
  // Fast, scoured banks stay dark. Long deposits on the inside of
  // bends reflect light through shallow water in broken sandy patches.
  float shoalLight=smoothstep(.28,.69,.34*reef.g+.49*sand.r+.17*current.r-.78*gradient);
  float vein=smoothstep(.18,.7,.44*reef.r+.56*sand.g-.92*gradient);
  float shallows=smoothstep(.0,.74,shoalLight*(.4+.67*vein));
  vec3 alluvium=mix(vec3(.006,.043,.079),vec3(.014,.218,.174),shoal*(.18+.78*shallows));
  alluvium+=vec3(.108,.081,.033)*exp(-.58*bed)*shallows*shallows;
  alluvium*=1.+sediment*.98+.38*(current.g-.5)+.34*(reef.g-.5);
  // Allow deeper pockets to pick up more of the submerged reef texture.
  marine=mix(marine,alluvium,tidalSilt*(.63+.37*exp(-.42*bed)));
  // Tannin-rich slack water collects against the shadowed cut bank.
  marine*=1.-tidalSilt*(1.-shallows)*.45*exp(-.4*bed);
  vec3 body=marine*(ambient*1.1+sunlight*light*.72);
  body*=1.+.26*(roll.b-.5)+.19*(chop.b-.5);
  if(terrainOcclusion){
    body*=1.-.77*pier;
    reflection*=1.-.56*pier;
  }
  float lace=clamp(ripple.a*.48+chop.a*.27+.51*(ripple.b-.38)+.51*(chop.g-.41),0.,1.);
  if(quality>.5&&depth<17.&&reach<1150.){
    vec2 caustic=bottom-.71*flow+vec2(.17,-.14)*clock+(ripple.rg-.5)*.65;
    float focus=textureLod(wave,caustic/34.,clamp(log2(max(1.,reach/221.)),.0,3.)).a;
    float threads=smoothstep(.18,.81,focus+.38*(ripple.a-.25));
    body*=1.+light*shoal*.57*(threads+.75*lace-.38)*(1.-smoothstep(450.,1150.,reach));
  }
  // Refracted breakers curl parallel to the beach. The first band breaks
  // offshore and leaves broken tongues of froth in the returning wash.
  // Beyond the swash, groups of longer waves curl over shallow reefs.
  float foam=0.;
  if(depth<15.||coast<147.){
    float slopeBed=clamp(gradient,.052,.66);
    float edge=mix(coast,min(160.,depth/slopeBed),.71*(1.-smoothstep(4.,15.,depth)));
    float shoreward=edge+13.*(reef.r-.5)+8.*(chop.b-.5)+4.*(ripple.b-.5);
    // Sheltered inlets have narrow swash. Windward shelves receive
    // wider sets, broken by gaps where darker water runs out to sea.
    float exposure=clamp(.34+.85*windSpeed+.35*storm+.34*(roll.b-.5),.32,1.);
    float runout=smoothstep(.36,.69,.62*reef.g+.38*sand.r+.16*(roll.g-.5));
    float breakerWidth=mix(81.,41.,rock)*exposure*(1.-.49*runout)+21.*storm;
    float breaking=1.-smoothstep(.18*breakerWidth,breakerWidth,shoreward);
    float cycles=shoreward*.247+clock*1.24+5.*(sand.r-.5)+3.*(reef.g-.5);
    float waveFront=sin(cycles)+.37*sin(1.47*cycles+5.*reef.r);
    float resolved=1.-smoothstep(3.2,15.,pixel);
    float surge=mix(.26,smoothstep(.28,1.06,waveFront),resolved);
    float comb=smoothstep(.34,.81,.53*chop.b+.34*roll.b+.13*reef.g+lace*.23);
    float wash=depth-1.67*(ripple.b-.5)-1.21*(reef.g-.5)-.65*waveFront*resolved;
    float beach=(1.-smoothstep(.1,3.1,wash))*(1.-smoothstep(19.,92.,edge));
    // Thin water reveals the sand below a breaking wave. Leave pockets
    // of clear water and a darker return flow between the white crests.
    vec3 wet=mix(vec3(.22,.24,.19),vec3(.42,.47,.38),zone.r);
    wet=mix(wet,vec3(.32,.195,.092),zone.g);
    wet=mix(wet,vec3(.083,.105,.107),rock);
    body=mix(body,wet*(ambient+.75*sunlight*light),beach*(.65-.4*lace));
    // The wash leaves a thin reflective sheet as the crest retreats.
    // Confine it to visible shallows; it never projects up a dry cliff.
    if(fidelityTier>1.5){
      float film=beach*(1.-rock)*(1.-surge*.83)*(1.-smoothstep(.35,3.6,pixel));
      body*=1.-.25*film;
      fresnel+=film*.38*(1.-fresnel);
    }
    float lacework=smoothstep(.14,.67,lace+.19*(reef.g-.5));
    foam=breaking*(.024+(.53+.41*lacework)*surge*comb+.18*lacework)
       +beach*(.06+.46*lacework+.17*chop.b);
    if(fidelityTier>1.5&&pixel<2.4){
      // A curling edge races ahead of the crest, then breaks into
      // narrow fingers around the remaining cells of retiring foam.
      float retreat=abs(wash-.53-.48*surge+.31*(chop.a-ripple.a));
      float rim=1.-smoothstep(.07,.33+.055*pixel,retreat);
      float tendril=smoothstep(.29,.77,ripple.a+.29*chop.a);
      foam+=beach*(.41*rim+.26*tendril*(1.-surge))*(1.-smoothstep(.41,2.4,pixel));
    }
    float outer=smoothstep(16.,51.,coast)*(1.-smoothstep(67.,147.,coast));
    outer*=(1.-smoothstep(13.,34.,depth))*exposure;
    float setWave=sin(.143*coast+.91*clock+3.7*(sand.g-.5)+1.61*runout+.41*waveFront);
    float crest=smoothstep(.61,1.02,setWave+.31*(reef.r-.5));
    float group=smoothstep(.29,.70,.48*chop.b+.29*roll.b+.23*wind.g);
    float broad=1.-smoothstep(7.,25.,pixel);
    body*=1.-outer*(1.-setWave*broad)*vec3(.18,.14,.09);
    foam+=outer*mix(.18,crest,broad)*group*(.31+.34*lacework);
    foam*=mix(.63,1.14,exposure)*(1.-.58*runout);
  }
  float whitecaps=smoothstep(.645,.913,.51*roll.b+.36*chop.b+.13*ripple.b+.09*(chop.r-.5));
  whitecaps*=windSpeed*(.24+.66*storm)*(.39+1.28*lace);
  float rippleBand=smoothstep(.45,.76,.55*reef.g+.45*chop.b);
  float surf=max(max(foam,whitecaps)*(1.-tidalSilt*(.992-.25*rippleBand)),.48*pierFoam);
  // The shore texture predates the quays. Shelter the two basins from
  // beach surf and darken the water at the walls, piers and moored hulls.
  vec2 port=p.xz-vec2(937.,1260.),marina=p.xz-vec2(-2020.,6860.);
  bool terminal=dot(port,port)<81000.;
  if(terminal||dot(marina,marina)<62500.){
    float wall,calm;
    if(terminal){
      float gap=min(min(abs(port.y+160.),abs(port.y+40.)),abs(port.y-130.));
      float dock=max(gap-11.,abs(port.x)-75.);
      float apron=max(abs(port.x-98.)-36.,abs(port.y)-190.);
      float quay=max(abs(port.x-59.)-10.5,abs(port.y+30.)-48.);
      vec2 cargo=port+vec2(12.,60.);
      float ship=length(vec2(max(abs(cargo.x)-46.,0.),cargo.y))-8.3+mooredShadow.x;
      vec2 tug=port+vec2(33.,142.4),launch=port-vec2(10.,112.6);
      float boats=min(length(vec2(max(abs(tug.x)-11.,0.),tug.y))-5.2+mooredShadow.y,
                      length(vec2(max(abs(launch.x)-9.,0.),launch.y))-4.85+mooredShadow.z);
      wall=min(min(dock,apron),min(quay,min(ship,boats)));
      calm=1.-smoothstep(0.,42.,max(abs(port.x-23.)-94.,abs(port.y)-181.));
    }else{
      float mooring=marina.y+74.;
      float gap=abs(mooring-49.*clamp(floor(mooring/49.+.5),0.,3.));
      float dock=max(abs(marina.x-95.)-51.,gap-3.);
      float apron=max(abs(marina.x-3.)-43.,abs(marina.y)-98.5);
      float outer=max(abs(marina.x-171.)-4.5,abs(marina.y-8.)-117.5);
      float inner=max(abs(marina.x-118.)-52.,abs(marina.y-121.)-4.5);
      wall=min(min(dock,apron),min(outer,inner));
      calm=1.-smoothstep(0.,23.,max(abs(marina.x-88.)-80.,abs(marina.y-7.)-104.));
    }
    float contact=1.-smoothstep(-.6,terminal?11.:7.,wall+5.*rough.x);
    body*=1.-.27*calm;
    if(terrainOcclusion){
      body*=1.-.73*contact;
      reflection*=1.-.53*contact;
    }
    surf=surf*(1.-.92*calm)+contact*.13*lace;
  }
  // Project the flight deck onto the water. The hull casts a separate
  // short reflection and a broken line of wash, with no underway wake.
  vec2 carrierXZ=p.xz-vec2(${carrier.x.toFixed(1)},${carrier.z.toFixed(1)});
  float structure=max(enclosure,bridgeWater);
  if(carrierVisible)structure=max(structure,1.-smoothstep(255.,555.,max(abs(carrierXZ.x),abs(carrierXZ.y))));
  if(carrierVisible&&abs(carrierXZ.x)<276.&&abs(carrierXZ.y)<${(carrier.halfLength+222).toFixed(1)}){
    float side=carrierSide(carrierXZ);
    float contact=1.-smoothstep(0.,19.,side);
    vec2 deck=carrierXZ+sun.xz*(${carrier.y.toFixed(1)}/max(.1,sun.y));
    float edge=mix(35.,41.,smoothstep(-1.,1.,deck.x));
    edge=deckScale*mix(edge,25.,smoothstep(94.,147.,abs(deck.y)/deckScale));
    float shade=1.-smoothstep(-1.,4.,max(abs(deck.x)-edge,abs(deck.y)-${carrier.halfLength.toFixed(1)}));
    if(terrainOcclusion)body*=1.-.72*contact;
    if(terrainShadows){
      body*=1.-.61*shade*light;
      light*=1.-.94*shade;
    }
    // In the reflected ray's horizontal projection, find the closest
    // hull station, stopping at the deck height. Distort it with waves.
    vec2 aim=ray.xz/max(.12,rayY);
    vec2 weighted=aim*vec2(1.,.018);
    float height=clamp(-dot(weighted,carrierXZ)/max(.001,dot(weighted,aim)),0.,19.);
    float steel=1.-smoothstep(-2.,4.,carrierSide(carrierXZ+height*aim)-height*.38*deckScale);
    if(terrainReflections)reflection=mix(reflection,vec3(.048,.064,.078)*(.46+.46*light),steel*.91);
    float froth=1.-smoothstep(.21,3.1,abs(side+2.5*(chop.b-.5)+1.4*(ripple.r-.5)));
    surf=max(surf,froth*smoothstep(.26,.85,lace+.3*roll.b)*(.54+.29*storm));
  }
  // Curved Kelvin wakes, a shallow bow wave, reflected hull and a
  // turbulent central trail share the same velocity as each ferry.
  for(int i=0;i<5;i++){
    bool naval=i>=3;
    int j=max(0,i-3),k=min(2,i);
    vec4 path=naval?patrol[j]:ferries[k];
    vec2 diff=(p.xz-path.xy)*(naval?.776:1.);
    if(dot(diff,diff)>305000.||dot(path.zw,path.zw)<.5)continue;
    structure=max(structure,1.-smoothstep(12800.,256000.,dot(diff,diff)));
    vec2 forward=path.zw,right=vec2(-forward.y,forward.x);
    float aft=-dot(diff,forward);
    float y=clamp(aft-36.,0.,475.);
    float x=abs(dot(diff,right)-(naval?0.:.5*curve[k]*y*y));
    float bow=smoothstep(-68.,-31.,aft);
    float width=mix(1.2,11.7,bow)*(1.-.27*smoothstep(46.,63.,aft));
    float underHull=(1.-smoothstep(width*.74,width+8.,x))*(1.-smoothstep(61.,73.,abs(aft)));
    if(terrainOcclusion){body*=1.-.74*underHull;reflection*=1.-.61*underHull;}
    vec2 mirror=diff-view.xz*12./max(.16,view.y)+rough*32.;
    float vessel=(1.-smoothstep(8.,19.,abs(dot(mirror,right))))*(1.-smoothstep(40.,57.,abs(dot(mirror,forward))));
    vec3 hull=naval?vec3(.094,.117,.135):vec3(.43,.48,.49);
    if(terrainReflections)reflection=mix(reflection,hull*(.31+.72*light),vessel*.65);
    float speed=naval?patrolPower[j]:ferryPower[k];
    if(speed<.001||aft< -72.)continue;
    // Narrow spray adheres to the rising stem, then splits into arms.
    // Use existing filtered wave channels for breakup, even at altitude.
    float frothed=clamp(.19+.72*lace+.33*ripple.b+.28*chop.b,.18,1.26);
    float churn=(chop.r-.5)*8.+(ripple.g-.5)*4.;
    float cap=1.-smoothstep(.3,3.5,abs(x-width+.44*churn));
    cap*=smoothstep(-71.,-61.,aft)*(1.-smoothstep(-35.,47.,aft));
    float v=x-10.-(aft+39.)*(.18+.091*speed)+churn;
    float ridge=abs(v);
    float vee=(1.-smoothstep(.96,6.+.033*y,ridge))*smoothstep(-55.,-25.,aft);
    float wake=(1.-smoothstep(8.,36.,ridge))*smoothstep(.24,.94,sin(v*.68+clock*2.1))*smoothstep(-21.,134.,aft);
    // Twin ribbons from the screws widen into one aerated trail.
    float plume=max(0.,aft-58.);
    float screw=abs(x-4.65-.02*plume+.41*churn);
    float trail=(1.-smoothstep(1.2,4.6+.078*plume,screw))*smoothstep(57.,67.,aft);
    float lightWater=trail*(1.-smoothstep(61.,500.,aft));
    body=mix(body,vec3(.22,.47,.49)*(.48+.52*light),lightWater*.56*speed);
    float foamline=(.82*cap+.57*vee+.88*trail+.24*wake)*frothed;
    surf=max(surf,foamline*speed*(1.-smoothstep(70.,min(500.,236.+280.*speed),aft)));
  }
  // Only trace where useful silhouettes are nearby. In open ocean,
  // the reflected clouds and horizon already describe the whole view.
  if(terrainWaterReflections&&structure>.01&&reach<2400.&&mu<.68){
    float focus=(1.-smoothstep(1250.,2400.,reach))*(1.-smoothstep(.4,.68,mu));
    float calm=(.88-.41*windSpeed)*(1.-.71*storm)*(1.-.74*min(surf,1.));
    vec4 detail=reflectedView(p,ray,structure*focus*calm);
    reflection=mix(reflection,detail.rgb,detail.a);
    fresnel+=detail.a*.22*(1.-fresnel);
  }
  vec3 lit=mix(body,reflection,fresnel)*(.83+.17*cloudLight);
  lit=mix(lit,(ambient+sunlight*light)*.64,min(1.,surf));
  // Spread highlight energy over the widening footprint as reflected
  // facets merge. Skip the two specular lobes where both are negligible.
  float spec=max(0.,dot(n,normalize(view+sun)));
  float glint=0.;
  if(spec>.82){
    float resolved=1.-.67*smoothstep(.65,22.,pixel);
    float power=mix(mix(1080.,501.,windSpeed),135.,storm)*resolved;
    float filterWidth=1./(1.+variance*power);
    glint=pow(spec,power*filterWidth)*1.96*resolved*filterWidth+.085*pow(spec,61.);
  }
  // A long broken reflection survives at altitude. Outside the streak
  // the broadest possible tail contributes less than .00003.
  float angular=dot(normalize(ray.xz+vec2(.0001)),normalize(sun.xz));
  if(angular>.90&&reach>320.&&storm<1.){
    float unresolved=smoothstep(320.,7800.,reach);
    float wakeSun=pow(angular,mix(577.,109.,windSpeed));
    float beam=wakeSun*exp(-abs(ray.y-sun.y)*6.7);
    float flakes=smoothstep(.29,.75,.51*roll.b+.24*wind.g+dot(current,vec2(.16,.09))+.35*(chop.b-.5));
    glint+=unresolved*beam*(.085+2.44*flakes*flakes)*(1.-storm);
  }
  lit+=sunlight*glint*light;
  // Continue the surface through both estuaries. The submerged channel
  // fades into the sea with depth, suppressing surf across the river mouth.
  vec2 estuary=min(abs(p.xz-vec2(14740.,2200.)),abs(p.xz-vec2(27240.,-16000.)));
  if(depth<21.&&max(estuary.x,estuary.y)<1280.){
    vec4 channel=textureLod(runoff,(p.xz-vec2(10187.5,-18412.5))/25600.,0.);
    if(channel.r>.014){
      float m=clamp(log2(max(1.,reach/840.)),0.,4.);
      vec2 climate=textureLod(earth,p.xz/24318.,m).rg;
      vec2 region=textureLod(earth,(p.xz+410.*(climate-.5))/3540.,m).rg;
      vec2 grit=textureLod(earth,p.xz/48.,m+1.).rg;
      vec2 grain=textureLod(earth,(p.xz+62.*(region-.5))/367.,m).rg;
      vec4 stream=glacialWater(p,view,normalize(sun+view),vec3(.84,skyLight.xy),
                               reach,channel,grain,grit,region.g);
      lit=mix(lit,stream.rgb,stream.a*(1.-smoothstep(0.,21.,depth)));
    }
  }
  gl_FragColor=vec4(atmosphere(lit,p),1.);
  #include <colorspace_fragment>
}
`;

import {createForest} from './forest.js';

// Shared with the native WebGPU terrain pass. Keep one elevation decode
// and one set of tessellation parameters for both backends.
export function elevationMap(){
  return loading??=loadRelief().catch(error=>{loading=null;throw error;});
}
export function terrainGrid(quality){
  return quality===0?rings(44,7,24):quality===2?rings(176,5,88):rings(128,6,64);
}
export function createTerrain(scene,noiseTex,maxAnisotropy=4){
  const reliefReady=elevationMap();
  if(!noiseTex){
    noiseTex=new T.Data3DTexture(new Uint8Array([0,0,0,255]),1,1,1);
    noiseTex.needsUpdate=true;
  }
  const stone=new T.Texture();
  const textureReady=typeof Image==='undefined'?Promise.resolve():skyImage('granite.png').then(img=>{
    stone.image=img;
    stone.wrapS=stone.wrapT=T.MirroredRepeatWrapping;
    stone.needsUpdate=true;
  });
  const survey=createSceneryStream();
  const regional=createRegionalMaterial();
  const uniforms={...craterUniforms,...survey.uniforms,...regional.uniforms};
  // A zero heading disables both hull and wake. Vector4 defaults to w=1,
  // which would paint a ship at the origin before any patrol is assigned.
  const emptyPath=()=>new T.Vector4(0,0,0,0);
  for(const [name,value] of Object.entries({
    sun:new T.Vector3(-.83,.52,-.4).normalize(),haze:new T.Color(0xc6dded),
    sunlight:new T.Color(1.14,1.03,.9),ambient:new T.Color(.38,.47,.59),
    zenith:new T.Color(0x174378),fog:.00004,base:1950,storm:0,cloud:.48,variable:0,
    gold:0,night:0,clock:0,quality:0,fidelityTier:2,halfSize:44,relief:null,runoff:null,breakers:null,cloudMap:noiseTex,
    terrainNormals:true,terrainMicro:false,terrainRoughness:false,terrainWear:true,
    terrainShadows:true,terrainOcclusion:true,terrainIndirect:true,
    terrainReflections:true,terrainTrace:true,terrainWaterReflections:false,
    ferries:[emptyPath(),emptyPath(),emptyPath()],curve:new T.Vector3(),
    ferryPower:new T.Vector3(),mooredShadow:new T.Vector3(),carrierVisible:false,
    patrol:[emptyPath(),emptyPath()],patrolPower:new T.Vector2(),
    bridgeDeck:new T.Vector4(),bridgeSpan:new T.Vector4(),spanShadow,
    biomes:makeMap(biomePixels(),biomeSize,false,false),districtSurvey:districtSurvey(),forestSurvey:forestSurveyMap(),
    graniteMap:stone,earth:earthDetail(),wave:seaDetail(),woods:foliage(),street:streetMap()
  }))uniforms[name]={value};
  function surface(name,geometry,vertexShader,fragmentShader){
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader}));
    mesh.name=name;
    mesh.frustumCulled=false;
    mesh.visible=false;
    scene.add(mesh);
    return mesh;
  }
  // Low and Ultra never draw the intermediate grid. Keep one compact
  // fallback and allocate the other grids on first use, once per tier.
  let medium,ultra;
  const lo=terrainGrid(0);
  const land=surface('Haldor Range',lo,landVertex,landFragment);
  // The targeting camera can look away from the pilot. Re-select the
  // index range before each view, including the return to the main pass.
  let activeCamera;
  land.onBeforeRender=(_renderer,_scene,camera)=>{
    if(camera===activeCamera)return;
    land.geometry.selectView(camera);
    activeCamera=camera;
  };
  const sea=surface('Open water',new T.PlaneGeometry(2,2,112,112),seaVertex,seaFragment);
  sea.material.side=T.DoubleSide;
  // When two surfaces resolve to the same far-depth bucket, the rock
  // directly above sea level should win. Submerged fragments are clipped.
  sea.material.polygonOffset=true;
  sea.material.polygonOffsetUnits=1;
  sea.renderOrder=-.5;
  land.renderOrder=-1;
  const forest=createForest(scene,uniforms,common+shadows+localSurface,baseGround);
  const tracks=wheelRuts(scene,uniforms,common,shadows);
  let filtering=0;
  let updateCoast,deckShip;
  const ready=Promise.all([reliefReady,textureReady]).then(([map])=>{
    updateCoast=coast(scene,ground,uniforms,common);
    levee(scene,ground,uniforms,common);
    uniforms.relief.value=map;
    uniforms.runoff.value=streamTexture;
    uniforms.breakers.value=breakerTexture;
    land.visible=sea.visible=true;
  });
  return {
    ready,elevation:uniforms.relief,streets:uniforms.street.value.image,
    useCarrier(ship){deckShip=ship},
    useWaterProbe(probe){Object.assign(uniforms,probe)},
    sceneryStats:survey.stats,
    async settleScenery(options){
      const [stats]=await Promise.all([survey.settle(options),regional.settle(options)]);
      return stats;
    },
    update(camera,time,weather,quality=1,tier=quality*2,flight,effects){
      survey.update(camera,time,tier,flight);
      regional.update(time,tier);
      uniforms.fidelityTier.value=tier;
      // Standalone views without overrides keep their original tier budgets.
      uniforms.terrainNormals.value=effects?.normals??true;
      uniforms.terrainMicro.value=effects?.normals??false;
      uniforms.terrainRoughness.value=effects?.roughness??false;
      uniforms.terrainWear.value=effects?.wear??true;
      uniforms.terrainShadows.value=effects?.shadows??true;
      uniforms.terrainOcclusion.value=effects?.occlusion??true;
      uniforms.terrainIndirect.value=effects?.indirect??true;
      uniforms.terrainReflections.value=effects?.reflections??true;
      uniforms.terrainTrace.value=effects?.reflections??quality>0;
      uniforms.terrainWaterReflections.value=effects?.waterReflections??tier>2;
      const desired=Math.min(maxAnisotropy,1<<tier);
      if(desired!==filtering){
        filtering=desired;
        for(const map of [stone,uniforms.street.value,uniforms.earth.value]){
          map.anisotropy=desired;
          if(map.image)map.needsUpdate=true;
        }
      }
      const elapsed=time-(weather.startTime||0);
      seekCraters(elapsed,camera.position);
      tracks(camera,elapsed,weather,flight,effects?.ruts??false,sortie,effects?.tracks??tier>=2);
      uniforms.variable.value=weather.variable||0;
      uniforms.night.value=weather.night||0;
      for(const k of ['sun','haze','sunlight','ambient','zenith','fog','base','cloud','storm','gold']){
        if(weather[k]!=null)uniforms[k].value=weather[k];
      }
      uniforms.quality.value=quality;
      uniforms.carrierVisible.value=!!deckShip?.visible;
      updateCoast?.(camera,time,weather);
      if(!uniforms.bridgeSpan.value.z&&scene.userData.crossingLayouts){
        const s=scene.userData.crossingLayouts.find(s=>s?.kind==='bridge');
        if(s){
          uniforms.bridgeDeck.value.set(s.origin.x,s.origin.z,s.forward.x,s.forward.z);
          uniforms.bridgeSpan.value.set(...s.spans,s.origin.y+s.height,0);
        }
      }
      uniforms.clock.value=time;
      uniforms.halfSize.value=quality===0?44:quality===2?176:128;
      land.geometry=quality===0?lo:quality===2?(ultra??=terrainGrid(2)):(medium??=terrainGrid(1));
      land.geometry.selectView(camera);
      activeCamera=camera;
      if(relief)forest(camera,time,weather,quality);
    }
  };
}
