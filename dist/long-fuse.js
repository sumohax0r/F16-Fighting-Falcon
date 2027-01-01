import {position,clamp,FT} from './flight.js';
import {clock,nm} from './story-tools.js';
import {transmit,visible} from './operations.js';
import {freeBomb,freeStore,ballistic} from './drops.js';
import {spendWeapon} from './reload.js';
import {blastSite} from './pressure.js';
import {bombMiss} from './impact-surface.js';
import {weaponReleased,weaponResolved} from './ga-combat.js';
import {vent,hatch,quarryContact} from './strike-quarry.js';

const {abs,hypot,min,max}=Math;
const range=(a,b)=>hypot(a.x-b.x,a.z-b.z);
const level=15000/FT,limit=275;
const spec={
  name:'The Long Fuse',call:'',mode:'Precision strike',icon:'target',weather:0,duration:'2–5 min',
  brief:'Strike the vent marked with a white cross. Keep the road open for the last bus.',
  story:'A slide cut the firing cable. The quarry charges above camp are counting down. Surveyors painted a white cross on the pressure vent. The plain hatch supports the road under the last bus.',
  order:'Quarry · Look for the white cross. The plain lid carries the road. Our last bus is still on it.',
  detail:'Use arrows, stick or drag to center the white cross. Check the paint before pressing Space or tapping Release. In the last 8 s, press again for Steady to pause drift for 2 s. Keep guiding after the save. On pass one, hit within 6 m for Cross mark or within 3 m without Steady for a Freehand finish. Missed? Turn west for another run.',
  outcome:'The blast vented straight up. The last bus made the bend.',
  lesson:'Both lids give a green cue. Release only on the white cross.',
  facts:[['Charge clock','4:35'],['Stores','2 × L-12'],['Recording','6 of 8 s']],
  steps:['Climb through the 13,000 ft marker, then reach 15,000 ft for autopilot.','Guide the bomb to the cross until impact. Film it for 6 of the final 8 seconds.','Cross the exit at 15,000 ft before the charges fire.'],
  start:{pos:[-9800,3400,22800],hdg:30,speed:218,throttle:.65},
  route:[[-6700,13000/FT,17400],[vent.x,level,13200],vent.toArray(),[-3600,level,-1000]]
};

function prepare(m,s){
  s.label='Climb 13,000 ft';
  m.strike={plan:{label:'Quarry',kind:'quarry',store:'bombLaser',limit},weapon:'L-12',targetLabel:'Cross',
    target:m.path[2],hatch:hatch.clone(),altitude:level,speed:207,horizon:()=>vent.y,
    hits:0,misses:0,passes:0,optics:false,pilotView:false,impact:position(),window:1.25,
    tolerance:10,refining:true,evidence:0,precision:0,guidance:0};
}

function handover(f,m,p,toast){
  p.optics=p.pilotView=false;m.sensor=null;m.button='';m.ready=false;m.aim=0;
  if(p.hits){
    m.phase=3;m.index=3;
    transmit(m,f,'Quarry · Pressure is falling. You have the jet. Clear the north ridge before the charges fire.',6);
  }else if(m.loadout.bombs===0){
    f.failure='Both bombs spent. Center the white cross and correct the drift all the way down.';
    return;
  }else{
    // Offset the outbound leg to leave turning room for a second run.
    m.phase=4;m.index=0;
    m.path[0]=position(vent.x-4300,level,15700);
    if(p.review==null){
      m.text='Window closed · '+(m.loadout.bombs===2?'Two':'One')+' aboard · Turn west';
      toast(m.text,5);
    }else transmit(m,f,'Quarry · No breach. You have the jet. Swing west and come back through both markers.',5);
  }
  m.target=m.path[m.index];
}

function route(f,m,p,play,s){
  const exit=m.phase===3,d=range(f.pos,m.target),dy=(m.target.y-f.alt)*FT;
  const height=abs(dy)<1000;
  s.label=exit?'Exit 15,000 ft':m.index?'Sight 15,000 ft':m.phase===4?'Retry 15,000 ft':'Climb 13,000 ft';
  m.code=exit?'EXIT':m.phase===4?'RETRY':'NAV';
  m.ratio=exit?.9+.09*clamp(1-d/6200):.16*m.index;
  m.text=(exit?'Exit':m.index?'Run in':'Approach')+'  ·  '+(height?'Hold ':dy>0?'Climb to ':'Descend to ')+
    (m.target.y===level?'15,000':'13,000')+' ft  ·  '+nm(d)+'  ·  '+s.status;
  if(!height||d>1100||f.grounded)return;
  if(exit){
    m.ratio=1;m.done=true;m.text='Clear of the quarry';
    s.clean=p.passes===1&&p.precision>=.5;
    const result=p.freehand?'Freehand finish.':s.clean?'Cross mark.':p.passes>1?'Recovered on pass '+p.passes+'.':'Vent open.';
    s.reward=result+' '+p.reviewStats+'. The last bus made the bend.';
    transmit(m,f,'Quarry · There goes the shot. Straight up the pipe! The road held.');
  }else if(!m.index){
    m.target=m.path[++m.index];s.label='Sight 15,000 ft';
    transmit(m,f,'Quarry · Level at fifteen thousand. We painted the cross right over the vent.');
  }else{
    const run=p.target.clone().sub(f.pos).setY(0).normalize();
    if(run.dot(f.forward)<.62){m.text='Turn toward the quarry  ·  '+s.status;return}
    p.runIn=run;p.started=f.time;p.optics=true;p.passes++;p.review=null;p.evidence=0;p.filmed=0;p.lock=0;
    p.aim=p.target.clone().lerp(p.hatch,.5).addScaledVector(run,-68);
    p.span=245;p.releaseIn=Infinity;p.steady=null;
    m.sensor=p.aim;m.phase=1;m.index=2;m.target=p.target;s.label='Quarry';
    transmit(m,f,'Quarry · Autopilot has the jet. Both lids reflect the laser. Check the paint before you release.',6);
  }
  play('gate');
}

