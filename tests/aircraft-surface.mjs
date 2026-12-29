import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {aircraftFinish,finishMaps} from '../dist/aircraft-surface.js';
import {createJet} from '../dist/airframe.js';
import {selectLivery} from '../dist/liveries.js';

test('linear enamel tiles have distinct channels, mipmaps and a smaller compact allocation',()=>{
  for(const compact of [false,true]){
    const pair=finishMaps(compact);
    assert.equal(pair,finishMaps(compact));
    const {normalMap,roughnessMap}=pair;
    assert.notEqual(normalMap,roughnessMap);
    for(const tile of [normalMap,roughnessMap]){
      assert.equal(tile.image.width,compact?512:1024);
      assert.equal(tile.image.height,tile.image.width);
      assert.equal(tile.colorSpace,T.NoColorSpace);
      assert.equal(tile.wrapS,T.RepeatWrapping);
      assert.equal(tile.wrapT,T.RepeatWrapping);
      assert.ok(tile.generateMipmaps);
    }
    const normals=normalMap.image.data,finish=roughnessMap.image.data;
    const channels=[new Set(),new Set(),new Set(),new Set()];
    for(let i=0;i<normals.length;i+=4*127){
      const x=normals[i]/127.5-1,y=normals[i+1]/127.5-1,z=normals[i+2]/127.5-1;
      assert.ok(z>0&&Math.abs(Math.hypot(x,y,z)-1)<.007);
      for(let j=0;j<4;j++)channels[j].add(finish[i+j]);
    }
    assert.ok(channels.every(c=>c.size>80));
  }
});

test('paint, structural masks, parked copies and loose panels stay independent through a repaint',t=>{
  const previous=globalThis.document;
  const gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{selectLivery('stock');if(previous)globalThis.document=previous;else delete globalThis.document});
  const jet=createJet(true),ramp=jet.group.clone(true);
  jet.separateParkingPaint(ramp);
  function skins(root){
    const all=new Map();
    root.traverse(({material:m})=>{if(m?.normalMap)all.set(m.name,m)});
    return all;
  }
  const live=skins(jet.group),parked=skins(ramp);
  const f={grounded:true,speed:43,time:8,surface:'grass'};
  jet.surfaceEffects({normals:false,wear:false},f,{},8);
  const {normalMap,roughnessMap}=finishMaps(true),charts=new Set();
  selectLivery('tiger');jet.update(0,f);
  for(const name of ['skin','lifting surfaces','fin','radome and nose','belly and stores']){
    const m=live.get(name),p=parked.get(name),fragment=m.clone();
    assert.equal(m.normalMap,normalMap);assert.equal(m.roughnessMap,roughnessMap);
    assert.notEqual(m.map,m.normalMap);
    assert.equal(m.uniforms.panelProfile,p.uniforms.panelProfile);
    assert.equal(m.uniforms.panelProfile.value.version,1);
    charts.add(m.uniforms.panelProfile.value);
    assert.equal(m.uniforms.coatSoil,fragment.uniforms.coatSoil);
    assert.ok(m.uniforms.coatSoil.value.x>.5);
    assert.equal(p.uniforms.coatSoil.value.length(),0);
    assert.deepEqual(m.uniforms.coatDetail.value.toArray(),[0,1,0]);
    const shader={...T.ShaderLib.standard,uniforms:{}};
    fragment.onBeforeCompile(shader);
    assert.equal(shader.uniforms.coatDetail,m.uniforms.coatDetail);
    assert.match(shader.fragmentShader,/texture2D\(normalMap,/);
    assert.match(shader.fragmentShader,/texture2D\(roughnessMap,/);
  }
  assert.equal(charts.size,5);
  const body=live.get('skin'),version=body.version;
  jet.surfaceEffects({roughness:false,grime:false},f,{},0);
  assert.deepEqual(body.uniforms.coatDetail.value.toArray(),[1,0,1]);
  assert.equal(body.uniforms.coatSoil.value.length(),0);
  assert.equal(body.version,version);
});

test('rolling, sea spray, rain and service affect only the flight in progress',()=>{
  const {enamel,surfaceEffects}=aircraftFinish(true);
  const m=enamel('test',.3,.5,{map:new T.Texture(),profile:new T.Texture()},3,2,1);
  const soil=m.uniforms.coatSoil.value;
  const taxi=surface=>({time:0,grounded:true,speed:48,surface,fuel:100});
  const paved=taxi('runway'),grass=taxi('grass');
  function advance(f,dt,rain=0,spray=0){
    f.time+=dt;
    surfaceEffects({},f,{rain},dt,spray);
  }
  advance(paved,10);
  const runway=soil.x;
  advance(grass,10);
  const dusty=soil.x;
  assert.ok(dusty>runway&&runway>0&&dusty<1);
  surfaceEffects({},grass,{},10);
  assert.equal(soil.x,dusty,'frozen simulation');
  surfaceEffects({grime:false},grass,{},0);
  assert.equal(soil.x,0);
  advance({title:true,time:0},1);
  assert.equal(soil.length(),0);
  advance(grass,0);
  assert.equal(soil.x,dusty,'title and toggles preserve flight history');
  Object.assign(grass,{grounded:false,agl:3,speed:199,pos:{x:0,z:0},ground:()=>-29});
  advance(grass,3);
  assert.ok(soil.y>0);
  const sea=soil.y;
  grass.agl=190;grass.fuel=321;
  advance(grass,2,0,1);
  assert.ok(soil.y>sea&&soil.x===dusty,'spray collects even during tanker refuelling');
  advance(grass,20,1);
  assert.ok(soil.x<dusty*.1&&soil.y<sea*.2);
  Object.assign(grass,{grounded:true,speed:0,fuel:590});
  advance(grass,.1);
  assert.equal(soil.length(),0);
  advance(paved,0);
  assert.equal(soil.x,runway);
  paved.time=0;advance(paved,0);
  assert.equal(soil.length(),0);
  const split=taxi('runway');
  for(let i=0;i<600;i++)advance(split,1/60);
  assert.ok(Math.abs(soil.x-runway)<1e-9);
});
