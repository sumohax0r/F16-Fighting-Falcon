import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Euler} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,gearY,RAD,launchHoldSeconds} from '../dist/flight.js';
import {carrier,airport,catapults,onCarrier,onDeck,serviceAt,serviceField} from '../dist/airfields.js';
import {serviceFreeFlight,serviceSeconds} from '../dist/service.js';
import {attach,presets,jettison} from '../dist/payload.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

const deckY=carrier.y+gearY;
const heavy={tip:'missileHeavy',outer:'bombHeavy',inner:'tankXL'};
const deck=(x,y,z)=>[carrier.x+x,deckY+y,carrier.z+z];
const pilot=(pos,options={})=>new Flight({pos,speed:84,gear:1,throttle:.272,hdg:0,...options},ground,()=>{});
function approach(z,x=0,options={}){
  const f=pilot(deck(x,430*Math.tan(3*RAD),z+430),{pitch:-3,...options});
  attach(f,{id:0},{...heavy,outer:'bombXL'});
  return f;
}

test('the offshore base occupies deep water with a low flight corridor back to North Coast',()=>{
  const dx=airport.x-carrier.x,dz=airport.z-carrier.z;
  // Remain in the same chart view as the airfield, far beyond the inlet.
  assert.ok(Math.hypot(dx,dz)>30000&&Math.hypot(dx,dz)<42000);
  assert.ok(ground(carrier.x,carrier.z)<-150);
  assert.equal(serviceField(0,6000),null,'the former anchorage must not service aircraft');
  assert.equal(onDeck(0,6000),false);
  for(let i=0;i<1024;i++){
    const h=ground(carrier.x+dx*i/1024,carrier.z+dz*i/1024);
    assert.ok(h<100,'a ridge cuts through the sea approach');
  }
});

test('the full carrier and both approaches have clear water, with a tapered deck outside the lane',()=>{
  for(let z=-6000;z<=6000;z+=25)for(let x=-250;x<=250;x+=25){
    assert.ok(ground(carrier.x+x,carrier.z+z)<-30);
  }
  for(const [z,left,right] of carrier.rim){
    for(const edge of [-left,right]){
      assert.ok(onDeck(carrier.x+edge,carrier.z+z));
      assert.ok(!onDeck(carrier.x+edge*1.01,carrier.z+z));
    }
    assert.ok(onCarrier(carrier.x+carrier.halfWidth,carrier.z+z)&&!onCarrier(carrier.x+carrier.halfWidth+1,carrier.z+z));
  }
  assert.ok(Math.abs(pilot(deck(0,8,0)).agl-8)<1e-8);
  assert.ok(Math.abs(pilot(deck(0,8,carrier.halfLength+1)).agl-28)<1e-8);
});

test('service requires stopped, intact aircraft at wheel height on airport pavement or the landing lane',()=>{
  const parked={pos:deck(0,0,0),gear:1,speed:0};
  assert.equal(serviceAt(parked),'carrier');
  for(const patch of [{speed:1.01},{gear:.8},{pos:deck(0,1,0)},{pos:deck(0,-20,0)},
    {crashed:true},{alive:false},{grounded:false},{settling:true},{pos:deck(carrier.halfWidth+1,0,0)},{pos:deck(0,0,carrier.halfLength+1)}]){
    assert.equal(serviceAt({...parked,...patch}),null);
  }
  for(const [x,z] of [[2000,100],[2116,600],[2940,-618],[1760,810]]){
    const pos=[x,airport.y+gearY,z];
    assert.equal(serviceAt({...parked,pos}),'airport');
    assert.equal(serviceAt(pilot(pos,{grounded:true,speed:0})),'airport');
  }
  assert.equal(serviceField(2060,310),null);
  assert.equal(serviceAt({...parked,pos:[2000,deckY,0]}),null);
});

