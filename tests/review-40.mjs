import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,KTS,position} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import mission from '../dist/ch15.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

function approach(z,alt,pitch=0){
  const quiet=()=>{},dt=1/60;
  const f=new Flight({pos:[2000,alt,z],speed:160/KTS,gear:1,throttle:.25,pitch},ground,quiet);
  const s={actors:[],battle:{escortHits:0}},m={path:mission.spec.route.map(p=>position(...p))};
  mission.prepare(m,s);
  s.sites[0].dead=true;
  s.mercy.hidden=true;
  s.phase='final';
  const tick=()=>mission.tick(f,m,dt,quiet,quiet,ground,s);
  tick();
  return {f,m,s,tick,dt};
}

for(const z of [900,850]){
  test('Runway 36 · high crossing at z='+z+' calls a climb and allows another approach',()=>{
    const {f,m,s,tick}=approach(z,120);
    assert.equal(s.phase,'base');
    assert.equal(m.target,m.path[2]);
    assert.match(m.text,/Go around/);
    assert.match(m.text,/Climb/);
    f.pos.copy(m.path[2]);
    f.sync();
    tick();
    f.pos.copy(m.path[3]);
    f.sync();
    tick();
    assert.equal(s.phase,'final');
    assert.equal(m.target,s.glide);
    assert.ok(m.target.z<f.pos.z);
    assert.doesNotMatch(m.text,/Go around/);
  });
}

test('Runway 36 · a low flare past the threshold stays on final through settling and braking',()=>{
  const {f,m,s,tick,dt}=approach(850,36.92+8,-1.5);
  assert.equal(s.phase,'final');
  assert.ok(m.target.z<f.pos.z,'The flare cue must stay ahead of the jet');
  let settled=false;
  for(let i=0;i<20/dt&&!m.done&&!f.failure&&!f.crashed;i++){
    const braking=f.settling||f.grounded;
    f.step(dt,{pitch:braking?0:(-.027-f.elevation)*7,roll:0,brake:braking,throttle:braking?-1:0},true);
    tick();
    settled||=f.settling;
    assert.equal(s.phase,'final');
    assert.doesNotMatch(m.text,/Go around/);
  }
  assert.ok(settled);
  assert.ok(m.done,f.failure||'No full stop');
  assert.equal(f.landingRunway,36);
  assert.equal(s.clean,true);
});
