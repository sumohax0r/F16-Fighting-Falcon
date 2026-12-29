import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createImpactAudio} from '../dist/impact-audio.js';
import {deploySeconds,ignitionSeconds,seatSeconds} from '../dist/rescue-limits.js';
import {pressure} from '../dist/pressure.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {Flight} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {sortie,tick} from '../dist/missions.js';

function follow(x=1700){
  const point=new Vector3(0,30,0);
  const watch={phase:'flight',get active(){return this.phase!=='idle'&&this.phase!=='arming'},
    impactScale:.65,impactPoint:point,impactAge:0};
  const f={time:100,pos:new Vector3(x,30,0),grounded:true};
  const m={},calls=[];
  const play=(...args)=>calls.push(args);
  const audio=createImpactAudio(watch,play);
  function frame(age,phase){
    f.time=100+age;
    watch.phase=phase;
    watch.impactAge=age;
    pressure(f,m,(...args)=>{if(!audio.capture(...args))play(...args)});
    audio.update(f,m);
  }
  return {frame,watch,calls,f,m,point,audio};
}

test('followed ground strike has one close boom and only one later aircraft arrival',()=>{
  const {frame,calls,f,m,point,audio}=follow();
  m.impacts=[{pos:point.clone(),time:100,scale:.9}];
  assert.ok(audio.capture('splashDrone'));
  assert.ok(audio.capture('airBurst'));
  assert.ok(!audio.capture('missile'));
  assert.ok(!audio.capture('boom'));
  frame(0,'impact');frame(.2,'impact');frame(.42,'return');frame(1.2,'idle');
  assert.deepEqual(calls,[['cameraImpact',.9]]);
  // The player has closed on the front by 340 m while away.
  f.pos.x=1360;
  frame(3.99,'idle');assert.equal(calls.length,1);
  frame(4,'idle');frame(5,'idle');frame(6,'idle');
  assert.deepEqual(calls,[['cameraImpact',.9],['blastWave',1360,.9]]);
  assert.equal(f.waveTime,104);
  assert.equal(audio.capture('airBurst'),false);
});

test('a wave that already crossed the aircraft is never replayed on camera return',()=>{
  const {frame,calls,f,m,point}=follow(340);
  m.impacts=[{pos:point.clone(),time:100,scale:1.2}];
  frame(0,'impact');frame(.9,'impact');frame(1,'return');frame(2,'idle');
  assert.equal(f.waveTime,101,'the physical kick still occurs');
  assert.deepEqual(calls,[['cameraImpact',1.2]]);
});

test('a NOVA front that crosses during the shot leaves only the camera cue',()=>{
  for(const manual of [false,true]){
    const {f,m,point,calls,frame}=follow(7350);
    f.right=new Vector3(1,0,0);f.queue=[];
    m.id=0;
    if(manual)m.impacts=[{pos:point.clone(),time:f.time,scale:1.84,store:'bombNova'}];
    else Object.assign(m,{groundBlast:true,blast:point.clone(),blastAge:0,blastStore:'bombNova'});
    frame(0,'impact');frame(4.89,'impact');
    assert.equal(f.waveTime,undefined);
    frame(4.9,'impact');frame(5,'return');frame(6,'idle');
    assert.equal(f.waveTime,104.9);
    // An erroneous second front at ordinary airburst speed arrives here.
    frame(21.7,'idle');
    assert.deepEqual(calls,[['cameraImpact',3.5]]);
  }
});

test('a simultaneous NOVA cannot replace the sound of a different held round',()=>{
  const {f,m,point,calls,watch,audio}=follow(3400);
  m.novaBlasts=[{pos:point.clone(),time:f.time,sea:false}];
  watch.phase='impact';watch.nova=false;
  audio.update(f,m);
  watch.phase='idle';f.time+=10;
  audio.update(f,m);
  assert.deepEqual(calls,[['cameraImpact',.65],['blastWave',3400,.65]]);
});

test('point-blank strike heard before hold recognition does not sound twice',()=>{
  const {frame,calls,m,point}=follow(17);
  m.impacts=[{pos:point.clone(),time:100,scale:.9}];
  frame(0,'arming');frame(.06,'arming');frame(.16,'impact');frame(.22,'impact');frame(2,'idle');
  assert.deepEqual(calls,[['blastWave',17,.9]]);
});

test('a first missile landing during the second hold cannot mute the second impact',()=>{
  const {frame,watch,calls,point,audio}=follow();
  watch.phase='arming';watch.impactPoint=null;
  assert.equal(audio.capture('splashDrone'),false);
  frame(0,'arming');
  watch.impactPoint=point;
  frame(.09,'arming');frame(.16,'impact');frame(.19,'impact');
  assert.deepEqual(calls,[['cameraImpact',.65]]);
});

test('airburst uses moving aircraft range, does not reapply damage and survives pause',()=>{
  const {frame,calls,audio,f}=follow(1020);
  frame(0,'impact');frame(.2,'return');
  audio.reset();
  f.pos.x=2040;
  frame(3,'idle');frame(5.99,'idle');
  assert.deepEqual(calls,[['cameraImpact',.65]]);
  frame(6,'idle');frame(7,'idle');
  assert.deepEqual(calls,[['cameraImpact',.65],['blastWave',2040,.65]]);
  assert.equal(f.waveTime,undefined);
});

