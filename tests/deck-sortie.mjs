import test from 'node:test';
import assert from 'node:assert/strict';
import sortie from '../dist/deck-sortie.js';
import {Flight,position,RAD} from '../dist/flight.js';
import {carrier,airport,gearY} from '../dist/airfields.js';
import {attach} from '../dist/payload.js';
import {prepareOperation} from '../dist/operations.js';
import {sortie as mission,tick as tickMission} from '../dist/missions.js';

const ground=()=>-200,silent=()=>{};
function scenario(difficulty=0){
  const m=prepareOperation({id:13,difficulty,path:sortie.spec.route.map(p=>position(...p)),index:0,done:false});
  const s={actors:[],flags:{}};
  sortie.prepare(m,s);
  const f=new Flight(sortie.spec.start,ground,silent);
  attach(f,m,{tip:'missileHeavy',outer:'missileLite'});
  function tick(dt=.1,pilot=f){
    if(pilot.failure||m.done)return;
    pilot.time+=dt;
    m.ready=false;m.button='';m.aim=0;
    sortie.tick(pilot,m,dt,silent,silent,ground,s);
    m.action=false;
  }
  function draw(){
    for(let i=0;i<600&&!s.cleared;i++){
      f.pos.x-=21.5;
      tick();
    }
    assert.equal(s.cleared,1);
    assert.equal(m.shots,0);
  }
  function join(lead=false){
    for(let i=0;i<4400&&!s.landed;i++){
      f.pos.copy(s.kite.pos);f.pos.x+=700;
      m.action=lead&&m.ready&&m.button==='Lead';
      tick();
    }
    assert.ok(s.landed,f.failure||'Kite missed final');
    assert.equal(m.done,false);
  }
  return {m,s,f,tick,draw,join};
}

test('an unopposed patrol reaches Kite before she can land',()=>{
  const {f,tick,m}=scenario();
  f.pos.z+=10000;
  for(let i=0;i<1400;i++)tick();
  assert.match(f.failure,/Kite was hit/);
  assert.equal(m.done,false);
});

test('the opening intercept uses a real guided shot and the next patrol waits its turn',()=>{
  const {f,tick,m,s}=scenario(3);
  for(let i=0;i<2400&&!s.cleared;i++){
    f.pos.x-=215/60;
    m.action=m.ready;
    tick(1/60);
  }
  assert.equal(m.shots,1);
  assert.equal(m.loadout.missiles,3);
  assert.equal(s.cleared,1);
  assert.equal(s.total,4);
  assert.equal(s.actors.filter(a=>a.hostile&&!a.hidden).length,1);
  assert.equal(m.impacts?.length,1);
});

function recoverAtCarrier(lead=false){
  const {draw,join,tick,m,s}=scenario();
  draw();join(lead);
  const flight=new Flight({pos:[carrier.x,carrier.y+gearY+430*Math.tan(3*RAD),carrier.z+carrier.touchdown+430],pitch:-3,
    speed:84,gear:1,throttle:.272,hdg:0},ground,silent);
  attach(flight,m,{tip:'missileHeavy',outer:'missileLite'});
  m.loadout.missiles=0;flight.fuel=900;
  const step=(inputs={})=>{
    flight.step(1/60,inputs,false);tick(1/60,flight);
  };
  for(let i=0;i<1200&&!m.parking?.active&&!m.done&&!flight.failure;i++)step();
  assert.ok(flight.arrested&&m.parking?.active,flight.failure||m.text);
  return {m,s,flight,step};
}

test('a decoy pass leaves the deck clear and only a real arrested stop completes service',()=>{
  const {m,s,flight,step}=recoverAtCarrier();
  const firstFuel=flight.fuel;
  for(let i=1;i<150;i++)step();
  assert.ok(!m.done&&!flight.catReady);
  assert.equal(m.loadout.missiles,2);
  assert.ok(flight.fuel>firstFuel&&flight.fuel<flight.fuelCapacity);
  for(let i=150;i<300;i++)step();
  assert.ok(m.done,flight.failure||m.text);
  assert.ok(s.clean&&s.flags.carrier);
  assert.ok(flight.catReady);
  assert.equal(m.loadout.missiles,4);
  assert.equal(flight.fuel,flight.fuelCapacity);
});

test('early tow after a catch completes recovery with only the stores already mounted',()=>{
  const {m,s,flight,step}=recoverAtCarrier();
  for(let i=0;i<90;i++)step();
  for(let i=0;i<45;i++)step({throttle:1});
  assert.ok(m.done&&s.clean&&s.flags.carrier&&flight.catReady);
  assert.equal(m.loadout.missiles,1);
  assert.ok(flight.fuel>900&&flight.fuel<flight.fuelCapacity);
  assert.ok(!m.parking?.active);
  assert.match(m.text,/Early tow/);
  assert.doesNotMatch(s.reward,/refueled/);
});

