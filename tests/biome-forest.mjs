import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera} from '../dist/three.module.js';
import {createForest} from '../dist/forest.js';
import {biomeRegions} from '../dist/biomes.js';

test('regional species, height and stocking agree across the two forest ranges',()=>{
  // A flat survey at 97 m keeps erosion, sea level and the tree line
  // from influencing our comparison of the same habitat in each region.
  const scene=new Scene(),camera=new PerspectiveCamera(60,16/9,1,74000);
  const image=(width,byte)=>({value:{image:{width,height:width,data:new Uint8Array(width*width*4).fill(byte)}}});
  const forest=createForest(scene,{relief:image(4096,20),earth:image(512,101),street:image(1,0)},'',()=>97);
  function sample({x,z}){
    camera.position.set(x,210,z);
    camera.rotation.set(-.26,.26,0,'YXZ');
    camera.updateMatrixWorld();
    forest(camera,0,{},0);
    return ['Coastal forest','Distant groves'].map(name=>{
      const g=scene.getObjectByName(name).geometry,d=g.attributes.root.data.array;
      let height=0;
      const species=new Set();
      for(let i=0;i<10*g.instanceCount;i+=10){
        species.add(d[i+5]);height+=d[i+3];
      }
      assert.ok(g.instanceCount>10);
      return {count:g.instanceCount,height:height/g.instanceCount,species:[...species]};
    });
  }
  const plain=sample({x:6000,z:0}),tropical=sample(biomeRegions.tropical);
  const dry=sample(biomeRegions.desert),ice=sample(biomeRegions.frozen),woods=sample(biomeRegions.forest);
  assert.deepEqual(tropical[0].species.sort(),[6,7,8,9]);
  assert.ok(tropical[1].species.every(s=>s===20||s===21));
  assert.ok(dry[0].species.every(s=>s===6||s===7));
  assert.ok(ice[0].species.every(s=>s<6));
  for(let k=0;k<2;k++){
    assert.ok(dry[k].count<plain[k].count*.09&&dry[k].height<5);
    assert.ok(ice[k].count>dry[k].count&&ice[k].count<plain[k].count*.6);
    assert.ok(woods[k].count>plain[k].count&&woods[k].height>plain[k].height);
  }
});
