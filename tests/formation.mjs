import test from 'node:test';
import assert from 'node:assert/strict';
import {createFormation} from '../dist/formation.js';
import {Flight} from '../dist/flight.js';
import {attach,presets} from '../dist/payload.js';
import {sortie,tick} from '../dist/missions.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {Match} from '../server/simulation.mjs';

const ground=()=>0,step=.05;
const pose=(id,team,pos)=>({id,team,name:'Jet '+id,pos,rot:[0,0,0,1],life:1,alive:true,
  lock:0,cooldown:0,kills:0,deaths:0,target:null});
function setup(){
  const me=pose('A','blue',[0,1200,0]),ally=pose('B','blue',[0,1200,-20]);
  const red=pose('C','red',[0,1200,-1500]),other=pose('D','red',[100,1200,-2000]);
  const frame={match:1,time:1,actors:[me,ally,red,other],events:[],shots:[],scores:{blue:0,red:0}};
  const messages=[],sounds=[],sent=[],fire=[];
  const net={id:me.id,frame,room:{match:1},sample:()=>net.frame,send:(f,target)=>sent.push(target),
    fire:async id=>fire.push(id)};
  function start(){
    const formation=createFormation(net);
    const f=new Flight({pos:me.pos,speed:221,throttle:.62},ground,play);
    const m=Object.assign(sortie(0,{}),{playerId:me.id,online:true,air:true,enemies:true,heard:true,sandbox:true});
    attach(f,m,presets.Dogfight);
    function play(key){sounds.push(key)}
    const toast=text=>messages.push(text);
    function advance(dt=step){
      if(f.crashed)f.crashTime+=dt;
      else f.time+=dt;
      tick(f,m,dt,play,toast,ground);
      return formation.update(f,m,dt,play,toast);
    }
    return {m,f,advance};
  }
  return {me,ally,red,other,frame,net,sent,fire,messages,sounds,start,...start()};
}

test('returning pilots can choose to engage and protected contacts yield to eligible targets',()=>{
  const {me,red,other,m,advance,fire,frame}=setup();
  frame.contest={mode:'hill',center:[0,1000,0],inside:[],hold:{A:11}};
  me.grace=4;
  advance();
  assert.equal(m.hillCue,'No capture');assert.equal(m.holdSeconds,11);
  assert.equal(m.button,'Engage');assert.match(m.text,/Protected 4 s/);
  m.action=true;advance();
  assert.deepEqual(fire,['contest:engage']);
  delete me.grace;red.grace=2;
  advance();assert.equal(m.targetId,other.id);
  other.alive=false;m.action=true;advance();
  assert.equal(m.button,'');assert.equal(m.ready,false);assert.match(m.text,/Protected 2 s/);
  assert.deepEqual(fire,['contest:engage']);
});

test('designation persists through crossings and the next-target command skips teammates and wrecks',()=>{
  const {m,advance,net,frame,me,red,other,sent,fire}=setup();
  net.frame=null;
  advance();assert.equal(m.code,'SYNC');
  assert.deepEqual(sent,[null]);
  net.frame=frame;
  advance();
  assert.equal(m.foe,null);
  assert.equal(m.networkFrame,frame);
  assert.equal(m.targetId,red.id);
  assert.deepEqual(m.target.toArray(),red.pos);
  assert.equal(m.target.isVector3,true);
  other.pos[2]=-100;advance();
  assert.equal(sent.at(-1),red.id);
  me.target=red.id;me.lock=1;advance();assert.equal(m.ready,true);
  m.switchTarget=m.action=true;advance();
  assert.equal(m.targetId,other.id);assert.equal(m.ready,false);
  assert.equal(m.aim,0);assert.equal(m.switchTarget,false);
  assert.equal(m.action,false);assert.deepEqual(fire,[]);
  other.alive=false;advance();assert.equal(m.targetId,red.id);
  red.alive=false;advance();
  assert.equal(m.target,null);assert.equal(m.targetId,null);assert.equal(m.button,'');
  assert.equal(m.code,'SCAN');assert.equal(sent.at(-1),null);
});

