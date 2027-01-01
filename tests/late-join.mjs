import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMultiplayerServer} from '../server/index.mjs';
import {createRegistry} from '../server/registry.mjs';
import {createMultiplayer} from '../dist/multiplayer-client.js';

async function setup(t,patchFile=null){
  const registry=createRegistry(':memory:');
  const server=createMultiplayerServer({registry,patchFile,buildId:'dev',ground:()=>0,pressure:()=>({blocked:false})});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/multiplayer/';
  const clients=[],errors=[];
  function client(){
    const net=createMultiplayer({base,onError:e=>errors.push(e.message)});
    clients.push(net);return net;
  }
  t.after(async()=>{
    await Promise.all(clients.map(p=>p.leave()));
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    registry.close();
    assert.deepEqual(errors,[]);
  });
  const until=predicate=>t.waitFor(()=>assert.ok(predicate()),{interval:20,timeout:3500});
  return {client,registry,until};
}
const actor=(net,id=net.id)=>net.frame?.actors.find(a=>a.id===id);

test('a late co-op pilot flies in the existing formation and can inherit a live room',async t=>{
  const {client,until}=await setup(t),lead=client(),wing=client();
  const {code}=await lead.create('Lead',{title:'Patrol',private:true});
  const pin=lead.pin;
  await lead.start();
  await until(()=>lead.frame?.time>0);
  const {time,actors}=lead.frame;
  const room=await wing.join('Wing',code,pin);
  assert.equal(room.phase,'playing');assert.equal(room.match,lead.frame.match);
  assert.equal(room.admin,lead.id);assert.equal(wing.pin,null);
  await until(()=>actor(lead,wing.id)&&actor(wing));
  assert.ok(wing.frame.time>=time);
  assert.deepEqual(wing.frame.actors.map(a=>a.id),[...actors.map(a=>a.id),wing.id]);
  assert.equal(actor(wing).team,'blue');
  assert.deepEqual(actor(wing).pos,wing.spawn().pos);
  const {pos:[x,y,z],speed}=wing.spawn();
  wing.send({pos:{x:x+20,y,z},speed,rot:{x:0,y:0,z:0,w:1}});
  await until(()=>actor(lead,wing.id)?.pos[0]===x+20);
  const departed=lead.id;
  await lead.leave();
  await until(()=>wing.room.admin===wing.id&&!actor(wing,departed));
  assert.equal(wing.pin,pin);
  assert.equal(wing.room.phase,'playing');
  assert.equal(wing.frame.match,room.match);
});

test('a paused dogfight admits balanced teams without advancing the clock or granting controls',async t=>{
  const {client,until}=await setup(t),host=client(),red=client(),blue=client(),late=client();
  const {code}=await host.create('Host',{title:'Duel',mode:'dogfight'});
  await red.join('Red',code);
  await host.start();
  await until(()=>host.frame?.time>0);
  await host.pause();
  await until(()=>red.room.paused&&red.frame.time===host.frame.time);
  const frozen=host.frame;
  await blue.join('Blue',code);
  const room=await late.join('Late',code);
  assert.equal(room.paused,true);
  assert.deepEqual(room.players.map(p=>p.team),['blue','red','blue','red']);
  await until(()=>actor(host,late.id)&&actor(late));
  assert.equal(late.frame.time,frozen.time);
  assert.deepEqual(late.frame.actors.slice(0,2),frozen.actors);
  assert.deepEqual(host.frame,late.frame);
  await assert.rejects(late.resume(),{status:403});
  await host.resume();
  await until(()=>late.frame.time>frozen.time);
});

test('concurrent late joins respect moderation, duplicate names, registration failures and the seat cap',async t=>{
  const {client,registry,until}=await setup(t),host=client(),guest=client();
  const {code}=await host.create('Lead',{title:'Coast'});
  await host.start();
  registry.addRule('word','prohibited');
  await assert.rejects(guest.join('Prohibited',code),{status:400});
  await assert.rejects(guest.join('LEAD',code),{status:409});
  t.mock.method(registry,'join',()=>{throw Error('Test visit failure')},{times:1});
  await assert.rejects(guest.join('Ghost',code),{status:500});
  const pilots=Array.from({length:10},client);
  const entries=await Promise.allSettled(pilots.map((pilot,i)=>pilot.join('Wing '+i,code)));
  assert.deepEqual(entries.filter(r=>r.status==='rejected').map(r=>r.reason.status),[409]);
  await until(()=>host.room.count===10&&host.frame?.actors.length===11);
  assert.equal(registry.dashboard().players.length,10);
  assert.ok(!host.frame.actors.some(a=>a.name==='Ghost'));
  assert.equal(new Set(host.room.players.map(p=>p.spawn.pos.join(','))).size,10);
});

test('victory closes the match to new pilots until the lobby reopens',async t=>{
  const {client,registry,until}=await setup(t),host=client(),guest=client();
  const openings=t.mock.method(registry,'openRoom');
  const {code}=await host.create('Lead',{title:'Sweep',aiCount:1,aiRespawn:0});
  await host.start();
  const {game}=openings.mock.calls[0].arguments[0];
  game.down(game.actors.get('npc0'),game.actors.get(host.id));
  await until(()=>host.frame?.won);
  assert.equal((await guest.list())[0].won,true);
  await assert.rejects(guest.join('Wing',code),{status:409});
  assert.equal(registry.dashboard().players.length,1);
  await host.lobby();
  assert.ok(!(await guest.list())[0].won);
  assert.equal((await guest.join('Wing',code)).phase,'lobby');
});

test('a pending patch blocks admission to an existing match while its pilots keep flying',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'falcon-late-join-')),marker=join(dir,'patch.json');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {client,until}=await setup(t,marker),host=client(),guest=client();
  const {code}=await host.create('Lead',{title:'Flight'});
  await host.start();
  await until(()=>host.frame);
  const {time}=host.frame;
  writeFileSync(marker,JSON.stringify({next:'new'}));
  await assert.rejects(guest.join('Late',code),{status:503});
  await until(()=>host.frame.time>time);
  assert.equal(host.room.count,1);
});
