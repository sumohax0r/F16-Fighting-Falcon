import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3,ClampToEdgeWrapping,RepeatWrapping} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {along,direction,passFloor} from '../dist/pass.js';
import {fronts} from '../dist/atmosphere.js';

const scene=new Scene();
let terrain,land;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{
    terrain=createTerrain(scene);
    await terrain.ready;
    land=scene.getObjectByName('Haldor Range');
  }finally{globalThis.fetch=original}
});

function view(yaw,pitch=0,roll=0,aspect=16/9,height=3600){
  const camera=new PerspectiveCamera(60,aspect,1,74000);
  camera.position.set(3204,height,-2976);
  camera.rotation.set(pitch,yaw,roll,'YXZ');
  camera.updateMatrixWorld();
  return camera;
}

function count(g){return Math.min(g.index.count,g.drawRange.count)}

test('level-zero surveys do not allocate unused mip chains',()=>{
  const maps=land.material.uniforms;
  for(const name of ['runoff','biomes']){
    const texture=maps[name].value;
    assert.equal(texture.generateMipmaps,false);
    assert.equal(texture.minFilter,texture.magFilter);
  }
  assert.equal(maps.relief.value.generateMipmaps,true);
});

test('road culling restores the full range between the pilot, sensor and shadow views',()=>{
  const routes=[];
  scene.traverse(o=>{if(o.isMesh&&/ · (highway|viaducts)$/.test(o.name))routes.push(o)});
  assert.ok(routes.length>0);
  let skipped=0;
  for(const mesh of routes){
    const g=mesh.geometry,original={...g.drawRange};
    for(const yaw of [0,Math.PI,.9]){
      mesh.onBeforeRender(null,scene,view(yaw));
      const {start,count}=g.drawRange;
      assert.ok(start>=0&&count>=0&&start+count<=g.index.count);
      assert.equal(start%3,0);
      assert.equal(count%3,0);
      skipped+=g.index.count-count;
      mesh.onAfterRender();
      assert.deepEqual(g.drawRange,original);
    }
  }
  assert.ok(skipped>0);
});

test('one coastal survey continues into deep water on all four sides',()=>{
  const maps=land.material.uniforms;
  for(const name of ['relief','breakers','biomes']){
    const map=maps[name].value;
    assert.equal(map.wrapS,ClampToEdgeWrapping,name);
    assert.equal(map.wrapT,ClampToEdgeWrapping,name);
  }
  assert.equal(maps.wave.value.wrapS,RepeatWrapping);
  assert.ok(ground(20000,-5000)>1500);
  for(const dx of [-102400,0,102400])for(const dz of [-102400,0,102400]){
    if(dx||dz)assert.equal(ground(20000+dx,-5000+dz),-206);
  }
  for(const offset of [-26,-1,0,1,26]){
    for(const x of [-40200,62200])assert.equal(ground(x+offset,0),-206);
    for(const z of [-61200,41200])assert.equal(ground(0,z+offset),-206);
  }
});

test('gravel shares the canopy texture and its mip levels converge to neutral relief',()=>{
  const map=land.material.uniforms.woods.value;
  const {data,width,height}=map.image;
  assert.deepEqual([width,height,data.length],[512,512,512*512*4]);
  assert.ok(map.generateMipmaps);
  const chip=(x,z)=>data[4*((z%height)*width+x%width)+3];
  let mean=0,variation=0,border=0,recesses=0,faces=0;
  for(let z=0;z<height;z++)for(let x=0;x<width;x++){
    const h=chip(x,z),a=Math.abs(h-chip(x+1,z)),b=Math.abs(h-chip(x,z+1));
    mean+=h;
    if(h<54)recesses++;
    if(h>192)faces++;
    variation+=a+b;
    if(x===width-1)border+=a;
    if(z===height-1)border+=b;
  }
  const n=width*height;
  // The coarsest mip should neither raise the bank nor change its tint.
  assert.ok(Math.abs(mean/(n*255)-.496)<.005);
  assert.ok(recesses>.12*n&&faces>.12*n,'missing joints or raised faces');
  // White noise or an unwrapped last row would break these bounds.
  const step=variation/(2*n);
  assert.ok(step>18&&step<46);
  assert.ok(Math.abs(border/(width+height)-step)<step*.17,'a seam crosses the bank');
});

