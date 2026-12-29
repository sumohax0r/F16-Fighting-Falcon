import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {beginRescue,stepRescue,loseRescue,rescueSurface,descentTime,cutHoldSeconds,
  ejectHoldSeconds,holdEject,resetEject} from '../dist/rescue.js';
import {ignitionSeconds,burnoutSeconds,seatSeconds,deploySeconds,maxDescentSeconds} from '../dist/rescue-limits.js';
import {carrier} from '../dist/airfields.js';
import {carrierFixtures} from '../dist/carrier-solids.js';
import {tractorPositions} from '../dist/carrier-tractors.js';
import {along} from '../dist/pass.js';
import {createTerrain,ground,riverWater} from '../dist/terrain.js';
import {damageScenery,resetScenery} from '../dist/settlements.js';

const dry=()=>35,sea=()=>-80;
function pilot(height=450,land=dry,x=400,z=2200){
  const f=new Flight({pos:[x,height+Math.max(0,land(x,z)),z],speed:205,throttle:.55},land,()=>{});
  f.losses=6;
  return {f,m:{},land};
}
function fly({f,m,land},input={},hz=60,end=maxDescentSeconds(f.pos.y),weather){
  const r=beginRescue(f,m,land);
  assert.ok(r);
  for(let i=0;i<hz*end&&r.status==='descending';i++)
    stepRescue(f,m,typeof input==='function'?input(r):input,1/hz,land,weather);
  return r;
}

test('only airborne failures trigger automatic ejection, once per life, keeping flight and debrief data',()=>{
  const {f,m}=pilot();
  for(const losses of [0,1,2,3,4]){
    f.losses=losses;
    assert.equal(beginRescue(f,m,dry),null);
  }
  f.losses=5;f.bank=1;
  const r=beginRescue(f,m,dry);
  assert.ok(f.crashed&&f.failure);
  assert.equal(r.status,'descending');
  assert.equal(beginRescue(f,m,dry),r);
  const frozen=f.pos.clone();
  stepRescue(f,m,{},1,dry);
  assert.deepEqual(f.pos,frozen);
  assert.ok(r.freefall&&r.deploy===0&&r.pos.y>f.pos.y);
  for(const surface of ['rock','water','grass','runway','carrier','air']){
    const {f,m}=pilot();
    f.crashed=true;f.failure='You struck the bridge.';f.surface=surface;
    assert.equal(beginRescue(f,m,dry),null);
  }
  for(const blocked of [{grounded:true},{settling:true},{failure:'Time expired.'}]){
    assert.equal(beginRescue(Object.assign(pilot().f,blocked),{},dry),null);
  }
  assert.equal(beginRescue(pilot().f,{done:true},dry),null);
  const hit=pilot();
  Object.assign(hit.f,{losses:0,failure:'Shot down',crashed:true});
  assert.equal(fly(hit).status,'safe');
  assert.equal(hit.f.failure,'Shot down');
});

test('manual ejection takes a continuous 1.25 seconds at 30–240 Hz and can recover an undamaged pilot',()=>{
  assert.equal(ejectHoldSeconds,1.25);
  for(const hz of [30,60,120,240]){
    const p=pilot(80),{f,m}=p,held={ejectHeld:true},played=[];
    f.play=cue=>played.push(cue);f.losses=0;
    assert.equal(beginRescue(f,m,dry),null);
    assert.equal(holdEject(f,m,held,ejectHoldSeconds*.5,dry),null);
    assert.equal(m.ejectProgress,.5);
    holdEject(f,m,{},1/hz,dry);
    assert.equal(m.ejectProgress,0);
    const frames=Math.ceil(ejectHoldSeconds*hz);
    for(let i=1;i<frames;i++)assert.equal(holdEject(f,m,held,1/hz,dry),null);
    assert.ok(!f.crashed&&m.ejectProgress<1);
    const r=holdEject(f,m,held,1/hz,dry);
    assert.equal(r.status,'descending');assert.equal(r,m.rescue);
    assert.ok(f.crashed&&m.ejectProgress===1);
    assert.equal(f.failure,'Manual ejection.');
    assert.equal(holdEject(f,m,held,2,dry),null);
    assert.equal(beginRescue(f,m,dry,true),null);
    assert.ok(r.voluntary);
    assert.deepEqual(played,[]);
    assert.ok(fly(p).beacon);
  }
});

