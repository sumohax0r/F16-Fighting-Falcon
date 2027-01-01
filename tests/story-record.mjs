import test from 'node:test';
import assert from 'node:assert/strict';
import {createStory,storyOrder,storyChapter} from '../dist/story.js';
import {campaignBrief,storyLetters} from '../dist/story-record.js';
import {sceneLines} from '../dist/story-script.js';
import {prepareStoryFlight} from '../dist/story-flights.js';

const key=n=>'c'+String(n).padStart(2,'0');
const record=clean=>Object.fromEntries(storyOrder.map((_,i)=>[key(i+1),clean]));

test('each file is earned on a clear and earlier briefings never use future outcomes',()=>{
  const before={},future={...record(true),boat:'evidence'};
  for(const id of storyOrder){
    const chapter=storyChapter(id),n=chapter.number;
    assert.deepEqual(storyLetters(n,before),[]);
    const brief=campaignBrief(chapter,before);
    assert.equal(campaignBrief(chapter,{...future,...before}),brief);
    assert.ok(brief.length>80&&brief.length<300,chapter.title);
    assert.doesNotMatch(brief,/undefined|NaN|<|>/);
    if(n===10)before.boat='people';
    before[key(n)]=false;
    const letters=storyLetters(n,before);
    assert.ok(letters.length>0);
    assert.deepEqual(storyLetters(n,{...future,...before}),letters);
    for(const {source,text} of letters){
      assert.ok(source&&text.length>50&&text.length<=215,source);
      assert.doesNotMatch(text,/undefined|NaN|<|>/);
    }
    const alternate={...before,[key(n)]:true};
    if(n===10)alternate.boat='evidence';
    assert.notDeepEqual(storyLetters(n,alternate),letters);
  }
  assert.doesNotMatch(campaignBrief(storyChapter(26),future),/Rusk|Palisade|Tomas|chair|Kestrel/);
});

test('the recovered launch, the recovered charts and the double loss stay distinct through the inquiry',()=>{
  for(const [boat,proof] of [['people',/launch crew/],['evidence',/chart/],['lost',/charts lost/]]){
    const flags=Object.freeze({...record(false),boat});
    const account=storyLetters(10,flags)[0];
    assert.match(account.text,boat==='people'?/crossing/:boat==='evidence'?/roster/:/Both boats/);
    assert.match(campaignBrief(storyChapter(39),flags),boat==='people'?/intercept/:/recovering/);
    const ending=storyLetters(15,flags);
    assert.match(ending[1].text,proof);
    assert.match(ending[2].text,/Palisade/);
    assert.match(storyLetters(8,flags)[0].text,/milk/);
    assert.match(ending.at(-1).text,/milk/);
  }
});

test('a saved pilot boat, a clean surrender and an intact relay flight each buy real time later',()=>{
  for(const [n,flag,stat,seconds] of [[4,'c03','nextShot',12],[9,'c07','reserve',20],[13,'c12','reserve',30]]){
    for(const difficulty of [0,1,2,3]){
      function launch(value){
        const settings={storyFlags:Object.freeze({[flag]:value})},m={id:25+n,difficulty};
        prepareStoryFlight(m,settings);
        const story=createStory({settings});
        if(value)assert.match(story.brief(storyChapter(m.id)),new RegExp(seconds+' (extra )?seconds'));
        assert.notEqual(m.storyFlight.flags,settings.storyFlags);
        return m.storyFlight[stat];
      }
      assert.equal(launch(true)-launch(false),seconds);
      assert.equal(launch(undefined),launch(false));
    }
  }
});

test('replaying an alternate result keeps the saved record and never sends written pages to speech',t=>{
  const controls={},classes=new Set(),calls=[],listeners=new Map();
  const element=id=>controls[id]??={focus(){},firstElementChild:{},style:{}};
  const reel={isConnected:true,querySelector:element,style:{setProperty(){}},
    classList:{add:name=>classes.add(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)}};
  const doc={getElementById:element,querySelector:()=>reel,hidden:false,
    addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
  for(const [name,value] of Object.entries({document:doc,Image:class{},requestAnimationFrame:()=>1,cancelAnimationFrame(){}})){
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    globalThis[name]=value;
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
  const sound={prepareRadio(){},speechLength:()=>0,stopSpeech(){},speak(name){calls.push(name);return false}};
  const flags=Object.freeze({...record(true),boat:'people'});
  const settings=Object.freeze({storyProgress:15,storyFlags:flags});
  const story=createStory({settings,modal(){},sound});
  for(const [id,outcome] of [[35,{...flags,boat:'evidence'}],[40,flags]]){
    calls.length=0;
    let returned=0;
    story.scene(id,()=>returned++,outcome,{});
    const chapter=storyChapter(id),lines=sceneLines(chapter,outcome);
    for(const _ of lines)controls.storyStep.onclick();
    assert.ok(classes.has('reading'));
    if(id===35)assert.match(controls['.storySlate'].textContent,/Record unchanged/);
    else assert.ok(classes.has('signOff'));
    for(const page of storyLetters(chapter.number,outcome)){
      assert.equal(returned,0);
      assert.ok(controls['.storyCaption'].innerHTML.includes(page.text));
      controls.storyPause.onclick();
      controls.storyPause.onclick();
      controls.storyStep.onclick();
    }
    assert.equal(returned,1);
    assert.deepEqual(calls,lines.map(line=>line.join(' · ')));
    assert.equal(listeners.size,0);
  }
  assert.equal(settings.storyFlags.boat,'people');
});
