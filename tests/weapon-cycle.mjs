import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {missions,locations,sortie,tick} from '../dist/missions.js';
import {activeWeaponLabel,attach,catalog,configure,loseRack,rails,remaining,weaponCapacity,weaponChoices,weaponCount,weaponRail,weight} from '../dist/payload.js';
import {reloadWeapons,spendWeapon} from '../dist/reload.js';
import {serviceFreeFlight} from '../dist/service.js';
import {ballistic} from '../dist/drops.js';

const silent=()=>{},sea=()=>-180,plan={tip:'missile',outer:'rocketPod',inner:'missileHeavy'};
const rounds=kit=>['tip','outer','inner'].map(rail=>remaining(kit,rail));
function practice(fit=plan,settings={}){
  const f=new Flight(missions[0].start,sea,silent),m=sortie(0,settings);
  attach(f,m,fit);
  const kit=f.loadout,step=(input={})=>{
    f.step(1/120,input,true,0);f.step(1/120,input,true,0);
    tick(f,m,1/60,silent,silent,sea);
  };
  const next=()=>{m.chooseWeapon=true;step();return kit.selectedStore};
  const track=()=>{m.switchTarget=true;step()};
  const fire=()=>{m.action=true;step();return m.manualShots?.at(-1)};
  tick(f,m,0,silent,silent,sea);
  return {m,f,kit,step,next,track,fire};
}

test('Q visits each mounted weapon once, skipping empty rails, non-weapons and duplicate pairs',()=>{
  for(const [fit,ids] of [
    [plan,['missile','rocketPod','missileHeavy']],
    [{tip:'missile',outer:'bomb',inner:'missile'},['missile','bomb']],
    [{tip:'empty',outer:'bombLaser',inner:'bombXL'},['bombLaser','bombXL']],
    [{tip:'empty',outer:'bomb',inner:'missileLite'},['missileLite','bomb']],
    [{tip:'missileLite',outer:'empty',inner:'jammer'},['missileLite']],
    [{tip:'empty',outer:'empty',inner:'tankXL'},[]]
  ]){
    const {m,kit,next}=practice(fit);
    const before=rounds(kit);
    assert.deepEqual(weaponChoices(kit),ids);
    for(const id of ids){
      assert.equal(next(),id);
      assert.equal(kit[weaponRail(kit,m.air)],id);
      assert.ok(m.freeAim);
    }
    assert.equal(next(),null);assert.ok(!m.freeAim);
    assert.equal(m.shots,0);assert.deepEqual(rounds(kit),before);
  }
});

test('manual releases persist per physical station, including partial pods, recoil sides and restocking',()=>{
  const {m,f,kit,next,fire}=practice();
  assert.equal(activeWeaponLabel(kit,true),'AIM-9 × 2');
  next();next();
  assert.equal(activeWeaponLabel(kit,true),'P-6 × 12');
  const rocket=fire();
  assert.equal(rocket.store,'rocketPod');
  assert.deepEqual(rounds(kit),[2,11,2]);
  const previous={...kit},mass=weight(kit,f.fuel);
  next();
  assert.equal(activeWeaponLabel(kit,true),'V-6 × 2');
  const shot=fire();
  assert.equal(shot.store,'missileHeavy');
  assert.equal(shot.side,1);
  assert.deepEqual(rounds(kit),[2,11,1]);
  assert.deepEqual(rounds(previous),[2,11,2]);
  assert.equal(weight(kit,f.fuel),mass-128);
  next();next();next();
  assert.equal(fire().side,-1);
  assert.deepEqual(rounds(kit),[2,10,1]);
  assert.equal(rocket.store,'rocketPod');
  assert.equal(kit.missiles,13);
  assert.ok(!reloadWeapons(f,m,silent,silent));
  f.time+=5;assert.ok(reloadWeapons(f,m,silent,silent));
  assert.deepEqual(rounds(kit),[2,12,2]);
  assert.equal(weaponCount(kit,true),12);
  assert.equal(fire().side,1);
  assert.deepEqual(rounds(kit),[2,11,2]);
});

test('matching pairs count together and an empty weapon advances within its category',()=>{
  const {m,kit,next,fire}=practice({tip:'missile',outer:'rocketPod',inner:'missile'});
  next();
  assert.equal(weaponCount(kit,true),4);
  for(let i=0;i<4;i++)assert.equal(fire().store,'missile');
  assert.equal(kit.selectedStore,'rocketPod');
  assert.deepEqual(rounds(kit),[0,12,0]);
  for(let i=0;i<12;i++)assert.equal(fire().store,'rocketPod');
  assert.deepEqual(weaponChoices(kit),[]);
  assert.equal(weaponCount(kit,true),0);
  fire();assert.equal(m.shots,16);
  assert.equal(next(),null);
});

