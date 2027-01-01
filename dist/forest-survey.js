// Ecological masks share the aerial surveys' bounds. A forest texel covers
// 40 m at Port Alder and 112 m across the longer Glacier Pass route.
// Decode classes BEFORE filtering. Interpolating class numbers would grow
// a strip of shrubs along every boundary between a field and a wood.
import {DataTexture,LinearFilter,LinearMipmapLinearFilter} from './three.module.js';
import {scenerySites} from './scenery-sites.js';
import {ALDER,GLACIER,N} from './scenery/forest-maps.js';

const {abs,min,max,floor,round}=Math;
export const glacierSurvey=scenerySites.findIndex(site=>site.name==='glacier');
const glacier=scenerySites[glacierSurvey];
const width=N*scenerySites.length,pixels=new Uint8Array(width*N*4);
// Bare, developed, grass, crops, scrub, evergreen, broadleaf, mixed.
// A mapped field in the source isn't necessarily a field in our world.
// These are recruitment probabilities, not placement permissions.
const stocking=[0,.04,.16,.055,.43,.98,.93,.96];
const broadleaf=[0,.35,.39,.56,.32,.035,.96,.46];
const sources={alder:ALDER,glacier:GLACIER};
// Decode the 256 possible class/height combinations once. Both views
// use native word order so copying a texel preserves its RGBA byte order.
const pages=scenerySites.map(({name,x,z,size},index)=>{
  const cell=size/N;
  return {name,x,z,half:size*.5,cell,warp:max(0,cell-40)*.84,fade:max(800,size/16),start:index*N};
});
{
  const palette=new Uint8Array(256*4);
  for(let n=0;n<256;n++){
    const kind=n>>5,h=n&31;
    palette[4*n]=round(255*stocking[kind]*(.70+.30*min(1,h/15)));
    palette[4*n+1]=round(h*255/31);
    palette[4*n+2]=round(255*broadleaf[kind]);
    // Filter the coverage mask to soften field margins.
    palette[4*n+3]=kind===3?255:0;
  }
  const colors=new Uint32Array(palette.buffer),atlas=new Uint32Array(pixels.buffer);
  for(const {name,start} of pages){
    const map=sources[name];
    for(let j=0;j<N;j++){
      const row=j*width+start;
      for(let i=0;i<N;i++)atlas[row+i]=colors[map[j*N+i]];
    }
  }
}

export function forestSurveyMap(){
  const texture=new DataTexture(pixels,width,N);
  texture.magFilter=LinearFilter;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.generateMipmaps=texture.needsUpdate=true;
  return texture;
}

// Reject an entire placement tile before walking the roots. Reuse the
// same sample object for every candidate, including the distant groves.
export function forestSite(x,z,pad=0){
  for(let i=0;i<pages.length;i++){
    const s=pages[i];
    if(abs(x-s.x)<s.half+pad&&abs(z-s.z)<s.half+pad)return i;
  }
  return -1;
}
function filtered(k,fx,fy){
  const j=k+4*width;
  return ((pixels[k]*(1-fx)+pixels[k+4]*fx)*(1-fy)
        +(pixels[j]*(1-fx)+pixels[j+4]*fx)*fy)/255;
}
export function sampleForest(x,z,out={},index=forestSite(x,z),stand=.5,grove=.5){
  const s=pages[index],dx=s?x-s.x:Infinity,dz=s?z-s.z:Infinity;
  const d=(s?s.half:0)-max(abs(dx),abs(dz));
  if(d<=0){
    out.weight=out.stock=out.height=out.leaf=0;
    return out;
  }
  // Let existing 311 m stand and 109 m grove noise bend coarse class
  // boundaries. No new random seeds, geometry or extra texture reads.
  const {cell,warp,fade}=s;
  const u=max(0,min(N-1,(dx+warp*(stand-.5))/cell+N*.5-.5));
  const v=max(0,min(N-1,(dz+warp*(grove-.5))/cell+N*.5-.5));
  const i=min(N-2,floor(u)),j=min(N-2,floor(v)),k=4*(j*width+s.start+i);
  const fx=u-i,fy=v-j,t=min(1,d/fade);
  out.stock=filtered(k,fx,fy);
  out.height=filtered(k+1,fx,fy)*31;
  out.leaf=filtered(k+2,fx,fy);
  out.weight=t*t*(3-2*t);
  return out;
}

