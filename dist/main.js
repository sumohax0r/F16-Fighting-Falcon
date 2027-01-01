import {createPresence} from './presence.js';
import {patchNotice} from './patch-client.js';
import {playerBuild} from './multiplayer-client.js';
import {track} from './analytics.js';
import {createLobby} from './lobby.js';
import {matchOptions,canManage} from './match-menu.js';
import {installEscape} from './escape.js';
import {flightTools} from './flight-tools.js';
import {installPadMenu,standardPad} from './pad-menu.js';
import {flightBindings,shortcuts,shortcutKeys} from './inputs.js';
import {controlGuide,devices} from './control-guide.js';
import {fullscreenControl} from './fullscreen.js';
import {configure,presets,presetName,capacity,loadBand} from './payload.js';
import {targetType,targetTypes,strikeSelector,weatherStrip,departure} from './free-setup.js';
import {bayOptions,stationDeck,fittingNote} from './bay-controls.js';
import {frameCadence,menuFps,flightRates} from './instrumentation.js';
import {motionBlurPreference} from './profile.js';
import {profiles,graphicsTier,setTier} from './fidelity.js';
import {autoMotion,chooseEffect,cleanEffects,effectChoice} from './render-options.js';
import {advancedGraphics,motionNames,overridesLabel} from './render-settings.js';
import {watchDownloads,preparing,report} from './assets.js';
import {icon} from './icons.js';
import {pilotStrip,careerHeader,sortieBadge,briefingReward,settleSortie} from './commendations.js';
import {difficultyNames,difficultyTier} from './difficulty.js';
import {tourBoard,nextTourOrder,acceptOrder,bindOrder,orderPicker,orderSummary} from './wing-tour.js';
import {bindSorties,missionSteps,firstMove,briefingActions,prepareTakeoff} from './briefing.js';
import {mountLiveries} from './liveries.js';
import {createStory,storySelection,storyChapter,completeStory,storyNext,storyCheckpoint} from './story.js';
import {missions,locations} from './missions.js';
import {practiceRecap} from './sandbox.js';
import {fronts} from './atmosphere.js';
import {createSound} from './sound.js';
import {FT,NM} from './flight.js';

