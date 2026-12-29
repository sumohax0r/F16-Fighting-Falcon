// Chapter indices describe mission progress. During an intercept, a moving
// escort or a scan they needn't point at the position shown on the HUD.
const names={
  26:['Join','Intercept','Ridge turn','West ridge 1','West ridge 2','East ridge 1','East ridge 2','East ridge 3','Handoff'],
  27:['Fir Hill','Cedar Ridge','South Bluff','Listening boat'],
  28:['White pennant','Shore battery','Mine buoy 1','Mine buoy 2','Mine buoy 3'],
  29:['Roadblock','North pump','Road fork'],
  30:['Vey patrol','Patrol turn','Third band','Border'],
  31:['Frost Crown','Suggested bearing','Winch fix','Log cutter'],
  32:['Palisade','Split','West turn','Ridge crossing'],
  33:['Raider 1','Cape SAM','Shoals','Base turn','Final','Runway 36'],
  34:['Grid link','West relay','East relay','North station'],
  35:['North gunboat','South gunboat','Mercy'],
  36:['South sill','North sill','Climb','Return turn','Descent','East · North sill','East · South sill'],
  37:['West Ice','East Ice'],
  38:['Raider 1','West intercept','Vey','Final intercept','Joint deck'],
  39:['South gun','South gate','Gate battery','North gate','Last buoy'],
  40:['False relay','Join Mercy','South approach','Final','Runway 36']
};

const same=(a,b)=>a&&b&&a.x===b.x&&a.z===b.z;
function pin(p,label,kind='waypoint'){
  if(!label||!Number.isFinite(p?.x)||!Number.isFinite(p.z))return;
  return {x:p.x,y:p.y,z:p.z,label:label.toUpperCase(),kind};
}
function affiliation(a){
  if(a.hostile)return 'target';
  if(a.kind==='beacon'||a.kind==='station')return 'waypoint';
  if(a.kind==='fighter'&&['One','Two','Three','Third band'].includes(a.label))return 'contact';
  return 'friendly';
}

