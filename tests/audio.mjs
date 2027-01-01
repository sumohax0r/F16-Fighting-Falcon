// Check real Web Audio scheduling against an inert graph. No sound device,
// browser, network, or package dependencies are needed for the default suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSound,receiverCue,missileTarget} from '../dist/sound.js';
import {NOVA_SOUND} from '../dist/nova.js';
import {pressure} from '../dist/pressure.js';
import {createImpactAudio} from '../dist/impact-audio.js';
import {actor} from '../dist/story-tools.js';
import {flightRadio} from '../dist/flight-radio.js';
import {playMissionFilm} from '../dist/mission-film.js';
import {createFormation} from '../dist/formation.js';
import {Vector3} from '../dist/three.module.js';

async function graph(t,{missingBoom=false}={}){
  const nodes=[],played=[];
  const noop=()=>{};
  const param=()=>({value:1,targets:[],ramps:[],
    setTargetAtTime(...args){this.targets.push(args)},
    linearRampToValueAtTime(...args){this.ramps.push(args)},
    setValueAtTime:noop,exponentialRampToValueAtTime:noop,cancelScheduledValues:noop});
  function node(){
    const n={gain:param(),frequency:param(),Q:param(),playbackRate:param(),pan:param(),
      connect(to){this.to=to},stop(time){this.stopTime=time},
      start(time,offset,duration){
        this.startTime=time;this.offset=offset;this.duration=duration;
        if(this.buffer?.file)played.push({file:this.buffer.file,time,offset,n});
      }};
    nodes.push(n);
    return n;
  }
  function buffer(numberOfChannels,length,sampleRate){
    const data=Array.from({length:numberOfChannels},()=>new Float32Array(length));
    return {numberOfChannels,length,sampleRate,getChannelData:i=>data[i]};
  }
  const context={currentTime:0,sampleRate:48000,state:'running',destination:{},
    createBuffer:buffer,createBufferSource:node,createOscillator:node,createGain:node,
    createBiquadFilter:node,createWaveShaper:node,createStereoPanner:node,
    decodeAudioData:async bytes=>({...buffer(1,24000,8000),file:new TextDecoder().decode(bytes)})};
  const original=globalThis.AudioContext;
  t.after(()=>{if(original)globalThis.AudioContext=original;else delete globalThis.AudioContext});
  globalThis.AudioContext=class{constructor(){return context}};
  t.mock.method(globalThis,'fetch',async url=>{
    const file=url.pathname.split('/').at(-1);
    return new Response(file,{status:missingBoom&&file==='boom.mp3'?404:200});
  });
  const sound=createSound();
  sound.start();
  await new Promise(resolve=>setImmediate(resolve));
  return {sound,nodes,context,played};
}

const runway='Lantern Two · There’s the runway. Let’s get those lights back on.';
test('cockpit warning previews play one real cycle and retire on replacement or exit',async t=>{
  const {sound,nodes,context}=await graph(t);
  let last;
  for(let stage=1;stage<=4;stage++){
    const start=nodes.length;
    sound.audition(stage);
    const shot=nodes.slice(start).find(node=>node.buffer);
    assert.equal(shot.loop,false);
    assert.deepEqual(shot.buffer.getChannelData(0),receiverCue(context,stage).buffer.getChannelData(0));
    if(last)assert.ok(last.stopTime<.05);
    last=shot;
  }
  sound.audition();
  assert.ok(last.stopTime<.05);
});
test('radio level adjusts ongoing speech and zero prevents later calls',async t=>{
  const {sound,played}=await graph(t);
  await sound.prepareRadio(20);
  sound.radio(true,.55);
  sound.speak(runway);
  const call=played.find(p=>p.file==='sorties.mp3').n;
  assert.equal(call.to.to.gain.value,.55);
  sound.radio(true,.25);
  assert.equal(call.to.to.gain.targets.at(-1)[0],.25);
  sound.radio(true,0);
  sound.speak(runway);
  assert.equal(played.filter(p=>p.file==='sorties.mp3').length,1);
  assert.ok(call.stopTime<.1);
});
test('a final tick hands the runway call to the report once',async t=>{
  for(const mode of ['normal','skip','reduced','radio off'])await t.test(mode,async t=>{
    const {sound,played}=await graph(t);
    await sound.prepareRadio(20);
    if(mode==='radio off')sound.radio(false);
    const radio=flightRadio(sound),f={time:86},m={id:20,done:true,transmission:runway,until:90};
    radio.update(f,m);radio.finish(m);radio.pause();
    assert.equal(played.length,0);
    const element={style:{},querySelector:()=>element,focus(){},remove(){},setAttribute(){}};
    let next,reports=0;
    const globals={window:new EventTarget(),document:{createElement:()=>element,
      body:{append(){},classList:{add(){},remove(){}}}},matchMedia:()=>({matches:mode==='reduced'}),
      requestAnimationFrame:fn=>{next=fn},cancelAnimationFrame(){}};
    for(const [key,value] of Object.entries(globals)){
      const previous=Object.getOwnPropertyDescriptor(globalThis,key);
      Object.defineProperty(globalThis,key,{value,configurable:true});
      t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
    }
    const finish=playMissionFilm({tape:{end:0,start:0},f,m,name:'Night Shift',sound,
      onFinish(){reports++;assert.equal(m.closingCall,runway)}});
    if(mode!=='skip'){
      const now=performance.now();
      for(let i=1;i<=30&&!reports;i++)next(now+120*i);
      assert.equal(reports,1);
    }
    finish();finish();
    assert.equal(reports,1);
    const calls=played.filter(p=>p.file==='sorties.mp3');
    assert.equal(calls.length,mode==='radio off'?0:1);
    if(calls.length){
      assert.equal(calls[0].n.duration,2.74);
      assert.equal(calls[0].n.stopTime,undefined);
      sound.play('launch');
      assert.ok(calls[0].n.stopTime<.1);
    }
  });
});

test('late decode extends only the caption and pause resumes after the warning',async t=>{
  const {sound,played,context}=await graph(t);
  const radio=flightRadio(sound),f={time:0},m={id:20,transmission:runway,until:4};
  radio.update(f,m);
  f.time=context.currentTime=1.8;
  await sound.prepareRadio(20);
  const first=played.at(-1);
  assert.equal(m.until,4);
  assert.ok(m.captionUntil>first.time+first.n.duration);
  context.currentTime=first.time+.7;
  radio.pause();
  context.currentTime+=50;
  radio.resume();
  const resumed=played.at(-1);
  assert.ok(Math.abs(resumed.offset-first.offset-.7)<1e-6);
  context.currentTime=resumed.time+.5;
  sound.play('terrain');
  const warning=played.at(-1);
  assert.equal(warning.file,'northcoast.mp3');
  context.currentTime=warning.time+warning.n.duration;
  warning.n.onended();
  assert.ok(Math.abs(played.at(-1).offset-first.offset-1.2)<1e-6);
  radio.pause();
  m.transmission='A replacement order';
  radio.resume();
  assert.equal(played.at(-1).n.stopTime,context.currentTime+.05);
});

