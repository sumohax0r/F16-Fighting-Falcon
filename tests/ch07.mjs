import test from 'node:test';
import assert from 'node:assert/strict';
import chapter from '../dist/ch07.js';
import {Flight,clamp,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {passPilot} from './pass-pilot.js';

const noop=()=>{},ground=()=>0;
function sortie(file=false){
  const f=new Flight(chapter.spec.start,ground,noop);
  const s={actors:[],flags:{c05:file}};
  const m={id:32,difficulty:1,path:chapter.spec.route.map(v=>position(...v)),storyFlight:s,rockets:[],shots:0};
  attach(f,m);
  chapter.prepare(m,s);
  function step(dt,input){
    m.action=!!m.ready;
    f.step(dt,input);
    chapter.tick(f,m,dt,noop,noop,ground,s);
  }
  return {f,m,s,step};
}

test('a straight pass without answering loses the surrender',()=>{
  const {f,m,s,step}=sortie();
  for(let i=0;i<4500&&!f.failure;i++)step(1/30);
  assert.match(f.failure,/split/);
  assert.equal(s.beat,1);
  assert.equal(m.loadout.missiles,6);
});

test('fly from spawn, read the vertical signal and escort Lev through an armed intercept',()=>{
  for(const file of [false,true])for(const side of [0,1,2]){
    const {f,m,s,step}=sortie(file);
    s.lev=s.tracks[side];
    let track;
    for(let i=0;i<60*430&&!f.failure&&!m.done;i++){
      if(s.beat===1&&!track)track=s.tracks.find(a=>a.pos.y<3750);
      const read=s.phase==='read',fight=s.phase==='fight';
      const lead=(read&&track?track.pos:m.target).clone();
      if(read&&track)lead.y=3200;
      let gap=f.pos.z-lead.z;
      if(!read&&!fight){
        gap=(f.pos.z-lead.z)*Math.cos(s.lev.hdg)-(f.pos.x-lead.x)*Math.sin(s.lev.hdg);
        lead.x+=Math.sin(s.lev.hdg)*800;
        lead.z-=Math.cos(s.lev.hdg)*800;
      }
      const goal=fight?330:clamp(245+(gap-1100)*.065,216,400);
      const input=passPilot(f,{lead,bend:goal});
      input.brake=f.ias>goal+40;
      step(1/60,input);
    }
    assert.ok(m.done,f.failure||s.phase);
    assert.equal(s.beat,2);
    assert.equal(s.battle.kills,2);
    assert.ok(s.battle.launches>0);
    assert.equal(s.battle.jets[0].label.startsWith('Palisade'),file);
    assert.equal(m.loadout.missiles,4);
    assert.ok(s.reward);
    assert.ok(f.time>=300&&f.time<420);
  }
});

test('a wrong tail costs a clean flight but still permits a second approach',()=>{
  const {m,s,f}=sortie();
  const wrong=s.tracks.find(a=>a!==s.lev);
  function answer(track){
    for(let i=0;i<18;i++){
      f.pos.set(track.pos.x,3200,track.pos.z+1000);
      chapter.tick(f,m,.1,noop,noop,ground,s);
    }
  }
  chapter.tick(f,m,55,noop,noop,ground,s);
  answer(wrong);
  assert.equal(s.phase,'read');
  assert.equal(s.mistakes,1);
  assert.equal(s.lev.label==='Lev',false);
  answer(s.lev);
  assert.equal(s.phase,'join');
  assert.equal(s.lev.label,'Lev');
});

test('the reply cue responds to altitude and heading without identifying Lev for the pilot',()=>{
  const {f,m,s}=sortie();
  const tail=s.tracks.find(a=>a!==s.lev);
  s.t=55;
  const tick=height=>{
    f.pos.set(tail.pos.x,height,-2000-154*s.t+950);
    chapter.tick(f,m,.1,noop,noop,ground,s);
  };
  tick(3800);
  assert.match(m.text,/Descend/);
  assert.match(s.status,/Split 1:30/);
  tick(2800);
  assert.match(m.text,/Climb/);
  f.forward.set(1,0,0);tick(3200);
  assert.match(m.text,/Turn north/);
  assert.equal(s.reply,0);
  f.forward.set(0,0,-1);tick(3200);
  assert.equal(m.text,'Reply to '+tail.label+' · Hold 1.4 s');
  assert.equal(s.mistakes,0);
});

test('Salute progress disappears when only the rescue is still possible',()=>{
  for(const mistakes of [0,1]){
    const {m,f,s}=sortie();
    const lev=s.lev=s.tracks[1];
    lev.origin=lev.pos.x;
    Object.assign(s,{phase:'cross',t:310,mistakes,battle:{escortHits:0}});
    f.forward.set(-1,0,0);
    for(let i=0;i<15;i++){
      f.pos.copy(lev.pos);f.pos.x+=900;
      chapter.tick(f,m,.1,noop,noop,ground,s);
    }
    assert.equal(s.status.includes('Salute 1/8 s'),!mistakes);
    assert.equal(s.status.includes('Ridge'),!!mistakes);
  }
});

test('taking Lev’s requested wing gives a bearing without changing the file advantage',()=>{
  for(const file of [false,true])for(const side of [0,1,2])for(const follow of [false,true]){
    const {f,m,s}=sortie(file);
    const lev=s.lev=s.tracks[side],messages=[];
    const tick=dt=>chapter.tick(f,m,dt,noop,text=>messages.push(text),ground,s);
    tick(55);
    for(let i=0;i<16;i++){
      f.pos.set(lev.pos.x,3200,lev.pos.z+950);
      tick(.1);
    }
    assert.equal(s.phase,'join');
    const wing=m.target.x-lev.pos.x;
    assert.equal(Math.abs(wing),560);
    assert.equal(m.target.z-lev.pos.z,800);
    for(let i=0;i<1700&&s.phase==='join';i++){
      f.forward.set(Math.sin(lev.hdg),0,-Math.cos(lev.hdg));
      f.pos.copy(lev.pos).addScaledVector(f.forward,-900);
      if(s.t<145)f.pos.x+=follow?wing:-wing;
      tick(.1);
      if(i===28)assert.ok(!s.fix);
      if(i===29)assert.equal(!!s.fix,follow);
    }
    assert.equal(s.phase,'fight');
    assert.equal(messages.filter(text=>text.includes('270°')).length,Number(follow));
    assert.equal(s.battle.next,file?21:10.2);
    assert.equal(s.battle.jets[0].label.startsWith('Palisade'),file);
  }
});

test('even a correct join cannot save Lev if Falcon withholds fire during the attack',()=>{
  const {f,m,s}=sortie();
  for(let i=0;i<60*360&&!f.failure&&!m.done;i++){
    f.time+=1/60;
    const a=s.lev;
    f.forward.set(Math.sin(a.hdg),0,-Math.cos(a.hdg));
    f.pos.copy(a.pos).addScaledVector(f.forward,-1200);
    if(s.phase==='read'&&s.beat)f.pos.y=3200;
    chapter.tick(f,m,1/60,noop,noop,ground,s);
  }
  assert.equal(s.beat,2);
  assert.ok(s.battle.launches>1);
  assert.ok(s.battle.escortHits>0);
  assert.ok(f.failure);
  assert.ok(!m.done);
});
