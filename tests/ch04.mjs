import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {createTerrain,ground} from '../dist/terrain.js';
import chapter from '../dist/ch04.js';
import {passPilot} from './pass-pilot.js';
import {convoyLane,convoyDeck} from '../dist/regional-roads.js';

const fetchBefore=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetchBefore}
const quiet=()=>{},dt=1/60;
function fly({approach=320,ignore=false,miss=false,pilot=false}={}){
  const f=new Flight(chapter.spec.start,ground,quiet);
  const s={actors:[],flags:{c03:pilot}},m={id:29,storyFlight:s,difficulty:1,rockets:[],shots:0,
    path:chapter.spec.route.map(p=>position(...p))};
  attach(f,m,{});
  chapter.prepare(m,s);
  const beats=new Set(),scan=[],health=new Set();
  let sound,opening,impact,preview=false;
  const play=cue=>sound=cue;
  const toast=text=>{if(/scan/i.test(text))scan.push([text,sound])};
  let climb=0,rejoin=false;
  for(let i=0;i<60*600&&!m.done&&!f.failure;i++){
    const lead=m.target.clone();
    lead.y=s.phase==='block'?960:Math.max(540,lead.y);
    if(miss&&s.covered>2200&&!climb)climb=f.time+22;
    if(f.time<climb)lead.y=1400;
    if(m.text?.includes('north of the gap'))rejoin=true;
    const input=passPilot(f,{lead,bend:s.phase==='block'?approach:310});
    const err=Math.atan2(lead.x-f.pos.x,f.pos.z-lead.z)-f.heading;
    const turn=Math.atan2(Math.sin(err),Math.cos(err));
    if(Math.abs(turn)>.35)input.roll=Math.sign(turn);
    if(s.phase==='ambush'&&Math.abs(turn)>.8)input.pitch=.65;
    if(ignore)input.roll=.67;
    m.action=m.ready&&!ignore;
    f.step(dt,input,true,1);
    m.button='';m.aim=0;m.ready=false;m.warning='';
    chapter.tick(f,m,dt,play,toast,ground,s);
    opening??=s.status;
    if(s.rounds===3&&!s.shell.hidden)impact??=s.status;
    if(s.phase==='survey'&&s.covered&&m.lead===m.path[2])preview=true;
    if(s.phase==='return'||s.phase==='ack')assert.equal(m.lead,null);
    if(s.phase==='ambush')health.add(s.status.split(' · ')[0]);
    if(s.beat)beats.add(s.beat);
    if(i%30===0){
      for(const a of s.convoy){
        const h=ground(a.pos.x,a.pos.z);
        assert.ok(h>0&&a.pos.y>=h,'Truck buried in levee');
        if(a.pos.x===convoyLane){
          assert.ok(a.pos.x>-24995&&a.pos.x<-24992,'Truck must stay clear of the divider and shoulder');
          assert.ok(Math.abs(a.pos.y-convoyDeck(a.pos.z,ground))<.03,'Truck off pavement');
        }
      }
      if(!s.shell.hidden)assert.ok(s.shell.pos.y>ground(s.shell.pos.x,s.shell.pos.z));
    }
  }
  return {f,m,s,beats,rejoin,scan,health,opening,impact,preview};
}

test('Paper Cargo · missile strike, airborne intercept and low road pass using assisted controls',t=>{
  const {f,m,s,beats,opening,preview}=fly();
  assert.ok(m.done,f.failure);
  assert.ok(s.clean);
  assert.match(opening,/Salvo 3 in 1:38/);
  assert.ok(preview);
  assert.match(s.reward,/180 m on each side/);
  assert.ok(s.block.dead);
  assert.deepEqual([...beats],[1,2]);
  assert.equal(s.battle.kills,2);
  assert.ok(s.battle.launches>0);
  assert.ok(s.covered>8100);
  assert.ok(f.fuel>0);
  t.diagnostic('Full flight '+f.time.toFixed(1)+' s');
});

test('Paper Cargo · late arrival costs the charts but the book survives',t=>{
  const {f,m,s,health,impact}=fly({approach:245});
  assert.match(impact,/Impact in 0:08/);
  assert.deepEqual([...health],['Book truck HP 2/3']);
  assert.ok(m.done,f.failure);
  assert.equal(s.hits,1);
  assert.equal(s.clean,false);
  assert.match(s.reward,/spoiled/);
  assert.match(s.reward,/3\/3/);
  t.diagnostic('Damaged truck '+f.time.toFixed(1)+' s');
});

test('Paper Cargo · the pilot buys enough time to keep the charts dry on the same approach',()=>{
  const approach=270;
  const {f,m,s,opening,impact}=fly({approach,pilot:true});
  assert.match(fly({approach}).impact,/Impact in 0:08/);
  assert.match(opening,/Pilot \+12 s · Salvo 3 in 1:50/);
  assert.equal(impact,undefined);
  assert.ok(m.done,f.failure);
  assert.equal(s.hits,0);
  assert.ok(s.clean);
});

test('Paper Cargo · leaving the roadblock intact loses the truck to actual salvos',()=>{
  const {f,m,s}=fly({ignore:true});
  assert.match(f.failure,/truck burned/);
  assert.equal(s.hits,3);
  assert.equal(m.impacts.filter(i=>i.hostile).length,5);
  assert.ok(!m.done);
});

test('Paper Cargo · a high pass leaves a gap that can be flown again',t=>{
  const {f,m,s,rejoin,scan}=fly({miss:true});
  assert.deepEqual(scan,[['Scan paused · Progress saved','alert'],['Road scan resumed','gate']]);
  assert.ok(rejoin);
  assert.ok(m.done,f.failure);
  assert.ok(s.covered>8100);
  t.diagnostic('Rejoin flight '+f.time.toFixed(1)+' s');
});
