// Minimum Auto tier for each effect. An absent key follows the active
// profile, including live changes to the benchmark's initial recommendation.
// Keep these rules identical for the renderer, its warmup and the UI.
import {graphicsTier} from './fidelity.js';
import {motionBlurPreference} from './profile.js';
export const effectTiers=Object.freeze({
  normals:1,roughness:1,wear:1,grime:2,
  shadows:2,occlusion:2,indirect:2,reflections:1,waterReflections:3,canopyReflections:2,shafts:2,bloom:2,
  tracks:2,ruts:2,dirt:1,spray:1,particles:3,
  focus:3,color:1
});
export const effectKeys=Object.keys(effectTiers);
export function cleanEffects(saved){
  const result={};
  if(saved&&typeof saved==='object'){
    for(const key of effectKeys)if(Object.hasOwn(saved,key)&&typeof saved[key]==='boolean')result[key]=saved[key];
  }
  return result;
}
export function autoMotion(settings,tier=graphicsTier(settings)){
  return settings.reducedMotion||tier===0?0:tier===1?1:2;
}
export function graphicsEffects(settings,tier=graphicsTier(settings)){
  const fx=cleanEffects(settings.effects);
  for(const key of effectKeys)fx[key]??=tier>=effectTiers[key]&&!(key==='focus'&&settings.reducedMotion);
  fx.motionBlur=effectChoice(settings,'motionBlur')===-1?autoMotion(settings,tier):settings.motionBlur;
  return fx;
}
export function effectChoice(settings,key){
  if(key==='motionBlur')return !settings.autoMotionBlur&&[0,1,2].includes(settings.motionBlur)?settings.motionBlur:-1;
  return typeof settings.effects?.[key]==='boolean'?Number(settings.effects[key]):-1;
}
export function chooseEffect(settings,key,choice){
  if(key==='motionBlur'){
    if(![-1,0,1,2].includes(choice))return;
    Object.assign(settings,motionBlurPreference({motionBlur:choice},settings.reducedMotion));
  }else if(Object.hasOwn(effectTiers,key)&&[-1,0,1].includes(choice)){
    settings.effects??={};
    if(choice===-1)delete settings.effects[key];
    else settings.effects[key]=!!choice;
  }
}
export function effectCount(settings){
  return Object.keys(settings.effects||{}).length+Number(effectChoice(settings,'motionBlur')>=0);
}
export function restoreEffects(settings){
  settings.effects={};
  chooseEffect(settings,'motionBlur',-1);
}
