import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Quaternion,Scene,Vector3} from '../dist/three.module.js';
import {createCrash} from '../dist/crash.js';
import {coreFuel} from '../dist/payload.js';

function checkFrame(scene,focus){
  assert.ok(focus.toArray().every(Number.isFinite),'camera focus');
  scene.updateMatrixWorld(true);
  scene.traverse(mesh=>{
    assert.ok(mesh.matrixWorld.elements.every(Number.isFinite),mesh.name);
    const g=mesh.geometry;
    if(!mesh.isInstancedMesh&&!g?.isInstancedBufferGeometry)return;
    const n=mesh.isInstancedMesh?mesh.count:g.instanceCount;
    assert.ok(Number.isInteger(n)&&n>=0,mesh.name);
    const buffers=mesh.isInstancedMesh?[mesh.instanceMatrix,mesh.instanceColor].filter(Boolean):
      Object.values(g.attributes).filter(a=>a.isInstancedBufferAttribute);
    for(const attr of buffers){
      assert.ok(n<=attr.count,mesh.name+' exceeds capacity');
      assert.ok(attr.array.subarray(0,n*attr.itemSize).every(Number.isFinite),mesh.name);
    }
  });
}

function impact(surface,speed,fuel=coreFuel){
  const scene=new Scene(),crash=createCrash(scene);
  const jet={group:new Group(),update(){}},lamp=new Group();
  lamp.name='afterburner';
  jet.group.add(lamp);
  scene.add(jet.group);
  const ground=()=>surface==='water'?-20:110;
  const height=surface==='air'?1200:Math.max(0,ground())+1.8;
  const flight={surface,speed,fuel,time:12,climb:-5,bank:0,gear:1,ground,
    pos:new Vector3(3200,height,-4900),forward:new Vector3(0,0,-1),rot:new Quaternion()};
  jet.group.position.copy(flight.pos);
  const get=name=>scene.getObjectByName(name);
  const fx=get('impact'),vapor=get('spray and smoke'),fire=get('burning fuel');
  const glare=get('firelight'),streaks=get('splash and embers');
  function frame(time){
    const focus=time===0?crash.begin(flight,jet):crash.update(time,1/60,flight,jet);
    checkFrame(scene,focus);
    assert.ok(fx.visible);
    if(surface==='air'){
      for(const name of ['impact mark','contact shadow','skid marks'])assert.ok(!get(name).visible,name);
    }
    if(surface==='water'||surface==='runway'){
      assert.ok(!fire.visible&&!glare.visible,'no ignition on splash or gentle scrape');
    }
  }
  function reset(){
    crash.reset();
    assert.ok(!fx.visible&&jet.group.visible&&lamp.visible);
    assert.ok(jet.group.position.equals(flight.pos));
    assert.ok(jet.group.quaternion.equals(flight.rot));
    assert.deepEqual(crash.update(1,1/60,flight,jet),flight.pos);
    assert.ok(!fx.visible);
  }
  return {frame,reset,vapor,fire,glare,streaks,get};
}

function hasPuff(mesh,kind){
  const {attributes,instanceCount}=mesh.geometry;
  for(let i=0;i<instanceCount;i++){
    if(attributes.state.getX(i)===kind&&attributes.anchor.getW(i)>0)return true;
  }
  return false;
}

for(const surface of ['air','grass'])test(surface+' blast flashes immediately and leaves smoke after ignition',()=>{
  const {frame,reset,vapor,fire,glare,streaks,get}=impact(surface,215);
  frame(0);
  assert.ok(glare.visible&&glare.geometry.instanceCount>0);
  assert.ok(glare.geometry.attributes.anchor.getW(0)>0);
  assert.ok(!hasPuff(vapor,0),'the flash precedes the fuel smoke');
  if(surface==='grass')assert.ok(get('impact mark').visible);
  frame(.35);
  assert.ok(vapor.visible&&hasPuff(vapor,0),'fuel smoke');
  assert.ok(fire.visible&&hasPuff(fire,3),'flames');
  assert.ok(streaks.visible&&streaks.geometry.instanceCount>0,'sparks');
  const {anchor,state}=streaks.geometry.attributes;
  assert.ok(anchor.getW(0)>0&&state.getY(0)>state.getW(0),'warm spark color');
  frame(1.2);
  frame(3);
  assert.ok(vapor.visible&&hasPuff(vapor,0),'lingering smoke');
  frame(10);
  assert.ok(!glare.visible&&!fire.visible&&!streaks.visible);
  if(surface==='air'){
    assert.ok(!vapor.visible);
    frame(.35);
    assert.ok(vapor.visible&&fire.visible&&streaks.visible,'replay seek restores the burst');
  }
  reset();
});

test('a high-speed ground strike flashes even with empty tanks but needs fuel to keep burning',()=>{
  for(const fuel of [0,coreFuel]){
    const {frame,reset,glare,fire}=impact('grass',215,fuel);
    frame(0);
    assert.ok(glare.visible);
    frame(2);
    assert.equal(fire.visible,fuel>0);
    reset();
  }
});

for(const surface of ['water','runway'])test(surface+' impact produces spray or brake smoke without fire',()=>{
  const water=surface==='water';
  const {frame,reset,vapor,streaks,get}=impact(surface,water?215:62);
  frame(0);
  frame(.35);
  assert.ok(vapor.visible&&hasPuff(vapor,water?2:1));
  assert.ok(streaks.visible&&streaks.geometry.instanceCount>0);
  assert.ok(get(water?'impact mark':'skid marks').visible);
  frame(1.2);
  frame(3);
  reset();
});
