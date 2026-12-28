import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {crossingImpact} from '../dist/crossings.js';
import {attach} from '../dist/payload.js';
import {settleSortie} from '../dist/commendations.js';
import race from '../dist/whitewater.js';
import {passPilot} from './pass-pilot.js';

const quiet=()=>{};
function finish(skip){
  const path=race.spec.route.map(p=>position(...p));
  const s={actors:[]},m={id:25,difficulty:3,path,index:0,target:path[0],storyFlight:s};
  const f=new Flight(race.spec.start,ground,quiet);
  attach(f,m,{});
  race.prepare(m,s);
  race.tick(f,m,0,quiet,quiet,ground,s);
  let input;
  for(let frame=0;frame<235*60&&!f.failure&&!m.done;frame++){
    if(frame%6===0)input=passPilot(f,m);
    f.step(1/120,input);
    f.step(1/120,input);
    assert.equal(crossingImpact(f,1/60),null);
    m.action=m.ready&&m.index+1!==skip;
    m.ready=false;
    race.tick(f,m,1/60,quiet,quiet,ground,s);
  }
  assert.ok(m.done,f.failure||m.text);
  const settings={};
  settleSortie(f,m,settings);
  return {time:f.time,reward:s.reward,ribbon:settings.career[25].ribbon};
}

test('missing only board ten cuts the displayed winning margin by 12 seconds and costs the ribbon',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
  const clean=finish(),miss=finish(10);
  assert.equal(clean.time,miss.time);
  assert.equal(clean.ribbon,true);
  assert.equal(miss.ribbon,false);
  const margin=result=>result.reward.match(/(\d+\.\d) s ahead/)?.[1];
  assert.equal(margin(clean),(235-clean.time).toFixed(1));
  assert.equal(margin(miss),(235-miss.time-12).toFixed(1));
  assert.match(miss.reward,/gate 10\b/i);
});
