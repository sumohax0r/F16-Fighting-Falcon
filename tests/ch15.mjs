import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import mission from '../dist/ch15.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
function fly(flags={},fire=true,evade=false){
  const quiet=()=>{},s={actors:[],flags},m=prepareOperation({id:40,difficulty:1,storyFlight:s});
  const f=new Flight(mission.spec.start,ground,quiet);
  attach(f,m,{});
  m.path=mission.spec.route.map(p=>position(...p));mission.prepare(m,s);
  const dt=1/60,beats=new Set(),notices=[];
  const report=text=>notices.push({text,time:f.time,warning:m.warning,incoming:!!m.incoming,phase:s.phase});
  for(let i=0;i<650/dt&&!m.done&&!f.failure&&!f.crashed;i++){
    const lead=m.target.clone();
    if(s.phase==='relay'&&lead.distanceTo(f.pos)>7500)lead.y=2200;
    if(s.phase==='join')lead.z+=3100;
    const final=s.phase==='final',bend=final?160:s.phase==='base'?290:s.phase==='fight'?340:420;
    const input=passPilot(f,{lead,bend});
    if(s.phase==='base'||s.phase==='join'){
      const error=Math.atan2(lead.x-f.pos.x,f.pos.z-lead.z)-f.heading;
      input.roll=Math.max(-1,Math.min(1,Math.atan2(Math.sin(error),Math.cos(error))*2));
    }
    if(final){
      if(!f.gearTarget&&f.ias<230)f.toggleGear();
      if(f.pos.z<2300)input.roll=-f.bank*.5;
      const glide=36.92+.0524*(f.pos.z-1320);
      const angle=f.agl<9?-.027:Math.max(-.15,Math.min(.08,(glide-f.alt)*.002-.0524));
      input.pitch=(angle-f.elevation)*7;
      if(f.grounded||f.settling){input.brake=true;input.throttle=-1;}
    }
    if(evade&&m.incoming&&m.rockets.length){
      input.roll=s.phase==='fight'?.45:1;
      input.pitch=s.phase==='fight'?.3:.45;
    }
    if(!fire){input.roll=0;input.pitch=0;}
    m.action=m.ready&&fire;
    m.button='';m.ready=false;m.aim=0;m.warning='';
    f.step(dt,input,true);
    mission.tick(f,m,dt,quiet,report,ground,s);
    if(i===0){
      assert.match(s.status,/ft AGL/);
      assert.doesNotMatch(s.status,/↓/);
      assert.doesNotMatch(m.text,/NM/);
    }
    if(s.beat)beats.add(s.beat);
  }
  return {f,m,s,beats,notices};
}

test('Read It Back · fly from the coast to a full stop with and without Kite',()=>{
  for(const assisted of [true,false])for(const evade of [true,false]){
    const {f,m,s,beats,notices}=fly({c13:assisted,c14:assisted},true,evade);
    assert.ok(m.done,f.failure||'Incomplete at '+f.time);
    assert.deepEqual([...beats],[1,2]);
    assert.ok(s.sites[0].dead);
    assert.ok(s.battle.launches>0);
    assert.equal(s.battle.kills,assisted?2:3);
    assert.equal(s.battle.wingKills,assisted?1:0);
    assert.equal(s.clean,assisted&&evade);
    if(!s.clean){
      assert.match(s.reward,/% damage/);
      assert.match(s.reward,s.battle.escortHits?/Mercy took/:/Mercy came through untouched/);
    }
    const alerts=notices.filter(n=>n.text.startsWith('Mercy descending'));
    assert.equal(alerts.length,1);
    assert.ok(alerts[0].time>37&&alerts[0].time<38);
    const updates=notices.filter(n=>/^(Relay silent|Mercy clear)/.test(n.text));
    assert.deepEqual(updates.map(n=>n.phase),['join','base']);
    assert.ok(updates.every(n=>!n.warning&&!n.incoming));
    assert.match(updates[0].text,/climbing/);
    assert.match(updates[1].text,s.battle.escortHits?/damaged/:/safe/);
    assert.ok(f.grounded&&f.speed<2);
    assert.equal(f.landingRunway,36);
    assert.ok(f.time>300&&f.time<600);
  }
});

