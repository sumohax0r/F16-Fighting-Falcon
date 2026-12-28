import test from 'node:test';
import assert from 'node:assert/strict';
import {storyOrder,storyChapter,storyNext,storyProgress,storySelection,completeStory,storyCheckpoint,createStory} from '../dist/story.js';
import {sceneLines} from '../dist/story-script.js';
import {storyArt} from '../dist/story-art.js';

test('home checkpoint follows saves and ignores replay wins',()=>{
  assert.equal(storyCheckpoint({}),'');
  assert.equal(storyCheckpoint({storyProgress:16}),'');
  const profile={storyProgress:5};
  completeStory(profile,26);
  assert.equal(storyCheckpoint(profile),'Continue · 06 Under the Ice');
  assert.equal(storyCheckpoint({storyProgress:15}),'Story complete');
});

test('archive moves a single tab stop among unlocked chapters and launches the selection',t=>{
  const elements={},buttons=[];
  let focused,launched;
  const element=()=>({
    setAttribute(name,value){this[name]=value},
    getAttribute(name){return this[name]},
    focus(){focused=this},scrollIntoView(){}
  });
  const getElementById=id=>elements[id]??=element();
  globalThis.document={getElementById};
  globalThis.ResizeObserver=class{observe(){}};
  t.after(()=>{delete globalThis.document;delete globalThis.ResizeObserver});
  getElementById('storyLandscape').firstElementChild=element();
  getElementById('storyRoster').querySelectorAll=()=>buttons;
  function modal(title,html){
    buttons.length=0;
    for(const [tag,chapter] of html.matchAll(/<button data-chapter="(\d+)"[^>]*>/g)){
      if(!tag.includes('disabled'))buttons.push({...element(),dataset:{chapter}});
    }
  }
  const settings={storyProgress:0};
  const archive=createStory({modal,settings,briefing:id=>launched=id});
  function expectChapter(number){
    assert.deepEqual(buttons.filter(b=>b.tabIndex===0),[buttons[number-1]]);
    assert.equal(buttons[number-1]['aria-pressed'],'true');
    elements.storyBrief.onclick();
    assert.equal(launched,storyOrder[number-1]);
  }
  function key(name,number){
    const selected=buttons.find(b=>b.tabIndex===0);
    selected.onkeydown({key:name,preventDefault(){}});
    assert.equal(focused,buttons[number-1]);
    expectChapter(number);
  }
  archive.open();
  key('End',1);
  settings.storyProgress=5;
  archive.open();
  expectChapter(6);
  assert.equal(elements.storyAct.textContent,'Act II · Chapter 1 of 5');
  key('Home',1);
  key('ArrowUp',6);
  key('ArrowDown',1);
  key('End',6);
  buttons[2].onclick();
  expectChapter(3);
  assert.equal(settings.storyProgress,5);
  settings.storyProgress=15;
  archive.open();
  expectChapter(15);
  key('Home',1);
  key('End',15);
});

test('Mission board records do not unlock story chapters',()=>{
  const profile={records:Object.fromEntries(storyOrder.map(id=>[id,10]))};
  assert.equal(storyProgress(profile),0);
  assert.equal(storySelection(profile,40).id,26);
  assert.equal(completeStory(profile,4),false);
  assert.equal(completeStory(profile,8),false);
  assert.equal(storyNext(8),null);
  for(const n of [null,NaN,-1,16,1.5,'2']){
    assert.equal(storyProgress({storyProgress:n}),0);
  }
});

test('New wins advance once, replay preserves the checkpoint, and saves resume in order',()=>{
  const ids=Array.from({length:15},(_,i)=>26+i);
  assert.deepEqual(storyOrder,ids);
  let profile={};
  for(const [i,id] of ids.entries()){
    assert.equal(storySelection(profile).id,id);
    assert.equal(storyNext(id),ids[i+1]??null);
    assert.equal(completeStory(profile,id),true);
    profile=JSON.parse(JSON.stringify(profile));
    assert.equal(completeStory(profile,id),false);
    assert.equal(storySelection(profile,26).number,1);
    assert.equal(storyProgress(profile),i+1);
  }
  assert.equal(storySelection(profile).id,40);
  assert.equal(completeStory(profile,undefined),false);
  assert.deepEqual(profile,{storyProgress:15});
});

test('Every chapter has a game capture with a dated briefing and radio dialogue',()=>{
  let previous=0;
  for(const [i,id] of storyOrder.entries()){
    const c=storyChapter(id);
    assert.equal(c.number,i+1);
    assert.ok(c.title&&c.location&&c.intro&&c.act);
    const when=c.day*1440+Number(c.time.slice(0,2))*60+Number(c.time.slice(-2));
    assert.ok(when>previous);
    previous=when;
    assert.ok(Number.isInteger(c.weather)&&c.weather>=0&&c.weather<=5);
    assert.ok(c.scene.length>=3);
    for(const [speaker,text] of c.scene)assert.ok(speaker&&text.length>0&&text.length<100);
    const art=storyArt(c.number);
    const frame=String(c.number).padStart(2,'0');
    assert.ok(art.startsWith('<img src="./story-frames/'+frame+'.webp"'));
    assert.ok(storyArt(c.number,true).startsWith('<img src="./story-frames/'+frame+'-end.webp"'));
    assert.match(art,/width="2560" height="1440"/);
    assert.doesNotMatch(art,/NaN|undefined|Infinity/);
  }
  assert.ok(storyArt('inquiry').startsWith('<img src="./story-frames/inquiry.webp"'));
  assert.equal(storyArt('inquiry',true),storyArt('inquiry'));
  assert.throws(()=>storyArt(16),RangeError);
});

test('Closing dialogue reflects recovery routes without rewriting the archived script',()=>{
  for(const [id,key,value,phrase] of [
    [35,'boat','people','overboard'],[35,'boat','evidence','stretchers']
  ]){
    const c=storyChapter(id),before=structuredClone(c.scene);
    const lines=sceneLines(c,{[key]:value});
    assert.ok(lines.some(([,line])=>line.includes(phrase)));
    assert.deepEqual(sceneLines(c),before);
  }
});

test('the archive separates preflight intelligence from recovered evidence and honors both boat outcomes',async()=>{
  const {fieldNotes,caseEntry}=await import('../dist/case-file.js');
  for(let n=1;n<=15;n++){
    const intel=fieldNotes(n),entry=caseEntry(n);
    assert.ok(intel.title&&entry.title);
    assert.ok(intel.text.length>50&&entry.text.length>50);
    assert.notDeepEqual(intel,entry);
  }
  assert.match(fieldNotes(13,{c08:true}).text,/serviceable/);
  assert.match(fieldNotes(13,{c08:false}).text,/depot/);
  assert.match(caseEntry(10,{boat:'evidence'}).text,/stretchers/);
  assert.match(fieldNotes(14,{boat:'people'}).text,/intercept/);
  assert.doesNotMatch(fieldNotes(1).text,/Palisade|Rusk|Tomas|transcript/);
});
