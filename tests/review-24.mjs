import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {strikeControls} from '../dist/strike-optics.js';
import {briefingReward,settleSortie} from '../dist/commendations.js';
import fuse from '../dist/long-fuse.js';

const ground=()=>0,quiet=()=>{};

// Start level at the second gate. Keep the laser on the cross, but switch
// to pilot view for a counted number of whole frames inside the last 8 s.
function drop(hz,extraFrame){
  const path=fuse.spec.route.map(p=>position(...p)),dt=1/hz;
  const f=new Flight({...fuse.spec.start,pos:path[1].toArray(),hdg:0,speed:207},ground,quiet);
  const m=prepareOperation({id:24,path,index:1,target:path[1],storyFlight:{}});
  fuse.prepare(m,m.storyFlight);
  attach(f,m,{outer:'empty',inner:'empty'});
  const p=m.strike;
  const tick=()=>fuse.tick(f,m,dt,quiet,quiet,ground,m.storyFlight);
  tick();
  let blank=2*hz+extraFrame;
  while(m.bomb||!m.shots){
    assert.ok(f.time<70&&!f.failure,f.failure||m.text);
    p.pilotView=!!m.bomb&&p.impactIn<=8&&blank>0;
    if(p.pilotView)blank--;
    p.aim.copy(p.target);
    const u=strikeControls(f,m,{},dt);
    m.action=m.ready&&p.releaseIn<.94;
    for(let i=0;i<120/hz;i++)f.step(1/120,u,false);
    tick();
  }
  assert.equal(blank,0);
  assert.equal(p.hits,1);
  return {f,m};
}

for(const hz of [20,24,30,40,60,120]){
  test(`Long Fuse at ${hz} Hz accepts exactly six seconds but rejects one frame less`,()=>{
    const exact=drop(hz,0),short=drop(hz,1);
    assert.ok(!exact.f.failure,exact.f.failure);
    assert.equal(exact.m.strike.evidence,1);
    assert.match(short.f.failure,/video/i);
    assert.ok(Math.abs(short.m.strike.evidence*6-(6-1/hz))<1e-8);
  });
}

test('Cross mark explains the first-pass distance and coaches a lost recording',()=>{
  const {f,m}=drop(30,1),profile={};
  assert.match(briefingReward(m.id,profile),/Cross mark.*6 m.*first pass.*6 of the final 8 s/);
  assert.match(settleSortie(f,m,profile),/white cross.*impact/i);
  assert.deepEqual(profile,{});
});
