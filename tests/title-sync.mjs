import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fingerprint,inputs,stale,verifyFrame} from '../tools/title.mjs';

test('build and release preparation keep the three first-frame exports synchronized',()=>{
  const files=inputs();
  for(const source of ['portrait.js','visuals.js','airframe.js','payload.js','terrain.js',
    'fjord.bin','granite.png','atmosphere.js','cloud-worker.js','cloud-noise.js',
    'forest-palette.js','regional-material.js','scree.js','roadside.js','city-terraces.js',
    'scenery/v1/regions.webp','scenery/v1/regions-small.webp',
    'scenery/forest-maps.js','scenery/v1/alder/0-0-0.webp','scenery/v1/glacier/2-3-3.webp']){
    assert.ok(files.has('dist/'+source),source+' must participate in the title fingerprint');
  }
  const reason=stale(files);
  assert.equal(reason,'',reason+'. Run npm run build and include the regenerated title frames and manifest.');
  const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));
  assert.match(pkg.scripts.build,/node tools\/title\.mjs/);
  assert.match(pkg.scripts.prepack,/npm run build/);
});

test('a scene edit invalidates the loader without hashing the loader images as inputs',()=>{
  const files=inputs();
  for(const size of ['4k','tablet','portrait']){
    const name='title-'+size+'.webp';
    assert.equal(files.has('dist/'+name),false);
    const bytes=readFileSync(new URL('../dist/'+name,import.meta.url));
    assert.doesNotThrow(()=>verifyFrame(name,bytes));
    assert.throws(()=>verifyFrame(name,bytes.subarray(0,bytes.length-1)),/complete/);
  }
  const old=fingerprint(files);
  files.set('dist/portrait.js',Buffer.from('changed title camera'));
  assert.notEqual(fingerprint(files),old);
});
