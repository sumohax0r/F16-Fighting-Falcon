// Run with node --test tests/operations.mjs. Fly from the published spawns
// with 10 Hz stick/button inputs, 60 Hz mission ticks and 120 Hz physics.
import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3,Color} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp,FT} from '../dist/flight.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {along,direction,passFloor,bendAhead} from '../dist/pass.js';
import {pursuit} from '../dist/pursuit.js';
import {crossingSpecs} from '../dist/crossings.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try {await createTerrain(new Scene()).ready;}
  finally {globalThis.fetch=original;}
  assert.ok(ground(-10100,-11650)>50);
});

const unit=v=>clamp(v,-1,1);
function steer(f,target,height){
  const delta=target?Math.atan2(target.x-f.pos.x,f.pos.z-target.z)-f.heading:0;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  const climb=clamp((height-f.alt)*.0016,-.18,.18);
  return {roll:unit(turn*1.6),yaw:unit(turn*.84),pitch:unit((climb-f.elevation)*3.8)};
}
import {passPilot as chase} from './pass-pilot.js';
const recon=(f,m)=>steer(f,m.target,!m.phase?98:m.index<3?515:137);
const strike=(f,m)=>({...steer(f,m.target,m.phase?(m.index===1?600:335):90),action:m.ready});

function fly(id,pilot,seconds,storm=0,hz=60){
  const calls=[],notices=[],play=name=>calls.push(name),toast=text=>notices.push(text);
  const f=new Flight(missions[id].start,ground,play),m=sortie(id);
  if(id===5||id===8)attach(f,m);
  let stick,minAGL=Infinity;
  tick(f,m,0,play,toast,ground);
  for(let frame=0;frame<seconds*hz&&!m.done&&!f.failure;frame++){
    if(frame%(hz/10)===0){
      stick=pilot(f,m);
      if(stick.action&&m.button)m.action=true;
    }
    for(let sub=0;sub<120/hz&&!f.failure;sub++)f.step(1/120,stick,true,storm);
    tick(f,m,1/hz,play,toast,ground);
    minAGL=Math.min(minAGL,f.agl);
  }
  return {f,m,calls,notices,minAGL};
}
function success(result){
  const {f,m,minAGL}=result;
  assert.ok(!f.failure,f.failure);
  assert.ok(m.done,missions[m.id].name+' timed out at '+m.text);
  assert.equal(f.losses,0);
  assert.ok(minAGL>30&&f.maxG<9.2);
  return result;
}

for(const storm of [0,1]){
  const weather=storm?' in turbulence':' in calm air';
  test('Glacier Pursuit permits an opening launch and rewards a patient second shot'+weather,()=>{
    let tried=false,droneClearance=Infinity;
    const launches=[],energy=[];
    const {m,calls,notices}=success(fly(5,(f,m)=>{
      const p=m.target;
      if(p)droneClearance=Math.min(droneClearance,p.y-ground(p.x,p.z));
      const early=m.button&&!m.ready&&!tried;
      if(early)tried=true;
      const fire=m.ready&&(!m.shots||m.station>m.total*.79);
      if(m.ready&&m.text.includes('Drone energy'))energy.push(m.fatigue);
      if(fire)launches.push(m.station);
      return {...chase(f,m),action:early||fire};
    },205,storm));
    assert.ok(launches[0]<1000&&launches[1]>m.total*.79);
    assert.ok(energy.length&&notices.includes('Missed  ·  One shot left for ribbon'));
    assert.ok(m.droneKill&&m.tracking>=80&&m.hit&&m.shots===2&&m.loadout.missiles===2);
    assert.ok(calls.filter(k=>k==='terrain').length<=1,'a safe river run should not repeat pull-up calls');
    assert.ok(droneClearance>90&&Number.isFinite(droneClearance));
    assert.ok(notices.includes('Hold for lock'));
    // Waiting for the final straight means deliberately letting several
    // locks expire. Both launches must still have a fresh lock.
    const events=calls.filter(k=>['locked','missile','airBurst','splashDrone'].includes(k));
    assert.deepEqual(events.filter((k,i)=>k!=='locked'||events[i-1]!=='locked'),
      ['locked','missile','airBurst','locked','missile','splashDrone']);
  });
  test('Silent Shutter photographs the post, crosses the ridge and transmits over water'+weather,()=>{
    const stages=new Set();
    const {m,f}=success(fly(6,(f,m)=>{
      stages.add(m.index);
      return {...recon(f,m),action:m.ready&&!m.active};
    },200,storm));
    assert.ok(m.hold>=15&&m.data>=3&&m.track===10);
    assert.equal(m.cleanPhoto,true);
    assert.deepEqual([...stages],[0,1,2,3,4,5,6]);
    assert.ok(ground(f.pos.x,f.pos.z)<0&&f.agl*FT<650);
  });
  test('Black Tide arms, turns between locks and disables both moving ships'+weather,()=>{
    const headings=[];
    const {m,calls}=success(fly(7,(f,m)=>{
      if(m.armed&&m.ready){
        headings.push(f.heading);
        assert.ok(m.drop.aligned&&Math.abs(m.drop.steer)<=1&&Math.abs(m.drop.seconds)<=m.drop.window);
        assert.ok(m.index===0?f.agl*FT>=900&&f.agl*FT<=1600:f.agl*FT>=1650&&f.agl*FT<=2300);
      }
      return strike(f,m);
    },215,storm));
    assert.ok(m.armed&&m.hold>=12&&m.secondHold>=10&&m.shots===2);
    assert.ok(m.ships.every(s=>s.disabled));
    assert.equal(calls.filter(k=>k==='locked').length,2);
    assert.ok(headings.length===2&&headings[0]-headings[1]>.55);
  });
}

