// Optional practice mode shares mission ballistics, loadouts and recorder.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera} from '../dist/three.module.js';
import {beginRescue} from '../dist/rescue.js';
import {weather} from '../dist/atmosphere.js';
import {recorder} from '../dist/recorder.js';
import {fleet} from '../dist/fleet.js';
import {pursuit} from '../dist/pursuit.js';
import {Flight} from '../dist/flight.js';
import {attach,jettison} from '../dist/payload.js';
import {reloadWeapons,showReload} from '../dist/reload.js';
import {launch,flyMissile} from '../dist/operations.js';
import {onStrike} from '../dist/worldDamage.js';
import {configureSandbox,missions,sortie,tick} from '../dist/missions.js';
import {practiceRecap} from '../dist/sandbox.js';

const both={enemies:true,targets:true};
function practice(options=both,kit={},terrain=()=>-180,start=missions[0].start){
  const sounds=[],play=s=>sounds.push(s),toast=()=>{};
  const f=new Flight(start,terrain,play),m=sortie(0,options);
  attach(f,m,kit);
  tick(f,m,0,play,toast,terrain);
  function step(seconds=1/60,steer=()=>({}),allowShootdown=false){
    for(let i=0;i<Math.round(60*seconds);i++){
      const input=steer(f,m);
      f.step(1/120,input,true,0);f.step(1/120,input,true,0);
      tick(f,m,1/60,play,toast,terrain);
      if(allowShootdown&&f.crashed&&f.failure.startsWith('Shot down'))return;
      assert.ok(!f.failure,f.failure);
    }
  }
  return {m,f,step,sounds};
}
test('free flight has no NPCs by default and independent options can be toggled',()=>{
  const {m,step}=practice({});
  assert.ok(!m.sandbox&&!m.target&&!m.button);
  configureSandbox(m,{enemies:true});step();
  assert.ok(m.foe&&!m.ships&&m.air);
  configureSandbox(m,{targets:true});step();
  assert.ok(!m.foe&&m.ships&&!m.air);
  configureSandbox(m,{});step();
  assert.ok(!m.sandbox&&!m.foe&&!m.ships&&!m.target&&!m.sensor);
  assert.ok(!sortie(5,both).sandbox);
});
function pursue(f,m){
  if(!m.foe)return {};
  const jet=m.foe.pos;
  const delta=Math.atan2(jet.x-f.pos.x,f.pos.z-jet.z)-f.heading;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  const goal=Math.max(-1.05,Math.min(1.05,turn*6.5));
  const climb=Math.atan2(jet.y-f.pos.y,Math.hypot(jet.z-f.pos.z,jet.x-f.pos.x));
  return {roll:Math.max(-1,Math.min(1,(goal-f.bank)*3.2)),yaw:turn*2,pitch:Math.abs(turn)*.31+(climb-f.elevation)*2};
}
function trackUntilLock(step,m){
  for(let i=0;i<8*60&&!m.ready;i++)step(1/60,pursue);
}
test('Free Flight rewards tracking across a mix of inbound, crossing and tail shots',()=>{
  // Make the same 96 passes per tier. Update the stick six times per
  // second and wait for a real lock and a simulated trigger reaction.
  const passes=[[0,750],[0,1600],[30,1800],[80,2500],[145,3100],[180,3700]];
  const degree=Math.PI/180;
  const results=[0,1,2,3].map(difficulty=>{
    let shots=0,kills=0;
    for(const speed of [180,230,310,420])for(const [course,range] of passes)
    for(const offset of [-9,12])for(const delay of [.2,.5]){
      const start={pos:[0,1800,0],speed,throttle:.66};
      const {m,f,step}=practice({enemies:true,difficulty},{},()=>-100,start);
      const jet=m.foe;
      jet.pos.copy(f.pos).addScaledVector(f.forward,range*Math.cos(offset*degree))
        .addScaledVector(f.right,range*Math.sin(offset*degree));
      jet.hdg=f.heading+(course+offset)*degree;
      jet.speed=speed;jet.cool=99;
      let input,lockedAt;
      for(let frame=0;frame<15*60;frame++){
        if(frame%10===0)input=pursue(f,m);
        if(m.ready)lockedAt??=f.time;else lockedAt=undefined;
        m.action=lockedAt!==undefined&&f.time-lockedAt>delay;
        step(1/60,()=>input);
        if(!m.foe||(m.shots?!m.rockets.length:frame>8*60))break;
      }
      shots+=m.shots;kills+=m.kills;
    }
    return {shots,kills};
  });
  const summary=JSON.stringify(results);
  assert.ok(results[0].kills>=72&&results[1].kills>=40&&results[3].kills>=10,summary);
  for(const [i,{shots,kills}] of results.entries()){
    assert.ok(kills<shots,summary);
    if(i)assert.ok(kills<results[i-1].kills,summary);
  }
});
function lineUp(step,m){
  for(let i=0;i<900&&!(m.ready&&Math.abs(m.drop.steer)<.5);i++){
    step(1/60,()=>({yaw:Math.max(-1,Math.min(1,m.drop.steer))}));
  }
  assert.ok(m.ready&&m.drop.aligned);
}
test('a new enemy closes from twice the old standoff and gives ten seconds before tracking',()=>{
  const {f,m,step,sounds}=practice({enemies:true});
  const distance=()=>Math.hypot(m.foe.pos.x-f.pos.x,m.foe.pos.z-f.pos.z);
  const start=distance();
  assert.ok(Math.abs(start-2*(1640+252*Math.sin(2.1)))<1e-6);
  step(5);
  assert.ok(distance()<start);
  step(5);
  assert.ok(!m.incoming&&!m.threat&&!sounds.includes('alert'));
});
test('an unattended start cannot lock, a tracked jet breaks sharply on the lock tone',()=>{
  const {m,step,sounds}=practice({enemies:true});
  step(2.5);
  assert.ok(!m.ready&&!sounds.includes('locked'));
  trackUntilLock(step,m);
  assert.ok(m.ready&&sounds.includes('locked'));
  const {turn,speed}=m.foe;
  step(.34);
  assert.ok(Math.abs(m.foe.turn-turn)>.21&&m.foe.speed>speed);
});
for(const wait of [0,1.45])test('a fast tail chase rewards waiting for the break to finish, delay '+wait,()=>{
  const {m,f,step}=practice({enemies:true},{},()=>-180,{pos:[0,10800,5600],speed:565,throttle:.66});
  const jet=m.foe;
  // Recreate a tail chase after the initial inbound pass.
  jet.pos.copy(f.pos).addScaledVector(f.forward,1850);
  jet.hdg=f.heading;
  const follow=(f,m)=>({...pursue(f,m),burner:1});
  for(let i=0;i<9*60&&!m.ready;i++){
    step(1/60,follow);
    assert.equal(m.foe,jet);
    assert.ok(jet.speed>f.speed*.9&&f.pos.distanceTo(jet.pos)>800);
  }
  assert.ok(m.ready);
  step(wait,follow);
  assert.ok(m.ready);m.action=true;step(1/60,follow);
  const missile=m.rockets[0];
  assert.equal(m.shots,1);step(6,follow);
  assert.equal(missile.result,wait?'hit':'miss');
  assert.equal(m.kills,wait?1:0);
});
test('a pursued jet accelerates out of a closing pass without instantly matching speed',()=>{
  const {m,f,step}=practice({enemies:true});
  const jet=m.foe;
  jet.pos.copy(f.pos).addScaledVector(f.forward,620);
  jet.hdg=f.heading;jet.speed=f.speed-86;
  let nearest=Infinity,lock=false;
  for(let i=0;i<10*60;i++){
    const speed=jet.speed;
    step(1/60,(f,m)=>({...pursue(f,m),burner:1}));
    assert.equal(m.foe,jet);assert.ok(Math.abs(jet.speed-speed)<1);
    nearest=Math.min(nearest,f.pos.distanceTo(jet.pos));lock||=m.ready;
  }
  assert.ok(lock&&nearest>300&&nearest<500);
  assert.ok(jet.speed>f.speed&&f.pos.distanceTo(jet.pos)>nearest+100);
});
for(const delay of [0,1])test('a jet requires lock, consumes one round, then reappears on a flank, trigger delay '+delay,()=>{
  const {m,f,step,sounds}=practice({enemies:true});
  const first=m.foe;
  m.action=true;step();
  assert.equal(m.shots,0);
  trackUntilLock(step,m);assert.ok(m.ready);
  m.action=true;step();
  assert.equal(f.loadout.missiles,1);
  assert.equal(m.rockets[0].side,1);
  step(2);assert.ok(!m.foe&&m.kills===1&&m.blast);
  step(5);assert.ok(m.foe&&m.foe!==first&&!m.ready);
  assert.ok(m.foe.pos.distanceTo(f.pos)>2500&&m.foe.pos.distanceTo(f.pos)<3000);
  assert.ok(sounds.includes('splashDrone'));
  let peak=0,held=0;
  step(12,(f,m)=>{
    peak=Math.max(peak,Math.abs(f.bank));
    if(!m.foe||m.kills===2)return {};
    held=m.ready?held+1/60:0;
    m.action=held>delay;
    return pursue(f,m);
  });
  // The second contact crosses the nose. A prompt shot catches it,
  // but hesitating for a second lets it turn across the firing line.
  assert.ok(peak>.58&&m.shots===2&&!m.loadout.missiles);
  assert.equal(m.kills,delay?1:2);
  assert.equal(sounds.includes('airBurst'),Boolean(delay));
});
test('cycling resets lock, bombs ignore mid-flight switching, empty stations auto-select',()=>{
  const {m,f,step}=practice();
  m.foe.cool=120; // Keep the fighter as a selectable target throughout this bombing test.
  trackUntilLock(step,m);assert.ok(m.air&&m.ready);
  m.switchTarget=true;step();
  assert.ok(!m.air&&!m.ready&&m.aim<.1);
  m.loadout.bombs=1;
  lineUp(step,m);
  m.action=true;step();assert.equal(m.bomb.side,-1);
  m.switchTarget=true;step();
  assert.ok(m.bomb&&!m.air&&f.loadout.bombs===0);
  for(let frame=0;frame<1800&&!m.hits;frame++)step();
  step(2.5);assert.ok(!m.bomb&&m.ships[0].disabled&&m.air&&m.hits===1);
  assert.deepEqual([m.kills,m.shots,f.loadout.missiles],[0,1,2]);
});
test('auto selection and terrain masking never permit an empty or hidden shot',()=>{
  let ridge=false;
  const {m,step}=practice(both,{tip:'empty'},(x,z)=>ridge&&z>2100&&z<3100?1850:130);
  m.foe.cool=120; // Isolate terrain masking from incoming fire.
  assert.ok(!m.air&&m.tower&&!m.ships);
  ridge=true;step(1.5);m.action=true;step();
  assert.ok(!m.ready&&!m.shots&&!m.sensor);
  ridge=false;
  lineUp(step,m);
  m.action=true;
  for(let frame=0;frame<1800&&!m.hits;frame++)step();
  assert.equal(m.hits,1);
  assert.ok(m.tower.disabled&&!m.foe.disabled);
});
function incoming(tape){
  const flight=practice({enemies:true},{tip:'empty'}),{f,m,step,sounds}=flight;
  const sky=weather(0);
  let warned=false;
  for(let i=0;i<36*60&&!m.incoming;i++){
    if(m.threat>.32&&sounds.includes('alert'))warned=true;
    if(m.threat>.95)tape?.record(f,m,sky,0);
    step();
  }
  assert.ok(warned&&m.incoming&&m.incoming.duration>2);
  assert.ok(!m.threat&&!m.tags&&!m.dodges);
  assert.equal(m.flares.length,0,'launch alone must not release flares');
  return flight;
}
test('a direct hostile missile destroys the plane once and starts an airborne rescue',()=>{
  const {f,m,step,sounds}=incoming();
  step(m.incoming.duration-.1);
  assert.ok(m.incoming&&!m.tags&&!m.flares.length);
  step(.2,undefined,true);
  assert.ok(!m.incoming&&m.tags===1&&!m.done&&!m.button);
  assert.equal(f.damage,1);
  assert.ok(f.crashed&&f.panels>=3&&f.skinMask);
  assert.equal(f.surface,'air');
  assert.match(f.failure,/^Shot down/);
  const pilot=beginRescue(f,m,f.ground);
  assert.equal(pilot.status,'descending');
  tick(f,m,.05,()=>{},()=>{},f.ground);
  assert.equal(beginRescue(f,m,f.ground),pilot);
  assert.equal(sounds.filter(s=>s==='impact').length,1);
  assert.equal(m.flares.length,0);
});
for(const hz of [30,60,120,240])test('Medium confirms and fires during ordinary turns at '+hz+' Hz',()=>{
  const {m,f}=practice({enemies:true,difficulty:1});
  const dt=1/hz,sub=Math.ceil(120/hz),quiet=()=>{};
  let confirmed=0,locks=0,missiles=0,round=null;
  // Reproduce the case where a 57-degree bank starting at 69% used to
  // yield six apparent 100% locks and no shots in the first minute.
  for(let i=0;i<60*hz&&!f.crashed;i++){
    const bank=m.threat>.69?57*Math.PI/180:0;
    const input={roll:Math.max(-1,Math.min(1,3.5*(bank-f.bank)))};
    for(let j=0;j<sub;j++)f.step(dt/sub,input,false,0);
    tick(f,m,dt,quiet,quiet,f.ground);
    if(m.threat===1&&!confirmed){confirmed=f.time;locks++}
    if(m.incoming&&!round){
      assert.ok(confirmed&&Math.abs(f.time-confirmed-.55)<=dt+.001);
      assert.ok(m.incoming.hostile&&m.incoming.serial<0);
      assert.equal(m.rockets.length,0);
      confirmed=0;missiles++;
    }
    if(round&&m.incoming){
      assert.ok(round.start.distanceTo(round.pos)>0);
      assert.ok(Math.abs(round.rot.length()-1)<1e-5);
    }
    if(round&&!m.incoming){
      const blast=m.impacts.at(-1);
      assert.ok(blast.hostile&&blast.serial===round.serial);
      assert.equal(blast.kind,'air');
    }
    round=m.incoming;
  }
  assert.ok(missiles>=1&&missiles<=5);
  assert.ok(f.crashed&&f.damage===1&&m.tags>=1);
  assert.equal(locks,missiles);
  assert.equal(m.shots,0);
});
test('cover cancels even a confirmed lock, and an intervening ridge catches an airborne shot',()=>{
  let ridge=Infinity;
  const ground=(_x,z)=>Math.abs(z-ridge)<30?2800:-180;
  const {m,f,step}=practice({enemies:true,difficulty:1},{},ground);
  for(let i=0;i<30*60&&m.threat<1;i++)step();
  assert.equal(m.threat,1);
  ridge=(m.foe.pos.z+f.pos.z)*.5;
  step();
  assert.ok(!m.incoming&&!m.threat);
  assert.equal(m.lockBreaks,1);
  assert.equal(m.launchesFaced,0);
  assert.equal(m.dodges,0);
  ridge=Infinity;
  for(let i=0;i<30*60&&!m.incoming;i++)step();
  assert.ok(m.incoming);
  const shot=m.incoming;
  ridge=shot.start.z-300;
  step(1);
  assert.equal(m.incoming,null);
  assert.equal(m.impacts.at(-1).kind,'ground');
  assert.equal(m.impacts.at(-1).serial,shot.serial);
  assert.equal(m.tags,0);
  assert.equal(m.dodges,1);
  assert.equal(m.launchesFaced,1);
  const records={1:60},recap=practiceRecap(m,records);
  assert.match(recap.summary,/Locks broken 1 · Missiles evaded 1\/1 · New best 1/);
  assert.ok(!practiceRecap(m,records).improved);
  assert.deepEqual(records,{1:60,'practice-evaded-1':1});
});
for(const side of [-1,1])test('a timely hard bank beats the shot, a gentle turn or late roll cannot, side '+side,()=>{
  for(const [delay,roll,pitch,evaded] of [[0,.25,.08,false],[.8,1,0,true],[1.75,1,.4,true],[2.65,1,.9,false]]){
    const {f,m,step}=incoming(),shot=m.incoming;
    step(delay,undefined,!evaded);
    while(m.incoming)step(1/60,()=>({roll:side*roll,pitch}),!evaded);
    assert.equal(f.damage>0,!evaded);
    assert.equal(m.dodges,Number(evaded));
    assert.equal(m.tags,Number(!evaded));
    if(!evaded){
      const recap=practiceRecap(m,{});
      assert.match(recap.tip,/Bank hard and pull/);
      if(roll===1){
        assert.ok(m.lastMissileHit.response>=delay&&m.lastMissileHit.response<delay+.2);
      }else assert.match(recap.tip,/No hard maneuver/);
    }
    if(evaded){
      assert.ok(Math.abs(f.bank)>1);
      assert.ok(side*(f.pos.x-shot.origin.x)>10,'the flight path actually turned');
    }
  }
});
test('a delayed break beats an incoming shot and replay restores each flare release',()=>{
  const tape=recorder(),{f,m,step}=incoming(tape),w=weather(0);
  const shot=m.incoming,start=f.time,record=()=>tape.record(f,m,w,0);
  record();step(1.25);
  assert.equal(m.flares.length,0);
  while(m.incoming&&f.time<start+4){
    record();step(1/60,()=>({roll:.4,pitch:.96}));
  }
  record();
  assert.ok(!m.incoming&&m.dodges===1&&!m.tags);
  const [first,next]=m.flares;
  assert.ok(first.time>start+1.25&&next.time-first.time>=1.05&&next.time<start+shot.duration);
  const end=tape.sample(f.time).op;
  assert.ok(end.dodges===1&&!end.incoming);
  const release=tape.sample(first.time).jet;
  assert.ok(release.g>=6&&first.pos.equals(release.pos));
  assert.ok(first.vel.distanceTo(release.forward.clone().multiplyScalar(release.speed))<1e-6);
  assert.equal(tape.sample(first.time-.001).op.flares.length,0);
  const second=next.time;
  assert.equal(tape.sample(second).op.flares.length,2);
  const before=tape.sample(second-.001).op;
  assert.ok(before.incoming.time===shot.time&&before.flares.length===1);
  assert.ok(before.flares[0].pos.equals(first.pos));
  const tracking=tape.sample(start-.001).op;
  assert.ok(tracking.threat>.95&&!tracking.incoming&&!tracking.flares.length);
  assert.ok(tape.events().some(e=>e.name==='Incoming'&&e.t===start));
  assert.ok(tape.events().some(e=>e.name==='Flares'&&e.t===second));
});
test('hard pulls without a confirmed lock never release flares, even with jets nearby',()=>{
  const {f,m,step}=practice({targets:true}),pull=()=>({pitch:1});
  step(.7,pull);assert.ok(f.g>6&&!m.flares.length);
  configureSandbox(m,both);step(.8,pull);
  assert.ok(m.foe&&f.g>6&&!m.incoming&&!m.flares.length);
  configureSandbox(m,{targets:true});
  assert.ok(!m.flares.length&&!m.incoming&&!m.threat);
});
test('breaking acquisition counts separately without a missile evasion or flares',()=>{
  const {m,f,step}=practice({enemies:true});
  let start,breaking=false;
  for(let i=0;i<27*60&&!m.lockBreaks;i++)step(1/60,(f,m)=>{
    if(m.threat>.32)start??=f.time;
    if(m.threat>0&&f.g>=6)breaking=true;
    if(!start)return {};
    return {roll:f.time-start<.57?1:0,pitch:.96};
  });
  assert.ok(breaking&&m.lockBreaks===1&&!m.dodges&&!m.launchesFaced&&!m.tags&&!f.damage&&!m.flares.length);
});
test('relaxing a negative-G break stops further pairs even with a shot still incoming',()=>{
  const {f,m,step}=incoming();
  step(.75,()=>({pitch:-1}));
  assert.ok(f.g<=-2.6&&m.flares.length===1);
  step(1.2);
  assert.ok(m.incoming&&Math.abs(f.g)<2&&m.flares.length===1);
});
test('a hard pull at the exact shot deadline and afterwards cannot start a release',()=>{
  const {f,m,step}=incoming();
  f.time=m.incoming.time+m.incoming.duration;
  f.g=8;
  tick(f,m,0,()=>{},()=>{},f.ground);
  assert.ok(!m.incoming&&!m.flares.length);
  step(.8,()=>({pitch:1}));
  assert.ok(f.g>6&&!m.flares.length);
});
test('training jet, ship and radar render independently of which one is selected',()=>{
  const scene=new Scene(),cam=new PerspectiveCamera(),w=weather(0);
  const jet=pursuit(scene,new Scene()),ships=fleet(scene);
  function draw({f,m}){
    cam.position.copy(f.pos);
    jet(f,m,1/60,cam,w);ships(f,m,1/60,cam,w);
  }
  draw(practice(both,{tip:'empty'}));
  const air=scene.getObjectByName('Kestrel range drone'),vessel=scene.getObjectByName('North Coast signals ship 91');
  assert.ok(air.visible&&vessel.visible&&!scene.getObjectByName('North Coast signals ship 92').visible);
  draw(practice({targets:true},{},()=>110));
  assert.ok(!air.visible&&!vessel.visible&&scene.getObjectByName('Practice radar').visible);
  draw(practice({}));
  assert.ok(!scene.getObjectByName('Practice radar').visible);
});
test('scrubbing across launch and tank release restores fuel, stores, damage and contacts',()=>{
  const {m,f,step}=practice(),tape=recorder(),w=weather(0);
  const snap=()=>tape.record(f,m,w,0);
  snap();trackUntilLock(step,m);snap();
  m.action=true;step();snap();
  step();jettison(f);snap();
  step();f.brakeMask=2;f.skinSeed=141;f.skinMask=0x80000000;snap();
  const end=tape.sample(f.time);
  assert.deepEqual(tape.events().map(x=>x.name),['Launch','Tanks away']);
  assert.equal(end.jet.skinMask,0x80000000);assert.equal(end.jet.brakeMask,2);
  assert.equal(end.jet.loadout,end.op.loadout);
  assert.equal(end.jet.fuel,f.fuel);assert.equal(end.op.loadout.missiles,1);
  end.op.loadout.missiles=9;
  assert.equal(m.loadout.missiles,1);
  assert.equal(tape.sample(f.time).op.loadout.missiles,1);
  const start=tape.sample(0);
  assert.equal(start.jet.loadout.missiles,2);assert.ok(start.jet.fuel>f.fuel);
  assert.ok(start.op.foe&&start.op.ships.length===1);
});

