import {storyScript,sceneLines} from './story-script.js';
import {storyArt,storyFrame} from './story-art.js';
import {caseEntry,fieldNotes} from './case-file.js';
import {campaignBrief,storyLetters} from './story-record.js';

// Keep the campaign disjoint from every independent and retired flight.
export const storyOrder=Object.freeze(storyScript.map((_,i)=>26+i));
const acts=['The wrong frequency','The missing minute','An open record'];
const chapters=storyOrder.map((id,index)=>({
  id,number:index+1,act:acts[Math.floor(index/5)],...storyScript[index]
}));
export const storyChapter=id=>chapters.find(c=>c.id===id);
export const storyNext=id=>storyOrder[storyChapter(id)?.number]??null;
export function storyProgress({storyProgress:n}){
  return Number.isInteger(n)&&n>=0&&n<=chapters.length?n:0;
}
export function completeStory(settings,id){
  const n=storyProgress(settings);
  if(n>=chapters.length||storyOrder[n]!==id)return false;
  settings.storyProgress=n+1;
  return true;
}
export function storySelection(settings,id){
  const n=storyProgress(settings);
  const chapter=storyChapter(id);
  return chapter?.number<=n+1?chapter:chapters[n]??chapters.at(-1);
}

const pad=n=>String(n).padStart(2,'0');
export function storyCheckpoint(settings){
  const n=storyProgress(settings);
  if(!n)return '';
  if(n===chapters.length)return 'Story complete';
  const next=storySelection(settings);
  return 'Continue · '+pad(next.number)+' '+next.title;
}
const actNumber=c=>['I','II','III'][Math.floor((c.number-1)/5)];
const stamp=c=>'Day '+pad(c.day)+' &nbsp; / &nbsp; '+c.time+' &nbsp; / &nbsp; '+c.location;
const $=id=>document.getElementById(id);
const lock='<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3"/></svg>';
const heading='<div class="storyBrand"><img src="mark.svg" alt=""> Story Mode</div>';
function roster(n){
  return chapters.map(c=>{
    const locked=c.number>n+1,done=c.number<=n;
    const status=locked?'Locked':done?'Completed':'Up next';
    return ((c.number-1)%5===0?'<h4>Act '+actNumber(c)+' · '+c.act+'</h4>':'')+
      '<button data-chapter="'+c.id+'" aria-label="'+pad(c.number)+' '+c.title+', '+status+'" '+(locked?'disabled':'')+'>'+
      '<span>'+pad(c.number)+'</span>'+c.title+'<i aria-hidden="true">'+(locked?lock:done?'✓':'◆')+'</i></button>';
  }).join('');
}

