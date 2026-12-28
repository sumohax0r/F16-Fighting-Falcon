import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera} from '../dist/three.module.js';
import {createForest} from '../dist/forest.js';

test('the five forest presets share roots and atlas, refining only range and nearby silhouettes',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(60,16/9,1,74000);
  camera.position.set(6000,163,0);
  camera.rotation.set(-.34,.16,0,'YXZ');
  camera.updateMatrixWorld();
  // Constant relief and grain keep the comparison independent of any
  // outcrop, cultivated plot or future changes in the elevation survey.
  const image=(width,byte)=>({value:{image:{
    width,height:width,data:new Uint8Array(width*width*4).fill(byte)
  }}});
  const fidelityTier={value:0};
  const forest=createForest(scene,{
    relief:image(4096,20),earth:image(512,115),street:image(1,0),fidelityTier
  },'',()=>97);
  const trees=scene.getObjectByName('Coastal forest'),groups=scene.getObjectByName('Distant groves');
  const limbs=scene.getObjectByName('Near branches'),shadow=scene.getObjectByName('Forest shadows');
  const atlas=trees.material.uniforms.firs.value;
  const original=scene.children.slice();
  const buffer=trees.geometry.attributes.root.data;
  function roots(){
    const result=[];
    for(let i=0;i<trees.geometry.instanceCount*10;i+=10){
      if(Math.hypot(buffer.array[i]-6000,buffer.array[i+2])<300)
        result.push(...buffer.array.subarray(i,i+10));
    }
    return result;
  }
  function grid(mesh){
    if(!mesh.visible)return 0;
    const {index,attributes,drawRange:{start,count}}=mesh.geometry;
    assert.ok(start>=0&&count>0&&start+count<=index.count);
    const pos=attributes.position,area=[0,0];
    for(let i=start;i<start+count;i+=3){
      const [a,b,c]=index.array.subarray(i,i+3);
      assert.ok(Math.max(a,b,c)<pos.count);
      assert.equal(pos.getZ(a),pos.getZ(b));
      assert.equal(pos.getZ(b),pos.getZ(c));
      const triangle=(pos.getX(b)-pos.getX(a))*(pos.getY(c)-pos.getY(a))-
        (pos.getX(c)-pos.getX(a))*(pos.getY(b)-pos.getY(a));
      assert.ok(triangle>0);
      area[pos.getZ(a)]+=.5*triangle;
    }
    assert.deepEqual(area,mesh===limbs?[1,1]:[1,0]);
    return count/3;
  }
  let reference;
  const ranges=[],sheets=[];
  for(const level of [0,1,2,3,4,0,4]){
    fidelityTier.value=level;
    forest(camera,level*5,{storm:.7},[0,0,1,2,2][level]);
    assert.ok(trees.visible&&groups.visible);
    assert.equal(trees.geometry.attributes.root.data,buffer);
    assert.equal(limbs.material.uniforms.firs.value,atlas);
    assert.equal(trees.material.uniforms.fidelityTier,fidelityTier);
    assert.deepEqual(scene.children,original);
    reference??=roots();
    assert.ok(reference.length>1000);
    assert.deepEqual(roots(),reference);
    const near=trees.material.uniforms.rangeM.value;
    assert.equal(groups.material.uniforms.crownRange.value,near);
    ranges[level]=[near,groups.material.uniforms.rangeM.value];
    sheets[level]=[grid(limbs),grid(shadow)];
  }
  for(let i=1;i<ranges.length;i++)for(const j of [0,1]){
    assert.ok(ranges[i][j]>ranges[i-1][j]);
    assert.ok(sheets[i][j]>=sheets[i-1][j]);
  }
  assert.deepEqual(sheets[0],[0,0]);
  assert.ok(sheets[4][0]>sheets[1][0]&&sheets[4][1]>sheets[1][1]);
  // The scattered light is packed alongside bark in the existing RGBA
  // atlas. Every mip must still be able to average premultiplied colours.
  const {data}=atlas.image;
  let tips=0,bark=0,dense=0;
  for(let i=0;i<data.length;i+=4){
    const a=data[i+3],b=data[i+2];
    if(data[i]>a||data[i+1]>a||b>a)assert.fail('unassociated edge in tree atlas');
    if(a<16)continue;
    if(b/a>.76)bark++;
    else if(b/a>.27)tips++;
    else if(b/a<.14)dense++;
  }
  assert.ok(tips>10000&&bark>10000&&dense>10000);
});
