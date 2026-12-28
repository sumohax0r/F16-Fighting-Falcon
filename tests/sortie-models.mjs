import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createSortieLayer} from '../dist/sortie-models.js';

const actor=(kind,label)=>({kind,label,pos:new T.Vector3(12,50,300),hdg:Math.PI/2});
const mission=(...actors)=>({storyFlight:{actors}});

test('sortie actors have finite geometry, metre-scale bounds and a small draw budget',()=>{
  const scene=new T.Scene(),update=createSortieLayer(scene);
  const lengths={heli:20,fighter:18,bomber:42,ferry:60,boat:12,pier:60,truck:8,launcher:8,station:32,beacon:5};
  const actors=Object.keys(lengths).map(kind=>actor(kind));
  update({time:0},mission(...actors));
  assert.equal(scene.children.length,actors.length);
  scene.children.forEach((model,i)=>{
    const {kind,pos}=actors[i];
    assert.ok(model.position.equals(pos));
    const box=new T.Box3().setFromObject(model);
    // Local -Z points due east at heading 90.
    assert.ok(Math.abs(box.max.x-box.min.x-lengths[kind])<1,kind);
    if(kind==='pier')assert.ok(Math.abs(box.min.x-pos.x+60)<1);
    let draws=0;
    model.traverse(o=>{
      if(!o.isMesh)return;
      draws++;
      for(const {array} of Object.values(o.geometry.attributes))assert.ok(array.every(Number.isFinite),kind);
    });
    assert.ok(draws>0&&draws<=4,kind);
  });
});

test('identity contacts share geometry and follow independent wing rock, hide and retry states',()=>{
  const scene=new T.Scene(),update=createSortieLayer(scene);
  const a=actor('fighter','West'),b=actor('fighter','East');
  a.bank=.48;
  const m=mission(a,b);
  update({time:7},m);
  const [first,second]=scene.children;
  assert.equal(first.geometry,second.geometry);
  assert.equal(first.rotation.z,-a.bank);
  assert.ok(!second.rotation.z);
  a.hidden=true;
  update({time:8},m);
  assert.equal(scene.children.length,1);
  assert.ok(!first.rotation.z);
  update({time:0},null);
  assert.equal(scene.children.length,0);
  a.hidden=false;
  update({time:0},m);
  assert.equal(scene.children[1],second);
});

test('rotors follow simulation time and bomber lights follow the crew across slots',()=>{
  const scene=new T.Scene(),update=createSortieLayer(scene);
  const heli=actor('heli'),one=actor('bomber','One'),two=actor('bomber','Two');
  update({time:0},mission(heli,one,two));
  const [ship,lead,trail]=scene.children;
  const rotor=ship.getObjectByName('dynamic');
  const initial=rotor.quaternion.clone();
  const lights=model=>model.children.find(child=>child.isGroup).visible;
  assert.ok(lights(lead)&&!lights(trail));
  update({time:1},mission(heli,two,one));
  assert.ok(!lights(lead)&&lights(trail));
  assert.ok(!rotor.quaternion.equals(initial));
  update({time:0},mission(heli));
  assert.ok(rotor.quaternion.equals(initial));
});
