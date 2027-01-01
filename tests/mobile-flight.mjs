import test from 'node:test';
import assert from 'node:assert/strict';
import {controls,flightBindings} from '../dist/inputs.js';
import {holdEject} from '../dist/rescue.js';
import {menuPresses,moveMenu} from '../dist/pad-menu.js';
import {toggleStrikeView} from '../dist/strike-optics.js';
import {attach} from '../dist/payload.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {drawHud} from '../dist/hud.js';
import {Flight} from '../dist/flight.js';
import {PerspectiveCamera} from '../dist/three.module.js';

const noop=()=>{};
function handset(t,api={},bindings){
  for(const key of ['window','document','innerWidth','innerHeight','MutationObserver']){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key]});
  }
  const map=new Map();
  function get(id){
    if(!map.has(id)){
      const cls=new Set();
      map.set(id,Object.assign(new EventTarget(),{
        classList:{add:s=>cls.add(s),remove:s=>cls.delete(s),contains:s=>cls.has(s),
          toggle:(s,v)=>v?cls.add(s):cls.delete(s)},
        firstElementChild:{style:{setProperty(k,v){this[k]=v}}},lastElementChild:{},
        getAttribute(k){return this[k]},setAttribute(k,v){this[k]=v},
        setPointerCapture:noop
      }));
    }
    return map.get(id);
  }
  const throttle=get('[data-act=burner]'),brake=get('[data-act=brake]'),gear=get('[data-tap=gear]');
  const held=[throttle,brake,get('chuteBrake'),get('cutChute'),get('eject')];
  held.forEach((b,i)=>b.dataset={act:['burner','brake','chuteBrake','cutChute','eject'][i]});
  globalThis.document={getElementById:get,querySelector:get,
    querySelectorAll:s=>held.filter(b=>s==='[data-act]'||b.classList.contains('active'))};
  globalThis.window=Object.assign(new EventTarget(),{setTimeout,clearTimeout,DeviceOrientationEvent:{}});
  globalThis.innerWidth=844;globalThis.innerHeight=390;
  let reads=0;
  window.getComputedStyle=()=>{
    reads++;
    return {paddingLeft:'47px',paddingRight:'47px',paddingTop:'8px',paddingBottom:'21px'};
  };
  gear.getBoundingClientRect=()=>({top:272,left:625,width:54,height:96});
  throttle.getBoundingClientRect=()=>({top:221,left:743,width:54,height:45});
  get('flightTools').getBoundingClientRect=()=>({width:42,height:42});
  const stick=get('stick');
  stick.getBoundingClientRect=()=>({left:70,top:200,width:120,height:120});
  const input=controls({toast:noop,...api},{touch:true,invert:true,bindings});
  input.set(true);
  const finger=(pointerId,clientX,clientY)=>({pointerType:'touch',pointerId,currentTarget:stick,clientX,clientY,preventDefault:noop});
  return {get,input,gear,throttle,brake,stick,finger,reads:()=>reads};
}

test('throttle drag is independent of stick contact and releases on interruption',t=>{
  let value=.6;
  const {get,input,stick,finger}=handset(t,{throttle:d=>value+=d});
  const rail=get('thrustRail');
  rail.getBoundingClientRect=()=>({height:130,bottom:321});
  input.sync({lever:value,gear:0,burner:0});
  assert.equal(rail['aria-valuenow'],'60');
  stick.onpointerdown(finger(1,130,260));
  stick.onpointermove(finger(1,170,260));
  rail.onpointerdown(finger(2,700,225));
  assert.equal(value,.75);
  assert.equal(rail.firstElementChild.style['--lever'],'75%');
  assert.ok(input.poll().roll>0);
  rail.onpointermove(finger(1,700,300));
  assert.equal(value,.75);
  rail.onpointermove(finger(2,700,180));
  assert.equal(value,1);
  rail.onpointercancel(finger(2,700,210));
  rail.onpointermove(finger(2,700,300));
  assert.equal(value,1);
  rail.onpointerdown(finger(3,700,316));
  assert.equal(value,0);
  window.dispatchEvent(new Event('blur'));
  assert.ok(!rail.classList.contains('engaged'));
  assert.equal(input.poll().roll,0);
});

