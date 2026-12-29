import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {prepareOperation} from '../dist/operations.js';
import {startBattle,tickBattle,tickSite} from '../dist/story-battle.js';
import {passPilot} from './pass-pilot.js';

const quiet=()=>{},flat=()=>0;
function setup(){
  const s={actors:[]},m=prepareOperation({id:26,difficulty:1,storyFlight:s});
  const f=new Flight({pos:[-20000,1200,21000],hdg:0,speed:215,throttle:.5,skinSeed:1},flat,quiet);
  attach(f,m,{});
  return {s,m,f};
}

function fly(options,fire=true,evade=false,dt=1/60){
  const {s,m,f}=setup();
  const b=startBattle(f,m,s,options);
  let clear=false,late=false;
  while(f.time<145&&!f.failure&&!clear){
    const input=passPilot(f,{lead:m.target,bend:410});
    if(evade&&m.incoming){input.roll=1;input.pitch=.35}
    m.action=fire&&m.ready;
    m.ready=false;m.aim=0;m.button='';m.warning='';
    f.step(dt,input,true);
    clear=tickBattle(f,m,s,dt,quiet,quiet,flat);
    if(b.remaining===0&&m.incoming)late=true;
  }
  return {s,m,f,b,clear,late};
}

test('assisted intercept at different frame rates, with and without Kite',()=>{
  for(const dt of [1/30,1/120]){
    for(const wingman of [true,false]){
      const {b,m,f,clear}=fly({wingman},true,false,dt);
      assert.ok(clear,f.failure);
      assert.ok(b.launches>0);
      assert.equal(b.kills,wingman?1:2);
      assert.equal(b.wingKills,wingman?1:0);
      assert.equal(m.loadout.missiles,6-b.kills);
      assert.equal(m.rockets.length,0);
      assert.ok(!m.incoming);
    }
  }
});

test('manual choice, automatic handoff and both impacts are independent of frame rate',()=>{
  for(const hz of [30,60,120,240]){
    const {s,m,f}=setup();
    const b=startBattle(f,m,s,{range:2900,spacing:1600,firstShot:50});
    const [near,far]=b.jets;
    const tick=()=>{
      f.time+=1/hz;
      return tickBattle(f,m,s,1/hz,quiet,quiet,flat);
    };
    for(let i=0;i<hz;i++)tick();
    assert.ok(m.airTracks.every(t=>t.lock===1));
    assert.equal(m.target,near.pos);
    m.action=m.switchTarget=true;
    tick();
    assert.equal(m.target,far.pos);
    assert.ok(m.ready);
    assert.equal(m.switchTarget,false);
    assert.equal(m.shots,0,'a target change cannot spend a fire press');
    m.action=true;
    tick();
    const first=m.rockets[0];
    assert.equal(first.track,far);
    assert.equal(m.target,near.pos);
    assert.equal(m.aim,1);
    assert.equal(m.ready,false);
    for(let i=1;i<Math.round(.7*hz);i++){
      tick();
      assert.equal(m.ready,false);
    }
    tick();
    assert.ok(m.ready);
    for(let i=0;i<3;i++)tick();
    assert.equal(m.shots,1,'no automatic release');
    m.action=true;
    tick();
    const second=m.rockets[1];
    assert.equal(second.track,near);
    assert.ok(m.airTracks.every(t=>t.away));
    assert.ok(first.age>second.age);
    f.forward.negate();
    let clear=false;
    for(let i=0;i<hz*10&&!clear;i++)clear=tick();
    assert.ok(clear,f.failure);
    assert.equal(m.airTracks.length,0);
    assert.equal(m.rockets.length,0);
    assert.equal(b.kills,2);
    assert.deepEqual(m.impacts.map(i=>i.serial),[second.serial,first.serial]);
    assert.ok(first.impactPos.equals(far.pos));
    assert.ok(second.impactPos.equals(near.pos));
  }
});

test('a masked secondary cannot borrow a lock, and the escort never appears as a target',()=>{
  const {s,m,f}=setup();
  const escort={label:'Rescue',pos:position(-20000,1150,19000)};
  const b=startBattle(f,m,s,{range:3200,spacing:400,firstShot:50,escort});
  const ridge=(x,z)=>x>-19700&&z>19000&&z<19500?2400:0;
  const tick=()=>tickBattle(f,m,s,1/60,quiet,quiet,ridge);
  for(let i=0;i<60;i++)tick();
  assert.deepEqual(m.airTracks.map(t=>t.target),b.jets);
  assert.deepEqual(m.airTracks.map(t=>t.lock),[1,0]);
  m.switchTarget=true;
  tick();
  m.action=true;
  tick();
  assert.equal(m.target,b.jets[1].pos);
  assert.equal(m.ready,false);
  assert.equal(m.shots,0);
  assert.match(m.text,/Terrain masking/);
});

test('a launched threat survives its shooter and can be evaded',()=>{
  const settings={count:1,firstShot:9};
  const straight=fly(settings);
  assert.ok(straight.late);
  assert.ok(straight.f.damage>0);
  assert.ok(straight.clear);
  const turn=fly(settings,true,true);
  assert.ok(turn.clear);
  assert.equal(turn.b.hits,0);
  assert.equal(turn.b.launches,1);
});

test('ignoring a raider costs the escort',()=>{
  const escort={label:'Rescue',pos:position(-20000,950,15000)};
  const {b,f}=fly({count:1,escort,escortHP:1},false);
  assert.equal(b.escortHits,1);
  assert.ok(escort.hidden);
  assert.match(f.failure,/Rescue lost/);
});

test('sites require a clear approach, consume a rail and keep guiding after turning away',()=>{
  const {s,m,f}=setup(),site={label:'Mast',pos:position(-20000,0,16500)};
  const tick=(ground=flat)=>tickSite(f,m,s,1/60,quiet,quiet,ground,site);
  m.action=true;
  for(let i=0;i<70;i++)tick((x,z)=>z>18000&&z<19000?1500:0);
  assert.equal(m.shots,0);
  for(let i=0;i<70;i++)tick();
  assert.equal(m.shots,1);
  f.forward.negate();
  let hit=false;
  for(let i=0;i<400&&!hit;i++)hit=tick();
  assert.ok(hit);
  assert.equal(m.rockets.length,0);
  assert.equal(m.loadout.missiles,5);
  assert.equal(m.impacts.length,1);
  m.loadout.missiles=0;
  tick();
  assert.match(f.failure,/Out of missiles/);
});

test('Kite cannot clear an encounter alone and a missed deadline ends it',()=>{
  const {b,f,clear}=fly({wingman:true,limit:28},false);
  assert.equal(clear,false);
  assert.equal(b.wingKills,1);
  assert.equal(b.remaining,1);
  assert.match(f.failure,/raiders/);
});

test('a close pass cannot consume the final missile, which stays live through impact',()=>{
  const {f,m,s}=setup(),site={label:'Tower',pos:f.pos.clone()};
  site.pos.z-=100;
  m.loadout.missiles=1;
  m.action=true;
  const tick=()=>tickSite(f,m,s,1/60,quiet,quiet,flat,site);
  for(let i=0;i<60;i++)tick();
  assert.match(m.text,/turn back/);
  assert.equal(m.shots,0);
  f.pos.z-=3000;
  for(let i=0;i<60;i++)tick();
  assert.equal(m.shots,0);
  f.rot.setFromAxisAngle(position(0,1,0),Math.PI);
  f.sync();
  let hit=false;
  for(let i=0;i<360&&!hit;i++)hit=tick();
  assert.ok(hit);
  assert.ok(!f.failure);
  assert.equal(m.loadout.missiles,0);
});