const $=id=>document.getElementById(id),sound=createSound();
const coarse=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const settings={theme:0,menuSound:0,...motionBlurPreference({},motion.matches),loadout:configure(),enemies:false,wingman:false,difficulty:1,targets:false,autoQuality:true,stats:false,nativeResolution:true,flightLimit:0,adaptiveScenery:true,adaptiveClouds:true,touch:coarse,location:0,weather:0,volume:.30,musicVolume:.10,lobbyMusic:true,flightMusic:true,mute:false,assist:false,invert:true,radio:true,shake:true,quality:coarse?0:1,view:0,hints:true,records:{}};
settings.radioVolume=1;
settings.readability=0;
const storage='f16-fighting-falcon-v1',storyId='ninth-channel';
function migrateStory(profile){
  if(profile.storyId===storyId)return false;
  // Both campaigns have fifteen chapters. A valid old count would otherwise
  // unlock unrelated flights. Keep career, records and aircraft settings intact.
  const {storyProgress,storyFlags}=profile;
  if(storyProgress!==undefined||storyFlags!==undefined){
    profile.retiredStory={storyProgress,storyFlags};
  }
  profile.storyId=storyId;
  profile.storyProgress=0;
  profile.storyFlags={};
  return true;
}
try{
  // One-time migration keeps earned mission records and user choices.
  const saved=localStorage.getItem(storage);
  const previous=JSON.parse(saved??localStorage.getItem('viper-v1')??'{}');
  if(!saved&&previous.volume===.74)delete previous.volume;
  // Weather is a choice for this session. Always join the Fair loading
  // frame on a fresh visit, including upgrades from a saved storm.
  Object.assign(settings,previous,motionBlurPreference(previous,motion.matches),{weather:0});
  settings.loadout=configure(settings.loadout);
  const upgraded=migrateStory(settings);
  if(upgraded||!saved){
    localStorage.setItem(storage,JSON.stringify(settings));
    if(!saved)localStorage.removeItem('viper-v1');
  }
}catch{migrateStory(settings)}
// A flight cap is opt-in per browser. The former boolean default
// was also stored by unrelated settings changes in the previous build.
delete settings.limit60;
settings.effects=cleanEffects(settings.effects);
settings.reducedMotion=motion.matches;
settings.autoQuality=settings.autoQuality!==false;
// Preserve the old Performance, Balanced and High selections as Low,
// Medium and High. Auto is re-evaluated after warm-up on every launch.
setTier(settings,graphicsTier(settings));
settings.difficulty=difficultyTier(settings.difficulty);
settings.targetType=targetType(settings.targetType);
settings.bindings=flightBindings(settings.bindings);
if(!Number.isInteger(settings.flightLimit)||settings.flightLimit<0||settings.flightLimit>=flightRates.length)settings.flightLimit=0;
const looks=['Graphite','Field','Ice','Amber'];
function applyLook(){
  document.documentElement.dataset.theme=(looks[settings.theme]||looks[0]).toLowerCase();
}
applyLook();
document.body.dataset.readability=settings.readability;
function save(){try{localStorage.setItem(storage,JSON.stringify({...settings,weather:0}))}catch{}}
let engine=null,active=false,dialog='',gamePromise=null,currentId=0,loading=false,generation=0,finished=false,exitDialog=null;
let lastFocus=null;
function score(){
  const enabled=active?settings.flightMusic:settings.lobbyMusic;
  const audible=enabled&&!settings.mute&&settings.volume>0&&!document.hidden;
  sound.music(active?'flight':'lobby',audible?settings.musicVolume:0);
}
function audio(){
  score();
  sound.volume(settings.mute?0:settings.volume);
  sound.radio(settings.radio,settings.radioVolume);
  $('volumeMenu').innerHTML=$('mute').innerHTML=icon(settings.mute||!settings.volume?'mute':'volume');
  const vol=Math.round(settings.volume*100);
  $('quickVolume').value=vol;
  $('volumeReadout').textContent=settings.mute?'Off':vol+'%';
  if($('soundLevel'))$('soundLevel').textContent=vol+'%';
  if($('musicLevel'))$('musicLevel').textContent=Math.round(settings.musicVolume*100)+'%';
  if($('radioLevel'))$('radioLevel').textContent=Math.round(settings.radioVolume*100)+'%';
  if($('s-radioVolume'))$('s-radioVolume').disabled=!settings.radio;
  if($('warningGuide')){
    $('warningGuide').disabled=settings.mute||!vol;
    if($('warningGuide').disabled)sound.audition();
  }
  if($('hearClick'))$('hearClick').disabled=settings.mute||!vol||settings.menuSound===3;
  $('mute').title=settings.mute?'Enable sound':'Mute sound';
  $('mute').setAttribute('aria-label',$('mute').title);
}
function select(){sound.start();sound.play('menu',settings.menuSound)}
// Record intentional navigation at entry points. Rendering a modal, restoring
// a parent screen and moving focus through the roster are not new visits.
const menuOpen=menu=>track('menu_open',{menu});
const slug=key=>key.replace(/[A-Z]+/g,s=>'_'+s.toLowerCase());
function loadError(stage,error){
  track('load_error',{stage,error_kind:/webgl/i.test(error?.message)?'webgl':'asset'});
}
function weather(){
  const w=fronts[settings.weather];
  $('weather').innerHTML=icon(w.icon)+w.name+icon('down');
  $('weatherOptions').innerHTML=fronts.map((s,i)=>'<button data-weather="'+i+'">'+icon(s.icon)+'<span>'+s.name+'<small>'+s.brief+'</small></span>'+(s===w?icon('check'):'')+'</button>').join('');
}
function weatherMenu(open){
  if(open)menuOpen('weather');
  $('weatherOptions').hidden=!open;
  $('weather').setAttribute('aria-expanded',String(open));
}
function startingPoint(){
  const location=locations[settings.location]||locations[0];
  $('location').innerHTML=icon('pin')+location.name+icon('down');
  $('locations').innerHTML='<div class="briefTag">Free Flight start</div>'+locations.map((s,i)=>
    '<button data-location="'+i+'"><span>'+s.name+'<small>'+s.brief+'</small></span>'+(s===location?icon('check'):'')+'</button>').join('');
}
function locationMenu(open){
  if(open)menuOpen('location');
  $('locations').hidden=!open;
  $('location').setAttribute('aria-expanded',String(open));
}
$('location').onclick=()=>{select();locationMenu($('locations').hidden)};
audio();weather();startingPoint();
// Unlock audio on the first intentional gesture, including a drag on the jet.
function unlockSound(){
  sound.start();
  document.removeEventListener('pointerdown',unlockSound,true);
  document.removeEventListener('keydown',unlockSound,true);
}
document.addEventListener('pointerdown',unlockSound,true);
document.addEventListener('keydown',unlockSound,true);
const releaseMenu=$('releaseMenu'),historyPanel=$('releaseHistory');
const releases=[...historyPanel.querySelectorAll('[role=tab]')];
function positionHistory(){
  if(historyPanel.hidden)return;
  const anchor=releaseMenu.getBoundingClientRect();
  const parent=historyPanel.offsetParent.getBoundingClientRect();
  const left=Math.min(anchor.left,innerWidth-historyPanel.offsetWidth-12);
  historyPanel.style.left=Math.round(Math.max(12,left)-parent.left)+'px';
  historyPanel.style.top=Math.round(anchor.bottom-parent.top+6)+'px';
  historyPanel.style.setProperty('--room-below',Math.floor(innerHeight-anchor.bottom-18)+'px');
}
function chooseRelease(tab){
  for(const item of releases){
    const active=item===tab,panel=$(item.getAttribute('aria-controls'));
    item.tabIndex=active?0:-1;item.setAttribute('aria-selected',String(active));
    panel.hidden=!active;
    if(active)panel.scrollTop=0;
  }
  tab.focus({preventScroll:true});
  tab.scrollIntoView({block:'nearest',inline:'nearest'});
}
function releaseNotes(open,restore=false){
  historyPanel.hidden=!open;
  releaseMenu.setAttribute('aria-expanded',String(open));
  if(open){
    menuOpen('release_notes');mixer(false);weatherMenu(false);locationMenu(false);
    positionHistory();chooseRelease(releases[0]);
  }else if(restore)releaseMenu.focus({preventScroll:true});
}
releaseMenu.onclick=()=>{select();releaseNotes(historyPanel.hidden,true)};
$('closeHistory').onclick=()=>{select();releaseNotes(false,true)};
historyPanel.onclick=e=>{
  const tab=e.target.closest('[role=tab]');
  if(tab){select();chooseRelease(tab)}
};
historyPanel.onkeydown=e=>{
  const i=releases.indexOf(e.target);
  if(i<0)return;
  const count=releases.length;
  const index={ArrowRight:(i+1)%count,ArrowLeft:(i+count-1)%count,Home:0,End:count-1}[e.key];
  if(index!==undefined){e.preventDefault();chooseRelease(releases[index])}
};
function dismissHistory(e){
  if(!historyPanel.hidden&&!e.target.closest('#releaseMenu,#releaseHistory'))releaseNotes(false);
}
document.addEventListener('pointerdown',dismissHistory);
document.addEventListener('focusin',dismissHistory);
window.addEventListener('resize',positionHistory);
function mixer(open){
  if(open)menuOpen('mixer');
  $('mixer').hidden=!open;
  $('volumeMenu').setAttribute('aria-expanded',String(open));
}
$('volumeMenu').onclick=()=>mixer($('mixer').hidden);
$('quickVolume').oninput=e=>{settings.volume=+e.target.value/100;settings.mute=false;audio();save()};
$('quickVolume').onchange=()=>{select();settingChanged('volume')};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#mixer,#volumeMenu'))mixer(false)});
$('mute').onclick=()=>{settings.mute=!settings.mute;audio();save();select();settingChanged('mute')};
$('weather').onclick=()=>{select();weatherMenu($('weatherOptions').hidden)};
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-weather]');
  if(btn){
    const choice=+btn.dataset.weather;
    if(fronts[choice]&&choice!==settings.weather){settings.weather=choice;settingChanged('weather')}
    select();weather();save();$('weather').focus();
  }
  const place=e.target.closest('[data-location]');
  if(place){
    const choice=+place.dataset.location;
    if(locations[choice]&&choice!==settings.location){settings.location=choice;settingChanged('location')}
    select();startingPoint();save();$('location').focus();
  }
  if(!e.target.closest('#weather'))weatherMenu(false);
  if(!e.target.closest('#location'))locationMenu(false);
});
const fullscreen=fullscreenControl($('expand'),sheet=>{
  if(dialog)return;
  if(sheet){
    if(active&&!inMatch())engine.pause();
    menuOpen('install');
    modal('Play full screen',sheet,active?resume:null);
    $('shade').className='installMode';
  }else if(active)engine.toast('Full screen unavailable');
  else modal('Full screen','<p>This browser restricts full screen. Use your browser’s full screen command to expand the game.</p>');
});
const tools=flightTools(settings,select);
function goBack(){
  if(tools.close(true))return;
  if(!historyPanel.hidden){releaseNotes(false,true);return}
  if(lobby.dismissChat())return;
  if($('resetKit')?.open){$('keepKit').click();return}
  if($('confirmStrike')?.open){$('confirmStrike').close();return}
  if(!$('replay').hidden){$('closeTape').click();return}
  if(viewer){$('dismiss').click();return}
  if(dialog==='Loadout'&&$('choices')){$('parts').querySelector('[aria-expanded=true]').click();return}
  if(!$('mixer').hidden){mixer(false);$('volumeMenu').focus();return}
  if(loading)cancelLoad();else if(dialog)back();else if(active)pause();else {weatherMenu(false);locationMenu(false)}
}
installEscape(goBack);
installPadMenu(()=>{
  if(loading)return $('loading');
  if(!historyPanel.hidden)return historyPanel;
  if(dialog)return $('panel').querySelector('dialog[open]')||$('panel');
  if(viewer)return $('showcase');
  if(!$('replay').hidden)return $('replay');
  if(!active&&!$('menu').hidden&&$('menu').classList.contains('live'))return $('menu');
},goBack);
$('expand').onclick=()=>{select();fullscreen()};
document.addEventListener('fullscreenchange',()=>{
  track('setting_change',{setting:'fullscreen',option:Number(!!document.fullscreenElement)});
  $('expand').innerHTML=icon(document.fullscreenElement?'shrink':'expand');
  $('expand').setAttribute('aria-label',$('expand').title=document.fullscreenElement?'Exit full screen':'Full screen');
});
function modal(title,html,back=null){
  tools.close();
  if($('warningGuide'))sound.audition();
  if(!dialog)lastFocus=document.activeElement;
  mixer(false);releaseNotes(false);
  $('shade').className='';
  $('panelHeading').textContent=dialog=title;$('content').innerHTML=html;$('shade').hidden=false;
  $('panel').scrollTop=0;
  $('menu').inert=$('flight').inert=true;
  if(inMatch())engine.matchOverlay(true);
  exitDialog=back;
  $('close').focus({preventScroll:true});activity();
}
let closeChart;
function hide(){
  if($('warningGuide'))sound.audition();
  closeChart?.();closeChart=null;
  $('shade').hidden=true;dialog='';exitDialog=null;activity();
  $('menu').inert=$('flight').inert=false;
  if(inMatch())engine.matchOverlay(false);
  if(lastFocus && lastFocus.offsetParent)lastFocus.focus({preventScroll:true});
}
function back(){
  if(!dialog)return;
  select();
  if(exitDialog)exitDialog();
  else hide();
}
$('close').onclick=back;
$('shade').addEventListener('click',e=>{if(e.target===$('shade'))back()});
const button=(name,txt,ico,primary=false)=>'<button data-go="'+name+'" class="'+(primary?'primary ':'')+'action">'+(ico?icon(ico):'')+txt+'</button>';
const options=(field,names,auto='')=>'<select id="s-'+field+'" data-set="'+field+'">'+(auto?'<option value="-1">Auto · '+auto+'</option>':'')+names.map((n,i)=>'<option value="'+i+'" '+(i===settings[field]?'selected':'')+'>'+n+'</option>').join('')+'</select>';
const row=(field,title,control,help='')=>'<div class="row"><label for="s-'+field+'">'+title+(help?'<small>'+help+'</small>':'')+'</label>'+control+'</div>';
const toggle=(key,title,help)=>row(key,title,'<input type="checkbox" data-set="'+key+'" id="s-'+key+'" '+(settings[key]?'checked':'')+'>',help);
const difficultyRow=(label='NPC difficulty')=>row('difficulty',label,options('difficulty',difficultyNames));
const profileDetails=[
  'Lightest scenery, simpler clouds and basic shading.',
  'Adds terrain detail, tree canopies and sharper textures.',
  'Adds local shadows, sunlight shafts and edge smoothing.',
  'Adds temporal smoothing, water reflections and fine rock detail.',
  'Full shadows, cloud lighting, reflections and close-up surface detail.'
];
const sections=['Graphics','Flight','Controls','Audio'];
const desc={
  motionBlur:'Speed widens the view and blurs scenery toward the edges. Afterburner adds a brief chase camera pullback. The jet and instruments stay sharp.',
  theme:'Choose the menu palette. Flight symbology and warning colors stay consistent in every style.',
  quality:'Auto starts at Ultra and remembers the highest preset that sustains 50 FPS.',
  nativeResolution:'Use your display’s resolution up to 4K. Turn this off to let the graphics profile control output resolution too.',
  flightLimit:'Uncapped follows your display refresh rate. The menu is limited to '+menuFps+' FPS.',
  adaptiveScenery:'Reduce scenery resolution in complex scenes to protect frame rate. The aircraft and instruments stay sharp.',
  adaptiveClouds:'Reconstruct clouds over successive frames and ease the workload during slow frames.',
  stats:'See frame rate, resolution, draw calls and GPU time when available. Press ~ to toggle the overlay.',
  difficulty:'Easy gives you a wider lock and more time to evade in Free Flight. Harder pilots react sooner and turn faster. The host chooses co-op difficulty.',
  weather:'Choose daylight, moonlight, thunderstorms or moving weather fronts. Changes also apply when you resume a flight.',
  view:'Chase follows slightly to the side. Cycle cameras in flight with C.',
  assist:'Limit bank angle and roll the wings level when you release the controls.',
  shake:'Feel runway texture, wind and high loads through subtle camera motion.',
  touch:'Show the flight stick, throttle slider and tilt controls. Hold your phone sideways to fly.',
  invert:'Turn on to pull down to climb with arrows, mouse or touch. The gamepad always climbs when you pull back.',
  hints:'Show a short control guide at the start of each flight.',
  volume:'Adjust all sounds including music. The home speaker controls the same mix.',
  musicVolume:'Set the music level relative to the master volume. Radio calls briefly lower the music.',
  radioVolume:'Adjust crew voices and tower calls. Missile warnings have a separate sound and remain active.',
  readability:'Make flight instructions and subtitles easier to read against snow and bright clouds.',
  lobbyMusic:'Play First Light in the main menu, hangar and mission briefing.',
  flightMusic:'Play Slipstream during flights. Turn both music switches off to hear only the game sounds.',
  mute:'Silence the game without changing the volume level.',
  menuSound:'Choose a click for menus and equipment changes. Select a sound to hear it, or use Preview to listen again. Off leaves flight audio intact.',
  radio:'Hear mission instructions and flight calls.'
};
// Only authored setting keys and bounded choices leave this module. Volume is
// grouped in tens of percent and recorded on change, never while dragging.
function settingChanged(key){
  if(!Object.hasOwn(desc,key)&&!['enemies','wingman','targets','targetType','location'].includes(key))return;
  const option=key==='targetType'?Object.keys(targetTypes).indexOf(settings.targetType):key==='quality'?(settings.autoQuality?-1:settings.fidelity):
    key==='volume'||key==='musicVolume'||key==='radioVolume'?Math.round(settings[key]*10):Number(settings[key]);
  if(Number.isInteger(option)&&option>=-1&&option<=Math.max(10,locations.length-1)){
    track('setting_change',{setting:slug(key),option});
  }
}
function outputReadout(){
  if(!$('s-quality'))return;
  const compact=innerWidth<1050,separator=compact?' / ':'   /   ';
  const pixels=$('world').width+(compact?'×':' × ')+$('world').height;
  $('detailReadout').textContent=profiles[settings.fidelity]+separator+pixels+
    (settings.autoQuality?separator+engine.graphicsTarget+' FPS threshold':'');
  $('s-quality').options[0].textContent='Auto · '+profiles[engine.autoProfile()];
  $('s-motionBlur').options[0].textContent='Auto · '+motionNames[autoMotion(settings)];
  $('effectCount').textContent=overridesLabel(settings);
}
// A paused flight can rotate while Graphics is open. Read after the
// renderer has resized so the displayed numbers match its new buffer.
let fxPanel;
window.addEventListener('resize',()=>requestAnimationFrame(()=>{
  if(dialog==='Advanced graphics')fxPanel?.refresh();
  else outputReadout();
}));
function advanced(){
  fxPanel=advancedGraphics({modal,engine,select,save,settings,inFlight:active,back(){
    fxPanel=null;
    preferences('Graphics');
    $('advancedGraphics').focus({preventScroll:true});
  }});
}
function describe(key){
  if(!$('settingTitle')||!desc[key])return;
  const line=$('s-'+key).closest('.row');
  $('settingTitle').textContent=line.querySelector('label').textContent;
  $('settingInfo').textContent=key==='quality'?
    (settings.autoQuality?desc.quality+' ':'')+profileDetails[settings.fidelity]:desc[key];
  $('options').nextElementSibling.querySelector('.scope').classList.toggle('themePreview',key==='theme');
  outputReadout();
  for(const item of $('options').querySelectorAll('.row'))item.classList.toggle('chosen',item===line);
}
function preferences(tab='Graphics',device=standardPad()?'Gamepad':settings.touch?'Mouse & touch':'Keyboard'){
  if(dialog!=='Settings')menuOpen(tab==='Controls'?'controls':'settings');
  else if(sections.includes(tab)&&$('tab-'+tab).getAttribute('aria-selected')!=='true')menuOpen(tab.toLowerCase());
  const profile='<select id="s-quality" data-set="quality"><option value="-1">Auto · '+
    profiles[engine.autoProfile()]+'</option>'+profiles.map((n,i)=>'<option value="'+i+'">'+n+'</option>').reverse().join('')+'</select>';
  const vol=Math.round(settings.volume*100);
  const settingsHTML={
    Graphics:()=>row('quality','Graphics profile',profile)+
      '<button class="row" id="advancedGraphics" data-go="advanced"><span>Advanced graphics</span><b id="effectCount"></b>'+icon('down')+'</button>'+
      toggle('nativeResolution','Native resolution')+
      row('flightLimit','Flight frame rate',options('flightLimit',flightRates.map(hz=>hz?hz+' FPS':'Uncapped')))+
      row('motionBlur','Motion blur',options('motionBlur',motionNames,motionNames[autoMotion(settings)]))+
      toggle('adaptiveScenery','Adaptive scenery')+toggle('adaptiveClouds','Adaptive clouds')+toggle('stats','Stats for nerds')+
      row('theme','Interface style',options('theme',looks)),
    Flight:()=>difficultyRow()+row('weather','Weather',options('weather',fronts.map(w=>w.name)))+
      row('view','Starting view',options('view',['Chase','Cockpit','Wide chase']))+
      toggle('assist','Bank assist')+toggle('shake','Camera vibration')+toggle('hints','Control hints')+
      row('readability','HUD and captions',options('readability',['Standard','High contrast','Large + contrast']))+
      '<div id="captionSample" aria-label="Caption preview"><b>Mercy</b> Falcon, join on my wing.</div>',
    Controls:()=>toggle('invert','Invert pitch')+toggle('touch','On-screen controls')+controlGuide(device,settings),
    Audio:()=>row('volume','Master volume','<input id="s-volume" type="range" min="0" max="100" value="'+vol+'" data-set="volume"><output id="soundLevel" for="s-volume">'+vol+'%</output>')+toggle('mute','Mute sound')+
      row('musicVolume','Music volume','<input id="s-musicVolume" type="range" min="0" max="100" value="'+Math.round(settings.musicVolume*100)+'" data-set="musicVolume"><output id="musicLevel" for="s-musicVolume">'+Math.round(settings.musicVolume*100)+'%</output>')+
      toggle('lobbyMusic','Lobby music')+toggle('flightMusic','In-flight music')+
      row('menuSound','Selection sound','<div class="soundPicker">'+options('menuSound',['Soft tap','Avionics','Toggle switch','Off'])+
        '<button id="hearClick" '+(settings.mute||!vol||settings.menuSound===3?'disabled':'')+'>'+icon('volume')+'Preview</button></div>')+toggle('radio','Radio calls')+
      row('radioVolume','Radio volume','<input id="s-radioVolume" type="range" min="0" max="100" value="'+Math.round(settings.radioVolume*100)+'" data-set="radioVolume" '+(settings.radio?'':'disabled')+'><output id="radioLevel" for="s-radioVolume">'+Math.round(settings.radioVolume*100)+'%</output>')+
      '<fieldset id="warningGuide" '+(settings.mute||!vol?'disabled':'')+'><legend>Preview cockpit warnings</legend>'+
      ['Tracking|Turn to break contact','Lock acquired|Start your break','Missile inbound|Bank and pull hard','Ally under fire|Cover your flight'].map((pair,i)=>{
        const [label,hint]=pair.split('|');
        return '<button data-alert="'+(i+1)+'">'+icon('volume')+'<span>'+label+'<small>'+hint+'</small></span></button>';
      }).join('')+'</fieldset>'
  };
  modal('Settings','<nav class="sectionTabs" role="tablist" aria-label="Settings">'+sections.map(t=>
    '<button id="tab-'+t+'" role="tab" data-section="'+t+'" aria-controls="options" aria-selected="'+(t===tab)+'" tabindex="'+(t===tab?0:-1)+'">'+t+'</button>').join('')+'</nav>'+
    '<div class="settingsGrid"><div role="tabpanel" aria-labelledby="tab-'+tab+'" id="options">'+settingsHTML[tab]()+'</div>'+
    '<aside class="briefing"><div class="scope" aria-hidden="true"><div class="miniMenu"><img src="falcon-logo.webp" alt=""><b>Free flight</b><span>Loadout</span><span>Missions</span><span>Multiplayer</span><span>Settings</span></div></div><h3 id="settingTitle"></h3><p id="settingInfo"></p><div id="detailReadout"></div></aside></div>'+
    '<div class="configFoot"><button data-go="back"><kbd>Esc</kbd> Back</button><img src="falcon-logo.webp" alt=""></div>',active?pauseMenu:null);
  $('shade').className='settingsMode';
  if($('s-quality')){
    $('s-quality').value=settings.autoQuality?'-1':String(settings.fidelity);
    $('s-motionBlur').value=effectChoice(settings,'motionBlur');
  }
  const show=e=>{
    const cue=e.target.closest('[data-alert]'),line=e.target.closest('.row');
    if(line?.id==='advancedGraphics'){
      $('options').querySelector('.chosen')?.classList.remove('chosen');
      line.classList.add('chosen');
      $('options').nextElementSibling.querySelector('.scope').classList.remove('themePreview');
      $('settingTitle').textContent='Advanced graphics';
      $('settingInfo').textContent='Adjust materials, lighting, world interaction and camera effects individually. Leave any effect on Auto to follow your graphics profile.';
      return;
    }
    const shortcut=line?.querySelector('[data-shortcut]');
    if(!cue&&!shortcut&&e.target.id!=='resetKeys'){
      describe(line?.querySelector('[data-set]')?.dataset.set);
      return;
    }
    $('options').querySelector('.chosen')?.classList.remove('chosen');
    if(cue){
      $('settingTitle').textContent=cue.querySelector('span').firstChild.textContent;
      $('settingInfo').textContent=[
        'Short pulses mean a fighter is tracking you. Change direction before it can lock.',
        'A steady tone means the enemy has a lock. Start a hard turn and watch for a launch.',
        'A rapid warble means the missile is coming for you. Bank and pull to evade.',
        'Two falling chirps mean a friendly aircraft or ship is under fire. Look for the named contact and cover it.'
      ][Number(cue.dataset.alert)-1];
    }else{
      $('settingTitle').textContent=shortcut?line.firstElementChild.textContent:'Reset keys';
      $('settingInfo').textContent=shortcut?'Choose a key for this flight action. Assigned keys are dimmed. The original key is '+shortcut.dataset.shortcut+'.':'Restore the seven flight shortcuts to their original keys. Other control preferences stay as they are.';
    }
  };
  $('options').onpointerover=show;
  $('options').addEventListener('focusin',show);
  describe($('options').querySelector('[data-set]').dataset.set);
  $('tab-'+tab).focus({preventScroll:true});
}
$('content').addEventListener('keydown',e=>{
  const tab=e.target.dataset.section;
  if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const i=e.key==='Home'?0:e.key==='End'?3:(sections.indexOf(tab)+(e.key==='ArrowLeft'?3:1))%4;
  preferences(sections[i]);
});
$('content').addEventListener('input',e=>{
  const el=e.target,k=el.dataset.set;
  if(!k)return;
  if(k==='volume'){settings.volume=+el.value/100;settings.mute=false;if($('s-mute'))$('s-mute').checked=false}
  else if(k==='musicVolume'||k==='radioVolume')settings[k]=+el.value/100;
  else if(k==='targetType')settings.targetType=targetType(el.value);
  else if(k==='quality'){
    // Read the recommendation before leaving manual mode. In Auto the
    // readout reports the active, potentially adapted quality instead.
    const useAuto=el.value==='-1';
    setTier(settings,useAuto?engine.autoProfile():+el.value);
    settings.autoQuality=useAuto;
  }else settings[k]=el.type==='checkbox'?el.checked:+el.value;
  if(k==='stats')showStats();
  if(k==='motionBlur')chooseEffect(settings,k,+el.value);
  if(k==='theme')applyLook();
  if(k==='readability')document.body.dataset.readability=settings.readability;
  if(['quality','nativeResolution','adaptiveClouds','adaptiveScenery','motionBlur'].includes(k))engine?.resize();
  if(k==='touch')engine?.touchControls();
  if(k==='view'&&active)engine?.view(settings.view);
  if(k==='invert'&&$('guide')){
    const device=$('guide').querySelector('[aria-pressed=true]').dataset.tab;
    const open=Array.from($('guide').querySelectorAll('details'),section=>section.open);
    $('guide').outerHTML=controlGuide(device,settings);
    $('guide').querySelectorAll('details').forEach((section,i)=>section.open=open[i]);
  }
  if(k==='location')startingPoint();
  if(dialog==='Free Flight')freeSummary();
  if(dialog==='Settings')describe(k);
  audio();weather();save();
});
$('content').addEventListener('change',e=>{
  const action=e.target.dataset.shortcut;
  if(shortcuts.includes(action)){
    const key=e.target.value;
    if(shortcutKeys.includes(key)&&!Object.values(settings.bindings).includes(key)){
      settings.bindings[action]=key;
      select();save();
    }
    refreshBindings(action);
    return;
  }
  const key=e.target.dataset.set;
  if(!key)return;
  if(key!=='mute')select();
  settingChanged(key);
});
function controlPanel(tab){preferences('Controls',tab)}
function refreshBindings(key){
  const used=Object.values(settings.bindings);
  for(const select of $('guide').querySelectorAll('[data-shortcut]')){
    select.value=settings.bindings[select.dataset.shortcut];
    for(const option of select.options)option.disabled=!option.selected&&used.includes(option.value);
  }
  $(key?'key-'+key:'resetKeys').focus({preventScroll:true});
}
function freeSummary(){
  for(const key of ['enemies','targets']){
    const detail=$(key+'Detail');
    detail.hidden=!settings[key];
    for(const field of detail.querySelectorAll('select,input'))field.disabled=detail.hidden;
    $('s-'+key).setAttribute('aria-controls',detail.id);
  }
  $('skyName').textContent=fronts[settings.weather].name;
  const plan=departure(settings);
  if(locations[settings.location]?.tanker&&!plan.missingBombs&&!plan.missingMissiles)
    plan.help='Steer toward the diamond. Keep the white speed marker in the green band, then release the controls.';
  $('manifest').textContent=plan.manifest;
  const help=$('freeHelp');
  help.replaceChildren();
  for(const part of plan.help.split(/\b(Space|[A-Z0-9])\b/)){
    if(!settings.touch&&/^(Space|[A-Z0-9])$/.test(part)){
      const key=document.createElement('kbd');key.textContent=part;help.append(key);
    }else help.append(part);
  }
  if(plan.caution){
    const note=document.createElement('strong');note.textContent=plan.caution;help.append(note);
  }
  $('freeDeparture').classList.toggle('missingStores',plan.missingBombs||plan.missingMissiles);
}
function freeFlight(){
  if(dialog!=='Loadout')menuOpen('free_flight');
  modal('Free Flight','<div class="freeSetup">'+
    row('location','Start',options('location',locations.map(l=>l.name)))+
    weatherStrip(fronts,settings.weather,icon)+
    toggle('enemies','Enemy aircraft')+
    '<div class="freeDetail" id="enemiesDetail">'+difficultyRow()+toggle('wingman','Second enemy fighter')+'</div>'+
    toggle('targets','Strike targets')+
    '<div class="freeDetail" id="targetsDetail">'+row('targetType','Target type',strikeSelector(settings.targetType))+'</div></div>'+
    '<div id="freeDeparture"><div aria-live="polite"><div id="manifest"></div><p id="freeHelp"></p></div>'+
    '<div class="freeActions"><button data-go="kit">'+icon('loadout')+'Loadout</button>'+
    '<button data-go="launch" data-launch="0" class="primary bevel">Start flight</button></div></div>'+
    '<dialog id="confirmStrike" aria-labelledby="strikePrompt" aria-describedby="strikeWarning">'+
    '<h3 id="strikePrompt">Fly without bombs?</h3>'+
    '<p id="strikeWarning">Strike targets are on, but there are no bombs on your aircraft. Choose the Bombing run preset or add bombs to the inner or outer wings.</p>'+
    '<div><button data-go="kit" class="primary" autofocus>Open loadout</button>'+
    '<button data-go="flyAnyway">Fly anyway</button></div>'+
    '<button data-go="cancelStrike">Back to setup</button></dialog>');
  $('shade').className='freeMode';freeSummary();
}
let turntable=0;
function loadout(backTo=null,id=0){
  const {choices,names}=bayOptions(id);
  const history=[];
  const fixed=Object.values(choices).some(stores=>stores.length===1);
  let kit;
  menuOpen('loadout');
  modal('Loadout',
    '<div id="bayLoad" role="status"><svg class="loadFalcon" aria-hidden="true" viewBox="0 0 112 68"><use href="#loaderShape"/><use href="#loaderProfile"/></svg><strong>Loading loadout</strong></div>'+
    '<div class="bayStage" id="turntable" aria-label="Drag to rotate aircraft"></div>'+
    '<div id="bayControls" inert aria-busy="true">'+
      '<div class="baySpec">'+
        '<div class="bayModel"><b>F-16C</b><span id="customKit" hidden>'+(fixed?'Mission':'Custom')+'</span></div>'+
        '<dl id="kitSpec" aria-live="polite" aria-atomic="true"></dl>'+
        '<div id="presets" role="group" aria-label="Loadout presets">'+names.map(name=>'<button data-preset="'+name+'">'+name+'</button>').join('')+'</div>'+
        '<div class="kitNote"><span id="fitNote"></span><button id="undoFit" hidden>Undo</button></div>'+
        '<small>'+icon('orbit')+'Drag to rotate</small>'+
      '</div>'+
      '<div class="storeDeck" id="storeDeck"></div>'+
    '</div>'+
    '<dialog id="resetKit" aria-labelledby="kitPrompt"><h3 id="kitPrompt">Replace your custom loadout?</h3><p></p><div>'+
      '<button id="keepKit" autofocus>Keep custom</button><button id="applyKit" class="primary">Apply preset</button></div></dialog>',backTo);
  $('shade').className='bayMode';
  const stage=$('turntable'),deck=$('storeDeck'),prompt=$('resetKit'),loader=$('bayLoad'),controls=$('bayControls');
  let rail='',drag=null,raf=0,draw,chosen='',lift=0;
  const live=()=>stage.isConnected&&dialog==='Loadout';
  function ready(error){
    if(!live())return;
    if(error){
      loadError('loadout',error);
      console.error(error);
      draw=null;
      stage.textContent='Preview unavailable. You can still change equipment.';
      stage.classList.add('noBay');
    }
    loader.hidden=true;controls.inert=false;controls.setAttribute('aria-busy','false');
  }
  function refresh(){
    if(!draw||raf||!live())return;
    raf=requestAnimationFrame(()=>{
      raf=0;if(!live())return;
      try{
        draw(kit,turntable,lift);
        if(!loader.hidden)requestAnimationFrame(()=>ready());
      }catch(err){ready(err)}
    });
  }
  function update(redraw=true){
    kit=configure(settings.loadout,id);
    const kg=capacity(kit);
    const name=settings.customKit?'Custom':presetName(kit);
    for(const item of $('presets').querySelectorAll('button'))item.setAttribute('aria-pressed',String(item.dataset.preset===name));
    $('customKit').hidden=!fixed&&name!=='Custom';
    if(redraw){
      $('fitNote').textContent=fittingNote(id,choices,settings.loadout);
      const {level,mass,maximum}=loadBand(kit);
      $('kitSpec').innerHTML='<dt>Fuel</dt><dd>'+kg.toLocaleString('en-US')+' kg</dd>'+
        '<dt>Load</dt><dd class="fitWeight" data-band="'+level+'"><b>'+level+'</b> '+mass.toLocaleString('en-US')+' kg'+
        '<span class="loadScale" role="meter" aria-label="External load" aria-valuemin="0" aria-valuemax="'+maximum+
        '" aria-valuenow="'+mass+'" aria-valuetext="'+level+', '+mass+' kilograms" style="--filled:'+
        (100*mass/maximum).toFixed(2)+'%"></span></dd>';
    }
    deck.innerHTML=stationDeck(kit,rail,choices,id);
    $('undoFit').hidden=!history.length;
    if(redraw)refresh();
  }
  function remember(){
    if(history.length>=32)history.shift();
    history.push({loadout:settings.loadout,customKit:!!settings.customKit});
  }
  $('undoFit').onclick=e=>{
    e.stopPropagation();
    if(!history.length)return;
    select();
    Object.assign(settings,history.pop());
    save();update();
    if(!history.length)deck.querySelector('[aria-pressed=true],button:enabled').focus({preventScroll:true});
  };
  function previewStore(e){
    const detail=deck.querySelector('.storeDetail');
    if(!detail)return;
    const b=e?.target.closest('[data-option]')||deck.querySelector('[aria-pressed=true]');
    if(b){
      detail.dataset.store=b.dataset.option;
      detail.textContent=b.getAttribute('aria-description');
    }
  }
  deck.addEventListener('focusin',previewStore);
  deck.onpointerover=previewStore;
  deck.onpointerleave=()=>previewStore();
  function choosePreset(name){
    remember();
    settings.loadout=configure(presets[name]);settings.customKit=false;rail='';
    track('loadout_preset',{preset:presetName(settings.loadout).toLowerCase().replaceAll(' ','_')});
    save();update();
  }
  $('presets').onclick=e=>{
    const b=e.target.closest('[data-preset]');if(!b)return;
    e.stopPropagation();select();chosen=b.dataset.preset;
    if(presetName(settings.loadout)===chosen){
      if(settings.customKit)choosePreset(chosen);
      return;
    }
    if(settings.customKit||presetName(kit)==='Custom'||presetName(settings.loadout)==='Custom'){
      prompt.querySelector('p').textContent='The '+chosen+' preset will replace the equipment on all three pairs of stations.';
      prompt.showModal();
    }else choosePreset(chosen);
  };
  prompt.onclick=e=>{
    e.stopPropagation();
    if(!e.target.closest('button'))return;
    select();prompt.close();
    if(e.target.id==='applyKit')choosePreset(chosen);
  };
  function fold(){
    const k=rail;
    if(!k)return;
    rail='';update(false);deck.querySelector('[data-rail="'+k+'"]').focus({preventScroll:true});
  }
  deck.onclick=e=>{
    const b=e.target.closest('[data-rail],[data-option]');if(!b)return;
    e.stopPropagation();select();
    if(b.dataset.rail){
      if(rail===b.dataset.rail)return fold();
      rail=b.dataset.rail;update(false);
      const active=e.detail?deck.querySelector('[aria-expanded=true]'):deck.querySelector('[aria-pressed=true]');
      active.focus({preventScroll:true});
    }else if(rail&&b.dataset.option!==kit[rail]){
      remember();
      settings.loadout=configure({...settings.loadout,[rail]:b.dataset.option});
      if(['tip','outer','inner'].includes(rail))track('loadout_change',{rail,store:slug(settings.loadout[rail])});
      settings.customKit=true;save();update();
      deck.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }
  };
  deck.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const b=e.target.closest('[data-rail],[data-option]');if(!b)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      const row=b.parentElement;
      const items=[...row.querySelectorAll('button:enabled')];
      const offset=e.key==='ArrowLeft'?-1:1;
      items[(items.indexOf(b)+offset+items.length)%items.length].focus({preventScroll:true});
    }else if(e.key==='ArrowUp'&&b.dataset.rail){
      e.preventDefault();
      if(rail!==b.dataset.rail)b.click();
      else deck.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }else if(e.key==='ArrowDown'&&b.dataset.option){
      e.preventDefault();deck.querySelector('[aria-expanded=true]').focus({preventScroll:true});
    }
  };
  stage.onpointerdown=e=>{
    if(e.isPrimary){fold();stage.setPointerCapture(e.pointerId);drag=[e.clientX,turntable,e.clientY,lift]}
  };
  stage.onpointermove=e=>{
    if(!drag||!stage.hasPointerCapture(e.pointerId))return;
    lift=Math.max(0,Math.min(1,drag[3]+(e.clientY-drag[2])*3/innerHeight));
    turntable=drag[1]+(e.clientX-drag[0])*6.28/innerWidth;refresh();
  };
  stage.onlostpointercapture=()=>drag=null;
  stage.ondblclick=()=>{lift=turntable=0;refresh()};
  const sizeObserver=new ResizeObserver(()=>{if(!live()||!stage.clientWidth)sizeObserver.disconnect();else refresh()});
  sizeObserver.observe(stage);
  mountLiveries(controls,refresh);
  update();
  // Paint a complete loading frame before module evaluation, cube capture
  // and first-use shader compilation. Returning to the bay reuses its assets.
  requestAnimationFrame(()=>requestAnimationFrame(async()=>{
    if(!live())return;
    try{
      draw=await engine.hangar();
      if(!live())return;
      refresh();
    }catch(error){ready(error)}
  }));
}
const wingmark='<div class="badge"><img src="mark.svg" alt="">F-16</div>';
const board=[21,20,22,23,24,18,25];
const story=createStory({modal,settings,briefing:openChapter,sound});
let selection=0,storyMode=false,returnWeather=null;
const available=id=>storyMode?storySelection(settings,id).id===id:board.includes(id);
function resetBoard(){
  if(returnWeather!==null){settings.weather=returnWeather;returnWeather=null;weather()}
  storyMode=false;
}
function setForecast(choice){
  if(!fronts[choice])return;
  returnWeather??=settings.weather;
  settings.weather=choice;
  weather();
}
function openChapter(id){
  if(storySelection(settings,id).id!==id)return;
  resetBoard();storyMode=true;
  setForecast(storyChapter(id).weather);
  track('mission_select',{mission_id:id,from_result:Number(finished)});
  briefing(id);
}
function archive(id){resetBoard();story.open(id)}
function selectSortie(id){
  const panel=$('preview');
  if(!panel||!board.includes(id))return;
  selection=id;
  const m=missions[id];
  const image=$('sortieView');
  if(image.src!==new URL('sortie-frames/sortie-'+id+'.webp',document.baseURI).href){
    image.src='sortie-frames/sortie-'+id+'.webp';
  }
  panel.innerHTML='<div class="eyebrow">'+m.mode+' &nbsp; / &nbsp; '+m.duration+'</div><h3>'+m.name+'</h3><p>'+m.brief+'</p>'+briefingReward(id,settings)+orderSummary(id,settings);
  panel.scrollTop=0;
  return m.name;
}
function listMissions(){
  resetBoard();
  const render=id=>'<button class="sortie" data-id="'+id+'">'+icon(missions[id].icon)+'<span>'+missions[id].name+
    '<small class="sortieMeta">'+missions[id].mode+' · '+missions[id].duration+'</small></span>'+
    (sortieBadge(id,settings)||(settings.records[id]?'<span class="completed" aria-label="Completed">'+icon('check')+'</span>':''))+'</button>';
  const complete=board.filter(i=>settings.records[i]).length;
  modal('Missions','<img id="sortieView" alt="" decoding="async">'+wingmark+'<div class="operationGrid"><div class="roster"><h3>Single sorties</h3><div class="eyebrow">'+complete+' / '+board.length+' complete</div>'+
    careerHeader(settings,board)+'<div class="missionScroll" role="group" aria-label="Single sorties" aria-description="Select with the arrow keys, Home or End.">'+board.map(render).join('')+'</div></div>'+
    '<div class="highlight"><div id="preview" aria-live="polite" aria-atomic="true"></div><button class="primary bevel" id="openBrief">Briefing</button></div></div>');
  $('shade').className='dispatch';
  const initial=board.includes(selection)?selection:board.find(id=>!settings.records[id]);
  bindSorties([...$('content').querySelectorAll('.sortie')],$('openBrief'),initial,selectSortie,selectBriefing);
}
function tour(){
  modal('Wing tour',tourBoard(settings,missions),listMissions);
  $('shade').className='tourBoard';
}
function selectBriefing(id){
  if(!board.includes(id))return;
  resetBoard();setForecast(missions[id].weather);
  track('mission_select',{mission_id:id,from_result:Number(finished)});
  briefing(id);
}
function briefing(id){
  if(!available(id))return;
  sound.prepareRadio(id);
  if(!storyMode)selection=id;
  const m=missions[id];
  const plan=configure(settings.loadout,id);
  const chapter=storyMode?storyChapter(id):null;
  const gamepad=!!standardPad();
  const summary=m.facts.map(([label,value])=>'<div>'+label+'<strong>'+value+'</strong></div>').join('');
  modal(m.name,wingmark+
    '<div class="sortieBrief"><div class="briefCopy"><div class="eyebrow">'+(chapter?'The Ninth Channel · '+chapter.number:'Single sortie')+' &nbsp; / &nbsp; '+m.mode+'</div>'+
    '<h3>'+m.name+'</h3><p class="flightLesson">'+firstMove(id,m,settings,gamepad,true)+'</p>'+orderPicker(id,settings)+'<p class="story">'+(chapter?story.brief(chapter):m.story)+'</p><div class="flightFacts">'+summary+'</div>'+
    missionSteps(id,m,plan,text=>briefingActions(text,settings.touch,gamepad))+briefingReward(id,settings)+
    '<p class="best" id="missionBest" hidden></p></div><div class="briefSetup">'+
    row('weather','Weather',options('weather',fronts.map(w=>w.name)))+
    difficultyRow('Difficulty')+
    '<button class="missionKit" data-go="kit" data-mission="'+id+'">'+icon('loadout')+
      ((plan.tip!==settings.loadout.tip||plan.outer!==settings.loadout.outer||plan.inner!==settings.loadout.inner)?'Loadout · Mission equipment':'Loadout')+'</button>'+
    '<button data-go="launch" data-launch="'+id+'" class="primary bevel">Start flight</button></div></div>'+
    '<div class="missionAtlas"><canvas id="briefMap" aria-label="Route for '+m.name+'" aria-describedby="routeSteps" width="1280" height="960"></canvas><span>Preparing terrain…</span></div>',chapter?()=>archive(id):listMissions);
  $('shade').className='dispatch plan';
  bindOrder(id,settings,select,save);
  const map=$('briefMap');
  const record=$('missionBest'),tier=$('s-difficulty');
  const showBest=()=>{
    const key=timeKey(id),time=settings.records[key];
    record.hidden=!time;
    record.textContent=time?'Best time  ·  '+formatTime(time)+'  ·  '+difficultyNames[settings.difficulty]:'';
  };
  showBest();
  tier.addEventListener('change',showBest);
  Promise.all([getGame(),import('./briefmap.js')]).then(([,module])=>{
    if(!map.isConnected||dialog!==m.name)return;
    module.briefingMap(map,id,settings.difficulty);
    map.parentElement.classList.add('plotted');
  }).catch(error=>{
    loadError('briefing',error);
    map.nextElementSibling.textContent='Map unavailable';
    console.error(error);
  });
}
const presence=createPresence(({total,single,multi})=>{
  $('population').hidden=false;
  for(const [key,value] of [['liveTotal',total],['liveSolo',single],['liveMulti',multi]]){
    const el=$(key);
    if(el.textContent!==String(value))el.textContent=String(value);
  }
  lobby.population(multi);
});
const updates=patchNotice(playerBuild);
function activity(){
  const online=lobby.net.room?.phase==='playing';
  const patchScreen=dialog==='Game update';
  updates.show({online,flight:!patchScreen&&(online||loading||active&&!finished),result:patchScreen||finished});
  presence.setMode(lobby.net.room?'multi':active&&!finished?'single':'menu',active&&!finished&&!dialog&&!loading);
}
const lobby=createLobby({settings,updates,modal,hide,activity,matchState,notify:()=>sound.play('roomReady'),launch:net=>launch(0,net),returnToMenu:()=>menu(true)});
// Keep the draft in memory across Back and network failures. These unnamed
// fields have no form action or submit event for automatic form tracking.
const draft={title:'',description:'',pending:false,error:'',sent:false};
// Mobile keyboards can cover a fixed dialog without resizing the layout.
function sizeFeedback(){
  if(dialog!=='Feedback'||!window.visualViewport)return;
  const {height,offsetTop}=window.visualViewport;
  $('shade').style.setProperty('--feedback-top',offsetTop+'px');
  $('shade').style.setProperty('--feedback-height',height+'px');
  if(document.activeElement?.closest('#feedbackEditor'))document.activeElement.scrollIntoView({block:'nearest'});
}
window.visualViewport?.addEventListener('resize',sizeFeedback);
window.visualViewport?.addEventListener('scroll',sizeFeedback);
function feedback(){
  track('feedback_open');
  const fromPause=active;
  modal('Feedback',`
    <div id="feedbackEditor" role="group" aria-labelledby="panelHeading">
      <div class="feedbackField">
        <label for="feedbackTitle">Title</label><span id="feedbackTitleCount"></span>
        <input id="feedbackTitle" type="text" autocomplete="off" enterkeyhint="next" maxlength="100" required
          aria-describedby="feedbackTitleCount feedbackStatus" placeholder="Summarize your idea or issue">
      </div>
      <div class="feedbackField">
        <label for="feedbackDescription">Description</label><span id="feedbackDescriptionCount"></span>
        <textarea id="feedbackDescription" autocomplete="off" rows="6" maxlength="2000" required
          aria-describedby="feedbackDescriptionCount feedbackStatus" placeholder="What happened, or what would you change?"></textarea>
      </div>
      <div class="feedbackFoot">
        <div id="feedbackStatus" role="status" aria-atomic="true"></div>
        <button type="button" class="primary" id="feedbackSubmit" data-go="sendFeedback">Send feedback</button>
      </div>
    </div>
    <div id="feedbackSent" hidden>
      ${icon('check')}<strong>Feedback sent</strong>
      <p>Thanks for helping improve F-16 Fighting Falcon.</p>
      <button type="button" class="primary" id="feedbackBack" data-go="back">Done</button>
    </div>`,()=>{
    draft.sent=false;
    if(fromPause){
      pauseMenu();
      $('content').querySelector('[data-go="feedback"]').focus({preventScroll:true});
    }else{
      $('content').replaceChildren();hide();
    }
  });
  $('shade').className='feedbackMode';
  sizeFeedback();
  const title=$('feedbackTitle'),description=$('feedbackDescription');
  for(const [key,field] of [['title',title],['description',description]]){
    field.value=draft[key];
    const count=()=>$(field.id+'Count').textContent=field.value.length+' / '+field.maxLength;
    count();
    field.oninput=()=>{
      draft[key]=field.value;count();
      field.removeAttribute('aria-invalid');
      if(draft.error){draft.error='';feedbackState()}
    };
  }
  title.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();description.focus()}
  };
  feedbackState();
  if(!draft.sent&&!draft.pending&&!coarse)title.focus({preventScroll:true});
}
function feedbackState(){
  // A disconnect or Back may replace this dialog while the request is pending.
  if(dialog!=='Feedback')return;
  const editor=$('feedbackEditor'),status=$('feedbackStatus'),send=$('feedbackSubmit');
  if(draft.sent){
    editor.remove();$('feedbackSent').hidden=false;
    $('feedbackBack').setAttribute('aria-label','Feedback sent. Done');
    $('feedbackBack').focus();
    return;
  }
  $('feedbackTitle').readOnly=$('feedbackDescription').readOnly=send.disabled=draft.pending;
  send.textContent=draft.pending?'Sending…':'Send feedback';
  status.classList.toggle('error',!!draft.error);
  status.textContent=draft.error||(draft.pending?'Sending your feedback…':'Both fields are required. Leave out personal details.');
}
async function sendFeedback(){
  if(dialog!=='Feedback'||draft.pending||draft.sent)return;
  const title=$('feedbackTitle'),description=$('feedbackDescription');
  for(const [field,label] of [[title,'title'],[description,'description']]){
    if(!field.value.trim()||field.value.length>field.maxLength){
      draft.error=!field.value.trim()?'Enter a '+label+'.':'Limit the '+label+' to '+field.maxLength+' characters.';
      field.setAttribute('aria-invalid','true');feedbackState();field.focus();return;
    }
  }
  draft.title=title.value;draft.description=description.value;
  draft.error='';draft.pending=true;feedbackState();
  try{
    const response=await fetch('/multiplayer/feedback',{
      method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({title:draft.title.trim(),description:draft.description.trim()})
    });
    if(response.ok){
      const {id}=await response.json();
      if(Number.isSafeInteger(id)&&id>0){draft.sent=true;draft.title=draft.description=''}
    }
    if(!draft.sent){
      draft.error=response.status===429?'Too many reports. Wait a minute and try again.':
        response.status===400?'Check both fields for invalid characters and try again.':
        response.status===413?'Shorten your feedback and try again.':'Feedback is unavailable. Please try again later.';
    }
  }catch{draft.error='Couldn’t confirm delivery. Check your connection and try again.'}
  draft.pending=false;feedbackState();
  track('feedback_submit',{result:draft.sent?'sent':'failed'});
}
$('feedback').onclick=()=>{select();feedback()};
$('github').onclick=()=>track('github_open');
function inMatch(){
  return active&&!loading&&lobby.net.room?.phase==='playing';
}
let pendingMatchAction;
function matchState(room){
  if(!inMatch())return;
  engine.matchOverlay(!!dialog);
  const notice=$('matchPaused');
  notice.hidden=!room.paused;
  notice.lastElementChild.textContent=room.admin===lobby.net.id?'Open menu to resume':'Waiting for server owner';
  if(dialog==='Multiplayer'||dialog==='Reconfigure match'&&room.admin!==lobby.net.id)pauseMenu();
}
function reconfigure(){
  const net=lobby.net;
  if(!canManage(net.room,net.id,'lobby'))return;
  modal('Reconfigure match','<p id="matchNotice" role="status">End this match and return everyone to the lobby? Scores will reset. Pilots stay connected while you change the teams and settings.</p>'+
    '<div class="stack">'+button('back','Cancel','back',true)+button('lobby','Return everyone to lobby','pilots')+'</div>',pauseMenu);
}
async function manageMatch(action){
  const net=lobby.net,room=net.room;
  if(pendingMatchAction||!inMatch()||!canManage(room,net.id,action))return;
  const token=pendingMatchAction={};
  const current=()=>pendingMatchAction===token&&inMatch()&&room.code===net.room.code&&room.match===net.room.match;
  const control=$('content').querySelector('[data-go="'+({pause:'pauseMatch',resume:'resumeMatch',lobby:'lobby'})[action]+'"]');
  if(control)control.disabled=true;
  try{
    await net[action]();
    if(current()&&action==='resume'&&!net.room.paused&&dialog==='Multiplayer')resume();
  }catch{
    if(current()&&$('matchNotice')){
      $('matchNotice').textContent='The change could not be confirmed. Check the match status and try again.';
      $('matchNotice').classList.add('error');
    }
  }finally{
    if(pendingMatchAction===token)pendingMatchAction=null;
    if(control)control.disabled=false;
  }
}
function practiceReport(m){
  const recap=practiceRecap(m,settings.records);
  if(!recap)return '';
  if(recap.improved)save();
  return '<p><strong>'+recap.summary+'</strong><br>'+recap.tip+'</p>';
}
function pauseMenu(){
  if(inMatch()){
    const {paused,actions,notice}=matchOptions(lobby.net.room,lobby.net.id);
    const owner=actions.length?'<div class="ownerActions"><small>Server owner</small>'+
      actions.map(parts=>button(...parts)).join('')+'</div>':'';
    modal('Multiplayer','<p id="matchNotice" role="status">'+notice+'</p><div id="matchMenu" class="stack">'+
      button('resume',paused?'View aircraft':'Back to flight','play',!paused)+owner+
      button('map','Navigation map','map')+button('settings','Settings','cog')+button('feedback','Feedback','feedback')+
      button('menu','Leave server','home')+'</div>',resume);
    return;
  }
  modal('Flight paused',practiceReport(engine.practice())+'<div class="stack">'+button('resume','Resume flight','play',true)+button('review','Flight recorder','film')+
    button('map','Navigation map','map')+button('settings','Settings','cog')+button('feedback','Feedback','feedback')+
    button('restart','Restart flight','restart')+button('menu','Main menu','home')+'</div>',resume);
}
function pause(manual=true){
  // Fullscreen Escape and a backgrounded tab must settle the victory once.
  if($('missionSkip'))return $('missionSkip').click();
  if(!active||finished||loading||dialog)return;
  if(manual)menuOpen('pause');
  if(!inMatch())engine.pause();
  pauseMenu();
}
function resume(){
  if(!active||finished)return;
  hide();sound.start();if(!inMatch())engine.resume();
}
function showMap(source){
  if(!active||finished||loading)return;
  if(dialog==='Navigation map'){back();return}
  if(!inMatch())engine.pause();
  const tool=(name,title,body)=>'<button data-chart="'+name+'" title="'+title+'" aria-label="'+title+'">'+body+'</button>';
  modal('Navigation map',
    '<div id="chartInfo"><span></span><strong></strong><span></span></div>'+
    '<div id="chartViewport"><canvas id="chart" tabindex="0" aria-label="Navigation chart. Click to place a waypoint, drag to pan, or use arrows to pan and Enter to mark the center."></canvas>'+
    '<nav id="chartTools" aria-label="Map controls">'+tool('in','Zoom in (+)','+')+tool('out','Zoom out (−)','−')+
    tool('aircraft','Center on aircraft',icon('flight'))+tool('fit','Fit route (Home)',icon('expand'))+
    tool('overview','World map (End)',icon('map'))+'</nav></div>'+
    '<div id="chartBar">'+icon('pin')+'<div id="chartStatus" role="status"></div>'+
    '<button id="chartClear" data-chart="clear" aria-label="Clear waypoint" hidden>Clear</button>'+
    '<button class="primary" data-go="back" aria-label="Resume flight">'+icon('play')+'Resume <span>flight</span></button></div>',
    resume);
  $('shade').className='chartMode';
  closeChart=engine.map($('chart'),source==='keyboard'?'keyboard':source?.pointerType);
  track('map_open',{mission_id:currentId});
}
function timeKey(id,tier=settings.difficulty){
  return 'flight-'+id+'-skill'+tier;
}
function formatTime(t){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
function result(f,m){
  finished=true;
  const won=m.done&&!f.failure;
  const awards=settleSortie(f,m,settings);
  const elapsed=f.time+(currentId===25?m.storyFlight.penalty:0);
  const recordKey=timeKey(currentId,m.difficulty),record=settings.records[recordKey];
  const best=won&&(!record||elapsed<record);
  track('flight_result',{mission_id:currentId,won:won?1:0});
  if(best){
    settings.records[recordKey]=elapsed;
    if(!settings.records[currentId]||elapsed<settings.records[currentId])settings.records[currentId]=elapsed;
    track('personal_best',{mission_id:currentId,seconds:Math.round(elapsed)});
  }
  const flags={...settings.storyFlags,...m.storyFlight?.flags};
  if(won){
    // Replaying a chapter can improve a time or a ribbon. Only the first
    // campaign clear commits its choices to the subsequent chapters.
    if(storyMode&&completeStory(settings,currentId))settings.storyFlags=flags;
    save();
  }
  const stats=[['Flight time',formatTime(f.time)],['Distance',(f.distance/NM).toFixed(1)+' NM'],['Top speed','Mach '+f.maxMach.toFixed(2)],['Peak altitude',Math.round(f.maxAlt*FT).toLocaleString('en-US')+' ft']];
  if(currentId===25){
    stats[0]=['Race time',elapsed.toFixed(1)+' s'];
    stats[1]=['Flight time',f.time.toFixed(1)+' s'];
    stats[3]=['Photo penalty','+'+m.storyFlight.penalty+' s'];
  }
  if(won&&currentId===40)stats[3]=['Touchdown',Math.round(f.landSpeed*1.944)+' kt'];
  const next=won&&storyMode&&storyNext(currentId);
  const recovery=m.rescue?.status==='safe'?'Pilot recovered':m.rescue?'Recovery failed':'Flight ended';
  const report=m.rescue?m.rescue.status==='safe'?'Rescue beacon received. Your pilot survived, but the aircraft was lost.':
    m.rescue.reason+' Aim for open, level ground and flare just before touchdown.':f.failure;
  if(m.rescue)stats[3]=['Descent',formatTime(m.rescue.time)];
  const suggestion=won&&!storyMode&&nextTourOrder(currentId,settings,m.order?.code);
  const debrief=()=>{modal(won?'Mission complete':recovery,
    '<p>'+(won?(m.storyFlight?.reward||missions[currentId].outcome)+(best?' Personal best.':''):report)+'</p>'+
    (won&&!storyMode&&m.closingCall?'<p>'+m.closingCall+'</p>':'')+awards+practiceReport(m)+
    '<div class="stats">'+stats.map(([n,v])=>'<div>'+n+'<strong>'+v+'</strong></div>').join('')+'</div>'+
    (next?button('next','Next  ·  '+missions[next].name,'target',true):'')+
    (suggestion?button('nextOrder','Next challenge · '+suggestion.title+
      (suggestion.id===currentId?'':' / '+missions[suggestion.id].name),'target',true):'')+
    (won&&currentId&&!next?button('roster',storyMode?'Story archive':'All missions','map',!suggestion):'')+
    (won?button('continue','Continue in free flight','flight',!currentId):'')+
    button('restart',won?'Fly again':'Try again','restart',!won)+(currentId?button('rebrief','Review briefing','map'):'')+button('review','Flight recorder','film')+button('menu','Main menu','home'),menu);
    $('shade').className='flightResult';
    if(suggestion){
      const action=$('content').querySelector('[data-go=nextOrder]');
      action.dataset.id=suggestion.id;action.dataset.code=suggestion.code;
    }
  };
  if(storyMode&&won)story.scene(currentId,debrief,flags,m);
  else debrief();
}
function menu(stay=false,retain=false){
  if(!retain)resetBoard();
  pendingMatchAction=null;
  $('matchPaused').hidden=true;
  if(active&&!finished)engine.endFlight(stay===true?(lobby.net.room?'lobby':'disconnect'):'quit');
  if(stay!==true&&lobby.net.room)lobby.leave();
  generation++;loading=false;active=false;finished=false;score();
  $('menu').hidden=false;$('flight').hidden=true;$('loading').hidden=true;
  engine?.pause();engine?.disableTilt();hide();weather();showTitle();$('fly').focus({preventScroll:true});$('fly').blur();
}
watchDownloads((loaded,total)=>{
  const mb=n=>(n/1e6).toFixed(1);
  const size=mb(total);
  const bytes=mb(loaded).padStart(size.length,'\u2007')+' / '+size+' MB';
  $('flightBytes').textContent=bytes;
  $('loadProgress').value=loaded/Math.max(1,total);
  if(!$('menu').classList.contains('live')&&$('retryView').hidden){
    $('startBytes').textContent=bytes;
    $('startProgress').value=$('loadProgress').value;
  }
});
function getGame(){
  report();
  if(!gamePromise)gamePromise=import('./game.js').then(({createGame})=>createGame({settings,sound,pause,result,showMap,requireNewBuild})).then(e=>engine=e);
  return gamePromise;
}
function requireNewBuild(){
  if(!updates.stale)return false;
  if(loading){loading=false;$('loading').hidden=true}
  modal('Game update',button('menu','Main menu','home'),menu);
  return true;
}
async function launch(id,net=null){
  if(id!==0&&!available(id))return;
  if(loading||!net&&requireNewBuild())return;
  select();sound.play('silence');
  // A retry or direct chapter launch can bypass the briefing.
  if(id&&!net)sound.prepareRadio(id);
  const g=++generation;
  loading=true;hide();currentId=id;finished=false;
  $('loading').hidden=false;$('loadTitle').textContent=$('loadStatus').textContent='';
  try{
    const game=await getGame();
    if(g!==generation)return;
    await preparing('Starting flight systems');
    if(g!==generation||!net&&requireNewBuild())return;
    game.start(id,net,false,storyMode?settings.storyFlags:null);
    active=true;loading=!!id&&!net;score();activity();
    $('menu').hidden=true;$('flight').hidden=false;$('loading').hidden=true;
    tools.start(!!net);
    if(net)matchState(net.room);
    if(id&&!net){
      // Keep controls disabled and Escape bound to cancel until the staged
      // pose gives way to a running simulation. The briefing was consent.
      $('flight').inert=true;
      if(!await prepareTakeoff(()=>g===generation,select)||g!==generation)return;
      if(requireNewBuild())return;
      $('flight').inert=false;
      loading=false;activity();
      game.flyMission();
    }
  }catch(err){
    console.error(err);gamePromise=null;
    if(g!==generation)return;
    loadError('flight',err);
    $('loadTitle').textContent='Unable to launch';
    $('loadStatus').textContent=err.message?.includes('WebGL')?'This flight needs WebGL 2. Enable hardware acceleration or try another browser.':'A flight asset failed to load. Check your connection and try again.';
  }
}
function cancelLoad(){track('load_cancel',{});menu()}
$('cancelLoad').onclick=cancelLoad;
$('fly').onclick=()=>{select();freeFlight()};
$('loadout').onclick=()=>{select();loadout()};
$('story').onclick=()=>{select();menuOpen('story');archive()};
$('missions').onclick=()=>{select();menuOpen('missions');listMissions()};
$('settings').onclick=()=>{select();preferences()};
$('quickSettings').onclick=$('settings').onclick;
$('multiplayer').onclick=()=>{select();lobby.open()};
// Authority stays in the service. The menu needs just two flags and
// never reads a session cookie or stores credentials.
let checkingAccess=false;
async function portalAccess(){
  if(checkingAccess||document.hidden||active||viewer||$('menu').hidden)return;
  checkingAccess=true;
  const button=$('adminPortal');
  try{
    const r=await fetch('/admin/api/access',{credentials:'same-origin',cache:'no-store',
      redirect:'error',signal:AbortSignal.timeout(5000)});
    const access=r.ok?await r.json():{};
    button.hidden=!(access.pending||access.admin);
    button.title=access.pending?'Set up your admin account':'Admin portal';
  }catch{button.hidden=true}
  finally{checkingAccess=false}
}
window.addEventListener('focus',portalAccess);
document.addEventListener('visibilitychange',portalAccess);
setInterval(portalAccess,30000);
$('pause').onclick=pause;$('inMap').onclick=showMap;$('view').onclick=()=>engine.cycle();
$('matchPaused').onclick=pause;
$('info').onclick=()=>{if(!inMatch())engine.pause();controlPanel()};
// Read button state before the input handler applies a change. A tilt request
// is a user choice, regardless of the browser's permission decision.
$('touch').addEventListener('click',e=>{
  const id=e.target.closest('button')?.id;
  const tilt=$('tilt'),busy=tilt.getAttribute('aria-busy')==='true',enabled=tilt.getAttribute('aria-pressed')==='true';
  if(id==='tilt'&&!busy&&!enabled)track('mobile_control',{control:'tilt_request'});
  if(id==='joystick'&&(busy||enabled))track('mobile_control',{control:'joystick'});
  if(id==='center'&&enabled)track('mobile_control',{control:'recenter'});
},true);
const tapeActions=new Map([['playTape','playback'],['rate','speed'],['tapeCamera','camera'],['snapshot','photo'],['cleanTape','clean']]);
$('replay').addEventListener('click',e=>{
  const button=e.target.closest('button');
  const action=button?.closest('#marks')?'bookmark':tapeActions.get(button?.id);
  if(action)track('replay_action',{action});
});
$('playhead').addEventListener('change',()=>track('replay_action',{action:'seek'}));
$('content').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.alert){sound.start();sound.audition(+b.dataset.alert);return}
  if(b.id==='resetKeys'){
    settings.bindings=flightBindings();select();save();refreshBindings();return;
  }
  if(dialog==='Free Flight'){
    const prompt=$('confirmStrike');
    if(b.dataset.go==='launch'&&departure(settings).missingBombs){
      select();prompt.showModal();return;
    }
    if(prompt.contains(b)){
      prompt.close();
      if(b.dataset.go==='flyAnyway')return launch(0);
      if(b.dataset.go==='cancelStrike')return select();
    }
  }
  if(b.dataset.go==='back'){back();return}
  if(b.dataset.go!=='launch'&&b.dataset.go!=='restart')select();
  if(b.dataset.go==='kit')return dialog==='Free Flight'?loadout(freeFlight):loadout(()=>briefing(+b.dataset.mission),+b.dataset.mission);
  if(['in','out','aircraft','fit','overview','clear'].includes(b.dataset.chart)){
    track('map_action',{action:b.dataset.chart});
    return;
  }
  if(b.dataset.section)return preferences(b.dataset.section);
  if(b.dataset.tab){
    const guide=['keyboard','mouse_touch','gamepad'][devices.indexOf(b.dataset.tab)];
    if(guide&&b.getAttribute('aria-pressed')!=='true')track('control_guide',{guide});
    $('guide').outerHTML=controlGuide(b.dataset.tab,settings);
    $('guide').querySelector('[aria-pressed=true]').focus({preventScroll:true});return;
  }
  const review=()=>{
    $('shade').hidden=true;
    engine.review(()=>{$('shade').hidden=false;b.focus({preventScroll:true})});
    track('replay_open',{mission_id:currentId,from_result:Number(finished)});
  };
  const actions={
    advanced,feedback,sendFeedback,review,reconfigure,lobby:()=>manageMatch('lobby'),
    pauseMatch:()=>manageMatch('pause'),resumeMatch:()=>manageMatch('resume'),
    tour,
    pickOrder:()=>{
      const id=Number(b.dataset.id);
      if(dialog!=='Wing tour'||!board.includes(id)||!acceptOrder(settings,{id,code:b.dataset.code}))return;
      save();selection=id;selectBriefing(id);
    },
    nextOrder:()=>{
      const id=Number(b.dataset.id);
      if(!finished||storyMode||!board.includes(id)||!acceptOrder(settings,{id,code:b.dataset.code}))return;
      save();menu();selection=id;selectBriefing(id);
    },
    roster:()=>{const campaign=storyMode;menu();if(campaign)archive(currentId);else listMissions()},
    rebrief:()=>{menu(false,true);briefing(currentId)},launch:()=>launch(+b.dataset.launch),resume,map:showMap,settings:preferences,controls:()=>controlPanel(),menu,
    restart:()=>{
      track('flight_restart',{mission_id:currentId,from_result:Number(finished)});
      launch(currentId);
    },
    next:()=>{
      const n=storyNext(currentId);
      menu();openChapter(n);
    },
    continue:()=>{
      if(requireNewBuild())return;
      track('mission_continue',{mission_id:currentId});
      currentId=0;storyMode=false;finished=false;hide();engine.continueFlight();
    }
  };
  actions[b.dataset.go]?.();
});
window.addEventListener('keydown',e=>{
  if(dialog==='Feedback'&&(e.isComposing||!['Escape','Tab'].includes(e.code)))return;
  if(!e.repeat&&!e.isComposing&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&
    (e.code==='Backquote'||e.key==='~'||e.key==='\x60')&&!e.target.isContentEditable&&
    !e.target.matches?.('textarea,input:not([type=checkbox],[type=range])')){
    e.preventDefault();settings.stats=!settings.stats;showStats();save();settingChanged('stats');return;
  }
  if(!$('replay').hidden)return;
  if($('resetKit')?.open||$('confirmStrike')?.open){
    if(e.code==='Escape'){e.preventDefault();goBack()}
    return;
  }
  if(e.code==='Tab'&&dialog){
    const focus=Array.from($('panel').querySelectorAll('button:not([tabindex="-1"]),select,input,textarea')).filter(el=>!el.disabled&&el.getClientRects().length);
    if(document.activeElement===focus.at(-1)&&!e.shiftKey){e.preventDefault();focus[0].focus()}
    else if(document.activeElement===focus[0]&&e.shiftKey){e.preventDefault();focus.at(-1).focus()}
    return;
  }
  if(e.repeat)return;
  if(e.code==='Escape'){
    if(!e.defaultPrevented&&!(CSS.supports('selector(select:open)')&&e.target.matches?.('select:open')))goBack();
  }else if(e.code==='KeyF'&&!dialog&&!e.ctrlKey&&!e.metaKey)fullscreen();
  else if(e.code==='KeyP'&&active){if(dialog==='Flight paused'||dialog==='Multiplayer'&&inMatch())resume();else pause()}
  else if(e.code==='KeyM'&&active&&(!dialog||dialog==='Navigation map'))showMap('keyboard');
  else if(e.code==='Enter'&&$('menu').classList.contains('live')&&!active&&!viewer&&!dialog&&!loading&&document.activeElement===document.body)freeFlight();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause(false);score()});