export function createStory({modal,settings,briefing,sound}){
  const brief=c=>'<span class="campaignBrief">'+campaignBrief(c,settings.storyFlags)+'</span>';
  const letterHTML=({source,text})=>'<div class="storyLetter"><div class="storyStamp">'+source+'</div><p>'+text+'</p></div>';
  function open(id){
    const n=storyProgress(settings);
    let current=storySelection(settings,id);
    modal('Story Mode',heading+
      '<div class="storyBoard"><section class="storyList"><h3>The Ninth Channel</h3>'+
      '<div class="storyCount">'+(n===chapters.length?'Story complete':n+' / '+chapters.length+' chapters complete')+
      '<span aria-hidden="true">'+chapters.map(c=>'<i class="'+(c.number<=n?'flown':'')+'"></i>').join('')+'</span></div>'+
      '<div class="storyGuide"><span id="storyAct"></span><span id="storyScroll" aria-hidden="true"></span></div>'+
      '<div id="storyRoster" role="group" aria-label="Chapters" aria-description="Use up and down arrows, Home or End to select unlocked chapters.">'+roster(n)+'</div></section>'+
      '<section class="storyPreview"><div id="storyLandscape" aria-hidden="true">'+storyArt(current.number)+'</div>'+
      '<div class="storySummary"><div id="storyDescription" aria-live="polite" aria-atomic="true"></div>'+
      '<div class="storyActions"><button class="primary bevel" id="storyBrief"></button>'+
      '<button id="storyFile" aria-controls="storyDescription" aria-expanded="false">Case file</button><button id="storyReplay">Replay scene</button></div></div></section></div>');
    $('shade').className='storyMode';
    const list=$('storyRoster'),buttons=[...list.querySelectorAll('button:enabled')];
    const cue=$('storyScroll'),description=$('storyDescription');
    function scrollHint(){
      const above=list.scrollTop>1,below=list.scrollTop+list.clientHeight<list.scrollHeight-1;
      cue.textContent=above||below?'Scroll '+(above&&below?'↕':above?'↑':'↓'):'';
    }
    list.onscroll=scrollHint;
    const observer=new ResizeObserver(()=>{
      if(!list.isConnected)observer.disconnect();
      else{
        scrollHint();
        description.tabIndex=description.scrollHeight>description.clientHeight?0:-1;
      }
    });
    observer.observe(list);
    observer.observe(description);
    const landscape=$('storyLandscape').firstElementChild;
    function choose(button){
      const c=current=storySelection(settings,Number(button.dataset.chapter));
      $('storyAct').textContent='Act '+actNumber(c)+' · Chapter '+((c.number-1)%5+1)+' of 5';
      for(const item of buttons){
        item.tabIndex=item===button?0:-1;
        item.setAttribute('aria-pressed',String(item===button));
      }
      // Reuse the image so the browser keeps the current frame while the next loads.
      const src=storyFrame(c.number);
      if(landscape.getAttribute('src')!==src)landscape.src=src;
      const file=$('storyFile');
      const intro='<div class="storyStamp">'+stamp(c)+'</div><h3>'+c.title+'</h3><p>'+c.intro+'</p>'+
        (c.number<=n?'<div class="storyReplayNote">Replays leave your first result on file.</div>':'');
      function view(expanded){
        description.scrollTop=0;
        file.setAttribute('aria-expanded',String(expanded));
        file.textContent=expanded?'Back to chapter':c.number<=n?'Case file':'Field notes';
        if(!expanded)description.innerHTML=intro;
        else{
          const done=c.number<=n;
          const {title,text}=done?caseEntry(c.number,settings.storyFlags):fieldNotes(c.number,settings.storyFlags);
          description.innerHTML='<div class="storyStamp">'+(done?'Evidence ':'Field notes ')+pad(c.number)+' &nbsp; / &nbsp; '+c.title+
            '</div><h3>'+title+'</h3><p>'+text+'</p>'+
            (done?storyLetters(c.number,settings.storyFlags).map(letterHTML).join(''):'');
        }
        description.tabIndex=description.scrollHeight>description.clientHeight?0:-1;
      }
      file.onclick=()=>view(file.getAttribute('aria-expanded')!=='true');
      view(false);
      $('storyBrief').textContent=c.number<=n?'Replay chapter':n?'Continue story':'Begin story';
      $('storyReplay').hidden=c.number>n;
    }
    for(const [i,b] of buttons.entries()){
      b.onclick=()=>choose(b);
      b.onkeydown=e=>{
        if(e.altKey||e.ctrlKey||e.metaKey)return;
        const index={ArrowUp:(i+buttons.length-1)%buttons.length,ArrowDown:(i+1)%buttons.length,Home:0,End:buttons.length-1}[e.key];
        if(!Number.isInteger(index))return;
        e.preventDefault();
        const next=buttons[index];
        if(next!==b)choose(next);
        next.focus();
      };
    }
    const selected=buttons[current.number-1];
    choose(selected);
    selected.scrollIntoView({block:'nearest'});
    $('storyBrief').onclick=()=>briefing(current.id);
    $('storyReplay').onclick=()=>scene(current.id,()=>open(current.id));
  }

  // Run only over a frozen result or from the chapter archive. Leave the
  // pilot's flight clock, controls, and the engine's replay tape untouched.
  function scene(id,back,flags=settings.storyFlags,flight){
    const c=storyChapter(id);
    if(!c)return back();
    const lines=[...sceneLines(c,flags)];
    const closing=flight?.closingCall?.match(/^(.+?) · (.+)$/u);
    if(closing)lines.unshift([closing[1],closing[2]]);
    const inquiry=c.number===15?(closing?3:2):-1;
    const letters=storyLetters(c.number,flags);
    const total=lines.length+letters.length;
    const key='c'+pad(c.number),saved=settings.storyFlags;
    const alternate=flight&&saved&&flags&&(saved[key]!==flags[key]||c.number===10&&saved.boat!==flags.boat);
    sound?.prepareRadio(id);
    let frame,index=0,elapsed=0,last,paused=false,closed=false;
    let cue='',duration=0,offset=0,take,waited=0;
    function stop(){
      take=null;
      sound?.stopSpeech();
    }
    function close(){
      closed=true;
      stop();
      document.removeEventListener('visibilitychange',visibility);
      cancelAnimationFrame(frame);
    }
    function finish(){
      if(closed)return;
      close();
      back();
    }
    modal('Chapter '+pad(c.number)+' · '+c.title,
      '<div class="storyReel"><div class="storyStill" aria-hidden="true">'+storyArt(c.number,true)+'</div>'+
      '<div class="storySlate">Chapter '+pad(c.number)+' &nbsp; / &nbsp; '+c.title+'</div>'+
      '<div class="storyCaption" aria-live="polite" aria-atomic="true"></div>'+
      '<div class="storyControls"><div class="storyTrack" aria-hidden="true"><span></span></div>'+
      '<button id="storyPause">Pause</button><button id="storyStep">Next line</button>'+
      '<button id="storySkip">Skip scene</button></div></div>',finish);
    $('shade').className='storyMode storyFilm';
    const reel=document.querySelector('.storyReel'),caption=reel.querySelector('.storyCaption');
    const still=reel.querySelector('.storyStill'),slate=reel.querySelector('.storySlate');
    const bar=reel.querySelector('.storyTrack span'),pause=$('storyPause'),step=$('storyStep');
    // The audio cursor excludes loading, the receiver click and time spent
    // paused. The subtitle clock alone cannot tell us which words were heard.
    function hold(){
      if(!take)return;
      const position=sound.speechPosition();
      if(position?.name===cue)offset=position.skip;
      else if(!take.pending)offset=null; // Finished speaking during the reading tail.
      stop();
    }
    function read(){
      if(!sound||paused||document.hidden||closed||take||offset===null)return;
      const request={
        pending:true,
        current:()=>take===request&&!closed&&!paused&&!document.hidden&&reel.isConnected&&!$('shade').hidden,
        started(seconds){
          if(!request.current())return;
          request.pending=false;
          waited=0;
          duration=Math.max(duration,elapsed+seconds*1000+300);
        },
        failed(){
          if(take!==request)return;
          // The caption was visible while loading. Credit that reading time
          // when the recording is unavailable instead of adding another wait.
          elapsed+=waited;
          waited=0;
          offset=null;
          take=null;
        }
      };
      take=request;
      if(!sound.speak(cue,offset,request))request.failed();
    }
    function show(){
      const letter=letters[index-lines.length];
      step.textContent=index===total-1?'Finish':index>=lines.length?'Next page':index===lines.length-1?'Read file':'Next line';
      if(letter){
        // A written insert has no audio cue. Pause and visibility changes must
        // not restart the last radio line while the reader is on this page.
        stop();
        offset=null;elapsed=waited=0;
        duration=1800+letter.text.length*52;
        reel.classList.toggle('reading',true);
        slate.textContent=alternate?'Replay   /   Record unchanged':inquiry<0?'Case file   /   '+c.title:
          'Epilogue   /   '+(1+index-lines.length)+' of '+letters.length;
        caption.innerHTML=letterHTML(letter);
        return;
      }
      const [speaker,text]=lines[index];
      caption.innerHTML='<div class="storyStamp">'+speaker+'</div><p>'+text+'</p>';
      // Warm the final cutaway during the preceding line, without delaying radio playback.
      if(index===inquiry-1){
        const next=new Image();
        next.src=storyFrame('inquiry');
      }
      if(index===inquiry){
        slate.textContent='Public inquiry   /   North Coast';
        still.firstElementChild.src=storyFrame('inquiry');
      }
      if(inquiry>=0&&index===lines.length-1)reel.classList.add('signOff');
      reel.style.setProperty('--shot',index%3);
      offset=index===0&&closing?(flight.closingOffset||0):0;
      elapsed=offset*1000;
      waited=0;
      cue=lines[index].join(' · ');
      duration=Math.max(3500,1200+text.length*50,650+(sound?.speechLength(cue)??0)*1000);
      stop();
      read();
    }
    function advance(){
      if(closed)return;
      if(++index>=total)return finish();
      show();
    }
    function run(now){
      if(closed)return;
      if(!reel.isConnected||$('shade').hidden)return close();
      if(!paused&&!document.hidden){
        const dt=now-last||0;
        if(take?.pending){
          waited+=dt;
          if(waited>=8000){take.failed();stop()}
        }else elapsed+=Math.min(120,dt);
      }
      last=now;
      bar.style.transform='scaleX('+((index+Math.min(1,elapsed/duration))/total)+')';
      if(!paused&&!document.hidden&&elapsed>=duration)advance();
      if(!closed)frame=requestAnimationFrame(run);
    }
    pause.onclick=()=>{
      paused=!paused;
      last=undefined;
      if(paused)hold();else read();
      pause.textContent=paused?'Resume':'Pause';
      reel.classList.toggle('paused',paused);
    };
    function visibility(){
      last=undefined;
      if(document.hidden)hold();else read();
    }
    document.addEventListener('visibilitychange',visibility);
    step.onclick=advance;
    $('storySkip').onclick=finish;
    show();
    step.focus({preventScroll:true});
    frame=requestAnimationFrame(run);
  }
  return {open,scene,brief};
}
