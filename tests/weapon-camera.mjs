import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {Flight,position} from '../dist/flight.js';
import {sortie,tick} from '../dist/missions.js';
import {launch,flyMissile} from '../dist/operations.js';
import {flyBomb,releaseCue,sail} from '../dist/drops.js';
import {attach} from '../dist/payload.js';
import {controls} from '../dist/inputs.js';

const sea=()=>-20,noop=()=>{},dt=1/60;
function setup(store='missile',aspect=16/9,ground=sea){
  const air=store.startsWith('missile');
  const f=new Flight({pos:[0,200,0],speed:180,pitch:air?-9:0,throttle:.54},ground,noop);
  const m=sortie(0);
  attach(f,m,air?{tip:store}:store==='bombNova'?{tip:'empty',outer:'empty',inner:store}:{tip:'empty',outer:store});
  const camera=new PerspectiveCamera(60,aspect,.55,70000),watch=createWeaponCamera(ground);
  function step(held=true,advance=()=>tick(f,m,dt,noop,noop,ground)){
    watch.before(f,m,{fireHeld:held},dt);
    f.time+=dt;
    advance();
    watch.after(f,m,dt);
    // The regular view keeps moving even while outside the aircraft.
    camera.position.copy(f.pos).addScaledVector(f.forward,f.speed*f.time);
    camera.quaternion.copy(f.rot);
    camera.fov=60;
    assert.equal(watch.apply(camera),watch.active);
    assert.ok([...camera.position.toArray(),...camera.quaternion.toArray(),camera.fov].every(Number.isFinite));
  }
  return {f,m,watch,camera,step};
}
function inView(camera,point){
  const p=point.clone().project(camera);
  assert.ok(Math.abs(p.x)<.85&&Math.abs(p.y)<.85&&Math.abs(p.z)<1,'clipped at '+p.toArray());
}

for(const store of ['missile','missileLite','bomb','bombGlide']){
  test('manual '+store+' is followed into impact before the orbit returns to the moving jet',()=>{
    const {m,watch,camera,step}=setup(store,store==='bombGlide'?.54:1.6);
    m.chooseWeapon=m.action=true;
    step();
    assert.ok(!watch.active);
    const round=m.manualShots[0];
    assert.equal(round.store,store);
    for(let i=0;i<600&&m.manualShots.length;i++){
      step();
      if(i>=10&&m.manualShots.length){
        assert.equal(watch.phase,'flight');
        assert.ok(watch.focusPoint.equals(round.pos));
        inView(camera,round.pos);
      }
    }
    assert.equal(watch.phase,'impact');
    assert.equal(watch.focusPoint,watch.impactPoint);
    const hit=m.impacts[0],start=camera.position.clone().sub(hit.pos);
    let age=0;
    while(watch.phase==='impact'&&age<360){
      inView(camera,hit.pos);
      step();age++;
    }
    assert.equal(age,300);
    const end=camera.position.clone().sub(hit.pos);
    assert.ok(end.length()>start.length()*1.75&&end.angleTo(start)>1);
    assert.equal(watch.phase,'return');
    for(let i=0;i<60;i++)step();
    assert.ok(!watch.active&&m.shots===1&&camera.fov===60);
  });
}

