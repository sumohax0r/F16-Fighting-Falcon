import test from 'node:test';
import assert from 'node:assert/strict';
import {Raycaster,Vector3} from '../dist/three.module.js';
import {createAtlas} from '../dist/atlas-airframe.js';

test('Atlas exposes only two batches nearby and one inexpensive silhouette at range',()=>{
  for(const close of [true,false]){
    const atlas=createAtlas(close),copy=createAtlas(close);
    assert.equal(atlas.children.length,close?2:1);
    let triangles=0;
    for(const [i,mesh] of atlas.children.entries()){
      assert.equal(mesh.geometry,copy.children[i].geometry);
      assert.equal(mesh.material,copy.children[i].material);
      assert.notEqual(mesh,copy.children[i]);
      const {attributes,index}=mesh.geometry;
      assert.equal(attributes.color.count,attributes.position.count);
      for(const a of Object.values(attributes))assert.ok(a.array.every(Number.isFinite));
      assert.ok(index.array.every(n=>n<attributes.position.count));
      triangles+=index.count/3;
    }
    assert.ok(close?triangles>18000&&triangles<36000:triangles<1000);
    copy.position.x=124;
    assert.equal(atlas.position.x,0);
  }
});

test('the same four nacelles, swept outer panels and tail stay aligned when changing detail',()=>{
  for(const close of [true,false]){
    const hull=createAtlas(close).children[0];
    const hit=(x,y,z,dx,dy,dz)=>new Raycaster(new Vector3(x,y,z),new Vector3(dx,dy,dz))
      .intersectObject(hull,false)[0]?.point;
    for(const side of [-1,1]){
      for(const [x,y,z] of [[6.7,-2.6,-1.9],[12.5,-2,2.3]]){
        const intake=hit(side*x,y+.43,-24,0,0,1);
        const exhaust=hit(side*x,y-.36,24,0,0,-1);
        assert.ok(intake.z<z-1.65&&intake.z>z-2.6);
        assert.ok(exhaust.z>z+1.4&&exhaust.z<z+2.6);
      }
      assert.ok(hit(side*20,5,10,0,-1,0)?.y>.79);
      assert.equal(hit(side*20,5,4,0,-1,0),undefined);
      assert.ok(hit(side*7,6,20,0,-1,0)?.y>1.8);
    }
    assert.ok(Math.abs(hit(0,12,20,0,-1,0).y-8.05)<.01);
    assert.ok(hit(0,-4,15.6,0,1,0).y>-.6,'the movable boom must clear the raised tail');
  }
});

test('the close airframe has outward red port and green starboard lenses and belly guidance paint',()=>{
  const {children:[shell,lights]}=createAtlas();
  const {position:p,color:c}=lights.geometry.attributes;
  assert.equal(lights.material.toneMapped,false);
  for(const side of [-1,1]){
    const i=Array.from({length:p.count},(_,j)=>j).find(j=>side*p.getX(j)>21.54&&p.getZ(j)<10.1);
    assert.ok(i!==undefined);
    assert.ok(side<0?c.getX(i)>c.getY(i):c.getY(i)>c.getX(i));
  }
  const skin=shell.geometry.attributes;
  const line=Array.from({length:skin.position.count},(_,i)=>i).filter(i=>
    Math.abs(skin.position.getX(i))<.08&&skin.position.getY(i)<-.8&&
    skin.color.getX(i)>.7&&skin.color.getZ(i)<.1);
  const ends=line.map(i=>skin.position.getZ(i));
  assert.ok(Math.min(...ends)<-18&&Math.abs(Math.max(...ends)-12.72)<.002);
});
