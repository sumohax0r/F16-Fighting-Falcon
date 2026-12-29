import assert from 'node:assert/strict';
import test from 'node:test';
import {PerspectiveCamera,Scene,Vector3} from '../dist/three.module.js';
import {createSortieLayer} from '../dist/sortie-models.js';
import {createMissionContact} from '../dist/mission-contact.js';
import {missionDetail} from '../dist/mission-detail.js';
import {pier} from '../dist/mission-pier.js';
import {mercy} from '../dist/mercy.js';

function triangles(model){
  let count=0;
  model.traverseVisible(o=>{
    if(!o.isMesh)return;
    const g=o.geometry;
    count+=Math.min(g.drawRange.count,(g.index??g.attributes.position).count)/3;
  });
  return count;
}

test('a rearward scope keeps its target sharp while the forward view still uses distant models',()=>{
  const scene=new Scene(),draw=createSortieLayer(scene);
  const camera=new PerspectiveCamera(60,16/9,1,40000);
  const boat=z=>({kind:'boat',label:'Civilian',pos:new Vector3(0,0,z)});
  const rear=boat(3500),front=boat(-3500);
  const m={storyFlight:{actors:[rear,front],boat:rear,hull:3}};
  const frame=()=>draw({time:1,pos:new Vector3()},m,camera,1080);
  frame();
  assert.equal(scene.children.length,1);
  assert.equal(scene.children[0].position.z,front.pos.z);
  const low=triangles(scene.children[0]);
  m.sensor=rear.pos;
  frame();
  assert.equal(scene.children.length,2);
  const [high,other]=scene.children.map(triangles);
  assert.ok(high>low*4);
  assert.equal(other,low);
  m.storyFlight.hull=1;
  frame();
  assert.ok(triangles(scene.children[0])>high);
  m.sensor=null;
  camera.zoom=40;
  camera.updateProjectionMatrix();
  frame();
  assert.equal(scene.children.length,1);
  assert.equal(triangles(scene.children[0]),high);
  assert.deepEqual(scene.children[0].position,front.pos);
});

test('a damaged sliding gate changes detail independently of its hidden intact leaf',()=>{
  const model=pier(),actor={hdg:1};
  const story={ferry:{pos:new Vector3()},gates:[{p:{z:0},open:0,leaves:[actor]}]};
  const frame=(failure,detail)=>{
    model.userData.animate(0,actor,{failure},story);
    missionDetail(model,detail);
    return triangles(model);
  };
  const intact=frame(false,0),distant=frame(false,4);
  const broken=frame(true,4);
  assert.ok(distant<intact&&broken>0&&broken<intact);
  assert.equal(model.children[0].visible,false);
  assert.ok(frame(true,0)>broken);
  assert.equal(model.children[0].visible,false);
  assert.equal(frame(false,4),distant);
  assert.equal(frame(false,0),intact);
});

test('a pooled missile changes shell detail while keeping its exhaust through a camera cut',()=>{
  const scene=new Scene(),draw=createSortieLayer(scene);
  const camera=new PerspectiveCamera(60,16/9,1,40000);
  const missile={kind:'missile',pos:new Vector3(0,0,-1200)};
  const m={storyFlight:{actors:[missile]}};
  const frame=()=>draw({time:1,pos:new Vector3()},m,camera,1080);
  frame();
  const [model]=scene.children,far=model.geometry,trail=model.children[0];
  camera.position.z=-1180;
  camera.updateMatrixWorld();
  frame();
  assert.ok(model.geometry.index.count>far.index.count);
  assert.equal(model.children[0],trail);
  camera.position.z=0;
  camera.updateMatrixWorld();
  frame();
  assert.equal(model.geometry,far);
  assert.equal(model.children[0],trail);
});

test('rotating close fittings stay out of all reduced indices and return on zoom',()=>{
  const model=mercy(),parts=[];
  model.traverse(o=>{
    if(o.geometry?.userData.closeVertexStart)parts.push([o,o.geometry]);
  });
  assert.ok(parts.length);
  for(const distance of [.2,1,4]){
    missionDetail(model,distance);
    for(const [mesh,full] of parts){
      const g=mesh.geometry;
      assert.equal(g.attributes.position,full.attributes.position);
      assert.ok(g.index.count>0&&g.index.count<=full.userData.closeIndexStart);
      assert.ok(g.index.array.every(i=>i<full.userData.closeVertexStart));
    }
  }
  missionDetail(model,0);
  for(const [mesh,full] of parts)assert.equal(mesh.geometry,full);
});

test('contact patches upload only the populated road grid and disappear beyond range',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera();
  const ground=(x,z)=>10+.1*x+.05*z;
  const draw=createMissionContact(scene,ground);
  const truck={kind:'truck',pos:new Vector3(0,10,0),hdg:Math.PI/2};
  const [mesh]=scene.children;
  draw([truck,{...truck,hidden:true}],camera);
  assert.equal(mesh.visible,true);
  const {position,footprint}=mesh.geometry.attributes;
  for(const attr of [position,footprint]){
    assert.equal(attr.updateRanges.length,1);
    assert.equal(attr.updateRanges[0].count,45*attr.itemSize);
  }
  for(let i=0;i<45;i++){
    const gap=position.getY(i)-ground(position.getX(i),position.getZ(i));
    assert.ok(Math.abs(gap-.025)<1e-5);
  }
  camera.position.z=600;
  draw([truck],camera);
  assert.equal(mesh.visible,false);
  assert.equal(mesh.geometry.drawRange.count,0);
});
