import {Matrix4,Quaternion,Vector2,Vector3} from './three.module.js';
import {sceneHistory} from './scene-aa.js';

// Borrow the last resolved opaque frame. The cloud, cockpit, transparency
// and HUD passes never enter this pair of textures. In particular, the jet
// cannot paint a silhouette of itself onto a distant bank.
export function waterProbe(renderer){
  const uniforms={
    waterHistory:{value:null},waterDepth:{value:null},waterHistoryMix:{value:0},
    waterClip:{value:new Matrix4()},waterArea:{value:new Vector2()},
    waterEye:{value:new Vector3()},waterEyeY:{value:0}
  };
  const lastView=new Quaternion();
  let owner=null,last=-1,fov=0,gain=0;
  function prepare(camera,tier,f,time){
    const history=tier>=3&&camera.position.y<1400?sceneHistory(renderer):null;
    const dt=time-last;
    const valid=history&&f===owner&&dt>0&&dt<.11&&
      Math.abs(lastView.dot(camera.quaternion))>.985&&Math.abs(fov-camera.fov)<5&&
      history.camera.distanceToSquared(camera.position)<4900;
    owner=f;last=time;fov=camera.fov;lastView.copy(camera.quaternion);
    if(!valid){
      gain=uniforms.waterHistoryMix.value=0;
      uniforms.waterHistory.value=uniforms.waterDepth.value=null;
      return;
    }
    // Ramp back in after an inspection-camera cut or a large viewpoint
    // change. The underlying height-field reflection never goes away.
    gain=Math.min(1,gain+dt*5);
    const heightFade=Math.max(0,(camera.position.y-850)/550);
    uniforms.waterHistoryMix.value=gain*(1-heightFade*heightFade*(3-2*heightFade));
    uniforms.waterHistory.value=history.color;
    uniforms.waterDepth.value=history.depth;
    uniforms.waterClip.value.copy(history.clip);
    uniforms.waterArea.value.copy(history.area);
    uniforms.waterEye.value.copy(camera.position);
    uniforms.waterEyeY.value=history.camera.y;
  }
  return {uniforms,prepare};
}

// The AA depth is log2(z) in an R8 target. Keep the thickness test wider
// than its rounding error. Compare forward distance, not radial range.
export const reflectedViewGLSL=`
uniform sampler2D waterHistory,waterDepth;
uniform mat4 waterClip;
uniform vec2 waterArea;
uniform vec3 waterEye;
uniform float waterHistoryMix,waterEyeY;
float probeDepth(vec3 q){
  vec2 uv=.5+.5*q.xy/q.z;
  if(q.z<.5||any(greaterThan(abs(uv-.5),vec2(.5))))return 1.e6;
  float encoded=textureLod(waterDepth,uv*waterArea,0.).r;
  return encoded>0.?exp2(encoded*17.-1.):1.e6;
}
vec4 reflectedView(vec3 p,vec3 ray,float amount){
  // The narrow targeting camera shares the material but not the view.
  float gain=waterHistoryMix*amount*smoothstep(.016,.095,ray.y);
  if(gain<.015||distance(cameraPosition,waterEye)>.25)return vec4(0.);
  vec3 a=(waterClip*vec4(p,1.)).xyw;
  vec3 b=(waterClip*vec4(ray,0.)).xyw;
  if(a.z<.5)return vec4(0.);
  // Step out of the wave itself. At aircraft altitude even a one-code
  // depth error may span several metres of surface. Reject all hits
  // within that band so reflections cannot feed back into themselves.
  float eyeHeight=waterEyeY-p.y;
  float clearance=1.15+.03*abs(eyeHeight);
  float stepLength=max(2.6+.031*a.z,clearance/ray.y);
  float t=stepLength,lo=0.;
  float z=0.;
  for(int i=0;i<9;i++){
    vec3 q=a+b*t;
    z=probeDepth(q);
    if(q.z>=z)break;
    if(i==8||(fidelityTier<3.5&&i==6)||t>2300.)return vec4(0.);
    lo=t;t=t*1.74+stepLength;
  }
  // Bisect the first depth crossing. Overshoots at a silhouette receive
  // low confidence so foreground trees never stretch across the lake.
  for(int i=0;i<3;i++){
    float mid=.5*(lo+t);
    vec3 q=a+b*mid;
    float surfaceZ=probeDepth(q);
    if(q.z<surfaceZ)lo=mid;
    else{t=mid;z=surfaceZ;}
    if(i==1&&fidelityTier<3.5)break;
  }
  vec3 hit=a+b*t;
  float y=eyeHeight+(t*ray.y-eyeHeight)*(z/hit.z);
  vec2 uv=.5+.5*hit.xy/hit.z;
  vec2 margin=min(uv,1.-uv);
  gain*=smoothstep(.012,.09,min(margin.x,margin.y));
  gain*=smoothstep(clearance,clearance*2.+1.,y)*(1.-smoothstep(1450.,2300.,t));
  gain*=1.-smoothstep(.028,.103,(hit.z-z)/max(16.,hit.z));
  if(gain<.01)return vec4(0.);
  return vec4(textureLod(waterHistory,uv*waterArea,0.).rgb,gain);
}
`;