// Retain local saplings and openings within each surveyed stand. In
// particular, bare pixels may be ice or water in the donor landscape.
// The actual river, cliff, snowline and street clearances win in plantTile.
export function surveyedCover(thicket,stand){
  return thicket+.84*stand.weight*(stand.stock*(.73+.27*thicket)-thicket);
}
function smooth(a,b,x){
  const t=min(1,max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
// A barren donor pixel can represent glacial ice far above the source
// treeline. In our river valley, let local moisture and exposure reclaim
// sheltered benches. Keep the measured height of mature stands intact.
export function valleyShelter(stand,y,grade){
  if(stand.stock>=.65||y>=1080)return;
  const barren=(1-smooth(.15,.65,stand.stock))*(1-smooth(390,1080,y));
  const bank=1-smooth(155,420,y);
  stand.weight*=1-barren*(.31+.11*(1-smooth(.24,2.35,grade))+.19*bank);
  stand.height=max(stand.height,barren*(10+7*bank));
}

export const forestSurveyGLSL=`
uniform sampler2D forestSurvey;
// The two surveys share a horizontal seam. A continuous guard band avoids
// jumping a row of trees as the footprint crosses an integer mip level.
vec4 surveyedForest(vec2 xz,float footprint,vec2 grain,out float crops){
  crops=0.;
  vec2 q;
  float page,side;
  ${scenerySites.map(({x,z,size},i)=>`
  if(all(lessThan(abs(xz-vec2(${x}.,${z}.)),vec2(${size*.5}.)))){
    q=xz-vec2(${x}.,${z}.);page=${i}.;side=${size}.;
  }else`).join('')} return vec4(0.);
  float cell=side/${N}.;
  float span=footprint/cell;
  float lod=log2(clamp(span,1.,32.));
  // Half a texel at the coarser mip is at most one footprint, capped
  // at 16 base texels for mip 5. The texture clamps vertically itself.
  float pad=clamp(span,.5,16.)/${N}.;
  vec2 offset=max(0.,cell-40.)*.84*(grain-.5);
  vec2 uv=.5+(q+offset)/side;
  uv.x=(clamp(uv.x,pad,1.-pad)+page)/${scenerySites.length}.;
  vec4 values=textureLod(forestSurvey,uv,lod);
  float edge=side*.5-max(abs(q.x),abs(q.y));
  float weight=smoothstep(0.,max(800.,side/16.),edge);
  crops=values.a*weight;
  return vec4(values.rgb,weight);
}
vec4 surveyedForest(vec2 xz,float footprint){
  float unused;
  return surveyedForest(xz,footprint,vec2(.5),unused);
}
vec4 valleyShelter(vec4 stand,float y,float grade,vec2 xz){
  if(stand.a==0.||stand.r>=.65||y>=1080.||any(greaterThan(abs(xz-vec2(${glacier.x}.,${glacier.z}.)),vec2(${glacier.size*.5}.))))return stand;
  float barren=(1.-smoothstep(.15,.65,stand.r))*(1.-smoothstep(390.,1080.,y));
  float bank=1.-smoothstep(155.,420.,y);
  stand.a*=1.-barren*(.31+.11*(1.-smoothstep(.24,2.35,grade))+.19*bank);
  stand.g=max(stand.g,barren*(10.+7.*bank)/31.);
  return stand;
}
float surveyedCover(float thicket,vec4 stand){
  return mix(thicket,stand.r*(.73+.27*thicket),.84*stand.a);
}
vec3 surveyedTint(vec3 spruce,vec4 stand){
  if(stand.a==0.)return spruce;
  // Skylight fills the shade in tall, closed stands. Preserve warmer
  // sunlit gaps in open woodland even when its tallest trees are old.
  float closure=stand.r*stand.g;
  vec3 hue=mix(vec3(.91,.98,1.04),vec3(1.27,1.16,.88),stand.b);
  vec3 light=vec3(1.14,1.14,1.07)-vec3(.39,.31,.13)*closure;
  return spruce*mix(vec3(1.),hue*light,stand.a);
}
`;
