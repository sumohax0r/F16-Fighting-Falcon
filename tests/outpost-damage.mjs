import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {traceWorld,strikeWorld,resetWorld} from '../dist/worldDamage.js';
import {solidHit} from '../dist/solids.js';
import {outpost} from '../dist/outpost.js';

test('listening post weapon hits disable individual assemblies and replay restores both LODs',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera();
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=original}
  const v=(x,y,z)=>new Vector3(-10100+x,y,-11650+z);
  const update=outpost(scene);
  camera.position.copy(v(35,130,-29));
  update(0,camera);
  const mesh=name=>scene.getObjectByName(name);
  const lights=mesh('Obstruction strobes'),radar=mesh('Surveillance radar');
  const arrays=['Dish, mast and antenna tower','Station, ramp and perimeter'].flatMap(name=>
    Object.values(mesh(name).geometry.attributes).map(attr=>attr.array));
  const initial=arrays.map(a=>a.slice());
  function restored(){
    assert.ok(radar.visible&&lights.visible);
    arrays.forEach((a,i)=>assert.ok(a.every((x,j)=>x===initial[i][j])));
  }
  function destroy(a,b,kind){
    const hit=traceWorld(a,b);
    assert.equal(hit?.kind,kind);
    assert.equal(strikeWorld(hit,.01,2),1);
    assert.equal(strikeWorld(hit,.01,2),0);
    assert.equal(traceWorld(a,b),null);
    assert.equal(solidHit(a,b),Infinity);
  }
  destroy(v(-41,90,-16),v(-41,80.65,-16),'truck');
  assert.equal(traceWorld(v(-34.8,90,-16),v(-34.8,80.65,-16)).kind,'truck');
  destroy(v(-45,90,5),v(-45,80.2,5),'cargo');
  const gate=ground(-10106,-11743);
  destroy(v(-6,gate+6,-93),v(-6,gate+1.8,-93),'gate');
  const fence=(ground(-10129,-11740.5)+ground(-10133.5,-11739.875))/2;
  destroy(v(-31.25,fence+6,-90.1875),v(-31.25,fence+2.7,-90.1875),'fence');
  destroy(v(-22,103,-48),v(-22,82,-48),'station');
  destroy(v(-55,85,-22),v(-55,71,-22),'workshop');
  destroy(v(-40,105,0),v(30,105,0),'radar');
  assert.ok(lights.visible&&radar.visible);
  const y=ground(-10082,-11725);
  destroy(v(18,y+81,-75),v(18,y+60,-75),'mast');
  assert.ok(!lights.visible&&radar.visible);
  const p=radar.localToWorld(new Vector3(11.94,2.85,36*.071));
  destroy(p,p,'radar');
  assert.ok(!radar.visible);
  update(1,camera);restored();
  update(3,camera);
  assert.ok(!radar.visible&&!lights.visible);
  assert.ok(arrays.every(a=>a.every(Number.isFinite)));
  resetWorld();restored();
  const counts={};
  strikeWorld(v(0,90,0),200,4,null,kind=>counts[kind]=(counts[kind]||0)+1);
  assert.deepEqual(counts,{radar:2,mast:1,station:2,workshop:1,truck:3,cargo:3,fence:97,gate:1});
  resetWorld();restored();
  assert.equal(traceWorld(v(-22,103,-48),v(-22,82,-48)).kind,'station');
});
