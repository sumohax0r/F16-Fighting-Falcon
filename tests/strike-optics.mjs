import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Mesh,ShaderMaterial} from '../dist/three.module.js';
import {terrainGrid} from '../dist/terrain.js';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {targetingCamera} from '../dist/sensor.js';
import {strikeControls,toggleStrikeView,drawStrikeOptics} from '../dist/strike-optics.js';

function run(altitude=5500,speed=235,hdg=0){
  const f=new Flight({pos:[0,altitude-160,13000],speed:speed+58,throttle:1,pitch:-3,hdg},()=>0,()=>{});
  const target=position(0,5,0),aim=target.clone(),runIn=position(0,0,-1);
  const s={aim,target,runIn,optics:true,speed,altitude,releaseIn:19.4,weapon:'Test',targetLabel:'Radar'};
  const m={id:9,strike:s,sensor:aim,aim:0};
  attach(f,m,{outer:'bombXL'});
  return {f,m,s};
}

test('sensor entry captures the flight path with both bank modes, even with a heavy load',()=>{
  for(const assisted of [true,false])for(const [height,speed,heading,hz] of [
    [1750,190,-25,30],[5500,235,35,60],[9500,255,-45,120]
  ]){
    const {f,m,s}=run(height,speed,heading);
    for(let i=0;i<23*hz;i++){
      const u=strikeControls(f,m,{pitch:1,roll:-1},1/hz,assisted);
      const count=120/hz;
      for(let j=0;j<count;j++)f.step(1/120,u,assisted,height<3000?.85:0);
    }
    const lateral=(s.target.x-f.pos.x)*Math.cos(f.heading)+(s.target.z-f.pos.z)*Math.sin(f.heading);
    assert.ok(!f.failure);
    assert.ok(Math.abs(f.alt-height)<8);
    assert.ok(Math.abs(f.speed-speed)<8);
    assert.ok(Math.abs(lateral)<18);
    assert.ok(Math.abs(f.bank)<.06);
    assert.deepEqual(s.aim,s.target,'physical flight inputs must never move a stabilized sight');
  }
});

test('screen steering follows the run, independent of inverted pitch, and has finite search limits',()=>{
  const {f,m,s}=run();
  s.runIn.set(1,0,0);
  for(let i=0;i<60;i++)strikeControls(f,m,{slewX:1,slewY:-1,pitch:1},1/60);
  assert.ok(s.aim.x>8&&s.aim.z>8);
  for(let i=0;i<600;i++)strikeControls(f,m,{slewY:-1},1/60);
  assert.ok(s.aim.x>400&&s.aim.distanceTo(s.target)<=425.0001);
  const saved=s.aim.clone();
  assert.ok(toggleStrikeView(m));
  for(let i=0;i<60;i++)assert.ok(strikeControls(f,m,{slewX:-1},1/60));
  assert.deepEqual(s.aim,saved);
  assert.ok(toggleStrikeView(m));
  for(let i=0;i<60;i++)strikeControls(f,m,{throttle:-1},1/60);
  assert.ok(s.aim.x<saved.x-70);
  s.optics=false;
  assert.equal(toggleStrikeView(m),false);
  assert.equal(strikeControls(f,m,{},1/60),null);
  assert.equal(strikeControls(f,{}, {},1/60),null);
});

test('autopilot does not turn back over the target or steer on a failed or grounded aircraft',()=>{
  const {f,m}=run();
  f.pos.z=150;f.sync();
  for(let i=0;i<360;i++)f.step(1/60,strikeControls(f,m,{},1/60),false);
  assert.ok(f.pos.z< -800&&Math.abs(f.heading)<.01);
  f.failure='Hydraulics';
  assert.equal(strikeControls(f,m,{},1/60),null);
  f.failure='';f.grounded=true;
  assert.equal(strikeControls(f,m,{},1/60),null);
});