test('a stale throttle gesture cannot launch a serviced aircraft',t=>{
  const {get,input,finger}=handset(t,{throttle:noop});
  const rail=get('thrustRail');
  rail.getBoundingClientRect=()=>({height:130,bottom:321});
  rail.onpointerdown(finger(3,700,200));
  input.sync({lever:0,gear:1,burner:0,deckParked:true});
  rail.onpointermove(finger(3,700,200));
  assert.equal(input.poll().throttle,0);
  rail.onpointerdown(finger(4,700,250));
  assert.equal(input.poll().deckBlocked,true);
  rail.onpointermove(finger(4,700,201));
  assert.equal(input.poll().throttle,1);
  rail.onlostpointercapture(finger(4,700,201));
  assert.equal(input.poll().throttle,0);
});

test('flight shortcuts support digits and letters while reserving safety and chat keys',t=>{
  const bindings=flightBindings({Q:'1',C:'V',N:'T',J:'E'});
  assert.equal(bindings.N,'N');assert.equal(bindings.J,'J');
  assert.deepEqual(flightBindings({G:'C'}),flightBindings());
  let cycle=0,weapon=0;
  handset(t,{cycle:()=>cycle++,weapon:()=>weapon++},bindings);
  for(const code of ['Digit1','KeyV','KeyC','KeyQ']){
    for(const type of ['keydown','keyup'])window.dispatchEvent(Object.assign(new Event(type),{code}));
  }
  assert.deepEqual([weapon,cycle],[1,1]);
});

test('a fresh hold after opening is required to cut, and normal flight keeps its bindings',t=>{
  let sensors=0;
  const {get,input}=handset(t,{sensor:()=>sensors++});
  const event=(type,code,repeat=false)=>window.dispatchEvent(Object.assign(new Event(type),{code,repeat}));
  const r={status:'descending',deploy:0};
  event('keydown','ShiftLeft');event('keydown','KeyX');
  assert.ok(input.poll().burner);assert.equal(sensors,1);
  assert.equal(input.poll(r).cutChute,false);
  event('keydown','KeyX',true);
  r.deploy=1;
  assert.equal(input.poll(r).cutChute,false);
  assert.equal(get('canopyControls').hidden,false);
  event('keyup','KeyX');event('keydown','KeyX');
  assert.ok(input.poll(r).cutChute);assert.equal(sensors,1);
  r.cutProgress=.37;input.poll(r);
  assert.equal(get('cutProgress').value,37);
  event('keyup','KeyX');assert.equal(input.poll(r).cutChute,false);
  assert.equal(get('cutProgress').value,0);
  for(const shift of ['ShiftLeft','ShiftRight']){
    event('keydown',shift);const u=input.poll(r);
    assert.ok(u.chuteBrake&&!u.burner);event('keyup',shift);
    assert.equal(input.poll(r).chuteBrake,false);
  }
  event('keydown','KeyX');window.dispatchEvent(new Event('blur'));
  assert.equal(input.poll(r).cutChute,false);
  event('keydown','ShiftRight');input.set(false);input.set(true);
  assert.equal(get('canopyControls').hidden,true);
  assert.ok(!input.poll().burner);
  event('keydown','KeyX');assert.equal(sensors,2);
});

test('both steering key pairs turn the parachute without issuing flight actions',t=>{
  const {input}=handset(t,{weapon:()=>assert.fail('Q selected a weapon during recovery')});
  const r={status:'descending',deploy:1};
  const key=(type,code)=>window.dispatchEvent(Object.assign(new Event(type),{code}));
  input.poll(r);
  key('keydown','KeyE');key('keydown','KeyQ');
  assert.equal(input.poll(r).ejectHeld,false);
  for(const [code,sign] of [['ArrowLeft',-1],['ArrowRight',1],['KeyA',-1],['KeyD',1]]){
    key('keydown',code);assert.equal(input.poll(r).slewX,sign);key('keyup',code);
  }
  assert.equal(input.poll().ejectHeld,false);
});

