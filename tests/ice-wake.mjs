import test from 'node:test';
import assert from 'node:assert/strict';
import {iceWake} from '../dist/ice.js';
import {position} from '../dist/flight.js';
import {weather} from '../dist/atmosphere.js';

test('high altitude wake stays bounded and disperses after a crash',()=>{
  let mesh;
  const update=iceWake({add(value){mesh=value}},null);
  const w=weather(0),camera={near:1,position:position(20,11005,70)};
  const f={pos:position(0,11000,0),right:position(1,0,0),engine:1,throttle:1};
  for(let i=0;i<400;i++){
    f.time=i*.1;
    f.distance=i*25;
    f.pos.z=-f.distance;
    update(f,w,camera,{});
  }
  const geo=mesh.geometry;
  assert.ok(mesh.visible);
  assert.ok(geo.drawRange.count>0&&geo.drawRange.count<=geo.index.count);
  assert.ok(geo.attributes.position.array.every(Number.isFinite));
  f.crashed=true;
  f.crashTime=1;
  update(f,w,camera,{});
  assert.equal(geo.attributes.parcel.getW(0),0);
  assert.ok(geo.attributes.parcel.getW(1)===0&&geo.attributes.parcel.getW(2)>0);
  f.crashTime=29;
  update(f,w,camera,{});
  assert.equal(mesh.visible,false);
});