test('manual launches alternate sides, change pairs and preserve each model in replay',()=>{
  const {m,f,step}=practice({},{tip:'missileLite',outer:'missile'}),tape=recorder(),w=weather(0);
  m.chooseWeapon=true;step();
  assert.ok(m.freeAim&&m.air);
  const times=[];
  for(let i=0;i<4;i++){
    m.action=true;step();
    const b=m.manualShots[i],mount=b.origin.clone().sub(f.pos).applyQuaternion(b.rot.clone().invert());
    assert.equal(b.side,i%2?-1:1);
    assert.ok(Math.abs(mount.x-b.side*(i<2?4.901:3.51))<1e-5);
    assert.equal(b.store,i<2?'missileLite':'missile');
    tape.record(f,m,w,0);times.push(f.time);
  }
  m.action=true;step();assert.equal(m.shots,4);
  for(const i of [3,0,2,1,3]){
    const frame=tape.sample(times[i]).op;
    assert.equal(frame.loadout.missiles,3-i);
    assert.deepEqual(frame.manualShots.map(b=>b.store),['missileLite','missileLite','missile','missile'].slice(0,i+1));
  }
});

test('switching to glide bombs leaves a free-flight round flying with its original type',()=>{
  const {m,step}=practice({},{tip:'missileLite',outer:'bombGlide'});
  m.chooseWeapon=true;m.action=true;step();
  m.chooseWeapon=true;step();assert.ok(m.freeAim&&!m.air&&m.prediction);
  m.action=true;step();
  assert.deepEqual(m.manualShots.map(b=>b.store),['missileLite','bombGlide']);
  assert.deepEqual([m.loadout.missiles,m.loadout.bombs],[1,1]);
});