test('a missile lost before decode and an order cleared by restart both stay silent',async t=>{
  const {sound,played,context}=await graph(t);
  const radio=flightRadio(sound),f={time:10},shot={time:10};
  const m={id:20,storyFlight:{inbound:shot},transmission:'Lantern One · He fired on you! Break!',until:14};
  radio.update(f,m);
  shot.hidden=true;
  await sound.prepareRadio(20);
  assert.equal(played.length,0);
  sound.play('departure');
  context.currentTime=played.at(-1).time+.52;
  radio.pause();radio.pause();radio.resume();
  assert.equal(played.length,2);
  assert.ok(Math.abs(played[1].offset-played[0].offset-.52)<1e-5);
  radio.pause();radio.reset();radio.resume();
  assert.equal(played.length,2);
});

test('the cut samples the remaining audio at the end of a camera shot',async t=>{
  const {sound,played,context}=await graph(t);
  await sound.prepareRadio(20);
  const radio=flightRadio(sound),f={time:0},m={id:20,transmission:runway,until:4};
  radio.update(f,m);
  m.done=true;radio.update(f,m);
  context.currentTime=played.at(-1).time+1.25;
  radio.finish(m);radio.pause();
  assert.equal(m.closingCall,runway);
  assert.equal(m.closingOffset,1.25);
});

test('immediate afterburner starts softly once, with no extra ignition on flameout',async t=>{
  const {sound,context,played,nodes}=await graph(t);
  sound.play('launch');
  context.currentTime=.04;
  sound.update(.04,{engine:1,burner:.15,throttle:.92});
  const first=played.find(p=>p.file==='ignition.mp3');
  assert.ok(first);
  const [gain,end]=first.n.to.gain.ramps[0];
  assert.ok(gain>0&&end-first.time>=.12,'ignition should ramp into the recorded transient');
  context.currentTime=3;
  sound.play('flameout');
  for(const engine of [.94,.62,.38,.21,.04,0]){
    context.currentTime+=.1;
    sound.update(.1,{burner:engine,engine,throttle:engine,flameout:true});
  }
  assert.equal(played.filter(p=>p.file==='ignition.mp3').length,1);
  assert.ok(nodes.some(n=>n.gain.targets.some(([v,,lag])=>v===.38&&lag>.04)&&
    n.gain.targets.some(([v,,lag])=>v===0&&lag>.04)),'smooth the engine fade to zero');
});

test('Mach playback rejects duplicate triggers and leaves peak headroom for Thunder',async t=>{
  const {sound,context,played,nodes}=await graph(t);
  sound.play('boom');context.currentTime=.15;sound.play('boom');
  assert.equal(played.filter(p=>p.file==='boom.mp3').length,1);
  const shaper=nodes.find(n=>n.curve),input=nodes.find(n=>n.to===shaper);
  const response=x=>shaper.curve[Math.round((shaper.curve.length-1)*(.5+.5*Math.min(1,x*input.gain.value)))];
  assert.ok(Math.abs(response(.25)-.25)<.001,'normal signals need unity gain');
  const pressure=nodes.find(n=>n.gain.targets.some(([level,time])=>level<.1&&time===0));
  assert.ok(pressure&&pressure.gain.targets.at(-1)[0]===1,'flight noise recovers under the rumble');
  assert.ok(response(1.4)>response(1.2)&&response(1.2)>response(1),'flat-topped pressure pulse');
  assert.ok(response(4)<.75&&response(4)>.7,'reserve reconstruction headroom at full volume');
});

test('Mach 1 uses a single full recording outside and under the canopy, with no synthetic clap',async t=>{
  const {sound,context,played,nodes}=await graph(t);
  function crossing(time,cockpit){
    context.currentTime=time;
    sound.update(.04,{cockpit,mach:1,speed:333,throttle:1,burner:1});
    const first=nodes.length;
    sound.play('boom');
    const starts=nodes.slice(first).filter(n=>n.startTime!==undefined);
    assert.equal(starts.length,1,'no extra oscillators, noise bursts or delayed echoes');
    const [shot]=starts;
    assert.equal(shot.buffer.file,'boom.mp3');
    assert.equal(shot.startTime,time,'the recording already includes its lead-in');
    assert.equal(shot.offset,0);
    assert.equal(shot.playbackRate.value,1);
    assert.equal(shot.loop,false);
    assert.equal(shot.duration,undefined);
    assert.equal(shot.to.gain.ramps.length,0);
    const air=shot.to.to;
    assert.equal(air.type,'lowpass');
    assert.equal(air.to.type,'highpass');
    assert.ok(air.to.to.to.curve,'the master limiter stays in circuit');
    sound.play('mach');
    const radio=played.findLast(p=>p.file==='northcoast.mp3');
    assert.ok(radio.time>time+.9);
    radio.n.onended();
    assert.equal(shot.stopTime,undefined,'radio must not cut off the tail');
    return air.frequency.value;
  }
  const open=crossing(1,false),cabin=crossing(10,true);
  assert.ok(cabin<open);
});

test('a missing Mach recording leaves the engine mix alone and never substitutes a clap',async t=>{
  const {sound,nodes}=await graph(t,{missingBoom:true});
  const first=nodes.length;
  sound.play('boom');
  assert.equal(nodes.length,first);
  assert.ok(!nodes.some(n=>n.gain.targets.some(([level])=>level<.1)));
});

test('mission flyby sweeps right to left on the flight bus with pitch and level synchronized',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.update(.04,{engine:1,throttle:.91,speed:326});
  const first=nodes.length;
  sound.play('flyby',0);
  assert.equal(nodes.length,first);
  sound.play('flyby',1);
  const starts=nodes.slice(first).filter(n=>n.buffer);
  assert.equal(starts.length,1);
  const [head]=starts,bus=head.to.to,stereo=bus.to,flight=stereo.to;
  assert.ok(nodes.slice(0,first).some(n=>n.loop&&n.buffer===head.buffer));
  assert.ok(head.playbackRate.value>1&&head.playbackRate.ramps.at(-1)[0]<1);
  assert.ok(stereo.pan.value>0&&stereo.pan.ramps.at(-1)[0]<0);
  const abeam=head.startTime+.33;
  assert.deepEqual(stereo.pan.ramps[0],[0,abeam]);
  assert.deepEqual(head.playbackRate.ramps[0],[1,abeam]);
  assert.equal(bus.gain.ramps.at(-1)[1],abeam);
  assert.ok(head.stopTime-abeam>.79&&head.stopTime-abeam<.9);
  context.currentTime+=.35;
  sound.update(.04,{paused:true});
  assert.equal(flight.gain.targets.at(-1)[0],0);
});

