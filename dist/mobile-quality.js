import {frameBudget,frameExcess,graphicsTier,minimumFPS,setTier,ultra} from './fidelity.js';
import {displayKey,profileMemory} from './profile.js';
// Auto and manual use identical render dimensions at the same preset.
// Native keeps the output size fixed while scenery can adapt independently.
export function mobileScale(width,height,dpr,tier){
  if(tier<3)return tier===0?.8:1;
  const ratio=Math.min(dpr,2,2660/Math.max(width,height));
  const pixelRatio=Math.min(dpr,tier===3?2.45:3,2880/Math.max(width,height),
    Math.sqrt(3500000/(width*height)));
  return pixelRatio/ratio;
}


export function mobileQuality(settings,profile,memory=profileMemory()){
  const enabled=()=>!!settings.autoQuality;
  let auto=enabled(),tier=auto?ultra:graphicsTier(settings),key='',saved,measurement=null;
  let scale=1,width=0,height=0,dpr=1,settle=0,fast=0,debt=0,elapsed=0,spare=0;
  const retryAt=new Float64Array(5),penalty=new Float64Array(5);
  let margin=0,stable=0,severe=0,capped=false,fallback=false,quick=0,recovered=0;
  const reset=()=>{settle=.38;fast=debt=spare=recovered=severe=margin=stable=0};
  const target=()=>capped||fallback?30:minimumFPS;
  function apply(level){
    tier=setTier(settings,level);
    scale=settings.nativeResolution?1:profile.mobile?mobileScale(width,height,dpr,tier):
      tier===0?.8:tier===4?Math.min(dpr,3840/Math.max(width,height),Math.sqrt(8294400/(width*height)))/
        Math.min(dpr,2,2660/Math.max(width,height)):1;
    reset();
  }
  // The measured recommendation is independent of trial draws, transient
  // reductions and the value the user last chose in manual mode.
  function remember(){
    const floor=target();
    if(saved?.tier===tier&&saved.floor===floor&&saved.halfRate===capped)return;
    saved={tier,floor,halfRate:capped};
    memory.save(key,tier,floor,capped);
  }
  function restore(result,keepTier=false){
    capped=result?result.halfRate===true:keepTier&&capped;quick=0;
    fallback=!capped&&result?.floor===30;
    retryAt.fill(0);penalty.fill(0);
    const selected=result?.tier??(keepTier?tier:ultra);
    // Avoid immediately re-trying a preset the GPU just failed.
    if(result)retryAt.fill(elapsed+30,selected+1);
    apply(selected);
  }
  function layout(w,h,r){
    // An untested effects change on the same display should start from
    // the current Auto tier. Flight samples can then tune its own score.
    const keepTier=auto&&w===width&&h===height&&r===dpr;
    width=w;height=h;dpr=r;
    const display=displayKey(w,h,r,!!profile.mobile,settings);
    const changed=display!==key;
    if(changed){key=display;saved=memory.load(key);measurement=null}
    if(!enabled()){
      auto=false;
      apply(graphicsTier(settings));
    }else{
      if(!auto||changed)restore(saved,keepTier);
      else apply(tier);
      auto=true;
    }
    return scale;
  }
  function trial(level){
    if(enabled())apply(level);
    return scale;
  }
  function calibrate(result){
    if(!enabled()||!result)return;
    measurement=result;
    restore(result);
    if(result.passed)remember();
  }
  // A target affects the frame budget. It does not cap the display.
  function interval(dt){
    if(!enabled()||!(dt>0)||dt>1)return dt;
    if(dt>.2)dt=.125;
    if(capped){
      quick=dt<.023?quick+1:0;
      if(quick>=4){capped=false;reset()}
    }
    if(fallback){
      recovered=dt<=frameBudget+.00001?recovered+dt:Math.max(0,recovered-2*dt);
      if(recovered>2){fallback=false;reset()}
    }
    return dt*(target()/minimumFPS);
  }
  function sample(dt,unscaled=true){
    if(!enabled())return false;
    if(!Number.isFinite(dt)||dt<=0||dt>.2){reset();return false}
    if(settle>0){settle-=dt;return false}
    elapsed+=dt;
    // Let adaptive clouds and scenery handle bursts before switching
    // expensive effects. Bound debt so a long slowdown can always recover.
    debt=Math.min(.2,Math.max(0,debt+frameExcess(dt)));
    severe=Math.max(0,severe+Math.min(.009,dt-.025));
    if(debt>=.2){
      if(tier>0){
        penalty[tier]=Math.min(90,penalty[tier]*2+14);
        retryAt[tier]=elapsed+penalty[tier];apply(tier-1);return true;
      }
      if(!capped&&!fallback&&severe>=.16){fallback=true;reset()}
      return false;
    }
    // Only real, sustained flight at the preset's full rendering budget
    // may revise the measured result. Never persist a short exploratory bump.
    stable=unscaled&&debt<.016?stable+dt:0;
    if(stable>=12)remember();
    if(fallback)return false;
    // Holding an earned tier at 50 FPS doesn't mean there is spare
    // capacity to try the more expensive tier again.
    margin=Math.min(.16,Math.max(0,margin+.0185-dt));
    spare=debt>.015?0:Math.max(0,spare+.0125-dt);
    fast=debt>.045||!unscaled&&!spare?0:Math.max(0,fast+(debt>.015?-2:1)*dt);
    if(fast>30)penalty[tier]=0;
    const next=tier+1;
    const surplus=spare>=(tier>=2?1:.6);
    if(next<=ultra&&fast>=(tier>=2?5:2.8)&&(unscaled&&margin>.035||surplus)&&
       (elapsed>=retryAt[next]||surplus&&penalty[next]>0&&penalty[next]<=14)){
      apply(next);return true;
    }
    return false;
  }
  return {layout,trial,calibrate,interval,sample,enabled,get scale(){return scale},get tier(){return tier},
    get needsTest(){return enabled()&&!saved},get recommended(){return enabled()?tier:saved?.tier??ultra},
    get measurement(){return measurement},get target(){return target()}};
}