window.addEventListener('blur',()=>pause(false));

let viewer=false,pan=[0,0,1,0],drag=null,renderShot=0;
const previewCadence=frameCadence();
let previewStart=0;
function inspectDraw(){
  if(renderShot||!viewer)return;
  renderShot=requestAnimationFrame(now=>{
    renderShot=0;
    if(!viewer)return;
    const animated=pan[3]===2&&!motion.matches;
    // Only the separate exhaust inspection runs at display rate up to
    // 240 Hz. The animated main menu retains its 120 FPS ceiling.
    if(!animated||previewCadence.due(now,240))engine.showcase(...pan,animated?Math.max(0,now-previewStart)*.001:0);
    if(animated)inspectDraw();
  });
}
async function inspect(){
  const g=++generation;
  loading=true;$('loading').hidden=false;$('loadTitle').textContent=$('loadStatus').textContent='';
  try{
    const game=await getGame();if(g!==generation)return;
    pan=[0,0,1,0];showAngle(0);game.showcase(...pan);viewer=true;loading=false;
    $('loading').hidden=$('menu').hidden=true;$('showcase').hidden=false;
    menuOpen('aircraft');
  }catch(error){
    gamePromise=null;console.error(error);
    if(g!==generation)return;
    loadError('aircraft',error);
    $('loadTitle').textContent='Unable to open viewer';$('loadStatus').textContent='This view requires WebGL 2.';
  }
}
$('inspect').onclick=inspect;
$('dismiss').onclick=()=>{viewer=false;$('showcase').hidden=true;menu()};
const fingers=new Map();
let pinch=0;
$('showcase').onpointerdown=e=>{
  if(e.target!==$('showcase'))return;
  fingers.set(e.pointerId,e);
  if(fingers.size===2){
    const [a,b]=fingers.values();pinch=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)*pan[2]
  }
  drag=[e.clientX,e.clientY,pan[0],pan[1]];$('showcase').setPointerCapture(e.pointerId);
};
$('showcase').onpointermove=e=>{
  if(!drag)return;
  fingers.set(e.pointerId,e);
  if(fingers.size===2){
    const [a,b]=fingers.values();pan[2]=Math.max(.63,Math.min(2.3,pinch/Math.max(5,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))));inspectDraw();return;
  }
  pan[0]=drag[2]-(e.clientX-drag[0])*.006;
  pan[1]=Math.max(-1.1,Math.min(1.15,drag[3]+(e.clientY-drag[1])*.004));
  inspectDraw();
};
$('showcase').onlostpointercapture=e=>{fingers.delete(e.pointerId);drag=null};
$('showcase').onwheel=e=>{pan[2]=Math.max(.63,Math.min(2.3,pan[2]*Math.exp(e.deltaY*.001)));inspectDraw()};
function showAngle(angle){
  previewStart=performance.now();previewCadence.reset();pan=[0,0,1,angle];
  for(const b of $('angles').querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.angle===angle));
  inspectDraw();
}
$('angles').onclick=e=>{
  const index=+e.target.dataset.angle,angle=['airframe','pilot','exhaust','cockpit'][index];
  if(angle&&index!==pan[3])track('aircraft_view',{angle});
  if(angle)showAngle(index);
};
$('showcase').ondblclick=()=>showAngle(pan[3]);

