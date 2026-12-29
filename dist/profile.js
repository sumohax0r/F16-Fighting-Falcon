// Preserve an existing selection. Otherwise follow the system, even if
// an unrelated preference saved the last automatically chosen value.
export function motionBlurPreference(saved,reduced){
  const manual=!saved.autoMotionBlur&&[0,1,2].includes(saved.motionBlur);
  return {motionBlur:manual?saved.motionBlur:reduced?0:2,autoMotionBlur:!manual};
}

// Form factor only selects the resolution rules. Device names, CPU
// counts and masked renderer strings never decide which effects pass.
export function deviceProfile(device=globalThis.navigator??{}){
  const ua=device.userAgent||'';
  const mobile=!!(device.userAgentData?.mobile||/android|iphone|ipad|ipod|mobile/i.test(ua)||
    (device.platform==='MacIntel'&&device.maxTouchPoints>1)||
    (!ua&&globalThis.matchMedia?.('(pointer:coarse)').matches));
  return {mobile};
}

// Keep a few display workloads locally, separate from the player's
// manual selection and any temporary detail reductions during a flight.
// v1 measured the previous renderer. A new pass can change the cost
// of a preset even at exactly the same output dimensions.
const storageKey='f16-auto-graphics-v2';
const lifetime=7*24*60*60*1000;
const cacheSize=6;
export function displayKey(w,h,dpr,mobile,settings){
  const bucket=n=>Math.round(n*dpr/64);
  // Explicit On and Off both change the workload as Auto tries each
  // tier. The order in which the player changed the switches is immaterial.
  const effects=Object.keys(settings.effects??{}).sort()
    .filter(key=>typeof settings.effects[key]==='boolean')
    .map(key=>[key,settings.effects[key]]);
  // Auto blur follows the tier. Its last persisted strength is irrelevant,
  // but reduced motion also changes the automatic focus pass.
  const blur=motionBlurPreference(settings,settings.reducedMotion);
  return JSON.stringify([bucket(Math.max(w,h)),bucket(Math.min(w,h)),dpr.toFixed(2),
    +mobile,+!!settings.nativeResolution,+(settings.adaptiveScenery!==false),
    +(settings.adaptiveClouds!==false),+!!settings.reducedMotion,
    blur.autoMotionBlur?-1:blur.motionBlur,effects]);
}

export function profileMemory(storage,now=Date.now){
  function read(){
    try{
      const rows=JSON.parse((storage??globalThis.localStorage).getItem(storageKey));
      if(Array.isArray(rows))return rows.filter(row=>row&&typeof row.key==='string'&&
        Number.isInteger(row.tier)&&row.tier>=0&&row.tier<=4&&
        (row.floor===50||row.floor===30)&&Number.isFinite(row.time)&&
        row.time<=now()&&now()-row.time<lifetime).slice(0,cacheSize);
    }catch{}
    return [];
  }
  return {
    load:key=>read().find(row=>row.key===key),
    save(key,tier,floor,halfRate=false){
      const rows=read().filter(row=>row.key!==key);
      rows.unshift({key,tier,floor,halfRate,time:now()});
      try{(storage??globalThis.localStorage).setItem(storageKey,JSON.stringify(rows.slice(0,cacheSize)))}catch{}
    }
  };
}
