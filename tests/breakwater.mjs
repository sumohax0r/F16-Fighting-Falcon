import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position,clamp,FT,NM} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {attach} from '../dist/payload.js';
import {prepareOperation} from '../dist/operations.js';
import run from '../dist/breakwater.js';
import {passPilot} from './pass-pilot.js';

const quiet=()=>{};
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}
  finally{globalThis.fetch=original}
});

function fly(mode,checkChannel=false){
  const f=new Flight(run.spec.start,ground,quiet);
  const m=prepareOperation({id:21,index:0,difficulty:1,path:run.spec.route.map(p=>position(...p))});
  const s=m.storyFlight={actors:[]};
  m.target=m.path[0];
  run.prepare(m,s);attach(f,m,{});
  assert.equal(m.loadout.bombs,4);
  assert.equal(s.batteries[0].actor.pos.y,ground(-25000,1800));
  const drops=[];
  let input,retry=false,missed=false,threat=false;
  for(let frame=0;frame<271*60&&!f.failure&&!m.done;frame++){
    if(frame%6===0){
      const divert=checkChannel&&m.index===2&&!s.pass;
      const y=divert?160:mode==='high'?360:!m.phase?138:m.index?645:360;
      const target=divert?s.channel.pos:m.target;
      input=passPilot(f,{lead:target.clone().setY(y),bend:335});
      // After breaking guidance fly south to set up another northbound run.
      if(f.pos.z>4900)retry=false;
      const p=retry?position(-21000,360,6500):target;
      const error=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
      input.roll=clamp(Math.atan2(Math.sin(error),Math.cos(error))*1.9,-1,1);
      if(mode==='retry'&&m.shots===1&&m.bomb){
        retry=true;input.roll=-1;input.pitch=.3;
      }
      if(m.incoming&&mode!=='straight'){input.roll=-1;input.pitch=.35}
      if(mode==='orbit'&&f.time>44)input.roll=-1;
      m.action=m.ready&&(m.button==='Arm'||mode!=='orbit'&&m.drop?.seconds<.1);
    }
    f.step(1/120,input);f.step(1/120,input);
    m.button='';m.ready=false;m.aim=0;m.warning='';
    run.tick(f,m,1/60,quiet,quiet,ground,s);
    m.action=false;
    if(m.bomb?.age===0)drops.push({alt:f.agl*FT,shot:m.bomb});
    if(m.burstWater)missed=true;
    if(m.incoming)threat=true;
    if(m.index===2&&!m.done)assert.ok(m.target===m.path[2]);
    if(s.reported)assert.ok(s.tanker.pos.z>s.buoy.pos.z);
  }
  return {f,m,s,drops,missed,threat};
}

test('Breakwater needs two guided deck hits, a defensive turn and an exit flight',()=>{
  const {f,m,s,drops,threat}=fly('clean');
  assert.ok(m.done,f.failure||m.text);
  assert.ok(threat&&m.flares?.length&&s.clean);
  assert.equal(m.loadout.bombs,2);
  assert.ok(drops[0].alt>=900&&drops[0].alt<=1500);
  assert.ok(drops[1].alt>=1800&&drops[1].alt<=2400);
  for(const {shot} of drops){
    assert.equal(shot.result,'hit');
    assert.ok(shot.age>5&&shot.origin.distanceTo(shot.pos)>1000);
  }
  assert.ok(m.ships.every(ship=>ship.disabled));
  assert.ok(f.time>m.ships[1].hitTime+10);
  assert.ok(s.tanker.pos.z>800&&s.tug.pos.z>s.tanker.pos.z);
  assert.ok(s.reported&&!s.pass);
  assert.match(s.reward,/Direct exit in [\d.]+ s/);
});

