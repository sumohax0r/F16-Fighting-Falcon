// Real TCP connections, the same fetch stream and client used in the browser.
// Run with node --test tests/multiplayer.mjs. No third-party dependencies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {createMultiplayerServer} from '../server/index.mjs';
import {Match,relief} from '../server/simulation.mjs';

// Node 18 treats .js as CommonJS outside a module package. Read this
// standalone browser module verbatim instead of changing the game's package.
const source=await readFile(new URL('../dist/multiplayer-client.js',import.meta.url),'utf8');
const {createMultiplayer,scenarios,separations}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const terrain=relief(new URL('../dist/fjord.bin',import.meta.url));
async function eventually(predicate,description,ms=3500){
  const end=Date.now()+ms;
  while(!predicate()){
    if(Date.now()>end)assert.fail('Timed out waiting for '+description);
    await wait(25);
  }
}
async function setup(t,options={}){
  const server=createMultiplayerServer({ground:terrain,pressure:()=>({blocked:false}),...options});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port,base=url+'/multiplayer/';
  const clients=[],errors=[];
  function client(){
    const net=createMultiplayer({base,onError:e=>errors.push(e.message)});
    clients.push(net);return net;
  }
  const post=(path,body,token,headers)=>fetch(base+path,{method:'POST',body:JSON.stringify(body),headers:{
    'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers
  }});
  t.after(async()=>{
    await Promise.all(clients.map(c=>c.leave()));
    server.closeAllConnections?.();
    await new Promise(resolve=>server.close(resolve));
    assert.deepEqual(errors,[]);
  });
  return {client,post,base,url,server};
}
function plane(net){
  const {pos:[x,y,z],hdg,speed}=net.spawn();
  return {pos:{x,y,z},rot:{x:0,y:hdg?-1:0,z:0,w:hdg?0:1},speed,burner:0,gear:0};
}
const actor=(net,id=net.id)=>net.frame?.actors.find(a=>a.id===id);
const status=n=>error=>error.status===n;

test('private room discovery, admission, permissions and oldest-present succession',async t=>{
  const {client,post}=await setup(t),a=client(),b=client(),c=client();
  await assert.rejects(a.create('Pilot',{title:'   '}),status(400));
  await assert.rejects(a.create('Pilot',{title:'<b>Invalid</b>'}),status(400));
  await assert.rejects(a.create('Pilot',{title:'Demo',separation:99}),status(400));
  const room=await a.create('Pilot',{title:'North Shore',mode:'teams',private:true});
  const pin=a.pin;
  assert.match(pin,/^\d{4}$/);
  const [listed]=await b.list();
  assert.deepEqual(listed,{code:room.code,title:'North Shore',private:true,phase:'lobby',paused:false,count:1,
    mode:'teams',scenario:'low',separation:8000});
  await assert.rejects(b.join('Bee',room.code),status(403));
  await assert.rejects(b.join('Bee',room.code,'invalid'),status(403));
  await b.join('Bee',room.code.toLowerCase(),pin);
  await c.join('Cee',room.code,pin);
  assert.equal(b.pin,null);assert.equal(c.pin,null);
  await eventually(()=>a.room.players.length===3,'three players');
  assert.deepEqual(a.room.players.map(p=>p.team),['blue','red','blue']);
  await assert.rejects(b.configure({mode:'coop'}),status(403));
  await assert.rejects(b.move(a.id,'red'),status(403));
  await assert.rejects(c.start(),status(403));
  assert.equal((await post('start',{admin:a.id},a.id)).status,401);
  await a.move(b.id,'blue');
  await assert.rejects(a.start(),status(409));
  await a.move(c.id,'red');
  await a.configure({scenario:'sea',separation:8000});
  await eventually(()=>c.room.scenario==='sea','propagated scenario');
  await a.leave();assert.equal(a.pin,null);
  await eventually(()=>b.room.admin===b.id&&c.room.admin===b.id,'first handoff');
  assert.equal(b.pin,pin);assert.equal(c.pin,null);
  await b.start();
  await eventually(()=>c.room.phase==='playing'&&c.frame,'shared match');
  assert.deepEqual(await a.list(),[{...listed,phase:'playing',count:2,scenario:'sea',separation:8000}]);
  assert.equal(b.spawn().pos[2]-c.spawn().pos[2],8000);
  await assert.rejects(a.join('Back',room.code),status(403));
  const joined=await a.join('Back',room.code,pin);
  assert.equal(joined.phase,'playing');assert.equal(joined.match,b.room.match);
  assert.equal(joined.admin,b.id);assert.equal(a.pin,null);
  await eventually(()=>actor(b,a.id)&&actor(a,c.id),'live private admission');
  await a.leave();
  await assert.rejects(b.configure({separation:4000}),status(409));
  await assert.rejects(c.lobby(),status(403));
  await b.leave();
  await eventually(()=>c.room.admin===c.id&&c.room.phase==='lobby','second handoff and team recovery');
  assert.equal(c.pin,pin);
  await c.leave();
  assert.deepEqual(await a.list(),[{...listed,count:0,scenario:'sea'}]);
  await assert.rejects(a.join('New pilot',room.code),status(403));
  await a.join('New pilot',room.code,pin);
  assert.equal(a.room.admin,a.id);
  assert.equal(a.pin,pin);
  assert.equal(a.room.scenario,'sea');
});

