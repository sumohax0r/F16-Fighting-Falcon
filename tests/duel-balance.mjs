import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {attach,coreFuel} from '../dist/payload.js';
import {missions,sortie,tick} from '../dist/missions.js';

const tiers=[0,1,2,3],sea=()=>-180,noop=()=>{},dt=1/60;
const limit=x=>Math.max(-1,Math.min(1,x));
function practice(difficulty,speed=226,toast=noop){
  const f=new Flight({...missions[0].start,speed},sea,noop);
  const m=sortie(0,{difficulty,enemies:true});
  attach(f,m,{});
  tick(f,m,0,noop,toast,sea);
  function step(input={}){
    f.step(dt/2,input,true,0);f.step(dt/2,input,true,0);
    tick(f,m,dt,noop,toast,sea);
  }
  return {f,m,step};
}

// Replay the same coarse inputs on all four tiers, with no teleporting,
// forced locks, or changes to the enemy's turn. Novices start late and
// steer with bank and pitch only. The second pilot adds rudder.
function intercept(difficulty,speed,bias,delay,novice){
  const {f,m,step}=practice(difficulty,speed);
  let next=novice?1.6:.2,input={},locked=0;
  for(let frame=0;frame<12/dt&&!f.failure;frame++){
    if(f.time>=next&&m.foe){
      const p=m.foe.pos;
      const d=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
      const turn=Math.atan2(Math.sin(d),Math.cos(d))+bias;
      const climb=Math.atan2(p.y-f.pos.y,Math.hypot(p.z-f.pos.z,p.x-f.pos.x));
      const bank=limit(turn*(novice?3.6:4.5));
      input={roll:limit((bank-f.bank)*2),yaw:novice?0:limit(turn*1.5),
        pitch:Math.abs(turn)*.31+2*(climb-f.elevation)};
      next+=novice?.35:.2;
    }
    if(m.ready){
      locked||=f.time;
      if(f.time-locked>=delay)m.action=true;
    }else locked=0;
    step(input);
    if(m.shots&&!m.rockets.length)break;
  }
  return m.kills;
}
test('the first pass is accessible on Easy and rewards better steering on the upper tiers',()=>{
  function score(novice){
    return tiers.map(tier=>{
      let kills=0;
      for(const speed of [175,206,226,257,293,325])
        for(const bias of [-.035,0,.035])
          for(const delay of [.2,.45])kills+=intercept(tier,speed,bias,delay,novice);
      return kills;
    });
  }
  const novice=score(true),practiced=score(false);
  assert.ok(novice[0]>=28&&novice[1]>=10,novice.join());
  assert.ok(novice.every((n,i)=>!i||n<novice[i-1]),novice.join());
  assert.ok(practiced[1]>=novice[1]&&practiced[2]>novice[2]&&practiced[3]>novice[3],practiced.join());
  assert.ok(practiced[2]<practiced[1]&&practiced[3]<practiced[2],practiced.join());
});

test('a first round on Easy damages a straight flyer, but a timely break works on every tier',()=>{
  for(const tier of tiers)for(const breakAway of [false,true]){
    const {f,m,step}=practice(tier);
    for(let i=0;i<35/dt&&!m.incoming;i++)step();
    const shot=m.incoming;
    assert.ok(shot);
    assert.equal(m.foe.ammo,3);
    while(m.incoming&&f.time-shot.time<5)step(breakAway&&f.time-shot.time>.7?{roll:1,pitch:.4}:{});
    assert.equal(m.incoming,null);
    assert.equal(m.dodges,Number(breakAway));
    assert.equal(m.tags,Number(!breakAway));
    if(breakAway)assert.equal(f.damage,0);
    else if(tier===0)assert.ok(f.damage>0&&f.damage<1&&!f.crashed);
    else assert.ok(f.crashed&&f.damage===1);
  }
});

test('flying out of range cannot refill or relocate an opponent',()=>{
  const {f,m,step}=practice(1);
  m.foe.ammo=2;m.foe.fuel=1400;
  m.foe.pos.copy(f.pos).addScaledVector(f.forward,8000);
  const jet=m.foe,before=jet.pos.clone();
  step();
  assert.equal(m.foe.ammo,2);
  assert.ok(m.foe.fuel<1400&&m.foe.fuel>1399);
  assert.equal(m.foe,jet);
  assert.ok(jet.pos.distanceTo(before)<11);
  assert.equal(m.target,jet.pos);
});

