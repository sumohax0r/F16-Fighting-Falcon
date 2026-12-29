// Payload state and the production flight equations, without any renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {presets,presetName,attach,capacity,catalog,configure,consume,coreFuel,criticalFuel,externalFuel,fuelFlow,jettison,manifest,rails,remaining,survey,weight,weaponLabel,damageScale,weaponRail} from '../dist/payload.js';

const clean={inner:'empty',tip:'empty',outer:'empty'};
const trim={inner:'tank',tip:'missile',outer:'empty'};
const heavy={inner:'tankXL',tip:'missile',outer:'bomb'};
const close=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<epsilon,`${a} vs ${b}`);

test('presets match the displayed stores, mass and fuel and can be customized',()=>{
  for(const [name,missiles,bombs,fuel,mass] of [['Ultralight',0,0,3200,0],['Dogfight',4,0,3200,344],
     ['Bombing run',2,2,4260,1872],['Long range',2,0,4960,2202]]){
    const kit=configure(presets[name]);
    assert.equal(presetName(kit),name);
    assert.deepEqual([kit.missiles,kit.bombs,capacity(kit),weight(kit,fuel)],[missiles,bombs,fuel,mass]);
    kit.inner='tankXL';kit.tip='empty';assert.equal(presetName(kit),'Custom');
  }
});
function start(plan){
  const sounds=[],m={id:0};
  const f=new Flight({pos:[-2000,3200,0],speed:211,throttle:1},()=>0,s=>sounds.push(s));
  attach(f,m,plan);
  assert.equal(f.loadout,m.loadout);
  const fly=(seconds,input={},hz=120)=>{
    for(let i=0;i<Math.round(hz*seconds);i++)f.step(1/hz,input,false);
    assert.ok(!f.failure,f.failure);
  };
  return {f,m,sounds,fly};
}

test('each pair contributes its own mass and fuel, campaign rounds remain available',()=>{
  for(const [plan,fuel,mass] of [[clean,0,0],[trim,1060,1412],[heavy,1760,2662],
    [{outer:'missile',tip:'missile',inner:'empty'},0,344]]){
    const {f}=start(plan);
    assert.equal(f.fuel,coreFuel+fuel);
    assert.equal(weight(f.loadout,f.fuel),mass);
    assert.equal(capacity(f.loadout,1),coreFuel+fuel/2);
    assert.equal(capacity(f.loadout,2),coreFuel);
  }
  assert.equal(configure(clean,5).missiles,4);
  assert.equal(configure({...clean,outer:'missile'},5).tip,'missile');
  assert.equal(configure(clean,7).bombs,2);
});

test('saved choices are sanitized and campaign requirements never replace compatible stores',()=>{
  assert.deepEqual(configure({tip:'tank',outer:'recon',inner:'rocketPod'}),configure(presets['Bombing run']));
  for(const tip of rails.tip)for(const outer of rails.outer)for(const inner of rails.inner){
    const plan=Object.freeze({tip,outer,inner,missiles:54,bombs:-1,droppedAt:3,extra:250});
    const kit=configure(plan),chase=configure(plan,5),strike=configure(plan,7);
    const missionInner=inner==='bombNova'?'tank':inner;
    assert.equal(chase.missiles,(outer==='rocketPod'?14:4)+(catalog[inner].type==='missile'?2:0));
    assert.equal(chase.bombs,catalog[missionInner].type==='bomb'?2:0);
    assert.equal(chase.tip,tip==='empty'?'missile':tip);
    assert.equal(chase.outer,catalog[outer].type==='missile'?outer:'missile');
    assert.equal(strike.outer,catalog[outer].type==='bomb'?outer:'bomb');
    assert.equal(strike.tip,tip);
    assert.equal(strike.bombs,catalog[missionInner].type==='bomb'?4:2);
    assert.equal(chase.inner,missionInner);assert.equal(strike.inner,missionInner);
    assert.equal(capacity(kit),coreFuel+2*catalog[inner].fuel);
    assert.equal(kit.droppedAt,-1);
    assert.deepEqual(configure(JSON.parse(JSON.stringify(kit))),kit);
    for(const rail of Object.keys(rails))assert.equal(remaining(kit,rail),kit[rail]==='empty'?0:kit[rail]==='rocketPod'?12:2);
  }
});

