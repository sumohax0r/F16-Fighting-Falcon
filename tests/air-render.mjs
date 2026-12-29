import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Quaternion} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {weather} from '../dist/atmosphere.js';
import {sortie} from '../dist/missions.js';
import {pursuit} from '../dist/pursuit.js';
import {sortieRoute} from '../dist/chart-sorties.js';
import {cameraActors} from '../dist/actor-solids.js';
import {solidHit} from '../dist/solids.js';
import {recorder} from '../dist/recorder.js';

function jet(id,x,z=-1000){
  return {id,pos:position(x,1800,z),rot:new Quaternion().setFromAxisAngle(position(0,1,0),x*.02),
    hdg:-x*.02,speed:215,fuel:1000,gear:0,age:1};
}
const shot=(serial,x)=>({serial,pos:position(x,1800,-700),rot:new Quaternion(),store:'missile',age:.5});
function scene(){
  const far=new Scene(),near=new Scene(),cam=new PerspectiveCamera(),sky=weather(0);
  const m=sortie(0,{enemies:true});
  m.foes=[jet('left',-8),jet('right',11)];m.foe=m.foes[0];m.target=m.foe.pos;m.air=true;
  m.rotation.copy(m.foe.rot);
  const apply=pursuit(far,near);
  const draw=time=>apply({time,ground:()=>-90},m,1/60,cam,sky);
  const craft=()=>far.children.filter(o=>o.name==='Kestrel range drone');
  cam.position.set(0,1800,-964);
  return {m,near,far,cam,draw,craft};
}

test('additional Free Flight aircraft share buffers while controlling their own engines, gear and pose',()=>{
  const {m,draw,craft}=scene();
  assert.equal(craft().length,1,'no second model before the additional aircraft is actually needed');
  const [left,right]=m.foes;
  right.servicePhase='refuel';right.fuel=0;right.gear=1;
  draw(0);
  const [first,second]=craft();
  assert.equal(craft().length,2);
  assert.ok(first.visible&&second.visible);
  assert.ok(first.geometry.attributes.position===second.geometry.attributes.position);
  assert.ok(first.geometry.index===second.geometry.index);
  assert.ok(first.material===second.material);
  assert.ok(first.geometry.drawRange.count>second.geometry.drawRange.count);
  assert.ok(second.getObjectByName('Kestrel landing gear').visible);
  assert.ok(!first.getObjectByName('Kestrel landing gear'));
  assert.ok(first.position.equals(left.pos)&&second.position.equals(right.pos));
  assert.ok(first.quaternion.equals(left.rot)&&second.quaternion.equals(right.rot));
  const detail=second.getObjectByName('Kestrel service panels and fittings');
  assert.ok(detail.visible);
  right.pos.z=-2000;draw(.04);
  assert.ok(!detail.visible&&first.getObjectByName(detail.name).visible);
  m.sensor=right.pos;
  m.foes.reverse();m.foe=right;m.target=right.pos;m.rotation.copy(right.rot);
  draw(.08);
  assert.ok(second.position.equals(right.pos)&&first.position.equals(left.pos));
  assert.ok(detail.visible&&!detail.layers.isEnabled(0)&&detail.layers.isEnabled(1));
  assert.ok(first.getObjectByName(detail.name).geometry.drawRange.count>detail.geometry.drawRange.count);
  m.foes.pop();draw(.12);
  assert.ok(!first.visible&&second.visible);
  m.foes.push(jet('replacement',90));draw(.16);
  assert.equal(craft().length,2);
  assert.ok(first.position.equals(m.foes[1].pos));
  m.foes.length=0;m.foe=null;m.sensor=null;draw(.18);
  assert.ok(!craft().some(o=>o.visible));
  m.foes=null;m.foe=left;draw(.19);
  assert.equal(craft().filter(o=>o.visible).length,1);
  assert.ok(first.position.equals(left.pos));
  m.enemies=m.sandbox=false;draw(.22);
  assert.ok(!craft().some(o=>o.visible));
});

test('both aircraft are solid to the camera and charted once through manual aim and handoff',t=>{
  const {m}=scene();
  t.after(()=>cameraActors(null));cameraActors(m);
  const [left,right]=m.foes;
  const tower=position(1200,10,-600);
  m.site={aim:tower};m.surfaceLabel='RADAR';
  assert.equal(solidHit(left.pos,left.pos),0);
  assert.equal(solidHit(right.pos,right.pos),0);
  for(const selected of [left,right]){
    m.target=selected.pos;m.foe=selected;
    const route=sortieRoute(m);
    assert.equal(route.points.length,1);
    assert.equal(route.points[0].x,selected.pos.x);
    assert.deepEqual(route.contacts.map(c=>c.label),['JET','RADAR']);
    assert.notEqual(route.contacts[0].x,selected.pos.x);
  }
  m.target=null;m.freeAim=true;m.lead=tower;
  const manual=sortieRoute(m);
  assert.deepEqual(manual.contacts.map(c=>c.x),[-8,11]);
  assert.equal(manual.points[0].label,'RADAR');
  m.foes.pop();
  assert.equal(solidHit(right.pos,right.pos),Infinity);
  assert.equal(sortieRoute(m).contacts.length,1);
});

