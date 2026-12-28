import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {attach,configure} from '../dist/payload.js';
import {missions,sortie,tick} from '../dist/missions.js';

const silent=()=>{},sea=()=>-180;
function practice(plan,options,terrain=sea){
  const f=new Flight(missions[0].start,terrain,silent),m=sortie(0,options);
  attach(f,m,plan);
  tick(f,m,0,silent,silent,terrain);
  function step(input={}){
    f.step(1/120,input,true,0);
    f.step(1/120,input,true,0);
    tick(f,m,1/60,silent,silent,terrain);
  }
  return {f,m,step};
}

for(const outer of ['bombLaser','bombLaserHeavy']){
  test(outer+' requires a steady spot and tracks a moving ship to impact',()=>{
    const {m,step}=practice({outer},{targets:true,targetType:'sea'});
    m.action=true;step();
    assert.equal(m.shots,0);
    for(let i=0;i<1200&&!m.ready;i++)step({yaw:Math.max(-1,Math.min(1,m.drop.steer))});
    assert.ok(m.ready,m.text);
    assert.equal(m.code,'LASE');
    assert.equal(m.drop.charge,1);
    m.action=true;step();
    assert.equal(m.bomb.store,outer);
    step();assert.match(m.text,/Hold laser/);
    for(let i=0;i<2100&&m.bomb;i++)step();
    assert.equal(m.hits,1,m.text);
    assert.equal(m.loadout.bombs,1);
  });
  test(outer+' retains the unguided sight with targets disabled',()=>{
    const {m,step}=practice({outer,tip:'empty'},{});
    m.chooseWeapon=true;step();
    assert.ok(m.prediction?.point);
    assert.match(m.text,/Unguided/);
    m.action=true;step();
    assert.equal(m.manualShots[0].store,outer);
    assert.equal(m.bomb,null);
  });
}

test('a temporary mask can clear, sustained masking loses laser guidance',()=>{
  let ridge=false;
  const {m,f,step}=practice({outer:'bombLaser'},{targets:true});
  for(let i=0;i<1200&&!m.ready;i++)step({yaw:Math.max(-1,Math.min(1,m.drop.steer))});
  assert.ok(m.ready);
  m.action=true;step();
  // Put the obstruction halfway along the sight line, ahead of the bomb.
  const shot=m.bomb;
  const check=()=>tick(f,m,1/60,silent,silent,(x,z)=>ridge&&Math.abs(z-(f.pos.z+m.target.z)/2)<180?5000:-180);
  ridge=true;
  for(let i=0;i<18;i++)check();
  assert.equal(m.code,'TURN');
  ridge=false;
  for(let i=0;i<30;i++)check();
  assert.equal(m.code,'LASE');
  ridge=true;
  for(let i=0;i<70;i++)check();
  assert.equal(shot.blind,true);
  assert.equal(m.code,'LOST');
});

test('dogfight cards preserve mixed missile pairs and replace incompatible stores',()=>{
  for(let id=12;id<=19;id++){
    for(const outer of ['bombLaser','rocketPod','empty','missileCruise']){
      const kit=configure({tip:'missileSprint',outer,inner:'jammer'},id);
      assert.equal(kit.missiles,4);
      assert.equal(kit.tip,id===13?'missileHeavy':'missileSprint');
      assert.equal(kit.inner,'jammer');
      assert.equal(kit.outer,id===13?'missileLite':outer==='missileCruise'?outer:'missile');
    }
  }
});

test('Bolt accelerates earlier than Comet and both retain their identity after launch',()=>{
  const speeds=['missileSprint','missileCruise'].map(tip=>{
    const {m,step}=practice({tip},{});
    m.chooseWeapon=true;step();
    m.action=true;step();
    for(let i=0;i<12;i++)step();
    assert.equal(m.manualShots[0].store,tip);
    return m.manualShots[0].speed;
  });
  assert.ok(speeds[0]>speeds[1]);
});

test('a pair of Echo pods delays the first hostile launch',()=>{
  const times=['empty','jammer'].map(inner=>{
    const {m,f,step}=practice({inner,tip:'empty'},{enemies:true});
    for(let i=0;i<60*40&&!m.incoming;i++)step();
    assert.ok(m.incoming);
    return f.time;
  });
  assert.ok(times[1]>times[0]+.5);
});