test('holding eject before takeoff, across a pause or while landing requires release and a fresh hold',()=>{
  const {f,m}=pilot(),held={ejectHeld:true};
  f.losses=0;
  assert.doesNotThrow(()=>resetEject());
  for(const state of [{grounded:true},{settling:true},{surface:'carrier'},null]){
    holdEject(f,m,held,.8,dry);
    if(state){
      Object.assign(f,state);
      assert.equal(holdEject(f,m,held,2,dry),null);
      Object.assign(f,{grounded:false,settling:false,surface:'air'});
    }else resetEject(m);
    assert.equal(m.ejectProgress,0);
    assert.equal(holdEject(f,m,held,2,dry),null);
    assert.equal(m.ejectProgress,0);
    holdEject(f,m,{},1/60,dry);
  }
  for(const dt of [-1,NaN,Infinity,0])assert.equal(holdEject(f,m,held,dt,dry),null);
  assert.equal(m.ejectProgress,0);
  assert.equal(holdEject(f,m,held,ejectHoldSeconds,dry).status,'descending');
});

test('manual ejection never replaces a failure, completed mission or automatic recovery',()=>{
  for(const state of [{failure:'Time expired.'},{crashed:true},{grounded:true},{settling:true},{surface:'grass'}]){
    const {f,m}=pilot();
    Object.assign(f,state);
    assert.equal(beginRescue(f,m,dry,true),null);
    assert.equal(holdEject(f,m,{ejectHeld:true},2,dry),null);
    assert.equal(m.rescue,undefined);
  }
  const {f,m}=pilot();
  m.done=true;
  assert.equal(beginRescue(f,m,dry,true),null);
  assert.equal(holdEject(f,m,{ejectHeld:true},2,dry),null);
  const hit=pilot();
  holdEject(hit.f,hit.m,{ejectHeld:true},1,dry);
  Object.assign(hit.f,{crashed:true,failure:'Shot down'});
  assert.equal(holdEject(hit.f,hit.m,{ejectHeld:true},.4,dry),null);
  assert.equal(beginRescue(hit.f,hit.m,dry,true),null);
  assert.equal(beginRescue(hit.f,hit.m,dry).status,'descending');
  assert.equal(hit.f.failure,'Shot down');
});

test('steering changes the landing zone and an open, level touchdown sends a beacon',()=>{
  const shore=x=>x>470?5:-5;
  const straight=fly(pilot(150,shore));
  assert.equal(straight.reason,'Water landing');
  const p=pilot(150,shore);
  const r=fly(p,({time,agl})=>({slewX:time>3&&time<4.6?1:0,slewY:agl<8?1:0}));
  assert.ok(r.pos.x>500&&r.beacon);
  assert.equal(r.status,'safe');assert.equal(r.pos.y,5);
  assert.equal(r.vel.length(),0);
  assert.equal(loseRescue(p.m,'late hit').status,'safe');
  const landed=r.pos.clone();
  stepRescue(p.f,p.m,{slewX:1},2,shore);
  assert.deepEqual(r.pos,landed);
  assert.equal(r.elapsed,2);
  const left=fly(pilot(),{slewX:-1},60,3);
  const right=fly(pilot(),{slewX:1},60,3);
  assert.ok(left.heading<0&&right.heading>0&&Math.abs(left.heading+right.heading)<1e-5);
});

