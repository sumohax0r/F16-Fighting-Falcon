import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {attach,loseRack} from '../dist/payload.js';
import {updateFree} from '../dist/practice.js';
import {reloadWeapons} from '../dist/reload.js';

const sea=()=>-80,silent=()=>{};
function practice(plan){
  const f=new Flight({pos:[0,750,0],speed:170,throttle:.5},sea,silent);
  const m={id:0,chooseWeapon:true,shots:0,rockets:[]};
  attach(f,m,plan);
  function frame(time,fire=false){
    f.time=time;m.action=fire;
    let message;
    updateFree(f,m,0,silent,text=>message=text,sea);
    return message;
  }
  frame(0);
  return {f,m,frame};
}

test('an empty manual sight counts down to the actual reload without consuming another round',()=>{
  const {f,m,frame}=practice({tip:'missileLite',outer:'empty',inner:'empty'});
  frame(1,true);frame(2,true);
  assert.match(m.text,/Station empty.*Reload in 5 s/);
  assert.equal(m.prediction,null);
  assert.match(frame(6.75,true),/Reload in 1 s/);
  assert.equal(m.shots,2);
  assert.equal(m.loadout.reloadAt,7);
  assert.match(frame(7,true),/Reload ready/);
  assert.ok(reloadWeapons(f,m,silent,silent));
  frame(7);
  assert.equal(m.button,'Fire');
  assert.ok(m.prediction);
});

test('practice suggests an alternate store only when one remains, including after rack loss',()=>{
  const {f,m,frame}=practice({tip:'missile',outer:'empty',inner:'bomb'});
  m.chooseWeapon=true;frame(1);
  assert.equal(m.air,false);
  frame(2,true);frame(3,true);
  assert.match(m.text,/Switch weapon.*Reload in 5 s/);
  loseRack(m.loadout,0);loseRack(m.loadout,1);f.losses=2;
  assert.match(frame(4,true),/Rack damaged.*Switch weapon/);
  assert.doesNotMatch(m.text,/Reload/);
  assert.equal(m.loadout.missiles,2);
  assert.equal(m.air,false);
});