test('the pod pair launches twelve alternating, dispersed rockets after the wingtip pair and reloads',()=>{
  const {m,f,step}=practice({},{tip:'missileHeavy',outer:'rocketPod',inner:'empty'});
  m.chooseWeapon=true;
  const directions=new Set();
  for(let i=0;i<14;i++){
    m.action=true;step();
    const b=m.manualShots[i];
    assert.equal(b.store,i<2?'missileHeavy':'rocketPod');
    assert.equal(b.side,i%2?-1:1);
    if(i>=2){
      const angle=b.dir.angleTo(f.forward);
      assert.ok(angle>.003&&angle<.06);
      directions.add(b.dir.toArray().map(x=>x.toFixed(3)).join(','));
    }
  }
  assert.equal(directions.size,12);
  m.action=true;step();assert.equal(m.shots,14);
  step(5);
  assert.ok(reloadWeapons(f,m,()=>{},()=>{}));
  assert.equal(m.loadout.missiles,14);
});

test('a missed guided missile striking terrain applies one blast to the world',t=>{
  const hits=[];
  t.after(onStrike({strike:(p,radius,time,store)=>{hits.push({p,radius,store})}}));
  const {m,f,step}=practice({enemies:true},{tip:'missileHeavy'},()=>25);
  launch(f,m,true,()=>{});
  const b=m.rockets[0];
  b.pos.y=25.1;b.dir.set(0,-1,0);
  step(.4);
  assert.equal(b.result,'miss');
  assert.equal(hits.length,1);
  assert.equal(hits[0].store,'missileHeavy');
  assert.equal(hits[0].p.y,25);
  assert.ok(hits[0].radius>16);
  assert.equal(m.impacts.length,1);
  assert.equal(m.fronts.length,1);
});

