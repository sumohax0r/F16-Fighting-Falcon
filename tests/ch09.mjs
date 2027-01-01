import test from 'node:test';
import assert from 'node:assert/strict';
import chapter from '../dist/ch09.js';
import {Flight,position,clamp,NM} from '../dist/flight.js';
import {attach} from '../dist/payload.js';

const quiet=()=>{},flat=()=>1350;
function sortie(ground=flat,difficulty=1){
  const f=new Flight({...chapter.spec.start,skinSeed:5},ground,quiet);
  const s={actors:[],flags:{}};
  const m={id:34,path:chapter.spec.route.map(p=>position(...p)),difficulty,storyFlight:s,shots:0,rockets:[]};
  attach(f,m,{});
  chapter.prepare(m,s);
  const step=(input,action)=>{
    f.step(.05,input);
    m.action=action;
    chapter.tick(f,m,.05,quiet,quiet,ground,s);
  };
  return {f,m,s,step};
}
function fly(ground,direct,difficulty=1,stop=()=>false){
  const {f,m,s,step}=sortie(ground,difficulty);
  for(let i=0;i<11200&&!f.failure&&!m.done&&!stop(f,m,s);i++){
    const p=m.path[{link:0,west:1,east:2,send:3}[s.phase]];
    const bearing=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
    const delta=Math.atan2(Math.sin(bearing),Math.cos(bearing));
    const turn=m.incoming?1:clamp(2.4*delta,-1,1);
    const goal=s.phase==='link'?3230:s.phase==='send'?3100:2480;
    const pitch=clamp((goal-f.pos.y)*.001,-.1,.13)-f.elevation-.05*f.pitch+.007*f.bank*f.bank;
    const throttle=f.speed<190?1:f.speed>196?-1:0;
    step({roll:turn,pitch:4*pitch,throttle},(direct&&i===0)||m.ready&&m.button==='Fire');
  }
  return {m,f,s,step};
}
for(const direct of [false,true])test(direct?'Direct strike recovers on battery power':'Isolate the feeder and fly both live attacks from spawn',()=>{
  const {m,f,s}=fly(flat,direct);
  assert.ok(m.done,f.failure||m.text);
  assert.equal(s.clean,!direct);
  assert.equal(m.shots,2);
  assert.equal(s.beat,2);
  assert.ok(s.west.dead&&s.east.dead&&s.transfer===1);
  assert.equal(s.outage>0,direct);
  assert.match(s.reward,direct?/on batteries.*75 seconds/:/from 75 to 58 seconds/);
  assert.ok(m.hostileSerial<0);
  assert.ok(f.time>300&&f.time<480);
});

test('Leaving the ward on batteries loses the hospital',()=>{
  const {f,m,s,step}=fly(flat,true,1,(_f,_m,s)=>s.west.dead);
  assert.ok(s.west.dead&&s.east.active);
  for(let i=0;i<3000&&!f.failure;i++)step({},false);
  assert.match(f.failure,/batteries exhausted/);
  assert.ok(!m.done);
});

for(const direct of [false,true])test('Early north upload preserves the power choice on '+(direct?'Direct':'the protected route'),()=>{
  const {f,m,s}=fly(flat,direct,1,(_f,_m,s)=>s.phase==='send');
  assert.equal(s.phase,'send');
  let blocked=true,receipts=0;
  const ridge=(x,z)=>blocked&&z>10000&&z<11000?4500:1350;
  const advance=seconds=>{
    for(let i=0;i<seconds*20;i++){
      f.time+=.05;
      chapter.tick(f,m,.05,sound=>{if(sound==='gate')receipts++},quiet,ridge,s);
    }
  };
  f.pos.copy(m.path[3]);f.pos.y=3700;f.pos.z+=6*NM;
  advance(1);
  assert.equal(s.transfer,0);
  assert.match(m.text,/masked/);
  blocked=false;advance(3);
  const sent=s.transfer;
  assert.ok(sent>0&&sent<.5);
  f.pos.y=3200;advance(5);
  assert.equal(s.transfer,sent);
  assert.ok(s.status.includes('Saved '+Math.floor(sent*100)+'%'));
  if(direct)f.pos.z=m.path[3].z+2*NM;
  else f.pos.y=3700;
  advance(4.1);
  assert.equal(s.transfer,1);
  assert.match(m.text,/received/);
  assert.ok(!m.done);
  advance(3);
  assert.equal(receipts,1);
  assert.ok(m.done);
  assert.equal(s.clean,!direct);
});

test('Grid link counts down while connected and flags fading progress when low',()=>{
  const {f,m,s}=sortie();
  f.pos.copy(m.path[0]);
  for(let i=0;i<40;i++)chapter.tick(f,m,.05,quiet,quiet,flat,s);
  assert.match(m.text,/6 s left/);
  f.pos.y=2500;
  chapter.tick(f,m,.05,quiet,quiet,flat,s);
  assert.match(m.text,/Climb above 9,000 ft.*% fading/);
  assert.ok(s.link<.25);
});

test('Grid link requires line of sight to both ends',()=>{
  const ridge=(x,z)=>z>9000&&z<11000?4000:1350;
  const {f,m,s}=sortie(ridge);
  f.pos.copy(m.path[0]);
  for(let i=0;i<200;i++){
    f.time+=.05;chapter.tick(f,m,.05,quiet,quiet,ridge,s);
  }
  assert.equal(s.link,0);
  assert.equal(s.beat,1);
});

test('The first expired deadline wins when both clocks run out in a single tick',()=>{
  for(const broadcastFirst of [true,false]){
    const {s,f,step}=fly(flat,true,1,(_f,_m,s)=>s.west.dead);
    assert.equal(s.beat,1);
    s.broadcast=broadcastFirst?.01:.04;
    s.reserve=broadcastFirst?.04:.01;
    step({},false);
    assert.match(f.failure,broadcastFirst?/false clearance/:/batteries exhausted/);
    assert.equal(s.status,'Ward 0:00 · Broadcast 0:00');
  }
});

test('A missed shot spends a missile and leaves the western SAM live',()=>{
  const {m,s,step}=fly(flat,true,1,(_f,m)=>m.rockets.length>0);
  assert.equal(m.loadout.missiles,5);
  m.rockets[0].dir.set(0,-1,0);
  for(let i=0;i<100&&m.rockets.length;i++)step({},false);
  assert.equal(m.rockets.length,0);
  assert.ok(s.west.active&&!s.west.dead&&!s.east.active);
});

test('A short round at the feeder destroys the switch',()=>{
  const {f,m,s,step}=fly(flat,true,1,(_f,m)=>m.rockets.length>0);
  const shot=m.rockets[0];
  shot.pos.copy(s.feeder.pos);shot.pos.y+=6;
  shot.dir.set(0,-1,0);
  step({},false);
  assert.match(f.failure,/hospital switch/);
  assert.ok(s.feeder.hidden&&!s.west.dead&&!m.done);
});
