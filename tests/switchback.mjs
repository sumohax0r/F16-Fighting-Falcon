import test from 'node:test';
import assert from 'node:assert/strict';
import {flightRadio} from '../dist/flight-radio.js';
import relay from '../dist/switchback.js';
import {position} from '../dist/flight.js';
import {along,passFloor} from '../dist/pass.js';

function fly({miss=false,boost=false,difficulty=1,time=0}={}){
  const s={actors:[]},m={index:0,difficulty,path:relay.spec.route.map(p=>position(...p))};
  const f={speed:155,ias:296,time,pos:position()};
  m.target=m.path[0];
  relay.prepare(m,s);
  for(let at=0;at<34700&&!m.done&&!f.failure;at+=15.5){
    f.time+=.1;
    along(at,f.pos);
    if(miss&&at<3050)f.pos.y+=180;
    if(at>10000&&at<11600)f.pos.y=passFloor(at)+84;
    if(at>15500&&at<17300)f.pos.y=passFloor(at)+144;
    m.action=boost&&m.ready;
    relay.tick(f,m,.1,()=>{},()=>{},()=>0,s);
  }
  return {m,s,f};
}

test('Switchback accepts an unbroken pass at each difficulty',()=>{
  for(let difficulty=0;difficulty<=3;difficulty++){
    const {m,s,f}=fly({difficulty});
    assert.equal(f.failure,undefined);
    assert.equal(m.done,true);
    assert.equal(m.ratio,1);
    assert.equal(s.clean,true);
    assert.equal(s.boosts,0);
  }
});

test('Switchback lets a low pass recover the dropped call but forfeits the bonus',()=>{
  const {m,s}=fly({miss:true,boost:true});
  assert.equal(m.done,true);
  assert.equal(s.boosts,1);
  assert.equal(s.clean,false);
});

test('Switchback times out missed calls and the battery independently',()=>{
  assert.match(fly({miss:true}).f.failure,/faded/);
  assert.match(fly({time:480}).f.failure,/battery/);
});

function approach(index){
  const s={actors:[]},m={index,difficulty:3,path:relay.spec.route.map(p=>position(...p))};
  const f={speed:155,ias:296,time:0,pos:position()},sounds=[];
  relay.prepare(m,s);
  m.target=m.path[index];
  function step(at,height,dt=.1){
    f.time+=dt;
    along(at,f.pos).setY(passFloor(at)+height);
    relay.tick(f,m,dt,name=>sounds.push(name),()=>{},()=>0,s);
  }
  return {s,m,f,sounds,step};
}

test('braking remains visible through reception and clears independently of the cable warning',()=>{
  const {m,f,sounds,step}=approach(3);
  for(let at=10750;at<=11420;at+=10){
    step(at,84);
    if(at>=10910)assert.match(m.text,/Brake to 241 kt/);
    assert.match(m.text,/320 ft over water/);
  }
  assert.equal(m.index,3);
  assert.equal(m.aim,1);
  f.ias=241;
  step(11425,84);
  assert.doesNotMatch(m.text,/Brake/);
  assert.match(m.text,/Cables/);
  f.failure='Impact';
  step(11440,84);
  assert.deepEqual(sounds,[]);
  assert.equal(m.index,3);
});

test('signal loss shows the correction, retains partial progress and sounds once per exit',()=>{
  const {m,sounds,step}=approach(0);
  step(2070,110,.6);
  const before=m.aim;
  step(2085,165);
  step(2100,165);
  assert.match(m.text,/Fading \d+% · Descend/);
  assert.ok(m.aim>0&&m.aim<before);
  assert.equal(sounds.length,1);
  step(2115,110,.3);
  assert.ok(m.aim>before);
  assert.match(m.text,/Receiving/);
});

test('the final window counts three seconds and leaves the last voice to the film',()=>{
  const {m,sounds,step}=approach(9);
  for(let beat=1;beat<=3;beat++){
    step(32850+155*beat,105,1);
    assert.equal(sounds.length,beat);
    if(beat<3)assert.match(m.text,new RegExp('Count '+beat+'/3'));
  }
  assert.equal(m.done,true);
  step(33450,105);
  assert.deepEqual(sounds,['gate','gate','gate']);
});

test('only announce the turn and bridge clearance once the whole jet is past each crossing',()=>{
  const s={actors:[]},m={index:0,difficulty:1,path:relay.spec.route.map(p=>position(...p))};
  const f={speed:155,ias:296,time:0,pos:position()};
  relay.prepare(m,s);
  const calls=[];
  let at=0;
  m.id=18;
  const radio=flightRadio({speak(text){calls.push({at,text})}});
  for(;at<34700&&!m.done&&!f.failure;at+=15.5){
    f.time+=.1;
    along(at,f.pos);
    if(at>10000&&at<11600)f.pos.y=passFloor(at)+84;
    if(at>15500&&at<17300)f.pos.y=passFloor(at)+144;
    relay.tick(f,m,.1,()=>{},()=>{},()=>0,s);
    radio.update(f,m);
  }
  assert.match(m.closingCall,/We can hear both sides/);
  assert.equal(calls.length,9,'last call plays over the completion film');
  assert.ok(calls[3].at>11430&&calls[3].at<11460);
  assert.match(calls[3].text,/Hard right/);
  assert.ok(calls[5].at>17030&&calls[5].at<17060);
  assert.match(calls[5].text,/Clear of the bridge/);
});

test('each difficulty spends its last Boost before the next missed packet disconnects the teams',()=>{
  for(let difficulty=0;difficulty<=3;difficulty++){
    const s={actors:[]},m={index:0,difficulty,path:relay.spec.route.map(p=>position(...p))};
    const f={speed:155,ias:296,time:0,pos:position()};
    relay.prepare(m,s);
    for(let at=0;at<22000&&!f.failure;at+=15.5){
      f.time+=.1;
      along(at,f.pos).setY(passFloor(at)+(s.lostAt?100:225));
      m.action=!!s.lostAt;
      relay.tick(f,m,.1,()=>{},()=>{},()=>0,s);
    }
    assert.match(f.failure,/No boosts left/);
    assert.equal(s.boosts,4-difficulty);
    assert.equal(s.reserve,0);
    assert.equal(m.index,s.boosts);
  }
});
