import {clamp,NM} from './flight.js';
import {visible} from './operations.js';
import {actor,clock,facing,nm} from './story-tools.js';
import {startBattle,tickBattle} from './story-battle.js';

const patrol=[-1600,2030,12400],turn=[-1600,2030,29200],exit=52500;
const spec={
  name:'Friendly Colors',call:'',order:'',mode:'Visual ID',icon:'eye',weather:4,duration:'5–8 min',
  brief:'Protect the patrol with Kite. Bring back the serial of the jet running for the border.',
  story:'Four jets wear Kite’s colors. Only one is on the landing register. Aster could close the strait over a coat of paint.',
  lesson:'Close at 500 kt. From behind the patrol, center its tail for 3 seconds and press Scan.',
  detail:'For Matching pair, scan the patrol and keep both jets free of hits. Kite can then spot forged bands early in Chapter 7. Bank and pull to dodge missiles. If you miss the Scan, you can still identify the runner. Follow its tail east at 500 kt or cut toward Kite’s diamond at 580 kt. Ease off at 3 NM and brake to 350 kt at 2 NM. After Photo, follow the turn. If the tail slips away, center it again before the timer drains.',
  outcome:'The jet wore Vey colors. Its serial, PA-417, belongs to Palisade.',
  facts:[['Scan & Photo','1.5 NM aft'],['Read','0.8 NM aft'],['Wing','Kite']],
  steps:['Press Scan before the patrol turns for a comparison photo.','Stop two attackers with Kite. Avoid hits to either you or the patrol for early warning in Chapter 7.','Hold fire on the runner. Track its tail for 3 s and press Photo. Close to 0.8 NM for 6 s and press Read.'],
  start:{pos:[-3400,2340,2100],hdg:171,speed:239,throttle:.74},
  route:[patrol,turn,[13200,2130,34000],[exit,2130,34000]]
};

function prepare(m,s){
  s.patrol=actor(s,'fighter','Vey patrol',patrol);
  s.patrol.hdg=Math.PI;
  s.kite=actor(s,'fighter','Kite',[-3480,2340,2027]);
  Object.assign(s,{phase:'check',arc:0,read:0,reference:false,photo:false,break:0});
}

// The genuine jet flies a left-hand holding pattern above the flight deck.
function cover(s,dt){
  const a=s.patrol;
  if(a.pos.z<turn[2]&&!s.arc){
    a.pos.z=Math.min(turn[2],a.pos.z+164*dt);
    return;
  }
  s.arc+=164*dt/4100;
  a.hdg=Math.PI-s.arc;a.bank=-.59;
  a.pos.set(turn[0]+4100*(1-Math.cos(s.arc)),turn[1],turn[2]+4100*Math.sin(s.arc));
}

// After the merge Kite stays with the deck pilot while Falcon pursues.
function guard(s,dt,ground){
  const k=s.kite,a=s.patrol,p=k.pos;
  const bearing=Math.atan2(a.pos.x-p.x,p.z-a.pos.z)-k.hdg;
  const rate=clamp(Math.atan2(Math.sin(bearing),Math.cos(bearing)),-.12,.12);
  k.hdg+=rate*dt;
  k.bank=Math.atan(rate*20);
  k.pitch=clamp((a.pos.y-p.y)/1200,-.18,.18);
  p.x+=Math.sin(k.hdg)*200*dt;p.z-=Math.cos(k.hdg)*200*dt;
  p.y=Math.max(p.y+Math.sin(k.pitch)*200*dt,ground(p.x,p.z)+180);
}

function formation(f,s){
  const k=s.kite;
  k.pos.copy(f.pos).addScaledVector(f.right,90).addScaledVector(f.forward,-60);
  k.hdg=f.heading;k.bank=f.bank;k.pitch=f.elevation;
}

