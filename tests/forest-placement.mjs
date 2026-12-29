import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {solidHit} from '../dist/solids.js';
import {Vector3,Scene,PerspectiveCamera} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {along,direction} from '../dist/pass.js';
import {crosswindEdge} from '../dist/field.js';
import {groveSeason} from '../dist/forest-palette.js';

const scene=new Scene(),camera=new PerspectiveCamera(60,16/9,1,74000);
let terrain,maps;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{
    terrain=createTerrain(scene);
    await terrain.ready;
    maps=scene.getObjectByName('Haldor Range').material.uniforms;
  }finally{globalThis.fetch=original}
});

function view(x,y,z,quality=2){
  camera.position.set(x,y,z);
  camera.rotation.set(-.26,.26,0,'YXZ');
  camera.updateMatrixWorld();
  terrain.update(camera,0,{},quality);
  return ['Coastal forest','Distant groves'].map(name=>{
    const g=scene.getObjectByName(name).geometry;
    return g.attributes.root.data.array.slice(0,10*g.instanceCount);
  });
}

// A row persists as a coherent phase at its spacing, even with jitter.
// Test both axes in natural woods east of the cultivated strips.
function stand(data,spacing,pitch){
  let count=0,pigment=0,short=0,tall=0;
  const phases=[spacing,pitch].flatMap(period=>[0,2].map(axis=>({axis,period,c:0,s:0})));
  const bins=new Map(),radius=pitch*.49;
  for(let i=0;i<data.length;i+=10){
    const x=data[i],z=data[i+2],h=data[i+3];
    if(x<3000||x>9200||z< -5200||z>3500)continue;
    count++;pigment+=data[i+7];
    if(h<9)short++;
    if(h>19)tall++;
    for(const p of phases){
      const angle=2*Math.PI*data[i+p.axis]/p.period;
      p.c+=Math.cos(angle);p.s+=Math.sin(angle);
    }
    // This also catches close pairs on opposite sides of a tile seam.
    const id=Math.floor(x/radius)*65536+Math.floor(z/radius);
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const nearby=bins.get(id+a*65536+b);
      if(nearby)for(const k of nearby){
        if((x-data[k])**2+(z-data[k+2])**2<radius**2)assert.fail('overlapping roots');
      }
    }
    if(!bins.has(id))bins.set(id,[]);
    bins.get(id).push(i);
  }
  assert.ok(count>4000);
  for(const p of phases)assert.ok(Math.hypot(p.c,p.s)/count<.05,'rows at '+p.period+' m');
  return {tone:pigment/count,short:short/count,tall:tall/count};
}

test('individuals and distant groves have irregular spacing and matching evergreen tones',()=>{
  const [trees,groves]=view(3800,ground(3800,1100)+160,1100);
  const near=stand(trees,144/22,144/32),far=stand(groves,432/16,432/23);
  assert.ok(near.short>.1&&near.tall>.1,'mixed canopy heights');
  assert.ok(Math.abs(near.tone-far.tone)<.02);
});

test('Port Alder keeps a mixed canopy and pockets of autumn colour across both draw distances',()=>{
  const x=-28400,z=-30300;
  const warmth=view(x,ground(x,z)+160,z).map(layer=>{
    let needle=0,rounded=0,copper=0,green=0;
    const count=layer.length/10;
    assert.ok(count>1000,'woodland sample');
    for(let i=0;i<layer.length;i+=10){
      const species=layer[i+5],pigment=layer[i+7];
      if(species<6)needle++;
      if(species===6||species===7)rounded++;
      if(pigment>=0)green++;
      if(pigment<-.4&&pigment>=-1)copper++;
    }
    assert.ok(needle>count*.15&&rounded>count*.15,'varied crown profiles');
    assert.ok(green>count*.33&&copper>count*.07,'patches of warm and cool foliage');
    return copper/count;
  });
  assert.ok(Math.abs(warmth[0]-warmth[1])<.1,'warm foliage persists into the distance');
});

