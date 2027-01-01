import {clamp,FT,crashCue} from './flight.js';
import {seatStages} from './impact-audio.js';
import {seatSeconds} from './rescue-limits.js';
const $=id=>document.getElementById(id);
const stamp=t=>Math.floor(t/60)+':'+(Math.floor(t)%60).toString().padStart(2,'0')+'.'+Math.floor(t*10)%10;
const events={'Mach 1':'boom',Miss:'airBurst',Hit:'splashDrone',Launch:'missile',Release:'storeRelease',Impact:'impact',Flameout:'flameout',Relight:'relight',Canopy:'canopyOpen','Manual ejection':'seatRelease','Canopy cut':'canopyCut','Recovery skipped':'canopyCut','Missile hit':'break'};
const cameras=[4,0,1,2],labels=['Orbit','Chase','Cockpit','Wide'];
function recoveryReadout(r){
  if(r.status==='safe')return 'Safe landing   ·   Beacon transmitting';
  if(r.status==='lost')return 'Pilot lost   ·   '+r.reason;
  if(r.status==='cut')return r.deploy<1?'Recovery skipped':'Canopy released';
  const stage=r.cutProgress>0?(r.freefall?'Skip ':'Cut ')+Math.round(100*r.cutProgress)+'%':r.freefall?(r.dive>.4?'Diving':'Freefall'):
    r.brake>.15?'Braking':r.deploy===1?'Gliding':r.deploy?'Deploying':'Ejecting';
  return stage+'   ·   '+Math.round(r.agl*FT).toLocaleString('en-US')+' FT AGL';
}
export function flightReview(tape,graphics,sound){
  const root=$('replay'),playhead=$('playhead'),play=$('playTape'),frame=$('world');
  const input={orbitX:0,orbitY:0,range:1,seek:false,replay:true,trace:tape.trace};
  const points=new Map();
  let press=null;
  let now=0,last=0,playing=false,rate=1,angle=0,raf=0,close=null,bookmarks=[],pinch=0;
  const setText=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value};
  function stop(){
    cancelAnimationFrame(raf);raf=0;playing=false;
    play.setAttribute('aria-label','Play replay');play.title='Play (Space)';
    play.innerHTML='<svg class="icon" viewBox="0 0 24 24"><path d="M6 4l14 8-14 8Z"/></svg>';
    sound.update(.02,{paused:true});sound.play('silence');
  }
  function draw(dt=0,seek=false){
    if(!close)return;
    const movie=tape.sample(now);if(!movie)return;
    const {jet:f,op:m,sky:w,flash}=movie,view=cameras[angle];
    graphics.camera.userData.hideGlass=false;
    input.seek=seek;
    graphics.draw(f,m,input,dt,view,w,flash);
    if(playing&&!f.crashed)sound.update(dt,{...f,storm:w.storm*clamp((4000-f.alt)/1100),rain:w.rain,mist:w.mist,cockpit:view===1,paused:false});
    else if(f.crashed)sound.update(.02,{paused:true});
    const pilot=m.rescue;
    if(playing&&pilot&&dt>0){
      // Cues follow the recorded clock. A paused seek, still export or
      // jump to a bookmark must never retrigger the ejection sequence.
      const pulse=(t,delay,period)=>t>=delay&&(t-delay)%period<dt;
      if(pilot.status==='descending'){
        seatStages(pilot.time-dt,pilot.time,sound.play);
        if(pulse(pilot.time,seatSeconds,.48))sound.play('canopyAir',pilot.deploy,pilot.bank,pilot.sink);
      }
      if(pilot.status==='safe'&&pulse(pilot.elapsed,.3,1.2))sound.play('rescueBeacon');
    }
    playhead.value=now-tape.start;
    setText('tapeClock',stamp(now));
    setText('readout',pilot?recoveryReadout(pilot):'M '+f.mach.toFixed(2)+'   ·   '+Math.round(f.alt*FT).toLocaleString('en-US')+' FT   ·   '+f.g.toFixed(1)+' G');
    setText('angleName',pilot?'Recovery':f.crashed?'Impact':labels[angle]);
    $('tapeCamera').disabled=!!f.crashed;
    setText('dragHint',f.crashed?'':angle===0?'Drag to orbit':angle===2?'Drag to look around':'Drag for orbit');
  }
  function update(time){
    if(!playing)return;
    const old=now;
    now=Math.min(tape.end,now+clamp((time-last)/1000,0,.1)*rate);last=time;
    for(const event of bookmarks)if(old<event.t&&now>=event.t){
      if(event.name==='Impact'||event.name==='Touchdown'){
        const jet=tape.sample(event.t)?.jet;
        if(event.name==='Touchdown')sound.play('touchdown',jet?.landRate,jet);
        else sound.play(crashCue(jet));
      }else if(event.name==='Ejection'){sound.play('impact');sound.play('seatRelease')}
      else if(event.name==='Safe landing'||event.name==='Pilot lost')sound.play('pilotLanding',event.name==='Safe landing');
      else if(events[event.name])sound.play(events[event.name]);
    }
    draw(now-old);
    if(now>=tape.end)stop();else raf=requestAnimationFrame(update);
  }
  function toggle(){
    if(playing){stop();return}
    if(now>=tape.end){now=tape.start;draw(0,true)}
    if(tape.end<=tape.start)return;
    playing=true;last=performance.now();sound.start();
    play.setAttribute('aria-label','Pause replay');play.title='Pause (Space)';
    play.innerHTML='<svg class="icon" viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
    raf=requestAnimationFrame(update);
  }
  function seek(t){
    stop();now=clamp(t,tape.start,tape.end);draw(0,true);
  }
  function setView(a){
    angle=a;input.orbitX=a===0?-.76:0;input.orbitY=a===0?.27:0;input.range=1;
    if(!playing)draw(0,true);
  }
  play.onclick=toggle;
  playhead.oninput=()=>seek(tape.start+Number(playhead.value));
  $('rate').onclick=()=>{
    rate=rate===1?.5:rate===.5?.25:1;
    setText('rate',rate+'×');
  };
  $('tapeCamera').onclick=()=>setView((angle+1)%cameras.length);
  $('snapshot').onclick=()=>{
    // Read the freshly rendered drawing buffer synchronously. No need to
    // enable preserveDrawingBuffer on every frame of every flight.
    stop();draw();
    const title='F-16-Fighting-Falcon-'+now.toFixed(2)+'s-'+$('angleName').textContent+'.png';
    frame.toBlob(blob=>{
      if(!blob){setText('dragHint','Photo unavailable');return}
      const a=document.createElement('a');
      const url=URL.createObjectURL(blob);
      a.download=title;a.href=url;document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    });
  };
  function clean(toggle){
    root.classList.toggle('clean',toggle);
    root.tabIndex=-1;
    (toggle?root:$('cleanTape')).focus({preventScroll:true});
  }
  $('cleanTape').onclick=()=>clean(true);
  $('closeTape').onclick=()=>{
    stop();points.clear();root.hidden=true;
    const done=close;close=null;done?.();
  };
  const distance=()=>{const [a,b]=points.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)};
  function zoom(v){
    if(angle===1||angle===3)setView(0);
    input.range=clamp(v,.55,3.8);
    if(!playing)draw();
  }
  root.onwheel=e=>{if(e.target===root){e.preventDefault();zoom(input.range*Math.exp(e.deltaY*.001))}};
  root.onpointerdown=e=>{
    if(e.target!==root)return;
    press=points.size?null:e;
    points.set(e.pointerId,e);root.setPointerCapture(e.pointerId);
    if(points.size===2)pinch=distance()*input.range;
  };
  root.onpointermove=e=>{
    const prev=points.get(e.pointerId);if(!prev)return;
    points.set(e.pointerId,e);
    if(points.size>=2){zoom(pinch/Math.max(5,distance()));return}
    if(angle===1||angle===3)setView(0);
    const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
    if(angle===2){
      input.orbitX+=dx*.0027;
      input.orbitY=clamp(input.orbitY-dy*.005,-1,1);
    }else{
      input.orbitX-=dx*.008;
      input.orbitY=clamp(input.orbitY+dy*.006,-1.5,1.5);
    }
    if(!playing)draw();
  };
  root.onpointerup=e=>{
    if(press&&root.classList.contains('clean')&&Math.hypot(press.clientX-e.clientX,press.clientY-e.clientY)<6)clean(false);
    press=null;
  };
  root.onlostpointercapture=e=>points.delete(e.pointerId);
  root.ondblclick=e=>{if(e.target===root)setView(angle)};
  window.addEventListener('resize',()=>{if(close&&!playing)draw()});
  window.addEventListener('blur',()=>{if(close&&playing)stop()});
  window.addEventListener('keydown',e=>{
    if(!close||e.metaKey||e.altKey||e.ctrlKey)return;
    if(e.code==='Escape')$('closeTape').click();
    else if(e.code==='KeyH'&&!e.repeat)clean(!root.classList.contains('clean'));
    else if(e.code==='Space'&&!e.repeat)toggle();
    else if(e.code==='KeyC'&&!e.repeat)$('tapeCamera').click();
    else if(e.code==='ArrowRight'||e.code==='ArrowLeft')seek(now+(e.code==='ArrowRight'?1:-1)*(e.shiftKey?1:.05));
    else return;
    e.preventDefault();
  });
  return done=>{
    close=done;root.hidden=false;root.classList.remove('clean');
    bookmarks=tape.events();rate=1;setText('rate','1×');
    setText('tapeEnd',stamp(tape.end));
    playhead.max=tape.end-tape.start;
    const marks=$('marks');marks.replaceChildren();
    for(const event of bookmarks){
      const b=document.createElement('button'),t=document.createElement('small');
      b.textContent=event.name;t.textContent=stamp(event.t);b.appendChild(t);
      b.onclick=()=>seek(event.t-.38);marks.appendChild(b);
    }
    marks.scrollLeft=marks.scrollWidth;
    const ejection=bookmarks.find(e=>e.name==='Ejection'||e.name==='Manual ejection');
    const start=ejection?ejection.t-1.5:tape.sample(tape.start)?.op.rescue?tape.start:tape.end-8;
    stop();now=Math.max(tape.start,start);setView(0);
    play.focus({preventScroll:true});
    if(tape.end-tape.start>.5)toggle();
  };
}