test('braking trades range for a softer landing, diving or turning into the ground fails',()=>{
  const flare=fly(pilot(400),{slewY:1});
  const normal=fly(pilot(400));
  const dive=fly(pilot(400),{slewY:-1});
  assert.ok(flare.beacon&&normal.beacon&&flare.time>normal.time&&flare.pos.z>normal.pos.z);
  assert.ok(!dive.beacon&&dive.status==='lost'&&dive.time<normal.time);
  assert.match(dive.reason,/too fast/);
  assert.match(fly(pilot(85),{slewX:1}).reason,/bank/);
  assert.match(fly(pilot(120,x=>65+.9*(x-400))).reason,/steep/);
  const collision=pilot(12);
  collision.f.forward.set(0,-1,0);
  assert.match(fly(collision).reason,/open in time/);
  const interrupted=pilot();
  const r=fly(interrupted,{},60,4);
  const last=r.pos.clone();
  loseRescue(interrupted.m,'Hit under canopy');
  stepRescue(interrupted.f,interrupted.m,{},4,dry);
  assert.equal(r.status,'lost');assert.ok(!r.beacon);
  assert.deepEqual(r.pos,last);
});

test('carrier deck is dry, its island is unsafe and missing the deck means water',()=>{
  assert.deepEqual(rescueSurface(carrier.x,carrier.z,sea),{y:carrier.y,hazard:''});
  assert.equal(rescueSurface(carrier.x+36,carrier.z,sea).hazard,'');
  assert.equal(rescueSurface(carrier.x+36+carrier.islandShift.x,carrier.z+carrier.islandShift.z,sea).hazard,'structure');
  for(const [id,[x,z]] of tractorPositions.entries()){
    const fitting=carrierFixtures.get(id);
    assert.equal(rescueSurface(carrier.x+x,carrier.z+z,sea).hazard,'structure');
    try{
      fitting.broken=true;
      assert.equal(rescueSurface(carrier.x+x,carrier.z+z,sea).hazard,'');
    }finally{fitting.broken=false}
  }
  assert.equal(rescueSurface(carrier.x-90,carrier.z,sea).hazard,'water');
  const deck=fly(pilot(45,sea,carrier.x,carrier.z+220));
  assert.equal(deck.status,'safe');
  assert.equal(deck.pos.y,carrier.y);
  const p=pilot(60,sea,carrier.x,carrier.z+200);
  const r=beginRescue(p.f,p.m,sea);
  r.pos.set(carrier.x,12,carrier.z+carrier.halfLength+.06);
  r.vel.set(0,-5,-13);r.time=8;r.deploy=1;r.agl=12;
  stepRescue(p.f,p.m,{},.1,sea);
  assert.match(r.reason,/hull/);assert.equal(r.status,'lost');
  assert.ok(r.pos.y<carrier.y);
});

test('canopy clears before the powered seat climbs, separates and opens the chute at 30–240 Hz',()=>{
  for(const hz of [30,60,120,240]){
    const p=pilot(120),r=beginRescue(p.f,p.m,p.land,true);
    const start=r.pos.clone();
    let kick=0,apex=0,release;
    for(let i=1;i<=3*hz;i++){
      stepRescue(p.f,p.m,{},1/hz,dry);
      const rise=r.pos.y-start.y;
      if(r.time<=ignitionSeconds){
        assert.equal(rise,0);
        assert.ok(Math.abs(start.z-r.pos.z-85*r.time)<1e-6);
      }
      if(r.time<burnoutSeconds)kick=Math.max(kick,r.vel.y);
      if(r.time<=seatSeconds)assert.equal(r.deploy,0);
      else if(release===undefined)release=rise;
      if(r.time>deploySeconds)assert.equal(r.deploy,1);
      apex=Math.max(apex,rise);
    }
    assert.ok(kick>30&&kick<33&&release>16&&release<19);
    assert.ok(apex>30&&apex<36&&r.vel.y<0);
  }
});

