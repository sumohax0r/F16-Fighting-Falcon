// A contact owns its position, physical pose and seeker history for one
// life. Changing the selected target must never change a missile's owner.
import {weaponResolved} from './ga-combat.js';

export function addContact(m,jet,slot){
  jet.id='jet-'+(m.contactsSpawned=(m.contactsSpawned||0)+1);
  jet.slot=slot;
  jet.rot=m.rotation.clone();
  jet.track={id:jet.id,label:'Bandit '+(slot+1),pos:jet.pos,selected:false,away:false,lock:0,ready:false};
  m.foes.push(jet);m.airTracks.push(jet.track);
  m.foe=m.foes[0];
}

export function designate(m,jet){
  if(m.foes[0]!==jet){
    m.foes.reverse();
    m.airTracks.reverse();
  }
  m.foe=jet;
  if(jet)m.rotation.copy(jet.rot);
  for(const contact of m.foes)contact.track.selected=contact===jet&&m.air&&!m.freeAim;
}

export function removeContact(m,jet,time,delay=5){
  if(m.wingman){
    const index=m.foes.indexOf(jet);
    if(index===-1)return;
    m.foes.splice(index,1);m.airTracks.splice(index,1);
    m.returns[jet.slot]=time+delay;
    if(m.pendingHandoff===jet.id)m.pendingHandoff=null;
    // A second pilot can take over the attack. The round already en
    // route to the player remains dangerous after its launcher is gone.
    if(m.attacker===jet){m.attacker=null;m.threat=0}
    for(let i=m.rockets.length-1;i>=0;i--){
      const round=m.rockets[i];
      if(round.track!==jet)continue;
      round.result='lost';
      weaponResolved(m,round,false,'none');
      m.rockets.splice(i,1);
    }
    designate(m,m.foes[0]||null);
  }else{
    m.foe=null;m.nextJet=time+delay;m.threat=0;
    if(m.target===jet.pos&&m.rockets)m.rockets.length=0;
  }
  if(m.lead===jet.pos)m.lead=null;
  if(m.target===jet.pos){
    m.target=m.sensor=null;m.ready=m.action=false;m.aim=m.ratio=0;
  }
}

export function setPair(m,enabled){
  if(enabled===!!m.wingman)return;
  if(enabled){
    m.foes=[];m.airTracks=[];m.returns=[m.nextJet||0,0];
    m.nextAttack=m.nextAirLaunch=0;
    if(m.foe){
      const jet=m.foe;
      addContact(m,jet,0);
      if(m.air&&m.target===jet.pos){
        jet.track.lock=m.aim;jet.track.ready=m.ready;
        for(const round of m.rockets){round.track=jet;jet.track.away=true}
      }
      if(jet.commit>0)m.attacker=jet;
    }
  }else{
    if(m.foes[1])removeContact(m,m.foes[1],0);
    if(m.foe){delete m.foe.rot;delete m.foe.track}
    m.foes=m.airTracks=m.returns=m.attacker=null;
    m.pendingHandoff=null;
    m.nextJet=m.nextAttack=m.nextAirLaunch=0;
  }
  m.wingman=enabled;
}