test('pods keep their empty housings and drag while individual rockets leave the aircraft',()=>{
  const {f}=start({tip:'missileHeavy',outer:'rocketPod',inner:'empty'}),kit=f.loadout;
  assert.equal(manifest(kit),'2 V-6   /   12 P-6   /   3,200 kg fuel');
  assert.equal(weaponLabel(kit,true),'V-6 × 2+12');
  assert.equal(weight(kit,f.fuel),558);
  for(let n=14;n>=0;n--){
    kit.missiles=n;
    assert.equal(weaponRail(kit,true),n>12?'tip':'outer');
    if(n<=12){
      consume(f,0);
      assert.equal(weight(kit,f.fuel),74+19*n);
      assert.equal(weaponLabel(kit,true),'P-6 × '+n);
      close(f.storeDrag,.5-1.16);
    }
  }
});

test('successively heavier bombs increase mass, drag and blast size',()=>{
  let mass=0,drag=-Infinity,power=0;
  for(const outer of ['bombLite','bomb','bombHeavy','bombXL']){
    const {f}=start({...clean,outer});consume(f,0);
    const next=weight(f.loadout,f.fuel);
    assert.ok(next>mass&&f.storeDrag>drag&&damageScale(outer)>power);
    mass=next;drag=f.storeDrag;power=damageScale(outer);
    f.loadout.bombs=1;
    assert.equal(weight(f.loadout,f.fuel),mass/2);
  }
});

test('mixed pairs deplete by rail with matching labels, mass and drag',()=>{
  const {f}=start({tip:'missileLite',outer:'missile',inner:'tankLite'}),kit=f.loadout;
  assert.equal(manifest(kit),'2 K-2   /   2 AIM-9   /   3,820 kg fuel');
  assert.equal(weaponLabel(configure(presets.Dogfight),true),'AIM-9 × 4');
  for(const [count,label,tips,wing] of [[4,'K-2 × 2+2',2,2],[3,'K-2 × 1+2',1,2],
    [2,'AIM-9 × 2',0,2],[1,'AIM-9 × 1',0,1],[0,'AIM-9 × 0',0,0]]){
    kit.missiles=count;consume(f,0);
    assert.equal(weaponLabel(kit,true),label);
    assert.equal(weight(kit,f.fuel),tips*57+wing*86+736);
    close(f.storeDrag,tips*.062+wing*.095+.56-1.16);
  }
  assert.equal(capacity(kit,1),3510);
  assert.ok(jettison(f));
  assert.equal(weight(kit,f.fuel),0);
  assert.equal(f.fuel,coreFuel);
});

test('the survey pods trade tank capacity for optics and respond to damage',()=>{
  const {f}=start({...clean,inner:'recon'}),kit=f.loadout;
  assert.equal(capacity(kit),coreFuel);
  assert.ok(!jettison(f));
  assert.equal(manifest(kit),'2 R-3   /   3,200 kg fuel');
  for(f.losses=0;f.losses<=2;f.losses++){
    consume(f,0);
    assert.equal(survey(f),f.losses<2);
    assert.equal(weight(kit,f.fuel,f.losses),(2-f.losses)*112);
    close(f.storeDrag,(2-f.losses)*.21-1.16);
  }
});

test('actual fuel flow is independent of frame cadence, reheat uses more and a stopped core uses none',()=>{
  for(const hz of [30,60,120,240]){
    const fuel=(engine,throttle,burner)=>{
      const {f}=start(trim),initial=f.fuel;
      Object.assign(f,{engine,throttle,burner});
      for(let i=0;i<hz*10;i++)consume(f,1/hz);
      return initial-f.fuel;
    };
    const idle=fuel(1,0,0),dry=fuel(1,1,0),wet=fuel(1,1,1);
    close(idle,10);close(dry,140);close(wet,320);
    assert.ok(wet>dry&&dry>idle);
    close(fuel(.5,1,1),wet*.5);
    close(fuel(0,1,1),0);
  }
});

