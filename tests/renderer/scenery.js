// Fixed renderer workload. Serve next to the version of dist being compared.
// Close other renderers and keep the tab visible at the same viewport size.
import {makeGraphics} from '../../dist/visuals.js';
import {Flight} from '../../dist/flight.js';
import {ground} from '../../dist/terrain.js';
import {weather,blendWeather} from '../../dist/atmosphere.js';
import {sortie} from '../../dist/missions.js';
import {attach,configure} from '../../dist/payload.js';
import {setTier} from '../../dist/fidelity.js';

const scenes=[
  {id:'glacier',pos:[14540,390,2183],hdg:-25,pitch:-4,speed:169,throttle:0.53,y:0.21,x:0.14,range:1.68},
  {id:'alder',pos:[-33150,990,-28280],hdg:39,pitch:-3,speed:203,throttle:0.58,y:0.31,x:-0.04,range:1.82},
  {id:'ridge',pos:[27460,2620,-15356],hdg:136,pitch:0,speed:175,throttle:0.55,y:0.075,x:0,range:1.7,turn:true},
  {id:'farms',pos:[-30400,1280,-30300],hdg:165,pitch:0,speed:194,throttle:0.55,y:0.42,x:-0.12,range:1.74},
  {id:'bend',pos:[14244,244,-325],hdg:9,pitch:0,speed:172,throttle:0.55,x:0.1,y:0.092,range:1.7,view:0}
];
const params=new URLSearchParams(location.search),target=params.get('scene');
const suite=params.get('suite'),mobile=suite==='mobile',extended=mobile||suite==='extended';
const level=params.has('tier')?Number(params.get('tier')):mobile?0:4;
if(!Number.isInteger(level)||level<0||level>4)throw Error('Expected tier 0–4');
if(extended||target)scenes.push(
  {id:'ocean',pos:[-14500,152,31500],hdg:161,pitch:-2,speed:230,throttle:.8,y:.275,x:.08,range:1.65},
  {id:'deck',pos:[-1610,81,34400],hdg:0,speed:102,throttle:.37,y:.16,x:0,range:1.45},
  {id:'field',pos:[2000,110,1670],hdg:0,speed:120,throttle:.45,y:.175,x:-.1,range:1.4},
  {id:'town',pos:[-32060,229,-30596],hdg:90,speed:260,throttle:.72,y:.18,x:.06,range:1.66},
  {id:'sky',pos:[14540,4400,2183],hdg:35,pitch:4,speed:245,throttle:.7,y:.07,x:0,range:1.42,turn:true},
  {id:'cruise',pos:[-2160,13100,25380],hdg:21,pitch:2,speed:310,throttle:.7,y:.15,x:.06,turn:true},
  {id:'storm',pos:[-12500,223,30500],hdg:43,speed:220,throttle:.63,y:.18,x:.01,range:1.61,weather:2,turn:true},
  {id:'cockpit',pos:[14540,390,2183],hdg:-25,pitch:-4,speed:169,throttle:.53,view:1},
  {id:'wet',pos:[-16500,810,30500],hdg:0,speed:178,throttle:.6,weather:2,view:1},
  {id:'burn',pos:[-14500,1300,31500],hdg:12,pitch:3,speed:332,throttle:1,view:0}
);
const canvas=document.querySelector('canvas');
const settings={quality:2,fidelity:4,stats:false,nativeResolution:true,adaptiveScenery:false,
  adaptiveClouds:!extended,touch:mobile,shake:false,weather:0,motionBlur:0};
