import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {along,passFloor} from '../dist/pass.js';
import {cascades,waterfallSpray} from '../dist/cascades.js';

const stations=[10800,24470];
const scene=new Scene();
let update;
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=fetch}
  update=cascades(scene,ground,null);
});

test('a fast pass crosses a smooth local mist plume at every waterfall',()=>{
  update(0,{storm:0});
  for(const s of stations){
    const p=along(s),floor=passFloor(s),normal=waterfallSpray(p);
    assert.ok(normal>.06&&normal<.32,'light mist at flight height '+s);
    p.y=floor+15;
    assert.ok(waterfallSpray(p)>.6,'heavy spray over pool '+s);
    p.y=floor+200;
    assert.equal(waterfallSpray(p),0);
    let last=0,contact=0;
    for(let dx=-180;dx<=180;dx+=4){
      const wet=waterfallSpray(along(s+dx));
      assert.ok(Math.abs(wet-last)<.04,'continuous crossing '+s);
      if(wet>0)contact+=4;
      last=wet;
    }
    assert.ok(contact>=100&&contact<230);
    assert.equal(last,0);
  }
});

test('heavy spray follows the actual sheet and stops above its crest',()=>{
  const water=scene.children.filter(mesh=>mesh.name==='Glacier spillway');
  assert.equal(water.length,stations.length);
  for(const [i,mesh] of water.entries()){
    const {position,bed,flow}=mesh.geometry.attributes;
    const p=new Vector3(),target=passFloor(stations[i])+109;
    let best=Infinity;
    for(let j=0;j<position.count&&bed.getW(j)===0;j++){
      const dy=Math.abs(position.getY(j)-target);
      if(flow.getX(j)===.5&&dy<best){best=dy;p.fromBufferAttribute(position,j)}
    }
    assert.ok(best<10);
    assert.ok(waterfallSpray(p)>.85);
    mesh.geometry.computeBoundingBox();
    p.y=mesh.geometry.boundingBox.max.y+50;
    assert.equal(waterfallSpray(p),0);
  }
});

test('wind changes local exposure reproducibly during replay',()=>{
  const p=along(24470);
  update(1,{storm:0});
  const clear=waterfallSpray(p);
  update(3,{storm:1});
  assert.ok(Math.abs(clear-waterfallSpray(p))>.01);
  update(1,{storm:0});
  assert.equal(waterfallSpray(p),clear);
});

test('foam and spray share the weather volume within the original draw budget',()=>{
  const sheets=scene.children.filter(mesh=>mesh.name==='Glacier spillway');
  const plumes=scene.children.filter(mesh=>mesh.name==='Waterfall spray');
  assert.equal(sheets.length,stations.length);
  assert.equal(plumes.length,stations.length);
  const water=sheets[0].material,air=plumes[0].material;
  assert.equal(water.uniforms.noise,air.uniforms.noise);
  assert.ok(water.forceSinglePass);
  for(const [meshes,material,reads] of [[sheets,water,8],[plumes,air,2]]){
    assert.ok(meshes.every(mesh=>mesh.material===material));
    const shader=material.vertexShader+material.fragmentShader;
    assert.equal(shader.match(/uniform\s+sampler\w+/g)?.length,1);
    assert.ok((shader.match(/\btexture\w*\s*\(/g)?.length||0)<=reads);
  }
});

test('the foam grid follows the wetted margin at both banks',()=>{
  for(const {geometry} of scene.children.filter(mesh=>mesh.name==='Glacier spillway')){
    const {bed}=geometry.attributes;
    let dry=0,margin=0,pool=0;
    for(let i=0;i<bed.count;i++)if(bed.getW(i)===2){
      const wet=bed.getZ(i);
      assert.ok(wet>=0&&wet<=1);
      if(wet===0)dry++;
      else if(wet===1)pool++;
      else margin++;
    }
    assert.ok(dry&&margin&&pool,'the foam grid crosses the wetted bank');
  }
});
