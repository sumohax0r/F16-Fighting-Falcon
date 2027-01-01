import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Group,Quaternion,Vector3} from '../dist/three.module.js';
import {createCrash} from '../dist/crash.js';

function setup(){
  const scene=new Scene(),landmark=new Group(),jet={group:new Group(),update(){}};
  landmark.position.set(20,60,70);
  scene.add(landmark,jet.group);
  const crash=createCrash(scene),impact=scene.getObjectByName('impact');
  const flight={speed:194,vs:-28,bank:.2,gear:0,surface:'rock',ground:()=>55,
    pos:new Vector3(480,57,-80),forward:new Vector3(0,-.15,-1).normalize(),rot:new Quaternion()};
  function begin(time=12){
    flight.time=time;
    crash.begin(flight,jet);
  }
  const update=t=>crash.update(t,1/60,flight,jet);
  function frame(t){
    update(t);
    const batches={};
    impact.traverseVisible(mesh=>{
      if(!mesh.geometry?.attributes.anchor)return;
      const {attributes,instanceCount}=mesh.geometry;
      // Ignore unused capacity left over from previous frames.
      batches[mesh.name]=['anchor','shape','state'].map(key=>{
        const attr=attributes[key];
        return attr.array.slice(0,instanceCount*attr.itemSize);
      });
    });
    return batches;
  }
  return {scene,landmark,impact,crash,begin,update,frame};
}

test('crash particles reproduce a direct seek after rewind and vary by impact time',()=>{
  const {begin,update,frame}=setup();
  begin();
  const direct=frame(.5);
  assert.ok(Object.values(direct).some(([anchor])=>anchor.length));
  assert.notDeepEqual(frame(2),direct);
  assert.deepEqual(frame(.5),direct);
  begin(17);
  assert.notDeepEqual(frame(.5),direct);
  begin();
  for(let i=1;i<30;i++)update(i/60);
  assert.deepEqual(frame(.5),direct);
});

test('reset hides the crash and restart reuses its meshes without disturbing the scene',()=>{
  const {scene,landmark,impact,crash,begin,update}=setup();
  begin();
  update(.5);
  const meshes=impact.children.slice(),count=scene.children.length;
  crash.reset();
  assert.equal(impact.visible,false);
  begin();
  update(.5);
  assert.equal(scene.children.length,count);
  assert.equal(impact.parent,scene);
  assert.equal(impact.visible,true);
  assert.equal(impact.children.length,meshes.length);
  for(const mesh of meshes)assert.ok(impact.children.includes(mesh));
  assert.equal(landmark.parent,scene);
  assert.ok(landmark.visible);
  assert.deepEqual(landmark.position.toArray(),[20,60,70]);
});
