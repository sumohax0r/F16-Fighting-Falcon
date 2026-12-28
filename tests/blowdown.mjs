import {Flight} from '../dist/flight.js';
import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {solidHit} from '../dist/solids.js';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createTerrain,ground,damageTerrain,resetTerrain} from '../dist/terrain.js';
import {traceScenery,damageScenery,resetScenery} from '../dist/settlements.js';

const scene=new Scene(),camera=new PerspectiveCamera(70,16/9,1,70000);
let terrain;
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=fetch}
});
afterEach(()=>{resetScenery();resetTerrain()});

const root=(x,z)=>new Vector3(x,ground(x,z),z);
const drop=(x,z)=>traceScenery(root(x,z).add(new Vector3(0,65,0)),root(x,z));
function look(point,time,quality=1,distance=120){
  camera.position.copy(point).add(new Vector3(0,distance*.5,distance));
  camera.lookAt(point);camera.updateMatrixWorld();
  // Formation and flight may use different starting instants in the
  // weather field. Damage must always seek on the actual flight clock.
  terrain.update(camera,time+39,{startTime:39},quality);
}
function stand(p,radius,kind='Coastal forest'){
  const geometry=scene.getObjectByName(kind).geometry;
  const data=geometry.attributes.root.data.array,trees=[];
  for(let i=0;i<geometry.instanceCount*10;i+=10){
    if((data[i]-p.x)**2+(data[i+1]-p.y)**2+(data[i+2]-p.z)**2<=radius**2)
      trees.push(data.slice(i,i+10));
  }
  return trees;
}

test('a blast at four forest tile corners clears crowns, branches, shadows and long-range groves',()=>{
  const p=root(3168,864);
  look(p,0);
  const before=stand(p,38);
  assert.ok(before.length>50);
  assert.equal(new Set(before.map(([x,,z])=>Math.floor(x/144)+','+Math.floor(z/144))).size,4);
  const [x,,z]=before[0];
  assert.equal(drop(x,z)?.kind,'tree');
  look(p,0,1,1450);
  const groves=stand(p,38,'Distant groves');
  assert.ok(groves.length>1);
  assert.equal(damageScenery(p.clone().setY(p.y+110),43,1),0);
  assert.ok(damageScenery(p,43,2)>=before.length);
  assert.equal(damageScenery(p,43,2),0);
  assert.equal(drop(x,z),null);
  const debris=scene.getObjectByName('Broken timber');
  assert.ok(debris.geometry.instanceCount>=before.length);
  look(p,3,1,1450);
  assert.deepEqual(stand(p,38,'Distant groves'),[]);
  look(p,3);
  assert.equal(debris.material.uniforms.elapsed.value,1);
  for(const kind of ['Coastal forest','Near branches','Forest shadows']){
    assert.deepEqual(stand(p,38,kind),[]);
    assert.ok(stand(p,120,kind).length>0);
  }
  look(p,0);
  assert.deepEqual(stand(p,38),before);
  assert.equal(drop(x,z)?.kind,'tree');
  assert.equal(debris.visible,false);
  look(p,0,1,1450);
  assert.deepEqual(stand(p,38,'Distant groves'),groves);
});

test('overlapping off-camera strikes survive eviction, quality changes and independent rewind',()=>{
  const p=root(3168,864),q=root(3214,864);
  look(root(14500,-5100),0,0);
  assert.ok(damageScenery(p,43,2));
  look(p,3);const remaining=stand(q,28);
  assert.ok(remaining.length>5);
  assert.ok(damageScenery(q,43,4));
  scene.userData.crossingLayouts=[];
  look(p,5,2);
  assert.deepEqual(stand(q,28),[]);
  assert.deepEqual(stand(p,38),[]);
  look(p,3,0);
  assert.deepEqual(stand(q,28),remaining);
  assert.deepEqual(stand(p,38),[]);
  look(p,5);
  assert.deepEqual(stand(q,28),[]);
  resetScenery();
  look(p,5);
  assert.ok(stand(p,38).length>50);
  assert.ok(!scene.getObjectByName('Broken timber'));
});

test('a single house strike fells garden trees and throws roof slabs that replay precisely',()=>{
  const p=root(1160,930);
  look(p,0);
  const trees=stand(p,34),roof=drop(p.x,p.z);
  assert.ok(trees.length);assert.equal(roof.kind,'house');
  damageTerrain(roof,43,2);
  assert.ok(damageScenery(roof,43,2)>trees.length);
  look(p,2.5);
  assert.deepEqual(stand(p,34),[]);
  assert.equal(drop(p.x,p.z),null);
  const rubble=scene.getObjectByName('Scorched lots'),pos=rubble.geometry.attributes.position;
  const airborne=pos.array.slice();
  assert.ok(airborne.every(Number.isFinite));
  look(p,4);assert.notDeepEqual(pos.array,airborne);
  look(p,1);
  assert.equal(rubble.visible,false);
  assert.equal(drop(p.x,p.z)?.kind,'house');
  assert.deepEqual(stand(p,34),trees);
  look(p,2.5);assert.deepEqual(pos.array,airborne);
  look(p,20);const settled=pos.version;
  look(p,40);assert.equal(pos.version,settled);
});

test('sweeps share the standing, broken and rewound forest with the renderer',()=>{
  const p=root(3168,864);
  look(p,0);
  const [x,y,z,h]=stand(p,18).sort((a,b)=>b[3]-a[3])[0];
  const crown=new Vector3(x,y+h*.56,z);
  const a=crown.clone().setY(y+65),b=crown.clone().setY(y+4);
  const hit=solidHit(a,b);
  assert.ok(hit>0&&hit<1);
  assert.ok(solidHit(a,b,1)<hit);
  assert.equal(solidHit(crown,crown),0);
  damageScenery(p,43,2);
  look(p,10);
  assert.equal(solidHit(a,b),Infinity);
  const stump=new Vector3(x,ground(x,z)+.03,z);
  assert.equal(solidHit(stump,stump,.1),0);
  look(p,1);
  assert.equal(solidHit(a,b),hit);
});

test('a fast dive into a rendered treetop stops above the ground across frame rates',()=>{
  const p=root(3168,864);
  look(p,0);
  const [x,y,z,h]=stand(p,28).sort((a,b)=>b[3]-a[3])[0];
  for(const rate of [30,120,240]){
    const f=new Flight({pos:[x,y+h+30,z],pitch:-90,speed:510,throttle:.89},ground,()=>{});
    for(let i=0;i<rate&&!f.crashed;i++)f.step(1/rate,{},false);
    assert.ok(f.crashed);
    assert.match(f.failure,/tree/);
    assert.ok(f.pos.y>y+h*.83);
  }
});
