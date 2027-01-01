import test from 'node:test';
import assert from 'node:assert/strict';
import {missions} from '../dist/missions.js';
import {bindSorties,firstMove,missionSteps,prepareTakeoff} from '../dist/briefing.js';
import {briefingMap} from '../dist/briefmap.js';

test('sortie preview, launch and Back agree across pointer, keyboard and rotation',()=>{
  let compact=false,focused,selected,opened;
  const action={dataset:{},getClientRects:()=>compact?[]:[{}]};
  const rows=[21,20,22].map(id=>({
    dataset:{id:String(id)},setAttribute(name,value){this[name]=value},
    focus(){focused=id;this.onfocus?.()},scrollIntoView(){}
  }));
  const show=id=>bindSorties(rows,action,id,i=>missions[selected=i].name,i=>{opened=i});
  show(21);
  rows[1].onclick();
  rows[0].onpointerenter?.({pointerType:'mouse'});
  rows[2].focus();
  assert.equal(opened,undefined);
  assert.equal(selected,20);
  assert.equal(action.textContent,'View briefing');
  assert.equal(action.ariaLabel,'View briefing for Night Shift');
  action.onclick();
  assert.equal(opened,20);
  show(opened);
  assert.deepEqual(rows.map(r=>r.tabIndex),[-1,0,-1]);
  rows[1].onkeydown({key:'ArrowUp',preventDefault(){}});
  assert.equal(focused,21);
  assert.equal(action.ariaLabel,'View briefing for Breakwater');
  action.onclick();
  assert.equal(opened,21);
  compact=true;
  rows[2].onclick();
  assert.equal(opened,22);
});

test('story briefing includes the opening instruction and lesson without a second prompt',()=>{
  for(let id=12;id<=19;id++){
    const spec=missions[id],steps=missionSteps(id,spec);
    assert.equal(spec.steps.length,3);
    assert.ok(steps.includes(spec.detail),spec.name);
    for(const step of spec.steps)assert.ok(steps.includes(step),spec.name);
    for(const touch of [true,false]){
      const lesson=firstMove(id,spec,{touch});
      assert.ok(lesson.includes(spec.lesson),spec.name);
      assert.doesNotMatch(lesson,/undefined|Fly the markers|<button|Flight paused|Take control/);
    }
  }
});

test('Mercy briefing teaches the selected pitch axis only with control hints',()=>{
  const ready=(options,pad)=>firstMove(26,missions[26],{hints:true,...options},pad);
  assert.match(ready({invert:true}),/↓ to climb/);
  assert.match(ready({touch:true,invert:false}),/Stick up to climb/);
  assert.match(ready({touch:true,invert:true}),/Stick down to climb/);
  assert.match(ready({invert:false},true),/Pull back to climb/);
  assert.doesNotMatch(ready({hints:false},true),/Left stick|to climb/);
});

test('legacy briefings still give aircraft and strike controls',()=>{
  assert.match(missionSteps(1),/145 kt/);
  assert.match(firstMove(1,missions[1],{invert:true}),/↓ to climb/);
  assert.match(firstMove(11,missions[11],{touch:true}),/Stick to aim/);
});

function countdown(t){
  let frame,live=true,removed=false;
  const labels=[],clock={setAttribute(){},remove(){removed=true}};
  const doc=Object.assign(new EventTarget(),{
    hidden:false,hasFocus:()=>false,createElement:()=>clock,body:{append(node){assert.equal(node,clock)}}
  });
  for(const [key,value] of Object.entries({document:doc,requestAnimationFrame:fn=>{frame=fn}})){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  }
  const result=prepareTakeoff(()=>live,()=>labels.push(clock.textContent));
  return {result,labels,advance(now){const fn=frame;frame=null;fn(now)},
    hidden(value){doc.hidden=value;doc.dispatchEvent(new Event('visibilitychange'))},
    cancel(){live=false},complete(){assert.ok(removed);assert.equal(frame,null)}};
}

test('takeoff counts automatically over the flight and completes once without a focus check',async t=>{
  const c=countdown(t);
  for(const ms of [0,250,1000,1500,2000,2999,3000])c.advance(ms);
  assert.deepEqual(c.labels,['Control in 3','Control in 2','Control in 1']);
  assert.equal(await c.result,true);
  c.complete();
});

test('a hidden tab gets three visible seconds on return, even with suspended animation frames',async t=>{
  const c=countdown(t);
  c.advance(100);c.advance(1900);
  c.hidden(true);c.advance(8500);c.hidden(false);
  c.advance(9000);c.advance(11999);
  assert.deepEqual(c.labels,['Control in 3','Control in 2','Control in 3','Control in 1']);
  c.advance(12000);
  assert.equal(await c.result,true);
  c.complete();
});

test('leaving during staging prevents an old countdown from starting a flight',async t=>{
  const c=countdown(t);
  c.advance(0);c.cancel();c.advance(4000);
  assert.equal(await c.result,false);
  c.complete();
});

function mapLabels(id,difficulty,routes=[]){
  const labels=[];
  let line=[];
  const context=new Proxy({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createRadialGradient:()=>({addColorStop(){}}),
    createLinearGradient:()=>({addColorStop(){}}),
    measureText:text=>({width:text.length*14}),
    beginPath(){line=[]},
    lineTo(x,y){line.push([x,y])},
    stroke(){if(this.lineWidth===7.5)routes.push(line)},
    fillText(text,x,y){labels.push({text,x,y})}
  },{get:(obj,key)=>obj[key]??(()=>{})});
  briefingMap({getContext:()=>context},id,difficulty);
  return labels;
}

