import {test} from 'node:test';
import assert from 'node:assert/strict';
import {missions} from '../dist/missions.js';
import {acceptOrder,insignia,nextTourOrder,tourBoard,settleOrder,orderPicker,prepareOrder,tourXP} from '../dist/wing-tour.js';
import {pilotStrip} from '../dist/commendations.js';

test('the debrief offers a partner without changing the pilot’s orders or campaign progress',()=>{
  const profile={wingOrders:{25:'sprint'},storyProgress:3};
  const first=nextTourOrder(21,profile);
  assert.equal(first.code,'channel');
  assert.equal(nextTourOrder(26,profile),undefined);
  assert.equal(nextTourOrder(0,profile),undefined);
  assert.equal(acceptOrder(profile,{id:21,code:'sprint'}),false);
  assert.deepEqual(profile,{wingOrders:{25:'sprint'},storyProgress:3});
  const m={id:21,order:{code:first.code,met:true},difficulty:1};
  assert.match(settleOrder(m,profile),/River survey/);
  const choice=nextTourOrder(21,profile,first.code);
  assert.equal(choice.code,'survey');
  assert.equal(profile.wingOrders[25],'sprint');
  acceptOrder(profile,choice);
  const restored=JSON.parse(JSON.stringify(profile));
  assert.match(orderPicker(25,restored),/Earn the Lifeline insignia/);
  const flight={id:25,difficulty:0};
  prepareOrder(flight,restored);
  assert.equal(flight.order.code,'survey');
  assert.match(settleOrder(flight,restored),/Missed/);
  assert.equal(tourXP(restored),100);
  assert.deepEqual(insignia(restored),[]);
  flight.order.met=true;
  assert.match(settleOrder(flight,restored),/Lifeline insignia earned/);
  assert.deepEqual(insignia(restored),['Lifeline']);
  assert.match(pilotStrip(restored),/Lifeline/);
  assert.equal(restored.storyProgress,3);
  assert.equal(tourXP(restored),200);
  assert.match(settleOrder(flight,restored),/retained/);
  assert.equal(tourXP(restored),200);
});

test('seven pairs cover every independent order exactly once and the next button retires on completion',()=>{
  const profile={};
  const entries=Array.from(tourBoard(profile,missions).matchAll(/data-id="(\d+)" data-code="(\w+)"/g));
  assert.equal(entries.length,14);
  assert.equal(new Set(entries.map(x=>x[2])).size,14);
  for(const [,id,code] of entries.reverse()){
    assert.ok(acceptOrder(profile,{id:+id,code}));
    settleOrder({id:+id,difficulty:1,order:{code,met:true}},profile);
  }
  assert.equal(insignia(profile).length,7);
  assert.equal(tourXP(profile),1400);
  for(const id of [18,20,21,22,23,24,25])assert.equal(nextTourOrder(id,profile),undefined);
  assert.doesNotMatch(tourBoard({wingTour:{screen:'<img>',rear:9}},missions),/<img>|undefined|✦/);
});
