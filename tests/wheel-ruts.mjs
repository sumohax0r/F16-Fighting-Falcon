import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createTerrain,ground,resetTerrain} from '../dist/terrain.js';
import {wheelRuts,rutCapacity} from '../dist/wheel-ruts.js';
import {fieldSurface,crosswind,crossPoint} from '../dist/field.js';
import {Flight} from '../dist/flight.js';
import {fronts} from '../dist/atmosphere.js';

function fixture(){
  const camera=new PerspectiveCamera(60,1,1,74000),scene=new Scene();
  camera.position.set(2073,40,242);camera.updateMatrixWorld();
  const f={pos:new Vector3(2070,36.92,245),grounded:true,gear:1,surface:'grass',heading:0,brake:0};
  return {camera,scene,f};
}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.00025,actual+' vs '+expected);

test('a taxi and full stop follow the identical flight path with grass deformation enabled',()=>{
  const {scene,camera}=fixture(),tracks=wheelRuts(scene,{},'','');
  const initial={grounded:true,speed:25,pos:[2070,36.92,245],gear:1,throttle:.14,skinSeed:271};
  const start=()=>new Flight(initial,()=>35,()=>{});
  const jet=start(),control=start();
  for(let i=0;i<360;i++){
    const input={pitch:0,roll:0,yaw:0,brake:i>100?1:0,throttle:-1};
    jet.step(1/60,input,false);control.step(1/60,input,false);
    tracks(camera,jet.time,{},jet,true,0);
    assert.deepEqual(jet.pos,control.pos);
    assert.equal(jet.speed,control.speed);
  }
  assert.equal(jet.speed,0);
  assert.equal(jet.surface,'grass');
  const g=scene.getObjectByName('Infield wheel ruts').geometry;
  assert.ok(g.instanceCount>25&&g.instanceCount<100,'straight runs should merge between frames');
});

test('contact follows the three wheels, settles into wet ground, and lifts with the nose',()=>{
  const {scene,camera,f}=fixture();
  const tracks=wheelRuts(scene,{},'','');
  const mesh=scene.getObjectByName('Infield wheel ruts'),g=mesh.geometry;
  const {trackStart:a,trackEnd:b,pressure:p}=g.attributes;
  const draw=(t,rain=0)=>tracks(camera,t,{rain},f,true,1);
  draw(0);draw(.02);
  assert.equal(g.instanceCount,0,'stationary');
  f.pos.z-=.3;draw(.04);
  assert.equal(g.instanceCount,3);
  for(const i of [0,1,2]){
    close(a.getX(i),2070+[-1.177,1.177,0][i]);
    close(a.getY(i),245+(i===2?-3.006:.506));
    close(b.getY(i),a.getY(i)-.3);
  }
  assert.ok(p.getX(0)>p.getX(2),'the nose wheel carries less load');
  assert.ok(a.getZ(0)>a.getZ(2));
  assert.ok(g.attributes.position.array.some(h=>h>0&&h<.03),'raised edges');
  const last=side=>Array.from({length:g.instanceCount},(_,i)=>i).findLast(i=>Math.sign(b.getX(i)-2070)===side);
  const taxi=p.getY(last(-1));
  f.brake=.5;f.pos.z-=.3;draw(.06);
  const braking=p.getY(last(-1));
  assert.ok(braking>taxi,'braking cuts a deeper groove');
  f.gearFailure='tire';f.gearSide=1;f.pos.z-=.3;draw(.08,1);
  assert.ok(p.getY(last(-1))>braking,'soft ground');
  assert.ok(p.getY(last(1))>p.getY(last(-1)),'a flat digs in on its own side');
  const angle=.12;
  f.forward=new Vector3(0,Math.sin(angle),-Math.cos(angle));
  f.up=new Vector3(0,Math.cos(angle),Math.sin(angle));
  f.strut=.14;f.pos.z-=.3;draw(.1,1);
  close(b.getY(last(1)),f.pos.z+.506*Math.cos(angle)-(1.599-.14)*Math.sin(angle));
  close(p.getW(last(0)),.08);
  let now=.1;
  for(const change of [{rebound:true},{grounded:false},{gear:0},{crashed:true},{surface:'carrier'},{surface:'water'}]){
    draw(now+=.02);
    const version=b.version;
    Object.assign(f,change);
    f.pos.z-=.3;draw(now+=.02);
    assert.equal(b.version,version);
    Object.assign(f,{rebound:false,grounded:true,gear:1,crashed:false,surface:'grass'});
  }
});