test('compound banks have a pause before the next turn on the same side',()=>{
  let last=0,pause=0,repeats=0,straight=0;
  for(let s=80;s<35600;s+=40){
    const a=direction(s-40),b=direction(s+40);
    const angle=a.x*b.z-a.z*b.x;
    if(Math.abs(angle)<.008){
      pause+=40;
      straight=Math.max(straight,pause);
      continue;
    }
    if(pause>=160&&Math.sign(angle)===last)repeats++;
    last=Math.sign(angle);
    pause=0;
  }
  assert.ok(repeats>=4&&straight>2000);
});

// Match the linear filtering of the four river fields in the terrain shader.
function runoff(x,z,k=0){
  const data=land.material.uniforms.runoff.value.image.data;
  x=(x-10200)/25;z=(z+18400)/25;
  const a=4*(Math.floor(x)+Math.floor(z)*1024)+k,u=x%1,v=z%1;
  return (data[a]*(1-u)+data[a+4]*u)*(1-v)+(data[a+4096]*(1-u)+data[a+4100]*u)*v;
}

test('both channels have continuous runoff and actual rock steps in the bed',()=>{
  const p=new Vector3(),rims=[],shoulders=[],setbacks=[];
  let last=-500,rapids=0;
  for(let s=3500;s<31100;s+=10){
    along(s,p);
    const y=ground(p.x,p.z);
    assert.ok(runoff(p.x,p.z)>153,'wet centre at '+s);
    assert.ok(Math.abs(y-(runoff(p.x,p.z,3)-32))<2,'river shader level at '+s);
    const q=along(s+105);
    if(s-last>200&&Math.abs(y-ground(q.x,q.z))>6.3){rapids++;last=s}
    if(s%100===0){
      const d=direction(s),floor=passFloor(s);
      for(const side of [-1,1]){
        let rim=0,peak=0,setback=0;
        for(let i=140;i<=1380;i+=10){
          const h=ground(p.x+side*d.z*i,p.z-side*d.x*i)-floor;
          if(i===300)shoulders.push(h);
          if(i<685)rim=Math.max(rim,h);
          if(h>peak){peak=h;setback=i}
        }
        rims.push(rim);
        setbacks.push(setback);
      }
    }
  }
  assert.ok(rapids>=14);
  const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length*.5)];
  assert.ok(median(rims)>500,'retained gorge depth');
  assert.ok(median(shoulders)<365,'walls flare above flying height');
  assert.ok(median(setbacks)>580,'ridge crests set back from the river');
});

test('the river narrows, swings across the valley and splits around raised gravel bars',()=>{
  const widths=[];
  let wide=0,narrow=0,left=0,right=0,split=0,changes=0;
  for(let s=3500;s<31100;s+=20){
    const p=along(s),v=direction(s);
    let lo=Infinity,hi=-Infinity,bar=false;
    for(let d=-160;d<=160;d+=2){
      const x=p.x-v.z*d,z=p.z+v.x*d;
      if(runoff(x,z)>127){lo=Math.min(lo,d);hi=d}
    }
    // Check for raised dry ground between two wet strands.
    for(let d=lo+6;d<=hi-6&&!bar;d+=2){
      const x=p.x-v.z*d,z=p.z+v.x*d;
      bar=runoff(x,z)<100&&ground(x,z)>runoff(x,z,3)-32+1;
    }
    if(bar)split++;
    const width=hi-lo;
    if(widths.length>=5&&Math.abs(width-widths.at(-5))>35)changes++;
    widths.push(width);
    if(width>155)wide++;
    if(width<56)narrow++;
    if((hi+lo)/2>22)right++;
    if((hi+lo)/2< -22)left++;
  }
  assert.ok(wide>40&&narrow>75,'expected broad pools and narrow chutes');
  assert.ok(changes>150,'too little width variation over 100 m stretches');
  assert.ok(left>35&&right>35,'expected both banks to retreat in places');
  assert.ok(split>20,'missing wet side channels around raised bars');
});