test('Glacier Pursuit drone answers a close burner push only before lock',()=>{
  function speed(gap,burner,ready=false){
    const silent=()=>{};
    const f=new Flight(missions[5].start,ground,silent),m=sortie(5);
    attach(f,m);
    f.burner=burner;
    Object.assign(m,{phase:1,advance:gap,target:along(gap),speed:260,ready});
    tick(f,m,1/60,silent,silent,ground);
    return m.speed;
  }
  assert.ok(speed(620,1)>speed(620,0));
  assert.equal(speed(1120,1),speed(1120,0));
  assert.equal(speed(620,1,true),speed(620,0,true));
});
test('Glacier Pursuit keeps a lead against a sprinting pilot but still offers a lock',()=>{
  // Isolate the drone by driving the pursuer on the surveyed centreline.
  // The fixed speed schedule is independent of the drone's own progress.
  const quiet=()=>{},f=new Flight(missions[5].start,ground,quiet),m=sortie(5);
  const dt=1/40;
  let station=0,gap=Infinity,peak=0,clearance=Infinity,ready=false;
  for(let i=0;i<140/dt&&!f.failure;i++){
    const tight=bendAhead(station);
    f.speed=tight?225:350;f.burner=tight?0:1;f.time+=dt;
    along(station,f.pos);direction(station,f.forward);
    f.alt=f.pos.y;f.ias=f.speed*1.943844;
    tick(f,m,dt,quiet,quiet,ground);
    assert.ok(!m.blast,'drone failed to clear the turn at '+Math.round(m.advance));
    gap=Math.min(gap,m.advance-m.station);
    peak=Math.max(peak,m.speed);
    clearance=Math.min(clearance,m.target.y-Math.max(0,ground(m.target.x,m.target.z)));
    ready||=m.ready;
    station+=f.speed*dt;
  }
  assert.match(f.failure,/drone escaped/);
  assert.ok(gap>150&&peak>355&&clearance>85);
  assert.ok(ready&&m.tracking>=80);
});
test('Glacier Pursuit rewards fast exits and leaves time to react to braking cues',()=>{
  let fastest=0,slowest=Infinity,lead=0,lastSpeed=0,burner=0,brakes=0;
  let high=0,low=Infinity,crossings=0;
  const cues=[];
  const {m}=success(fly(5,(f,m)=>{
    if(m.target){
      const h=m.target.y-passFloor(m.advance);
      high=Math.max(high,h);low=Math.min(low,h);
      const obstacle=crossingSpecs[crossings];
      if(obstacle&&m.advance>=obstacle.station){
        if(obstacle.kind==='power lines')assert.ok(h<obstacle.height-25);
        else assert.ok(h>obstacle.height+20);
        crossings++;
      }
    }
    fastest=Math.max(fastest,m.speed);
    slowest=Math.min(slowest,m.speed);
    lead=Math.max(lead,m.advance-m.station);
    if(lastSpeed)assert.ok(Math.abs(m.speed-lastSpeed)<=3.001,'instant drone speed change');
    lastSpeed=m.speed;
    // The stick pilot samples at 10 Hz. Delay speed cues by 0.6 seconds.
    cues.push({bend:m.bend,brakeCue:m.brakeCue});
    const cue=cues.length>6?cues.shift():cues[0];
    const stick=chase(f,{id:m.id,lead:m.lead,...cue});
    if(stick.brake)brakes++;
    if(stick.burner)burner++;
    return {...stick,action:m.ready&&(!m.shots||m.station>m.total*.79)};
  },205));
  assert.ok(fastest>270&&slowest<150&&lead>1350);
  assert.ok(high-low>130&&high<300&&crossings===crossingSpecs.length);
  assert.ok(brakes>220&&burner>340&&m.hit&&m.shots===2);
});
test('Glacier Pursuit drone outruns a pilot cruising at the pass pace',()=>{
  const {f,m}=fly(5,(f,m)=>{
    const stick=chase(f,m);
    const goal=Math.min(m.bend||332,332);
    return {...stick,burner:false,throttle:f.ias<goal-6?1:f.ias>goal+6?-1:0,action:m.ready};
  },235);
  assert.match(f.failure,/drone escaped/);
  assert.ok(!m.droneKill&&m.shots===1,'without a sprint the drone should open a gap after the first lock');
});
test('Glacier Pursuit flies through bends and lock breaks without pose jumps at 240 Hz',()=>{
  const noop=()=>{},dt=1/240;
  const m=sortie(5),f=new Flight(missions[5].start,ground,noop);
  attach(f,m);
  tick(f,m,0,noop,noop,ground);
  const prior=m.target.clone(),pose=m.rotation.clone(),velocity=prior.clone(),step=prior.clone();
  let stick,breakSeen=false;
  for(let i=0;i<200*240&&!f.failure;i++){
    if(i%24===0)stick=chase(f,m);
    f.step(dt,stick,true,0);
    tick(f,m,dt,noop,noop,ground);
    step.subVectors(m.target,prior).multiplyScalar(240);
    assert.ok(Math.abs(step.length()-m.speed)<.1);
    if(i)assert.ok(step.distanceTo(velocity)<.5);
    assert.ok(pose.angleTo(m.rotation)<1.9*dt);
    prior.copy(m.target);pose.copy(m.rotation);velocity.copy(step);
    if(m.breakAge<1)breakSeen=true;
  }
  assert.ok(breakSeen);
  assert.match(f.failure,/drone escaped/);
});

