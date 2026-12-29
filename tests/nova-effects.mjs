import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3,Data3DTexture} from '../dist/three.module.js';
import {weather} from '../dist/atmosphere.js';
import {separateParticles,restoreParticles} from '../dist/airborne.js';
import {pursuit} from '../dist/pursuit.js';

function range(ground=()=>-100){
  const scene=new Scene(),cam=new PerspectiveCamera(),sky=weather(0);
  cam.position.set(0,1400,9000);
  const volume=new Data3DTexture(),render=pursuit(scene,new Scene(),volume);
  const m={id:0,novaBlasts:[]};
  const draw=(time,crashTime=0)=>render({time,crashTime,ground},m,0,cam,sky);
  return {scene,cam,volume,m,draw,
    cloud:()=>scene.getObjectByName('NOVA • fire and ash'),
    wave:()=>scene.getObjectByName('NOVA • pressure front')};
}

function knots(mesh){
  const {instanceCount:n,attributes:{origin,shape,flow}}=mesh.geometry;
  return Array.from({length:n},(_,i)=>({
    x:origin.getX(i),y:origin.getY(i),z:origin.getZ(i),r:origin.getW(i),
    stretch:shape.getX(i),heat:shape.getY(i),ash:shape.getZ(i),alpha:shape.getW(i),
    roll:flow.getY(i),seed:flow.getZ(i),rise:flow.getW(i)
  }));
}
function bands(mesh){
  const {attributes:{crest,position},index,drawRange}=mesh.geometry;
  const n=index.getX(drawRange.count-2)+1;
  return Array.from({length:n},(_,i)=>({
    pos:new Vector3().fromBufferAttribute(position,i),
    u:crest.getX(i),kind:crest.getW(i)
  }));
}

test('NOVA allocates on demand, shares atmospheric depth, and leaves both views clean on reset',()=>{
  const {scene,volume,m,draw,cloud,wave}=range();
  draw(1);
  assert.ok(!cloud()&&!wave());
  m.novaBlasts=[{pos:new Vector3(),time:2,sea:true}];
  draw(3);
  assert.ok(cloud().visible&&wave().visible);
  const particles=separateParticles(scene);
  assert.ok(!cloud().visible&&!wave().visible);
  scene.updateMatrixWorld();restoreParticles(particles);
  for(const source of [cloud(),wave()]){
    const copy=particles.group.getObjectByName(source.name);
    assert.ok(copy.visible&&source.visible);
    assert.equal(copy.geometry,source.geometry);
    assert.equal(copy.material.uniforms.solidDepth,particles.solidDepth);
  }
  assert.equal(cloud().material.uniforms.volume.value,volume);
  m.novaBlasts.length=0;draw(3);
  assert.ok(!cloud().visible&&!wave().visible&&!separateParticles(scene));
});

test('NOVA crosses the coast at 1500 units/s and its pressure front expires at 10,000',()=>{
  const ground=(x,z)=>x>0?160+Math.sin(z*.04)*45:-70;
  const {m,draw,wave,cloud}=range(ground),pos=new Vector3(-500,0,130);
  m.novaBlasts.push({pos,time:8,sea:true});
  for(const t of [1,3,6]){
    draw(8+t);
    const sample=bands(wave()),rim=sample.filter(b=>b.kind<0);
    assert.ok(rim.length>0&&rim.every(b=>b.kind===-1500*t&&b.pos.equals(pos)));
    const front=sample.filter(b=>b.u===0&&(b.kind===0||b.kind===1));
    assert.ok(front.some(b=>b.kind===1)&&front.some(b=>b.kind===0));
    for(const {pos:{x,y,z}} of front){
      assert.ok(Math.abs(Math.hypot(x-pos.x,z-pos.z)-1500*t)<.002);
      assert.ok(y>Math.max(0,ground(x,z)));
    }
    assert.ok(knots(cloud()).some(k=>k.ash<0));
  }
  draw(14.7);
  assert.ok(bands(wave()).every(b=>b.kind===2)); // lingering cloud collar only
});

test('NOVA grows from a hot core to a wide rolling crown on a rising stem, even after a crash',()=>{
  const {m,draw,cloud,cam}=range(()=>124);
  m.novaBlasts.push({pos:new Vector3(51,124,-15),time:5,sea:false});
  draw(5.3);
  const early=knots(cloud());
  assert.ok(early.some(k=>k.heat>2)&&early.every(k=>k.y<900&&k.ash>=0));
  draw(5.5,7.5);
  const mature=knots(cloud());
  const crown=mature.filter(k=>k.y>2750),stem=mature.filter(k=>k.y>1200&&k.y<2100);
  assert.ok(crown.length>50&&stem.length>6);
  assert.ok(Math.max(...crown.map(k=>k.x+k.r))>1750);
  assert.ok(Math.max(...stem.map(k=>k.x+k.r))<900);
  assert.ok(crown.every(k=>k.heat<1));
  draw(12.99);
  assert.notEqual(knots(cloud()).find(k=>k.seed===crown[0].seed).roll,crown[0].roll);
  draw(13);
  assert.deepEqual(knots(cloud()),mature);
  cam.position.set(30,10400,100);
  draw(13);
  const bySeed=(a,b)=>a.seed-b.seed;
  assert.deepEqual(knots(cloud()).sort(bySeed),mature.slice().sort(bySeed));
  draw(43);
  assert.ok(cloud().visible&&knots(cloud()).every(k=>k.alpha<.1&&k.heat===0));
  draw(45);
  assert.ok(!cloud().visible);
  draw(4.9);
  assert.ok(!cloud().visible);
});

test('two independent NOVA events share the same batches and rewind exactly',()=>{
  const {scene,m,draw,cloud,wave}=range();
  m.novaBlasts.push({pos:new Vector3(4200,0,-2000),time:4,sea:true},
    {pos:new Vector3(-4200,0,-2000),time:9,sea:true});
  draw(8);
  assert.ok(knots(cloud()).every(k=>k.x>0));
  draw(10);
  const before=knots(cloud()),rings=bands(wave());
  assert.ok(before.some(k=>k.x<0)&&before.some(k=>k.x>0));
  assert.equal(scene.children.filter(o=>o.name.startsWith('NOVA')).length,2);
  draw(21);draw(53);draw(10);
  assert.deepEqual(knots(cloud()),before);
  assert.deepEqual(bands(wave()),rings);
});
