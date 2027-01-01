import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp,position,NM} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import chapter from '../dist/ch13.js';
import {prepareStoryFlight,tickStoryFlight} from '../dist/story-flights.js';

const fetchOriginal=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try {await createTerrain(new Scene()).ready} finally {globalThis.fetch=fetchOriginal}

function fly(kite=false,skip=''){
  const noop=()=>{},m={id:38,difficulty:1,shots:0,rockets:[],path:chapter.spec.route.map(p=>position(...p))};
  const s=m.storyFlight={actors:[],flags:{c08:kite}};
  const f=new Flight(chapter.spec.start,ground,noop);
  attach(f,m);chapter.prepare(m,s);
  let controls={};
  const beats=new Set(),alerts=[],cues=[];
  for(let frame=0;frame<60*650&&!m.done&&!f.failure;frame++){
    if(frame%6===0){
      const p=m.target,d=f.pos.distanceTo(p);
      const err=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
      const angle=Math.atan2(Math.sin(err),Math.cos(err));
      const target=s.phase==='cover'?650:Math.max(420,p.y);
      const slope=clamp((target-f.alt)/Math.max(1700,d),-.13,.13);
      controls={roll:clamp(angle*3,-1,1),pitch:clamp((slope-f.elevation)*4+.025*f.bank*f.bank,-1,1),
        throttle:f.ias<365?1:f.ias>375?-1:0};
      if(m.incoming&&m.rockets.length){controls.roll=-1;controls.pitch=.24}
      m.action=m.ready&&!skip.includes(s.phase);
    }
    for(let n=0;n<2;n++)f.step(1/120,controls,true);
    m.ready=false;m.warning='';m.button='';m.aim=0;
    const sounds=[];
    chapter.tick(f,m,1/60,sound=>sounds.push(sound),message=>{
      if(message.startsWith('Picket'))alerts.push(message);
    },ground,s);
    if(sounds.includes('alert'))assert.ok(!sounds.includes('splashDrone'));
    if(sounds.includes('airBurst'))cues.push(s.phase);
    m.action=false;
    if(s.beat)beats.add(s.beat);
    assert.ok(Number.isFinite(m.ratio));
    for(const a of [s.vey,s.skimmer]){
      if(a&&!a.hidden)assert.ok(a.pos.y>ground(a.pos.x,a.pos.z));
    }
  }
  return {f,m,s,beats,alerts,cues};
}

test('Lease Line can be flown solo from spawn through both raids and Vey touchdown',()=>{
  const {m,s,f,beats,alerts,cues}=fly();
  assert.ok(m.done,f.failure||s.phase);
  assert.deepEqual([...beats],[1,2]);
  assert.equal(s.intercepts,2);
  assert.equal(alerts.length,2);
  for(const message of alerts)assert.match(message,/Low missile from \d{3}° toward deck/);
  assert.deepEqual(cues,['join','cover']);
  assert.equal(s.battle.kills,2);
  assert.equal(s.battle.wing,null);
  assert.equal(m.loadout.missiles,1);
  assert.equal(f.damage,0);
  assert.ok(s.vey.pos.distanceTo(s.deck.pos)<.01);
  assert.ok(f.time>300&&f.time<600);
});

test('the successful diversion gives Kite a real kill and saves a missile',()=>{
  const {m,s,f}=fly(true);
  assert.ok(m.done,f.failure||s.phase);
  assert.equal(s.battle.wingKills,1);
  assert.equal(m.loadout.missiles,2);
  assert.equal(s.clean,true);
});

test('a deck strike costs the clean result, a second closes the deck',()=>{
  const {m,s,f}=fly(true,'final');
  assert.ok(m.done,f.failure||s.phase);
  assert.equal(s.damage,1);
  assert.equal(s.clean,false);
  const lost=fly(false,'skimmer final');
  assert.ok(!lost.m.done);
  assert.match(lost.f.failure,/two hits/);
});

test('leaving the first fighter alone cannot advance the mission',()=>{
  const {m,f,s}=fly(false,'west');
  assert.ok(!m.done&&f.failure);
  assert.equal(s.phase,'west');
  assert.ok(s.battle.launches>0);
});

const quiet=()=>{};
function setup(id=38,flags={}){
  const m={id,difficulty:1,shots:0,rockets:[]};
  const f=new Flight(chapter.spec.start,ground,quiet);
  attach(f,m);
  prepareStoryFlight(m,{storyFlags:flags});
  return {m,f,s:m.storyFlight};
}

