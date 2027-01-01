import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {collapse,fallProfile} from '../dist/collapse.js';

function tower(){
  const parent=new T.Group(),mat=new T.MeshBasicMaterial({vertexColors:true});
  const geometry=new T.BoxGeometry(24,54,18).translate(80,32,-30);
  const {position}=geometry.attributes,color=[],surface=[];
  for(let i=0;i<position.count;i++){
    color.push(.25,.5,.75);
    surface.push(position.getX(i)-80,position.getY(i)-5,3);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geometry.setAttribute('surface',new T.Float32BufferAttribute(surface,3));
  const saved=geometry.index.array.slice();
  geometry.index.array.fill(0); // The original lot is hidden during the fall.
  const b={kind:'tower',x:80,z:-30,w:12,d:9,dx:1,dz:0,bottom:5,eaves:59,rise:0,parts:[{geometry,saved}]};
  const fall=fallProfile(b,new T.Vector3(92,12,-24),()=>5);
  const event=collapse(parent,[{b,fall}],mat);
  function frame(age){
    event.update(age);
    parent.updateMatrixWorld();
    const vertices=[];
    for(const mesh of parent.children){
      assert.equal(mesh.material,mat);
      const {index,attributes}=mesh.geometry;
      assert.ok(index?.count&&index.count%3===0);
      for(const attr of [attributes.position,attributes.color,attributes.surface]){
        assert.equal(attr.count,attributes.position.count);
        assert.equal(attr.itemSize,3);
        assert.ok(attr.array.every(Number.isFinite));
      }
      for(const i of index.array){
        assert.ok(i<attributes.position.count);
        vertices.push(new T.Vector3().fromBufferAttribute(attributes.position,i).applyMatrix4(mesh.matrixWorld));
      }
    }
    return vertices;
  }
  return {parent,mat,geometry,event,frame};
}

test('a clipped tower keeps its exterior and panel coordinates until adjoining sections separate',()=>{
  const {parent,geometry,event,frame}=tower();
  const rest=frame(0);
  const bounds=new T.Box3().setFromPoints(rest);
  geometry.computeBoundingBox();
  assert.ok(bounds.min.distanceTo(geometry.boundingBox.min)<1e-4);
  assert.ok(bounds.max.distanceTo(geometry.boundingBox.max)<1e-4);
  let area=0;
  for(let i=0;i<rest.length;i+=3)area+=new T.Triangle(rest[i],rest[i+1],rest[i+2]).getArea();
  assert.ok(Math.abs(area-2*(24*54+18*54+24*18))<.01);
  for(const mesh of parent.children){
    const {position,color,surface}=mesh.geometry.attributes;
    for(let i=0;i<position.count;i++){
      const p=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      assert.ok(new T.Vector3().fromBufferAttribute(surface,i).distanceTo(new T.Vector3(p.x-80,p.y-5,3))<1e-4);
      assert.deepEqual(new T.Vector3().fromBufferAttribute(color,i).toArray(),[.25,.5,.75]);
    }
  }
  // All original corners lie at the roof or foundation. A matching pair
  // between them must come from a new cut through a wall.
  const falling=frame(event.duration*.5);
  assert.equal(falling.length,rest.length);
  assert.ok(new T.Box3().setFromPoints(falling).max.y<bounds.max.y);
  assert.ok(rest.some((v,i)=>v.y>5.01&&v.y<58.99&&rest.some((w,j)=>
    v.distanceTo(w)<1e-4&&falling[i].distanceTo(falling[j])>.1)),'a wall seam opens during the fall');
  event.release();
});

test('seeking a collapse rebuilds the same sections and releases only temporary geometry',()=>{
  const {parent,mat,geometry,event,frame}=tower();
  const original=geometry.attributes.position.array.slice();
  mat.addEventListener('dispose',()=>assert.fail('shared material disposed'));
  geometry.addEventListener('dispose',()=>assert.fail('source geometry disposed'));
  assert.ok(Number.isFinite(event.duration)&&event.duration>0);
  const age=event.duration*.4,first=frame(age);
  assert.ok(first.length);
  frame(event.duration*.8);
  assert.deepEqual(frame(age),first);
  let disposed=0;
  const count=parent.children.length;
  for(const mesh of parent.children)mesh.geometry.addEventListener('dispose',()=>disposed++);
  event.release();
  event.release();
  assert.equal(parent.children.length,0);
  assert.equal(disposed,count);
  assert.deepEqual(frame(age),first);
  assert.deepEqual(frame(event.duration),[]);
  assert.deepEqual(frame(age),first);
  assert.deepEqual(frame(-1),[]);
  assert.deepEqual(geometry.attributes.position.array,original);
  assert.ok(geometry.index.array.every(i=>i===0));
});
