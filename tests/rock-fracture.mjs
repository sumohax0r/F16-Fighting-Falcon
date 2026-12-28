import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Scene,Vector3} from '../dist/three.module.js';
import {connectForestDamage,damageTrees,resetTrees} from '../dist/blowdown.js';
import {solidHit} from '../dist/solids.js';

test('a river blast splits the bed and scatters crown chips once, with reversible collisions',()=>{
  const p=new Vector3(10300,12,-18300),span=144;
  const id=Math.floor(p.x/span)*65536+Math.floor(p.z/span);
  const tile={box:new Box3().setFromCenterAndSize(p,new Vector3(70,40,70)),
    data:new Float32Array(),rocks:new Float32Array([p.x,p.y,p.z,8,6,4,0,10,0,0])};
  const empty={box:new Box3(),data:new Float32Array(),rocks:new Float32Array()};
  const u={relief:{value:1},runoff:{value:{image:{width:20,height:20}}}};
  const scene=new Scene();
  const state=connectForestDamage(scene,u,'',()=>12,span,()=>{},(i,j,far,map)=>{
    const key=i*65536+j;
    return map.get(key)??(key===id?tile:empty);
  });
  const crown=p.clone().setY(16);
  assert.equal(solidHit(crown,crown),0);
  damageTrees(p,10,2);
  const broken=state.near.get(id);
  assert.equal(broken.rocks.length,60);
  assert.equal(scene.children.length,0);
  assert.equal(solidHit(crown,crown),Infinity);
  for(let i=0;i<60;i+=10){
    const root=new Vector3().fromArray(broken.rocks,i);
    assert.equal(solidHit(root,root),0);
  }
  damageTrees(p,10,3);
  assert.equal(state.near.get(id),broken);
  state.seek(1,p);
  assert.equal(solidHit(crown,crown),0);
  state.seek(4,p);
  assert.equal(state.near.get(id),broken);
  resetTrees();
  assert.equal(solidHit(crown,crown),0);
});
