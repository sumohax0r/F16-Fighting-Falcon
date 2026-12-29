import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {sortie} from '../dist/missions.js';
import {pressure} from '../dist/pressure.js';
import {bombMiss} from '../dist/impact-surface.js';
import {NOVA_SPEED,NOVA_SOUND,NOVA_LIFE} from '../dist/nova.js';
import {attach,configure} from '../dist/payload.js';
import {cameraMotion} from '../dist/chase.js';
import {recorder} from '../dist/recorder.js';
import {weather} from '../dist/atmosphere.js';
import {departure} from '../dist/free-setup.js';

const sea=()=>-100;
function scene(range,store='bombNova'){
  const f=new Flight({pos:[0,range,0],throttle:.6,speed:260,hdg:0,skinSeed:143},sea,()=>{});
  const m=sortie(0),events=[];
  attach(f,m,configure({inner:'bombNova',tip:'empty',outer:'empty'}));
  m.impacts=[{time:0,pos:position(),store,sea:true,scale:1.84}];
  const tick=time=>{f.time=time;pressure(f,m,(...event)=>events.push(event))};
  return {f,m,tick,events};
}
for(const range of [4999,5000,6000,7000,7001,9300,10000,10001]){
  test('NOVA separation at '+range+' m, one delayed wave',()=>{
    const {f,m,tick,events}=scene(range);
    tick(0);tick(range/NOVA_SPEED-.01);
    assert.equal(m.novaBlasts.length,1);
    assert.equal(f.damage,0);
    assert.equal(events.length,0);
    tick(range/NOVA_SPEED+.001);tick(9);
    assert.equal(!!f.crashed,range<5000);
    assert.equal(f.damage===1,range<5000);
    assert.equal(f.panels>0,range>=5000&&range<=7000);
    if(range>=5000&&range<=7000)assert.ok(f.damage>.4&&f.speed<250);
    if(range>7000)assert.equal(f.damage,0);
    assert.equal(!!f.novaKick,range>=5000&&range<=10000);
    assert.equal(!!f.wavePower,range<=10000);
    assert.deepEqual(events.filter(e=>e[0]==='blastWave'),[['blastWave',range,NOVA_SOUND]]);
    assert.ok(!m.fronts?.length);
    tick(NOVA_LIFE+1);assert.equal(m.novaBlasts.length,0);
  });
}
test('the wave reaches a moving aircraft at its new position, using detonation distance for damage',()=>{
  const {f,tick}=scene(6400);
  tick(0);f.pos.y=7700;tick(5);
  assert.equal(f.damage,0);
  tick(5.2);assert.ok(f.damage>.4);
  const motion=cameraMotion({},f,0,true);
  assert.ok(Math.abs(motion.bump)>.01);
  assert.equal(cameraMotion({},f,0,false).bump,0);
});
test('NOVA disrupts attitude at different frame rates and restores control authority',()=>{
  const results=[];
  for(const hz of [30,60,240]){
    const {f,tick}=scene(7100);
    tick(0);tick(5);
    assert.ok(f.stall>.5);
    for(let i=0;i<hz*3;i++)f.step(1/hz,undefined,false);
    assert.ok(f.stall<.05);
    assert.ok(Math.abs(f.bank)>.8&&Math.abs(f.heading)>.12);
    assert.ok(!f.crashed&&Number.isFinite(f.elevation));
    results.push(f.bank);
  }
  assert.ok(Math.max(...results)-Math.min(...results)<.09);
});
test('manual, tracked and surface contacts resolve independently without doubled hits',()=>{
  for(const kind of ['ship','water','ground','tracked']){
    const {m,tick}=scene(11100);
    m.impacts=[];
    if(kind==='tracked'){
      m.groundBlast=true;m.blast=position();m.blastStore='bombNova';m.blastAge=0;
    }else bombMiss(m,{pos:position(),object:kind==='ship'?'ship':'',store:'bombNova'},0,kind==='ground'?()=>50:sea);
    tick(0);tick(.1);tick(1);
    assert.equal(m.novaBlasts.length,1);
    assert.equal(m.novaBlasts[0].sea,kind==='water');
  }
});
test('the expanding ring knocks out practice actors once, including the current airborne target',()=>{
  const {m,tick}=scene(9800);
  m.foe={pos:position(0,1600,0)};m.target=m.foe.pos;
  m.site={pos:position(2800,0,0),sea:true};
  m.kills=m.hits=0;
  tick(0);tick(1);assert.equal(m.kills,0);
  tick(1.1);assert.equal(m.kills,1);assert.equal(m.target,null);assert.equal(m.hits,0);
  tick(2);tick(3);assert.equal(m.hits,1);assert.ok(m.site.disabled);assert.equal(m.kills,1);
});
test('a second release and expiry do not change earlier replay frames',()=>{
  const {f,m,tick}=scene(12700),tape=recorder(),sky=weather(0);
  tick(0);tape.record(f,m,sky,0,true);
  m.impacts.push({time:1,pos:position(40,0,0),store:'bombNova',scale:1.84});
  tick(1);tape.record(f,m,sky,0,true);
  tick(40.5);tape.record(f,m,sky,0,true);
  assert.equal(tape.sample(0).op.novaBlasts.length,1);
  assert.equal(tape.sample(1).op.novaBlasts.length,2);
  assert.equal(m.novaBlasts.length,1);
  assert.equal(m.novaBlasts[0].time,1);
});
test('standard bombs, multiplayer and scripted missions cannot start the wide effect',()=>{
  for(const [store,patch] of [['bombXL',{}],['bombNova',{online:true}],['bombNova',{id:7}]]){
    const {m,tick}=scene(8000,store);Object.assign(m,patch);tick(0);
    assert.equal(m.novaBlasts,undefined);assert.equal(m.fronts.length,1);
  }
  assert.match(departure({loadout:{inner:'bombNova'}}).caution,/5 km.*7 km.*10 km/);
  assert.equal(departure({}).caution,'');
});