function sight(f,m,p,dt,play,toast,ground){
  p.prediction=ballistic(f,p.horizon,p.prediction);
  p.impact.copy(p.prediction.point);
  // Both lids return the same lock and cue. Identification belongs to the pilot.
  const lid=range(p.aim,p.hatch)<range(p.aim,p.target)?p.hatch:p.target;
  const marked=!p.pilotView&&range(p.aim,lid)<=p.tolerance&&visible(f.pos,lid,ground);
  if(p.lid!==lid)p.lock=0;
  p.lid=lid;
  const old=p.lock;
  m.aim=p.lock=clamp(p.lock+(marked?dt/.65:-dt*2));
  if(old<1&&m.aim===1)play('locked');
  if(!p.busCall&&f.time-p.started>=10&&f.time>m.until&&p.releaseIn>8){
    p.busCall=true;
    transmit(m,f,spec.order,6);
  }
  p.releaseIn=((lid.x-p.impact.x)*p.runIn.x+(lid.z-p.impact.z)*p.runIn.z)/max(f.speed,1);
  // Ignore a transient pull-up solution while the flight director levels out.
  if(f.time-p.started<7)p.releaseIn=max(p.releaseIn,8.25-(f.time-p.started));
  m.ready=marked&&p.lock===1&&abs(p.releaseIn)<=p.window&&range(p.impact,lid)<310;
  m.code=m.ready?'DROP':'FIND';m.button='Release';m.ratio=.33+.12*m.aim;
  m.text=p.pilotView?'Return to the sight':m.ready?'Window open · Check paint':marked?'Check the paint':'Find the white cross';
  if(p.releaseIn< -2){handover(f,m,p,toast);return}
  if(!m.action)return;
  if(!m.ready){toast(marked?'Wait for green':'Center the white cross');return}
  const b=m.bomb=freeStore(f,m.loadout.bombs===1?-1:1);
  b.serial=++m.shots;b.time=p.impactIn=p.prediction.time;
  b.nominal=p.impact.clone();b.previous=b.pos.clone();b.shift=position();b.rate=position();b.delta=position();b.tracked=0;
  spendWeapon(m.loadout,'bombs',f.time);weaponReleased(m,b);
  m.ready=false;m.button='';m.phase=2;
  play('storeRelease');
  transmit(m,f,'Quarry · Bomb away. The sight will drift. Keep the cross centered until impact.',5);
}

function impact(f,m,p,ground,play){
  const b=m.bomb,error=range(b.pos,p.target);
  const road=range(b.pos,p.hatch)<24;
  const hit=error<=12&&b.pos.y>=vent.y-.1;
  b.result=hit?'hit':'miss';
  weaponResolved(m,b,hit,hit||road?'station':'terrain');
  p.aim.copy(b.pos);p.impact.copy(b.pos);p.review=0;
  // Round outwards so a shot just outside the six-metre award reads above six.
  p.reviewStats=(Math.ceil(error*10)/10).toFixed(1)+' m off · '+(Math.floor(p.evidence*60)/10).toFixed(1)+' s filmed';
  m.bomb=null;m.aim=0;
  if(hit){
    m.blast=b.pos.clone();m.groundBlast=true;m.blastAge=0;m.bombMiss=false;
    p.hits++;p.precision=clamp(1-error/12);
    p.freehand=p.passes===1&&p.evidence===1&&error<=3&&p.steady===null;
    m.code='HIT';m.ratio=.9;
    m.text=p.evidence<1?'Video incomplete':p.freehand?'Vent open · Freehand':p.passes>1?'Vent open · Pass '+p.passes:error<=6?'Vent open · Clean hit':'Vent open';
    if(p.evidence<1)f.failure='Vent hit · '+p.reviewStats+'. Keep the cross on video for six of the last eight seconds.';
  }else{
    p.misses++;bombMiss(m,b,f.time,ground);
    m.code='MISS';m.text='Missed by '+Math.round(error)+' m';
    if(road)f.failure='The service hatch collapsed and cut the camp road. Aim for the white cross.';
  }
  blastSite(b.pos,hit?34:28,f.time,b.store,m,!hit&&m.burstWater);
  play(hit&&!f.failure?'gate':'alert');
}

