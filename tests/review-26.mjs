import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,FT} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import mission from '../dist/ch01.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

// Reproduce a pilot following the false descent on the second ridge.
function crossing(recoverAt=Infinity){
  const quiet=()=>{},s={actors:[],flags:{}},dt=1/60;
  const m=prepareOperation({id:26,difficulty:1,storyFlight:s});
  const f=new Flight(mission.spec.start,ground,quiet);
  attach(f,m,{});
  mission.prepare(m,s);
  let highSeconds=0;
  while(f.time<450&&!m.done&&!f.failure&&!f.crashed){
    const bend=s.phase==='join'?410:s.phase==='fight'?350:Number(m.text.match(/(\d+) kt/)?.[1])||370;
    // During the descent match Mercy's speed to stay in rejoin range.
    const input=passPilot(f,{lead:m.target,bend:f.time>=265&&f.time<recoverAt?250:bend});
    if(f.time>=265&&f.time<recoverAt)
      input.pitch=passPilot(f,{lead:m.target.clone().setY(3400)}).pitch;
    Object.assign(m,{action:m.ready,button:'',ready:false,aim:0,warning:''});
    f.step(dt,input,true);
    mission.tick(f,m,dt,quiet,quiet,ground,s);
    highSeconds=f.pos.y*FT>=12000?highSeconds+dt:0;
  }
  return {f,m,s,highSeconds};
}

test('Open Frequency · reaching the exit without visual contact cannot clear Mercy',()=>{
  const {f,m,s}=crossing();
  assert.equal(s.phase,'lead');
  assert.ok(!m.done);
  assert.match(f.failure,/handoff/i);
});

test('Open Frequency · a late climb can still secure the handoff after the exit',()=>{
  const {f,m,s,highSeconds}=crossing(355);
  assert.ok(m.done,f.failure||'No handoff at '+f.time);
  assert.ok(f.time>355);
  assert.ok(highSeconds>=4-1/60);
  assert.ok(s.clean);
});
