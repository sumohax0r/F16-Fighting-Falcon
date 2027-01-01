import {createTilt} from './tilt.js';
import {standardPad} from './pad-menu.js';
import {clamp} from './flight.js';
import {cutDelay,cutHoldSeconds} from './rescue-limits.js';
// Only flight shortcuts can move. Keep chat, the canopy and the hold for
// ejection on their dedicated controls, even with a stale saved profile.
export const shortcuts=[...'CGHJNQR'];
export const shortcutKeys=[...shortcuts,...'IKOUVZ1234567890'];
export function flightBindings(saved){
  const entries=shortcuts.map(key=>[key,shortcutKeys.includes(saved?.[key])?saved[key]:key]);
  if(new Set(entries.map(([,value])=>value)).size!==entries.length)return flightBindings();
  return Object.fromEntries(entries);
}
function shortcutCode(code,settings){
  const key=code?.startsWith('Key')?code.slice(3):code?.startsWith('Digit')?code.slice(5):'';
  if(!settings.bindings||!shortcutKeys.includes(key))return code;
  const action=shortcuts.find(letter=>settings.bindings[letter]===key);
  return action?'Key'+action:'';
}
// Suppress each axis separately so an almost vertical pull doesn't roll
// the aircraft. The zero slope at the edge of the dead zone gives fine
// trim control. Flight.step already damps the stick in simulation time.
const mouseAxis=(pixels,dead,radius)=>Math.sign(pixels)*clamp((Math.abs(pixels)-dead)/(radius-dead));
function response(v){
  const a=Math.abs(v);
  return v*a*(2-a);
}
const keyMap=['ArrowUp','ArrowDown','ArrowRight','ArrowLeft','KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyB','KeyX','KeyJ','KeyN','KeyR','KeyT','KeyC','KeyH','KeyL','KeyG','ShiftLeft','ShiftRight','Space','ControlLeft','ControlRight'];
export function controls(api,settings){
  const keys=new Set(),taps=new Map(),$=id=>document.getElementById(id);
  let enabled=false,stick=null,look=null;
  let x=0,y=0,horiz=0,vert=0,gamepad=false,previous=[];
  const pad=$('stick'),dot=pad.firstElementChild;
  const wheels=document.querySelector('[data-tap=gear]'),burner=document.querySelector('[data-act=burner]');
  const rail=$('thrustRail');
  // A drag sets the engine lever. Engine spool and afterburner still
  // follow the normal flight model. A parked catapult needs a live hold.
  let dragPower=null,command=0,indicated=-1,onShuttle=false;
  function indicatePower(value){
    const pct=Math.round(100*value);
    if(pct===indicated)return;
    indicated=pct;
    rail.setAttribute('aria-valuenow',String(pct));
    rail.firstElementChild.style.setProperty('--lever',pct+'%');
    rail.lastElementChild.textContent=pct+'%';
  }
  function stopPower(){
    if(!dragPower)return;
    dragPower=null;
    rail.classList.remove('engaged');
    indicatePower(command);
  }
  function setPower(value){
    if(!onShuttle){
      api.throttle(value-command);
      command=value;
    }
    indicatePower(value);
  }
  function slidePower(e){
    if(!dragPower||dragPower.id!==e.pointerId)return;
    const {bottom,travel}=dragPower;
    dragPower.value=clamp((bottom-e.clientY)/travel);
    setPower(dragPower.value);
  }
  rail.onpointerdown=e=>{
    if(!enabled||rescue||dragPower||e.button>0)return;
    e.preventDefault();
    const rect=rail.getBoundingClientRect();
    rail.setPointerCapture(e.pointerId);
    rail.classList.add('engaged');
    // The bottom 21px hold the readout. Keep the endpoints inside the bezel.
    dragPower={id:e.pointerId,bottom:rect.bottom-21,travel:Math.max(1,rect.height-30)};
    slidePower(e);
  };
  rail.onpointermove=slidePower;
  rail.onpointercancel=rail.onpointerup=rail.onlostpointercapture=e=>{
    if(dragPower?.id===e.pointerId)stopPower();
  };
  rail.onkeydown=e=>{
    if(!enabled||rescue||onShuttle)return;
    const target={Home:0,End:1,ArrowUp:command+.05,ArrowDown:command-.05}[e.code];
    if(typeof target!=='number')return;
    e.preventDefault();e.stopPropagation();setPower(clamp(target));
  };
  const canopy=$('canopyControls'),slow=$('chuteBrake'),cut=$('cutChute'),progress=$('cutProgress');
  let rescue=null,open=false,padCutReady=false,padEjectReady=false,padLaunchReady=false;
  // The DOM owns the safe area. Read it only at startup and after a screen
  // change, so the canvas HUD can share its edges without a per-frame reflow.
  let bounds;
  function touchBounds(){
    if(!settings.touch||!window.getComputedStyle)return;
    if(bounds)return bounds;
    const style=window.getComputedStyle($('flight'));
    const nav=$('flightTools').getBoundingClientRect();
    const edges={left:parseFloat(style.paddingLeft),right:parseFloat(style.paddingRight),
      top:parseFloat(style.paddingTop),bottom:parseFloat(style.paddingBottom)};
    if(rescue)return bounds=edges;
    const lever=wheels.getBoundingClientRect(),key=burner.getBoundingClientRect();
    if(!lever.width||!key.height||!nav.width)return;
    return bounds={...edges,
      nav:nav.width,bar:nav.height,key:key.height,stack:innerHeight-lever.top,
      columns:innerWidth-lever.left-parseFloat(style.paddingRight)};
  }
  window.addEventListener('resize',()=>{bounds=null;stopPower()});
  function sync(f){
    if(!settings.touch)return;
    if(onShuttle!==!!f.deckParked){stopPower();onShuttle=!!f.deckParked}
    command=f.lever??0;
    if(!dragPower)indicatePower(command);
    const gear=f.gear===1?'true':f.gear>0||f.gearTarget?'mixed':'false';
    if(wheels.getAttribute('aria-pressed')!==gear){
      wheels.setAttribute('aria-pressed',gear);
      wheels.lastElementChild.textContent=gear==='mixed'?'…':gear==='true'?'DOWN':'UP';
    }
    burner.classList.toggle('burning',f.burner>.1);
  }
  const gear=()=>api.gear();
  const tilt=createTilt(),phone=$('tilt'),joystick=$('joystick');
  let keyboardLook=false,request=null;
  function tiltUI(){
    if(tilt.active&&stick?.pad)release();
    joystick.setAttribute('aria-pressed',String(!tilt.active));
    phone.setAttribute('aria-pressed',String(tilt.active));
    phone.setAttribute('aria-busy',String(!!request));
    phone.lastElementChild.textContent=request?'Waiting…':'Phone tilt';
    $('center').hidden=!tilt.active;
    $('stick').hidden=tilt.active;
  }
  function disableTilt(){request=null;tilt.disable();tiltUI()}
  joystick.onclick=()=>{
    if(!request&&!tilt.active)return;
    disableTilt();api.toast('Joystick steering');
  };
  phone.onclick=async()=>{
    if(request||tilt.active)return;
    const pending=request=tilt.enable();
    tiltUI();
    const ok=await pending;
    // A tap on Joystick can cancel a pending sensor permission request.
    if(request!==pending)return;
    request=null;tiltUI();
    api.toast(ok?'Tilt enabled  ·  Tap Center to recalibrate':tilt.message,ok?3:5);
  };
  $('center').onclick=()=>{tilt.recenter();api.toast('Tilt centered')};
  const eye=$('look');
  // Aim directly under the pointer, then keep turning at the display
  // edge. Use only the room on the side of the press being dragged to.
  // A drag that starts next to the bezel can still reach the rear view.
  let edge=0,sweep=0;
  function pan(x,origin,radius,dead=0){
    const dx=x-origin,sign=Math.sign(dx);
    const room=sign>0?innerWidth-origin:origin;
    const travel=Math.min(room,Math.max(radius,room*.62));
    const distance=Math.min(Math.abs(dx),room);
    horiz=sign*Math.max(0,distance-dead)/Math.max(8,travel-dead);
    const margin=Math.max(8,Math.min(64,innerWidth*.058,room*.32));
    edge=horiz?sign*response(clamp(1-(room-distance)/margin)):0;
  }
  const eyeEnd=()=>{look=null;horiz=vert=edge=sweep=0;eye.classList.remove('active')};
  const release=()=>{stick=null;x=y=0;dot.style.transform='';pad.classList.remove('engaged')};
  eye.onpointerdown=e=>{
    e.preventDefault();eye.setPointerCapture(e.pointerId);
    eye.classList.add('active');look={x:e.clientX,y:e.clientY,id:e.pointerId,eye:true};
  };
  eye.onpointermove=e=>{if(look?.eye)move(e)};
  eye.onlostpointercapture=eye.onpointerup=eye.onpointercancel=eyeEnd;
  const releaseEye=e=>{if(look?.eye&&e.pointerId===look.id)eyeEnd()};
  window.addEventListener('pointerup',releaseEye,true);
  window.addEventListener('pointercancel',releaseEye,true);
  window.addEventListener('pointermove',e=>{
    if(!enabled||!keyboardLook||e.pointerType==='touch')return;
    pan(e.clientX,innerWidth/2,innerWidth/2,6);
    vert=mouseAxis(e.clientY-innerHeight/2,6,innerHeight/2);
  });
  $('dropTanks').onclick=api.drop;
  $('nextTarget').onclick=api.switchTarget;
  $('reload').onclick=()=>{if(enabled)api.reload()};
  $('weapon').onclick=api.weapon;
  // A press still fires exactly once. Keep the hold independent of the
  // button's visibility, since the release cue disappears after firing.
  const trigger=$('trigger');
  let firingPointer=null;
  trigger.onpointerdown=e=>{
    if(!enabled||firingPointer!==null||e.button>0)return;
    e.preventDefault();
    firingPointer=e.pointerId;
    trigger.setPointerCapture(e.pointerId);
    api.action();
  };
  const lift=e=>{if(e.pointerId===firingPointer)firingPointer=null};
  window.addEventListener('pointerup',lift,true);
  window.addEventListener('pointercancel',lift,true);
  trigger.onclick=e=>{if(enabled&&!e?.detail)api.action()};
  const press={Space:api.action,KeyQ:api.weapon,KeyX:api.sensor,KeyJ:api.drop,KeyN:api.navigate,KeyR:api.reload,KeyT:api.switchTarget,KeyG:gear,KeyC:api.cycle,KeyH:api.hud};
  const unit=n=>clamp(n,-1,1);
  window.addEventListener('keydown',e=>{
    const focused=document.activeElement;
    if(!enabled||focused?.closest?.('.flightChat'))return;
    const online=$('flight')?.classList?.contains?.('online');
    const code=online&&e.code==='KeyY'?'KeyT':shortcutCode(e.code,settings);
    if(online&&e.code==='KeyT'||!keyMap.includes(code)||e.metaKey||e.altKey||e.ctrlKey&&!e.code.startsWith('Control'))return;
    if(focused?.closest?.('.flightbar, #flightKit')){
      // Tab gives Space to the focused tool until the pilot resumes
      // flying. Keep Shift+Tab available for moving between tools.
      if(code==='Space')return;
      if(!code.startsWith('Shift'))focused.blur();
    }
    e.preventDefault();
    if(e.repeat)return;
    if(rescue){
      if(code!=='KeyX'||open)keys.add(code);
      return;
    }
    keys.add(e.code);
    if(e.code==='KeyL'){
      if(stick?.mouse)release();
      keyboardLook=true;eye.classList.add('active');
    }
    press[code]?.();
  });
  window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyL'){keyboardLook=false;eyeEnd()}});
  function reset(){
    stopPower();
    firingPointer=null;keyboardLook=false;eyeEnd();keys.clear();taps.clear();release();
    padCutReady=padEjectReady=padLaunchReady=false;
    document.querySelectorAll('[data-act].active').forEach(e=>e.classList.remove('active'));
  }
  function canopyMode(next){
    // Require a new press after ejection, particularly for X / sensor view.
    if(next!==rescue){reset();rescue=next;bounds=null}
    const opened=next?.status==='descending'&&(next.deploy>=1||!!next.freefall);
    if(opened===open)return;
    open=opened;
    canopy.hidden=!open;
    if(!open){reset();return}
    const free=!!next.freefall;
    $('brakeName').textContent=free?'Spread out':'Airbrake';
    $('cutName').textContent=free?'Hold to skip':'Hold to cut';
    $('cutOutcome').textContent=$('flight').classList.contains('online')?'Respawn in '+cutDelay+' s':'Retry flight';
    cut.title='Hold for '+cutHoldSeconds+' s to abandon the landing. Release to cancel.';
  }
  function canopyFeedback(braking,cutting){
    if(slow.firstElementChild.textContent!==(gamepad?'LT':'Shift')){
      canopy.classList.toggle('gamepad',gamepad);
      slow.firstElementChild.textContent=gamepad?'LT':'Shift';cut.firstElementChild.textContent=gamepad?'B':'X';
    }
    if(slow.getAttribute('aria-pressed')!==String(braking))slow.setAttribute('aria-pressed',String(braking));
    if(cut.getAttribute('aria-pressed')!==String(cutting))cut.setAttribute('aria-pressed',String(cutting));
    const value=cutting?Math.round(100*clamp(rescue.cutProgress||0)):0;
    if(progress.value!==value)progress.value=value;
  }
  window.addEventListener('blur',reset);
  document.addEventListener?.('visibilitychange',()=>{if(document.hidden)reset()});
  window.addEventListener('focusin',e=>{if(e.target.closest?.('.flightChat'))reset()});
  function move(e){
    if(!enabled)return;
    if(stick?.id===e.pointerId){
      const dx=e.clientX-stick.x,dy=e.clientY-stick.y;
      if(stick.mouse){
        // A mouse keeps the same pointer ID across button changes. Don't
        // steer through a right drag, or keep flying on a missed release.
        if(e.buttons!=null&&((e.buttons&3)!==1)){
          if(e.buttons&2)look={id:e.pointerId,mouse:true,x:e.clientX,y:e.clientY};
          release();return;
        }
        const {dead,radius}=stick;
        const rx=mouseAxis(dx,dead,radius),ry=mouseAxis(dy,dead,radius);
        const reach=Math.max(1,Math.hypot(rx,ry));
        stick.dx=rx/reach;stick.dy=ry/reach;
        const roll=response(rx),down=response(ry),scale=Math.max(1,Math.hypot(roll,down));
        x=roll/scale;y=down/scale;
      }else{
        const scale=Math.max(stick.radius,Math.hypot(dx,dy));
        x=dx/scale;y=dy/scale;
        if(stick.pad)dot.style.transform='translate('+x*stick.travel+'px,'+y*stick.travel+'px)';
      }
    }else if(look?.id===e.pointerId){
      if(look.eye){
        const dy=e.clientY-look.y;
        // The eye control is near a corner. Use the travel available on
        // each side of the initial press so either wing is reachable.
        const spanY=Math.min(innerHeight*.4,240,.91*(dy>0?innerHeight-look.y:look.y));
        pan(e.clientX,look.x,Math.min(innerWidth*.3,265));
        vert=unit(dy/Math.max(18,spanY));
      }else if(look.mouse){
        if(e.buttons!=null&&!(e.buttons&2)){eyeEnd();return}
        pan(e.clientX,look.x,Math.min(innerWidth*.36,316),5);
        vert=mouseAxis(e.clientY-look.y,5,222);
      }else{
        pan(e.clientX,look.x,Math.min(innerWidth*.36,316));vert=unit((e.clientY-look.y)/222);
      }
    }
  }
  function start(e){
    if(!enabled)return;
    const onPad=e.currentTarget===pad;
    const mouse=!onPad&&e.pointerType!=='touch'&&e.pointerType!=='pen';
    if(mouse&&(keyboardLook||e.button===1||e.button>2))return;
    if(onPad&&stick?.pad)return;
    const rect=e.currentTarget.getBoundingClientRect();
    const base={id:e.pointerId,pad:onPad,mouse,x:onPad?rect.left+rect.width/2:e.clientX,y:onPad?rect.top+rect.height/2:e.clientY};
    if(e.button===2 || (!onPad && e.pointerType==='touch' && stick)){
      if(mouse&&stick?.mouse)release();
      look=base;
    }else{
      if(mouse&&look?.mouse)eyeEnd();
      // Freeze travel in CSS pixels for the whole gesture, including camera
      // changes and dynamic resolution changes. Touch keeps its own travel.
      const radius=onPad?Math.max(45,rect.width*.36):mouse?clamp(Math.min(innerWidth,innerHeight)*.17,96,156):Math.min(114,innerHeight*.21);
      stick={...base,radius,dead:mouse?clamp(radius*.072,7,11):0};
      if(onPad){stick.travel=rect.width*.29;pad.classList.add('engaged')}
    }
    e.currentTarget.setPointerCapture(e.pointerId);move(e);
    e.preventDefault();
  }
  function end(e){
    if(e.pointerId===stick?.id)release();
    if(e.pointerId===look?.id)eyeEnd();
  }
  for(const k of ['world','stick']){
    const el=$(k);el.onpointerdown=start;el.onpointermove=move;el.onlostpointercapture=end;el.onpointerup=end;el.onpointercancel=end;
    el.oncontextmenu=e=>e.preventDefault();
  }
  $('world').addEventListener('wheel',e=>{
    if(!enabled||rescue)return;e.preventDefault();api.throttle(-Math.sign(e.deltaY)*.045)
  },{passive:false});
  for(const button of document.querySelectorAll('[data-act]')){
    const key=button.dataset.act;
    const chute=button===slow||button===cut;
    if(chute){
      button.onkeydown=e=>{
        if(!enabled||!open||!['Enter','Space'].includes(e.code))return;
        e.preventDefault();e.stopPropagation();
        if(!e.repeat&&!taps.has(key))taps.set(key,e.code);
      };
      button.onkeyup=e=>{if(taps.get(key)===e.code)taps.delete(key)};
      button.onblur=()=>{if(typeof taps.get(key)==='string')taps.delete(key)};
    }
    button.onpointerdown=e=>{
      e.preventDefault();
      if(!enabled||taps.has(key)||e.button>0||(chute?!open:rescue))return;
      button.setPointerCapture(e.pointerId);taps.set(key,e.pointerId);button.classList.add('active');
    };
    button.onlostpointercapture=button.onpointerup=button.onpointercancel=e=>{
      if(taps.get(key)!==e.pointerId)return;
      taps.delete(key);button.classList.remove('active');
    };
  }
  wheels.onclick=gear;
  const deadzone=v=>Math.sign(v||0)*Math.pow(clamp((Math.abs(v||0)-.1)/.9),1.4);
  const has=k=>Number(keys.has(k));
  const poll=(recovery=null,dt=0)=>{
    canopyMode(enabled?recovery:null);
    const typing=!!document.activeElement?.closest?.('.flightChat');
    const pad=standardPad();
    gamepad=!!pad;
    const b=i=>pad?.buttons[i]?.pressed?1:0;
    for(const [i,fn] of [[10,api.drop],[11,api.switchTarget],[14,api.weapon],[15,api.reload],[8,api.action],[1,gear],[2,api.showMap],[3,api.cycle],[9,api.pause]]){
      if(enabled&&!typing&&(!rescue||i===9)&&b(i)&&!previous[i])fn();
      previous[i]=b(i);
    }
    if(!open||typing||!gamepad)padCutReady=false;
    else if(!b(1))padCutReady=true;
    // Both rudder buttons must be released together after a pause or reconnect.
    if(!enabled||rescue||typing||!gamepad)padEjectReady=false;
    else if(!b(4)&&!b(5))padEjectReady=true;
    if(!enabled||typing||!gamepad)padLaunchReady=false;
    else if(!b(7)&&!b(12))padLaunchReady=true;
    const ejectKey=keys.has('KeyE')?'E':taps.has('eject')?'Eject':padEjectReady&&b(4)&&b(5)?'LB + RB':'';
    const chuteBrake=open&&!typing&&!!(b(6)||has('ShiftLeft')||has('ShiftRight')||taps.has('chuteBrake'));
    const cutChute=open&&!typing&&!!(padCutReady&&b(1)||has('KeyX')||taps.has('cutChute'));
    if(open)canopyFeedback(chuteBrake,cutChute);
    if(typing)return {deckBlocked:true,pitch:0,roll:0,yaw:0,throttle:0,burner:0,brake:0,level:0,fireHeld:false,ejectHeld:false,
      orbitX:0,orbitY:0,looking:false,drag:null,gamepad,chuteBrake,cutChute,bounds:touchBounds()};
    const ax=i=>deadzone(pad?.axes[i]);
    const motion=tilt.read();
    const free=keyboardLook||!!look;
    const stickLook=ax(2),looking=free||!!stickLook;
    // Yaw is in half turns. A partial stick stays at its bearing. Full
    // deflection or the screen edge adds a continuous, time-based pan.
    const rim=Math.sign(stickLook)*response(clamp((Math.abs(stickLook)-.76)/.24));
    if(!looking)sweep=0;
    else sweep+=unit(edge+rim)*.82*dt;
    // Positive screen Y is down, exactly like ArrowDown. Apply the pitch
    // preference once to all screen controls, in every camera.
    const down=has('ArrowDown')-has('ArrowUp')+y;
    const lateral=has('ArrowRight')-has('ArrowLeft')+x+ax(0);
    const rudder=has('KeyD')-has('KeyA');
    return {
      // Both pairs of keys can steer a canopy or slew the imaging pod.
      slewX:unit(lateral+rudder),
      slewY:unit(down+ax(1)),
      chuteBrake,cutChute,
      ejectHeld:enabled&&!rescue&&!!ejectKey,ejectKey,
      fireHeld:!rescue&&(keys.has('Space')||firingPointer!==null||!!b(8)),
      pitch:unit((settings.invert?down:-down)+ax(1)+motion.pitch),
      roll:unit(lateral+motion.roll),
      yaw:unit(rudder+b(5)-b(4)),
      // Opposing throttle inputs never count as a neutral release on deck.
      deckBlocked:!!(gamepad&&!padLaunchReady||has('KeyS')||onShuttle&&dragPower&&dragPower.value<.9||b(13)),
      throttle:unit(has('KeyW')-has('KeyS')+Number(onShuttle&&dragPower?.value>=.9)+b(12)-b(13)),
      burner:!rescue&&(b(7)||has('ShiftLeft')||has('ShiftRight')||taps.has('burner')),
      brake:b(6)||has('KeyB')||taps.has('brake'),level:b(0)||has('ControlLeft')||has('ControlRight')||taps.has('level'),
      orbitX:-(horiz+stickLook+sweep)||0,orbitY:unit(vert+ax(3)),looking,
      drag:stick&&!stick.pad?{x:stick.x,y:stick.y,dx:stick.dx??x,dy:stick.dy??y,
        radius:stick.radius,dead:stick.dead}:null,gamepad,bounds:touchBounds()
    };
  };
  return {poll,sync,disableTilt,set(on){
    canopyMode(null);reset();bounds=null;enabled=on;
    // Back (B) must not operate the gear on the first frame after resume.
    if(on)previous=standardPad()?.buttons.map(button=>button?.pressed)||[];
  }};
}