test('video uses the landscape camera and registers its cues to the last actual exposure',()=>{
  const {f,m,s}=run();
  s.aim.x=-80;s.impact=s.target.clone();
  const scene=new Scene(),sizes=[];
  let target,exposures=0;
  const camera=targetingCamera({
    getClearColor(){},setClearColor(){},clear(){},clearDepth(){},
    setRenderTarget(rt){target=rt},
    render(root,cam){
      if(root!==scene)return;
      assert.ok(cam.isPerspectiveCamera);
      assert.equal(target.width,target.height);
      sizes.push(target.width);
      assert.ok(s.aim.clone().project(cam).lengthSq()<1.01);
      exposures++;
    }
  },scene);
  const take=(quality=2)=>camera.take(f,m,{haze:0},1,quality,true);
  take();
  assert.ok(s.frame.point.x>0);
  const previous=s.frame.point.clone();
  assert.deepEqual(s.frame.impact,s.frame.point);
  f.time+=.001;s.aim.x=0;take();
  assert.equal(exposures,1);assert.deepEqual(s.frame.point,previous);
  f.time+=.1;take(0);
  assert.ok(Math.abs(s.frame.point.x)<1e-6);
  assert.deepEqual(sizes,[768,384]);
  for(const [w,h] of [[1440,900],[844,390],[390,844],[640,320],[1024,768]]){
    camera.show(m,w,h);
    const {x,y,size}=m.inset;
    assert.ok(size>Math.min(w,h)*.65);
    assert.ok(x>0&&x+size<w&&y>0&&y+size<h);
    assert.ok(y+size<h*.95-46,'the desktop action key should not cover the video');
    const strings=[];
    const ctx=new Proxy({fillText:text=>strings.push(text)},{get:(obj,k)=>obj[k]??(()=>{})});
    assert.equal(drawStrikeOptics(ctx,w,h,f,m,{},w<1000),true);
    assert.ok(strings.includes('AUTOPILOT')&&strings.includes('19.4 s'));
    m.ready=true;strings.length=0;drawStrikeOptics(ctx,w,h,f,m,{},w<1000);
    assert.ok(strings.includes('RELEASE NOW'));
    m.ready=false;
  }
  toggleStrikeView(m);take();
  assert.equal(m.scope,null);
  assert.equal(drawStrikeOptics(null,0,0,f,m),false);
  assert.equal(exposures,2);
  s.optics=false;take();
  assert.equal(sizes.at(-1),320,'the normal cockpit camera returns to a compact buffer');
});

test('a delayed impact has its own recording, fuse and handover cues, with no release instruction',()=>{
  const {f,m,s}=run();
  m.id=11;
  m.inset={x:150,y:32,size:450};
  m.bomb={};
  s.impactIn=8.3;s.evidence=.43;
  s.frame={point:position(),range:12000,span:150};
  const labels=new Set();
  const ctx=new Proxy({fillText:t=>labels.add(t)},{get:(obj,k)=>obj[k]??(()=>{})});
  function read(){
    labels.clear();
    drawStrikeOptics(ctx,750,580,f,m,{},false);
    assert.ok(!labels.has('RELEASE'));
    return labels;
  }
  assert.ok(read().has('RECORD 43%'));
  s.evidence=1;
  assert.ok(read().has('RECORDED'));
  m.code='FUSE';
  assert.ok(read().has('DELAYED FUSE'));
  m.bomb=null;s.review=.6;s.hits=1;m.text='Target disabled';
  assert.ok(read().has('TARGET DOWN'));
  assert.ok(labels.has('HANDOVER')&&labels.has('3.4 s'));
});

test('the distant sensor grid is resident, registered to the target and invisible in normal flight',()=>{
  const {f,m,s}=run();
  s.target.set(12750,2384,-19475);
  s.aim.copy(s.target);
  s.plan={kind:'station'};
  const scene=new Scene(),land=new Mesh(terrainGrid(0),new ShaderMaterial());
  land.name='Haldor Range';
  scene.fog={density:.00016};
  land.material.uniforms.fog={value:.000155};
  scene.add(land);
  let resident;
  const camera=targetingCamera({
    getClearColor(){},setClearColor(){},clear(){},setRenderTarget(){},
    render(root,cam){
      const site=root.getObjectByName('Sensor relief');
      if(!s.optics){
        assert.equal(scene.fog.density,.00016);
        assert.equal(land.material.uniforms.fog.value,.000155);
        assert.ok(!site.visible);
        assert.ok(root.getObjectByName('Scope terrain').visible);
        return;
      }
      assert.ok(!land.visible&&site.visible);
      assert.ok(scene.fog.density<.00005&&land.material.uniforms.fog.value<.00005);
      assert.ok(cam.layers.test(site.layers)&&!land.layers.test(site.layers));
      assert.equal(site.material,land.material);
      assert.ok(Math.abs(site.position.x+cam.position.x-s.target.x)<7.5);
      assert.ok(Math.abs(site.position.z+cam.position.z-s.target.z)<7.5);
      resident??=site.geometry;
      assert.equal(site.geometry,resident);
      assert.ok(resident.attributes.position.count<32768);
    }
  },scene);
  const index=land.geometry.index;
  for(let i=0;i<3;i++){
    f.time++;f.pos.x+=154;
    s.optics=i!==2;
    camera.take(f,m,{haze:0},1,1,true);
    assert.ok(!scene.getObjectByName('Sensor relief').visible&&land.visible);
    assert.equal(scene.fog.density,.00016);
    assert.equal(land.material.uniforms.fog.value,.000155);
    assert.equal(land.geometry.index,index);
    assert.deepEqual(land.position,position(0,0,0));
  }
});

