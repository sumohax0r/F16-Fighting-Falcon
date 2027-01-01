import {carrier,onDeck,serviceField} from './airfields.js';

const masonry=new Set(['apartment','barn','boathouse','bridge','commercial','hangar','house',
  'lighthouse','office','rock','shop','silo','station','terminal','tower','viaduct','warehouse','workshop']);
const metal=new Set(['car','cargo','cart','fence','gate','mast','parked jet','power lines','radar',
  'sign','tractor','train','truck','windsock']);

function surface(p){
  return p&&serviceField(p.x,p.z)==='airport'?'masonry':'soil';
}

// Water has its own spray pass. For other contacts use the recorded object,
// even if the pilot has since changed the selected target or weapon.
export function burstMaterial(m,hit=null,miss=false){
  if(hit){
    const {kind,pos}=hit;
    if(kind==='air')return 'air';
    if(kind==='fuel tank')return 'fuel';
    // Both a carrier strike and a ferry strike report 'ship'. The island,
    // masts and tow tractors on the carrier retain their own object kinds.
    if(pos&&pos.y>=carrier.y-.05&&onDeck(pos.x,pos.z))return 'deck';
    if(kind==='ship')return 'ship';
    if(hit.building||masonry.has(kind))return 'masonry';
    if(metal.has(kind))return 'metal';
    // Story sites are launchers or relay equipment, except the gunboats
    // marked at sea level. Incoming rounds also report 'ground' on a miss.
    if(kind==='ground'&&m.storyFlight&&!hit.hostile)return pos?.y<1?'ship':'metal';
    return surface(pos);
  }
  if(miss)return surface(m.burst);
  // Replays keep the mission ID and practice label but omit the strike plan.
  if(m.id===7||m.id===21)return 'ship';
  if(!m.groundBlast)return 'air';
  if(m.surfaceLabel==='CARRIER')return 'deck';
  if(m.surfaceLabel==='HANGAR'||m.id===11||m.id===24)return 'masonry';
  if(m.surfaceLabel==='SHIP'||m.id===10)return 'ship';
  if(m.surfaceLabel==='RADAR'||m.tower||m.id===9||m.id===5)return 'metal';
  return surface(m.blast);
}