test('a parked engine starts once on first throttle input and ramps through idle',async t=>{
  const {sound,nodes,context}=await graph(t);
  const frame=(time,throttle)=>{
    context.currentTime=time;
    sound.update(.04,{grounded:true,engine:1,speed:0,throttle});
  };
  const shots=()=>nodes.filter(n=>n.buffer&&n.stopTime);
  const rotor=nodes.find(n=>n.loop&&n.offset===.5);
  assert.equal(nodes.find(n=>n.to===context.destination).gain.value,.30);
  sound.play('launch');
  const initial=shots().length;
  frame(0,0);frame(.4,0);
  assert.equal(shots().length,initial);
  frame(.5,.35);
  const start=shots().length;
  assert.ok(start>initial&&rotor.playbackRate.targets.at(-1)[0]<.2);
  frame(1.3,.35);frame(3,.35);
  assert.ok(rotor.playbackRate.targets.at(-1)[0]>.65);
  frame(4,0);frame(5,.35);
  assert.equal(shots().length,start);
});

test('carrier service re-arms one turbine wind-up only after the pilot releases the shuttle',async t=>{
  const {sound,nodes,context,played}=await graph(t);
  const frame=(time,state)=>{
    context.currentTime=time;
    sound.update(.04,{grounded:true,...state});
  };
  const rotor=nodes.find(n=>n.loop&&n.offset===.5);
  const engines=rotor.to.to.to,flight=engines.to;
  const shots=()=>nodes.filter(n=>n.buffer&&n.stopTime).length;
  sound.play('launch');
  frame(0,{grounded:false,speed:82,throttle:.3});
  assert.equal(engines.gain.targets.at(-1)[0],1);
  const before=shots();
  frame(1,{deckParked:true,engine:0});
  frame(6,{deckParked:true,engine:0,speed:18});
  frame(8,{deckParked:true,engine:0,lever:1,burner:1,throttle:1});
  frame(12,{deckParked:true,engine:0});
  assert.equal(shots(),before,'no starter, ignition or compressor puffs during service and tow');
  assert.equal(engines.gain.targets.at(-1)[0],0);
  assert.equal(flight.gain.targets.at(-1)[0],1,'leave deck sounds audible');
  assert.equal(played.filter(p=>p.file==='ignition.mp3').length,0);
  frame(13,{deckParked:false,engine:.04,lever:1});
  const start=shots();
  assert.ok(start>before&&rotor.playbackRate.targets.at(-1)[0]<.2);
  frame(13.7,{speed:24,throttle:.65,engine:.68});
  assert.ok(engines.gain.targets.at(-1)[0]>0&&engines.gain.targets.at(-1)[0]<.68);
  frame(16,{grounded:false,speed:95,throttle:1});
  assert.equal(engines.gain.targets.at(-1)[0],1);
  assert.equal(shots(),start,'the shuttle stroke and liftoff must not retrigger the starter');
});

test('intermittent restarts follow the relight window and stop when dry',async t=>{
  const {sound,nodes,context,played}=await graph(t);
  const frame=(time,relight,dry=false)=>{
    context.currentTime=time;
    sound.update(.04,{engine:0,alt:15800,flameout:true,relight,dry});
  };
  frame(0,0);
  const shots=()=>nodes.filter(n=>n.buffer&&n.stopTime).length;
  const before=shots();
  frame(.6,.12);frame(1,.47);
  const during=shots();assert.ok(during>before);
  frame(1.5,1.09,true);frame(2,0);assert.equal(shots(),during);
  sound.play('relight');
  assert.equal(played.filter(p=>p.file==='ignition.mp3').length,1);
});

test('rolling speed and surface control the two main tire chirps independently of sink rate',async t=>{
  const {sound,nodes,context}=await graph(t);
  function wheels(time,jet){
    const before=nodes.length;
    context.currentTime=time;
    sound.play('touchdown',2,jet);
    return nodes.slice(before).filter(n=>n.buffer&&!n.loop);
  }
  const jet={speed:78,landingSurface:'road',bank:.12};
  const right=wheels(0,jet);
  assert.equal(right.length,2);
  assert.ok(right[0].to.to.pan.value>0&&right[1].to.to.pan.value<0);
  assert.ok(right[0].startTime<right[1].startTime);
  assert.notEqual(right[0].playbackRate.value,right[1].playbackRate.value);
  const samples=right[0].buffer.getChannelData(0);
  assert.equal(Math.abs(samples[0]),0);
  assert.equal(Math.abs(samples.at(-1)),0);
  assert.ok(samples.every(x=>Math.abs(x)<=1)&&rms(samples)>.1);
  const again=wheels(.38,jet);
  assert.ok(again[0].to.gain.value<.15*right[0].to.gain.value);
  const left=wheels(4,{speed:33,bank:-.1,landingSurface:'carrier'});
  assert.ok(left[0].to.to.pan.value<0&&left[0].to.gain.value<right[0].to.gain.value);
  assert.equal(left[0].buffer,right[0].buffer);
  assert.equal(wheels(8,{...jet,landingSurface:'grass'}).length,0);
  assert.equal(wheels(12,{...jet,speed:0}).length,0);
  assert.equal(wheels(16).length,2,'older mission replays include sink rate only');
});

test('drift and wing scrape follow contact, reuse their sources and fade on lift-off or pause',async t=>{
  const {sound,nodes,context}=await graph(t);
  const first=nodes.length;
  const loops=()=>nodes.slice(first).filter(n=>n.loop&&n.stopTime===undefined);
  const frame=state=>{
    context.currentTime+=.05;
    sound.update(.05,{grounded:true,surface:'road',speed:60,engine:1,skid:.8,...state});
  };
  frame({speed:0});frame({grounded:false});frame({skid:0});
  assert.equal(loops().length,0);
  frame({});
  const [tire]=loops(),rubber=tire.to.to.gain;
  const level=rubber.targets.at(-1)[0];
  frame({brake:1,skid:1});
  assert.ok(rubber.targets.at(-1)[0]>level);
  frame({skid:1,brake:1,surface:'grass'});
  assert.ok(tire.to.Q.targets.at(-1)[0]<2&&rubber.targets.at(-1)[0]<level);
  for(let i=0;i<14;i++)frame({scrape:.8,bank:-.22});
  const [same,wing]=loops();
  assert.equal(same,tire);
  assert.ok(wing.to.to.to.pan.value<0);
  assert.equal(loops().length,2);
  frame({grounded:false});
  for(const band of [tire,wing]){
    const [gain,when,lag]=band.to.to.gain.targets.at(-1);
    assert.ok(gain===0&&lag>.01&&band.stopTime>when+5*lag);
  }
  frame({});
  const [next]=loops();
  frame({paused:true});
  assert.ok(next.stopTime>context.currentTime);
});

