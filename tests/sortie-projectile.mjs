import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector3} from '../dist/three.module.js';
import {createSortieLayer} from '../dist/sortie-models.js';

test('intercept casing separates only at an air strike and rewinds with the round',()=>{
  const scene=new Scene(),draw=createSortieLayer(scene);
  const missile={kind:'missile',pos:new Vector3(12,400,-36),hdg:1};
  const m={storyFlight:{actors:[missile]},impacts:[]};
  const frame=time=>draw({time},m);
  frame(1);
  const model=scene.children[0];
  missile.hidden=true;
  frame(2);
  assert.equal(scene.children.length,0);
  const hit={kind:'ground',time:2,pos:missile.pos.clone()};
  m.impacts.push(hit);
  frame(2.1);
  assert.equal(scene.children.length,0);
  hit.kind='air';
  frame(2.1);
  const shards=scene.children[0];
  assert.equal(shards.count,4);
  const initial=shards.instanceMatrix.array.slice();
  assert.ok(initial.every(Number.isFinite));
  frame(2.5);
  assert.notDeepEqual(shards.instanceMatrix.array,initial);
  frame(3.3);
  assert.equal(scene.children.length,0);
  frame(2.1);
  assert.deepEqual(scene.children[0].instanceMatrix.array,initial);
  missile.hidden=false;
  frame(1);
  assert.deepEqual(scene.children,[model]);
});

test('tracer body retains scale as its distant glow widens',()=>{
  const scene=new Scene(),draw=createSortieLayer(scene);
  const tracer={kind:'tracer',pos:new Vector3(0,0,-3000)};
  draw({time:0,pos:new Vector3()},{storyFlight:{actors:[tracer]}});
  const round=scene.children[0];
  assert.ok(round.isMesh&&round.geometry.attributes.position.array.every(Number.isFinite));
  assert.equal(round.scale.x,1);
  assert.ok(round.children[0].scale.x>1);
});
