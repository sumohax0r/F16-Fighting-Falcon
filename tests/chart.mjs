import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,NM,position} from '../dist/flight.js';
import {PerspectiveCamera,Group} from '../dist/three.module.js';
import {drawMap,miniMap} from '../dist/chart.js';
import {drawChartRoads} from '../dist/chart-roads.js';
import {carrier} from '../dist/airfields.js';
import {chartPlaces} from '../dist/chart-places.js';
import {campaignRoute} from '../dist/chart-campaign.js';
import {sortieRoute} from '../dist/chart-sorties.js';
import {missions,campaign,sortie} from '../dist/missions.js';
import {drawHud} from '../dist/hud.js';
import {projector} from '../dist/combiner.js';
import {battleWeapon,baseTarget} from '../dist/battle-hud.js';
import {waypoint,guidance,setWaypoint,clearWaypoint,waypointCue} from '../dist/navigation.js';

const jet=()=>new Flight({pos:[110500,1200,300],speed:185.2,throttle:.5,hdg:0},()=>0,()=>{});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
function pen(){
  const labels=[],arcs=[],calls=[];
  const ctx={
    labels,arcs,calls,measureText:s=>({width:s.length*9}),
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    fillText(s,x,y){labels.push(s)},arc(x,y,r){arcs.push(r)}
  };
  return new Proxy(ctx,{get:(o,k)=>o[k]??((...args)=>{
    if(args.some(x=>typeof x==='number'&&!Number.isFinite(x)))throw Error('Invalid '+k+' coordinates');
    calls.push(k);
  })});
}
function install(t,globals){
  for(const [key,value] of Object.entries(globals)){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
}

function chart(t,f,m={path:[],index:0},device){
  const panel=new EventTarget(),canvas=new EventTarget(),ctx=pen(),tasks=new Map();
  let resize,dispose,closed=false;
  t.after(()=>dispose?.());
  const tools=['in','out','clear','aircraft','fit','overview'].map(chart=>Object.assign(new EventTarget(),{dataset:{chart}}));
  const status={classList:{toggle(){}},append(){}},info={children:[{},{},{}]};
  panel.querySelector=k=>({'#chartInfo':info,'#chartStatus':status,'#chartClear':tools[2],
    '#close':{click(){closed=true;dispose()}}}[k]);
  panel.querySelectorAll=()=>tools;
  Object.assign(canvas,{clientWidth:1000,clientHeight:600,getContext:()=>ctx,closest:()=>panel,focus(){},
    getBoundingClientRect:()=>({left:13,top:57,width:canvas.clientWidth,height:canvas.clientHeight}),
    classList:{add(){},remove(){}},setPointerCapture(){}});
  install(t,{document:{createElement:()=>({getContext:()=>ctx})},window:{devicePixelRatio:2},
    ResizeObserver:class{constructor(fn){resize=fn}observe(){}disconnect(){resize=null}},
    requestAnimationFrame:fn=>{tasks.set(1,fn);return 1},cancelAnimationFrame:k=>tasks.delete(k)});
  dispose=drawMap(canvas,f,m,'',device);
  function paint(){const draw=tasks.get(1);tasks.clear();draw?.()}
  function send(type,x,y,id=0,data={}){
    const event=new Event(type,{cancelable:true});
    canvas.dispatchEvent(Object.assign(event,{clientX:x+13,clientY:y+57,pointerId:id,
      pointerType:id?'touch':'mouse',button:0},data));
  }
  const tap=(x,y,id)=>{send('pointerdown',x,y,id);send('pointerup',x,y,id)};
  const click=name=>tools.find(b=>b.dataset.chart===name).dispatchEvent(new Event('click'));
  function key(code){
    const event=Object.assign(new Event('keydown',{cancelable:true}),{code});
    Object.defineProperty(event,'target',{value:canvas});
    panel.dispatchEvent(event);return event.defaultPrevented;
  }
  return {canvas,send,tap,click,key,paint,status,clear:tools[2],fix:info.children[1],ctx,dispose,resize:()=>resize?.(),closed:()=>closed};
}

test('End shows the whole survey once, Home restores the route and radar never tiles the edges',t=>{
  const f=jet(),m={id:0,path:[],index:0};
  const {ctx,key,click,paint}=chart(t,f,m);
  assert.ok(key('End'));
  // Before the asynchronous contour overlay arrives, only the survey is drawn.
  paint();
  assert.equal(ctx.calls.filter(k=>k==='drawImage').length,1);
  for(const name of ['PORT ALDER','SOLANA','SUMMIT CITY']){
    assert.equal(ctx.labels.filter(s=>s===name).length,1,name);
  }
  ctx.calls.length=ctx.labels.length=0;
  click('in');
  for(let i=0;i<12;i++)click('out');
  paint();
  assert.equal(ctx.calls.filter(k=>k==='drawImage').length,1);
  ctx.labels.length=0;
  assert.ok(key('Home'));paint();
  assert.ok(!ctx.labels.includes('SUMMIT CITY'));
  for(const x of [-40200,51200,62200,110500]){
    f.pos.x=x;
    const radar=pen();
    miniMap(radar,f,m,0,0,90);
    assert.equal(radar.calls.filter(k=>k==='drawImage').length,x===110500?0:1,'radar at '+x);
  }
});

test('a zoomed deck accepts taps across the landing area while nearby water remains a distinct mark',t=>{
  const f=jet(),m={id:0,path:[],index:0};
  f.pos.set(carrier.x,500,carrier.z);
  const ui=chart(t,f,m);
  ui.click('aircraft');
  for(let i=0;i<20;i++)ui.click('in');
  ui.paint();
  ui.tap(500,300+carrier.touchdown);
  assert.deepEqual(waypoint(f).toArray(),[carrier.x,carrier.y,carrier.z]);
  ui.tap(500,300+carrier.halfLength+12);
  assert.equal(waypoint(f).z,carrier.z+carrier.halfLength+12);
});

test('the mobile world view stays uncluttered on drag and Atlas icons still select a join',t=>{
  const f=jet();
  f.pos.set(2000,1200,1000);
  const tanker={id:1,name:'Atlas 2',pos:position(11000,7800,-10000),heading:0,speed:220,ias:280,
    forward:f.forward.clone(),rot:f.rot.clone()};
  const m={id:0,tankers:[tanker]},ui=chart(t,f,m);
  ui.canvas.clientWidth=844;ui.canvas.clientHeight=294;ui.resize();
  ui.click('overview');ui.paint();
  const tags=ui.ctx.labels;
  for(const name of ['PORT ALDER','SOLANA','SUMMIT CITY','CARRIER 72','NORTH COAST'])assert.ok(tags.includes(name),name);
  assert.ok(!tags.includes('SUMMIT ORCHARDS'));
  assert.ok(!tags.some(s=>s.startsWith('ATLAS 2')));
  tags.length=0;
  ui.send('pointerdown',150,120);ui.send('pointermove',130,120);ui.send('pointerup',130,120);
  ui.paint();
  assert.ok(!tags.some(s=>s.startsWith('ATLAS 2')));
  // The tanker is at survey center, now 20 px left of the screen center.
  ui.tap(402,147,1);ui.paint();
  assert.equal(m.refueling.target,tanker);
  assert.ok(tags.some(s=>s.startsWith('ATLAS 2')));
});

test('multiplayer updates a moving target label and bearing without a tanker',t=>{
  let poll;
  install(t,{setInterval:fn=>{poll=fn;return 1},clearInterval:id=>{if(id===1)poll=null}});
  const f=jet(),target=position(f.pos.x,900,f.pos.z-1852);
  const actor={id:2,name:'Alpha',pos:target.toArray(),alive:true};
  const m={online:true,id:0,playerId:1,targetId:2,target,networkFrame:{actors:[actor]}};
  const ui=chart(t,f,m);
  ui.paint();assert.match(ui.fix.textContent,/ALPHA +000° +\/ +1.0 NM/);
  target.set(f.pos.x+1852,900,f.pos.z);
  actor.pos=target.toArray();actor.name='Bravo';
  ui.ctx.labels.length=0;
  poll();ui.paint();
  assert.match(ui.fix.textContent,/BRAVO +090° +\/ +1.0 NM/);
  assert.ok(ui.ctx.labels.includes('BRAVO'));
  assert.ok(!ui.ctx.labels.includes('ALPHA'));
  ui.dispose();assert.equal(poll,null);
});

test('the current objective is visible on opening and refitting each campaign and board chart',async t=>{
  for(const id of [...campaign,21,20,22,23,24,18,25])await t.test(missions[id].name,t=>{
    const m=sortie(id),f=new Flight(missions[id].start,()=>0,()=>{});
    const {points,index}=campaignRoute(m)||sortieRoute(m);
    const name=points[index].label,ui=chart(t,f,m);
    ui.paint();
    assert.ok(ui.ctx.labels.includes(name),name);
    assert.ok(ui.fix.textContent.startsWith(name+'  '),ui.fix.textContent);
    ui.ctx.labels.length=0;
    ui.canvas.clientWidth=375;ui.canvas.clientHeight=668;
    ui.resize();ui.click('fit');ui.paint();
    assert.ok(ui.ctx.labels.includes(name),'portrait · '+name);
  });
});

test('the Skala span remains visible between offscreen abutments and never repeats',()=>{
  const ctx=pen();
  const paint=x=>drawChartRoads(ctx,(u,v)=>[u-x+150,v+7000+90],1,300,180);
  paint(1850);
  assert.ok(ctx.calls.includes('lineTo'));
  ctx.calls.length=0;
  paint(1850+102400);
  assert.ok(!ctx.calls.includes('lineTo'));
});

test('each named place has a readable label when centered at close range',t=>{
  const f=jet(),ui=chart(t,f);
  for(let i=0;i<12;i++)ui.click('in');
  for(const [w,h] of [[1000,600],[375,668],[740,240]]){
    ui.canvas.clientWidth=w;ui.canvas.clientHeight=h;ui.resize();
    for(const {name,x,z} of chartPlaces()){
      f.pos.set(x,1200,z);
      ui.ctx.labels.length=ui.ctx.calls.length=0;
      ui.click('aircraft');ui.paint();
      const tag=name.toUpperCase();
      assert.equal(ui.ctx.labels.filter(s=>s===tag||s.startsWith(tag+'  ·  ')).length,1,name+' '+w+'×'+h);
    }
  }
});

test('cursor zoom, drag and resize preserve world coordinates beyond survey boundaries',t=>{
  const f=jet(),ui=chart(t,f);
  ui.paint();
  assert.equal(ui.canvas.width,2000);
  ui.tap(660,210);
  const p=waypoint(f);
  near(p.x,f.pos.x+160*30.5);near(p.z,f.pos.z-90*30.5);
  ui.send('wheel',660,210,0,{deltaY:-120});
  ui.tap(660,210);near(waypoint(f).distanceTo(p),0);
  ui.tap(670,210);assert.ok(waypoint(f).x-p.x<305);
  const mark=waypoint(f);
  ui.send('pointerdown',420,210);ui.send('pointermove',350,290);ui.send('pointerup',350,290);
  assert.equal(waypoint(f),mark);
  ui.tap(590,290);near(waypoint(f).distanceTo(p),0);
  ui.canvas.clientWidth=400;ui.canvas.clientHeight=760;ui.resize();ui.paint();
  ui.tap(290,370);near(waypoint(f).distanceTo(p),0);
  ui.click('aircraft');ui.tap(200,380);near(waypoint(f).x,f.pos.x);near(waypoint(f).z,f.pos.z);
  assert.match(ui.status.textContent,/ARRIVED/);
  ui.click('clear');assert.equal(waypoint(f),undefined);
  ui.dispose();ui.tap(10,20);assert.equal(waypoint(f),undefined);
});

test('touch pinch anchors the midpoint and neither pinch nor cancellation places a mark',t=>{
  const f=jet(),{tap,send,paint,click}=chart(t,f);
  tap(420,300,1);const initial=waypoint(f);
  send('pointerdown',370,300,1);send('pointerdown',470,300,2);
  send('pointermove',320,300,1);send('pointermove',520,300,2);
  send('pointerup',520,300,2);send('pointerup',320,300,1);
  send('pointerdown',50,50,1);send('pointercancel',50,50,1);
  assert.equal(waypoint(f),initial);
  tap(440,300,1);near(waypoint(f).x-initial.x,20*30.5/2);
  for(const key of ['in','out'])for(let i=0;i<60;i++)click(key);
  click('fit');paint();
});

test('chart commands follow the active input in the footer without changing the route',t=>{
  const f=jet(),ui=chart(t,f,undefined,'keyboard');
  assert.match(ui.status.innerHTML,/<kbd>Enter<\/kbd>Set waypoint/);
  assert.match(ui.clear.innerHTML,/<kbd>Del<\/kbd>Clear/);
  ui.send('wheel',610,140,0,{deltaY:-20});
  assert.match(ui.status.innerHTML,/<kbd>Click<\/kbd>Set waypoint/);
  assert.match(ui.status.innerHTML,/<kbd>Scroll<\/kbd>Zoom/);
  ui.send('pointerdown',140,80,1);ui.send('pointercancel',140,80,1);
  assert.match(ui.status.innerHTML,/<kbd>Tap<\/kbd>Set waypoint/);
  assert.match(ui.status.innerHTML,/<kbd>Pinch<\/kbd>Zoom/);
  assert.equal(ui.clear.innerHTML,'Clear');
  ui.key('ArrowLeft');
  assert.match(ui.status.innerHTML,/<kbd>Arrows<\/kbd>Pan/);
  assert.equal(waypoint(f),undefined);
});

test('keyboard pans the center marker, forwards M and Escape, and closing cancels terrain work',t=>{
  const timers=new Map();
  let id=0;
  install(t,{setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:n=>timers.delete(n)});
  function next(){
    const [n,fn]=timers.entries().next().value;
    timers.delete(n);fn();
  }
  const f=jet(),ui=chart(t,f);
  assert.equal(ui.key('Escape'),false);assert.equal(ui.key('KeyM'),false);
  assert.ok(ui.key('ArrowUp'));assert.ok(ui.key('Enter'));
  near(waypoint(f).z,f.pos.z-60*30.5);
  next();assert.equal(timers.size,1);
  ui.key('Equal');assert.equal(timers.size,1);
  while(timers.size)next();
  ui.paint();assert.ok(ui.ctx.calls.includes('putImageData'));
  ui.key('Delete');assert.equal(waypoint(f),undefined);
  ui.key('Enter');assert.ok(waypoint(f));
  assert.ok(ui.key('Backspace'));assert.equal(waypoint(f),undefined);
  ui.key('Home');next();ui.dispose();assert.equal(timers.size,0);
  assert.equal(ui.key('ArrowDown'),false);
});

test('a controller can place and clear marks without the opening X or closing B leaking through',t=>{
  const pad={connected:true,mapping:'standard',axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false,value:0}))};
  pad.buttons[2].pressed=true;
  let poll;
  install(t,{navigator:{getGamepads:()=>[pad]},setInterval:fn=>{poll=fn;return 5},clearInterval:()=>{poll=null}});
  const f=jet(),ui=chart(t,f);
  const button=(i,on)=>{pad.buttons[i].pressed=on;poll()};
  assert.match(ui.status.innerHTML,/<kbd>A<\/kbd>Set waypoint/);
  assert.match(ui.clear.innerHTML,/<kbd>Y<\/kbd>Clear/);
  poll();button(2,false);assert.ok(!ui.closed());
  ui.key('Home');
  assert.match(ui.status.innerHTML,/<kbd>Enter<\/kbd>Set waypoint/);
  pad.axes[0]=1;poll();pad.axes[0]=0;
  assert.match(ui.status.innerHTML,/<kbd>Left stick<\/kbd>Pan/);
  button(0,true);button(0,false);
  assert.ok(waypoint(f).x>f.pos.x);
  button(3,true);button(3,false);assert.equal(waypoint(f),undefined);
  button(1,true);assert.ok(!ui.closed());
  button(1,false);assert.ok(ui.closed());assert.equal(poll,null);
});