test('every wire stops a loaded jet, followed by refuel, automatic tow and a fresh launch at 30–240 Hz',()=>{
  for(const hz of [30,60,120,240])for(const wire of carrier.wires){
    const left=wire===carrier.wires[0],f=approach(wire,left?-9:7);
    const m={id:0,loadout:f.loadout},rail=catapults[left?0:1];
    const cues=[];
    f.play=(key,duration)=>{if(key==='wireCatch'||key==='shuttleLaunch')cues.push([key,duration])};
    let caught=0,lift;
    for(let i=0;i<10*hz&&!f.failure&&f.speed;i++){
      f.step(1/hz,{},false);
      if(f.arrest&&!caught){
        caught=f.pos.z-carrier.z+5.4;
        assert.equal(f.caughtWire,wire);
        assert.ok(f.hook&&f.hookExtension===1);
      }
    }
    assert.ok(!f.failure,f.failure);
    assert.ok(Math.abs(caught-wire)<3.1,`hook at ${caught} vs wire ${wire}`);
    assert.equal(f.surface,'carrier');assert.equal(f.landingRunway,0);
    assert.equal(f.speed,0);assert.equal(f.pos.y,deckY);
    assert.equal(serviceAt(f),'carrier');
    assert.ok(f.arrested&&!f.hook&&!f.catReady);
    f.fuel=63;
    const stop=f.pos.clone();
    for(let i=0;i<serviceSeconds*hz;i++){
      f.step(1/hz,i<hz?{burner:1}:{throttle:1},false);
      assert.ok(!f.tow&&!f.catapult&&!f.catReady&&f.pos.equals(stop));
      serviceFreeFlight(f,m,1/hz,()=>{},()=>{});
    }
    assert.ok(f.catReady&&f.fuel===f.fuelCapacity&&!f.catAligned);
    for(let i=0;i<6*hz&&!f.catAligned;i++){
      const prior=f.pos.clone();
      f.step(1/hz,{},false);
      serviceFreeFlight(f,m,1/hz,()=>{},()=>{});
      assert.ok(f.pos.distanceTo(prior)<90/hz,'tow must be continuous');
      assert.ok(!f.failure&&f.grounded&&!f.catapult&&onDeck(f.pos.x,f.pos.z),f.failure);
    }
    assert.ok(f.catAligned&&!f.tow&&!f.deckHold);
    assert.deepEqual(f.pos.toArray(),deck(rail.x,0,rail.z));
    assert.equal(f.hookExtension,0);
    assert.equal(f.speed,0);assert.equal(serviceAt(f),'carrier');
    const held=Math.ceil(hz*launchHoldSeconds);
    for(let i=0;i<6*hz;i++){
      f.step(1/hz,i<held?(left?{burner:1}:{throttle:1}):{},false);
      if(i<held-1)assert.ok(f.deckParked&&!f.catapult&&!f.speed&&!f.engine&&!f.lever);
      if(i===held-1)assert.ok(f.catapult>0&&!f.arrested&&!f.catAligned&&!f.catReady&&!f.deckParked);
      if(!f.grounded&&!lift)lift=f.pos.z-carrier.z;
    }
    assert.ok(!f.failure&&f.surface==='air'&&lift> -carrier.halfLength+10,f.failure);
    assert.ok(f.pos.y>deckY+20&&f.pos.z<carrier.z-carrier.halfLength);
    assert.deepEqual(cues.map(c=>c[0]),['wireCatch','shuttleLaunch']);
    assert.ok(cues.every(([,duration])=>duration>0&&duration<3));
    assert.equal(serviceAt(f),null);
  }
});

test('holding reheat or throttle through the stop cannot trigger an uncommanded launch',()=>{
  for(const held of [{burner:1},{throttle:1}]){
    const f=approach(carrier.touchdown),m={id:0,loadout:f.loadout};
    for(let i=0;i<20*120;i++){
      const lastTowSample=f.tow&&f.tow.elapsed+1/120>=f.tow.duration;
      f.step(1/120,f.grounded&&!lastTowSample?held:{},false);
      serviceFreeFlight(f,m,1/120,()=>{},()=>{});
    }
    assert.ok(f.catAligned&&f.deckHold);
    assert.equal(f.speed,0);assert.equal(f.catapult,0);assert.equal(serviceAt(f),'carrier');
    f.step(1/120,{},false);
    for(let i=0;i<120;i++)f.step(1/120,held,false);
    assert.ok(f.deckHold&&!f.speed&&!f.catapult&&!f.engine);
    for(let i=0;i<24;i++)f.step(1/120,{},false);
    for(let i=0;i<90;i++)f.step(1/120,held,false);
    assert.ok(f.catapult>0);
  }
});

