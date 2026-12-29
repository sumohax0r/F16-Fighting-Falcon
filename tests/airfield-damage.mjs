import {solidHit} from '../dist/solids.js';
import test,{before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createAirport} from '../dist/airport.js';
import {airportContact,fieldSurface,fixtures} from '../dist/field.js';
import {parking} from '../dist/parking.js';
import {traceWorld,strikeWorld,resetWorld} from '../dist/worldDamage.js';

const scene=new T.Scene(),cam=new T.PerspectiveCamera();
let airport,ramp;
before(()=>{
  const document=globalThis.document,ctx=new Proxy({},{get:()=>()=>{}});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  try{airport=createAirport(scene)}finally{globalThis.document=document}
  const group=new T.Group(),g=new T.BoxGeometry(10,2,15);
  g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(3*g.attributes.position.count).fill(.4),3));
  group.add(new T.Mesh(g,new T.MeshBasicMaterial()));
  ramp=parking(scene,{group,update(){}});
});
after(()=>{airport.dispose();ramp.dispose()});
beforeEach(()=>{resetWorld();show(0)});
function show(t){
  cam.position.set(2050,110,0);
  airport.update(cam,t,{});
  ramp(cam,1,t);
  scene.updateMatrixWorld(true);
}
const v=(x,y,z)=>new T.Vector3(x+2000,y+35,z);
const down=(x,z)=>traceWorld(v(x,75,z),v(x,0,z));
const contact=(x,z)=>airportContact({pos:v(x,2,z),forward:new T.Vector3(0,0,-1),right:new T.Vector3(1,0,0)});

test('all airport fixtures intercept hits, including the two-height tower, without obstructing the runway',()=>{
  for(const [x,z] of fixtures)assert.ok(down(x,z),'trace missing at '+[x,z]);
  assert.equal(traceWorld(v(193,81,937),v(193,63,937)),null);
  assert.equal(down(193,937).y,94);
  assert.equal(down(203,937).y,43);
  assert.equal(down(400,-613).kind,'hangar');
  assert.equal(down(-389,810).kind,'terminal');
  assert.equal(down(377,-1193).kind,'fuel tank');
  assert.equal(down(-238,364).kind,'radar');
  assert.equal(down(-262,123.8).kind,'truck');
  assert.equal(down(0,0),null);
  assert.equal(strikeWorld(v(0,0,0),43,2,'bomb'),0);
  assert.equal(fieldSurface(2000,0),'runway');
});

test('a hit collapses a single structure across all LODs and replay restores each original instance',()=>{
  const names=['Building shells','Roof shadow','Siding','Service equipment','Pipes and vehicles'];
  const batches=names.map(name=>scene.getObjectByName(name));
  const poses=()=>batches.map(mesh=>mesh.instanceMatrix.array.slice());
  const intact=poses(),hit=down(400,-613);
  assert.ok(contact(400,-613));
  assert.equal(strikeWorld(hit,4,3,'missile'),1);
  assert.equal(strikeWorld(hit,4,3.1,'missile'),0);
  assert.equal(down(400,-613),null);
  assert.ok(!contact(400,-613));
  show(3.35);
  const falling=poses();
  show(6);
  const wreck=poses();
  for(let i=0;i<batches.length;i++){
    assert.notDeepEqual(wreck[i],intact[i],names[i]);
    assert.ok(wreck[i].every(Number.isFinite));
  }
  assert.notDeepEqual(wreck[0],falling[0]);
  assert.equal(down(400,-508).kind,'hangar');
  show(2);
  assert.deepEqual(poses(),intact);
  assert.ok(contact(400,-613));
  show(3.35);
  assert.deepEqual(poses(),falling);
  show(6);
  assert.deepEqual(poses(),wreck);
  resetWorld();
  assert.deepEqual(poses(),intact);
  assert.equal(down(400,-613).kind,'hangar');
});

