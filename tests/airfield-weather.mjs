import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createAirport} from '../dist/airport.js';
import {airport,carrier} from '../dist/airfields.js';
import {crossPoint,crosswind} from '../dist/field.js';
import {surfaceClimate} from '../dist/surface-climate.js';
import {weather,blendWeather} from '../dist/atmosphere.js';
import {voxels} from '../dist/cloud-noise.js';

test('the runway and deck sample their own rain columns independently of cloud on the windscreen',()=>{
  const texture={image:{data:voxels()}};
  const scene=weather(3);
  scene.wet=scene.rain=scene.storm=1;
  scene.startTime=200;
  const rainfall=[];
  for(const pos of [airport,carrier]){
    const local=weather(3);
    blendWeather(local,3,30,{pos,time:227},texture);
    const climate=surfaceClimate(pos,texture);
    climate.update(27,scene,4);
    const amount=climate.uniforms.surfaceRain.value;
    assert.ok(Math.abs(amount-local.rain)<1e-6);
    rainfall.push(amount);
  }
  assert.ok(Math.abs(rainfall[0]-rainfall[1])>.3);
  const field=surfaceClimate(airport);
  field.update(0,{mist:1,wet:1,storm:0,rain:0},0);
  assert.equal(field.uniforms.surfaceWet.value,0);
});

test('an arriving shower fills hollows faster than they drain, independent of update cadence',()=>{
  let initial;
  for(const hz of [30,60,240]){
    const field=surfaceClimate(airport),fair=weather(0),squall=weather(2);
    field.update(0,fair,4);
    for(let i=1;i<=hz*3;i++)field.update(i/hz,squall,4);
    const wet=field.uniforms.surfaceWet.value;
    assert.ok(wet>.98&&wet<=1);
    for(let i=1;i<=hz*3;i++)field.update(3+i/hz,fair,3);
    const remaining=field.uniforms.surfaceWet.value;
    assert.ok(remaining>.75&&remaining<wet);
    initial??=remaining;
    assert.ok(Math.abs(initial-remaining)<1e-6);
    field.update(4,fair,2);
    assert.equal(field.uniforms.surfaceWet.value,0);
  }
});

test('both runway surfaces and apron keep one pair of wheel tracks through a crosswind landing',t=>{
  const scene=new Scene(),cam=new PerspectiveCamera(),ctx=new Proxy({},{get:()=>()=>{}});
  const doc=globalThis.document;
  let field;
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  try{field=createAirport(scene)}finally{globalThis.document=doc}
  t.after(()=>field.dispose());
  cam.position.set(2000,62,-960);
  const surfaces=scene.getObjectByName('North Coast Airfield').children.filter(o=>o.material.uniforms.pattern);
  const u=surfaces[0].material.uniforms;
  const version=surfaces.map(o=>o.material.version);
  for(const o of surfaces)for(const key of ['treadLine','treadStamp','surfaceWet','surfaceTier'])
    assert.equal(o.material.uniforms[key],u[key]);
  const w=weather(2);
  const jet={surface:'runway',grounded:true,speed:76,gear:1,touch:.64,
    pos:new Vector3(),forward:new Vector3(crosswind.cos,0,crosswind.sin)};
  for(let i=0;i<60;i++){
    const [x,z]=crossPoint(0,-30+i*jet.speed/60);
    jet.pos.set(x+airport.x,36.92,z);
    field.update(cam,i/60,w,jet,4);
  }
  assert.ok(u.treadBounds.value.x< -21&&u.treadBounds.value.z>39);
  for(const [i,stamp] of u.treadStamp.value.entries()){
    if(stamp.w<=0)continue;
    const line=u.treadLine.value[i];
    assert.ok(Math.abs(line.z-crosswind.cos)<1e-6&&Math.abs(line.w-crosswind.sin)<1e-6);
    assert.ok(stamp.x<46);
  }
  const before=u.treadLine.value.map(p=>p.clone());
  jet.surface='grass';jet.pos.z+=40;
  for(let tier=0;tier<=4;tier++){
    field.update(cam,2+tier,w,jet,tier);
    assert.equal(u.surfaceTier.value,tier);
    assert.deepEqual(u.treadLine.value,before);
  }
  assert.deepEqual(surfaces.map(o=>o.material.version),version);
  field.update(cam,160,w,jet,4);
  assert.ok(u.treadStamp.value.every(x=>x.w===0));
});