test('A locked drone escapes if the pilot never fires',()=>{
  let lateral=0,peakSpeed=0;
  const {f,m,calls}=fly(5,(f,m)=>{
    if(m.breakAge<2.2){
      const p=along(m.advance);
      lateral=Math.max(lateral,Math.hypot(p.x-m.target.x,p.z-m.target.z));
      peakSpeed=Math.max(peakSpeed,m.speed);
    }
    return chase(f,m);
  },240);
  assert.ok(calls.includes('locked')&&!m.done&&m.shots===0);
  assert.ok(lateral>31&&peakSpeed>196);
  assert.match(f.failure,/drone escaped/);
});
test('a close burner push through the last hairpin keeps the rendered drone outside the mountain',()=>{
  // Isolate the target controller. Hold a 275 m gap at high speed, which
  // used to override braking and drive it into the bank around 31.9 km.
  const scene=new Scene(),draw=pursuit(scene,new Scene());
  const camera=new PerspectiveCamera(),weather={ambient:new Color(),sunlight:new Color()};
  const drone=scene.getObjectByName('Kestrel range drone'),vertices=drone.geometry.attributes.position;
  const point=new Vector3(),silent=()=>{};
  for(const hz of [20,60,240]){
    const m=sortie(5),f=new Flight(missions[5].start,ground,silent),dt=1/hz;
    Object.assign(m,{advance:28800,speed:290,tracking:80,phase:1});
    const tangent=direction(m.advance);
    m.pilot.heading=Math.atan2(tangent.x,-tangent.z);
    along(m.advance,m.target);
    let minimum=Infinity,locked=false;
    for(let i=0;i<45*hz&&!f.failure;i++){
      f.time+=dt;f.speed=290;f.burner=1;
      along(m.advance-275,f.pos);f.alt=f.pos.y;
      f.forward.subVectors(m.target,f.pos).normalize();
      tick(f,m,dt,silent,silent,ground);
      assert.ok(!m.blast,'unexpected impact at '+m.advance);
      locked||=m.ready;
      if(i%(hz/4))continue;
      camera.position.copy(f.pos);
      draw(f,m,dt,camera,weather);
      assert.ok(drone.visible&&drone.position.equals(m.target)&&drone.quaternion.equals(m.rotation));
      drone.updateMatrixWorld();
      for(let j=0;j<vertices.count;j++){
        point.fromBufferAttribute(vertices,j).applyMatrix4(drone.matrixWorld);
        minimum=Math.min(minimum,point.y-Math.max(0,ground(point.x,point.z)));
      }
    }
    assert.ok(locked&&minimum>30&&Number.isFinite(minimum),'clearance '+minimum+' m at '+hz+' Hz');
    assert.match(f.failure,/drone escaped/);
  }
});
for(const hz of [30,120]){
  test('Glacier Pursuit can keep up and score at '+hz+' Hz',()=>{
    const {m}=success(fly(5,(f,m)=>({...chase(f,m),action:m.ready&&(!m.shots||m.station>m.total*.79)}),210,0,hz));
    assert.ok(m.hit&&m.shots===2&&m.loadout.missiles===2);
  });
  test('five switchbacks reward braking at '+hz+' Hz',()=>{
    let slow=0,braking=false;
    const {m}=success(fly(8,(f,m)=>{
      if(m.bend&&!braking)slow++;
      braking=!!m.bend;
      return chase(f,m);
    },235,0,hz));
    assert.equal(slow,5);
    assert.equal(m.index,16);
    const fast=fly(8,(f,m)=>({...chase(f,m),burner:1,brake:0}),235,0,hz);
    assert.ok(fast.f.failure&&!fast.m.done);
  });
}
test('Framing the site without pressing Record collects no images',()=>{
  const {f,m}=fly(6,recon,60);
  assert.ok(!f.failure&&m.ready&&!m.active&&m.data===0);
});
test('Silent Shutter requires the low approach marker before climbing',()=>{
  const {f,m}=fly(6,()=>({}),55);
  assert.ok(!f.failure&&m.hold>=15&&m.phase===0&&m.path[1].distanceTo(f.pos)<2500);
});
test('banking away during a recording resets the frame count',()=>{
  let attempted=false;
  const {f,m}=fly(6,(f,m)=>{
    if(m.data>1)attempted=true;
    return attempted?{roll:1}:{...recon(f,m),action:m.ready&&!m.active};
  },61);
  assert.ok(!f.failure&&attempted&&m.active&&!m.ready&&m.data===0);
  assert.equal(m.frameLosses,1);
});
test('Silent Shutter needs both steady, low relay passes and the marked exit',()=>{
  const noop=()=>{},sea=()=>-100;
  const f=new Flight(missions[6].start,sea,noop),m=sortie(6);
  Object.assign(m,{phase:2,index:4,target:m.path[4],data:3});
  f.time=120;
  const run=(seconds,terrain=sea)=>{
    for(let i=0;i<seconds*30;i++){
      f.time+=1/30;
      tick(f,m,1/30,noop,noop,terrain);
    }
  };
  const approach=(i,dist,height=135)=>{
    f.pos.copy(m.path[i]).setY(height);f.pos.z+=dist;
    f.rot.identity();f.sync();
  };
  approach(5,750);run(6);
  approach(4,780);f.bank=1;run(6);
  f.bank=0;run(6,()=>12);
  assert.equal(m.track,0);
  approach(4,1180);run(6);
  assert.equal(m.track,5);
  assert.equal(m.index,4,'must still fly through the relay');
  approach(4,740);run(1);
  assert.equal(m.index,5);
  assert.equal(m.track,5);
  approach(5,800);run(6);
  assert.equal(m.track,10);
  assert.equal(m.index,6);
  assert.equal(m.done,false);
  approach(6,680,260);run(1);
  assert.equal(m.done,false);
  approach(6,650);run(1);
  assert.ok(m.done&&!f.failure);
});
test('a clean photo opens the relay earlier and an interrupted upload keeps its packets',()=>{
  const quiet=()=>{},sea=()=>-100;
  for(const broken of [false,true]){
    const f=new Flight(missions[6].start,sea,quiet),m=sortie(6);
    Object.assign(m,{phase:1,index:1,target:m.path[1],active:true,frameLosses:broken?1:0});
    f.pos.copy(m.target).setY(500);f.pos.z+=1600;f.rot.identity();f.sync();
    const step=dt=>{f.time+=dt;tick(f,m,dt,quiet,quiet,sea)};
    step(3);
    assert.equal(m.phase,2);
    assert.equal(m.cleanPhoto,!broken);
    m.index=4;m.target=m.path[4];
    f.pos.copy(m.target).setY(120);f.pos.z+=2550;f.sync();
    step(2);
    assert.equal(m.track,broken?0:2);
    f.bank=1;step(1);
    assert.equal(m.track,broken?0:2);
    if(!broken)assert.match(m.text,/40% saved/);
  }
});
test('Black Tide resets arming and exposure between ships and gives a full camera recovery before the second sweep',()=>{
  let hit;
  const {f,m}=fly(7,(f,m)=>{
    if(!m.index)return strike(f,m);
    if(hit===undefined){
      hit=f.time;
      assert.ok(!m.armed&&!m.phase&&!m.secondHold);
      assert.equal(m.exposure,0);
    }
    if(m.blastAge<15)assert.ok(!m.radar&&!m.exposure);
    return steer(f,m.target,340);
  },140);
  assert.match(f.failure,/500 ft/);
  assert.ok(f.time-hit>23&&f.time-hit<25);
  assert.equal(m.peakExposure,1);
  assert.ok(m.ships[0].disabled&&!m.ships[1].disabled);
});
test('An unarmed flyover lets the convoy escape',()=>{
  const {f,m,notices}=fly(7,(f,m)=>m.phase?steer(f,null,335):steer(f,m.target,90),217);
  assert.ok(!m.armed&&!m.done&&m.shots===0);
  assert.match(f.failure,/convoy reached/);
  assert.deepEqual(notices.filter(t=>t.includes('strait')),[60,30,15].map(t=>'Convoy reaches the strait in '+t+' s'));
});
test('Black Tide rejects early presses and permits a two-second response in the release window',()=>{
  const lockTimes=[],releaseTimes=[];
  let early=false;
  const {m,calls,notices}=success(fly(7,(f,m)=>{
    const stick=strike(f,m);
    if(!m.armed||!m.phase||m.bomb)return stick;
    if(!m.ready){
      stick.action=!early;
      early=true;
    }else{
      lockTimes[m.index]??=f.time;
      stick.action=f.time-lockTimes[m.index]>=2;
      if(stick.action)releaseTimes.push(f.time);
    }
    return stick;
  },215));
  assert.ok(early&&notices.includes('Wait for the green release cue'));
  assert.equal(releaseTimes.length,2);
  assert.equal(m.shots,2);
  assert.deepEqual(calls.filter(k=>['locked','storeRelease'].includes(k)),['locked','storeRelease','locked','storeRelease']);
  assert.ok(!calls.includes('missile')&&!calls.includes('splashDrone'));
});
for(const id of [6,7])test(missions[id].name+' fails after sustained radar exposure',()=>{
  const {f,m,calls}=fly(id,()=>({pitch:id===6?.18:0}),18);
  assert.match(f.failure,/Radar/);
  assert.ok(calls.includes('alert')&&!m.done&&!m.phase&&m.exposure===1);
});
function breakTurn(seconds){
  return (f,m)=>m.index===0&&m.bomb?.age<seconds?{roll:1,yaw:1,pitch:.8}:strike(f,m);
}
test('A brief break in guidance can be recovered',()=>{
  const pilot=breakTurn(1.5);
  let lost=0;
  const {m}=success(fly(7,(f,m)=>{
    lost=Math.max(lost,m.bomb?.lost??0);
    return pilot(f,m);
  },215));
  assert.ok(lost>1&&m.guidanceLoss>=lost&&m.guidanceLoss<2);
});
test('A prolonged turn loses guidance before impact',()=>{
  const {f,m}=fly(7,breakTurn(3),80);
  assert.match(f.failure,/Guidance lost/);
  assert.ok(!m.done&&m.shots===1&&m.ships.every(s=>!s.disabled));
  assert.ok(m.bombMiss&&m.burst&&m.burstAge>3&&!m.blast);
});
test('Black Tide permits a re-arm only if every remaining jammer has a spare or assigned bomb',()=>{
  const quiet=()=>{},sea=()=>-80;
  for(const inner of ['tank','bomb']){
    const f=new Flight({pos:[0,346,0],speed:176,throttle:.55},sea,quiet),m=sortie(7);
    attach(f,m,{outer:'bomb',inner});
    const ship=m.ships[0];
    ship.pos.set(0,0,-1630);ship.speed=0;
    m.phase=1;m.armed=true;
    const step=()=>{f.time+=.05;tick(f,m,.05,quiet,quiet,sea)};
    step();
    f.pos.z-=m.drop.seconds*f.speed;
    m.action=true;step();
    assert.ok(m.bomb);
    ship.pos.x+=300;
    for(let n=0;n<300&&m.bomb;n++)step();
    assert.ok(m.bombMiss&&!ship.disabled);
    assert.equal(m.index,0);
    if(inner==='tank'){
      assert.match(m.failedDrop,/Missed the ship/);
      continue;
    }
    assert.ok(!m.failedDrop&&!m.armed);
    assert.equal(m.loadout.bombs,3);
    step();
    assert.equal(m.button,'Arm');
    assert.match(m.text,/Circle back/);
    f.pos.x=ship.pos.x;m.action=true;step();
    assert.ok(m.armed&&m.ready);
    m.action=true;step();
    for(let n=0;n<300&&m.bomb;n++)step();
    assert.ok(ship.disabled&&!m.bombMiss&&!m.failedDrop);
    assert.equal(m.index,1);
    assert.equal(m.shots,2);
    assert.equal(m.loadout.bombs,2);
    assert.equal(m.deadline,215);
  }
});

