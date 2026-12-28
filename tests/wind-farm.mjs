import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Matrix4,Vector3} from '../dist/three.module.js';
import {windFarm} from '../dist/coast.js';
import {coastalSolids,windSites} from '../dist/vessels.js';
import {solidHit} from '../dist/solids.js';
import {traceWorld,strikeWorld,resetWorld} from '../dist/worldDamage.js';

test('a blade strike folds only its own tower and rewinds with the flight clock',()=>{
  const farm=new Group(),update=windFarm(farm);
  coastalSolids(()=>0,[],()=>0);
  update(0,0);
  const [mast,rotor]=farm.children,[x,z]=windSites[0];
  for(const mesh of farm.children){
    const {position,normal}=mesh.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    assert.equal(mesh.count,windSites.length);
  }
  const a=new Vector3(x+2,186,z-20),b=new Vector3(x+2,186,z);
  assert.equal(traceWorld(a,b).kind,'tower');
  assert.ok(!traceWorld(a.clone().setX(x+35),b.clone().setX(x+35)));
  const impact=traceWorld(a,b);
  assert.equal(strikeWorld(impact,1,2),1);
  assert.equal(strikeWorld(impact,1,2),0);
  assert.equal(solidHit(a,b),Infinity);
  update(5,5);
  const base=new Matrix4(),hub=new Matrix4();
  mast.getMatrixAt(0,base);rotor.getMatrixAt(0,hub);
  assert.ok(new Vector3(0,135,-14).applyMatrix4(base).distanceTo(new Vector3().setFromMatrixPosition(hub))<.002);
  update(11,11);
  assert.equal(mast.count,windSites.length-1);
  assert.equal(rotor.count,mast.count);
  update(0,0);
  assert.ok(solidHit(a,b)<1);
  assert.equal(mast.count,windSites.length);
  resetWorld();update(11,11);
  assert.equal(rotor.count,windSites.length);
});