test('hands-off glide accelerates aloft and settles for at least six seconds on final',()=>{
  const p=pilot(1000);
  const r=fly(p,{},60,3);
  assert.ok(r.freefall&&r.deploy===0&&r.openAt===null);
  let peak=0,final=0,prediction=0;
  while(r.status==='descending'&&r.time<maxDescentSeconds(p.f.pos.y)){
    stepRescue(p.f,p.m,{},1/30,dry);
    peak=Math.max(peak,-r.vel.y);
    if(!prediction&&r.deploy===1)prediction=r.time+descentTime(r.agl);
    if(r.agl<35&&r.agl>1){
      assert.equal(r.compression,1);
      assert.ok(Math.abs(-r.vel.y-5.5)<.01);
      assert.ok(Math.hypot(r.vel.x,r.vel.z)>11.5);
      final++;
    }
  }
  assert.ok(r.beacon&&peak>95&&peak<120&&final>180);
  assert.ok(r.time>30&&r.time<38);
  assert.ok(r.time>prediction&&r.time<prediction+10);
  assert.equal(descentTime(33),6);
  assert.ok(descentTime(15000)>descentTime(5000));
  const high=fly(pilot(19000),{chuteBrake:true},30);
  assert.ok(high.beacon&&high.time<maxDescentSeconds(19000));
  assert.equal(high.compression,1);
});

test('braking under the canopy overrides dive, slows both axes and releases progressively',()=>{
  const p=pilot(45);
  const r=fly(p,{},60,9);
  const glide=Math.hypot(r.vel.x,r.vel.z),sink=-r.vel.y;
  const input={chuteBrake:true,slewY:-1};
  stepRescue(p.f,p.m,input,.1,dry);
  assert.ok(r.brake>0&&r.brake<.5&&r.flare>0);
  stepRescue(p.f,p.m,input,2,dry);
  assert.ok(r.brake>.99&&r.flare>.99);
  assert.ok(Math.hypot(r.vel.x,r.vel.z)<glide*.45);
  assert.ok(-r.vel.y<sink*.65&&-r.vel.y>=3);
  stepRescue(p.f,p.m,{slewX:1},.12,dry);
  assert.ok(r.brake>.4&&r.brake<.9&&r.heading>0);
  stepRescue(p.f,p.m,{},2,dry);
  assert.ok(r.brake<.01&&Math.abs(r.vel.y+sink)<.1);
  assert.ok(fly(pilot(120),input).beacon);
});

test('steerable freefall dives or spreads before the chute opens over the actual terrain',()=>{
  const plateau=()=>2550;
  function jump(input){
    const p=pilot(3000,plateau);
    const r=fly(p,input,60,7);
    assert.ok(r.freefall&&r.deploy===0);
    const descent=r.sink,drift=r.pos.x;
    const course=r.heading;
    while(r.freefall&&r.time<60)stepRescue(p.f,p.m,input,1/60,plateau);
    const height=r.agl;
    assert.ok(height>=160&&height<205&&r.openAt>7&&r.pos.y>2700);
    stepRescue(p.f,p.m,{},1.5,plateau);
    assert.equal(r.deploy,1);
    assert.ok(r.dive<.01&&-r.vel.y<9);
    assert.ok(fly(p).beacon);
    return {descent,drift,course,height,open:r.openAt,time:r.time};
  }
  const trim=jump({}),fast=jump({slewY:-1}),spread=jump({slewY:-1,chuteBrake:true});
  assert.ok(fast.descent>75&&trim.descent>49&&trim.descent<56&&spread.descent<40);
  assert.ok(spread.open>trim.open&&trim.open>fast.open);
  assert.ok(spread.height<trim.height&&trim.height<fast.height);
  assert.ok(trim.time<46&&fast.time<40);
  const left=jump({slewX:-.25}),right=jump({slewX:.25});
  assert.ok(left.course<0&&right.course>0&&right.drift-left.drift>80);
});

test('rising terrain triggers deployment before the pilot reaches the cliff edge',()=>{
  const mesa=(_,z)=>z<1900?405:35;
  const p=pilot(1000,mesa),r=fly(p,{},60,3);
  while(r.freefall&&r.time<25)stepRescue(p.f,p.m,{},1/60,mesa);
  assert.ok(r.openAt>3&&r.pos.z>1900&&r.agl>450);
  assert.ok(fly(p).beacon);
});

