import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3} from '../dist/three.module.js';
import {elevationMap,ground,riverWater} from '../dist/terrain.js';
import {carrier} from '../dist/airfields.js';
import {weather} from '../dist/atmosphere.js';
import {washPower,waterWake} from '../dist/water-wake.js';

const sky=weather(0);
test.before(async()=>{
  const old=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await elevationMap()}finally{globalThis.fetch=old}
});

function pass(x,z,h=8,speed=310,compact=false){
  const scene=new Scene(),update=waterWake(scene,null,compact);
  const f={pos:new Vector3(x,h,z),time:0,speed};
  const frame=(time,input={},effects)=>{
    f.time=time;f.pos.set(x,h,z-speed*time);update(f,sky,input,effects);
  };
  return {f,frame,update,mesh:scene.children[0],geo:scene.children[0].geometry};
}

test('extra droplets leave the foam and spray intact, and spray off skips all replay work',()=>{
  for(const compact of [false,true]){
    const {frame,mesh,geo}=pass(-1600,31000,8,310,compact);
    const effects={spray:true,dirt:false,particles:false};
    frame(0,{},effects);frame(.15,{},effects);
    assert.ok(mesh.visible);
    const coarse=geo.drawRange.count,version=geo.attributes.start.version;
    assert.ok(coarse>8*6);
    frame(.15,{},{...effects,particles:true});
    assert.ok(geo.drawRange.count>coarse);
    assert.equal(geo.attributes.start.version,version);
    frame(.17,{replay:true,seek:true,trace:assert.fail},{spray:false,particles:true});
    assert.equal(mesh.visible,false);
    assert.equal(geo.instanceCount,0);
    assert.equal(geo.attributes.start.version,version);
    frame(.2,{},effects);
    assert.equal(mesh.visible,false);
  }
});

test('low passes scale with speed and surface clearance, with no taxi or high-altitude wake',()=>{
  assert.equal(washPower(36,2),0);
  assert.equal(washPower(790,75),0);
  assert.ok(washPower(320,8)>washPower(160,8)*2);
  assert.ok(washPower(320,8)>washPower(320,20));
  assert.ok(washPower(320,20)>washPower(320,35));
  for(const [x,z,h] of [[2000,0,41],[carrier.x,carrier.z,carrier.y+4],[-1600,31000,75]]){
    const {frame,mesh}=pass(x,z,h);
    for(let i=0;i<=20;i++)frame(i/60);
    assert.equal(mesh.visible,false);
  }
});

test('surface positions stay fixed under a climb, then dissipate on the crash clock',()=>{
  const {f,frame,mesh,geo,update}=pass(-1600,31000);
  for(let i=0;i<=30;i++)frame(i/60);
  assert.ok(mesh.visible);
  const origin=geo.attributes.start.array.slice(0,4);
  assert.equal(origin[1],0);
  f.time+=.08;f.pos.x+=11;f.pos.y+=28;f.pos.z-=21;
  update(f,sky,{});
  assert.deepEqual(geo.attributes.start.array.slice(0,4),origin);
  assert.ok(geo.attributes.flowB.getY(geo.instanceCount-1)>.4);
  f.crashed=true;
  for(let i=0;i<31;i++){f.crashTime=i*.1;update(f,sky,{})}
  assert.equal(mesh.visible,false);
  assert.equal(geo.instanceCount,0);
});

test('the pressure trail has consistent density across refresh rates and clears on seek',()=>{
  let count;
  for(const fps of [24,60,120,240]){
    const {frame,mesh,geo}=pass(-1600,31000);
    for(let i=0;i<=fps;i++)frame(i/fps);
    assert.ok(mesh.visible);
    count??=geo.instanceCount;
    assert.equal(geo.instanceCount,count);
    frame(.5,{seek:true});
    assert.equal(mesh.visible,false);
    frame(.55);assert.ok(mesh.visible);
    frame(6);assert.equal(mesh.visible,false);
  }
});

test('Glacier Pursuit mist originates on the elevated river, never at sea level',()=>{
  const x=23197,z=-11105,y=ground(x,z);
  assert.ok(y>100&&riverWater(x,z,y));
  const {frame,mesh,geo}=pass(x,z+12,y+6,180);
  frame(0);frame(.1);
  assert.ok(mesh.visible);
  const a=geo.attributes.start;
  for(let i=0;i<geo.instanceCount;i++){
    assert.ok(Math.abs(a.getY(i)-ground(a.getX(i),a.getZ(i)))<.03);
    assert.ok(a.getY(i)>100);
  }
});

test('replay rebuilds only its own track and a paused frame reuses the GPU buffers',()=>{
  const {f,frame,geo,mesh,update}=pass(-1600,31000);
  for(let i=0;i<=30;i++)frame(i/60);
  const expected=geo.attributes.start.array.slice(0,geo.instanceCount*4);
  const replay={replay:true,seek:true,trace:(start,end,step)=>{
    for(let i=0;i<=30;i++){
      const time=i/60;
      if(time>=start&&time<=end)step({time,speed:f.speed,pos:new Vector3(-1600,8,31000-f.speed*time)});
    }
  }};
  update(f,sky,replay);
  assert.deepEqual(geo.attributes.start.array.slice(0,geo.instanceCount*4),expected);
  const before=geo.attributes.start.version;
  update(f,sky,{});
  assert.equal(geo.attributes.start.version,before);
  update({...f},sky,{});
  assert.equal(mesh.visible,false);
});
