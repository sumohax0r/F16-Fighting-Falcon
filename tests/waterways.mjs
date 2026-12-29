import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test,{before} from 'node:test';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {routes,convoyLane,convoyDeck} from '../dist/regional-roads.js';
import {position} from '../dist/flight.js';
import whitePennant from '../dist/ch03.js';
import paperCargo from '../dist/ch04.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

// Flood the graded terrain with four-way connectivity to reject diagonal
// contact between tidal flats. Separate corridors prevent a disconnected
// tributary from passing via open ocean or a different river system.
const cell=25;
const wet=(x,z)=>ground(x,z)<-1;
function channel(points){
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  const x0=Math.min(...xs)-1500,x1=Math.max(...xs)+1500;
  const z0=Math.min(...zs)-1500,z1=Math.max(...zs)+1500;
  // One dry cell around the perimeter stops the search at every edge.
  const stride=(x1-x0)/cell+3;
  const index=(x,z)=>1+(x-x0)/cell+stride*(1+(z-z0)/cell);
  const mask=new Uint8Array(stride*((z1-z0)/cell+3));
  for(let z=z0;z<=z1;z+=cell)for(let x=x0;x<=x1;x+=cell)mask[index(x,z)]=wet(x,z);
  const start=index(...points[0]);
  assert.ok(mask[start],'dry channel at '+points[0]);
  const queue=[start];
  mask[start]=2;
  for(const i of queue)for(const j of [i-1,i+1,i-stride,i+stride]){
    if(mask[j]===1){mask[j]=2;queue.push(j)}
  }
  for(const p of points)assert.equal(mask[index(...p)],2,'blocked channel at '+p);
  return (x,z)=>x>=x0&&x<=x1&&z>=z0&&z<=z1&&mask[index(x,z)]===2;
}

// Measure the longest connected water interval on each fixed cross section.
// This excludes dry islands, disconnected lakes and abandoned channels.
function section(from,to,water){
  let run=0,width=0,center;
  for(let v=from;v<=to;v+=cell){
    run=water(v)?run+cell:0;
    if(run>width){width=run;center=v-(width-cell)/2}
  }
  return {center,width};
}
const percentile=(sorted,q)=>sorted[Math.floor(sorted.length*q)];
const north=[-25300,-27400],south=[-26925,-22350];
for(const [name,points,start,end,left,right,alongZ] of [
  ['Port Alder west',[north,[-34600,-26700]],-32200,-27200,-28700,-24500,false],
  ['Port Alder south',[south,[-33900,-20700]],-32200,-27500,-23600,-20000,false],
  ['Sable Sound',[north,[-25675,-37200],south,[-24000,-17400]],-27000,-24500,-27000,-24700,true],
  ['Solana west',[[-16725,27850],[-19200,32325],[-19800,31375],[-20425,31550]],27900,31400,-19000,-15800,true],
  ['Solana east',[[-12325,28075],[-15200,33400]],28100,32000,-14500,-11500,true],
  ['Plateau delta',[[46275,21275],[47300,23500]],21300,23000,45000,48000,true],
  ['Northern glacial inlet',[[32475,-42750],[35650,-47575]],-46500,-42800,31400,35400,true],
  ['Eastern glacial inlet',[[37175,-33875],[41525,-35875]],37200,40400,-36300,-32600,false]
]){
  test(name+' stays connected and avoids long straight parallel banks',t=>{
    const connected=channel(points),samples=[];
    for(let s=start;s<=end;s+=50){
      const slice=section(left,right,v=>alongZ?connected(v,s):connected(s,v));
      assert.ok(slice.width>0,'no water at station '+s);
      samples.push(slice);
    }
    const widths=samples.map(s=>s.width).sort((a,b)=>a-b);
    const spread=percentile(widths,.9)-percentile(widths,.1);
    t.diagnostic('10th–90th percentile cross-section width difference '+spread+' m');
    assert.ok(spread>=3*cell,'uniform width in '+name);
    // A slanted canal is still straight. Measure offsets from the chord
    // through each 1.5 km reach, allowing short natural runs of even width.
    const steps=30;
    for(let i=0;i+steps<samples.length;i++){
      const a=samples[i].center,b=samples[i+steps].center;
      let bend=0;
      for(let k=0;k<=steps;k++){
        const {center}=samples[i+k];
        bend=Math.max(bend,Math.abs(center-a-(b-a)*k/steps));
      }
      assert.ok(bend>=2*cell,'straight channel from station '+(start+50*i));
    }
  });
}

