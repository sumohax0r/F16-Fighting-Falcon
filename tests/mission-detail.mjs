import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {PerspectiveCamera,Scene,Vector3} from '../dist/three.module.js';
import {createSortieLayer} from '../dist/sortie-models.js';
import {storyFrame} from '../dist/story-art.js';
import {verifyFrame} from '../tools/title.mjs';

function triangles(model){
  let count=0;
  model.traverse(o=>{if(o.isMesh)count+=(o.geometry.index??o.geometry.attributes.position).count/3});
  return count;
}

test('a close vehicle cloned from a distant one gets the complete model, including wheels',()=>{
  for(const kind of ['truck','boat','launcher','fighter','beacon','ferry']){
    const scene=new Scene(),layer=createSortieLayer(scene);
    const camera=new PerspectiveCamera(60,16/9,1,40000);
    const a={label:'lead',kind,pos:new Vector3(0,0,-3400)};
    const b={label:'trail',kind,pos:new Vector3(0,0,-30)};
    const draw=()=>layer({time:0},{storyFlight:{actors:[a,b]}},camera,1080);
    draw();
    const [far,near]=scene.children,full=triangles(near);
    assert.ok(triangles(far)<full,kind);
    a.pos.z=-30;b.pos.z=-3400;
    draw();
    assert.equal(triangles(far),full,kind);
    assert.ok(triangles(near)<full,kind);
    camera.fov=1;
    draw();
    assert.equal(triangles(near),full,kind+' at optical zoom');
  }
});

test('the cutter, tug, pilot launch, and buoy each have their own silhouette',()=>{
  const scene=new Scene(),update=createSortieLayer(scene);
  const actors=['North gunboat','Vey cutter','White pennant','Tug','Last buoy'].map((label,i)=>({
    label,pos:new Vector3(),kind:i===4?'beacon':'boat',hostile:!i
  }));
  update({time:0},{storyFlight:{actors}});
  const geometry=scene.children.map(o=>o.children[0].geometry);
  assert.equal(geometry[0],geometry[1]);
  assert.equal(new Set(geometry).size,4);
});

test('opening, closing, cover and inquiry are distinct game frames at delivery resolution',()=>{
  const files=['./story-frames/cover.webp',storyFrame('inquiry')];
  for(let n=1;n<=15;n++)files.push(storyFrame(n),storyFrame(n,true));
  const sizes=new Map(files.map(p=>[p,[2560,1440]]));
  assert.equal(sizes.size,32);
  for(const p of files)verifyFrame(p,readFileSync(new URL('../dist/'+p,import.meta.url)),sizes);
});
