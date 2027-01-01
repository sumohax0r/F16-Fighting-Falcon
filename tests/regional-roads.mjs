import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test,{before} from 'node:test';
import {Scene,Vector3} from '../dist/three.module.js';
import {cities,gateways,cityPlan} from '../dist/skyline-plan.js';
import {routes,nearRoute} from '../dist/regional-roads.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {solidHit} from '../dist/solids.js';
import {roadContact} from '../dist/road-contact.js';
import {damageScenery,resetScenery} from '../dist/settlements.js';
import {roads} from '../dist/roads.js';

const scene=new Scene();
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=original}
});

for(const [style,route] of routes.entries()){
  test(route.name+' follows a continuous graded carriageway, with room for both shoulders',()=>{
    const {line,grade}=route,city=cities[style];
    const [x,z]=gateways[style];
    assert.deepEqual([line[0].x,line[0].z],[city.x+x,city.z+z]);
    assert.ok(cityPlan(city).roads.some(r=>r.line.some(p=>p[0]===x&&p[1]===z)));
    assert.equal(line[0].y,city.y);
    const end=line.at(-1);
    if(style===1)assert.deepEqual([end.x,end.y,end.z],[46500,8,-4875]);
    else assert.ok(roads.some(line=>line.some(([x,z])=>x===end.x&&z===end.z)));
    for(let i=0;i<line.length;i++){
      const p=line[i],a=line[i-1];
      if(a){
        assert.ok(p.s>a.s&&p.s-a.s<12.01);
        assert.ok(Math.abs(p.y-a.y)<=(p.s-a.s)*grade+.001);
        assert.ok(p.dx*a.dx+p.dz*a.dz>.96);
      }
      for(const u of [-p.w,0,p.w]){
        const px=p.x-p.dz*u,pz=p.z+p.dx*u;
        assert.ok(nearRoute(px,pz));
        assert.ok(ground(px,pz)<=p.deck+.01,'grade penetrates road at '+[px,pz]);
      }
    }
    for(const b of cityPlan(city).lots){
      if(b.core)continue;
      const r=Math.hypot(b.d,b.w)*.5;
      const p=line[0],u=(b.x-p.x)*p.dx+(b.z-p.z)*p.dz;
      if(u>0&&u<200)assert.ok(Math.abs((b.x-p.x)*p.dz-(b.z-p.z)*p.dx)>r+12);
    }
  });
}
test('coastal bridge decks block aircraft, have space below and disappear and return with damage',()=>{
  for(const r of [routes[0],routes[2]]){
    const [i,j]=r.bridges.find(([a,b])=>b-a>375);
    const p=r.line[Math.floor((i+j)/2)];
    const a=new Vector3(p.x,p.deck+7,p.z),b=new Vector3(p.x,p.deck-7,p.z);
    const deck=()=>roadContact(p.x,p.z,ground(p.x,p.z),p.deck);
    assert.ok(Math.abs(deck()-p.deck)<.005);
    assert.ok(solidHit(a,b)<1);
    assert.ok(damageScenery(new Vector3(p.x,p.deck,p.z),14,3)>0);
    assert.equal(solidHit(a,b),Infinity);
    assert.equal(deck(),null);
    resetScenery();
    assert.ok(solidHit(a,b)<1);
    assert.ok(Math.abs(deck()-p.deck)<.005);
    assert.ok(scene.getObjectByName(r.name+' · viaducts'));
  }
});
