import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera} from '../dist/three.module.js';
import {createTerrain,baseGround,ground,damageTerrain,resetTerrain} from '../dist/terrain.js';
import {craterLimit,craterUniforms,stampCrater,craterOffset,seekCraters} from '../dist/craters.js';
import {damageScale} from '../dist/payload.js';
import {fronts} from '../dist/atmosphere.js';

const scene=new Scene(),camera=new PerspectiveCamera(60,1,1,74000);
const plateau={x:2100,y:75,z:-3650},cliff={x:-6000,y:1296,z:-6000};
let terrain,land;
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{
    terrain=createTerrain(scene);
    await terrain.ready;
    land=scene.getObjectByName('Haldor Range');
  }finally{globalThis.fetch=fetch}
});
afterEach(resetTerrain);

const offset=(x,z)=>ground(x,z)-baseGround(x,z);
const strike=(p,store='bomb',time=1)=>damageTerrain(p,(store.startsWith('bomb')?43:16)*damageScale(store),time,store);

// Decode the actual textures bound to the land program, independently of
// the collision lookup. Include the high gutter of the preceding page.
function texel(x,z,px=Math.floor(x/200),pz=Math.floor(z/200)){
  const {craterAtlas,craterPages}=land.material.uniforms;
  const atlas=craterAtlas.value.image;
  const slot=craterPages.value.image.data[(px&511)+(pz&511)*512]-1;
  if(slot<0)return [0,0,0,0];
  const col=(slot%16)*33+(x-px*200)/6.25;
  const row=Math.floor(slot/16)*33+(z-pz*200)/6.25;
  const k=4*(col+row*atlas.width),v=atlas.data;
  return [(v[k]-128)/8,v[k+1]/255,(v[k+2]-128)/96,(v[k+3]-128)/96];
}

test('a flat strike excavates a bowl, throws up a broken lip and grades damage by store',()=>{
  const {x,y,z}=plateau;
  assert.equal(baseGround(x,z),y);
  let last=0;
  for(const store of ['rocketPod','missileLite','missile','missileHeavy','bombLite','bomb','bombGlide','bombHeavy','bombXL']){
    resetTerrain();
    assert.ok(strike(plateau,store));
    const depth=y-ground(x,z);
    assert.ok(depth>last,store+' depth '+depth);
    assert.equal(baseGround(x,z),y);
    assert.ok(texel(x,z)[1]>.99);
    assert.equal(offset(x+100,z),0);
    if(store.startsWith('bomb')){
      const profile=Array.from({length:14},(_,i)=>offset(x+i*6.25,z));
      assert.ok(profile.some(h=>h>.4),store+' missing raised rim');
    }
    last=depth;
  }
});

test('steep negative-coordinate impacts share vertex heights, normals and diagonals across four pages',()=>{
  const {x,y,z}=cliff;
  assert.equal(baseGround(x,z),y);
  assert.ok(baseGround(x+9,z)-baseGround(x-9,z)>30);
  assert.ok(strike(cliff));
  assert.ok(offset(x,z)<-9);
  const hit=texel(x,z);
  for(const i of [x/200-1,x/200])for(const j of [z/200-1,z/200])
    assert.deepEqual(texel(x,z,i,j),hit);
  assert.ok(texel(x-12.5,z)[2]>0);
  assert.ok(texel(x+12.5,z)[2]<0);
  for(let i=-7;i<7;i++)for(let j=-7;j<7;j++){
    const u=x+i*6.25,v=z+j*6.25;
    const origin=texel(u,v)[0],east=texel(u+6.25,v)[0],south=texel(u,v+6.25)[0],far=texel(u+6.25,v+6.25)[0];
    assert.ok(Math.abs(offset(u,v)-origin)<1e-8);
    for(const [a,b] of [[.22,.52],[.4,.6],[.81,.39]]){
      const h=a+b<=1?origin*(1-a-b)+east*a+south*b:far*(a+b-1)+east*(1-b)+south*(1-a);
      assert.ok(Math.abs(offset(u+6.25*a,v+6.25*b)-h)<1e-8);
    }
  }
});

test('the same strike renders on each tier, survives long views and seeks on the flight clock',()=>{
  assert.ok(strike(cliff,'bomb',11));
  const {x,z}=cliff,depth=offset(x,z),map=craterUniforms.craterAtlas.value;
  const draw=(time,distance,quality)=>{
    camera.position.set(x,1420,z+distance);camera.updateMatrixWorld();
    terrain.update(camera,time+300,{...fronts[0],startTime:300},quality);
  };
  const version=map.version;
  for(const tier of [0,1,2])for(const d of [25,6300]){
    draw(12,d,tier);
    assert.equal(offset(x,z),depth);
    assert.equal(land.material.uniforms.craterAtlas.value,map);
    assert.equal(map.version,version);
    assert.equal(texel(x,z)[0],depth);
  }
  assert.match(land.material.vertexShader,/craterHeight\(point\)/);
  assert.match(land.material.fragmentShader,/craterSample\(p\.xz\)/);
  draw(10,500,1);
  assert.equal(offset(x,z),0);
  draw(11,500,1);
  assert.equal(offset(x,z),depth);
  resetTerrain();
  draw(80,30,0);
  assert.equal(offset(x,z),0);
});

