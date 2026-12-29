import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';
import {carrier,gearY} from '../dist/airfields.js';
import {Flight} from '../dist/flight.js';
import {recorder} from '../dist/recorder.js';
import {sortie} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';

const v=(...xyz)=>new T.Vector3(...xyz);
const cable='Tensioned arresting cable',name='Arresting hook';
function plane(){
  const old=globalThis.document,gradient=()=>({addColorStop(){}});
  const context=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>context})};
  try{return createJet(true)}finally{if(old)globalThis.document=old;else delete globalThis.document}
}
function lowest(mesh){
  const p=mesh.geometry.attributes.position,a=v();
  let y=Infinity;
  for(let i=0;i<p.count;i++)y=Math.min(y,a.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).y);
  return y;
}

test('camera, stowed travel and ordinary gear deployment never expose the hook or a loose cable',()=>{
  const jet=plane(),g=jet.group,arm=g.getObjectByName(name);
  const camera=new T.PerspectiveCamera(60,16/9,.1,10000);
  const wire=carrier.wires[0];
  assert.equal(arm.visible,false,'new preview model');
  g.position.set(carrier.x,carrier.y+gearY,carrier.z+wire-40);
  for(const eye of [null,v(0,2,19),v(6,-1,1),v(0,-6,2),v(-75,-8,200)]){
    if(eye)camera.position.copy(g.position).add(eye);
    const draw=state=>jet.update(0,state,eye?camera:null,eye?720:0);
    draw({gear:.99,hook:true,hookExtension:.6});
    assert.ok(arm.visible,'fully lowered gear on a stern approach');
    draw({gear:1,caughtWire:wire,hookExtension:.8});
    const rope=g.getObjectByName(cable);
    assert.ok(arm.visible&&rope.visible,'cable holds the arm down');
    const arrestedAngle=arm.rotation.x;
    draw({gear:1,hook:true,hookExtension:1,caughtWire:wire});
    assert.equal(arm.rotation.x,arrestedAngle);
    for(const state of [
      {gear:1,hook:false,hookExtension:1,grounded:true},
      {gear:1,hook:false,hookExtension:.75},
      {gear:.98,gearTarget:1,hook:true},
      {gear:1,gearTarget:0,hook:true,hookExtension:1},
      {gear:0,hook:true,caughtWire:wire},
      {gear:1,caughtWire:12345},
      {gear:1,grounded:true},{gear:1},{title:true},{portrait:true},{}
    ]){
      draw(state);
      assert.ok(!arm.visible&&!rope.visible,JSON.stringify(state));
    }
  }
});

test('the deployed hook is visible behind and abeam, clears the nozzle and yields under strut compression',()=>{
  const jet=plane(),g=jet.group,arm=g.getObjectByName(name);
  const [mesh]=arm.children;
  assert.equal(arm.children.length,1);
  assert.equal(g.getObjectByName(cable),undefined);
  const solid=[];
  g.traverse(o=>{if(o.isMesh&&!o.material.transparent)solid.push(o)});
  let old=Infinity;
  for(let i=0;i<=10;i++){
    jet.update(0,{gear:1,hook:true,hookExtension:i/10});
    assert.equal(arm.visible,i>0);
    g.updateMatrixWorld(true);
    const y=lowest(mesh);
    assert.ok(y<old&&y>=-gearY);
    old=y;
    const p=mesh.geometry.attributes.position,a=v();
    for(let j=0;j<p.count;j++){
      a.fromBufferAttribute(p,j).applyMatrix4(mesh.matrixWorld);
      if(a.z>=5.174)assert.ok(a.y<-.727,'shank should stay below exhaust');
    }
  }
  assert.ok(old< -gearY+.025);
  for(const eye of [v(0,1,16),v(-6,-.9,7),v(3,-1.4,3)]){
    const ray=new T.Raycaster(eye,v(0,-1.73,5.42).sub(eye).normalize());
    assert.equal(ray.intersectObjects(solid,false)[0]?.object.parent.name,name);
  }
  for(const [strut,pitch,bank] of [[0,0,0],[0,.115,.08],[.06,0,0],[.16,0,0],[.31,0,0]]){
    g.position.set(carrier.x,carrier.y+gearY-strut,carrier.z+70);
    g.rotation.set(pitch,0,bank);
    jet.update(0,{gear:1,grounded:!pitch,strut,hook:true,hookExtension:1});
    g.updateMatrixWorld(true);
    const gap=lowest(mesh)-carrier.y;
    assert.ok(gap>=0&&gap<.035,'shoe/deck gap '+gap);
  }
});

