// A stop is local to this airframe. Neither the flight snapshot nor the
// loadout needs to serialize repair bookkeeping.
const jobs=new WeakMap();
const wear=['damage','leftWear','rightWear','strike','strikeRoll','skinWear','brakeWear','strain','overG','buffet','breakup'];

// Structural damage and missile damage overlap. Count that damage only
// once, but show a maintenance deficit for torn skin or a blown tire too.
export function aircraftIntegrity(f){
  const structure=Math.max(f.damage||0,f.strike||0,(f.losses||0)/6);
  const skin=Math.max(f.skinWear||0,(f.panels||0)/6);
  const brakes=Math.max(f.brakeWear||0,(f.brakeMarks||0)/4);
  return Math.max(0,1-structure-.06*skin-.06*brakes-(f.gearFailure ? .12 : 0));
}

// The renderer can skip simulation steps, even the last step before a tow.
// Keep the last wash available until a new stop begins.
export const crewWash=f=>jobs.get(f);
export function resetRepairs(f){
  const job=jobs.get(f);
  if(job)job.closed=true;
}

// Replace pieces in reverse fracture order. This keeps the next damage
// site consistent with Flight's seeded plan after a partial repair.
function replaceSkin(f,count,mask,plan,remaining){
  while(f[count]>remaining){
    const index=--f[count];
    const part=plan?.[index];
    const site=part?.site??part;
    const bit=site==null?0:1<<site;
    if(f[mask]&bit)f[mask]&=~bit;
    else f[mask]&=f[mask]-1;
  }
  if(!remaining&&f[mask])f[mask]=0;
}

export function repairAircraft(f,progress){
  if(!Number.isFinite(progress)||progress<=0||f.grounded===false||f.crashed||f.failure||
     f.alive===false||f.ejected||f.rescue||f.gearFailure==='strut'||f.losses>=5||f.damage>=1)return;
  let job=jobs.get(f);
  if(!job||job.closed){
    job={progress:0,losses:f.losses||0,panels:f.panels||0,brakes:f.brakeMarks||0};
    jobs.set(f,job);
  }
  progress=Math.min(1,progress);
  if(progress<=job.progress)return;

  // Apply only the new fraction of work. Duplicate network frames do
  // nothing and a partial stop cannot undo recovery between updates.
  const fraction=(1-progress)/(1-job.progress);
  for(const key of wear)if(f[key])f[key]=fraction?f[key]*fraction:0;
  if(f.gearFailure==='tire'&&progress>=.25){
    f.gearFailure='';
    f.gearSide=0;
  }
  // Finish the last damaged hardpoint before the end of the stop so
  // the crew can mount stores and fill any newly attached tank.
  if(f.losses)f.losses=Math.max(0,job.losses-Math.floor((job.losses+1)*progress+1e-8));
  replaceSkin(f,'panels','skinMask',f.fractures?.skin,Math.ceil(job.panels*(1-progress)-1e-8));
  replaceSkin(f,'brakeMarks','brakeMask',f.fractures?.brakes,Math.ceil(job.brakes*(1-progress)-1e-8));
  job.progress=progress;
}
