// Pick one secondary objective before launch. Each has a permanent star,
// independent of the normal clear, time, grade and ribbon. Only the best
// difficulty is kept, so flying the same order can't farm rank.
import {difficultyNames} from './difficulty.js';
import {NM} from './flight.js';
import {clock} from './story-tools.js';

const orders={
  21:[
    ['channel','Channel sweep','After the second hit, pass within 0.35 NM of the channel buoy below 1,200 ft. Skip the detour if time runs short.'],
    ['silent','Cold approach','Break two SAM scans before launch. Turn through the angle shown each time. The tug can then jam the battery for your second run.']
  ],
  20:[
    ['guard','Close guard','After the left turn, spend 30 seconds within 0.65 NM of Lantern Two. Break away to evade, then rejoin to resume the count.'],
    ['ambush','Ambush','Down Moth One before Moth Two arrives at 0:48. Close during the turn and fire at first lock.']
  ],
  22:[
    ['shield','Missile shield','Shoot down an inbound missile. Let a scan finish and face the launcher. Break away if the shot closes too fast.'],
    ['pair','Two rounds','Spend just two missiles, one per truck. Turn during scans or evade incoming missiles. Firing in defense costs the star.']
  ],
  23:[
    ['screen','Screen Finch','Protect Finch while she downs Gold. Take Red first, fire on Blue at first lock and stay within 2 NM until she shoots.'],
    ['rear','Rear guard','Let Red pass for Finch to shoot. Take Blue, then hunt the far pair yourself. Keep Finch flying.']
  ],
  24:[
    ['film','Long exposure','Film the cross for 7.5 of the final 8 seconds on the successful drop. Keep tracking after the six-second save.'],
    ['drift','Reverse drift','Hit within 4 m. The sight changes drift direction with 8 seconds left. Watch the cross and reverse your correction.']
  ],
  18:[
    ['relay','Weather report','At windows 2, 7 and 9, stay in range for 1.5 seconds after the packet fills. Slow down early. The regular packet stays safe.'],
    ['express','Urgent relay','Finish within 3:45. Build speed on the straights. Use Boost promptly after a miss to save time.']
  ],
  25:[
    ['survey','River survey','Take two extra photos at gates 5 and 12. Roll level early. Missing these costs the star but adds no time.'],
    ['sprint','Sprint finish','Beat 3:45 including photo penalties. Brake before bends and accelerate as soon as you clear each turn.']
  ]
};
const all=Object.values(orders).flat();
const level=(settings,code)=>{
  const value=settings.wingTour?.[code];
  return Number.isInteger(value)&&value>=0&&value<difficultyNames.length?value:-1;
};
const picked=(settings,id)=>orders[id]?.find(([code])=>code===settings?.wingOrders?.[id]);
const total=settings=>all.reduce((n,[code])=>n+(level(settings,code)>=0),0);
export const tourXP=settings=>total(settings)*100;

export function tourProgress(settings,interactive=false){
  const n=total(settings);
  const medal=n>=14?'Gold':n>=7?'Silver':n>=3?'Bronze':'';
  const next=n>=14?'Tour complete':n>=7?'Gold at 14':n>=3?'Silver at 7':'Bronze at 3';
  return '<div class="tourProgress"><span><i aria-hidden="true" class="tourMedal '+medal+'">★</i>'+
    'Wing tour · '+n+' / '+all.length+'</span><span>'+(medal?medal+' · ':'')+next+'</span>'+
    (interactive?'<button class="tourLink" data-go="tour" aria-label="View Wing Tour challenges and insignia">›</button>':'')+'</div>';
}
export function orderSummary(id,settings){
  if(!orders[id])return '';
  return '<div class="tourSummary">'+orders[id].map(([code,title])=>
    '<span>'+(level(settings,code)>=0?'★':'☆')+' '+title+'</span>').join('')+'</div>';
}

