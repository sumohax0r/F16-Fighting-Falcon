import {frameExcess} from './fidelity.js';

// Count overruns in seconds. A long callback followed by a short one
// cancels out on a 90 Hz or 120 Hz display. Clamp isolated outliers and
// ignore long pauses. Stagger the reductions and the recovery so the two
// targets do not toggle together. No readbacks or new framebuffer storage.
function adaptiveBudget(scales,threshold,recover,settle){
  let tier=0,debt=0,clear=0,cooldown=0;
  function reset(){tier=debt=clear=cooldown=0}
  function sample(dt){
    if(!Number.isFinite(dt)||dt<=0||dt>.125)return;
    if(cooldown>0){cooldown-=dt;return}
    debt=Math.max(0,debt+frameExcess(dt));
    clear=debt>.008?Math.max(0,clear-.25):clear+dt;
    if(debt>=threshold){
      tier=Math.min(tier+1,scales.length-1);
      debt=clear=0;cooldown=settle;
    }else if(clear>=recover&&tier>0){
      tier--;debt=clear=0;cooldown=settle;
    }
  }
  return {reset,sample,get scale(){return scales[tier]}};
}

export const cloudBudget=()=>adaptiveBudget([1,.78,.61],.039,6,.15);
export const sceneryBudget=()=>adaptiveBudget([1,.90,.80,.71,.63],.052,8,.32);

// Keep the cadence anchored to the display. Drop old deadlines after
// a stall instead of rendering a burst of catch-up frames.
export const menuFps=120;
export const flightRates=[0,60,120,240];
export function frameCadence(){
  let next=0,rate=0;
  return {
    reset(){next=0;rate=0},
    due(now,hz){
      if(!hz){next=rate=0;return true}
      // An active flight can change its limit from the pause screen.
      // Accept normal sub-millisecond timestamp jitter at the deadline.
      if(rate!==hz){next=0;rate=hz}
      if(next&&now<next-.5)return false;
      const step=1000/hz;
      next=(next&&now-next<step-.5?next:now)+step;
      return true;
    }
  };
}

export function outputSize(width,height,dpr,quality,native,scale=1){
  const longest=Math.max(width,height);
  // Native output caps both the long edge and total pixels. When it is
  // off, the graphics preset also limits the pixel ratio and long edge.
  const px=native?Math.min(dpr,3840/longest,Math.sqrt(8294400/(width*height))):
    Math.min(dpr,[1,1.4,2][quality],[1000,1780,2660][quality]/longest);
  const size=n=>Math.max(2,Math.round(n*px*scale));
  return [size(width),size(height)];
}

// Sample a whole frame without ever waiting on the GPU. A query measures
// only this context's commands. Other processes and GPU engines are private.
export function performanceMeter(renderer){
  const gl=renderer.getContext();
  const el=document.getElementById('telemetry'),output=document.getElementById('perfData');
  let ext,query,active=false,first=0,previous=0,n=0,beginTime=0,gpu=0,cost=0,samples=0;
  function reset(){
    if(query)gl.deleteQuery(query);
    first=previous=n=gpu=cost=samples=0;query=null;
  }
  function start(){
    const now=performance.now();
    if(!previous||now-previous>500){reset();first=now;renderer.info.autoReset=false}
    if(ext===undefined)ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    previous=now;
    if(query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
      if(!gl.getParameter(ext.GPU_DISJOINT_EXT)){
        gpu+=gl.getQueryParameter(query,gl.QUERY_RESULT)*1e-6;samples++;
      }
      gl.deleteQuery(query);query=null;
    }
    active=Boolean(ext&&!query&&n%3===0);
    if(active){
      query=gl.createQuery();
      if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query);else active=false;
    }
    renderer.info.reset();
    beginTime=performance.now();
  }
  function end(cloudWidth,sceneryWidth,preset=''){
    if(active)gl.endQuery(ext.TIME_ELAPSED_EXT);
    cost+=performance.now()-beginTime;
    const elapsed=previous-first;
    if(n&&elapsed>=520){
      const {width,height}=gl.canvas,ms=elapsed/n,avg=gpu/samples;
      const busy=samples?avg.toFixed(1)+' ms  ·  '+Math.round(Math.min(100,100*avg/ms))+'% of frame':ext?'Measuring…':'Timer unavailable';
      const {calls,triangles}=renderer.info.render;
      const fps=Math.round(1000/ms),cpu=(cost/(n+1)).toFixed(1);
      if(document.body.classList.contains('touchDevice')&&document.getElementById('flight')?.hidden===false){
        const timing=samples?'GPU '+avg.toFixed(1)+'ms · '+Math.round(Math.min(100,100*avg/ms))+'% frame':'CPU '+cpu+' ms · GPU —';
        output.textContent=fps+' FPS  '+width+'×'+height+'\n'+timing;
      }else{
        output.textContent=fps+' FPS    '+width+' × '+height+'\nGPU  '+busy+'\nCPU  '+cpu+' ms   '+calls+' draws   '+(triangles/1e6).toFixed(2)+'M tris'+(sceneryWidth&&sceneryWidth!==width?'\nScenery  '+sceneryWidth+' px wide':'')+(cloudWidth?'\nCloud traces  '+cloudWidth+' px wide':'');
        if(preset)output.textContent+='\n'+preset;
      }
      first=previous;n=gpu=cost=samples=0;
    }
    n++;
  }
  return {start,end,hide(){if(el)el.hidden=true;renderer.info.autoReset=true;reset()}};
}
