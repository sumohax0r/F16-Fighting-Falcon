import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import chapter from '../dist/ch03.js';

const noop=()=>{},dt=1/60;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

function escort(f,m,s){
  const error=Math.atan2(m.target.x-f.pos.x,f.pos.z-m.target.z)-f.heading;
  const path=clamp(((s.battery.dead?450:800)-f.alt)/1200,-.1,.1);
  return {
    roll:m.incoming&&m.shots?-1:clamp(2*Math.atan2(Math.sin(error),Math.cos(error)),-1,1),
    pitch:clamp(4*(path-f.elevation)+.02*f.bank*f.bank,-1,1),
    throttle:f.ias>(s.battery.dead?260:440)?-1:1,
    brake:s.battery.dead&&f.ias>290
  };
}

for(let difficulty=0;difficulty<4;difficulty++)for(let leg=0;leg<3;leg++){
  test(`Leaving buoy ${leg+1} armed cannot preserve contact on difficulty ${difficulty}`,()=>{
    const m={id:28,difficulty,rockets:[],shots:0,path:chapter.spec.route.map(p=>position(...p))};
    const s=m.storyFlight={actors:[],flags:{c02:difficulty>=2}};
    const f=new Flight(chapter.spec.start,ground,noop);
    attach(f,m);
    chapter.prepare(m,s);
    let departure,decayed=false;
    while(!f.failure&&!m.done&&f.time<400){
      if(s.leg===leg&&s.linked){
        departure??=f.time;
        if(f.time>departure+8&&s.contact<.5)decayed=true;
      }
      m.action=departure===undefined&&m.ready;
      const contact=s.contact;
      f.step(dt,departure===undefined?escort(f,m,s):{level:true});
      chapter.tick(f,m,dt,noop,noop,ground,s);
      if(departure!==undefined&&f.time<departure+8-dt)
        assert.ok(s.contact>=contact,'The sonar fix buys eight seconds to aim');
    }
    assert.ok(departure,f.failure||m.text);
    assert.match(f.failure||'',/pilot lost/i);
    assert.ok(decayed,'Sight must decay while the buoy is still armed');
    assert.equal(s.contact,0);
    assert.ok(!m.done);
  });
}