test('guidance uses horizontal range, closing speed, shortest turn and the active aircraft only',()=>{
  const f=jet();
  setWaypoint(f,f.pos.x,f.pos.z-NM,-160);
  const nav=guidance(f);
  assert.equal(nav.point.y,0);assert.equal(nav.course,'000');
  assert.equal(nav.nm,'1.0');assert.equal(nav.ete,'0:10');
  f.pos.y=12000;f.pos.z-=NM/2;
  assert.equal(guidance(f).nm,'0.5');assert.equal(guidance(f).ete,'0:05');
  f.forward.set(0,0,1);f.heading=359*Math.PI/180;
  assert.equal(guidance(f).ete,'');near(guidance(f).turn,Math.PI/180);
  f.pos.z-=NM/2;assert.ok(guidance(f).arrived);
  assert.equal(guidance(jet()),null);
  clearWaypoint(f);assert.equal(guidance(f),null);
});

test('the cue stays conformal ahead, moves to the edge and turns back for a waypoint behind',()=>{
  const view=ray=>waypointCue(ray,-1,100,60,40);
  assert.deepEqual(view(position(5,3,-10)),{x:50,y:-30,angle:null});
  const right=view(position(12,0,-10));
  near(right.x,60);near(right.y,0);near(right.angle,0);
  assert.equal(view(position(0,-500,20)).angle,Math.PI);
  assert.equal(view(position(0,-100,-5)).angle,Math.PI/2);
});

