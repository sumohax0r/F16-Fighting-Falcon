import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cities,cityPlan,gradeCities} from '../dist/skyline-plan.js';
import {elevationMap,ground} from '../dist/terrain.js';

test('the settlement survey matches the raw terrain and all streets and addresses start on dry land',()=>{
  const tool=fileURLToPath(new URL('../tools/urban-relief.mjs',import.meta.url));
  execFileSync(process.execPath,[tool,'--check']);
});

test('the outer city grade blends into the hills without a rectangular cliff',()=>{
  // Measure the grading function in isolation. Natural cliffs beside a
  // settlement should survive, so do not limit slopes in the real DEM.
  const n=4096,step=25,x0=1608,z0=2448,hill=500;
  const surface=new Int16Array(n*n).fill(hill);
  gradeCities(surface,n,step,x0,z0);
  for(const city of cities){
    const origin=x0+city.x/step+n*(z0+city.z/step);
    assert.equal(surface[origin],city.y,city.name+' centre');
    const span=hill-city.y;
    let fringe=0,relief=0;
    for(let i=-120;i<=120;i++)for(let j=-120;j<=120;j++){
      const k=origin+i+n*j,h=surface[k];
      if(Math.abs(i)===120||Math.abs(j)===120)assert.equal(h,hill,city.name+' outside grade');
      // Open wedges between neighbourhoods should retain some relief
      // inside the outer farm lanes, even with every street occupied.
      const r2=(i*i+j*j)*step*step;
      if(r2>1650**2&&r2<2000**2){
        fringe++;
        if(h>city.y)relief++;
      }
      // No single 25 m grid edge should carry over a third of the
      // transition. A clipped stamp used to jump 57–74% at +/-2375 m.
      const rise=Math.max(Math.abs(surface[k+1]-h),Math.abs(surface[k+n]-h));
      if(rise>span/3+1)assert.fail(city.name+' grading step at '+[i*step,j*step]+' m');
    }
    assert.ok(relief>fringe*.2,city.name+' graded most of its rural fringe flat');
  }
});

test('building footings, driveways, verges and planted trees meet the flight terrain',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await elevationMap()}finally{globalThis.fetch=original}
  for(const city of cities){
    const {roads,lots,trees}=cityPlan(city);
    function contact(x,z,kind,y=city.y){
      const h=ground(x,z);
      if(!(Math.abs(h-y)<.02))assert.fail(city.name+' '+kind+' at '+[x,z]+' has ground '+h+' expected '+y);
    }
    // Check both edges through a turn. The centreline nodes alone can
    // miss a bank protruding halfway through a slanted road segment.
    function strip(x,z,u,v,halfWidth,kind){
      const dx=u-x,dz=v-z,length=Math.hypot(dx,dz);
      if(length===0)return;
      const steps=Math.ceil(length/10);
      for(let k=0;k<=steps;k++)for(const cross of [-halfWidth,0,halfWidth]){
        contact(x+dx*k/steps-dz*cross/length,z+dz*k/steps+dx*cross/length,kind);
      }
    }
    for(const {line,width} of roads)for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1],[u,v]=line[i];
      strip(city.x+x,city.z+z,city.x+u,city.z+v,width+4,'verge');
    }
    for(const lot of lots){
      const {x,z,w,d,dx=1,dz=0}=lot;
      for(const along of [-w/2,w/2])for(const cross of [-d/2,d/2]){
        contact(x+along*dx-cross*dz,z+along*dz+cross*dx,'foundation');
      }
      if(!lot.entry)continue;
      const [u,v]=lot.spur??lot.entry;
      strip(x,z,city.x+u,city.z+v,lot.spur?3.6:lot.h>14?3.8:2.3,'drive');
    }
    for(const [x,y,z] of trees)contact(x,z,'root',y);
  }
});
