import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group,Matrix4,PerspectiveCamera,Scene,Vector3} from '../dist/three.module.js';
import {windFarm} from '../dist/coast.js';
import {createTerrain} from '../dist/terrain.js';
import {weather} from '../dist/atmosphere.js';
import {traceBuildings,damageScenery,resetScenery} from '../dist/settlements.js';
import {windSites,lighthouseSites} from '../dist/vessels.js';

test('offshore batches reuse static piles and swept rotor bounds across frames',()=>{
  const farm=new Group(),update=windFarm(farm),camera=new PerspectiveCamera();
  const [x,z]=windSites[0];
  camera.position.set(x,103,z);
  const [tower,blade,gallery,hub]=farm.children;
  const versions=()=>farm.children.map(m=>m.instanceMatrix.version);
  update(0,0,camera);
  const first=versions(),bounds=blade.boundingSphere.clone();
  update(0,0,camera);
  assert.deepEqual(versions(),first);
  const point=new Vector3(),matrix=new Matrix4();
  for(let time=1;time<=5;time++){
    update(time,time,camera);
    assert.equal(tower.instanceMatrix.version,first[0]);
    assert.equal(gallery.instanceMatrix.version,first[2]);
    assert.equal(blade.instanceMatrix.version,first[1]+time);
    assert.equal(hub.instanceMatrix.version,first[3]+time);
    assert.deepEqual(blade.boundingSphere,bounds);
    for(const m of [blade,hub]){
      const attr=m.geometry.attributes.position;
      for(let i=0;i<m.count;i++){
        m.getMatrixAt(i,matrix);
        for(let j=0;j<attr.count;j++)
          assert.ok(m.boundingSphere.containsPoint(point.fromBufferAttribute(attr,j).applyMatrix4(matrix)));
      }
    }
  }
  // Seek to the other array at the same time and ensure the batch moves.
  const [a,b]=windSites[2];
  camera.position.set(a,103,b);
  update(5,5,camera);
  assert.ok(tower.instanceMatrix.version>first[0]);
  gallery.getMatrixAt(0,matrix);
  assert.ok(point.setFromMatrixPosition(matrix).equals(new Vector3(a,0,b)));
});

test('coastal detail follows the camera, local rig and reversible damage spans',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(68,1,.1,30000),sky=weather(0);
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  function visit(x,y,z,tier=4){
    camera.position.set(x,y,z);
    camera.updateMatrixWorld();
    terrain.update(camera,1,sky,2,tier);
  }
  const quay=scene.getObjectByName('Port and warehouses');
  const detail=mesh=>{
    mesh.onBeforeRender(null,scene,camera);
    return mesh.geometry.drawRange.count;
  };
  visit(970,42,1260);
  const near=detail(quay),g=quay.geometry,index=g.index.array;
  assert.equal(near,index.length);
  assert.equal(scene.getObjectByName('Turbine galleries').count,0);
  visit(2040,42,1260,0);
  const far=detail(quay);
  assert.ok(far>0&&near>far*2);
  visit(2040,42,1260);
  assert.equal(detail(quay),near);
  const intact=index.slice();
  const p=traceBuildings(new Vector3(919,80,1091.635),new Vector3(919,0,1091.635));
  assert.equal(damageScenery(p,.1,1),1);
  assert.ok(index.subarray(0,far).includes(0,1));
  assert.ok(index.subarray(far).includes(0),'cargo door hardware is hidden with the stack');
  resetScenery();
  assert.deepEqual(index,intact);

  const towers=scene.getObjectsByProperty('name','Lighthouses');
  assert.equal(towers.length,lighthouseSites.length);
  const [x,z]=lighthouseSites[0];
  visit(x,70,z);
  assert.equal(detail(towers[0]),towers[0].geometry.index.count);
  assert.ok(detail(towers.at(-1))<towers.at(-1).geometry.index.count);

  const [ferry,second]=scene.getObjectsByProperty('name','Ferry deck equipment');
  assert.equal(ferry.geometry,second.geometry);
  const vessel=ferry.parent;
  visit(vessel.position.x,42,vessel.position.z+1100);
  vessel.updateMatrixWorld(true);
  second.parent.updateMatrixWorld(true);
  const middle=detail(ferry);
  assert.ok(middle>0&&middle<ferry.geometry.attributes.position.count);
  camera.fov=18;
  camera.updateProjectionMatrix();
  assert.equal(detail(ferry),ferry.geometry.attributes.position.count);
  assert.equal(detail(second),middle);
  assert.equal(detail(ferry),ferry.geometry.attributes.position.count);
  camera.fov=68;
  camera.updateProjectionMatrix();

  const [a,b]=windSites[0];
  visit(a,130,b);
  const gallery=scene.getObjectByName('Turbine galleries'),hub=scene.getObjectByName('Pitch bearings');
  assert.ok(gallery.count>0&&gallery.count<windSites.length);
  assert.equal(gallery.count,hub.count);
  assert.ok(scene.getObjectByName('Offshore towers').count<windSites.length);
  assert.ok(gallery.boundingSphere.radius>0&&Number.isFinite(hub.boundingSphere.radius));
});