test('rough-ground rumble tracks distance travelled and stops when the wheels unload',async t=>{
  const {sound,nodes,context}=await graph(t);
  const tread=nodes.find(n=>n.loop&&n.offset===1.77).to.to.gain;
  function frame(roughness,distance,overrides={}){
    context.currentTime+=.05;
    sound.update(.05,{grounded:true,speed:45,distance,roughness,...overrides});
    return tread.targets.at(-1)[0];
  }
  const pavement=frame(0,100), turf=frame(.8,100);
  assert.ok(turf>pavement);
  assert.equal(frame(.8,100),turf);
  assert.notEqual(frame(.8,102),turf);
  assert.equal(frame(.8,104,{grounded:false}),0);
  assert.equal(frame(.8,104,{speed:0}),0);
});

test('gear failure has its own metal rupture and delays the fuel blast',async t=>{
  const {sound,nodes,context,played}=await graph(t);
  function touch(hardness){
    const n=nodes.length;
    sound.play('touchdown',hardness);
    const thud=nodes.slice(n).find(x=>x.buffer);
    return thud.to.to.gain.ramps[0][0];
  }
  const light=touch(.65);
  context.currentTime=.8;assert.ok(touch(5.9)>light*1.8);
  const before=nodes.length;
  sound.play('blowout');
  assert.ok(nodes.slice(before).some(n=>n.stopTime>context.currentTime+.6));
  context.currentTime=2;
  sound.play('collapse');sound.play('impact');
  assert.ok(played.find(p=>p.file==='ignition.mp3').time>2.14);
  assert.ok(nodes.some(n=>n.stopTime>4.5));
  sound.play('splash');
  assert.equal(played.filter(p=>p.file==='ignition.mp3').length,1);
});

test('brake tears and wing skin have independent counts and follow the damaged side',async t=>{
  const {sound,nodes}=await graph(t);
  sound.play('launch');sound.play('panel',1,1);
  sound.play('brakeTear',1,-1);sound.play('brakeTear',1,-1);sound.play('brakeTear',2,-1);
  const tears=nodes.filter(n=>n.buffer&&!n.loop);
  assert.deepEqual(tears.map(n=>Math.sign(n.to.pan.value)),[1,-1,-1]);
  assert.ok(tears[1].playbackRate.value<tears[0].playbackRate.value);
});

test('small panel tears alternate wings, vary, fade cleanly and ignore duplicates',async t=>{
  const {sound,nodes,context}=await graph(t);
  let seed=951;
  const random=Math.random;
  t.after(()=>{Math.random=random});
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const shots=()=>nodes.filter(n=>n.buffer&&!n.loop);
  for(let i=1;i<=6;i++){
    context.currentTime=i*.5;
    sound.play('panel',i);
    sound.play('panel');
    context.currentTime+=.3;
    sound.play('panel',i);
    assert.equal(shots().length,i);
    const shot=shots().at(-1),buf=shot.buffer,x=buf.getChannelData(0);
    assert.equal(Math.sign(shot.to.pan.value),i%2?-1:1);
    assert.ok(buf.length/buf.sampleRate<=.25);
    assert.ok(Math.abs(x[0])+Math.abs(x.at(-1))<1e-6);
    const peak=(a,b)=>x.subarray(a*buf.sampleRate,b*buf.sampleRate).reduce((m,v)=>Math.max(m,Math.abs(v)),0);
    const snap=peak(0,.014),rattle=peak(.09,.16);
    assert.ok(snap>.2&&rattle>.02&&rattle<snap&&peak(0,.25)<.65);
    if(i>1)assert.notDeepEqual(x,shots().at(-2).buffer.getChannelData(0));
  }
  sound.play('launch');sound.play('panel',1);
  assert.equal(shots().length,7);
});

test('world-space blast starts on arrival and attenuates with distance and yield',async t=>{
  const {sound,nodes,context}=await graph(t);
  function strike(time,range,power){
    const previous=nodes.length;
    context.currentTime=time;
    sound.play('blastWave',range,power);
    const front=nodes.slice(previous).find(n=>n.buffer&&!n.loop&&!n.buffer.file);
    assert.ok(front.startTime-time<.01);
    assert.ok(!nodes.slice(previous).some(n=>n.buffer?.file==='boom.mp3'));
    assert.ok(nodes.slice(previous).some(n=>n.stopTime>time+2.7));
    return front.to.to.gain.value;
  }
  const near=strike(1,100,1);
  const count=nodes.length;
  sound.play('blastWave',100,1);
  assert.equal(nodes.length,count);
  assert.ok(strike(4,1900,1)<near*.6);
  assert.ok(strike(8,100,.36)<near*.4);
});

test('follow-camera blast retains its open-air transient and the distant arrival is filtered',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.update(.05,{cockpit:true});
  const shot=(...args)=>{
    const offset=nodes.length;
    sound.play(...args);
    const transient=nodes.slice(offset).find(n=>n.buffer&&!n.loop);
    return transient.to.to;
  };
  const close=shot('cameraImpact',.6);
  assert.ok(close.to.frequency.value>11000);
  context.currentTime=4;
  const distant=shot('blastWave',1360,.6);
  assert.ok(distant.to.frequency.value<1800);
  assert.ok(distant.gain.value<close.gain.value*.4);
});

