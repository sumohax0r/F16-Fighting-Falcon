// Sparse deformation on the same 6.25 m lattice as the contact mesh.
// A 200 m page has one shared row and column on its far edges. A hit can
// touch at most four pages, so solo rewind fits in 240 byte-addressed slots.
import * as T from './three.module.js';
import {crosswindEdge} from './field.js';
import {step,pageKey,sampleCrater,cutHeight,craterProfile} from './crater-profile.js';
export {craterReach} from './crater-profile.js';

export const craterLimit=60;
// Resting debris only needs to recheck its footing after a stamp or seek.
export let craterRevision=0;
const cells=32,side=cells+1,width=side*16;
const pageCount=512*512,soloSlots=craterLimit*4,matchSlots=960;
let pages,data,match;
const history=[],freeSlots=[];
let applied=0,slots=0,active=new Map();
const emptyRow=new Uint8Array(side*4).fill(128);
for(let i=1;i<emptyRow.length;i+=4)emptyRow[i]=0;
function texture(buffer,w,h,format,filter){
  const map=new T.DataTexture(buffer,w,h,format);
  map.minFilter=map.magFilter=filter;
  map.needsUpdate=true;
  return map;
}
const bounds=new T.Vector4(1,1,0,0);
export const craterUniforms={
  craterBounds:{value:bounds},
  craterPages:{value:null},craterAtlas:{value:null}
};
// Keep the shared uniform objects bound on roads and terrain. Only a match
// with more than 240 damaged pages needs a second address byte and a larger
// atlas. Even then the longest texture edge is 1,980 texels.
function allocate(capacity){
  const {craterPages,craterAtlas}=craterUniforms;
  craterPages.value?.dispose();
  craterAtlas.value?.dispose();
  const wide=capacity>soloSlots,height=side*capacity/16;
  pages=new Uint8Array(pageCount*(wide?2:1));
  data=new Uint8Array(width*height*4);
  craterPages.value=texture(pages,512,512,wide?T.RGFormat:T.RedFormat,T.NearestFilter);
  craterAtlas.value=texture(data,width,height,T.RGBAFormat,T.LinearFilter);
}
allocate(soloSlots);

// Return metres of displacement, disturbance and the two slope components.
// The near geometry samples texel centres. Filtered pigment and slopes
// preserve the strike on distant rings with triangles wider than the hit.
export const craterShader=`
uniform vec4 craterBounds;
uniform sampler2D craterPages,craterAtlas;
vec4 craterSample(vec2 point){
  if(any(lessThan(point,craterBounds.xy))||any(greaterThan(point,craterBounds.zw)))return vec4(0.);
  vec2 page=floor(point/200.);
  ivec2 id=ivec2(texelFetch(craterPages,ivec2(page)&511,0).rg*255.+.5);
  int slot=id.x+256*id.y-1;
  if(slot<0)return vec4(0.);
  vec2 cell=vec2(ivec2(slot&15,slot>>4))*33.+.5+(point-page*200.)/6.25;
  vec4 v=textureLod(craterAtlas,cell/vec2(textureSize(craterAtlas,0)),0.);
  return vec4((v.r*255.-128.)*.125,v.g,(v.ba*255.-128.)/96.);
}
float craterHeight(vec2 point){return craterSample(point).x;}
`;
const pixel=(slot,i,j)=>4*((slot&15)*side+i+((slot>>4)*side+j)*width);
function matchSample(x,z){
  return match.tiles.get(pageKey(x>>5,z>>5))?.samples[(x&31)+(z&31)*cells]??128;
}
function delta(x,z){
  if(match)return ((matchSample(x,z)&255)-128)*.125;
  const slot=pages[pageKey(x>>5,z>>5)]-1;
  return slot<0?0:(data[pixel(slot,x&31,z&31)]-128)*.125;
}
// Match both triangles, including their diagonal. Avoid all page reads on
// the normal flight path, outside the area that actually took damage.
export function craterOffset(x,z){
  if(!applied||x<bounds.x||z<bounds.y||x>bounds.z||z>bounds.w)return 0;
  return sampleCrater(x,z,delta);
}

