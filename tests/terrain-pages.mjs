import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from '../dist/three.module.js';
import {terrainGrid} from '../dist/terrain.js';

test('the compact grid can address every vertex without a WebGL restart index',()=>{
  const g=terrainGrid(0),indices=g.index.array;
  const vertices=g.getAttribute('position').count;
  assert.ok(indices instanceof Uint16Array);
  assert.ok(vertices<=65535);
  assert.equal(indices.reduce((largest,n)=>Math.max(largest,n),0),vertices-1);
  assert.equal(indices,g.sectors.source);
});

for(const tier of [1,2])test('terrain pages survive yaw, wrap and skipped uploads on tier '+tier,()=>{
  const g=terrainGrid(tier),{source,starts}=g.sectors,core=starts[0];
  const gpu=source.slice(),original=source.slice();
  const camera=new PerspectiveCamera(60,16/9,1,72000);
  camera.position.y=450;
  const turn=2*Math.PI,step=turn/(starts.length-1);
  const half=Math.atan(Math.tan(Math.PI/6)*camera.aspect)+.17;
  const expected=new Uint32Array(g.attributes.position.count);
  let full=0,uploaded=0;
  for(let i=-6;i<=6;i++){
    const angle=i*step+.03;
    camera.rotation.y=-angle;
    camera.updateMatrixWorld();
    g.selectView(camera);
    const count=g.drawRange.count;
    // Each 2x2 patch has a unique first vertex. Check against complete
    // source sectors independently of the order of resident pages.
    let total=core;
    for(let k=Math.floor((angle-half)/step);k<Math.ceil((angle+half)/step);k++){
      const s=(k+32)%32;
      for(let j=starts[s];j<starts[s+1];j+=24)expected[source[j]]=j;
      total+=starts[s+1]-starts[s];
    }
    assert.equal(count,total);
    const a=g.index.array;
    for(let j=core;j<count;j+=24){
      const from=expected[a[j]];
      if(!from)assert.fail('unexpected or duplicate patch');
      for(let k=0;k<24;k++)if(a[j+k]!==source[from+k])assert.fail('altered triangle');
      expected[a[j]]=0;
    }
    if(i===4)continue; // No submission between adjacent views.
    for(const range of g.index.updateRanges){
      assert.ok(range.start>=core);
      gpu.set(a.subarray(range.start,range.start+range.count),range.start);
      if(i>-6&&i<4)uploaded+=range.count;
    }
    if(i>-6&&i<4)full+=count-core;
    g.index.clearUpdateRanges();
    assert.deepEqual(gpu.subarray(0,count),a.subarray(0,count));
  }
  assert.deepEqual(original,source,'sensor indices must remain immutable');
  assert.ok(uploaded<full/5,'ordinary turns should keep most pages resident');
});