for(const [result,aspect] of [['manual',16/9],['hit',.46],['miss',1],['water',.56]]){
  test('NOVA '+result+' keeps the growing crown and ground contact in shot for five seconds',()=>{
    const ground=(_x,z)=>result==='water'?-20:Math.max(0,1100-Math.abs(z-2000)*2);
    const {camera,watch,step,m}=setup('bombNova',aspect,ground);
    const round={kind:'bomb',store:'bombNova',serial:1,pos:position(),velocity:position(0,-145,-170)};
    const hit=position(0,0,0);
    // Sample the top of the plume and the rim of the crown throughout
    // the pullback, including the narrower field of view in portrait.
    const crown=new Map([[6,[250,130,206]],[60,[1328,765,974]],[180,[2622,1681,1627]],[299,[3415,2296,1933]]]);
    for(let i=-60;i<0;i++)step(true,()=>{
      m.shots=1;
      round.pos.copy(round.velocity).multiplyScalar(i*dt);
      if(result==='manual')m.manualShots=[round];
      else m.bomb=round;
    });
    step(true,()=>{
      round.pos.copy(hit);
      m.bomb=null;m.manualShots=[];
      if(result==='hit'){
        round.result='hit';m.blast=hit;m.blastStore=round.store;
      }else if(result==='miss'||result==='water'){
        round.result='miss';m.burst=hit;m.burstStore=round.store;
      }
      if(result==='manual'||result==='water')
        m.impacts=[{serial:1,pos:hit,store:round.store,kind:result,scale:1.84}];
    });
    for(let i=0;i<=345;i++){
      if(i)step(true,noop);
      const p=camera.position;
      assert.ok(p.y>ground(p.x,p.z)+1,'terrain clipped the eye');
      if(i>=300){
        assert.equal(watch.phase,i<345?'return':'idle');
        continue;
      }
      assert.equal(watch.phase,'impact');
      inView(camera,hit);
      if(!crown.has(i))continue;
      const [top,y,radius]=crown.get(i);
      inView(camera,position(0,top,0));
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8;
        inView(camera,position(radius*Math.sin(a),y,radius*Math.cos(a)));
      }
      for(let j=1;j<=120;j++){
        const ray=hit.clone().lerp(p,j/120);
        assert.ok(ray.y>ground(ray.x,ray.z),'terrain hid the contact');
      }
    }
    assert.equal(watch.nova,false);
  });
}

test('a tap, an unrelated action, and a refused launch all preserve the aircraft camera',()=>{
  const {m,watch,step}=setup('bomb');
  m.chooseWeapon=m.action=true;
  step();step(false);
  for(let i=0;i<50;i++)step(true,noop);
  assert.ok(m.manualShots.length===1&&!watch.active);
  step(false,noop);
  m.action=true;
  for(let i=0;i<45;i++)step(true,()=>{m.armed=true;m.action=false});
  assert.ok(!watch.active);
});

test('pausing clears the hold and resuming cannot reacquire a pre-pause release',()=>{
  const {m,watch,step}=setup('bomb');
  m.chooseWeapon=m.action=true;
  for(let i=0;i<20;i++)step();
  assert.equal(watch.phase,'flight');
  watch.reset();
  for(let i=0;i<30;i++)step();
  assert.ok(!watch.active&&m.manualShots.length===1);
});

test('release begins an early, continuous blend to the original attitude and lens',()=>{
  const {f,m,watch,step,camera}=setup('bomb');
  m.chooseWeapon=m.action=true;
  for(let i=0;i<90;i++)step();
  assert.equal(watch.phase,'flight');
  f.rot.setFromAxisAngle(new Vector3(0,1,0),1.2);
  const eye=camera.position.clone(),rotation=camera.quaternion.clone();
  step(false);
  assert.ok(eye.distanceTo(camera.position)<.4);
  const initial=rotation.angleTo(f.rot);
  for(let i=0;i<22;i++)step(false);
  assert.ok(camera.quaternion.angleTo(f.rot)<initial*.65&&camera.quaternion.angleTo(f.rot)>initial*.25);
  for(let i=0;i<25;i++)step(false);
  assert.equal(watch.active,false);
  assert.ok(camera.quaternion.angleTo(f.rot)<1e-6&&camera.fov===60);
  assert.ok(m.manualShots.length===1);
});

test('guided missile tracks a real launch and uses the target blast point',()=>{
  const {f,m,camera,watch,step}=setup();
  f.aoa=0;
  m.target=f.pos.clone().addScaledVector(f.forward,820);
  step(true,()=>launch(f,m,true,noop));
  for(let i=0;i<120&&m.rockets.length;i++){
    step(true,()=>{
      if(flyMissile(f,m,dt,sea)==='hit'){
        m.blast=m.target.clone();m.rockets.length=0;
      }
    });
    if(watch.phase==='flight')inView(camera,m.rockets[0].pos);
  }
  assert.equal(watch.phase,'impact');
  inView(camera,m.blast);
  f.crashed=true;
  step(true,noop);
  assert.ok(!watch.active);
});

