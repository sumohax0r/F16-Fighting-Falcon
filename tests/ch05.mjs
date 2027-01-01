import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {createTerrain,ground} from '../dist/terrain.js';
import chapter from '../dist/ch05.js';

const quiet=()=>{};
function spawn(){
  const f=new Flight(chapter.spec.start,ground,quiet);
  const s={actors:[],flags:{}};
  const m={id:30,difficulty:1,index:0,shots:0,rockets:[],storyFlight:s,path:chapter.spec.route.map(p=>position(...p))};
  m.target=m.path[0];
  attach(f,m,{});
  chapter.prepare(m,s);
  return {m,s,f};
}
function pilot(f,m,evade,cut){
  const p=cut&&m.lead||m.target,d=m.target.distanceTo(f.pos);
  const delta=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
  const angle=Math.atan2(Math.sin(delta),Math.cos(delta));
  const bank=clamp(angle*3,-1.17,1.17);
  const path=clamp((p.y-f.alt)*.00048,-.14,.14);
  const pitch=clamp((path-f.elevation)*3+.016*f.bank*f.bank,-1,1);
  const speed=m.button==='Fire'?370:cut&&m.lead?580:d>3704?492:d>(m.button==='Read'?.8:1.5)*1852?350:300;
  if(evade&&m.incoming&&m.shots)return {roll:1,pitch:.63};
  return {roll:bank/1.19,pitch,throttle:Math.sign(speed-f.ias),burner:f.ias<speed-45,brake:f.ias>speed+24};
}

before(async()=>{
  const old=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=old}
});

function fly({evade=true,skip='',idle=false,cut=false}={}){
  const {f,m,s}=spawn(),beats=new Set(),codes=new Set();
  const events=[],messages=[];
  let input,photoAt,overshoots=0,abeam=false,launches=0;
  for(let i=0;i<60*540&&!m.done&&!f.failure&&!f.crashed;i++){
    if(!idle&&i%6===0)input=pilot(f,m,evade,cut);
    m.action=!idle&&m.button!==skip&&m.ready&&i%6===0;
    if(m.action&&m.button!=='Fire'){
      assert.ok(m.sensor);
      codes.add(m.code);
    }
    f.step(1/120,input);f.step(1/120,input);
    chapter.tick(f,m,1/60,name=>events.push(name),text=>messages.push(text),ground,s);
    if(m.lead){
      assert.equal(m.path[m.index],s.runner.pos);
      assert.equal(m.path[m.index+1],m.lead);
      assert.ok(m.lead.x>s.runner.pos.x);
    }
    if(s.battle?.launches>launches){
      launches++;
      if(launches===1){
        assert.ok(m.incoming);
        assert.match(m.warning,/FALCON/);
        assert.match(s.status,/Kite takes 2/);
        assert.ok(!s.beat);
      }else if(launches===2){
        assert.ok(s.battle.rounds.some(r=>r.victim===s.patrol));
        assert.equal(s.beat,1);
      }
    }
    if(s.photo)photoAt??=f.time;
    if(s.runner){
      const {pos,hdg}=s.runner;
      const ahead=(f.pos.x-pos.x)*Math.sin(hdg)-(f.pos.z-pos.z)*Math.cos(hdg)>0;
      if(!abeam&&ahead&&pos.distanceTo(f.pos)<1.5*1852)overshoots++;
      abeam=ahead;
    }
    if(s.beat)beats.add(s.beat);
    for(const a of s.actors){
      if(a.kind==='fighter'&&!a.hidden)assert.ok(a.pos.y>ground(a.pos.x,a.pos.z),a.label);
    }
  }
  return {f,m,s,beats:[...beats],codes:[...codes],events,messages,photoAt,overshoots};
}