test('team battles map both bases and distinguish predicted impacts from air locks in both views',t=>{
  const f=jet();
  f.pos.set(2000,220,5000);
  const target=position(2000,0,0);
  const m={online:true,sandbox:true,id:0,path:[],index:0,target,team:'red',battle:{},
    baseMode:'bomb',air:false,ready:true,aim:1,loadout:{bombs:2,missiles:3},
    prediction:{point:target,time:5,range:5000}};
  const {paint,ctx}=chart(t,f,m);
  paint();
  assert.ok(ctx.labels.some(s=>s.includes('RED  ·  CARRIER')));
  assert.ok(ctx.labels.some(s=>s.includes('BLUE  ·  NORTH COAST')));
  assert.ok(!ctx.labels.includes('CONTACT'));
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  const display=projector(new Group());
  for(const [mode,label,action] of [['bomb','BOMB × 2','RELEASE'],['missile','ASM × 3','FIRE']]){
    m.baseMode=mode;
    const c=pen();
    drawHud(c,1280,720,f,m,camera,{},0,0,{},false,0,false);
    assert.ok(c.labels.includes(label));
    assert.ok(c.labels.some(s=>s.startsWith(action+'  5.0 S')));
    assert.ok(c.labels.some(s=>s.startsWith('AIRFIELD  ')));
    assert.ok(!c.labels.some(s=>s.startsWith('LOCK  ')||s.startsWith('RADAR  ')));
    ctx.arcs.length=0;
    f.time+=1;display(f,m,{},camera);
    // The combiner uses stroke lettering and renders an impact ring
    // instead of a target lock. Only canvas fallback text uses fillText.
    assert.equal(battleWeapon(m,' '),label.replace(' × ',' '));
    assert.equal(baseTarget(m),'AIRFIELD');
    assert.ok(ctx.arcs.includes(20));
    assert.ok(!ctx.arcs.includes(28));
  }
});

