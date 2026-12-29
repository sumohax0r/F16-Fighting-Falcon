import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clouds} from '../dist/atmosphere.js';
import {instrumentShader} from './renderer/pacing.js';
import {transform} from './renderer/skip.js';

test('each performance probe still targets a production shader expression',async()=>{
  const seen=new Set();
  for(const file of ['terrain','air-light','atmosphere']){
    const source=await readFile(new URL('../dist/'+file+'.js',import.meta.url),'utf8');
    instrumentShader(source,seen);
  }
  assert.deepEqual(seen,new Set([1,2,3,4,5,6,7]));
  assert.equal(instrumentShader('void main(){}',seen),'void main(){}');
});

test('the cloud diagnostic restores only the three range-gated reads',()=>{
  const full=transform(clouds);
  const gate='rangeFade==0.?vec4(0.):';
  assert.equal(clouds.split(gate).length,4);
  assert.equal(full,clouds.replaceAll(gate,''));
  assert.match(full,/vec4 lace=detailTier<1\.\?vec4\(\.5\):textureLod/);
  assert.throws(()=>transform(full),/Missing cloud sample/);
});