test('only the server lock authorizes launch, and a stale snapshot cannot repeat the shot',async()=>{
  const {m,advance,me,red,fire,sounds,frame,net,messages}=setup();
  m.action=true;advance();assert.deepEqual(fire,[]);
  me.target=red.id;me.lock=.75;advance();assert.equal(m.aim,.75);assert.equal(m.ratio,.75);
  me.lock=1;advance();
  assert.equal(m.ready,true);assert.equal(m.code,'LOCK');
  m.action=true;advance();m.action=true;advance();
  assert.deepEqual(fire,[red.id]);
  assert.equal(sounds.filter(s=>s==='locked').length,1);
  assert.equal(m.shots,0);
  frame.events=[{id:2,time:1,from:'A',to:'C',type:'fire'}];me.cooldown=2.8;
  advance();advance();
  assert.equal(m.shots,1);assert.equal(m.code,'COOL');assert.equal(m.cooldown,2.8);
  assert.equal(sounds.filter(s=>s==='missile').length,1);
  frame.time+=3;me.cooldown=0;net.fire=async()=>{throw new Error('Lock lost')};
  m.action=true;advance();await Promise.resolve();
  assert.equal(messages.at(-1),'Lock lost');assert.equal(m.shots,1);
});

test('incoming shot identity, high-G flares, event effects and scores survive repeated snapshots',()=>{
  const {f,m,advance,me,red,frame,sounds}=setup();
  f.g=7;red.target=me.id;red.lock=.94;
  advance();assert.equal(m.threat,.94);assert.equal(m.flares.length,0);
  f.g=1;red.lock=1;advance();assert.equal(m.flares.length,0);
  f.g=6;advance();
  assert.equal(m.flares.length,1);assert.notEqual(m.flares[0].pos,f.pos);
  red.lock=0;
  const inbound={id:1,from:'C',to:'A',pos:[2,1200,-480],rot:[0,1,0,0]};
  const outbound={id:3,from:'A',to:'D',pos:[1,1200,-120],rot:[0,0,0,1]};
  frame.shots=[inbound,outbound];advance();
  const [a,b]=m.rockets;
  assert.equal(m.incoming,a);assert.equal(a.age,0);
  assert.ok(a.pos.isVector3&&a.rot.isQuaternion);assert.equal(a.store,'missile');
  frame.shots=[outbound,{...inbound,pos:[4,1200,-362]}];advance(.25);
  assert.equal(m.rockets[0],b);assert.equal(m.rockets[1],a);
  assert.equal(a.age,.25);assert.equal(a.pos.z,-362);
  assert.equal(m.flares.length,1);
  f.g=-3;advance(1.1);assert.equal(m.flares.length,2);
  frame.shots=[];frame.time=3;
  frame.events=[{id:5,time:3,type:'miss',to:'A',from:'C',pos:[10,1120,110]},
    {id:6,time:3,type:'kill',to:'D',from:'A',pos:[30,1200,-2020]}];
  me.kills=1;frame.scores.blue=1;
  advance();const blast=m.blast;advance();
  assert.equal(m.incoming,null);assert.equal(m.rockets.length,0);
  assert.equal(m.kills,1);assert.equal(m.scores.blue,1);assert.equal(m.dodges,1);
  assert.equal(m.blast,blast);assert.equal(m.blastAge,step);
  assert.deepEqual(m.burst.toArray(),frame.events[0].pos);
  assert.deepEqual(m.blast.toArray(),frame.events[1].pos);
  assert.equal(sounds.filter(s=>s==='splashDrone').length,1);
  advance(7);assert.equal(m.flares.length,0);assert.equal(m.blast,null);
  assert.equal(m.impacts.length,0);assert.equal(m.burst,null);
});

test('death shows one countdown per second and respawn never uploads the old wreck',()=>{
  const {m,f,advance,me,frame,sent,sounds,messages,start}=setup();
  me.alive=false;me.deaths=1;me.respawn=4.9;
  frame.events.push({id:3,type:'kill',time:1,to:'A',from:'C',pos:me.pos});
  advance();advance();
  assert.ok(f.crashed&&f.failure);assert.equal(m.deaths,1);assert.equal(m.blast,null);
  assert.deepEqual(messages,['Respawn in 5 s']);
  assert.equal(sounds.filter(s=>s==='impact').length,1);
  me.respawn=3.4;advance();assert.equal(messages.at(-1),'Respawn in 4 s');
  const count=sent.length;
  me.alive=true;me.life=2;me.respawn=0;
  assert.equal(advance(),true);assert.equal(sent.length,count);
  const next=start();
  assert.ok(!next.advance());assert.ok(!next.f.crashed);
  assert.equal(next.m.deaths,1);assert.equal(next.m.blast,null);
});