test('reload counts five seconds from the last release and restores only the fitted weapons',()=>{
  const {m,f,step}=practice({},{tip:'missileLite',outer:'bombGlide',inner:'tankXL'});
  const messages=[],play=()=>{},reload=()=>reloadWeapons(f,m,play,s=>messages.push(s));
  const button={lastElementChild:{}},display=()=>showReload(button,f,m);
  display();assert.ok(button.hidden&&!reload());
  m.chooseWeapon=m.action=true;step();
  display();assert.ok(!button.hidden&&button.disabled);
  assert.equal(button.lastElementChild.textContent,'Reload 5 s');
  step(2);m.chooseWeapon=m.action=true;step();
  const rounds=m.manualShots.slice(),kit=m.loadout;
  assert.deepEqual(rounds.map(s=>s.store),['missileLite','bombGlide']);
  assert.ok(jettison(f));const pose=kit.dropPose,dropped=kit.droppedAt;
  f.losses=1;f.damage=.12;
  step(4.95);assert.ok(!reload());assert.match(messages.at(-1),/1 s/);
  assert.deepEqual([kit.missiles,kit.bombs],[1,1]);
  step(.05);display();assert.ok(!button.disabled&&!button.hidden);
  const fuel=f.fuel,damage=f.damage;
  assert.ok(reload());display();assert.ok(button.hidden&&!reload());
  assert.deepEqual([kit.missiles,kit.bombs,m.shots],[2,2,2]);
  assert.equal(f.loadout,kit);assert.equal(f.fuel,fuel);assert.equal(f.damage,damage);
  assert.equal(f.losses,1);assert.equal(kit.droppedAt,dropped);assert.equal(kit.dropPose,pose);
  assert.ok(m.freeAim&&!m.air);assert.deepEqual(m.manualShots,rounds);
  m.action=true;step();
  assert.equal(m.manualShots.at(-1).serial,3);assert.equal(m.manualShots.at(-1).store,'bombGlide');
});

