import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import low from '../dist/ch11.js';

function westPass(){
  const sea=()=>-10,quiet=()=>{};
  const f=new Flight(low.spec.start,sea,quiet);
  const m={id:36,difficulty:1,shots:0,rockets:[],index:0,path:low.spec.route.map(p=>position(...p))};
  const s=m.storyFlight={actors:[],flags:{c04:true,boat:'evidence'}};
  low.prepare(m,s);
  attach(f,m,{});
  // The two fixes keep every bend in range along this longitude.
  function fly(frame,{reverse=false,high=false,accept=false}={}){
    f.forward.set(0,0,reverse?1:-1);
    f.pos.set(-21400,high?400:180,7450-100*frame);
    m.action=accept;
    low.tick(f,m,.5,quiet,quiet,sea,s);
    assert.ok(!f.failure,f.failure);
  }
  return {m,s,fly};
}

test('Low Water · doubling back with 113 frames cannot skip the north sill',()=>{
  const {m,s,fly}=westPass();
  for(let k=0;k<113;k++)fly(k);
  for(let k=112;k>=-1;k--)fly(k,{reverse:true});
  assert.equal(s.strips[0].size,113);
  assert.equal(s.phase,'survey');
  assert.ok(!m.ready);
  fly(-2,{reverse:true,accept:true});
  assert.equal(s.phase,'survey');
});

test('Low Water · the north sill rejects 112 frames and offers a choice at 113',()=>{
  for(const count of [112,113]){
    const {m,s,fly}=westPass();
    for(let k=0;k<=150;k++)fly(k,{high:k>=count});
    assert.equal(s.strips[0].size,count);
    assert.equal(s.phase,'survey');
    assert.equal(!!m.ready,count===113);
    fly(151,{accept:true});
    assert.equal(s.phase,count===113?'battle':'survey');
  }
});

test('Low Water · a pilot can decline 113 frames and repair the west strip on return',()=>{
  const {s,fly}=westPass();
  for(let k=0;k<=150;k++)fly(k,{high:k<37});
  assert.equal(s.phase,'survey');
  for(let k=149;k>=37;k--)fly(k,{reverse:true});
  assert.equal(s.strips[0].size,113);
  for(let k=36;k>=0;k--)fly(k,{reverse:true,high:k<15});
  assert.equal(s.strips[0].size,135);
  assert.equal(s.phase,'survey');
  fly(-1,{reverse:true});
  assert.equal(s.phase,'battle');
  assert.equal(s.battle.remaining,2);
});