test('north-side join closes the far intercept without rotating the raid or requiring extra fuel',()=>{
  function join(x,z,heading){
    const {f,m,s}=setup();
    Object.assign(s,{phase:'join',beat:1,reserve:.1});
    const [hx,hy,hz]=chapter.spec.route[2];
    f.pos.set(hx+840+x,hy,hz+z);
    f.heading=heading;
    tickStoryFlight(f,m,1/60,quiet,quiet,ground);
    assert.equal(s.phase,'east',f.failure);
    assert.match(s.status,/Raid 2:15/);
    const far=s.battle.jets[1].pos;
    return {far,range:far.distanceTo(f.pos)};
  }
  const direct=join(-3600,0,Math.PI/2);
  const reverse=join(-3600,0,-Math.PI/2);
  const north=join(-900,-3450,Math.PI/2);
  assert.ok(direct.far.distanceTo(reverse.far)<.01);
  assert.ok(direct.range-north.range>3000);
});

test('touchdown reports both assets and carries earned support through either Chapter 14 outcome',()=>{
  for(const damage of [0,1])for(const escortHits of [0,1]){
    const {f,m,s}=setup();
    Object.assign(s,{phase:'cover',beat:2,voiced:2,damage,battle:{escortHits},
      startFinal:s.vey.pos.clone(),transit:120,approach:120});
    f.pos.copy(s.deck.pos).y+=600;
    tickStoryFlight(f,m,1/60,quiet,quiet,ground);
    assert.ok(m.done);
    assert.match(s.reward,damage?/Deck hit/:/Deck intact/);
    assert.match(s.reward,escortHits?/Vey hit/:/Vey safe/);
    assert.match(s.reward,damage||escortHits?/ferry through untouched/:/Deck guard earned.*Kite/);
    assert.equal(s.flags.c13,!damage&&!escortHits);
    for(const c14 of [true,false]){
      const next=setup(40,{...s.flags,c14});
      next.s.sites[0].dead=true;
      next.s.phase='join';
      next.f.pos.copy(next.s.mercy.pos).z-=1700;
      tickStoryFlight(next.f,next.m,1/60,quiet,quiet,ground);
      assert.equal(!!next.s.battle.wing,s.flags.c13||c14);
    }
  }
});

test('relay fuel buys a northern join while a slow approach gets a direct route in time',()=>{
  const {m,f,s}=setup(38,{c12:true});
  assert.equal(s.reserve,setup().s.reserve+30);
  Object.assign(s,{phase:'join',beat:1,voiced:1});
  const [x,y,z]=chapter.spec.route[2];
  f.pos.set(x+840-10*NM,y,z);
  f.speed=200;
  const step=()=>tickStoryFlight(f,m,1/60,quiet,quiet,ground);
  step();
  assert.match(s.status,/4:15.*Relay \+30 s/);
  assert.match(m.text,/North/);
  s.reserve=85;
  step();
  assert.match(m.text,/Fly direct/);
  assert.match(m.warning,/VEY FUEL/);
  f.speed=400;
  step();
  assert.match(m.text,/North/);
  assert.equal(m.warning,'');
});

test('deck cover predicts an exit, allows recovery and judges the actual touchdown',()=>{
  for(const outside of [false,true]){
    const {m,f,s}=setup();
    Object.assign(s,{phase:'cover',beat:2,voiced:2,battle:{escortHits:0},
      startFinal:s.vey.pos.clone(),transit:120,approach:100});
    const step=()=>tickStoryFlight(f,m,1/60,quiet,quiet,ground);
    f.pos.copy(s.deck.pos).x+=2.6*NM;
    f.forward.set(1,0,0);f.speed=200;
    step();
    assert.match(m.warning,/LEAVING COVER/);
    f.forward.set(-1,0,0);
    step();
    assert.equal(m.warning,'');
    f.pos.copy(s.deck.pos).x+=3*NM+150;
    s.approach=114;
    step();
    assert.match(m.warning,/RETURN TO DECK/);
    assert.ok(!f.failure);
    if(!outside)f.pos.x-=500;
    f.forward.set(1,0,0);
    s.approach=119;
    step();
    if(!outside)assert.equal(m.warning,'');
    s.approach=120;
    step();
    if(outside)assert.match(f.failure,/150 m outside cover.*3 NM/);
    else assert.ok(m.done&&s.flags.c13);
  }
});

test('a dry final pass only forces a loss if the deck was already hit',()=>{
  for(const damage of [0,1]){
    const {m,f,s}=setup();
    Object.assign(s,{phase:'final',beat:2,voiced:2,damage,startFinal:s.vey.pos.clone(),
      transit:120,approach:100,speed:165,distance:20000,skimmer:{pos:m.path[3].clone()}});
    m.loadout.missiles=0;
    tickStoryFlight(f,m,1/60,quiet,quiet,ground);
    if(damage)assert.match(f.failure,/Keep one shot/);
    else{
      assert.ok(!f.failure);
      assert.equal(m.target,s.deck.pos);
      assert.match(m.text,/Cover deck within 3 NM/);
    }
  }
});
