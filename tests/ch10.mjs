import test from 'node:test';
import assert from 'node:assert/strict';
import chapter from '../dist/ch10.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {caseEntry} from '../dist/case-file.js';
import {storyScript,sceneLines} from '../dist/story-script.js';

function setup(c06=false){
  const ground=()=>0,noop=()=>{};
  const m={id:35,index:0,difficulty:1,path:chapter.spec.route.map(p=>position(...p)),shots:0,rockets:[]};
  const s=m.storyFlight={actors:[],flags:{c06}};
  const f=new Flight(chapter.spec.start,ground,noop);
  attach(f,m);
  chapter.prepare(m,s);
  function step(dt){
    m.action=m.ready;m.ready=false;m.warning='';
    chapter.tick(f,m,dt,noop,noop,ground,s);
  }
  return {m,f,s,step};
}

// At 310 knots a second round gets through unless the ice crew intervenes.
for(const [i,speed] of [[0,355],[0,310],[1,310]])test('fly from spawn to protect '+(i?'evidence':'people')+' at '+speed+' kt',()=>{
  const {m,f,s,step}=setup(i===1);
  const dt=1/60;
  const phases=new Set(),beats=new Set();
  let missiles=0,hurried=false,cover=false;
  for(let k=0;k<600/dt&&!m.done&&!f.failure&&!f.crashed;k++){
    const p=s.phase==='choose'?s.lanes[i].gun.pos:m.target;
    const e=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
    const turn=Math.atan2(Math.sin(e),Math.cos(e));
    const height=s.phase==='fight'?Math.max(650,p.y):1100;
    const pitch=clamp((height-f.alt)*.001,-.12,.12)-f.elevation-.05*f.pitch;
    f.step(dt,{roll:m.incoming?(i?-1:1):clamp(turn*3,-1,1),pitch:clamp(4*pitch,-1,1),throttle:clamp((speed-f.ias)*.1,-1,1)},true,1);
    step(dt);
    phases.add(s.phase);beats.add(s.beat);
    if(s.phase==='return'&&s.status.includes('Storm cover in reach'))cover=true;
    if(m.incoming?.battery)missiles++;
    if(s.status.includes('Speed up')){
      assert.equal(s.phase,'cross');
      assert.ok(!m.incoming);
      hurried=true;
    }
  }
  assert.deepEqual([...phases],['choose','cross','return','fight']);
  assert.ok(beats.has(1)&&missiles>0);
  assert.ok(m.done,f.failure||s.phase);
  assert.equal(s.flags.boat,i?'evidence':'people');
  assert.equal(s.beat,2);
  assert.equal(s.first.hits,0);
  const late=speed===310&&!s.flags.c06;
  assert.equal(cover,!late);
  assert.match(s.reward,i?/180 m.*Chapter 11/:/stop one missile.*Chapter 14/);
  if(late){
    assert.ok(hurried);
    assert.match(s.reward,/2 hits/);
  }
  if(s.flags.c06)assert.match(s.reward,/24 s/);
  assert.equal(s.focus.hits,late?2:1);
  assert.ok(s.focus.ship.bank>0);
  assert.equal(s.battle.kills,2);
  assert.ok(s.battle.launches>0);
  assert.equal(m.loadout.missiles,2);
  assert.equal(s.clean,!late);
  assert.ok(f.time>=300&&f.time<480);
});

test('a slow approach gets a warning while both headings remain visible',()=>{
  const {s,f,step}=setup();
  f.speed=95;
  step(1);
  assert.match(s.status,/045° Rescue.*Hurry 1:44.*135° Charts/);
  f.speed=220;
  step(1);
  assert.match(s.status,/Salvo 1:43/);
});

test('both routes stay visible past the first call and the selector follows aim',()=>{
  const {s,f,step}=setup();
  for(let t=0;t<22;t++)step(1);
  assert.ok(s.picket.actor.hidden);
  for(const i of [1,0]){
    f.forward.subVectors(s.lanes[i].gun.pos,f.pos).normalize();
    step(1/60);
    assert.match(s.status,/045° Rescue.*135° Charts/);
    assert.equal(s.label,i?'135° Charts':'045° Rescue');
  }
  while(s.age<105)step(1);
  assert.match(s.status,/Shell hits in 0:06/);
});

test('when both boats take fire the scene and case file agree on the loss',()=>{
  const chapter={...storyScript[9],number:10},flags={boat:'lost'};
  assert.deepEqual(sceneLines(chapter,flags),chapter.scene.slice(1));
  assert.match(caseEntry(10,flags).text,/charts flooded.*wounded rescue crew/);
  assert.match(sceneLines(chapter,{boat:'evidence'})[0][1],/dry/);
  assert.match(sceneLines(chapter,{boat:'people'})[0][1],/launch is clear/);
});

test('the ice crew delays the second salvo, but unattended boats still sink',()=>{
  for(const helped of [false,true]){
    const {s,f,step}=setup(helped);
    for(let i=0;i<240;i++)step(1);
    assert.equal(s.lanes[0].hits,helped?1:2);
    for(let i=0;i<400&&!f.failure;i++)step(1);
    assert.match(f.failure,/fourth hit/);
    assert.ok(s.lanes[0].ship.hidden);
    assert.equal(s.flags.boat,undefined);
  }
});
