import {ShaderMaterial} from '../../dist/three.module.js';

// Diagnostics only. Rotate omissions across the same 3D flight to avoid
// attributing a change in clock speed to whichever build happened to run last.
const isolate=new URLSearchParams(globalThis.location?.search).has('isolate');
const exhaust=!isolate&&new URLSearchParams(globalThis.location?.search).has('exhaust');
const speeds=[1.35,2.70,5.40,10.80];
const names=exhaust?speeds.map(s=>s.toFixed(2)+'×'):['all','banks','sun','height','AO','trace','sky','land','all2'];
const mode={value:0};
// Use the real inspection camera and unchanged shaders. Only substitute
// the clock uniform, interleaving all four rates within a single run.
let probe=null;
if(exhaust)ShaderMaterial.prototype.onBeforeCompile=function(shader){
  if(this.name!=='Augmentor flame holders')return;
  const actual=shader.uniforms.uClock;
  shader.uniforms.uClock={get value(){return probe??actual.value}};
};
const seen=new Set();
// Fail closed if a game shader changed. A silent no-op would make the
// measured cost of that effect look like zero.
export function instrumentShader(s,matched){
  const changed=s
    .replace('float sunlightAt(vec3 p){','float sunlightAt(vec3 p){if(probeId==3)return 1.;')
    .replace('vec4 reflectedBank(vec3 origin,vec3 ray,float cloudLight){','vec4 reflectedBank(vec3 origin,vec3 ray,float cloudLight){if(probeId==1)return vec4(0.);')
    .replace('float sunContact(vec2 uv,float z){','float sunContact(vec2 uv,float z){if(probeId==2)return 1.;')
    .replace('float contactLight(vec2 uv,float z){','float contactLight(vec2 uv,float z){if(probeId==4)return 1.;')
    .replace('if(missesSky)','if(probeId==5||missesSky)')
    .replace('if(horizonFade>0.||terrain.a<.999)','if(probeId!=6&&(horizonFade>0.||terrain.a<.999))')
    .replace('vec2 s=slope(shape);','if(probeId==7){gl_FragColor=shape;return;}vec2 s=slope(shape);');
  if(changed===s)return s;
  for(const result of changed.matchAll(/probeId[!=]=(\d+)/g))matched.add(Number(result[1]));
  return 'uniform int probeId;\n'+changed;
}
if(isolate)ShaderMaterial.prototype.onBeforeCompile=function(shader){
  const vertex=instrumentShader(shader.vertexShader,seen);
  const fragment=instrumentShader(shader.fragmentShader,seen);
  if(vertex!==shader.vertexShader||fragment!==shader.fragmentShader)shader.uniforms.probeId=mode;
  shader.vertexShader=vertex;
  shader.fragmentShader=fragment;
};
// One graphics context, one flight at a time. Asynchronous GPU queries avoid
// readback stalls. A hidden tab, disjoint clock or missing timer is reported.
export async function pace(gl,frame,g,out,scene,params){
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const warmup=45, frames=Math.min(3600,Math.max(60,+params.get('frames')||360));
  const wait=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const bins=names.map(()=>[]),ids=new Map();
  const cpuBins=names.map(()=>[]);
  const compare=exhaust&&scene==='Exhaust';
  const gpu=[],pending=[],js=[],interval=[],widths=[];
  const fixed=params.has('fixed');
  const cadence=params.has('gate')?(await import('/dist/instrumentation.js')).frameCadence():null;
  let last=0,hidden=false,disjoint=false;
  function poll(){
    if(!ext)return;
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
      disjoint=true;
      gpu.length=0;ids.clear();for(const bin of bins)bin.length=0;
      for(const q of pending)gl.deleteQuery(q);
      pending.length=0;
    }
    while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
      const q=pending.shift();
      gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)*1e-6);
      bins[ids.get(q)].push(gpu.at(-1));
      ids.delete(q);
      gl.deleteQuery(q);
    }
  }
  out.textContent='Measuring '+scene;
  for(let i=-warmup;i<frames;i++){
    let now=await wait();
    while(cadence&&!cadence.due(now,60))now=await wait();
    hidden||=document.hidden;
    if(hidden||gl.isContextLost())throw new Error('Inactive or lost context');
    if(i>=0)interval.push(now-last);
    if(!fixed&&last)g.sampleFrame((now-last)*.001);
    last=now;
    poll();
    const q=i>=0&&ext?gl.createQuery():null;
    mode.value=isolate&&i>=0?(i*5+Math.floor(i/names.length)*2)%names.length:0;
    if(compare&&i>=0){
      mode.value=(i+Math.floor(i/4))%4;
      probe=(Math.floor(i/4)*speeds[mode.value]/240)%32;
    }
    if(q){gl.beginQuery(ext.TIME_ELAPSED_EXT,q);ids.set(q,mode.value)}
    const start=performance.now();
    frame();
    if(i>=0){js.push(performance.now()-start);widths.push(g.sceneryWidth||gl.drawingBufferWidth)}
    if(compare&&i>=0)cpuBins[mode.value].push(js.at(-1));
    probe=null;
    if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(q)}
  }
  for(let i=0;pending.length&&i<40;i++){await wait();poll()}
  for(const q of pending)gl.deleteQuery(q);
  const p=(a,t)=>a[Math.ceil(t*a.length)-1]?.toFixed(2)??'–';
  function summary(a){
    a.sort((a,b)=>a-b);
    return [p(a,.5),p(a,.95),p(a,.99)].join(' / ');
  }
  mode.value=0;
  if(isolate){
    const missing=names.filter((name,i)=>i>0&&i<names.length-1&&!seen.has(i));
    if(missing.length)throw Error('Missing compiled shader probes: '+missing.join(', '));
  }
  const mean=interval.reduce((a,b)=>a+b,0)/frames;
  return [scene+' '+gl.drawingBufferWidth+'×'+gl.drawingBufferHeight+' '+frames+'f  '+(1000/mean).toFixed(2)+' fps',
    'Scenery '+Math.min(...widths)+'–'+Math.max(...widths)+' px   '+widths.filter(w=>w===gl.drawingBufferWidth).length+' full frames',
    'ms p50 / p95 / p99   Frame '+summary(interval)+'   JS '+summary(js),
    'GPU '+summary(gpu)+'   '+gpu.length+' samples'+(disjoint?' (clock reset)':''),
    'Intervals >20ms '+interval.filter(x=>x>20).length+'   GPU >16.67ms '+gpu.filter(x=>x>1000/60).length,
    ...(compare?names.map((s,i)=>s+'  GPU '+summary(bins[i])+'  JS '+summary(cpuBins[i])):[]),
    ...(isolate?names.map((s,i)=>s+'  '+summary(bins[i])):[])].join('\n');
}