test('online lock, mission target, aim and weapon cues survive marking and clearing',t=>{
  const f=jet(),target=position(f.pos.x,f.pos.y,f.pos.z-2*NM);
  const m=Object.freeze({online:true,sandbox:true,id:0,path:[],index:0,target,air:true,ready:true,aim:1,shots:0});
  const {tap,click,paint,ctx}=chart(t,f,m);
  tap(720,85);paint();
  assert.ok(ctx.labels.includes('CONTACT'));assert.ok(ctx.labels.includes('WP'));
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  function labels(){
    const c=pen();
    drawHud(c,1280,720,f,m,camera,{},0,0,{},false,0,false);
    return c.labels;
  }
  const marked=labels();
  assert.ok(marked.some(s=>s.startsWith('WP  ')&&s.includes(' NM')));
  assert.ok(marked.some(s=>s.startsWith('LOCK  2.0 NM')));
  const deck=new Group(),display=projector(deck);
  f.time=1;display(f,m,{},camera);
  const tex=deck.children[0].material.uniforms.imagePlane.value,version=tex.version;
  click('clear');display(f,m,{},camera);
  assert.ok(tex.version>version,'refresh cockpit mark even at the same simulation time');
  assert.ok(!labels().some(s=>s.startsWith('WP')));
  assert.equal(m.target,target);assert.equal(m.aim,1);assert.equal(m.ready,true);
});