function inspect(f,m,s,dt,ground){
  const a=s.runner||s.patrol,p=a.pos,d=p.distanceTo(f.pos);
  const aft=(p.x-f.pos.x)*Math.sin(a.hdg)-(p.z-f.pos.z)*Math.cos(a.hdg);
  const aligned=facing(f,p)>.92&&visible(f.pos,p,ground);
  const range=s.photo?.8:1.5;
  const inFrame=d<=range*NM&&d>=180&&aligned&&aft>.46*d;
  const job=!s.runner?'Scan':s.photo?'Read':'Photo';
  const goal=s.photo?6:3;
  s.read=clamp(s.read+dt*(inFrame?1:-.7),0,goal);
  if(s.read>goal-1e-9)s.read=goal;
  m.target=p;m.sensor=aligned&&d<4*NM?p:null;
  m.aim=s.read/goal;m.button=job;m.ready=inFrame&&s.read===goal;
  if(s.runner){
    if(inFrame)s.framed=true;
    if(m.ready)s.offered=true;
  }
  // The photograph survives a lost sight line. Only the live reading fades.
  const plate=s.read>=3?'PA-41?':'PA-4??';
  m.code=m.ready?(s.photo?'PA-417':s.runner?'PA-4??':'V-41'):s.photo?plate:'TAIL ID';
  s.label=a.label;
  const hint=m.lead?'Diamond 580 kt · Tail 500 kt':d>2*NM?(f.ias>510?'Ease to 500 kt':'Close at 500 kt'):
    d<180?'Brake · Too close':aft<=.46*d?'Drop behind the tail':
    d>range*NM?'350 kt · Close to '+range+' NM':!aligned?'Center tail':m.ready?job+' now':
    (f.ias>380?'Brake to 300 kt':'Hold tail')+' · '+job+' in '+Math.ceil(goal-s.read)+' s';
  m.text=hint+' · '+nm(d);
  if(m.ready&&m.action){
    s.read=0;m.sensor=null;m.button='';m.ready=false;m.aim=0;
    return true;
  }
  return false;
}

const weave=x=>.85*Math.sin((x-6200)/2600);

// Mark the next midline crossing beyond the near bend. Before the break
// the runner flies east with dz/dx = tan(weave), independent of speed.
function crossing(m,s){
  const p=s.runner.pos;
  if(m.lead&&m.lead.x>p.x+1800)return;
  const phase=(p.x+1800-6200)/2600;
  const x=6200+2600*Math.PI*(Math.ceil(phase/Math.PI-.5)+.5);
  if(x>=exit){m.lead=null;return}
  const step=(x-p.x)/64;
  let z=p.z;
  for(let i=0;i<64;i++)z+=step*Math.tan(weave(p.x+(i+.5)*step));
  m.lead=s.cutRoute[3].set(x,p.y,z);
}

function missed(s){
  const job=s.photo?'Read':'Photo',range=s.photo?'0.8':'1.5';
  if(s.offered)return job+' was ready. Press '+job+' before the jet crosses the boundary.';
  if(s.framed)return 'Lost at the boundary. Hold the tail in frame for '+(s.photo?6:3)+' s inside '+range+' NM.';
  return 'Jet crossed the boundary. Get behind it inside '+range+' NM and center the tail for '+job+'.';
}

