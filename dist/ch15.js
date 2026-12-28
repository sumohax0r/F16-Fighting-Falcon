import {clamp,FT,NM,position} from './flight.js';
import {onPrimary} from './field.js';
import {actor,nm} from './story-tools.js';
import {createBattery,tickBatteries} from './batteries.js';
import {tickSite,startBattle,tickBattle} from './story-battle.js';

const emitter=[3000,425,5200],airlift=[10500,3600,2700],base=[2000,1080,21200];
const spec={
  name:'Read It Back',call:'',order:'',mode:'Coastal defense',icon:'sunset',weather:4,duration:'6–9 min',
  brief:'Silence the relay, defend Mercy and stop on runway 36.',
  story:'Mercy is retracing the airlift route. The original harbor tape is on your knee. A false clearance will steepen Mercy’s gentle descent, sending the crew straight into the hills.',
  lesson:'Cross the hills at 7,000 ft and 390+ kt. Aim down at the relay inside 2.7 NM. On lock, press Space or tap Fire.',
  detail:'Bank and pull to dodge the relay’s missile. Climb southeast to 10,000 ft at 400+ kt. Close within 2 NM of Mercy and intercept three raiders. Turn west over water for final. Lower gear, line up on 360° at 145–175 kt, flare and brake to a stop. For a clean run, bring both aircraft home undamaged.',
  outcome:'The tape goes on the public record. The keeper writes one name back onto the ferry list.',
  facts:[['Missiles','6'],['Runway','36'],['Final','145–175 kt']],
  steps:['Silence the coastal relay','Protect Mercy on the return crossing','Land and stop on runway 36'],
  start:{pos:[-16800,2240,10000],hdg:76,speed:237,throttle:.65},
  route:[emitter,[10500,2800,22500],base,[2000,382,7900],[2000,37,1320]]
};

function prepare(m,s){
  s.phase='relay';
  s.mercy=actor(s,'bomber','Mercy',airlift);
  s.mercy.hdg=Math.PI;
  s.sites=[createBattery(s,emitter,'False relay',{range:6600})];
  s.glide=position();
  s.label='False relay';
  m.target=m.path[0];
}

