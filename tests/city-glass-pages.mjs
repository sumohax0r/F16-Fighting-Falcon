import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from '../dist/three.module.js';
import {createGlass} from '../dist/skyglass.js';

test('facade hits on either side of a texture page rewind independently',()=>{
  const buildings=[0,2047,2048,4096,6499].map((glassId,i)=>({
    glassId,x:220*i,z:-30,w:15,d:20,bottom:20,eaves:160
  }));
  const {uniforms,buzz,update,reset}=createGlass(new Scene(),buildings);
  const {data,width,height}=uniforms.glassDamage.value.image;
  assert.ok(width<=2048&&height<=2048);
  const hits=()=>data.reduce((n,value,index)=>n+Number(index%4===2&&value>0),0);
  for(const [i,b] of buildings.entries()){
    assert.equal(buzz({speed:300,pos:{x:b.x+25,y:80,z:b.z}},i+1),1);
    assert.equal(hits(),i+1);
  }
  const original=data.slice();
  update(2.5);
  assert.equal(hits(),2);
  update(5);
  assert.deepEqual(data,original);
  reset();
  assert.equal(hits(),0);
});
