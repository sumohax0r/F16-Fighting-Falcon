import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from '../dist/three.module.js';
import {createGlass} from '../dist/skyglass.js';

test('a pass across cell edges keeps survey order, both inclusive limits and replay timing',()=>{
  const scene=new Scene();
  const box={w:60,d:20,bottom:20,eaves:160,z:-128};
  const right={...box,x:96,glassId:0},left={...box,x:-96,glassId:1};
  let visits=0;
  const distant={...box,get x(){visits++;return -31000},glassId:2};
  const {buzz,update,reset,uniforms}=createGlass(scene,[right,distant,left]);
  const {data}=uniforms.glassDamage.value.image;
  const f={speed:340,pos:{x:0,y:80,z:-128}};
  visits=0;
  assert.equal(buzz(f,1),2);
  update(1);
  const {origin}=scene.children[0].geometry.attributes;
  assert.deepEqual([origin.getX(0),origin.getX(1)],[36,-36]);
  const before=data.slice();
  update(0);
  assert.ok(!data.some(Boolean));
  // A replay must still advance over a recorded event outside the city.
  assert.equal(buzz({...f,pos:{x:3000,y:80,z:3000}},2),0);
  assert.deepEqual(data,before);
  reset();
  right.destroyed=true;
  assert.equal(buzz(f,3),1);
  assert.equal(visits,0);
});