test('close fittings cull by apron but still follow hidden damage and replay',()=>{
  const field=scene.getObjectByName('North Coast Airfield');
  const cells=field.children.filter(m=>m.name==='Apron fittings');
  const bay=cells.find(m=>m.boundingBox.containsPoint(new T.Vector3(363,6,-613)));
  const visit=(x,z,t,tier=2)=>{
    cam.position.copy(v(x,6,z));
    airport.update(cam,t,{},null,tier);
  };
  visit(345,-613,0,0);
  const base=bay.count;
  visit(345,-613,0);
  const close=bay.count;
  assert.ok(bay.visible&&base>0&&close>base);
  assert.ok(cells.some(m=>!m.visible));
  const fittings=()=>bay.instanceMatrix.array.slice(base*16,close*16);
  const initial=fittings();
  visit(-310,810,1);
  assert.ok(!bay.visible&&cells.some(m=>m.visible));
  assert.equal(bay.count,base);
  assert.equal(strikeWorld(down(400,-613),3,2,'missile'),1);
  visit(-310,810,6);
  const wreck=fittings();
  assert.notDeepEqual(wreck,initial);
  assert.ok(wreck.every(Number.isFinite));
  visit(345,-613,6);
  assert.equal(bay.count,close);
  assert.deepEqual(fittings(),wreck);
  visit(-310,810,1);
  visit(345,-613,1);
  assert.deepEqual(fittings(),initial);
});

test('the tower loses its beacon without switching off runway lights',()=>{
  const lamps=scene.getObjectByName('Airfield lights').geometry.attributes;
  const id=Array.from({length:lamps.position.count},(_,i)=>i)
    .find(i=>lamps.position.getY(i)===58&&lamps.position.getX(i)===193);
  const prev=lamps.params.array.slice();
  const hit=down(193,937);
  assert.equal(strikeWorld(hit,1,12,'missile'),1);
  show(15);
  assert.equal(lamps.params.getX(id),0);
  const copy=lamps.params.array.slice();
  for(let i=0;i<lamps.params.count;i++) {
    if(lamps.position.getY(i)>47&&Math.abs(lamps.position.getX(i)-193)<=10) {
      assert.equal(lamps.params.getX(i),0);
      copy[4*i]=prev[4*i];
    }
  }
  assert.deepEqual(copy,prev);
  show(4);
  assert.deepEqual(lamps.params.array,prev);
});

test('parked aircraft use a separate wreck model and remain reversible on the flight clock',()=>{
  const hit=down(284,-694);
  assert.equal(hit.kind,'parked jet');
  assert.equal(strikeWorld(hit,2,2,'missile'),1);
  show(2.25);
  const wreck=scene.getObjectByName('Parked jet wreck');
  const pos=wreck.position.clone();
  assert.ok(wreck.visible);
  assert.equal(wreck.parent.children[2].visible,false);
  assert.equal(down(284,-670).kind,'parked jet');
  assert.equal(down(284,-694),null);
  assert.ok(!contact(284,-694));
  show(5);
  assert.ok(wreck.position.y<pos.y);
  show(1);
  assert.ok(contact(284,-694));
  assert.ok(!wreck.visible&&wreck.parent.children[2].visible);
  show(2.25);
  assert.deepEqual(wreck.position,pos);
  resetWorld();show(10);
  assert.equal(down(284,-694).kind,'parked jet');
  assert.ok(!wreck.visible);
});

test('swept solids include small runway fixtures but preserve approach corridors and open bays',()=>{
  assert.equal(solidHit(v(0,2,-1800),v(0,2,1800),6),Infinity);
  assert.equal(solidHit(v(116,2,-1422),v(116,2,1422),6),Infinity);
  assert.ok(solidHit(v(48,1,-1250),v(48,1,-1150))<1);
  assert.equal(solidHit(v(-227,44,364),v(-227,49,364)),Infinity);
  assert.ok(solidHit(v(-238,44,364),v(-238,49,364))===0);
  assert.ok(solidHit(v(184,12,-670),v(184,12,-630))<1);
  assert.equal(solidHit(v(351,5,-508),v(373,5,-508),.35),Infinity);
  assert.ok(solidHit(v(351,5,-613),v(373,5,-613),.35)<1);
  assert.ok(solidHit(v(351,5,-508),v(390,5,-508),.35)<1);
});

test('collision heights follow the falling roof, aircraft wreck and restored parts',()=>{
  const roof=()=>solidHit(v(398,11,-613),v(402,11,-613));
  const jet=()=>solidHit(v(284,2.9,-716),v(284,2.9,-683));
  assert.equal(roof(),0);
  assert.ok(jet()<1);
  strikeWorld(down(400,-613),4,3,'missile');
  strikeWorld(down(284,-694),1,3,'missile');
  show(6);
  assert.equal(roof(),Infinity);
  assert.equal(jet(),Infinity);
  assert.ok(solidHit(v(400,5,-613),v(400,0,-613))<1);
  show(1);
  assert.equal(roof(),0);
  assert.ok(jet()<1);
});
