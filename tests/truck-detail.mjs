import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {truck} from '../dist/mission-truck.js';
import {missionDetail} from '../dist/mission-detail.js';

test('relay truck glazing has separate gradients and keeps the baked body lighting',()=>{
  const model=truck(),{position,color,finishCode}=model.children[0].geometry.attributes;
  const light=readFileSync(new URL('../dist/mission-light.bin',import.meta.url));
  const [,vertices]=JSON.parse(light.subarray(0,light.indexOf(10))).truck;
  assert.equal(position.count,vertices);
  const cab=new Set(),rear=new Set(),mirrors=new Set();
  for(let j=0;j<position.count;j++){
    if(finishCode.getX(j)!==3)continue;
    const pane=position.getZ(j)>0?rear:Math.abs(position.getX(j))>1.4?mirrors:cab;
    pane.add(color.getZ(j));
  }
  for(const pane of [cab,rear,mirrors])assert.ok(pane.size>=2);
  assert.ok(Math.max(...mirrors)>Math.max(...cab));
  assert.ok(Math.max(...cab)>Math.max(...rear));
});

test('relay roof fittings share a close draw and rewind with the body',()=>{
  const model=truck(),[body,lamps,fittings]=model.children;
  assert.equal(model.children.length,3);
  assert.equal(fittings.material,body.material);
  assert.ok(fittings.geometry.index.count/3<=12000);
  const paint=fittings.geometry.attributes.color.array,clean=paint.slice();
  missionDetail(model,1);
  assert.equal(fittings.visible,false);
  model.userData.animate(0,{dead:true});
  missionDetail(model,0);
  assert.equal(fittings.visible,true);
  assert.equal(lamps.visible,false);
  assert.notDeepEqual(paint,clean);
  model.userData.animate(0,{});
  assert.equal(lamps.visible,true);
  assert.deepEqual(paint,clean);
});
