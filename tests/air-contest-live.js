// Optional real-time smoke test (~75 s). Run node --test tests/air-contest-live.js.
// Stage in a temporary store and exercise the staged service and browser
// modules on loopback. No live operator, public listener or production state.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {stage} from '../tools/patch.mjs';

async function until(condition,timeout=5000){
  const deadline=Date.now()+timeout;
  while(!condition()){
    assert.ok(Date.now()<deadline,'Timeout waiting for '+condition.toString());
    await wait(40);
  }
}

test('staged browser and room complete both air contests from zero and return to lobby',async t=>{
  const root=mkdtempSync(join(tmpdir(),'falcon-air-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const build='local-air-contest';
  const runtime=stage(root,build,fileURLToPath(new URL('../',import.meta.url)));
  const load=name=>import(pathToFileURL(join(runtime,name)));
  const {createMultiplayerServer}=await load('server/index.mjs');
  const server=createMultiplayerServer({serveStatic:true,pressure:()=>({blocked:false}),patchFile:null});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const base=origin+'/multiplayer/';
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(done=>server.close(done));
  });
  const html=await (await fetch(origin)).text(),marker=html.match(/name="falcon-build" content="([^"]+)"/)[1];
  assert.equal(marker,build);
  for(const name of ['air-contest','battle-hud','formation','lobby','multiplayer-client','room-events']){
    assert.equal((await fetch(origin+'/'+name+'.js')).status,200,name);
  }
  globalThis.document={querySelector:()=>({content:marker})};
  const {createMultiplayer}=await load('dist/multiplayer-client.js');
  const {roomEvents}=await load('dist/room-events.js');
  delete globalThis.document;
  async function run(mode){
    const errors=[];
    function pilot(){
      const log=[],events=roomEvents((name,fields)=>log.push({name,...fields}));
      const net=createMultiplayer({base,onRoom:(room,how)=>events.room(room,net.id,how,false),
        onFrame:events.frame,onError:e=>errors.push(e.message),onExit:events.exit});
      return {net,log};
    }
    const {net:a,log:lead}=pilot(),{net:b,log:guest}=pilot();
    let timer;
    try{
      const room=await a.create('North',{title:mode,mode,scenario:'sea',separation:mode==='hill'?8000:2000});
      await b.join('South',room.code);
      await until(()=>a.room.players.length===2);
      await a.start();
      await until(()=>a.frame&&b.frame);
      assert.deepEqual(a.frame.scores,{blue:0,red:0});
      const plane=net=>{
        const {pos:[x,y,z],hdg,speed}=net.spawn();
        return {pos:{x,y,z},rot:{x:0,y:hdg?-1:0,z:0,w:hdg?0:1},speed};
      };
      const blue=plane(a),red=plane(b);
      timer=setInterval(()=>{
        if(mode==='hill'&&blue.pos.z>5000)blue.pos.z-=20;
        a.send(blue);b.send(red);
      },100);
      if(mode==='dogfight'){
        for(let i=1;i<=5;i++){
          await until(()=>a.frame.actors.some(p=>p.id===a.id&&p.lock===1&&!p.cooldown&&p.ammo>0)&&
            a.frame.actors.some(p=>p.id===b.id&&p.alive),22000);
          await a.fire(b.id);
          await until(()=>a.frame.scores.blue===i);
          t.diagnostic('Team Dogfight • '+i+' / 5');
        }
      }else{
        await until(()=>a.frame.scores.blue>=1,12000);
        assert.equal(a.frame.contest.control,'blue');
      }
      await until(()=>a.frame.won&&b.frame.won,74000);
      clearInterval(timer);
      assert.deepEqual(a.frame,b.frame);
      assert.equal(a.frame.contest.winner,'blue');
      assert.deepEqual(a.frame.scores,{blue:mode==='hill'?60:5,red:0});
      await until(()=>a.room.phase==='lobby'&&b.room.phase==='lobby',11000);
      for(const [log,result] of [[lead,'victory'],[guest,'defeat']]){
        const final=log.filter(e=>e.name==='room_round_end');
        assert.equal(final.length,1);
        assert.equal(final[0].room_mode,mode);
        assert.equal(final[0].room_result,result);
      }
      assert.deepEqual(errors,[]);
      t.diagnostic(mode+' • victory and defeat recorded, both pilots returned to the lobby');
    }finally{clearInterval(timer);await Promise.all([a.leave(),b.leave()])}
  }
  const matches=await Promise.allSettled(['dogfight','hill'].map(run));
  for(const match of matches)if(match.status==='rejected')throw match.reason;
});
