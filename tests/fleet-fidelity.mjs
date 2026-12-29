import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {fleet} from '../dist/fleet.js';
import {weather} from '../dist/atmosphere.js';

test('signals ships select their own fitting and scanner detail in each camera',()=>{
  const scene=new Scene(),cam=new PerspectiveCamera(60,1,.1,25000),update=fleet(scene),sky=weather(0);
  const site=z=>({pos:new Vector3(0,0,z),hdg:0,speed:6,disabled:false});
  const m={id:10,ships:[site(0),site(-920)],tower:site(-1700),strike:{optics:false}};
  const draw=time=>{update({time},m,0,cam,sky);scene.updateMatrixWorld(true)};
  cam.position.set(0,25,180);
  draw(2);
  const lead=scene.getObjectByName('North Coast signals ship 91');
  const sister=scene.getObjectByName('North Coast signals ship 92');
  const [shell,fittings,,array]=lead.children;
  assert.equal(fittings.geometry,sister.children[1].geometry);
  assert.equal(array.geometry,sister.children[3].geometry);
  assert.equal(array.geometry,scene.getObjectByName('Practice radar').children[0].geometry);
  assert.equal(shell.material.map.image.width,1024);
  assert.equal(shell.material.map,scene.getObjectByName('Practice radar').material.map);
  function detail(mesh,height=1080){
    cam.updateProjectionMatrix();cam.updateMatrixWorld();
    const renderer={getCurrentViewport:v=>v.set(0,0,height,height)};
    mesh.onBeforeRender(renderer,scene,cam);
    assert.equal(mesh.geometry.attributes.position.version,0);
    return mesh.geometry.drawRange.count/3;
  }
  const full=detail(fittings),scanner=detail(array);
  assert.equal(full,fittings.geometry.attributes.position.count/3);
  assert.equal(scanner,array.geometry.attributes.position.count/3);
  assert.ok(detail(sister.children[1])<full/5);
  assert.ok(detail(sister.children[3])<scanner/10);
  assert.equal(detail(fittings),full);
  assert.equal(detail(array),scanner);
  assert.ok(detail(array,320)<scanner);
  assert.ok(full+scanner+shell.geometry.drawRange.count/3<80000);
  cam.position.z=16000;
  m.strike.optics=true;draw(3);
  assert.ok(detail(fittings)<full);
  cam.fov=1;
  assert.equal(detail(fittings),full);
  assert.equal(detail(array),scanner);

  // The intact ship omits the submerged screws. Fracture still has the
  // full buffer available when the underside of the stern rolls into view.
  const {position}=shell.geometry.attributes;
  const count=shell.geometry.drawRange.count;
  assert.ok(count<position.count);
  for(let i=count;i<position.count;i++)assert.ok(position.getY(i)<-1);
  m.ships[0].disabled=true;m.ships[0].hitTime=3;draw(6);
  const stern=lead.getObjectByName('Flooding stern');
  stern.geometry.computeBoundingBox();
  assert.ok(stern.geometry.boundingBox.min.y<-10);
  assert.ok(!fittings.visible&&!array.visible);
  m.ships[0].disabled=false;draw(2);
  assert.equal(shell.geometry.drawRange.count,count);
  assert.ok(shell.visible&&!stern.visible);
});
