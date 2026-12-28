import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from '../dist/three.module.js';
import {createAirport} from '../dist/airport.js';
import {traceWorld,strikeWorld,resetWorld} from '../dist/worldDamage.js';

test('a broken approach fitting loses both its steady beam and flash and can rewind',t=>{
  const scene=new Scene(),original=globalThis.document;
  const ctx=new Proxy({},{get:()=>()=>{}});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  let airport;
  try{airport=createAirport(scene)}finally{globalThis.document=original}
  t.after(()=>airport.dispose());
  const {params,position}=scene.getObjectByName('Airfield lights').geometry.attributes;
  const batch=scene.getObjectByName('Service equipment');
  const poses=batch.instanceMatrix.array,initial=poses.slice(),powers=params.array.slice();
  const ids=[];
  for(let i=0;i<params.count;i++)if(position.getX(i)===0&&position.getZ(i)===1630)ids.push(i);
  assert.deepEqual(ids.map(i=>params.getY(i)),[-5,11]);
  const p=traceWorld(new Vector3(2000,37,1630),new Vector3(2000,35,1630));
  assert.equal(p.kind,'airfield light');
  assert.equal(strikeWorld(p,.25,5,'gun'),1);
  const camera={position:new Vector3(2000,38,1640)};
  airport.update(camera,6,{});
  const broken=powers.slice();
  for(const i of ids)broken[4*i]=0;
  assert.deepEqual(params.array,broken);
  assert.notDeepEqual(poses,initial);
  airport.update(camera,4,{});
  assert.deepEqual(params.array,powers);
  assert.deepEqual(poses,initial);
  resetWorld();
});