test('online play and destroyed stations cannot be resupplied by the local reload action',()=>{
  const {m,f,step}=practice({},{tip:'empty',outer:'missileLite',inner:'recon'});
  const reload=()=>reloadWeapons(f,m,()=>{},()=>{});
  m.chooseWeapon=m.action=true;step();step(5);
  m.online=true;
  const button={};showReload(button,f,m);
  assert.ok(button.hidden&&!reload());
  m.online=false;f.losses=4;assert.ok(!reload());
  f.losses=0;f.crashed=true;assert.ok(!reload());
  assert.equal(m.loadout.missiles,1);
  f.crashed=false;assert.ok(reload());
  assert.deepEqual([m.loadout.tip,m.loadout.missiles,m.loadout.bombs],['empty',2,0]);
});

test('guided rounds use the selected pair and replay it when scrubbing across launches',()=>{
  const {m,f}=practice({enemies:true},{tip:'missile',outer:'missileLite'}),tape=recorder(),w=weather(0);
  const arcs=[];
  m.target=f.pos.clone().add(f.forward.clone().multiplyScalar(2000));m.target.x+=700;
  for(let i=0;i<4;i++){
    m.rockets.length=0;
    launch(f,m,true,()=>{});
    flyMissile(f,m,1/60,()=>-180);
    const shot=m.rockets[0];
    arcs.push(shot.arc);
    assert.equal(shot.store,i<2?'missile':'missileLite');
    assert.equal(shot.side,i%2?-1:1);
    f.time=i+1;tape.record(f,m,w,0);
  }
  assert.ok(arcs[2]>arcs[0]);
  assert.equal(tape.sample(4).op.rockets[0].store,'missileLite');
  assert.equal(tape.sample(1).op.rockets[0].store,'missile');
  assert.equal(tape.sample(3).op.rockets[0].store,'missileLite');
});

