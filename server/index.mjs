// Node 24, built-in modules only. Single-process, in-memory room ownership.
import {createServer} from 'node:http';
import {randomBytes,randomInt} from 'node:crypto';
import {isIP} from 'node:net';
import {createReadStream,readdirSync,statSync,realpathSync,existsSync} from 'node:fs';
import {join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modes} from '../dist/air-contest.js';
import {difficultyNames} from '../dist/difficulty.js';
import {relief,Match,scenarios,separations,aiRespawns,maxAI,maxPilots} from './simulation.mjs';
import {createCapacity} from './capacity.mjs';
import {createAdmission} from './admission.mjs';
import {frameLine} from './frames.mjs';
import {visitor,moderation} from './moderation.mjs';
import {createPresenceTracker} from './presence.mjs';
import {createUpdates} from './updates.mjs';

const validName=/^[\p{L}\p{M}\p{N} ._'’-]+$/u;
const token=(length=24)=>randomBytes(length).toString('base64url');
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code=()=>Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('');
const failure=(status,message)=>{throw Object.assign(new Error(message),{status})};
const check=(value,message='Invalid room request')=>{if(!value)failure(400,message)};
function label(text,max,what){
  check(typeof text==='string'&&text.trim().length&&text.trim().length<=max&&validName.test(text.trim()),
    'Enter a '+what+' using 1–'+max+' letters, numbers or simple punctuation');
  return text.trim();
}
function configuration(update,previous={}){
  const {mode=previous.mode??'coop',scenario=previous.scenario??'low',separation=previous.separation??8000}=update;
  check(typeof mode==='string'&&Object.hasOwn(modes,mode),'Choose a game mode');
  check(typeof scenario==='string'&&Object.hasOwn(scenarios,scenario),'Unknown scenario');
  check(separations.includes(separation),'Invalid starting separation');
  const {aiCount=previous.aiCount??0,aiRespawn=previous.aiRespawn??5,difficulty=previous.difficulty??1}=update;
  check(Number.isInteger(aiCount)&&aiCount>=0&&aiCount<=maxAI,'Select automatic or 1–25 interceptors');
  check(aiRespawns.includes(aiRespawn),'Choose an interceptor respawn interval');
  check(Number.isInteger(difficulty)&&difficulty>=0&&difficulty<difficultyNames.length,'Choose a pilot difficulty');
  return {mode,scenario,separation,aiCount,aiRespawn,difficulty};
}
async function read(req,limit=2048){
  if(req.headers['content-type']?.split(';')[0]!=='application/json')failure(415,'Expected JSON');
  if(Number(req.headers['content-length'])>limit)failure(413,'Request too large');
  const chunks=[];
  let length=0;
  for await(const bytes of req){
    length+=bytes.length;
    if(length>limit)failure(413,'Request too large');
    chunks.push(bytes);
  }
  let data;
  try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{failure(400,'Invalid JSON')}
  check(data&&typeof data==='object'&&!Array.isArray(data));
  return data;
}
function json(res,status,data){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(data?JSON.stringify(data):undefined);
}

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css',
  '.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2',
  '.webmanifest':'application/manifest+json',
  '.bin':'application/octet-stream','.mp3':'audio/mpeg','.txt':'text/plain'};
