import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {weather,blendWeather,volume} from '../dist/atmosphere.js';
import {recordActors,actorContact} from '../dist/actor-solids.js';
import {coastalContact} from '../dist/vessels.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {storyScript} from '../dist/story-script.js';

const quiet=()=>{};
test('campaign and standalone openings survive dispatch, weather and collision checks',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
  const noise=volume();
  for(let id=18;id<=40;id++){
    if(id===19)continue;
    const plan=missions[id],chapter=storyScript[id-26];
    const flags={c01:true,boat:'people'};
    const m=sortie(id,{difficulty:1,storyFlags:flags});
    const f=new Flight(plan.start,ground,quiet);
    attach(f,m,{});
    const w=weather(plan.weather);
    blendWeather(w,plan.weather,15,f,noise);
    tick(f,m,0,quiet,quiet,ground);
    assert.deepEqual(m.storyFlight.flags,chapter?flags:{},plan.name);
    assert.notEqual(m.storyFlight.flags,flags,plan.name);
    if(chapter){
      assert.equal(plan.name,chapter.title);
      assert.equal(plan.weather,chapter.weather,plan.name);
      assert.equal(m.loadout.missiles,6,plan.name);
    }
    for(let frame=0;frame<300;frame++){
      blendWeather(w,plan.weather,1/60,f,noise);
      recordActors(f,m);
      for(let i=0;i<2;i++){
        f.step(1/120,undefined,true,w.storm*clamp((4700-f.alt)/1300));
        coastalContact(f,m,1/120,w.startTime||0);
      }
      tick(f,m,1/60,quiet,quiet,ground);
      actorContact(f,m);
      assert.ok(!f.crashed&&!f.failure&&!m.done,plan.name+' '+(f.failure||m.text));
      assert.ok(m.text&&m.ratio>=0&&m.ratio<=1,plan.name);
      assert.ok(Number.isFinite(m.target?.distanceTo(f.pos)),plan.name);
      assert.ok(m.storyFlight.actors.every(a=>Number.isFinite(a.pos.distanceTo(f.pos))),plan.name);
    }
    if(chapter)assert.equal(m.transmission,chapter.order.join(' · '),plan.name);
  }
});
