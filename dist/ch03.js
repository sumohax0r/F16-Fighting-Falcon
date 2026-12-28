import {position,NM,clamp} from './flight.js';
import {actor,burst,nm} from './story-tools.js';
import {createBattery,tickBatteries} from './batteries.js';
import {tickSite} from './story-battle.js';

const coast=[-32900,32,-29750],launch=[-35100,0,-28600],speed=24;
const buoys=[-30600,-32600,-34600].map(z=>[launch[0],10,z]);
const spec={
  name:'The White Pennant',call:'',order:'',icon:'target',weather:0,mode:'Harbor defense',duration:'5–8 min',
  brief:'Silence the Port Alder battery and guide the pilot boat through three mines.',
  story:'A white pennant gives a harbor pilot safe passage on both shores. Someone on the seawall has decided to shoot anyway.',
  lesson:'Fly within 3.3 NM of the white pennant to locate the battery. If already marked, aim straight at it. Fire on green.',
  detail:'The cutter has two interceptors. Turn on SCAN, then bank and pull on launch. After the battery falls, slow to 260 knots. Each sonar fix buys 8 seconds to aim before sight starts fading. Only a low pass ahead of the boat restores sight. A third hit sinks the boat. Keep the hull intact for Pilot light.',
  outcome:'The pilot carries the harbor log out of Port Alder under a Vey escort.',
  facts:[['Pilot boat','White pennant'],['Sonar link','1.6 NM'],['Link altitude','Below 3,000 ft']],
  steps:['Destroy the shore battery before the cutter runs out of interceptors.','Fly within 1.6 NM of the boat below 3,000 ft for sonar. Shoot each buoy before the boat reaches it.','After clearing all three, pass low ahead of the boat so the cutter can take over.'],
  start:{pos:[-35700,1150,-13900],hdg:3,speed:185,throttle:.52},
  route:[launch,coast,...buoys]
};

function prepare(m,s){
  Object.assign(s,{
    boat:actor(s,'boat','White pennant',launch),
    cutter:actor(s,'boat','Vey cutter',[-34200,0,-29800]),
    battery:createBattery(s,coast,'Seawall',{range:6350,gunRange:2900,ammo:3}),
    buoys:buoys.map((p,i)=>actor(s,'beacon','Mine buoy '+(i+1),[p[0],0,p[2]],true)),
    shell:actor(s,'missile','Shore fire',coast,true),interceptor:actor(s,'missile','Vey defense',launch),
    lead:position(),hull:3,contact:1,intercepts:2,next:25,leg:0,linked:false,fix:!!s.flags.c02
  });
  s.cutter.hdg=Math.PI;
  s.shell.hidden=s.interceptor.hidden=true;
  s.battery.actor.hidden=!s.fix;
  for(const b of s.buoys)b.hidden=true;
  m.index=s.fix?1:0;m.target=m.path[m.index];
}

function hit(f,m,s,play,toast){
  (m.impacts??=[]).push({kind:'water',sea:true,pos:s.boat.pos.clone(),scale:.62,time:f.time});
  play('impact');
  if(!--s.hull){
    s.boat.hidden=true;
    f.failure=s.battery.dead?'Pilot boat lost. Rejoin low for each sonar fix and shoot ahead of the boat.':
      'Shore fire sank the pilot boat. Destroy the launcher before the cutter runs out of cover.';
  }else toast('Pilot boat hit · Hull '+s.hull+'/3',3);
}

function home(round,p,step){
  const v=position().subVectors(p,round.pos),d=v.length();
  round.hdg=Math.atan2(v.x,-v.z);
  round.pitch=Math.atan2(v.y,Math.hypot(v.x,v.z));
  round.pos.lerp(p,Math.min(1,step/Math.max(.001,d)));
  return d<=step;
}

// The cutter closes from the north. Its two defensive rounds have to reach
// the sea skimmer before it reaches the pilot, even after the site goes down.
function seawall(f,m,s,dt,play,toast){
  const {shell,interceptor,cutter,boat}=s;
  if(cutter.pos.z<boat.pos.z-240)cutter.pos.z+=22*dt;
  if(!s.battery.dead&&f.time>=s.next){
    s.next=f.time+[34,30,27,25][m.difficulty];
    shell.pos.copy(m.path[1]);shell.hidden=false;
    if(!s.beat)s.beat=1;
    play('alert');toast('Shore launch · Pilot boat targeted',3);
  }
  if(shell.hidden)return;
  if(home(shell,boat.pos,250*dt)){
    shell.hidden=interceptor.hidden=true;
    hit(f,m,s,play,toast);
    return;
  }
  if(interceptor.hidden&&s.intercepts&&shell.pos.distanceTo(cutter.pos)<1150){
    s.intercepts--;interceptor.hidden=false;
    interceptor.pos.copy(cutter.pos);interceptor.pos.y=5;
  }
  if(!interceptor.hidden&&home(interceptor,shell.pos,560*dt)){
    shell.hidden=interceptor.hidden=true;
    burst(m,f,shell.pos);play('airBurst');
    toast('Vey intercept · '+s.intercepts+' left',3);
  }
}

function finish(m,s){
  m.done=true;m.ratio=1;
  s.clean=s.hull===3;
  s.reward=s.clean?'The pilot and the log came through without a scratch.':'The pilot saved the log. The boat needs repairs in Vey.';
}