test('a network kill awaiting the next simulation tick does not schedule another front',()=>{
  const {frame,calls,m,point,watch,audio,f}=follow(680);
  watch.phase='impact';
  m.impacts=[{pos:point.clone(),time:99.95,scale:.8}];
  audio.update(f,m);
  frame(.02,'impact');frame(.6,'return');frame(1.7,'idle');frame(1.96,'idle');frame(2.5,'idle');
  assert.deepEqual(calls,[['cameraImpact',.8],['blastWave',680,.8]]);
});

test('outpacing the pressure front or starting another flight discards the old arrival',()=>{
  for(const respawn of [false,true]){
    const {frame,f,calls,audio,watch}=follow();
    frame(0,'impact');frame(1,'return');watch.phase='idle';
    if(respawn)audio.update({time:0,pos:new Vector3()},{});
    else{f.pos.x=9900;frame(23,'idle')}
    f.pos.x=480;frame(24,'idle');
    assert.deepEqual(calls,[['cameraImpact',.65]]);
  }
});

test('seat ignition, separation and canopy follow the pilot clock across pause and frame stalls',()=>{
  const {frame,m,calls,audio}=follow();
  const r=m.rescue={status:'descending',time:0,deploy:0};
  const step=(time,deploy=0)=>{r.time=time;r.deploy=deploy;frame(time,'idle')};
  const names=()=>calls.map(([name])=>name).filter(name=>name!=='canopyAir');
  step(0);step(ignitionSeconds-.001);
  assert.deepEqual(names(),['seatRelease']);
  step(ignitionSeconds+.023);audio.reset();step(ignitionSeconds+.023);step(seatSeconds-.001);
  assert.deepEqual(names(),['seatRelease','seatIgnite']);
  step(seatSeconds);step(seatSeconds+.04,.01);step(deploySeconds,1);
  assert.deepEqual(names(),['seatRelease','seatIgnite','seatDetach','canopyOpen']);
});

test('a delayed chute uses physical dive speed and holds fabric sounds until inflation',()=>{
  const {frame,m,calls}=follow();
  const r=m.rescue={status:'descending',time:0,deploy:0,bank:0,brake:1,vel:{y:-325}};
  for(const sink of [38,55,85]){
    r.sink=sink;
    r.time+=3;frame(r.time,'idle');
    assert.deepEqual(calls.at(-1),['canopyAir',0,0,sink]);
  }
  assert.ok(!calls.some(([name])=>name==='canopyOpen'||name==='canopyBrake'));
  r.deploy=.54;r.time+=.75;frame(r.time,'idle');
  assert.equal(calls.filter(([name])=>name==='canopyOpen').length,1);
  assert.equal(calls.filter(([name])=>name==='canopyBrake').length,1);
});

test('seat and canopy fire once each, and only a safe landing starts the beacon',()=>{
  for(const result of ['lost','safe','cut']){
    const {frame,m,calls,audio}=follow();
    const r=m.rescue={status:'descending',time:0,elapsed:0,deploy:0,bank:0};
    for(let i=0;i<240;i++){
      r.time=i/60;r.deploy=Math.min(1,r.time*.52);r.bank=.7;r.brake=i>=140?1:0;
      frame(r.time,'idle');
      if(i===160)audio.reset();
    }
    const count=name=>calls.filter(c=>c[0]===name).length;
    assert.equal(count('seatRelease'),1);assert.equal(count('canopyOpen'),1);
    const air=count('canopyAir');assert.ok(air>=6&&air<=11);
    r.status=result;
    for(let i=0;i<180;i++){r.elapsed=i/60;frame(4+r.elapsed,'idle')}
    assert.equal(count('canopyAir'),air);
    assert.equal(count('pilotLanding'),result==='cut'?0:1);
    assert.equal(count('canopyCut'),Number(result==='cut'));
    assert.equal(count('canopyBrake'),1);
    assert.equal(count('rescueBeacon'),result==='safe'?3:0);
  }
});

for(const store of ['missile','bomb','bombNova'])test(store+' camera hears a real terrain strike before the returning pilot',()=>{
  const noop=()=>{},ground=()=>50,dt=1/60,nova=store==='bombNova';
  const f=new Flight({pos:[0,nova?5100:276,0],speed:184,pitch:store==='missile'?-9:0,throttle:.51},ground,noop);
  const m=sortie(0);
  attach(f,m,nova?{tip:'empty',outer:'empty',inner:store}:store==='bomb'?{tip:'empty',outer:store}:{tip:store});
  const camera=new PerspectiveCamera(57,1.6,.55,70000);
  const watch=createWeaponCamera(ground);
  const heard=[];
  const emit=(name,index,scale)=>{if(name==='cameraImpact'||name==='blastWave')heard.push({name,index,scale,phase:watch.phase,time:f.time})};
  const audio=createImpactAudio(watch,emit);
  const play=(...args)=>{if(!audio.capture(...args))emit(...args)};
  m.chooseWeapon=m.action=true;
  for(let frame=0;frame<(nova?3600:960);frame++){
    watch.before(f,m,{fireHeld:!heard.length},dt);
    f.time+=dt;
    tick(f,m,dt,play,noop,ground);
    watch.after(f,m,dt);
    audio.update(f,m);
    camera.position.copy(f.pos);
    camera.quaternion.copy(f.rot);
    watch.apply(camera);
  }
  assert.deepEqual(heard.map(h=>[h.name,h.phase]),[['cameraImpact','impact'],['blastWave','idle']]);
  const [near,far]=heard;
  if(nova)assert.deepEqual([near.index,far.scale],[3.5,3.5]);
  assert.ok(Math.abs(far.time-near.time-far.index/(nova?1500:340))<=dt+1e-6);
});
