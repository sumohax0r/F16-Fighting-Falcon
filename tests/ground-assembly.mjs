import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {assembly,block,glass,rubber,alloy,warm} from '../dist/ground-kit.js';
import {fieldParts} from '../dist/field-parts.js';

test('ground assembly keeps the bake order when interleaving lamps and reusing a rotation',()=>{
  const kit=assembly('sample'),rotation=new T.Quaternion();
  kit.part(block,glass,0,0,0,2,2,2,rotation);
  kit.box(warm,0,2,0,1,1,1,0,0,0,true);
  rotation.setFromAxisAngle(new T.Vector3(0,1,0),Math.PI/2);
  kit.part(block,rubber,2,0,0,2,2,2,rotation);
  kit.bar(alloy,[3,0,0],[3,2,0],.1);
  const [body,lamp]=kit.finish().children;
  const {position,normal,finishCode}=body.geometry.attributes;
  const count=block.attributes.position.count;
  assert.equal(position.count,3*count);
  assert.equal(lamp.geometry.attributes.position.count,count);
  assert.deepEqual([0,1,2].map(i=>finishCode.getX(i*count)),[3,1,2]);
  assert.equal(normal.getX(0),1);
  assert.equal(normal.getZ(count),-1);
  assert.equal(body.geometry.index.getX(block.index.count),count+block.index.getX(0));
});

test('airfield probes follow a panel through shear and restoration without a mesh upload',()=>{
  const origin=new T.Vector3(2000,35,0),panel=new T.InstancedMesh(block,new T.MeshBasicMaterial(),1);
  const pose=new T.Matrix4().makeScale(2,4,6).setPosition(0,2,0);
  const live=fieldParts(origin),start=new T.Vector3(1995,38,0),end=new T.Vector3(2005,38,0);
  live.add(block,pose,panel,0);
  for(const shear of [0,1.5,0]){
    pose.elements[4]=shear;
    panel.setMatrixAt(0,pose);
    const fixed=fieldParts(origin);
    fixed.add(block,pose);
    for(const radius of [0,.35,1]){
      const expected=fixed.hit(start,end,radius);
      assert.ok(expected>0&&expected<1);
      assert.ok(Math.abs(live.hit(start,end,radius)-expected)<1e-9);
    }
    assert.ok(Math.abs(live.hit(start,end,0)-(.4+shear/40))<1e-9);
  }
});