test('NOVA keeps a single pressure crack, distant bass and a finite tail on both camera paths',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.update(.05,{cockpit:true});
  function shot(time,...args){
    context.currentTime=time;
    const first=nodes.length;
    sound.play(...args);
    const starts=nodes.slice(first).filter(n=>n.startTime!==undefined);
    const fronts=starts.filter(n=>n.buffer&&!n.loop);
    assert.equal(fronts.length,1,'one pressure transient, no layered conventional explosion');
    const [front]=fronts;
    assert.equal(front.buffer.file,undefined);
    assert.ok(front.startTime-time<.01);
    const air=front.to.to;
    for(let n of starts){
      if(n!==front)assert.ok(n.stopTime>n.startTime&&n.stopTime<time+7);
      while(n&&n!==air)n=n.to;
      assert.equal(n,air,'all layers share attenuation and filtering');
    }
    assert.ok(air.to.to.to.to.curve,'NOVA must pass through the shared output limiter');
    const tail=Math.max(...starts.map(n=>n.stopTime||0))-time;
    return {level:air.gain.value,hz:air.to.frequency.value,tail};
  }
  const close=shot(1,'cameraImpact',NOVA_SOUND);
  assert.ok(close.hz>11000&&close.tail>6);
  const first=nodes.length;
  sound.play('cameraImpact',NOVA_SOUND);
  assert.equal(nodes.length,first,'a duplicate must not leave a second tail');
  const distant=shot(9,'blastWave',16000,NOVA_SOUND);
  assert.ok(distant.hz<1800&&distant.tail>6);
  assert.ok(distant.level>close.level*.5&&distant.level<close.level*.65);
  const standard=shot(17,'blastWave',16000,2.4);
  assert.ok(standard.tail<3.5&&standard.level<distant.level*.4);
});

test('simultaneous camera impacts share one blast and a later hit plays again',async t=>{
  const {sound,nodes,context}=await graph(t);
  const first=nodes.length;
  const starts=()=>nodes.slice(first).filter(n=>n.startTime!==undefined).length;
  sound.play('cameraImpact',.9);
  const single=starts();
  assert.ok(single>0);
  for(let i=1;i<50;i++)sound.play('cameraImpact',.9);
  assert.equal(starts(),single);
  context.currentTime+=.1;
  sound.play('cameraImpact',.9);
  assert.ok(starts()>single&&starts()<=single+3,'a salvo adds only a short attack');
  const salvo=starts();
  context.currentTime+=1;
  sound.play('cameraImpact',.9);
  assert.equal(starts(),salvo+single);
});

test('the camera and arriving wave share debris while the aircraft turns',async t=>{
  const {sound,nodes,context}=await graph(t);
  const f={time:0,pos:new Vector3(340,100,0),right:new Vector3(1,0,0),grounded:true};
  const pos=new Vector3(0,100,0);
  const watch={phase:'impact',impactPoint:pos,impactAge:0};
  const audio=createImpactAudio(watch,sound.play);
  function strike(kind,turn){
    const m={impacts:[{kind,pos,time:f.time,scale:.8}]};
    const first=nodes.length;
    pressure(f,m,sound.play);
    audio.update(f,m);
    const shots=from=>nodes.slice(from).filter(n=>n.buffer&&!n.loop);
    const [,left,right]=shots(first);
    assert.ok(left.buffer===right.buffer&&left.startTime<right.startTime);
    watch.phase='idle';
    audio.update(f,m);
    m.impacts.length=0;
    f.right.x=turn;
    context.currentTime=++f.time;
    const next=nodes.length;
    pressure(f,m,sound.play);
    const [front,pieces]=shots(next);
    assert.equal(Math.sign(front.to.to.to.to.pan.value),-turn);
    assert.equal(pieces.buffer,left.buffer);
    context.currentTime=++f.time;
    watch.phase='impact';
    return pieces.buffer;
  }
  const rubble=strike('house',-1),metal=strike('air',1);
  assert.notEqual(rubble,metal);
});

test('zero and NaN blast scales are silent at the camera and on arrival',async t=>{
  const {sound,nodes,context}=await graph(t);
  for(const scale of [0,NaN]){
    for(const args of [['cameraImpact',scale],['blastWave',100,scale]]){
      context.currentTime+=1;
      const first=nodes.length;
      sound.play(...args);
      assert.ok(!nodes.slice(first).some(n=>n.startTime!==undefined),args.join(' '));
    }
  }
});

test('seat release fades every delayed part of a land or water crash',async t=>{
  const {sound,nodes,context}=await graph(t);
  for(const event of ['impact','splash']){
    const first=nodes.length;
    sound.play(event);
    const shots=nodes.slice(first).filter(n=>n.startTime!==undefined);
    assert.ok(shots.some(n=>n.startTime>context.currentTime+.16));
    sound.play('seatRelease');
    for(const source of shots){
      let bus=source;
      while(bus&&!bus.gain?.targets.some(([level,,fade])=>level===0&&fade>.05))bus=bus.to;
      assert.ok(bus,event+' has a source outside the fading wreck');
    }
    context.currentTime+=4;
  }
});

test('rescue effects play after the aircraft bus is muted, with finite one-shot envelopes',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.update(.05,{paused:true});
  for(const [name,param] of [['seatRelease'],['seatIgnite'],['seatDetach'],['canopyOpen'],['canopyAir',1],['canopyBrake'],['canopyCut'],['pilotLanding',true],['rescueBeacon']]){
    const offset=nodes.length;
    sound.play(name,param,-.25);
    const starts=nodes.slice(offset).filter(n=>n.startTime!==undefined);
    assert.ok(starts.length);
    for(const n of starts){
      assert.ok(n.startTime>=context.currentTime&&n.stopTime>n.startTime&&n.stopTime-n.startTime<2);
      let bus=n;
      while(bus.to)bus=bus.to;
      assert.equal(bus,context.destination);
    }
    context.currentTime+=1;
  }
});

test('ejection fades wreck audio and a full chute uses only soft, smoothly overlapping air',async t=>{
  const {sound,nodes,context,played}=await graph(t);
  sound.play('impact');
  const motor=played.find(p=>p.file==='ignition.mp3').n;
  const wreck=motor.to.to.to;
  assert.equal(wreck.gain.targets.length,0);
  sound.play('seatRelease');
  const [level,start,fade]=wreck.gain.targets[0];
  assert.equal(level,0);
  assert.ok(start<.1&&fade>.05&&fade<.25);
  context.currentTime=3;
  const offset=nodes.length;
  sound.play('canopyAir',1,1);
  const wisps=nodes.slice(offset).filter(n=>n.startTime!==undefined);
  assert.ok(wisps.length&&wisps.length<=2);
  for(const n of wisps){
    const [[peak,crest],[end,finish]]=n.to.to.gain.ramps;
    assert.ok(n.loop&&!n.buffer.file&&n.to.frequency.value>300);
    assert.ok(peak>0&&peak<.08&&crest-n.startTime>.3);
    assert.ok(end===0&&finish-crest>.6&&n.stopTime>finish);
  }
});

