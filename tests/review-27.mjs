import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,NM} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {prepareStoryFlight,tickStoryFlight} from '../dist/story-flights.js';
import {settleSortie} from '../dist/commendations.js';
import chapter from '../dist/ch02.js';

const quiet=()=>{};
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
});

function survey(interrupt){
  const m={id:27,index:0,difficulty:1};
  const f=new Flight(chapter.spec.start,ground,quiet);
  attach(f,m,{});
  prepareStoryFlight(m,{});
  function tick(action=false){
    m.action=action;
    tickStoryFlight(f,m,.1,quiet,quiet,ground);
    assert.ok(!f.failure,f.failure);
  }
  function approach(range,height,action=false){
    f.pos.set(m.target.x,height,m.target.z-range*NM);
    f.forward.subVectors(m.target,f.pos).normalize();
    tick(action);
  }
  tick();
  approach(1.4,620);
  assert.equal(m.storyFlight.drops,0);
  assert.equal(m.code,'SCAN');
  if(interrupt){
    approach(2,620,true);
    f.bank=.8;
    for(let i=0;i<12;i++)tick();
    assert.equal(m.code,'SCAN');
    assert.equal(m.storyFlight.drops,1);
    f.bank=0;
  }
  for(const [index,height] of [620,1210,720].entries()){
    approach(2,height,true);
    assert.equal(m.code,'REC',m.text);
    approach(.8,height);
    assert.equal(m.index,index+1,m.text);
    assert.equal(m.code,index===2?'BOAT':'SCAN');
  }
  approach(.7,190);
  assert.ok(m.done,m.text);
  const settings={storyFlags:m.storyFlight.flags};
  settleSortie(f,m,settings);
  const next={id:28,difficulty:1};
  prepareStoryFlight(next,settings);
  assert.equal(settings.career[27].ribbon,!interrupt);
  assert.equal(settings.storyFlags.c02,!interrupt);
  assert.equal(next.storyFlight.battery.actor.hidden,interrupt);
}

test('circling before Scan preserves Full signal and reveals the Port Alder battery',()=>survey(false));
test('losing an active recording still costs the ribbon and early battery fix after recovery',()=>survey(true));