test('vacant room remains joinable, resets its expiry on adoption and eventually releases capacity',async t=>{
  const {client}=await setup(t,{emptyMs:650});
  const a=client(),b=client();
  const room=await a.create('Lead',{title:'Delta'});
  await a.start();await a.leave();
  const [empty]=await b.list();
  assert.equal(empty.phase,'lobby');assert.equal(empty.count,0);
  await b.join('New lead',room.code);
  await wait(1250);
  assert.equal((await a.list())[0].count,1);assert.equal(b.room.admin,b.id);
  await b.leave();await wait(1350);
  assert.deepEqual(await a.list(),[]);
});

test('a private room enforces its PIN attempt limit before comparing further guesses',async t=>{
  const {client}=await setup(t),a=client(),b=client();
  await a.create('Alice',{title:'Restricted',private:true});
  const wrong=a.pin==='0000'?'0123':'0000';
  for(let i=0;i<5;i++)await assert.rejects(b.join('Other',a.room.code,wrong),status(403));
  await assert.rejects(b.join('Other',a.room.code,a.pin),status(429));
  assert.equal(a.room.players.length,1);
});

test('ten concurrent seats replicate all moving actors and share the same NPC formation',async t=>{
  const {client}=await setup(t),pilots=Array.from({length:11},client),a=pilots[0];
  await a.create('Alpha',{title:'Formation',scenario:'high',mode:'coop'});
  assert.equal(a.room.aiCount,0);
  assert.equal(a.room.aiRespawn,5);
  assert.equal(a.room.difficulty,1);
  const joins=await Promise.allSettled(pilots.slice(1).map((p,i)=>p.join('Test '+i,a.room.code)));
  assert.equal(joins.filter(x=>x.status==='fulfilled').length,9);
  assert.equal(joins.find(x=>x.status==='rejected').reason.status,409);
  const active=pilots.filter(p=>p.room);
  assert.deepEqual(await a.list(),[{code:a.room.code,title:'Formation',private:false,phase:'lobby',paused:false,
    count:10,mode:'coop',scenario:'high',separation:8000,difficulty:1}]);
  await a.start();
  await eventually(()=>active.every(p=>p.frame?.actors.length===20),'ten pilots and ten NPCs');
  for(const p of active){
    const f=plane(p);f.pos.x+=18;f.burner=.65;p.send(f);
  }
  await eventually(()=>active.every(p=>p.frame.actors.filter(a=>!a.npc).every(a=>a.burner===.65)),'replication to every client');
  for(const p of active){
    const view=p.sample();
    assert.ok(view.actors.filter(a=>a.npc).every(a=>a.team==='red'));
    assert.equal(new Set(view.actors.map(a=>a.id)).size,20);
    assert.equal(actor(a,p.id).pos[0],p.spawn().pos[0]+18);
    assert.ok(view.actors.every(a=>a.pos.every(Number.isFinite)&&Math.abs(Math.hypot(...a.rot)-1)<.001));
  }
  const bot=a.frame.actors.find(a=>a.npc),old=bot.pos[2];
  await eventually(()=>actor(a,bot.id).pos[2]!==old,'server NPC movement');
  await a.lobby();
  await eventually(()=>active.every(p=>p.room.phase==='lobby'&&!p.frame),'all pilots returned to lobby');
  await a.configure({aiCount:25,aiRespawn:120,separation:24000,difficulty:3});
  await eventually(()=>active.every(p=>p.room.aiCount===25&&p.room.aiRespawn===120&&p.room.difficulty===3),'manual settings on all ten clients');
  assert.equal((await a.list())[0].difficulty,3);
  await a.start();
  await eventually(()=>active.every(p=>p.frame?.actors.length===35),'ten pilots and 25 interceptors');
  for(const p of active){
    const {actors}=p.sample();
    assert.equal(new Set(actors.map(a=>a.id)).size,35);
    assert.equal(actors.filter(a=>a.npc&&a.team==='red'&&a.alive&&a.life===1).length,25);
    assert.equal(actors.filter(a=>!a.npc&&a.team==='blue').length,10);
  }
});

