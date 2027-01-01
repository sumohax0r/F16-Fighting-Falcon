import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../dist/three.module.js';
import {stampCrater,craterOffset,craterReach,seekCraters,resetTerrain} from '../dist/craters.js';
import {connectDamage,damageScenery,resetScenery,traceBuildings} from '../dist/ruins.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {aircraftImpact} from '../dist/pressure.js';

function building(x,kind){
  const geometry=new T.BoxGeometry(6,3,4).rotateY(-Math.atan2(.6,.8)).translate(x,71.5,0);
  geometry.setAttribute('color',geometry.attributes.position.clone());
  const {index}=geometry;
  return {x,z:0,w:3,d:2,dx:.8,dz:.6,bottom:70,eaves:73,rise:0,kind,
    parts:[{geometry,index,start:0,count:index.count}]};
}

test('an aircraft skid undermines a rotated house beyond the blast radius exactly once',t=>{
  t.after(()=>{resetScenery();resetTerrain()});
  const p=new T.Vector3(-400,70,0),scene=new T.Scene(),radius=40;
  const shop=building(-410,'shop'),house=building(-356,'house'),spared=building(-340,'house');
  const shell=house.parts[0].index.array,intact=shell.slice();
  // Both rows share each lot across the z=0 cell boundary.
  const cells=new Map();
  for(const row of [-1,0]){
    cells.set(-7*65536+row,[shop]);
    cells.set(-6*65536+row,[house,spared]);
  }
  const base=()=>70,ground=(x,z)=>base()+craterOffset(x,z);
  // Only the rubble bounds are needed for replay visibility.
  const batch=()=>({face(){},solid(){},vertexCount:0,geometry(){
    const g=new T.BoxGeometry(64,1,6).translate(-383,70,0);
    g.computeBoundingBox();g.computeBoundingSphere();
    return g;
  }});
  const update=connectDamage(cells,scene,ground,{street:{value:new T.DataTexture()}},'',batch,new T.MeshBasicMaterial());
  const seek=time=>{seekCraters(time);update({position:p},time)};
  const roof=b=>traceBuildings(new T.Vector3(b.x,90,0),new T.Vector3(b.x,60,0))?.kind;
  const hits=[],report=kind=>hits.push(kind);
  const velocity={x:170,y:-2,z:0};
  assert.ok(stampCrater(base,p,radius,8,'aircraft',velocity));
  assert.ok(ground(house.x,0)<house.bottom-.5);
  assert.equal(damageScenery(p,0,8),0);
  assert.equal(damageScenery(p,radius,8,report),1);
  assert.deepEqual(hits,['shop'],'only the shop is in pressure range');
  resetScenery();
  hits.length=0;

  const reach=craterReach(radius,'aircraft');
  assert.equal(damageScenery(p,radius,8,report,true,reach),0,'trees only');
  const strike=()=>damageScenery(p,radius,8,report,false,reach);
  assert.equal(strike(),2);
  assert.equal(strike(),0);
  assert.deepEqual(hits.sort(),['house','shop']);
  assert.equal(roof(spared),'house','the crater rim leaves its neighbor standing');
  const rubble=scene.getObjectByName('Scorched lots');
  seek(7);
  assert.equal(rubble.visible,false);
  assert.deepEqual(shell,intact);
  assert.equal(roof(house),'house');
  seek(8.3);
  assert.equal(rubble.visible,true);
  assert.ok(shell.every(i=>i===0));
  assert.equal(roof(house),undefined);
  assert.equal(hits.length,2);
  resetScenery();
  assert.equal(rubble.parent,null);
  assert.deepEqual(shell,intact);
  assert.equal(roof(house),'house');
  assert.equal(roof(shop),'shop');

  // Move the entry back three metres. Neither shallow pass alone takes
  // enough support away, but their overlapping cuts do.
  resetTerrain();hits.length=0;p.x=-403;
  const pass=time=>{
    p.y=ground(p.x,p.z);
    assert.ok(stampCrater(base,p,radius,time,'aircraft',velocity));
    return damageScenery(p,radius,time,report,false,reach);
  };
  assert.equal(pass(8),1);
  assert.equal(roof(house),'house');
  assert.equal(pass(9),1);
  assert.equal(roof(house),undefined);
  assert.deepEqual(hits,['shop','house']);
  seek(8.5);
  assert.equal(roof(shop),undefined);
  assert.equal(roof(house),'house');
  seek(9.5);
  assert.equal(roof(house),undefined);
  assert.equal(hits.length,2);
});

test('a jet ploughs through the footing of a Solana shed outside its 40 m blast',async t=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,1,50000);
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=fetch}
  t.after(()=>{resetScenery();resetTerrain()});
  const city=cities[2],{x,z,d,dx,dz}=cityLots(city).find(l=>l.farmId===2035);
  // Strike perpendicular to the long wall, 10 cm outside pressure range.
  const pos=new T.Vector3(x+(d/2+40.1)*dz,city.y,z-(d/2+40.1)*dx);
  const forward=new T.Vector3(-dz*260,-2,dx*260).normalize();
  const jet={pos,forward,crashed:true,ground,speed:260,surface:'rock',time:3,fuel:3200};
  const shed=()=>traceBuildings(new T.Vector3(x,city.y+30,z),new T.Vector3(x,city.y,z));
  damageScenery(pos,40,3);
  assert.equal(shed()?.kind,'house');
  resetScenery();
  assert.ok(aircraftImpact(jet,{id:0})>0);
  assert.ok(ground(x,z)<city.y);
  assert.equal(shed(),null);
  assert.equal(aircraftImpact(jet,{id:0}),0);

  camera.position.set(x+20,80,z+30);camera.lookAt(x,60,z);camera.updateMatrixWorld();
  const seek=time=>terrain.update(camera,time,fronts[0],1);
  const walls=()=>scene.getObjectsByProperty('name','Failing walls and roof')
    .map(m=>m.geometry.attributes.position.array.slice());
  seek(3.5);
  const falling=walls();
  assert.ok(falling.length&&falling.every(a=>a.every(Number.isFinite)));
  seek(2.5);
  assert.equal(shed()?.kind,'house');
  assert.equal(ground(x,z),city.y);
  seek(3.5);
  assert.equal(shed(),null);
  assert.deepEqual(walls(),falling);
});
