import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3,Quaternion} from '../dist/three.module.js';
import {weather} from '../dist/atmosphere.js';
import {pursuit,inboundLayer} from '../dist/pursuit.js';
import {airport,carrier,gearY} from '../dist/airfields.js';

const p=(...a)=>new Vector3(...a);
function scene(){
  const far=new Scene(),near=new Scene(),cam=new PerspectiveCamera();
  const apply=pursuit(far,near),sky=weather(0);
  const m={id:0,sandbox:true,rockets:[],manualShots:[],impacts:[]};
  const draw=time=>apply({time,ground:()=>-90},m,1/60,cam,sky);
  const models=()=>[...far.children,...near.children].filter(o=>o.name==='Training rocket'&&o.visible);
  cam.position.set(0,500,0);
  return {far,near,m,draw,models,cam};
}
const missile=(serial,age)=>({serial,age,time:2,hostile:true,start:p(0,500,-1500),
  pos:p(0,500,-1500+600*age),rot:new Quaternion(0,1,0,0)});

test('Kestrel fittings follow apparent size and stay off the main camera on a distant lock',()=>{
  const {m,draw,far,cam}=scene();
  const foe=m.foe={pos:p(0,500,-25),gear:0,fuel:200,speed:200};
  draw(0);
  const jet=far.getObjectByName('Kestrel range drone');
  const kit=jet.getObjectByName('Kestrel service panels and fittings');
  const full=kit.geometry.drawRange.count;
  assert.ok(kit.visible&&kit.layers.test(cam.layers));
  assert.ok(full>2*jet.geometry.index.count);
  foe.pos.z=-130;draw(.04);
  const medium=kit.geometry.drawRange.count;
  assert.ok(medium>0&&medium<full);
  foe.pos.z=-600;draw(.08);
  assert.ok(!kit.visible);
  m.sensor=foe.pos.clone();draw(.12);
  assert.ok(kit.visible&&!kit.layers.test(cam.layers)&&kit.layers.isEnabled(1));
  assert.equal(kit.geometry.drawRange.count,medium);
  m.sensor=null;cam.zoom=10;draw(.16);
  assert.ok(kit.visible&&kit.layers.test(cam.layers));
  assert.equal(kit.geometry.drawRange.count,full);
});

test('simultaneous AIM-9 rounds change detail independently with unchanged extents',()=>{
  const {m,draw,models}=scene();
  m.rockets=[20,75,400].map((d,i)=>({...missile(i,.3),hostile:false,pos:p(0,500,-d)}));
  draw(2.3);
  const rounds=models().sort((a,b)=>b.position.z-a.position.z);
  const [close,mid,far]=rounds.map(o=>o.geometry);
  assert.ok(close.index.count>mid.index.count*3&&far.index.count<mid.index.count/5);
  for(const g of [close,mid,far]){
    g.computeBoundingBox();
    for(const end of ['min','max'])assert.ok(g.boundingBox[end].distanceTo(close.boundingBox[end])<1e-5);
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  }
  m.rockets[0].pos.z=-400;m.rockets[2].pos.z=-20;
  draw(2.32);
  assert.equal(rounds[0].geometry,far);
  assert.equal(rounds[1].geometry,mid);
  assert.equal(rounds[2].geometry,close);
});

test('a servicing opponent rests on all three tyres with cold engines, then retracts the gear',()=>{
  const {m,draw,far,cam}=scene();
  m.rotation=new Quaternion();
  const foe=m.foe={pos:p(0,500,-600),gear:0,fuel:200,speed:200};
  const jet=far.getObjectByName('Kestrel range drone');
  const glare=far.getObjectByName('Motor glare and incandescent debris');
  const smoke=far.getObjectByName('Range smoke');
  draw(0);foe.pos.z-=5;draw(.04);
  assert.ok(smoke.visible&&glare.visible);
  assert.equal(jet.children.length,0);
  const lit=jet.geometry.drawRange.count;
  foe.servicePhase='approach';foe.gear=.5;draw(.1);
  const gear=jet.getObjectByName('Kestrel landing gear');
  assert.ok(gear.visible&&gear.position.y>0);
  foe.servicePhase='refuel';foe.gear=1;foe.speed=0;
  let t=.15;
  for(const field of [airport,carrier])for(const range of [30,2600]){
    foe.pos.set(field.x,field.y+gearY,field.z);
    cam.position.copy(foe.pos);cam.position.x+=range;
    draw(t+=.04);jet.updateMatrixWorld(true);
    assert.ok(gear.visible&&!glare.visible&&!smoke.visible);
    assert.ok(jet.geometry.drawRange.count<lit);
    const positions=gear.geometry.attributes.position,lowest=[Infinity,Infinity,Infinity];
    for(let i=0;i<positions.count;i++){
      const v=p().fromBufferAttribute(positions,i),slot=v.z<0?0:v.x<0?1:2;
      lowest[slot]=Math.min(lowest[slot],v.applyMatrix4(gear.matrixWorld).y);
    }
    for(const y of lowest)assert.ok(Math.abs(y-field.y)<1e-5);
  }
  foe.servicePhase='launch';foe.speed=65;draw(t+=.04);
  assert.ok(gear.visible&&glare.visible&&!smoke.visible);
  assert.equal(jet.geometry.drawRange.count,lit);
  foe.servicePhase='rejoin';foe.gear=0;foe.speed=250;
  draw(t+=.04);foe.pos.z-=10;draw(t+=.04);
  assert.ok(!gear.visible&&smoke.visible);
  const visible=[];jet.traverseVisible(o=>visible.push(o));
  assert.deepEqual(visible,[jet]);
});