test('a self-destruct follows its own flash and returns without a sustained damage orbit',()=>{
  const {f,m,camera,watch,step}=setup();
  m.target=f.pos.clone().addScaledVector(f.forward,1220);
  step(true,()=>launch(f,m,true,noop));
  for(let i=0;i<30;i++)step(true,()=>flyMissile(f,m,dt,sea));
  assert.equal(watch.phase,'flight');
  m.target.x+=900;
  for(let i=0;i<400&&m.rockets.length;i++)step(true,()=>{
    if(flyMissile(f,m,dt,sea)==='miss')m.rockets.length=0;
  });
  assert.ok(m.burst&&!m.blast);
  assert.equal(watch.phase,'impact');
  inView(camera,m.burst);
  for(let i=0;i<120;i++)step(true,noop);
  assert.ok(!watch.active);
});

test('a preceding round landing first cannot steal the camera from the held release',()=>{
  const {m,watch,camera,step}=setup('bomb');
  m.chooseWeapon=m.action=true;
  step(false);
  for(let i=0;i<45;i++)step(false);
  m.action=true;step(true);
  const second=m.manualShots[1];
  for(let i=0;i<420&&!m.impacts?.length;i++)step(true);
  assert.equal(m.impacts.length,1);
  assert.equal(watch.phase,'flight');
  inView(camera,second.pos);
  for(let i=0;i<90&&m.manualShots.length;i++)step(true);
  assert.equal(watch.phase,'impact');
  inView(camera,m.impacts[1].pos);
});

test('two consecutive trigger taps retain the flight view while both guided rounds fly',()=>{
  const {f,m,watch,step}=setup();
  for(const x of [-90,90]){
    m.target=position(x,200,-1550);
    step(true,()=>launch(f,m,true,noop));
    for(let i=0;i<5;i++)step(true,noop);
    for(let i=0;i<54;i++)step(false,noop);
    assert.equal(watch.phase,'idle');
  }
  assert.equal(m.rockets.length,2);
});

for(const result of ['hit','miss'])test('held second missile follows its own approach and '+result+' as contacts rotate',()=>{
  const {f,m,watch,camera,step}=setup();
  m.target=position(-500,200,-2200);
  step(false,()=>launch(f,m,true,noop));
  const first=m.rockets[0];
  first.track={pos:m.target};
  m.target=position(480,200,-1600);
  step(true,()=>launch(f,m,true,noop));
  const second=m.rockets[1];
  second.track={pos:m.target};second.dir.set(0,0,-1);second.speed=600;
  m.target=first.track.pos;
  for(let i=0;i<25;i++){
    step(true,()=>{
      m.rockets.reverse();
      second.pos.copy(second.track.pos);second.pos.z+=150-5*i;
    });
    if(watch.active)inView(camera,second.pos);
  }
  assert.equal(watch.phase,'flight');
  assert.ok(camera.position.distanceTo(second.pos)>23,'approach tracks the launched target, not the next lock');
  const actual=second.track.pos.clone();
  if(result==='miss')actual.x+=25;
  step(true,()=>{
    second.result=result;second.impactPos=actual;
    first.result=result;
    m.blast=m.burst=first.track.pos.clone();
    m.rockets.length=0;
  });
  assert.equal(watch.phase,'impact');
  assert.deepEqual(watch.impactPoint,actual);
  inView(camera,actual);
});

test('an immediate guided impact uses the serial of the pressed round',()=>{
  const {f,m,watch,step}=setup();
  m.target=position(0,210,-100);
  step(true,()=>{
    launch(f,m,true,noop);
    const round=m.rockets.pop();
    m.impacts=[{serial:round.serial,pos:m.target.clone(),kind:'air',scale:1}];
    m.blast=position(440,230,-500);
  });
  for(let i=0;i<10;i++)step(true,noop);
  assert.equal(watch.phase,'impact');
  assert.deepEqual(watch.impactPoint,m.target);
});

test('a point-blank launch can detonate before hold recognition',()=>{
  const {f,m,watch,camera,step}=setup();
  f.pos.y=2.1;
  m.chooseWeapon=m.action=true;
  step();
  for(let i=0;i<7;i++)step();
  assert.equal(m.impacts.length,1);
  assert.ok(!watch.active);
  for(let i=0;i<4;i++)step();
  assert.equal(watch.phase,'impact');
  inView(camera,m.impacts[0].pos);
});