test('co-op settings reject invalid counts, delays and pilot difficulty on creation and configuration',async t=>{
  const {client}=await setup(t),lead=client(),wing=client();
  const invalid=[
    ...[-1,26,1.5,'4',true,null].map(aiCount=>({aiCount})),
    ...[-1,4,3.5,121,'5',false,null].map(aiRespawn=>({aiRespawn})),
    ...[-1,4,1.5,'2',true,null].map(difficulty=>({difficulty}))
  ];
  for(const fields of invalid)
    await assert.rejects(lead.create('Lead',{title:'Invalid',mode:'coop',...fields}),status(400));
  assert.deepEqual(await lead.list(),[]);
  const created=await lead.create('Lead',{title:'Patrol',aiCount:1,aiRespawn:0,difficulty:0});
  await wing.join('Wing',created.code);
  await eventually(()=>lead.room.players.length===2,'joined pilot');
  const version=lead.room.version;
  await assert.rejects(wing.configure({difficulty:3}),status(403));
  await assert.rejects(wing.configure({aiCount:25,aiRespawn:3}),status(403));
  for(const fields of invalid)
    await assert.rejects(lead.configure({scenario:'sea',...fields}),status(400));
  assert.equal(lead.room.version,version);
  await lead.configure({separation:16000});
  await eventually(()=>wing.room.separation===16000,'partial lobby update');
  assert.equal(wing.room.scenario,'low');
  assert.equal(wing.room.aiCount,1);
  assert.equal(wing.room.aiRespawn,0);
  assert.equal(wing.room.difficulty,0);
  await lead.configure({difficulty:2});
  await lead.start();
  await eventually(()=>wing.room.phase==='playing'&&wing.room.difficulty===2,'host-selected pilot difficulty at launch');
  await assert.rejects(lead.configure({difficulty:1}),status(409));
});

test('automatic co-op strength follows pilot count at launch and remains fixed through departures',async t=>{
  const {client}=await setup(t),lead=client(),wing=client();
  await lead.create('Lead',{title:'Patrol',aiCount:1,aiRespawn:0});
  await wing.join('Wing',lead.room.code);
  const bandits=()=>lead.frame?.actors.filter(p=>p.npc);
  await lead.start();
  await eventually(()=>bandits()?.length===1&&wing.frame?.actors.length===3,'one explicit opponent');
  await assert.rejects(lead.configure({aiCount:0}),status(409));
  await lead.lobby();
  await lead.configure({aiCount:0,aiRespawn:3});
  await lead.start();
  await eventually(()=>bandits()?.length===2&&wing.frame?.actors.length===4,'automatic opponents');
  const ids=bandits().map(p=>p.id);
  await wing.leave();
  await eventually(()=>lead.frame?.actors.length===3,'departed pilot removed');
  assert.deepEqual(bandits().map(p=>p.id),ids);
  await lead.lobby();
  await lead.start();
  await eventually(()=>bandits()?.length===1,'one opponent on the next solo launch');
  assert.equal(lead.room.aiRespawn,3);
});