test('all pod lessons show a prominent countdown before green, with a distinct first-lesson queue',()=>{
  const {f,m,s}=run();
  m.inset={x:100,y:20,size:240};
  s.frame={point:position(),range:3000,span:120};
  m.aim=1;
  const labels=[];
  const ctx=new Proxy({fillText:t=>labels.push(t)},{get:(obj,k)=>obj[k]??(()=>{})});
  function banner(){
    labels.length=0;
    drawStrikeOptics(ctx,440,320,f,m,{},true);
    return labels.find(t=>t.includes('  ·  '));
  }
  for(const [id,window] of [[9,.35],[10,1.45],[11,.64]]){
    m.id=id;s.window=window;s.releaseIn=window+3.5;
    assert.equal(banner(),'GET READY  ·  3.5 s');
    assert.ok(!labels.includes('RELEASE NOW'));
  }
  m.id=9;s.window=.35;s.releaseIn=.65;s.canQueue=true;
  assert.equal(banner(),'QUEUE NOW  ·  0.3 s');
  assert.ok(labels.includes('Tap Release'));
  s.queued=true;
  assert.equal(banner(),'QUEUED  ·  KEEP CENTERED');
  assert.ok(!labels.includes('Tap Release'));
  s.queued=s.canQueue=false;s.override=true;s.releaseIn=2.85;
  assert.equal(banner(),'WAIT FOR GREEN  ·  2.5 s');
  assert.ok(labels.includes('Override to drop early'));
});

test('touch optics clear the stick and release button, including after rotation',()=>{
  const camera=targetingCamera({clearDepth(){},render(){}},new Scene());
  const m={scope:{},strike:{optics:true}};
  for(const [w,h,top,bottom,bar,key,stick] of [
    [320,568,8,12,37,41,108],[390,844,44,34,41,50,137],[768,1024,20,24,46,52,150]
  ]){
    camera.show(m,w,h,true,{top,bottom,bar,key,columns:192});
    const {y,size}=m.inset;
    assert.ok(y>=top+bar+70);
    assert.ok(y+size<h-bottom-bar-key-stick-21);
    assert.ok(y+size<h-bottom-4*key-28);
    assert.ok(size>=200);
  }
  camera.show(m,640,320,true);
  assert.ok(m.inset.x>160&&m.inset.y>0);
  camera.show(m,320,568,true);
  assert.ok(m.inset.y+m.inset.size<350);
});

test('the sensor footer separates device hints from the timer and keeps the countdown off the sight',()=>{
  const {f,m,s}=run();
  s.frame={point:position(),span:150,range:10000};
  for(const size of [160,220,450,740])for(const gamepad of [false,true]){
    m.inset={x:20,y:20,size};
    for(const ready of [false,true]){
      m.ready=ready;
      const keys=[],labels=[];
      const ctx=new Proxy({
        roundRect(x,y,w,h){keys.push({x,y,w,h})},
        fillText(t,x,y,w){labels.push({t,x,y,w})}
      },{get:(obj,k)=>obj[k]??(()=>{})});
      drawStrikeOptics(ctx,size+40,size+40,f,m,{gamepad},false);
      assert.equal(keys.length,2);
      assert.ok(keys[0].y+keys[0].h<keys[1].y);
      const action=ready?gamepad?'View':'Space':gamepad?'Left stick':'Arrows';
      const view=gamepad?'D-pad ←':'X';
      for(const [i,key] of [action,view].entries()){
        const {x,y,w,h}=keys[i],label=labels.find(v=>v.t===key);
        assert.ok(label&&x<label.x&&label.x<x+w&&y<label.y&&label.y<y+h);
        assert.ok(y>size*.19&&y+h<size*.5);
        const description=labels.find(v=>v.y===label.y&&v.x>x+w);
        assert.ok(description.x+description.w<size*.5-48);
      }
      if(ready)assert.ok(labels.filter(v=>v.t==='RELEASE NOW').every(v=>Math.abs(v.y)>size*.19+6));
    }
  }
});
