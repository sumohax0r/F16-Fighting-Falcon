import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {parkDriveway} from '../dist/driveway.js';
import {createTerrain} from '../dist/terrain.js';
import {traceBuildings,damageScenery,resetScenery} from '../dist/settlements.js';
import {solidHit} from '../dist/solids.js';
import {fronts} from '../dist/atmosphere.js';

function survey(city){
  const layer={cursor:0,face(c,q,code){
    assert.equal(code,undefined);
    this.cursor+=3*(q.length-2);
  },mark(owner,start){owner.parts.push({start,count:this.cursor-start})}};
  const register=(x,z,w,d,eaves,rise,dx,dz)=>({x,z,w,d,eaves,dx,dz});
  const entries=[];
  for(const lot of cityLots(city)){
    const car=parkDriveway(layer,register,lot,city);
    if(car)entries.push({lot,car});
  }
  return entries;
}

for(const city of cities)test(city.name+' cars leave a clear porch and sidewalk',()=>{
  const entries=survey(city),rate=entries.length/cityLots(city).filter(l=>!l.core).length;
  assert.ok(rate>=.15&&rate<=.22);
  assert.equal(new Set(entries.map(e=>e.car.d)).size,3);
  for(const {lot,car} of entries){
    assert.equal(lot.core,false);
    assert.ok(lot.h<13);
    assert.equal(car.kind,'car');
    assert.equal(car.parts.length,1);
    assert.ok(car.parts[0].count>=300);
    const edge=Math.hypot(city.x+lot.entry[0]-lot.x,city.z+lot.entry[1]-lot.z)
      -lot.streetWidth-(lot.streetWidth>7?5.5:3);
    for(const u of [-car.w/2,car.w/2])for(const v of [-car.d/2,car.d/2]){
      const x=car.x-lot.x+car.dx*u-car.dz*v,z=car.z-lot.z+car.dz*u+car.dx*v;
      assert.ok(Math.abs(x*lot.dx+z*lot.dz)<2.3);
      const along=z*lot.dx-x*lot.dz;
      assert.ok(along>lot.d/2+2.8&&along<edge);
      if(lot.turn)assert.ok(along<lot.turn-3.6);
    }
  }
});

test('a driveway strike removes one car independently and rewinds its collision',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera();
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  for(const city of cities){
    const [{car,lot}]=survey(city);
    const a=new Vector3(car.x,city.y+3,car.z),b=a.clone().setY(city.y+1.4);
    const home=new Vector3(lot.x,city.y+25,lot.z);
    const roof=()=>traceBuildings(home,home.clone().setY(city.y+1));
    const draw=t=>terrain.update(camera,t,fronts[0],1);
    camera.position.copy(a);
    const hit=traceBuildings(a,b);
    assert.equal(hit?.kind,'car');
    assert.ok(solidHit(a,b)<1);
    assert.equal(damageScenery(hit,.3,2),1);
    draw(3);
    assert.equal(traceBuildings(a,b),null);
    assert.equal(solidHit(a,b),Infinity);
    assert.equal(roof().kind,'house');
    draw(1);
    assert.equal(traceBuildings(a,b)?.kind,'car');
    assert.ok(solidHit(a,b)<1);
    draw(3);
    resetScenery();
    assert.ok(solidHit(a,b)<1);
  }
});