test('wire endpoints remain on both deck sheaves even when the aircraft is yawed, off centre or rewound',()=>{
  const jet=plane(),g=jet.group,arm=g.getObjectByName(name);
  const ring=(wire,i)=>{
    const p=wire.geometry.attributes.position,center=v(),r=v();
    const offset=i<0?p.count+10*i:10*i;
    for(let j=0;j<10;j++)center.add(r.fromBufferAttribute(p,offset+j));
    return center.multiplyScalar(.1).applyMatrix4(wire.matrixWorld);
  };
  let wire;
  for(const z of carrier.wires)for(const x of [-17,0,16]){
    g.position.set(carrier.x+x,carrier.y+gearY,carrier.z+z-44);
    g.rotation.y=x*.012;
    jet.update(0,{gear:1,grounded:true,hookExtension:1,caughtWire:z});
    g.updateMatrixWorld(true);
    wire??=g.getObjectByName(cable);
    assert.ok(wire.visible);
    for(const s of [-1,1]){
      const anchor=v(carrier.x+s*carrier.wireHalfWidth,carrier.y+.09,carrier.z+z);
      assert.ok(ring(wire,s<0?0:-1).distanceTo(anchor)<1e-4);
      const slot=v(s*.054,-1.815,5.4).applyMatrix4(arm.children[0].matrixWorld);
      assert.ok(ring(wire,s<0?5:-6).distanceTo(slot)<1e-5);
    }
    jet.update(0,{gear:1,hookExtension:.9});
    assert.equal(wire.visible,false);
    assert.equal(arm.visible,false);
  }
  const camera=new T.PerspectiveCamera();
  camera.position.copy(g.position).add(v(0,6,18));
  jet.update(0,{gear:0},camera,720);
  assert.equal(arm.visible,false);
});

test('a carrier arrival can be replayed through extension, sustained cable engagement and release',()=>{
  const f=new Flight({pos:[carrier.x+4,carrier.y+gearY+22.5,carrier.z+580],
    speed:84,gear:1,throttle:.272,hdg:0,pitch:-3},()=>-100,()=>{});
  const tape=recorder(),mission=sortie(0),sky=weather(1);
  let caught;
  for(let i=0;i<600;i++){
    tape.record(f,mission,sky,0);
    f.step(1/60,{},false);
    if(f.caughtWire&&!caught)caught={wire:f.caughtWire,time:f.time};
  }
  assert.ok(caught,'no arrest');
  assert.equal(tape.sample(9.9).jet.caughtWire,null);
  assert.equal(tape.sample(9.9).jet.hookExtension,0);
  const {jet}=tape.sample(caught.time+.5);
  assert.ok(jet.hook&&jet.arrest>0);
  assert.equal(jet.caughtWire,caught.wire);
  assert.equal(jet.hookExtension,1);
  assert.ok(tape.sample(.3).jet.hookExtension>.3&&tape.sample(.3).jet.hookExtension<.6);
  assert.equal(tape.sample(.3).jet.caughtWire,null);

  const model=plane(),group=model.group;
  for(const [time,arm,rope] of [[.3,true,false],[caught.time+.5,true,true],[9.9,false,false],
      [caught.time+.5,true,true],[.3,true,false],[0,false,false]]){
    const {jet}=tape.sample(time);
    group.position.copy(jet.pos);group.quaternion.copy(jet.rot);
    model.update(0,jet);
    assert.equal(group.getObjectByName(name).visible,arm);
    assert.equal(!!group.getObjectByName(cable)?.visible,rope);
  }
});
