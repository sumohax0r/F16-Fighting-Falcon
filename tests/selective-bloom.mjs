import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector2,WebGLRenderTarget} from '../dist/three.module.js';
import {selectiveBloom,bloomGLSL} from '../dist/selective-bloom.js';

function rig(){
  const calls=[];
  let output;
  const bloom=selectiveBloom({
    isWebGLRenderer:true,
    setRenderTarget(t){output=t},
    render(mesh){
      const u=mesh.material.uniforms;
      assert.equal(output.depthBuffer,false);
      assert.equal(mesh.material.toneMapped,false);
      assert.notEqual(output.texture,(u.scenery??u.highlights).value);
      calls.push({output,u});
    }
  });
  return {bloom,calls};
}

test('glow uses a bounded highlight image and a single sampler in the main composition',()=>{
  const {bloom,calls}=rig();
  const land=new WebGLRenderTarget(3840,2160);
  const area=new Vector2(.71,.71);
  const {bloomGain,bloomImage}=bloom.uniforms;
  assert.equal(bloomGLSL.match(/sampler2D/g).length,1);
  let last=0;
  for(const [tier,edge] of [[2,384],[3,560],[4,832]]){
    calls.length=0;
    bloom.resize(3840,2160,tier);
    assert.equal(bloomGain.value,0,'wait for a frame in the new mode');
    bloom.render(land.texture,area,.65);
    assert.equal(calls.length,2);
    const [extract,blur]=calls;
    assert.equal(extract.output.width,edge);
    assert.equal(blur.output.width,edge/2);
    assert.equal(extract.u.scenery.value,land.texture);
    assert.equal(blur.u.highlights.value,extract.output.texture);
    assert.equal(bloomImage.value,blur.output.texture);
    assert.equal(extract.u.dusk.value,.65);
    assert.equal(extract.u.fine.value,tier===4);
    assert.deepEqual(extract.u.activeArea.value,area);
    assert.equal(extract.u.footprint.value.x,area.x/edge);
    assert.equal(extract.u.sourceEdge.value.x,.5/3840);
    assert.ok(bloomGain.value>last&&bloomGain.value<.16);
    last=bloomGain.value;
  }
});

test('portrait rotation, adaptive viewports and disabling glow never show a stale frame',()=>{
  const {bloom,calls}=rig();
  const land=new WebGLRenderTarget(1080,2400);
  const area=new Vector2(1,1);
  bloom.resize(1080,2400,3);
  bloom.render(land.texture,area);
  const [extract,blur]=calls;
  assert.equal(extract.output.height,480);
  assert.equal(blur.output.height,240);
  assert.equal(extract.u.dusk.value,0);
  calls.length=0;
  bloom.render(land.texture,area.set(.8,.8));
  assert.equal(calls[0].output,extract.output);
  assert.equal(calls[1].output,blur.output);
  assert.equal(extract.u.footprint.value.y,.8/480);
  for(const tier of [1,0]){
    calls.length=0;
    bloom.resize(1080,2400,tier);
    bloom.render(land.texture,area);
    assert.equal(calls.length,0);
    assert.equal(bloom.uniforms.bloomImage.value,null);
    assert.equal(bloom.uniforms.bloomGain.value,0);
    assert.equal(blur.output.height,1);
  }
});
