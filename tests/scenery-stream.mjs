import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {scenerySites} from '../dist/scenery-sites.js';
import {canyon,gateHalfWidth,points,along,direction,length} from '../dist/pass.js';
import {titleShot} from '../dist/portrait.js';
import {createSceneryStream} from '../dist/scenery-stream.js';
import {inputs} from '../tools/title.mjs';

const alder=scenerySites.find(s=>s.name==='alder'),glacier=scenerySites.find(s=>s.name==='glacier');
const pageSide=256+2*4,pageBytes=pageSide**2*4;
const pixels=new Uint8Array(pageBytes).fill(137);
const largePixels=new Uint8Array(4*pageBytes).fill(83);
const tile=(site,level=0,x=0,z=0)=>`scenery/v1/${site.name}/${level}-${x}-${z}.webp`;

// Keep the request schedule deterministic, including late results from a
// decoder that already started before the fetch was aborted.
function flightTest(t,load=async(path,signal,side)=>side===528?largePixels:pixels){
  const requests=[],camera=new PerspectiveCamera(65,16/9,1,85000);
  const stream=createSceneryStream({load(path,signal,side,sourceSide){
    requests.push({path,signal,side,sourceSide});
    return load(path,signal,side,sourceSide);
  }});
  t.after(()=>stream.dispose());
  let now=0;
  async function fly(site,{x=0,z=0,y=450,speed=0,dx=0,dz=-1,tier=4,frames=1,dt=1/60}={}){
    const pos=new Vector3(site.x+x,y,site.z+z);
    const forward=new Vector3(dx,0,dz).normalize();
    camera.position.copy(pos);
    camera.lookAt(pos.clone().add(forward));
    camera.updateMatrixWorld();
    for(let i=0;i<frames;i++){
      stream.update(camera,now,tier,{pos,forward,speed});
      now+=dt;
      await tick();
    }
    return stream.stats();
  }
  return {requests,stream,fly,paths:()=>requests.map(r=>r.path)};
}

test('the lowest tier and distant flights start without extra scenery transfers',async t=>{
  const {fly,paths,stream}=flightTest(t);
  const {f}=titleShot();
  await fly(f.pos,{dx:f.forward.x,dz:f.forward.z,speed:f.speed,frames:30});
  await fly(alder,{tier:0,frames:30});
  await fly({x:20000,z:28000},{speed:300,frames:30});
  assert.deepEqual(paths(),[]);
  assert.equal(stream.uniforms.sceneryTiles.value.image.data.byteLength,4);
  const coarse=await fly(alder,{tier:1,frames:30});
  assert.deepEqual(paths(),[tile(alder)]);
  assert.deepEqual(coarse.resident,[tile(alder)]);
  assert.equal(coarse.poolBytes,pageBytes);
  const medium=await fly(alder,{tier:2,frames:30});
  assert.deepEqual(medium.levels,[1,4,0]);
  assert.equal(paths().length,5);
  assert.equal(medium.poolBytes,5*pageBytes);
});

test('quality promotion preserves resident data and re-uploads existing layers into the new pool',async t=>{
  const {fly,stream}=flightTest(t);
  await fly(alder,{tier:2,frames:30});
  const first=stream.uniforms.sceneryTiles.value;
  const before=first.image.data.slice();
  first.clearLayerUpdates();
  await fly(alder,{tier:4,frames:4});
  const next=stream.uniforms.sceneryTiles.value;
  assert.equal(next.image.depth,17);
  assert.deepEqual(next.image.data.subarray(0,before.length),before);
  for(let i=0;i<5;i++)assert.ok(next.layerUpdates.has(i),'the replacement texture must receive old layers');
  await fly(alder,{tier:1,frames:30});
  assert.equal(stream.uniforms.sceneryTiles.value,next,'avoid repeated allocation on quality changes');
});

