import test from 'node:test';
import assert from 'node:assert/strict';
import {airProfiles,impactLighting} from '../dist/air-light.js';
import {createAtmosphere,weather} from '../dist/atmosphere.js';
import {Scene,PerspectiveCamera,Vector3,Texture} from '../dist/three.module.js';

async function fixture(){
  const scene=new Scene(),camera=new PerspectiveCamera(58,16/9,.6,72000);
  const frames=[],f={boomAge:100};
  let target,seconds=0;
  const sky=createAtmosphere({
    clear(){},setClearAlpha(){},setRenderTarget(t){target=t},
    render(obj){
      const material=obj.material;
      if(!material)return;
      const glsl=material.fragmentShader,u=material.uniforms;
      if(glsl.includes('uniform sampler2D relief,previousLight')){
        assert.notEqual(target.texture,u.previousLight.value);
        frames.push({pass:'shafts',weight:u.airWeight.value,texture:target.texture,
          history:u.previousLight.value,steps:u.shaftSteps.value,width:target.width});
      }
      if(glsl.includes('uniform float airEnabled')){
        assert.equal(target,null);
        frames.push({pass:'compose',light:u.lightVolume.value,graphics:u.detailTier.value,
          pulseCount:u.pulseCount.value,focus:u.focusDistance.value,bias:u.sceneExposure.value});
      }
    }
  });
  await sky.ready;
  const w=weather(0);
  const draw=(dt=1/60)=>{
    frames.length=0;
    const width=sky.render(scene,camera,seconds+=dt,w,0,f,false);
    return {width,shafts:frames.find(e=>e.pass==='shafts'),frame:frames.at(-1)};
  };
  return {sky,draw,camera,w};
}

test('all five tiers scale the cloud budget, shafts and cinematic focus independently of mesh quality',async()=>{
  const {sky,camera,draw}=await fixture();
  camera.userData.focusDistance=320;
  sky.exposure(1.04);
  sky.useElevation(new Texture());
  let priorWidth=0;
  for(const tier of [0,1,2,3,4]){
    sky.resize(3840,2160,[0,0,1,2,2][tier],tier);
    sky.effects({blast:new Vector3(),blastAge:.2},100);
    const {width,shafts,frame}=draw();
    assert.ok(width>priorWidth);
    priorWidth=width;
    assert.equal(frame.graphics,tier);
    assert.equal(frame.pulseCount,Number(tier>0));
    assert.equal(frame.bias,1.04);
    assert.equal(frame.focus,tier>=3?320:0);
    assert.equal(!!shafts,tier>=2);
    if(shafts){
      assert.equal(shafts.steps,airProfiles[tier].shaftSteps);
      assert.equal(shafts.weight,0);
      assert.equal(shafts.texture,frame.light);
    }
  }
  sky.resize(1280,720,0,0);
  assert.equal(draw().frame.pulseCount,0);
});

test('fog history follows contiguous frames and clears across cuts, seeks, storms and high-altitude gaps',async()=>{
  const {sky,camera,draw,w}=await fixture();
  sky.resize(1280,720,2,4);
  sky.useElevation(new Texture());
  const first=draw().shafts,second=draw().shafts;
  assert.equal(first.weight,0);
  assert.equal(first.texture,second.history);
  assert.ok(second.weight>0);
  camera.rotateY(.94);
  assert.equal(draw().shafts.weight,0);
  assert.ok(draw().shafts.weight>0);
  assert.equal(draw(-.1).shafts.weight,0);
  w.storm=1;
  assert.ok(!draw().shafts);
  w.storm=0;
  assert.equal(draw().shafts.weight,0);
  camera.position.y=6700;
  assert.ok(!draw().shafts);
  camera.position.y=5400;
  assert.equal(draw().shafts.weight,0);
  camera.userData.focusDistance=60;
  assert.equal(draw().frame.focus,60);
  delete camera.userData.focusDistance;
  assert.equal(draw().frame.focus,0);
});

test('surface illumination deduplicates impact records, skips water and rewinds without stale events',()=>{
  const {update,uniforms:u}=impactLighting();
  const pos=new Vector3(2,4,6);
  const m={blast:pos,blastAge:.1,groundBlast:true,impacts:[
    {pos:pos.clone(),time:1,kind:'ground'},
    {pos:new Vector3(40,3,50),time:1,kind:'water'},
    {pos:new Vector3(99,34,0),time:1,kind:'air'},
    {pos:new Vector3(20,12,33),time:2,kind:'ship'}
  ]};
  update(m,1.1,4);
  assert.equal(u.pulseCount.value,2);
  const copy=u.pulsePoints.value[0].clone(),power=u.pulsePower.value[0];
  assert.ok(copy.y>pos.y);
  update(m,1.1,1);
  assert.equal(u.pulseCount.value,1);
  update(m,1.1,0);
  assert.equal(u.pulseCount.value,0);
  m.blastAge=1.2;
  update(m,2.2,4);
  assert.equal(u.pulseCount.value,3);
  assert.ok(u.pulsePower.value[0]<power);
  m.blastAge=3;
  update(m,4,4);
  assert.equal(u.pulseCount.value,0);
  m.blastAge=.1;
  update(m,1.1,4);
  assert.equal(u.pulseCount.value,2);
  assert.equal(u.pulsePower.value[0],power);
  assert.deepEqual(u.pulsePoints.value[0],copy);
});