test('only valid current-life samples are accepted, and one pilot cannot move another',async t=>{
  const {client,post}=await setup(t),owner=client();
  await owner.create('Host',{title:'Validation',mode:'teams',separation:2000});
  const data=await (await post('join',{name:'Robin',code:owner.room.code})).json();
  await owner.start();await eventually(()=>owner.frame,'first snapshot');
  const original=actor(owner,data.id).pos;
  const valid={match:owner.room.match,life:1,seq:1,pos:original,rot:[0,-1,0,0],gear:0,burner:0,speed:215,crashed:false};
  const state=change=>post('state',{...valid,...change},data.token);
  for(const bad of [{pos:[null,0,0]},{pos:[-22000,3000,14000]},{rot:[0,0,0,0]},{seq:-1},{speed:901},{gear:-1}])
    assert.equal((await state(bad)).status,400);
  assert.equal((await state({match:0})).status,409);
  const moved=[original[0]+21,...original.slice(1)];
  assert.equal((await state({id:owner.id,pos:moved,seq:3})).status,204);
  await state({seq:2});await state({seq:4,life:2});
  await eventually(()=>actor(owner,data.id).pos[0]===moved[0],'current pose');
  assert.equal(actor(owner).pos[0],owner.spawn().pos[0]);
  assert.equal((await post('leave',{},data.token)).status,204);
  assert.equal((await state({})).status,401);
});

test('team lock, missile flight and shared score are controlled by the server',async t=>{
  const {client}=await setup(t),a=client(),b=client();
  await a.create('Blue',{title:'Duel',mode:'teams',scenario:'sea',separation:2000});
  await b.join('Red',a.room.code);await a.start();
  await eventually(()=>a.frame&&b.frame,'duel');
  await assert.rejects(a.fire(b.id),status(409));
  const fa=plane(a),fb=plane(b);
  const timer=setInterval(()=>{a.send(fa,b.id);b.send(fb,a.id)},90);
  t.after(()=>clearInterval(timer));
  await eventually(()=>actor(a).lock===1,'lock');
  await assert.rejects(a.fire(a.id),status(409));
  await a.fire(b.id);await assert.rejects(a.fire(b.id),status(409));
  await eventually(()=>a.frame.shots.length&&b.frame.shots.length,'shared launch');
  assert.equal(a.frame.shots[0].from,a.id);
  await eventually(()=>actor(a).kills===1&&!actor(b).alive,'shared tag');
  assert.deepEqual(b.frame.scores,{blue:1,red:0});
  assert.equal(actor(b).deaths,1);
  assert.ok(b.frame.events.some(e=>e.type==='kill'&&e.to===b.id));
});

test('live streams keep idle seats, a transient disconnect reconnects and expired seats transfer',async t=>{
  const {client,post,base}=await setup(t,{graceMs:220});
  const raw=await (await post('create',{name:'Host',title:'Heartbeat',private:true})).json();
  const connect=()=>fetch(base+'stream',{headers:{Authorization:'Bearer '+raw.token}});
  const stream=await connect(),guest=client();
  await guest.join('Guest',raw.room.code,raw.pin);
  await wait(800);assert.equal(guest.room.admin,raw.id);
  await stream.body.cancel();
  const again=await connect();
  await wait(750);assert.equal(guest.room.admin,raw.id);
  await again.body.cancel();
  await eventually(()=>guest.room.admin===guest.id,'graceful takeover');
  assert.equal(guest.pin,raw.pin);
  assert.equal((await connect()).status,401);
});

