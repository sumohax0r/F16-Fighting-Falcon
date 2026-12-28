import test from 'node:test';
import assert from 'node:assert/strict';
import {liveries,livery,selectLivery} from '../dist/liveries.js';
import {createJet} from '../dist/airframe.js';

test('livery survives a new visit, rejects unknown IDs and works with storage blocked',async t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else delete globalThis.localStorage;
  });
  const saved=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>saved.get(key),setItem:(key,id)=>saved.set(key,id)
  }});
  const first=await import('../dist/liveries.js?first');
  assert.equal(first.livery.id,'stock');
  assert.ok(first.selectLivery('comet'));
  assert.equal(first.selectLivery('missing'),false);
  const next=await import('../dist/liveries.js?reload');
  assert.equal(next.livery.id,'comet');
  Object.defineProperty(globalThis,'localStorage',{get(){throw new Error('blocked')}});
  const blocked=await import('../dist/liveries.js?blocked');
  assert.equal(blocked.livery.id,'stock');
  assert.ok(blocked.selectLivery('ember'));
});

test('hangar preview, title and flight retain the same painted airframe and texture buffers',t=>{
  const previous=globalThis.document;
  const gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{selectLivery('stock');if(previous)globalThis.document=previous;else delete globalThis.document});
  const jet=createJet(true),materials=new Map();
  jet.group.traverse(({material:m})=>{
    if(['skin','lifting surfaces','fin'].includes(m?.name))materials.set(m,m.map);
  });
  assert.equal(materials.size,3);
  const parked=jet.group.clone(true);
  jet.separateParkingPaint(parked);
  assert.ok(liveries.length>=6);
  assert.equal(new Set(liveries.map(p=>p.id)).size,liveries.length);
  for(const p of [...liveries.slice(1),liveries[0]]){
    const versions=[...materials.values()].map(tex=>tex.version);
    assert.ok(selectLivery(p.id));
    jet.update(0,{grounded:true,gear:1});
    assert.equal(livery,p);
    parked.traverse(({material:m})=>{
      if(['skin','lifting surfaces','fin'].includes(m?.name)){
        assert.equal(m.color.r,1);
        assert.ok(![...materials.values()].includes(m.map));
      }
    });
    jet.update(0,{title:true});
    jet.update(.016,{speed:190});
    for(const [material,tex] of materials){
      assert.equal(material.map,tex);
      assert.equal(material.bumpMap,tex);
      assert.equal(tex.version,versions.shift()+1);
      assert.equal(material.color.r===1,p.id==='stock');
    }
  }
});