test('a dry jet rolling to a stop on a rail must release throttle after service',()=>{
  const {x,z}=catapults[0],m={id:0};
  const f=pilot(deck(x,0,z+2.4),{grounded:true,speed:2,throttle:0});
  attach(f,m,heavy);
  Object.assign(f,{engine:0,dry:true,fuel:0});
  for(let i=0;i<120*10;i++){
    f.step(1/120,{throttle:1},false);
    serviceFreeFlight(f,m,1/120,()=>{},()=>{});
  }
  assert.ok(f.catAligned&&f.deckHold&&f.deckParked&&f.fuel>0&&!f.dry);
  assert.ok(!f.catapult&&!f.speed&&!f.engine);
});

test('wheel, brake, interrupted input and short holds leave both shuttles parked',()=>{
  for(const {x,z} of catapults){
    const f=pilot(deck(x,0,z),{grounded:true,speed:0,throttle:0});
    const step=(n,input={})=>{
      for(let i=0;i<n;i++)f.step(1/120,input,false);
      assert.ok(f.deckParked&&!f.catapult&&!f.engine&&!f.lever&&!f.speed);
    };
    f.lever=.06;
    step(120);
    step(1,{throttle:1,brake:1});
    step(240);
    step(89,{throttle:1});
    step(1);
    step(89,{burner:1});
    step(30,{deckBlocked:true});
    step(120,{burner:1});
    step(24);
    step(89,{throttle:1});
    f.step(1/120,{throttle:1},false);
    assert.ok(f.catapult>0&&f.lever===1);
  }
});

test('only a gear-down approach aimed into the aft lane can deploy the hook',()=>{
  for(const changes of [{gear:.9},{gearTarget:0},{speed:150},{heading:.6},{elevation:.05},{gearFailure:'left'}]){
    const f=Object.assign(approach(carrier.touchdown),changes);
    f.approachDeck(1/120,{});
    assert.equal(f.hook,false);
  }
  for(const f of [approach(carrier.touchdown,180),pilot(deck(0,1,carrier.wires.at(-1)-8),{pitch:-3})]){
    f.approachDeck(1/120,{});
    assert.equal(f.hook,false);
  }
  const f=approach(carrier.touchdown);
  f.approachDeck(1/120,{burner:1});
  assert.equal(f.hook,false);
});

test('a stern approach lowers the hook before touchdown and recovers moderate deviations on either side',()=>{
  for(const hz of [30,120,240])for(const side of [-1,1]){
    const f=approach(carrier.touchdown,side*28);
    f.rot.setFromEuler(new Euler((side>0?-4.3:-2)*RAD,-side*5*RAD,-side*18*RAD,'YXZ'));f.sync();
    for(let i=0;i<hz*9&&!f.arrest;i++){
      const prior=f.rot.clone(),p=f.pos.clone();
      f.step(1/hz,{},false);
      if(!f.grounded)assert.ok(f.rot.angleTo(prior)<.65/hz,'no snap to heading');
      assert.ok(f.pos.distanceTo(p)<90/hz,'no teleport to centerline');
      if(i===Math.floor(.3*hz))assert.ok(f.hook&&f.hookExtension>.4&&f.hookExtension<.6);
      if(i===hz)assert.ok(f.hook&&f.hookExtension===1&&!f.grounded);
    }
    assert.ok(f.arrest&&!f.failure&&!f.gearFailure&&f.landRate<6);
    assert.ok(Math.abs(f.pos.x-carrier.x)<8);
  }
});

test('stopping before the first wire retracts the hook',()=>{
  const f=pilot(deck(0,.5,249),{pitch:-2,speed:53,throttle:0});
  let deployed=false;
  for(let i=0;i<120*10;i++){
    f.step(1/120,f.grounded?{brake:1}:{},false);
    deployed||=f.hook;
  }
  assert.ok(deployed&&f.grounded&&!f.failure&&!f.speed&&!f.arrested);
  assert.ok(!f.hook&&!f.hookExtension);
});