test('a steady view streams the overview first, refines gradually and stops fetching',async t=>{
  const {fly,paths,stream}=flightTest(t);
  let prev=0;
  for(let i=0;i<55;i++){
    const state=await fly(alder);
    const texture=stream.uniforms.sceneryTiles.value;
    const layers=texture.layerUpdates;
    assert.equal(layers.size,state.resident.length-prev);
    assert.ok(layers.size<=1,'only one texture page may upload per frame');
    for(const slot of layers){
      const {data,width,height,depth}=texture.image;
      assert.deepEqual([width,height,depth],[pageSide,pageSide,state.capacity]);
      assert.ok(data.byteLength<=17*pageBytes);
      assert.deepEqual(data.subarray(slot*pageBytes,(slot+1)*pageBytes),pixels);
    }
    texture.clearLayerUpdates(); // WebGLRenderer consumes these after each draw.
    assert.ok(state.pending+state.ready<=2);
    prev=state.resident.length;
  }
  const seen=paths();
  assert.equal(seen[0],tile(alder));
  assert.equal(new Set(seen).size,seen.length);
  assert.ok(seen.some(path=>path.includes('/2-')));
  const settled=await fly(alder,{frames:240});
  assert.deepEqual(paths(),seen);
  assert.equal(settled.pending,0);
  assert.ok(settled.resident.includes(tile(alder)));
});

test('a partially loaded edge fades to the parent, then opens as its neighbour arrives',async t=>{
  const neighbour=Promise.withResolvers();
  const late=tile(glacier,2,2,1);
  const {fly,stream}=flightTest(t,(path,signal,side)=>path===late?
    neighbour.promise:Promise.resolve(side===528?largePixels:pixels));
  const table=stream.uniforms.sceneryPages.value,edges=stream.uniforms.sceneryEdges.value;
  const sides=stream.uniforms.scenerySides.value;
  // Level 2 follows the overview and four level 1 pages. The neighbouring
  // cells straddle the x seam between (1,1) and (2,1).
  const left=5+4+1,right=left+1;
  const corner=()=>[edges[4*left+3],edges[4*right+1],edges[4*(left+4)+2],edges[4*(right+4)]];
  await fly(glacier,{frames:70});
  assert.equal(table[1],1);
  assert.equal(table[2*left+1],1);
  assert.equal(table[2*right+1],0);
  assert.equal(sides[4*left+2],0);
  assert.deepEqual(corner(),[0,0,0,0]);
  neighbour.resolve(largePixels);
  await tick();
  await fly(glacier,{frames:10});
  assert.ok(table[2*right+1]>0&&table[2*right+1]<1);
  assert.equal(sides[4*left+2],table[2*right+1]);
  assert.deepEqual(corner(),new Array(4).fill(table[2*right+1]));
  await fly(glacier,{frames:30});
  assert.deepEqual(corner(),[1,1,1,1]);
  assert.equal(sides[4*left+2],1,'an absent upper neighbour must not dim the entire right edge');
  assert.equal(sides[4*right],sides[4*left+2]);
  await fly(glacier,{tier:1,frames:60});
  assert.equal(table[1],1);
  assert.equal(table[2*left+1],0);
  await fly(glacier,{tier:0});
  assert.equal(table[1],0);
});

test('a jet approaching Port Alder requests the overview before an outbound jet at the same range',async t=>{
  const {fly,paths}=flightTest(t);
  const route={x:-22100,y:2000,speed:350,dz:0,frames:12};
  await fly(alder,{...route,dx:-1});
  assert.deepEqual(paths(),[]);
  await fly(alder,{...route,dx:1});
  assert.deepEqual(paths(),[tile(alder)]);
});

test('crossing the whole site replaces detail while retaining the fallback levels',async t=>{
  const {fly,paths}=flightTest(t);
  for(let z=0;z<4;z++)for(let x=0;x<4;x++){
    const state=await fly(alder,{x:(x-1.5)*alder.size/4,z:(z-1.5)*alder.size/4,frames:36});
    assert.ok(state.resident.includes(tile(alder,2,x,z)),`missing level 2 page (${x},${z})`);
    assert.deepEqual(state.levels.slice(0,2),[1,4]);
    assert.ok(state.bytes>0&&state.bytes<=17*pageBytes);
    assert.ok(state.resident.length<=state.capacity&&state.capacity<=17);
    assert.equal(new Set(state.resident).size,state.resident.length);
  }
  assert.equal(new Set(paths()).size,21);
  assert.equal(paths().filter(path=>!path.includes('/2-')).length,5);
});