function orderHint(id,settings){
  const entry=picked(settings,id);
  if(!entry)return 'Choose one extra objective for a star and 100 XP. You can still finish the mission if you miss it.';
  const [code,,goal]=entry,tier=level(settings,code);
  const pair=tier<0&&level(settings,partner(code))>=0?' Earn the '+pairFor(code)[0]+' insignia.':'';
  return (tier<0?'First star +100 XP':'★ Best · '+difficultyNames[tier])+' · '+goal+pair;
}
export function orderPicker(id,settings){
  if(!orders[id])return '';
  const chosen=picked(settings,id);
  return '<div class="tourOrder"><label for="wingOrder">Wing tour</label>'+
    '<select id="wingOrder" aria-describedby="orderHint"><option value="">No extra order</option>'+
    orders[id].map(([code,title])=>'<option value="'+code+'"'+(code===chosen?.[0]?' selected':'')+'>'+
      (level(settings,code)>=0?'★ ':'')+title+'</option>').join('')+'</select>'+
    '<span id="orderHint" aria-live="polite">'+orderHint(id,settings)+'</span></div>';
}
export function bindOrder(id,settings,select,save){
  const field=document.getElementById('wingOrder');
  if(!field)return;
  field.onchange=()=>{
    settings.wingOrders={...settings.wingOrders,[id]:field.value};
    document.getElementById('orderHint').textContent=orderHint(id,settings);
    select();save();
  };
}

export function prepareOrder(m,settings){
  const entry=picked(settings,m.id);
  if(entry)m.order={code:entry[0],title:entry[1],progress:0,line:'',met:false,missed:false};
}

// These cues share the small radar strip. Mission prompts, safety warnings
// and recorded radio calls always retain their own channels.
export function tickOrder(f,m,dt){
  const o=m.order,s=m.storyFlight;
  if(o.missed||o.met||f.failure||f.crashed)return;
  let line='',met=false,missed=false;
  switch(o.code){
    case 'channel':
      met=s.pass;
      line='Buoy below 1,200 ft';
      break;
    case 'silent':
      missed=!s.batteries[0].ammo;
      line='Break scans · '+(s.breaks||0)+'/2';
      met=s.breaks===2&&!missed;
      break;
    case 'guard':
      if(f.time>34&&f.pos.distanceTo(s.two.pos)<=.65*NM)o.progress+=Math.min(dt,f.time-34);
      met=o.progress>=30-1e-8;
      missed=!met&&o.progress+86-f.time<30-1e-8;
      line='≤0.65 NM · '+Math.floor(o.progress)+'/30 s';
      break;
    case 'ambush':
      missed=f.time>=s.raids[1].at;
      met=!missed&&s.raids[0].jet.down;
      line='Down One · '+clock(s.raids[1].at-f.time);
      break;
    case 'shield':
      met=s.intercepts>0;
      line='Intercept inbound';
      break;
    case 'pair':
      missed=m.shots>2||s.intercepts>0||s.misses>0||m.rockets.some(r=>r.track.hostile);
      met=!missed&&s.sites.every(site=>site.dead);
      line='Trucks only · '+m.shots+'/2';
      break;
    case 'screen':
    case 'rear':{
      const rear=o.code==='rear',name=rear?'Red':'Gold';
      missed=s.finch.hidden||s.role&&s.role!==(rear?'cover':'attack')||
        !s.finch.rounds&&!s.flights.some(a=>a.victim===s.jets[rear?0:2])&&s.finchKill!==name;
      met=!missed&&m.done&&s.finchKill===name;
      line=s.finchKill===name?'Protect Finch':rear&&!s.role?'Let Red pass':'Finch takes '+name;
      break;
    }
    case 'film':
      line='Film '+(Math.floor((m.strike.filmed||0)*10)/10).toFixed(1)+'/7.5 s';
      met=m.strike.hits&&m.strike.filmed>=7.5-1e-8;
      missed=m.strike.hits&&!met;
      break;
    case 'drift':
      line=m.bomb&&m.strike.impactIn<=8?'Drift reversed':'Reverse at 8 s · 4 m';
      met=m.strike.hits&&m.strike.precision>=1-4/12;
      missed=m.strike.hits&&!met;
      break;
    case 'relay':
      met=o.progress===3;
      missed=m.index>=[2,7,9][o.progress];
      line=s.extra>0?'Hold '+(Math.ceil(s.extra*10)/10).toFixed(1)+' s':'Weather '+o.progress+'/3 · W'+[2,7,9][o.progress];
      break;
    case 'survey':
      met=o.progress===2;
      missed=m.index>=[5,12][o.progress];
      line='Survey '+o.progress+'/2 · G'+[5,12][o.progress];
      break;
    case 'express':
    case 'sprint':{
      const remaining=225-f.time-(s.penalty||0);
      line='Tour · '+clock(remaining);
      missed=o.code==='sprint'?remaining<=0:remaining<0;
      met=m.done&&!missed;
      break;
    }
  }
  o.met=!!met;o.missed=!met&&!!(missed||m.done);
  o.line=o.met?'★ '+o.title+' · Met':o.missed?'☆ '+o.title+' · Missed':'☆ '+line;
}