test('the survey camera can track practice contacts without ammunition',()=>{
  for(const options of [{enemies:true},{targets:true}]){
    const {f,m,step}=practice(options,{tip:'empty',outer:'empty',inner:'recon'});
    assert.ok(m.sensor===m.target&&!m.ready&&!m.button);
    f.losses=2;step();
    assert.ok(!m.sensor&&!m.ready&&!m.button);
  }
});

test('survey pilots can switch contacts, terrain still masks the camera',()=>{
  let ridge=false;
  const {m,step}=practice(both,{tip:'empty',outer:'empty',inner:'recon'},(x,z)=>ridge&&z>2100&&z<3100?1850:130);
  assert.ok(m.air&&m.sensor===m.foe.pos);
  m.switchTarget=true;step(.1);
  assert.ok(!m.air&&m.sensor===m.site.aim&&m.code==='R-3');
  ridge=true;step();
  assert.ok(!m.sensor&&!m.button);
  ridge=false;
  m.switchTarget=true;step(.1);
  assert.ok(m.air&&m.sensor===m.foe.pos);
});

test('the R-3 extends camera range on both reconnaissance assignments',()=>{
  const sea=()=>-100,silent=()=>{};
  for(const id of [3,6]){
    const f=new Flight(missions[id].start,sea,silent),m=sortie(id);
    attach(f,m,{inner:'recon'});
    if(id===6){m.phase=1;m.target=m.path[1];f.alt=500}
    f.forward.set(0,0,-1);
    f.pos.copy(m.target).setY(f.alt);f.pos.z+=id===3?1800:4900;
    tick(f,m,1/60,silent,silent,sea);
    assert.ok(id===3?m.lock>0:m.ready);
    f.losses=2;
    tick(f,m,1/60,silent,silent,sea);
    assert.ok(id===3?m.lock===0:!m.ready);
  }
});