test('guided glide bomb continues following the moving ship through impact',()=>{
  const {f,m,camera,watch,step}=setup('bombGlide');
  f.pos.set(0,346,250);f.speed=176;f.aoa=0;
  const ship={pos:position(0,0,-1660),hdg:.53,disabled:false};
  Object.assign(m,{id:7,index:0,ships:[ship],target:ship.pos.clone().setY(18)});
  releaseCue(f,m,noop);
  step(true,()=>launch(f,m,false,noop));
  for(let i=0;i<1200&&m.bomb;i++){
    step(true,()=>{
      sail(ship,dt,f.time);m.target.copy(ship.pos).setY(18);
      if(flyBomb(f,m,dt,sea)==='hit'){m.blast=m.bomb.pos.clone();m.bomb=null}
    });
    if(watch.phase==='flight')inView(camera,m.bomb.pos);
  }
  assert.equal(watch.phase,'impact');
  inView(camera,m.blast);
});

test('network tracking filters old shots, other pilots and stale kill events',()=>{
  const {m,camera,watch,step}=setup();
  const own={id:42,from:'pilot',to:'target',rot:[0,0,0,1],pos:[0,300,-950]};
  const frame=m.networkFrame={time:12,shots:[{...own,id:39}],events:[]};
  m.playerId='pilot';
  step(true,noop);
  frame.shots.push({...own,id:40,from:'other'});
  for(let i=0;i<16;i++)step(true,noop);
  assert.ok(!watch.active);
  frame.shots.push(own);
  step(true,noop);
  assert.equal(watch.phase,'flight');
  inView(camera,new Vector3().fromArray(own.pos));
  frame.shots=[];
  const kill={id:43,type:'kill',time:12.6,from:own.from,to:own.to,pos:[0,300,-980]};
  frame.events=[{...kill,id:35,time:11},{...kill,from:'other'},{...kill,to:'unrelated'}];
  step(true,noop);
  assert.equal(watch.phase,'flight');
  frame.events.push(kill);step(true,noop);
  assert.equal(watch.phase,'impact');
  inView(camera,new Vector3().fromArray(kill.pos));
  watch.reset();
  assert.ok(!watch.active);
});

test('network launch locks onto the pressed designation and waits for its own round ID',()=>{
  const {m,camera,watch,step}=setup();
  m.playerId='pilot';m.targetId='second';
  const frame=m.networkFrame={time:2,shots:[],events:[],actors:[]};
  const held={from:'pilot',to:'second',pos:[260,300,-1800],rot:[0,0,0,1],id:44};
  const previous={...held,id:38,to:'first',pos:[-260,300,-1500]};
  step(true,()=>{
    m.targetId='first';m.target=position(-260,300,-1900);
    frame.actors.push({id:'second',pos:[260,300,-1835]});
    frame.shots.push(previous,held);
  });
  for(let i=0;i<22;i++)step(true,()=>frame.shots.reverse());
  assert.equal(watch.phase,'flight');
  inView(camera,position(...held.pos));
  frame.shots=[];
  const event={from:'pilot',to:'second',time:2.3,type:'miss',id:46,roundId:39,pos:[90,300,-2000]};
  frame.events=[event];step(true,noop);
  assert.equal(watch.phase,'flight');
  const final={...event,type:'kill',id:47,roundId:44,pos:[260,300,-1835]};
  frame.events.push(final);step(true,noop);
  assert.equal(watch.phase,'impact');
  assert.deepEqual(watch.impactPoint.toArray(),final.pos);
});

test('a network launch and hit between samples still show the held impact',()=>{
  const {m,watch,step}=setup();
  m.playerId='pilot';m.targetId='second';
  const old={id:12,type:'fire',time:3,from:'pilot',to:'second',roundId:11};
  const frame=m.networkFrame={time:3,shots:[],events:[old]};
  step(true,noop);
  for(let i=0;i<12;i++)step(true,noop);
  assert.equal(watch.phase,'arming');
  const end={...old,id:18,type:'kill',roundId:16,time:3.2,pos:[125,200,-1900]};
  frame.events.push({...old,id:17,time:3.1,roundId:16});
  step(true,noop);
  assert.equal(watch.phase,'arming','a launch notice alone has no camera pose');
  frame.events.push(end);
  step(true,noop);
  assert.equal(watch.phase,'impact');
  assert.deepEqual(watch.impactPoint.toArray(),end.pos);
});