function files(dir,prefix='',out=new Map()){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    if(entry.name.startsWith('.'))continue;
    const path=join(dir,entry.name),key=prefix+'/'+encodeURIComponent(entry.name);
    if(entry.isDirectory())files(path,key,out);
    else if(entry.isFile()&&Object.hasOwn(types,extname(path)))out.set(key,path);
  }
  return out;
}
let survey;
export function createMultiplayerServer({
  serveStatic=false,dist=fileURLToPath(new URL('../dist/',import.meta.url)),graceMs=15000,maxRooms=32,
  trustProxy=false,origin='',ground=null,pressure=null,admission={},
  registry,admin:auth,region=()=>'XX',health,emptyMs=35000,
  buildId,patchFile=process.env.FALCON_PATCH_FILE
}={}){
  ground??=(survey??=relief(join(dist,'fjord.bin')));
  const site=serveStatic?files(dist):new Map();
  const rooms=new Map(),sessions=new Map(),limits=new Map();
  const updates=createUpdates({rooms,dist,buildId,patchFile});
  const presence=createPresenceTracker();
  const monitor=pressure?null:createCapacity();
  const capacity=pressure??(()=>monitor.sample());
  const roomLimit=()=>registry?.getLimit()??maxRooms;
  const gate=createAdmission({pressure:()=>updates.pending()!==''?{blocked:true}:capacity(),
    full:()=>rooms.size>=roomLimit(),open:openRoom},admission);
  const service=moderation({registry,auth,rooms,remove,closeRoom,write,read,json,limit,
    pressure:()=>({presence:presence.counts(),update:updates.status(),capacity:{...capacity(),maxRooms:roomLimit(),queued:gate.queued},health:health?.sample()??{networkAvailable:false}})});
  // Fixed-size keys, no arbitrary request strings retained.
  function limit(key,count,period=60000){
    let row=limits.get(key);
    if(!row||row.until<=Date.now()){
      if(!row&&limits.size>=4096)failure(429,'Service busy. Try again shortly');
      limits.set(key,row={until:Date.now()+period,count:0});
    }
    if(++row.count>count)failure(429,'Too many attempts. Try again shortly');
  }
  // Keep discovery independent of authenticated snapshots. A private room
  // can be found without exposing its roster, flight positions or admin.
  function listing(r){
    const {code,title,phase,mode,scenario,separation}=r;
    return {code,title,phase,paused:!!r.game?.paused,mode,scenario,separation,private:!!r.pin,count:r.players.size,
      ...(r.game?.won&&{won:true}),...(mode==='coop'&&{difficulty:r.difficulty})};
  }
  function describe(r){
    const {admin,version,match,aiCount,aiRespawn,difficulty}=r;
    return {...listing(r),admin,version,match,aiCount,aiRespawn,difficulty,
      players:Array.from(r.players.values(),p=>{
        const entry={id:p.id,name:p.name,team:p.team};
        if(r.game)entry.spawn=r.game.actors.get(p.id).spawn;
        return entry;
      })};
  }
  function snapshot(p){
    const data={room:describe(p.room)};
    if(p.id===p.room.admin&&p.room.pin)data.pin=p.room.pin;
    return data;
  }
  function write(p,line,important=false){
    const res=p.stream;
    if(!res||res.destroyed)return;
    // Never enqueue an unbounded history for a slow observer.
    if(res.writableNeedDrain){
      if(important)p.refresh=true;
      return;
    }
    if(!res.write(line))p.stalled=Date.now();
    return true; // write(false) accepted these bytes, then requested a pause.
  }
  // Ordered NDJSON preserves the damage prefix across dropped pose frames.
  // Restart at zero on a new connection or match. Only advance the cursor
  // after Node accepted the bytes, even for a frozen or completed match.
  function syncDamage(p,game){
    if(!p.world)return true;
    if(p.worldMatch!==game.match){
      p.worldMatch=game.match;
      p.worldOffset=0;
    }
    const history=game.damage.records;
    while(p.worldOffset<history.length){
      const offset=p.worldOffset,records=history.slice(offset,offset+64);
      const line=JSON.stringify({type:'world',match:game.match,offset,records})+'\n';
      if(!write(p,line,true))return false;
      p.worldOffset+=records.length;
    }
    return true;
  }
  function syncRoom(p,initial=false){
    if(!write(p,JSON.stringify(snapshot(p))+'\n',true))return;
    // Send initial chat and any queued patch before the potentially long
    // damage prefix. A slow reader picks up the next item on drain.
    if(p.intro)while(p.intro.length){
      if(!write(p,p.intro[0],true))return;
      p.intro.shift();
    }
    // A frozen match sends no periodic frames. Send its exact final pose
    // on pause, reconnect, roster change and recovery from backpressure.
    const game=p.room.game;
    if(game&&(initial||game.paused)&&syncDamage(p,game))
      write(p,frameLine(game.frame(!p.world),p.compact),true);
  }
  function publish(room){
    room.version++;
    for(const p of room.players.values())if(p.stream)syncRoom(p);
  }
  // An immediate notice on connected streams supplements the browser's
  // status poll. Never enqueue duplicate frames for backpressured streams.
  const updateLine=update=>JSON.stringify({type:'update',...update})+'\n';
  let lastNotice='';
  function notice(){
    const update=updates.status();
    const line=update.phase==='ready'?'':updateLine(update);
    if(line===lastNotice)return;
    lastNotice=line;
    const message=line||updateLine(update);
    for(const p of sessions.values())if(p.stream)write(p,message);
  }
  function stream(p,res,compact,world){
    p.stream?.end();
    health?.event('open');
    p.stream=res;p.compact=compact;p.world=world;p.worldMatch=null;p.stalled=0;p.refresh=false;
    res.writeHead(200,{'Content-Type':'application/x-ndjson','X-Accel-Buffering':'no',
      'Cache-Control':'private, no-cache, no-store, no-transform'});
    res.once('close',()=>{
      if(p.stream===res){health?.event('disconnect');p.stream=null;p.expires=Date.now()+graceMs}
    });
    res.on('drain',()=>{
      if(p.stream!==res)return;
      p.stalled=0;
      if(p.refresh){p.refresh=false;syncRoom(p,true)}
    });
    p.intro=[];
    if(registry)p.intro.push(JSON.stringify({type:'history',messages:registry.history(p.room.code,32,p.team)})+'\n');
    if(updates.enabled){
      const update=updates.status();
      if(update.phase!=='ready')p.intro.push(updateLine(update));
    }
    syncRoom(p,true);
  }
  function closeRoom(r,reason){
    if(!rooms.delete(r.code))return;
    registry?.closeRoom(r,reason);
  }
  function remove(p,reason='Left'){
    const r=p.room;
    const stream=p.stream;p.stream=null;
    if(reason!=='Left'&&stream)stream.end(JSON.stringify({type:'removed',message:reason})+'\n');
    else stream?.end();
    sessions.delete(p.key);r.players.delete(p.id);
    registry?.leave(r,p,reason);
    if(!r.players.size){
      // An empty lobby retains its code, PIN and setup but no active
      // simulation or host credential. Explicit moderator removals win.
      if(emptyMs>0&&(reason==='Left'||reason==='Disconnected')){
        r.game=null;r.phase='lobby';r.admin=null;r.emptyUntil=Date.now()+emptyMs;
      }else closeRoom(r,reason);
      return;
    }
    // Map iteration preserves actual join order, including same-tick joins.
    if(r.admin===p.id)r.admin=r.players.keys().next().value;
    r.game?.remove(p.id);
    if(r.game&&r.mode!=='coop'&&new Set([...r.players.values()].map(q=>q.team)).size<2){
      r.phase='lobby';r.game=null;
    }
    publish(r);
  }
  function seat(room,name,identity){
    if(room.players.size>=maxPilots)failure(409,'This room is full');
    const members=Array.from(room.players.values());
    if(members.some(p=>p.name.toLowerCase()===name.toLowerCase()))failure(409,'That pilot name is already in use');
    const blue=members.filter(p=>p.team==='blue').length;
    const team=room.mode!=='coop'&&blue>members.length-blue?'red':'blue';
    const p={id:token(8),key:token(),room,name,team,identity,stream:null,expires:Date.now()+graceMs};
    // Every published pilot in a live match needs a spawn, including on
    // paused streams. Roll back the aircraft if recording the visit fails.
    if(room.game&&!room.game.addPilot(p))
      failure(409,room.game.won?'Match over. Join when the lobby reopens.':'Unable to join this match. Try again.');
    try{registry?.join(room,p,identity)}
    catch(error){room.game?.remove(p.id);throw error}
    room.emptyUntil=0;
    room.players.set(p.id,p);sessions.set(p.key,p);room.admin??=p.id;
    publish(room);
    return {...snapshot(p),id:p.id,token:p.key};
  }
  function allowed(identity,name,title){
    if(!registry)return;
    if(registry.check(identity)||title&&registry.check({title}))failure(403,'Access restricted by a moderator.');
    if(registry.blocked(name)||title&&registry.blocked(title))failure(400,'Blocked by room moderation.');
  }
  function openRoom({name,private:locked,identity,...draft}){
    allowed(identity,name,draft.title);
    const room={...draft,phase:'lobby',pin:locked?String(randomInt(10000)).padStart(4,'0'):null,
      version:0,match:0,players:new Map(),game:null};
    do{room.code=code()}while(rooms.has(room.code));
    registry?.openRoom(room);
    rooms.set(room.code,room);
    try{return seat(room,name,identity)}
    catch(error){rooms.delete(room.code);registry?.closeRoom(room,'Admission cancelled');throw error}
  }
  function access(action,b,ip,identity){
    const name=label(b.name,20,'pilot name');
    if(action==='create'){
      limit('create:'+ip,24);
      const title=label(b.title,32,'room name');
      check(b.private===undefined||typeof b.private==='boolean');
      allowed(identity,name,title);
      return gate.create({...configuration(b),name,title,private:!!b.private,identity});
    }
    limit('join:'+ip,100);
    const room=rooms.get(b.code);
    if(!room)failure(404,'Room not found');
    if(room.pin){
      const peer='pin:'+room.code+':'+ip,all='pin-room:'+room.code;
      for(const [key,max] of [[peer,5],[all,24]]){
        const row=limits.get(key);
        if(row&&row.until>Date.now()&&row.count>=max)failure(429,'Too many PIN attempts. Try again in a minute');
      }
      if(b.pin!==room.pin){
        limit(peer,5);limit(all,24);
        failure(403,'Enter the four-digit room PIN');
      }
    }
    allowed(identity,name);
    return seat(room,name,identity);
  }
  function admin(p,action,b){
    const r=p.room;
    if(r.admin!==p.id)failure(403,'Only the room admin can do that');
    if(b.match!==r.match)failure(409,'The match changed. Try again');
    if(action==='pause'||action==='resume'){
      if(!r.game||r.game.won)failure(409,'No active match to pause or resume');
      const paused=action==='pause';
      if(r.game.paused===paused)return snapshot(p);
      r.game.paused=paused;
      if(!paused){r.tickAt=performance.now();r.broadcast=0}
    }else if(action==='lobby'){
      if(!r.game)failure(409,'Already in the lobby');
      r.game=null;r.phase='lobby';
    }else{
      if(r.game)failure(409,'Return to the lobby before changing teams or settings');
      if(action==='move'){
        const member=r.players.get(b.id);
        check(member&&r.mode!=='coop'&&['red','blue'].includes(b.team),'Invalid team assignment');
        member.team=b.team;
      }else if(action==='configure'){
        const next=configuration(b,r);
        if((next.mode==='coop')!==(r.mode==='coop')){
          let i=0;
          for(const member of r.players.values())member.team=next.mode!=='coop'&&i++%2?'red':'blue';
        }
        Object.assign(r,next);
      }else{
        if(r.mode!=='coop'&&new Set([...r.players.values()].map(q=>q.team)).size<2)
          failure(409,'Assign at least one pilot to each team');
        r.match++;r.game=new Match(r,ground);r.phase='playing';r.broadcast=0;r.returnAt=0;r.tickAt=performance.now();
      }
    }
    publish(r);return snapshot(p);
  }
  const queueActions=new Set(['wait','claim','cancel']);
  const actions=new Set(['create','join','configure','start','pause','resume','lobby','move','leave','fire','state','chat',...queueActions]);
  async function route(req,res){
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    const path=req.url.split('?')[0],method=req.method;
    const portal=path==='/admin'||path.startsWith('/admin/');
    if(!portal&&!path.startsWith('/multiplayer/')){
      const file=site.get(path==='/'?'/index.html':path);
      if(!file||!['GET','HEAD'].includes(method))failure(404,'Not found');
      res.writeHead(200,{'Content-Type':types[extname(file)],'Content-Length':statSync(file).size});
      if(method==='HEAD')res.end();
      else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
      return;
    }
    const action=path.slice('/multiplayer/'.length),real=req.headers['x-real-ip'];
    const ip=trustProxy&&typeof real==='string'&&isIP(real)?real:req.socket.remoteAddress;
    if(req.headers.origin){
      let ok=false;
      try{
        const url=new URL(req.headers.origin);
        ok=origin?url.origin===origin:url.host===req.headers.host&&['http:','https:'].includes(url.protocol);
      }catch{}
      if(!ok)failure(403,'Origin denied');
    }
    if(portal)return service.portal(req,res,path,ip);
    if(action==='feedback'&&method==='POST'){
      limit('feedback:'+ip,6);
      if(!registry)failure(503,'Feedback is unavailable. Try again later.');
      return json(res,201,registry.submitFeedback(await read(req,16384)));
    }
    if(action==='presence'&&(method==='GET'||method==='POST')){
      limit('presence:'+ip,600,10000);
      if(method==='POST')check(presence.update(await read(req,192)),'Invalid heartbeat');
      return json(res,200,presence.counts());
    }
    if(action==='site-tags'&&method==='GET'){
      limit('site-tags:'+ip,180);
      return json(res,200,registry?.getTags()??{});
    }
    if(action==='health'&&method==='GET')return json(res,200,{ok:true});
    if(action==='update'&&method==='GET'){
      limit('update:'+ip,900,10000);
      if(updates.enabled)res.setHeader('X-Falcon-Patching','1');
      return json(res,200,updates.status());
    }
    if(action==='list'&&method==='GET'){
      limit('list:'+ip,360);
      return json(res,200,{rooms:Array.from(rooms.values(),listing)});
    }
    if(!(method==='POST'&&actions.has(action)||method==='GET'&&action==='stream'))failure(404,'Unknown action');
    if(action==='create'||action==='join'){
      const b=await read(req);
      updates.admit(req.headers['x-falcon-build']);
      const data=access(action,b,ip,registry?visitor(req,res,ip,region):null);
      return json(res,data.queue?202:200,data);
    }
    if(queueActions.has(action)){
      limit('queue:'+ip,900,10000);
      const ticket=req.headers.authorization?.match(/^Bearer (q_[A-Za-z0-9_-]{32})$/)?.[1];
      if(!ticket)failure(401,'Queue ticket required');
      await read(req);
      if(action==='claim')updates.admit(req.headers['x-falcon-build']);
      const data=gate.request(action,ticket);
      return json(res,!data?204:data.queue?202:200,data);
    }
    const key=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1];
    if(!key||!sessions.has(key))failure(401,'Session ended');
    if(action==='stream'){
      limit('stream:'+ip,180);
      return stream(sessions.get(key),res,req.headers['x-falcon-frames']==='compact-1',req.headers['x-falcon-world']==='1');
    }
    const b=await read(req),p=sessions.get(key);
    if(!p)failure(401,'Session ended');
    if(action==='leave'){remove(p);return json(res,204)}
    const room=p.room;
    if(action==='state'){
      limit('flight:'+p.id,36,1000);
      if(!room.game||b.match!==room.match)failure(409,'Inactive match');
      if(room.game.paused)failure(409,'Match paused');
      check(room.game.state(p.id,b),'Invalid flight update');
      return json(res,204);
    }
    limit('action:'+p.id,45,5000);
    if(action==='chat'){
      if(!registry)failure(503,'Chat unavailable.');
      limit('chat:'+p.id,6,6000);
      service.chat(room,p,b.text,b.channel);
      return json(res,200,{ok:true});
    }
    if(action==='fire'){
      if(room.game?.paused)failure(409,'Match paused');
      if(!room.game||b.match!==room.match||!room.game.fire(p.id,b.target,b.life,b.pose))
        failure(409,b.target==='base:bomb'||b.target==='base:missile'?
          'Check base range, gear and weapon readiness':'Wait for a lock and a ready missile');
      return json(res,204);
    }
    if(action==='start')updates.admit(req.headers['x-falcon-build']);
    return json(res,200,admin(p,action,b));
  }
  const server=createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:8000},(req,res)=>{
    route(req,res).catch(error=>{
      if(res.headersSent)return res.destroy();
      json(res,error.status||500,{error:error.status?error.message:'Room unavailable',
        ...(error.update&&{update:error.update})});
    });
  });
  let sweep=0,heartbeat=0;
  const tick=setInterval(()=>{
    const now=performance.now();
    if(now>sweep){
      sweep=now+500;
      const stamp=Date.now();
      for(const room of rooms.values())
        if(!room.players.size&&room.emptyUntil<=stamp)closeRoom(room,'Empty lobby expired');
      for(const p of sessions.values()){
        if(!p.stream&&stamp>p.expires)remove(p,'Disconnected');
        else if(p.stream&&p.stalled&&stamp-p.stalled>30000){health?.event('timeout');p.stream.destroy()}
        else if(p.stream&&now>heartbeat)write(p,'\n');
      }
      if(now>heartbeat)heartbeat=now+5000;
      if(updates.enabled)notice();
      gate.tick();
      for(const [key,row] of limits)if(row.until<=stamp)limits.delete(key);
    }
    for(const r of rooms.values())if(r.game&&!r.game.paused){
      // Reset the time origin at resume, including a partial first tick.
      // Transport heartbeats, patch notices and chat keep using wall time.
      if(!r.game.won)r.game.step(minStep((now-r.tickAt)/1000));
      r.tickAt=now;
      if(r.game.won){
        if(!r.returnAt)r.returnAt=now+8000;
        if(now>=r.returnAt){
          r.game=null;r.phase='lobby';publish(r);continue;
        }
      }
      if(now>=r.broadcast){
        r.broadcast=now+90;
        // Serialize once per requested format, even in mixed-version rooms.
        let full,poses;
        const lines=[];
        for(const p of r.players.values())if(p.stream){
          if(p.stream.writableNeedDrain){health?.event('backpressure');continue}
          if(!syncDamage(p,r.game))continue;
          const format=(p.world?2:0)+(p.compact?1:0);
          if(!lines[format]){
            const frame=p.world?(poses??=r.game.frame(false)):(full??=r.game.frame());
            lines[format]=frameLine(frame,p.compact);
          }
          write(p,lines[format],r.game.won);
        }
      }
    }
  },50);
  tick.unref();
  server.on('close',()=>{clearInterval(tick);monitor?.close();health?.close()});
  return server;
}
const minStep=dt=>Math.max(0,Math.min(dt,.2));
// The operator starts the service through the atomic current/ release link.
if(import.meta.main??(process.argv[1]&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url))){
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8787);
  process.umask(0o077);
  const {createRegistry}=await import('./registry.mjs');
  const {createRegions}=await import('./regions.mjs');
  const {createHealth}=await import('./health.mjs');
  const {createAdminAuth}=await import('./admin-auth.mjs');
  const {restrictedWords}=await import('./restricted-words.mjs');
  const registry=createRegistry(process.env.FALCON_DB||':memory:',restrictedWords);
  const auth=createAdminAuth({path:process.env.FALCON_ACCOUNTS||':memory:'});
  const server=createMultiplayerServer({serveStatic:process.argv.includes('--static'),
    registry,region:createRegions(process.env.FALCON_GEOIP),health:createHealth(),admin:auth,
    trustProxy:process.env.TRUST_PROXY==='1',origin:process.env.PUBLIC_ORIGIN||''});
  server.on('close',()=>{auth.close();registry.close()});
  server.listen(port,host,()=>console.log('Multiplayer listening at http://'+host+':'+server.address().port+'/multiplayer/'));
  // An open room stream is intentionally long lived. Close existing
  // sockets too, so a service stop never waits for the last pilot.
  function stop(){
    server.close();
    server.closeAllConnections?.();
    setTimeout(()=>process.exit(0),2500).unref();
  }
  process.once('SIGTERM',stop);
  process.once('SIGINT',stop);
}