test('Port Alder has elevated headlands and inland ridges with low floodplains',t=>{
  for(const [name,x0,x1,z0,z1] of [
    ['Northern headland',-31500,-27500,-35600,-32000],
    ['Alder countryside',-32200,-27100,-26100,-22700]
  ]){
    const dry=[],banks=[];
    for(let x=x0;x<=x1;x+=50)for(let z=z0;z<=z1;z+=50){
      const y=ground(x,z);
      if(y<1)continue;
      dry.push(y);
      if(wet(x-50,z)||wet(x+50,z)||wet(x,z-50)||wet(x,z+50))banks.push(y);
    }
    dry.sort((a,b)=>a-b);
    banks.sort((a,b)=>a-b);
    // Percentiles keep isolated spires from passing for a mountain range,
    // while still allowing occasional steep cuts along an outside bend.
    const relief=percentile(dry,.9)-percentile(dry,.1);
    t.diagnostic(name+' 10th–90th percentile dry-land relief '+relief+' m');
    assert.ok(relief>=300,'missing relief at '+name);
    assert.ok(banks.length&&percentile(banks,.9)<30,'sheer river banks at '+name);
  }
});

test('the first Sable crossing spans water with dry approaches and clear roadside slopes',()=>{
  const {line,bridges}=routes[0],[first,last]=bridges[0];
  for(const p of [line[first],line[last]])assert.ok(ground(p.x,p.z)>0,'flooded bridge approach');
  let water=0;
  for(let i=first+1;i<last;i++){
    const p=line[i];
    if(wet(p.x,p.z)){
      water+=p.s-line[i-1].s;
      assert.ok(p.deck>=10,'low Sable deck at '+[p.x,p.z]);
    }
  }
  assert.ok(water>=150,'Sable bridge crosses only '+Math.round(water)+' m of water');
  for(const p of line){
    if(p.x>-21692)break;
    for(const u of [-65,-24,24,65]){
      const y=ground(p.x-p.dz*u,p.z+p.dx*u);
      assert.ok(y-p.deck<=(Math.abs(u)===24?2:50),'cliff over road at '+[p.x,p.z]);
    }
  }
});

test('Paper Cargo keeps a dry levee and a clear bypass below the mission ceiling',()=>{
  const [site,pump,fork]=paperCargo.spec.route;
  assert.ok(ground(site[0],site[2])>0,'flooded roadblock');
  for(let i=0;i<=400;i++){
    const x=pump[0]+(fork[0]-pump[0])*i/400,z=pump[2]+(fork[2]-pump[2])*i/400;
    const y=ground(x,z);
    assert.ok(y>0&&y<pump[1]-30,'obstructed inland bypass at '+[x,z]);
  }
  for(let z=-27800;z<=-24560;z+=10){
    const deck=convoyDeck(z,ground);
    for(const x of [convoyLane-2,convoyLane+2]){
      const y=ground(x,z);
      assert.ok(y>0&&Math.abs(deck-y)<2,'broken convoy lane at '+[x,z]);
    }
  }
});

test('The White Pennant keeps the battery dry and both vessel tracks clear of shore',()=>{
  const path=whitePennant.spec.route.map(p=>position(...p));
  const s={actors:[],flags:{}};
  whitePennant.prepare({path},s);
  assert.ok(ground(path[1].x,path[1].z)>0,'flooded seawall battery');
  for(const {pos,label} of [s.boat,s.cutter])for(let z=path.at(-1).z;z<=s.boat.pos.z;z+=10){
    for(const x of [pos.x-10,pos.x,pos.x+10])assert.ok(wet(x,z),label+' grounds at '+[x,z]);
  }
});
