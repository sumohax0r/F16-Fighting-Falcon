import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Group,Vector3,Quaternion,Raycaster} from '../dist/three.module.js';
import {createAtlas} from '../dist/atlas-airframe.js';
import {createBoom} from '../dist/atlas-boom.js';
import {atlasTraffic} from '../dist/atlas-traffic.js';

function batches(group){
  const meshes=[];
  group.traverseVisible(o=>{if(o.isMesh)meshes.push(o)});
  return meshes;
}

test('Atlas uses shared close-range geometry only on the final join',()=>{
  const scene=new Group(),update=atlasTraffic(scene);
  const t={pos:new Vector3(0,7600,0),rot:new Quaternion(),boom:1,nozzle:new Vector3(0,-9,32)};
  const camera={position:new Vector3()};
  const draw=(d,tankers=[t])=>{
    camera.position.copy(t.pos);camera.position.z+=d;
    update({tankers},{},camera,0,false);
    return batches(scene);
  };
  assert.equal(draw(24000).length,0);
  assert.equal(draw(2100).length,1);
  const approach=draw(260);
  assert.equal(approach.length,7);
  const close=draw(150);
  assert.equal(close.length,7);
  const triangles=parts=>parts.reduce((sum,mesh)=>sum+mesh.geometry.index.count/3,0);
  assert.ok(triangles(close)>3*triangles(approach));
  assert.ok(triangles(close)<140000);
  // The only change at an extremity is the thickness of the new
  // underside cowling latches. The tip and tail stay in place.
  const hull=new Box3().setFromObject(close[0],true);
  const original=new Box3().setFromObject(approach[0],true);
  for(const end of ['min','max'])assert.ok(hull[end].distanceTo(original[end])<.04);
  for(const {geometry:g} of close){
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  }
  assert.equal(draw(200)[0],close[0]);
  assert.equal(draw(230)[0],approach[0]);
  assert.equal(draw(200)[0],approach[0]);
  assert.equal(draw(100)[0],close[0]);
  const other=draw(100,[t,t]).slice(close.length);
  for(const [i,mesh] of close.entries()){
    if(mesh.name.endsWith('director light rails'))assert.notEqual(other[i].geometry,mesh.geometry);
    else assert.equal(other[i].geometry,mesh.geometry);
  }
  assert.equal(draw(100,[]).length,0);
});

test('Close boom hardware clears the director lights and tracks the receiver during articulation',()=>{
  const atlas=createAtlas(true,true),boom=createBoom(true);
  atlas.add(boom.group);
  const tip=atlas.getObjectByName('Atlas · articulated receiver coupling');
  for(const boomFraction of [0,.41,.82,1,.3,1]){
    const nozzle=new Vector3(.6*(1-boomFraction),-1.05-7.95*boomFraction,29+3*boomFraction);
    boom.update({nozzle,boom:boomFraction,connected:boomFraction===1});
    atlas.updateMatrixWorld();
    assert.ok(tip.localToWorld(new Vector3(0,0,.68)).distanceTo(nozzle)<1e-8);
  }
  const lights=atlas.getObjectByName('Atlas · director light rails');
  const {position,color}=lights.geometry.attributes;
  const eye=new Vector3(0,-8.61,28.8);
  for(let i=0;i<position.count;i+=4){
    const center=new Vector3().fromBufferAttribute(position,i)
      .lerp(new Vector3().fromBufferAttribute(position,i+3),.5);
    const ray=new Raycaster(eye,center.sub(eye).normalize());
    assert.ok(color.getY(i)>color.getX(i));
    assert.ok(ray.intersectObject(atlas)[0]?.object===lights,'obscured lamp '+i/4);
  }
});
