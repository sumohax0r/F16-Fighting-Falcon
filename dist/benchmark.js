import {ultra,frameBudget} from './fidelity.js';

// Elapsed query results arrive asynchronously, in nanoseconds. A draw
// must never block on a fence or read back a framebuffer to pick a tier.
function gpuTimer(gl){
  const ext=gl?.getExtension('EXT_disjoint_timer_query_webgl2');
  if(!ext)return null;
  const pending=[],samples=[];
  let invalid=false;
  function poll(){
    if(invalid)return;
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
      invalid=true;samples.length=0;return;
    }
    while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
      const q=pending.shift();
      const sec=gl.getQueryParameter(q,gl.QUERY_RESULT)*1e-9;
      gl.deleteQuery(q);
      if(Number.isFinite(sec)&&sec>0)samples.push(sec);
    }
  }
  function measure(draw){
    const q=!invalid&&gl.createQuery();
    if(!q){draw();return}
    pending.push(q);
    gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
    try{draw()}finally{gl.endQuery(ext.TIME_ELAPSED_EXT)}
  }
  return {poll,measure,samples,dispose(){for(const q of pending)gl.deleteQuery(q);pending.length=0}};
}


// Some drivers report overlapping GPU times on pipelined frames. When
// those times disagree with smooth delivery, count *completed* draws
// over a longer interval. Poll each fence with a zero timeout. Counting
// submissions alone could mistake a growing queue for a fast GPU.
async function completionTime(gl,draw,step,now,deadline){
  if(!gl?.fenceSync||!gl.clientWaitSync)return null;
  const pending=[];
  let first=null,elapsed=0,completed=0;
  try{
    for(let i=0;i<20&&now()<deadline;i++){
      draw();
      const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!sync)return null;
      pending.push(sync);
      const dt=await step();
      if(!dt||dt>.25)return null;
      elapsed+=dt;
      while(pending.length){
        const state=gl.clientWaitSync(pending[0],0,0);
        if(state===gl.TIMEOUT_EXPIRED)break;
        if(state!==gl.ALREADY_SIGNALED&&state!==gl.CONDITION_SATISFIED)return null;
        gl.deleteSync(pending.shift());
        completed++;
      }
      if(first===null&&completed){
        first=now();elapsed=0;completed=0;
      }
      if(completed>=12){
        const seconds=Math.max((now()-first)*.001,elapsed)/completed;
        return {seconds,count:completed};
      }
    }
    return null;
  }finally{for(const sync of pending)gl.deleteSync(sync)}
}

// Measure sustained throughput. A single exceptional shader upload can
// be discarded, but ordinary missed refreshes belong in the average.
export function sustainedTime(values){
  const times=values.filter(v=>v>0&&Number.isFinite(v)).sort((a,b)=>a-b);
  if(times.length<5)return null;
  if(times.at(-1)>Math.max(.04,2.5*times[Math.floor(times.length/2)]))times.pop();
  return times.reduce((sum,t)=>sum+t,0)/times.length;
}

export async function benchmark({gl,select,draw,valid,next=()=>new Promise(requestAnimationFrame),
  now=()=>performance.now()}){
  const active=()=>valid()&&!gl?.isContextLost?.();
  let previous=await next();
  // The first callback can follow a long initial compile. Budget actual
  // trials separately from setup, with a hard limit on extra startup time.
  let deadline=now()+1550;
  const latest=deadline+1250;
  async function step(){
    const stamp=await next(),seconds=(stamp-previous)*.001;
    previous=stamp;
    return active()&&Number.isFinite(seconds)&&seconds>0?seconds:0;
  }
  // A steady idle 30 Hz timer (power saving) is different from a
  // 60 Hz display missing every other frame under load.
  let halfRate=true;
  for(let i=0;i<5;i++){
    const dt=await step();
    if(!dt)return null;
    if(dt<.030||dt>.037){halfRate=false;break}
  }
  // A 29.97 Hz display also qualifies as a steady 30 Hz cap.
  const limit30=1/30+.0001,limit=halfRate?limit30:frameBudget+.00001;
  let best30=null,slow=false;
  // If a slow device exhausts the trial window, don't restore Ultra after
  // measuring sustained misses. An untested fallback is never cached as a pass.
  const timedOut=()=>best30??(slow?{tier:0,halfRate,floor:30,passed:false,method:'timeout'}:null);
  for(let tier=ultra;tier>=0;tier--){
    if(!active())return null;
    if(now()>=deadline)return timedOut();
    const warmStart=now();
    select(tier);
    // Warm the new shadow/AA targets, including the previous-frame
    // histories. Keep shader compilation out of both kinds of timing.
    for(let i=0;i<(tier===ultra?4:2);i++){
      if(now()>=latest)return timedOut();
      draw();
      if(!await step())return null;
    }
    deadline=Math.min(latest,deadline+now()-warmStart);
    const timer=gpuTimer(gl),frames=[];
    try{
      for(let i=0;i<10&&now()<deadline;i++){
        if(timer)timer.measure(draw);else draw();
        const dt=await step();
        if(!dt||dt>.25)return null;
        frames.push(dt);
        timer?.poll();
        if(timer?.samples.length>=7&&frames.every(dt=>dt<=limit))break;
        // Keep a full ten-frame window for uneven delivery near 50 FPS.
        // A disjoint or late timer must not stall the search on clear misses.
        const miss=Math.max(.026,limit);
        if(timer?.samples.length>=5&&timer.samples.every(dt=>dt>miss))break;
        if(frames.length>=5&&frames.every(dt=>dt>miss)&&
          (!timer?.samples.length||timer.samples.length>=5))break;
      }
      const gpu=timer&&sustainedTime(timer.samples);
      const cadence=sustainedTime(frames);
      let seconds=gpu??cadence,method=gpu?'gpu':'frame';
      if(!seconds)return timedOut();
      let count=gpu?timer.samples.length:frames.length;
      if(gpu>limit&&cadence&&cadence<=limit){
        // Leave time to try the lower tiers if the GPU queue is backed up.
        const until=deadline-tier*10*cadence*1000;
        const completed=until-now()>=13*cadence*1000&&await completionTime(gl,draw,step,now,until);
        if(!active())return null;
        if(completed){
          seconds=completed.seconds;method='completion';count=completed.count;
        }
      }
      // GPU timing excludes work on the main thread. A quick GPU alone
      // cannot qualify a tier that consistently misses the display budget.
      if(cadence>limit&&cadence>seconds){
        seconds=cadence;method='frame';count=frames.length;
      }
      const result={tier,halfRate,method,ms:seconds*1000,count};
      if(seconds<=limit)return {...result,floor:halfRate?30:50,passed:true};
      if(seconds>limit30)slow=true;
      if(!best30&&seconds<=limit30)best30={...result,floor:30,passed:true};
      if(tier===0)return best30??{...result,floor:30,passed:false};
    }finally{timer?.dispose()}
  }
}