test('Lead needs three continuous airborne seconds and a deliberate press, then pauses at wide spacing',()=>{
  const {draw,m,s,tick,f}=scenario();
  draw();
  const follow=(seconds,gap=700)=>{
    for(let i=0;i<seconds*10;i++){
      f.pos.copy(s.kite.pos);f.pos.x+=gap;
      tick();
    }
  };
  m.action=true;follow(2);
  assert.equal(m.button,'Lead');
  assert.ok(!m.ready&&!s.leading&&m.aim>0);
  f.grounded=true;follow(.1);
  assert.equal(m.aim,0);
  f.grounded=false;follow(2);
  follow(.1,3000);
  assert.equal(m.aim,0);
  follow(3);
  assert.ok(m.ready&&!s.leading);
  assert.equal(s.saved,0);
  m.action=true;follow(2);
  assert.equal(m.button,'');
  assert.ok(s.leading&&Math.abs(s.saved-1)<1e-6);
  const saved=s.saved;
  follow(2,3100);
  assert.equal(s.saved,saved);
  assert.match(m.text,/Resume lead/);
  follow(2);
  assert.ok(s.saved>saved);
  assert.equal(m.shots,0);
});

test('Lead saves real flight time on either route, with an unchanged final approach and landing',()=>{
  for(const divert of [false,true]){
    const fly=lead=>{
      const run=divert?diversion():scenario();
      if(!divert)run.draw();
      const {m,f,s}=run;
      run.join(lead);
      assert.ok(s.kite.hidden&&!m.done&&m.index===2);
      assert.equal(s.divert,divert);
      assert.equal(m.button,'');
      return {time:f.time,saved:s.saved};
    };
    const normal=fly(false),fast=fly(true);
    assert.equal(normal.saved,0);
    assert.ok(fast.saved>(divert?30:18));
    assert.ok(Math.abs(normal.time-fast.time-fast.saved)<.3);
  }
});

test('the debrief credits a no-shot return and the time earned without changing the ribbon',()=>{
  const {m,s,step}=recoverAtCarrier(true);
  for(let i=0;i<300&&!m.done;i++)step();
  assert.ok(m.done&&s.clean&&s.flags.carrier);
  assert.match(s.reward,/without firing/);
  assert.match(s.reward,/saved 19 s/);
});

test('neither a runway stop without diversion nor missing the wire can grant supplies',()=>{
  const {draw,join,tick,m,f}=scenario();
  draw();join();
  f.gear=1;f.grounded=true;f.speed=0;f.fuel=500;m.loadout.missiles=0;
  for(const field of [airport,carrier]){
    f.pos.set(field.x,field.y+gearY,field.z);
    tick(6);
    assert.ok(!m.done&&!m.parking?.active);
    assert.equal(f.fuel,500);
    assert.equal(m.loadout.missiles,0);
  }
});

test('the mission loop services a trapped escort once per frame and only on the authorized deck',()=>{
  for(const divert of [true,false]){
    const m=mission(13,{difficulty:0}),f=new Flight({pos:[carrier.x,carrier.y+gearY,carrier.z+48],
      grounded:true,speed:0,gear:1,throttle:0,hdg:0},ground,silent);
    attach(f,m,{tip:'missileHeavy',outer:'missileLite'});
    m.loadout.missiles=0;f.fuel=800;f.time=150;f.arrested=true;
    Object.assign(m.storyFlight,{landed:true,trapped:true,divert});
    for(let i=0;i<25;i++)tickMission(f,m,.1,silent,silent,ground);
    assert.equal(m.done,false);
    if(divert){
      assert.ok(f.catReady&&!m.parking?.active);
      assert.deepEqual([f.fuel,m.loadout.missiles],[800,0]);
    }else{
      assert.ok(!f.catReady&&m.parking?.active);
      assert.ok(Math.abs(f.fuel-(800+f.fuelCapacity)/2)<1e-6);
      assert.equal(m.loadout.missiles,2);
    }
  }
});

test('a bolter gets a fresh approach with no reappearing patrol',()=>{
  const {draw,join,tick,m,s,f}=scenario();
  draw();join();
  f.forward.set(0,0,-1);f.pos.copy(m.path[2]);tick();
  assert.equal(m.index,3);
  f.pos.copy(m.path[3]);f.pos.z=carrier.z+carrier.wires.at(-1)-4;tick();
  assert.equal(s.bolters,0,'the hook can still reach the last wire');
  f.pos.z-=3;tick();
  assert.equal(s.bolters,1);
  assert.equal(m.index,2);
  assert.equal(s.foe,null);
  assert.equal(m.done,false);
});