test('autumn favours low broadleaf stands and stays out of non-temperate regions',()=>{
  const woods={tropical:0,frozen:0,desert:0,forest:1};
  const tint=(y,up,leaf,zone=woods)=>groveSeason(y,up,zone,.55,.52,.47,leaf,1);
  const estuary=tint(26,1,.9);
  assert.ok(estuary>tint(206,1,.9)&&estuary>tint(26,1,.035));
  assert.equal(tint(765,1,.9),0);
  assert.equal(tint(26,.41,.9),0);
  for(const climate of ['desert','tropical','frozen'])
    assert.equal(tint(26,1,.9,{...woods,[climate]:1}),0);
});

test('wind-cut firs favour exposed slopes while alder stands favour sheltered ground',()=>{
  const [trees]=view(3800,ground(3800,1100)+160,1100);
  const steep={count:0,firs:0,alder:0},low={count:0,firs:0,alder:0};
  for(let i=0;i<trees.length;i+=10){
    const y=trees[i+1],grade=trees[i+8]**2+trees[i+9]**2,species=trees[i+5];
    const habitat=grade>1.55||y>650?steep:grade<.3&&y<230?low:null;
    if(!habitat)continue;
    habitat.count++;
    if(species===2||species===3)habitat.firs++;
    if(species>=6)habitat.alder++;
  }
  assert.ok(steep.count>1000&&low.count>1000);
  assert.ok(steep.firs/steep.count>2*low.firs/low.count);
  assert.ok(low.alder/low.count>steep.alder/steep.count+.04);
});

test('front, side and overhead views have separate gutters and keep a fixed crown height',()=>{
  const {uniforms}=scene.getObjectByName('Coastal forest').material;
  const {width,height,data}=uniforms.firs.value.image;
  for(const y of [0,255,256,511,512,height-1]){
    for(let x=0;x<width;x++)assert.equal(data[(x+y*width)*4+3],0,'overlapping atlas row');
  }
  for(const name of ['Coastal forest','Distant groves']){
    const {vertexShader,fragmentShader}=scene.getObjectByName(name).material;
    assert.doesNotMatch(vertexShader,/\b[hw]\s*\*=.*fade/);
    assert.match(fragmentShader,/tree\.a\s*<\s*threshold/);
  }
});

test('returning to a stand after a quality change and cache rebuild repeats every tree',()=>{
  const y=ground(3800,1100)+160;
  const original=view(3800,y,1100,1);
  view(2000,170,0,0);
  scene.userData.crossingLayouts=[];
  assert.deepEqual(view(3800,y,1100,1),original);
});

test('the airfield, roofs and paved roads remain clear when a broad grove faces the camera',()=>{
  const {data,width,height}=maps.street.value.image;
  const [trees,groves]=view(2000,190,1500,1);
  for(const layer of [trees,groves]){
    assert.ok(layer.length>10000);
    for(let i=0;i<layer.length;i+=10){
      const x=layer[i],z=layer[i+2],half=layer[i+4]/2;
      assert.ok(Math.abs(x-2000)>=560+half||Math.abs(z)>=1940+half);
      assert.ok(crosswindEdge(x,z)>=half,'crosswind runway and approaches');
      const r=layer===groves?half:0;
      const a=Math.floor((x+4100-r)/5),b=Math.floor((z+11800-r)/5);
      const c=Math.floor((x+4100+r)/5),d=Math.floor((z+11800+r)/5);
      for(let j=Math.max(0,b);j<=d&&j<height;j++)for(let k=Math.max(0,a);k<=c&&k<width;k++){
        const p=(k+j*width)*2;
        assert.equal(data[p+1],0,'roof');
        // Garden trees are intentionally inside the softer yard mask.
        assert.ok(data[p]<(layer===groves?126:150),'pavement');
      }
    }
  }
});

