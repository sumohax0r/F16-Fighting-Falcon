import test from 'node:test';
import assert from 'node:assert/strict';
import {createStory,storyChapter} from '../dist/story.js';

const chapter=storyChapter(26);
const lines=chapter.scene.map(line=>line.join(' · '));

// Drive the actual scene controls without a clock, browser or audio device.
function scene(t,{mode='pending',flight}={}){
  const controls={},calls=[],listeners=new Map(),frames=new Map();
  let now=0,serial=0,returned=0,position;
  const element=key=>controls[key]??={style:{},focus(){}};
  const reel={querySelector:element,isConnected:true,style:{setProperty(){}},classList:{toggle(){}}};
  const doc={
    hidden:false,getElementById:element,querySelector:()=>reel,
    addEventListener:(name,fn)=>listeners.set(name,fn),
    removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name)}
  };
  globalThis.document=doc;
  globalThis.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial};
  globalThis.cancelAnimationFrame=id=>frames.delete(id);
  t.after(()=>{
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  const sound={
    prepareRadio(){},speechLength:()=>2,
    speak(name,skip,caption){
      calls.push({name,skip,caption});
      if(mode==='muted')return false;
      position={name,skip};
      if(mode==='playing')caption.started(2-skip);
      return true;
    },
    speechPosition:()=>position,
    stopSpeech(){position=null}
  };
  const story=createStory({modal(){},settings:{},sound:mode==='unsupported'?undefined:sound});
  story.scene(26,()=>returned++,{},flight);
  function tick(ms){
    for(let i=0;i<ms;i+=100){
      now+=100;
      for(const [id,fn] of [...frames]){
        frames.delete(id);
        fn(now);
      }
    }
  }
  tick(100); // Establish the frame timestamp.
  return {
    calls,tick,reel,controls,frames,listeners,
    pause:()=>controls.storyPause.onclick(),next:()=>controls.storyStep.onclick(),skip:()=>controls.storySkip.onclick(),
    hide(hidden){doc.hidden=hidden;listeners.get('visibilitychange')?.()},
    heard(skip){position=skip==null?null:{name:calls.at(-1).name,skip}},
    get returned(){return returned}
  };
}

test('a slow scene audio load holds its line and lets the full take finish',t=>{
  const s=scene(t),cue=s.calls[0].caption;
  s.tick(6300);
  assert.equal(s.calls.length,1);
  assert.equal(cue.current(),true);
  cue.started(4);
  s.tick(4200);
  assert.equal(s.calls.length,1);
  s.tick(100);
  assert.equal(s.calls[1].name,lines[1]);
  assert.equal(cue.current(),false);
});

test('pause and tab visibility resume only the unspoken part of a closing flight call',t=>{
  const closingCall=chapter.calls[1].join(' · ');
  const s=scene(t,{flight:{closingCall,closingOffset:.72}});
  assert.equal(s.calls[0].skip,.72);
  s.tick(1800);
  s.pause();
  s.hide(true);
  s.tick(10000);
  s.hide(false);
  assert.equal(s.calls.length,1);
  s.pause();
  assert.equal(s.calls[1].skip,.72);
  assert.equal(s.calls[0].caption.current(),false);
  s.calls[1].caption.started(2.1);
  s.tick(800);
  s.heard(1.29);
  s.hide(true);
  s.tick(10000);
  assert.equal(s.calls.length,2);
  s.hide(false);
  assert.equal(s.calls[2].skip,1.29);
  s.next();
  assert.equal(s.calls[3].name,lines[0]);
  assert.equal(s.calls[3].skip,0);
});

test('pausing after a clip ended does not repeat its final words',t=>{
  const s=scene(t,{mode:'playing'});
  s.tick(2300);
  s.heard(null);
  s.pause();s.pause();
  assert.equal(s.calls.length,1);
  s.tick(1400);
  assert.equal(s.calls[1].name,lines[1]);
});

test('next, skip and late callbacks cannot revive retired takes or stall later captions',t=>{
  const s=scene(t),old=s.calls[0].caption;
  s.next();
  const next=s.calls[1].caption;
  old.started(60);
  old.failed();
  assert.equal(old.current(),false);
  assert.equal(next.current(),true);
  next.started(1);
  s.tick(4100);
  assert.equal(s.calls.at(-1).name,lines[2]);
  const final=s.calls.at(-1).caption;
  s.skip();s.skip();
  final.started(60);
  assert.equal(final.current(),false);
  assert.equal(s.returned,1);
  assert.equal(s.frames.size,0);
  assert.equal(s.listeners.size,0);
});

test('leaving the scene while hidden retires the pending clip without opening the report',t=>{
  const s=scene(t),first=s.calls[0].caption;
  s.hide(true);
  assert.equal(first.current(),false);
  s.reel.isConnected=false;
  s.tick(100);
  s.hide(false);
  assert.equal(s.returned,0);
  assert.equal(s.calls.length,1);
  assert.equal(s.listeners.size,0);
  assert.equal(s.frames.size,0);
});

for(const mode of ['muted','unsupported','failed']){
  test(mode+' radio preserves the ordinary reading pace',t=>{
    const s=scene(t,{mode});
    s.tick(2100);
    if(mode==='failed')s.calls[0].caption.failed();
    s.tick(1300);
    assert.match(s.controls['.storyCaption'].innerHTML,/Mina, you cleared/);
    s.tick(100);
    assert.match(s.controls['.storyCaption'].innerHTML,/June, look/);
  });
}

test('a stalled recording times out after eight visible seconds even across pause',t=>{
  const s=scene(t);
  s.tick(6000);
  s.pause();
  s.tick(10000);
  s.pause();
  s.tick(2000);
  assert.equal(s.calls.at(-1).name,lines[0]);
  s.tick(100);
  assert.equal(s.calls.at(-1).name,lines[1]);
  assert.equal(s.calls[1].caption.current(),false);
});
