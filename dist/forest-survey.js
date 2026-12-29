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
for(const [index,site] of scenerySites.entries()){
  const map=sources[site.name];
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const n=map[j*N+i],kind=n>>5,h=n&31;
    const k=4*(j*width+index*N+i);
    pixels[k]=round(255*stocking[kind]*(.70+.30*min(1,h/15)));
    pixels[k+1]=round(h*255/31);
    pixels[k+2]=round(255*broadleaf[kind]);
    // Carry cultivated area on the same fetch. Linear filtering on the
    // coverage mask leaves soft field margins at the resolution limit.
    pixels[k+3]=kind===3?255:0;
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
  for(let i=0;i<scenerySites.length;i++){
    const s=scenerySites[i];
    if(abs(x-s.x)<s.size*.5+pad&&abs(z-s.z)<s.size*.5+pad)return i;
  }
  return -1;
}
function filtered(k,fx,fy){
  const j=k+4*width;
  return ((pixels[k]*(1-fx)+pixels[k+4]*fx)*(1-fy)
        +(pixels[j]*(1-fx)+pixels[j+4]*fx)*fy)/255;
}
export function sampleForest(x,z,out={},index=forestSite(x,z),stand=.5,grove=.5){
  const s=scenerySites[index],dx=s?x-s.x:Infinity,dz=s?z-s.z:Infinity;
  const d=(s?s.size*.5:0)-max(abs(dx),abs(dz));
  if(d<=0){
    out.weight=out.stock=out.height=out.leaf=0;
    return out;
  }
  // Let existing 311 m stand and 109 m grove noise bend coarse class
  // boundaries. No new random seeds, geometry or extra texture reads.
  const cell=s.size/N,warp=max(0,cell-40)*.84,fade=max(800,s.size/16);
  const u=max(0,min(N-1,(dx+warp*(stand-.5))/cell+N*.5-.5));
  const v=max(0,min(N-1,(dz+warp*(grove-.5))/cell+N*.5-.5));
  const i=min(N-2,floor(u)),j=min(N-2,floor(v)),k=4*(j*width+N*index+i);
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
  const barren=(1-smooth(.15,.65,stand.stock))*(1-smooth(390,1080,y));
  const bank=1-smooth(155,420,y);
  stand.weight*=1-barren*(.31+.11*(1-smooth(.24,2.35,grade))+.19*bank);
  stand.height=max(stand.height,barren*(10+7*bank));
}

export const forestSurveyGLSL=`
uniform sampler2D forestSurvey;
// The footprint can expand by orders of magnitude at a grazing angle.
// Inset both edges by half a texel of the coarser mip to keep unrelated
// surveys from bleeding together. Weight the border in world metres.
vec4 surveyedForest(vec2 xz,float footprint,vec2 grain,out float crops){
  crops=0.;
  vec2 q;
  float page,side;
  ${scenerySites.map(({x,z,size},i)=>`
  if(all(lessThan(abs(xz-vec2(${x}.,${z}.)),vec2(${size*.5}.)))){
    q=xz-vec2(${x}.,${z}.);page=${i}.;side=${size}.;
  }else`).join('')} return vec4(0.);
  float cell=side/${N}.;
  float lod=clamp(log2(max(1.,footprint/cell)),0.,5.);
  float pad=.5*exp2(ceil(lod))/${N}.;
  vec2 offset=max(0.,cell-40.)*.84*(grain-.5);
  vec2 uv=clamp(.5+(q+offset)/side,vec2(pad),vec2(1.-pad));
  uv.x=(uv.x+page)/${scenerySites.length}.;
  vec4 values=textureLod(forestSurvey,uv,lod);
  crops=values.a;
  float edge=side*.5-max(abs(q.x),abs(q.y));
  return vec4(values.rgb,smoothstep(0.,max(800.,side/16.),edge));
}
vec4 surveyedForest(vec2 xz,float footprint){
  float unused;
  return surveyedForest(xz,footprint,vec2(.5),unused);
}
vec4 valleyShelter(vec4 stand,float y,float grade,vec2 xz){
  if(stand.a==0.||any(greaterThan(abs(xz-vec2(${glacier.x}.,${glacier.z}.)),vec2(${glacier.size*.5}.))))return stand;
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
  // Dense mature conifers cast deeper shade. Low mixed woods have
  // more yellow-green foliage in the sunlit upper crown.
  vec3 hue=mix(vec3(.88,.96,1.09),vec3(1.36,1.20,.90),stand.b);
  return spruce*mix(vec3(1.),hue*(1.16-.29*stand.g),stand.a);
}
`;
