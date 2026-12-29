import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Group,Mesh,InstancedMesh,BoxGeometry,Vector3} from '../dist/three.module.js';
import {mainViewMask,lowestViewHeight} from '../dist/view-culling.js';

test('the sky-only shortcut includes all four corners, even while rolling or using a sensor crop',()=>{
  const c=new PerspectiveCamera(61,1.75,.1,72000);
  c.position.set(1230,5200,4080);
  for(let i=0;i<240;i++){
    c.rotation.set(i*.17,i*.319,i*.28);
    c.updateMatrixWorld();
    c.setViewOffset(1800,1000,47*i%600,37*i%400,1100,600);
    let low=c.position.y;
    for(const x of [-1,1])for(const y of [-1,1])low=Math.min(low,new Vector3(x,y,1).unproject(c).y);
    assert.ok(lowestViewHeight(c)<=low+.01);
  }
});

test('main visibility is local to the pass and never re-enables a hidden object',()=>{
  const world=new Scene(),view=new PerspectiveCamera(47,1.8,1,72000),towns=new Group();
  towns.name='Coastal settlements';
  const land=new Mesh(),sea=new Mesh();
  land.name='Haldor Range';sea.name='Open water';world.add(land,sea,towns);
  const geo=new BoxGeometry(2,5,3);
  geo.computeBoundingBox();
  const near=new Mesh(geo),far=new Mesh(geo),off=new Mesh(geo),special=new InstancedMesh(geo,undefined,1);
  near.position.set(0,45,-120);far.position.set(0,45,150);
  special.position.copy(far.position);off.visible=false;
  towns.add(near,far,off,special);
  const pass=mainViewMask(world);
  view.position.y=45;view.updateMatrixWorld();
  pass.begin(view);
  assert.deepEqual(towns.children.map(o=>o.visible),[true,false,false,true]);
  assert.ok(land.visible&&sea.visible);
  pass.end();
  assert.deepEqual(towns.children.map(o=>o.visible),[true,true,false,true]);
  for(const altitude of [200,4800]){
    view.position.y=altitude;view.rotation.x=1.4;view.updateMatrixWorld();
    pass.begin(view);
    assert.equal(sea.visible,false);
    assert.equal(land.visible,altitude<3900);
    pass.end();assert.ok(land.visible&&sea.visible);
  }
});