test('static mode exposes the game only, with bounded same-origin commands',async t=>{
  const {url,base,post}=await setup(t,{serveStatic:true});
  assert.equal((await fetch(url+'/')).status,200);
  const script=await fetch(url+'/multiplayer-client.js');
  assert.equal(script.status,200);assert.match(script.headers.get('content-type'),/javascript/);
  const manifest=await fetch(url+'/falcon.webmanifest');
  assert.equal(manifest.headers.get('content-type'),'application/manifest+json');
  assert.equal((await manifest.json()).display,'standalone');
  for(const path of ['/server/index.mjs','/tests/multiplayer.mjs','/.git/config','/multiplayer/other','/foo','/%2e%2e%2fserver/index.mjs'])
    assert.equal((await fetch(url+path)).status,404);
  assert.equal((await fetch(base+'stream')).status,401);
  assert.equal((await post('create',{name:'Pilot',title:'Room'},null,{Origin:'https://unrelated.invalid'})).status,403);
  assert.equal((await post('create',{title:'x'.repeat(2200)})).status,413);
  assert.equal((await post('create',{},null,{'Content-Type':'text/plain'})).status,415);
});

test('all formations have distinct airborne spawns; stale lives and repeated crashes cannot score',()=>{
  for(const scenario of Object.keys(scenarios))for(const separation of separations){
    const players=new Map(Array.from({length:10},(_,i)=>[String(i),{id:String(i),name:'Jet '+i,team:'blue'}]));
    const game=new Match({match:1,players,mode:'coop',scenario,separation},terrain);
    const actors=game.frame().actors;
    assert.equal(new Set(actors.map(a=>a.pos.join(','))).size,actors.length);
    for(const {pos:[x,y,z]} of actors)assert.ok(y>terrain(x,z)+200);
    const a=actors[0],crash={...a,seq:1,crashed:true};
    assert.ok(game.state(a.id,crash));
    assert.ok(game.state(a.id,{...crash,seq:2}));
    for(let i=0;i<110;i++)game.step(.05);
    assert.ok(game.state(a.id,{...crash,seq:3}));
    assert.equal(game.frame().actors[0].life,2);
    assert.equal(game.frame().actors[0].deaths,1);
    assert.equal(game.frame().actors[0].alive,true);
  }
});

test('browser clients reconnect after a broken transport without duplicating either seat',async t=>{
  const {client,server}=await setup(t,{graceMs:3000});
  const host=client(),guest=client();
  await host.create('Host',{title:'Crosswind',private:true});
  await guest.join('Guest',host.room.code,host.pin);
  await eventually(()=>host.room.players.length===2,'guest admission');
  const admin=host.id,second=guest.id;
  server.closeAllConnections();
  await wait(700);
  await host.configure({scenario:'high',mode:'teams'});
  await eventually(()=>guest.room.scenario==='high','automatic reconnection');
  assert.equal(guest.room.admin,admin);
  assert.deepEqual(host.room.players.map(p=>p.id),[admin,second]);
  assert.equal(guest.pin,null);
  await host.start();
  await eventually(()=>guest.frame&&host.frame,'start after reconnection');
  assert.equal(guest.frame.actors.length,2);
});

test('movement credit covers lost updates and cannot be banked for later jumps',()=>{
  const players=new Map([['A',{id:'A',name:'Pilot',team:'blue'}]]);
  const game=new Match({match:1,players,mode:'teams',scenario:'high',separation:4000},terrain);
  const [a]=game.frame().actors;
  const pose=(seq,d)=>({...a,pos:[a.pos[0],a.pos[1],a.pos[2]-d],seq,crashed:false});
  assert.ok(game.state(a.id,pose(1,0)));
  for(let i=0;i<240;i++)game.step(.05);
  assert.ok(game.state(a.id,pose(2,3600)));
  assert.equal(game.state(a.id,pose(3,5000)),false);
  for(let i=1;i<=80;i++){
    game.step(.1);
    assert.ok(game.state(a.id,pose(3+i,3600)));
  }
  assert.equal(game.state(a.id,pose(90,5000)),false);
});