const bore=position(0,0,-1),sea=()=>0;
function descent(f,m,p,dt,ground,play,toast){
  const b=m.bomb,left=p.impactIn;
  b.previous.copy(b.pos);
  freeBomb(f,b,dt,sea);
  p.impactIn=max(0,b.time-b.age);
  // A slow gyro drift in camera axes. Reversing on a second pass keeps
  // the pilot flying the image instead of replaying a stick sequence.
  const video=!p.pilotView&&visible(f.pos,p.aim,ground);
  // One pause per pass. Only the drift stops. The pilot can still move
  // the camera, and switching views costs both footage and pause time.
  if(m.action&&p.steady===null&&left<=8&&video){
    p.steady=2;
    play('select');
    toast('Steady · Drift paused',min(2,left));
  }
  const paused=min(dt,p.steady??0);
  if(p.steady>0)p.steady-=paused;
  // Green belongs to the recording reticle here. Steady is optional
  // and is just as useful when the cross has slipped out of the ring.
  m.ready=false;
  m.button=p.steady===null&&p.impactIn<=8&&p.impactIn>0&&video?'Steady':'';
  if(video){
    const reverse=m.order?.code==='drift'&&left<=8;
    const drift=(p.passes%2?1:-1)*(reverse?-1:1)*(dt-paused)*(left>10?1.1:3.5)*([.8,1,1.15,1.3][m.difficulty]??1);
    p.aim.x-=p.runIn.z*drift;p.aim.z+=p.runIn.x*drift;
    b.tracked+=dt;
    // Correct the residual at the roof plane with bounded acceleration.
    // The command follows the actual laser spot, including empty ground.
    const t=max(.12,left);
    b.delta.subVectors(p.aim,b.nominal).setY(0).sub(b.shift).addScaledVector(b.rate,-t)
      .multiplyScalar(3/(t*t)).clampLength(0,10);
    b.rate.addScaledVector(b.delta,dt).clampLength(0,38);
  }
  b.shift.addScaledVector(b.rate,dt);b.pos.add(b.shift);
  b.rot.setFromUnitVectors(bore,b.delta.subVectors(b.pos,b.previous).normalize());
  p.guidance=clamp(b.tracked/max(.001,b.age));
  const centered=video&&range(p.aim,p.target)<=p.tolerance;
  if(centered&&m.order?.code==='film')p.filmed+=min(left,8)-min(p.impactIn,8);
  if(centered&&p.evidence<1){
    const credit=p.evidence+(min(left,8)-min(p.impactIn,8))/6;
    // Discard only arithmetic residue at six seconds, never a missing frame.
    p.evidence=credit>=1-1e-10?1:credit;
    if(p.evidence===1)play('roomReady');
  }
  if(left>8&&p.impactIn<=8)transmit(m,f,'Quarry · Recording now. Hold that cross for six seconds.');
  m.aim=centered?1:0;m.code='LASER';m.ratio=.45+.42*clamp(b.age/b.time);
  m.text=p.pilotView?'Return to the sight':p.impactIn>8?'Correct drift':p.evidence===1?'Saved · Keep guiding':'Film cross  ·  '+(Math.floor(p.evidence*60)/10).toFixed(1)+' / 6 s';
  if(p.steady>0&&!p.pilotView)m.text='Steady '+p.steady.toFixed(1)+' s · '+m.text;
  else if(m.order?.code==='drift'&&p.impactIn<=8)m.text='Reverse drift · '+m.text;
  const contact=quarryContact(b.previous,b.pos,0);
  const floor=max(0,ground(b.pos.x,b.pos.z));
  if(contact<=1)b.pos.lerpVectors(b.previous,b.pos,contact);
  else if(b.pos.y<=floor)b.pos.y=floor;
  else return;
  m.button='';m.ready=false;
  impact(f,m,p,ground,play);
}

function tick(f,m,dt,play,toast,ground,s){
  const p=m.strike;
  m.blastAge+=dt;
  if(m.bombMiss)m.burstAge+=dt;
  s.status=p.clock=clock(limit-f.time);
  if(f.time>=limit){
    f.failure=p.hits?'The charges fired before you cleared the ridge. Fly straight to the exit.':'The charges fired into the camp. Reach the quarry before the clock runs out.';
    return;
  }
  if(!p.optics)route(f,m,p,play,s);
  else if(p.review!=null){
    p.review+=dt;
    if(p.review>=4)handover(f,m,p,toast);
  }else if(m.bomb)descent(f,m,p,dt,ground,play,toast);
  else sight(f,m,p,dt,play,toast,ground);
}
export default {spec,prepare,tick};