test('canopy holds work alongside the stick, cancel on lost capture, and release on landing',t=>{
  const {input,get,stick,finger}=handset(t);
  const r={status:'descending',deploy:1};
  get('flight').classList.add('online');
  assert.deepEqual(input.poll(r).bounds,{left:47,right:47,top:8,bottom:21});
  assert.match(get('cutOutcome').textContent,/Respawn/);
  const brake=get('chuteBrake'),cut=get('cutChute');
  stick.onpointerdown(finger(2,190,260));brake.onpointerdown(finger(3));
  cut.onpointerdown(finger(4));cut.onpointerup(finger(5));
  const u=input.poll(r);
  assert.ok(u.chuteBrake&&u.cutChute&&u.slewX===1);
  brake.onpointercancel(finger(3));cut.onlostpointercapture(finger(4));
  assert.ok(!input.poll(r).cutChute&&!input.poll(r).chuteBrake);
  cut.onkeydown({code:'Enter',preventDefault:noop,stopPropagation:noop});
  assert.ok(input.poll(r).cutChute);
  cut.onblur();assert.ok(!input.poll(r).cutChute);
  cut.onpointerdown(finger(6));r.status='cut';
  assert.ok(!input.poll(r).cutChute&&get('canopyControls').hidden);
  assert.equal(input.poll().roll,0);
  assert.equal(input.poll().bounds.columns,172);
});

test('touch and pad ejection use the flight timer, cancel on release and require fresh input',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const pad={connected:true,mapping:'standard',axes:[],buttons:Array.from({length:16},()=>({pressed:false}))};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[pad]}});
  t.after(()=>Object.defineProperty(globalThis,'navigator',original));
  let weapons=0;
  const {input,get,finger}=handset(t,{weapon:()=>weapons++});
  const ground=()=>35,m={},f=new Flight({pos:[400,485,2200],speed:205,throttle:.55},ground,noop);
  const step=dt=>holdEject(f,m,input.poll(),dt,ground);
  const eject=get('eject');
  eject.onpointerdown(finger(3));step(.625);assert.equal(m.ejectProgress,.5);
  eject.onpointercancel(finger(3));step(.7);assert.equal(m.ejectProgress,0);
  eject.onpointerdown(finger(4));eject.onlostpointercapture(finger(4));assert.ok(!input.poll().ejectHeld);
  pad.buttons[14].pressed=true;input.poll();input.poll();assert.equal(weapons,1);
  pad.buttons[4].pressed=true;step(2);assert.equal(m.ejectProgress,0);
  pad.buttons[5].pressed=true;step(.3);assert.ok(m.ejectProgress>0);
  window.dispatchEvent(new Event('blur'));step(2);assert.equal(m.ejectProgress,0);
  pad.buttons[4].pressed=pad.buttons[5].pressed=false;step(.1);
  pad.buttons[4].pressed=pad.buttons[5].pressed=true;step(.6);
  pad.connected=false;step(.1);pad.connected=true;step(2);
  assert.equal(m.ejectProgress,0);
  eject.onpointerdown(finger(5));assert.equal(step(1.25).status,'descending');
  assert.ok(!input.poll(m.rescue).ejectHeld);
  m.rescue.deploy=1;
  assert.ok(!input.poll(m.rescue).cutChute);
});

test('D-pad left cycles mixed stores and toggles optics once per press',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const pad={connected:true,mapping:'standard',axes:[],buttons:[]};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[pad]}});
  t.after(()=>Object.defineProperty(globalThis,'navigator',original));
  const ground=()=>-180,f=new Flight(missions[0].start,ground,noop),m=sortie(0,{});
  attach(f,m,{outer:'bombLaser'});
  tick(f,m,0,noop,noop,ground);
  const {input}=handset(t,{weapon:()=>{if(!toggleStrikeView(m))m.chooseWeapon=true}});
  const press=()=>{
    pad.buttons[14]={pressed:false};input.poll();
    pad.buttons[14].pressed=true;input.poll();input.poll();
  };
  press();tick(f,m,1/60,noop,noop,ground);assert.ok(m.freeAim&&m.air);
  press();tick(f,m,1/60,noop,noop,ground);assert.ok(m.freeAim&&!m.air);
  m.strike={optics:true};
  press();assert.equal(m.strike.pilotView,true);
  press();assert.equal(m.strike.pilotView,false);
});