test('sortie cues identify contacts in both views and keep the objective separate from the route',t=>{
  const f=jet();
  f.pos.set(2000,1200,5000);
  const target=position(2000,1200,3000);
  const storyFlight={label:'RELAY',status:'COVER  1:29',actors:[
    {label:'MERCY',pos:position(2450,1200,3000)},
    {label:'INTERCEPTOR',pos:position(1550,1200,3000),hostile:true},
    {label:'HIDDEN',pos:position(1200,1200,3000),hidden:true},
    {label:'REAR',pos:position(2200,1200,6000)},
    {label:'RELAY',pos:target}
  ]};
  const m={id:12,storyFlight,target,path:[position(2000,1500,0)],index:0,
    button:'Link',ready:true,aim:.6,warning:'BREAK RIGHT'};
  const {ctx,paint}=chart(t,f,m);paint();
  assert.ok(ctx.labels.includes(storyFlight.label));
  const map=pen(),marks=[];
  map.arc=(x,y,r)=>{if(r===3&&x===0)marks.push(y)};
  miniMap(map,f,m,0,0,90);
  assert.ok(marks.some(y=>Math.abs(y+2000*90/(6*NM))<.01));
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  for(const view of [0,1]){
    const c=pen(),colors=new Map();
    c.fillText=function(s){colors.set(s,this.fillStyle)};
    drawHud(c,1280,720,f,m,camera,{},view,0,{},false,0,true);
    assert.equal(colors.get('MERCY'),'#74eaff');
    assert.equal(colors.get('INTERCEPTOR'),'#ff7652');
    for(const label of ['HIDDEN','REAR','RELAY'])assert.ok(!colors.has(label));
    if(view===0){
      for(const label of ['RELAY  1.08 NM',storyFlight.status,m.warning])assert.ok(colors.has(label),label);
      assert.ok(c.arcs.includes(23));
    }
  }
  // Orbiting the camera must not change the range from the aircraft.
  camera.position.z+=40;camera.updateMatrixWorld();
  const alternate=pen();
  drawHud(alternate,1280,720,f,m,camera,{},0,0,{},false,0,true);
  assert.ok(alternate.labels.includes('RELAY  1.08 NM'));
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  const display=projector(new Group());
  ctx.arcs.length=0;
  display(f,m,{},camera);
  for(const r of [21,28,34])assert.ok(ctx.arcs.includes(r),'glass cue radius '+r);
});

