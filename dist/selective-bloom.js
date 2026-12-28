import * as T from './three.module.js';

// This image only contains light from the scenery. The bright sky, cloud
// tops, aircraft and displays never enter the highlight filter.
export const bloomGLSL=`
uniform sampler2D bloomImage;
uniform float bloomGain;
vec3 localBloom(vec2 uv){
  if(bloomGain<=0.)return vec3(0.);
  return textureLod(bloomImage,uv,0.).rgb*bloomGain;
}`;

const vertexShader=`
varying vec2 uvBloom;
void main(){uvBloom=uv;gl_Position=vec4(position.xy,0.,1.);}`;

const extract=`
varying vec2 uvBloom;
uniform sampler2D scenery;
uniform vec2 activeArea,sourceEdge,footprint;
uniform float dusk;
uniform bool fine;
vec3 sceneTap(vec2 p){
  vec4 c=textureLod(scenery,clamp(p,sourceEdge,activeArea-sourceEdge),0.);
  return c.rgb*c.a;
}
void main(){
  // Catch small coloured lamps and glints before decimating. Comparing
  // the brightest channel to the local mean suppresses broad snowfields.
  vec2 p=uvBloom*activeArea;
  vec2 d=footprint*(fine ? .33333 : .25);
  vec3 a=sceneTap(p+d),b=sceneTap(p-d);
  vec3 c=sceneTap(p+vec2(d.x,-d.y)),e=sceneTap(p+vec2(-d.x,d.y));
  vec3 peak=max(max(a,b),max(c,e));
  vec3 sum=a+b+c+e;
  if(fine){
    vec3 f=sceneTap(p+vec2(d.x,0.)),g=sceneTap(p-vec2(d.x,0.));
    vec3 h=sceneTap(p+vec2(0.,d.y)),i=sceneTap(p-vec2(0.,d.y)),j=sceneTap(p);
    peak=max(peak,max(j,max(max(f,g),max(h,i))));
    sum+=f+g+h+i+j;
  }
  vec3 mean=sum*(fine ? .11111 : .25);
  float hi=max(max(peak.r,peak.g),peak.b);
  float avg=max(max(mean.r,mean.g),mean.b);
  float chroma=hi-min(min(peak.r,peak.g),peak.b);
  float signal=hi+.19*chroma+.24*dusk;
  float bright=smoothstep(.63,.99,signal);
  float contrast=.078+.922*smoothstep(.035,.55,hi-avg);
  gl_FragColor=vec4(mix(peak,mean,.28)*bright*contrast,1.);
}`;

// One downsampled tent with a short core and a softer outer lobe. The
// final bilinear enlargement is paid only once per display pixel.
const diffuse=`
varying vec2 uvBloom;
uniform sampler2D highlights;
uniform vec2 strideUV;
void main(){
  vec2 p=uvBloom,s=strideUV;
  vec3 glow=texture2D(highlights,p).rgb*.24;
  vec2 a=vec2(s.x,-s.y);
  glow+=.13*(texture2D(highlights,p+s).rgb+texture2D(highlights,p-s).rgb+
            texture2D(highlights,p+a).rgb+texture2D(highlights,p-a).rgb);
  vec2 b=vec2(s.x*2.25,0.),c=vec2(0.,s.y*2.25);
  glow+=.06*(texture2D(highlights,p+b).rgb+texture2D(highlights,p-b).rgb+
            texture2D(highlights,p+c).rgb+texture2D(highlights,p-c).rgb);
  gl_FragColor=vec4(glow,1.);
}`;

export function selectiveBloom(renderer){
  const uniforms={bloomGain:{value:0},bloomImage:{value:null}};
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const geometry=new T.PlaneGeometry(2,2);
  function pass(fragmentShader,uniforms){
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false
    }));
    mesh.frustumCulled=false;
    return mesh;
  }
  const source=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const result=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const input={scenery:{value:null},dusk:{value:0},fine:{value:false},
    activeArea:{value:new T.Vector2()},sourceEdge:{value:new T.Vector2()},footprint:{value:new T.Vector2()}};
  const stride=new T.Vector2();
  const bright=pass(extract,input),spread=pass(diffuse,{highlights:{value:source.texture},strideUV:{value:stride}});
  let gain=0;
  function resize(w,h,tier){
    uniforms.bloomGain.value=gain=0;
    uniforms.bloomImage.value=null;
    if(!renderer.isWebGLRenderer||tier<2){
      // Returning to a cheaper tier should also release the GPU storage.
      source.setSize(1,1);result.setSize(1,1);
      return;
    }
    const scale=Math.min(tier===4?.25:.20,[0,0,384,560,832][tier]/Math.max(w,h));
    const x=Math.max(2,Math.ceil(w*scale)),y=Math.max(2,Math.ceil(h*scale));
    source.setSize(x,y);
    result.setSize(Math.ceil(x/2),Math.ceil(y/2));
    stride.set(1.16/x,1.16/y);
    input.fine.value=tier===4;
    gain=[0,0,.088,.119,.144][tier];
  }
  function render(texture,area,night=0){
    if(!gain)return;
    input.scenery.value=texture;
    input.dusk.value=night;
    input.activeArea.value.copy(area);
    input.sourceEdge.value.set(.5/texture.image.width,.5/texture.image.height);
    input.footprint.value.set(area.x/source.width,area.y/source.height);
    renderer.setRenderTarget(source);renderer.render(bright,camera);
    renderer.setRenderTarget(result);renderer.render(spread,camera);
    uniforms.bloomImage.value=result.texture;
    uniforms.bloomGain.value=gain;
  }
  return {uniforms,resize,render};
}
