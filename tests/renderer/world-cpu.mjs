// Run with node tests/renderer/world-cpu.mjs [dist directory].
// Render preparation only. There is no WebGL submission, rasterization or vsync.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const dist=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../../dist/',import.meta.url);
const load=name=>import(new URL(name+'.js',dist));
const [T,{createTerrain,ground},{fronts},{cascades},{mainViewMask},{buildCrossings}]=
  await Promise.all(['three.module','terrain','atmosphere','cascades','view-culling','crossings'].map(load));
const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
let terrain;
try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
cascades(scene,ground,null);
const crossings=buildCrossings(scene);
const mask=mainViewMask(scene);
const land=scene.getObjectByName('Haldor Range');
const routes=[
  ['glacier',14540,390,2183,-25,.16,169],
  ['alder',-33150,990,-28280,39,.31,203],
  ['ridge',27460,2620,-15356,136,.075,175],
  ['farms',-30400,1280,-30300,165,.42,194],
  ['bend',14244,244,-325,9,.092,172]
];
const count=180,results=[];
const percentile=(xs,p)=>+xs.slice().sort((a,b)=>a-b)[Math.ceil(p*xs.length)-1].toFixed(3);
for(const [id,x,y,z,hdg,tilt,speed] of routes){
  const times=[],transforms=[],masks=[];
  let indices=0,upload=0,visible=0;
  for(let step=-96;step<count;step++){
    const t=Math.max(0,step)/60,angle=hdg*Math.PI/180,travel=(t-1.5)*speed;
    camera.position.set(x+Math.sin(angle)*travel,y,z-Math.cos(angle)*travel);
    camera.rotation.set(-tilt,-angle+.1*Math.sin(1.5*t),.29*Math.sin(1.15*t),'YXZ');
    camera.updateMatrixWorld();
    const begin=performance.now();
    terrain.update(camera,t+12,fronts[0],2,4);
    crossings(camera,t+12);
    const prepared=performance.now();
    mask.begin(camera);
    const masked=performance.now();
    scene.updateMatrixWorld();
    const finish=performance.now();
    if(step>=0){
      times.push(finish-begin);transforms.push(finish-masked);masks.push(masked-prepared);
      indices+=Math.min(land.geometry.drawRange.count,land.geometry.index.count);
      for(const range of land.geometry.index.updateRanges)upload+=range.count*land.geometry.index.array.BYTES_PER_ELEMENT;
      scene.traverseVisible(o=>{if(o.isMesh)visible++});
    }
    mask.end();
    land.geometry.index.clearUpdateRanges();
  }
  results.push({id,medianMs:percentile(times,.5),p95Ms:percentile(times,.95),
    matrixMs:percentile(transforms,.5),maskMs:percentile(masks,.5),indices,upload,visible});
}
console.table(results);
