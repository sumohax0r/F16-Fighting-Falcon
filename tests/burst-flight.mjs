import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from '../dist/three.module.js';
import {carrier,onDeck} from '../dist/airfields.js';
import {fragmentTrack} from '../dist/burst-flight.js';

const panel={dir:new Vector3(1,0,0),rate:5,roll:.7,seed:.41,spread:.36,arc:.43,delay:.06};
function aircraft(){
  return {p:new Vector3(120,600,-40),forward:new Vector3(0,0,-1),velocity:new Vector3(0,0,-180),
    surface:false,sea:false,material:'air',scale:1,phase:.3,floor:12,
    stations:[new Vector3(-5,.25,3),new Vector3(5,.25,3)]};
}
function at(track,t){
  const p=new Vector3();
  assert.equal(track.at(p,t),p);
  return p;
}

test('a detached panel carries aircraft momentum from its station and loses speed and spin',()=>{
  const jet=aircraft(),origin=jet.p.clone().add(jet.stations[1]);
  const path=fragmentTrack(jet,panel,1,()=>12,{storm:0});
  assert.equal(path.contact,null);
  assert.deepEqual(at(path,0),origin);
  const first=at(path,.5).sub(origin),next=at(path,1).sub(at(path,.5));
  assert.ok(first.x>next.x&&next.x>0);
  assert.ok(first.z<next.z&&next.z<0);
  assert.equal(path.spin(0),0);
  assert.ok(path.spin(.5)<path.spin(1)&&path.spin(1)<2*path.spin(.5));
  const reverse=fragmentTrack({...jet,velocity:jet.velocity.clone().negate()},panel,1,()=>12,{storm:0});
  assert.ok(at(reverse,.5).z>origin.z);
  // Reusing the target and its station transforms cannot move an existing trail.
  const before=at(path,.25);
  jet.p.set(0,0,0);
  jet.stations[1].set(0,0,0);
  jet.velocity.negate();
  assert.deepEqual(at(path,.25),before);
});

test('gravity acts from release while storm winds gradually carry a panel downwind',()=>{
  const jet=aircraft();
  const clear=fragmentTrack(jet,panel,0,()=>12,{storm:0});
  const storm=fragmentTrack(jet,panel,0,()=>12,{storm:1});
  const y=at(clear,0).y;
  assert.ok(Math.abs((y-at(clear,.02).y)/.02**2-4.905)<.1);
  assert.ok(y-at(clear,1).y>2&&y-at(clear,1).y<4.905);
  const drift=t=>at(storm,t).sub(at(clear,t));
  const early=drift(.5),late=drift(2);
  assert.ok(late.x<4*early.x&&early.x<0);
  assert.ok(late.z<4*early.z&&early.z<0);
  assert.equal(late.y,0);
});

test('a panel strikes the local slope, skips, and retraces the same path on rewind',()=>{
  const terrain=(x,z)=>12+.08*(x-120)-.04*(z+40);
  let probes=0;
  const ground=(x,z)=>{probes++;return terrain(x,z)};
  const jet={...aircraft(),p:new Vector3(120,32,-40),velocity:new Vector3(0,-10,-24),stations:null};
  const piece={...panel,dir:new Vector3(.6,-.8,0)};
  const launch=()=>fragmentTrack(jet,piece,0,ground,{storm:0});
  const path=launch(),count=probes;
  const {age,p,speed,water}=path.contact;
  assert.equal(water,false);
  assert.ok(age>0&&age<1);
  assert.ok(p.y>jet.floor&&Math.abs(p.y-terrain(p.x,p.z))<.1);
  assert.ok(at(path,age).distanceTo(p)<.1);
  const incoming=at(path,age-.01).distanceTo(at(path,age-.02))/.01;
  assert.ok(speed>0&&Math.abs(incoming-speed)<speed*.05);
  const bounce=at(path,age+.1);
  assert.ok(bounce.x>p.x&&bounce.y>terrain(bounce.x,bounce.z)+.1);
  const frame=t=>[at(path,t),path.spin(t)];
  const direct=frame(age+.1);
  for(let i=0;i<=270;i++){
    const pos=at(path,i/60);
    assert.ok(pos.y>=terrain(pos.x,pos.z)-.01);
  }
  assert.deepEqual(frame(age+.1),direct);
  assert.equal(probes,count);
  const replay=launch();
  assert.deepEqual(replay.contact,path.contact);
  assert.deepEqual([at(replay,age+.1),replay.spin(age+.1)],direct);
});

test('metal skips higher than rubble and earth under the same impulse',()=>{
  const event={...aircraft(),p:new Vector3(120,12,-40),velocity:null,stations:null,surface:true};
  function skip(material){
    const path=fragmentTrack({...event,material},panel,0,()=>12,{storm:0});
    const {age,p}=path.contact;
    assert.ok(age>.1&&at(path,age/2).y>event.floor);
    const rise=at(path,age+.05).y-p.y;
    assert.ok(rise>0&&at(path,age+1).y===event.floor);
    return rise;
  }
  const rubble=skip('masonry');
  assert.ok(skip('metal')>rubble&&rubble>skip('soil'));
});

test('only fragments landing within the carrier rim skip above the sea',()=>{
  const ship={...aircraft(),p:new Vector3(120,6,-40),velocity:null,stations:null,
    material:'ship',surface:true,sea:true,floor:0};
  const deck={...ship,p:new Vector3(carrier.x,carrier.y,carrier.z+carrier.halfLength-1),
    material:'deck',sea:false,floor:carrier.y,scale:.6};
  const launch=(event,z)=>fragmentTrack(event,{...panel,dir:new Vector3(0,0,z)},0,()=>-40,{storm:0});
  const dry=launch(deck,-1);
  assert.ok(onDeck(dry.contact.p.x,dry.contact.p.z));
  assert.equal(dry.contact.water,false);
  assert.ok(dry.contact.age>0&&Math.abs(dry.contact.p.y-deck.floor)<.1);
  assert.ok(at(dry,dry.contact.age+.1).y>deck.floor);
  for(const wet of [launch(deck,1),launch(ship,1)]){
    assert.ok(!onDeck(wet.contact.p.x,wet.contact.p.z));
    assert.equal(wet.contact.water,true);
    assert.equal(wet.contact.p.y,0);
    assert.ok(at(wet,wet.contact.age+.2).y<0);
  }
});