test('all sixteen Glacier Pass gates and the river between them lie inside the high-resolution survey',async t=>{
  const margin=(x,z)=>glacier.size/2-Math.max(Math.abs(x-glacier.x),Math.abs(z-glacier.z));
  assert.equal(canyon.length,16);
  for(const [i,[x,,z]] of canyon.entries()){
    assert.ok(margin(x,z)-gateHalfWidth>=2500,`survey boundary too close to gate ${i+1}`);
  }
  for(const [x,z] of points)assert.ok(margin(x,z)>=2500);

  // Advance one 40 m river interval each sample. New pages should arrive
  // before the jet needs them, including the switchbacks beyond gate ten.
  const {fly,requests}=flightTest(t);
  const entry=direction(0),step=glacier.size/4;
  await fly(along(0),{speed:200,dx:entry.x,dz:entry.z,frames:25});
  for(let s=0;s<=length;s+=40){
    const pos=along(s),fwd=direction(s);
    const state=await fly(pos,{speed:200,dt:.2,dx:fwd.x,dz:fwd.z});
    // Verify every page intersecting the unblended 2.25 km detail zone,
    // including neighbours across an edge before the jet crosses it.
    for(let x=0;x<4;x++)for(let z=0;z<4;z++){
      const dx=Math.max(0,Math.abs(pos.x-glacier.x-(x-1.5)*step)-step/2);
      const dz=Math.max(0,Math.abs(pos.z-glacier.z-(z-1.5)*step)-step/2);
      if(Math.hypot(dx,dz)>=2250)continue;
      const cell=tile(glacier,2,x,z);
      assert.ok(state.resident.includes(cell),`missing ${cell} at ${s} m`);
    }
    assert.ok(state.poolBytes<=10*largePixels.byteLength);
    assert.ok(state.pending+state.ready<=2);
  }
  assert.ok(requests.every(r=>r.side===528&&r.sourceSide===528));
});

test('Glacier scales 528 px transfers into a compact pool on lower tiers',async t=>{
  const {fly,requests,stream}=flightTest(t);
  const medium=await fly(glacier,{tier:2,frames:30});
  assert.deepEqual(medium.levels,[1,4,0]);
  assert.equal(medium.poolBytes,5*pageBytes);
  assert.ok(requests.every(r=>r.side===264&&r.sourceSide===528));
  const high=await fly(glacier,{tier:3,frames:30});
  assert.ok(high.levels[2]>0);
  assert.equal(high.poolBytes,10*largePixels.byteLength);
  assert.equal(stream.uniforms.sceneryTiles.value.image.width,528);
});

test('crossing the shortest gap between the two surveys never cycles their pools',async t=>{
  // The five-second prediction can enter one catchment while the camera
  // is still within sight of the other. Check both directions at 875 kt.
  const corner=(site,sign)=>({x:site.x+sign*site.size/2,z:site.z+sign*site.size/2});
  for(const [start,end,sign] of [[alder,glacier,1],[glacier,alder,-1]]){
    const {fly,paths}=flightTest(t);
    const a=corner(start,sign),b=corner(end,-sign);
    const gap=Math.hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/gap,dz=(b.z-a.z)/gap;
    for(let d=-3000;d<gap+3000;d+=90){
      const state=await fly(a,{x:d*dx,z:d*dz,speed:450,dx,dz,dt:.2});
      assert.ok(state.poolBytes<=10*largePixels.byteLength);
      assert.ok(new Set(state.resident.map(p=>p.split('/')[2])).size<=1);
    }
    const seen=paths();
    assert.deepEqual(seen.filter(p=>p.endsWith('/0-0-0.webp')),[tile(start),tile(end)]);
    assert.equal(new Set(seen).size,seen.length,'a direct transit should not reload pages');
  }
});

