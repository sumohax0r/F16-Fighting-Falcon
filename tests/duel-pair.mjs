import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {missions,sortie,tick,configureSandbox} from '../dist/missions.js';
import {updateFree} from '../dist/practice.js';
import {launchNova,updateNova} from '../dist/nova-game.js';
import {handoffDelay} from '../dist/air-tracks.js';

const silent=()=>{},sea=()=>-150,pair={enemies:true,wingman:true,difficulty:0};
function sortiePair(options=pair,hz=60,ground=sea){
  const f=new Flight(missions[0].start,ground,silent);
  const m=sortie(0,options);
  attach(f,m,{});
  const frame=()=>{
    for(let i=0;i<Math.max(1,120/hz);i++)f.step(1/Math.max(120,hz),{},true,0);
    tick(f,m,1/hz,silent,silent,ground);
    assert.ok(!f.failure,f.failure);
  };
  const wait=(condition,seconds=8)=>{
    for(let i=0;i<hz*seconds&&!condition();i++)frame();
    assert.ok(condition(),m.text);
  };
  tick(f,m,0,silent,silent,ground);
  return {f,m,frame,wait};
}

test('second contact requires both options and can be removed without replacing the original aircraft',()=>{
  const {m,frame}=sortiePair({enemies:true});
  const jet=m.foe;
  assert.ok(jet&&!m.foes&&!m.wingman);
  configureSandbox(m,pair);frame();
  assert.equal(m.foes.length,2);
  assert.equal(m.foe,jet);
  configureSandbox(m,{enemies:true});frame();
  assert.ok(!m.wingman&&!m.airTracks&&!m.foes);
  assert.equal(m.foe,jet);
  configureSandbox(m,{wingman:true});frame();
  assert.ok(!m.sandbox&&!m.foe&&!m.wingman);
  assert.ok(!sortie(5,pair).wingman);
});

test('parallel acquisition, one release per press and two independent impacts across refresh rates',()=>{
  for(const hz of [30,60,120,240])for(const difficulty of [0,1]){
    const {f,m,frame,wait}=sortiePair({...pair,difficulty},hz);
    const [a,b]=m.foes;
    assert.notEqual(a.id,b.id);
    assert.notEqual(a.rot,b.rot);
    wait(()=>m.airTracks.every(track=>track.lock===1));
    assert.ok(a.pos.distanceTo(b.pos)>120);
    assert.ok(m.ready&&a.track.selected&&!b.track.selected);
    m.action=true;frame();
    const release=f.time,first=m.rockets[0];
    assert.equal(first.track,a);
    assert.equal(m.foe,b);assert.equal(m.target,b.pos);
    assert.ok(a.track.away&&!a.track.selected&&b.track.selected&&b.track.lock===1);
    assert.ok(!m.ready);
    m.action=true;frame();
    wait(()=>m.ready);
    assert.ok(f.time-release>=handoffDelay-1e-6);
    assert.equal(m.shots,1,'premature trigger must not queue the next shot');
    m.action=true;frame();
    const second=m.rockets[1];
    assert.equal(m.rockets[0],first);assert.equal(first.track,a);
    assert.equal(second.track,b);assert.equal(second.targetId,b.id);
    assert.equal(m.loadout.missiles,0);
    wait(()=>!m.rockets.length);
    assert.equal(m.kills,2);
    assert.equal(m.foes.length,0);assert.equal(m.airTracks.length,0);
    assert.ok(!m.foe&&!m.target);
    for(const shot of [first,second]){
      assert.equal(shot.result,'hit');
      assert.ok(shot.impactPos.equals(shot.track.pos));
      assert.ok(m.impacts.some(hit=>hit.serial===shot.serial&&hit.pos.equals(shot.impactPos)));
    }
  }
});

test('manual designation preserves the second lock and cycles the surface target after the two aircraft',()=>{
  const {m,frame,wait}=sortiePair({...pair,targets:true});
  wait(()=>m.airTracks.every(track=>track.lock===1));
  const [a,b]=m.foes;
  m.switchTarget=true;frame();
  assert.equal(m.foe,b);assert.ok(m.ready&&a.track.lock===1);
  assert.equal(m.target,b.pos);
  m.switchTarget=true;frame();
  assert.ok(!m.air&&m.target===m.site.aim&&m.airTracks.every(track=>!track.selected&&!track.lock));
  m.switchTarget=true;frame();
  assert.ok(m.air&&m.foe===a&&m.target===a.pos);
});

test('a masked aircraft earns no lock or automatic handoff until the sight is clear',()=>{
  let blocked=false;
  const terrain=(x,z)=>blocked&&x<-25&&x>-85?2500:-180;
  const {m,frame,wait}=sortiePair(pair,60,terrain);
  blocked=true;wait(()=>m.ready);
  const [a,b]=m.foes;
  assert.equal(b.track.lock,0);
  m.action=true;frame();
  assert.equal(m.foe,a);assert.equal(m.code,'AWAY');
  blocked=false;frame();
  assert.equal(m.foe,b);assert.ok(b.track.lock>0&&b.track.lock<.1&&!m.ready);
  wait(()=>m.ready);
  assert.equal(m.shots,1);
});

test('incoming shots share a channel even while acquisition, fuel and ammunition remain independent',()=>{
  const {f,m,frame}=sortiePair();
  for(const jet of m.foes){
    jet.pos.copy(f.pos).addScaledVector(f.forward,-1600).addScaledVector(f.right,jet.side*24);
    Object.assign(jet,{cool:0,age:12,commit:.999,confirmed:true,hdg:f.heading});
  }
  frame();
  assert.equal(m.launchesFaced,1);
  const incoming=m.incoming;
  assert.ok(incoming);
  assert.equal(m.foes.reduce((n,j)=>n+j.ammo,0),7);
  const returning=m.foes[1],staying=m.foes[0];
  returning.fuel=40;
  for(let i=0;i<30;i++)frame();
  assert.equal(m.incoming,incoming);
  assert.equal(m.launchesFaced,1);
  assert.equal(returning.serviceReason,'fuel');
  assert.ok(!staying.servicePhase);
});

test('a nose-sight hit on the closer, undesignated aircraft preserves the other aircraft and its identity',()=>{
  const {f,m,wait}=sortiePair();
  const [a,b]=m.foes;
  const from=b.pos.clone().addScaledVector(f.forward,-20);
  a.pos.copy(from).addScaledVector(f.forward,42);
  m.manualShots=[{kind:'missile',store:'missile',serial:9,pos:from,age:0,speed:650,dir:f.forward.clone()}];
  updateFree(f,m,.1,silent,silent,sea);
  assert.equal(m.kills,1);assert.equal(m.foes.length,1);
  assert.equal(m.foe,a);assert.equal(m.airTracks[0].id,a.id);
  wait(()=>m.foes.length===2,6);
  assert.equal(m.foe,a);assert.notEqual(m.foes[1].id,b.id);
});

test('the wide-area effect removes both contacts and cannot redirect rounds to their replacements',()=>{
  const {f,m,wait,frame}=sortiePair();
  wait(()=>m.ready);m.action=true;frame();
  const shot=m.rockets[0];
  launchNova(f,m,shot.track.pos,f.time,false);
  f.time+=.3;updateNova(f,m,silent);
  assert.equal(m.kills,2);assert.equal(m.foes.length,0);
  assert.equal(m.rockets.length,0);
  assert.equal(shot.result,'lost');
});
