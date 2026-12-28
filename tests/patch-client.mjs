import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {patchNotice,updateCopy,watchUpdates} from '../dist/patch-client.js';
import {createMultiplayer} from '../dist/multiplayer-client.js';

const live={phase:'ready',current:'r1',next:'',players:0,matches:0};
const queued={phase:'draining',current:'r1',next:'r2',players:6,matches:2};
const installing={...queued,phase:'applying',players:0,matches:0};
const released={...live,current:'r2'};
function tab(){
  const win=new EventTarget(),requests=[],changes=[],reloads=[],timers=new Map(),doc=new EventTarget();
  doc.hidden=false;
  let counter=0;
  const location={href:'https://game.invalid/?orientation=right#join=ABC123',replace:href=>reloads.push(href)};
  Object.assign(win,{document:doc,location,
    setTimeout(fn,ms){timers.set(++counter,{fn,ms});return counter},
    clearTimeout(id){timers.delete(id)},
    fetch:(url,opts)=>new Promise((resolve,reject)=>requests.push({url,opts,
      reply:data=>resolve(Response.json(data)),fail:()=>reject(Error('offline'))}))
  });
  return {win,requests,changes,reloads,timers,
    watch:()=>watchUpdates('r1',copy=>changes.push(copy),{win}),
    wake(){assert.equal(timers.size,1);const [{fn,ms}]=timers.values();fn();return ms}};
}
test('a queued patch survives an outage and offers one voluntary, fresh navigation after activation',async()=>{
  const t=tab(),client=t.watch();
  assert.equal(t.requests[0].url,'/multiplayer/update');
  assert.deepEqual([t.requests[0].opts.cache,t.requests[0].opts.credentials,t.requests[0].opts.redirect],
    ['no-store','omit','error']);
  t.requests[0].reply(live);await settle();
  assert.equal(client.blocked,false);
  assert.equal(updateCopy(client.state),null);
  assert.equal(t.wake(),15000);
  t.requests[1].reply(queued);await settle();
  assert.ok(client.blocked&&!client.stale);
  assert.match(updateCopy(client.state).detail,/2 matches/);
  assert.match(updateCopy(client.state,{flight:true,online:true}).detail,/Finish this match/);
  assert.match(updateCopy(client.state,{flight:true}).detail,/Finish your flight/);
  client.reload();
  assert.equal(t.wake(),3000);
  t.requests[2].fail();await settle();
  assert.ok(client.blocked);
  assert.equal(t.wake(),3000);
  t.requests[3].reply(installing);await settle();
  assert.equal(updateCopy(client.state).reload,undefined);
  t.wake();t.requests[4].reply(released);await settle();
  assert.ok(client.blocked&&client.stale);
  assert.equal(updateCopy(client.state,{flight:true}).reload,undefined);
  assert.equal(updateCopy(client.state).reload,true);
  assert.equal(t.reloads.length,0);
  client.reload();
  const url=new URL(t.reloads[0]);
  assert.equal(url.searchParams.get('build'),'r2');
  assert.ok(url.searchParams.has('reload'));
  assert.equal(url.searchParams.get('orientation'),'right');
  assert.equal(url.hash,'#join=ABC123');
  assert.equal(t.reloads.length,1);
  client.close();
  assert.equal(t.timers.size,0);
});
test('a push beats a slow poll, and cancellation or rollback reopens an unchanged build',async()=>{
  const t=tab(),client=t.watch();
  client.receive(queued);
  t.requests[0].reply(live);await settle();
  assert.equal(client.state.phase,'draining');
  client.receive({...queued,next:'<b>unsafe</b>'});
  client.receive({...queued,phase:'surprise'});
  client.receive({...queued,matches:-1});
  assert.equal(t.changes.length,1);
  client.receive(live);
  assert.ok(!client.stale&&!client.blocked);
  client.receive(released);assert.ok(client.stale);
  client.receive(live);client.reload();
  assert.equal(t.reloads.length,0);
  assert.equal(client.blocked,false);
  client.close();
});
test('offline, hidden and restored pages skip polling or retry without a false lockout',async()=>{
  const t=tab(),client=t.watch();
  t.requests[0].fail();await settle();assert.equal(client.blocked,false);
  assert.equal(t.wake(),60000);
  t.requests[1].reply({page:'static host'});await settle();
  assert.ok(!client.blocked);
  const doc=t.win.document;
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(t.timers.size,0);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));
  t.requests[2].reply(queued);await settle();
  assert.ok(client.blocked);
  t.win.dispatchEvent(new Event('online'));
  t.requests[3].reply(live);await settle();
  assert.equal(client.blocked,false);
  client.close();
  t.win.dispatchEvent(new Event('pageshow'));
  assert.equal(t.requests.length,4);
});
test('new admissions carry page build and respect streamed or rejected patch status, existing matches keep working',async t=>{
  const page=tab(),updates=page.watch(),calls=[];
  page.requests[0].reply(live);await settle();
  const net=createMultiplayer({updates});
  let stream;
  const room={code:'ABC123',phase:'lobby',version:1,match:0,players:[{id:'one',team:'blue'}]};
  const started={...room,phase:'playing',version:2,match:1};
  const ticket={token:'q_'+'z'.repeat(32),ready:true};
  const push=data=>stream.enqueue(new TextEncoder().encode(JSON.stringify({type:'update',...data})+'\n'));
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const what=url.split('/').at(-1);
    calls.push([what,opts.headers['X-Falcon-Build']]);
    if(what==='join')return Response.json({error:'Update pending',update:queued},{status:503});
    if(what==='create')return Response.json({queue:ticket},{status:202});
    if(what==='claim')return Response.json({room,token:'t',id:'one'});
    if(what==='stream')return new Response(new ReadableStream({start(c){
      stream=c;opts.signal.addEventListener('abort',()=>c.close());
    }}));
    if(what==='start')return Response.json({room:started});
    if(what==='lobby')return Response.json({room:{...room,version:3,match:1}});
    return new Response(null,{status:204});
  });
  try{
    await assert.rejects(net.join('A','ABC123'),/Update pending/);
    await assert.rejects(net.create('A'),/paused/);
    assert.equal(calls.length,1);
    updates.receive(live);await net.create('A');
    await net.claim();await settle();
    push(queued);await settle();
    await assert.rejects(net.start(),/paused/);
    push(live);await settle();
    await net.start();assert.equal(net.room.phase,'playing');
    push(queued);await settle();
    await net.chat('Still flying');
    // Patch notices keep matches live, but cannot double as a target update.
    await assert.rejects(net.fire('other'),{status:409});
    stream.enqueue(new TextEncoder().encode(JSON.stringify({frame:{match:1,time:1,actors:[
      {id:'one',team:'blue',target:'other',alive:true},{id:'other',team:'red',alive:true}
    ]}})+'\n'));
    await settle();
    await net.fire('other');
    await net.lobby();
    assert.equal(net.room.phase,'lobby');
    await assert.rejects(net.start(),/paused/);
    await net.leave();
    assert.deepEqual(calls.filter(([,id])=>id),[['join','r1'],['create','r1'],['claim','r1'],['start','r1']]);
    assert.deepEqual(calls.map(([key])=>key),['join','create','claim','stream','start','chat','fire','lobby','leave']);
  }finally{await net.leave();updates.close()}
});
test('reload button is absent in flight and the lobby restores only controls it locked',async()=>{
  const t=tab(),doc=t.win.document,parts={strong:{},span:{},button:{}};
  const notice={querySelector:key=>parts[key]};
  const mount={prepend:n=>n.parentNode=mount};
  const buttons=[{dataset:{},disabled:false},{dataset:{},disabled:true}];
  const nodes={shade:{hidden:true},roomPanel:{querySelectorAll:()=>buttons,prepend:n=>n.parentNode=nodes.roomPanel}};
  Object.assign(doc,{createElement:()=>notice,body:mount,getElementById:id=>nodes[id]});
  const updates=patchNotice('r1',{win:t.win});
  updates.show({flight:true,online:true});
  updates.receive(queued);
  assert.equal(notice.parentNode,mount);
  assert.equal(notice.hidden,false);
  assert.equal(parts.button.hidden,true);
  nodes.shade.hidden=false;updates.show({});
  assert.equal(notice.parentNode,nodes.roomPanel);
  assert.ok(buttons.every(b=>b.disabled));
  updates.receive(live);
  assert.equal(notice.hidden,true);
  assert.deepEqual(buttons.map(b=>b.disabled),[false,true]);
  updates.receive(released);
  assert.equal(parts.button.hidden,false);
  parts.button.onclick({stopPropagation(){}});
  assert.equal(t.reloads.length,1);
  updates.close();
});