test('overlapping impacts stay dry and bounded, protecting water and both airport strips',()=>{
  for(const p of [{x:0,y:0,z:0},{x:2000,y:35,z:1030},{x:3030,y:35,z:-585},
    {...cliff,y:1500},{...cliff,x:NaN},{...cliff,z:Infinity},null])
    assert.equal(strike(p),false);
  assert.equal(damageTerrain(cliff,NaN),false);
  const {x,z}=plateau;
  for(let i=0;i<12;i++){
    assert.ok(strike({x,z,y:ground(x,z)},'bombXL',i));
    assert.ok(offset(x,z)>=-16);
  }
  const edge={x:2740,y:35,z:0};
  assert.ok(strike(edge,'bombXL',13));
  for(let u=2650;u<=2710;u++)assert.equal(offset(u,0),0);
  const sand={x:-1600,y:3,z:-17800};
  assert.ok(strike(sand,'bombXL',14));
  assert.ok(ground(sand.x,sand.z)>0&&ground(sand.x,sand.z)<3);
});

test('overlapping strikes reuse page mappings and restore saturated cuts and gutters on rewind',()=>{
  const {craterPages,craterAtlas}=craterUniforms;
  const hit=(x,time)=>stampCrater(()=>8,{x,y:8+craterOffset(x,0),z:0},65,time,'bomb');
  const surface=()=>Array.from({length:23},(_,i)=>texel(-400+(i-11)*6.25,0));
  assert.ok(hit(-400,1));
  const original=surface(),version=craterPages.value.version,atlas=craterAtlas.value.version;
  assert.ok(hit(-387.5,2));
  const combined=surface();
  assert.notDeepEqual(combined,original);
  assert.equal(craterPages.value.version,version);
  assert.ok(craterAtlas.value.version>atlas);
  for(const [time,expected] of [[1,original],[2,combined],[1,original]]){
    seekCraters(time);
    assert.deepEqual(surface(),expected);
    assert.deepEqual(texel(-400,0,-3,-1),expected[11]);
  }
  assert.ok(hit(-412.5,1.5));
  const branch=surface();
  seekCraters(2);
  assert.deepEqual(surface(),branch);
  assert.notDeepEqual(branch,combined);
});

test('the rolling limit bounds both atlas slots and replay storage after repeated use',()=>{
  const texture=craterUniforms.craterAtlas.value;
  for(let i=1;i<=craterLimit+1;i++){
    assert.ok(stampCrater(()=>150,{x:-400*i,y:150,z:0},86,i,'bombXL'));
    assert.equal(craterUniforms.craterAtlas.value,texture);
  }
  assert.equal(craterOffset(-400,0),0);
  assert.ok(craterOffset(-800,0)<-10);
  assert.ok(craterOffset(-400*(craterLimit+1),0)<-10);
  const ids=new Set(craterUniforms.craterPages.value.image.data);
  assert.equal(ids.size,craterLimit*4+1);
  assert.equal(Math.max(...ids),craterLimit*4);
  assert.ok(texture.image.data.byteLength<1100000);
});

test('the Port road overlay uses the same excavation mask as the terrain below it',()=>{
  const road=scene.getObjectByName('Port road · street detail');
  const {position:p,surface:s}=road.geometry.attributes;
  let hit;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(s.getZ(i)===6&&x<1270&&y>20&&Math.abs(y-baseGround(x,z))<.3){
      hit={x,y,z};break;
    }
  }
  assert.ok(hit&&strike(hit));
  assert.ok(offset(hit.x,hit.z)<-6);
  assert.ok(texel(Math.round(hit.x/6.25)*6.25,Math.round(hit.z/6.25)*6.25)[1]>.9);
  for(const key of ['craterBounds','craterAtlas','craterPages'])
    assert.equal(road.material.uniforms[key],land.material.uniforms[key]);
  // Decks are removed by structural damage. Only the underlying pavement
  // should tear through when the ground below a bridge is excavated.
  assert.match(road.material.fragmentShader,/bool bridge=kind>6\.37&&kind<6\.39;/);
  assert.match(road.material.fragmentShader,/burn=bridge\?0\.:craterSample\(p\.xz\)\.y/);
  assert.match(road.material.fragmentShader,/burn>.*discard/);
});