test('a low channel check is optional after either a first hit or a recovery',()=>{
  for(const mode of ['clean','retry']){
    const {f,m,s}=fly(mode,true);
    assert.ok(ground(s.channel.pos.x,s.channel.pos.z)<=0);
    assert.ok(m.done&&s.pass&&s.reported,f.failure||mode+' '+m.text);
    assert.match(s.reward,/channel shortcut in [\d.]+ s/);
    const exit=m.path[2];
    const distance=Math.hypot(f.pos.x-exit.x,f.pos.z-exit.z);
    assert.ok(distance>NM&&distance<1.4*NM,'a low pass opens the exit early');
    assert.equal(s.clean,mode==='clean');
    m.done=false;f.time=270;
    run.tick(f,m,1/60,quiet,quiet,ground,s);
    assert.match(f.failure,/corridor closed/);
    assert.equal(m.done,false);
  }
});

test('route switching is reversible and an overflight above the buoy earns no shortcut',()=>{
  const f=new Flight(run.spec.start,ground,quiet);
  const m=prepareOperation({id:21,index:2,difficulty:1,path:run.spec.route.map(p=>position(...p))});
  const s=m.storyFlight={actors:[]},notes=[];
  run.prepare(m,s);
  const exit=m.path[2];
  function step(action=false){
    m.action=action;
    run.tick(f,m,1/60,quiet,line=>notes.push(line),ground,s);
  }
  f.pos.copy(m.path[1]);f.pos.y=f.agl=600;
  step();
  assert.equal(m.button,'Via buoy');
  step(true);
  assert.equal(m.target,s.channel.pos);
  assert.match(m.text,/Descend below/);
  assert.equal(m.button,'Direct');
  step(true);
  assert.equal(m.target,exit);
  step(true);
  f.pos.copy(s.channel.pos).setY(600);
  step();
  assert.ok(!s.pass&&!m.done);
  f.pos.x=exit.x+1.1*NM;f.pos.z=exit.z;
  step();
  assert.equal(m.target,exit);
  assert.ok(!s.pass&&!m.done);
  assert.match(notes.at(-1),/too high/);
  f.pos.x=exit.x+.99*NM;
  step();
  assert.ok(m.done&&!s.pass);
  assert.equal(m.button,'');
});

test('the second attack keeps its heading and altitude cues through immediate re-arm',()=>{
  const f=new Flight(run.spec.start,ground,quiet);
  const m=prepareOperation({id:21,index:1,difficulty:1,path:run.spec.route.map(p=>position(...p))});
  const s=m.storyFlight={actors:[]};
  m.target=m.path[1];m.phase=1;
  run.prepare(m,s);attach(f,m,{});
  for(const [heading,action] of [[0,false],[0,true],[90,false]]){
    f.heading=heading*Math.PI/180;
    m.action=action;
    run.tick(f,m,1/60,quiet,quiet,ground,s);
    assert.match(m.text,/Left.*175°–275°.*1,800–2,400 ft/);
    if(!m.armed)assert.match(m.text,/Arm/);
    else assert.equal(m.ready,false);
  }
  assert.ok(m.armed);
  f.heading=225*Math.PI/180;
  run.tick(f,m,1/60,quiet,quiet,ground,s);
  assert.match(m.text,/Climb to 1,800/);
});

test('breaking guidance spends a bomb in the water and leaves time to circle back',()=>{
  const {f,m,s,drops,missed}=fly('retry');
  assert.ok(m.done,f.failure||m.text);
  assert.ok(missed&&drops[0].shot.blind&&!s.clean);
  assert.deepEqual(drops.map(d=>d.shot.result),['miss','hit','hit']);
  assert.equal(m.loadout.bombs,1);
});

test('an early climb exposes the jet and a straight pass through the battery takes damage',()=>{
  const {f,m}=fly('high');
  assert.match(f.failure,/search beam/i);
  assert.equal(m.shots,0);
  const direct=fly('straight');
  assert.ok(direct.threat&&direct.f.damage>0&&!direct.s.clean);
});

test('circling with armed stores cannot stop the launch',()=>{
  const {f,m}=fly('orbit');
  assert.match(f.failure,/tender launched/i);
  assert.ok(m.armed&&m.ships.every(ship=>!ship.disabled));
  assert.equal(m.loadout.bombs,4);
});
