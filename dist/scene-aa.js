// Resolve only the scenery. The aircraft, optical sights, transparent effects
// and cockpit render later, so they never enter the colour history.
import * as T from './three.module.js';

// A water shader may sample the previous view while drawing the next one.
// History belongs to the current renderer and stays private to its GL context.
const histories=new WeakMap();
export const sceneHistory=renderer=>histories.get(renderer)??null;

// Keep comparisons on a single preset, including its cloud and shadow costs.
// No preference is saved and normal play uses the tier selected by Auto.
export function aaMode(tier,override=''){
  if(['off','spatial','temporal','msaa2','msaa4'].includes(override))return override;
  return tier>=3?'temporal':tier===2?'spatial':'off';
}

// Four rotated samples with zero mean, followed by their half-pixel partners.
// Both axes cover every eighth of a pixel and the camera transform is restored
// before drawing the rest of the flight.
const taps=[[-3,-1],[1,-3],[3,1],[-1,3],[5,7],[-7,5],[-5,-7],[7,-5]];

function target(w,h,temporal){
  const rt=new T.WebGLRenderTarget(w,h,{depthBuffer:false,count:temporal?2:1});
  if(temporal){
    // A single channel, one byte per pixel. Nearest prevents interpolating
    // foreground and mountains into a third unrelated depth.
    const depth=rt.textures[1];
    depth.format=T.RedFormat;
    depth.minFilter=depth.magFilter=T.NearestFilter;
  }
  return rt;
}

// A single pass, bounded by the active viewport. Never sample the stale
// strips at the sides when the adaptive scenery budget reduces resolution.
const vertexShader=`
void main(){gl_Position=vec4(position.xy,0.,1.);}
`;
const fragmentShader=`
uniform sampler2D sourceColor;
uniform vec2 pixelStep,activeArea;
uniform float detail;
#ifdef TEMPORAL
  layout(location=1) out highp vec4 depthRecord;
  uniform sampler2D sourceDepth,previousColor,previousDepth;
  uniform float historyWeight;
  uniform vec2 rangeZ;
  uniform vec4 viewRay;
  uniform mat4 previousClip;
#endif
vec4 fetchColor(vec2 at){
  vec2 edge=.5*pixelStep;
  return textureLod(sourceColor,clamp(at,edge,activeArea-edge),0.);
}
float luminance(vec4 c){
  // Include coverage so a silhouetted dark roof still counts as an edge.
  return dot(c,vec4(.21,.68,.11,.16));
}
void main(){
  vec2 at=gl_FragCoord.xy*pixelStep;
  vec4 center=fetchColor(at);
  #ifdef TEMPORAL
    float raw=textureLod(sourceDepth,at,0.).r;
    float z=rangeZ.x/((1.-raw)+raw*rangeZ.y);
    // Zero denotes sky. Log depth has a constant relative error across
    // the range of the camera, even when its near plane changes in flight.
    float packedZ=raw>=1.?0.:clamp((log2(z)+1.)/17.,1./255.,1.);
    depthRecord=vec4(packedZ,0.,0.,1.);
  #endif
  vec2 u=vec2(pixelStep.x,0.),v=vec2(0.,pixelStep.y);
  vec4 a=fetchColor(at-u),b=fetchColor(at+u);
  vec4 c=fetchColor(at-v),d=fetchColor(at+v);
  vec4 lo=min(center,min(min(a,b),min(c,d)));
  vec4 hi=max(center,max(max(a,b),max(c,d)));
  if(hi.a<.001){gl_FragColor=center;return;}
  vec4 avg=.25*(a+b+c+d);
  float l=luminance(center);
  float contrast=luminance(hi-lo);
  float edge=smoothstep(.022+.053*l,.12+.14*l,contrast);
  vec4 resolved=center;
  if(edge>.01){
    // Follow the edge to smooth stair steps without spreading a runway
    // stripe across its width. Soften isolated sub-pixel peaks separately.
    vec2 tangent=vec2(luminance(d-c),luminance(a-b));
    tangent*=.78/max(.018,max(abs(tangent.x),abs(tangent.y)));
    vec4 line=.5*(fetchColor(at+tangent*pixelStep)+fetchColor(at-tangent*pixelStep));
    float peak=abs(l-luminance(avg))/max(contrast,.001);
    resolved=mix(center,line,.51*edge);
    resolved=mix(resolved,avg,.24*edge*peak);
  }
  #ifdef TEMPORAL
    if(historyWeight>0.){
      // Reproject in camera-relative coordinates. Do not reconstruct and
      // subtract two single-precision world positions at a distant coast.
      vec2 screen=at/activeArea;
      vec2 ray=(2.*screen-1.)*viewRay.xy+viewRay.zw;
      vec4 clip=previousClip*vec4(ray*z,-z,1.);
      vec2 oldUV=.5+.5*clip.xy/max(.001,clip.w);
      vec2 bounds=(min(oldUV,1.-oldUV)*activeArea)/pixelStep;
      if(clip.w>0.&&min(bounds.x,bounds.y)>.5){
        vec2 lookup=oldUV*activeArea;
        float encoded=textureLod(previousDepth,lookup,0.).r;
        float diff=abs(exp2(17.*encoded-1.)/clip.w-1.);
        float agree=encoded>0.&&packedZ>0.?1.-smoothstep(.034,.104,diff):0.;
        vec4 old=textureLod(previousColor,lookup,0.);
        // Only allow a small fraction of history through a subpixel
        // shoreline. Reject a disoccluded surface or a moving light.
        float silhouette=hi.a-lo.a;
        agree=max(agree,.27*silhouette);
        vec4 valid=clamp(old,lo,hi);
        float changed=luminance(abs(old-valid));
        vec2 pixels=(oldUV-screen)*activeArea/pixelStep;
        float motion=dot(pixels,pixels);
        float weight=historyWeight*agree*(1.-smoothstep(.022,.23,changed));
        weight*=1.-.52*smoothstep(49.,2600.,motion);
        resolved=mix(resolved,valid,weight);
      }
    }
  #endif
  // Compensate for the final bilinear upscale using a local contrast
  // bound. Do not ring around rooflines or brighten the sky through them.
  float gain=detail*(1.-.83*edge)*lo.a;
  vec3 sharpen=clamp((resolved.rgb-avg.rgb)*gain,vec3(-.024),vec3(.024));
  gl_FragColor=vec4(clamp(resolved.rgb+sharpen,lo.rgb,hi.rgb),resolved.a);
}`;