// Called inside the same one-shot settlement as the normal ribbon.
export function settleOrder(m,settings){
  const pair=orders[m.id];
  if(!pair)return '';
  const order=m.order;
  const entry=pair.find(([code])=>code===order?.code);
  if(!entry)return '';
  const [code,name,goal]=entry,prior=level(settings,code);
  const earned=order.met&&!order.missed;
  if(earned&&m.difficulty>prior)settings.wingTour={...settings.wingTour,[code]:m.difficulty};
  const result=!earned?'Missed':prior<0?'New star +100 XP':m.difficulty>prior?'Upgraded · '+difficultyNames[m.difficulty]:'Star retained';
  const paired=earned&&level(settings,partner(code))>=0;
  const hint=!earned?goal:paired?pairFor(code)[0]+' insignia '+(prior<0?'earned.':'retained.'):
    'Pair with '+orderByCode.get(partner(code)).title+' to earn '+pairFor(code)[0]+'.';
  return '<div class="tourReport"><b>'+(earned?'★':'☆')+' '+name+' · '+result+'</b> '+hint+
    tourProgress(settings)+'</div>';
}

// Cross-train in two related skills. Completing either order opens its
// partner in the debrief. Both count in either order, even across sessions.
const pairs=[
  ['Lifeline','channel','survey'],
  ['Under the radar','silent','pair'],
  ['Cover flight','guard','screen'],
  ['First response','ambush','shield'],
  ['Against the clock','express','sprint'],
  ['Watchkeeper','film','relay'],
  ['Second pass','rear','drift']
];
const orderByCode=new Map(Object.entries(orders).flatMap(([id,entries])=>
  entries.map(([code,title])=>[code,{id:Number(id),code,title}])));
const pairFor=code=>pairs.find(([,a,b])=>a===code||b===code);
const partner=code=>{
  const [,a,b]=pairFor(code);
  return a===code?b:a;
};
export function insignia(settings){
  return pairs.filter(([,a,b])=>level(settings,a)>=0&&level(settings,b)>=0).map(([name])=>name);
}
export function nextTourOrder(id,settings,completed){
  if(!orders[id])return;
  const flown=orders[id].find(([key])=>key===completed)?.[0];
  // Prefer completing a pair over starting one. Never change a pilot's
  // previous choice until they actually accept the suggestion.
  const candidates=orders[id].map(([key])=>key);
  const queue=[
    ...(flown&&level(settings,flown)>=0?[partner(flown)]:[]),
    ...candidates.filter(key=>level(settings,partner(key))>=0),
    ...candidates,
    ...all.map(([key])=>key).filter(key=>level(settings,partner(key))>=0),
    ...all.map(([key])=>key)
  ];
  const code=queue.find(k=>level(settings,k)<0);
  if(!code)return;
  return orderByCode.get(code);
}
export function acceptOrder(settings,order){
  if(!order||!orders[order.id]?.some(([key])=>key===order.code))return false;
  settings.wingOrders={...settings.wingOrders,[order.id]:order.code};
  return true;
}

export function tourBoard(settings,missions){
  const earned=insignia(settings);
  function challenge(key){
    const {id,title}=orderByCode.get(key);
    const tier=level(settings,key);
    return '<button data-go="pickOrder" data-id="'+id+'" data-code="'+key+'">'+
      '<span aria-hidden="true">'+(tier>=0?'★':'☆')+'</span><span>'+title+'<small>'+missions[id].name+
      (tier>=0?' · '+difficultyNames[tier]:'')+'</small></span></button>';
  }
  return '<p>Choose a challenge to open its briefing. Each first success earns 100 XP. Complete both challenges in a pair to earn its insignia, in any order and across flights.</p>'+
    '<div class="tourCount">'+total(settings)+' / 14 stars <span>'+earned.length+' / 7 insignia</span></div>'+
    pairs.map(([name,a,b])=>'<section class="tourPair"><h3>'+(earned.includes(name)?'✦ ':'')+name+'</h3>'+
      challenge(a)+challenge(b)+'</section>').join('');
}
