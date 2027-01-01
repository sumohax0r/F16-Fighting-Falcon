// Symmetric pairs on the six rails of the game's aircraft. Mass, fuel and
// handling are per store and tuned for short game sessions.
export const catalog={
  missile:{type:'missile',name:'AIM-9 Sidewinder',code:'AIM-9',mass:86,drag:.095,fuel:0,detail:'Longer flight, wider turns'},
  missileLite:{type:'missile',name:'K-2 Swift',code:'K-2',mass:57,drag:.062,fuel:0,detail:'Tighter turns, shorter flight'},
  missileHeavy:{type:'missile',name:'V-6 Longbow',code:'V-6',mass:128,drag:.142,fuel:0,detail:'High speed and reach, wide turns'},
  missileSprint:{type:'missile',name:'S-3 Bolt',code:'S-3',mass:69,drag:.077,fuel:0,detail:'Fast lock and launch, short pursuit'},
  missileCruise:{type:'missile',name:'C-9 Comet',code:'C-9',mass:118,drag:.138,fuel:0,detail:'Long tracking range, slow lock and acceleration'},
  rocketPod:{type:'missile',name:'P-6 rocket pod',code:'P-6',mass:151,drag:.25,fuel:0,rounds:6,roundMass:19,detail:'6 rockets per pod, loose grouping'},
  bombLite:{type:'bomb',name:'B-125 light bomb',code:'B-125',mass:125,drag:.16,fuel:0,detail:'125 kg, light casing and shallow descent'},
  bomb:{type:'bomb',name:'T-47 guided bomb',code:'T-47',mass:230,drag:.28,fuel:0,detail:'Quick descent, short glide'},
  bombGlide:{type:'bomb',name:'G-8 glide bomb',code:'G-8',mass:295,drag:.36,fuel:0,detail:'Longer reach, slower descent'},
  bombLaser:{type:'bomb',name:'L-12 Halo laser bomb',code:'L-12',mass:184,drag:.24,fuel:0,laser:.65,detail:'Quick laser lock, keep target ahead after release'},
  bombLaserHeavy:{type:'bomb',name:'L-28 Corona laser bomb',code:'L-28',mass:510,drag:.51,fuel:0,laser:1.15,detail:'Large blast, hold laser on target through descent'},
  bombHeavy:{type:'bomb',name:'B-455 heavy bomb',code:'B-455',mass:455,drag:.44,fuel:0,detail:'455 kg, broad impact, steep descent'},
  bombXL:{type:'bomb',name:'B-910 heavy bomb',code:'B-910',mass:910,drag:.72,fuel:0,detail:'910 kg, large impact, heavy handling'},
  tankLite:{type:'tank',name:'Compact tank',code:'Compact',mass:58,drag:.28,fuel:310,detail:'Low drag for short flights'},
  tank:{type:'tank',name:'Standard tank',code:'Std',mass:90,drag:.485,fuel:530,detail:'Balanced range and handling'},
  tankXL:{type:'tank',name:'Long-range tank',code:'XL',mass:135,drag:.485*880/530,fuel:880,detail:'Maximum fuel, higher drag'},
  jammer:{type:'pod',name:'J-4 Echo jammer',code:'J-4',mass:134,drag:.27,fuel:0,detail:'Slows enemy jet locks in Free Flight'},
  recon:{type:'pod',name:'R-3 survey pod',code:'R-3',mass:112,drag:.21,fuel:0,detail:'Extended camera range and zoom'},
  empty:{type:'empty',name:'Empty',code:'None',mass:0,drag:0,fuel:0,detail:'Leave both stations empty'},
  bombNova:{type:'bomb',name:'NOVA nuclear bomb',code:'NOVA',mass:1000,drag:.8,fuel:0,
    detail:'Under 5 km, your aircraft is destroyed · 5–7 km heavy damage · 7–10 km loss of control'}
};
export const kitNames=Object.fromEntries(Object.entries(catalog).map(([id,item])=>[id,item.name]));
// The first choice in each row is also the fallback for a missing or
// incompatible saved station. Existing saves keep their original IDs.
const singleMissiles=['missile','missileLite','missileHeavy','missileSprint','missileCruise'];
const bombs=['bomb','bombLite','bombGlide','bombLaser','bombLaserHeavy','bombHeavy','bombXL'];
export const rails={
  tip:[...singleMissiles,'empty'],
  outer:[...bombs,...singleMissiles,'rocketPod','empty'],
  inner:['tank','tankLite','tankXL',...singleMissiles,...bombs,'bombNova','recon','jammer','empty']
};
export const presets={
  Ultralight:{tip:'empty',outer:'empty',inner:'empty'},
  Dogfight:{tip:'missile',outer:'missile',inner:'empty'},
  'Bombing run':{tip:'missile',outer:'bomb',inner:'tank'},
  'Long range':{tip:'missile',outer:'empty',inner:'tankXL'}
};
export function presetName(kit){
  return Object.keys(presets).find(name=>Object.keys(rails).every(key=>kit[key]===presets[name][key]))||'Custom';
}
export const coreFuel=3200;
export const lowFuel=900,criticalFuel=400;
// Kilograms per simulation second for Free Flight, multiplayer and AI.
// A clean jet gets 100 seconds in reheat or about 9:23 at 60%.
// Only powered turns add to the flow, so unloading and coasting pay off.
export function fuelFlow(throttle,burner,g=1,engine=1){
  const turn=.4*Math.min(7,Math.max(0,Math.abs(g)-2));
  return engine*(1+(13+turn)*throttle*throttle+18*burner);
}
const missiles={
  missile:{boost:585,life:18,turn:1,spread:0,guidedLife:7},
  missileLite:{boost:630,life:14,turn:1.25,spread:0,guidedLife:5.5},
  missileHeavy:{boost:705,life:22,turn:.84,spread:0,guidedLife:8},
  missileSprint:{boost:735,life:8,turn:1.13,spread:0,guidedLife:3.6,lock:.58,range:.75,ramp:3.6},
  missileCruise:{boost:656,life:26,turn:.96,spread:0,guidedLife:10,lock:1.27,range:1.34,ramp:.72},
  rocketPod:{boost:425,life:9,turn:.36,spread:.042,guidedLife:4}
};
const power={missileSprint:.85,missileCruise:1.14,bombLaser:.85,bombLaserHeavy:1.46,missileLite:.8,missileHeavy:1.3,rocketPod:.54,bombLite:.72,bombHeavy:1.37,bombXL:1.83,bombNova:2};
export const missileSpec=id=>missiles[id]??missiles.missile;
export const damageScale=id=>power[id]??1;
// A repeatable pattern for each pair of tubes. Both sights launch along
// the same dispersed course, so replay and live flight agree.
export function spreadRocket(shot){
  const spread=missileSpec(shot.store).spread;
  if(spread){
    const angle=shot.serial*2.39996323;
    const radius=spread*Math.sqrt((1+shot.serial*7%12)/12);
    const bore=shot.dir.clone();
    shot.dir.set(radius*Math.cos(angle),radius*Math.sin(angle),-1).normalize().applyQuaternion(shot.rot);
    shot.rot.premultiply(shot.rot.clone().setFromUnitVectors(bore,shot.dir));
  }
  return shot;
}
const pairSize=id=>2*(catalog[id].rounds??1);
export function configure(plan={},id=0,online=false){
  const fit={};
  for(const [key,choices] of Object.entries(rails))fit[key]=choices.includes(plan?.[key])?plan[key]:choices[0];
  // A saved NOVA pair is for solo Free Flight. Start other sorties with
  // the normal fallback, then apply any required mission equipment below.
  if((id!==0||online)&&fit.inner==='bombNova')fit.inner=rails.inner[0];
  if(id===5||id>=12&&id<=19){
    if(catalog[fit.tip].type!=='missile')fit.tip='missile';
    if(catalog[fit.outer].type!=='missile'||id>=12&&fit.outer==='rocketPod')fit.outer='missile';
  }
  if(id===13){fit.tip='missileHeavy';fit.outer='missileLite'}
  if(id===7&&catalog[fit.outer].type!=='bomb')fit.outer='bomb';
  if(id>=9&&id<=11){
    fit.outer=['bombLite','bomb','bombXL'][id-9];
    fit.inner='recon';
  }
  // Required fits are ordinary hangar combinations. Apply them only to
  // this sortie, leaving the player's custom loadout intact.
  if(id===20||id===22||id===23||id>=26&&id<=40)fit.tip=fit.outer=fit.inner='missile';
  if(id===21){fit.tip='missile';fit.outer=fit.inner='bomb'}
  if(id===24){fit.outer='bombLaser';fit.inner='recon'}
  if(id===25)Object.assign(fit,presets.Ultralight);
  return {...fit,...weaponCapacity(fit),extra:2*catalog[fit.inner].fuel,droppedAt:-1};
}
// Count the installed racks, including survivors after station damage.
export function weaponCapacity(kit,losses=0){
  const counts={missiles:0,bombs:0};
  for(const rail of Object.keys(rails)){
    const type=catalog[kit[rail]].type;
    if(type==='missile'||type==='bomb')counts[type+'s']+=rackSize(kit,rail,losses);
  }
  return counts;
}
export function rackSize(kit,rail,losses){
  const lost=rail==='inner'?losses:rail==='tip'?losses-2:0;
  return Math.max(0,pairSize(kit[rail])-Math.max(0,lost));
}
// The left inner rack breaks first, while each pair fires right first.
// A lone round is therefore lost with the left rack. After that any
// surviving round sits on the right. The recorder copies this kit state.
export function loseRack(kit,site){
  const rail=site<2?'inner':'tip',type=catalog[kit[rail]].type;
  if(type!=='missile'&&type!=='bomb')return;
  const n=remaining(kit,rail);
  if(n&&(site!==2||n===2)&&!(site===0&&kit.innerRightOnly)){
    kit[type+'s']--;
    if(kit.tipLeft!=null)kit[rail+'Left']=n-1;
  }
  kit.rackLosses=site+1;
  advanceStore(kit);
}
// In the default release order the two category totals are sufficient.
// Choosing a particular weapon can leave, for example, a full tip and
// one empty inner rail. Record those remaining rounds as scalar values
// so a snapshot never shares a mutable magazine with a live sortie.
export function remaining(kit,rail,losses=kit.rackLosses??0){
  const id=kit[rail],type=catalog[id].type;
  if(type==='empty')return 0;
  if(type==='tank'||type==='pod')return kit.droppedAt<0?Math.max(0,2-losses):0;
  if(kit.tipLeft!=null)return Math.min(kit[rail+'Left'],rackSize(kit,rail,losses));
  let total=type==='missile'?kit.missiles:kit.bombs;
  if(rail!=='inner'&&catalog[kit.inner].type===type)total-=rackSize(kit,'inner',losses);
  if(rail==='tip'&&catalog[kit.outer].type===type)total-=pairSize(kit.outer);
  return Math.max(0,Math.min(rackSize(kit,rail,losses),total));
}
export function weaponSide(kit,rail){
  if(rail==='inner'&&(kit.rackLosses===1||kit.innerRightOnly))return 1;
  return remaining(kit,rail)%2?-1:1;
}
const firingOrder=['tip','outer','inner'];
export function weaponChoices(kit){
  const ids=[];
  if(kit)for(const type of ['missile','bomb'])for(const rail of firingOrder){
    const id=kit[rail];
    if(catalog[id].type===type&&!ids.includes(id)&&remaining(kit,rail))ids.push(id);
  }
  return ids;
}
export function weaponRail(kit,air){
  const type=air?'missile':'bomb';
  const id=kit.selectedStore;
  if(id&&catalog[id].type===type){
    for(const rail of firingOrder)if(kit[rail]===id&&remaining(kit,rail))return rail;
    // Keep the empty station identified while waiting for resupply.
    if(!kit[type+'s'])for(const rail of firingOrder)if(kit[rail]===id)return rail;
  }
  if(air&&remaining(kit,'tip'))return 'tip';
  if(catalog[kit.inner].type===type&&(catalog[kit.outer].type!==type||!remaining(kit,'outer')))return 'inner';
  return air&&catalog[kit.outer].type!=='missile'?'tip':'outer';
}
// Stay in the chosen sight until Q or T changes modes. Emptying the
// current pair may advance to another missile but never to a bomb.
export function advanceStore(kit){
  if(kit.innerRightOnly&&(kit.rackLosses||remaining(kit,'inner')!==1))delete kit.innerRightOnly;
  const type=catalog[kit.selectedStore]?.type;
  if(type&&kit[type+'s'])kit.selectedStore=kit[weaponRail(kit,type==='missile')];
}
export function weaponCount(kit,air){
  if(!kit)return 0;
  const id=kit[weaponRail(kit,air)];
  if(catalog[id].type!==(air?'missile':'bomb'))return 0;
  let count=0;
  for(const rail of firingOrder)if(kit[rail]===id)count+=remaining(kit,rail);
  return count;
}
export function weaponCode(kit,air){
  if(!kit)return air?'AIM-9':'T-47';
  const item=catalog[kit[weaponRail(kit,air)]];
  if(item.type===(air?'missile':'bomb'))return item.code;
  return air?'MSL':'BOMB';
}
export function activeWeaponLabel(kit,air,separator=' × '){
  return weaponCode(kit,air)+separator+weaponCount(kit,air);
}
export function weaponLabel(kit,air,separator=' × '){
  if(kit?.selectedStore)return activeWeaponLabel(kit,air,separator);
  const type=air?'missile':'bomb';
  let last,group=0,counts='';
  // Group identical rounds in firing order. A different pair further
  // inboard is reserve ammunition, not a second copy of the active store.
  if(kit)for(const rail of firingOrder){
    const id=kit[rail];
    if(catalog[id].type!==type)continue;
    const n=remaining(kit,rail);
    if(!n)continue;
    if(group&&last!==id){counts+=group+'+';group=0}
    group+=n;last=id;
  }
  return weaponCode(kit,air)+separator+counts+group;
}
export function manifest(kit){
  const items=[];
  for(const id of new Set([kit.tip,kit.outer,kit.inner])){
    const item=catalog[id];
    if(item.type==='empty'||item.type==='tank')continue;
    const count=Object.keys(rails).reduce((n,key)=>n+(kit[key]===id?remaining(kit,key):0),0);
    if(count)items.push(count+' '+item.code);
  }
  items.push(capacity(kit).toLocaleString('en-US')+' kg fuel');
  return items.join('   /   ');
}
export function capacity(kit,losses=0){
  return coreFuel+kit.extra*remaining(kit,'inner',losses)*.5;
}
// Feed the core and both tanks in proportion to their usable capacities.
// The final reserve stays in the fuselage. This makes the split recoverable
// from a replay's total fuel and fitted stores, even at partial fill.
function tankContents(fuel,limit){
  if(limit<=coreFuel||fuel<=criticalFuel)return 0;
  return (limit-coreFuel)*Math.min(1,(fuel-criticalFuel)/(limit-criticalFuel));
}
export function externalFuel(f){
  return f.loadout?tankContents(f.fuel,capacity(f.loadout,f.losses)):0;
}
function carried(kit,losses,key){
  const outer=catalog[kit.outer],n=remaining(kit,'outer',losses);
  // Both empty launchers remain on the aircraft after firing.
  const mounted=outer.rounds?2*outer[key]-(key==='mass'?outer.roundMass*(2*outer.rounds-n):0):n*outer[key];
  return remaining(kit,'tip',losses)*catalog[kit.tip][key]+mounted+
    remaining(kit,'inner',losses)*catalog[kit.inner][key];
}
export function weight(kit,fuel,losses=kit.rackLosses??0){
  return Math.round(carried(kit,losses,'mass')+tankContents(fuel,capacity(kit,losses)));
}
// Reference trim 1,412 kg. Response begins to drop appreciably above
// 1.9 t, with the slowest handling curve from about 3 t onward.
export function loadBand(kit){
  const mass=weight(kit,capacity(kit));
  const maximum=2*(catalog.missileHeavy.mass+catalog.bombXL.mass+catalog.tankXL.mass+catalog.tankXL.fuel);
  return {mass,maximum,level:mass>=3000?'Heavy':mass>=1900?'Elevated':mass<950?'Light':'Normal'};
}
export function survey(f){
  return f.loadout?.inner==='recon'&&remaining(f.loadout,'inner',f.losses)>0;
}
export function attach(f,m,plan){
  f.loadout=m.loadout=configure(plan,m.id,m.online);
  f.missionFuel=!!m.id&&!m.online;
  refuel(f);
}
export function refuel(f){
  f.fuel=f.fuelCapacity=capacity(f.loadout,f.losses);
  f.dry=false;
}
export function jettison(f){
  const kit=f.loadout;
  if(!kit||!kit.extra||kit.droppedAt>=0||f.grounded||f.crashed||f.losses>=2)return false;
  kit.dropPose={pos:f.pos.clone(),rot:f.rot.clone(),speed:f.speed,aoa:f.aoa,yaw:f.yaw,losses:f.losses};
  kit.droppedAt=f.time;
  consume(f,0);
  return true;
}
export function consume(f,dt){
  const kit=f.loadout,previous=f.fuel,limit=capacity(kit,f.losses);
  // A lost tank takes its own share immediately, even after the total
  // drops below internal capacity. Never charge for the same tank twice.
  if(limit<f.fuelCapacity){
    const removed=(f.fuelCapacity-limit)/(f.fuelCapacity-coreFuel);
    f.fuel-=removed*tankContents(previous,f.fuelCapacity);
  }
  f.fuelCapacity=limit;
  // Keep the scripted missions on their original endurance budget.
  const burn=f.missionFuel?f.engine*(.32+1.78*f.throttle*f.throttle+6.5*f.burner):
    fuelFlow(f.throttle,f.burner,f.g,f.engine);
  f.fuel=Math.max(0,Math.min(limit,f.fuel)-dt*burn);
  if(!f.fuel&&!f.dry){f.dry=true;f.queue.push('Out of fuel  ·  Glide to a landing')}
  // The reference jet carries 3,200 kg internally, two standard
  // tanks and two tip missiles. Count every kg of fuel exactly once.
  const stores=carried(kit,f.losses,'mass'),external=tankContents(f.fuel,limit);
  const delta=stores+f.fuel-(coreFuel+1412);
  // Bound the light end so an almost empty jet never becomes twitchy.
  f.inertia=delta/(7550+.92*Math.max(0,-delta));
  // Fuel inside the fuselage has less leverage than a wing-mounted tank.
  // Leave this continuous as each round, rack or litre is lost.
  const moment=stores+external-1412+.39*(f.fuel-external-coreFuel);
  f.controlMass=moment/(6550+.93*Math.max(0,-moment));
  f.storeDrag=carried(kit,f.losses,'drag')-1.16;
}
