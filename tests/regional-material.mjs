import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRegionalMaterial} from '../dist/regional-material.js';

test('regional imagery selects a device-sized map and releases it at the lowest tier',async()=>{
  const requested=[],closed=[];
  const stream=createRegionalMaterial(async side=>{
    requested.push(side);
    return {width:side,height:side,close:()=>closed.push(side)};
  });
  const {regionMap,regionStrength}=stream.uniforms;
  stream.update(0,0);
  assert.deepEqual(requested,[]);
  stream.update(1,1);
  stream.update(1.015,2);
  await stream.settle();
  assert.equal(regionMap.value.image.width,1024);
  assert.equal(regionMap.value.flipY,false);
  assert.equal(regionStrength.value,1);
  stream.update(2,3);
  assert.equal(regionStrength.value,0);
  await stream.settle();
  stream.update(3,4);
  assert.deepEqual(requested,[1024,2048]);
  for(const [file,size] of [['regions-small',1024],['regions',2048]]){
    const raw=await readFile(new URL('../dist/scenery/v1/'+file+'.webp',import.meta.url));
    assert.equal(raw.toString('ascii',8,16),'WEBPVP8 ');
    assert.equal(raw.readUInt16LE(26)&16383,size);
    assert.equal(raw.readUInt16LE(28)&16383,size);
  }
  stream.update(4,0);
  assert.deepEqual(closed,[1024,2048]);
  assert.equal(regionMap.value,null);
  assert.equal(regionStrength.value,0);
});

test('obsolete responses cannot displace a map, even if a decoder ignores abort',async()=>{
  const tasks=[],closed=[];
  const stream=createRegionalMaterial((side,signal)=>new Promise(resolve=>{
    tasks.push({signal,decode:()=>resolve({width:side,height:side,close:()=>closed.push(side)})});
  }));
  stream.update(0,4);
  stream.update(.1,1);
  assert.ok(tasks[0].signal.aborted);
  tasks[1].decode();
  await stream.settle();
  tasks[0].decode();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(closed,[2048]);
  assert.equal(stream.uniforms.regionMap.value.image.width,1024);
});

test('optional imagery failure leaves the original terrain visible and suppresses retry storms',async()=>{
  let calls=0;
  const stream=createRegionalMaterial(async()=>{calls++;throw new Error('Offline')});
  stream.update(1,4);
  await stream.settle();
  for(let i=0;i<60;i++)stream.update(2+i/60,4);
  assert.equal(calls,1);
  assert.equal(stream.uniforms.regionMap.value,null);
  assert.equal(stream.uniforms.regionStrength.value,0);
});