test('Palisade callsigns fit the opening formation without a missile prompt',async()=>{
  const {default:chapter}=await import('../dist/ch07.js');
  const {attach}=await import('../dist/payload.js');
  const noop=()=>{},ground=()=>0,f=new Flight(chapter.spec.start,ground,noop);
  const s={actors:[],flags:{}},m={id:32,storyFlight:s,path:chapter.spec.route.map(v=>position(...v))};
  attach(f,m);chapter.prepare(m,s);chapter.tick(f,m,1/60,noop,noop,ground,s);
  for(const [W,H] of [[1280,720],[812,375]]){
    const camera=new PerspectiveCamera(60,W/H,.1,90000);
    camera.position.copy(f.pos);camera.updateMatrixWorld();
    const c=pen(),names=[];
    c.fillText=(t,x,y)=>{
      c.labels.push(t);
      if(s.tracks.some(a=>a.label===t))names.push({t,x,y});
    };
    drawHud(c,W,H,f,m,camera,{},0,0,{},false,0,true);
    assert.deepEqual(names.map(p=>p.t),['One','Two','Three']);
    for(const [i,a] of names.entries())for(const b of names.slice(i+1))
      assert.ok(Math.abs(a.y-b.y)>=16||Math.abs(a.x-b.x)>=(a.t.length+b.t.length)*4.5);
    assert.ok(c.labels.includes(s.status));
    assert.ok(c.calls.includes('strokeText'));
  }
});

test('a raised launcher cue names the relay once and keeps desktop stores off the altitude line',async()=>{
  const {default:chapter}=await import('../dist/ch15.js');
  const {attach,weaponLabel}=await import('../dist/payload.js');
  const noop=()=>{},ground=()=>0,f=new Flight(chapter.spec.start,ground,noop);
  const s={actors:[],flags:{}},m={id:40,difficulty:1,storyFlight:s,rockets:[],path:chapter.spec.route.map(v=>position(...v))};
  attach(f,m);chapter.prepare(m,s);chapter.tick(f,m,1/60,noop,noop,ground,s);
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.lookAt(m.target);camera.updateMatrixWorld();
  const c=pen();
  drawHud(c,1280,720,f,m,camera,{},0,0,{},false,0,false);
  assert.equal(c.labels.filter(t=>t.startsWith('False relay')).length,1);
  assert.ok(c.labels.includes(s.status));
  assert.ok(c.labels.includes(weaponLabel(m.loadout,true)));
});