test('online misses follow the splash of the held round, keyed by its launch ID',()=>{
  const {m,watch,step}=setup();
  m.playerId='pilot';m.targetId='second';
  const frame=m.networkFrame={time:3,shots:[],events:[]};
  const held={from:'pilot',to:'second',pos:[125,15,-1700],rot:[0,0,0,1],id:32};
  step(true,()=>frame.shots.push(held));
  for(let i=0;i<12;i++)step(true,noop);
  frame.shots=[];
  frame.events.push({from:'pilot',to:'second',time:3.2,type:'miss',id:35,roundId:32,pos:[125,-4,-1750]});
  m.impacts=[{kind:'water',serial:32,pos:position(125,0,-1750),scale:.58}];
  step(true,noop);
  assert.equal(watch.phase,'impact');
  assert.equal(watch.impactScale,.58);
  assert.deepEqual(watch.impactPoint,m.impacts[0].pos);
});

// Fly toward a wall from the south. The valley is bounded on the east,
// so an unchecked clockwise orbit would pass behind two mountains.
for(const hz of [30,60,240])test('mountain strike at '+hz+' Hz backs away before orbiting on the open side',()=>{
  const ground=(x,z)=>Math.max(12,140-6*z,12+Math.max(0,x-65)*8);
  const cam=new PerspectiveCamera(53,16/9,.55,70000);
  const watch=createWeaponCamera(ground),step=1/hz;
  const hit=position(0,140,0),f={forward:position(0,0,-1)};
  const round={dir:f.forward,pos:position(0,140,540),speed:540,serial:1,side:1};
  const m={shots:0,manualShots:[]},previous=position(),ray=position();
  let first,initial,impactFrames=0,returned=false;
  for(let frame=0;frame<hz*7;frame++){
    previous.copy(cam.position);
    watch.before(f,m,{fireHeld:true},step);
    m.shots=1;
    round.pos.z=Math.max(0,540*(1-frame/hz));
    if(frame<hz)m.manualShots[0]=round;
    else if(frame===hz){
      m.impacts=[{pos:hit.clone(),scale:.49}];m.manualShots.length=0;
    }
    watch.after(f,m,step);
    cam.position.set(-400,290,700+frame*50*step);cam.quaternion.identity();cam.fov=53;
    watch.apply(cam);
    if(watch.phase==='idle'&&frame>hz){returned=true;break}
    if(!watch.active)continue;
    const p=cam.position;
    assert.ok(p.y>ground(p.x,p.z)+1,'camera collided with terrain');
    if(watch.phase==='flight'){
      inView(cam,round.pos);
      if(frame===hz-1)assert.ok(p.distanceTo(round.pos)>29,'no anticipatory pullback');
      continue;
    }
    if(watch.phase!=='impact')continue;
    assert.deepEqual(watch.impactPoint,hit);
    assert.equal(watch.impactScale,.49);
    assert.ok(Math.abs(watch.impactAge-impactFrames*step)<.0001);
    if(!impactFrames++){
      first=p.distanceTo(hit);initial=p.clone().sub(hit);
      assert.ok(p.distanceTo(previous)<1,'cut at the moment of detonation');
    }
    inView(cam,hit);
    for(let j=1;j<=40;j++){
      ray.lerpVectors(hit,p,j/40);
      assert.ok(ray.y>ground(ray.x,ray.z),'crater hidden by terrain');
    }
    if(frame===hz*2){
      assert.ok(p.distanceTo(hit)>first+100);
      assert.ok(p.y>180);
    }
    if(frame===hz*5){
      assert.ok(p.x<0&&p.z>0,'orbit should go west into the open valley');
      assert.ok(ray.subVectors(p,hit).angleTo(initial)>.7);
    }
  }
  assert.equal(impactFrames,5*hz);
  assert.ok(returned&&watch.impactPoint===null&&watch.impactScale===0);
});

