import {advanceLock} from './seeker.js';
import {launch,visible} from './operations.js';
import {facing} from './story-tools.js';
import {handoffDelay} from './air-tracks.js';

// The escort scripts choose the eligible actors and their priority. Only
// their own valid sight lines earn dwell, even while another shot guides.
export function scanSortie(f,m,actors,dt,ground,rules){
  const tracks=m.airTracks??=[];
  for(let i=tracks.length-1;i>=0;i--){
    const a=tracks[i].target;
    if(a.hidden||!a.hostile||!actors.includes(a))tracks.splice(i,1);
  }
  for(const actor of actors){
    if(actor.hidden||!actor.hostile)continue;
    let t=tracks.find(item=>item.target===actor);
    if(!t){
      t={target:actor,id:actor.label,label:actor.label,pos:actor.pos,lock:0,selected:false};
      tracks.push(t);
    }
    t.range=f.pos.distanceTo(actor.pos);
    t.away=m.rockets.some(shot=>shot.track===actor);
    t.centered=facing(f,actor.pos)>rules.cone;
    t.clear=t.range<=rules.reach&&t.centered&&visible(f.pos,actor.pos,ground);
    t.valid=!t.away&&t.clear&&t.range>rules.minimum;
    const seconds=actor.kind==='missile'?.35:rules.seconds;
    t.lock=t.away||!m.loadout.missiles||f.grounded?0:advanceLock(t.lock,dt,t.valid,seconds);
  }
  return tracks;
}

// Prefer a confirmed secondary over a new contact just entering the sight.
export function nextTrack(tracks){
  let best;
  for(const t of tracks)if(t.valid&&(!best||t.lock>best.lock))best=t;
  return best;
}

// Cycling only changes the pilot's designation. A prior launch's target
// stays excluded until that specific round ends.
export function cycleSortie(m,s,tracks,override=false){
  const cycle=m.switchTarget;
  m.switchTarget=false;
  if(override)s.manualTrack=null;
  if(s.manualTrack?.away||!tracks.includes(s.manualTrack))s.manualTrack=null;
  if(cycle&&!override){
    const current=tracks.findIndex(t=>t.target===s.tracking);
    for(let offset=1;offset<=tracks.length;offset++){
      const next=tracks[(current+offset)%tracks.length];
      if(!next.away){s.manualTrack=next;break}
    }
  }
  return s.manualTrack;
}

export function designate(f,m,s,t,play,hold=false){
  for(const item of m.airTracks)item.selected=item===t;
  const changed=s.tracking!==t.target;
  s.tracking=t.target;s.label=t.id;m.target=t.pos;
  s.lock=m.aim=t.lock;
  m.button=!t.away&&!hold&&!f.grounded&&m.loadout.missiles?'Fire':'';
  m.ready=!!m.button&&t.valid&&t.lock===1&&f.time>=(s.nextRelease??0)-1e-8;
  if(m.ready&&(changed||!s.lockReady))play('locked');
  s.lockReady=m.ready;
  // Never spend a press intended for a disappearing contact on its replacement.
  return !changed&&m.ready&&m.action;
}

export function releaseTrack(f,m,s,t,play,assist){
  launch(f,m,true,play);
  const shot=m.rockets.at(-1);
  shot.track=t.target;
  if(assist)shot.assist=assist;
  s.nextRelease=f.time+handoffDelay;
  s.lockReady=false;
  t.away=true;t.valid=false;t.lock=s.lock=0;
  s.manualTrack=null;
  const next=t.target.kind!=='missile'&&m.loadout.missiles&&nextTrack(m.airTracks);
  if(next)designate(f,m,s,next,play);
  return next;
}
