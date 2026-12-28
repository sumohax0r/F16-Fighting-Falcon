import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Raycaster} from '../dist/three.module.js';
import {createBoom} from '../dist/atlas-boom.js';

const find=(group,name)=>group.getObjectByName('Atlas · '+name);

test('Atlas reaches the receiver throughout deployment, lateral drift, and a replay seek',()=>{
  const {group,update}=createBoom();
  group.position.set(17050,8003,-16217);
  group.rotation.set(.084,-1.93,.17,'YXZ');
  const tip=find(group,'articulated receiver coupling');
  const arm=find(group,'boom sleeve and ruddervators');
  const tube=find(group,'sliding fuel tube');
  const pivot=new Vector3(0,-1.2,15.6);
  const dock=new Vector3(0,0,.68);
  for(const progress of [0,.19,.64,.84,1,.76,.26,0,1]){
    const nozzle=new Vector3(2.45*progress,-1.05-7.95*progress,29+3*progress);
    group.updateMatrixWorld();
    const expected=group.localToWorld(nozzle.clone());
    update({nozzle,boom:progress,connected:progress===1},10*progress);
    group.updateMatrixWorld();
    assert.ok(tip.localToWorld(dock.clone()).distanceTo(expected)<1e-8);
    assert.ok(arm.position.equals(pivot));
    assert.ok(tube.position.z>11.78);
    assert.ok(tube.position.z-11.94<11.78);
    assert.equal(tube.scale.z,1,'bands must translate rather than stretch');
  }
});

test('Atlas director lights are visible to the receiver and confirm contact independently',()=>{
  const {group,update}=createBoom();
  const other=createBoom();
  const lights=find(group,'director light rails'),otherLights=find(other.group,'director light rails');
  const {position,color}=lights.geometry.attributes;
  const approach={nozzle:new Vector3(0,-9,32),boom:1,connected:false};
  assert.equal(lights.visible,false);
  update(approach,0);other.update(approach,0);
  const initial=color.array.slice();
  update(approach,.3);
  assert.notDeepEqual(color.array,initial);
  update({...approach,connected:true},.31);
  group.updateMatrixWorld();
  const ray=new Raycaster(),eye=new Vector3(0,-8.61,28.8);
  for(let i=0;i<position.count;i+=4){
    assert.ok(color.getY(i)>color.getX(i));
    const center=new Vector3().fromBufferAttribute(position,i)
      .lerp(new Vector3().fromBufferAttribute(position,i+3),.5);
    ray.set(eye,center.sub(eye).normalize());
    assert.equal(ray.intersectObject(group)[0]?.object===lights,true,'blocked guidance light '+i/4);
  }
  assert.deepEqual(otherLights.geometry.attributes.color.array,initial);
  update(approach,0);
  assert.deepEqual(color.array,initial,'rewinding restores the correct light pattern');
});

test('Atlas rigid hardware shares buffers and the entire moving boom fits five batches',()=>{
  const a=createBoom(),b=createBoom();
  let draws=0,triangles=0;
  a.group.traverse(mesh=>{
    if(!mesh.isMesh)return;
    draws++;
    const g=mesh.geometry;
    triangles+=g.index.count/3;
    for(const key of ['position','normal','color'])assert.ok(g.attributes[key].array.every(Number.isFinite));
    if(!mesh.material.isMeshBasicMaterial)assert.equal(g===b.group.getObjectByName(mesh.name).geometry,true);
  });
  assert.ok(draws<=5);
  assert.ok(triangles<8500);
});