test('alpine groves fit their ledges and both atlas widths have visible crowns',()=>{
  const p=along(21100),groves=view(p.x,p.y+490,p.z,1)[1];
  const {width,height,data}=scene.getObjectByName('Distant groves').material.uniforms.firs.value.image;
  const used=new Set();
  let steep=0;
  for(let i=0;i<groves.length;i+=10){
    const h=groves[i+3],w=groves[i+4],tile=groves[i+5];
    const grade=Math.hypot(groves[i+8],groves[i+9]);
    assert.ok(w*grade<=h*2.00001,'stand spanning multiple ledges');
    if(grade>1.3){steep++;assert.ok(tile>=8,'wide atlas on steep face')}
    used.add(tile);
  }
  assert.ok(steep>100);
  assert.equal(used.size,16);
  for(const tile of used){
    const size=tile<8?128:64,left=tile<8?tile*128:1024+(tile-8)*64;
    let crowns=0;
    for(let y=height/2;y<height;y++)for(let x=left;x<left+size;x++){
      if(data[4*(x+y*width)+3]>128)crowns++;
    }
    assert.ok(crowns>10,'empty skyline in grove '+tile);
  }
});

test('willow clumps stay on the dry bank and both levels keep their autumn stands',()=>{
  const {data,width,height}=maps.runoff.value.image;
  const p=along(10600);
  for(const layer of view(p.x,p.y,p.z,1)){
    let autumn=0;
    for(let i=0;i<layer.length;i+=10){
      const x=(layer[i]-10200)/25,z=(layer[i+2]+18400)/25;
      if(x<0||z<0||x>=width-1||z>=height-1)continue;
      if(layer[i+7]<0)autumn++;
      const a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b;
      const k=4*(b*width+a),l=k+width*4;
      const wet=((1-u)*data[k]+u*data[k+4])*(1-v)+((1-u)*data[l]+u*data[l+4])*v;
      assert.ok(wet<.013*255,'root inside river');
    }
    assert.ok(autumn>100);
  }
});

test('river boulders keep their surveyed size and position through a long Glacier Pursuit approach',()=>{
  const rocks=scene.getObjectByName('River talus');
  function fly(station,quality){
    camera.position.copy(along(station));
    const aim=camera.position.clone().add(direction(station));
    aim.y-=.08;camera.lookAt(aim);camera.updateMatrixWorld();
    terrain.update(camera,0,{},quality);
    assert.ok(rocks.visible);
    const g=rocks.geometry,data=g.attributes.root.data.array,stones=new Map();
    assert.ok(g.instanceCount*10<data.length,'stone batch saturated');
    for(let i=0;i<g.instanceCount*10;i+=10){
      if(data[i+3]<5.5)continue;
      const d=Math.hypot(camera.position.x-data[i],camera.position.y-data[i+1],camera.position.z-data[i+2]);
      stones.set(data.subarray(i,i+10).join(','),d);
    }
    const [x,y,z,w]=stones.keys().next().value.split(',').map(Number);
    const center=new Vector3(x,y,z);
    assert.equal(solidHit(center,center),0);
    const hit=solidHit(center.clone().setY(y+5*w),center);
    assert.ok(hit>0&&hit<1);
    return stones;
  }
  for(const [quality,range] of [2000,3200,4200].entries()){
    const distant=fly(7400,quality),near=fly(7400+range*.62,quality);
    assert.ok(rocks.material.uniforms.rangeM.value>=range);
    let matches=0;
    for(const [key,d] of distant){
      if(d>range*.73&&d<range&&near.get(key)<range*.45)matches++;
    }
    assert.ok(matches>40,'missing distant boulders on tier '+quality);
  }
  // The former growth happened after instancing, inside the vertex shader.
  assert.match(rocks.material.vertexShader,/surface\s*=\s*root\.xyz\s*\+\s*q\s*;/);
  assert.match(rocks.material.fragmentShader,/coverage.*discard/);
});