function recovery(f,m,s){
  const {x,z}=f.pos,r=z-1320,off=x-2000;
  const aligned=r<17500&&r>0&&Math.abs(off)<Math.max(180,r*.25)&&Math.cos(f.heading)>.62;
  const airborne=!f.grounded&&!f.settling;
  // A normal flare can float several hundred metres past the threshold.
  // Once high over the strip, commit to another circuit until back on final.
  const missed=r<=0&&f.agl>26||r< -450&&(f.agl>14||!onPrimary(x,z))||r< -1500;
  if(airborne&&s.phase==='final'&&missed)
    s.goAround=true;
  if(airborne&&!aligned&&(s.goAround||s.phase==='base')){
    s.phase='base';s.label='South approach';m.index=2;m.target=m.path[2];
    m.text=s.goAround&&f.alt<1000?'Go around · Climb to 3,500 ft':
      'Join final over water · 3,500 ft · 290 kt';
    s.status='Runway 36 · '+nm(f.pos.distanceTo(m.target));
    if(Math.hypot(off,z-base[2])<2000){s.phase='final';s.goAround=false}
    return;
  }
  s.goAround=false;
  s.phase='final';s.label='Runway 36';m.index=r>6580?3:4;
  const slope=36.92+.0524*Math.max(0,r);
  const ahead=clamp(r-1700,0,32000);
  m.target=s.glide.set(2000,36.92+.0524*ahead,Math.min(z-300,1320+ahead));
  m.ratio=.7+.22*clamp(1-r/23000);
  s.status='360° · '+Math.round(slope*FT)+' ft';
  if(f.settling)m.text='Hold steady · Wheels settling';
  else if(f.grounded){
    const correct=f.landingRunway===36&&onPrimary(x,z);
    s.status='Runway 36';
    m.text=correct?'Brake to a full stop':'Go around · Land north on 36';
    if(f.speed<2){
      if(!correct){f.failure='Land heading north and stop on runway 36.';return}
      m.done=true;m.ratio=1;
      s.clean=!s.battle.escortHits&&!f.gearFailure&&!f.damage;
      const falcon=f.damage?'Falcon One took '+Math.max(1,Math.round(f.damage*100))+'% damage':'Falcon One took no damage';
      const mercy=s.battle.escortHits?'Mercy took '+s.battle.escortHits+' hit'+(s.battle.escortHits===1?'':'s'):'Mercy came through untouched';
      s.reward=s.clean?'Both aircraft home intact. The hearing opens with the original tape.':
        falcon+(f.gearFailure?' and needs gear repairs':'')+'. '+mercy+'. The keeper plays the tape at the hearing.';
      m.text='Falcon One home · Evidence delivered';
    }
  }else{
    const guidance=Math.abs(off)>24?Math.round(Math.abs(off))+' m '+(off>0?'left':'right'):
      Math.cos(f.heading)<.9993?'Straighten onto 360°':
      f.alt>slope+26?'High · Descend':f.alt<slope-26?'Low · Raise nose':'On glide path';
    m.text=f.agl<14?(f.climb< -3.4?'Flare · Ease nose up':f.climb>=-.35?'Lower nose slightly':'Hold steady'):
      f.ias>230?'Slow to 210 kt · '+guidance:f.gear<.98?'Lower gear · '+guidance:guidance+' · 145–175 kt';
  }
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure||f.crashed)return;
  const site=s.sites[0],plane=s.mercy,p=plane.pos;
  if(!s.placed){
    site.actor.pos.y=ground(emitter[0],emitter[2]);
    s.placed=true;
  }
  if(!plane.hidden){
    const forced=!site.dead&&p.z>6600;
    if(forced&&!s.diving){
      s.diving=true;
      if(!m.incoming&&!m.warning)toast('Mercy descending into the hills · Silence relay',3);
    }
    const descent=forced?-19:clamp((3000-p.y)*.1,-3,17);
    plane.pitch=Math.atan2(descent,105);
    p.z+=105*dt;p.y+=descent*dt;
    if(p.y<Math.max(0,ground(p.x,p.z))+50){
      f.failure='Mercy followed the false descent. Destroy the relay before she reaches the coast.';
      return;
    }
    if(p.z>32000&&s.phase==='join'){
      f.failure='Mercy reached the patrol without cover. Climb and close at 400 kt or faster.';
      return;
    }
    if(p.z>36000&&s.phase!=='fight')plane.hidden=true;
  }
  if(!site.dead||m.incoming?.battery||m.batteryState?.volley)
    tickBatteries(f,m,s,s.sites,dt,play,toast,ground);
  if(f.failure)return;
  if(!site.dead){
    if(p.z>4700)s.beat=1;
    const hit=tickSite(f,m,s,dt,play,toast,ground,site.actor);
    const clearance=Math.max(0,p.y-Math.max(0,ground(p.x,p.z)));
    s.status=(s.diving?'Mercy ↓ ':'Mercy ')+Math.round(clearance*FT)+' ft AGL';
    const d=f.pos.distanceTo(m.target);
    m.ratio=.25*clamp(1-d/21000);
    if(d>7600&&f.pos.x<emitter[0])m.text='Cross ridge · 7,000 ft · 390+ kt';
    if(!hit)return;
    site.dead=site.actor.hidden=true;site.active=false;
    s.phase='join';m.index=1;
    s.relayReport=true;
  }
  if(s.phase==='join'){
    s.label='Mercy';m.target=p;
    const d=f.pos.distanceTo(p);
    s.status=p.y<2999?'Mercy climbing':'Mercy on course';
    if(s.relayReport&&!m.incoming&&!m.warning&&!m.batteryState?.volley){
      s.relayReport=false;
      toast('Relay silent · '+s.status,3);
    }
    m.text='Join within 2 NM · 10,000 ft · 400+ kt';
    m.ratio=.25+.2*clamp(1-d/17000);
    if(d>2*NM||m.incoming||m.batteryState?.volley)return;
    s.phase='fight';
    startBattle(f,m,s,{escort:plane,count:3,wingman:!!(s.flags.c13||s.flags.c14),firstShot:s.flags.c14?13.5:6,
      escortHP:3,range:8100,limit:145,bearing:Math.PI});
    toast(s.battle.wing?'Kite covers the second raider':'Three raiders · Engage south');
  }
  if(s.phase==='fight'){
    m.ratio=.45+.25*(1-s.battle.remaining/3);
    if(!tickBattle(f,m,s,dt,play,toast,ground))return;
    s.phase='base';s.beat=2;s.reportDelay=9;
    toast('Lane clear · North Coast runway 36');
  }
  if(s.reportDelay>0&&s.phase==='base'&&!m.incoming&&!m.warning){
    s.reportDelay-=dt;
    if(s.reportDelay<=0)toast(s.battle.escortHits?'Mercy clear · Crew bringing a damaged plane home':
      'Mercy clear · Crew and aircraft safe',4);
  }
  recovery(f,m,s);
}
export default {spec,prepare,tick};
