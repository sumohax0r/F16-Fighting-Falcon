import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {trafficHeight,cities,cityLots} from '../dist/skyline-plan.js';
import {buzzCity} from '../dist/skyline.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {traceScenery,damageScenery,resetScenery} from '../dist/settlements.js';
import {solidHit} from '../dist/solids.js';
import {regionStarts} from '../dist/region-starts.js';
import {relief} from '../server/simulation.mjs';
import {sortie} from '../dist/missions.js';
import {launch,flyMissile} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {Flight} from '../dist/flight.js';
import {fronts} from '../dist/atmosphere.js';

test('avenues remain flyable and high tower walls clear on strike and return on replay',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera();
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  const hostFloor=relief(new URL('../dist/fjord.bin',import.meta.url));
  for(const {name,start} of regionStarts){
    const f=new Flight(start,ground,()=>{});
    attach(f,sortie(0),{});
    let holes=0;
    for(let step=0;step<120*45&&!f.failure;step++){
      f.step(1/120,{},false,0);
      holes+=buzzCity(f);
    }
    assert.ok(!f.failure,name+' · '+f.failure);
    if(name==='Port Alder')assert.ok(holes>=1,'the quick glass demo should break windows');
    if(name==='Solana')assert.equal(holes,0,'the gentle practice course preserves windows');
    resetScenery();
  }
  const shards=scene.getObjectByName('Falling window glass');
  const traffic=scene.getObjectByName('Road traffic').material.uniforms;
  const roads=scene.getObjectsByProperty('name','Downtown streets');
  let glassOffset=0;
  for(const city of cities){
    const {x,y,z}=city,lots=cityLots(city);
    assert.equal(hostFloor(x,z),y);
    assert.ok(lots.length>=130);
    for(const b of lots)assert.ok(trafficHeight(b.x,b.z,y)>y+b.h);

    assert.ok(lots.filter(l=>l.h>150).length>10);
    for(const l of lots)assert.ok(Math.abs(ground(l.x,l.z)-y)<.1);
    const point=(u,v,h=150)=>new Vector3(x+u,y+h,z+v);
    for(const sign of [-1,1]){
      const a=point(sign*8,1020),b=point(sign*8,-900);
      assert.equal(solidHit(a,b,1),Infinity);
      assert.equal(solidHit(point(-900,sign*8),point(900,sign*8),1),Infinity);
    }
    const tallest=lots.reduce((a,b)=>a.h>b.h?a:b);
    const tower=scene.getObjectByName(city.name+' · skyline').material.uniforms;
    const street=roads.find(m=>m.position.x===x&&m.position.z===z).material.uniforms;
    assert.equal(tower.urbanDamp,street.urbanDamp);
    assert.equal(traffic.urbanDamp,street.urbanDamp);
    assert.equal(tower.fidelityTier,street.fidelityTier);
    assert.equal(traffic.fidelityTier,street.fidelityTier);
    for(const [i,lot] of lots.entries())assert.equal(glassOffset+i<=tower.lastTower.value,!!lot.core);
    glassOffset+=lots.length;
    const plan=tower.lotPlan.value;
    const heights=street.towerMap.value.image;
    const footprint=Math.floor((tallest.x-x)/6+heights.width/2)+
      Math.floor((tallest.z-z)/6+heights.height/2)*heights.width;
    assert.ok(heights.data[footprint]>0);
    const index=4*(6+Math.floor((tallest.x-x)/120)+12*(6+Math.floor((tallest.z-z)/120)))+2;
    assert.equal(plan.image.data[index],Math.fround(tallest.h));
    const target=new Vector3(tallest.x,y+tallest.h-20,tallest.z);
    const a=target.clone().add(new Vector3(50,0,0));
    const jet=new Flight({pos:a.toArray(),hdg:-90,speed:280,throttle:.8},ground,()=>{});
    // A tracked shot should fail against the facade before reaching its target.
    const contact=sortie(0,{enemies:true});
    contact.target=target.clone().add(new Vector3(-52,0,0));
    launch(jet,contact,true,()=>{});
    for(let i=0;i<40&&!contact.rockets[0].result;i++)flyMissile(jet,contact,.02,ground);
    assert.equal(contact.rockets[0].result,'miss');
    assert.equal(contact.rockets[0].object,'office');
    for(let i=0;i<10&&!jet.crashed;i++)jet.step(1/30,{},false,0);
    assert.ok(jet.crashed&&jet.pos.x>target.x+tallest.w/2+6,city.name+' stops the aircraft outside the wall');

    camera.position.copy(a);
    const seek=t=>terrain.update(camera,t,fronts[0],1);
    const hit=traceScenery(a,target);
    assert.equal(hit.kind,'office');
    assert.ok(hit.y>315);
    assert.ok(solidHit(a,target)<1);
    assert.ok(buzzCity({pos:hit.clone().add(new Vector3(7,0,0)),time:1,speed:260})>0);
    seek(1.2);
    assert.ok(shards.visible);
    assert.equal(damageScenery(hit,1,2),1);
    assert.equal(traceScenery(a,target),null);
    assert.equal(solidHit(a,target),Infinity);
    seek(2.1);
    assert.equal(plan.image.data[index],0);
    assert.equal(heights.data[footprint],0,'puddles stop reflecting destroyed buildings');
    seek(.5);
    assert.equal(plan.image.data[index],Math.fround(tallest.h));
    assert.ok(heights.data[footprint]>0);
    assert.ok(!shards.visible);
    assert.ok(solidHit(a,target)<1);
    resetScenery();
    const roof=traceScenery(target.clone().setY(800),target);
    assert.ok(roof.y>y+tallest.h);
    assert.equal(damageScenery(roof,1,3),1);
    assert.equal(traceScenery(a,target),null);
    resetScenery();
  }
  // Rainwater collects faster than it evaporates. Seeking back to dry
  // weather must also clear the film from the previous flight.
  const wet=(t,w,tier)=>{
    terrain.update(camera,t,fronts[w],1,tier);
    assert.equal(traffic.fidelityTier.value,tier);
    return traffic.urbanDamp.value;
  };
  assert.equal(wet(0,0,0),0);
  const storm=wet(.5,2,4);
  assert.ok(storm>0&&storm<1);
  const clear=wet(1,0,2);
  assert.ok(clear<storm&&clear>storm*.9);
  assert.equal(wet(.25,0,1),0);
  assert.equal(wet(5,2,3),1);
});