test('Free Flight and online share a finite combat budget while scripted missions keep their endurance',()=>{
  for(const online of [false,true]){
    const {f}=start(clean);
    attach(f,{id:0,online},presets.Dogfight);
    f.burner=1;
    consume(f,99);
    close(f.fuel,32);assert.ok(!f.dry);
    consume(f,1);
    assert.ok(f.dry);assert.equal(f.fuel,0);
    attach(f,{id:0,online},presets.Dogfight);
    f.burner=0;f.throttle=.6;
    consume(f,9*60);
    close(f.fuel,132.8);assert.ok(!f.dry);
    consume(f,30);assert.ok(f.dry);
  }
  close(fuelFlow(1,1,9),34.8);
  close(fuelFlow(1,1,19),34.8);
  close(fuelFlow(0,0,9),1);
  const {f}=start(clean);
  attach(f,{id:5},clean);
  f.burner=1;consume(f,200);
  close(f.fuel,coreFuel-200*8.6);
  f.missionFuel=false;consume(f,1);
  close(f.fuel,coreFuel-200*8.6-32);
});

test('half-spent tanks lose their remaining contents even below internal capacity',()=>{
  for(const inner of ['tankLite','tank','tankXL']){
    const {f}=start({...clean,inner});
    const single=catalog[inner].fuel;
    close(externalFuel(f),2*single);
    const available=f.fuel-criticalFuel;
    f.burner=1;consume(f,available/(2*fuelFlow(1,1)));
    assert.ok(f.fuel<coreFuel);
    close(externalFuel(f),single);
    const before=f.fuel;
    f.losses=1;consume(f,0);
    close(f.fuel,before-single/2);close(externalFuel(f),single/2);
    assert.equal(weight(f.loadout,f.fuel,1),catalog[inner].mass+single/2);
    consume(f,0);close(f.fuel,before-single/2);
    assert.ok(jettison(f));
    close(f.fuel,before-single);close(externalFuel(f),0);
    consume(f,0);close(f.fuel,criticalFuel+(coreFuel-criticalFuel)/2);
  }
});

test('in-flight tank separation charges fuel on the same physics step and preserves the core reserve',()=>{
  const {f}=start(heavy);
  f.panels=6;f.ias=1190;f.damage=.09;
  f.envelope(1/120);
  assert.equal(f.losses,1);close(f.fuel,coreFuel+880);close(externalFuel(f),880);
  f.fuel=criticalFuel;
  assert.ok(jettison(f));close(f.fuel,criticalFuel);
});

test('external drag and inertia slow acceleration and reduce loaded roll and pitch authority',()=>{
  const sorties=[clean,trim,heavy].map(start);
  for(const {f,fly} of sorties){
    consume(f,0);fly(4,{burner:1});fly(.75,{roll:.45,pitch:.43});
  }
  const [light,normal,full]=sorties.map(o=>o.f);
  close(normal.storeDrag,0);
  for(const field of ['storeDrag','inertia'])assert.ok(light[field]<normal[field]&&normal[field]<full[field],field);
  for(const field of ['speed','bank','g','elevation'])assert.ok(light[field]>normal[field]&&normal[field]>full[field],field);
  const {f}=start(heavy);
  consume(f,0);
  const armedDrag=f.storeDrag,armedMass=f.inertia;
  f.loadout.bombs--;consume(f,0);
  assert.ok(armedDrag>f.storeDrag&&armedMass>f.inertia);
});

