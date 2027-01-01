import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Box3,BoxGeometry,Frustum,Group,Mesh,PerspectiveCamera,Scene} from '../dist/three.module.js';
import {mainViewMask} from '../dist/view-culling.js';

test('translated street batches match the padded Three.js box test through turns and rolls',()=>{
  const scene=new Scene(),towns=new Group(),camera=new PerspectiveCamera(49,16/9,1.2,72000);
  towns.name='Coastal settlements';
  scene.add(towns);
  const geometry=new BoxGeometry(15,35,710);
  geometry.translate(32,18,-60);
  geometry.computeBoundingBox();
  for(let i=0;i<64;i++){
    const street=new Mesh(geometry);
    street.position.set(430*(i%8)-1520,12*i,425*Math.floor(i/8)-1490);
    street.visible=i%9!==0;
    towns.add(street);
  }
  const mask=mainViewMask(scene),frustum=new Frustum(),box=new Box3();
  const visibility=()=>towns.children.map(o=>o.visible);
  const initial=visibility();
  for(let i=0;i<48;i++){
    camera.position.set(i*12,425,-i*18);
    camera.rotation.set(.24*Math.sin(i),.17*i,.14*i,'YXZ');
    camera.updateMatrixWorld();
    const clip=camera.projectionMatrix.clone();
    clip.elements[0]*=.99;clip.elements[5]*=.99;
    frustum.setFromProjectionMatrix(clip.multiply(camera.matrixWorldInverse));
    const expected=towns.children.map(o=>{
      box.copy(o.geometry.boundingBox).translate(o.position);
      box.min.y-=80;box.max.y+=8;
      return o.visible&&frustum.intersectsBox(box);
    });
    mask.begin(camera);
    assert.deepEqual(visibility(),expected);
    mask.end();
    assert.deepEqual(visibility(),initial);
  }
});