test('manual Q then T prefers the selected guided round and a full rotation restores AUTO',()=>{
  const {m,kit,next,fire,track,step}=practice(plan,{enemies:true,wingman:true,difficulty:0});
  next();next();next();track();
  assert.ok(m.air&&!m.freeAim&&m.target===m.foe.pos);
  assert.equal(kit.selectedStore,'missileHeavy');
  for(let i=0;i<360&&!m.ready;i++)step();
  assert.ok(m.ready);
  fire();
  assert.equal(m.rockets[0].store,'missileHeavy');
  assert.deepEqual(rounds(kit),[2,12,1]);
  for(let i=0;i<360&&m.rockets.length;i++)step();
  assert.equal(next(),'missile');
  next();next();
  assert.equal(next(),null);
  assert.ok(!m.freeAim&&m.air);
  assert.equal(weaponRail(kit,true),'tip');
  assert.equal(activeWeaponLabel(kit,true),'AIM-9 × 2');
});

test('T from an inner laser bomb selects the surface sight and releases that exact guided bomb',()=>{
  const {m,f,kit,next,track,fire,step}=practice({tip:'missile',outer:'bombLite',inner:'bombLaser'},
    {targets:true,targetType:'sea',enemies:true,difficulty:0});
  next();next();next();
  assert.equal(kit.selectedStore,'bombLaser');
  assert.ok(m.freeAim&&!m.air);
  assert.ok(m.prediction.point.distanceTo(ballistic(f,sea).point)<.001);
  track();
  assert.ok(!m.freeAim&&!m.air&&m.target===m.site.aim);
  assert.equal(weaponRail(kit,false),'inner');
  for(let i=0;i<1200&&!m.ready;i++)step({yaw:Math.max(-1,Math.min(1,m.drop.steer))});
  assert.ok(m.ready&&m.code==='LASE',m.text);
  fire();
  assert.equal(m.bomb.store,'bombLaser');
  assert.deepEqual(rounds(kit),[2,2,1]);
});

test('losing a partially spent inner station removes the correct round and service repairs and reloads both racks',()=>{
  const {f,m,kit,next,fire}=practice();
  next();next();next();fire();
  loseRack(kit,0);f.losses=1;
  assert.equal(kit.missiles,14);
  assert.deepEqual(rounds(kit),[2,12,0]);
  assert.deepEqual(weaponChoices(kit),['missile','rocketPod']);
  assert.equal(kit.selectedStore,'missile');
  fire();
  assert.deepEqual(rounds(kit),[1,12,0]);
  f.grounded=true;f.gear=1;f.speed=0;f.pos.fromArray(locations[9].start.pos);f.time+=6;
  serviceFreeFlight(f,m,5,silent,silent);
  assert.deepEqual(rounds(kit),[2,12,2]);
  assert.equal(kit.missiles,16);
});

test('mixed releases, rack damage and resupply conserve ammunition for every legal fit',()=>{
  let index=0;
  for(const tip of rails.tip)for(const outer of rails.outer)for(const inner of rails.inner){
    const kit=configure({tip,outer,inner}),f={time:90,losses:0};
    for(let i=0;i<7;i++){
      const ids=weaponChoices(kit);
      if(ids.length){
        const id=kit.selectedStore=ids[(index+i)%ids.length];
        const type=catalog[id].type,rail=weaponRail(kit,type==='missile');
        assert.equal(kit[rail],id);
        const n=remaining(kit,rail);
        spendWeapon(kit,type+'s',i);
        assert.equal(remaining(kit,rail),n-1);
      }
      if(i%2)loseRack(kit,f.losses++);
      for(const type of ['missile','bomb']){
        let total=0;
        for(const rail of Object.keys(rails))if(catalog[kit[rail]].type===type)total+=remaining(kit,rail);
        assert.equal(kit[type+'s'],total);
        assert.equal(weaponCount(kit,type==='missile')>0,total>0);
      }
    }
    reloadWeapons(f,{id:0,loadout:kit},silent,silent);
    const full=weaponCapacity(kit,f.losses);
    assert.deepEqual({missiles:kit.missiles,bombs:kit.bombs},full);
    index++;
  }
});
