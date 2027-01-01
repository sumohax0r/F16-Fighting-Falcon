import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';
import {tireWake} from '../dist/airflow.js';
import {airport} from '../dist/airfields.js';
import {surfaceClimate} from '../dist/surface-climate.js';
import {wheelRuts} from '../dist/wheel-ruts.js';
import {clearRoads,indexRoads} from '../dist/road-contact.js';

const near=(a,b,eps=.0001)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
function pilot(){
  return {pos:new T.Vector3(0,21.92,0),forward:new T.Vector3(0,0,-1),
    up:new T.Vector3(0,1,0),right:new T.Vector3(1,0,0),
    gear:1,grounded:true,speed:25,time:0,surface:'grass',ground:()=>20};
}

test('struts move separately, the fork steers without the bay, and wheels spin through a bounce',t=>{
  const previous=globalThis.document,gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const jet=createJet(true),leg=name=>jet.group.getObjectByName(name);
  const nose=leg('nose gear'),port=leg('main gear -1'),starboard=leg('main gear 1');
  const wheel=parent=>parent.getObjectByName('rolling wheel');
  const f={...pilot(),speed:9,steer:.34,yawRate:.42,leftStrut:.13,rightStrut:.04,noseStrut:.07};
  jet.update(.03,f);
  near(wheel(port).position.y+port.position.y,-1.599+.13);
  near(wheel(starboard).position.y+starboard.position.y,-1.599+.04);
  near(wheel(nose).position.y+nose.position.y,-1.678+.07);
  near(nose.rotation.y,0);
  near(wheel(nose).rotation.y,-f.steer);
  near(wheel(nose).position.x,-.114*Math.sin(f.steer));
  for(const [leg,height] of [[nose,.07],[port,.13],[starboard,.04]])
    for(const mesh of leg.children.filter(o=>o.isMesh))near(mesh.morphTargetInfluences[1],height/.366);
  assert.ok(wheel(port).rotation.x<wheel(starboard).rotation.x,'outside tyre travels farther');
  const before=wheel(port).rotation.x;
  jet.update(.03,{...f,grounded:false,speed:0});
  assert.ok(wheel(port).rotation.x<before,'airborne wheels coast');
  jet.update(.03,{...f,steer:0,noseStrut:0});
  near(wheel(nose).position.x,0);
});

test('a sideways roll deposits rubber only under the loaded main and throws sparks at the affected wing',()=>{
  const scene=new T.Scene(),update=tireWake(scene);
  const f={...pilot(),surface:'runway',skid:.87,slip:.14,scrape:.75,scrapeSide:-1,rightLoaded:false};
  f.pos.set(airport.x,airport.y+1.92,0);
  update(f,0,{rain:0},900,true,{particles:true});
  assert.equal(scene.children.length,1);
  const {geometry:g}=scene.children[0],{contact,origin,load}=g.attributes;
  assert.ok(load.getX(0)>.2);
  near(contact.getX(0),-1);
  near(contact.getZ(0),Math.sin(.14));
  assert.equal(load.getZ(1),-1);
  near(origin.getX(1),airport.x-4.83);
  near(origin.getY(1),airport.y);
  const field=surfaceClimate(airport),u=field.uniforms;
  field.update(0,{},3,f);
  f.pos.x+=Math.sin(.14);f.pos.z-=Math.cos(.14);
  field.update(.04,{},3,f);
  assert.ok(u.treadStamp.value[0].y>.1,'drift without braking');
  near(u.treadBias.value[0],-1);
  near(u.treadLine.value[0].z,Math.sin(.14));
  f.time=.04;f.surface='grass';f.scrapeSide=1;f.ground=()=>35;
  update(f,.04,{},900,true,{particles:true});
  const last=g.instanceCount-1;
  assert.equal(load.getZ(last),-2,'soil instead of sparks');
  near(origin.getX(last),f.pos.x+4.83,.001);
  f.scrape=0;f.grounded=false;f.time=.1;
  update(f,.06,{},900,true,{});
  assert.equal(g.instanceCount,last+1);
});

test('furrows follow hillside grade outside the airport and stop at a surfaced street',t=>{
  t.after(clearRoads);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const draw=wheelRuts(scene,{},'','');
  const f={...pilot(),ground:(x,z)=>20+.08*x+.04*z,noseLoaded:false};
  const mesh=scene.children[0],g=mesh.geometry;
  const {support,pressure,trackStart}=g.attributes;
  draw(camera,0,{},f,true,1,false);
  f.pos.z=-.3;draw(camera,.02,{},f,true,1,false);
  assert.equal(g.instanceCount,2);
  near(support.getX(0),f.ground(trackStart.getX(0),trackStart.getY(0)));
  near(support.getY(0),.08*.26);
  assert.ok(pressure.getX(0)>0);
  const road=new T.PlaneGeometry(30,30).rotateX(-Math.PI/2).translate(0,20.4,0);
  indexRoads(road,[{start:0,end:road.index.count}]);
  f.surface='road';f.skid=.92;f.pos.y=22.32;
  f.pos.z=-.6;draw(camera,.04,{},f,false,1,true);
  f.pos.z=-.9;draw(camera,.06,{},f,false,1,true);
  assert.equal(g.instanceCount,4);
  near(support.getX(2),20.4);
  assert.ok(pressure.getX(2)<0,'rubber in the same bounded batch');
  assert.equal(mesh.material.uniforms.drawGrooves.value,false);
  assert.equal(mesh.material.uniforms.drawRubber.value,true);
  draw(camera,.09,{},f,false,1,false);
  assert.equal(mesh.visible,false);
});
