import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import escort from '../dist/night-shift.js';
import {Scene} from '../dist/three.module.js';
import {Flight,NM} from '../dist/flight.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {settleSortie} from '../dist/commendations.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

for(const intercept of [true,false])test(intercept?
  'Night Shift · acquire the incoming missile during guidance and wait for Fire':
  'Night Shift · withholding Fire costs an engine and the ribbon but preserves recovery credit',()=>{
  for(const hz of [30,60,120]){
    const quiet=()=>{},s={actors:[]},m=prepareOperation({id:20,difficulty:1,storyFlight:s});
    const f=new Flight(escort.spec.start,ground,quiet);
    attach(f,m,{});
    escort.prepare(m,s);
    let tracked=false,waiting=0;
    for(let i=0;i<90*hz&&!m.done&&!f.failure;i++){
      const range=f.pos.distanceTo(s.two.pos);
      const incoming=s.inbound&&!s.inbound.player;
      const input=passPilot(f,{lead:s.engaged&&!incoming?s.two.pos:m.target,bend:320+(range-.5*NM)*.14});
      m.action=m.ready&&(m.shots===0||m.shots===1&&f.time>=57.5||intercept&&waiting>=.1);
      m.button='';m.ready=false;m.aim=0;m.warning='';
      f.step(1/hz,input,true);
      escort.tick(f,m,1/hz,quiet,quiet,ground,s);
      if(s.inbound&&!s.inbound.player&&s.engaged===s.raids[1].jet){
        assert.equal(m.ready,false);
        assert.equal(m.rockets.length,1);
        if(s.lock===1&&m.target===s.inbound.pos)tracked=true;
      }
      if(s.kills===2&&waiting<.1){
        assert.equal(m.shots,2);
        assert.equal(m.ready,true,hz+' Hz at '+f.time+' s, '+m.text);
        waiting+=1/hz;
      }
    }
    assert.ok(tracked,'lock on the inbound before the raider falls');
    assert.ok(m.done,f.failure);
    assert.equal(m.shots,intercept?3:2);
    assert.equal(s.intercepts,intercept?1:0);
    assert.equal(s.hits,intercept?0:1);
    assert.ok(f.damage>0);
    const settings={};
    const report=settleSortie(f,m,settings);
    assert.equal(settings.career[20].ribbon,intercept,'only bomber damage costs the ribbon');
    assert.ok(settings.career[20].score>400);
    if(!intercept)assert.match(report,/three engines/);
  }
});
