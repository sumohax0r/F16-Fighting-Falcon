import {requestTanker,releaseTanker,bestTanker} from './tankers.js';
import {airport,carrier} from './airfields.js';
import {NM,damp,headingText} from './flight.js';
import {fuelFlow,lowFuel,criticalFuel,externalFuel} from './payload.js';
import {waypoint,clearWaypoint,setWaypoint} from './navigation.js';

// Free Flight and co-op allow either field. During a base battle, an
// otherwise closer hostile runway cannot service this aircraft.
export function serviceDestination(f,m){
  const range=p=>Math.hypot(f.pos.x-p.x,f.pos.z-p.z);
  const atSea=m.battle?m.team==='red':range(carrier)<range(airport);
  const field=atSea?carrier:airport;
  return {field,name:atSea?'Carrier':'Airport',range:range(field),
    course:headingText(Math.atan2(field.x-f.pos.x,f.pos.z-field.z))};
}

export function endurance(kg,flow){
  if(!kg)return '0:00';
  if(flow<.1)return '–:––';
  const seconds=Math.ceil(kg/flow);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

// A diversion is temporary. A new map click while diverted always wins.
const guides=new WeakMap();
function restore(f,state){
  if(state.mark&&waypoint(f)===state.mark){
    const p=state.previous;
    if(p)setWaypoint(f,p.x,p.z,p.y);
    else clearWaypoint(f);
  }
  state.mark=state.previous=state.field=null;
}
// The map can select a particular orbit. A diversion snapshots the
// original waypoint once, even when switching from one donor to another.
export function selectTanker(f,m,id,toast=()=>{}){
  const t=m.tankers?.find(t=>t.id===id);
  if(!t||!f||m.id||m.rescue||f.crashed||m.done)return false;
  const s=guides.get(f);
  if(s){restore(f,s);s.next=0}
  requestTanker(f,m,t);
  // The moving flight director provides confirmation without a second overlay.
  return true;
}
export function toggleFuelRoute(f,m,toast){
  if(!f||m.id||m.rescue||f.crashed||m.done)return;
  const state=guides.get(f)||{};
  guides.set(f,state);
  const active=state.mark&&state.mark===waypoint(f);
  restore(f,state);
  state.next=0;
  if(active)return toast('Refueling route cleared');
  const donor=m.refueling;
  if(donor){
    const tracking=donor.mark===waypoint(f);
    releaseTanker(f,m);
    if(tracking&&(donor.target.connected||donor.assist))return toast('Tanker disconnected');
  }else if(!f.grounded&&m.tankers?.length){
    return selectTanker(f,m,bestTanker(f,m).id,toast);
  }
  const {field,name,course}=serviceDestination(f,m);
  state.previous=waypoint(f);
  setWaypoint(f,field.x,field.z,field.y);
  state.mark=waypoint(f);state.field=field;
  toast(name+'  ·  '+course+'°  ·  Stop for 5 s to refuel and rearm',4);
}

// Update the numerals at instrument cadence, independently of refresh
// rate. Smooth throttle movement, but show a drop or refill immediately.
export function sampleFuel(f,m,touch,toast,key='N'){
  const s=guides.get(f)||{};
  const kg=f.fuel,donor=m.refueling?.target;
  if(donor===s.donor&&s.next>f.time&&Math.abs(s.kg-kg)<6&&kg<=s.kg&&!!s.tanks===!!Math.round(externalFuel(f))&&s.touch===touch&&s.id===m.id)return;
  guides.set(f,s);
  const dt=f.time-(s.time??f.time);
  const flow=fuelFlow(f.throttle,f.burner,f.g,f.engine);
  s.flow=s.flow==null||!flow?flow:damp(s.flow,flow,1.75,dt);
  if(s.mark&&(s.mark!==waypoint(f)||kg>s.kg+1))restore(f,s);
  s.donor=donor;
  s.time=f.time;s.next=f.time+.25;s.kg=kg;s.touch=touch;s.id=m.id;
  s.label='FUEL  '+Math.ceil(kg)+' KG';
  s.tanks=Math.round(externalFuel(f));
  if(m.id){s.level=0;s.hint='';s.note='';return s}
  s.label+='  ·  '+endurance(kg,s.flow);
  const {name,range,course}=serviceDestination(f,m);
  // Budget a return at economical power plus an approach reserve. This
  // can warn earlier than the fixed threshold on long outbound flights.
  const reserve=Math.max(lowFuel,criticalFuel+range*fuelFlow(.65,0)/200);
  const level=kg<=criticalFuel?2:kg<=reserve?1:0;
  const tankers=!f.grounded&&m.tankers?.length>0;
  s.flyable=tankers;
  if(donor){
    s.hint=m.refueling.assist?'Disconnect':name+' route';
    s.note='Tracking '+donor.name+' · '+s.hint+' ('+key+')';
    s.level=level;
    if(kg>reserve+100)s.alerted=0;
    return s;
  }
  if(!f.grounded&&kg>0&&level>(s.alerted||0)){
    const prompt=s.mark?'Stop for service · 5 s to full':tankers?(touch?'Tap fuel':'Press '+key)+' for tanker, twice for base':touch?'Tap fuel to navigate':'Press '+key+' to navigate';
    toast((level===2?'Fuel critical':'Low fuel')+'  ·  '+name+'  '+course+'°  ·  '+prompt,4);
    s.alerted=level;
  }
  if(kg>lowFuel+100&&f.grounded)s.alerted=0;
  s.level=level;
  s.hint=s.mark?'Cancel route':name+'  ·  '+(range/NM).toFixed(1)+' NM';
  if(tankers&&!s.mark){
    s.hint='Track tanker';
    s.note='Track tanker ('+key+'). Again for '+name.toLowerCase()+', then clear. Time remaining at current power.';
    return s;
  }
  s.note=(s.mark?'Clear route to '+(s.field===carrier?'carrier':'airport'):'Navigate to '+name.toLowerCase())+
    ' ('+key+'). Time remaining at current power.';
  return s;
}
