import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createMultiplayerServer} from '../server/index.mjs';
import {createRegistry} from '../server/registry.mjs';
import {Match} from '../server/simulation.mjs';
import {packFrame} from '../server/frames.mjs';
import {createMultiplayer,unpackFrame} from '../dist/multiplayer-client.js';
import {matchWorld} from '../dist/match-world.js';
import {resetWorld} from '../dist/worldDamage.js';
import {resetTerrain,setMatchCraters} from '../dist/craters.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {resetScenery,traceBuildings} from '../dist/ruins.js';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {Group,Quaternion,Scene,Vector3} from '../dist/three.module.js';
import {windFarm} from '../dist/coast.js';
import {windSites,coastalContact} from '../dist/vessels.js';

const options={mode:'teams',scenario:'low',separation:2000};
const wire=game=>unpackFrame(JSON.parse(JSON.stringify(packFrame(game.frame()))));
const state=(pos,rot=[0,0,0,1])=>({life:1,seq:1,pos,rot,speed:300,burner:0,gear:0,crashed:true});
const createGame=y=>new Match({...options,match:1,players:[{id:'a',team:'blue'},{id:'b',team:'red'}]},()=>y);

async function room(t){
  const registry=createRegistry(':memory:');
  const server=createMultiplayerServer({registry,buildId:'dev',ground:()=>35,pressure:()=>({blocked:false})});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/multiplayer/';
  const errors=[];
  const clients=Array.from({length:3},()=>createMultiplayer({base,onError:e=>errors.push(e.message)}));
  t.after(async()=>{
    await Promise.all(clients.map(p=>p.leave()));
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    registry.close();
    assert.deepEqual(errors,[]);
  });
  const until=predicate=>t.waitFor(()=>assert.ok(predicate()),{interval:25,timeout:10000});
  const [lead,wing,late]=clients;
  const {code}=await lead.create('Lead',{...options,title:'Patrol',private:true});
  await wing.join('Wing',code,lead.pin);
  await lead.start();
  return {server,clients,lead,wing,late,code,until};
}

test('a crash outlasts its FX for three pilots, survives stream loss once, and clears on a rematch',async t=>{
  const {server,clients,lead,wing,late,code,until}=await room(t);
  const crash=pilot=>{
    const [x,,z]=pilot.spawn().pos;
    pilot.send({pos:{x,y:36,z},speed:275,rot:{x:0,y:0,z:0,w:1},crashed:true});
  };
  await until(()=>lead.frame?.time>1&&wing.frame?.time>0);
  crash(lead);
  await until(()=>lead.frame?.worldDamage?.length&&wing.frame?.worldDamage?.length);
  const snapshot=lead.frame.worldDamage;
  assert.deepEqual(wing.frame.worldDamage,snapshot);
  assert.equal(snapshot.length,1);
  assert.equal(snapshot[0].kind,'aircraft');
  assert.equal(snapshot[0].surface,'ground');
  assert.deepEqual(snapshot[0].velocity,[0,0,-275]);
  await until(()=>lead.frame.time>snapshot[0].time+5.1);
  await late.join('Late',code,lead.pin);
  await until(()=>late.frame?.actors.some(a=>a.id===late.id));
  assert.ok(!late.frame.events.some(e=>e.from===lead.id&&e.type==='crash'));
  assert.deepEqual(late.frame.worldDamage,snapshot);
  crash(wing);
  await until(()=>clients.every(c=>c.frame.worldDamage?.length===2));
  assert.equal(snapshot.length,1,'a later delta must not mutate an earlier frame');
  const expected=lead.frame.worldDamage;
  const recoveries=clients.map(c=>c.recovery);
  server.closeAllConnections();
  await until(()=>clients.every((c,i)=>c.recovery>recoveries[i]));
  for(const c of clients)assert.deepEqual(c.frame.worldDamage,expected);
  await lead.lobby();
  await until(()=>clients.every(c=>c.room.phase==='lobby'));
  await lead.start();
  await until(()=>clients.every(c=>c.frame?.match===2));
  for(const c of clients)assert.equal(c.frame.worldDamage,undefined);
});

test('history spanning multiple stream messages arrives before a late pilot gets control',async t=>{
  const step=Match.prototype.step;
  t.mock.method(Match.prototype,'step',function(dt){
    step.call(this,dt);
    if(!this.damage.records.length){
      for(let i=0;i<137;i++)this.damage.blast('bomb',[i*30,35,-2000],this.time,'ground');
      this.event('crash','a','b',[0,35,-2000]);
    }
  });
  const {lead,wing,late,code,until}=await room(t);
  await until(()=>wing.frame?.worldDamage?.length===137&&lead.frame?.worldDamage?.length===137);
  await lead.pause();
  await late.join('Late',code,lead.pin);
  await until(()=>late.frame);
  assert.deepEqual(late.frame.worldDamage,lead.frame.worldDamage);
  assert.equal(late.joinedAfter,late.frame.events.at(-1).id);
  assert.equal(late.frame.worldDamage.at(-1).pos[0],136*30);
});

test('only an accepted crash near the ground can excavate terrain',()=>{
  const game=createGame(30),a=game.actors.get('a'),b=game.actors.get('b');
  const spoof={...state([100000,31,0]),radius:5000,kind:'bomb'};
  assert.equal(game.state('a',spoof),false);
  assert.ok(game.state('b',state(b.pos.slice())));
  assert.equal(wire(game).worldDamage,undefined);
  a.pos=[700,31,800];
  assert.ok(game.state('a',{...spoof,pos:a.pos.slice()}));
  game.state('a',state(a.pos.slice()));
  assert.equal(game.damage.records.length,1);
  assert.equal(game.damage.records[0].radius,40);
  assert.equal(game.damage.records[0].kind,'aircraft');
});