test('gamepad menus move, adjust, activate and back once per press',t=>{
  handset(t);
  const events=[],press=menuPresses(),pad={buttons:[]};
  const item=id=>({id,dataset:{},closest:()=>null,getClientRects:()=>[{}],scrollIntoView:noop,
    focus(){document.activeElement=this},click(){events.push(id)}});
  const items=[item('settings'),item('fly'),Object.assign(item('view'),{tagName:'SELECT',selectedIndex:0,
    options:[{},{disabled:true},{}],dispatchEvent:e=>events.push(e.type)})];
  const root={querySelectorAll:()=>items};
  const old=globalThis.getComputedStyle;
  globalThis.getComputedStyle=()=>({visibility:'visible'});
  t.after(()=>{if(old)globalThis.getComputedStyle=old;else delete globalThis.getComputedStyle});
  for(const i of [13,0,13,15,1]){
    pad.buttons[i]={pressed:true};
    moveMenu(root,press(pad),()=>events.push('back'));
    assert.equal(press(pad),undefined);
    pad.buttons[i].pressed=false;press(pad);
  }
  assert.equal(items[2].selectedIndex,2);
  assert.deepEqual(events,['fly','input','change','back']);
});

test('the controller gear button must be released before cutting and after recovery',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const pad={connected:true,mapping:'standard',axes:[],buttons:[]};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[pad]}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator});
  let gear=0;
  const {input,get}=handset(t,{gear:()=>gear++});
  pad.buttons[1]={pressed:true};input.poll();assert.equal(gear,1);
  const r={status:'descending',deploy:1};
  assert.equal(input.poll(r).cutChute,false);
  assert.equal(get('cutChute').firstElementChild.textContent,'B');
  pad.buttons[1].pressed=false;input.poll(r);
  pad.buttons[1].pressed=true;pad.buttons[6]={pressed:true};
  const u=input.poll(r);assert.ok(u.cutChute&&u.chuteBrake);
  document.activeElement={closest:()=>true};assert.ok(!input.poll(r).cutChute);
  document.activeElement=null;assert.ok(!input.poll(r).cutChute);
  input.poll();assert.equal(gear,1);
  pad.buttons[1].pressed=false;input.poll();pad.buttons[1].pressed=true;input.poll();
  assert.equal(gear,2);
});

test('the stick and held controls each keep their original finger until release',t=>{
  const {input,throttle,stick,brake,finger}=handset(t);
  stick.onpointerdown(finger(1,130,260));
  stick.onpointermove(finger(1,190,260));
  stick.onpointerdown(finger(2,70,260));
  throttle.onpointerdown(finger(3));
  throttle.onpointerdown(finger(4));
  throttle.onpointerup(finger(4));
  brake.onpointerdown(finger(5));
  const u=input.poll();
  assert.equal(u.roll,1);
  assert.ok(u.burner&&u.brake);
  const px=parseFloat(stick.firstElementChild.style.transform.slice(10));
  assert.ok(px>30&&px+120*.2<=60,'thumb knob stays inside the pad');
  throttle.onpointercancel(finger(3));
  assert.ok(!input.poll().burner&&input.poll().brake);
  window.dispatchEvent(new Event('blur'));
  assert.ok(!input.poll().roll&&!input.poll().brake);
  assert.equal(stick.firstElementChild.style.transform,'');
});

test('Joystick and Phone tilt select exactly one steering mode and preserve Center',async t=>{
  const {get,input,stick,finger}=handset(t);
  stick.onpointerdown(finger(1,130,320));
  assert.equal(input.poll().pitch,1);
  const toggle=get('tilt'),enabled=toggle.onclick();
  window.dispatchEvent(Object.assign(new Event('deviceorientation'),{beta:30,gamma:0}));
  await enabled;
  assert.equal(input.poll().pitch,0);
  assert.equal(toggle.lastElementChild.textContent,'Phone tilt');
  assert.equal(toggle['aria-pressed'],'true');
  assert.equal(get('joystick')['aria-pressed'],'false');
  assert.ok(stick.hidden&&!get('center').hidden);
  await toggle.onclick();
  assert.ok(stick.hidden);
  get('center').onclick();
  get('joystick').onclick();
  assert.equal(toggle['aria-pressed'],'false');
  assert.equal(get('joystick')['aria-pressed'],'true');
  assert.ok(!stick.hidden&&get('center').hidden);
});