test('long sorties continue over open ocean beyond the single terrain survey',()=>{
  assert.equal(terrain(2000,0),35);
  assert.equal(terrain(2000,-960),35);
  assert.equal(terrain(-33000,5000),0);
  assert.ok(terrain(20000,-5000)>1500);
  for(const dx of [-102400,0,102400])for(const dz of [-102400,0,102400]){
    if(dx||dz)assert.equal(terrain(20000+dx,-5000+dz),0);
  }
  const players=new Map([['A',{id:'A',name:'Pilot',team:'blue'}]]);
  const game=new Match({match:1,players,mode:'teams',scenario:'high',separation:4000},terrain);
  const [a]=game.frame().actors;
  assert.equal(game.state(a.id,{...a,seq:1,speed:791,crashed:false}),false);
  for(let seq=1;seq<=3000;seq++){
    game.step(.05);
    const pos=[a.pos[0],a.pos[1],a.pos[2]-seq*39.5];
    assert.ok(game.state(a.id,{...a,pos,seq,speed:790,crashed:false}));
  }
  assert.ok(game.frame().actors[0].pos[2]<-102400);
});

test('standalone CLI starts, serves the game and exits with live pilots', {timeout:12000},async t=>{
  const child=spawn(process.execPath,['server/index.mjs','--static'],{
    cwd:new URL('../',import.meta.url),env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']
  });
  t.after(()=>{if(child.exitCode===null&&!child.signalCode)child.kill('SIGKILL')});
  const [line]=await once(child.stdout,'data');
  const base=String(line).match(/http:\/\/127\.0\.0\.1:\d+\/multiplayer\//)?.[0];
  assert.ok(base);
  assert.deepEqual(await (await fetch(base+'health')).json(),{ok:true});
  assert.equal((await fetch(new URL('/',base))).status,200);
  const result=await fetch(base+'create',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:'Pilot',title:'VM service test'})});
  const {token}=await result.json();
  const stream=await fetch(base+'stream',{headers:{Authorization:'Bearer '+token}});
  assert.equal(stream.status,200);
  const exited=once(child,'exit');
  child.kill('SIGTERM');
  assert.deepEqual(await exited,[0,null]);
  await stream.body.cancel().catch(()=>{});
});

for(const mode of ['dogfight','hill'])test(mode+' host setup, shared final frame and new match',async t=>{
  const {client}=await setup(t),host=client(),guest=client();
  const room=await host.create('North',{title:'Flight',scenario:'sea',separation:2000,mode});
  await assert.rejects(host.start(),status(409));
  await guest.join('South',room.code);
  await eventually(()=>host.room.players.length===2,'second pilot');
  assert.equal(host.room.players[1].team,'red');
  await host.move(guest.id,'blue');
  await assert.rejects(host.start(),status(409));
  await host.move(guest.id,'red');
  await host.configure({mode:'coop'});
  await host.configure({mode});
  // Full scoring runs in air-contest.mjs. Start the wire test at match
  // point so both clients can play through the final second or missile.
  const step=Match.prototype.step;
  t.mock.method(Match.prototype,'step',function(dt){
    if(this.match===1&&!this.time){
      this.scores.blue=this.contest.limit-1;
      if(mode==='hill')this.contest.seconds.blue=this.scores.blue;
    }
    return step.call(this,dt);
  });
  await host.start();
  await eventually(()=>host.frame&&guest.frame,'both aircraft');
  assert.equal(host.frame.contest.mode,mode);
  assert.equal(host.frame.actors.length,2);
  const blue=plane(host),red=plane(guest);
  if(mode==='hill')guest.send(red);
  const timer=setInterval(()=>{
    host.send(blue);
    if(mode==='dogfight')guest.send(red);
  },90);
  try{
    if(mode==='dogfight'){
      await eventually(()=>actor(host).lock===1,'lock on red');
      await host.fire(guest.id);
    }
    await eventually(()=>host.frame.won&&guest.frame.won,'shared victory');
    assert.equal(host.frame.contest.winner,'blue');
    assert.deepEqual(host.frame,guest.frame);
    assert.equal(host.frame.scores.blue,mode==='hill'?60:5);
  }finally{clearInterval(timer)}
  await host.lobby();
  await host.start();
  await eventually(()=>guest.frame?.match===2,'restart');
  assert.deepEqual(guest.frame.scores,{blue:0,red:0});
  assert.equal(guest.frame.contest.winner,null);
});