test('co-op victory freezes the world even if a crash packet was in flight',()=>{
  const game=new Match({...options,mode:'coop',match:1,aiRespawn:0,aiCount:1,
    players:[{id:'a',team:'blue'}]},()=>30);
  const pilot=game.actors.get('a');
  pilot.pos=[700,31,800];
  game.down([...game.actors.values()].find(a=>a.npc),pilot);
  assert.ok(game.won);
  game.state('a',state(pilot.pos.slice()));
  assert.equal(game.damage.records.length,0);
  assert.equal(pilot.alive,true);
});

test('a late pilot restores identical crash furrows, a lost foundation and overlapping bomb cuts',async t=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
  const clear=()=>{resetScenery();resetWorld();resetTerrain()};
  t.after(clear);
  const city=cities[2],lots=cityLots(city),shedLot=lots.find(l=>l.farmId===2035);
  const {x,z,d,dx,dz}=shedLot;
  const p=new Vector3(x+(d/2+40.1)*dz,city.y,z-(d/2+40.1)*dx);
  const forward=new Vector3(-dz*260,-2,dx*260).normalize();
  const rot=new Quaternion().setFromUnitVectors(new Vector3(0,0,-1),forward).toArray();
  const game=createGame(city.y),a=game.actors.get('a');
  a.pos=p.toArray();game.time=3;
  assert.ok(game.state('a',state(a.pos.slice(),rot)));
  const first=wire(game);
  const start=()=>{clear();setMatchCraters(true);return matchWorld()};
  const shed=()=>traceBuildings(new Vector3(x,city.y+30,z),new Vector3(x,city.y,z));
  const field=()=>Array.from({length:25*25},(_,i)=>ground(p.x+(i%25-12)*6.25,p.z+(Math.floor(i/25)-12)*6.25));
  const live=start(),observer={},silent=()=>assert.fail('historical damage played a sound');
  assert.equal(shed()?.kind,'house');
  live(observer,first,0,silent);
  assert.ok(ground(x,z)<city.y);
  assert.equal(shed(),null);
  assert.ok(game.cityStrikes.destroyed[2].has(lots.indexOf(shedLot)));
  assert.equal(game.damage.obstacle([x,city.y+30,z],[x,city.y,z],4,.1,'missile'),null);
  const furrow=field();
  live({},first,0,silent);
  assert.deepEqual(field(),furrow,'respawn did not cut the same crater twice');
  game.time=12;
  game.damage.blast('bomb',[p.x+28,p.y,p.z],game.time,'ground');
  live(observer,wire(game),.1,silent);
  const final=field();
  assert.notDeepEqual(final,furrow);
  const late=start();
  assert.equal(shed()?.kind,'house');
  game.time=60;
  late({},wire(game),0,silent);
  assert.deepEqual(field(),final);
  assert.equal(shed(),null);
  clear();
  assert.equal(shed()?.kind,'house');
  assert.equal(ground(x,z),city.y);
});

test('a mast collision 120 m above water downs the same turbine on a cold map without excavating the water',t=>{
  const group=new Group(),update=windFarm(group),[towers]=group.children;
  const [x,z]=windSites[0],game=createGame(0),actor=game.actors.get('a');
  const flight=()=>({pos:new Vector3(x,120,z),speed:240,time:5,play(){},
    forward:new Vector3(0,0,-1),right:new Vector3(1,0,0)});
  const f=flight(),m={online:true};
  t.after(resetWorld);
  assert.ok(coastalContact(f,m,.01));
  assert.match(f.failure,/wind turbine/);
  game.time=f.time;actor.pos=f.pos.toArray();
  assert.ok(game.state('a',{...state(actor.pos.slice()),speed:f.speed}));
  game.time=35;
  const frame=wire(game);
  assert.equal(frame.worldDamage[0].surface,'air');
  const bed=ground(x,z);
  for(let i=0;i<2;i++){
    resetWorld();
    matchWorld()(m,frame,0,()=>{},null,true);
    update(game.time,game.time);
    assert.equal(towers.count,windSites.length-1);
    assert.equal(ground(x,z),bed);
    assert.equal(coastalContact(flight(),m,.01),false);
  }
});

test('a slow but progressing damage download is not mistaken for a stalled flight',async t=>{
  const net=createMultiplayer(),encoder=new TextEncoder();
  let streams=0,finish;
  const room={code:'ABCDEF',match:3,phase:'playing',players:[],admin:'a',version:1};
  t.mock.method(globalThis,'fetch',async(url,{signal})=>{
    if(url.endsWith('/join'))return Response.json({room,id:'a',token:'sample'});
    if(url.endsWith('/leave'))return new Response(null,{status:204});
    streams++;
    return new Response(new ReadableStream({start(controller){
      const send=m=>controller.enqueue(encoder.encode(JSON.stringify(m)+'\n'));
      send({type:'world',match:3,offset:0,records:[{kind:'vessel',id:1,time:2}]});
      finish=()=>{
        send({type:'world',match:3,offset:1,records:[{kind:'vessel',id:2,time:3}]});
        send({frame:{match:3,time:200,actors:[],events:[],shots:[]}});
      };
      signal.addEventListener('abort',()=>controller.close());
    }}));
  });
  t.after(()=>net.leave());
  await net.join('Late',room.code);
  await t.waitFor(()=>assert.ok(finish));
  await new Promise(resolve=>setTimeout(resolve,2800));
  assert.equal(streams,1);
  assert.equal(net.frame,null);
  finish();
  await t.waitFor(()=>assert.equal(net.frame?.worldDamage.length,2));
});
