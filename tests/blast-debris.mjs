import test from 'node:test';
import assert from 'node:assert/strict';
import {debrisBuffer} from '../dist/blast-debris.js';

function render(metal){
  const ctx={sampleRate:48000,createBuffer(numberOfChannels,length,sampleRate){
    const channels=Array.from({length:numberOfChannels},()=>new Float32Array(length));
    return {numberOfChannels,length,sampleRate,getChannelData:i=>channels[i]};
  }};
  const buffer=debrisBuffer(ctx,metal);
  assert.equal(buffer.numberOfChannels,1);
  assert.equal(buffer.sampleRate,24000);
  assert.ok(Math.abs(buffer.length/buffer.sampleRate-1.2)<.15);
  return buffer.getChannelData(0);
}

const energy=data=>data.reduce((sum,x)=>sum+x*x,0);

test('metal and rubble impacts are distinct, repeatable and fade out cleanly',()=>{
  const rubble=render(false),metal=render(true);
  for(const data of [rubble,metal]){
    assert.ok(data.every(Number.isFinite));
    const peak=data.reduce((max,x)=>Math.max(max,Math.abs(x)),0);
    assert.ok(peak>=.4&&peak<=.85);
    assert.ok(Math.abs(data[0])<.001&&Math.abs(data.at(-1))<.001);
    const quarter=Math.floor(data.length/4);
    assert.ok(energy(data.subarray(-quarter))<energy(data.subarray(0,quarter))*.25);
  }
  assert.deepEqual(rubble,render(false));
  assert.deepEqual(metal,render(true));
  assert.notDeepEqual(rubble,metal);
});
