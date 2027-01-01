import test from 'node:test';
import assert from 'node:assert/strict';
import {airport,carrier} from '../dist/airfields.js';
import {burstMaterial} from '../dist/burst-material.js';

test('manual contacts retain the struck material after a change of target',()=>{
  const m={surfaceLabel:'CARRIER',groundBlast:true};
  for(const [kind,material] of [
    ['fuel tank','fuel'],['parked jet','metal'],['train','metal'],['radar','metal'],
    ['house','masonry'],['bridge','masonry'],['rock','masonry'],['tree','soil'],
    ['ship','ship'],['air','air'],['','soil']
  ])assert.equal(burstMaterial(m,{kind,pos:{x:32,y:127,z:-10}}),material,kind);
});

test('manual and team carrier hits use the tapered flight deck, down to its height',()=>{
  const pos={x:carrier.x+carrier.halfWidth+4,y:carrier.y,z:carrier.z};
  const hit={kind:'ship',sea:true,pos};
  assert.equal(burstMaterial({},hit),'deck');
  assert.equal(burstMaterial({},{kind:'mast',pos:{...pos,y:pos.y+14}}),'deck');
  assert.equal(burstMaterial({},{...hit,pos:{...pos,y:0}}),'ship');
  assert.equal(burstMaterial({},{...hit,pos:{...pos,z:carrier.z-carrier.halfLength}}),'ship');
  assert.equal(burstMaterial({},{kind:'air',pos}),'air');
});

test('guided hits and misses use fields retained by the recorder',()=>{
  for(const [id,expected] of [[5,'metal'],[7,'ship'],[9,'metal'],[10,'ship'],[11,'masonry'],
    [21,'ship'],[24,'masonry']]){
    const m={id,groundBlast:true,burst:{x:0,y:2,z:0}};
    assert.equal(burstMaterial(m),expected);
    assert.equal(burstMaterial(m,null,true),'soil');
  }
  for(const [surfaceLabel,expected] of [['RADAR','metal'],['HANGAR','masonry'],
    ['SHIP','ship'],['CARRIER','deck']]){
    const m={surfaceLabel,groundBlast:true};
    assert.equal(burstMaterial(m),expected);
    assert.equal(burstMaterial({...m,groundBlast:false}),'air');
  }
});

test('pavement, incoming rounds and story site hits use the contact record',()=>{
  assert.equal(burstMaterial({},{kind:'terrain',pos:airport}),'masonry');
  assert.equal(burstMaterial({burst:airport},null,true),'masonry');
  const m={storyFlight:{}},hit={kind:'ground',pos:{x:0,y:23,z:0}};
  assert.equal(burstMaterial(m,hit),'metal');
  assert.equal(burstMaterial(m,{...hit,hostile:true}),'soil');
  assert.equal(burstMaterial(m,{kind:'ground',pos:{x:-25200,y:0,z:5600}}),'ship');
});
