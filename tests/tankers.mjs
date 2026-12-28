import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {locations,sortie} from '../dist/missions.js';
import {attach,jettison,coreFuel} from '../dist/payload.js';
import {bestTanker,startTankers,serviceStep,requestTanker} from '../dist/tankers.js';
import {toggleFuelRoute,selectTanker} from '../dist/fuel-guide.js';
import {setWaypoint,waypoint} from '../dist/navigation.js';
import {recorder} from '../dist/recorder.js';
import {weather} from '../dist/atmosphere.js';

const quiet=()=>{};
function setup(seed='atlas',practice=true){
  const events=[],sound=id=>events.push(id);
  const f=new Flight(locations.find(p=>p.tanker).start,()=>0,sound),m=sortie(0);
  attach(f,m,{});f.fuel*=.42;
  startTankers(m,{seed,practice});
  const t=m.tankers[0];
  function tick(u={},dt=1/120,net){
    f.step(dt,u,false);
    serviceStep(f,m,dt,u,sound,quiet,net);
  }
  return {f,m,t,events,tick};
}
function fly(s,seconds,hz=120){
  for(let i=0;i<Math.round(seconds*hz);i++)s.tick({brake:s.f.time>=1&&s.f.time<2.6},1/hz);
}
test('Atlas tracks are seeded by match, spread across altitudes and excluded from missions',()=>{
  const a={},b={},c={},d={id:5};
  for(const m of [a,b,c,d])startTankers(m,{seed:m===c?'east':'west',time:164.27});
  assert.deepEqual(a,b);
  assert.ok(!d.tankers);
  assert.equal(a.tankers.length,6);
  for(const t of a.tankers){
    assert.ok(t.pos.y>=7000&&t.pos.y<10500);
    assert.ok(t.pos.distanceTo(c.tankers[t.id].pos)>1000);
    assert.ok(t.forward.distanceTo(position(0,0,-1).applyQuaternion(t.rot))<1e-6);
  }
});
test('N cycles an airborne receiver through moving intercept, base and previous waypoint',()=>{
  const s=setup(),{f,m}=s;
  setWaypoint(f,425,-850,140);
  const manual=waypoint(f).clone(),best=bestTanker(f,m);
  toggleFuelRoute(f,m,quiet);
  assert.equal(m.refueling.target,best);
  const mark=waypoint(f).clone();
  fly(s,.5);
  assert.ok(mark.distanceTo(waypoint(f))>90);
  toggleFuelRoute(f,m,quiet);
  assert.equal(m.refueling,null);
  assert.ok(waypoint(f).y<100);
  toggleFuelRoute(f,m,quiet);
  assert.deepEqual(waypoint(f),manual);
  selectTanker(f,m,2);
  setWaypoint(f,720,420,80);
  s.tick();
  assert.equal(m.refueling,null);
  assert.equal(waypoint(f).x,720);
});
test('a fast pass or raised nose cannot draw fuel, and contact with the airframe is fatal',()=>{
  const {f,m,t,tick}=setup();
  requestTanker(f,m,t);
  for(let i=0;i<500;i++)tick();
  assert.equal(t.boom,0);
  assert.equal(m.refueling.delivered,0);
  f.speed=t.speed;f.rot.setFromAxisAngle(position(1,0,0),.27);f.sync();
  for(let i=0;i<75;i++)tick();
  assert.ok(!m.refueling.assist);
  f.pos.copy(t.pos);
  tick();
  assert.ok(f.crashed);
  assert.match(f.failure,/Atlas 1/);
  assert.equal(m.refueling,null);
});
test('approach, boom deployment, fuel and disconnect agree across physics rates',()=>{
  for(const hz of [120,144,240]){
    const s=setup(),{f,m,t,events}=s;
    setWaypoint(f,130,240,10);requestTanker(f,m,t);
    const start=f.fuel;
    fly(s,14.8,hz);
    assert.ok(t.boom>0&&t.boom<1);
    assert.equal(m.refueling.delivered,0);
    assert.ok(f.fuel<start);
    fly(s,5.2,hz);
    assert.equal(m.refueling.phase,'connected');
    const nozzle=t.nozzle.clone().applyQuaternion(t.rot).add(t.pos);
    const port=position(0,.728,-.886).applyAxisAngle(position(1,0,0),f.aoa).applyQuaternion(f.rot).add(f.pos);
    assert.ok(port.distanceTo(nozzle)<.001);
    assert.ok(f.fuel>start&&f.fuel<f.fuelCapacity);
    fly(s,9,hz);
    assert.equal(m.refueling.phase,'complete');
    assert.ok(f.fuel>=f.fuelCapacity-6&&f.fuel<=f.fuelCapacity);
    fly(s,3,hz);
    assert.ok(!t.connected&&!t.boom&&!m.refueling);
    assert.equal(waypoint(f).z,240);
    assert.equal(events.filter(x=>x==='tankerOn').length,1);
    assert.equal(events.filter(x=>x==='tankerOff').length,1);
  }
});
test('banked joins follow the aft socket into a turn, including the tightest patrols',()=>{
  for(const seed of [5,11,23,40,65]){
    const {m,f,tick}=setup(seed,false),t=m.tankers[5];
    t.start=t.leg-1400;
    serviceStep(f,m,0,{},quiet,quiet);
    f.pos.set(8,-13,186).applyQuaternion(t.rot).add(t.pos);
    f.rot.copy(t.rot);f.speed=t.speed-5;f.sync();
    requestTanker(f,m,t);
    for(let i=0;i<120*18;i++)tick();
    assert.equal(m.refueling.phase,'connected');
    assert.ok(Math.abs(m.refueling.dx)<.5);
    assert.ok(t.bank>.28);
  }
});
test('refueling neither restores jettisoned tanks nor replenishes spent missiles',()=>{
  const s=setup(),{f,m,t}=s;
  assert.ok(jettison(f));f.loadout.missiles=0;
  requestTanker(f,m,t);
  fly(s,32);
  assert.equal(f.fuelCapacity,coreFuel);
  assert.ok(f.fuel>coreFuel-50&&f.fuel<=coreFuel);
  assert.equal(f.loadout.missiles,0);
  assert.ok(f.loadout.droppedAt>=0);
});
test('steering, power, weapon tracking and the fuel key interrupt transfer immediately',()=>{
  for(const u of [{roll:.8},{brake:true},{throttle:-1},{watch:true},{route:true}]){
    const s=setup(),{f,m,t}=s;requestTanker(f,m,t);
    fly(s,19);
    assert.ok(t.connected);
    const fuel=f.fuel;
    if(u.route)toggleFuelRoute(f,m,quiet);
    f.step(1/120,u,false);
    serviceStep(f,m,1/120,u,quiet,quiet,null,u.watch);
    assert.ok(f.fuel<fuel);
    assert.ok(!t.connected&&!m.refueling?.assist);
  }
});
test('multiplayer uses the shared clock, pauses and disconnects safely during resync',()=>{
  const {f,m,t,tick}=setup();
  const net={frame:{time:160,actors:[{id:'a',alive:true}]},id:'a',room:{paused:false},recovery:0};
  tick({},1/120,net);assert.equal(t.time,160);
  const other={};startTankers(other,{seed:'atlas',time:160,practice:true});
  assert.deepEqual(t.pos,other.tankers[0].pos);
  net.room.paused=true;tick({},1/120,net);
  assert.equal(t.time,160);
  requestTanker(f,m,t);
  net.frame=null;net.recovery++;
  tick({},1/120,net);
  assert.equal(m.refueling,null);
  assert.equal(t.time,160);
});
test('flight recorder retains the connected boom and contact event after release',()=>{
  const s=setup(),{f,m,t}=s;
  const tape=recorder(),w=weather(0);
  requestTanker(f,m,t);
  fly(s,14);tape.record(f,m,w,0,true);
  fly(s,3);tape.record(f,m,w,0,true);
  const p=t.pos.clone(),time=f.time;
  fly(s,15);tape.record(f,m,w,0,true);
  assert.ok(!t.connected);
  assert.ok(tape.events().some(e=>e.name==='Tanker contact'));
  const recorded=tape.sample(time).op.tankers[0];
  assert.ok(recorded.connected);
  assert.deepEqual(recorded.pos,p);
  assert.equal(recorded.boom,1);
});
