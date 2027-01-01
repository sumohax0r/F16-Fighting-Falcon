import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import mission from '../dist/ch14.js';
import {tickStoryFlight} from '../dist/story-flights.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

function fly(flags={},{fire=true,light=true,lateIntercept=false}={}){
  const speed=lateIntercept?315:330;
  const quiet=()=>{},s={actors:[],flags},m=prepareOperation({id:39,difficulty:1,storyFlight:s});
  const f=new Flight(mission.spec.start,ground,quiet);
  attach(f,m,{});
  m.path=mission.spec.route.map(p=>position(...p));
  mission.prepare(m,s);
  const beats=new Set(),notices=[];
  let early=false;
  let input,extend;
  const log=msg=>{
    if(typeof msg==='string')notices.push(msg);
    if(process.env.LOG)console.log(Math.round(f.time),msg);
  };
  for(let i=0;i<450*60&&!m.done&&!f.failure&&!f.crashed;i++){
    if(s.gates[1].released&&!s.crossfire)early=true;
    if(i%6===0){
      const p=!light&&s.gates.some(g=>g.p===m.target)?s.ferry.pos:m.target||s.ferry.pos;
      const a=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
      const turn=Math.atan2(Math.sin(a),Math.cos(a));
      const orbit=p===s.ferry.pos;
      if(!orbit&&f.pos.distanceTo(p)<1800)extend=p;
      if(extend!==p||f.pos.distanceTo(p)>3900)extend=null;
      const delta=extend?0:orbit?turn-1.57+clamp((f.pos.distanceTo(p)-3400)/1500,-1,1):turn;
      input={roll:clamp(delta*1.7+(orbit?.58:0),-1,1),yaw:clamp(delta,-.4,.4),
        pitch:clamp((clamp(((orbit||extend?1450:550)-f.alt)*.001,-.15,.15)-f.elevation)*4,-1,1),
        throttle:f.ias<speed-5?1:f.ias>speed+5?-1:0,burner:f.ias<speed-35};
    }
    // Fly the same late intercept with and without the rescue crew.
    // Wait for the last three seconds of the headland countdown
    // so the launcher gets its round away during our missile flight.
    const gun=s.guns.at(-1);
    const wait=lateIntercept&&s.focus===gun&&gun.delay>3&&!s.rounds.length&&!s.hits&&!s.spent;
    m.action=m.ready&&fire&&!wait;
    f.step(1/60,input,true);
    tickStoryFlight(f,m,1/60,quiet,log,ground);
    if(s.beat)beats.add(s.beat);
    if(i%300===0)log([f.pos.toArray().map(Math.round),Math.round(f.ias),m.text,s.status]);
  }
  return {f,m,s,beats,early,notices};
}

test('Eighty-Six Names · physical steering through Lume Strait',()=>{
  const {f,m,s,beats}=fly({},{lateIntercept:true});
  assert.ok(m.done,f.failure||'Incomplete at '+f.time);
  assert.deepEqual([...beats],[1,2]);
  assert.ok(f.time>300&&f.time<600);
  assert.ok(s.gates.every(g=>g.open===1));
  assert.ok(s.guns.every(g=>g.dead));
  assert.ok(m.shots>=5&&m.shots<=6);
  assert.ok(s.hits>0&&!s.clean);
  assert.equal(s.flags.c14,false);
  assert.match(s.reward,/All 86 ashore/);
  assert.ok(s.reward.includes(s.firstHit));
  assert.match(s.reward,/repairs.*alone/);
});

test('Lume rescue intercepts a round even after its launcher is gone',()=>{
  const {f,m,s,notices}=fly({boat:'people'},{lateIntercept:true});
  assert.ok(m.done,f.failure);
  assert.ok(s.spent&&s.clean);
  const kill=notices.findIndex(msg=>msg.includes('Headland gun destroyed'));
  assert.ok(kill>=0&&notices.findIndex(msg=>msg.includes('crew intercepted'))>kill);
  assert.equal(s.hits,0);
  assert.equal(s.flags.c14,true);
  assert.match(s.reward,/June’s crew.*Kite.*7\.5 seconds/);
});