// An evasive S-turn pulls the serial out of the initial photograph.
// Integrate the heading so the player can cut inside either bend.
function escape(f,m,s,dt,ground,toast,play){
  const a=s.runner;
  if(s.photo)s.break+=dt;
  const t=s.break,omega=!s.photo?0:t<12?.075:t<36?-.075:t<48?.075:0;
  a.hdg=Math.PI/2+weave(a.pos.x)+.075*(t<12?t:t<36?24-t:t<48?t-48:0);
  const curve=.85*Math.cos((a.pos.x-6200)/2600)/2600;
  const speed=s.photo?153:167;
  a.bank=Math.atan(speed*(omega+curve*speed*Math.sin(a.hdg))/9.81);
  a.pos.x+=Math.sin(a.hdg)*speed*dt;a.pos.z-=Math.cos(a.hdg)*speed*dt;
  const left=exit-a.pos.x;
  if(left<=0){f.failure=missed(s);return}
  const gap=a.pos.distanceTo(f.pos);
  if(!s.photo&&gap>3*NM)crossing(m,s);
  else m.lead=null;
  // Use the same second point on the radar and on the visor. Drop it
  // when we move in for the photo so it can't distract from the tail.
  m.path=m.lead?s.cutRoute:s.route;
  m.ratio=(s.photo?.82:.56)+.14*clamp(1-gap/20000);
  const caught=inspect(f,m,s,dt,ground);
  s.status=(m.lead?'Kite · Cut to ◇':s.photo?m.code+' · Read 6 s':'Hold fire · Photo 3 s')+' · Border '+nm(left);
  if(caught)play('select');
  if(!s.photo&&caught){
    s.photo=true;s.framed=s.offered=false;m.index=3;
    toast('PA-4?? · Follow the turn and close to 0.8 NM',4);
  }else if(s.photo&&caught){
    m.done=true;m.ratio=1;s.status='Palisade · PA-417';
    s.clean=s.reference&&!s.battle.hits&&!s.battle.escortHits;
    s.reward='PA-417 belongs to Palisade. '+(s.clean?'Beside V-41, the forged bands stand out. Kite can warn you early in Chapter 7.':
      (!s.reference?'Missed the patrol Scan. ':'')+(s.battle.hits?'Falcon hit. ':'')+
      (s.battle.escortHits?'Patrol hit. ':'')+'Kite needs a clean pair of photos for early warning in Chapter 7.');
  }
}

function tick(f,m,dt,play,toast,ground,s){
  if(f.failure||m.done)return;
  cover(s,dt);
  if(s.phase==='check'){
    formation(f,s);
    s.kite.pos.y=Math.max(s.kite.pos.y,ground(s.kite.pos.x,s.kite.pos.z)+20);
    const d=s.patrol.pos.distanceTo(f.pos);
    s.status='Bonus Scan · Patrol turns in '+clock((turn[2]-s.patrol.pos.z)/164);
    m.ratio=.2*clamp(1-d/11000);
    s.reference=inspect(f,m,s,dt,ground);
    if(!s.reference&&!s.arc)return;
    if(d>9000){f.failure='The patrol came under fire out of reach. Close with reheat.';return}
    if(s.reference)play('select');
    toast(s.reference?'V-41 saved · Keep both jets unharmed':'Scan missed · Defend the patrol anyway',3);
    s.phase='combat';s.read=0;m.index=1;m.sensor=null;m.action=false;
    startBattle(f,m,s,{wingman:s.kite,escort:s.patrol,range:8300,bearing:s.patrol.hdg,firstShot:3});
    for(const [i,j] of s.battle.jets.entries())j.label=(s.reference?'V-41 copy ':'Attacker ')+(i+1);
  }
  if(s.phase==='combat'){
    const clear=tickBattle(f,m,s,dt,play,toast,ground);
    if(s.battle.inbound){
      m.warning='MISSILE ON FALCON · BANK + PULL';
      if(!s.battle.wingKills&&s.battle.remaining===2)
        s.status='Falcon takes 1 · Kite takes 2';
    }
    if(s.battle.rounds.some(r=>r.victim===s.patrol))s.beat=1;
    m.ratio=.2+.18*(2-s.battle.remaining);
    if(!clear||f.failure)return;
    s.phase='pursuit';s.beat=2;m.index=2;
    s.runner=actor(s,'fighter','Third band',spec.route[2]);
    s.route=m.path;
    s.cutRoute=[...s.route.slice(0,2),s.runner.pos,s.runner.pos.clone()];
    s.runner.hdg=Math.PI/2;
    m.action=false;m.warning='';m.incoming=null;m.threat=0;
    toast(s.reference&&!s.battle.hits&&!s.battle.escortHits?'V-41 intact · Match the runner’s tail':
      'Comparison lost · The serial still counts',3);
  }
  guard(s,dt,ground);
  escape(f,m,s,dt,ground,toast,play);
}
export default {spec,prepare,tick};
