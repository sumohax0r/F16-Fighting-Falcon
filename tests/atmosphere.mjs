import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import flightAssets from '../dist/initial-sizes.js';
import {Flight,atmosphereAt,position} from '../dist/flight.js';
import {weather,volume,blendWeather,observerWeather,sampleCloud,createAtmosphere} from '../dist/atmosphere.js';
import {PerspectiveCamera,Scene} from '../dist/three.module.js';
import {canopy,station,canopyPoint,slip} from '../dist/canopy.js';

test('the flight transfer meter has current file sizes',async()=>{
  for(const [asset,size] of Object.entries(flightAssets))
    assert.equal((await stat(new URL('../dist/'+asset,import.meta.url))).size,size,asset);
});

test('Mach crossing is one-shot, rearms below transonic and never booms on spawn',()=>{
  const events=[],speed=atmosphereAt(3450).sound;
  const f=new Flight({pos:[0,3450,0],speed:speed*1.03,throttle:1},()=>0,s=>events.push(s));
  const step=(mach,t=.04)=>{
    f.speed=speed*mach;f.sync();
    for(let k=0;k<t*120;k++)f.step(1/120,{burner:1},false);
    return events.filter(n=>n==='boom').length;
  };
  assert.equal(step(1.01),0);
  assert.equal(step(.93),0);
  assert.equal(step(.99995),0);
  for(let i=0;i<27;i++)assert.equal(step(.84,.1),0);
  assert.equal(step(.99995),1);
  assert.equal(step(.99995),1);
  assert.equal(step(1.01,3),1);
  assert.equal(step(.998),1);
  assert.equal(step(.99995),1);
  assert.equal(step(.956),1);
  assert.equal(step(.99995),1);
  for(let i=0;i<142;i++)assert.equal(step(.81,.1),1);
  assert.equal(step(.99995),2);
});

test('the transonic veil gathers at the edge of the canopy and releases continuously on the crossing',async()=>{
  let uniforms,passes=0;
  const atmosphere=createAtmosphere({
    setRenderTarget(){},setClearAlpha(){},clear(){},
    render(obj){passes++;uniforms=obj.material?.uniforms}
  });
  await atmosphere.ready;
  atmosphere.resize(960,540,0);
  const camera=new PerspectiveCamera(60,16/9,.1,78000),scene=new Scene(),sky=weather(0);
  const f=new Flight({pos:[0,3450,0],speed:310,throttle:1},()=>0,()=>{});
  const frame=(build,age=Infinity,inside=true)=>{
    f.sonicBuild=build;f.boomAge=age;
    passes=0;
    atmosphere.render(scene,camera,12,sky,0,f,inside);
    assert.equal(passes,3,'the shock uses the existing composite pass');
    return uniforms.compression.value.clone();
  };
  assert.equal(frame(0).y,0);
  const faint=frame(.18),gathering=frame(.55),ready=frame(1);
  assert.ok(faint.y>.06&&faint.y<gathering.y&&gathering.y<ready.y);
  assert.ok(faint.x>gathering.x&&gathering.x>ready.x&&ready.x>.2);
  assert.equal(frame(1,Infinity,false).y,0);
  assert.deepEqual(frame(0,0),ready,'there is no gap or cut at Mach 1');
  const blast=frame(0,.1),wake=frame(0,.42);
  assert.ok(blast.y>1.5*ready.y&&wake.y<blast.y&&wake.x>blast.x);
  assert.equal(frame(0,.75).y,0);
  camera.rotateY(.7);camera.updateMatrixWorld();
  frame(0,.28);
  assert.ok(Math.abs(uniforms.noseView.value.x)>.25,'looking sideways moves the pressure axis');
  frame(0,1.09,false);
  assert.equal(uniforms.shockAge.value,1.09,'retain the last travelling ripple');
  frame(0,1.35);
  assert.equal(uniforms.shockAge.value,10);
  f.crashed=true;
  assert.equal(frame(1,.1).y,0);
  assert.equal(uniforms.shockAge.value,10);
});

test('the wet glass uses the loft and follows the local tangent plane',()=>{
  for(let i=2;i<10;i++){
    const [z,width,base,h]=station(canopy,i/(canopy.length-1));
    for(const angle of [-1.35,-.8,0,.8,1.35]){
      const p=canopyPoint({},angle,z);
      assert.ok(Math.abs(p.x-width*Math.sin(angle))<.0006);
      assert.ok(Math.abs(p.y+.88-base-h*Math.cos(angle))<.0006);
      const n=position(p.nx,p.ny,p.nz);
      assert.ok(Math.abs(n.length()-1)<1e-6);
      const wind=position(.13,-.02,1);
      slip(p,wind);
      const path=position(p.du*p.ux+p.dz*p.zx,p.du*p.uy+p.dz*p.zy,p.dz);
      assert.ok(path.distanceTo(wind.projectOnPlane(n))<1e-6);
    }
  }
  const left=canopyPoint({},-.65,-4.99),right=canopyPoint({},.65,-4.99);
  for(const p of [left,right]){
    slip(p,position(0,0,1));
    assert.ok(p.du*p.ux+p.dz*p.zx>0=== (p===right));
    assert.ok(p.du*p.uy+p.dz*p.zy>0);
    slip(p,position(0,-1,0));
    assert.ok(p.du*p.uy+p.dz*p.zy<0);
  }
});

test('climbing out of a thunderstorm lights the aircraft without erasing the storm below',()=>{
  const w=weather(2),tex=volume(),f={pos:position(0,150,5600),time:0};
  function advance(h){
    f.pos.y=h;
    for(let i=0;i<160;i++){f.time+=.1;blendWeather(w,2,.1,f,tex)}
    return observerWeather(w,h);
  }
  assert.ok(advance(150).rain>.28);
  const top=advance(8400);
  assert.ok(top.sunlight.r>1&&top.storm<.001&&top.rain<.001&&top.wet<.003);
  assert.equal(w.storm,1);assert.equal(w.cloud,.95);
  assert.ok(advance(260).rain>.28);
  assert.ok(w.sunlight.r<.3);
});

test('climb crosses a wind-advected fair-weather bank once, then exits above its top',()=>{
  const w=weather(0),tex=volume(),f={pos:position(250,1750,13000),time:28};
  const parcel=sampleCloud(tex,250,3300,8350,43.5,w);
  assert.ok(parcel>.9);
  assert.ok(Math.abs(sampleCloud(tex,250-14*17,3300,8350-4*17,60.5,w)-parcel)<1e-5);
  let entering=0,leaving=0;
  for(let i=0;i<=400;i++){
    f.time=28+i*.1;f.pos.set(250,1750+i*10,13000-i*30);
    blendWeather(w,0,.1,f,tex);
    if(!entering&&w.mist>.65)entering=f.pos.y;
    if(entering&&!leaving&&w.mist<.12)leaving=f.pos.y;
    if(leaving)assert.ok(w.mist<.3);
  }
  assert.ok(entering>2400&&entering<3000&&leaving>3850&&leaving<4550);
  assert.ok(w.wet<.02&&w.mist<.001);
});

test('variable fronts include both local rain and clear air along the coast',()=>{
  const w=weather(3),tex=volume(),f={pos:position(-20000,305,3600),time:0};
  let minimum=1,maximum=0;
  for(let i=0;i<1200;i++){
    f.pos.x+=37;f.time+=.15;blendWeather(w,3,.15,f,tex);
    minimum=Math.min(minimum,w.rain);maximum=Math.max(maximum,w.rain);
  }
  assert.ok(minimum<.01&&maximum>.43);
});