test('teleporting and disposing abort requests and discard already decoding pages',async t=>{
  let slow=Promise.withResolvers();
  const {fly,stream,requests}=flightTest(t,()=>slow.promise);
  await fly(glacier,{frames:20});
  const first=requests.slice();
  assert.ok(first.length>0&&first.length<=2);
  await fly(alder,{frames:20});
  assert.ok(first.every(r=>r.signal.aborted));
  assert.ok(requests.some(r=>r.path===tile(alder)));
  slow.resolve(pixels);
  await tick();
  const state=await fly(alder,{frames:36});
  assert.ok(state.resident.includes(tile(alder)));
  assert.ok(state.resident.every(path=>!path.includes('/glacier/')));
  slow=Promise.withResolvers();
  await fly(glacier);
  const inflight=requests.filter(r=>!r.signal.aborted&&r.path.includes('/glacier/'));
  assert.ok(inflight.length);
  stream.dispose();
  assert.ok(inflight.every(r=>r.signal.aborted));
  slow.resolve(pixels);
  await tick();
  assert.equal(stream.stats().pending,0);
});

test('a failed or truncated transfer waits before retry and never displaces the coarser page',async t=>{
  let broken=true;
  const {fly,paths}=flightTest(t,async path=>{
    if(broken&&path.includes('/2-')){
      if(path.includes('/2-1-'))return pixels.subarray(0,4);
      throw Error('temporarily unavailable');
    }
    return largePixels;
  });
  const fallback=await fly(glacier,{frames:100});
  assert.deepEqual(fallback.levels,[1,4,0]);
  const failed=paths().filter(p=>p.includes('/2-'));
  assert.ok(failed.some(p=>p.includes('/2-1-'))&&failed.some(p=>!p.includes('/2-1-')));
  assert.equal(new Set(failed).size,failed.length,'retries should back off');
  broken=false;
  const recovered=await fly(glacier,{frames:150});
  assert.ok(recovered.levels[2]>0);
  assert.equal(paths().filter(p=>!p.includes('/2-')).length,5);
});

test('missing revision after a live patch leaves the ordinary terrain usable',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
  const stream=createSceneryStream({enabled:true});
  t.after(()=>stream.dispose());
  for(let i=0;i<90;i++){
    stream.update({position:glacier},i/60,4);
    await tick();
  }
  assert.equal(fetch.mock.callCount(),1);
  const [url,options]=fetch.mock.calls[0].arguments;
  assert.equal(url.href,new URL('../dist/'+tile(glacier),import.meta.url).href);
  assert.equal(options.priority,'low');
  assert.equal(stream.uniforms.sceneryPages.value[1],0);
  assert.equal(stream.uniforms.sceneryTiles.value.image.data.byteLength,4);
  assert.equal(stream.stats().pending,0);
});

test('still capture can wait for sharp imagery without advancing the flight or cancelling a slow transfer',async t=>{
  const decoder=Promise.withResolvers();
  const {fly,stream,requests}=flightTest(t,()=>decoder.promise);
  await fly(glacier);
  const preview=await stream.settle({timeout:10});
  assert.equal(preview.pending,1);
  assert.equal(requests[0].signal.aborted,false);
  decoder.resolve(largePixels);
  const final=await stream.settle();
  assert.equal(final.pending+final.ready,0);
  assert.ok(final.levels[2]>0);
  assert.equal(stream.uniforms.sceneryPages.value[1],1);
});

// Dynamic URLs cannot be checked by the static import graph at build time.
// Check case, transport format and both gutters even on case-insensitive disks.
test('the capture server can serve every padded WebP in both pyramids',()=>{
  const files=inputs();
  for(const site of scenerySites)for(let l=0;l<3;l++)for(let x=0;x<2**l;x++)for(let z=0;z<2**l;z++){
    const path='dist/'+tile(site,l,x,z);
    const b=files.get(path);
    assert.ok(b,path);
    assert.equal(b.toString('ascii',0,4),'RIFF',path);
    assert.equal(b.readUInt32LE(4)+8,b.length,path);
    assert.equal(b.toString('ascii',8,12),'WEBP',path);
    const format=b.toString('ascii',12,16);
    assert.ok(['VP8X','VP8L','VP8 '].includes(format),path);
    const dimensions=format==='VP8X'?[1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)]:
      format==='VP8L'?[1+(b.readUInt16LE(21)&16383),1+((b.readUInt32LE(21)>>>14)&16383)]:
      [b.readUInt16LE(26)&16383,b.readUInt16LE(28)&16383];
    const side=site.tileSize+site.tileSize/32;
    assert.deepEqual(dimensions,[side,side],path);
  }
});