const slope=(a,b)=>Math.min(255,Math.max(0,Math.round(128+(a-b)*48/step)));
// Differentiate the combined surface. Include the next page's first row
// and column so linear filtering stays seamless, even at a cache boundary.
function finishPage(key,slot,tile){
  const x=(key&511)*cells,z=(key>>9)*cells;
  for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
    const k=pixel(slot,i,j),u=x+i,v=z+j;
    if(tile){
      const sample=i===cells||j===cells?matchSample(u,v):tile.samples[i+j*cells];
      data[k]=sample&255;data[k+1]=sample>>8;
      data[k+2]=data[k+3]=128;
    }else if(i===cells||j===cells){
      const source=pages[pageKey(u>>5,v>>5)]-1;
      if(source<0)continue;
      const next=pixel(source,u&31,v&31);
      data[k]=data[next];data[k+1]=data[next+1];
    }
    if(!data[k+1])continue;
    data[k+2]=slope(delta(u-1,v),delta(u+1,v));
    data[k+3]=slope(delta(u,v-1),delta(u,v+1));
  }
}
function extendBounds({x,z,radius}){
  bounds.x=Math.min(bounds.x,x-radius-step);
  bounds.y=Math.min(bounds.y,z-radius-step);
  bounds.z=Math.max(bounds.z,x+radius+step);
  bounds.w=Math.max(bounds.w,z+radius+step);
}
function bake(count){
  craterRevision++;
  applied=count;
  if(!count){
    for(const key of active.keys())pages[key]=0;
    active.clear();freeSlots.length=slots=0;
    bounds.set(1,1,0,0);
    return;
  }
  bounds.set(Infinity,Infinity,-Infinity,-Infinity);
  // Each page holds an ordered list of immutable strike fragments. Reuse
  // the existing composite while that sequence stays intact, even when
  // the oldest impact expires or the flight clock moves backwards.
  const next=new Map(),dirty=new Set();
  for(let n=0;n<count;n++){
    const hit=history[n];
    extendBounds(hit);
    for(const [key,{points}] of hit.parts){
      if(!next.has(key))next.set(key,[]);
      next.get(key).push(points);
    }
  }
  let remapped=false;
  for(const key of active.keys())if(!next.has(key)){
    freeSlots.push(pages[key]);
    pages[key]=0;
    remapped=true;
  }
  for(const [key,parts] of next){
    const old=active.get(key);
    const append=old&&old.length<=parts.length&&old.every((part,i)=>part===parts[i]);
    if(append&&old.length===parts.length)continue;
    if(!old){
      pages[key]=freeSlots.pop()||++slots;
      remapped=true;
    }
    const slot=pages[key]-1;
    // Overlapping cuts saturate at the dry floor and cannot be undone
    // by subtraction. Rebuild only those pages that lost a fragment.
    if(!append)for(let j=0;j<side;j++)data.set(emptyRow,pixel(slot,0,j));
    for(let n=append?old.length:0;n<parts.length;n++)for(const [i,j,height,shade,floor] of parts[n]){
      const k=pixel(slot,i,j);
      data[k]=cutHeight(data[k],height,floor);
      data[k+1]=Math.max(data[k+1],shade);
    }
    dirty.add(key);
  }
  active=next;
  for(const key of dirty)finishPage(key,pages[key]-1);
  if(remapped)craterUniforms.craterPages.value.needsUpdate=true;
  if(dirty.size)craterUniforms.craterAtlas.value.needsUpdate=true;
}