for(const kind of ['bomb','missile'])for(const city of [false,true])test('a multiplayer '+(city?'city ':'base ')+kind+' follows only its own round and impact',()=>{
  const {m,camera,watch,step}=setup();
  m.playerId='pilot';
  const old={id:101,from:'pilot',kind,pos:[500,190,-100],rot:[0,0,0,1]};
  const own={...old,id:105,pos:[0,90,-500]};
  const frame=m.networkFrame={time:4,shots:[],battle:{rounds:[old]},events:[]};
  step(true,noop);
  frame.battle.rounds.push({...old,id:104,from:'wing'},own);
  for(let i=0;i<12;i++)step(true,noop);
  assert.equal(watch.phase,'flight');
  inView(camera,position(...own.pos));
  frame.battle.rounds.pop();
  frame.events.push({from:'pilot',type:'baseHit',roundId:101,pos:old.pos},
    {from:'pilot',type:kind==='bomb'?'baseBomb':'baseMissile',roundId:105,pos:own.pos});
  step(true,noop);
  assert.equal(watch.phase,'flight');
  const at=[0,7,-511];
  frame.events.push({from:'pilot',type:city?'baseCity':kind==='bomb'?'baseHit':'baseMiss',roundId:105,pos:at});
  step(true,noop);
  assert.equal(watch.phase,'impact');
  assert.deepEqual(watch.impactPoint.toArray(),at);
  assert.equal(watch.impactScale,kind==='bomb'?1:.5);
  inView(camera,position(...at));
});

test('the return path starts rising before it reaches a mountain ridge',()=>{
  const terrain=(_x,z)=>z>600&&z<920?520:0;
  const cam=new PerspectiveCamera(56,16/9,.55,70000),watch=createWeaponCamera(terrain);
  const f={forward:position(0,0,-1)},m={shots:0};
  const b={serial:1,velocity:position(0,-100,-180),pos:position(0,120,0),kind:'bomb'};
  let prior,most=0,peak=0;
  for(let i=0;i<74;i++){
    watch.before(f,m,{fireHeld:i<20},dt);
    m.shots=1;m.manualShots=[b];
    watch.after(f,m,dt);
    cam.position.set(0,200,1500);cam.quaternion.identity();cam.fov=56;
    watch.apply(cam);
    if(watch.phase==='return'){
      peak=Math.max(peak,cam.position.y);
      assert.ok(cam.position.y>terrain(cam.position.x,cam.position.z));
      if(prior)most=Math.max(most,Math.abs(cam.position.y-prior.y));
    }
    prior=cam.position.clone();
  }
  assert.ok(peak>525&&most<50,'large jump at ridge instead of a continuous rise');
  assert.equal(watch.phase,'idle');
});

test('keyboard, touch and gamepad expose the hold independently of the one-shot launch',t=>{
  for(const key of ['window','document','navigator']){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]});
  }
  const elements={};
  const element=id=>elements[id]??=Object.assign(new EventTarget(),{
    firstElementChild:{style:{}},classList:{add:noop,remove:noop},setPointerCapture:noop
  });
  globalThis.window=new EventTarget();
  globalThis.document={getElementById:element,querySelector:element,querySelectorAll:()=>[]};
  const pad={connected:true,mapping:'standard',axes:[],buttons:[]};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[pad]}});
  let launched=0;
  const input=controls({action:()=>launched++},{});
  input.set(true);
  const event=(type,props)=>window.dispatchEvent(Object.assign(new Event(type),props));
  event('keydown',{code:'Space'});
  event('keydown',{code:'Space',repeat:true});
  assert.ok(input.poll().fireHeld&&input.poll().fireHeld&&launched===1);
  event('keyup',{code:'Space'});
  assert.ok(!input.poll().fireHeld);
  element('trigger').onpointerdown({button:0,pointerId:4,preventDefault:noop});
  assert.ok(input.poll().fireHeld);
  event('pointerup',{pointerId:4});
  element('trigger').onclick({detail:1});
  assert.ok(!input.poll().fireHeld&&launched===2);
  pad.buttons[8]={pressed:true};
  assert.ok(input.poll().fireHeld&&input.poll().fireHeld&&launched===3);
  pad.connected=false;assert.ok(!input.poll().fireHeld);
  event('keydown',{code:'Space'});event('blur',{});
  assert.ok(!input.poll().fireHeld);
});