test('returning to joystick cancels pending tilt and unsupported phones retain steering',async t=>{
  const {get,stick}=handset(t),phone=get('tilt');
  const waiting=phone.onclick();
  assert.equal(phone['aria-busy'],'true');
  get('joystick').onclick();
  await waiting;
  window.dispatchEvent(Object.assign(new Event('deviceorientation'),{beta:30,gamma:0}));
  assert.equal(phone['aria-busy'],'false');
  assert.equal(get('joystick')['aria-pressed'],'true');
  assert.ok(!stick.hidden&&get('center').hidden);
  delete window.DeviceOrientationEvent;
  await phone.onclick();
  assert.equal(phone['aria-pressed'],'false');
  assert.ok(!stick.hidden&&get('center').hidden);
});

test('safe-area measurements are cached and gear and reheat indicate aircraft state',t=>{
  const {input,gear,throttle,reads}=handset(t);
  assert.deepEqual(input.poll().bounds,{left:47,right:47,top:8,bottom:21,nav:42,bar:42,key:45,stack:118,columns:172});
  for(let i=0;i<120;i++)input.poll();
  assert.equal(reads(),1);
  window.dispatchEvent(new Event('resize'));
  input.poll();
  assert.equal(reads(),2);
  for(const [value,state,label] of [[0,'false','UP'],[.4,'mixed','…'],[1,'true','DOWN']]){
    input.sync({gear:value,burner:value});
    assert.equal(gear['aria-pressed'],state);
    assert.equal(gear.lastElementChild.textContent,label);
    assert.equal(throttle.classList.contains('burning'),value>.1);
  }
});

test('mobile HUD leaves navigation, the notch, and the stores row clear',()=>{
  const f=new Flight({pos:[0,1300,0],speed:195,hdg:0,throttle:.56},()=>0,noop);
  for(const [W,H,bounds] of [
    [844,390,{left:47,right:47,top:8,bottom:21,nav:209,bar:42,key:45,stack:118,columns:172}],
    [670,320,{left:44,right:44,top:5,bottom:21,nav:185,bar:37,key:40,stack:106,columns:147}],
    [390,844,{left:12,right:12,top:47,bottom:34,nav:207,bar:41,key:50,stack:200,columns:175}]
  ]){
    const camera=new PerspectiveCamera(60,W/H,1,70000);
    camera.position.copy(f.pos);camera.quaternion.copy(f.rot);camera.updateMatrixWorld();
    const labels=[],boxes=[];
    const c=new Proxy({
      fillText(s,x,y){labels.push({s,x,y})},strokeRect(x,y,w,h){boxes.push({x,y,w,h})}
    },{get:(o,k)=>o[k]??noop});
    drawHud(c,W,H,f,{sandbox:true,air:true},camera,{},0,0,{bounds},false,0,true);
    const heading=boxes[0],ammo=labels.find(p=>p.s.startsWith('AIM-9'));
    if(W>H){
      assert.ok(heading.x+heading.w<W-bounds.nav-bounds.right);
      assert.ok(heading.y>=bounds.top-1);
      assert.ok(ammo.y+7<H-bounds.bottom-bounds.key);
    }else{
      assert.ok(heading.y>bounds.top+bounds.bar+50);
      assert.ok(ammo.y+7<H-bounds.stack-bounds.key);
    }
  }
});

