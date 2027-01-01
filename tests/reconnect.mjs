import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createMultiplayer} from '../dist/multiplayer-client.js';
import {createFormation} from '../dist/formation.js';
import {Flight} from '../dist/flight.js';
import {sortie} from '../dist/missions.js';

async function setup(t){
  let now=100,stream;
  const net=createMultiplayer(),calls=[],messages=[];
  const room={version:1,phase:'playing',match:1,players:[{id:'A',team:'blue'}]};
  t.mock.method(performance,'now',()=>now);
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const path=url.split('/').at(-1);
    calls.push(path);
    if(path==='create')return Response.json({room,id:'A',token:'fake'});
    if(path==='stream')return new Response(new ReadableStream({start(controller){
      stream=controller;
      options.signal.addEventListener('abort',()=>controller.error(options.signal.reason));
    }}));
    return new Response(null,{status:204});
  });
  await net.create('Lead');
  t.after(()=>net.leave());
  async function publish(data){
    stream.enqueue(new TextEncoder().encode(JSON.stringify(data)+'\n'));
    await settle();
  }
  const actor={life:1,alive:true,rot:[0,0,0,1],cooldown:0,lock:1};
  const frame=(time,x)=>publish({frame:{time,match:1,actors:[
    {...actor,id:'A',team:'blue',pos:[0,1200,0],target:'B'},
    {...actor,id:'B',name:'Bandit',team:'red',pos:[x,1200,-1200],target:'A'}
  ],shots:[{id:1,from:'B',to:'A',rot:actor.rot,pos:[x,1200,-800]}],
  events:[{id:1,type:'kill',from:'A',to:'C',time:1,pos:[0,1200,-2000]}]}});
  await frame(1,0);
  const formation=createFormation(net),f=new Flight({pos:[0,1200,0],speed:220},()=>0,()=>{});
  const m=Object.assign(sortie(0,{}),{online:true,playerId:'A',air:true});
  const tick=()=>formation.update(f,m,.05,()=>{},text=>messages.push(text));
  tick();
  return {net,m,f,calls,messages,tick,frame,publish,advance:ms=>now+=ms,close:()=>stream.close(),
    pause:(version,paused)=>publish({room:{...room,version,paused}})};
}

test('silent downstream loss clears threats and fire while poses continue, then snaps without replay',async t=>{
  const {net,m,f,calls,messages,tick,frame,publish,advance}=await setup(t);
  assert.ok(m.ready&&m.incoming);
  advance(1000);
  m.action=true;tick();
  assert.match(m.text,/Reconnecting/);
  assert.equal(m.networkFrame,null);
  assert.equal(m.target,null);
  assert.equal(m.incoming,null);
  assert.equal(m.rockets.length,0);
  assert.ok(!m.ready&&!m.button&&!m.threat);
  assert.equal(calls.filter(x=>x==='state').length,2);
  await assert.rejects(net.fire('base:bomb',f),{status:409});
  await publish({type:'world',match:1,offset:0,records:[{kind:'vessel',id:1,time:1}]});
  await frame(1,300);assert.equal(net.sample(),null);
  m.action=true;
  await frame(2,500);tick();
  assert.equal(m.wrecks[1],1);
  assert.equal(m.target.x,500);
  assert.ok(m.ready);
  assert.ok(!calls.includes('fire'));
  assert.deepEqual(messages,['Jet down']);
  await frame(2.1,600);advance(50);tick();
  assert.ok(Math.abs(m.target.x-550)<.01);
  m.action=true;tick();
  assert.equal(calls.filter(x=>x==='fire').length,1);
});

test('stream closure immediately blocks shots and host pause preserves the frozen frame',async t=>{
  const {net,m,tick,close,pause,advance,frame}=await setup(t);
  await pause(2,true);advance(20000);
  assert.equal(net.reconnecting,false);
  assert.equal(net.sample(),net.frame);
  await pause(3,false);
  assert.equal(net.sample(),null);
  await frame(1.1,200);tick();
  assert.equal(m.target.x,200);
  close();await settle();tick();
  assert.equal(net.sample(),null);
  assert.equal(m.ready,false);
  await assert.rejects(net.fire('B'),{status:409});
});

test('a hung stream is reopened and a repeated frame cannot restore the old lock',async t=>{
  t.mock.timers.enable({apis:['setInterval','setTimeout']});
  const {net,m,tick,advance,frame,calls}=await setup(t);
  advance(2500);t.mock.timers.tick(2500);await settle();
  t.mock.timers.tick(300);await settle();
  assert.equal(calls.filter(path=>path==='stream').length,2);
  await frame(1,20);assert.equal(net.sample(),null);
  await frame(4,700);tick();
  assert.equal(m.target.x,700);
  assert.equal(net.reconnecting,false);
});
