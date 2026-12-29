import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {setWaypoint,waypoint,clearWaypoint} from '../dist/navigation.js';
import {activeTanker,drawTankerGuide,tankerDirector} from '../dist/atlas-hud.js';
import {startTankers,requestTanker} from '../dist/tankers.js';
import {drawHud} from '../dist/hud.js';

function flight(){
  const f=new Flight({pos:[0,7500,2000],speed:207,hdg:0,throttle:.55},()=>0,()=>{});
  f.fuel=1250;f.fuelCapacity=2500;
  const target={pos:position(0,8000,-4000),ias:282,heading:Math.PI/2,name:'Atlas 1',boom:.5};
  setWaypoint(f,1700,-4000,7990);
  const m={refueling:{target,mark:waypoint(f),phase:'intercept',command:'Join from behind · HDG 090',distance:6000}};
  return {f,m,r:m.refueling};
}
function camera(f,w,h){
  const cam=new PerspectiveCamera(60,w/h,1,70000);
  cam.position.copy(f.pos);cam.quaternion.copy(f.rot);cam.updateMatrixWorld();
  return cam;
}
function pen(w,h){
  const text=[],bars=[],arcs=[];
  let depth=0;
  return new Proxy({text,bars,arcs,
    save(){depth++},restore(){depth--},get depth(){return depth},
    strokeText(){},setLineDash(){},
    fillText(label,x,y,width){
      assert.ok(Number.isFinite(x)&&Number.isFinite(y),label);
      if(width!==undefined){
        assert.ok(y>0&&y<h&&x>0&&x<w,label);
        assert.ok(width>0&&Number.isFinite(width));
        assert.ok(this.textAlign==='right'?x-width>=0:x+width<=w);
      }
      text.push(label);
    },
    fillRect(x,y,width,height){bars.push({x,y,width,height})},
    arc(x,y,r){arcs.push({x,y,r})}
  },{get:(o,k)=>o[k]??((...args)=>assert.ok(args.every(Number.isFinite),k))});
}
function draw({f,m},w=1280,h=720,bounds=null,cockpit=false){
  const c=pen(w,h);
  drawTankerGuide(c,w,h,f,activeTanker(f,m),camera(f,w,h),{
    cockpit,bounds,scale:Math.max(.7,Math.min(w/1280,h/810)),readability:0,
    headingY:bounds?.top+bounds?.bar/2||47,headingTape:true
  });
  assert.equal(c.depth,0);return c;
}

test('the selected route shows range and indicated knots with visual steering and yields to a manual mark',()=>{
  const s=flight(),view=draw(s);
  assert.match(view.text.join(' / '),/ATLAS 1.*3.2 NM.*26247 FT.*282 KT.*W.*POWER/);
  assert.ok(!view.text.includes(s.r.command));
  const d=tankerDirector(s.f,s.r);
  assert.ok(d.x>0&&d.y>0&&d.offset<0);
  assert.equal(d.direction,1);
  setWaypoint(s.f,500,100,0);assert.equal(activeTanker(s.f,s.m),null);
  clearWaypoint(s.f);assert.equal(activeTanker(s.f,s.m),null);
});

test('the fly-to diamond moves up and right for a correction to starboard, then gives way to fuel progress',()=>{
  const s=flight();
  Object.assign(s.r,{phase:'deploying',distance:32,dx:6,dy:3,command:'Hold speed · Stabilizing'});
  const a=draw(s);
  assert.ok(a.text.includes('BOOM'));
  assert.equal(a.bars.at(-1).width,.5*a.bars.at(-2).width);
  const dot=tankerDirector(s.f,s.r);
  s.r.dx=s.r.dy=0;
  const centre=tankerDirector(s.f,s.r);
  assert.ok(dot.x>centre.x&&dot.y>centre.y);
  assert.equal(centre.x,0);assert.equal(centre.y,0);
  Object.assign(s.r,{phase:'connected',delivered:413,command:'Fuel flowing · Hold formation'});
  const b=draw(s);
  assert.ok(tankerDirector(s.f,s.r).docked);
  assert.match(b.text.join(' / '),/\+413 KG.*FUEL.*50%/);
  assert.equal(b.bars.at(-1).width,.5*b.bars.at(-2).width);
  s.r.phase='complete';s.f.fuel=s.f.fuelCapacity-.1;
  assert.match(draw(s).text.join(' / '),/100%/);
});

