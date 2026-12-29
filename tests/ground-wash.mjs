import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3} from '../dist/three.module.js';
import {ground,elevationMap,riverWater} from '../dist/terrain.js';
import {streetMap} from '../dist/coast.js';
import {carrier} from '../dist/airfields.js';
import {cities} from '../dist/skyline-plan.js';
import {groundWash,groundPressure} from '../dist/ground-wash.js';

const desert=[29100,16850],ice=[28200,-37350],meadow=[1700,-3960];
const sky={sun:new Vector3(-.8,.5,-.4),sunlight:{r:1.52,g:1.4,b:1.26},ambient:{r:.42,g:.47,b:.54}};
let streets;
test.before(async()=>{
  const old=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await elevationMap()}finally{globalThis.fetch=old}
  streets=streetMap().image;
});

function run([x,z]=desert,speed=310,clearance=6){
  const scene=new Scene(),frame=groundWash(scene,null,streets);
  const f={pos:new Vector3(),time:0,speed,agl:clearance-1.92};
  function step(t,tier=4,w=sky,input,effects){
    const dt=t-f.time;
    f.time=t;
    f.pos.set(x,ground(x,z-speed*t)+clearance,z-speed*t);
    frame(f,w,dt,{near:1},tier,input,effects);
  }
  const mesh=scene.children[0];
  return {f,step,mesh,geo:mesh.geometry};
}

test('forced low-tier dirt keeps its clouds with particles off and stops sampling when disabled',()=>{
  for(const tier of [0,1,4]){
    const {step,geo,mesh}=run();
    const effects={dirt:true,particles:false,spray:false};
    step(0,tier,sky,{},effects);step(.1,tier,sky,{},effects);
    assert.ok(mesh.visible);
    const coarse=geo.drawRange.count,version=geo.attributes.origin.version;
    assert.ok(coarse>0);
    step(.1,tier,sky,{},{...effects,particles:true});
    assert.ok(geo.drawRange.count>coarse);
    assert.equal(geo.attributes.origin.version,version);
    step(.2,tier,sky,{replay:true,seek:true,trace:assert.fail},{dirt:false,particles:true});
    assert.equal(mesh.visible,false);
    assert.equal(geo.instanceCount,0);
    assert.equal(geo.attributes.origin.version,version);
  }
});

test('dry loose ground releases a speed- and clearance-dependent wake for flybys only',()=>{
  assert.equal(groundPressure(52,3),0);
  assert.equal(groundPressure(450,36),0);
  assert.ok(groundPressure(360,5)>groundPressure(180,5));
  assert.ok(groundPressure(320,5)>groundPressure(320,21));
  for(const [state,weather] of [[{grounded:true},sky],[{crashed:true},sky],[{},{...sky,rain:.8}]]){
    const {f,mesh,step}=run();
    Object.assign(f,state);
    step(0);step(.1,4,weather);
    assert.equal(mesh.visible,false);
  }
});

test('powder, red sand and grass follow the same climate and elevations as the map',()=>{
  for(const [region,expected] of [[desert,[0,0,1]],[ice,[0,1,0]],[meadow,[1,0,0]]]){
    const {mesh,geo,step}=run(region);
    step(0);step(.15);
    assert.ok(mesh.visible);
    const {cover,origin}=geo.attributes;
    assert.deepEqual([...cover.array.slice(0,3)],expected);
    for(let i=0;i<geo.instanceCount;i++){
      const h=ground(origin.getX(i),origin.getZ(i));
      assert.ok(Math.abs(h-origin.getY(i))<.01);
    }
  }
});

test('airport, deck, city streets, surveyed roads, open sea and glacial water stay clear',()=>{
  const [town]=cities,river=[23197,-11105];
  assert.ok(riverWater(...river,ground(...river)));
  for(const site of [[2000,0],[carrier.x,carrier.z],[town.x,town.z],[1250,120],
    [-1600,31000],river]){
    const {mesh,step}=run(site,165);
    step(0);step(.06);
    assert.equal(mesh.visible,false,String(site));
  }
});

test('budget scales by tier, station count stays independent of refresh rate and pauses never upload',()=>{
  let previous=0;
  for(const tier of [0,1,2,3,4]){
    let count;
    for(const hz of [30,60,120,240]){
      const {step,mesh,geo}=run();
      for(let i=0;i<=hz;i++)step(i/hz,tier);
      assert.equal(mesh.visible,tier>=2);
      count??=geo.instanceCount;
      assert.equal(geo.instanceCount,count);
      assert.equal(geo.instanceCount>0,tier>=2);
      const version=geo.attributes.origin.version;
      step(1,tier);
      assert.equal(geo.attributes.origin.version,version);
      if(tier>=2)assert.equal(geo.drawRange.count,12*(tier-1));
    }
    if(tier>=2)assert.ok(count>previous);
    previous=count;
  }
});

test('detached curls stay put, expire on the crash clock and clear on camera seeks or low-tier switches',()=>{
  const {step,f,mesh,geo}=run(ice);
  step(0);step(.1);
  const initial=geo.attributes.origin.array.slice(0,4);
  step(.2);
  assert.deepEqual(geo.attributes.origin.array.slice(0,4),initial);
  step(.2,1);assert.equal(mesh.visible,false);
  step(.25);step(.32);assert.ok(mesh.visible);
  step(.32,4,sky,{seek:true});assert.equal(mesh.visible,false);
  step(.4);assert.ok(mesh.visible);
  f.crashed=true;
  for(let i=0;i<20;i++){f.crashTime=i/10;step(.4)}
  assert.equal(geo.instanceCount,0);
  assert.equal(mesh.visible,false);
});

test('sustained low passes wrap the same storage, including when a view skips draws',()=>{
  const [x,z]=desert;
  const scene=new Scene(),step=groundWash(scene);
  const f={pos:new Vector3(),time:0,speed:400,agl:4};
  const geo=scene.children[0].geometry,origin=geo.attributes.origin;
  for(let i=0;i<600;i++){
    const j=i%120,k=z-400*(j<60?j:120-j)/60;
    f.time=i/60;f.pos.set(x,ground(x,k)+6,k);
    step(f,sky,1/60,{near:1},4);
    assert.ok(origin.updateRanges.length<=6);
    assert.ok(geo.instanceCount<=origin.count);
  }
  assert.equal(geo.instanceCount,origin.count);
  assert.ok(origin.getW(0)>3);
  assert.ok(geo.attributes.gust.array.every(Number.isFinite));
});

test('replay restores ground stations on a seek without leaving tracks across a restart',()=>{
  const {step,mesh,geo}=run();
  for(let i=0;i<=30;i++)step(i/60);
  const expected=geo.attributes.origin.array.slice(0,geo.instanceCount*4);
  const [x,z]=desert;
  step(.5,4,sky,{replay:true,seek:true,trace:(start,end,append)=>{
    for(let i=0;i<=30;i++){
      const time=i/60,k=z-310*time;
      if(time>=start&&time<=end)append({time,speed:310,pos:new Vector3(x,ground(x,k)+6,k)},sky);
    }
  }});
  assert.deepEqual(geo.attributes.origin.array.slice(0,geo.instanceCount*4),expected);
  step(0);
  assert.equal(mesh.visible,false);
});
