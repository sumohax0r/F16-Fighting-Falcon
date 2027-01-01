import {insignia,tourProgress,tourXP,settleOrder} from './wing-tour.js';

// Local career progression. A pilot's best flying on each course counts
// once. Repeating an easy flight cannot outrank improving another skill.
const ranks=[
  ['Cadet',0],['Wingman',750],['Flight Lead',2200],['Captain',4100],
  ['Major',6100],['Wing Commander',8000],['Ace',10000]
];
const awards=[
  null,
  ['Clean departure','Command gear up within 3 seconds of liftoff.'],
  ['Below the horizon','Collect every signal without lighting up radar.'],
  ['Eyes on','Keep the aircraft in frame after the first half second of contact.'],
  ['Feather touch','Touch down at 145–175 kt with a sink rate of 3 m/s or less.'],
  ['Cold pursuit','Shoot down the drone with at most two missiles.'],
  ['Darkroom','Record without a break and keep radar exposure below 25%.'],
  ['Sea watch','Guide both bombs without losing sight of a ship for over 0.3 s.'],
  ['Ice racer','Clear every gate in 3 min 35 s or less.'],
  ['First pass','Score a direct hit on your first approach.'],
  ['Steady hand','Keep laser guidance for at least 95% of the drop.'],
  ['Dead center','Film the hatch for 6 of the final 10 s before impact. Hit with 50% precision or better.'],
  ['Keeper’s light','Bring all twelve home without a wave-off.','Two clean lifts','Pickup interrupted'],
  ['Two aboard','Catch a wire on the first approach after Kite lands.','Caught a wire on the first pass','Missed the first approach'],
  ['True voice','Record the wing rock on your first try.','Recorder intact','Route recovered from memory'],
  ['Chain of custody','Recover both halves of the log without damage to the truck.','Truck intact','Truck damaged'],
  ['Harbor guard','Get all 86 ashore without switching to shuttle boats.','Ferry docked','Shuttle rescue'],
  ['Night watch','Bring both bombers home undamaged.','Both bombers intact','Formation took damage'],
  ['Open Channel','Catch all ten packets without using Boost.','Ten packets, no Boost','Boost restored the link'],
  ['Second look','Identify the intruder and bring it down with a single missile.','First shot hit','Second shot needed'],
  ['Blackout escort','Finish with zero bomber hits. Only bomber damage counts.','Both bombers crossed unharmed','Lantern 2 crossed on three engines','After firing at Moth 2, center its missile while your shot flies. Press Fire again when ready.'],
  ['Twin strikes','Use one bomb per ship and exit undamaged.','Two deck hits, two bombs, no damage','Extra bomb used or jet damaged','Keep the ship ahead until impact. Break left after the first hit. Bank hard and pull to dodge the missile.'],
  ['Silent approach','Hit every shot, including intercepts, and take no damage.','Cargo’s approach is clear. Every shot hit. No damage.','Cargo is clear, but a shot missed or the jet took damage.','Save one round per truck. Center Inbound early and fire on green. On BREAK, bank hard and pull.'],
  ['Clean sweep','Down all four trainers and keep Finch flying.','Both jets returned','Finch ejected','Fire on Blue at first lock. If Finch takes Gold, stay within 2 NM of her until she fires.'],
  ['Cross mark','Hit within 6 m of the white cross on the first pass. Film it for 6 of the final 8 s.','First pass within 6 m · Video saved','Extra pass or more than 6 m off center','Both lids turn green. Find the white cross and keep it centered through impact, even after the video saves.'],
  ['Photo finish','Beat 3:55 with photos of gates 3, 10 and 15.','Three photos, no time penalties','Each missed photo cost 12 seconds','Level out between turns at gate 10. Aim at the board and press Photo as soon as it turns green.'],
  ['High road','Keep both transports free of hits and at least 350 m above terrain.','Mercy can help in Chapter 6 · 4 seconds per lift','Hit or low pass · Mercy needs inspection','Fire as soon as you lock each raider. Stay ahead within 3 NM and above 12,000 ft through handoff.'],
  ['Full signal','Finish all three scans without a dropout or damage.','Clean tape · Early warning at Port Alder','Broken signal or damage taken','Circle back before pressing Scan if the approach is off. Once recording, hold under 25° of bank to 0.9 NM.'],
  ['Pilot light','Bring the pilot boat through with 3/3 hull.','Pilot and log safe · Hull 3/3','Log saved · Boat needs repairs','Silence the shore gun before its third launch. Fire on green at each buoy, then cross low ahead of the pennant to restore sight.'],
  ['Safe passage','Keep the book truck at 3/3 HP.','Dry charts · Search 180 m farther each side in Chapter 11','Book saved · Charts soaked','Destroy the launcher before its third rocket leaves. Climb to 5,000 ft and fire on green at both raiders.'],
  ['Matching pair','Scan the patrol and read the runner’s serial. Neither you nor the patrol can take a hit.','V-41 and PA-417 confirmed. Clean defense earns an early warning in Chapter 7.','PA-417 confirmed. A missed Scan or a hit cost the early warning.','Scan before the turn. Bank and pull to dodge. After Photo, stay behind within 0.8 NM for 6 s and press Read.'],
  ['Ice lift','Keep Rescue Six free of hits through the lift.','Ice crew delays enemy reloads by 24 s in Chapter 10','Rescue Six hit · No jamming in Chapter 10','Turn toward Raider 2 as soon as Raider 1 falls. Fire on lock before it can launch at Rescue Six.'],
  ['Salute','Answer Lev first and keep him unhurt. For the last 8 seconds before he crosses, fly west within 1.5 NM and 1,000 ft of his altitude.','First reply correct · Lev unharmed · 8 s in formation','Wrong reply, Lev hit or formation too short','Answer the double dip. After the fight, match Lev’s descent to 7,700 ft and hold formation through the crossing.'],
  ['Guiding light','Keep Kite clear of hits. Guide her for 16 km, including 8.5 km from the turn. Cross less than 1.5 NM ahead.','Kite can fly cover in Chapter 13.','Kite made it home but can’t fly cover in Chapter 13.','Destroy the SAM before Kite reaches 2 NM. Lead by 1 NM at 220 kt. Line up on 36 and level your wings.'],
  ['Steady current','Skip Direct. Link the grid before firing on West.','Ward stayed powered · Chapter 12 uploads take 17 s less each','Direct put the ward on batteries until you restored power.','Climb above 9,000 ft at Grid link. Keep the feeder and North station in sight for 8 seconds before turning to West.'],
  ['Storm cover','Allow one hit across both boats. Keep Mercy and your jet undamaged.','One hull hit · Mercy and jet unharmed','Extra hull hit or aircraft damage','Sink the first gunboat before it fires. Cross at 355 kt to beat the reload. Shells already in flight still hit.'],
  ['Surveyor','Record at least 135 of 150 frames (90%) on each bank.','Both banks reached 90% · Signal the second gate early in Chapter 14','One or both banks fell short of 90% · No early signal','Fly level at 600 ft under 440 kt. Below 90%, turn back over gaps before pressing Accept.'],
  ['Clear carrier','Keep your jet undamaged through both uploads and the last incoming shot.','West and East received · Jet intact','West and East received · Jet hit','Turn through the angle shown during a scan. On launch, bank and pull even at 100%. Both stations save your progress.'],
  ['Deck guard','Protect Vey’s helicopter and the deck through touchdown. Neither can take a hit.','Both unharmed · Fighter cover earned for Chapter 15','Deck or helicopter hit · No cover earned here','Turn east after the first skimmer. Stop the raiders before they fire on Vey. Save one missile for the last skimmer to the west.'],
  ['Full manifest','Bring all 86 ashore with the hull at 3/3. A rescue intercept keeps it intact.','Kite flies cover in Chapter 15. The first enemy shot comes 7.5 seconds later.','Hull damaged. No extra time before enemy fire in Chapter 15.','Hit guns and patrols before launch. Hold each lamp ahead for four seconds with wings level.'],
  ['Home field','Keep Mercy clear of hits. Stop on runway 36 with no jet damage or gear failure.','Mercy unharmed · Jet and gear intact','Mercy took a hit or your jet needs repairs.','Fire on lock to protect Mercy. Bank and pull on missile warning. Too high over 36? Climb and rejoin from the south.']
];
const ids=awards.map((_,id)=>id).slice(1);
const legacy=ids.filter(id=>id<=19);
const retryTips=[
  '',
  'Build speed on the runway, then fly a shallow climb so the jet keeps accelerating.',
  'Watch the white preview marker. Set up the turn before reaching the amber diamond.',
  'Close the gap first. Ease off the throttle as the aircraft fills the camera.',
  'Line up well before the threshold. Use a brief nose-up input to soften touchdown.',
  'Brake before a tight bend. Save a missile for a straight near the end of the pass.',
  'Roll level before recording. Wait until the dish is centered to start the camera.',
  'After the first impact, bank left and descend before the second radar sweep.',
  'Build speed on the straights and brake early enough to cross each gate near its center.',
  'Center the spinning dish, then wait for the green release cue. The bomb cannot turn.',
  'Move the sight with the ship after release. Keep the bridge under the crosshair.',
  'Build airspeed before the climb. Once the sensor opens, look for the striped roof hatch.',
  'Keep the rooftop lamp in sight. Turn back toward Mercy before the next pickup.',
  'Stay close to Kite until she lands. Lower your gear early and line up with the deck.',
  'Watch for the wing rock. The pilot who answers is the one you need to protect.',
  'Stay near the truck through each crossing. Rejoin it after a break in the link.',
  'Turn back toward the pier after each intercept. The passengers need cover until the last group lands.',
  'Stay between the bombers and the nearest threat. A long chase leaves the trailing crew exposed.',
  'Stay low until you clear the cables, then climb over the bridge. After a miss, use Boost below 800 ft over the river within 12 seconds.',
  'Watch both tracks before firing. Keep the survey aircraft clear of your shot.'
];
const eligible=m=>!m.online&&Number.isInteger(m.id)&&!!awards[m.id];
const unit=n=>Math.min(1,Math.max(0,n));
const number=n=>Number.isFinite(n)?Math.max(0,n):0;
// Frame intervals that add up to 3 s can fall on either side of an
// exact half point. Quantize only the final conversion, never the samples.
const scoreInt=n=>Math.round(n+1e-7);
const points=n=>n.toLocaleString('en-US');
const grade=score=>score>=950?'S':score>=840?'A':score>=700?'B':'C';
const states=new WeakMap();
function state(m){
  let s=states.get(m);
  if(!s){
    s={risk:0,peak:0,gearTime:0,acquired:false,breaks:0,guidanceLoss:0};
    states.set(m,s);
  }
  return s;
}

