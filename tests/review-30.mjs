import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,clamp,NM} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {prepareStoryFlight,tickStoryFlight,storyMissions} from '../dist/story-flights.js';
import {settleSortie} from '../dist/commendations.js';

const quiet=()=>{},ground=()=>0;
function launch(id,storyFlags={}){
  const f=new Flight(storyMissions[id-12].start,ground,quiet);
  const m={id,difficulty:1,index:0,shots:0,rockets:[]};
  prepareStoryFlight(m,{storyFlags});
  attach(f,m,{});
  const tick=()=>tickStoryFlight(f,m,1/60,quiet,quiet,ground);
  return {f,m,s:m.storyFlight,tick};
}

function pursue(skip,evade){
  const flight=launch(30),{f,m,tick}=flight;
  let input,readOffered=false;
  for(let i=0;i<540*60&&!m.done&&!f.failure&&!f.crashed;i++){
    if(i%6===0){
      const p=m.target,d=p.distanceTo(f.pos);
      const turn=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
      const pitchPath=clamp((p.y-f.alt)*.00048,-.14,.14);
      const speed=m.button==='Fire'?370:d>2*NM?492:d>(m.button==='Read'?.8:1.5)*NM?350:300;
      input=evade&&m.incoming&&m.shots?{roll:1,pitch:.63}:{
        roll:clamp(Math.atan2(Math.sin(turn),Math.cos(turn))*3,-1.17,1.17)/1.19,
        pitch:clamp((pitchPath-f.elevation)*3+.016*f.bank*f.bank,-1,1),
        throttle:Math.sign(speed-f.ias),burner:f.ias<speed-45,brake:f.ias>speed+24
      };
      if(m.ready&&m.button==='Read')readOffered=true;
      m.action=m.ready&&m.button!==skip;
    }
    f.step(1/120,input);f.step(1/120,input);
    tick();
  }
  return {...flight,readOffered};
}

// Follow Lev from the join and let the mission trigger the intercept.
function intercept(flags){
  const {s,f,tick}=launch(32,flags);
  s.phase='join';s.lev.origin=s.lev.pos.x;
  for(let i=0;i<250*60&&!s.battle&&!f.failure;i++){
    f.pos.copy(s.lev.pos);
    f.pos.z+=500;
    tick();
  }
  assert.ok(s.battle,f.failure);
  return s.battle;
}

test('Friendly Colors · only a clean pair of records earns the ribbon and extra intercept time',()=>{
  const delays=[];
  for(const [skip,evade,clean] of [['',true,true],['Scan',true,false],['',false,false]]){
    const {f,m,s}=pursue(skip,evade),settings={};
    assert.ok(m.done,f.failure||m.text);
    assert.equal(s.reference,skip!=='Scan');
    assert.equal(s.battle.hits>0,!evade);
    assert.equal(s.battle.escortHits,0);
    assert.equal(s.flags.c05,clean);
    assert.match(s.reward,/PA-417/);
    if(!clean)assert.match(s.reward,skip?/Scan/i:/hit/i);
    const report=settleSortie(f,m,settings);
    assert.equal(settings.career[30].ribbon,clean);
    assert.match(report,/PA-417/);
    const battle=intercept(s.flags);
    assert.equal(battle.jets[0].label.startsWith('Palisade'),clean);
    delays.push(battle.next);
  }
  assert.ok(delays[0]>delays[1]&&delays[0]>delays[2]);
});

test('Friendly Colors · reaching Read but never confirming teaches the missing action',()=>{
  const {f,m,s,readOffered}=pursue('Read',true);
  assert.ok(s.photo&&readOffered);
  assert.ok(!m.done&&!s.flags.c05);
  assert.match(f.failure,/boundary/i);
  assert.match(f.failure,/\bRead\b/);
  assert.match(settleSortie(f,m,{}),/0\.8 NM.*6 s.*Read/);
});
