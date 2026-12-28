import {weaponLabel} from './payload.js';

export function sortieMissiles(m){
  return !!m.storyFlight&&(m.id===13||m.id>=20&&m.id!==21&&m.id!==24&&m.id!==25);
}

// Keep stores beside the mission clock on the glass and on touch devices,
// where the usual desktop ammunition strip is absent.
export function sortieWeapon(m,glass=false){
  if(!m.storyFlight||!m.loadout||m.id<20&&m.id!==13||m.id===25)return '';
  // Leave identification, radio, formation and recovery legs to the crew.
  // Site attacks can also put the remaining count directly in the status.
  if(m.button!=='Fire'&&m.button!=='Arm'&&m.button!=='Release'&&!(m.code==='AWAY'&&sortieMissiles(m))||
      m.storyFlight.status===m.loadout.missiles+' missiles')return '';
  return weaponLabel(m.loadout,sortieMissiles(m),glass?' ':' × ');
}

export function sortieStatus(m,glass=false){
  const status=m.storyFlight?.status||'',weapon=sortieWeapon(m,glass);
  if(!weapon)return status;
  return status?status+' · '+weapon:weapon;
}

export function threatWarning(m){
  const inbound=m.incoming;
  if(inbound?.pos&&inbound.pos===m.target&&sortieMissiles(m)&&m.button==='Fire'&&
    (!m.warning||m.warning.startsWith('MISSILE'))){
    return m.ready?'MISSILE • FIRE NOW':'MISSILE • AIM OR BREAK';
  }
  if(m.warning||!m.storyFlight&&!m.sandbox)return m.warning;
  if(inbound)return m.sandbox?'MISSILE  ·  BANK + PULL 6 G':'MISSILE • BANK + PULL';
  if(m.threat>=1)return 'ENEMY LOCK  ·  BREAK HARD';
  if(m.threat>.18)return 'ENEMY LOCKING ON  '+Math.floor(m.threat*100)+'%';
  return '';
}