setTier(settings,level);
const g=await makeGraphics(canvas,settings),gl=canvas.getContext('webgl2');
// Keep interleaving in the flight render path. Do not feed timing into
// resolution scaling, otherwise different builds can draw fewer pixels.
const run=async (scene,N=180,H=96,tier=level)=>{
 const {x=0,y=0,range=1.7,weather:wid=0,turn=false,view=4}=scene;
 const {id}=scene;
 setTier(settings,tier);settings.weather=wid;g.resize(1,innerWidth,innerHeight);
 const f=new Flight({...scene,skinSeed:183},ground,()=>{}),m=sortie(0),w=weather(wid);
 m.weather=wid;attach(f,m,configure());blendWeather(w,wid,15,f,g.noise);
 const input={orbitX:x,orbitY:y,range,benchmark:true};
 const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const q=[],gpu=[],ms=[],dt=1/60,raf=()=>new Promise(requestAnimationFrame);
 const start=f.pos.clone(),att=f.rot.clone();
 const info=g.renderInfo;
 let calls=0,triangles=0,drawMs=0;
 const reset=info.autoReset;
 info.autoReset=false;
 // Hold the start point during warmup. Poses advance by fixed steps even on a slow device.
 function draw(step){
    f.time=12+step*dt;
    step=Math.max(0,step);
    f.pos.copy(start).addScaledVector(f.forward,f.speed*(step-90)*dt);
    if(turn){
      f.rot.copy(att);
      const yaw=.10*Math.sin((step-90)*.013),roll=.36*Math.sin((step-90)*.018);
      f.rot.multiply(att.clone().set(0,Math.sin(yaw*.5),0,Math.cos(yaw*.5))).multiply(att.clone().set(0,0,Math.sin(roll*.5),Math.cos(roll*.5)));
      f.pos.y+=.59*(step-90);
    }
    f.sync();
    if(id==='burn')f.burner=1;
    info.reset();
    const t0=performance.now();
    g.draw(f,m,input,dt,view,w,0);
    if(step>0){
      drawMs+=performance.now()-t0;
      calls+=info.render.calls;
      triangles+=info.render.triangles;
    }
 }
 function drain(){
   const disjoint=gl.getParameter(ext.GPU_DISJOINT_EXT);
   while(q.length&&(disjoint||gl.getQueryParameter(q[0],gl.QUERY_RESULT_AVAILABLE))){
     const t=q.shift();
     if(!disjoint)gpu.push(gl.getQueryParameter(t,gl.QUERY_RESULT)/1e6);
     gl.deleteQuery(t);
   }
 }
 if(extended){draw(-H);await g.settleScenery()}
 for(let i=0;i<H;i++){await raf();draw(i-H)}
 let previous=await raf();
 for(let i=1;i<=N;i++){
    if(ext){
      drain();
      const t=gl.createQuery();q.push(t);gl.beginQuery(ext.TIME_ELAPSED_EXT,t);
    }
    draw(i);
    if(ext)gl.endQuery(ext.TIME_ELAPSED_EXT);
    const now=await raf();ms.push(now-previous);previous=now;
 }
 for(let i=0;i<50&&q.length;i++){await raf();drain()}
 const pct=(arr,p)=>arr.length?[...arr].sort((a,b)=>a-b)[Math.ceil(p*arr.length)-1]:null;
 const stats={id,fps:N*1e3/ms.reduce((sum,t)=>sum+t,0),p95:pct(ms,.95),gpu:pct(gpu,.5),gpu95:pct(gpu,.95),timers:gpu.length,gl:gl.getError(),lost:gl.isContextLost(),width:g.sceneryWidth,dims:[gl.drawingBufferWidth,gl.drawingBufferHeight],unscaled:g.unscaled,stream:g.sceneryStats?.()};
 info.autoReset=reset;
 Object.assign(stats,{tier,drawMs:drawMs/N,calls:calls/N,triangles:triangles/N});
 return {stats,gpu,ms};
};

// Opt-in pixel regression. Keep synchronous GPU readback out of every
// timed flight. Sample sky/sea strips away from the jet and its wake.
if(target==='horizon'){
  settings.motionBlur=2;settings.autoMotionBlur=true;settings.shake=true;
  setTier(settings,4);g.resize();
  const f=new Flight({pos:[840,16105,18400],hdg:1,pitch:1,speed:342,throttle:.4,skinSeed:43},ground,()=>{});
  const m=sortie(0),w=weather(0),input={orbitX:0,orbitY:0,range:1.15};
  attach(f,m,configure());
  for(let i=0;i<12;i++){
    await new Promise(requestAnimationFrame);
    f.time=90+i/60;
    if(i){f.pos.addScaledVector(f.forward,f.speed/60);f.sync()}
    g.draw(f,m,input,1/60,0,w,0);
  }
  const W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,h=Math.floor(.22*H);
  const pixels=new Uint8Array(W*h*4);
  gl.readPixels(0,Math.floor(.27*H),W,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  const light=i=>pixels[i]+pixels[i+1]+pixels[i+2];
  let bright=0,checked=0;
  for(const [left,right] of [[.045,.28],[.76,.955]]){
    for(let x=Math.floor(W*left);x<Math.floor(W*right);x++){
      checked++;
      for(let y=1;y<h-1;y++){
        const i=(W*y+x)*4;
        if(light(i)-Math.max(light(i-W*4),light(i+W*4))>3*18){bright++;break}
      }
    }
  }
  const pass=!!checked&&bright/checked<.08&&!gl.getError()&&!gl.isContextLost()&&pixels.some((n,i)=>i%4!==3&&n>0);
  window.horizonResult={pass,bright,checked,W,H};
  document.querySelector('#result').textContent=(pass?'PASS':'FAIL')+' · '+bright+' / '+checked+' bright columns';
  if(!pass)throw Error('High-altitude horizon regression');
}else{
  await measure();
}

async function measure(){
  const selected=mobile&&!target?['wet','glacier','field','bend','alder','ocean'].map(id=>scenes.find(s=>s.id===id)):
    scenes.filter(s=>!target||s.id===target);
  const output=document.querySelector('#result');
  if(!selected.length)throw Error('Unknown scene');
  if(params.has('reverse'))selected.reverse();
  output.textContent='';
  const results=[];
  for(const scene of selected){
    const data=await run(scene);
    if(data.stats.gl||data.stats.lost||!data.stats.unscaled)throw Error('Invalid render at '+scene.id);
    results.push(data);
  }
  window.sceneryResults=results;
  console.table(results.map(row=>row.stats));
  if(!params.has('clean')){
    output.textContent='Scene        FPS    p95 ms    GPU ms\n'+results.map(({stats:s})=>
      s.id.padEnd(10)+s.fps.toFixed(1).padStart(6)+s.p95.toFixed(1).padStart(10)+
      (s.gpu?.toFixed(2)??'n/a').padStart(10)).join('\n');
  }
}
