import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {aircraftFinish} from '../dist/aircraft-surface.js';
import {strikeAirframe} from '../dist/contact.js';
import {Flight} from '../dist/flight.js';
import {aircraftIntegrity,repairAircraft,resetRepairs} from '../dist/ground-repair.js';

const mask=parts=>parts.reduce((bits,p)=>bits|1<<(p.site??p),0);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} vs ${b}`);
function damaged(skinSeed=13){
  const f=new Flight({pos:[2000,36.92,0],hdg:0,speed:0,grounded:true,gear:1,throttle:0,skinSeed},()=>35,()=>{});
  strikeAirframe(f,-1,.3,true);
  strikeAirframe(f,1,.38,true);
  return Object.assign(f,{losses:4,brakeWear:.9,brakeMarks:4,brakeMask:mask(f.fractures.brakes),
    gearFailure:'tire',gearSide:1,breakup:.1,buffet:.08,overG:.4,strain:.25,
    fuel:1200,loadout:Object.freeze({rackLosses:4,missiles:1,bombs:0,droppedAt:2})});
}

test('blown tire, racks, controls and seeded tears come back in stages, independent of frame rate',()=>{
  for(let seed=1;seed<=16;seed++){
    const f=damaged(seed),start=damaged(seed);
    let previous=aircraftIntegrity(f);
    for(let i=0;i<=100;i++){
      const p=i/100;
      repairAircraft(f,p);
      near(f.damage,start.damage*(1-p));
      near(f.strike,start.strike*(1-p));
      near(f.strikeRoll,start.strikeRoll*(1-p));
      near(f.brakeWear,start.brakeWear*(1-p));
      near(f.skinWear,start.skinWear*(1-p));
      assert.equal(f.losses,Math.max(0,4-Math.floor(i/20)));
      assert.equal(f.panels,6-Math.floor(6*i/100));
      assert.equal(f.brakeMarks,4-Math.floor(i/25));
      assert.equal(f.skinMask,mask(f.fractures.skin.slice(0,f.panels)));
      assert.equal(f.brakeMask,mask(f.fractures.brakes.slice(0,f.brakeMarks)));
      assert.equal(f.gearFailure,i<25?'tire':'');
      assert.equal(f.gearSide,i<25?1:0);
      assert.equal(f.fuel,1200);
      assert.deepEqual(f.loadout,start.loadout);
      assert.ok(aircraftIntegrity(f)>=previous);
      previous=aircraftIntegrity(f);
    }
    assert.equal(previous,1);
    assert.equal(f.strain+f.overG+f.breakup+f.buffet,0);
    assert.equal(f.gear,1);
    assert.equal(f.speed+f.throttle,0);
    strikeAirframe(f,-1,.14,false);
    assert.equal(f.panels,2);
    assert.equal(f.skinMask,mask(f.fractures.skin.slice(0,2)));
  }
});

test('duplicate service updates and leaving early preserve already completed work',()=>{
  const f=damaged();
  repairAircraft(f,.5);
  const halfway={...f};
  for(const p of [.5,.35,0,NaN,Infinity])repairAircraft(f,p);
  resetRepairs(f);
  assert.deepEqual({...f},halfway);
  f.grounded=false;
  f.envelope(.016);
  assert.equal(f.panels,3);
  assert.equal(f.brakeMarks,2);
  f.grounded=true;
  repairAircraft(f,.5);
  near(f.damage,halfway.damage/2);
  assert.equal(f.losses,1);
  repairAircraft(f,1);
  assert.equal(aircraftIntegrity(f),1);
});

test('a sparse multiplayer frame can be repaired without a local fracture plan',()=>{
  const f={damage:.6,losses:2,panels:2,skinMask:17,brakeMarks:2,brakeMask:10};
  repairAircraft(f,.5);
  assert.deepEqual(f,{damage:.3,losses:1,panels:1,skinMask:16,brakeMarks:1,brakeMask:8});
  repairAircraft(f,1);
  assert.ok(Object.values(f).every(v=>v===0));
});

test('ground crews cannot rescue a lost, abandoned or airborne jet',()=>{
  for(const state of [{crashed:true},{failure:'Impact'},{ejected:true},{alive:false},{rescue:{}},
    {gearFailure:'strut'},{grounded:false},{losses:5},{damage:1}]){
    const f=Object.assign(damaged(),state),before={...f};
    repairAircraft(f,1);
    assert.deepEqual({...f},before);
  }
});

test('surface wash follows the stop, including partial service and no change in fuel',()=>{
  const {enamel,surfaceEffects}=aircraftFinish(true);
  const m=enamel('test',.3,.5,{map:new T.Texture(),profile:new T.Texture()},3,2,1);
  const soil=m.uniforms.coatSoil.value;
  const f={time:5,grounded:true,surface:'grass',speed:60,fuel:100};
  surfaceEffects({},f,{},5,1);
  const initial=soil.clone();
  assert.ok(initial.x>0&&initial.y>0);
  f.speed=0;
  f.fuel+=100;
  repairAircraft(f,.5);
  surfaceEffects({},f,{},0);
  near(soil.x,initial.x*.5);
  near(soil.y,initial.y*.5);
  resetRepairs(f);
  repairAircraft(f,.5);
  surfaceEffects({},f,{},0);
  surfaceEffects({},f,{},0);
  near(soil.y,initial.y*.25);
  repairAircraft(f,1);
  resetRepairs(f);
  surfaceEffects({},f,{},0);
  assert.equal(soil.length(),0);
  f.time+=2;f.speed=40;
  surfaceEffects({},f,{},2);
  assert.ok(soil.x>0);
});
