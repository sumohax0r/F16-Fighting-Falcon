import test from 'node:test';
import assert from 'node:assert/strict';
import chapter from '../dist/ch07.js';
import {Flight,position} from '../dist/flight.js';
import {settleSortie} from '../dist/commendations.js';

const noop=()=>{},ground=()=>0;
// Start after combat. Let the mission fly Lev down to the ridge while
// Falcon follows his actual position, breaking away only when specified.
function crossing({mistakes=0,escortHits=0,maneuver}={}){
  const f=new Flight(chapter.spec.start,ground,noop);
  const s={actors:[],flags:{}};
  const m={id:32,path:chapter.spec.route.map(v=>position(...v)),storyFlight:s};
  chapter.prepare(m,s);
  s.lev=s.tracks[1];
  s.lev.origin=s.lev.pos.x;
  Object.assign(s,{phase:'cross',t:270,mistakes,battle:{escortHits}});
  const ridge=m.path.at(-1).x;
  for(let i=0;i<90*60&&!m.done&&!f.failure;i++){
    f.forward.set(-1,0,0);
    f.pos.copy(s.lev.pos);
    f.pos.x+=1200;
    maneuver?.(f,s.lev.pos.x-ridge);
    chapter.tick(f,m,1/60,noop,noop,ground,s);
  }
  assert.ok(m.done,f.failure||'Lev should reach safety');
  const settings={};
  settleSortie(f,m,settings);
  return settings.career[32].ribbon;
}

test('surrender spacing and brake cue follow Falcon past the jets and back',()=>{
  const f=new Flight(chapter.spec.start,ground,noop);
  const s={actors:[],flags:{}},m={};
  chapter.prepare(m,s);
  s.t=55;
  for(const gap of [800,0,-800,0,800]){
    f.pos.set(s.lev.pos.x,3200,-2000-154*(s.t+1/60)+gap);
    chapter.tick(f,m,1/60,noop,noop,ground,s);
    assert.match(s.status,gap<0?/ahead/i:gap>0?/trail/i:/abeam/i);
    assert.equal(/brake/i.test(m.text),gap<=0);
  }
});

test('Salute needs an unbroken eight seconds, even after a long escort',()=>{
  assert.equal(crossing(),true);
  // At 154 m/s these breaks end just over and just under 8 s from the line.
  for(const [distance,earned] of [[1260,true],[1200,false]]){
    for(const breakAway of [
      f=>{f.pos.x+=2000},
      f=>{f.pos.y+=350},
      f=>{f.forward.set(0,0,-1)}
    ]){
      assert.equal(crossing({maneuver(f,left){
        if(left>distance&&left<distance+100)breakAway(f);
      }}),earned);
    }
  }
});

test('one frame together after Lev crosses saves the mission without Salute',()=>{
  assert.equal(crossing({maneuver(f,left){
    if(left>0)f.pos.x+=4300;
    else f.pos.x+=1500;
  }}),false);
});

test('holding formation cannot erase a wrong reply or a hit on Lev',()=>{
  assert.equal(crossing({mistakes:1}),false);
  assert.equal(crossing({escortHits:1}),false);
});
