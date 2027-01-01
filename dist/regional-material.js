// These four surveys supply colour and texture where the local, streamed
// pages run out. Keep them out of the loading meter and the smallest tier.
import {Texture,LinearMipmapLinearFilter} from './three.module.js';

async function decode(side,signal){
  const url=side===2048?'./scenery/v1/regions.webp':'./scenery/v1/regions-small.webp';
  const response=await fetch(new URL(url,import.meta.url),{priority:'low',signal});
  if(!response.ok)throw new Error('Regional imagery unavailable');
  return createImageBitmap(await response.blob(),{colorSpaceConversion:'none'});
}
export function createRegionalMaterial(load=decode){
  const uniforms={regionMap:{value:null},regionStrength:{value:0}};
  let request,side=0,previous,pending,retry=0;
  function update(time,tier){
    if(load===decode&&typeof createImageBitmap!=='function')return;
    const dt=Math.min(.1,Math.max(0,time-(previous??time)));
    previous=time;
    const size=tier>=3?2048:tier>0?1024:0;
    if(side!==size){
      side=size;
      request?.abort();
      pending=request=null;
      retry=0;
      const map=uniforms.regionMap.value;
      if(map){
        map.dispose();
        map.image.close();
        uniforms.regionMap.value=null;
      }
      uniforms.regionStrength.value=0;
    }
    if(!side)return;
    if(uniforms.regionMap.value){
      uniforms.regionStrength.value=Math.min(1,uniforms.regionStrength.value+dt*1.4);
      return;
    }
    if(pending||performance.now()<retry)return;
    const controller=request=new AbortController();
    const timer=setTimeout(()=>controller.abort(),11000);
    pending=load(size,controller.signal).then(image=>{
      if(controller.signal.aborted||image.width!==size||image.height!==size){
        image.close();
        throw new Error('Regional imagery superseded or invalid');
      }
      const texture=new Texture(image);
      texture.flipY=false;
      texture.minFilter=LinearMipmapLinearFilter;
      texture.needsUpdate=true;
      uniforms.regionMap.value=texture;
    }).catch(()=>{
      if(request===controller)retry=performance.now()+30000;
    }).finally(()=>{
      clearTimeout(timer);
      if(request===controller)pending=request=null;
    });
  }
  async function settle({timeout=3500}={}){
    if(pending){
      let timer;
      await Promise.race([pending,new Promise(resolve=>timer=setTimeout(resolve,timeout))]);
      clearTimeout(timer);
    }
    if(uniforms.regionMap.value)uniforms.regionStrength.value=1;
  }
  return {uniforms,update,settle};
}

export const regionalGLSL=`
uniform sampler2D regionMap;
uniform float regionStrength;
vec3 regionalColour(vec3 p,float footprint,vec4 zone,vec2 climate,vec2 patches){
  // Mirror within a quadrant. Warp the boundaries in world space so the
  // same tree line does not return along a ruler-straight seam.
  // Let the strata shift with altitude on steep slopes. Keep the
  // horizontal projection of fields down in the valley.
  vec2 q=mat2(.883,.469,-.469,.883)*p.xz+2880.*(climate-.5)+310.*(patches-.5)
        +vec2(.23,-.17)*max(0.,p.y-190.);
  vec2 uv=1.-abs(mod(q/22528.+vec2(.46,.81),2.)-1.);
  float width=float(textureSize(regionMap,0).x)*.5;
  float lod=clamp(log2(max(1.,footprint*width/22528.)),0.,4.);
  // A full texel at the continuous level covers at least half a texel
  // of the coarser mip, without a jump when crossing a mip boundary.
  float pad=max(.0025,exp2(lod)/width);
  uv=.5*clamp(uv,vec2(pad),vec2(1.-pad));
  // Most of each island uses just one survey. Skip the colder layers
  // completely under the dry and equatorial cores.
  vec3 rgb=vec3(0.);
  if(max(zone.g,zone.r)<1.){
    float ice=max(zone.b,smoothstep(620.,1500.,p.y-650.*zone.a+
              240.*(climate.y-.5)+145.*(patches.x-.5)));
    if(ice<1.)rgb=textureLod(regionMap,uv,lod).rgb;
    if(ice>0.)rgb=mix(rgb,textureLod(regionMap,uv+.5,lod).rgb,ice);
  }
  if(zone.g>0.&&zone.r<1.)rgb=mix(rgb,textureLod(regionMap,uv+vec2(0.,.5),lod).rgb,zone.g);
  if(zone.r>0.)rgb=mix(rgb,textureLod(regionMap,uv+vec2(.5,0.),lod).rgb,zone.r);
  // Veins of darker soil and lighter, warmer windblown deposits vary
  // together over a few kilometres. Mid-grey remains neutral.
  float local=.58*(climate.x-.5)+.42*(patches.y-.5);
  vec3 response=vec3(1.09,1.07,1.04)+local*vec3(.36,.21,-.08);
  return clamp(vec3(128./255.)+(rgb-128./255.)*response,0.,1.);
}`;
