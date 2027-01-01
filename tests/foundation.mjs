import test from 'node:test';
import assert from 'node:assert/strict';
import {foundationSupport} from '../dist/foundation.js';

const slab={x:-120,z:72,w:10,d:5,dx:1,dz:0};
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} ≈ ${expected}`);

test('raised rims and shallow settlement leave the slab supported',()=>{
  for(const height of [2,0,-.25])assert.equal(foundationSupport(slab,()=>height),null);
  const partial=foundationSupport(slab,()=>-.5);
  near(partial.loss,.25);
  near(partial.depth,.5);
  assert.equal(partial.failed,false);
});

test('mirrored corner cuts point toward the missing footing on a rotated rectangular slab',()=>{
  const b={...slab,dx:.6,dz:.8};
  for(const side of [-1,1]){
    const cut=foundationSupport(b,(x,z)=>{
      const u=(x-b.x)*b.dx+(z-b.z)*b.dz,v=(z-b.z)*b.dx-(x-b.x)*b.dz;
      return side*u>6&&side*v>3?-2:1;
    });
    // The corner cell is 8 m along the long axis and 4 m across it.
    near(cut.nx,side*1.6/Math.hypot(8,4));
    near(cut.nz,side*8.8/Math.hypot(8,4));
    near(cut.loss,1/25);
    near(cut.depth,2/25);
    near(cut.bias,1);
    assert.equal(cut.failed,false);
  }
});

test('a surviving edge cut combines with a second cut to cause balanced failure',()=>{
  const first=foundationSupport(slab,x=>x-slab.x>6?-3:0);
  near(first.loss,.2);
  near(first.bias,.8);
  assert.equal(first.failed,false);
  const both=foundationSupport(slab,x=>Math.abs(x-slab.x)>6?-3:0);
  near(both.loss,.4);
  near(both.depth,1.2);
  assert.equal(both.failed,true);
  assert.deepEqual([both.nx,both.nz,both.bias],[0,0,0]);
});

test('loss of the core or a concentrated flank can fail a partly supported slab',()=>{
  const core=foundationSupport(slab,(x,z)=>Math.abs(x-slab.x)<6&&Math.abs(z-slab.z)<3?-2:0);
  near(core.loss,.36);
  near(core.bias,0);
  assert.equal(core.failed,true);
  const flank=foundationSupport(slab,(x,z)=>x-slab.x>6||x-slab.x>2&&z>slab.z?-2:0);
  near(flank.loss,.28);
  assert.ok(flank.bias>.5);
  assert.equal(flank.failed,true);
});

test('total excavation has bounded sampling and no arbitrary fall direction',()=>{
  let samples=0;
  const result=foundationSupport({...slab,w:300,d:250},()=>{samples++;return -8});
  assert.ok(samples>0&&samples<=25);
  assert.deepEqual(result,{loss:1,nx:0,nz:0,depth:8,bias:0,failed:true});
});
