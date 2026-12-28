import test from 'node:test';
import assert from 'node:assert/strict';
import escort from '../dist/after-hours.js';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,NM,position} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {passPilot} from './pass-pilot.js';

// Fly a station behind Two, pointing at the current contact. Use the
// previous frame's cue to press Tag, just as a pilot would.
function fly(tags=[],leave=()=>false){
  const s={actors:[],clean:false},m={storyFlight:s,done:false};
  const f={pos:position(...escort.spec.start.pos),forward:position(),time:0};
  escort.prepare(m,s);
  const radio=new Set();
  for(let i=1;i<=1100&&!m.done&&!f.failure;i++){
    f.time=i/10;
    const {hdg,pos}=s.two;
    const trailing=leave(f.time)?3200:Math.max(850,1950-60*f.time);
    f.pos.copy(pos).add(position(-Math.sin(hdg)*trailing,0,Math.cos(hdg)*trailing));
    f.forward.subVectors(m.target,f.pos).normalize();
    m.action=m.ready&&tags.includes(s.label);
    m.button='';m.ready=false;m.aim=0;
    escort.tick(f,m,.1,()=>{},()=>{},()=>0,s);
    if(m.transmission)radio.add(m.transmission);
  }
  return {m,s,f,radio};
}

test('After Hours · both interceptors tagged and both crews home clean',()=>{
  const {m,s,f,radio}=fly(['Hook','Talon']);
  assert.ok(m.done,f.failure);
  assert.equal(s.clean,true);
  assert.equal(s.hits,0);
  assert.equal(s.two.label,'Two');
  assert.deepEqual(s.two.pos.toArray(),escort.spec.route.at(-1));
  assert.ok(s.raids.every(r=>r.jet.hidden));
  assert.ok([...radio].some(line=>line.includes('Second one')));
  assert.ok([...radio].some(line=>line.includes('Ridge on the right')));
  assert.match(m.transmission,/We’re home/);
});

test('After Hours · close cover saves one missed tag, never two',()=>{
  const {m,s}=fly(['Talon']);
  assert.ok(m.done);
  assert.equal(s.clean,false);
  assert.equal(s.hits,1);
  assert.match(s.reward,/One simulated hit/);
  assert.match(fly().f.failure,/Both attacks/);
  assert.match(fly(['Hook'],t=>t>70).f.failure,/without cover/);
});

test('After Hours · visual contact, turn and exit each require escort',()=>{
  assert.match(fly([],()=>true).f.failure,/visual contact/);
  assert.match(fly([],t=>t>30).f.failure,/in the turn/);
  assert.match(fly(['Hook','Talon'],t=>t>100).f.failure,/exit alone/);
});

test('After Hours · both bombers and a half-mile trailing escort clear the ridge to the exit',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

  const quiet=()=>{},m=sortie(17,{difficulty:1}),s=m.storyFlight;
  const f=new Flight(escort.spec.start,ground,quiet);
  attach(f,m,{});
  function check(pos,label){
    const clearance=pos.y-Math.max(0,ground(pos.x,pos.z));
    assert.ok(clearance>300,label+' at '+f.time+' s cleared terrain by '+clearance+' m');
  }
  const station=position();
  for(let i=0;i<111*60&&!m.done&&!f.failure;i++){
    // Follow Two using assisted controls, easing back to 320 kt on station.
    const range=f.pos.distanceTo(s.two.pos);
    const input=passPilot(f,{lead:s.two.pos,bend:320+(range-.5*NM)*.14});
    m.action=m.ready;
    f.step(1/60,input,true);
    tick(f,m,1/60,quiet,quiet,ground);
    const {pos,hdg}=s.two;
    station.set(-Math.sin(hdg),0,Math.cos(hdg)).multiplyScalar(.5*NM).add(pos);
    check(station,'Trailing station');
    check(f.pos,'Escort');
    for(const a of s.actors)if(!a.hidden)check(a.pos,a.label);
    assert.notEqual(m.warning,'PULL UP');
  }
  assert.ok(m.done,f.failure);
  assert.ok(s.clean);
  assert.ok(Math.abs(f.pos.distanceTo(s.two.pos)/NM-.5)<.05);
});
