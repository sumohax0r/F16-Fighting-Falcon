import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Scene,Vector3} from '../dist/three.module.js';
import {damageModel} from '../dist/damage.js';
import {Flight} from '../dist/flight.js';
import {strikeAirframe} from '../dist/contact.js';
import {recorder} from '../dist/recorder.js';
import {sortie} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';

function aircraft(){
  const scene=new Scene(),group=new Group();
  const parts=[-2,2,5,-4,0,3,-3].map((x,i)=>{
    const part=new Group();
    part.name='Part '+i;part.position.x=x;group.add(part);
    return part;
  });
  scene.add(group);
  const update=damageModel(scene,{group,parts});
  const flight={damage:0,losses:0,skinSeed:827,surface:'air',speed:210,ground:()=>0,
    forward:new Vector3(0,0,-1),up:new Vector3(0,1,0),right:new Vector3(1,0,0)};
  for(const axis of [flight.forward,flight.up,flight.right])Object.freeze(axis);
  function frame(time,changes={},{seek=false,abandoned=false}={}){
    const pos=Object.freeze(new Vector3(120,900,-time*flight.speed));
    group.position.copy(pos);
    update(Object.freeze({...flight,time,pos,...changes}),1/60,seek,abandoned);
  }
  function effects(){
    // The seven part groups have no geometry. Only effects can draw.
    let visible=false;
    scene.traverseVisible(o=>{if(o.geometry)visible=true});
    return visible;
  }
  const released=()=>scene.children.filter(o=>o.name.startsWith('Part ')).map(o=>o.name);
  const missing=()=>parts.filter(o=>!o.visible).map(o=>o.name);
  frame(0);
  return {scene,frame,effects,released,missing};
}

test('recordings without strike data distinguish scrapes and light damage from a major hit',()=>{
  const {frame,effects,released,missing}=aircraft();
  frame(.016,{damage:.08});
  assert.equal(effects(),false);
  frame(.032,{damage:.22,scrape:.8,scrapeSide:-1});
  assert.equal(effects(),false);
  assert.deepEqual(missing(),[]);
  assert.deepEqual(released(),[]);
  frame(.048,{damage:.6});
  assert.equal(effects(),true);
  assert.deepEqual(missing(),[]);
  assert.deepEqual(released(),[]);
});

test('accumulated wing scrapes do not ignite when the aircraft takes off',()=>{
  const {frame,effects}=aircraft();
  const worn={damage:.48,strike:0,scrapeSide:-1,leftWear:.24,rightWear:.24};
  frame(.016,{...worn,scrape:.8,grounded:true,surface:'runway'});
  frame(.3,{...worn,scrape:0});
  frame(.6,{...worn,scrape:0});
  assert.equal(effects(),false);
});

test('even a light gun hit flashes on the struck wing without detaching parts',()=>{
  for(const side of [-1,1]){
    const {scene,frame,released,missing}=aircraft();
    frame(.016,{damage:.06,strike:.06,strikeRoll:side*.64});
    const flash=scene.getObjectByName('Airframe impact flash');
    assert.ok(flash.visible&&flash.geometry.instanceCount>0);
    const x=flash.position.x+flash.geometry.attributes.anchor.getX(0);
    assert.equal(Math.sign(x-120),side);
    assert.deepEqual(missing(),[]);
    assert.deepEqual(released(),[]);
  }
});

test('a replay holds the impact until the strike frame even with no skin slots left',()=>{
  const f=new Flight({pos:[120,900,0],speed:210,skinSeed:827},()=>0);
  const m=sortie(0),w=weather(0),tape=recorder(),{frame,scene,effects}=aircraft();
  f.panels=6;f.skinMask=63;
  tape.record(f,m,w,0);
  f.time=.012;strikeAirframe(f,-1,.52,true);
  tape.record(f,m,w,0);
  function play(t){
    const {damage,strike,strikeRoll}=tape.sample(t).jet;
    frame(t,{damage,strike,strikeRoll});
  }
  play(.011);
  assert.equal(effects(),false);
  play(.012);
  const flash=scene.getObjectByName('Airframe impact flash');
  assert.ok(flash.visible&&flash.position.x+flash.geometry.attributes.anchor.getX(0)<120);
});

test('a major hit keeps burning in flight and the trail clears after touchdown',()=>{
  const {scene,frame,effects}=aircraft(),hit={damage:.6,strike:.6,strikeRoll:1};
  for(let i=1;i<=150;i++)frame(i/60,hit);
  const plume=scene.getObjectByName('Damage plume');
  assert.ok(plume.visible&&plume.geometry.instanceCount>0);
  const {origin,motion}=plume.geometry.attributes,last=plume.geometry.instanceCount-1;
  assert.ok(origin.getW(last)<.02&&motion.getW(last)>0,'a fresh, hot puff is still being emitted');
  assert.equal(scene.getObjectByName('Airframe impact flash').visible,false);
  for(let i=151;i<=270;i++)frame(i/60,{...hit,grounded:true,surface:'runway'});
  assert.equal(effects(),false);
});

test('airframe losses detach once and replay restores missing parts without launching debris',()=>{
  const {frame,effects,released,missing}=aircraft();
  const hit={damage:.6,losses:4},lost=['Part 0','Part 1','Part 2','Part 3'];
  frame(.016,hit);frame(.032,hit);
  assert.deepEqual(missing(),lost);
  assert.deepEqual(released(),lost);
  assert.equal(effects(),true);
  frame(0);
  assert.deepEqual(missing(),[]);
  assert.deepEqual(released(),[]);
  assert.equal(effects(),false);
  frame(.016,hit);
  assert.deepEqual(released(),lost);
  frame(2,hit,{seek:true});
  assert.deepEqual(missing(),lost);
  assert.deepEqual(released(),[]);
  assert.equal(effects(),false);
});

test('ejection keeps the jet intact until breakup and leaves the explosion to the crash renderer',()=>{
  const {frame,effects,released,missing}=aircraft();
  const all=Array.from({length:7},(_,i)=>'Part '+i);
  frame(1,{crashed:true,crashTime:.1},{abandoned:true});
  assert.deepEqual(missing(),[]);
  assert.deepEqual(released(),[]);
  assert.equal(effects(),false);
  frame(1,{crashed:true,crashTime:1});
  assert.deepEqual(missing(),all);
  assert.deepEqual(released(),all);
  assert.equal(effects(),false);
  frame(1,{crashed:true,crashTime:8});
  assert.deepEqual(released(),[]);
});