// A probe on the innermost ring, outside the always-drawn core, should
// find every grid vertex under a screen ray, even when north wraps.
function checkView(camera){
  const g=land.geometry,p=g.attributes.position,used=new Uint8Array(p.count);
  const n=count(g);
  assert.ok(n>0&&n%3===0&&n<g.index.count);
  for(let i=0;i<n;i++){
    const vertex=g.index.array[i];
    if(vertex>=p.count)assert.fail('terrain index out of range');
    used[vertex]=1;
  }
  const vertices=new Set();
  for(let i=0;i<p.count&&p.getY(i)===-2;i++){
    if(used[i])vertices.add(p.getX(i)+256*p.getZ(i));
  }
  const ray=new Vector3();
  for(let i=-8;i<=8;i++)for(let j=-4;j<=4;j++){
    ray.set(i/8,j/4,0).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
    const s=48/Math.max(Math.abs(ray.x),Math.abs(ray.z));
    assert.ok(vertices.has(Math.round(s*ray.x)+256*Math.round(s*ray.z)),'missing projected terrain');
  }
  return n;
}

for(const quality of [1,2])test('terrain sectors cover banked and tracking cameras on tier '+quality,()=>{
  const pilot=view(.006,.1,.74),rear=view(Math.PI,-.1,-.62,.62);
  terrain.update(pilot,0,fronts[0],quality);
  const n=checkView(pilot);
  const revision=land.geometry.index.version;
  terrain.update(pilot,1,fronts[0],quality);
  assert.equal(land.geometry.index.version,revision,'stationary camera reuploaded indices');
  land.onBeforeRender(null,scene,rear);
  checkView(rear);
  land.onBeforeRender(null,scene,pilot);
  assert.equal(checkView(pilot),n);
  const dive=view(0,-Math.PI/2,0,16/9,140);
  land.onBeforeRender(null,scene,dive);
  assert.ok(checkView(dive)<n,'low dive retained distant rings');
});

test('compact terrain keeps the full static index when changing views',()=>{
  terrain.update(view(0),0,fronts[0],0);
  const g=land.geometry,revision=g.index.version;
  land.onBeforeRender(null,scene,view(Math.PI));
  assert.equal(g.index.version,revision);
  assert.equal(count(g),g.index.count);
});

for(const quality of [1,2])test('high cruise omits only unreachable terrain rings on tier '+quality,()=>{
  const pilot=view(0);
  terrain.update(pilot,0,fronts[0],quality);
  const g=land.geometry,nearCount=count(g),p=g.attributes.position;
  const ray=new Vector3(),halfSize=land.material.uniforms.halfSize.value;
  for(const camera of [view(0,0,0,16/9,15500),view(.2,-.2,.57,.67,11500),view(2,-1.5,.2,2,15600)]){
    land.onBeforeRender(null,scene,camera);
    const levels=new Set();
    for(let i=0;i<count(g);i+=3)levels.add(p.getY(g.index.array[i]));
    if(camera.rotation.x===0){
      assert.ok(count(g)<nearCount);
      assert.ok(!levels.has(-1));
    }
    // Intersect screen rays with the two height limits. Any ring that
    // might contain visible ground on either plane must be retained.
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
      ray.set(i/4,j/4,0).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
      if(ray.y>=0)continue;
      for(const y of [-224,3872]){
        const t=(camera.position.y-y)/-ray.y;
        if(t>70000)continue;
        const radius=t*Math.max(Math.abs(ray.x),Math.abs(ray.z));
        const level=radius<=3.125*halfSize?-2:radius<=6.25*halfSize?-1:
          Math.max(0,Math.ceil(Math.log2(radius/(25*halfSize))));
        assert.ok(levels.has(level),'missing visible ring '+level);
      }
    }
  }
  land.onBeforeRender(null,scene,pilot);
  assert.equal(checkView(pilot),nearCount);
});