test('Read It Back · ignoring the false order costs Mercy the crossing',()=>{
  const {f,m,s}=fly({},false);
  assert.ok(!m.done&&!s.sites[0].dead);
  assert.match(f.failure,/Mercy followed/);
});

test('Read It Back · early relay loss keeps Mercy on course and reports after the warning',()=>{
  const s={actors:[],flags:{}},m={path:mission.spec.route.map(p=>position(...p))};
  const f=new Flight(mission.spec.start,ground,()=>{}),messages=[];
  mission.prepare(m,s);
  s.phase='join';s.sites[0].dead=true;s.relayReport=true;
  s.mercy.pos.z=6599;
  const tick=()=>mission.tick(f,m,1/60,()=>{},text=>messages.push(text),ground,s);
  m.warning='MISSILE';
  tick();
  assert.deepEqual(messages,[]);
  m.warning='';
  tick();tick();
  assert.deepEqual(messages,['Relay silent · Mercy on course']);
  assert.ok(s.mercy.pos.y>3599);
  assert.match(s.status,/Patrol 4:02/);
  s.mercy.pos.z=31998;
  tick();
  assert.match(s.status,/Patrol 0:01/);
  tick();
  assert.match(f.failure,/patrol.*within 2 NM/);
});

test('Read It Back · the deck and the ferry can each send Kite but only the ferry delays the patrol',()=>{
  for(const c13 of [false,true])for(const c14 of [false,true]){
    const s={actors:[],flags:Object.freeze({c13,c14})};
    const m=prepareOperation({id:40,difficulty:1,storyFlight:s});
    const f=new Flight(mission.spec.start,ground,()=>{}),messages=[];
    attach(f,m,{});
    m.path=mission.spec.route.map(p=>position(...p));
    mission.prepare(m,s);
    s.phase='join';s.sites[0].dead=true;
    f.pos.copy(s.mercy.pos);
    mission.tick(f,m,1/60,()=>{},text=>messages.push(text),ground,s);
    assert.equal(s.phase,'fight');
    assert.equal(!!s.battle.wing,c13||c14);
    assert.equal(s.battle.next,c14?13.5:6);
    assert.match(messages[0],c14?/7\.5 s.*Kite/:c13?/Deck.*Kite/:/Solo/);
  }
});

test('Read It Back · a low approach with gear up gets a warning before flare instructions',()=>{
  const s={phase:'final',sites:[{dead:true}],placed:true,mercy:{hidden:true},glide:position()};
  const f={pos:position(2000,47,1520),agl:12,heading:0,climb:-4,gearTarget:0};
  const m={};
  const tick=()=>mission.tick(f,m,1/60,()=>{},()=>{},ground,s);
  tick();
  assert.match(m.text,/Gear up.*Go around/);
  f.gearTarget=f.gear=1;
  tick();
  assert.match(m.text,/Flare/);
});

test('Read It Back · the hearing follows the boat decision even after a damaged landing',()=>{
  for(const [boat,proof] of [['people',/launch crew/],['evidence',/survey chart/],['lost',/lost charts/]]){
    const s={phase:'final',sites:[{dead:true}],placed:true,mercy:{hidden:true},glide:position(),
      flags:Object.freeze({boat}),battle:{escortHits:0}};
    const f={pos:position(2000,37,350),grounded:true,landingRunway:36,heading:0,speed:0,gearFailure:'tire'};
    const m={};
    mission.tick(f,m,1/60,()=>{},()=>{},ground,s);
    assert.ok(m.done);
    assert.equal(s.clean,false);
    assert.match(s.reward,/gear repairs/);
    assert.match(s.reward,proof);
  }
});

test('Read It Back · stopping on the reciprocal runway cannot clear the chapter',()=>{
  const s={phase:'final',sites:[{dead:true}],placed:true,mercy:{hidden:true},glide:position()};
  const f={pos:position(2000,37,350),grounded:true,landingRunway:18,heading:Math.PI,speed:0};
  const m={};
  mission.tick(f,m,1/60,()=>{},()=>{},ground,s);
  assert.ok(!m.done);
  assert.match(f.failure,/runway 36/);
});