test('scrubbing two launches preserves aircraft, flight paths and lock identity across a close pass',()=>{
  const {m}=scene(),tape=recorder(),w=weather(1);
  const f=new Flight({pos:[0,1800,0],hdg:0,speed:220,throttle:.6},()=>0,()=>{});
  const frame=time=>{f.time=time;tape.record(f,m,w,0)};
  const [left,right]=m.foes;
  m.airTracks=m.foes.map((a,i)=>({id:a.id,pos:a.pos,selected:!i,away:false,lock:i?.7:1,ready:!i}));
  m.sensor=left.pos;
  frame(0);
  const a=shot(1,-8),b=shot(2,11);
  m.rockets.push(a);m.shots=1;
  m.foes.reverse();m.airTracks.reverse();
  m.foe=right;m.target=m.sensor=right.pos;m.rotation.copy(right.rot);
  m.airTracks[0].selected=true;m.airTracks[0].lock=.9;
  m.airTracks[1].selected=false;m.airTracks[1].away=true;m.airTracks[1].lock=0;
  left.pos.x+=1;right.pos.x+=1;
  frame(.02);
  assert.equal(tape.end,.02);
  m.rockets.push(b);m.shots=2;
  m.airTracks[0].lock=0;m.airTracks[0].away=true;
  frame(.7);
  m.rockets.shift();m.foes.pop();m.airTracks.pop();
  b.pos.z-=26;b.age+=.05;
  frame(.75);
  m.rockets.length=0;m.foes.length=0;m.airTracks.length=0;m.target=m.foe=null;
  frame(.76);
  right.pos.setScalar(12345);left.pos.setScalar(2314);
  assert.equal(tape.end,.76);
  assert.deepEqual(tape.events().map(n=>n.name),['Launch','Launch']);
  const start=tape.sample(.01).op;
  assert.equal(start.foe,start.foes[0]);
  assert.equal(start.foe.id,'left');
  assert.equal(start.foe.pos.x,-7.5);
  assert.ok(start.foe.rot.equals(start.rotation));
  assert.equal(start.target.x,-7.5);
  assert.equal(start.sensor.x,-7.5);
  assert.equal(start.airTracks[0].lock,1);
  assert.ok(start.airTracks[0].selected&&!start.airTracks[0].away);
  assert.ok(Math.abs(start.airTracks[1].lock-.8)<1e-6);
  const switched=tape.sample(.02).op;
  assert.equal(switched.foe.id,'right');
  assert.ok(switched.airTracks[0].selected&&switched.airTracks[1].away);
  assert.equal(switched.airTracks[0].lock,.9);
  assert.equal(switched.target.x,12);
  const pair=tape.sample(.725).op;
  assert.equal(pair.rockets.length,2);
  const survivor=pair.rockets[1];
  assert.ok(Math.abs(survivor.pos.z+713)<1e-8);
  assert.equal(tape.sample(.75).op.rockets[0],survivor);
  const end=tape.sample(.76).op;
  assert.equal(end.rockets.length,0);
  assert.equal(end.foe,null);
  assert.equal(end.foes.length,0);
  assert.equal(end.airTracks.length,0);
  assert.equal(tape.sample(.02).op.foe.pos.x,12);
  assert.equal(tape.sample(.01).op.airTracks[0].pos.x,-7.5);
});

test('story and multiplayer track snapshots omit live object references and retain IDs and labels',()=>{
  for(const id of [0,26]){
    const tape=recorder(),w=weather(0),f=new Flight({pos:[0,1800,0],hdg:0,speed:220,throttle:.6},()=>0,()=>{});
    const m=sortie(id),track={id:id?'raider-2':9,label:'Second',selected:true,pos:position(30,1800,0),lock:.25,away:false};
    m.targetId=track.id;m.target=track.pos;track.target={sensitive:true};m.airTracks=[track];
    tape.record(f,m,w,0);
    f.time=.1;track.pos.x=40;track.lock=.75;tape.record(f,m,w,0);
    const {op}=tape.sample(.05);
    assert.equal(op.airTracks[0].id,track.id);
    assert.equal(op.targetId,track.id);
    assert.equal(op.airTracks[0].label,'Second');
    assert.equal(op.airTracks[0].pos.x,35);
    assert.equal(op.airTracks[0].lock,.5);
    assert.equal(op.airTracks[0].target,undefined);
    assert.equal(op.target.x,35);
  }
});