test('a second contact reaching the ship diverts both flights to North Coast',()=>{
  const {join,tick,m,s,f}=diversion();
  join();
  f.gear=1;f.grounded=true;f.speed=0;
  f.fuel=1000;f.damage=.4;m.loadout.missiles=0;
  f.pos.set(carrier.x,carrier.y+gearY,carrier.z);tick();
  assert.equal(m.done,false);
  assert.equal(f.fuel,1000);
  f.pos.set(airport.x,airport.y+gearY,airport.z);tick(2.5);
  assert.ok(!m.done&&m.parking?.active);
  assert.deepEqual([f.fuel,f.damage,m.loadout.missiles],[(1000+f.fuelCapacity)/2,.2,2]);
  f.speed=8;tick();
  assert.ok(!m.done&&!m.parking?.active);
  assert.deepEqual([f.fuel,f.damage,m.loadout.missiles],[(1000+f.fuelCapacity)/2,.2,2]);
  f.speed=0;tick(2.5);
  assert.equal(m.done,false);
  tick(2.5);
  assert.ok(m.done);
  assert.deepEqual([f.fuel,f.damage,m.loadout.missiles],[f.fuelCapacity,0,4]);
  assert.equal(s.flags.carrier,false);
  assert.equal(s.clean,false);
});

test('Kite cannot hold forever after the patrol leaves',()=>{
  const {draw,f,m,tick}=scenario();
  draw();
  f.pos.x=-23000;
  for(let i=0;i<3500;i++)tick();
  assert.match(f.failure,/holding fuel/);
  assert.equal(m.done,false);
});

test('every difficulty can clear its full patrol without expending a missile',()=>{
  for(let level=0;level<4;level++){
    const {draw,f,s,m,tick,join}=scenario(level);
    draw();
    for(let wave=1;wave<=level;wave++){
      f.pos.copy(s.foe.pos);
      const out=f.pos.clone().sub(m.path[3]).normalize();
      for(let i=0;i<130&&s.cleared===wave;i++){
        f.pos.addScaledVector(out,23);
        tick();
      }
      assert.equal(s.cleared,wave+1);
    }
    assert.equal(s.actors.filter(a=>a.hostile).length,level+1);
    assert.equal(s.divert,false);
    assert.equal(m.shots,0);
    join();
  }
});

function diversion(){
  const run=scenario(1);
  const {draw,f,s,tick}=run;
  draw();f.pos.set(-20000,980,40000);
  for(let i=0;i<1400&&s.foe;i++)tick();
  assert.ok(s.divert);
  f.pos.set(carrier.x,760,carrier.z);
  for(let i=0;i<700&&!s.inbound;i++)tick();
  assert.ok(s.inbound);
  return run;
}

test('orbiting the carrier loses cover before Kite reaches North Coast',()=>{
  const {s,m,f,tick}=diversion();
  for(let i=0;i<1800&&!f.failure;i++){
    f.pos.set(carrier.x+1200*Math.cos(i*.015),760,carrier.z+1200*Math.sin(i*.015));
    tick();
  }
  assert.match(s.status,/Rejoin Kite/);
  assert.match(m.text,/Close to 4 NM/);
  assert.match(f.failure,/Kite lost cover/);
  assert.ok(!s.landed&&!m.done);
});

test('a temporary separation can be recovered without resetting the clock instantly',()=>{
  const {s,m,f,tick,join}=diversion();
  f.pos.y=9000;
  for(let i=0;i<300;i++)tick();
  assert.match(s.status,/Rejoin Kite · 0:3/);
  f.pos.copy(s.kite.pos);tick();
  assert.match(s.status,/Stay within 4 NM/);
  f.pos.y=9000;tick();
  assert.match(s.status,/Rejoin Kite · 0:3/);
  join();
  assert.equal(m.index,2);
});

test('parking at the runway before Kite touches down leaves her uncovered',()=>{
  const {s,m,f,tick}=diversion();
  for(let i=0;i<3000&&s.kite.pos.z>2000;i++){f.pos.copy(s.kite.pos);tick()}
  f.pos.set(airport.x,airport.y+gearY,airport.z);
  f.grounded=true;f.gear=1;f.speed=0;tick();
  assert.match(m.text,/Get airborne/);
  assert.match(s.status,/Rejoin Kite · 0:0/);
  for(let i=0;i<100;i++)tick();
  assert.match(f.failure,/Kite lost cover/);
  assert.ok(!s.landed&&!m.done);
});
