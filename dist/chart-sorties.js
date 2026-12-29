import {baseTarget} from './battle-hud.js';
import {FT} from './flight.js';
import whitewater from './whitewater.js';

// Copy positions so labelling an actor never changes its steering or lock.
const mark=({x,y,z},label,kind='waypoint')=>({x,y,z,label:label.toUpperCase(),kind});
const same=(a,b)=>a&&b&&a.x===b.x&&a.z===b.z;
const fromFrame=([x,y,z])=>({x,y,z});
const gates=['TIDE','INLET','ELBOW','SPIRE','PASS','NORTH'];
const labels={
  4:['RWY 36'],
  6:['CLIMB','DISH','RIDGE','BAY','RELAY A','RELAY B','EXIT'],
  12:['BELL STATION','WEST RIDGE','HAVEN','BELL STATION','WEST RIDGE','INLET'],
  13:['PATROL','HOLD','FINAL','CARRIER'],
  15:['RENDEZVOUS','WIRES','BRIDGE'],
  16:['FERRY','CHANNEL','BERTH'],
  17:['JOIN','TURN RIGHT','030°','EXIT'],
  19:['JOIN','INTERCEPT','BOUNDARY'],
  20:['JOIN','TURN LEFT','342°','SAFE LINE'],
  21:['TENDER','SUPPLY SHIP','EXIT'],
  22:['COAST','RUNWAY']
};

function planned(m,p,i){
  const n=i+1;
  if(m.id===2)return mark(p,String(n).padStart(2,'0')+' '+gates[i]);
  if(m.id===7)return mark(p,'JAMMER '+n,'target');
  if(m.id===8)return mark(p,'PASS '+n);
  if(m.id===13&&i===3&&m.storyFlight?.divert)return mark(p,'RWY 36');
  if(m.id===18)return mark(p,'WINDOW '+n);
  if(m.id===25)return mark(p,'GATE '+n+(whitewater.spec.boards.includes(n)?' · PHOTO':''));
  if(m.strike){
    const exit=m.path.length-1;
    if(i===exit-1)return mark(p,m.strike.plan.label,'target');
    const altitude=Math.round(p.y*FT).toLocaleString('en-US')+' FT';
    if(m.id===24){
      const step=i===exit?'EXIT':i===1?'SIGHT':p.y===m.strike.altitude?'RETRY':'CLIMB';
      return mark(p,step+' '+altitude);
    }
    return mark(p,i===exit?'EXIT':altitude);
  }
  // The second truck's location is on the briefing route. Show a target
  // symbol there only after its radar appears in flight.
  const battery=m.id===22&&!m.storyFlight?.sites?.[i]?.actor?.hidden;
  const target=battery||m.id===21&&i<2||m.id===6&&[1,4,5].includes(i);
  return mark(p,labels[m.id]?.[i]||'WP '+n,target?'target':'waypoint');
}

function online(m,points,contacts){
  const actors=m.networkFrame?.actors||[],objective=baseTarget(m);
  const own=actors.find(a=>a.id===m.playerId);
  const selected=!objective&&m.target&&actors.find(a=>a.id===m.targetId);
  const visible=a=>a.alive&&!a.hidden&&a!==own&&a.kind!=='missile'&&a.kind!=='tracer';
  if(m.target&&(!selected||visible(selected)))
    points.push(mark(m.target,objective||selected?.name?.slice(0,16)||'CONTACT','target'));
  // Match the flight HUD's identification and display ranges. A selected
  // pilot already has a callsign on the lock cue, even on a distant intercept.
  if(own)for(const a of actors){
    if(!visible(a)||a===selected)continue;
    const [x,y,z]=a.pos;
    const range=Math.hypot(x-own.pos[0],y-own.pos[1],z-own.pos[2]);
    if(range>20000)continue;
    const ally=a.team===(m.team||own.team);
    const name=range<3600&&a.name?.slice(0,13);
    contacts.push(mark({x,y,z},name||(ally?'ALLY':'CONTACT'),ally?'friendly':'target'));
  }
  if(m.contest?.center)contacts.push(mark(fromFrame(m.contest.center),'CAPTURE ZONE'));
}

function practice(m,points,contacts){
  // In manual aim the passive surface marker remains on the chart even
  // though the sight has no target. The other practice contact stays visible.
  const selected=m.target||(m.freeAim?m.lead:null);
  const air=m.air&&!m.freeAim,site=m.surfaceLabel||'SITE';
  if(selected)points.push(mark(selected,air?'JET':site,'target'));
  const jet=m.foe?.pos||(!air&&!m.freeAim?m.lead:null);
  const surface=m.site?.disabled?null:m.site?.aim||(air?m.lead:null);
  if(m.foes){
    for(const other of m.foes)if(!same(other.pos,selected))contacts.push(mark(other.pos,'JET','target'));
  }else if(jet&&!same(jet,selected))contacts.push(mark(jet,'JET','target'));
  if(surface&&!same(surface,selected))contacts.push(mark(surface,site,'target'));
}

export function sortieRoute(m){
  const points=[],contacts=[];
  if(m.online||!m.id){
    if(m.online)online(m,points,contacts);
    else practice(m,points,contacts);
    return {points,index:0,contacts};
  }

  const s=m.storyFlight,actors=s?.actors||m.opposition?.actors||[];
  const target=m.target,actor=actors.find(a=>a.pos===target);
  // Double or Nothing advances on each downed jet. Keep its briefing
  // route independent of the live intercept, which can move either way.
  const track=m.id===23?[]:null;
  for(const [i,p] of (m.path||[]).entries()){
    if(track)track.push(mark(p,i?'WP '+(i+1):'ENTRY'));
    else points.push(planned(m,p,i));
  }
  let index=Math.min(m.index||0,points.length);
  // A missile interception temporarily takes priority over the next truck.
  // Once both trucks are disabled the only remaining objective is Cargo.
  if(m.id===22&&s?.sites?.[1]?.dead)index=points.length;
  if(target&&!actor?.hidden){
    const active=points[index];
    if(!same(active,target)||actor){
      const label=actor?.label||s?.label||(m.id===5?'DRONE':'CONTACT');
      const kind=m.id===18?'waypoint':m.id===3?'contact':
        actor&&!actor.hostile||target===s?.join?'friendly':'target';
      // Night Shift's moving escort leads into the next planned turn.
      // Recovery in Switchback replaces the missed window in the same slot.
      const insert=(m.id===20||m.id===17)&&index>0||m.id===22;
      points.splice(index,insert&&!same(active,target)?0:1,mark(target,label,kind));
    }
  }else if(actor?.hidden||m.done)index=points.length;

  for(const a of actors){
    if(a.hidden||!a.label||a.kind==='tracer'||a.kind==='missile'||a===actor)continue;
    // A formation can cross a planned turn exactly as a raider becomes
    // the new objective. Keep the escort's name at that shared position.
    if(points.some(p=>same(p,a.pos)&&p.label===a.label.toUpperCase()))continue;
    const kind=a.kind==='beacon'?'waypoint':a.hostile?'target':'friendly';
    contacts.push(mark(a.pos,a.label,kind));
  }
  return track?{points,index,contacts,track}:{points,index,contacts};
}