test('a missile deflected into the sea stops at the surface and the repeated event produces only one splash',()=>{
  const {m,advance,frame}=setup();
  const players=[{id:'A',name:'Pilot',team:'blue'},{id:'C',name:'Other',team:'red'}];
  const match=new Match({players,match:1,mode:'teams',scenario:'sea',separation:2000},()=>-90);
  const target=match.actors.get('C');
  target.pos=[0,5,-300];
  const shot={from:'A',to:'C',life:target.life,origin:[0,10,0],pos:[0,10,0],mark:target.pos,
    course:[0,0,1],axis:[0,0,-1],lead:[0,0,0],sample:target.pos,decoy:[0,32,0],duration:1,age:0};
  assert.equal(match.advance(shot,.5),false);
  const event=match.events.at(-1);
  assert.equal(event.type,'miss');
  assert.equal(event.pos[1],0);
  frame.events=[event];frame.time=event.time;
  advance();advance();
  assert.equal(m.burstWater,true);
  assert.equal(m.impacts.length,1);
  assert.equal(m.impacts[0].kind,'water');
  assert.equal(m.fronts.length,1);
  frame.events=[{...event,id:event.id+1,pos:[0,300,-150]}];
  advance();
  assert.equal(m.burstWater,false);
  assert.equal(m.impacts.length,1);
});

test('a real room simulation drives a missile through launch, camera tracking and a scored hit',()=>{
  const {net,m,f,advance}=setup();
  const players=new Map([['A',{id:'A',name:'Pilot',team:'blue'}],['C',{id:'C',name:'Other',team:'red'}]]);
  const match=new Match({players,match:1,mode:'teams',scenario:'sea',separation:2000},ground);
  const camera=createWeaponCamera(ground);
  const [blue,red]=match.frame().actors;
  let seq=0;
  f.pos.fromArray(blue.pos);
  net.send=(_,target)=>{
    seq++;
    assert.ok(match.state('A',{...blue,seq,target,crashed:false}));
    assert.ok(match.state('C',{...red,seq,crashed:false}));
  };
  net.fire=async target=>{assert.ok(match.fire('A',target,1))};
  function draw(held){
    match.step(step);net.frame=match.frame();
    camera.before(f,m,{fireHeld:held},step);
    advance();
    camera.after(f,m,step);
  }
  for(let i=0;i<24;i++)draw(false);
  assert.ok(m.ready);m.action=true;
  for(let i=0;i<10;i++)draw(true);
  assert.equal(camera.phase,'flight');assert.equal(m.rockets.length,1);
  for(let i=0;i<25;i++)draw(true);
  assert.equal(camera.phase,'impact');assert.equal(m.kills,1);
  assert.ok(m.blast?.isVector3);assert.equal(m.rockets.length,0);
});

test('Hill marks the center without replacing the air target, reloads aloft and reports a loss',async()=>{
  const {waypoint}=await import('../dist/navigation.js');
  const {m,f,frame,me,red,advance,sounds,messages}=setup();
  frame.contest={mode:'hill',center:[0,1200,-4000],control:'neutral',inside:[],limit:60};
  me.ammo=0;me.cooldown=8;
  advance();
  assert.equal(m.targetId,red.id);
  assert.equal(m.hillCue,'000° 4.0 km');
  assert.deepEqual(waypoint(f).toArray(),frame.contest.center);
  assert.match(m.text,/Missile reload.*8 s/);
  me.ammo=4;me.cooldown=0;
  frame.contest.inside=[me.id];frame.contest.control='blue';f.pos.z=-3200;
  advance();
  assert.equal(m.hillCue,'In 0.8 km');
  assert.equal(m.loadout.missiles,4);
  frame.won=true;frame.contest.winner='red';frame.scores.red=60;
  advance();
  assert.equal(m.code,'LOST');
  assert.ok(m.formationWon);
  assert.equal(sounds.at(-1),'alert');
  assert.ok(!messages.some(message=>message.includes('Victory')));
});

test('recovery restores old wrecks without replaying expired effects, and still shows fresh hits',()=>{
  const {net,frame,m,red,other,advance}=setup();
  advance();
  net.recovery=1;
  frame.time=7;
  frame.worldDamage=[{kind:'vessel',id:2,time:3}];
  const event=(id,time,jet)=>({id,time,type:'crash',from:jet.id,to:jet.id,pos:jet.pos});
  frame.events=[event(1,3,red),event(2,6.9,other)];
  advance();
  assert.equal(m.wrecks[2],3);
  assert.deepEqual(m.impacts.map(e=>e.pos.toArray()),[other.pos]);
});
