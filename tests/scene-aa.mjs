import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,WebGLRenderTarget,DepthTexture,Vector4,RedFormat,NearestFilter} from '../dist/three.module.js';
import {sceneAA,sceneHistory,aaMode} from '../dist/scene-aa.js';

function fixture(tier,override){
  const cam=new PerspectiveCamera(52,16/9,.55,72000);
  cam.position.set(34711,1350,18442);cam.rotateY(.6);cam.updateMatrixWorld();
  const calls=[];
  let target=null;
  const renderer={
    capabilities:{isWebGL2:true,maxSamples:4},
    setRenderTarget(t){target=t},
    render(mesh){
      const u=mesh.material.uniforms;
      for(const {value} of Object.values(u))assert.ok(!target.textures.includes(value),'no feedback loop');
      calls.push({
        target,weight:u.historyWeight.value,oldColor:u.previousColor.value,
        transform:u.previousClip.value.clone(),area:u.activeArea.value.clone(),
        gain:u.detail.value
      });
    }
  };
  const land=new WebGLRenderTarget(1280,720,{depthTexture:new DepthTexture(1280,720)});
  const aa=sceneAA(renderer,land,override);
  aa.resize(1280,720,tier);
  function resolve(stable=true,still=false){
    const before=cam.projectionMatrix.clone(),inverse=cam.projectionMatrixInverse.clone();
    aa.begin(cam,still);
    const j=cam.projectionMatrix.elements;
    const offset=[j[8]*land.viewport.z*.5,j[9]*land.viewport.w*.5];
    aa.end(cam);
    assert.deepEqual(cam.projectionMatrix,before);
    assert.deepEqual(cam.projectionMatrixInverse,inverse);
    return {offset,color:aa.resolve(cam,stable,still)};
  }
  return {aa,cam,land,renderer,calls,resolve};
}

test('scenery AA excludes low tiers and allows explicit MSAA comparisons without a second pass',()=>{
  assert.deepEqual([0,1,2,3,4].map(t=>aaMode(t)),['off','off','spatial','temporal','temporal']);
  assert.equal(aaMode(1,'bad option'),'off');
  for(const [tier,option,samples] of [[0,'',0],[1,'',0],[4,'off',0],[4,'msaa2',2],[4,'msaa4',4]]){
    const {renderer,land,calls,resolve}=fixture(tier,option);
    assert.equal(land.samples,samples);
    assert.equal(resolve().color,land.texture);
    assert.equal(sceneHistory(renderer),null);
    assert.equal(calls.length,0);
  }
});

test('medium uses one spatial target with bounded sharpening as scenery scales',()=>{
  const {renderer,resolve,calls,land}=fixture(2);
  const full=resolve();
  assert.notEqual(full.color,land.texture);
  land.viewport.set(0,0,960,540);
  const smaller=resolve();
  assert.equal(smaller.color,full.color);
  assert.equal(calls[0].target.textures.length,1);
  assert.equal(sceneHistory(renderer),null);
  assert.ok(calls[1].gain>calls[0].gain);
  assert.deepEqual(calls[1].area.toArray(),[.75,.75]);
  assert.deepEqual(smaller.offset,[0,0]);
});

test('temporal subpixel samples average to the camera centre and never drift the HUD',()=>{
  const {renderer,cam,calls,resolve}=fixture(4);
  const first=resolve(false);
  assert.equal(calls[0].weight,0);
  assert.deepEqual(first.offset,[0,0]);
  const info=sceneHistory(renderer);
  assert.equal(info.color,first.color);
  assert.equal(info.depth.format,RedFormat);
  assert.equal(info.depth.magFilter,NearestFilter);
  assert.equal(info.depth.minFilter,NearestFilter);
  const offsets=[];
  for(let i=0;i<8;i++){
    const previous=sceneHistory(renderer),clip=previous.clip.clone(),texture=previous.color;
    cam.translateZ(-6);cam.rotateX(.003);cam.updateMatrixWorld();
    const {color,offset}=resolve();
    offsets.push(offset);
    const pass=calls.at(-1);
    assert.ok(pass.weight>.5&&pass.weight<1);
    assert.notEqual(color,pass.oldColor);
    assert.equal(pass.oldColor,texture);
    const point=new Vector4(11,-23,-3100,1);
    const old=point.clone().applyMatrix4(cam.matrixWorld).applyMatrix4(clip);
    const projected=point.applyMatrix4(pass.transform);
    assert.ok(projected.sub(old).length()<1e-7);
  }
  for(let axis=0;axis<2;axis++){
    const taps=offsets.map(p=>p[axis]);
    assert.equal(new Set(taps).size,8);
    assert.equal(taps.reduce((a,b)=>a+b),0);
    assert.ok(taps.every(p=>Math.abs(p)<.5));
  }
});

