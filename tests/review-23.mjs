import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {attach} from '../dist/payload.js';
import {prepareOperation} from '../dist/operations.js';
import double from '../dist/double.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

// Fly the same opening twice. The only difference is how long we hold
// Blue in the sight before taking the shot.
function engageBlue(delay){
  const s={actors:[],clean:false},m=prepareOperation({id:23,difficulty:1,storyFlight:s});
  double.prepare(m,s);
  const quiet=()=>{},f=new Flight(double.spec.start,ground,quiet);
  attach(f,m,{});
  const sounds=[];
  let lock,warning,inbound,lossSounds,launchWarning;
  while(f.time<90&&!f.failure&&!s.finch.hidden){
    const input=passPilot(f,{lead:m.target,bend:410});
    const err=Math.atan2(m.target.x-f.pos.x,f.pos.z-m.target.z)-f.heading;
    const bearing=Math.atan2(Math.sin(err),Math.cos(err));
    if(Math.abs(bearing)>.3)input.roll=Math.sign(bearing);
    if(m.warning?.includes('BANK')&&m.rockets.length)input.roll=1;
    if(m.ready&&s.label==='Blue')lock??=f.time;
    m.action=m.ready&&(s.label==='Red'||s.label==='Blue'&&f.time-lock>=delay);
    m.warning='';m.ready=false;m.aim=0;m.button='';
    f.step(1/60,input,true);
    const frame=sounds.length;
    double.tick(f,m,1/60,name=>sounds.push({name,time:f.time}),quiet,ground,s);
    if(m.warning==='BLUE TRACKING FINCH')warning??=f.time;
    if(s.flights.some(a=>a.victim===s.finch)&&!inbound){
      inbound=f.time;
      launchWarning=m.warning;
    }
    if(s.finch.hidden)lossSounds=sounds.slice(frame).map(a=>a.name);
  }
  assert.ok(!f.failure,f.failure);
  assert.equal(s.role,'attack');
  assert.ok(lock,'Blue never entered lock range');
  return {s,lock,warning,inbound,launchWarning,lossSounds,beacons:sounds.filter(a=>a.name==='rescueBeacon')};
}

test('Blue warns once before first lock, while a shot can still save Finch',()=>{
  const {s,lock,warning,inbound,beacons}=engageBlue(2.5);
  assert.ok(s.jets[1].hidden&&!s.finch.hidden);
  assert.equal(inbound,undefined);
  assert.ok(warning<lock,'Blue must be called before the pilot can fire');
  assert.deepEqual(beacons.map(a=>a.time),[warning]);
});

test('A late shot leaves Blue’s missile live and Finch’s ejection sounds distinct from a kill',()=>{
  const {s,warning,lock,inbound,launchWarning,lossSounds,beacons}=engageBlue(3.4);
  assert.ok(inbound>lock&&s.finch.hidden);
  assert.ok(warning<lock);
  // The shared missile receiver owns the launch alarm.
  assert.deepEqual(beacons.map(a=>a.time),[warning]);
  assert.equal(launchWarning,'FINCH UNDER FIRE');
  assert.ok(lossSounds.includes('impact'));
  assert.ok(!lossSounds.includes('splashDrone'));
  assert.equal(s.clean,false);
});
