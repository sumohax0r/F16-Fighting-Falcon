import {createMultiplayer,scenarios,separations,defaultSeparation,defaultAI,respawnTimes} from './multiplayer-client.js';
import {difficultyNames,difficultyTier} from './difficulty.js';
import {roomChat} from './room-chat.js';
import {track} from './analytics.js';
import {roomEvents} from './room-events.js';
import {modes,limits} from './air-contest.js';
import {contestBrief,battleBrief,battleResult} from './battle-hud.js';
import {standardPad} from './pad-menu.js';

const $=id=>document.getElementById(id);
const escapeHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const modeLabel=r=>r.mode==='coop'?modes.coop+' · '+difficultyNames[difficultyTier(r.difficulty)]:modes[r.mode];
const vacant=r=>r.phase==='lobby'&&r.count===0;
const button=(action,label,primary=false)=>'<button type="button" data-mp="'+action+'" class="'+(primary?'mpPrimary':'')+'">'+label+'</button>';
const pilotKey='falcon-callsign';
const moderation='<small>Moderators can review chat, pilot names, IP addresses and browser details.</small>';
const radio=(text,id,checked)=>'<label class="mpCheck"><input id="'+id+'" type="checkbox" '+(checked?'checked':'')+'>'+text+'</label>';
function input(label,id,value,limit,extra=''){
  return '<label>'+label+'<input id="'+id+'" placeholder="'+label+'" autocomplete="off" spellcheck="false" required value="'+escapeHtml(value)+'" maxlength="'+limit+'" '+extra+'></label>';
}
function options(key,title,choices,selected,disabled){
  return '<label>'+title+'<select data-option="'+key+'" '+(disabled?'disabled':'')+'>'+
    Object.entries(choices).map(([k,v])=>'<option value="'+k+'" '+(String(selected)===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
}
const aiCounts=Object.fromEntries(Array.from({length:26},(_,i)=>[i,i||'Auto']));
const aiDelays=Object.fromEntries(respawnTimes.map(s=>[s,s?s+' s':'Off']));
const settingValue=(key,value)=>['aiCount','aiRespawn','separation','difficulty'].includes(key)?Number(value):value;
const aiBehavior=[
  'AI pilots react slowly and give you time to evade.',
  'AI pilots react at standard speed.',
  'AI pilots react quickly and turn harder.',
  'AI pilots react fastest and evade aggressively.'
];
function aiRule({aiCount=defaultAI.aiCount,aiRespawn=defaultAI.aiRespawn,difficulty}){
  const opponents=aiCount?Number(aiCount)+' AI '+(aiCount===1?'opponent.':'opponents.'):'One AI opponent per pilot.';
  return opponents+' '+(aiRespawn?'AI jets return after '+Number(aiRespawn)+' seconds.':'Defeat all AI opponents to win.')+
    ' '+aiBehavior[difficultyTier(difficulty)];
}
function aiOptions(room,disabled=false){
  return '<div class="mpAI" id="coopOptions"'+(room.mode&&room.mode!=='coop'?' hidden':'')+'>'+
    options('aiCount','AI opponents',aiCounts,room.aiCount??defaultAI.aiCount,disabled)+
    options('aiRespawn','AI respawn',aiDelays,room.aiRespawn??defaultAI.aiRespawn,disabled)+
    options('difficulty','AI difficulty',difficultyNames,difficultyTier(room.difficulty),disabled)+
    '<p id="coopHint" aria-live="polite">'+aiRule(room)+'</p></div>';
}
function selectedSettings(){
  return Object.fromEntries([...$('roomPanel').querySelectorAll('select')].map(el=>
    [el.dataset.option,settingValue(el.dataset.option,el.value)]));
}
export function invitation(hash){
  const fields=new URLSearchParams(hash.slice(1)),code=fields.get('join'),pin=fields.get('pin')||'';
  return /^[A-Z0-9]{6}$/.test(code)&&(!pin||/^\d{4}$/.test(pin))?{code,pin}:null;
}
export function inviteUrl(url,code,pin){
  const u=new URL(url);u.search='';
  u.hash=new URLSearchParams(pin?{join:code,pin}:{join:code});
  return u.href;
}
export function createLobby({settings:profile={},updates,modal,hide,launch,returnToMenu,matchState=()=>{},frozenDamage=()=>{},notify=()=>{},activity=()=>{}}){
  function rules(mode,all=false){
    const pad=standardPad(),touch=profile.touch&&!pad;
    const weapon=pad?'D-pad ←':touch?'Weapon':escapeHtml(profile.bindings?.Q??'Q');
    const fire=pad?'View':touch?'Fire':'Space';
    return (all||mode==='teams'?battleBrief(mode==='teams',weapon):'')+
      Object.keys(limits).filter(key=>all||key===mode).map(key=>contestBrief(key,key===mode,fire)).join('');
  }
  let flying=null;
  function population(count){
    flying=count;
    if($('mpActivity')&&count!=null)$('mpActivity').textContent=count+' in multiplayer';
  }
  let name='',page='',playing=false,playingMatch,busy=null,serial=0,selected=null,invite=null,refresh=null;
  let listing=null,nextManual=0,refreshLabel=null,rendered='';
  let draft={},countdown=null,checking=null,reservedUntil=0,lastUpdate=0,notified=false;
  try{name=localStorage.getItem(pilotKey)||''}catch{}
  let chat;
  const events=roomEvents(track);
  let outcome=null;
  function frame(snapshot){
    if(page==='joining'&&snapshot.actors.some(a=>a.id===net.id))showFlight(net.room);
    else if(playing&&net.room.paused&&(snapshot.worldDamage||snapshot.cityDamage))frozenDamage();
    events.frame(snapshot);
    const result=snapshot.battle||snapshot.contest;
    if(result?.winner){
      const player=snapshot.actors.find(a=>a.id===net.id);
      outcome=battleResult(result,snapshot.scores,player?.team);
    }
  }
  const net=createMultiplayer({updates,onRoom:roomChanged,onFrame:frame,onExit:events.exit,
    onError:disconnected,onChat:(messages,m)=>chat?.update(messages,m)});
  function mountChat(parent,inFlight,typing){
    if(!parent?.append)return;
    chat??=roomChat(net);
    chat.mount(parent,inFlight,typing);
  }
  function stopChat(){chat?.destroy();chat=null}
  const identify=()=>input('Pilot name','callSign',name,20);
  const settings=(room={},disabled=false)=>'<div class="mpConfig">'+
    options('mode','Mode',modes,room.mode||'coop',disabled)+
    options('scenario','Start',scenarios,room.scenario||'low',disabled)+
    options('separation','Separation',Object.fromEntries(separations.map(v=>[v,v/1000+' km'])),room.separation??defaultSeparation,disabled)+'</div>';
  function message(text){
    if($('roomMessage'))$('roomMessage').textContent=text;
  }
  function saveName(){
    if(!$('callSign'))return;
    name=$('callSign').value.trim();
    if(name)try{localStorage.setItem(pilotKey,name)}catch{}
  }
  function clearTimer(){
    clearTimeout(refresh);clearTimeout(refreshLabel);clearInterval(countdown);
    refresh=countdown=checking=null;
    reservedUntil=0;
  }
  function close(){
    saveName();clearTimer();
    if(page==='list'){events.menu('close');serial++;page='';hide();return}
    stopChat();net.leave();
    if(page==='queue'){create();return}
    if(page==='create')saveDraft();
    list();
  }
  function screen(which,title,markup){
    serial++;clearTimer();page=which;busy=null;
    modal(title,'<section class="mp" id="roomPanel">'+markup+'<div id="roomMessage" role="status" aria-live="polite"></div></section>',close);
    $('shade').className='settingsMode multiplayerMode';
    const root=$('roomPanel');
    root.onclick=onClick;
    root.onchange=async event=>{
      const k=event.target.dataset.option;
      if(!k)return;
      if(page==='create'){
        if(k==='mode'){
          $('coopOptions').hidden=event.target.value!=='coop';
          for(const mode of Object.keys(limits))$(mode+'Rules').hidden=event.target.value!==mode;
          $('battleRules').hidden=event.target.value!=='teams';
        }
        if(k==='aiCount'||k==='aiRespawn'||k==='difficulty')$('coopHint').textContent=aiRule(selectedSettings());
      }else if(page==='room'&&net.id===net.room.admin){
        await task('configure',()=>net.configure({[k]:settingValue(k,event.target.value)}));
        // Successful changes render a new panel. If the server rejected
        // the edit, keep the host's selection in sync with the other pilots.
        if(root===$('roomPanel')&&net.room)event.target.value=String(net.room[k]??defaultAI[k]??event.target.value);
      }
    };
    root.onsubmit=event=>{event.preventDefault();submit()};
    if($('callSign')&&!name)$('callSign').focus();
    else if($('roomName'))$('roomName').focus();
    else if($('roomPin')&&!$('roomPin').value)$('roomPin').focus();
  }
  async function task(action,fn){
    if(busy)return;
    const root=busy=$('roomPanel');message('');
    root.setAttribute('aria-busy','true');
    try{
      const room=await fn();
      if(room&&(action==='configure'||action==='move'))events.menu(action);
    }catch(error){
      if(busy===root){events.error(action,error.status);message(error.message)}
    }
    finally{if(busy===root)busy=null;root.removeAttribute('aria-busy')}
  }
  function row(r){
    const status=r.phase==='playing'&&!r.won?(r.paused?' · Paused':' · In flight'):'';
    const closed=r.won?'Finished':r.count>=10?'Full':'';
    return '<button class="mpList" data-room="'+escapeHtml(r.code)+'" '+(closed?'disabled':'')+'>'+
      '<span><strong>'+escapeHtml(r.title)+'</strong><small>'+(r.private?'Private · PIN required':'Public')+status+'</small></span>'+
      '<span>'+modeLabel(r)+'<small>'+scenarios[r.scenario]+' · '+r.separation/1000+' km</small></span>'+
      '<span>'+r.count+' / 10</span><b>'+(closed||(vacant(r)?'Take over':'Join →'))+'</b></button>';
  }
  let rooms=[];
  function refreshState(){
    clearTimeout(refreshLabel);
    if(page!=='list')return;
    const control=$('refreshServers'),left=nextManual-Date.now();
    // Native disabled buttons lose keyboard focus during the countdown.
    control.setAttribute('aria-disabled',String(!!listing||left>0));
    control.textContent=listing?'Refreshing…':left>0?'Refresh ('+Math.ceil(left/1000)+'s)':'Refresh';
    if(!listing&&left>0)refreshLabel=setTimeout(refreshState,left>1000?left-1000:left);
  }
  async function discover(notice='',manual=false){
    const started=Date.now();
    if(page!=='list'||manual&&(listing||started<nextManual))return;
    if(manual){events.menu('refresh');nextManual=started+2000}
    clearTimeout(refresh);
    // Reopening the list during a slow request reuses that request. Only
    // the current screen can publish results or schedule another refresh.
    const ticket=serial,request=listing??=net.list();
    refreshState();
    try{
      const found=await request;
      if(ticket!==serial||page!=='list')return;
      events.recovered('list');
      rooms=found;
      const html=rooms.map(row).join('')||'<div class="mpEmpty"><h3>No servers yet</h3><p>Create a server and share the invite with up to nine other pilots.</p></div>';
      if(rendered!==html){
        const list=$('rooms'),code=document.activeElement?.dataset?.room;
        list.innerHTML=rendered=html;
        updates?.refresh();
        if(code){
          const current=Array.from(list.querySelectorAll('[data-room]')).find(b=>b.dataset.room===code&&!b.disabled);
          (current||$('refreshServers')).focus({preventScroll:true});
        }
      }
      message(notice);
    }catch(error){
      if(ticket!==serial)return;
      events.error('list',error.status);
      if(!rendered)$('rooms').textContent='Unable to reach the multiplayer server.';
      message(rendered?'Refresh failed. Showing the last server list.':'Check the connection and refresh the list.');
    }finally{
      if(listing===request)listing=null;
      if(ticket===serial&&page==='list'){
        refreshState();
        refresh=setTimeout(discover,Math.max(0,10000-(Date.now()-started)));
      }
    }
  }
  function list(notice=''){
    selected=invite=outcome=null;rooms=[];rendered='';
    screen('list','Multiplayer','<div class="mpTools">'+identify()+
      '<button type="button" data-mp="refresh" id="refreshServers">Refresh</button>'+button('create','Create server',true)+'</div>'+
      '<div class="mpSummary"><h3>Servers</h3><span id="mpActivity"></span><small>Updates every 10 seconds</small></div><div id="rooms">Looking for servers…</div>');
    message(notice);population(flying);activity();
    discover(notice);
  }
  function join(r,pin=''){
    selected=r;
    const takeover=vacant(r),live=r.phase==='playing';
    const action=takeover?'Take over':live?'Join flight':'Join server';
    screen('join',takeover?'Take over server':action,'<form><h3>'+escapeHtml(r.title)+'</h3><p>'+
      (r.mode?modeLabel(r)+' · '+scenarios[r.scenario]+' · '+r.separation/1000+' km':'Invite · '+escapeHtml(r.code))+
      '</p>'+(live?'<p>'+(r.paused?'This match is paused. You can fly when the owner resumes.':'You’ll join the flight in progress.')+'</p>':'')+
      (r.mode==='coop'&&r.aiCount!=null&&r.aiRespawn!=null?'<p>'+aiRule(r)+'</p>':'')+
      rules(r.mode)+
      (takeover?'<p>The first pilot to join this empty server becomes its admin.</p>':'')+
      identify()+(r.private?input('Four-digit code','roomPin',pin,4,'type="password" inputmode="numeric" pattern="[0-9]{4}"'):'')+
      moderation+'<button class="mpPrimary">'+action+'</button></form>');
  }
  function create(){
    screen('create','Create server','<form>'+identify()+input('Server name','roomName',draft.title||'',32)+settings(draft)+aiOptions(draft)+rules(draft.mode,true)+
      radio('Private server','roomPrivate',draft.private)+'<p>Private servers stay listed. Pilots need your four-digit code or invite link to join.</p>'+moderation+'<button class="mpPrimary">Create server</button></form>');
  }
  function saveDraft(){
    draft={...selectedSettings(),private:$('roomPrivate').checked,title:$('roomName').value.trim()};
  }
  function submit(){
    saveName();
    if(page==='join'){
      const pin=$('roomPin')?.value||'';
      task('join',()=>net.join(name,selected.code,pin));
    }else if(page==='create'){
      saveDraft();
      const ticket=serial;
      task('create',async()=>{
        await net.create(name,draft);
        if(ticket===serial&&net.queue)showQueue();
      });
    }
  }
  function showQueue(){
    screen('queue','Server queue','<div class="mpQueue">'+
      '<div class="mpTicket"><span id="queueLabel">Queue position</span><strong id="queueValue" aria-live="polite"></strong></div>'+
      '<div class="mpQueueCopy"><h3 id="queueTitle" role="status"></h3><p id="queueHelp"></p>'+
      '<small>'+escapeHtml(draft.title)+' · '+modeLabel(draft)+' · '+scenarios[draft.scenario]+'</small></div>'+
      '<div class="mpQueueActions">'+button('cancel','Cancel')+
      '<button type="button" data-mp="claim" class="mpPrimary" id="claimServer" hidden>Claim server</button></div></div>');
    notified=false;
    updateQueue(net.queue);
    schedulePoll();
  }
  function expire(){
    events.stage('expired');
    close();message('Your place in the queue expired. Create the server again to rejoin.');
  }
  function tickClock(){
    if(!reservedUntil||page!=='queue')return;
    const seconds=Math.max(0,Math.ceil((reservedUntil-Date.now())/1000));
    if(!seconds&&!busy){expire();return}
    const value=String(Math.floor(seconds/60))+':'+String(seconds%60).padStart(2,'0');
    if($('queueValue').textContent!==value)$('queueValue').textContent=value;
  }
  function updateQueue(q){
    events.waiting(q);
    lastUpdate=Date.now();
    const changed=!!reservedUntil!==q.ready;
    reservedUntil=q.ready?lastUpdate+q.remainingMs:0;
    const title=q.ready?'Your server is ready':q.reason==='line'?'Waiting for a server':'Server at capacity';
    const help=q.ready?'Claim your server before the timer runs out.':
      'New servers are temporarily limited. Keep this screen open to hold your place.';
    if($('queueTitle').textContent!==title)$('queueTitle').textContent=title;
    $('queueHelp').textContent=help;
    $('queueLabel').textContent=q.ready?'Time to claim':'Queue position';
    $('queueValue').setAttribute('aria-live',q.ready?'off':'polite');
    $('claimServer').hidden=!q.ready;
    if(q.ready){
      countdown??=setInterval(tickClock,250);
      tickClock();
      if(!notified){
        notified=true;
        try{notify()}catch{}
      }
      if(changed)$('claimServer').focus();
    }else{
      clearInterval(countdown);countdown=null;
      const value=q.position+' of '+q.total;
      if($('queueValue').textContent!==value)$('queueValue').textContent=value;
    }
  }
  function schedulePoll(delay){
    if(page!=='queue'||!net.queue)return;
    clearTimeout(refresh);
    refresh=setTimeout(pollQueue,delay??net.queue.retryMs??2500);
  }
  function queueError(error){
    if(!net.queue||error.status===410){expire();return}
    if(Date.now()-lastUpdate>45000){
      events.stage('disconnected');
      close();message('Lost connection to the queue. Create the server again to retry.');return;
    }
    message('Connection interrupted. Trying again…');
  }
  async function pollQueue(){
    if(page!=='queue')return;
    const ticket=serial,request=checking=net.wait();
    try{
      const q=await request;
      if(ticket===serial&&q){message('');updateQueue(q)}
    }catch(error){if(ticket===serial){events.error('wait',error.status);queueError(error)}}
    finally{
      if(checking===request)checking=null;
      if(ticket===serial&&!busy)schedulePoll();
    }
  }
  async function claim(){
    const ticket=serial;
    clearTimeout(refresh);
    // A poll may be confirming the same reservation when Claim is tapped.
    if(checking)await checking.catch(()=>{});
    if(ticket!==serial)return;
    if(!net.queue?.ready){schedulePoll();return}
    try{await net.claim()}catch(error){
      if(ticket!==serial)return;
      events.error('claim',error.status);
      if(error.status===409){
        reservedUntil=0;$('claimServer').hidden=true;
        $('queueTitle').textContent='Server at capacity';
        $('queueHelp').textContent='Checking your place in the queue…';
        $('queueLabel').textContent='Queue position';$('queueValue').textContent='…';
        schedulePoll(0);
      }else{queueError(error);schedulePoll()}
    }
  }
  function showFlight(room){
    if(!playing||playingMatch!==room.match){
      outcome=null;playing=true;playingMatch=room.match;page='flight';serial++;
      mountChat($('flight'),true);
      launch(net);
    }else chat?.update();
    // Pause, resume and admin handoff are updates to the current match.
    matchState(room);
  }
  function roomChanged(room,admission){
    events.room(room,net.id,admission,!!invite);
    activity();
    draft={};
    clearTimer();
    if(room.phase==='playing'){
      // A late admission supplies a seat and spawn. The stream supplies
      // the current clock, pilots and damage, even when the match is paused.
      if(admission==='join')screen('joining','Joining flight','<h3>'+escapeHtml(room.title)+'</h3><p role="status">Loading the current match…</p>');
      if(page!=='joining')showFlight(room);
      return;
    }
    if(playing){playing=false;returnToMenu();updates?.check()}
    const admin=net.id===room.admin,teams=room.mode!=='coop',n=room.players.length;
    const side=team=>{
      const pilots=room.players.filter(p=>p.team===team);
      return '<section class="mpSquad '+team+'" data-team="'+team+'"><h3>'+
        (teams?(team==='blue'?'Blue team':'Red team')+
          (room.mode==='teams'?(team==='blue'?' · North Coast':' · Carrier'):''):'Allied pilots')+' · '+pilots.length+'</h3>'+
        (pilots.map(p=>'<div class="mpPilot" data-id="'+escapeHtml(p.id)+'" draggable="'+(admin&&teams)+'"><strong>'+escapeHtml(p.name)+'</strong>'+
           (p.id===net.id?'<i>You</i>':'')+(p.id===room.admin?'<i>Admin</i>':'')+
           (admin&&teams?button('move',team==='red'?'Move to blue':'Move to red'):'')+'</div>').join('')||
        '<p>'+(admin?'Drop a pilot here':'Waiting for pilots')+'</p>')+'</section>';
    };
    const ready=!teams||new Set(room.players.map(p=>p.team)).size===2;
    const typing=chat?.editing(),selectedOption=document.activeElement?.dataset?.option;
    screen('room','Server lobby','<div class="mpSummary"><h3>'+escapeHtml(room.title)+'</h3><span>'+n+' / 10 pilots</span>'+
      (room.private?'<span class="mpPin">'+(admin?'PIN · '+escapeHtml(net.pin):'Private')+'</span>':'<span>Public</span>')+
      (admin?button('invite','Copy invite link'):'')+'</div>'+
      (teams&&outcome?'<div class="lastBattle" role="status"><b>'+outcome.title+'</b> '+escapeHtml(outcome.detail)+' · '+escapeHtml(outcome.score)+'</div>':'')+
      settings(room,!admin)+rules(room.mode)+
      '<div class="mpTeams">'+side('blue')+(teams?side('red'):'<section class="mpSquad red"><h3>AI interceptors · '+(Number(room.aiCount)||n)+'</h3>'+aiOptions(room,!admin)+'</section>')+'</div>'+
      '<div class="mpFooter">'+button('leave','Leave server')+'<p>'+
      (admin?(teams?'Drag pilots or use Move. Each team needs a pilot.':'Share an invite or start a solo sortie.'):'Waiting for the admin to launch.')+'</p>'+
      (admin?'<button type="button" class="mpPrimary" data-mp="start" '+(ready?'':'disabled')+'>Start flight</button>':'')+'</div><div id="chatMount"></div>');
    mountChat($('chatMount'),false,typing);
    if(admin&&selectedOption){
      const controls=[...$('roomPanel').querySelectorAll('select')];
      controls.find(el=>el.dataset.option===selectedOption)?.focus();
    }
    if(!admin||!teams)return;
    let drag=null;
    $('roomPanel').ondragstart=e=>{
      const pilot=e.target.closest('[data-id]');if(!pilot)return;
      drag=pilot.dataset.id;e.dataTransfer.setData('text/plain',drag);e.dataTransfer.effectAllowed='move';
    };
    for(const el of $('roomPanel').querySelectorAll('[data-team]')){
      el.ondragover=e=>{if(drag){e.preventDefault();el.classList.add('over')}};
      el.ondragleave=()=>el.classList.remove('over');
      el.ondrop=e=>{
        e.preventDefault();el.classList.remove('over');
        const pilot=room.players.find(p=>p.id===drag);drag=null;
        if(pilot&&pilot.team!==el.dataset.team)task('move',()=>net.move(pilot.id,el.dataset.team));
      };
    }
    $('roomPanel').ondragend=()=>{drag=null;for(const el of document.querySelectorAll('.mpSquad'))el.classList.remove('over')};
  }
  async function onClick(e){
    const btn=e.target.closest('button');if(!btn||btn.disabled)return;
    if(btn.dataset.mp==='cancel'){close();return}
    if(busy)return;
    if(btn.dataset.room){
      const r=rooms.find(r=>r.code===btn.dataset.room);
      if(r){events.menu('join');saveName();join(r)}return;
    }
    switch(btn.dataset.mp){
      case 'create': events.menu('create');saveName();create();break;
      case 'claim': task('claim',claim);break;
      case 'leave': close();break;
      case 'refresh': discover('',true);break;
      case 'start': task('start',()=>net.start());break;
      case 'move':{
        const id=btn.closest('[data-id]').dataset.id;
        const team=btn.closest('[data-team]').dataset.team;
        task('move',()=>net.move(id,team==='red'?'blue':'red'));break;
      }
      case 'invite':{
        const url=inviteUrl(location.href,net.room.code,net.pin);
        try{await navigator.clipboard.writeText(url);events.menu('invite_copy');message('Invite link copied'+(net.pin?' · Includes the private code':''))}
        catch{events.menu('invite_manual');message('');const field=document.createElement('input');field.value=url;field.readOnly=true;field.setAttribute('aria-label','Invite link');$('roomMessage').append(field);field.select()}
        break;
      }
    }
  }
  function disconnected(error){
    if(net.room){events.error('state',error.status);return}
    stopChat();
    if(playing){playing=false;returnToMenu()}
    list(updates?.blocked?'':error.message);
    updates?.check();
  }
  // The client releases its seat on pagehide. A restored page must not
  // display a stale reservation or let a pilot click into a closed room.
  globalThis.addEventListener?.('pageshow',event=>{
    if(!event.persisted)return;
    if(page==='queue'&&!net.queue){close();message('You left the queue. Create the server again to rejoin.')}
    if((page==='room'||page==='joining'||playing)&&!net.room)disconnected(new Error('Disconnected from the room. Join again.'));
  });
  function leave(){clearTimer();stopChat();playing=false;outcome=null;page='';serial++;net.leave()}
  return {open(hash){
    invite=hash?invitation(hash):null;
    if(invite){
      const {code,pin}=invite;
      history.replaceState(null,'',location.pathname+location.search);
      events.menu('open_invite');
      join({title:'Join by invite',code,private:!!pin},pin);
    }else{events.menu('open');list()}
  },leave,net,population,dismissChat:()=>chat?.dismiss()};
}