test('controlled descent and wind drift stay consistent across 30–240 Hz',()=>{
  function flyCourse(hz,weather){
    return fly(pilot(450),r=>({
      slewX:r.time>4&&r.time<5?.75:0,
      chuteBrake:r.time>8&&r.time<11||r.agl<12,
      slewY:r.time>12&&r.time<16?-.5:0
    }),hz,200,weather);
  }
  const storm={rain:1,storm:1},slow=flyCourse(30,storm);
  assert.ok(slow.beacon&&slow.pos.distanceTo(flyCourse(30).pos)>40);
  for(const hz of [60,120,240]){
    const fast=flyCourse(hz,storm);
    assert.ok(fast.beacon&&Math.abs(slow.time-fast.time)<.1);
    assert.ok(slow.pos.distanceTo(fast.pos)<1);
  }
});

test('cut requires a continuous 1.25 s hold after canopy opening and never grants a beacon',()=>{
  assert.equal(cutHoldSeconds,1.25);
  for(const hz of [30,60,120,240]){
    const p=pilot(120),cut={cutChute:true};
    const r=fly(p,cut,hz,2);
    assert.equal(r.cutProgress,0);
    stepRescue(p.f,p.m,cut,deploySeconds-2+cutHoldSeconds*.5,dry);
    assert.ok(Math.abs(r.cutProgress-.5)<1e-8);
    stepRescue(p.f,p.m,{},1/hz,dry);
    assert.equal(r.cutProgress,0);
    stepRescue(p.f,p.m,cut,cutHoldSeconds-1/hz,dry);
    assert.equal(r.status,'descending');
    stepRescue(p.f,p.m,cut,1/hz,dry);
    assert.equal(r.status,'cut');assert.equal(r.cutProgress,1);
    assert.ok(!r.beacon&&r.deploy===1&&r.vel.length()===0);
    const pos=r.pos.clone();
    stepRescue(p.f,p.m,{},2,dry);
    assert.equal(r.elapsed,2);assert.deepEqual(r.pos,pos);
    assert.equal(loseRescue(p.m).status,'cut');
  }
  const landed=fly(pilot(100),r=>({cutChute:r.agl<3}));
  assert.ok(landed.beacon&&landed.cutProgress===0);
});

test('abandoning freefall requires the full hold after separation and cannot carry through opening',()=>{
  const cut={cutChute:true};
  for(const hz of [30,60,120,240]){
    const r=fly(pilot(1000),cut,hz,3);
    assert.equal(r.status,'cut');
    assert.ok(r.freefall&&!r.beacon&&r.deploy===0&&r.openAt===null);
    assert.ok(Math.abs(r.time-seatSeconds-cutHoldSeconds)<.005);
  }
  const p=pilot(1000),r=fly(p,{},60,12.8);
  assert.ok(r.freefall);
  stepRescue(p.f,p.m,cut,1,dry);
  assert.ok(r.deploy>0&&r.deploy<1&&r.cutProgress===0);
  assert.equal(r.status,'descending');
});

test('the live survey recognizes elevated river water and forest crowns, including cleared trees',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
  for(const station of [5000,14000,24000]){
    const {x,z}=along(station);
    assert.ok(ground(x,z)>0&&riverWater(x,z,ground(x,z)));
    assert.equal(rescueSurface(x,z,ground).hazard,'water');
  }
  let found;
  for(let x=3140;x<3200&&!found;x+=2)for(let z=840;z<890;z+=2){
    const site=rescueSurface(x,z,ground);
    // Approach a solid part of the crown instead of grazing its edge
    // while the canopy picks up forward speed.
    if(site.hazard==='tree'&&site.y-ground(x,z)>9&&
      rescueSurface(x,z-.15,ground).y>=site.y){found={x,z,...site};break}
  }
  assert.ok(found);
  const {x,z,y}=found;
  const p=pilot(60,ground,x,z);
  const r=beginRescue(p.f,p.m,ground);
  r.pos.set(x,y+.025,z);r.vel.set(0,-5,0);r.agl=r.pos.y-ground(x,z);
  r.time=6;r.deploy=1;
  stepRescue(p.f,p.m,{},.1,ground);
  assert.match(r.reason,/trees/);assert.equal(r.status,'lost');
  assert.ok(r.agl>4.5&&!r.beacon);
  damageScenery(r.pos,35,1);
  assert.notEqual(rescueSurface(x,z,ground).hazard,'tree');
  resetScenery();
});