test('a dive builds a rush, then inflation smoothly fades it to the same glide at every speed',async t=>{
  const {sound,nodes}=await graph(t);
  function level(cells,sink){
    const first=nodes.length;
    sound.play('canopyAir',cells,0,sink);
    return nodes.slice(first).find(n=>n.buffer).to.to.gain.ramps[0][0];
  }
  assert.ok(level(0,38)<level(0,55)&&level(0,55)<level(0,85));
  assert.ok(level(0,85)<.3&&level(0,85)>level(.5,85)&&level(.5,85)>level(1,85));
  assert.equal(level(1,85),level(1,5));
});

test('music is opt-in per scene, fades through the radio and master mix and never stacks',async t=>{
  const {sound,played,context}=await graph(t);
  const spins=()=>new Promise(r=>setImmediate(r));
  const songs=()=>played.filter(p=>['First-Light.mp3','Slipstream.mp3'].includes(p.file));
  sound.music('lobby',0);
  await spins();
  assert.equal(songs().length,0);
  sound.music('lobby',.10);sound.music('lobby',.13);await spins();
  const intro=songs()[0];
  assert.equal(intro.file,'First-Light.mp3');assert.equal(intro.n.loop,true);
  assert.equal(intro.n.to.gain.targets.at(-1)[0],.13);
  sound.music('lobby',.08);sound.play('free');
  assert.ok(intro.n.to.to.gain.targets.some(t=>t[0]===.41));
  assert.equal(intro.n.to.gain.targets.at(-1)[0],.08);
  context.currentTime=4;
  sound.music('flight',.1);await spins();
  assert.equal(songs().length,2);
  assert.equal(songs()[1].file,'Slipstream.mp3');
  assert.equal(intro.n.to.gain.targets.at(-1)[0],0);
  assert.ok(intro.n.stopTime>4);
  sound.music('flight',0);
  assert.equal(songs()[1].n.to.gain.targets.at(-1)[0],0);
  sound.music('lobby',.1);sound.music('flight',0);await spins();
  assert.equal(songs().length,2,'a late lobby response must stay silent');
});

test('a room reservation schedules a short rising two-tone cue independently of music',async t=>{
  const {sound,nodes}=await graph(t);
  sound.music('lobby',0);sound.radio(false);
  const start=nodes.length;
  sound.play('roomReady');
  const notes=nodes.slice(start).filter(n=>n.startTime!=null&&n.stopTime>0);
  assert.equal(notes.length,2);
  assert.ok(notes[1].startTime-notes[0].startTime>.14);
  assert.ok(notes[1].stopTime<.8);
});

const rms=samples=>Math.sqrt(samples.reduce((power,x)=>power+x*x,0)/samples.length);
const receiverNodes=(nodes,first)=>nodes.slice(first).filter(n=>n.loop&&n.to.to.type==='highpass');
const receiverPower=node=>rms(node.buffer.getChannelData(0))*node.to.gain.targets.at(-1)[0];

test('receiver separates sparse search, sustained lock and a five-cycle launch warble',async t=>{
  const {context}=await graph(t);
  const snapshots=[];
  for(const mode of [1,2,3]){
    const {buffer,level}=receiverCue(context,mode);
    const data=buffer.getChannelData(0);
    assert.equal(data[0],0);
    assert.ok(data.every(x=>Math.abs(x*level)<.18));
    const meter=[];
    for(let i=0;i<data.length;i+=240)meter.push(rms(data.slice(i,i+240)));
    const bursts=meter.filter((x,i)=>x>.35&&!(meter[i-1]>.35)).length;
    snapshots.push({bursts,power:rms(data)*level,meter});
    // A held carrier crosses the loop boundary on a zero crossing
    // with the same slope it would have inside a continuous waveform.
    assert.ok(Math.abs(data[1]+data.at(-1))<.001);
  }
  assert.deepEqual(snapshots.map(x=>x.bursts),[2,1,5]);
  const [tracking,locked,inbound]=snapshots;
  assert.ok(tracking.power>.03&&tracking.power<.04);
  assert.ok(locked.power>.05&&locked.power<.07);
  assert.ok(inbound.power>.07&&inbound.power<.09);
  assert.ok(tracking.meter.filter(x=>x===0).length>100);
  assert.ok(Math.min(...locked.meter)>.42);
  assert.ok(Math.max(...inbound.meter)>4*Math.min(...inbound.meter));
});

test('threat escalation replaces each cue on its first attack without frame chatter',async t=>{
  const {sound,nodes,context}=await graph(t);
  const frame=(threat,incoming=false)=>{
    context.currentTime+=1/120;
    sound.update(1/120,{threat,incoming,speed:212,throttle:.64});
  };
  const before=nodes.length;
  const voices=()=>receiverNodes(nodes,before);
  frame(.21);
  assert.equal(voices().length,0);
  frame(.33);
  const tracking=voices()[0],trackingPower=receiverPower(tracking);
  assert.ok(trackingPower>0&&tracking.to.gain.targets[0][2]>0);
  for(let i=0;i<240;i++)frame(i%2?.31:.34);
  assert.equal(voices().length,1);
  frame(1);
  const locked=voices()[1],lockedPower=receiverPower(locked);
  assert.ok(lockedPower>trackingPower);
  assert.notEqual(locked.buffer,tracking.buffer);
  assert.equal(locked.offset,0);
  assert.equal(locked.startTime,context.currentTime);
  assert.equal(receiverPower(tracking),0);
  assert.ok(tracking.stopTime>locked.startTime&&tracking.stopTime<locked.startTime+.075);
  for(let i=0;i<240;i++)frame(i%2?.99:1);
  assert.equal(voices().length,2);
  frame(0,true);
  const inbound=voices()[2];
  assert.ok(receiverPower(inbound)>lockedPower);
  assert.notEqual(inbound.buffer,locked.buffer);
  assert.equal(inbound.offset,0);
  assert.equal(inbound.startTime,context.currentTime);
  assert.ok(locked.stopTime>inbound.startTime);
  for(let i=0;i<240;i++)frame(i%2?0:1,true);
  assert.equal(voices().length,3);
  frame(0);
  for(const n of voices()){
    assert.equal(receiverPower(n),0);
    assert.ok(n.to.gain.targets.at(-1)[2]>0,'release is faded');
    assert.ok(n.stopTime>n.startTime);
  }
});

