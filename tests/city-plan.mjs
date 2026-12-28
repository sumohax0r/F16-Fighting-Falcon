import test from 'node:test';
import assert from 'node:assert/strict';
import {cities,cityPlan,inCity} from '../dist/skyline-plan.js';

const near=(x,z,line)=>line.slice(1).some(([b,d],i)=>{
  const [a,c]=line[i],dx=b-a,dz=d-c;
  const f=Math.max(0,Math.min(1,((x-a)*dx+(z-c)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(x-a-f*dx,z-c-f*dz)<1;
});
for(const city of cities)test(city.name+' has connected roads, occupied frontage and open terrain outside the core',()=>{
  const {roads,lots}=cityPlan(city);
  for(const road of roads)for(const [x,z] of [road.line[0],road.line.at(-1)]){
    assert.ok(roads.some(other=>other!==road&&near(x,z,other.line)),city.name+' dead end '+x+','+z);
  }
  const neighbours=lots.filter(l=>!l.core);
  assert.ok(neighbours.some(l=>Math.hypot(l.x-city.x,l.z-city.z)>1100));
  for(const b of neighbours){
    assert.ok(roads.some(r=>near(...b.entry,r.line)));
    assert.ok(inCity(b.x,b.z));
    assert.ok(Math.abs(b.dx**2+b.dz**2-1)<1e-6);
  }
  assert.ok(roads.some(r=>r.line.length>18));
  assert.ok([-1,1].some(i=>[-1,1].some(j=>!inCity(city.x+710*i,city.z+710*j))));
});