test('an Easy pilot can disengage at speed without another head-on spawn',()=>{
  const messages=[],toast=s=>messages.push(s);
  const {f,m,step}=practice(0,450,toast),jet=m.foe;
  for(let i=0;i<90/dt&&!jet.servicePhase;i++){
    const before=jet.pos.clone();
    step({level:1,burner:1});
    assert.equal(m.foe,jet);
    assert.ok(jet.pos.distanceTo(before)<11);
    if(i===20/dt-1)assert.ok(jet.separated&&!jet.servicePhase);
  }
  assert.equal(jet.serviceReason,'distance');
  assert.ok(jet.engagementDistance>=27000&&jet.engagementDistance<27011);
  assert.equal(jet.ammo,4);
  assert.ok(jet.fuel>900);
  const breakTime=jet.engagementTime;
  // Observe the same contact fly back to the airfield while the player
  // holds position. Only the completed stop should buy a new pursuit.
  for(let i=0;i<540/.05&&jet.servicePhase;i++){
    f.time+=.05;tick(f,m,.05,noop,toast,sea);
    assert.equal(m.foe,jet);
    assert.ok(!m.threat&&!m.incoming);
    if(['return','approach','refuel'].includes(jet.servicePhase))assert.equal(jet.engagementTime,breakTime);
    else assert.equal(jet.engagementTime,0);
  }
  assert.equal(jet.servicePhase,'');
  assert.equal(jet.serviceReason,'');
  assert.equal(jet.engagementDistance,0);
  assert.equal(messages.filter(s=>s.includes('breaking off')).length,1);
  assert.equal(messages.filter(s=>s.includes('Jet rearmed')).length,1);
  step();
  assert.ok(jet.engagementTime>0&&jet.engagementTime<1);
  assert.equal(m.passes,1);
});

test('a timed recall clears a pending lock and a landed player cannot freeze the returning jet',()=>{
  const {m,f}=practice(1),jet=m.foe;
  jet.engagementTime=90-dt;jet.ammo=2;
  jet.warning=jet.confirmed=true;m.threat=1;jet.commit=.999;
  tick(f,m,dt,noop,noop,sea);
  assert.equal(jet.serviceReason,'time');
  assert.ok(!jet.warning&&!jet.confirmed&&!jet.commit&&!m.threat&&!m.incoming);
  assert.equal(jet.ammo,2);
  const start=jet.pos.clone();
  f.grounded=true;
  for(let i=0;i<60;i++)tick(f,m,dt,noop,noop,sea);
  assert.ok(jet.pos.distanceTo(start)>100);
});

for(const cause of ['fuel','ammo'])test('the same Free Flight pilot lands, resupplies and rejoins after low '+cause,()=>{
  const {f,m}=practice(1),jet=m.foe;
  jet.ammo=cause==='ammo'?0:2;jet.fuel=cause==='fuel'?480:2450;
  const phases=[];
  for(let i=0;i<3600;i++){
    // Keep the player stationary while observing the whole pattern.
    f.time+=.05;tick(f,m,.05,noop,noop,sea);
    assert.equal(m.foe,jet);
    assert.ok(!m.threat&&!m.incoming);
    if(phases.at(-1)===jet.servicePhase)continue;
    phases.push(jet.servicePhase);
    if(jet.servicePhase==='return'){
      assert.match(m.text,/Returning to base/);
      assert.equal(jet.serviceReason,cause);
    }
    if(jet.servicePhase==='launch')assert.deepEqual([jet.fuel,jet.ammo],[coreFuel,4]);
    f.grounded=jet.servicePhase==='approach'||jet.servicePhase==='refuel';
    if(!jet.servicePhase)break;
  }
  assert.deepEqual(phases,['return','approach','refuel','launch','rejoin','']);
  assert.ok(jet.fuel>2000&&jet.fuel<coreFuel);
});