test('escort distress survives loss of the launcher, yields to personal fire and stops on interception',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.radio(false);
  const s={actors:[]},m={storyFlight:s},f={};
  const launcher=actor(s,'fighter','Moth',[0,0,0],true);
  const shot=s.inbound=actor(s,'missile','Inbound',launcher.pos,true);
  actor(s,'missile','Rescue intercept',launcher.pos);
  const first=nodes.length,voices=()=>receiverNodes(nodes,first);
  function frame(paused=false){
    const target=missileTarget(m,f);
    context.currentTime+=.05;
    sound.update(.05,{paused,incoming:target==='pilot',escortUnderFire:target==='escort'});
    return voices().at(-1);
  }
  const distress=frame(),samples=distress.buffer.getChannelData(0);
  assert.ok(rms(samples.slice(0,3840))>.4&&rms(samples.slice(5400,9240))>.4);
  assert.equal(rms(samples.slice(3840,5400)),0);
  assert.equal(rms(samples.slice(9240)),0);
  launcher.hidden=true;
  assert.equal(frame(),distress);
  m.incoming={};
  const personal=frame();
  assert.equal(receiverPower(distress),0);
  assert.notEqual(personal.buffer,distress.buffer);
  m.incoming=null;
  assert.equal(frame().buffer,distress.buffer);
  assert.equal(receiverPower(frame(true)),0);
  assert.ok(receiverPower(frame())>0);
  shot.hidden=true;s.inbound=null;
  assert.equal(receiverPower(frame()),0);
  const own=s.inbound=actor(s,'missile','Incoming',launcher.pos,true);
  own.player=true;
  assert.equal(frame().buffer,personal.buffer);
  assert.equal(m.incoming,null);
  own.hidden=true;s.inbound=null;
  assert.equal(receiverPower(frame()),0);
});

test('direct AI launches, pause, landing, death and room exit fade the warning and reuse its buffer',async t=>{
  const {sound,nodes,context}=await graph(t);
  const inbound={incoming:true,threat:0,cockpit:true};
  const frame=state=>{context.currentTime+=.05;sound.update(.05,state)};
  sound.radio(false);
  const first=nodes.length,voice=()=>receiverNodes(nodes,first).at(-1);
  frame(inbound);
  const cached=voice().buffer;
  for(const stop of [{paused:true},{grounded:true},{crashed:true},{failure:'Shot down'},{}]){
    frame(inbound);
    assert.equal(voice().buffer,cached);
    assert.ok(receiverPower(voice())>0);
    frame(Object.keys(stop).length?{...inbound,...stop}:stop);
    assert.equal(receiverPower(voice()),0);
    assert.ok(voice().stopTime>context.currentTime);
  }
  frame(inbound);
  sound.play('silence');
  assert.equal(receiverPower(voice()),0);
});

test('multiplayer receiver follows hostile lock, launch and immediate AI lock reset',async t=>{
  const {sound,nodes,context}=await graph(t);
  const me={id:'A',team:'blue',alive:true,life:1,pos:[0,1200,0]};
  const enemy={id:'B',name:'Bandit',team:'red',alive:true,life:1,pos:[0,1200,-900],target:'A',lock:1};
  const frame={actors:[me,enemy],shots:[],events:[],time:1};
  const noop=()=>{};
  const formation=createFormation({id:me.id,frame,sample:()=>frame,send:noop});
  const f={pos:new Vector3(...me.pos),forward:new Vector3(0,0,-1),speed:220,time:1,g:1};
  const m={rockets:[],flares:[],blastAge:Infinity};
  const advance=()=>{
    context.currentTime+=.05;frame.time+=.05;f.time+=.05;
    formation.update(f,m,.05,noop,noop);
    sound.update(.05,{...f,threat:m.threat,incoming:!!m.incoming});
  };
  const first=nodes.length;
  advance();
  const voice=()=>receiverNodes(nodes,first).at(-1);
  const level=()=>receiverPower(voice());
  const locked=level();
  assert.ok(locked>.05&&locked<.07);
  const shot={id:1,from:'B',to:'A',pos:[0,1200,-750],rot:[0,1,0,0]};
  enemy.lock=0;frame.shots=[shot];advance();
  assert.ok(level()>locked);
  frame.shots=[];advance();
  assert.equal(level(),0);
  enemy.npc=true;enemy.lock=.8;advance();
  assert.ok(level()>0&&level()<locked);
  enemy.lock=0;frame.shots=[{...shot,id:2}];advance();
  assert.ok(level()>locked);
  frame.won=true;advance();
  assert.equal(level(),0);
  assert.equal(new Set(receiverNodes(nodes,first).map(n=>n.buffer)).size,3);
});

test('Switchback uses one optional download, twelve separate cues and one interruptible radio bus', async t=>{
  const {sound,context,played}=await graph(t);
  const downloads=()=>fetch.mock.calls.filter(c=>c.arguments[0].pathname.endsWith('radio/relay.mp3')).length;
  const voices=()=>played.filter(p=>p.file==='relay.mp3');
  assert.equal(downloads(),0);
  sound.play('relayIntro');
  await sound.prepareRadio(18);
  assert.equal(downloads(),1);
  assert.equal(voices().length,1);
  for(const name of ['Lost',1,2,3,4,5,6,7,8,9,10]){
    context.currentTime+=5;
    sound.play('relay'+name);
  }
  const calls=voices().sort((a,b)=>a.offset-b.offset);
  assert.equal(calls.length,12);
  for(const [i,c] of calls.entries()){
    assert.ok(c.n.duration>=2);
    assert.ok(c.offset+c.n.duration<=(calls[i+1]?.offset??36));
  }
  sound.play('terrain');
  assert.equal(played.at(-1).file,'northcoast.mp3');
  sound.play('relay2');
  assert.equal(voices().length,12);
  played.at(-1).n.onended();
  sound.play('relay4');
  const current=played.at(-1);
  sound.radio(false);
  assert.ok(current.n.stopTime<=context.currentTime+.051);
  sound.play('relay1');
  sound.radio(true);
  sound.volume(0);sound.play('relay4');
  assert.equal(voices().length,13);
  sound.volume(.3);sound.play('relay1');
  assert.equal(voices().length,14);
  assert.equal(downloads(),1);
});

test('pause, disable, mute and late decode cannot replay a stale ground call', async t=>{
  for(const cancel of ['silence','radio','mute','late']){
    await t.test(cancel,async t=>{
      const {sound,played,context}=await graph(t);
      const loading=sound.prepareRadio(18);
      sound.play('relayIntro');
      if(cancel==='silence')sound.play('silence');
      if(cancel==='radio')sound.radio(false);
      if(cancel==='mute')sound.volume(0);
      if(cancel==='late')context.currentTime=3;
      sound.volume(.30);sound.radio(true);
      await loading;
      assert.equal(played.filter(p=>p.file==='relay.mp3').length,0);
      sound.play('relay3');
      assert.equal(played.at(-1).file,'relay.mp3');
    });
  }
});