export function campaignRoute(m){
  const {id,path=[],index=0,storyFlight:s}=m;
  if(!names[id]||!s)return null;
  const actors=s.actors||[];
  const target=m.target||path[index];
  // Ground sights offset the mark vertically to the top of the launcher.
  const sight=target&&s.seeker?.point===target;
  const selected=target&&(actors.find(a=>a.pos===target)||
    actors.find(a=>(!a.hidden||sight&&a.hostile)&&same(a.pos,target)));
  const at=(i,kind,label=names[id][i])=>pin(path[i],label,kind);
  const track=a=>a&&!a.hidden&&pin(a.pos,a.label,affiliation(a));
  const fixes=names[id].map((_,i)=>at(i));
  if(id===27)fixes[3]=at(3,'friendly');
  if(id===33)fixes[1]=at(1,'target');
  if(id===38&&s.vey)fixes[2]=track(s.vey);
  let before=[],after=fixes.slice(index+1);
  let label=s.label||names[id][index],kind=selected?affiliation(selected):'waypoint';
  if(selected?.label&&selected.pos===target)label=selected.label;

  switch(id){
    case 26:{
      // Mercy follows a northbound straight, a right turn, then a short
      // southbound run. A lead cue can already be past the next bend.
      const lead=s.phase==='lead'?target:s.mercy?.pos;
      if(lead)after=fixes.filter(p=>p&&(p.x>lead.x||
        p.x===lead.x&&(p.x===path[0]?.x?p.z<lead.z:p.z>lead.z)));
      break;
    }
    case 27:
    case 37:
      // Completed recordings remain useful references for the return leg.
      before=fixes.slice(0,index);
      break;
    case 28:
      // The battery requires a visual fix. Each mine requires its own
      // sonar fix, so the nominal buoy positions are not navigable yet.
      after=[];
      break;
    case 29:
      if(s.phase==='survey'){
        if(!s.inbound)after=fixes.slice(1);
        else if(s.covered)before=[at(1)];
      }
      break;
    case 30:
      // Kite's suggested cut replaces the border in the live radar path.
      after=s.runner?[m.lead?at(3,'waypoint','Kite cut'):at(3)]:
        s.phase==='check'?[at(1)]:[];
      break;
    case 31:
      // The first and third fixes share the summit. The second bearing
      // only becomes known when the pilot finishes listening at the first.
      if(index===0)after=[at(3)];
      break;
    case 32:{
      // The formation's middle jet sits under the reply cue. Identify it
      // without disclosing which of the three pilots will surrender.
      if(s.phase==='read'){
        label='Palisade · Two';kind='contact';
      }
      const shift=path[0]&&s.lev?.origin!=null?s.lev.origin-path[0].x:0;
      if(shift)for(const p of fixes.slice(1,3))if(p)p.x+=shift;
      const jet=s.lev?.pos;
      after=fixes.slice(1).filter((p,i)=>p&&(!jet||(i===0?jet.z>p.z:jet.x>p.x)));
      break;
    }
    case 33:
      if(!s.battle)kind='target';
      if(s.phase==='lead'&&target){
        after=fixes.slice(2).filter((p,i)=>p&&(i<2?p.x>target.x:p.z<target.z));
      }
      break;
    case 34:
      // Taking Direct reverses the order of the west relay and the link.
      after=(s.direct?[1,0,2,3]:[0,1,2,3]).filter(i=>
        i===0?s.link<1:i===1?!s.west?.dead:i===2?!s.east?.dead:true
      ).map(i=>at(i,i===1||i===2?'target':'waypoint'));
      break;
    case 35:
      // The pilot can choose either lane first. Both gunboats move, and
      // Mercy returns to the chosen ship.
      if(s.focus&&(s.phase==='choose'||s.phase==='cross')){
        label=s.focus.gun.label;
        after=s.phase==='choose'?s.lanes.map(lane=>track(lane.gun)):[track(s.first.ship)];
      }
      break;
    case 36:{
      // The unlabelled camera beacons trace the actual bow of each bank.
      const banks=actors.filter(a=>a.kind==='beacon'&&!a.label);
      const bank=(i,name)=>pin(banks[i]?.pos,name);
      const west=[at(0),bank(1,'West bank S'),bank(0,'West bank N'),at(1)];
      const east=[at(5),bank(2,'East bank N'),bank(3,'East bank S'),at(6)];
      if(s.phase==='battle'||s.turn)after=east;
      else if(s.side)after=east.filter(p=>p&&p.z>target.z);
      else after=[...west.filter(p=>p&&p.z<target.z),...fixes.slice(2,5),...east];
      break;
    }
    case 38:
      if(!s.battle)kind='target';
      break;
    case 39:{
      // A patrol may take priority over either gate. Don't reveal guns
      // before their trigger or ask for a second pass at an open gate.
      const buoy=actors.find(a=>a.label==='Last buoy');
      if(s.gates)after=[...s.gates.filter(g=>!g.released).map(g=>pin(g.p,g.label)),track(buoy)||at(4)];
      break;
    }
    case 40:
      if(s.phase==='final'&&target&&s.glide===target){
        after=fixes.slice(3).filter(p=>p&&p.z<target.z);
        if(after.length)after.at(-1).label='TOUCHDOWN';
      }
      break;
  }

  // A hit may hide the current actor a tick before guidance switches.
  // Prefer a surviving raider or the protected asset over a dead lock.
  let active=pin(target,label,kind);
  if(selected?.hidden||sight&&s.seeker.target?.hidden){
    active=track(s.battle?.jets?.find(a=>!a.hidden));
    if(!active&&id===28)active=track(s.boat);
    if(!active&&id===29)active=track(s.truck);
    if(!active&&id===33)active=track(s.site?.actor)||track(s.kite);
  }
  const points=before.filter(p=>p&&!same(p,active));
  const current=points.length;
  if(active)points.push(active);
  for(const p of after)if(p&&!points.some(q=>same(q,p)))points.push(p);
  const contacts=[];
  for(const a of actors){
    if(!a.label||a.hidden||a.kind==='tracer'||a.kind==='missile'&&a!==s.skimmer)continue;
    // Remaining sills and gates are already in the route. A completed
    // gate should not reappear as a second generic navigation marker.
    if(a.kind==='beacon'&&(id===36||id===39))continue;
    const p=track(a);
    if(!p||points.some(q=>same(q,p))||contacts.some(q=>same(q,p)))continue;
    if(a.label==='Picket'&&s.deck)p.label=(p.x<s.deck.pos.x?'WEST':'EAST')+' PICKET';
    contacts.push(p);
  }
  return {points,index:current,contacts};
}
