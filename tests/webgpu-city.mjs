import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Frustum} from '../dist/three.core.min.js';
import {cities,cityPlan} from '../dist/skyline-plan.js';
import {cityPass,compact,checkVisible,runLab} from './renderer/webgpu-city.js';

test('urban culling matches Three.js for all current buildings and trees over a banking pass',()=>{
  const box=new Box3(),frustum=new Frustum();
  for(const city of cities){
    const {boxes,views}=cityPass(city),{trees,lots}=cityPlan(city);
    const ids=new Uint32Array(trees.length+lots.length);
    assert.equal(boxes.length,ids.length*8);
    assert.ok(boxes.every(Number.isFinite));
    const counts=[];
    for(const planes of views){
      frustum.planes.forEach((p,i)=>p.setComponents(...planes.subarray(4*i,4*i+4)));
      const n=compact(boxes,planes,ids);
      let expected=0;
      for(let i=0;i<ids.length;i++){
        box.min.fromArray(boxes,i*8);
        box.max.fromArray(boxes,i*8+4);
        if(frustum.intersectsBox(box))assert.equal(ids[expected++],i);
      }
      assert.equal(n,expected);
      counts.push(n);
    }
    assert.ok(Math.min(...counts)>0);
    assert.ok(Math.max(...counts)>2*Math.min(...counts));
  }
});

test('WebGPU validation permits reordering while detecting duplicates, omissions and wrong IDs',()=>{
  const expected=Uint32Array.of(4,9,101);
  checkVisible(Uint32Array.of(101,4,9),expected);
  for(const bad of [[9,4,4],[9,4],[4,9,100],[4,9,101,102]])
    assert.throws(()=>checkVisible(Uint32Array.from(bad),expected),/visibility/);
});

test('WebGPU unavailable leaves GPU timings empty and returns CPU measurements',async()=>{
  const rows=await runLab({requestAdapter:async()=>null});
  assert.equal(rows.length,cities.length);
  for(const row of rows){
    assert.ok(row.cpuUs>=0&&Number.isFinite(row.cpuUs));
    assert.equal(row.gpuUs,null);
    assert.ok(row.meanVisible>0&&row.meanVisible<row.buildings+row.trees);
  }
});
