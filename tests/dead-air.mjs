import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {missions,sortie,tick} from '../dist/missions.js';

before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}
  finally{globalThis.fetch=fetch}
});

const quiet=()=>{};
function start(difficulty){
  const m=sortie(22,{difficulty}),f=new Flight(missions[22].start,ground,quiet);
  attach(f,m,{});
  assert.equal(m.loadout.missiles,6);
  tick(f,m,0,quiet,quiet,ground);
  return {f,m,s:m.storyFlight};
}
function frame(f,m,fire,play=quiet,toast=quiet){
  m.action=fire&&m.ready;
  const bearing=Math.atan2(m.target.x-f.pos.x,f.pos.z-m.target.z);
  const input={roll:fire?Math.max(-.56,Math.min(.56,(bearing-f.heading)*3)):0};
  f.step(1/120,input);
  f.step(1/120,input);
  tick(f,m,1/60,play,toast,ground);
}

for(const tier of [0,1,2,3])test('Dead Air requires two hits and survival of the return fire at tier '+tier,()=>{
  const {f,m,s}=start(tier);
  const [coast,runway]=s.sites;
  assert.ok(coast.active&&!runway.active&&runway.actor.hidden);
  assert.equal(coast.actor.label,'','Only the selected sight names Coast');
  const cues=[],messages=[];
  const play=cue=>cues.push(cue),toast=text=>messages.push(text);
  let incoming=false,intercept=false,activated=false,pending=false;
  while(!m.done&&!f.failure&&!f.crashed&&f.time<50){
    frame(f,m,true,play,toast);
    if(runway.active)activated=true;
    if(m.incoming)incoming=true;
    if(coast.dead&&runway.dead&&m.incoming)pending=true;
    if(m.rockets.some(r=>r.track.hostile))intercept=true;
    if(!coast.dead||!runway.dead||m.incoming)assert.ok(!m.done);
  }
  assert.ok(m.done,f.failure||m.text);
  assert.ok(coast.dead&&runway.dead&&activated&&!runway.active);
  assert.ok(incoming&&intercept);
  if(tier===0){
    assert.ok(pending,'Last missile remains dangerous after the launcher is gone');
    assert.ok(messages.includes('Intercepted · Back to Coast'));
    assert.equal(cues.filter(c=>c==='splashDrone').length,2);
    assert.equal(cues.filter(c=>c==='airBurst').length,2);
    assert.match(s.reward,/Dodges 0 · Intercepts 2 · Missiles left 2/);
    assert.equal(s.quickLock,false);
  }
  assert.ok(m.shots>=3&&m.loadout.missiles===6-m.shots);
  assert.ok(s.clean);
  assert.match(s.reward,/Cargo/);
  assert.match(m.transmission,/clear/);
});

test('Dead Air rewards a broken scan, not leaving range, and spends the quick lock on one truck',()=>{
  const {f,m,s}=start(0),messages=[];
  const step=()=>tick(f,m,.125,quiet,text=>messages.push(text),ground);
  f.pos.z=11000;
  step();
  assert.ok(m.batteryState.scan);
  f.pos.z=12700;
  step();
  assert.equal(s.quickLock,false);
  f.pos.z=11000;
  step();
  f.heading+=.4;
  step();
  assert.equal(s.breaks,1);
  assert.match(messages.at(-1),/0\.25 s/);
  assert.match(s.status,/Quick lock/);
  f.heading=0;f.pos.z=9700;
  step();
  assert.equal(m.aim,.5);
  step();
  assert.ok(m.ready);
  m.action=true;
  step();
  assert.equal(m.shots,1);
  assert.equal(s.quickLock,false);
  assert.equal(m.rockets[0].track,s.sites[0]);
});

test('Dead Air grants a quick lock after a dodge and withholds it after a hit',()=>{
  for(const dodge of [false,true]){
    const {f,m,s}=start(0);
    while(!m.incoming&&f.time<20)frame(f,m,false);
    assert.ok(m.incoming);
    while(m.incoming&&f.time<30){
      const input=dodge?{roll:.7,pitch:.65}:{};
      f.step(1/120,input);
      f.step(1/120,input);
      tick(f,m,1/60,quiet,quiet,ground);
    }
    assert.equal(f.damage===0,dodge);
    assert.equal(s.quickLock,dodge);
    assert.equal(s.evades,Number(dodge));
    assert.equal(m.shots,0);
  }
});

test('Dead Air punishes a straight pass without firing',()=>{
  const {f,m,s}=start(3);
  while(!f.failure&&!f.crashed&&!f.damage&&f.time<40)frame(f,m,false);
  assert.ok(f.damage>0);
  assert.match(f.failure,/Missile hit/);
  assert.ok(!m.done&&s.sites.every(site=>!site.dead));
  assert.equal(m.shots,0);
});

test('Cargo reaches the coast if the pilot stays outside radar range',()=>{
  const {f,m,s}=start(1);
  f.time=140;
  tick(f,m,1/60,quiet,quiet,ground);
  assert.match(f.failure,/Cargo reached/);
  assert.equal(s.cargo.pos.z,s.sites[0].actor.pos.z);
  assert.ok(!m.done);
});