test('campaign, free flight, multiplayer and pursuit share the missile sight on the HUD and glass',t=>{
  const f=jet(),target=f.pos.clone().add(position(0,0,-1500));
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  const {ctx}=chart(t,f),display=projector(new Group());
  const storyFlight={label:'Raider 1',actors:[{hostile:true,pos:target,label:'Raider 1'}]};
  for(const mode of [{id:26,storyFlight},{id:0,sandbox:true,air:true},
    {id:0,sandbox:true,online:true,air:true,baseMode:'air'},{id:5}]){
    for(const [code,aim,label] of [['SEEK',.5,'TRACK 50%'],['LOCK',1,'LOCK'],['AWAY',0,'AWAY']]){
      const m={...mode,code,aim,target,path:[],index:0,shots:0,ready:code==='LOCK',button:code==='AWAY'?'':'Fire'};
      const hud=pen();
      drawHud(hud,1280,720,f,m,camera,{},0,0,{},false,0,false);
      assert.ok(hud.labels.includes(label+'  0.81 NM'),hud.labels.join(', '));
      if(mode.storyFlight)assert.equal(hud.labels.filter(s=>s==='Raider 1').length,1);
      ctx.arcs.length=0;
      f.time+=.05;display(f,m,{},camera);
      assert.equal(camera.userData.seekerOnGlass,true);
      assert.equal(ctx.arcs.includes(27*1.36),aim>0);
    }
  }
  target.x+=420;
  const m={id:26,target,storyFlight,code:'LOCK',aim:1,ready:true,button:'Fire'};
  f.time+=.05;display(f,m,{},camera);
  assert.equal(camera.userData.seekerOnGlass,false);
  const visor=pen();
  drawHud(visor,1280,720,f,m,camera,{},1,0,{},false,0,false);
  assert.ok(visor.arcs.length>0,'a turn beyond the combiner keeps the selected jet visible');
});

test('Free Flight starts put their named landmarks on the initial chart',async t=>{
  const {regionStarts}=await import('../dist/region-starts.js');
  for(const {start,name} of regionStarts){
    const f=new Flight(start,()=>0,()=>{});
    const {ctx,paint,dispose}=chart(t,f,{id:0,path:[],index:0});
    paint();
    assert.ok(ctx.labels.includes(name.toUpperCase()),name);
    dispose();
  }
});

test('Whitewater preserves the gate edges and projects the camera through the close pass',async()=>{
  const {gateStations,along}=await import('../dist/pass.js');
  const f=jet(),gate=gateStations[2],target=along(gate);
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  const m={id:25,target,station:gate-250,index:2,storyFlight:{actors:[],board:true,label:'Gate 3'},
    button:'Photo',aim:.5};
  f.pos.copy(along(m.station));
  camera.position.copy(f.pos);camera.lookAt(target);camera.updateMatrixWorld();
  for(const view of [0,1])for(const ready of [false,true]){
    m.ready=ready;m.aim=ready?1:.5;
    const c=pen(),colors=[];
    c.stroke=function(){colors.push(this.strokeStyle)};
    drawHud(c,1280,720,f,m,camera,{},view,0,{},false,0,true);
    assert.ok(colors.includes('#ffc16e94'));
    assert.ok(c.arcs.includes(21),'camera progress');
    if(view===0)assert.ok(c.labels.includes('RALT'));
    else assert.ok(colors.includes(ready?'#9fffb4':'#ffca57'));
  }
  m.storyFlight.board=false;
  const c=pen();
  drawHud(c,1280,720,f,m,camera,{},1,0,{},false,0,true);
  assert.ok(!c.arcs.includes(21));
});

test('interception uses the selected incoming missile and keeps projectiles out of actor tags',async()=>{
  const {configure,weaponLabel}=await import('../dist/payload.js');
  const f=jet(),target=f.pos.clone().add(position(0,0,-1000));
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  const m={id:20,loadout:configure(),button:'Fire',aim:1,ready:true,target,incoming:{pos:target},
    storyFlight:{status:'Cargo',label:'Inbound',actors:['missile','tracer'].map((kind,i)=>({
      kind,hostile:true,label:kind,pos:target.clone().add(position(i?300:-300,0,0))}))}};
  const render=view=>{
    const c=pen();
    drawHud(c,1280,720,f,m,camera,{},view,0,{},false,0,true);
    return c;
  };
  assert.ok(!render(1).calls.includes('lineTo'));
  const labels=render(0).labels;
  assert.ok(labels.includes('MISSILE • FIRE NOW'));
  assert.ok(labels.includes('Cargo · '+weaponLabel(m.loadout,true)));
  assert.ok(!labels.includes('missile')&&!labels.includes('tracer'));
  m.ready=false;
  assert.ok(render(0).labels.includes('MISSILE • AIM OR BREAK'));
  m.warning='PULL UP';
  assert.ok(render(0).labels.includes(m.warning));
  m.id=21;m.warning='';m.button='Arm';
  assert.ok(render(0).labels.includes('Cargo · '+weaponLabel(m.loadout,false)));
  assert.ok(render(0).labels.includes('MISSILE • BANK + PULL'));
});

