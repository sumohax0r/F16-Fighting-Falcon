import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';
import {parking} from '../dist/parking.js';
import {createTrafficLayer} from '../dist/wingmen.js';

const actor=(id,x,z,team='blue')=>({id,name:id,team,pos:[x,0,z],rot:[0,0,0,1],gear:0,burner:0,alive:true});

test('interceptor close detail and authoritative breakup stay separate from pilots',t=>{
  const previous=globalThis.document,gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,16/9,1.2,72000);
  const jet=createJet(true);
  parking(scene,jet);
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