test('the tower and ground packs decode independently, even if both briefings load together',async t=>{
  const {sound,played,context}=await graph(t);
  const crews=sound.prepareRadio(18);
  sound.play('satoFinal');
  assert.equal(played.length,0);
  await Promise.all([crews,sound.prepareRadio(4)]);
  context.currentTime=8;sound.play('satoChair');
  context.currentTime=90;sound.play('satoHome');
  assert.deepEqual(played.map(p=>[p.file,p.offset,p.n.duration]),[
    ['sato.mp3',0,2.93],['sato.mp3',3.15,3],['sato.mp3',6.37,.93]]);
  sound.play('relayLost');
  assert.equal(played.at(-1).file,'relay.mp3');
  sound.play('terrain');
  assert.equal(played.at(-1).file,'northcoast.mp3');
});

test('each campaign check-in, flight beat, scene and alternate rescue line has a playable cue',async t=>{
  const {storyScript,evidenceLine}=await import('../dist/story-script.js');
  const {dialogue}=await import('../dist/dialogue.js');
  const {sound,played}=await graph(t);
  let count=0;
  for(const [i,c] of storyScript.entries()){
    await sound.prepareRadio(i+26);
    const entries=[c.order,...c.calls,...c.scene];
    if(i===9)entries.push(evidenceLine);
    for(const line of entries){
      const name=line.join(' · ');
      const packs=dialogue.filter(p=>Object.hasOwn(p.cues,name));
      assert.equal(packs.length,1,name);
      const [start,length]=packs[0].cues[name];
      assert.equal(sound.speechLength(name),length);
      assert.ok(start>=0&&length>.45);
      sound.speak(name);
      const clip=played.at(-1);
      assert.equal(clip.file,packs[0].file+'.mp3',name);
      assert.equal(clip.offset,start);
      assert.equal(clip.n.duration,length);
      sound.stopSpeech();
      assert.ok(clip.n.stopTime>0);
      count++;
    }
  }
  assert.equal(count,94);
  const name=storyScript[0].scene[0].join(' · ');
  sound.speak(name,.31);
  assert.equal(played.at(-1).n.duration,sound.speechLength(name)-.31);
  const end=played.length;
  sound.radio(false);sound.speak(name);
  sound.radio(true);sound.speak('Crew · Unrecorded');
  assert.equal(played.length,end);
});

test('standalone radio loads for voiced crews alone, and never downloads a campaign',async t=>{
  const {sound,played}=await graph(t);
  const packs=()=>fetch.mock.calls.filter(c=>c.arguments[0].pathname.includes('/radio/'));
  assert.equal(packs().length,0);
  const {sortieVoices}=await import('../dist/sortie-voices.js');
  for(const i of [20,22,25])await sound.prepareRadio(i);
  for(const name of Object.keys(sortieVoices))sound.speak(name);
  assert.equal(packs().length,1);
  assert.equal(played.filter(p=>p.file==='sorties.mp3').length,20);
});

test('each new crew loads on demand and speaks every matching subtitle once',async t=>{
  const {sound,played}=await graph(t);
  const {tugVoices,finchVoices,overwatchVoices}=await import('../dist/crew-voices.js');
  for(const [id,file,cues] of [[21,'tug',tugVoices],[23,'finch',finchVoices],[0,'overwatch',overwatchVoices]]){
    const radio=flightRadio(sound);
    await sound.prepareRadio(id);
    const m={id,sandbox:id===0,until:5},f={time:1};
    for(const [line,[offset,duration]] of Object.entries(cues)){
      m.transmission=line;
      const n=played.length;
      radio.update(f,m);radio.update(f,m);
      assert.equal(played.length,n+1,line);
      assert.equal(played.at(-1).file,file+'.mp3');
      assert.equal(played.at(-1).offset,offset);
      assert.equal(played.at(-1).n.duration,duration);
    }
  }
  assert.equal(played.length,18);
  assert.equal(fetch.mock.calls.filter(c=>c.arguments[0].pathname.includes('/radio/')).length,3);
});

test('late current speech survives a terrain warning and incidental controller calls',async t=>{
  const {sound,played,context}=await graph(t);
  const {relayText}=await import('../dist/relay-voices.js');
  const m={id:18,transmission:relayText.relay3,until:5},f={time:0};
  const radio=flightRadio(sound);
  sound.play('terrain');
  const alarm=played.at(-1);
  radio.update(f,m);
  sound.play('gearDown');
  await sound.prepareRadio(18);
  assert.equal(played.at(-1),alarm);
  f.time=context.currentTime=3.25;
  alarm.n.onended();
  assert.equal(played.at(-1).file,'relay.mp3');
  assert.equal(played.at(-1).offset,18.50);
  assert.ok(m.captionUntil>5);
  sound.play('airborne');
  assert.equal(played.at(-1).file,'relay.mp3');
});

test('a slow download speaks only the line still on screen, starting at the first word',async t=>{
  const {sound,context,played}=await graph(t);
  const {finchVoices}=await import('../dist/crew-voices.js');
  const [first,second]=Object.keys(finchVoices);
  let active=first;
  const request=line=>({current:()=>active===line,started:()=>{}});
  assert.equal(sound.speak(first,0,request(first)),true);
  active=second;
  assert.equal(sound.speak(second,0,request(second)),true);
  context.currentTime=4.15;
  await sound.prepareRadio(23);
  assert.equal(played.length,1);
  assert.equal(played[0].offset,finchVoices[second][0]);
  sound.radio(false);
  assert.equal(sound.speak(second),false);
});

test('a missing file releases the caption clock and can recover on the next flight',async t=>{
  const {sound,played}=await graph(t);
  const {tugVoices}=await import('../dist/crew-voices.js');
  const line=Object.keys(tugVoices)[0];
  let failed=0;
  fetch.mock.mockImplementationOnce(async()=>new Response(null,{status:404}));
  assert.equal(sound.speak(line,0,{current:()=>true,failed:()=>failed++}),true);
  await sound.prepareRadio(21);
  assert.equal(failed,1);
  assert.equal(sound.speechPosition(),null);
  await sound.prepareRadio(21);
  assert.equal(sound.speak(line),true);
  assert.equal(played.at(-1).file,'tug.mp3');
});

test('the cable and launch shuttle each play a bounded mechanical cue',async t=>{
  const {sound,nodes,played}=await graph(t);
  for(const cue of ['wireCatch','shuttleLaunch']){
    const first=nodes.length;
    sound.play(cue,2.1);
    const sources=nodes.slice(first).filter(x=>x.startTime!=null);
    assert.ok(sources.length>=4);
    assert.ok(sources.every(x=>x.stopTime>0&&x.stopTime<3));
    assert.ok(sources.some(x=>x.startTime>1.6));
  }
  assert.equal(played.length,0);
});
