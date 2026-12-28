const $=id=>document.getElementById(id);
function element(tag,cls='',...content){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  node.append(...content);
  return node;
}
const div=(cls,...items)=>element('div',cls,...items);
const muted=value=>element('small','',value);
const badge=(text,cls='')=>element('span','badge '+cls,text);
const actions=(...buttons)=>div('actions',...buttons);
function button(label,run,cls=''){
  const b=element('button',cls,label);
  b.type='button';
  b.onclick=run;
  return b;
}
const stamp=new Intl.DateTimeFormat('en-GB',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'UTC'});
const date=t=>t?stamp.format(t):'—';
const number=n=>(n??0).toLocaleString();
const modes={coop:'Co-op vs AI',teams:'Red vs Blue',dogfight:'Team Dogfight',hill:'King of the Hill'};
const restrictions={
  user:['User ID',128,'Block this pilot identity across servers.'],
  ip:['IP address',64,'A shared address may affect several pilots.'],
  region:['Region',64,'Use a two-letter country code, such as US. Everyone matching that region will be disconnected. Country estimates may be inaccurate.'],
  server:['Server title',32,'Close every server with this exact title and prevent reuse.'],
  word:['Word',80,'Filter pilot names, public and private server names, and team and global chat.']
};
const views={
  live:['Live servers','Server, code or pilot',{all:'All servers',playing:'In flight',lobby:'Lobby',private:'Private'}],
  people:['People','Name, user ID or server',{all:'All sessions',online:'Online',left:'Departed'}],
  chat:['Chat','Message, pilot or server',{all:'All messages',blocked:'Blocked',sent:'Delivered',team:'Team chat'}],
  feedback:['Feedback','',{}],
  logs:['Activity','Server, pilot, IP or region',{servers:'Server history',connections:'Connection log'}],
  accounts:['Admin access','Pilot or admin username',{all:'All accounts',active:'Active',pending:'Pending',audit:'Audit log'}],
  rules:['Restrictions','Value or reason',{all:'All types',...Object.fromEntries(Object.entries(restrictions).map(([key,[name]])=>[key,name]))}],
  tags:['Site tags','',{}]
};
const ownerOnly=key=>key==='accounts'||key==='tags';
const size=20;
let csrf='',owner=false,enrolling=false,snapshot=null,view='live',page=0,epoch=0,revision=0,polling=false,submitting=false,noticeTimer;
const opened=new Set();
function notice(message){
  clearTimeout(noticeTimer);
  $('notice').textContent=message;
  $('notice').hidden=false;
  noticeTimer=setTimeout(()=>$('notice').hidden=true,3500);
}
async function api(route,body){
  const headers={'Accept':'application/json'};
  if(body){
    headers['Content-Type']='application/json';
    if(csrf)headers['X-Falcon-CSRF']=csrf;
  }
  const response=await fetch('/admin/api/'+route,{method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',
    redirect:'error',headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result){
    const error=new Error(typeof result?.error==='string'?result.error:'Request failed ('+response.status+').');
    error.status=response.status;
    throw error;
  }
  return result;
}
function clearDialog(){
  $('detail').replaceChildren();
  $('dialogTitle').textContent=$('problem').textContent='';
}
function reset(){
  epoch++;revision++;csrf='';owner=false;snapshot=null;polling=false;submitting=false;
  clearTags();clearFeedback();
  $('modal').close();clearDialog();opened.clear();
  $('dashboard').hidden=$('controls').hidden=$('notice').hidden=$('checking').hidden=true;
  $('login').reset();$('search').value='';
  $('tabs').replaceChildren();$('operator').replaceChildren();
  $('accessGuide').hidden=$('switchLogin').hidden=true;
  $('loginNote').textContent='';
  $('monitor').hidden=$('presence').hidden=$('patchStatus').hidden=true;
  $('presence').replaceChildren();
  for(const id of ['rows','metrics','health','warning','status','count','network','hosting','patchStatus'])$(id).replaceChildren();
}
function loginMode(create){
  enrolling=create;
  $('loginTitle').textContent=create?'Create your admin account':'Sign in';
  $('signin').textContent=create?'Create account and sign in':'Sign in';
  $('switchLogin').textContent=create?'Sign in with an existing account':'Accept admin invitation';
  $('invitation').hidden=$('usernameHint').hidden=$('passwordHint').hidden=!create;
  $('login').action='/admin/api/'+(create?'enroll':'login');
  const user=$('username'),password=$('password');
  password.value='';
  password.autocomplete=create?'new-password':'current-password';
  $('confirmation').replaceChildren();
  if(create){
    user.pattern='[A-Za-z0-9._\\-]{3,32}';
    user.minLength=3;user.maxLength=32;
    user.setAttribute('aria-describedby','usernameHint');
    // HTML counts UTF-16 units. Apply the server's character limit at submit.
    password.minLength=14;password.maxLength=256;
    password.setAttribute('aria-describedby','passwordHint');
    const label=element('label','','Confirm password');
    label.htmlFor='confirmPassword';
    const confirm=element('input');
    confirm.type='password';confirm.name=confirm.id='confirmPassword';
    confirm.required=true;confirm.autocomplete='new-password';confirm.maxLength=256;
    $('confirmation').append(label,confirm);
  }else{
    for(const input of [user,password]){
      for(const attr of ['minlength','maxlength','pattern','aria-describedby'])input.removeAttribute(attr);
    }
  }
}
$('switchLogin').onclick=()=>{
  loginMode(!enrolling);
  $('loginNote').textContent='';
  $('username').focus();
};
async function lock(message=''){
  reset();
  const turn=epoch;
  loginMode(false);
  $('loginNote').textContent=message;
  $('access').hidden=false;
  try{
    const access=await api('access');
    if(turn!==epoch||!access.pending)return;
    $('switchLogin').hidden=false;
    // A delayed invitation check must not erase credentials already autofilled.
    if(!$('username').value&&!$('password').value&&!$('signin').disabled)loginMode(true);
  }catch{
    if(turn===epoch&&!message)$('loginNote').textContent='Could not check invitations. Reload to retry or sign in below.';
  }
}
function enter(result){
  if(typeof result.csrf!=='string'||!result.csrf)throw new Error('Missing session token.');
  reset();csrf=result.csrf;owner=result.owner===true;
  $('operator').append(element('b','',result.username),badge(owner?'Owner':'Admin'));
  for(const [key,[title]] of Object.entries(views)){
    if(!ownerOnly(key)||owner)$('tabs').append(button(title,()=>selectView(key)));
  }
  $('access').hidden=true;
  $('dashboard').hidden=$('controls').hidden=false;
  $('warning').hidden=true;
  $('status').textContent='Connecting…';
  selectView('live');sync();
}
$('login').onsubmit=async event=>{
  event.preventDefault();
  if($('signin').disabled)return;
  const credentials={username:$('username').value.trim(),password:$('password').value};
  if(enrolling){
    const length=Array.from(credentials.password).length;
    if(length<14||length>128){
      $('loginNote').textContent='Use a password of 14–128 characters.';
      $('password').focus();return;
    }
  }
  if(enrolling&&credentials.password!==$('confirmPassword').value){
    $('loginNote').textContent='Passwords do not match.';
    $('confirmPassword').focus();return;
  }
  $('signin').disabled=$('switchLogin').disabled=true;
  $('loginNote').textContent=enrolling?'Creating account…':'Signing in…';
  try{
    if(enrolling){
      const reply=await api('enroll',credentials);
      if(!reply.ok)throw new Error('Could not create the account.');
      $('switchLogin').hidden=true;
      loginMode(false);
      $('loginNote').textContent='Account created. Signing in…';
    }
    enter(await api('login',credentials));
  }catch(e){
    $('loginNote').textContent=e.message;
    if(!enrolling){$('password').value='';$('password').focus()}
  }finally{$('signin').disabled=$('switchLogin').disabled=false}
};
$('logout').onclick=async()=>{
  $('logout').disabled=true;
  try{await api('logout',{});lock('Signed out.')}
  catch(e){
    if(e.status===401)lock();
    else notice('Sign out failed. Retry before leaving this device.');
  }finally{$('logout').disabled=false}
};
function selectView(key,query=''){
  if(ownerOnly(key)&&!owner)return;
  if(view==='feedback'&&!$('feedback').hidden){
    if(key==='feedback'||ticket)return;
    clearFeedback();
  }
  if(view==='tags'&&!$('tags').hidden){
    if(key==='tags'||!canDiscardTags())return;
    clearTags();
  }
  const custom=key==='tags'||key==='feedback';
  $('search').hidden=$('filter').hidden=$('rows').hidden=custom;
  $('accessGuide').hidden=key!=='accounts';
  view=key;page=0;
  const [name,hint,choices]=views[key];
  $('viewTitle').textContent=name;
  $('search').placeholder=hint;
  $('search').value=query;
  $('search').setAttribute('aria-label','Search '+name.toLowerCase());
  $('filter').replaceChildren(...Object.entries(choices).map(([value,label])=>new Option(label,value)));
  $('add').hidden=key!=='rules';
  for(const tab of $('tabs').children)tab.setAttribute('aria-pressed',String(tab.textContent===name));
  if(custom){
    $('pages').hidden=true;
    $('rows').replaceChildren();
    if(key==='feedback'){
      $('feedback').hidden=$('feedbackQuery').hidden=false;
      feedbackOptions();
      loadFeedback(1);
    }else{
      $('tags').hidden=false;
      loadTags();
    }
    return;
  }
  render();
}
$('findPilot').onclick=()=>{selectView('people');$('search').focus()};
$('search').oninput=$('filter').onchange=()=>{page=0;render()};
$('previous').onclick=()=>{page--;render()};
$('next').onclick=()=>{page++;render()};
$('refresh').onclick=()=>{sync();if(view==='feedback')loadFeedback(1)};
$('add').onclick=()=>addRule($('filter').value==='all'?'user':$('filter').value);

// The inbox has independent server-side pagination. Dashboard polling never
// rebuilds its rows or replaces the reviewer’s draft.
const feedbackStates={new:'New',reviewing:'Reviewing',planned:'Planned',done:'Done',closed:'Closed'};
const feedbackStamp=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'});
const feedbackDate=at=>feedbackStamp.format(at)+' UTC';
let feedbackRequest=0,feedbackPage=1,feedbackQuery='',ticket=null,savingFeedback=false,feedbackConflict=false;
for(const [value,label] of Object.entries(feedbackStates))$('feedbackStatus').add(new Option(label,value));
function feedbackOptions(status='all',counts){
  const options=Object.entries({all:'All statuses',...feedbackStates}).map(([value,label])=>
    new Option(label+(counts?' · '+number(counts[value]):''),value,false,value===status));
  $('feedbackFilter').replaceChildren(...options);
}
function closeFeedback(){
  ticket=null;savingFeedback=feedbackConflict=false;
  $('feedbackDetail').close();
  for(const id of ['feedbackId','feedbackTitle','feedbackDates','feedbackDescription','feedbackMessage','feedbackLength','feedbackCopyStatus'])$(id).textContent='';
  $('feedbackMarkdown').hidden=true;
  $('feedbackMarkdown').value=$('feedbackNote').value='';
  $('feedbackStatus').value='new';
}
function clearFeedback(){
  feedbackRequest++;feedbackPage=1;feedbackQuery='';
  closeFeedback();
  $('feedback').hidden=$('feedbackPages').hidden=$('feedbackQuery').hidden=true;
  $('feedbackSearch').value='';
  for(const id of ['feedbackList','feedbackSummary','feedbackFilter','feedbackPage'])$(id).replaceChildren();
}
function feedbackRow(item){
  const style={new:'warn',reviewing:'reviewing',planned:'planned',done:'ok'}[item.status];
  const row=button('',()=>reviewFeedback(item),'feedbackRow');
  row.setAttribute('aria-haspopup','dialog');
  row.append(badge(feedbackStates[item.status],style),element('b','',item.title),
    muted('#'+item.id+' · '+feedbackDate(item.createdAt)));
  return row;
}
async function loadFeedback(next,query=$('feedbackSearch').value.trim(),{focusId,pageTurn=false}={}){
  if(view!=='feedback'||!csrf||ticket)return;
  const request=++feedbackRequest,status=$('feedbackFilter').value;
  const summary=$('feedbackSummary'),list=$('feedbackList');
  $('feedbackReload').disabled=$('feedbackPrevious').disabled=$('feedbackNext').disabled=true;
  summary.textContent='Loading feedback…';
  summary.className='';
  list.setAttribute('aria-busy','true');
  list.inert=true;
  try{
    const params=new URLSearchParams({status,page:next,limit:size,q:query});
    const {items,total,counts}=await api('feedback?'+params);
    if(request!==feedbackRequest)return;
    const pages=Math.max(1,Math.ceil(total/size));
    // Changing the last ticket on a filtered page can empty that page.
    if(next>pages)return loadFeedback(pages,query,{focusId,pageTurn});
    feedbackPage=next;feedbackQuery=query;
    feedbackOptions(status,counts);
    summary.textContent=number(total)+(total===1?' ticket':' tickets')+' · Newest first';
    if(items.length){
      list.replaceChildren(...items.map(feedbackRow));
    }else{
      const filtered=status!=='all'||!!query;
      list.replaceChildren(div('empty',element('h3','',filtered?'No matching feedback':'No feedback yet'),
        muted(filtered?'Try another search or status.':'Refresh the inbox to check for new submissions.')));
    }
    $('feedbackPages').hidden=pages===1;
    $('feedbackPage').textContent='Page '+number(next)+' of '+number(pages);
    $('feedbackPrevious').disabled=next===1;
    $('feedbackNext').disabled=next===pages;
    list.inert=false;
    if(focusId||pageTurn){
      const index=items.findIndex(item=>item.id===focusId);
      if(pageTurn)$('feedback').scrollIntoView({block:'start'});
      (items.length?list.children[Math.max(0,index)]:$('feedbackSearch')).focus({preventScroll:true});
    }
  }catch(e){
    if(request!==feedbackRequest)return;
    if(e.status===401){lock('Session expired. Sign in again.');return}
    list.replaceChildren();
    $('feedbackPages').hidden=true;
    summary.className='invalid';
    summary.textContent='Could not load feedback. '+e.message;
  }finally{
    if(request===feedbackRequest){
      list.inert=false;
      list.removeAttribute('aria-busy');
      $('feedbackReload').disabled=false;
    }
  }
}
$('feedbackQuery').onsubmit=e=>{e.preventDefault();loadFeedback(1)};
$('feedbackFilter').onchange=$('feedbackReload').onclick=()=>loadFeedback(1);
$('feedbackPrevious').onclick=()=>loadFeedback(feedbackPage-1,feedbackQuery,{pageTurn:true});
$('feedbackNext').onclick=()=>loadFeedback(feedbackPage+1,feedbackQuery,{pageTurn:true});

const feedbackDirty=()=>ticket&&($('feedbackStatus').value!==ticket.status||$('feedbackNote').value!==ticket.note);
function updateFeedbackEditor(message=''){
  const dirty=feedbackDirty();
  $('feedbackClose').disabled=$('feedbackStatus').disabled=$('feedbackNote').disabled=savingFeedback;
  $('feedbackSave').disabled=!dirty||savingFeedback||feedbackConflict;
  $('feedbackLength').textContent=number($('feedbackNote').value.length)+' / '+number(1000);
  $('feedbackMessage').className=message||feedbackConflict?'invalid':'';
  $('feedbackMessage').textContent=feedbackConflict?'This ticket changed elsewhere. Copy your draft before closing, then reopen the latest version.':
    message||(savingFeedback?'Saving…':dirty?'Unsaved changes':'');
}
function reviewFeedback(item){
  ticket=item;
  $('feedbackId').textContent='Feedback #'+item.id;
  $('feedbackTitle').textContent=item.title;
  $('feedbackDescription').textContent=item.description;
  $('feedbackDates').textContent='Submitted '+feedbackDate(item.createdAt)+
    (item.updatedAt!==item.createdAt?' · Updated '+feedbackDate(item.updatedAt):'');
  $('feedbackStatus').value=item.status;
  $('feedbackNote').value=item.note;
  $('feedbackCopyStatus').textContent='Internal notes stay private.';
  updateFeedbackEditor();
  $('feedbackDetail').showModal();
  $('feedbackClose').focus();
}
function dismissFeedback(){
  if(savingFeedback||(feedbackDirty()&&!confirm('Discard unsaved changes to this ticket?')))return;
  const refresh=feedbackConflict,id=ticket.id;
  closeFeedback();
  if(refresh)loadFeedback(feedbackPage,feedbackQuery,{focusId:id});
}
$('feedbackDetail').oncancel=e=>{e.preventDefault();dismissFeedback()};
$('feedbackClose').onclick=dismissFeedback;
$('feedbackEdit').oninput=()=>updateFeedbackEditor();
window.addEventListener('beforeunload',e=>{
  if(feedbackDirty()){e.preventDefault();e.returnValue=true}
});
$('feedbackEdit').onsubmit=async e=>{
  e.preventDefault();
  if(!csrf||!feedbackDirty()||savingFeedback||feedbackConflict)return;
  const current=ticket,{id,updatedAt}=current;
  savingFeedback=true;updateFeedbackEditor();
  try{
    await api('feedback',{id,updatedAt,status:$('feedbackStatus').value,note:$('feedbackNote').value});
    if(ticket!==current)return;
    closeFeedback();
    notice('Feedback #'+id+' saved.');
    loadFeedback(feedbackPage,feedbackQuery,{focusId:id});
  }catch(error){
    if(ticket!==current)return;
    if(error.status===401){lock('Session expired. Sign in again.');return}
    savingFeedback=false;
    feedbackConflict=error.status===409;
    updateFeedbackEditor('Could not save. '+error.message);
  }
};
function feedbackMarkdown({id,createdAt,title,description}){
  // Indent every submitted line as literal Markdown, including pasted markup.
  const literal=text=>text.replace(/^/gm,'    ');
  return ['## Falcon feedback #'+id,'Submitted '+new Date(createdAt).toISOString(),
    '### Title',literal(title),'### Description',literal(description)].join('\n\n');
}
$('feedbackCopy').onclick=async()=>{
  if(!ticket)return;
  const current=ticket,markdown=feedbackMarkdown(current),text=$('feedbackMarkdown');
  try{
    await navigator.clipboard.writeText(markdown);
    if(ticket!==current)return;
    text.hidden=true;
    $('feedbackCopyStatus').textContent='Ticket copied without internal notes.';
  }catch{
    if(ticket!==current)return;
    $('feedbackCopyStatus').textContent='Clipboard unavailable. Copy the selected text below.';
    text.value=markdown;text.hidden=false;text.focus();text.select();
  }
};

// Keep custom tags as plain text throughout editing and confirmation.
// Polling replaces dashboard records only. Never overwrite an open draft.
const tagKeys=['measurementId','header','footer'],encoder=new TextEncoder();
let tagSnapshot=null,tagRequest=0;
function clearTags(){
  tagRequest++;tagSnapshot=null;
  $('tags').hidden=true;
  $('tagSave').disabled=$('tagFields').disabled=true;
  for(const key of tagKeys)$(key).value='';
  $('tagStatus').textContent='';
}
const tagChanges=()=>tagSnapshot?tagKeys.filter(key=>tagSnapshot[key]!==$(key).value):[];
const canDiscardTags=()=>!tagChanges().length||confirm('Discard unsaved changes to site tags?');
function validateTags(){
  if(!tagSnapshot)return;
  let message='';
  const id=$('measurementId').value;
  if(id&&!/^G-[A-Z0-9]{6,16}$/.test(id))message='Use G- followed by 6–16 uppercase letters or numbers.';
  for(const key of ['header','footer']){
    const value=$(key).value,bytes=encoder.encode(value).length;
    const label=key==='header'?'Header':'Footer';
    $(key+'Size').textContent=number(bytes)+' / '+number(8192)+' bytes';
    if(bytes>8192)message=label+' scripts exceed the 8,192-byte limit.';
    else if(value.trim()){
      // Check wrappers without parsing the draft into a document. The
      // server validates each script and its attributes before storing.
      const script=/<script(?:\s[^>]*)?>[\s\S]*?<\/script\s*>\s*/iy;
      const source=value.trim();
      while(script.lastIndex<source.length){
        if(!script.test(source)){
          message=label+' accepts complete script tags only.';break;
        }
      }
    }
  }
  const dirty=tagChanges().length>0;
  $('tagStatus').textContent=message||(dirty?'Unsaved changes':'Up to date');
  $('tagStatus').className=message?'invalid':'';
  $('tagSave').disabled=!!message||!dirty;
}
async function loadTags(){
  if(!owner||view!=='tags'||!canDiscardTags())return;
  const request=++tagRequest;
  tagSnapshot=null;
  $('tagReload').disabled=$('tagSave').disabled=$('tagFields').disabled=true;
  $('tagStatus').className='';
  $('tagStatus').textContent='Loading site tags…';
  try{
    const values=await api('tags');
    if(request!==tagRequest)return;
    for(const key of tagKeys)$(key).value=values[key]??'';
    tagSnapshot=Object.fromEntries(tagKeys.map(key=>[key,$(key).value]));
    $('tagFields').disabled=false;
    validateTags();
  }catch(e){
    if(request!==tagRequest)return;
    if(e.status===401){lock('Session expired. Sign in again.');return}
    $('tagStatus').className='invalid';
    $('tagStatus').textContent='Could not load site tags. '+e.message;
  }finally{if(request===tagRequest)$('tagReload').disabled=false}
}
$('tagReload').onclick=loadTags;
$('tags').oninput=validateTags;
$('tags').onsubmit=event=>{
  event.preventDefault();
  if(!owner||!tagSnapshot||view!=='tags')return;
  validateTags();
  if($('tagSave').disabled)return;
  const tags=Object.fromEntries(tagKeys.map(key=>[key,$(key).value]));
  const labels={measurementId:'Google Analytics',header:'header scripts',footer:'footer scripts'};
  const updates=tagChanges().map(k=>(tags[k].trim()?'Update ':'Remove ')+labels[k]);
  action('Save site tags?',updates.join(' · ')+'. Only save code you trust. Players will receive these changes when they load the game.',
    'Save changes',tags,null,false,'tags');
};
function patchStatus(update){
  const panel=$('patchStatus');
  panel.hidden=!update;
  if(!update){panel.replaceChildren();return}
  const {current,next,phase,matches,players}=update;
  const active=number(matches)+(matches===1?' active match':' active matches')+' · '+
    number(players)+(players===1?' pilot':' pilots');
  const row=div('line',element('strong','','Game build'),badge(current));
  let note='';
  if(phase!=='ready'){
    if(!next){
      row.append(badge('Patch unavailable','warn'));
      note='New matches are paused. Check the queued build on the server.';
    }else if(phase==='draining'){
      row.append(badge('Patch queued · '+next,'warn'));
      note='New matches are paused. The update starts after the last match ends. Pilots will need to reload.';
    }else{
      row.append(badge('Applying patch · '+next,'warn'));
      note='All matches have ended. Pilots can reload and play once the new build is live.';
    }
  }
  row.append(element('span','inMatch',active));
  // Keep polling from repeating the same announcement or interrupting a copy.
  if(panel.textContent!==row.textContent+note)panel.replaceChildren(row,...(note?[muted(note)]:[]));
}
function updateSummary({summary,capacity,health:network,live,presence,update}){
  $('presence').hidden=!presence;
  if(presence){
    const totals=[['total','Online now'],['single','Single-player'],['multi','Multiplayer'],['menu','In menu']];
    $('presence').replaceChildren(...totals.map(([key,label])=>
      div('presenceItem',element('strong','',number(presence[key])),element('span','',label))));
  }
  const cards=[];
  for(const [key,label] of [['servers','Servers'],['players','Server pilots'],['connections','Connections'],['chat','Chat messages']]){
    const row=summary[key];
    const current=key==='chat'?row.today:row.active;
    const sub=key==='chat'?number(row.blockedToday)+' blocked today':number(row.today)+' today';
    const banned=key==='servers'?' · '+number(row.banned)+' banned':'';
    cards.push(div('metric',div('eyebrow',label),div('reading',element('strong','',number(current)),muted(key==='chat'?'today':'active')),
      muted(sub+' · '+number(row.total)+' total'+banned)));
  }
  $('metrics').replaceChildren(...cards);
  const health=[];
  patchStatus(update);
  if(capacity){
    const full=live.length>=capacity.maxRooms,paused=capacity.blocked||full||update&&update.phase!=='ready';
    health.push(badge(paused?'New rooms paused':'Hosting open',paused?'warn':'ok'));
    for(const [key,title] of [['cpu','CPU'],['memory','Memory']]){
      if(!Number.isFinite(capacity[key]))continue;
      const meter=element('meter');
      meter.min=0;meter.max=1;meter.value=capacity[key];
      health.push(element('label','gauge',title,meter,Math.round(capacity[key]*100)+'%'));
    }
    $('monitor').hidden=false;
    $('limit').disabled=!Number.isInteger(capacity.maxRooms);
    const reason=capacity.blocked?'Resource pressure'+(capacity.reason?' · '+capacity.reason.toUpperCase():''):
      capacity.maxRooms===0?'Hosting disabled':full?'Room cap reached':'';
    $('hosting').replaceChildren(element('strong','',live.length+' / '+(capacity.maxRooms??'—')+' rooms'),
      badge(number(capacity.queued)+' in room queue'),reason?badge(reason,'warn'):'');
    if(network){
      const speed=n=>Number.isFinite(n)?n.toFixed(2):'—';
      const io=network.networkAvailable?
        'Receive '+speed(network.rxMbps)+' Mbps · Send '+speed(network.txMbps)+' Mbps':'Network metrics unavailable';
      const events=['Last 60 s',number(network.opens)+' opens',number(network.disconnects)+' disconnects',
        number(network.timeouts)+' timeouts',number(network.backpressure)+' backpressure events'];
      if(network.networkAvailable)events.push('Drops RX/TX '+number(network.rxDrops)+'/'+number(network.txDrops),
        'Errors RX/TX '+number(network.rxErrors)+'/'+number(network.txErrors));
      $('network').replaceChildren(muted(io),muted(events.join(' · ')));
    }
  }
  $('health').replaceChildren(...health);
}
$('limit').onclick=()=>{
  action('Change room cap','This affects new rooms only. Existing rooms stay open. Set the cap to 0 to pause hosting.',
    'Apply cap',{action:'limit'},form=>{
      const input=field(form,'Maximum rooms · 0 to 128');
      input.type='number';input.min=0;input.max=128;input.step=1;input.required=true;
      input.value=snapshot.capacity.maxRooms;
      return ()=>({value:input.valueAsNumber});
    });
};
async function sync(){
  if(!csrf||polling||document.hidden)return;
  const turn=epoch,version=revision;
  polling=true;
  try{
    const data=await api('dashboard');
    if(turn!==epoch||version!==revision)return;
    const key=listKey();
    const changed=!snapshot||JSON.stringify(snapshot[key])!==JSON.stringify(data[key])||
      (owner&&['live','players'].includes(key)&&JSON.stringify(snapshot.accounts)!==JSON.stringify(data.accounts));
    snapshot=data;updateSummary(data);
    if(changed)render();
    $('warning').hidden=true;
    $('status').textContent='Live · '+new Date().toISOString().slice(11,19)+' UTC';
    $('status').className='online';
  }catch(e){
    if(turn!==epoch)return;
    if(e.status===401){lock('Session expired. Sign in again.');return}
    $('status').textContent='Disconnected';$('status').className='';
    $('warning').hidden=false;
    $('warning').textContent='Update failed. '+(snapshot?'Showing the last available data. ':'')+'Retrying automatically.';
  }finally{
    if(turn===epoch){polling=false;if(version!==revision)sync()}
  }
}
function open(title,...content){
  $('dialogTitle').textContent=title;
  $('problem').textContent='';
  $('detail').replaceChildren(...content);
  if(!$('modal').open)$('modal').showModal();
  $('dismiss').focus();
}
$('dismiss').onclick=()=>$('modal').close();
$('modal').oncancel=e=>{if(submitting)e.preventDefault()};
$('modal').onclose=()=>{if(!$('modal').open)clearDialog()};
function field(form,label,tag='input',limit=160){
  const control=element(tag);
  control.autocomplete='off';control.spellcheck=false;
  if(tag!=='select')control.maxLength=limit;
  form.append(element('label','',label,control));
  return control;
}
function action(title,description,label,payload,configure,destructive=true,route='action'){
  const form=element('form');
  const complete=configure?.(form);
  const cancel=button('Cancel',()=>$('modal').close());
  const submit=element('button',destructive?'danger':'primary',label);
  form.append(actions(cancel,submit));
  form.onsubmit=async event=>{
    event.preventDefault();
    if(submitting)return;
    const turn=epoch;
    const request={...payload,...complete?.()};
    if((request.action==='add'&&!request.value)||(request.action==='message'&&!request.text)){
      $('problem').textContent='Enter a value before continuing.';return;
    }
    submitting=true;submit.disabled=cancel.disabled=$('dismiss').disabled=true;
    $('problem').textContent='';
    try{
      const reply=await api(route,request);
      if(turn!==epoch)return;
      if(!reply.ok)throw new Error('Action could not be confirmed.');
      $('modal').close();
      if(route==='tags'){
        tagSnapshot=request;
        validateTags();
        $('tagStatus').textContent='Saved. Changes apply when the game is loaded.';
        return;
      }
      notice(request.action==='promote'?'Invitation issued for 24 hours.':
        request.action==='revoke'?'Admin access revoked.':'Action completed.');
      revision++;sync();
    }catch(e){
      if(turn!==epoch)return;
      if(e.status===401)lock('Session expired. Sign in again.');
      else $('problem').textContent=e.message;
    }finally{submitting=false;submit.disabled=cancel.disabled=$('dismiss').disabled=false}
  };
  open(title,element('p','',description),form);
}
function addRule(type,value=''){
  action('Add restriction','Review the match and its effect before applying this restriction.','Apply restriction',{action:'add'},form=>{
    const select=field(form,'Restrict by','select');
    for(const [key,[name]] of Object.entries(restrictions))select.add(new Option(name,key,false,key===type));
    const input=field(form,'Match value');
    input.required=true;
    const hint=muted('');
    form.append(hint);
    function adjust(){
      const [,max,help]=restrictions[select.value];
      input.maxLength=max;input.value='';hint.textContent=help;
    }
    select.onchange=adjust;adjust();input.value=value;
    const reason=field(form,'Reason (optional)');
    return ()=>({type:select.value,value:input.value.trim(),reason:reason.value.trim()});
  });
}
function send(room){
  action('Help message','Everyone in '+room.title+' ('+room.code+') will see this message from Moderator.','Send to server',
    {action:'message',code:room.code},form=>{
      const text=field(form,'Message · 240 characters maximum','textarea',240);
      text.required=true;text.rows=4;
      return ()=>({text:text.value.trim()});
    },false);
}
function kick(room,player){
  action('Kick pilot','Disconnect '+player.name+' from '+room.title+' ('+room.code+')? They can rejoin unless restricted.',
    'Kick pilot',{action:'kick',code:room.code,pilot:player.id});
}
function accessControl(person){
  if(!owner||!person.user||!Array.isArray(snapshot.accounts))return '';
  const account=snapshot.accounts.find(a=>a.user===person.user);
  if(account)return badge(account.owner?'Owner':account.pending?'Invited':'Admin',account.pending?'':'ok');
  return button('Promote to admin',()=>{
    if(!owner)return;
    const where=person.code?' on '+person.code:'';
    action('Grant admin access?', 'Promote “'+person.name+'”'+where+
      '? The selected browser can set an admin password within 24 hours. This grants access to server controls, chat and connection records.',
      'Grant access',{action:'promote',value:person.user});
  },'grant');
}
function accountRow(account){
  const name=account.username||account.name||'Invited pilot';
  const status=account.owner?'Owner':account.pending?'Pending':'Admin';
  const info=account.pending?'Invitation expires '+date(account.expiresAt)+' UTC':
    account.name&&account.name!==name?'Pilot · '+account.name:'Active';
  const row=div('row',div('identity',div('line',element('b','',name),badge(status,account.pending?'warn':'ok')),muted(info)));
  if(owner&&!account.owner){
    const label=account.pending?'Cancel invitation':'Revoke access';
    row.append(button(label,()=>{
      if(!owner)return;
      action(label+'?',account.pending?'Cancel the pending admin invitation for “'+name+'”?':
        'Remove admin access for “'+name+'”? This pilot can still play multiplayer.',
        label,{action:'revoke',id:account.id});
    },'risk'));
  }
  return row;
}
function inspect(person,room){
  if(!room){
    const connection=snapshot.connections.find(row=>row.id===person.id);
    if(connection)person={...connection,...person};
    const active=snapshot.live.find(r=>r.code===person.code);
    const pilot=active?.players.find(p=>p.id===person.pilot);
    if(pilot){room=active;person={...person,...pilot}}
  }
  const details=element('dl');
  for(const [title,value] of [['Server',person.code||room?.code],['User ID',person.user],['IP address',person.ip],
    ['Region',person.region],['Client',person.agent],['Joined',date(person.at)],['Left',date(person.leftAt)],['Reason',person.reason]]){
    if(value&&value!=='—')details.append(element('dt','',title),element('dd','',value));
  }
  const buttons=actions(accessControl(person));
  if(room)buttons.append(button('Kick pilot',()=>kick(room,person)));
  for(const [key,label] of [['user','Ban user'],['ip','Ban IP'],['region','Block region']]){
    if(person[key])buttons.append(button(label,()=>addRule(key,person[key]),'risk'));
  }
  open(person.name||'Pilot details',details,buttons);
}
function roomCard(room){
  const card=element('article','server');
  const count=room.players.length;
  const summary=div('roomHead',div('identity',div('line',element('h3','',room.title),badge(room.code),room.private?badge('Private'):''),
    muted([modes[room.mode]||room.mode,room.phase==='playing'?'In flight':'Lobby',count+' pilot'+(count===1?'':'s')].join(' · '))));
  const expand=button('Pilots',()=>{opened.has(room.code)?opened.delete(room.code):opened.add(room.code);render()});
  expand.setAttribute('aria-expanded',String(opened.has(room.code)));
  summary.append(actions(expand,button('Chat',()=>selectView('chat',room.code)),button('Message',()=>send(room)),
    button('Close',()=>action('Close server','Disconnect all pilots and close '+room.title+' ('+room.code+')?','Close server',{action:'close',code:room.code}),'risk'),
    button('Ban title',()=>addRule('server',room.title),'risk')));
  card.append(summary);
  if(opened.has(room.code)){
    if(!count)card.append(div('row','No pilots connected.'));
    for(const player of room.players){
      card.append(div('row',div('line',element('b','',player.name),player.admin?badge('Host'):'',player.team?badge(player.team):''),
        actions(button('Details',()=>inspect(player,room)),accessControl({...player,code:room.code}),button('Kick',()=>kick(room,player),'risk'),
          button('Ban user',()=>addRule('user',player.user),'risk'))));
    }
  }
  return card;
}
function ruleRow(rule){
  const label=restrictions[rule.type][0];
  const hidden=['user','ip'].includes(rule.type);
  const remove=()=>action('Remove restriction','Allow '+label.toLowerCase()+' “'+rule.value+'” again?','Remove restriction',
    {action:'remove',id:rule.id});
  const review=()=>open(label,element('p','verbatim',rule.value),muted(rule.reason||'No reason recorded.'),button('Remove restriction',remove,'risk'));
  return div('row',div('identity',div('line',badge(label),element('b','',hidden?'Restricted value':rule.value)),
    muted(date(rule.at)+(hidden||!rule.reason?'':' · '+rule.reason))),actions(button('Review',review),button('Remove',remove,'risk')));
}
function chatRow(msg){
  const channel=msg.channel==='team'?(msg.team||'Team')+' only':'Global';
  const review=()=>{
    const controls=actions(button('Filter a word',()=>addRule('word')));
    const room=snapshot.live.find(r=>r.code===msg.code);
    const person=snapshot.players.find(p=>p.pilot===msg.pilot&&p.code===msg.code);
    if(person)controls.append(button('Pilot details',()=>inspect(person)));
    if(room)controls.append(button('Message server',()=>send(room)));
    open('Message review',muted([msg.name,msg.code,channel,date(msg.at)].join(' · ')),
      element('p','verbatim',msg.text),controls);
  };
  return div('row',div('identity',div('line',element('b','',msg.name),badge(msg.code),badge(channel),muted(date(msg.at))),
    msg.blocked?badge('Blocked · hidden','warn'):element('p','verbatim',msg.text)),button('Review',review));
}
function historyRow(row,kind){
  const isServer=kind==='servers',ended=isServer?row.closedAt:row.leftAt;
  const info=[date(row.at),ended?'Until '+date(ended):'Active'];
  if(isServer)info.push(modes[row.mode]||row.mode,row.players+' connections',row.private?'Private':'Public');
  if(row.reason)info.push(row.reason);
  return div('row',div('identity',div('line',element('b','',isServer?row.title:row.name),badge(row.code),ended?'':badge('Active','ok')),
    muted(info.join(' · '))),isServer?button('Ban title',()=>addRule('server',row.title),'risk'):
      actions(button('Details',()=>inspect(row)),kind==='players'?accessControl(row):''));
}
function auditRow(entry){
  const title=entry.actor+' · '+entry.action;
  return div('row',div('identity',div('line',element('b','',entry.actor),badge(entry.action)),muted(date(entry.at))),
    button('Review',()=>open(title,muted(date(entry.at)+' UTC'),element('p','verbatim',entry.detail||'No further details.'))));
}
function listKey(){
  if(view==='accounts'&&owner&&$('filter').value==='audit')return 'audit';
  return view==='logs'?$('filter').value:view==='people'?'players':view;
}
function render(){
  if(view==='tags'||view==='feedback')return;
  const target=$('rows');
  $('pages').hidden=true;
  if(!snapshot){target.replaceChildren(div('empty','Loading server activity…'));return}
  const query=$('search').value.trim().toLowerCase(),filter=$('filter').value;
  const kind=listKey();
  const source=snapshot[kind]||[];
  if(view==='accounts')$('search').placeholder=kind==='audit'?'Admin or action':views.accounts[1];
  const list=source.filter(item=>{
    if(query){
      const parts=[item.title,item.code,item.name,item.username,item.ip,item.user,item.region,item.agent,item.text,item.value,item.reason,item.actor,item.action];
      if(kind==='live')for(const user of item.players)parts.push(user.name);
      if(!parts.some(v=>typeof v==='string'&&v.toLowerCase().includes(query)))return false;
    }
    if(kind==='live'&&filter!=='all')return filter==='private'?item.private:item.phase===filter;
    if(kind==='players'&&filter!=='all')return (filter==='online')===!item.leftAt;
    if(kind==='accounts'&&filter!=='all')return filter==='pending'?item.pending:!item.pending;
    if(kind==='chat'&&filter!=='all')return filter==='team'?item.channel==='team':item.blocked===(filter==='blocked');
    if(kind==='rules'&&filter!=='all')return item.type===filter;
    return true;
  });
  page=Math.max(0,Math.min(page,Math.ceil(list.length/size)-1));
  const start=page*size,subset=list.slice(start,start+size);
  const draw=({live:roomCard,rules:ruleRow,chat:chatRow,accounts:accountRow,audit:auditRow})[kind]||((item)=>historyRow(item,kind));
  if(!subset.length){
    const blank={live:'No servers online',players:'No pilot sessions recorded',servers:'No server history',connections:'No connections recorded',chat:'No messages yet',rules:'No restrictions applied',accounts:'No admin accounts listed',audit:'No admin activity recorded'};
    target.replaceChildren(div('empty',element('h3','',source.length?'No matching results':blank[kind]),
      muted(source.length?'Try another search or filter.':'New activity will appear here automatically.')));
  }else target.replaceChildren(...subset.map(draw));
  $('pages').hidden=list.length<=size;
  $('count').textContent=(start+1)+'–'+(start+subset.length)+' of '+number(list.length);
  $('previous').disabled=page===0;
  $('next').disabled=start+size>=list.length;
}
setInterval(sync,3000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
api('session').then(enter).catch(e=>lock(e.status===401?'':'Could not resume a session. Sign in to continue.'));
