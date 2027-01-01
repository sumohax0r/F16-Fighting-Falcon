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
  const f={speed:155,ias:296,time:0,pos:position()},sounds=[],notices=[];
  relay.prepare(m,s);
  m.target=m.path[index];
  function step(at,height,dt=.1){
    f.time+=dt;
    along(at,f.pos).setY(passFloor(at)+height);
    relay.tick(f,m,dt,name=>sounds.push(name),text=>notices.push(text),()=>0,s);
  }
  return {s,m,f,sounds,notices,step};
}

test('a centered window shields one second of partial reception, even across separate drifts',()=>{
  const {s,m,sounds,notices,step}=approach(0);
  step(2070,110,.35);
  assert.match(s.status,/Center 50%/);
  step(2300,110,1.3);
  assert.match(notices.at(-1),/Centered ×1.*Shield ready/);
  step(3100,180,2);
  assert.equal(s.shield,1);
  step(4710,135,.5);
  step(4770,190,.4);
  assert.equal(s.packet,.5);
  assert.match(m.text,/Shielded .*Descend/);
  step(4800,135,.25);
  step(4940,190,.8);
  assert.ok(Math.abs(s.packet-(.75-.2*.55))<1e-8);
  assert.match(m.text,/Fading/);
  assert.deepEqual(sounds,['gate','menu']);
  step(5210,155,1.2);
  assert.equal(m.index,2);
  assert.equal(s.streak,0);
  assert.equal(s.bestStreak,1);
  assert.equal(s.shield,0);
  assert.equal(s.reserve,1);
});

test('partial center holds cannot stack and a missed window still needs Boost',()=>{
  const {s,m,step}=approach(0);
  step(2050,110,.6);
  step(2160,140,.5);
  assert.match(s.status,/Aim 361 ft/);
  step(2250,110,.6);
  assert.equal(s.shield,0);
  step(4850,135,1.7);
  assert.equal(s.shield,1);
  step(8800,105,.8);
  step(9240,105,.1);
  assert.equal(m.button,'Boost');
  assert.equal(s.shield,0);
  assert.equal(s.streak,0);
  m.action=true;
  step(9270,105);
  assert.equal(m.index,3);
  assert.equal(s.reserve,0);
  assert.equal(s.shield,0);
});

test('weather sampling needs a full extra hold and never costs the saved packet',()=>{
  for(const finish of [true,false]){
    const {s,m,step}=approach(1);
    m.order={code:'relay',progress:0};
    step(4750,135,1.75);
    assert.ok(Math.abs(s.extra-1.4)<1e-8);
    step(5550,135,1.35);
    assert.match(m.text,/Packet safe/);
    step(finish?5580:5650,135,.1);
    assert.equal(m.order.progress,Number(finish));
    assert.equal(m.index,2);
    assert.equal(s.boosts,0);
    assert.equal(s.shield,1);
  }
});

test('the debrief records a perfect streak independently of the no-Boost ribbon',()=>{
  const {s,m,step}=approach(0);
  for(const [at,h] of [[2440,110],[5150,135],[8750,105],[11440,84],[14400,115],
                       [17040,144],[20500,125],[24600,108],[29000,132],[33300,105]])
    step(at,h,3);
  assert.equal(m.done,true);
  assert.equal(s.clean,true);
  assert.equal(s.bestStreak,10);
  assert.match(s.reward,/10 of 10/);
  assert.equal(s.shield,0);
});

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
