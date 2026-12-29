import test from 'node:test';
import assert from 'node:assert/strict';
import {flightRadio} from '../dist/flight-radio.js';
import {relayText} from '../dist/relay-voices.js';
import relay from '../dist/switchback.js';
import {along,passFloor} from '../dist/pass.js';
import {position} from '../dist/flight.js';
import {settleSortie} from '../dist/commendations.js';
import {tick} from '../dist/missions.js';

test('a collision recorded by the physics sweep coaches the required relay crossing',()=>{
  for(const difficulty of [0,1,2,3])for(const crossingImpact of ['bridge','wire']){
    const f={failure:'Collision',crossingImpact,time:10},m={id:18,difficulty,heard:true};
    tick(f,m,1/60,()=>{},()=>{},()=>0);
    const target=crossingImpact==='bridge'?(difficulty<2?320:400):(difficulty<2?420:320);
    assert.ok(f.failure.includes(target+' ft over the water'));
    assert.ok(!f.failure.includes('truss'));
  }
});

// Follow the river through both spans. Change height late enough for a
// correctly flown approach to have already filled the incoming packet.
function transit(difficulty,wires,bridge,{level=false}={}){
  const s={actors:[]},m={id:18,index:0,difficulty,storyFlight:s,path:relay.spec.route.map(p=>position(...p))};
  const f={speed:155,ias:296,time:0,pos:position()},misses=[],calls=[];
  m.target=m.path[0];
  relay.prepare(m,s);
  let at=0;
  const radio=flightRadio({speak(caption){
    for(const name of ['relay4','relay6'])if(caption===relayText[name])calls.push({name,at});
  }});
  for(;at<34700&&!m.done&&!f.failure;at+=15.5){
    f.time+=.1;
    along(at,f.pos);
    if(!level){
      if(at>10000&&at<11600)f.pos.y=passFloor(at)+(at<11250?84:wires);
      if(at>15500&&at<17300)f.pos.y=passFloor(at)+(at<16950?144:bridge);
    }
    m.action=!!m.ready;
    if(m.action){
      const clear=m.index===3?11430:17030;
      assert.ok(at>clear&&at<clear+40,'Boost should be available as soon as the tail clears');
      misses.push(m.index+1);
    }
    relay.tick(f,m,.1,()=>{},()=>{},()=>0,s);
    radio.update(f,m);
  }
  const profile={};
  settleSortie(f,m,profile);
  return {f,m,misses,calls,award:profile.career?.[18]};
}

test('Switchback requires an altitude change on Hard but leaves room for a level novice pass',()=>{
  for(const difficulty of [0,1,2]){
    const {m,misses,award}=transit(difficulty,109,109,{level:true});
    assert.equal(m.done,true);
    assert.deepEqual(misses,difficulty===2?[4,6]:[]);
    assert.equal(award.ribbon,difficulty<2);
  }
});

test('Switchback checks both crossings after reception before awarding Open Channel',()=>{
  for(const [wires,bridge,expected] of [[84,144,[]],[194,144,[4]],[84,40,[6]]]){
    const {m,misses,award,calls}=transit(3,wires,bridge);
    assert.equal(m.done,true);
    assert.deepEqual(misses,expected);
    assert.equal(award.ribbon,!expected.length);
    if(!expected.length)assert.deepEqual(calls.map(call=>call.name),['relay4','relay6']);
    assert.ok(calls.every(({name,at})=>at>(name==='relay4'?11430:17030)));
  }
});

test('Certain Death cannot recover two wrong-side crossings with one Boost',()=>{
  const {m,f,misses,award}=transit(3,194,40);
  assert.deepEqual(misses,[4]);
  assert.match(f.failure,/No boosts left/);
  assert.equal(m.index,5);
  assert.equal(award,undefined);
});
