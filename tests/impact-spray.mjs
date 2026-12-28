import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from '../dist/three.module.js';
import {waterImpacts} from '../dist/water-impact.js';

test('near spray has a returning ripple for every jet and a scalloped sheet per low jet',()=>{
  const scene=new Scene();
  waterImpacts(scene,{value:null});
  assert.equal(scene.children.length,1);
  const {attributes:{position,profile},index}=scene.children[0].geometry;
  // Each strip starts with its negative edge at u=0. Profiles carry the
  // parent's radius, angle and width, which also determine the drift seed.
  const kinds=Array.from({length:7},()=>[]);
  for(let i=0;i<position.count;i++){
    if(position.getX(i)===-1 && position.getY(i)===0)
      kinds[position.getZ(i)].push([profile.getX(i),profile.getY(i),profile.getW(i)]);
  }
  const [,low,high,drops,sheets,ripples,shower]=kinds;
  assert.deepEqual(sheets,low);
  assert.deepEqual(ripples,low.concat(high));
  assert.equal(drops.length+shower.length,630);
  assert.ok(index.count/3<=2300);
});
