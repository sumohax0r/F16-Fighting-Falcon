import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,gearY,RAD} from '../dist/flight.js';
import {attach,consume,presets,jettison} from '../dist/payload.js';
import {repairAircraft} from '../dist/ground-repair.js';
import {serviceAt} from '../dist/airfields.js';
import {Euler} from '../dist/three.module.js';

const elevation=60;
const meadow=()=>elevation;
function spawn(surface=meadow,start={},wet){
  const sounds=[];
  const jet=new Flight({pos:[-10000,elevation+gearY+.01,-7000],gear:1,throttle:.23,
    pitch:-1.3,speed:76,...start},surface,(name,n)=>sounds.push([name,n]),wet);
  jet.sounds=sounds;
  return jet;
}
function drive(f,hz,seconds,input={},storm=0){
  for(let i=0;i<Math.round(hz*seconds)&&!f.failure;i++)f.step(1/hz,input,false,storm);
  return f;
}
test('a meadow outside any base can support an emergency landing, stop and relaunch',()=>{
  for(const hz of [30,60,120,240]){
    const f=spawn();
    drive(f,hz,9,{brake:1,throttle:-1});
    assert.equal(f.failure,undefined);
    assert.equal(f.surface,'grass');
    assert.equal(f.speed,0);
    assert.equal(serviceAt(f),null);
    assert.equal(f.sounds.filter(([e])=>e==='touchdown').length,1);
    const p=f.pos.clone();
    drive(f,hz,2,{yaw:1,roll:1});
    assert.equal(f.heading,0);assert.ok(f.pos.equals(p));
    drive(f,hz,8,{burner:1,pitch:1});
    assert.ok(!f.failure&&!f.grounded&&f.agl>4,f.failure);
  }
});
test('turning on grass loses traction sooner, braking further reduces steering grip',()=>{
  const taxi=(x,z,yaw,brake,wet=0)=>{
    const f=spawn(meadow,{pos:[x,elevation+gearY,z],grounded:true,speed:65,pitch:0});
    return drive(f,120,.85,{yaw,brake},wet);
  };
  const straight=taxi(2000,1100,0,0),runway=taxi(2000,1100,.45,0);
  const grass=taxi(-10000,-7000,.45,0),braked=taxi(2000,1100,.45,1),rain=taxi(2000,1100,.45,0,1);
  assert.equal(straight.slip,0);
  assert.ok(runway.slip<0&&runway.heading>0&&runway.pos.x>2000);
  assert.ok(roadCourse(runway)<runway.heading);
  assert.ok(grass.speed<straight.speed&&grass.roughness>.65);
  assert.ok(grass.skid>runway.skid&&braked.skid>runway.skid&&rain.skid>runway.skid);
  function roadCourse(f){return Math.atan2(f.pos.x-2000,1100-f.pos.z)}
});
test('hard steering unloads the inside main, scrapes only the low wing, and recovers',()=>{
  for(const hz of [30,120,240])for(const yaw of [-1,1]){
    const f=spawn();
    let unloaded=false,touched=false;
    for(let i=0;i<hz*2.2;i++){
      f.step(1/hz,{yaw},false);
      if(f.scrape){
        touched=true;
        unloaded ||= yaw>0?!f.rightLoaded:!f.leftLoaded;
        assert.equal(f.scrapeSide,-yaw);
      }
    }
    assert.ok(unloaded&&touched);
    assert.equal(f.losses,0);
    assert.equal(f.skinMask,yaw>0?1:2);
    assert.ok(f.damage>.005&&f.damage<.08);
    assert.equal(f.queue.filter(s=>s.includes('wing scrape')).length,1);
    drive(f,hz,8,{brake:1,throttle:-1});
    assert.ok(!f.failure&&f.grounded&&!f.scrape&&Math.abs(f.bank)<.002&&f.speed===0);
    repairAircraft(f,1);
    assert.equal(f.skinMask|f.panels,0);
    assert.equal(f.leftWear+f.rightWear+f.damage,0);
  }
});
test('gear-down banked contact yields recoverable wing damage without leveling instantly',()=>{
  const f=spawn();
  f.rot.setFromEuler(new Euler(-.021,0,-26*RAD,'YXZ'));f.sync();
  f.step(1/120,{},false);
  assert.ok(f.grounded&&f.bank>.3&&f.damage>0&&f.damage<.03&&!f.failure);
  assert.equal(f.rightWear,f.damage);assert.equal(f.leftWear,0);
  drive(f,120,2,{brake:1});
  assert.ok(f.grounded&&!f.failure&&Math.abs(f.bank)<.01);
});
test('wheel approach uses slope-relative sink and refuses cliffs, gear-up and submerged surfaces',()=>{
  const hill=g=>(x,z)=>elevation-g*(z+7000);
  const approach=drive(spawn(hill(.026)),120,.6);
  assert.ok(approach.grounded&&approach.landRate>3.3&&approach.groundPitch>.02&&!approach.crashed);
  for(const f of [spawn(hill(.5)),spawn(meadow,{gear:0,pos:[-10000,61,-7000]}),
    spawn(()=>-395,{pos:[-10000,1,-7000]}),spawn(meadow,{},()=>true)]){
    drive(f,120,.5);
    assert.ok(f.crashed);
  }
});
test('a pavement lip compresses the struts without a frame-rate dependent spike',()=>{
  for(const height of [-.12,.12]){
    const velocities=[];
    for(const hz of [30,60,120,240]){
      const f=spawn((x,z)=>elevation+(z< -7030?height:0),
        {pos:[-10000,elevation+gearY,-7000],grounded:true,speed:61,pitch:0});
      let peak=0,travel=0;
      for(let i=0;i<hz*2;i++){
        f.step(1/hz,{},false);
        peak=Math.max(peak,Math.abs(f.climb));
        travel=Math.max(travel,Math.abs(f.heave));
      }
      assert.ok(f.grounded&&!f.failure&&!f.gearFailure);
      assert.ok(travel>.04&&travel<.15&&peak<2);
      velocities.push(peak);
    }
    assert.ok(Math.max(...velocities)-Math.min(...velocities)<.3);
  }
});
test('internal fuel and external stores change acceleration and response without a release jump',()=>{
  const fly=(kit,fuel)=>{
    const f=spawn(meadow,{pos:[-10000,3000,-7000],gear:0,pitch:0,speed:220,throttle:.98});
    attach(f,{id:0},kit);
    if(fuel)f.fuel=fuel;
    consume(f,0);drive(f,120,1.5,{burner:1});
    drive(f,120,.45,{roll:.37,pitch:.35,burner:1});
    return f;
  };
  const light=fly(presets.Ultralight),drying=fly(presets.Ultralight,950);
  const heavy=fly({inner:'tankXL',outer:'bombXL',tip:'missileHeavy'});
  assert.ok(drying.speed>light.speed&&drying.bank>light.bank&&drying.elevation>light.elevation);
  assert.ok(light.bank>1.8*heavy.bank&&light.speed>heavy.speed+12);
  const before=heavy.response;
  assert.ok(jettison(heavy));
  heavy.step(1/120,{},false);
  assert.ok(heavy.response>before&&heavy.response-before<.03);
  drive(heavy,120,1);
  assert.ok(heavy.response>before+.15);
});