test('an infield crossing breaks at taxi lanes and both runways, including between frames',()=>{
  const {scene,camera,f}=fixture(),tracks=wheelRuts(scene,{},'','');
  const g=scene.getObjectByName('Infield wheel ruts').geometry;
  const {trackStart:a,trackEnd:b}=g.attributes;
  const draw=t=>tracks(camera,t,{},f,true,1);
  f.pos.z=45;
  for(let i=0;i<=6;i++){f.pos.z=45-i*15;draw(.18*i)}
  assert.ok(g.instanceCount>6);
  f.heading=Math.PI/2;
  for(let i=0;i<=15;i++){f.pos.set(1925+i*14,36.92,226);draw(3+.17*i)}
  // Cross perpendicular to Runway 11, beyond the eastern apron.
  f.heading=Math.atan2(crosswind.sin,crosswind.cos);
  for(let i=0;i<=16;i++){
    const [x,z]=crossPoint(-80+i*10,760);
    f.pos.set(x+2000,36.92,z);draw(7+.13*i);
  }
  for(let i=0;i<g.instanceCount;i++){
    const x=a.getX(i),z=a.getY(i),dx=b.getX(i)-x,dz=b.getY(i)-z;
    assert.ok(Math.hypot(dx,dz)<2.501,'camera cuts must not leave connecting strokes');
    for(const t of [0,.25,.5,.75,1])assert.equal(fieldSurface(x+t*dx,z+t*dz),'grass');
  }
});

test('many tight turns stay in one bounded batch, even when uploads are deferred',()=>{
  const {scene,camera,f}=fixture(),tracks=wheelRuts(scene,{},'','');
  const mesh=scene.getObjectByName('Infield wheel ruts'),g=mesh.geometry;
  for(let i=0;i<rutCapacity;i++){
    f.heading=i*.044;
    f.pos.set(2070-9*Math.cos(f.heading),36.92,245-9*Math.sin(f.heading));
    tracks(camera,i*.1,{},f,true,1);
  }
  assert.equal(g.instanceCount,rutCapacity);
  assert.equal(scene.children.length,1);
  for(const a of Object.values(g.attributes)){
    assert.ok(a.updateRanges.length<=24);
    assert.ok(a.array.every(Number.isFinite));
  }
  assert.ok(g.attributes.pressure.getZ(0)>0);
});

test('ground effects switch independently without touching collision or erasing a sortie',async t=>{
  const {scene,camera,f}=fixture(),original=globalThis.fetch;
  t.after(resetTerrain);
  let terrain;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  const mesh=scene.getObjectByName('Infield wheel ruts'),g=mesh.geometry;
  const land=scene.getObjectByName('Haldor Range'),material=land.material,u=material.uniforms;
  const sky={...fronts[0],startTime:120};
  const draw=(time,fx,tier=0)=>terrain.update(camera,time+sky.startTime,sky,tier?2:0,tier,f,fx);
  const height=ground(2070-1.177,245);
  draw(0);f.pos.z-=1;draw(.1);
  assert.equal(g.instanceCount,0);
  assert.equal(u.terrainTrace.value,false);
  assert.equal(u.terrainWaterReflections.value,false);
  const on={ruts:true,normals:true,roughness:false,wear:true,shadows:false,
    occlusion:true,indirect:false,reflections:false,waterReflections:true};
  draw(.2,on);f.pos.z-=1;draw(.3,on);
  assert.equal(g.instanceCount,3);
  assert.ok(mesh.visible);
  const version=g.attributes.trackEnd.version;
  assert.equal(u.terrainMicro.value,true);
  assert.equal(u.terrainTrace.value,false);
  for(const key of ['Normals','Roughness','Wear','Shadows','Occlusion','Indirect','Reflections','WaterReflections']){
    const name=key[0].toLowerCase()+key.slice(1);
    assert.equal(u['terrain'+key].value,on[name]);
  }
  const off=Object.fromEntries(Object.entries(on).map(([k,v])=>[k,!v]));
  f.pos.z-=1;draw(.4,off,4);
  assert.equal(mesh.visible,false);
  assert.equal(u.terrainMicro.value,false);
  assert.equal(u.terrainRoughness.value,true);
  assert.equal(u.terrainTrace.value,true);
  assert.equal(u.terrainWaterReflections.value,false);
  camera.position.y=3500;f.grounded=false;draw(80,on);
  assert.equal(mesh.visible,false);
  camera.position.y=42;draw(490,on);
  assert.ok(mesh.visible);
  draw(.24,on);
  close(mesh.material.uniforms.trackTime.value,.24);
  assert.equal(g.attributes.trackEnd.version,version,'a replay seek must not write new ruts');
  assert.equal(ground(2070-1.177,245),height);
  assert.equal(land.material,material);
  resetTerrain();draw(0,on);
  assert.equal(g.instanceCount,0);
  assert.equal(mesh.visible,false);
});