test('Visual Contact counts only search time and distinguishes overshooting from never closing',()=>{
  const noop=()=>{},f=new Flight(missions[3].start,ground,noop),m=sortie(3,{difficulty:1});
  attach(f,m,{});
  const step=()=>tick(f,m,.1,noop,noop,ground);
  f.time=1;step();assert.equal(m.idRemaining,119);
  m.opposition={delay:6};
  f.time=7;step();assert.equal(m.idRemaining,119);
  f.pos.copy(m.target).addScaledVector(f.forward,-480).addScaledVector(f.right,200);f.sync();step();
  assert.ok(m.reached&&m.closing>0);
  f.pos.copy(m.target).addScaledVector(f.forward,880).addScaledVector(f.right,200);f.sync();step();
  assert.ok(m.overshot&&m.closing<0);
  f.time=126.01;step();assert.match(f.failure,/Brake/);
  const far=new Flight(missions[3].start,ground,noop);
  far.time=121;tick(far,sortie(3,{}),.1,noop,noop,ground);
  assert.match(far.failure,/afterburner/);
});

test('Silent Shutter keeps the descent instruction above the inlet until the aircraft is low over water',()=>{
  const noop=()=>{},f=new Flight(missions[6].start,ground,noop),m=sortie(6,{});
  Object.assign(m,{phase:2,index:3,target:m.path[3],heard:true,checkpoint:4});
  f.pos.copy(m.path[3]).setY(500);f.time=9;f.sync();
  tick(f,m,.1,noop,noop,()=>0);
  assert.equal(m.index,4);assert.match(m.transmission,/Descend/);
  tick(f,m,.1,noop,noop,()=>0);
  assert.doesNotMatch(m.transmission,/Upload/);
  f.pos.y=120;f.sync();f.agl=120;
  tick(f,m,.1,noop,noop,()=>0);
  assert.match(m.transmission,/Upload/);
});