export function sceneAA(renderer,land,override=new URLSearchParams(globalThis.location?.search).get('sceneAA')){
  let mode='off',tier=0,write,read,quad,phase=0,oldWidth=0,oldHeight=0,jittered=false;
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const projection=new T.Matrix4(),inverse=new T.Matrix4();
  const frame={clip:new T.Matrix4(),area:new T.Vector2(),camera:new T.Vector3(),color:null,depth:null};
  const u={sourceColor:{value:land.texture},sourceDepth:{value:land.depthTexture},
    pixelStep:{value:new T.Vector2()},activeArea:{value:new T.Vector2()},detail:{value:0},
    previousClip:{value:new T.Matrix4()},viewRay:{value:new T.Vector4()},rangeZ:{value:new T.Vector2()},
    previousDepth:{value:null},previousColor:{value:null},historyWeight:{value:0}};
  function invalidate(){
    phase=oldWidth=oldHeight=0;
    histories.delete(renderer);
    frame.color=frame.depth=null;
    u.previousColor.value=u.previousDepth.value=null;
  }
  function resize(w,h,level){
    tier=level;
    const next=renderer.capabilities?.isWebGL2?aaMode(tier,override):'off';
    invalidate();
    if(next!==mode){
      mode=next;
      write?.dispose();read?.dispose();
      quad?.geometry.dispose();quad?.material.dispose();
      write=read=quad=null;
      const requested=mode==='msaa4'?4:mode==='msaa2'?2:0;
      const samples=Math.min(requested,renderer.capabilities.maxSamples||0);
      if(land.samples!==samples){
        land.dispose();
        land.samples=samples;
      }
      const temporal=mode==='temporal';
      if(!temporal&&mode!=='spatial')return;
      write=target(w,h,temporal);
      if(temporal)read=target(w,h,true);
      quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
        name:'Scenery resolve',uniforms:u,vertexShader,fragmentShader,defines:temporal?{TEMPORAL:1}:{},
        depthTest:false,depthWrite:false,toneMapped:false
      }));
      quad.frustumCulled=false;
    }
    write?.setSize(w,h);read?.setSize(w,h);
    u.pixelStep.value.set(1/w,1/h);
  }
  function begin(cam,still){
    const {z:width,w:height}=land.viewport;
    if(!read||still||width!==oldWidth||height!==oldHeight)return;
    projection.copy(cam.projectionMatrix);inverse.copy(cam.projectionMatrixInverse);
    const pattern=taps[phase];
    phase=(phase+1)%taps.length;
    cam.projectionMatrix.elements[8]+=pattern[0]/(8*width);
    cam.projectionMatrix.elements[9]+=pattern[1]/(8*height);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    jittered=true;
  }
  function end(cam){
    if(!jittered)return;
    cam.projectionMatrix.copy(projection);cam.projectionMatrixInverse.copy(inverse);
    jittered=false;
  }
  function resolve(cam,stable,still){
    if(!write)return land.texture;
    const {z:width,w:height}=land.viewport;
    const area=u.activeArea.value.set(width/land.width,height/land.height);
    u.detail.value=(read?.16:.06)+Math.min(.32,(1.-area.x)*.85);
    u.historyWeight.value=0;
    if(read){
      const use=stable&&!still&&width===oldWidth&&height===oldHeight;
      const p=cam.projectionMatrix.elements;
      u.viewRay.value.set(1/p[0],1/p[5],p[8]/p[0],p[9]/p[5]);
      u.rangeZ.value.set(cam.near,cam.near/cam.far);
      u.previousClip.value.multiplyMatrices(frame.clip,cam.matrixWorld);
      u.previousColor.value=read.texture;u.previousDepth.value=read.textures[1];
      u.historyWeight.value=use?(tier>=4?.82:.72):0;
    }
    write.viewport.set(0,0,width,height);
    renderer.setRenderTarget(write);
    renderer.render(quad,ortho);
    if(!read)return write.texture;
    const old=read;read=write;write=old;
    if(still)invalidate();
    else{
      oldWidth=width;oldHeight=height;
      frame.clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
      frame.area.copy(area);frame.camera.copy(cam.position);
      frame.color=read.texture;frame.depth=read.textures[1];
      histories.set(renderer,frame);
    }
    return read.texture;
  }
  return {resize,begin,end,resolve};
}
