import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp,NM} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {prepareStoryFlight,tickStoryFlight} from '../dist/story-flights.js';
import chapter from '../dist/ch13.js';

const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try {await createTerrain(new Scene()).ready} finally {globalThis.fetch=originalFetch}

function flyToRaid({letThrough=false,missJoin=false}={}){
  const noop=()=>{},m={id:38,difficulty:1,shots:0,rockets:[]};
  const f=new Flight(chapter.spec.start,ground,noop);
  attach(f,m);
  prepareStoryFlight(m,{});
  const s=m.storyFlight;
  let calls=0,joinTime;
  for(let frame=0;frame<500*60&&!f.failure;frame++){
    const phase=s.phase,p=m.target;
    const bearing=Math.atan2(p.x-f.pos.x,f.pos.z-p.z);
    const turn=(missJoin&&phase==='join'?-Math.PI/2:bearing)-f.heading;
    const slope=clamp((Math.max(420,p.y)-f.alt)/Math.max(1700,f.pos.distanceTo(p)),-.13,.13);
    const controls={
      roll:clamp(3*Math.atan2(Math.sin(turn),Math.cos(turn)),-1,1),
      pitch:clamp(4*(slope-f.elevation)+.025*f.bank**2,-1,1),
      throttle:f.ias<365?1:f.ias>375?-1:0
    };
    m.action=m.ready&&!(letThrough&&phase==='skimmer');
    f.step(1/120,controls,true);
    f.step(1/120,controls,true);
    const lastUntil=m.until;
    tickStoryFlight(f,m,1/60,noop,noop,ground);
    if(lastUntil!==m.until&&m.transmission?.includes('before it runs dry'))calls++;
    if(phase==='skimmer'&&s.phase==='join'){
      joinTime=f.time;
      assert.equal(s.damage,Number(letThrough));
      assert.equal(s.intercepts,Number(!letThrough));
      assert.ok(f.pos.distanceTo(s.vey.pos)>2*NM);
      assert.equal(s.voiced,1);
      assert.equal(calls,1);
      assert.equal(m.until,joinTime+5);
    }
    if(s.phase==='east'){
      assert.ok(!missJoin);
      assert.ok(f.time>joinTime+5);
      assert.ok(m.until<=f.time||!m.transmission.includes('before it runs dry'));
      break;
    }
  }
  assert.equal(calls,1);
  if(missJoin){
    assert.equal(s.phase,'join');
    assert.ok(s.reserve<=0);
    assert.match(f.failure,/diversion fuel/i);
  }else assert.equal(s.phase,'east',f.failure);
}

test('Mercy calls once on interception, before the eastern raid',()=>flyToRaid());
test('Mercy calls once on deck impact, before the eastern raid',()=>flyToRaid({letThrough:true}));
test('flying west after Mercy’s call exhausts Vey’s hold fuel',()=>flyToRaid({missJoin:true}));