test('selecting a tanker or its callsign routes to the air join, leaving weapons and manual fixes independent',async t=>{
  const {attach}=await import('../dist/payload.js');
  const f=jet(),enemy=position(f.pos.x,1500,f.pos.z-800);
  const tanker={id:0,name:'Atlas 1',pos:position(f.pos.x+6100,7800,f.pos.z),heading:0,speed:220,ias:280,
    forward:f.forward.clone(),rot:f.rot.clone()};
  const m={id:0,path:[],index:0,tankers:[tanker],target:enemy,air:true,sandbox:true};
  attach(f,m);f.fuel=1000;
  const ui=chart(t,f,m);
  let tag;
  ui.ctx.fillText=(text,x,y)=>{
    ui.ctx.labels.push(text);
    if(text.startsWith('ATLAS 1'))tag={text,x,y};
  };
  ui.paint();
  assert.match(tag.text,/ATLAS 1.*25,591 FT/);
  ui.tap(tag.x+3,tag.y,1);
  assert.equal(m.refueling.target,tanker);
  assert.equal(m.refueling.mark,waypoint(f));
  assert.match(ui.status.textContent,/ATLAS 1.*25,591 FT/);
  ui.ctx.labels.length=0;
  ui.paint();
  assert.ok(!ui.ctx.labels.includes('WP'));
  assert.equal(m.target,enemy);
  ui.tap(200,100);ui.paint();
  assert.match(ui.status.textContent,/WP/);
  assert.ok(ui.ctx.labels.includes('WP'));
  ui.click('clear');ui.paint();
  assert.equal(waypoint(f),undefined);
  // The icon is 100 CSS pixels east of center at this scale, regardless
  // of display pixel density. Track it after a pan and zoom as well.
  ui.tap(600,300+400/30.5);
  assert.ok(waypoint(f));
  assert.equal(m.refueling.mark,waypoint(f));
  ui.click('clear');
  ui.send('wheel',600,300+400/30.5,0,{deltaY:-80});
  ui.send('pointerdown',420,210);ui.send('pointermove',357,210);ui.send('pointerup',357,210);
  ui.tap(537,300+400/30.5,1);
  assert.match(ui.status.textContent,/ATLAS 1/);
});

test('Fit includes distant tankers without losing the nearby donor behind the player symbol',t=>{
  const f=jet();
  const tankers=[0,1].map(id=>({id,name:'Atlas '+(id+1),pos:position(f.pos.x+id*84000,8200,f.pos.z),
    heading:Math.PI,speed:210,ias:259,forward:f.forward.clone(),rot:f.rot.clone()}));
  const m={id:0,path:[],index:0,tankers};
  const ui=chart(t,f,m);
  ui.paint();
  assert.ok(ui.ctx.labels.some(s=>s.startsWith('ATLAS 1')));
  assert.ok(!ui.ctx.labels.some(s=>s.startsWith('ATLAS 2')));
  ui.ctx.labels.length=0;
  ui.click('fit');ui.paint();
  for(const i of [1,2])assert.ok(ui.ctx.labels.some(s=>s.startsWith('ATLAS '+i)));
});

test('all six Atlas callsigns and altitudes fit desktop and phone charts across patrol layouts',async t=>{
  const {startTankers}=await import('../dist/tankers.js');
  const f=jet(),m={id:0,path:[],index:0};
  f.pos.set(2000,1200,1000);
  startTankers(m,{seed:0});
  const ui=chart(t,f,m);
  for(const [w,h] of [[852,266],[740,240],[375,668],[1440,675]]){
    ui.canvas.clientWidth=w;ui.canvas.clientHeight=h;ui.resize();
    for(let seed=0;seed<70;seed++){
      startTankers(m,{seed});
      ui.click('fit');ui.ctx.labels.length=0;ui.paint();
      for(const tanker of m.tankers){
        const tag=tanker.name.toUpperCase();
        const height=Math.round(tanker.pos.y*3.28084).toLocaleString('en-US')+' FT';
        assert.equal(ui.ctx.labels.filter(s=>s.startsWith(tag)).length,1,w+'×'+h+' seed '+seed+' '+tag);
        assert.ok(ui.ctx.labels.some(s=>s.endsWith(height)),w+'×'+h+' seed '+seed+' '+height);
      }
    }
  }
});
