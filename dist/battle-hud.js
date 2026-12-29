import {modes,limits,minClearance,radius,reloadTime,returnGrace} from './air-contest.js';
import {pointLimit,maxHp,bombDamage,missileDamage,basePoints} from './base-profile.js';

// The battle score, health and winner all come from the same room frame.
// A pilot can rejoin a round in progress without replaying any hit events.
const teams=['red','blue'];
const names={red:'Red',blue:'Blue'};
const bases={red:'Carrier',blue:'Airfield'};
const health=(hp,max)=>Math.round(Math.max(0,Math.min(1,hp/max))*100);

export function baseTarget(m){
  if(m.battle&&m.baseCue?.city)return m.baseCue.city.name.toUpperCase();
  return m.battle&&(m.baseMode==='bomb'||m.baseMode==='missile')?
    m.team==='red'?'AIRFIELD':'CARRIER':'';
}

export function battleWeapon(m,separator=' × '){
  if(!m.online)return '';
  if(m.battle&&m.baseMode==='bomb')return 'BOMB'+separator+(m.loadout?.bombs??0);
  return (m.battle&&m.baseMode==='missile'?'ASM':'AAM')+separator+(m.loadout?.missiles??4);
}

export function battleCue(m,compact=false){
  const bomb=m.baseMode==='bomb';
  if(!m.ready){
    if(m.loadout?.[bomb?'bombs':'missiles']===0)return 'EMPTY';
    if(m.cooldown>0)return 'WAIT '+m.cooldown.toFixed(1)+' S';
    // A projected maximum-range point above the deck is only an aim mark.
    if(m.baseCue?.y>m.target?.y+.1)return 'AIM';
  }
  const label=m.ready?(bomb?(compact?'DROP':'RELEASE'):'FIRE'):compact?'':'IMPACT';
  return (label?label+(compact?' ':'  '):'')+m.prediction.time.toFixed(1)+' S';
}

export function battleBrief(show=true,weapon='Q'){
  return '<section id="battleRules" class="battleRules"'+(show?'':' hidden')+' aria-label="Base defense rules">'+
    '<h3>Base defense</h3><p>Destroy the other base or reach <strong>'+pointLimit+' points</strong> first.</p>'+
    '<div class="battleScoring"><span><b>+1</b> Enemy jet</span><span><b>+'+basePoints+'</b> Direct bomb hit</span>'+
    '<span><b>'+maxHp/bombDamage+'</b> Bombs destroy a base</span></div>'+
    '<p><strong>Red</strong> defends the carrier. <strong>Blue</strong> defends North Coast. '+
    'Use <kbd>'+weapon+'</kbd> to switch between dogfighting, bombing and base missiles. '+
    bombDamage/missileDamage+' missile hits do as much damage as one bomb. Stop at your own base to rearm. Each weapon mounts separately over five seconds.</p></section>';
}

export function contestBrief(mode,show=true,fire='Space'){
  const goal=mode==='hill'?'Hold the zone for <strong>'+limits.hill+' seconds</strong> in total.':
    'First team to shoot down <strong>'+limits.dogfight+' enemy jets</strong> wins.';
  const hint=mode==='hill'?'Fly within '+radius/1000+' km of the waypoint and at least '+minClearance+
    ' m above terrain. The clock stops while both teams are inside. Kills clear the zone but earn no time.':
    'Center an enemy jet within 5.2 km and wait for lock. Use <kbd>'+fire+'</kbd> to launch. Crashes score nothing.';
  return '<section id="'+mode+'Rules" class="battleRules"'+(show?'':' hidden')+'><h3>'+modes[mode]+
    '</h3><p>'+goal+'</p><p>'+hint+' Pilots return airborne with '+returnGrace+' seconds of protection. '+
    'Choose Engage to end it early.'+(mode==='hill'?' Protected jets do not count in the zone.':'')+
    ' Empty racks reload in '+reloadTime+' seconds.</p></section>';
}

