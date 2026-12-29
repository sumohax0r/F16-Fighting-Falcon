import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createTerrain,baseGround} from '../dist/terrain.js';
import {seaDatum} from '../dist/scree.js';
import {crosswindEdge} from '../dist/field.js';
import {nearRoute} from '../dist/regional-roads.js';
import {inCity} from '../dist/skyline-plan.js';
import {onLevee} from '../dist/levee.js';
import {carrier} from '../dist/airfields.js';
import {solidHit} from '../dist/solids.js';
import {damageTrees,resetTrees,traceTrees} from '../dist/blowdown.js';

const scene=new Scene(),camera=new PerspectiveCamera(60,16/9,1,74000);
let terrain;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}
  finally{globalThis.fetch=original}
});

function records(name){
  const {visible,geometry:g}=scene.getObjectByName(name);
  if(!visible)return [];
  const data=g.attributes.root.data.array;
  assert.ok(g.instanceCount*10<data.length,'instance budget exhausted');
  return Array.from({length:g.instanceCount},(_,i)=>data.slice(i*10,i*10+10));
}
function fly(x,z,tx=x,tz=z-1300,quality=2,time=0){
  camera.position.set(x,Math.max(0,baseGround(x,z))+410,z);
  camera.lookAt(tx,Math.max(0,baseGround(tx,tz)),tz);
  camera.updateMatrixWorld();
  terrain.update(camera,time,{},quality);
  return records('River talus');
}

test('fine stone detail shares the terrain maps and a single indexed batch',()=>{
  const batches=[];
  scene.traverse(o=>{if(o.material?.defines?.TALUS)batches.push(o)});
  assert.equal(batches.length,1);
  const [{geometry,material}]=batches;
  assert.equal(geometry.attributes.root.data.stride,10);
  assert.equal(geometry.attributes.position.count,21);
  assert.equal(geometry.index.count,33*3);
  const land=scene.getObjectByName('Haldor Range').material;
  for(const map of ['graniteMap','earth'])assert.equal(material.uniforms[map],land.uniforms[map]);
  // Three projections and one weathering sample, including the near finish.
  const main=material.fragmentShader.slice(material.fragmentShader.lastIndexOf('void main('));
  const taps=Array.from(main.matchAll(/\btexture(?:2D|Lod|Grad)?\s*\(\s*(\w+)/g),m=>m[1]);
  assert.deepEqual(taps.sort(),['earth','graniteMap','graniteMap','graniteMap']);
});

test('groves and rocks disappear over open ocean and return at the original coast',()=>{
  const x=-25310,z=-23700;
  const coast=fly(x,z);
  assert.ok(coast.length&&records('Coastal forest').length&&records('Distant groves').length);
  for(const [dx,dz] of [[102400,0],[0,-102400]]){
    assert.deepEqual(fly(x+dx,z+dz),[]);
    for(const name of ['Coastal forest','Distant groves','Forest shadows'])assert.deepEqual(records(name),[]);
  }
  assert.deepEqual(fly(x,z),coast);
});

test('Alder and Sable have broken tidelines, chips and upland slabs clear of roads and roofs',()=>{
  for(const rows of [fly(-31000,-29250,-29700,-26900),fly(-25310,-23700)]){
    assert.ok(rows.filter(r=>r[1]<12).length>10,'bank outcrops');
    assert.ok(rows.filter(r=>r[1]>30).length>10,'inland stones');
    assert.ok(rows.some(r=>r[3]>=8)&&rows.some(r=>r[3]<=2),'mixed sizes');
    for(const [x,y,z,w,h,d,,datum,dx,dz] of rows){
      assert.equal(datum,seaDatum);
      assert.ok(Math.abs(baseGround(x,z)-y)<.02,'floating slab');
      assert.ok(w>0&&w<=16&&d<=1.15*w&&h<=1.2*w&&dx*dx+dz*dz<=2.951);
      assert.ok(!nearRoute(x,z,w)&&!inCity(x,z,w)&&!onLevee(x,z,w));
    }
  }
  const trunks=records('Coastal forest');
  const rows=records('River talus');
  for(const [x,,z,w,,d,angle] of rows.filter(r=>r[3]>4)){
    const c=Math.cos(angle),s=Math.sin(angle);
    for(const tree of trunks){
      const dx=tree[0]-x,dz=tree[2]-z;
      if(Math.abs(dx)>24||Math.abs(dz)>24)continue;
      assert.ok(((dx*c+dz*s)/w)**2+((dz*c-dx*s)/d)**2>=1,'trunk rooted in cap');
    }
  }
});

test('same near stones on every tier, intact after a cold revisit and reversible after a strike',()=>{
  const site=[-25310,-23700,-25310,-25000];
  const high=fly(...site);
  const near=high.filter(([x,y,z])=>camera.position.distanceTo(new Vector3(x,y,z))<750);
  assert.ok(near.length>5);
  for(const level of [0,1]){
    const reduced=new Set(fly(...site,level).map(r=>r.join()));
    assert.ok(reduced.size<high.length);
    for(const row of near)assert.ok(reduced.has(row.join()),'changed near silhouette');
  }
  for(const [x,z] of [[26000,-39000],[-20000,20900],[31000,15000]]){
    const rows=fly(x,z);
    assert.ok(rows.length>20);
    const boulder=rows.find(r=>r[3]>6&&r[1]>0);
    const top=new Vector3(boulder[0],boulder[1]+.5*boulder[4],boulder[2]);
    assert.equal(solidHit(top,top),0);
  }
  assert.deepEqual(fly(...site),high);
  const block=high.find(r=>r[3]>5.5&&r[1]>1&&r[4]>3);
  const point=new Vector3(block[0],block[1]+.62*block[4],block[2]);
  assert.equal(traceTrees(point,point)?.kind,'rock');
  damageTrees(point,2*block[3],1,baseGround);
  assert.ok(!fly(...site,2,1).some(r=>r.join()===block.join()));
  assert.deepEqual(fly(...site),high);
  resetTrees();
});

test('runways and carrier approaches stay clear',()=>{
  for(const [x,,z,w] of fly(2000,0)){
    assert.ok(crosswindEdge(x,z)>w+90);
    assert.ok(Math.abs(x-2000)>685+w||Math.abs(z)>2110+w);
  }
  for(const [x,,z,w] of fly(carrier.x,carrier.z)){
    assert.ok(Math.abs(x-carrier.x)>90+w||Math.abs(z-carrier.z)>340+w);
  }
});