test('damage and jettison cost only the remaining tank fuel and record the release',()=>{
  const {f,m,fly}=start(heavy);
  fly(1,{pitch:.23,roll:-.32});
  const total=f.fuel,tanks=externalFuel(f);
  f.losses=1;consume(f,0);
  close(f.fuel,total-tanks/2);
  const drag=f.storeDrag,mass=f.inertia;
  assert.ok(jettison(f));assert.equal(m.loadout.droppedAt,f.time);
  const pose=m.loadout.dropPose;
  assert.ok(pose.pos.equals(f.pos)&&pose.rot.equals(f.rot));
  assert.deepEqual([pose.speed,pose.aoa,pose.yaw,pose.losses],[f.speed,f.aoa,f.yaw,1]);
  close(f.fuel,total-tanks);
  assert.equal(capacity(f.loadout,1),coreFuel);
  assert.equal(jettison(f),false);
  fly(.5,{pitch:.33});
  assert.ok(f.inertia<mass&&f.storeDrag<drag);
  assert.ok(!pose.pos.equals(f.pos)&&!pose.rot.equals(f.rot));
  const depleted=start(trim).f;
  depleted.fuel=350;
  assert.ok(jettison(depleted));assert.equal(depleted.fuel,350);
  for(const state of [{grounded:true},{crashed:true},{losses:2}]){
    const blocked=Object.assign(start(trim).f,state);
    assert.equal(jettison(blocked),false);assert.equal(blocked.loadout.droppedAt,-1);
  }
  assert.equal(jettison(start(clean).f),false);
});

test('fuel exhaustion coasts the engine down once and cannot self-relight in dense air',()=>{
  for(const hz of [60,120,240]){
    const {f,fly,sounds}=start(trim);
    f.fuel=.03;f.burner=1;
    fly(.1,{burner:1},hz);
    assert.equal(f.fuel,0);assert.ok(f.dry);
    assert.ok(f.engine>.7&&f.engine<1);
    fly(8,{burner:1,throttle:1},hz);
    assert.equal(f.fuel,0);
    assert.ok(f.engine<.001&&f.burner<.001&&f.throttle<.001);
    assert.ok(f.speed<200&&f.speed>0);
    assert.equal(f.queue.filter(msg=>/out of fuel/i.test(msg)).length,1);
    assert.ok(!sounds.includes('relight'));
  }
});

test('a dry engine cannot promise a high-altitude relight and empty racks never report tank loss',()=>{
  for(const dropped of [true,false]){
    const {f,sounds}=start(dropped?trim:clean);
    if(dropped)jettison(f);
    f.dry=true;f.fuel=0;f.pressure=6;
    for(let i=0;i<180;i++)f.envelope(1/120);
    assert.ok(!f.flameout&&!sounds.includes('flameout'));
    assert.equal(f.queue.length,0);
    f.panels=6;f.ias=1190;
    for(let i=0;i<100&&f.losses<2;i++)f.envelope(1/120);
    assert.equal(f.losses,2);
    assert.ok(f.queue.every(msg=>/rack/i.test(msg)));
  }
});

test('load scale follows configured fuel, weapon weight and handling thresholds',async()=>{
  const {loadBand,configure,presets}=await import('../dist/payload.js');
  const band=p=>loadBand(configure(p));
  assert.equal(band(presets.Ultralight).level,'Light');
  assert.equal(band(presets['Bombing run']).level,'Normal');
  assert.equal(band({...presets['Bombing run'],outer:'bombHeavy'}).level,'Elevated');
  const full=band({tip:'missileHeavy',outer:'bombXL',inner:'tankXL'});
  assert.equal(full.level,'Heavy');assert.equal(full.mass,full.maximum);
});

test('HUD distinguishes active weapons and reserves across all three firing stations',()=>{
  const kit=configure({tip:'missileLite',outer:'rocketPod',inner:'missile'});
  assert.equal(weaponLabel(kit,true),'K-2 × 2+12+2');
  kit.missiles-=2;
  assert.equal(weaponLabel(kit,true),'P-6 × 12+2');
  kit.missiles=1;
  assert.equal(weaponLabel(kit,true),'AIM-9 × 1');
  const heavy=configure({outer:'bombXL',inner:'bombLaser'});
  assert.equal(weaponLabel(heavy,false),'B-910 × 2+2');
  heavy.bombs-=2;
  assert.equal(weaponLabel(heavy,false),'L-12 × 2');
  assert.equal(weaponLabel(configure({outer:'missile',inner:'missile'}),true),'AIM-9 × 6');
  assert.equal(weaponLabel(configure({outer:'bomb',inner:'bomb'}),false),'T-47 × 4');
});
