import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';
import {stores} from '../dist/stores.js';
import {configure,capacity,coreFuel,loseRack,remaining,weaponRail,weaponSide} from '../dist/payload.js';
import {spendWeapon} from '../dist/reload.js';
import {serviceStores} from '../dist/ground-stores.js';

const counts=kit=>['tip','outer','inner'].map(rail=>remaining(kit,rail));
const mixed={tip:'missile',outer:'bombLite',inner:'bombLaser'};

test('each service step restores one round, rotates racks and keeps the chosen sight',()=>{
  const kit=configure(mixed),f={losses:0},stop={};
  Object.assign(kit,{missiles:0,bombs:0,selectedStore:'bombLaser',reloadAt:62});
  assert.equal(serviceStores(f,kit,stop,0),0);
  assert.equal(serviceStores(f,kit,stop,.16),0);
  assert.equal(serviceStores(f,kit,stop,1/6),1);
  assert.deepEqual(counts(kit),[0,0,1]);
  assert.equal(serviceStores(f,kit,stop,.5),2);
  assert.deepEqual(counts(kit),[1,1,1]);
  assert.equal(serviceStores(f,kit,stop,.5),0);
  assert.equal(kit.reloadAt,62);
  assert.equal(weaponRail(kit,false),'inner');
  assert.equal(serviceStores(f,kit,stop,1),3);
  assert.equal(serviceStores(f,kit,stop,1),0);
  assert.deepEqual(counts(kit),[2,2,2]);
  assert.deepEqual([kit.missiles,kit.bombs,kit.selectedStore,kit.reloadAt],[2,4,'bombLaser',0]);
});

test('a second stop starts with the remaining stores after early takeoff and firing',()=>{
  const kit=configure(mixed),f={losses:0};
  kit.selectedStore='bombLaser';
  spendWeapon(kit,'bombs',5);
  spendWeapon(kit,'missiles',6);
  assert.deepEqual(counts(kit),[1,2,1]);
  assert.equal(serviceStores(f,kit,{},.5),1);
  assert.deepEqual(counts(kit),[1,2,2]);
  spendWeapon(kit,'bombs',9);
  assert.deepEqual(counts(kit),[1,2,1]);
  const stop={};
  assert.equal(serviceStores(f,kit,stop,.4),0);
  assert.equal(serviceStores(f,kit,stop,1),2);
  assert.deepEqual(counts(kit),[2,2,2]);
});

test('jettisoned tanks regain capacity as each mount is repaired, without granting fuel',()=>{
  const kit=configure({inner:'tankXL'}),f={losses:2,fuel:1290},stop={};
  Object.assign(kit,{droppedAt:5,dropPose:{}});
  assert.equal(serviceStores(f,kit,stop,.2),0);
  assert.equal(kit.droppedAt,5);
  assert.equal(capacity(kit,f.losses),coreFuel);
  f.losses=1;
  serviceStores(f,kit,stop,.4);
  assert.equal(kit.droppedAt,-1);
  assert.equal(kit.dropPose,undefined);
  assert.equal(capacity(kit,f.losses),coreFuel+880);
  f.losses=0;
  serviceStores(f,kit,stop,.75);
  assert.equal(capacity(kit,f.losses),coreFuel+1760);
  assert.equal(f.fuel,1290);
});

test('a completed visit restores lost racks even when the repair clock skips ahead',()=>{
  const kit=configure(mixed),f={losses:4},stop={};
  for(let i=0;i<4;i++)loseRack(kit,i);
  assert.deepEqual(counts(kit),[0,2,0]);
  assert.equal(serviceStores(f,kit,stop,.25),0);
  f.losses=2;
  assert.equal(serviceStores(f,kit,stop,.5),2);
  assert.deepEqual(counts(kit),[2,2,0]);
  f.losses=0;
  assert.equal(serviceStores(f,kit,stop,1),2);
  assert.deepEqual(counts(kit),[2,2,2]);
  assert.deepEqual([kit.missiles,kit.bombs],[2,4]);
});

test('damage recorded on the airframe alone cannot grant extra rounds',()=>{
  const kit=configure(mixed),f={losses:3},stop={};
  serviceStores(f,kit,stop,.1);
  assert.deepEqual([kit.missiles,kit.bombs],[1,2]);
  f.losses=0;
  assert.equal(serviceStores(f,kit,stop,1),3);
  assert.deepEqual([kit.missiles,kit.bombs],[2,4]);
});

test('the rendered wing, launch side and remaining pod tubes match the crew at every step',t=>{
  const previous=globalThis.document,gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const jet=createJet(true),mounts=stores(new Scene(),new Scene(),jet);
  const kit=configure(mixed),f={losses:0,time:30},stop={};
  loseRack(kit,0);
  serviceStores(f,kit,stop,.6);
  mounts.fit(f,{loadout:kit});
  assert.deepEqual(jet.parts.slice(0,2).map(p=>p.visible),[false,true]);
  assert.equal(weaponSide(kit,'inner'),1);
  const interrupted={...kit};
  loseRack(interrupted,0);
  assert.equal(remaining(interrupted,'inner'),1);
  assert.equal(interrupted.bombs,3);
  interrupted.selectedStore='bombLaser';
  spendWeapon(interrupted,'bombs',31);
  assert.equal(remaining(interrupted,'inner'),0);
  serviceStores(f,kit,stop,1);
  mounts.fit(f,{loadout:kit});
  assert.deepEqual(jet.parts.slice(0,2).map(p=>p.visible),[true,true]);
  const pods=configure({outer:'rocketPod',inner:'bombXL'}),visit={};
  pods.missiles=pods.bombs=0;
  for(let n=0;n<=16;n++){
    assert.equal(serviceStores(f,pods,visit,n/16),n?1:0);
    mounts.fit(f,{loadout:pods});
    let visible=0;
    jet.group.traverseVisible(o=>{
      if(o.name==='Loaded tubes')visible+=o.count;
      if(!o.isMesh&&(o.name.includes('wingtip missile')||o.name==='B-910 heavy bomb'))visible++;
    });
    assert.equal(visible,n);
    assert.equal(pods.missiles+pods.bombs,n);
  }
});
