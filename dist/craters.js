// Sparse deformation on the same 6.25 m lattice as the contact mesh.
// A 200 m page has one shared row and column on its far edges. A hit can
// touch at most four pages, so 60 impacts fit in 240 byte-addressed slots.
import * as T from './three.module.js';
import {crosswindEdge} from './field.js';

export const craterLimit=60;
// Resting debris only needs to recheck its footing after a stamp or seek.
export let craterRevision=0;
const step=6.25,cells=32,side=cells+1,width=side*16;
const pages=new Uint8Array(512*512),data=new Uint8Array(width*side*15*4);
const history=[],freeSlots=[];
let applied=0,slots=0,active=new Map();
const emptyRow=new Uint8Array(side*4).fill(128);
for(let i=1;i<emptyRow.length;i+=4)emptyRow[i]=0;
function texture(buffer,w,h,format,filter){
  const map=new T.DataTexture(buffer,w,h,format);
  map.minFilter=map.magFilter=filter;
  map.needsUpdate=true;
  return {value:map};
}
const bounds=new T.Vector4(1,1,0,0);
export const craterUniforms={
  craterBounds:{value:bounds},
  craterPages:texture(pages,512,512,T.RedFormat,T.NearestFilter),
  craterAtlas:texture(data,width,side*15,T.RGBAFormat,T.LinearFilter)
};

// Return metres of displacement, disturbance and the two slope components.
// The near geometry samples texel centres. Filtered pigment and slopes
// preserve the strike on distant rings with triangles wider than the hit.
export const craterShader=`
uniform vec4 craterBounds;
uniform sampler2D craterPages,craterAtlas;
vec4 craterSample(vec2 point){
  if(any(lessThan(point,craterBounds.xy))||any(greaterThan(point,craterBounds.zw)))return vec4(0.);
  vec2 page=floor(point/200.);
  int slot=int(texelFetch(craterPages,ivec2(page)&511,0).r*255.+.5)-1;
  if(slot<0)return vec4(0.);
  vec2 cell=vec2(ivec2(slot&15,slot>>4))*33.+.5+(point-page*200.)/6.25;
  vec4 v=textureLod(craterAtlas,cell/vec2(528.,495.),0.);
  return vec4((v.r*255.-128.)*.125,v.g,(v.ba*255.-128.)/96.);
}
float craterHeight(vec2 point){return craterSample(point).x;}
`;
const pageKey=(i,j)=>(i&511)+(j&511)*512;
const pixel=(slot,i,j)=>4*((slot&15)*side+i+((slot>>4)*side+j)*width);
function delta(x,z){
  const slot=pages[pageKey(x>>5,z>>5)]-1;
  return slot<0?0:(data[pixel(slot,x&31,z&31)]-128)*.125;
}
// Match both triangles, including their diagonal. Avoid all page reads on
// the normal flight path, outside the area that actually took damage.
export function craterOffset(x,z){
  if(!applied||x<bounds.x||z<bounds.y||x>bounds.z||z>bounds.w)return 0;
  const u=x/step,v=z/step,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
  const l=delta(i+1,j),r=delta(i,j+1);
  return a+b<=1?l*a+r*b+delta(i,j)*(1-a-b)
    :delta(i+1,j+1)*(a+b-1)+l*(1-b)+r*(1-a);
}