test('camera cuts, scale changes, stills and preset switches never re-use stale scenery',()=>{
  const {renderer,aa,land,resolve,calls}=fixture(3);
  resolve();resolve();
  assert.ok(calls.at(-1).weight>0);
  resolve(false);
  assert.equal(calls.at(-1).weight,0);
  land.viewport.set(0,0,832,468);
  assert.deepEqual(resolve().offset,[0,0]);
  assert.equal(calls.at(-1).weight,0);
  assert.deepEqual(sceneHistory(renderer).area.toArray(),[.65,.65]);
  resolve();
  assert.ok(calls.at(-1).weight>0);
  assert.deepEqual(resolve(true,true).offset,[0,0]);
  assert.equal(calls.at(-1).weight,0);
  assert.equal(sceneHistory(renderer),null);
  resolve();
  assert.equal(calls.at(-1).weight,0);
  aa.resize(1920,1080,4);
  assert.equal(sceneHistory(renderer),null);
  land.setSize(1920,1080);resolve();
  assert.equal(calls.at(-1).target.width,1920);
  assert.equal(calls.at(-1).weight,0);
  const disposed=[];
  for(const rt of new Set(calls.map(c=>c.target)))rt.addEventListener('dispose',()=>disposed.push(rt));
  aa.resize(1920,1080,0);
  assert.equal(disposed.length,2);
  assert.equal(sceneHistory(renderer),null);
  assert.equal(resolve().color,land.texture);
});

test('the world and water use a single resolve before cloud composition, with clean camera cuts',async()=>{
  const {createAtmosphere,weather}=await import('../dist/atmosphere.js');
  const {Scene}=await import('../dist/three.module.js');
  const cam=new PerspectiveCamera(56,16/9,2,72000),scene=new Scene(),w=weather(0);
  const f={time:1,boomAge:20},calls=[];
  let current=null;
  const renderer={
    capabilities:{isWebGL2:true},isWebGLRenderer:true,
    setRenderTarget(rt){current=rt},clear(){},setClearAlpha(){},
    render(mesh){
      const u=mesh.material?.uniforms;
      if(mesh===scene)calls.push({pass:'land',shift:cam.projectionMatrix.elements[8],color:current.texture});
      else if(u?.sourceColor)calls.push({pass:'resolve',color:current.texture,input:u.sourceColor.value,weight:u.historyWeight.value});
      else if(u?.scenery)calls.push({pass:'bloom',input:u.scenery.value});
      else if(!current)calls.push({pass:'composite',input:u.landscape.value});
    }
  };
  const air=createAtmosphere(renderer);
  await air.ready;
  air.resize(1280,720,2,4);
  function draw(){
    calls.length=0;
    air.render(scene,cam,f.time+=1/60,w,0,f,false);
    assert.deepEqual(calls.map(c=>c.pass),['land','resolve','bloom','composite']);
    const [land,resolve,bloom,composite]=calls;
    assert.equal(land.color,resolve.input);
    assert.equal(bloom.input,resolve.color);
    assert.equal(composite.input,resolve.color);
    assert.equal(sceneHistory(renderer).color,resolve.color);
    assert.equal(cam.projectionMatrix.elements[8],0);
    return resolve;
  }
  assert.equal(draw().weight,0);
  assert.ok(draw().weight>0);
  assert.notEqual(calls[0].shift,0);
  cam.rotateY(1);
  assert.equal(draw().weight,0);
  air.resize(1280,720,0,0);
  assert.equal(sceneHistory(renderer),null);
});
