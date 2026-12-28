import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Data3DTexture,FogExp2} from '../dist/three.module.js';
import {carrier,airport,onDeck} from '../dist/airfields.js';
import {onField} from '../dist/field.js';
import {createBaseDamage} from '../dist/base-damage.js';

function setup(){
  const scene=new Scene(),camera=new PerspectiveCamera(),volume=new Data3DTexture();
  scene.fog=new FogExp2(0x68899a,.000024);
  const draw=createBaseDamage(scene,volume);
  const hp={red:60,blue:60},m={networkFrame:{time:142},battle:{hp,maxHp:60}};
  const frame=()=>draw(m,{time:8},camera);
  return {scene,camera,volume,frame,hp,m};
}

test('battle fires only allocate near damaged bases, use match time and reset across flights',()=>{
  const {scene,camera,volume,frame,hp,m}=setup();
  camera.position.copy(airport);
  frame();
  hp.red=11;
  frame();
  assert.equal(scene.children.length,0);
  camera.position.copy(carrier);
  frame();
  const deck=scene.children[0];
  assert.ok(deck.visible);
  assert.equal(deck.material.uniforms.volume.value,volume);
  assert.equal(deck.material.uniforms.clock.value,142);
  assert.equal(deck.material.uniforms.fog.value,scene.fog.density);
  assert.equal(deck.position.distanceToSquared(carrier),0);
  const old=deck.geometry.instanceCount;
  hp.red=0;frame();
  assert.ok(deck.geometry.instanceCount>old);
  assert.equal(deck.geometry.instanceCount,deck.geometry.attributes.site.count);
  hp.red=60;frame();
  assert.equal(deck.visible,false);
  hp.red=58;frame();
  assert.ok(deck.visible&&deck.geometry.instanceCount<old);
  assert.equal(scene.children.length,1);
  delete m.battle;
  frame();frame();
  assert.equal(deck.visible,false);
});

test('pre-defeat fires stay on the deck edges and clear both landing strips',()=>{
  const {scene,camera,frame,hp}=setup();
  hp.red=hp.blue=1;
  camera.position.set((carrier.x+airport.x)/2,400,(carrier.z+airport.z)/2);
  frame();
  assert.equal(scene.children.length,2);
  for(const mesh of scene.children){
    const deck=mesh.position.distanceToSquared(carrier)===0;
    const sites=mesh.geometry.attributes.site;
    for(let i=0;i<mesh.geometry.instanceCount;i++){
      const x=mesh.position.x+sites.getX(i),z=mesh.position.z+sites.getY(i);
      if(deck){
        assert.ok(onDeck(x,z));
        assert.ok(Math.abs(x-carrier.x)-sites.getZ(i)>carrier.halfWidth);
      }else assert.ok(!onField(x,z));
    }
  }
});

test('all fire layers follow practice strikes, rewinds and the next battle in one batch',()=>{
  const {scene,camera,frame,m}=setup();
  camera.position.copy(airport);
  const battle=m.battle;
  delete m.battle;
  const marks=Array.from({length:7},(_,i)=>[400,-613+105*i,11]);
  m.practiceFires={blue:marks};
  frame();
  const [mesh]=scene.children;
  const {site,seed}=mesh.geometry.attributes;
  const stride=site.count/marks.length;
  assert.equal(mesh.geometry.instanceCount,site.count);
  assert.equal(seed.count,site.count);
  for(let i=0;i<site.count;i++){
    assert.deepEqual([site.getX(i),site.getY(i),site.getZ(i)],marks[Math.floor(i/stride)]);
    assert.equal(seed.getY(i),i%stride-1);
  }
  m.practiceFires={blue:marks.slice(2,4)};
  frame();
  assert.equal(mesh.geometry.instanceCount,2*stride);
  assert.equal(site.getY(stride-1),marks[2][1]);
  assert.equal(site.getY(2*stride-1),marks[3][1]);
  m.battle=battle;
  battle.hp.blue--;
  frame();
  assert.equal(scene.children.length,1);
  assert.equal(mesh.geometry.instanceCount,stride);
  for(let i=0;i<stride;i++)assert.equal(site.getX(i),342);
});
