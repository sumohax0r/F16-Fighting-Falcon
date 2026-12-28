import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {createStrikeSite} from '../dist/strike-campaign.js';
import {registerSolids,boxHit,solidHit} from '../dist/solids.js';
import {cameraActors,recordActors,actorContact} from '../dist/actor-solids.js';

const p=(x,y,z)=>new Vector3(x,y,z);
const jet=()=>new Flight({pos:[0,1500,0],speed:510,throttle:.88},()=>0,()=>{});

test('earliest padded hit handles parallel edges, point tests and unregistration',()=>{
  const a=p(0,1500,0),b=p(0,1500,-100);
  const register=z=>registerSolids('pole',(a,b,r)=>boxHit(a,b,r,0,1490,z-1,1,1510,z));
  const far=register(-60),near=register(-25);
  try{
    assert.equal(solidHit(a,b),.25);
    assert.equal(solidHit(a,b,1),.24);
    assert.equal(solidHit(a,a),Infinity);
    const inside=p(0,1500,-25);
    assert.equal(solidHit(inside,inside),0);
    near();
    assert.equal(solidHit(a,b),.6);
  }finally{near();far()}
});

test('Mach 1.5 wing clip stops at the first thin trunk between substeps',()=>{
  const f=jet();
  const remove=registerSolids('tree',(a,b,r)=>boxHit(a,b,r,4.7,1490,-1.02,4.8,1510,-1));
  try{
    f.step(1/120,{},false);
    assert.ok(f.crashed);
    assert.match(f.failure,/tree/);
    assert.ok(f.pos.z> -1.6&&f.pos.z< -1.3);
  }finally{remove()}
});

test('mission and opposition aircraft cross between rendered frames, hidden actors disappear',()=>{
  for(const key of ['storyFlight','opposition']){
    const f=jet(),actor={pos:p(-29,1500,0),kind:'fighter'},m={[key]:{actors:[actor]}};
    recordActors(f,m);actor.pos.x=29;
    actorContact(f,m);
    assert.ok(f.crashed&&f.surface==='air');
    cameraActors(m);
    assert.equal(solidHit(actor.pos,actor.pos),0);
    actor.hidden=true;
    assert.equal(solidHit(actor.pos,actor.pos),Infinity);
    cameraActors(null);
  }
});

test('network collisions skip local pilots, lost lives and respawn discontinuities',()=>{
  const f=jet(),peer={id:8,life:1,alive:true,pos:[-20,1500,0],rot:[0,0,0,1]};
  const m={playerId:7,networkFrame:{actors:[{...peer,id:7,pos:[0,1500,0]},peer]}};
  cameraActors(m);
  assert.equal(solidHit(f.pos,f.pos),Infinity);
  recordActors(f,m);peer.life++;peer.pos[0]=20;actorContact(f,m);
  assert.ok(!f.crashed);
  recordActors(f,m);peer.pos[0]=-20;actorContact(f,m);
  assert.ok(f.crashed);
  cameraActors(null);
});

test('the high mountain relay follows the visible roof through collapse and mission reset',()=>{
  const scene=new Scene(),update=createStrikeSite(scene);
  update({id:11});
  const roof=scene.getObjectByName('Deep Freeze relay').position.clone();
  roof.y+=15;
  assert.equal(solidHit(roof,roof),0);
  update({id:11,blast:true,blastAge:3});
  assert.equal(solidHit(roof,roof),Infinity);
  update({id:11});
  assert.equal(solidHit(roof,roof),0);
  update({id:0});
  assert.equal(solidHit(roof,roof),Infinity);
});
