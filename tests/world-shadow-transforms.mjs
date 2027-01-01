import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {worldShadows} from '../dist/world-shadows.js';

test('all cascades share current world bounds while hidden or detached hinges stop casting',t=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),town=new T.Group();
  town.name='Coastal settlements';
  scene.add(town);
  const mesh=new T.Mesh(new T.BoxGeometry(20,20,20));
  mesh.name='Port Alder · houses';
  mesh.geometry.computeBoundingBox();
  mesh.position.z=-45;
  town.add(mesh);
  const update=t.mock.method(mesh,'updateWorldMatrix');
  const jet=new T.Group(),hinge=new T.Group(),wing=new T.Mesh(new T.BoxGeometry());
  wing.material.name='lifting surfaces';
  jet.visible=false;
  jet.add(hinge);
  hinge.add(wing);
  const f={pos:new T.Vector3(),agl:5},weather={sun:new T.Vector3(0,1,0)};
  let target,pose,draws;
  const shadows=worldShadows({
    getRenderTarget(){return target},
    setRenderTarget(next){target=next},
    clearDepth(){},
    render(root){
      if(root.matrixWorldAutoUpdate)root.updateMatrixWorld();
      if(!root.isScene){pose=root.material.uniforms.pose.value[0];return}
      for(const proxy of root.children)if(proxy.visible){
        assert.deepEqual(proxy.matrixWorld,mesh.matrixWorld);
        draws++;
      }
    }
  });
  t.after(()=>shadows.dispose());
  function refresh(){
    mesh.geometry.index.needsUpdate=true;
    draws=0;
    shadows.render(scene,camera,f,weather,jet,4,1);
    return draws;
  }
  assert.equal(refresh(),3);
  assert.equal(update.mock.callCount(),1);
  town.position.x=5000;
  hinge.visible=false;
  assert.equal(refresh(),0);
  const hidden=new T.Matrix4().makeScale(0,0,0);
  assert.deepEqual(pose,hidden);
  town.position.x=20;
  hinge.visible=true;
  hinge.rotation.z=.3;
  assert.equal(refresh(),3);
  assert.deepEqual(pose,new T.Matrix4().multiplyMatrices(shadows.uniforms.sunTiles.value[3],wing.matrixWorld));
  jet.remove(hinge);
  mesh.geometry.boundingBox.translate(new T.Vector3(5000,0,0));
  assert.equal(refresh(),0);
  assert.deepEqual(pose,hidden);
});