test('Friendly Colors · join, evade, defend and photograph using flight controls',()=>{
  const {f,m,s,beats,codes,events,messages}=fly();
  assert.ok(m.done,f.failure||m.text);
  assert.deepEqual(beats,[2]);
  assert.equal(events.filter(e=>e==='select').length,3);
  assert.ok(events.indexOf('alert')>=0&&events.indexOf('alert')<events.indexOf('locked'));
  assert.deepEqual(codes,['V-41','PA-4??','PA-417']);
  assert.equal(s.clean,true);
  assert.ok(messages.some(text=>text.includes('V-41 intact')));
  assert.match(s.reward,/V-41.*Chapter 7/);
  assert.equal(s.battle.kills,1);
  assert.equal(s.battle.wingKills,1);
  assert.ok(s.battle.launches>0);
  assert.ok(f.time>240&&f.time<480);
});

test('Friendly Colors · cutting across the weave saves time without losing the serial',t=>{
  for(const evade of [true,false]){
    const tracks=[false,true].map(cut=>fly({cut,evade}));
    for(const {f,s,m,photoAt,overshoots} of tracks){
      t.diagnostic(`${evade?'Clean':'Damaged'} · Photo ${photoAt.toFixed(1)} s · ${overshoots} overshoots · ${Math.round(52500-s.runner.pos.x)} m to border`);
      assert.ok(m.done,f.failure||m.text);
      assert.equal(s.clean,evade);
      assert.equal(overshoots,0);
    }
    assert.ok(tracks[1].photoAt<tracks[0].photoAt);
  }
});

test('Friendly Colors · delaying Fire reserves the patrol call for a shot at Vey',()=>{
  const {s,beats}=fly({skip:'Fire'});
  assert.ok(s.battle.launches>=2);
  assert.equal(beats[0],1);
});

test('Friendly Colors · distinguish a missed approach from incomplete Read tracking',()=>{
  for(const framed of [false,true]){
    const {f,m,s}=spawn();
    s.phase='pursuit';s.photo=true;s.runner={pos:position(52495,2130,34000),label:'Runner'};
    s.route=m.path;
    f.pos.set(framed?51500:46500,2130,34000);
    f.forward.set(1,0,0);
    for(let i=0;i<10&&!f.failure;i++)chapter.tick(f,m,1/60,quiet,quiet,ground,s);
    assert.match(f.failure,framed?/6 s inside 0.8 NM/:/behind it inside 0.8 NM/);
  }
});

test('Friendly Colors · a missed reference and missile damage still permit recovery',()=>{
  const {f,m,s,codes,messages}=fly({skip:'Scan',evade:false});
  assert.ok(m.done,f.failure||m.text);
  assert.deepEqual(codes,['PA-4??','PA-417']);
  assert.ok(s.battle.hits&&f.damage);
  assert.equal(s.clean,false);
  assert.ok(messages.some(text=>text.includes('Scan missed')));
  assert.match(s.reward,/PA-417.*Scan.*Falcon hit/);
});

test('Friendly Colors · losing the live reading retains the photograph and allows another try',()=>{
  const {f,m,s}=spawn();
  s.phase='pursuit';s.photo=true;s.route=m.path;
  s.runner={pos:position(20000,2130,34000),hdg:Math.PI/2,label:'Runner'};
  function follow(frames,aligned){
    for(let i=0;i<frames;i++){
      const {hdg,pos}=s.runner;
      f.forward.set(Math.sin(hdg),0,-Math.cos(hdg));
      f.pos.copy(pos).addScaledVector(f.forward,-1000);
      if(!aligned)f.forward.negate();
      chapter.tick(f,m,1/60,quiet,quiet,ground,s);
    }
  }
  follow(190,true);
  assert.equal(m.code,'PA-41?');
  assert.equal(m.ready,false);
  follow(30,false);
  assert.match(m.text,/Center tail/);
  assert.equal(m.code,'PA-4??');
  assert.ok(m.aim>0&&m.aim<.5);
  follow(200,true);
  assert.equal(m.code,'PA-417');
  assert.ok(m.ready&&!m.done);
});

test('Friendly Colors · a partial plate is lost at the boundary',()=>{
  const {f,m,s}=fly({skip:'Read'});
  assert.ok(s.photo);
  assert.match(f.failure,/boundary/);
  assert.ok(!m.done);
});

test('Friendly Colors · Kite cannot clear the pair alone',()=>{
  const {f,m,s}=fly({idle:true});
  assert.ok(f.failure||f.crashed);
  assert.ok(!m.done&&s.battle.launches);
});
