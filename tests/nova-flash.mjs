import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {novaFlash} from '../dist/nova-flash.js';

function eye(){
  const camera=new PerspectiveCamera(),frames=[];
  const draw=novaFlash({render(scene,lens){
    const screen=scene.children[0],material=screen.material;
    frames.push({screen,lens,opacity:material.opacity,color:material.color.clone()});
  }});
  camera.position.z=9800;
  const events=[{pos:new Vector3(),time:2}];
  return {camera,events,frames,sample(time){
    const before=frames.length;
    draw(events,time,camera);
    if(frames.length>before)return frames.at(-1);
  }};
}

test('one full-screen white exposure fades to a warm veil, then costs no draws',()=>{
  const {camera,events,frames,sample}=eye();
  sample(1);sample(5);
  assert.equal(frames.length,0);
  const peak=sample(2),tail=sample(2.53);
  assert.ok(peak.opacity>.9&&peak.opacity<=1);
  assert.equal(peak.color.getHex(),0xffffff);
  assert.ok(tail.opacity<.1&&tail.opacity>.02&&tail.color.r>tail.color.g&&tail.color.g>tail.color.b);
  assert.equal(tail.screen,peak.screen);
  assert.equal(peak.screen.material.depthWrite,false);
  assert.equal(peak.screen.material.depthTest,false);
  assert.equal(peak.screen.material.toneMapped,false);
  peak.screen.updateMatrixWorld();
  peak.lens.updateMatrixWorld();
  const corners=peak.screen.geometry.attributes.position;
  for(let i=0;i<corners.count;i++){
    const point=new Vector3().fromBufferAttribute(corners,i).applyMatrix4(peak.screen.matrixWorld).project(peak.lens);
    assert.ok(Math.abs(point.x)===1&&Math.abs(point.y)===1&&Math.abs(point.z)<1);
  }
  assert.equal(sample(3.41),undefined);
  camera.position.z=25000;
  assert.ok(sample(2).opacity<peak.opacity);
  camera.position.z=40000;
  assert.equal(sample(2),undefined);
  events.length=0;camera.position.z=0;
  assert.equal(sample(2),undefined);
});

test('two adjacent impacts share one exposure even on a replay seek',()=>{
  const {events,sample}=eye();
  const original=sample(2.85).opacity;
  events.push({time:2.85,pos:new Vector3()});
  assert.equal(sample(2.85).opacity,original);
  assert.equal(sample(3.5),undefined);
  events.push({time:5,pos:new Vector3()});
  assert.ok(sample(5).opacity>.9);
  assert.equal(sample(2.85).opacity,original);
});

test('reduced motion ramps in below 18 percent and follows preference changes',t=>{
  const preference={matches:true};
  const old=globalThis.matchMedia;
  globalThis.matchMedia=()=>preference;
  t.after(()=>{if(old)globalThis.matchMedia=old;else delete globalThis.matchMedia});
  const {sample}=eye();
  assert.equal(sample(2),undefined);
  assert.ok(sample(2.04).opacity<sample(2.1).opacity);
  for(let i=0;i<90;i++)assert.ok((sample(2+i/60)?.opacity||0)<.18);
  preference.matches=false;
  assert.ok(sample(2.06).opacity>.9);
});