function tick(f,m,dt,play,toast,ground,s){
  if(m.done||f.failure)return;
  const {battery,boat,cutter}=s;
  if(!s.placed){
    const p=battery.actor.pos;
    p.y=ground(p.x,p.z);m.path[1].y=p.y+15;s.placed=true;
  }
  m.ratio=Math.max(m.ratio||0,.15*clamp(1-f.pos.distanceTo(boat.pos)/15000));
  m.warning='';m.button='';m.aim=0;m.ready=false;
  tickBatteries(f,m,s,[battery],dt,play,toast,ground);
  if(f.failure)return;
  if(!battery.dead||!s.shell.hidden)seawall(f,m,s,dt,play,toast);
  if(f.failure)return;
  const distance=f.pos.distanceTo(boat.pos);
  const hull='Hull '+s.hull+'/3';
  s.status=hull;
  if(!battery.dead){
    if(!s.fix&&distance>6200){
      s.label=boat.label;m.target=boat.pos;
      s.status=hull+' · Gun fix at 3.3 NM';
      m.text='Close to 3.3 NM for shore fix · '+nm(distance);
      return;
    }
    if(!s.fix)toast('Shore battery located',2);
    s.fix=true;battery.actor.hidden=false;
    m.index=1;
    s.site??={pos:m.path[1],label:'Shore battery'};
    if(tickSite(f,m,s,dt,play,toast,ground,s.site)){
      battery.dead=battery.actor.hidden=true;battery.active=false;
      toast('Guns down · Sonar within 1.6 NM below 3,000 ft',4);
    }
    s.status=hull+' · Vey × '+s.intercepts;
    return;
  }
  if(!s.shell.hidden||m.incoming){
    m.text=m.incoming?'Bank and pull · Evade missile':'Last round inbound · Cover pilot';
    m.target=boat.pos;s.label=boat.label;
    return;
  }
  s.beat=2;
  boat.pos.z-=speed*dt;
  cutter.hdg=0;cutter.pos.z-=speed*dt;
  const buoy=s.buoys[s.leg],gap=boat.pos.z-buoy.pos.z;
  const low=distance<=1.6*NM&&f.alt<914.4,leading=low&&f.pos.z<boat.pos.z;
  // A sonar fix buys one aiming window, even if the pilot keeps circling aft.
  if(leading||buoy.cleared||!s.linked||f.time>=s.graceUntil){
    s.contact=clamp(s.contact+dt*(leading?.16:-1/[55,48,45,40][m.difficulty]));
    if(!s.contact){
      f.failure='The pilot lost the channel. Fly low ahead of the pennant between shots.';
      return;
    }
  }
  m.ratio=.25+.75*clamp((launch[2]-boat.pos.z)/6000);
  m.index=2+s.leg;
  if(!s.linked&&!buoy.cleared&&low){
    s.linked=true;buoy.hidden=false;s.graceUntil=f.time+8;
    s.mine={pos:m.path[m.index],label:buoy.label};
    play('gate');
    toast('Sonar fix · Destroy '+buoy.label,2);
  }
  const left=Math.max(0,Math.ceil(gap/speed));
  const cutterReady=!cutter.hidden&&cutter.pos.distanceTo(boat.pos)<1.6*NM;
  const status=hull+' · Sight '+Math.ceil(s.contact*100)+'% · '+left+' s';
  if(s.contact<.4){
    m.warning='LOSING SIGHT · PASS LOW AHEAD';
    if(!s.lostSight){s.lostSight=true;play('alert')}
  }else if(s.lostSight&&s.contact>=.75){
    s.lostSight=false;
    toast('Pilot boat back in sight',2);
  }
  if(s.linked&&!buoy.cleared){
    if(tickSite(f,m,s,dt,play,toast,ground,s.mine)){
      Object.assign(m.impacts.at(-1),{kind:'water',sea:true});
      buoy.hidden=buoy.cleared=true;
      toast(cutterReady&&s.buoys.every(b=>b.cleared)?'Channel clear · Pass low ahead for handoff':'Buoy destroyed · Circle back',3);
    }
  }else{
    s.label=boat.label;m.target=s.lead.set(boat.pos.x,480,boat.pos.z);
    m.aim=s.contact;
    if(buoy.cleared){
      m.target.z-=350;
      s.label='Lead north';
      const handoff=cutterReady&&s.buoys.every(b=>b.cleared);
      if(handoff&&leading&&!s.wasLeading){
        toast('Vey cutter has the escort',3);
        finish(m,s);
        return;
      }
      m.text=(leading?'In sight · Circle back':handoff?'Cutter handoff · Pass low ahead':'Pass ahead · Below 3,000 ft within 1.6 NM')+' · Boat '+nm(distance);
    }else m.text='Sonar · Below 3,000 ft inside 1.6 NM · '+nm(distance);
  }
  s.wasLeading=leading;
  s.status=status;
  if(gap>0||f.failure)return;
  if(!buoy.cleared){
    // A shot arriving after the pilot cannot be redirected at the next buoy.
    if(m.rockets.length){
      burst(m,f,m.rockets[0].pos);m.rockets.length=0;
    }
    buoy.hidden=true;hit(f,m,s,play,toast);
    if(f.failure)return;
  }
  s.linked=false;
  if(++s.leg===s.buoys.length)finish(m,s);
}
export default {spec,prepare,tick};