test('Open Frequency connects numbered stops with tasks without a fixed intercept gate',()=>{
  const steps=missionSteps(26,missions[26]);
  assert.match(steps,/Sound · 1–2.*On join.*Ridges · 3–9/);
  const labels=mapLabels(26);
  for(const text of ['JOIN','INTERCEPT ON JOIN','RIDGES']){
    const tag=labels.find(l=>l.text===text);
    assert.ok(tag,text);
    for(const other of labels)if(tag!==other)
      assert.ok(Math.abs(tag.y-other.y)>42||Math.abs(tag.x-other.x)>46+7*(text.length+other.text.length),
        text+' overlaps '+other.text);
  }
});

test('Silent Shutter plots the uplinks and exit clear of other labels',()=>{
  const labels=mapLabels(6);
  for(const name of ['CLIMB','DISH','RIDGE','BAY','RELAY A','RELAY B','EXIT']){
    const tag=labels.find(l=>l.text===name);
    assert.ok(tag,name);
    for(const other of labels)if(tag!==other)
      assert.ok(Math.abs(tag.y-other.y)>42||Math.abs(tag.x-other.x)>46+7*(name.length+other.text.length),
        name+' overlaps '+other.text);
  }
});

test('story maps plot each flown waypoint in order within the atlas',()=>{
  for(let id=12;id<=19;id++)for(const difficulty of id===12?[0,undefined,'2',3]:[undefined]){
    const spec=missions[id];
    const labels=mapLabels(id,difficulty).filter(l=>/^\d+$/.test(l.text));
    assert.ok(spec.route.length);
    const expected=id===12&&!(difficulty>=2)?['1','2','3','4','6']:spec.route.map((_,i)=>String(i+1));
    assert.deepEqual(labels.map(l=>l.text),expected,spec.name);
    for(const {x,y} of labels)assert.ok(x>=21&&x<=1259&&y>=21&&y<=939,spec.name);
    for(const [i,a] of labels.entries())for(const b of labels.slice(i+1))
      assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=42,spec.name+' overlaps '+a.text+' and '+b.text);
  }
});

test('contact briefing and instructions reflect the fitted camera and explain opposition',()=>{
  for(const [inner,range] of [['recon','1.2'],['tank','0.8']]){
    const loadout={inner};
    const brief=missionSteps(3,missions[3],loadout);
    assert.ok(brief.includes(range+' NM'));
    assert.match(firstMove(3,missions[3],{loadout}),/Shift to close/);
    assert.match(brief,/SCAN/);
  }
  assert.match(missionSteps(2),/SCAN/);
  assert.match(missionSteps(10),/breaks guidance/);
});


test('Whitewater marks every timing board and Breakwater identifies both ships clear of the compass',()=>{
  for(const [id,names] of [[25,['PHOTO 3','PHOTO 10','PHOTO 15','FINISH']],[21,['TENDER','SUPPLY SHIP','EXIT']]]){
    const labels=mapLabels(id);
    for(const name of names){
      const tag=labels.find(l=>l.text===name);
      assert.ok(tag,name);
      assert.ok(tag.y>200||tag.x+7*name.length+23<1115,name+' crowds the compass');
      for(const other of labels)if(tag!==other)
        assert.ok(Math.abs(tag.y-other.y)>42||Math.abs(tag.x-other.x)>46+7*(name.length+other.text.length),
          name+' overlaps '+other.text);
    }
  }
});

test('Switchback follows the river through each relay window',()=>{
  const routes=[],labels=mapLabels(18,1,routes);
  assert.equal(routes.length,1);
  const [river]=routes;
  assert.ok(river.length>800);
  assert.ok(labels.some(l=>l.text==='RIVER ELEVATION'));
  for(const {x,y,text} of labels.filter(l=>/^\d+$/.test(l.text))){
    assert.ok(river.some(([a,b])=>Math.hypot(a-x,b-y)<1),'window '+text);
  }
});

test('both lights branch from entry and share an unnumbered crossing',()=>{
  const routes=[],labels=mapLabels(35,1,routes).map(l=>l.text);
  assert.ok(!labels.some(text=>/^\d+$/.test(text)));
  for(const name of ['RESCUE 045°','CHARTS 135°','CROSS & RETURN'])assert.ok(labels.includes(name));
  assert.equal(routes.length,3);
  const [[start,north],[entry,south],cross]=routes;
  assert.deepEqual(start,entry);
  assert.ok(north[1]<start[1]&&start[1]<south[1]);
  assert.deepEqual(cross,[north,south]);
});

test('new chapters keep numbered stops legible and show the direct approach',()=>{
  for(let id=26;id<=40;id++){
    if(id===35)continue;
    const routes=[],labels=mapLabels(id,1,routes),marks=labels.filter(l=>/^\d+$/.test(l.text));
    assert.equal(marks.length,missions[id].route.length,missions[id].name);
    for(const [i,a] of marks.entries()){
      assert.ok(a.x>=21&&a.x<=1259&&a.y>=21&&a.y<=939,missions[id].name);
      for(const b of marks.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=42,
        missions[id].name+' overlaps '+a.text+' and '+b.text);
    }
    if(id===34){
      assert.ok(labels.some(l=>l.text==='DIRECT'));
      assert.deepEqual(routes[1],[routes[0][0],routes[0][2]]);
    }
  }
});