test('solo incoming missile has an ignition flash, a continuous motor trail and a close pass',()=>{
  const {far,near,m,draw,models}=scene();
  const smoke=far.getObjectByName('Range smoke');
  const glare=far.getObjectByName('Motor glare and incandescent debris');
  const puff=far.getObjectByName('Combustion and spray');
  const frame=t=>{
    // A new pose object on each frame must not leave a pool of stale trails.
    m.incoming=missile(4,t);
    draw(2+t);
    assert.equal(models().length,1);
    const [model]=models();
    assert.deepEqual(model.position,m.incoming.pos);
    assert.ok(model.quaternion.equals(m.incoming.rot));
    assert.deepEqual(m.rockets,[]);
    return model;
  };
  const model=frame(0);
  assert.ok(glare.visible&&puff.visible);
  const {origin}=glare.geometry.attributes;
  assert.deepEqual(p().fromBufferAttribute(origin,glare.geometry.instanceCount-1),m.incoming.start);
  for(let i=1;i<=148;i++)assert.equal(frame(i/60),model);
  assert.equal(model.parent,far);
  assert.ok(smoke.visible&&glare.visible&&!puff.visible);
  assert.ok(smoke.geometry.drawRange.count>100);
  const tip=p().fromBufferAttribute(origin,0);
  assert.ok(tip.distanceTo(p(0,0,1.64).applyQuaternion(model.quaternion).add(model.position))<1e-4);
  frame(2.49);
  assert.equal(model.parent,near);
  assert.ok(near.getObjectByName('Motor glare and incandescent debris').visible);
  m.incoming=null;draw(4.5);
  assert.ok(!models().length&&smoke.visible);
  draw(6.7);assert.ok(!smoke.visible);
  frame(.1);
  assert.ok(!smoke.visible&&puff.visible,'a rewind clears the previous flight path');
});

test('a solo threat can cross a player round without duplicating network or legacy threats',()=>{
  const {m,draw,models}=scene();
  const outgoing={...missile(1,.3),hostile:false,pos:p(10,500,-125)};
  m.rockets.push(outgoing);
  m.incoming=missile(1,.52);draw(2.52);
  assert.equal(models().length,2);
  assert.deepEqual(m.rockets,[outgoing]);
  m.networkFrame={};m.incoming=outgoing;draw(2.6);
  assert.equal(models().length,1);
  m.networkFrame=null;m.incoming={time:2,pos:p(10,500,80)};draw(2.7);
  assert.equal(models().length,1);
});

test('the high-altitude camera keeps its depth precision and still sees a burst on the cockpit layer',()=>{
  const {far,near,m,draw,models,cam}=scene();
  cam.near=75;
  const cockpit=new PerspectiveCamera().copy(cam);
  cockpit.layers.set(inboundLayer);
  m.incoming=missile(4,1);
  assert.equal(draw(3),false);
  m.incoming=missile(4,2.4);
  assert.equal(draw(4.4),true);
  assert.ok(models()[0].layers.test(cockpit.layers));
  m.incoming=null;
  m.impacts=[{hostile:true,kind:'air',pos:p(0,500,-22),time:4.5,scale:.19}];
  assert.equal(draw(4.52),true);
  assert.equal(cam.near,75);
  for(const name of ['Motor glare and incandescent debris','Combustion and spray']){
    const mesh=near.getObjectByName(name);
    assert.ok(mesh.visible&&mesh.layers.test(cockpit.layers)&&mesh.layers.test(cam.layers));
    assert.ok(!far.getObjectByName(name).visible);
  }
  cam.position.z=180;
  assert.equal(draw(5),false);
  assert.equal(cockpit.copy(cam).layers.mask,cam.layers.mask);
  assert.ok(far.getObjectByName('Combustion and spray').visible);
});

test('a hostile airburst, ground strike or splash never sheds aircraft wreckage',()=>{
  const {far,m,draw}=scene();
  for(const [i,kind] of ['air','ground','water'].entries()){
    const time=10*i;
    m.impacts=[{hostile:true,kind,pos:p(15,kind==='air'?400:0,-100),time,scale:kind==='air'?.19:.49}];
    draw(time+.19);
    assert.ok(far.getObjectByName('Combustion and spray').visible);
    assert.equal(far.getObjectByName('Motor glare and incandescent debris').visible,kind!=='water');
    assert.equal(far.getObjectByName('Impact • water column').visible,kind==='water');
    assert.equal(far.getObjectByName('Tumbling target panels').visible,false);
  }
});