test('The survey permits an early second release and the ferry stays in navigable water',()=>{
  const {f,m,early,notices}=fly({c11:true});
  assert.ok(early);
  assert.ok(notices.some(message=>message.includes('Light north lamp early')));
  assert.ok(m.done,f.failure);
  for(let z=11950;z<=17950;z+=10){
    for(const x of [-25133,-25107,-25100,-25093])assert.ok(ground(x,z)<-2.5);
  }
});

test('Withholding fire costs the crossing',()=>{
  const {f,s}=fly({},{fire:false});
  assert.ok(s.hits>0&&f.damage>0);
  assert.ok(f.failure);
});

test('Shooting alone cannot open the closed gate',()=>{
  const {f,s,m}=fly({},{light:false});
  assert.match(f.failure,/struck the south gate/);
  assert.match(f.failure,/4 seconds inside 2\.4 NM/);
  assert.equal(s.gates[0].open,0);
  assert.ok(s.crossfire);
  assert.equal(m.transmission,'');
});

test('The next crossing cue follows escort speed and identifies the first launcher in crossfire',()=>{
  const quiet=()=>{},s={actors:[],flags:{}},m=prepareOperation({id:39,difficulty:1,storyFlight:s});
  const f=new Flight(mission.spec.start,ground,quiet);
  attach(f,m,{});
  m.path=mission.spec.route.map(p=>position(...p));
  mission.prepare(m,s);
  const [south,east,west]=s.guns;
  south.dead=true;
  s.gates[0].released=true;
  s.ferry.pos.z=east.trigger+1260;
  m.batteryState={next:100,tracers:[]};
  const step=()=>tickStoryFlight(f,m,1/60,quiet,quiet,ground);
  f.pos.copy(s.ferry.pos);f.pos.y=1000;
  step();
  assert.match(s.status,/Crossfire in 1:10/);
  f.pos.x-=6500;
  step();
  assert.match(s.status,/Crossfire in 1:30/);
  assert.match(m.text,/Rejoin within 2.5 NM/);
  s.ferry.pos.z=east.trigger;
  f.pos.set(west.actor.pos.x,1000,west.actor.pos.z+2300);
  f.forward.subVectors(west.actor.pos,f.pos).normalize();
  step();
  assert.equal(s.focus,west);
  assert.match(s.status,/Gate battery 0:49/);
});

test('A late lamp hold confirms release before handing control back to Mercy',()=>{
  const s={actors:[],flags:{}},m=prepareOperation({id:39,difficulty:1,storyFlight:s});
  const quiet=()=>{},messages=[],f=new Flight(mission.spec.start,ground,quiet);
  attach(f,m,{});
  m.path=mission.spec.route.map(p=>position(...p));
  mission.prepare(m,s);
  const gate=s.gates[0];
  s.guns[0].dead=true;
  s.ferry.pos.z=16651;
  f.pos.set(gate.p.x,650,18100);
  f.forward.subVectors(gate.p,f.pos).normalize();
  m.batteryState={next:100,tracers:[]};
  function run(frames){
    for(let i=0;i<frames;i++){
      f.time+=1/60;
      tickStoryFlight(f,m,1/60,quiet,msg=>messages.push(msg),ground);
    }
  }
  run(120);
  assert.ok(gate.lit>1&&gate.lit<3);
  assert.ok(messages.some(msg=>msg.includes('lamp')));
  assert.ok(messages.some(msg=>msg.includes('Crossfire')));
  assert.equal(m.transmission,'');
  run(121);
  assert.ok(gate.released);
  assert.match(m.transmission,/First gate moving/);
  const until=m.until;
  run(1);
  assert.equal(m.button,'Fire');
  run(295);
  assert.equal(m.until,until);
  run(8);
  assert.match(m.transmission,/Pick a side/);
  assert.equal(m.button,'Fire');
});
