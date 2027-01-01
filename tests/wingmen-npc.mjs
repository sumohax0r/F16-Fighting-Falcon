import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';
import {parking} from '../dist/parking.js';
import {createTrafficLayer} from '../dist/wingmen.js';
import {wingmate} from '../dist/formation-jet.js';
import {missionDetail} from '../dist/mission-detail.js';

const actor=(id,x,z,team='blue')=>({id,name:id,team,pos:[x,0,z],rot:[0,0,0,1],gear:0,burner:0,alive:true});

function fixture(t){
  const previous=globalThis.document,gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,16/9,1.2,72000);
  const jet=createJet(true);
  const ramp=parking(scene,jet);
  t.after(()=>ramp.dispose());
  return {scene,camera,jet};
}

test('interceptor close detail and authoritative breakup stay separate from pilots',t=>{
  const {scene,camera,jet}=fixture(t);
  const update=createTrafficLayer(scene,jet),pilot=actor('ally',10,-80);
  const npc={...actor('npc',0,-85,'red'),npc:true,speed:200};
  const networkFrame={actors:[pilot,npc],events:[],time:5};
  const show=()=>update({time:1,pos:new T.Vector3()},{playerId:'self',networkFrame},.016,camera);
  const batch=name=>scene.getObjectByName(name),faces=name=>batch(name).geometry.index.count/3;
  for(const gear of [0,1]){
    npc.gear=pilot.gear=gear;
    show();
    const suffix=gear?' · gear down':'',human='Remote aircraft'+suffix,ai='Interceptor'+suffix;
    assert.equal(batch(human).count,1);
    assert.equal(batch(ai).count,1);
    t.diagnostic(human+' '+faces(human)+' vs '+faces(ai));
    assert.ok(faces(ai)>=3*faces(human));
  }
  npc.alive=pilot.alive=false;
  networkFrame.events=networkFrame.actors.map(({id,pos},i)=>({id:i,time:4.7,type:'kill',to:id,pos}));
  show();
  const parts=scene.children.filter(o=>o.name.startsWith('Interceptor debris'));
  assert.equal(parts.length,4);
  assert.equal(parts.reduce((n,o)=>n+faces(o.name),0),faces('Distant aircraft'));
  const pose=new T.Matrix4();
  for(const mesh of parts){
    assert.equal(mesh.count,1);
    mesh.getMatrixAt(0,pose);
    assert.ok(pose.elements.every(Number.isFinite));
  }
  npc.alive=true;
  show();
  assert.ok(parts.every(o=>!o.visible&&o.count===0));
  npc.alive=false;
  networkFrame.time=7;
  show();
  assert.ok(parts.every(o=>!o.visible&&o.count===0));
});

test('only the closest visible formation member gets the shared cockpit and paint',t=>{
  const {scene,camera,jet}=fixture(t),update=createTrafficLayer(scene,jet);
  const actors=Array.from({length:7},(_,i)=>({...actor(i,0,-95+i*10),npc:true}));
  actors.push({...actor(7,0,20),npc:true});
  const show=()=>update({time:1,pos:new T.Vector3()},{playerId:'self',networkFrame:{actors}},.016,camera);
  const batch=name=>scene.getObjectByName(name);
  show();
  const kite=wingmate(jet),skin=kite.getObjectByName('skin'),paint=skin.material;
  assert.equal(kite.children.length,4);
  assert.ok(paint.map&&kite.getObjectByName('canopy coating').material.transparent);
  const count=()=>kite.children.reduce((n,o)=>n+o.geometry.index.count/3,0);
  const pose=new T.Matrix4();
  for(const gear of [0,1]){
    for(const a of actors)a.gear=gear;
    actors.reverse();
    show();
    const suffix=gear?' · gear down':'';
    assert.equal(batch('Formation'+suffix).count,3);
    assert.equal(batch('Remote aircraft'+suffix).count,3);
    kite.userData.animate(0,{gear});
    missionDetail(kite,0);
    const full=count();
    assert.ok(full>3*batch('Formation'+suffix).geometry.index.count/3);
    for(const part of kite.children){
      const mesh=batch('Interceptor'+suffix+(part.name==='hardware'?'':' · '+part.name));
      assert.equal(mesh.geometry,part.geometry);
      assert.equal(mesh.count,1);
      assert.equal(mesh.instanceMatrix.count,1);
      assert.equal(mesh.instanceColor.count,1);
      mesh.getMatrixAt(0,pose);
      assert.equal(pose.elements[14],-35);
      for(const attr of Object.values(mesh.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
    }
    missionDetail(kite,3);
    assert.ok(count()<full/20);
    assert.notEqual(skin.material,paint);
    assert.equal(batch('Interceptor'+suffix+' · skin').material,paint);
    missionDetail(kite,0);
    assert.equal(count(),full);
    assert.equal(skin.material,paint);
  }
  actors.splice(0,actors.length,actor('wingman',0,-30));
  show();
  assert.equal(batch('Interceptor').count,1);
  actors[0].pos[2]=-1000;
  show();
  assert.equal(batch('Distant aircraft').count,1);
  assert.ok(scene.children.filter(o=>/^Interceptor|^Formation/.test(o.name)).every(o=>!o.visible));
});
