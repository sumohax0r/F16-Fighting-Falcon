import test from 'node:test';
import assert from 'node:assert/strict';
import {clipPolygon,clipTriangle} from '../dist/collapse-clip.js';

// A fan can start at any corner, but must keep the source winding.
function checkRing(actual,expected){
  const start=actual.findIndex(([x,y])=>x===expected[0][0]&&y===expected[0][1]);
  assert.deepEqual([...actual.slice(start),...actual.slice(0,start)],expected);
}

test('successive cuts share the same interpolated positions and surface attributes',()=>{
  const a=[0,0,1,1,0],b=[4,0,5,9,4],c=[0,4,9,5,8];
  const [left,right]=clipTriangle(a,b,c,0,1);
  const ab=[1,0,2,3,1],bc=[1,3,8,6,7];
  checkRing(left,[a,ab,bc,c]);
  checkRing(right,[ab,b,bc]);

  const [bottom,top]=clipPolygon(left,1,1.5);
  const outer=[0,1.5,4,2.5,3],inner=[1,1.5,5,4.5,4];
  checkRing(bottom,[a,ab,inner,outer]);
  checkRing(top,[outer,inner,bc,c]);
});

test('a cut through one corner preserves clockwise winding without duplicate vertices',()=>{
  const a=[0,0,0],b=[2,2,0],c=[4,0,0],mid=[2,0,0];
  const [left,right]=clipTriangle(a,b,c,0,2);
  checkRing(left,[a,b,mid]);
  checkRing(right,[mid,b,c]);
});

test('adjacent triangles agree exactly on a shared edge traversed in opposite directions',()=>{
  const a=[0,0,0],b=[3,1,0];
  const [first]=clipTriangle(a,b,[0,0,3],0,1);
  const [second]=clipTriangle(b,a,[3,1,-3],0,1);
  const seam=piece=>piece.find(([x,,z])=>x===1&&z===0);
  assert.ok(seam(first));
  assert.deepEqual(seam(first),seam(second));
});

test('touching edges and coplanar faces belong to just one piece',()=>{
  const face=[[0,0,3],[2,0,3],[2,1,3],[0,1,3]];
  for(const [axis,cut,side] of [[0,0,1],[0,2,0],[2,3,0]]){
    const pieces=clipPolygon(face,axis,cut);
    checkRing(pieces[side],face);
    assert.deepEqual(pieces[1-side],[]);
  }
});
