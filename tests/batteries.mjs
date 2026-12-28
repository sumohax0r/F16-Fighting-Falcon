import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,RAD} from '../dist/flight.js';
import {createBattery,killBattery,tickBatteries,interceptBatteryMissile} from '../dist/batteries.js';

const flat=()=>0,quiet=()=>{};
function setup(difficulty=1,distance=5150){
  const f=new Flight({pos:[0,200,distance],speed:180,throttle:.7,skinSeed:42},flat,quiet);
  const s={actors:[]},m={difficulty,storyFlight:s};
  const b=createBattery(s,[0,0,0],'West'),sites=[b];
  function step(seconds,ground=flat){
    for(let i=0;i<Math.round(seconds*40);i++){
      f.time+=.025;f.pos.addScaledVector(f.forward,f.speed*.025);
      m.warning='';
      tickBatteries(f,m,s,sites,.025,quiet,quiet,ground);
    }
  }
  return {f,m,s,b,sites,step};
}

test('SAMs warn before firing, share one shot and punish a straight pass by difficulty',()=>{
  let previous=0;
  for(const difficulty of [0,1,2,3]){
    const {f,m,s,b,sites,step}=setup(difficulty);
    const other=createBattery(s,[50,0,0],'East',{ammo:1});
    b.ammo=1;sites.push(other);
    step(.1);
    assert.match(m.warning,/SAM SCAN/);
    step([7,5,4,3.25][difficulty]);
    assert.match(m.warning,/SAM LOCK/);
    step(1);
    assert.ok(m.incoming.hostile);
    assert.equal(b.ammo,0);assert.equal(other.ammo,1);
    step(7);
    assert.equal(m.incoming,null);
    assert.equal(m.impacts.length,1);
    assert.ok(f.damage>previous);
    assert.equal(!!f.crashed,difficulty===3);
    previous=f.damage;
  }
});

test('inactive, low and terrain-masked contacts cannot hold a scan, a turn buys recovery time',()=>{
  const {f,m,b,step}=setup();
  b.active=false;step(1);assert.equal(m.threat,0);
  b.active=true;b.minAltitude=300;step(1);assert.equal(m.threat,0);
  b.minAltitude=0;step(3);assert.ok(m.threat>0);
  step(.2,()=>400);assert.equal(m.threat,0);
  step(4);assert.ok(!m.incoming);
  f.heading+=21*RAD;step(.1);assert.equal(m.threat,0);
  step(8);assert.equal(m.threat,0);assert.equal(f.damage,0);
});

test('destroying a site stops new launches and an escort can intercept the surviving missile once',()=>{
  const {f,m,b,step}=setup();
  step(6.2);
  assert.ok(killBattery(m,f,b,quiet));
  assert.ok(b.actor.hidden&&b.dead);
  assert.ok(!killBattery(m,f,b,quiet));
  step(.2);
  const {pos,serial}=m.incoming;
  assert.ok(interceptBatteryMissile(m,f,quiet));
  assert.ok(!interceptBatteryMissile(m,f,quiet));
  assert.deepEqual(m.impacts.at(-1).pos,pos);
  assert.equal(m.impacts.at(-1).serial,serial);
  step(25);assert.equal(m.incoming,null);assert.equal(f.damage,0);
});

test('bank and pull releases one automatic flare pair and a displaced jet escapes',()=>{
  const {f,m,step}=setup();
  step(6.2);
  f.bank=1;f.g=4;
  for(let i=0;i<50;i++){
    f.heading+=.01;
    f.forward.set(Math.sin(f.heading),0,-Math.cos(f.heading));
    step(.05);
  }
  step(5);
  assert.equal(m.flares.length,1);assert.equal(m.incoming,null);assert.equal(f.damage,0);
});

test('a close pass draws three moving tracers but costs at most one hit, and a late turn beats them',()=>{
  for(const evade of [false,true]){
    const {f,m,s,step}=setup(1,1480);
    step(.2);assert.match(m.warning,/GUNS/);
    step(1.8);
    const tracers=s.actors.filter(a=>a.kind==='tracer');
    assert.equal(tracers.length,3);
    assert.ok(tracers[0].pos.z>tracers[1].pos.z);
    if(evade)f.forward.set(1,0,0);
    step(2);
    assert.ok(tracers.every(a=>a.hidden));
    assert.equal(f.damage,evade?0:.13);
  }
});
