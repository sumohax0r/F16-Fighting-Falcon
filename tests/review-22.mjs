import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {missions,sortie,tick} from '../dist/missions.js';

before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}
  finally{globalThis.fetch=fetch}
});

for(const hz of [30,60,120])test('Dead Air calls for a break before the last crossing shot at '+hz+' Hz',()=>{
  const m=sortie(22,{difficulty:3}),f=new Flight(missions[22].start,ground,()=>{});
  attach(f,m,{});
  let lastPrompt=-Infinity,breakAt;
  const play=cue=>{if(cue==='locked')lastPrompt=f.time};
  const toast=text=>{if(/another shot/i.test(text))lastPrompt=f.time};
  tick(f,m,0,play,toast,ground);
  while(!m.done&&!f.failure&&!f.crashed&&f.time<60){
    // Follow each fire prompt on the next frame, but never steer or evade.
    m.action=m.ready;
    for(let i=0;i<120/hz;i++)f.step(1/120,{roll:0});
    tick(f,m,1/hz,play,toast,ground);
    if(f.failure)break;
    if(m.ready)lastPrompt=f.time;
    const cue=m.warning+' '+m.text;
    if(m.incoming&&/BREAK/i.test(cue)&&/pull/i.test(cue))breakAt??=f.time;
    else breakAt=undefined;
  }
  assert.match(f.failure,/Missile hit/);
  assert.ok(m.storyFlight.sites[0].dead,'The first intercept and strike remain possible');
  assert.ok(f.time-breakAt>=.5,'Give the pilot time to evade');
  assert.ok(f.time-lastPrompt>=.5,'No late fire cue, retry toast or lock tone');
  assert.ok(m.loadout.missiles>=1,'Keep a round for the runway truck');
});
