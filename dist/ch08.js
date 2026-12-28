import {clamp,position,NM} from './flight.js';
import {actor,nm,burst} from './story-tools.js';
import {startBattle,tickBattle,tickSite} from './story-battle.js';
import {createBattery,tickBatteries} from './batteries.js';
import {flyMissile,visible} from './operations.js';
import {missileSpec,weaponRail} from './payload.js';
import {Quaternion} from './three.module.js';

// Distance along the inlet, measured from the start of the left base turn.
const radius=2700,arc=radius*Math.PI/2,end=arc+6500;
const cape=[-12100,285,9600];
const spec={
  name:'One Engine',call:'',order:'',icon:'flight',mode:'Emergency diversion',weather:2,duration:'5–7 min',
  brief:'Break the pursuit and lead Kite through the rain to North Coast.',
  story:'Kite is losing power over the western sea. Her only way home runs under a Palisade launcher and around a blind turn into the bay.',
  lesson:'Lock Raider 1 and fire. Close on the cape at 320 kt. Destroy the SAM before Kite gets within 2 NM of it.',
  detail:'Follow the cue east at 220 kt, 1 NM ahead of Kite. Beyond 2 NM, guidance pauses. Turn left onto 36. Guide her for 10 km, including 5 km from the turn. Fly north over the threshold on the centerline, wings level at 350–1,000 ft, below 300 kt. For cover in Chapter 13, protect Kite from every hit, guide her for 16 km including 8.5 km from the turn and cross less than 1.5 NM ahead.',
  outcome:'Kite makes the field. For the first time she tells you who she lost on the ferry.',
  facts:[['Diversion','North Coast 36'],['Lead','1 NM'],['Speed','220 kt']],
  steps:['Stop the pursuer','Destroy SAM before Kite closes to 2 NM','Lead Kite over runway 36'],
  start:{pos:[-30300,1300,10800],hdg:90,speed:170,throttle:.41},
  route:[[-23100,1400,10460],cape,[-7200,830,12150],[-700,720,10800],[2000,600,8100],[2000,180,1600]]
};
function prepare(m,s){
  s.kite=actor(s,'fighter','Kite',[-28700,1200,10800]);
  s.kite.hdg=Math.PI/2;
  s.site=createBattery(s,cape,'Cape SAM',{range:5900,active:false});
  Object.assign(s,{phase:'break',station:-28000,tracked:0,finalTrack:0,cue:position(),line:position(),speed:150});
}

// Bend south around the shoals before lining up for the turn.
const bend=d=>Math.PI*clamp((d+12000)/11000);
const slope=d=>1350*Math.PI/11000*Math.sin(2*bend(d));
const heading=d=>Math.PI/2+Math.atan(slope(d))-clamp(d/radius,0,Math.PI/2);
function route(p,d){
  const a=clamp(d/radius,0,Math.PI/2);
  const height=720+480*clamp(-d/28000)-120*clamp(d/arc)-420*clamp((d-arc)/6500);
  return p.set(-700+Math.min(0,d)+radius*Math.sin(a),height,8100+1350*Math.sin(bend(d))**2+radius*Math.cos(a)-Math.max(0,d-arc));
}
function along(p){
  if(p.x< -700)return p.x+700;
  if(p.z<8100)return arc+8100-p.z;
  return radius*Math.atan2(p.x+700,p.z-8100);
}
function moveKite(s,dt){
  const k=s.kite;
  const speed=!s.beat?150:s.phase==='lead'?113:128;
  s.speed+=clamp(speed-s.speed,-3*dt,dt);
  s.station+=s.speed*dt/Math.hypot(1,slope(s.station));
  const before=k.pos.y;
  route(k.pos,s.station);
  k.pitch=Math.atan2(k.pos.y-before,dt*s.speed);
  k.hdg=heading(s.station);
  k.bank=s.station<0?Math.atan((heading(s.station+1)-k.hdg)*s.speed**2/9.81):-.45*clamp(Math.min(s.station,arc-s.station)/300);
}

