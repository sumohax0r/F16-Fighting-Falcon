import test from 'node:test';
import assert from 'node:assert/strict';
import {foundationFloor} from '../dist/foundation-floor.js';

const slab={x:-120,z:72,w:10,d:5,dx:.6,dz:.8};
const world=(u,v)=>[slab.x+slab.dx*u-slab.dz*v,slab.z+slab.dz*u+slab.dx*v];
const slope=(x,z)=>15+.2*(x-slab.x)-.05*(z-slab.z);

test('the floor follows a slope inside a rotated slab and clamps at its edges',()=>{
  const floor=foundationFloor(slab,slope);
  for(const [u,v,a,b] of [[3.7,-1.3,3.7,-1.3],[-16,2,-10,2],[3,9,3,5],[22,-15,10,-5]]){
    const actual=floor(...world(u,v)),expected=slope(...world(a,b));
    assert.ok(Math.abs(actual-expected)<1e-5,`at (${u}, ${v}) got ${actual}, expected ${expected}`);
  }
});

test('replaying an earlier collapse uses the terrain before a later impact',()=>{
  let height=12;
  const ground=()=>height;
  const before=foundationFloor(slab,ground);
  height=7;
  const after=foundationFloor(slab,ground);
  assert.equal(before(slab.x,slab.z),12);
  assert.equal(after(slab.x,slab.z),7);
});
