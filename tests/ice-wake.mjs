import test from 'node:test';
import assert from 'node:assert/strict';
import {iceWake} from '../dist/ice.js';
import {position} from '../dist/flight.js';
import {weather} from '../dist/atmosphere.js';

test('stationary wake reuses both buffers while lighting and camera changes stay live',()=>{
  let mesh;
  const update=iceWake({add(value){mesh=value}},null);
  const camera={near:1,position:position(20,11005,70)},w=weather(0);
  const f={pos:position(0,11000,0),right:position(1,0,0),engine:1,throttle:1};
  for(let i=0;i<6;i++){
    f.time=i*.1;f.distance=i*25;f.pos.z=-f.distance;
    update(f,w,camera,{});
  }
  const {position:vertices,parcel}=mesh.geometry.attributes;
  const v=vertices.version,p=parcel.version;
  assert.deepEqual(vertices.updateRanges,[{start:0,count:6*2*3}]);
  assert.deepEqual(parcel.updateRanges,[{start:0,count:6*2*4}]);
  const dusk=weather(1);
  camera.near=6;
  update(f,dusk,camera,{});
  assert.equal(mesh.material.uniforms.nearPlane.value,6);
  assert.equal(mesh.material.uniforms.sun.value,dusk.sun);
  assert.equal(vertices.version,v);
  assert.equal(parcel.version,p);
  camera.position.x-=32;
  update(f,dusk,camera,{});
  assert.equal(vertices.version,v+1);
  assert.equal(parcel.version,p);
  const before=vertices.array.slice();
  update(f,dusk,camera,{seek:true,replay:true,trace(start,end,visit){
    for(let i=0;i<6;i++)visit({...f,time:i*.1,distance:i*25,pos:position(0,11000,-i*25)},w);
  }});
  assert.equal(vertices.version,v+2);
  assert.equal(parcel.version,p+1);
  assert.deepEqual(vertices.array,before);
});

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