// The launcher’s second rail covers the inlet. Once fired it coasts on
// guidance even if Falcon's shot takes out the launch vehicle.
function inletShot(f,s,m,dt,play,ground){
  const site=s.site.actor.pos,target=s.kite.pos;
  if(!s.site.dead&&!s.round&&site.distanceTo(target)<2*NM){
    const muzzle=site.clone();muzzle.y+=12;
    if(!visible(muzzle,target,ground))return;
    const missile=actor(s,'missile','Inbound',muzzle,true);
    const shot={pos:missile.pos,dir:target.clone().sub(muzzle).normalize(),age:0,rot:new Quaternion(),
      previous:target.clone(),motion:position(),store:'missile',launchSpeed:160,arc:0};
    s.round={missile,target,rockets:[shot]};
    play('alert');
  }
  if(!s.round||s.round.missile.hidden)return;
  const {missile,rockets:[shot]}=s.round;
  const result=flyMissile(f,s.round,dt,ground);
  missile.hdg=Math.atan2(shot.dir.x,-shot.dir.z);
  missile.pitch=Math.asin(shot.dir.y);
  if(!result){m.warning||='MISSILE ON KITE';return}
  missile.hidden=true;
  if(result==='hit'){
    burst(m,f,target);s.kite.hidden=true;play('impact');
    f.failure='Kite was shot down. Destroy the SAM before she closes to 2 NM.';
  }
}

// Kite reaches the launch ring on the straight leg before the shoals.
// Estimate impact for a shot now, or for the actual round in flight.
function capeStatus(f,m,s,range){
  const label='Kite to SAM · '+nm(range);
  if(s.round)return label+' · SAM fired';
  if(!s.launchStation){
    let lo=-28000,hi=-12000;
    for(let i=0;i<16;i++){
      const mid=(lo+hi)/2;
      if(route(s.line,mid).distanceTo(s.site.actor.pos)>2*NM)lo=mid;
      else hi=mid;
    }
    s.launchStation=hi;
  }
  const shot=m.rockets[0];
  const spec=missileSpec(shot?.store??m.loadout[weaponRail(m.loadout,true)]);
  const ramp=spec.ramp??1.61;
  const boostDelay=spec.boost*clamp(1-(shot?.age??0)*ramp)**2/(2*ramp);
  const eta=((shot?.pos??f.pos).distanceTo(m.target)+boostDelay)/((shot?.launchSpeed??f.speed)+spec.boost);
  const margin=(s.launchStation-s.station)/s.speed-eta;
  return label+' · '+(margin>0?'~'+Math.floor(margin)+'s spare':'Impact late');
}