test('tanker guidance fits a compact landscape or portrait viewport in both cameras',()=>{
  for(const [w,h,bounds] of [
    [844,390,{left:47,right:47,top:8,nav:209,bar:42}],
    [670,320,{left:44,right:44,top:5,nav:185,bar:37}],
    [568,320,{left:8,right:8,top:5,nav:175,bar:35}],
    [320,568,{left:12,right:12,top:28,nav:185,bar:37}]
  ]){
    for(const cockpit of [true,false]){
      const s=flight();
      s.r.target.heading=s.f.heading;
      s.r.delta=30;
      for(const phase of ['intercept','match','connected']){
        Object.assign(s.r,{phase,dx:4,dy:-1,distance:phase==='intercept'?5800:72});
        const p=draw(s,w,h,bounds,cockpit);
        assert.ok(p.text.some(x=>x.includes(phase==='connected'?'+0 KG':'282 KT')));
        if(phase==='match')assert.deepEqual(p.text.filter(v=>v.toUpperCase()==='BRAKE'),['BRAKE']);
        const panel=p.bars[0];
        assert.ok(panel.y>=bounds.top&&panel.y+panel.height<h*.45);
        if(panel.y<bounds.top+bounds.bar)assert.ok(w-panel.x<w-bounds.right-bounds.nav);
      }
    }
  }
});

test('chase and cockpit suppress duplicate WP cues and yield to warnings, camera follow and HUD hiding',()=>{
  const {f}=flight(),m={id:0},cam=camera(f,1280,720);
  startTankers(m,{seed:.43,practice:true});
  requestTanker(f,m,m.tankers[0]);
  for(const view of [0,1]){
    const render=(state={},input={},hide=false)=>{
      const c=pen(1280,720);
      drawHud(c,1280,720,f,{...m,...state},cam,{},view,0,input,hide,0,true);
      assert.equal(c.depth,0);
      return c.text.join(' / ');
    };
    assert.match(render(),/ATLAS 1/);
    assert.doesNotMatch(render(),/\bWP\b/);
    for(const state of [{warning:'PULL UP'},{incoming:{}},{rescue:{}}])
      assert.doesNotMatch(render(state),/ATLAS 1/);
    assert.doesNotMatch(render({},{weaponCamera:{}}),/ATLAS 1/);
    assert.doesNotMatch(render({},{},true),/ATLAS 1/);
  }
  setWaypoint(f,150,100,0);
  const c=pen(1280,720);
  drawHud(c,1280,720,f,m,cam,{},0,0,{},false,0,true);
  assert.match(c.text.join(' / '),/\bWP\b/);
  assert.doesNotMatch(c.text.join(' / '),/ATLAS 1/);
});

test('closure rail, controls and visual action agree on both sides of the refuelling window',()=>{
  const {r,f}=flight();
  r.target.heading=f.heading;
  Object.assign(r,{phase:'match',dx:4,dy:0,dz:100,distance:100,delta:23});
  const fast=tankerDirector(f,r);
  assert.equal(fast.action,'BRAKE');assert.equal(fast.cap,'B');
  assert.ok(fast.offset>.2&&fast.direction===-1);
  assert.equal(tankerDirector(f,r,{gamepad:true}).cap,'LT');
  assert.equal(tankerDirector(f,r,{},true).cap,'Brake');
  r.delta=-19;
  const slow=tankerDirector(f,r);
  assert.ok(slow.offset<-.2&&slow.direction===1);
  assert.equal(slow.action,'POWER');
  r.delta=0;
  assert.equal(tankerDirector(f,r).action,'HOLD');
  assert.equal(tankerDirector(f,r,{brake:true}).action,'RELEASE');
  r.dz=-15;
  assert.equal(tankerDirector(f,r).action,'REJOIN');
  f.gearTarget=1;
  assert.equal(tankerDirector(f,r,{gearKey:'K'}).cap,'K');
});
