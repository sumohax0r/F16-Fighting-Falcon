// Same-origin room protocol. Public discovery has no credentials. A single
// authenticated response stream carries room changes and shared snapshots.
export const scenarios={low:'Low altitude',high:'High altitude',sea:'Open sea'};
export const defaultSeparation=8000;
export const separations=[2000,4000,8000,12000,16000,24000];
export const defaultAI={aiCount:0,aiRespawn:5,difficulty:1};
export const respawnTimes=[0,3,5,10,15,30,60,120];

// Decode the opt-in compact-1 layout from server/frames.mjs. All numbers
// and vectors use the original JSON precision and no previous frame.
export function unpackFrame([match,time,blue,red,rows,rounds,log,won,battle,contest,cityDamage,worldDamage]){
  const idAt=ref=>typeof ref==='number'?rows[ref][0]:ref;
  const actors=rows.map(([id,name,flags,pos,rot,speed,burner,gear,life,respawn,target,lock,cooldown,kills,deaths,ammo,service,refills,rescue,servicePhase,tracks])=>({
    id,name,team:flags&1?'red':'blue',npc:!!(flags&2),pos,rot,speed,burner,gear,
    alive:!!(flags&4),life,respawn,target:idAt(target),lock,cooldown,kills,deaths,
    ...(tracks?{tracks:tracks.map(([ref,amount,wait=0])=>[idAt(ref),amount,wait])}:{}),
    ...(ammo==null?{}:{ammo,service,refills}),
    ...(servicePhase?{servicePhase}:{}),
    ...(flags&8?{relaunch:true}:{}),
    ...(flags>>4?{grace:flags>>4}:{}),
    ...(rescue?{rescue:{status:rescue[0],pos:rescue[1],heading:rescue[2],bank:rescue[3],deploy:rescue[4],
      ...(rescue.length>5&&{brake:rescue[5],flare:rescue[6]}),
      ...(rescue.length>7&&{time:rescue[7],freefall:rescue[9],dive:rescue[10],openAt:rescue[8]})}}:{})
  }));
  const shots=rounds.map(([id,from,to,pos,rot])=>({id,from:idAt(from),to:idAt(to),pos,rot}));
  const events=log.map(([id,time,type,from,to,pos,kind,roundId,properties])=>({id,time,type,from:idAt(from),to:idAt(to),pos,
    ...(kind?{kind,roundId}:{}),...(properties?{properties}:{})}));
  const frame={match,time,actors,shots,events,scores:{blue,red}};
  if(won===true)frame.won=true;
  if(battle)frame.battle=battle;
  if(contest)frame.contest=contest;
  if(cityDamage)frame.cityDamage=cityDamage;
  if(worldDamage)frame.worldDamage=worldDamage;
  return frame;
}

const lerp=(a,b,t)=>a+(b-a)*t;
function interpolate(a,b,t){
  if(!a||a.life!==b.life||a.alive!==b.alive)return b;
  if(a.rescue&&b.rescue?.status==='descending'){
    const r=a.rescue,s=b.rescue,turn=s.heading-r.heading;
    return {...b,rescue:{...s,pos:s.pos.map((x,i)=>lerp(r.pos[i],x,t)),
      heading:r.heading+t*Math.atan2(Math.sin(turn),Math.cos(turn)),
      bank:lerp(r.bank,s.bank,t),deploy:lerp(r.deploy,s.deploy,t),
      ...(r.time!=null&&s.time!=null&&{time:lerp(r.time,s.time,t),dive:lerp(r.dive??0,s.dive??0,t)}),
      brake:lerp(r.brake??0,s.brake??0,t),flare:lerp(r.flare??0,s.flare??0,t)}};
  }
  const pos=b.pos.map((x,i)=>lerp(a.pos[i],x,t));
  // q and -q describe the same rotation. Interpolate the short way.
  const sign=a.rot.reduce((dot,x,i)=>dot+x*b.rot[i],0)<0?-1:1;
  const rot=b.rot.map((x,i)=>lerp(a.rot[i]*sign,x,t)),length=Math.hypot(...rot)||1;
  return {...b,pos,rot:rot.map(x=>x/length)};
}