function lead(f,m,s,dt,toast){
  const d=along(f.pos),gap=d-s.station;
  const line=route(s.line,d);
  const offset=Math.hypot(line.x-f.pos.x,line.z-f.pos.z);
  const aligned=Math.cos(f.heading-heading(d))>.8;
  const close=gap>0&&gap<=2*NM;
  const final=d>end-3100;
  const width=415+435*clamp((end-d)/3100);
  const onCourse=offset<width&&Math.abs(line.y-f.alt)<380&&aligned;
  // Credit new ground only. Turning circles over the approach lights
  // cannot replace showing Kite the way around the headland.
  const gain=Math.max(0,d-s.furthest);
  s.furthest=Math.max(s.furthest,d);
  if(close&&onCourse&&f.ias<300){
    const credit=Math.min(gain,f.speed*dt*1.15);
    s.tracked+=credit;
    if(d>0)s.finalTrack+=credit;
  }
  const guided=Math.min(s.tracked,5000+Math.min(s.finalTrack,5000));
  m.index=d< -6500?2:d<0?3:d<arc?4:5;
  m.target=route(s.cue,d+1300);
  s.label='Lead · 36';
  const progress=d<0&&guided>=5000?'Turn in '+nm(-d):Math.floor(guided/100)+'% guided';
  s.status=(gap<0?'Behind ':'Lead ')+nm(Math.abs(gap))+' · '+progress;
  m.ratio=.45+.55*clamp((d+11000)/(end+11000));
  if(final){
    s.status+=' · ±'+Math.round(width)+' m';
  }
  const wanted=gap>2700?185:gap<700?270:220;
  const correction=offset>120?(f.pos.x>line.x?'Left ':'Right ')+Math.round(offset)+' m':'36 · Level wings';
  m.text=final?correction+' · 350–1,000 ft · <300 kt':
    (!onCourse?'Return to cue':gap>2700?'Slow for Kite':gap<700?'Move ahead':'Follow cue')+' · '+wanted+' kt';
  if(final&&!close)m.warning=gap>0?'SLOW FOR KITE':'PASS KITE';
  if(!s.battle.escortHits&&!s.warnedWide&&gap>=1.5*NM){
    toast('Lead too wide for cover · Slow to 185 kt',4);
    s.warnedWide=true;
  }else if(s.warnedWide&&gap<1.3*NM&&!s.recovered){
    toast('Kite back in position · Hold 220 kt',3);
    s.recovered=true;
  }
  if(s.station<end&&d>=end&&d<end+450&&close&&guided>=10000&&offset<415&&f.alt>=106&&f.alt<=305&&
      Math.cos(f.heading)>.93&&f.ias<300&&Math.abs(f.bank)<.55&&!f.grounded){
    m.done=true;m.ratio=1;
    const missed=[];
    if(s.battle.escortHits)missed.push('Kite took a hit');
    if(s.tracked<16000)missed.push('under 16 km guided');
    if(s.finalTrack<8500)missed.push('under 8.5 km from the turn');
    if(gap>=1.5*NM)missed.push('lead of 1.5 NM or more');
    s.clean=!missed.length;
    s.reward=s.clean?'Kite saved the jet. She can fly cover at the lease line.':
      'Kite is safe. No cover during depot repairs ('+missed.join(', ')+').';
  }else if(s.station>=end||d>=end+450){
    f.failure=d>=end&&offset>=415?'You crossed '+(f.pos.x>line.x?'east':'west')+' of 36. Stay within 415 m of centerline.':
      guided<10000?'Kite lost your lead. Fly the cue 0–2 NM ahead below 300 kt through the turn and final.':
      !close?'Cross the threshold ahead of Kite, within 2 NM.':
      'Cross 36 northbound, wings level at 350–1,000 ft and below 300 kt.';
  }
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure||dt<=0)return;
  moveKite(s,dt);
  if(!s.battle){
    s.site.actor.pos.y=ground(cape[0],cape[2]);
    startBattle(f,m,s,{count:1,escort:s.kite,escortHP:2,bearing:Math.PI/2});
  }
  if(!s.beat&&s.station>=-27000)s.beat=1;
  inletShot(f,s,m,dt,play,ground);
  if(f.failure)return;
  if(s.phase==='break'){
    if(tickBattle(f,m,s,dt,play,toast,ground)){
      s.phase='cape';s.site.active=true;m.index=1;m.ratio=.25;
      toast('Destroy SAM before Kite reaches 2 NM',4);
    }
    return;
  }
  tickBatteries(f,m,s,[s.site],dt,play,toast,ground);
  if(f.failure)return;
  const inbound=s.round&&!s.round.missile.hidden;
  if(inbound)m.warning='MISSILE ON KITE';
  if(s.phase==='cape'&&!s.site.dead){
    const range=s.kite.pos.distanceTo(s.site.actor.pos);
    if(range<1700){f.failure='The launcher forced Kite out to sea. Clear the cape earlier.';return}
    const hit=tickSite(f,m,s,dt,play,toast,ground,s.site.actor);
    s.status=capeStatus(f,m,s,range);
    if(!hit){
      if(m.text==='Close to 2.7 NM')m.text+=' · 320 kt';
      return;
    }
    s.site.dead=s.site.actor.hidden=true;s.site.active=false;
    if(inbound)toast('SAM down · Missile still tracking Kite',4);
  }
  if(inbound){
    s.status='Kite · Missile inbound';
    m.text='SAM down · Missile still tracking Kite';
    return;
  }
  if(s.phase==='cape'){
    s.phase='lead';s.furthest=along(f.pos);
    toast('Follow the cue · Lead Kite by 1 NM at 220 kt',5);
  }
  s.beat=2;
  lead(f,m,s,dt,toast);
}
export default {spec,prepare,tick};