function bindTile(tile,id){
  tile.id=id;
  if(pages.length===pageCount)pages[tile.key]=id;
  else{
    pages[tile.key*2]=id&255;
    pages[tile.key*2+1]=id>>8;
  }
}
// Match time runs independently of each pilot's flight clock. Merge each
// cut once into 2 KiB per damaged page (low byte height, high byte stain).
// Collision, slopes and new impacts always see the full match surface.
function stampMatch(hit){
  craterRevision++;
  if(!applied)bounds.set(Infinity,Infinity,-Infinity,-Infinity);
  applied++;
  extendBounds(hit);
  let remapped=false,changed=false;
  for(const [key,{i,j,points}] of hit.parts){
    let tile=match.tiles.get(key);
    if(!tile){
      if(match.tiles.size===soloSlots){
        const old=data;
        allocate(matchSlots);
        data.set(old);
        for(const t of match.tiles.values())bindTile(t,t.id);
      }
      tile={key,i,j,id:0,distance:0,samples:new Uint16Array(cells*cells).fill(128)};
      match.tiles.set(key,tile);
      if(match.tiles.size<=matchSlots){
        bindTile(tile,match.tiles.size);
        remapped=true;
      }else match.pending=true;
    }
    for(const [u,v,height,shade,floor] of points){
      const k=u+v*cells,old=tile.samples[k];
      const h=cutHeight(old&255,height,floor);
      tile.samples[k]=h|(Math.max(shade,old>>8)<<8);
    }
  }
  for(const key of hit.parts.keys()){
    const tile=match.tiles.get(key);
    if(!tile.id)continue;
    finishPage(key,tile.id-1,tile);
    changed=true;
  }
  if(remapped)craterUniforms.craterPages.value.needsUpdate=true;
  if(changed)craterUniforms.craterAtlas.value.needsUpdate=true;
}

// When even the larger atlas fills, keep the closest pages. Coalesce all
// new strikes from a catch-up frame and keep slots for unchanged pages.
function pageMatch(position){
  if(!position||match.tiles.size<=matchSlots)return;
  const x=Math.floor(position.x/200),z=Math.floor(position.z/200);
  if(!match.pending&&match.x===x&&match.z===z)return;
  match.x=x;match.z=z;match.pending=false;
  const tiles=Array.from(match.tiles.values());
  for(const t of tiles)t.distance=(t.i-x)**2+(t.j-z)**2;
  tiles.sort((a,b)=>a.distance-b.distance);
  const vacant=[];
  for(let n=matchSlots;n<tiles.length;n++){
    const t=tiles[n];
    if(t.id){vacant.push(t.id);bindTile(t,0)}
  }
  if(!vacant.length)return;
  for(let n=0;n<matchSlots;n++){
    const t=tiles[n];
    if(t.id)continue;
    bindTile(t,vacant.pop());
    finishPage(t.key,t.id-1,t);
  }
  craterUniforms.craterPages.value.needsUpdate=true;
  craterUniforms.craterAtlas.value.needsUpdate=true;
}
export function setMatchCraters(enabled){
  if(!!enabled===!!match)return;
  resetTerrain();
  if(enabled)match={tiles:new Map()};
}
export function resetTerrain(){
  if(match){
    match=null;
    if(pages.length>pageCount)allocate(soloSlots);
    else pages.fill(0);
  }
  history.length=0;
  bake(0);
}
export function seekCraters(time,position){
  if(match)return pageMatch(position);
  let n=history.length;
  while(n&&history[n-1].time>time+.0001)n--;
  if(n!==applied)bake(n);
}

// Preserve both runway clearways, including a guard wider than a contact
// triangle so a crater on the boundary cannot sink a taxi lane.
const protectedGround=(x,z)=>Math.abs(x-2000)<720&&Math.abs(z)<2110||crosswindEdge(x,z)<10;
export function stampCrater(baseGround,p,blast,time,store,velocity){
  const hit=craterProfile(baseGround,craterOffset,p,blast,time,store,velocity,protectedGround);
  if(!hit)return false;
  if(match){stampMatch(hit);return true}
  while(history.length&&history.at(-1).time>time)history.pop();
  history.push(hit);
  if(history.length>craterLimit)history.shift();
  bake(history.length);
  return true;
}
