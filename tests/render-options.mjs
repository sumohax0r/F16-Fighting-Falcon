import test from 'node:test';
import assert from 'node:assert/strict';
import {effectTiers,autoMotion,chooseEffect,effectChoice,effectCount,cleanEffects,graphicsEffects,restoreEffects} from '../dist/render-options.js';
import {displayKey,motionBlurPreference} from '../dist/profile.js';
import {setTier} from '../dist/fidelity.js';
import {mobileQuality} from '../dist/mobile-quality.js';

const initial=()=>({effects:{},autoQuality:true,nativeResolution:true,...motionBlurPreference({},false)});
const workload=s=>displayKey(1920,1080,1,false,s);

test('each render effect can be pinned on and off independently of the chosen tier',()=>{
  for(const tier of [0,1,2,3,4]){
    const s=initial();
    setTier(s,tier);
    const auto=graphicsEffects(s);
    assert.equal(effectCount(s),0);
    assert.equal(auto.motionBlur,[0,1,2,2,2][tier]);
    for(const [key,min] of Object.entries(effectTiers)){
      assert.equal(auto[key],tier>=min,key);
      for(const choice of [0,1]){
        chooseEffect(s,key,choice);
        assert.equal(effectCount(s),1);
        assert.equal(effectChoice(s,key),choice);
        assert.deepEqual(graphicsEffects(s),{...auto,[key]:!!choice});
        assert.notEqual(workload(s),workload(initial()));
        assert.equal(s.autoQuality,true);
      }
      chooseEffect(s,key,-1);
      assert.deepEqual(graphicsEffects(s),auto);
      assert.equal(workload(s),workload(initial()));
    }
  }
});

test('saved overrides persist through a benchmark, an in-flight tier change and a profile change',()=>{
  const s=initial();
  chooseEffect(s,'normals',0);chooseEffect(s,'ruts',1);chooseEffect(s,'motionBlur',1);
  const saved=JSON.parse(JSON.stringify(s));
  const sizing=mobileQuality(saved,{mobile:false},{load(){},save(){}});
  sizing.layout(1280,720,1);
  sizing.calibrate({tier:4,floor:50,passed:true});
  for(let i=0;i<260;i++)sizing.sample(.06);
  assert.equal(sizing.tier,0);
  assert.equal(graphicsEffects(saved).ruts,true);
  assert.equal(graphicsEffects(saved).motionBlur,1);
  saved.autoQuality=false;
  setTier(saved,3);
  sizing.layout(1280,720,1);
  assert.equal(graphicsEffects(saved).normals,false);
  restoreEffects(saved);
  assert.equal(saved.fidelity,3);
  assert.equal(saved.nativeResolution,true);
  assert.equal(saved.autoQuality,false);
  assert.equal(effectCount(saved),0);
  assert.equal(graphicsEffects(saved).normals,true);
  assert.equal(graphicsEffects(saved).motionBlur,autoMotion(saved));
});

test('reduced motion keeps automatic blur and dynamic focus off while allowing explicit choices',()=>{
  const s={...initial(),reducedMotion:true,fidelity:4};
  const baseline=workload(s);
  assert.equal(graphicsEffects(s).focus,false);
  assert.equal(graphicsEffects(s).motionBlur,0);
  chooseEffect(s,'focus',1);
  chooseEffect(s,'motionBlur',2);
  assert.equal(graphicsEffects(s).focus,true);
  assert.equal(graphicsEffects(s).motionBlur,2);
  restoreEffects(s);
  assert.equal(workload(s),baseline);
  assert.equal(graphicsEffects(s).focus,false);
  assert.equal(graphicsEffects(s).motionBlur,0);
});

test('invalid and retired options are excluded without erasing explicit off',()=>{
  const raw=Object.assign(Object.create({focus:true}),{normals:'on',dirt:false,obsolete:true,ruts:0});
  assert.deepEqual(cleanEffects(raw),{dirt:false});
  for(const x of [null,undefined,1,'on',[]])assert.deepEqual(cleanEffects(x),{});
  const s=initial();
  chooseEffect(s,'invalid',1);chooseEffect(s,'spray',4);chooseEffect(s,'motionBlur',null);
  assert.equal(effectCount(s),0);
  assert.equal(effectChoice({},'motionBlur'),-1);
});
