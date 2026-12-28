import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain} from '../dist/terrain.js';
import {buildCrossings,crossingLayout,crossingSpecs} from '../dist/crossings.js';

test('transmission fittings share the cable and tower breakup batches',async t=>{
  const scene=new Scene(),draw=buildCrossings(scene),fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=fetch}
  const s=crossingLayout(crossingSpecs.find(spec=>spec.kind==='power lines'));
  draw({position:s.origin},1);
  const group=scene.getObjectByName('Glacier Pass power lines');
  const lines=group.children.find(m=>m.isLineSegments).geometry.attributes.position;
  const triangles=group.children.reduce((n,m)=>n+(m.geometry.index?.count??0)/3,0);
  t.diagnostic(JSON.stringify({triangles,segments:lines.count/2,spans:s.spans}));
  assert.ok(triangles<15000);
  const rails=s.hits.filter(h=>h.d&&h.r===.093/2);
  assert.equal(rails.length,4);
  const rung=Array.from({length:lines.count/2},(_,i)=>2*i).find(i=>
    Math.abs(lines.getX(i)-s.spans[0]-4.32)<.001&&Math.abs(lines.getZ(i)+.34)<.001);
  assert.ok(Number.isInteger(rung));
  const initial=lines.array.slice();
  s.sections.strike(s.spans[0],2,1);
  s.sections.update(3);
  assert.notEqual(lines.getY(rung),initial[3*rung+1]);
  assert.deepEqual(rails.map(h=>h.piece.down),[true,true,false,false]);
  s.sections.reset();
  assert.deepEqual(lines.array,initial);
});
