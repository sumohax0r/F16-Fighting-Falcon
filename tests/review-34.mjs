import test from 'node:test';
import assert from 'node:assert/strict';
import chapter from '../dist/ch09.js';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {clock} from '../dist/story-tools.js';

const quiet=()=>{};
function sortie(ground=()=>1350){
  const f=new Flight({...chapter.spec.start,pos:[20100,2050,24650],hdg:90},ground,quiet);
  const s={actors:[],flags:{}};
  const m={id:34,path:chapter.spec.route.map(p=>position(...p)),difficulty:1,storyFlight:s,shots:0,rockets:[]};
  attach(f,m,{});
  chapter.prepare(m,s);
  function step(action=false){
    f.step(.05,{});
    m.action=action;
    chapter.tick(f,m,.05,quiet,quiet,ground,s);
    assert.ok(!f.failure,f.failure);
  }
  return {f,m,s,step};
}

test('Direct shows both ticking deadlines while the ward runs on batteries',()=>{
  const {m,s,step}=sortie();
  step(true);
  for(let i=0;i<250&&!s.west.dead;i++)step(m.ready&&m.button==='Fire');
  assert.ok(s.west.dead&&s.direct);
  assert.equal(m.shots,1);
  // A delayed strike can leave less time to stop the broadcast than to restore power.
  s.broadcast=4;
  for(const elapsed of [1,2]){
    for(let i=0;i<20;i++)step();
    assert.equal(s.phase,'link');
    assert.ok(s.status.includes('Ward '+clock(s.reserve)),s.status);
    assert.ok(s.status.includes('Broadcast '+clock(s.broadcast)),s.status);
    assert.ok(Math.abs(s.broadcast-(4-elapsed))<1e-6);
    assert.ok(Math.abs(s.reserve-(140-elapsed))<1e-6);
  }
});

for(const [endpoint,z] of [['North station',10000],['Feeder',20000]]){
  test('Grid link names the masked '+endpoint+' and resumes after reacquisition',()=>{
    let blocked=false;
    const {f,m,s,step}=sortie((x,p)=>blocked&&Math.abs(p-z)<900?4000:1350);
    f.pos.copy(m.path[0]);
    for(let i=0;i<20;i++)step();
    const acquired=s.link;
    assert.ok(acquired>0);
    blocked=true;
    for(let i=0;i<10;i++)step();
    assert.ok(s.link<acquired);
    assert.match(m.text,new RegExp(endpoint+' masked','i'));
    blocked=false;
    for(let i=0;i<20;i++)step();
    assert.ok(s.link>acquired);
  });
}
