import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from '../dist/three.module.js';
import {createGlass} from '../dist/skyglass.js';

function setup(){
  const scene=new Scene(),b={x:100,z:-30,w:15,d:20,bottom:20,eaves:160,glassId:0};
  const f={speed:300,pos:{x:125,y:80,z:-30}};
  const glass=createGlass(scene,[b,{...b,glassId:1,x:200}]);
  return {...glass,b,f,data:glass.uniforms.glassDamage.value.image.data,mesh:scene.children[0]};
}

test('only a fast near pass breaks windows on the exposed facade, including the last physics step',()=>{
  const {b,f,buzz,data}=setup();
  assert.equal(buzz({...f,speed:60},0),0);
  assert.equal(buzz({...f,grounded:true},0),0);
  assert.equal(buzz({...f,pos:{...f.pos,y:220}},0),0);
  assert.equal(buzz({...f,pos:{...f.pos,x:300}},0),0);
  b.destroyed=true;
  assert.equal(buzz(f,0),0);
  b.destroyed=false;
  assert.equal(buzz({...f,crashed:true},1),1);
  assert.equal(buzz(f,2),0);
  assert.equal(data.filter(Boolean).length,4);
  assert.deepEqual([...data.slice(32,34)],[-30,80]);
});

test('rewinding restores windows, stable shard launches and the earlier state of a second patch',()=>{
  const {f,buzz,data,mesh,update,reset}=setup();
  assert.equal(buzz(f,1),1);
  update(1.1);
  const before=data.slice(),{geometry}=mesh;
  const origin=geometry.attributes.origin.array.slice(0,4);
  assert.deepEqual([...origin],[115,80,-30,1]);
  assert.ok(mesh.visible&&geometry.instanceCount>0);
  f.pos.y+=40;
  assert.equal(buzz(f,2),1);
  update(2.5);
  const after=data.slice();
  assert.notDeepEqual(after,before);
  update(7);
  assert.equal(mesh.visible,false);
  assert.deepEqual(data,after);
  update(1.2);
  assert.deepEqual(data,before);
  assert.deepEqual(geometry.attributes.origin.array.slice(0,4),origin);
  update(.5);
  assert.ok(!mesh.visible&&!data.some(Boolean));
  update(2.5);
  assert.ok(mesh.visible);
  assert.deepEqual(data,after);
  reset();update(3);
  assert.ok(!mesh.visible&&!data.some(Boolean));
  assert.equal(buzz(f,0),1);
});

test('a street pass breaks facing windows on both sides, leaving the backs intact',()=>{
  const {f,buzz,data}=setup();
  f.pos.x=150;
  assert.equal(buzz(f,1),2);
  assert.equal(data.filter(Boolean).length,8);
  assert.deepEqual([...data.slice(4,6)],[-30,80]);
  assert.deepEqual([...data.slice(32,34)],[-30,80]);
});
