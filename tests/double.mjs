import test from 'node:test';
import assert from 'node:assert/strict';
import double from '../dist/double.js';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {attach} from '../dist/payload.js';
import {prepareOperation} from '../dist/operations.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}


// Fly the displayed cue with the ordinary assisted controls. Inputs use
// the previous frame's lock and missile warning, including on the merge.
function fly(skip='',evade=true,seconds=360,cut=false,defend=false,hz=60){
  const quiet=()=>{},s={actors:[],clean:false},m=prepareOperation({id:23,difficulty:1,storyFlight:s});
  double.prepare(m,s);
  const f=new Flight(double.spec.start,ground,quiet);
  attach(f,m,{});
  assert.equal(m.loadout.missiles,6);
  const events=[],shots=new Set();
  const attacks=new Map();
  for(let i=0;i<seconds*hz&&!m.done&&!f.failure;i++){
    const lead=cut&&s.join&&!s.jets[3].hidden?s.jets[3].pos:m.target;
    const input=passPilot(f,{lead,bend:s.label==='Finch wing'&&!cut?375:410});
    const err=Math.atan2(lead.x-f.pos.x,f.pos.z-lead.z)-f.heading;
    const bearing=Math.atan2(Math.sin(err),Math.cos(err));
    if(Math.abs(bearing)>.3)input.roll=Math.sign(bearing);
    if(evade&&m.warning?.includes('BANK')&&(m.rockets.length||s.label===skip||s.label==='Grey'))input.roll=1;
    m.action=m.ready&&s.label!==skip;
    if(defend&&s.label==='Grey'&&m.text==='Switch target  ·  Intercept'){
      m.switchTarget=true;
      m.action=true; // A simultaneous press must not fire on the new track.
    }
    if(s.label==='Inbound')input.roll=0;
    m.warning='';m.ready=false;m.aim=0;m.button='';
    const switching=m.switchTarget,before=m.shots;
    f.step(1/hz,input,true);
    double.tick(f,m,1/hz,quiet,text=>events.push(text),ground,s);
    if(switching)assert.equal(m.shots,before);
    for(const a of s.flights)if(!attacks.has(a.source))attacks.set(a.source,{time:f.time,target:a.victim===f?'player':a.victim.label});
    if(m.rockets.length)shots.add(m.rockets[0].serial);
    for(const jet of [f,...s.actors]){
      if(jet.hidden)continue;
      assert.ok(jet.pos.y-ground(jet.pos.x,jet.pos.z)>150);
    }
  }
  return {m,s,f,events,shots,attacks};
}

test('Double or Nothing · splitting Red sends Finch after Gold and leaves Grey to the player',()=>{
  const {m,s,f,events,shots,attacks}=fly();
  assert.ok(m.done,f.failure);
  assert.ok(f.time>180&&f.time<220);
  assert.equal(attacks.get('Gold').target,'player');
  assert.ok(attacks.get('Grey').time>attacks.get('Gold').time+10);
  assert.equal(s.role,'attack');
  assert.equal(s.clean,true);
  assert.equal(s.kills,3);
  assert.equal(s.intercepts,0);
  assert.equal(shots.size,3);
  assert.equal(m.loadout.missiles,3);
  assert.ok(events.includes('Finch downed Gold'));
  assert.ok(events.includes('Missile defeated'));
  assert.ok(s.jets.every(j=>j.hidden));
  assert.equal(s.flights.length,0);
});

test('Double or Nothing · switch to Grey’s return shot to save a hit at the cost of a spare',()=>{
  for(const hz of [30,60,120]){
    const {m,s,f,events}=fly('',true,360,false,true,hz);
    assert.ok(m.done,f.failure);
    assert.ok(s.clean);
    assert.equal(s.intercepts,1);
    assert.equal(s.hits,0);
    assert.equal(s.kills,3);
    assert.equal(m.shots,4);
    assert.equal(m.loadout.missiles,2);
    assert.ok(events.includes('Intercept  ·  2 shots left'));
    assert.match(s.reward,/Intercepts 1 · Hits taken 0 · Shots left 2/);
    assert.equal(s.flights.length,0);
    assert.ok(s.actors.every(a=>!a.hostile||a.hidden));
  }
});

test('Double or Nothing · cutting to Grey exposes Finch to Gold',()=>{
  const {attacks,s,m,f}=fly('',true,360,true);
  assert.ok(m.done,f.failure);
  assert.equal(attacks.get('Gold').target,'Finch');
  assert.equal(s.lostTo,'Gold');
  assert.ok(!s.clean);
  assert.match(s.reward,/Gold hit Finch.*beacon/);
});

test('Double or Nothing · a missed first pass makes Finch spend her only missile covering Red',()=>{
  const {m,s,f,events}=fly('Red');
  assert.ok(m.done,f.failure);
  assert.equal(s.role,'cover');
  assert.equal(s.finch.rounds,0);
  assert.ok(events.includes('Finch downed Red'));
  assert.equal(s.kills,3);
});

test('Double or Nothing · ignoring Blue costs Finch and leaves the fight live',()=>{
  const {m,s,f}=fly('Blue',true,95);
  assert.ok(!f.failure&&!m.done);
  assert.ok(s.finch.hidden&&!s.clean);
  assert.equal(s.kills,1);
  assert.equal(m.ratio,.25);
  assert.match(m.transmission,/getting out/);
});

test('Double or Nothing · two unopposed returns end the sortie even after the launchers go down',()=>{
  const {m,s,f}=fly('Red',false);
  assert.ok(!m.done);
  assert.match(f.failure,/second missile/);
  assert.equal(s.hits,2);
  assert.ok(s.actors.filter(a=>a.kind==='missile'&&a.hostile).length>=2);
});