test('co-op and team scores clear Space / Fire on short keyboard and controller screens',t=>{
  handset(t);
  document.createElement=()=>({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:noop
  })});
  const f=new Flight({pos:[0,1300,0],speed:195,hdg:0,gear:1,throttle:.56},()=>0,noop);
  for(const [W,H] of [[670,320],[844,390],[1024,430]]){
    const camera=new PerspectiveCamera(60,W/H,1,70000);
    camera.position.copy(f.pos);camera.quaternion.copy(f.rot);camera.updateMatrixWorld();
    for(const scores of [null,{blue:17,red:3}]){
      const labels=[];
      const c=new Proxy({fillText(s,x,y){labels.push({s,x,y})}},{get:(o,k)=>o[k]??noop});
      const m={sandbox:true,online:true,air:true,enemies:true,button:'Fire',team:'blue',scores,kills:17};
      drawHud(c,W,H,f,m,camera,{},0,0,{},false,0,false);
      const score=labels.find(p=>p.s.includes(scores?'K 17':'JETS 17'));
      const gear=labels.find(p=>p.s.includes('GEAR DN'));
      assert.ok(score.y+8<H*.95-46);
      assert.ok(gear.y+14<score.y);
    }
  }
});

test('dragging freelook outside the drawer releases only the active pointer and restores flight',t=>{
  const {get,input,finger}=handset(t);
  const look=get('look');
  look.onpointerdown(finger(7,726,32));
  look.onpointermove(finger(7,580,88));
  assert.ok(input.poll().looking);
  window.dispatchEvent(Object.assign(new Event('pointerup'),{pointerId:6}));
  assert.ok(input.poll().looking);
  window.dispatchEvent(Object.assign(new Event('pointerup'),{pointerId:7}));
  assert.ok(!input.poll().looking&&!look.classList.contains('active'));
  look.onpointerdown(finger(8,720,32));
  window.dispatchEvent(Object.assign(new Event('pointercancel'),{pointerId:8}));
  assert.equal(input.poll().orbitX,0);
  assert.ok(!input.poll().looking);
});

test('Space fires after using or dismissing flight tools but activates a deliberately focused tool',async t=>{
  let shots=0;
  const {get,input}=handset(t,{action:()=>shots++});
  globalThis.document=Object.assign(new EventTarget(),document);
  globalThis.MutationObserver=class {observe(){}};
  const toggle=get('flightTools'),bar=get('bar'),tray=get('flightActions'),kit=get('flightKit');
  const camera=get('view'),weapon=get('weapon');
  toggle.parentElement=bar;toggle.insertAdjacentHTML=noop;
  camera.querySelector=()=>({});
  get('flight').matches=()=>false;
  bar.contains=node=>node===toggle||node===camera;
  kit.contains=node=>node===weapon;
  for(const tool of [toggle,camera,weapon]){
    tool.focus=()=>{document.activeElement=tool};
    tool.blur=()=>{document.activeElement=null};
    tool.closest=selector=>selector==='button'||selector==='.flightbar, #flightKit'?tool:null;
  }
  const {flightTools}=await import('../dist/flight-tools.js');
  const drawer=flightTools({},noop);
  function dispatch(type,target,props,...listeners){
    const e=Object.assign(new Event(type,{cancelable:true}),props);
    Object.defineProperty(e,'target',{value:target});
    for(const node of listeners)node.dispatchEvent(e);
    return e.defaultPrevented;
  }
  function click(){
    if(!dispatch('pointerdown',toggle,{},document))toggle.focus();
    toggle.onclick();
  }
  const key=(code,repeat=false)=>dispatch('keydown',document.activeElement||get('world'),{code,repeat},document,window);
  function fire(){
    const before=shots;
    assert.ok(key('Space')&&key('Space',true));
    assert.ok(tray.inert&&input.poll().fireHeld);
    assert.equal(shots,before+1);
    dispatch('keyup',get('world'),{code:'Space'},window);
    assert.ok(!input.poll().fireHeld);
  }
  click();fire();
  click();click();fire();
  click();camera.focus();assert.ok(drawer.close());fire();
  for(const [tool,container] of [[camera,tray],[weapon,kit]]){
    toggle.focus();
    assert.equal(key('Space'),false);
    toggle.onclick();tool.focus();
    assert.equal(key('Space'),false);
    assert.ok(!input.poll().fireHeld);
    dispatch('click',tool,{detail:0},container);
    fire();
  }
  toggle.focus();key('ArrowDown');fire();
  input.set(false);assert.equal(key('Space'),false);
});
