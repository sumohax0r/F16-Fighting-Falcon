import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';

test('wheel and chamber detail share vertices and recover after a distant tire failure',t=>{
  const previous=globalThis.document,gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const jet=createJet(true),camera=new T.PerspectiveCamera(60,16/9,.1,10000);
  const parts=[jet.group.getObjectByName('Afterburner throat')];
  jet.group.traverse(o=>{if(o.material?.name==='tire and wheel')parts.push(o)});
  assert.equal(parts.length,4);
  const full=parts.map(m=>m.geometry);
  function draw(z,burst=false){
    camera.position.z=z;
    jet.update(.016,{gear:1,burner:1,gearSide:burst?1:0,gearFailure:burst?'tire':''},camera,1080);
  }
  for(const [z,budget] of [[26,.55],[160,.12]]){
    draw(z);
    for(const [i,m] of parts.entries()){
      const g=m.geometry;
      assert.equal(g.attributes.position,full[i].attributes.position);
      assert.ok(g.index.count<=full[i].index.count*budget);
      assert.ok(g.index.array.every(j=>j<g.attributes.position.count));
    }
  }
  draw(160,true);
  assert.equal(parts.filter((m,i)=>m.geometry.attributes.position!==full[i].attributes.position).length,1);
  // Move within the near threshold of the nose wheel as well as the mains.
  draw(4);
  for(const [i,m] of parts.entries())assert.ok(m.geometry===full[i],m.name);
});