for(const hz of [30,60,120,240])test('wing burst on the same pass has consistent damage at '+hz+' Hz',()=>{
  const {f,m,sounds}=incoming();
  const shot=m.incoming,dt=1/hz,quiet=()=>{};
  // The player has displaced six metres to the left of the coasting shot.
  // Keep the final approach independent of the aim algorithm.
  shot.pos.copy(f.pos).addScaledVector(f.forward,-20).addScaledVector(f.right,6);
  shot.velocity.copy(f.forward).multiplyScalar(f.speed+500);
  shot.duration=.08;
  shot.last.copy(f.pos);
  m.flares=[{time:f.time}];
  for(let i=0;i<hz&&m.incoming;i++){
    f.time+=dt;f.pos.addScaledVector(f.forward,f.speed*dt);
    tick(f,m,dt,s=>sounds.push(s),quiet,f.ground);
  }
  assert.equal(m.tags,1);
  assert.ok(!m.incoming&&!f.crashed&&!f.failure);
  assert.equal(f.panels,2);
  assert.ok(f.skinMask&&f.strike>0&&f.strikeRoll>0);
  assert.ok(Math.abs(f.damage-(.4+.32*2/4.75))<.00001);
  assert.ok(sounds.includes('break'));
  assert.equal(m.impacts.filter(h=>h.hostile).length,1);
  assert.equal(beginRescue(f,m,f.ground),null);
  // The same fragment burst is fatal to an already compromised fighter.
  const round={...shot,serial:shot.serial-1,time:f.time,age:0};
  round.pos.copy(f.pos).addScaledVector(f.forward,-20).addScaledVector(f.right,6);
  round.last.copy(f.pos);
  m.incoming=round;m.flares=[{time:f.time}];
  for(let i=0;i<hz&&m.incoming;i++){
    f.time+=dt;f.pos.addScaledVector(f.forward,f.speed*dt);
    tick(f,m,dt,quiet,quiet,f.ground);
  }
  assert.ok(f.crashed&&f.damage===1&&beginRescue(f,m,f.ground));
  assert.equal(m.tags,2);
});
