import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {prepareStoryFlight,tickStoryFlight,storyMissions} from '../dist/story-flights.js';
import {startBattle,tickBattle} from '../dist/story-battle.js';
import {missileCue,startStorySight,updateStorySight} from '../dist/seeker.js';
import {recorder} from '../dist/recorder.js';
import {weather} from '../dist/atmosphere.js';
import {pursuit} from '../dist/pursuit.js';
import {createSortieLayer} from '../dist/sortie-models.js';
import {passPilot} from './pass-pilot.js';

test('both raiders acquire independently and a launch hands off without retargeting the round',()=>{
  const ground=()=>0,quiet=()=>{},tones=[],hints=[];
  const f=new Flight({pos:[0,2000,0],speed:200,throttle:.6,hdg:0},ground,quiet);
  const s={actors:[]},m=prepareOperation({id:26,difficulty:1,storyFlight:s});
  attach(f,m,{});
  const {jets:[first,second]}=startBattle(f,m,s);
  function step(x1,x2,fire=false){
    startStorySight(m);
    first.pos.set(x1,2000,-3100);second.pos.set(x2,2000,-3100);
    m.action=fire;
    f.time+=1/60;
    tickBattle(f,m,s,1/60,t=>tones.push(t),t=>hints.push(t),ground);
    updateStorySight(m);
  }
  for(let i=0;i<25;i++)step(50,750);
  assert.equal(m.target,first.pos);
  assert.match(missileCue(m),/^TRACK 6\d%$/);
  step(750,50,true);
  assert.equal(m.target,second.pos);
  assert.equal(m.sensor,m.target);
  assert.ok(m.aim>.64&&m.aim<.69);
  assert.equal(m.airTracks.length,2);
  assert.ok(m.airTracks.every(t=>t.lock===m.aim));
  assert.match(hints.at(-1),/Hold for lock/);
  assert.equal(m.shots,0);
  for(let i=0;i<42;i++)step(750,50);
  assert.equal(missileCue(m),'LOCK');
  assert.equal(tones.filter(t=>t==='locked').length,1);
  step(0,450,true);
  assert.equal(m.shots,1);
  const launched=m.rockets[0];
  assert.equal(launched.track,second);
  assert.equal(m.target,first.pos);
  assert.equal(missileCue(m),'HOLD');
  step(0,450,true);
  assert.equal(m.shots,1);
  for(let i=0;i<41;i++)step(0,450);
  assert.equal(missileCue(m),'LOCK');
  assert.equal(tones.filter(t=>t==='locked').length,2);
  assert.equal(m.shots,1);
  step(0,450,true);
  assert.equal(m.shots,2);
  assert.equal(m.rockets[0],launched);
  assert.equal(launched.track,second);
  assert.equal(m.rockets[1].track,first);
  assert.equal(missileCue(m),'AWAY');
  assert.equal(m.sensor,m.target);
  startStorySight(m);
  m.rockets.length=0;m.button='Scan';m.aim=.5;m.code='REC';m.sensor=first.pos;
  updateStorySight(m);
  assert.equal(missileCue(m),'');
  assert.equal(m.sensor,first.pos);
});

test('Open Frequency records and draws both missiles when Raider 1 returns fire',()=>{
  const ground=()=>0,quiet=()=>{},dt=1/60;
  const f=new Flight(storyMissions[14].start,ground,quiet);
  const m=prepareOperation({id:26,difficulty:1});
  prepareStoryFlight(m);
  attach(f,m,{});
  const far=new Scene(),near=new Scene(),camera=new PerspectiveCamera(),sky=weather(1);
  const draw=pursuit(far,near),actors=createSortieLayer(far),tape=recorder();
  const s=m.storyFlight;
  let launchTime,start,serial;
  for(let i=0;i<120*60;i++){
    const input=passPilot(f,{lead:m.target,bend:s.phase==='join'?410:350});
    m.action=m.ready;
    f.step(dt,input,true);
    tickStoryFlight(f,m,dt,quiet,quiet,ground);
    if(s.phase==='join')continue;
    tape.record(f,m,sky,0);
    camera.position.copy(f.pos);
    actors(f,m,camera,720);
    draw(f,m,dt,camera,sky);
    if(m.incoming&&!start){
      launchTime=f.time;
      serial=m.incoming.serial;
      start=s.battle.jets[0].pos.clone();
      assert.equal(s.battle.jets[0].label,'Raider 1');
      assert.equal(m.rockets.length,1);
      assert.deepEqual(m.incoming.start,start);
      assert.notEqual(m.incoming.start,m.incoming.pos);
      assert.notEqual(m.incoming.start,s.battle.jets[0].pos);
      const nose=new Vector3(0,0,-1).applyQuaternion(m.incoming.rot);
      assert.ok(nose.dot(m.incoming.velocity.clone().normalize())>.999);
      const glare=far.getObjectByName('Motor glare and incandescent debris').geometry;
      const origin=glare.attributes.origin;
      assert.ok(Array.from({length:glare.instanceCount},(_,k)=>new Vector3().fromBufferAttribute(origin,k))
        .some(p=>p.distanceTo(start)<.01));
    }
    if(start&&!m.incoming&&s.battle.kills)break;
  }
  assert.ok(start&&s.battle.kills);
  assert.ok(!m.incoming);
  const hit=m.impacts.find(h=>h.hostile&&h.serial===serial);
  assert.equal(hit.kind,'air');
  const terminal=tape.sample(hit.time-.00001).op.incoming;
  assert.ok(terminal.pos.distanceTo(hit.pos)<.05);
  for(const offset of [.2,0]){
    const {op,jet,sky}=tape.sample(launchTime+offset);
    assert.deepEqual(op.incoming.start,start);
    assert.equal(op.incoming.pos.equals(start),!offset);
    camera.position.copy(jet.pos);
    actors(jet,op,camera,720);
    draw(jet,op,dt,camera,sky);
  }
});
