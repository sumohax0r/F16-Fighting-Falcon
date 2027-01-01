import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import low from '../dist/ch11.js';
import {tickStoryFlight} from '../dist/story-flights.js';
import {startBattle} from '../dist/story-battle.js';
import {passPilot} from './pass-pilot.js';

const quiet=()=>{};
function setup(flags={}){
  const m={id:36,difficulty:1,shots:0,rockets:[],index:0,path:low.spec.route.map(p=>position(...p))};
  m.target=m.path[0];
  const s=m.storyFlight={actors:[],flags};
  low.prepare(m,s);
  const f=new Flight(low.spec.start,ground,quiet);
  attach(f,m,{});
  return {f,m,s};
}

test('Low Water · assisted flights from spawn with and without position fixes',async t=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
  for(const [flags,bend] of [[{},325],[{c04:true,boat:'evidence'},295]]){
    const {f,m,s}=setup(flags);
    const beats=new Set();
    for(const a of s.actors)assert.ok(ground(a.pos.x,a.pos.z)<0);
    for(let i=0;i<600*60&&!m.done&&!f.failure;i++){
      const input=passPilot(f,{lead:m.target,bend});
      if(s.turn){
        assert.match(m.text,/Turn right.*ridge/);
        input.roll=s.turn.sign;
      }
      m.action=m.ready;
      f.step(1/60,input,true);
      low.tick(f,m,1/60,quiet,quiet,ground,s);
      if(s.beat)beats.add(s.beat);
    }
    t.diagnostic(bend+' kt · '+Math.round(f.time)+' seconds · frames '+s.strips.map(l=>l.size).join(', '));
    assert.ok(m.done,f.failure);
    assert.deepEqual([...beats],[1,2]);
    assert.equal(s.battle.kills,2);
    assert.ok(s.battle.launches>0);
    assert.ok(m.shots>=2);
    assert.ok(s.strips.every(l=>l.size>=113));
    if(flags.c04)assert.ok(s.clean);
    assert.ok(f.time>=300&&f.time<=540);
  }
});

test('Low Water · only 135 frames on both banks earn the early signal',()=>{
  for(const [west,east] of [[134,134],[134,135],[135,134],[135,135]]){
    const {m,s,f}=setup({c04:true,boat:'evidence'});
    s.phase='survey';s.side=1;
    for(let k=0;k<west;k++)s.strips[0].add(k);
    f.forward.set(0,0,1);
    for(let k=0;k<=150;k++){
      f.pos.set(-19800,k<east?180:400,-7450+100*k);
      tickStoryFlight(f,m,.1,quiet,quiet,ground);
    }
    if(east===134){
      assert.ok(m.ready&&!m.done);
      assert.match(m.text,west===135?/1 more for 90%/:/West bank below 90%/);
      m.action=true;
      tickStoryFlight(f,m,.1,quiet,quiet,ground);
    }
    assert.ok(m.done);
    assert.equal(s.flags.c11,west===135&&east===135);
    assert.match(s.reward,new RegExp('West '+west+'/150 .*East '+east+'/150'));
    assert.match(s.reward,s.flags.c11?/north gate early/:/wait for soundings/);
  }
});

test('Low Water · call the clear side before starting the return turn',()=>{
  for(const [x,sign] of [[-22000,1],[-19000,-1]]){
    const {m,s,f}=setup();
    f.pos.set(x,650,-11500);f.forward.set(0,0,-1);f.heading=0;
    s.phase='battle';
    const battle=startBattle(f,m,s);
    battle.remaining=0;
    for(const jet of battle.jets)jet.hidden=true;
    const ridge=px=>(px-x)*sign<0?1100:-10;
    low.tick(f,m,.1,quiet,quiet,ridge,s);
    assert.equal(s.turn.sign,sign);
    assert.ok((m.target.x-x)*sign>0&&m.target.y>=500);
    assert.match(m.text,sign>0?/right.*ridge/:/left.*ridge/);
  }
});

test('Low Water · brief wing dips do not retrigger the camera cue',()=>{
  const {m,s,f}=setup();
  f.pos.copy(m.path[0]);f.forward.set(0,0,-1);
  const cues=[];
  const hold=(bank,n)=>{
    f.bank=bank;
    for(let k=0;k<n;k++)low.tick(f,m,.1,name=>cues.push(name),quiet,ground,s);
  };
  hold(0,5);
  for(let k=0;k<10;k++){hold(.6,3);hold(0,5)}
  assert.deepEqual(cues,['select']);
  hold(.6,15);hold(0,5);
  assert.deepEqual(cues,['select','select']);
});

test('Low Water · repeat frames, banking and overspeed cannot beat the tide',()=>{
  const {f,m,s}=setup();
  f.pos.copy(m.path[0]);
  f.forward.set(0,0,-1);
  const tick=()=>low.tick(f,m,.1,quiet,quiet,ground,s);
  tick();
  for(let i=0;i<100;i++)tick();
  f.pos.z-=150;f.bank=.6;tick();
  f.bank=0;f.ias=455;tick();
  f.ias=320;f.pos.y=500;tick();
  assert.equal(s.strips[0].size,1);
  for(let i=0;i<5500;i++)tick();
  assert.match(f.failure,/rising tide/);
  assert.match(f.failure,/West bank needed 112 more frames/);
  assert.ok(!m.done);
});

test('Low Water · returning over a missing section repairs the survey',()=>{
  const {f,m,s}=setup({c04:true,boat:'evidence'});
  const pass=(frame,north)=>{
    f.forward.set(0,0,north?-1:1);
    // Both fixes cover the bends even when flying the centre longitude.
    f.pos.set(-21400,north&&frame<45?400:180,7450-100*frame);
    low.tick(f,m,.1,quiet,quiet,ground,s);
  };
  for(let k=0;k<=150;k++)pass(k,true);
  assert.equal(s.strips[0].size,105);
  assert.match(m.text,/Fill gap/);
  pass(149,false);
  assert.match(m.text,/Next gap · 5\.6 NM/);
  for(let k=148;k>=45;k--)pass(k,false);
  assert.equal(s.strips[0].size,105);
  assert.match(m.text,/Filling gap/);
  for(let k=44;k>=0;k--)pass(k,false);
  assert.equal(s.strips[0].size,150);
  assert.equal(s.phase,'battle');
  assert.equal(s.battle.remaining,2);
});

test('Low Water · accepting the minimum closes the west strip without firing on the patrol',()=>{
  const {f,m,s}=setup({c04:true,boat:'evidence'});
  const messages=[];
  f.forward.set(0,0,-1);
  for(let k=0;k<=151;k++){
    f.pos.set(-21400,k<113?180:400,7450-100*k);
    m.action=k===151;
    low.tick(f,m,.1,quiet,line=>messages.push(line),ground,s);
  }
  assert.equal(s.phase,'battle');
  assert.equal(m.shots,0);
  assert.match(messages.at(-1),/West accepted · No early signal/);
});
