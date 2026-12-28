import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {airport} from '../dist/airfields.js';
import {airfieldDamage,bindParts} from '../dist/airfield-damage.js';
import {strikeWorld,resetWorld} from '../dist/worldDamage.js';

test('airfield blast travels across the bay, rolls loose fittings and grounds them after rebound',t=>{
  const field=airfieldDamage();
  t.after(()=>field.dispose());
  const target=field.add(700,500,'workshop',[80,20,10]);
  const geometry=new T.BoxGeometry(),body=new T.InstancedMesh(geometry,new T.MeshBasicMaterial(),2);
  const shadow=new T.InstancedMesh(geometry,new T.MeshBasicMaterial(),2);
  geometry.setAttribute('finish',new T.InstancedBufferAttribute(new Float32Array([8,8]),1));
  for(const [i,x] of [670,730].entries()){
    const m=new T.Matrix4().makeScale(.7,1,.5).setPosition(x,8,500);
    body.setMatrixAt(i,m);
    body.setColorAt(i,new T.Color(.5,.6,.7));
    shadow.setMatrixAt(i,m);
  }
  for(const batch of [body,shadow])bindParts(batch,[[,,,target],[,,,target]]);
  const pose=body.instanceMatrix.array,initial=pose.slice(),color=body.instanceColor.array.slice();
  const impact=new T.Vector3(airport.x+669,airport.y+8,500);
  assert.equal(strikeWorld(impact,2,3,'missile'),1);
  assert.ok(pose[12]>initial[12]);
  assert.deepEqual(pose.slice(16),initial.slice(16));
  field.update(3+.88*target.duration);
  const rebound=pose[13];
  field.update(5);
  assert.ok(rebound>pose[13]);
  assert.ok(Math.abs(pose[1])>.01);
  assert.ok(Math.abs(pose[13]-(Math.abs(pose[1])+Math.abs(pose[5])+Math.abs(pose[9]))/2)<1e-6);
  assert.deepEqual(pose,shadow.instanceMatrix.array);
  assert.ok(body.instanceColor.array[0]<body.instanceColor.array[3]);
  resetWorld();
  assert.deepEqual(pose,initial);
  assert.deepEqual(body.instanceColor.array,color);
  assert.deepEqual(geometry.attributes.finish.array,new Float32Array([8,8]));
});
