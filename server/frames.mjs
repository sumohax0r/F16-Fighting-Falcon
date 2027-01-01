// compact-1 is a complete, independently decodable snapshot. References
// are indexes within this frame, so dropped frames and reconnects need
// no replay. Preserve IDs in events for players who have since departed.
export function packFrame({match,time,scores,actors,shots,events,won,battle,contest,cityDamage,worldDamage}){
  const slots=new Map();
  for(let i=0;i<actors.length;i++)slots.set(actors[i].id,i);
  const ref=id=>slots.get(id)??id;
  const frame=[match,time,scores.blue,scores.red,
    // Upper bits carry remaining whole seconds of airborne protection.
    actors.map(a=>[a.id,a.name,(a.team==='red'?1:0)|(a.npc?2:0)|(a.alive?4:0)|(a.relaunch?8:0)|((a.grace||0)<<4),
      a.pos,a.rot,a.speed,a.burner,a.gear,a.life,a.respawn,ref(a.target),a.lock,a.cooldown,a.kills,a.deaths,
      ...(a.ammo==null?[]:[a.ammo,a.service,a.refills]),
      ...(a.rescue?[[a.rescue.status,a.rescue.pos,a.rescue.heading,a.rescue.bank,a.rescue.deploy,
        ...(a.rescue.brake==null?[]:[a.rescue.brake,a.rescue.flare]),
        ...(a.rescue.time==null?[]:[a.rescue.time,a.rescue.openAt,a.rescue.freefall,a.rescue.dive])]]:[]),
      // NPCs have no player inventory fields or rescue. Extend only
      // servicing aircraft, leaving existing field positions intact.
      ...(a.servicePhase?[null,null,null,null,a.servicePhase]:[]),
      // Air tracks only exist for living players. Reuse the frame-local
      // aircraft index and leave single-target snapshots byte-identical.
      ...(a.tracks?[null,null,a.tracks.map(([id,lock,wait])=>[ref(id),lock,...(wait?[wait]:[])])]:[])]),
    shots.map(s=>[s.id,ref(s.from),ref(s.to),s.pos,s.rot]),
    events.map(e=>[e.id,e.time,e.type,ref(e.from),ref(e.to),e.pos,...(e.roundId?[e.kind,e.roundId]:[]),...(e.properties?[e.properties]:[])])];
  if(contest)frame.push(!!won,null,contest);
  else if(battle)frame.push(!!won,battle);
  else if(won)frame.push(true);
  if(cityDamage)frame[10]=cityDamage;
  if(worldDamage)frame[11]=worldDamage;
  return frame;
}

export function frameLine(frame,compact){
  return JSON.stringify(compact?{compact:packFrame(frame)}:{frame})+'\n';
}