// A few accumulated scalars per live mission. Never attach career data
// to the recorder, multiplayer payloads or analytics.
export function sampleSortie(f,m,dt){
  if(!eligible(m)||f.failure||dt<=0)return;
  const s=state(m);
  if(s.closed)return;
  if(!f.grounded&&(f.stall>.24||f.strain>.61||f.load>1||f.flameout))s.risk+=dt;
  if(m.exposure>s.peak)s.peak=m.exposure;
  if(m.id===1&&!f.grounded&&f.gearTarget&&!s.retracted)s.gearTime+=dt;
  if(m.id===1&&!f.gearTarget)s.retracted=true;
  if(m.id===3){
    if(m.silhouette&&!s.silhouette){s.silhouette=true;s.acquired=false}
    if(m.lock>=.5)s.acquired=true;
    else if(s.acquired&&!m.lock){s.breaks++;s.acquired=false}
  }
  if(m.id===7&&m.bomb?.lost>s.guidanceLoss)s.guidanceLoss=m.bomb.lost;
  if(m.done)s.closed=true;
}

// Each mission pays for a different skill. Keep the measured result
// alongside the goal so a missed ribbon always suggests a concrete retry.
function skill(f,m,s){
  // The sortie owns the outcome. A recovery saves the objective and
  // 210 skill points. A clean run unlocks the remaining 140 and ribbon.
  if(m.id>=12){
    const [,,success,recovery]=awards[m.id];
    const clean=m.storyFlight?.clean===true;
    return clean?[1,true,success]:[.6,false,recovery];
  }
  const peak=Math.max(s.peak,number(m.peakExposure),number(m.exposure));
  switch(m.id){
    case 1:{
      const delay=s.gearTime;
      return [unit(1-(delay-1)/8),s.retracted&&delay<=3+1e-6,'Gear up in '+delay.toFixed(1)+' s'];
    }
    case 2:return [unit(1-peak),peak===0,'Peak radar '+Math.ceil(peak*100)+'%'];
    case 3:return [1/(1+.45*s.breaks),!s.breaks,'Contact breaks '+s.breaks];
    case 4:{
      const sink=number(f.landRate),speed=number(f.landSpeed)*1.943844;
      const band=Math.max(0,145-speed,speed-175);
      return [unit(1-Math.max(0,sink-1.5)/9-band/60),sink<=3&&band===0,
        Math.round(speed)+' kt · '+sink.toFixed(1)+' m/s sink'];
    }
    case 5:{
      const shots=number(m.shots),kill=m.droneKill&&shots>0;
      return [kill?unit(1-.1*(shots-1)-.25*peak):0,kill&&shots<=2,
        (kill?shots+' missile'+(shots===1?'':'s'):'No missile kill')+' · '+Math.ceil(peak*100)+'% radar'];
    }
    case 6:{
      const lost=number(m.frameLosses);
      return [unit(1-.18*lost-.6*peak),!lost&&peak<.25,
        'Recording breaks '+lost+' · '+Math.floor(peak*100)+'% radar'];
    }
    case 7:{
      const lost=Math.max(s.guidanceLoss,number(m.guidanceLoss));
      return [unit(1-lost/2),lost<=.3+1e-6,'Longest guidance gap '+lost.toFixed(2)+' s'];
    }
    case 8:{
      const seconds=number(f.time);
      return [unit((235-seconds)/35),seconds<=215,
        Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')+' · Target 3:35'];
    }
    default:{
      const a=m.strike||{},accuracy=unit(number(a.precision)),tracked=unit(number(a.guidance));
      const passes=number(a.passes),first=passes===1&&!a.misses;
      if(m.id===9)return [unit(.7*accuracy+(first?.3:.1)),a.hits>0&&first,
        'Approaches '+passes+' · '+Math.floor(accuracy*100)+'% precision'];
      if(m.id===10)return [.6*tracked+.4*accuracy,a.hits>0&&tracked>=.95,
        Math.floor(tracked*100)+'% laser guidance'];
      const evidence=unit(number(a.evidence));
      return [.65*accuracy+.35*evidence,a.hits>0&&accuracy>=.5&&evidence>=1,
        Math.floor(accuracy*100)+'% precision · '+(Math.floor(evidence*60)/10).toFixed(1)+' / 6 s filmed'];
    }
  }
}

function best(settings,id){
  const saved=settings.career?.[id];
  // Existing clear times are proof of completion, never proof of a
  // particular grade or a ribbon on the new course.
  const score=Math.min(1000,Math.floor(number(saved?.score)));
  const ribbon=score>=400&&saved?.ribbon===true;
  const credit=score>=400?score:settings.records?.[id]?400:0;
  return {score:score>=400?score:0,ribbon,xp:credit+(ribbon?100:0)};
}
export function careerSummary(settings){
  let xp=tourXP(settings),ribbons=0;
  for(const id of ids){
    const record=best(settings,id);
    xp+=record.xp;
    if(record.ribbon)ribbons++;
  }
  let level=0;
  while(ranks[level+1]?.[1]<=xp)level++;
  const [rank,base]=ranks[level],next=ranks[level+1];
  return {xp,ribbons,level,rank,base,next:next?.[0],remaining:next?next[1]-xp:0};
}

function ribbon(id,earned){
  // Reuse the existing palette across boards, with distinct colors within each.
  const color=id<=19?id:id<=25?id-18:id-25;
  return '<i aria-hidden="true" class="pilotRibbon ribbon'+color+(earned?' awarded':'')+'"></i>';
}
// The insignia grows a pair of feathers, then a diamond, at each
// promotion. Use paths instead of an external font or a sprite sheet.
function wings(level){
  const feathers=['M0 3h17v3H4z','M5 7h12v3H9z','M10 11h7v3h-3z'];
  const lines=feathers.slice(0,Math.min(3,level+1)).join('');
  const center=level>=3?'M22 1l4 7-4 7-4-7z':'M22 4l3 4-3 4-3-4z';
  const marks=level>=4?'M10 1h7v1h-7zM27 1h7v1h-7z':'';
  const tips=level>=5?'M11 15h6v1h-6zM27 15h6v1h-6z':'';
  const crown=level===6?'M18 0l1.5 2L18 4l-1.5-2zM26 0l1.5 2L26 4l-1.5-2z':'';
  return '<svg class="pilotWings" aria-hidden="true" viewBox="0 0 44 16" fill="currentColor">'+
    '<path d="'+lines+'"/><path transform="translate(44) scale(-1 1)" d="'+lines+'"/>'+
    '<path d="'+center+marks+tips+crown+'"/></svg>';
}
function progress(c){
  const step=c.xp-c.base;
  return '<progress aria-label="Progress to '+(c.next||'Ace')+'" value="'+(c.next?step:1)+
    '" max="'+(c.next?step+c.remaining:1)+'"></progress>';
}
export function pilotStrip(settings){
  const c=careerSummary(settings),pairs=insignia(settings);
  return '<div><b>'+wings(c.level)+c.rank+'</b><span>'+points(c.xp)+' XP</span></div>'+
    progress(c)+'<div><span>'+(c.next?points(c.remaining)+' XP to '+c.next:'Top rank reached')+
    '</span>'+(pairs.length?'<span title="'+pairs.join(' · ')+'">✦ '+pairs.length+' / 7</span>':'')+'</div>';
}
export function careerHeader(settings,campaign=[]){
  const c=careerSummary(settings);
  // Saved legacy clears keep their XP. Only the courses on this board
  // count toward its completion and ribbon totals.
  const board=campaign.length?campaign:legacy;
  const ribbons=board.filter(id=>best(settings,id).ribbon).length;
  const complete=campaign.length>0&&board.every(id=>best(settings,id).xp);
  const completion=board.some(id=>id>=26)?'Campaign complete':
    board.some(id=>id>=20)?'All missions clear':'Northstar complete';
  return '<div class="pilotCareer" title="Rank counts your best score on each course plus 100 XP per ribbon and Wing Tour star.">'+
    '<div><b>'+wings(c.level)+c.rank+'</b><span>'+points(c.xp)+' XP</span></div>'+
    progress(c)+'<div><span>'+(complete?completion:c.next?points(c.remaining)+' to '+c.next:'Top rank')+
    '</span><span>'+ribbons+' / '+board.length+' ribbons</span></div>'+
    (campaign.includes(21)?tourProgress(settings,true):'')+'</div>';
}
export function sortieBadge(id,settings){
  if(!awards[id])return '';
  const b=best(settings,id);
  if(!b.score)return '';
  const letter=grade(b.score);
  return '<span class="pilotBadge" aria-label="Grade '+letter+(b.ribbon?', '+awards[id][0]+' ribbon':'')+
    '">'+(b.ribbon?ribbon(id,true):'')+'<b>'+letter+'</b></span>';
}
export function briefingReward(id,settings){
  if(!awards[id])return '';
  const [title,goal]=awards[id],b=best(settings,id);
  return '<div class="pilotGoal">'+ribbon(id,b.ribbon)+'<div><b>'+title+' · '+
    (b.ribbon?'Ribbon earned':'Optional +100 XP')+'</b><span>'+goal+'</span>'+
    (b.score?'<small>Best '+grade(b.score)+' · '+points(b.score)+' / 1,000</small>':'')+'</div></div>';
}

function breakdown(label,value,limit){
  return '<span>'+label+' <b>'+value+'</b> / '+limit+'</span>';
}

// Return one stable debrief even if the menu is reopened. A lost sortie
// pays no XP. A better score and a first ribbon pay independently so a
// previously mastered course is still worth flying for the special goal.
export function settleSortie(f,m,settings){
  if(!eligible(m))return '';
  const id=m.id,s=state(m),[title,goal]=awards[id];
  if(s.report)return s.report;
  const prior=best(settings,id);
  if(!m.done||f.failure||f.crashed){
    return '<div class="pilotRetry"><b>Next attempt</b><span>'+
      (prior.score?'Best '+grade(prior.score)+' · '+points(prior.score)+' pts':'')+
      '</span><small>'+(awards[id][4]??retryTips[id])+'</small></div>';
  }
  const before=careerSummary(settings);
  const [fraction,earned,measure]=skill(f,m,s);
  const wear=number(f.damage)*250+Math.min(70,number(f.panels)*12)+(f.gearFailure?80:0);
  const control=Math.max(0,250-scoreInt(wear+s.risk*18));
  const precision=scoreInt(fraction*350),score=400+control+precision;
  if(!settings.career||typeof settings.career!=='object'||Array.isArray(settings.career))settings.career={};
  settings.career[id]={score:Math.max(prior.score,score),ribbon:prior.ribbon||!!earned};
  const order=settleOrder(m,settings);
  const now=careerSummary(settings),gain=now.xp-before.xp;
  const promoted=now.level>before.level;
  const first=earned&&!prior.ribbon;
  const change=score>prior.score?(prior.score?'New best +'+(score-prior.score):'First score'):'Best '+points(prior.score);
  const next=now.next?points(now.remaining)+' XP to '+now.next:'Top rank reached';
  const result=first?'Ribbon earned +100 XP':earned?'Ribbon retained':'Ribbon challenge';
  const retry=!earned?goal:control<250?'Avoid damage, stalls and overload to improve handling.':
    !gain&&score<1000?'Improve your best score to earn more XP.':'';
  s.report='<section class="pilotDebrief" aria-label="Pilot evaluation">'+
    '<div class="pilotSummary"><div class="pilotGrade" aria-label="Grade '+grade(score)+'">'+grade(score)+'</div>'+
    '<div class="pilotScore"><b>'+points(score)+' <small>/ 1,000</small></b><span>'+change+'</span></div>'+
    '<div class="pilotRank"><b>'+wings(now.level)+(promoted?'Promoted · ':'')+now.rank+'</b><span>'+
      (gain?'+'+points(gain)+' XP · ':'')+next+'</span>'+progress(now)+'</div></div>'+
    '<div class="pilotParts">'+breakdown('Objective',400,400)+breakdown('Handling',control,250)+breakdown('Skill',precision,350)+'</div>'+
    '<div class="pilotGoal'+(first?' firstRibbon':'')+'">'+ribbon(id,earned)+'<div>'+
      '<b>'+title+' · '+result+'</b><span>'+measure+'</span>'+(retry?'<small>'+retry+'</small>':'')+
    '</div></div>'+order+'</section>';
  return s.report;
}