const slope=(a,b)=>Math.min(255,Math.max(0,Math.round(128+(a-b)*48/step)));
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
    bounds.x=Math.min(bounds.x,hit.x-hit.radius-step);
    bounds.y=Math.min(bounds.y,hit.z-hit.radius-step);
    bounds.z=Math.max(bounds.z,hit.x+hit.radius+step);
    bounds.w=Math.max(bounds.w,hit.z+hit.radius+step);
    for(const [key,points] of hit.parts){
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
      data[k]=Math.max(floor,Math.min(156,data[k]+height));
      data[k+1]=Math.max(data[k+1],shade);
    }
    dirty.add(key);
  }
  active=next;
  // After combining overlapping hits, differentiate the resulting surface.
  // Include an extra texel outside each page for seamless linear filtering.
  for(const key of dirty){
    const slot=pages[key]-1;
    if(slot<0)continue;
    const x=(key&511)*cells,z=(key>>9)*cells;
    for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
      const k=pixel(slot,i,j),u=x+i,v=z+j;
      if(i===cells||j===cells){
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
  if(remapped)craterUniforms.craterPages.value.needsUpdate=true;
  if(dirty.size)craterUniforms.craterAtlas.value.needsUpdate=true;
}
export function resetTerrain(){
  history.length=0;
  bake(0);
}
export function seekCraters(time){
  let n=history.length;
  while(n&&history[n-1].time>time+.0001)n--;
  if(n!==applied)bake(n);
}

// Preserve both runway clearways, including a guard wider than a contact
// triangle so a crater on the boundary cannot sink a taxi lane.
const protectedGround=(x,z)=>Math.abs(x-2000)<720&&Math.abs(z)<2110||crosswindEdge(x,z)<10;
const clamp=t=>Math.min(1,Math.max(0,t));
const ridge=(d,centre,span)=>clamp(1-((d-centre)/span)**2)**2;
function nominalRadius(blast,store){
  const factor=store==='bombGlide'?1.07:store==='missileLite'||store==='rocketPod'?.92:1;
  return Math.max(11,Math.min(86,blast*factor));
}
// A glancing airframe can plough past the blast. Include the diagonal
// of one contact triangle when looking up nearby building foundations.
export function craterReach(blast,store){
  const r=nominalRadius(blast,store);
  return (store==='aircraft'?Math.min(86,2.1*r):r)+step*Math.SQRT2;
}
export function stampCrater(baseGround,p,blast,time,store,velocity){
  if(!p||![p.x,p.y,p.z,blast,time].every(Number.isFinite)||blast<=0)return false;
  const {x,z}=p;
  if(Math.abs(x)>1e7||Math.abs(z)>1e7||protectedGround(x,z))return false;
  const y=baseGround(x,z);
  const gap=p.y-y-craterOffset(x,z);
  if(!(y>0)||Math.abs(gap)>Math.min(45,blast))return false;
  const glide=store==='bombGlide',light=store==='missileLite'||store==='rocketPod';
  const aircraft=store==='aircraft',size=nominalRadius(blast,store);
  // Roof and tree contacts transfer less energy to the soil. Keep the
  // weapon's full 3D damage radius for the objects it actually struck.
  const coupling=1-clamp((gap-.5)/(.6*size));
  if(!coupling)return false;
  const dx=(baseGround(x+9,z)-baseGround(x-9,z))/18;
  const dz=(baseGround(x,z+9)-baseGround(x,z-9))/18;
  const grade=Math.hypot(dx,dz),steep=clamp(grade);
  let tx=0,tz=0,skid=0;
  if(aircraft&&velocity){
    const {x:vx,y:vy,z:vz}=velocity;
    const speed=Math.hypot(vx,vy,vz),horizontal=Math.hypot(vx,vz);
    if(horizontal>0&&Number.isFinite(speed)){
      tx=vx/horizontal;tz=vz/horizontal;
      const normal=clamp((vx*dx+vz*dz-vy)/(speed*Math.hypot(1,grade)));
      skid=(1-normal)*horizontal/speed;
    }
  }
  const radius=Math.min(86,size*(1+1.1*skid))*coupling;
  const across=Math.max(11,size*(1-.35*skid))*coupling;
  const ratio=aircraft?.17-.095*skid:store==='rocketPod'?.094:light?.125:blast<22?.163:glide?.224:.208;
  const depth=Math.min(15.75,size*ratio*(1+.24*steep))*coupling**2;
  if(depth<.0625)return false;
  const phase=x*.113+z*.237+time*.74,parts=new Map();
  // Include one sample for the slope stencil and one for the adjoining
  // page's filtering gutter. Even at max yield this span is under 200 m.
  const reach=radius+2*step;
  for(let i=Math.floor((x-reach)/200);i<=(x+reach)/200;i++)
    for(let j=Math.floor((z-reach)/200);j<=(z+reach)/200;j++)
      parts.set(pageKey(i,j),[]);
  let touched=false;
  // Fade small features out when the contact mesh cannot resolve them.
  const relief=clamp((radius/step-3)/4);
  // Shorten the cut across a steep face and throw more rock downhill.
  // Alternate angular harmonics break up the excavated lip and ejecta.
  for(let j=Math.ceil((z-radius)/step);j<=(z+radius)/step;j++){
    for(let i=Math.ceil((x-radius)/step);i<=(x+radius)/step;i++){
      const u=i*step,v=j*step,a=u-x,b=v-z;
      if(a*a+b*b>=radius*radius||protectedGround(u,v))continue;
      const angle=Math.atan2(b,a),rise=(a*dx+b*dz)/Math.max(1,grade);
      const debris=Math.sin(angle*5+phase)+.62*Math.sin(angle*9-phase*1.1);
      // Compress the cross-track and aft axes into a rounded entry
      // pit. Forward momentum carries the trench and its lip downrange.
      const along=Math.max(0,a*tx+b*tz);
      const t=skid?Math.sqrt((a*a+b*b-along*along+.44*rise*rise)/(across*across)+(along/radius)**2)
        :Math.sqrt(a*a+b*b+.44*rise*rise)/radius;
      const d=t*(1.08+.047*debris);
      if(d>=1)continue;
      const h=baseGround(u,v);
      if(h<=0)continue;
      const bowl=clamp(1-(d/.69)**2)**1.42;
      const lip=ridge(d,.728,.235);
      const lift=lip*(.174+.044*debris-.096*rise/radius);
      // Failed sections of the rim leave an inward bench and shed a fan
      // of spoil out over the apron. Keep these aligned along each ray.
      const failure=clamp(.26+.48*Math.cos(3*angle-phase)+.19*debris-.45*rise/radius);
      const breach=lift*failure*.84;
      const bench=.102*failure*ridge(d,.55+.035*debris,.152);
      const fan=.069*failure*ridge(d,.864,.136);
      // Coarse fallback collects at the foot of the wall. Leave the
      // centre clear so the deepest contact still reflects weapon yield.
      const talus=.076*ridge(d,.318+.052*debris,.175)*(.72+.28*Math.sin(4*angle+phase));
      // Interrupted radial flutes carry darker fines through the lip.
      // Their branching tips taper away before the edge of the apron.
      const ray=Math.sin(7*angle+phase+1.4*debris);
      const fork=Math.sin(11*angle-phase+2.6*d);
      const flute=clamp(.31+.47*ray+.32*fork)*ridge(d,.78,.22);
      const reliefHeight=relief*(bench+talus+fan-breach);
      const height=Math.round(8*depth*(lift-bowl*(1+.17*rise/radius)+reliefHeight));
      const stain=(1-d*d)*(1-.18*d)+relief*(1.9*fan-.8*talus+.48*breach+.25*flute-.075*lip);
      const shade=Math.round(255*clamp(stain)*coupling);
      const floor=Math.max(0,128-Math.floor(Math.max(0,h-.125)*8));
      parts.get(pageKey(i>>5,j>>5)).push([i&31,j&31,height,shade,floor]);
      touched=true;
    }
  }
  if(!touched)return false;
  while(history.length&&history.at(-1).time>time)history.pop();
  history.push({x,z,time,radius,parts});
  if(history.length>craterLimit)history.shift();
  bake(history.length);
  return true;
}