export function battleResult(battle,scores,team){
  const {winner,reason}=battle;
  if(!teams.includes(winner))return null;
  const defeated=winner==='red'?'blue':'red';
  return {
    winner,
    title:teams.includes(team)?winner===team?'Victory':'Defeat':names[winner]+' wins',
    detail:battle.mode==='hill'?names[winner]+' held the zone for '+battle.limit+' seconds':
      battle.mode==='dogfight'?names[winner]+' shot down '+battle.limit+' enemy jets':
      reason==='base'?names[defeated]+' '+bases[defeated].toLowerCase()+' destroyed':
      names[winner]+' reached '+(battle.limit||pointLimit)+' points',
    score:'Red '+scores.red+'  /  Blue '+scores.blue
  };
}

function mount(flight,mode){
  const duel=flight.querySelector('#duel'),task=duel.parentElement;
  const row=document.createElement('div'),outcome=document.createElement('div');
  row.className=mode?'contestStatus':'baseHealth';
  const gauges={};
  if(!mode)for(const team of teams){
    const side=document.createElement('div'),count=document.createElement('b');
    const bar=document.createElement('div'),fill=document.createElement('div');
    side.className=team;
    side.append(bases[team],count,bar);bar.append(fill);row.append(side);
    gauges[team]={side,count,fill};
  }
  duel.after(row);
  const title=document.createElement('strong'),reason=document.createElement('div'),score=document.createElement('div');
  outcome.className='battleOutcome';outcome.setAttribute('role','status');
  outcome.hidden=true;
  outcome.append(title,reason,score);
  flight.append(outcome);
  flight.classList.add('baseBattle');
  // Let the chat follow a wrapped mission cue without measuring layout
  // on a frame tick or letting messages cover the health of either base.
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(([entry])=>{
    if(entry.contentRect.height>0)flight.style.setProperty('--battle-height',Math.ceil(entry.contentRect.height)+'px');
  }):null;
  observer?.observe(task);
  return {duel,row,mode,gauges,title,reason,score,outcome,remove(){
    observer?.disconnect();
    flight.style.removeProperty('--battle-height');
    flight.classList.remove('baseBattle');
    duel.setAttribute('aria-label','Team kills');
    duel.querySelector('i').textContent='VS';
    row.remove();outcome.remove();
  }};
}

const panels=new WeakMap();
export function updateBattleHud(flight,m){
  const battle=m.online&&(m.battle||m.contest);
  let panel=panels.get(flight);
  if(!battle||!m.scores){
    if(panel){panel.remove();panels.delete(flight)}
    return;
  }
  if(panel&&panel.mode!==battle.mode){panel.remove();panel=null}
  if(!panel){
    panel=mount(flight,battle.mode);
    panels.set(flight,panel);
  }
  const limit=battle.limit||pointLimit;
  if(panel.limit!==limit){
    panel.limit=limit;
    panel.duel.setAttribute('aria-label',battle.mode?modes[battle.mode]+', first to '+limit:
      'Team points, first to '+limit+' or destroy the opposing base');
    panel.duel.querySelector('i').textContent='TO\n'+limit;
  }
  if(battle.mode){
    const control=battle.control;
    const line=battle.mode==='hill'?'Zone · '+(names[control]||control)+' · '+m.hillCue:
      'Team Dogfight · First to '+limit;
    if(panel.row.textContent!==line){
      panel.row.textContent=line;
      panel.row.dataset.control=control||'';
    }
  }else for(const team of teams){
    const gauge=panel.gauges[team],value=health(battle.hp[team],battle.maxHp||maxHp);
    if(value===gauge.value)continue;
    gauge.value=value;
    gauge.count.textContent=value+'%';
    gauge.fill.style.transform='scaleX('+value/100+')';
    gauge.side.classList.toggle('critical',value<=25);
    gauge.side.setAttribute('aria-label',names[team]+' '+bases[team]+' health '+value+'%');
  }
  if(!battle.winner){panel.outcome.hidden=true;return}
  if(!panel.outcome.hidden)return;
  const result=battleResult(battle,m.scores,m.team);
  if(!result)return;
  panel.outcome.dataset.winner=result.winner;
  panel.title.textContent=result.title;
  panel.reason.textContent=result.detail;
  panel.score.textContent=result.score+(battle.mode==='hill'&&m.holdSeconds!=null?
    '\nYou held '+m.holdSeconds+' s · '+m.kills+(m.kills===1?' kill':' kills'):'');
  panel.outcome.hidden=false;
}