test('a bow approach gets no course correction, hook, wire or automatic tow',()=>{
  const f=pilot(deck(12,430*Math.tan(3*RAD),-carrier.touchdown-430),{pitch:-3,hdg:180});
  for(let i=0;i<12*120;i++){
    f.step(1/120,f.grounded?{brake:1,throttle:-1}:{},false);
    assert.ok(!f.arrest&&!f.arrested&&!f.hook&&!f.hookExtension&&!f.tow);
    assert.equal(f.pos.x,carrier.x+12);
    if(!f.speed)break;
  }
  assert.ok(!f.failure&&f.grounded&&f.speed===0&&serviceAt(f)==='carrier');
  assert.ok(f.canTow,'manual turnaround is still available');
});

test('a go-around and gear retraction release the automatic stern approach',()=>{
  const f=approach(carrier.touchdown,17);
  for(let i=0;i<120;i++)f.step(1/120,{},false);
  assert.equal(f.hookExtension,1);
  f.toggleGear();
  for(let i=0;i<120;i++)f.step(1/120,{pitch:1,burner:1},false);
  assert.ok(!f.hook&&!f.hookExtension&&!f.arrest&&f.climb>0);
});

test('a late touchdown or lateral miss needs a go-around, with no invisible wire',()=>{
  for(const f of [approach(-40),pilot(deck(carrier.wireHalfWidth+4,1.8,195),{pitch:-3})]){
    for(let i=0;i<10*120&&!f.failure;i++){
      f.step(1/120,f.grounded?{pitch:1,burner:1}:{},false);
      assert.ok(!f.arrest&&!f.catapult);
    }
    assert.ok(!f.failure&&f.landSpeed>70&&!f.grounded&&f.pos.y>deckY,f.failure);
  }
});

test('the stern, bridge and wingtip hazards are solid, and wheel-up contact fails',()=>{
  const island=carrier.islandShift,lights=carrier.lightsShift;
  for(const [f,re] of [[pilot(deck(0,-9,carrier.halfLength+12)),/flight deck/],
    [pilot(deck(35+island.x,12,42+island.z)),/island/],
    [pilot(deck(24+island.x,0,32+island.z),{grounded:true}),/island/],
    [pilot(deck(-23+lights.x,0,133+lights.z),{grounded:true}),/lights/],
    [pilot(deck(0,1,110),{gear:0,pitch:-3}),/gear was up/],
    [pilot(deck(0,.1,110),{pitch:-10}),/collapsed/]]){
    for(let i=0;i<120&&!f.failure;i++)f.step(1/120,{},false);
    assert.match(f.failure||'',re);assert.ok(f.crashed&&!serviceAt(f));
  }
});

test('store mass changes roll, pitch and turn response while jettison unloads smoothly',()=>{
  const normal={inner:'tank',outer:'empty',tip:'missile'};
  function fly(kit,input){
    const f=pilot([0,3000,0],{speed:269,throttle:.42,gear:0});
    attach(f,{id:0},kit);
    for(let i=0;i<150;i++)f.step(1/120,{},false);
    for(let i=0;i<90;i++)f.step(1/120,input,false);
    return f;
  }
  for(const [input,key] of [[{roll:.45},'bank'],[{pitch:.6},'elevation'],[{yaw:.7},'heading']]){
    const [clean,trim,full,maximum]=[presets.Ultralight,normal,heavy,{...heavy,outer:'bombXL'}].map(k=>fly(k,input));
    const ratio=full[key]/trim[key];
    // A loaded strike jet should now feel distinctly heavier on
    // every axis, with the green preset gaining comparable agility.
    assert.ok(maximum[key]<full[key]&&ratio>.59&&ratio<.74,`${key} ${ratio}`);
    assert.ok(clean[key]>trim[key]*1.24&&clean[key]<trim[key]*1.48);
    assert.ok(jettison(full));
    const before=full.response;
    full.step(1/120,{},false);
    assert.ok(full.response>before&&full.response<before+.02);
    for(let i=0;i<120;i++)full.step(1/120,{},false);
    assert.ok(full.response>.99);
  }
});