const tidy=text=>text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').trim();
export const playerBuild=globalThis.document?.querySelector?.('meta[name="falcon-build"]')?.content||'dev';
const admissions=new Set(['create','join','claim','start']);
// Room frames normally arrive every 100 ms. Stop aiming well before the
// server's two-second inactive cutoff, even when uploads still succeed.
const staleMs=750;
export function createMultiplayer({updates,onRoom=()=>{},onFrame=()=>{},onChat=()=>{},onError=()=>{},onExit=()=>{},base='/multiplayer/'}={}){
  const root=base.replace(/\/*$/,'/');
  let session=null,pending=null;
  const net={id:null,pin:null,room:null,frame:null,queue:null,messages:[],
    get reconnecting(){
      return !!session&&net.room?.phase==='playing'&&!net.room.paused&&!net.frame?.won&&
        (session.offline||session.resuming||performance.now()-session.received>=staleMs);
    },
    recovery:0,
    list:async()=> (await request('list')).rooms,
    create(name,{aiCount=defaultAI.aiCount,aiRespawn=defaultAI.aiRespawn,difficulty=defaultAI.difficulty,...options}={}){
      const room={separation:defaultSeparation,...options,name};
      if(!room.mode||room.mode==='coop')Object.assign(room,{aiCount,aiRespawn,difficulty});
      return enter('create',room);
    },
    join:(name,code,pin='')=>enter('join',{name,code:code.trim().toUpperCase(),pin}),
    wait:()=>queueCommand('wait'),
    claim:()=>queueCommand('claim'),
    configure:change=>command('configure',change),
    move:(id,team)=>command('move',{id,team}),
    start:()=>command('start',{}),
    pause:()=>command('pause',{}),
    resume:()=>command('resume',{}),
    lobby:()=>command('lobby',{}),
    // A release should use the pose under the pilot's sight. Waiting
    // for the next state interval can move the plane an entire deck width.
    async fire(target,f){
      if(net.room?.paused)throw Object.assign(new Error('The match is paused'),{status:409});
      if(!net.frame||net.reconnecting)throw Object.assign(new Error('Waiting for live targets'),{status:409});
      return command('fire',{target,life:me()?.life,
        ...(f&&session?{pose:flightPose(f,target,null,true)}:{})});
    },
    send,sample,spawn,leave,chat
  };
  const me=()=>net.frame?.actors.find(a=>a.id===net.id);
  async function request(path,body,s,stream=false){
    const headers={};
    if(admissions.has(path)){
      if(updates?.blocked)throw new Error(updates.stale?'Reload the game to play.':'New matches are paused for an update.');
      headers['X-Falcon-Build']=updates?.build||playerBuild;
    }
    if(stream){
      headers['X-Falcon-Frames']='compact-1';
      headers['X-Falcon-World']='1';
    }
    if(s)headers.Authorization='Bearer '+s.token;
    if(body)headers['Content-Type']='application/json';
    // Allow the service's HttpOnly identity cookie. Never follow redirects
    // carrying private membership credentials or a submitted room PIN.
    const options={method:body?'POST':'GET',headers,cache:'no-store',credentials:'same-origin',redirect:'error',
      signal:stream?s.abort.signal:AbortSignal.timeout(path==='state'?2500:9000)};
    if(body)options.body=JSON.stringify(body);
    if(path==='leave'||path==='cancel')options.keepalive=true;
    const res=await fetch(root+path,options);
    if(stream&&res.ok)return res;
    if(res.status===204)return;
    const data=await res.json().catch(()=>null);
    if(!res.ok||!data){
      if(data?.update)updates?.receive(data.update);
      const err=new Error(data?.error||'Multiplayer service unavailable');
      err.status=res.status;throw err;
    }
    return data;
  }
  async function chat(text,channel='global'){
    if(!session||!net.room)throw new Error('Join a room first');
    text=typeof text==='string'?tidy(text):'';
    if(!text||text.length>240)throw new Error('Enter a message of up to 240 characters.');
    if(channel!=='global'&&channel!=='team')throw new Error('Choose Global or Team.');
    if(/[?#&]pin=\d{4}/i.test(text))throw new Error('Keep private invite links out of chat.');
    return request('chat',{text,channel},session);
  }
  const team=()=>net.room?.players.find(p=>p.id===net.id)?.team;
  function receiveChat(message){
    const history=message.type==='history',next=history?[]:net.messages.slice();
    for(const m of history?message.messages:[message.message]){
      if(!m||m.blocked||!net.room||m.code!==net.room.code||m.id==null||
         typeof m.text!=='string'||typeof m.name!=='string'||next.some(old=>old.id===m.id))continue;
      if(m.channel!=='global'&&(m.channel!=='team'||!m.team||m.team!==team()))continue;
      next.push({id:m.id,at:m.at,code:m.code,pilot:m.pilot,channel:m.channel,team:m.team,
        text:tidy(m.text).slice(0,240),name:tidy(m.name).slice(0,20)});
    }
    if(!history&&next.length===net.messages.length)return;
    net.messages=next.slice(-60);
    onChat(net.messages,history?null:net.messages.at(-1));
  }
  function accept(s,message,admission){
    if(s!==session)return;
    if(message.type==='update')return updates?.receive(message);
    if(message.type==='removed'){
      clear(s,'removed');onError(new Error(typeof message.message==='string'?tidy(message.message).slice(0,240):'Removed from the room.'));
      return;
    }
    if(message.type==='chat'||message.type==='history')return receiveChat(message);
    if(message.type==='world'){
      if(message.match!==net.room?.match||net.room.phase!=='playing')return;
      // The stream always begins with the complete prefix, even when an
      // earlier connection ended between the damage and the pose line.
      if(message.offset===0)s.damage=[];
      if(!Array.isArray(message.records)||message.offset!==s.damage?.length)
        throw new Error('Incomplete world snapshot');
      if(s.damage===net.frame?.worldDamage)s.damage=s.damage.slice();
      s.damage.push(...message.records);
      return;
    }
    const {room,pin}=message;
    const frame=message.compact?unpackFrame(message.compact):message.frame;
    if(room&&(!net.room||room.version>net.room.version)){
      if(room.phase!==net.room?.phase||room.match!==net.room.match){
        s.damage=null;net.joinedAfter=0;
        s.late=admission==='join'&&room.phase==='playing';
        s.previous=net.frame=null;s.sent=-Infinity;s.resuming=false;s.received=performance.now();
      }else if(!!room.paused!==!!net.room.paused){
        // Server time stops, but performance.now keeps advancing. Drop the
        // blend underway and let the first live pose replace the still.
        s.previous=null;s.sent=-Infinity;s.resuming=!room.paused;
        s.received=performance.now();
      }
      net.pin=room.admin===net.id?pin??null:null;
      const previous=team();
      net.room=room;
      if(previous!==team())net.messages=net.messages.filter(m=>m.channel==='global');
      onRoom(room,admission);
    }
    // A final pose or an owner leaving can change the frozen snapshot
    // within the same simulation tick. A live stream must advance time
    // to restore weapons after an outage. Keep any pending damage pages
    // for that fresh pose, even if the first pose is a duplicate.
    if(frame&&frame.match===net.room?.match&&net.room.phase==='playing'&&
       (!net.frame||frame.time>net.frame.time||
        frame.time===net.frame.time&&!net.frame.won&&(frame.won||net.room.paused))){
      if(s.damage)frame.worldDamage=s.damage;
      if(s.late){
        // Restore physical changes but don't play any earlier pilot's
        // explosions, warning tones or launch messages at entry.
        net.joinedAfter=frame.events.at(-1)?.id??0;
        s.late=false;
      }
      const snap=net.reconnecting;
      if(snap)net.recovery++;
      s.previous=net.room.paused||snap?null:net.frame;
      s.offline=false;
      s.resuming=false;s.received=performance.now();net.frame=frame;
      onFrame(frame);
    }
  }
  async function listen(s){
    let delay=300;
    while(session===s){
      s.abort=new AbortController();
      const opened=performance.now();
      let lastData=opened,catchingUp=false;
      // A half-open fetch may never finish. Pauses and lobbies have only
      // five-second heartbeats, so watch bytes instead of simulation time.
      const watchdog=setInterval(()=>{
        const now=performance.now();
        const playing=net.room?.phase==='playing'&&!net.room.paused&&!net.frame?.won;
        // Multiple damage pages can take longer than the pose timeout on
        // a slow link. Continue the byte watchdog without marking stale
        // positions as fresh while the initial snapshot is in transit.
        if(now-lastData>12000||playing&&!catchingUp&&now-Math.max(s.received,opened)>2000)s.abort.abort();
      },500);
      try{
        const response=await request('stream',null,s,true);
        const reader=response.body.getReader(),decoder=new TextDecoder();
        let pending='';
        while(session===s){
          const {done,value}=await reader.read();
          if(done)break;
          lastData=performance.now();
          pending+=decoder.decode(value,{stream:true});
          let i;
          while((i=pending.indexOf('\n'))>=0){
            const line=pending.slice(0,i);pending=pending.slice(i+1);
            if(line){
              const message=JSON.parse(line);
              accept(s,message);
              if(message.type==='world'&&message.match===net.room?.match)catchingUp=true;
              if(message.frame||message.compact||message.room?.phase==='lobby')catchingUp=false;
              delay=300;
            }
          }
        }
      }catch(error){
        if(session!==s)return;
        if(error.status===401||error.status===404){
          clear(s,'disconnected',error.status);onError(new Error('Disconnected from the room. Join again.'));return;
        }
      }finally{clearInterval(watchdog)}
      if(session!==s)return;
      s.offline=true;
      await new Promise(resolve=>setTimeout(resolve,delay));
      delay=Math.min(delay*2,3500);
    }
  }
  function forgetTicket(){
    globalThis.removeEventListener?.('pagehide',leave);
    net.queue=pending=null;
  }
  async function enter(path,body){
    if(session||pending)throw new Error('Leave the current room or queue first');
    pending={token:null,busy:false};
    globalThis.addEventListener?.('pagehide',leave);
    return admit(path,body,pending);
  }
  async function queueCommand(path){
    if(!pending?.token)throw new Error('No active place in the queue');
    if(pending.busy)throw new Error('A queue request is still pending');
    return admit(path,{},pending);
  }
  // Keep the queue credential private. A Back or Cancel action detaches
  // this attempt immediately, even while its first response is in flight.
  async function admit(path,body,ticket){
    ticket.busy=true;
    try{
      const data=await request(path,body,ticket.token?ticket:null);
      if(pending!==ticket){
        if(data.room&&data.token)await request('leave',{},data).catch(()=>{});
        else if(data.queue?.token&&!ticket.token)await request('cancel',{},data.queue).catch(()=>{});
        return null;
      }
      if(data.queue?.token){
        const {token,position,total,ready,remainingMs,retryMs,reason}=data.queue;
        ticket.token=token;
        net.queue={position,total,ready,remainingMs,retryMs,reason};
        return path==='wait'?net.queue:null;
      }
      if(!data.room||!data.token||!data.id)throw new Error('Incomplete admission response');
      net.queue=pending=null;
      const s=session={token:data.token,seq:0,inflight:0,sent:-Infinity,abort:new AbortController()};
      net.id=data.id;
      accept(s,data,path);listen(s);
      return net.room;
    }catch(error){
      if(pending!==ticket)return null;
      if(!ticket.token||[401,404,410].includes(error.status))forgetTicket();
      throw error;
    }finally{ticket.busy=false}
  }
  function clear(s,reason,status){
    if(session!==s)return;
    globalThis.removeEventListener?.('pagehide',leave);
    s.abort.abort();session=null;
    net.frame=net.pin=net.id=net.room=null;
    net.messages=[];
    onExit(reason,status);
  }
  async function leave(event){
    const reason=event?.type==='pagehide'?'page_exit':'leave';
    if(pending){
      const ticket=pending;
      forgetTicket();
      if(ticket.token)onExit(reason);
      if(ticket.token)await request('cancel',{},ticket).catch(()=>{});
      return;
    }
    const s=session;
    if(!s)return;
    clear(s,reason);
    // If the tab or transport has already closed, the server's reconnect
    // grace period removes the seat and promotes the next pilot.
    await request('leave',{},s).catch(()=>{});
  }
  async function command(path,body){
    const s=session;
    if(!s)throw new Error('Join a room first');
    const data=await request(path,{...body,match:net.room.match},s);
    if(session!==s)return null;
    if(data)accept(s,data);
    return net.room;
  }
  function flightPose(f,target,rescue,release=false){
    session.sent=performance.now();
    // Ordinary flight updates are compact. A single launch packet keeps
    // the exact sight pose so rounding doesn't move an edge-of-deck hit.
    const pos=[f.pos.x,f.pos.y,f.pos.z],rot=[f.rot.x,f.rot.y,f.rot.z,f.rot.w];
    const body={match:net.room.match,life:me()?.life??1,seq:++session.seq,target,recovery:true,
      pos:release?pos:pos.map(x=>Math.round(x*10)/10),
      rot:release?rot:rot.map(x=>Math.round(x*10000)/10000),
      speed:release?f.speed:Math.round(f.speed),gear:f.gear??0,burner:f.burner??0,crashed:!!(f.crashed||f.failure||rescue)};
    // The tow and the subsequent wait on the shuttle are a
    // continuation of this stop, never a second request for supplies.
    if(f.catReady)body.onShuttle=true;
    // Localized reason text stays on this device. Keep the aircraft's
    // last pose separate from the pilot during a canopy descent.
    // Repeat a completed release until the room acknowledges it. The
    // room measures the hold independently of this client's frame rate.
    if(rescue)body.rescue={status:rescue.status,heading:rescue.heading%(2*Math.PI),bank:rescue.bank,deploy:rescue.deploy,
      ...(rescue.time!=null&&{time:rescue.time,openAt:rescue.openAt??null,freefall:!!rescue.freefall,dive:rescue.dive??0}),
      brake:rescue.brake??0,flare:rescue.flare??0,cutting:rescue.cutProgress>0||rescue.status==='cut',
      pos:[rescue.pos.x,rescue.pos.y,rescue.pos.z].map((x,i)=>i===1&&rescue.status==='cut'?x:Math.round(x*100)/100)};
    return body;
  }
  function send(f,target=null,rescue=null){
    const s=session,now=performance.now();
    if(!s||net.room?.phase!=='playing'||net.room.paused||net.frame?.won||s.inflight>=2||now-s.sent<75)return;
    const actor=me();
    if(actor&&!actor.alive&&(!rescue||actor.rescue&&actor.rescue.status!=='descending'))return;
    s.inflight++;
    const body=flightPose(f,target,rescue);
    request('state',body,s).catch(error=>{
      if(session===s&&error.status===400&&!s.rejected){s.rejected=true;onError(error)}
    }).finally(()=>s.inflight--);
  }
  function spawn(){
    const actor=me();
    if(actor?.relaunch)return {pos:[...actor.pos],hdg:0,speed:0,throttle:0,grounded:true,gear:1};
    const start=net.room?.players.find(p=>p.id===net.id)?.spawn;
    return start?{...start,pos:[...start.pos]}:null;
  }
  function sample(){
    if(net.reconnecting)return null;
    const b=net.frame,a=session?.previous;
    if(!a||!b||net.room?.paused)return b;
    const t=Math.min(1,(performance.now()-session.received)/Math.max(1,1000*(b.time-a.time)));
    if(t>=1)return b;
    const mix=(old,now)=>now.map(p=>interpolate(old.find(x=>x.id===p.id),p,t));
    const frame={...b,actors:mix(a.actors,b.actors),shots:mix(a.shots,b.shots)};
    if(a.battle&&b.battle?.rounds.length)
      frame.battle={...b.battle,rounds:mix(a.battle.rounds,b.battle.rounds)};
    return frame;
  }
  return net;
}
