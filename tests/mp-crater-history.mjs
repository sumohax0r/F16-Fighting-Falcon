import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera,Scene,RedFormat,RGFormat} from '../dist/three.module.js';
import {craterLimit,craterOffset,craterRevision,craterUniforms,seekCraters,setMatchCraters,stampCrater} from '../dist/craters.js';
import {createTerrain,resetTerrain} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';

afterEach(resetTerrain);
const {craterAtlas,craterPages}=craterUniforms;
const flat=()=>100;
function strike(x,z,time,blast=24){
  const y=flat()+craterOffset(x,z);
  assert.ok(stampCrater(flat,{x,y,z},blast,time,'bomb'));
}

// Decode the uploaded slot and all four channels independently of terrain
// collision. A point on a page corner has three extra copies for filtering.
function texel(x,z,i=Math.floor(x/200),j=Math.floor(z/200)){
  const {data}=craterPages.value.image;
  const key=(i&511)+512*(j&511);
  const id=craterPages.value.format===RedFormat?data[key]:data[2*key]+256*data[2*key+1];
  if(!id)return null;
  const atlas=craterAtlas.value.image;
  const col=(id-1)%16*33+(x-i*200)/6.25;
  const row=Math.floor((id-1)/16)*33+(z-j*200)/6.25;
  const k=(col+row*atlas.width)*4;
  assert.ok(k>=0&&k+4<=atlas.data.length);
  return Array.from(atlas.data.subarray(k,k+4));
}
function profile(x,z){
  const result=[];
  for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++){
    const u=x+i*6.25,v=z+j*6.25;
    const pixel=texel(u,v);
    assert.equal((pixel[0]-128)/8,craterOffset(u,v));
    result.push(pixel);
  }
  for(const i of [x/200-1,x/200])for(const j of [z/200-1,z/200])
    assert.deepEqual(texel(x,z,i,j),texel(x,z));
  return result;
}

test('match cuts outlive solo history and flight clock resets without changing surface detail',()=>{
  const x=-8000,z=-6000;
  strike(x,z,400,43);
  strike(x+12.5,z,401);
  const expected=profile(x,z);
  setMatchCraters(true);
  assert.equal(craterOffset(x,z),0);
  strike(x,z,400,43);
  strike(x+12.5,z,401);
  const original=craterAtlas.value;
  for(let n=1;n<=craterLimit+10;n++)strike(x+400*n,z,401+n);
  assert.equal(craterPages.value.format,RGFormat);
  assert.notEqual(craterAtlas.value,original);
  assert.deepEqual(profile(x,z),expected);
  assert.ok(texel(x+400*(craterLimit+10),z)[0]<128);
  const revision=craterRevision;
  setMatchCraters(true);
  seekCraters(0);
  assert.equal(craterRevision,revision);
  assert.deepEqual(profile(x,z),expected);

  resetTerrain();
  assert.equal(craterPages.value.format,RedFormat);
  assert.equal(craterAtlas.value.image.data.byteLength,original.image.data.byteLength);
  assert.equal(craterOffset(x,z),0);
  strike(x,z,2);
  seekCraters(1);
  assert.equal(craterOffset(x,z),0);
  seekCraters(2);
  assert.ok(craterOffset(x,z)<0);
});

test('over a thousand scattered hits retain off-camera collisions and reload the same craters on approach',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(60,1,1,74000);
  const fetch=globalThis.fetch;
  let terrain;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{
    terrain=createTerrain(scene);
    await terrain.ready;
  }finally{globalThis.fetch=fetch}
  const land=scene.getObjectByName('Haldor Range').material.uniforms;
  const road=scene.getObjectByName('Port road · street detail').material.uniforms;
  function view(x,z){
    camera.position.set(x,500,z);
    camera.updateMatrixWorld();
    terrain.update(camera,3,fronts[0],0);
  }
  const x=-18000,z=-14000;
  strike(x,z,1);
  strike(x+12.5,z,2000);
  const combined=profile(x,z);
  setMatchCraters(true);
  strike(x,z,1);
  const first=profile(x,z),depth=craterOffset(x,z);
  const far=[];
  for(let n=0;n<1100;n++){
    const u=10100+n%40*200,v=10100+Math.floor(n/40)*200;
    strike(u,v,n+2);
    far.push([u,v,craterOffset(u,v)]);
  }
  view(10100,10100);
  assert.equal(texel(x,z),null);
  assert.equal(craterOffset(x,z),depth);
  const atlas=craterAtlas.value;
  assert.ok(atlas.image.data.byteLength<=4*1024*1024);
  for(const material of [land,road]){
    assert.equal(material.craterPages.value,craterPages.value);
    assert.equal(material.craterAtlas.value,atlas);
  }
  const version=atlas.version,revision=craterRevision;
  view(10112,10120);
  assert.equal(atlas.version,version);
  view(x,z);
  assert.equal(craterRevision,revision);
  assert.deepEqual(profile(x,z),first);
  view(10100,10100);
  assert.equal(texel(x,z),null);
  strike(x+12.5,z,2000);
  view(x,z);
  assert.deepEqual(profile(x,z),combined);
  assert.equal(craterAtlas.value,atlas);
  for(const [u,v,h] of far)assert.equal(craterOffset(u,v),h);
  const [u,v,h]=far.at(-1);
  view(u,v);
  assert.equal((texel(u,v)[0]-128)/8,h);
  assert.equal(craterAtlas.value,atlas);
});