window.addEventListener('resize',inspectDraw);
// The title shares the real aircraft, terrain and renderer with gameplay.
const zone=$('orbitZone');
let titleLoop=0;
const orbit={x:0,y:0,held:false,reduced:motion.matches};
motion.addEventListener('change',()=>{
  orbit.reduced=motion.matches;
  settings.reducedMotion=motion.matches;
  if(settings.autoMotionBlur)Object.assign(settings,motionBlurPreference(settings,motion.matches));
  engine?.resize();
  if(dialog==='Advanced graphics')fxPanel?.refresh();
  else outputReadout();
});
zone.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||dialog||loading||viewer||active)return;
  zone.setPointerCapture(e.pointerId);
  orbit.x=orbit.startYaw=orbit.yaw||0;orbit.y=orbit.startTilt=orbit.tilt||0;
  orbit.startX=e.clientX;orbit.startY=e.clientY;
  orbit.held=true;
};
zone.onpointermove=e=>{
  if(!orbit.held||!zone.hasPointerCapture(e.pointerId))return;
  orbit.x=orbit.startYaw+(orbit.startX-e.clientX)*6.28/Math.min(innerWidth,innerHeight*1.3);
  orbit.y=Math.max(-.7,Math.min(.62,orbit.startTilt+(orbit.startY-e.clientY)*1.5/innerHeight));
};
zone.onlostpointercapture=zone.onpointerup=zone.onpointercancel=e=>{if(e.isPrimary)orbit.held=false};
function titleError(error){
  loadError('title',error);
  console.error('Could not display the 3D view',error);
  $('menu').classList.remove('live');
  $('startStatus').textContent=error?.message?.includes('WebGL')?'WebGL 2 unavailable. Enable graphics acceleration and reload.':'The 3D view could not load. Check your connection and reload.';
  $('startBytes').textContent='';
  $('startProgress').hidden=true;
  $('retryView').hidden=false;
}
$('world').addEventListener('webglcontextlost',()=>{
  if(!active&&!loading&&!viewer){
    cancelAnimationFrame(titleLoop);
    titleError(new Error('WebGL context lost'));
  }
});
function showStats(){
  $('telemetry').hidden=!settings.stats;
  if(!settings.stats)engine?.stats.hide();
  if($('s-stats'))$('s-stats').checked=settings.stats;
}
$('statsClose').onclick=()=>{settings.stats=false;showStats();save();settingChanged('stats')};
showStats();
async function showTitle(){
  cancelAnimationFrame(titleLoop);
  $('pilotStrip').innerHTML=pilotStrip(settings);
  const checkpoint=$('storyCheckpoint');
  checkpoint.textContent=storyCheckpoint(settings);
  checkpoint.hidden=!checkpoint.textContent;
  portalAccess();
  const title=$('menu');
  orbit.held=false;
  if(!engine)title.classList.remove('live');
  $('retryView').hidden=true;$('startProgress').hidden=false;
  const token=generation;
  let game;
  try{game=await getGame()}catch(error){
    if(token===generation){gamePromise=null;titleError(error)}
    return;
  }
  if(token!==generation||active||viewer||loading)return;
  try{game.resize()}catch(error){titleError(error);return}
  const cadence=frameCadence();
  let last=null;
  const loop=now=>{
    if(token!==generation||active||viewer||loading)return;
    // Orbit drags and the idle flyby share one ceiling. The flight
    // loop has its own clock, independent of the last menu frame.
    if(!document.hidden&&(last===null||!dialog||dialog==='Missions'||dialog==='Free Flight')&&cadence.due(now,menuFps)){
      try{game.titleFrame(last!==null?Math.max(0,Math.min(.08,(now-last)*.001)):0,dialog==='Missions',orbit)}
      catch(error){titleError(error);return}
      if(last===null){title.classList.add('live')}
      last=now;
    }
    titleLoop=requestAnimationFrame(loop);
  };
  loop(performance.now());
}
if(location.hash==='#aircraft')inspect();else showTitle().then(()=>{
  if(engine&&!active&&!dialog&&location.hash.startsWith('#join='))lobby.open(location.hash);
});
