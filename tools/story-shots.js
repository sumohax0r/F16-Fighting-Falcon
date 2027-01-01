// Still photography on the same render path as the game's flyby camera.
// The jet, stores, cast and weather start from each chapter's own setup.
// Blocking is in world metres. Local offsets use the flight heading, with
// -Z forward and +X starboard. Lens values are vertical degrees.
import {Euler,Vector3} from '../dist/three.module.js';
import {Flight,RAD} from '../dist/flight.js';
import {sortie,missions} from '../dist/missions.js';
import {actor} from '../dist/story-tools.js';
import {ground} from '../dist/terrain.js';
import {attach} from '../dist/payload.js';
import {weather,blendWeather} from '../dist/atmosphere.js';
import {resetScenery,traceBuildings} from '../dist/settlements.js';
import {blastSite} from '../dist/pressure.js';
import {cities,gateways,cityLots} from '../dist/skyline-plan.js';
import {carrier} from '../dist/airfields.js';
import {convoyLane,convoyDeck} from '../dist/regional-roads.js';

const V=(...a)=>new Vector3(...a),up=V(0,1,0);
export function compose(name,g,settings){
  const site=cities[['alder','summit','solana'].indexOf(name.split('-')[0])];
  const demo={tug:3,buoy:3,cutter:3,station:4,launcher:4,airlift:1,interceptor:7,rescue:6,convoy:4,gate:14,kite:8};
  const n=site||name==='cover'?1:name==='inquiry'?15:demo[name]||parseInt(name,10);
  const id=name.startsWith('sortie-')?Number(name.slice(7)):n+25;
  const m=sortie(id,{storyFlags:{boat:'people',c08:true}}),s=m.storyFlight;
  const spec=missions[id];
  const f=new Flight({...spec.start,skinSeed:317},ground,()=>{});
  attach(f,m,{});
  f.time=id<=25?55:42+n*13;
  let eye,aim,lens,roll,hdg=0,flash=0,show=true;
  function place(x,y,z,h=0,bank=0,pitch=0,burn=0){
    f.pos.set(x,y,z);hdg=h*RAD;
    f.rot.setFromEuler(new Euler(pitch*RAD,-hdg,-bank*RAD,'YXZ'));
    f.burner=burn;if(burn)f.throttle=1;
    f.sync();
  }
  const local=(x,y,z)=>V(x,y,z).applyAxisAngle(up,-hdg).add(f.pos);
  function pose(a,x,y,z,h=0,b=0,p=0){
    a.hidden=false;a.pos.copy(local(x,y,z));
    a.hdg=hdg+h*RAD;a.bank=b*RAD;a.pitch=p*RAD;
  }
  function shot(from,to,fov=32,tilt=0){
    eye=local(...from);aim=local(...to);lens=fov;roll=tilt*RAD;
  }
  function cutaway(origin,from,to,fov,tilt=0){
    place(...origin);
    show=false;shot(from,to,fov,tilt);
  }
  function impact(x,y,z,age,scale=1,kind='air'){
    (m.impacts??=[]).push({time:f.time-age,pos:local(x,y,z),kind,scale});
  }
  function companion(label,x,y,z,h,b,p){
    const a=actor(s,'fighter',label,f.pos);
    pose(a,x,y,z,h,b,p);return a;
  }
  const light=site?(name.endsWith('-night')?5:0):name==='inquiry'||demo[name]?0:spec.weather;
  settings.weather=m.weather=light;
  const w=weather(light);
  let clock=132,cover=null,sun=null;
  if(site){
    const [x,z,dx,dz]=gateways[site.style];
    const sights=[
      {coast:[[-13765,184,-13015],[-13530,80,-13400],45],road:[[-30260,590,-29800],[-28210,37,-29800],44]},
      {coast:[[46540,115,-4620],[46400,5,-4830],45],road:[[46700,645,-4690],[46645,20,-5230],53]},
      {coast:[[-4915,214,11980],[-4225,63,11980],39],road:[[-8340,420,25800],[-8780,65,24500],44]}
    ][site.style];
    resetScenery();
    const suburb=[
      [[-1900,145,670],[-1550,2,50],38],
      [[-1205,182,710],[-930,16,125],41],
      [[1445,132,-958],[960,12,-470],40]
    ][site.style];
    const country=[
      [[-1362,210,-2150],[-1090,2,-1390],39],
      [[-1770,223,-1340],[-962,6,-1034],38],
      [[-2180,154,968],[-1790,4,350],40]
    ][site.style];
    const views={
      suburb,country,
      overhead:[[0,3540,543],[0,0,0],68],
      hero:[[-415,340,870],[-28,219,-56],42],
      junction:[[316,207,384],[164,0,224],43],
      villas:site.style===1?[[305,150,1312],[-36,22,935],47]:[[-980,135,790],[-541,3,460],44],
      street:[[-27,34,208],[-38,28,-121],58],
      roofs:[[-194,465,266],[-42,275,-80],53],
      gateway:[[x+dx*382+dz*89,183,z+dz*382-dx*89],[x-dx*250,0,z-dz*250],43],
      pass:[[193,305,667],[0,150,-36],47],
      high:[[-690,3430,2870],[0,0,0],41],
      ridge:[[-4520,2580,5110],[0,0,0],18],
      avenue:[[-31,91,931],[-166,9,501],49],
      economy:[[-1840,1980,3010],[0,0,0],41],
      low:[[-173,397,818],[0,112,0],48],
      wide:[[-1840,1980,3010],[0,0,0],41]
    };
    const view=name.split('-')[1];
    settings.quality=view==='economy'?0:2;
    if(view?.startsWith('farm')){
      const lots=cityLots(site),farms=lots.filter(l=>l.spur);
      const shed=farms[Number(view.slice(4))||0],house=lots[shed.farmId];
      const eye=[house.x-shed.x-house.dz*49,25,house.z-shed.z+house.dx*49];
      const aim=[(house.x-shed.x)*.4,3,(house.z-shed.z)*.4];
      cutaway([shed.x,site.y,shed.z],eye,aim,39);
    }else if(view?.startsWith('fall')||view?.startsWith('block')){
      const tower=view.startsWith('fall');
      const target=tower?cityLots(site).find(b=>b.core&&b.x===site.x+60&&b.z===site.z+180):
        cityLots(site).filter(b=>b.district==='suburb').sort((a,b)=>
          Math.hypot(a.x-site.x-suburb[1][0],a.z-site.z-suburb[1][2])-
          Math.hypot(b.x-site.x-suburb[1][0],b.z-site.z-suburb[1][2]))[0];
      const {x,z,h}=target;
      cutaway([x,site.y,z],...(tower?[[57,h*.80,h*1.48],[0,h*.45,0],51]:[[61,59,88],[0,4,0],43]));
      const age=Number(view.replace(/^(fall|block)/,''))*.1;
      if(age>0){
        const start=tower?V(x,site.y+h*.55,z+52):V(x,site.y+h+32,z);
        const hit=traceBuildings(start,V(x,site.y+h*.55,z));
        if(!hit)throw Error('Missing test property '+name);
        blastSite(hit,tower?16:43,f.time-age,tower?'missile':'bomb',m);
        (m.impacts??=[]).push({time:f.time-age,pos:hit,kind:hit.kind,scale:tower?.49:.92});
      }
    }else if(sights[view])cutaway([0,0,0],...sights[view]);
    else cutaway([site.x,site.y,site.z],...(views[view]??[[-272,1490,1950],[0,0,0],27]));
    cover=.12;
  }else switch(name){
    // Mission board key art. Use the same actors, stores and weather as
    // each independent sortie, with the subject centered for narrow crops.
    case 'sortie-21':
      cutaway([-18900,0,8300],[-19,7,-21],[0,3,1],32,-4);
      pose(s.tug,0,0,0,-8);
      pose(s.tanker,52,0,79,41);cover=.26;
      break;
    case 'sortie-20':
      place(-20100,1800,13800,6,12,0,.7);
      shot([12,4,19],[-6,1,-2],36,4);
      pose(s.two,-35,0,-54,-4,9);pose(s.one,-6,5,-111,-4,11);
      cover=.33;break;
    case 'sortie-22':{
      const z=-26650;
      cutaway([convoyLane,convoyDeck(z,ground),z],[-7.4,3.3,-13],[0,2.3,0],28,2);
      pose(s.actors[0],0,.16,0);
      break;
    }
    case 'sortie-23':
      place(-23000,2850,37000,21,-34,8,.89);
      shot([-10,7,15],[3,1,-3],36,-15);
      pose(s.finch,19,-2,-29,-15,40,7);cover=.29;
      break;
    case 'sortie-24':
      place(-9800,3400,22800,30,20,-6);
      shot([11,-3,-10],[0,0,0],38,10);cover=.24;
      break;
    case 'sortie-18':
      place(14540,390,2183,-25,43,1,.8);
      shot([8,4,18],[-1,0,-3],33,-9);cover=.28;
      break;
    case 'sortie-25':
      place(14244,244,-325,9,-48,-3,.94);
      shot([-13,4,-13],[0,0,0],35,5);cover=.2;
      break;
    case 'tug':case 'cutter':case 'buoy':{
      const buoy=name==='buoy';
      cutaway([-35100,0,-32400],buoy?[-7,4,-9]:[-11,6,-15],[0,buoy?2.1:2,0],32);
      const a=actor(s,buoy?'beacon':'boat',buoy?'Mine buoy':name==='tug'?'Tug':'Vey cutter',f.pos);
      pose(a,0,0,0);
      break;
    }
    case 'station':
      cutaway([-27250,0,32800],[58,38,-57],[9,11,0],36);
      pose(s.pump,0,0,0);break;
    case 'launcher':case 'convoy':{
      const x=1253,z=256,y=ground(x,z);
      cutaway([x,y,z],[8,4.5,-11],[0,2.8,.6],34);
      pose(name==='launcher'?s.block.actor:s.truck,0,.16,0);
      break;
    }
    case 'interceptor':case 'kite':case 'airlift':case 'rescue':{
      const airlift=name==='airlift',rescue=name==='rescue';
      cutaway([19650,3580,-6250],airlift?[48,16,-46]:rescue?[13,4,-16]:[15,6,-14],
        [0,0,airlift?0:rescue?2:-1],airlift?34:38,-3);
      sun=[.78,.42,-.63];
      pose(airlift?s.mercy:rescue?s.heli:name==='kite'?s.kite:s.lev,0,0,0,0,8,1);
      break;
    }
    case 'gate':
      cutaway([-25100,0,15950],[-11,12,59],[24,4,0],31);
      break;
    case 'cover':
      place(-5400,3540,18800,231,-11,3);
      pose(s.mercy,-105,9,-72,3,8,2);pose(s.two,-203,3,-115,0,10,2);
      shot([19,3.5,-13],[1,-1.6,-1],32,-4);
      sun=[-.89,.36,.35];cover=.28;
      break;
    case '01':
      place(1040,2120,15900,1,-12,3);
      pose(s.mercy,-12,-1,-88,-2,-3);pose(s.two,-102,-6,-164,1,-5);
      shot([8,2.4,20],[-1,-.5,-5],35,2);
      clock=280;cover=.32;
      break;
    case '01-end':
      place(3800,4020,-6000,42,21,6);
      pose(s.mercy,44,-20,89,0,14,4);pose(s.two,75,-1,158,0,12,4);
      shot([-20,4,-18],[-2,-1,3],31,5);
      sun=[-.61,.28,-.45];cover=.31;
      break;
    case '02':
      place(-21375,930,-23520,139,-32,2);
      shot([-16,5,14],[1,-1.3,-2],33,4);
      sun=[.7,.46,.32];clock=390;
      break;
    case '02-end':{
      const x=-22027,z=-24370,y=ground(x,z);
      cutaway([x,y,z],[-13,17,25],[0,7.5,0],36);
      pose(s.posts[1],0,0,0);clock=355;
      break;
    }
    case '03':
      place(-35088,19,-28615,0,18,4);
      pose(s.boat,-22,-19,-9);pose(s.cutter,29,-19,-70,-20);
      shot([17,9,21],[-5,-5,-3],35,5);
      break;
    case '03-end':
      cutaway([-35100,0,-32400],[-20,9,-24],[2,1,6],27,2);
      pose(s.boat,0,0,0);pose(s.cutter,-2,0,33,-16);
      break;
    case '04':{
      const z=-26650,y=convoyDeck(z,ground);
      cutaway([convoyLane,y,z],[-7.4,3.7,-16],[.2,2.1,4],26,1);
      for(const [i,a] of s.convoy.entries()){
        const t=z+i*26;
        pose(a,0,convoyDeck(t,ground)-y+.02,26*i,0,0,Math.atan2(convoyDeck(t-4,ground)-convoyDeck(t+4,ground),8)/RAD);
      }
      flash=.72;break;
    }
    case '04-end':
      place(-24150,1075,-32800,148,33,8,.86);
      shot([11,5,18],[-.3,-1,-2],34,-4);flash=.46;
      break;
    case '05':
      place(-1700,2440,21800,174,28,5,.73);
      pose(s.kite,46,-6,-30,6,19,2);
      pose(s.patrol,16,1,-105,7,12);
      shot([-9,3.6,17],[2,-1,-3],34,-8);
      break;
    case '05-end':
      place(16100,2150,34000,93,-33,-3);
      pose(s.patrol,-21,3,-39,2,-29,-4);s.kite.hidden=true;
      shot([16,4,11],[-3,-.8,-4],33,8);
      break;
    case '06':
      place(32800,5190,-35900,11,-24,5,.88);
      shot([-17,8,-10],[0,-.7,1],33,-4);
      cover=.55;flash=.23;break;
    case '06-end':{
      const y=ground(33175,-37550);
      cutaway([33175,y,-37550],[-25,25,-24],[0,13,1],34,4);
      pose(s.heli,-5,18,6,-13,-3);pose(s.beacon,7,0,0);flash=.78;
      break;
    }
    case '07':
      place(44800,3460,-17400,0,6,-3);
      pose(s.tracks[0],-45,-3,-107,-4,-6);pose(s.tracks[1],-2,-3,-54,0,17,-11);
      pose(s.tracks[2],28,0,-119,3,5);
      shot([3,4,23],[0,-1,-8],30,-3);
      break;
    case '07-end':
      place(27300,2850,-32800,270,-24,1);
      for(const a of s.tracks)a.hidden=true;
      pose(s.lev,28,-1,12,0,-18,2);
      shot([-15,3,-17],[5,-1.4,2],34,3);break;
    case '08':
      place(-27500,1030,10500,89,-28,4,.64);
      pose(s.kite,-5,4,-53,1,7,-4);
      shot([10,3,17],[-3,-.9,-4],36,9);flash=.59;
      break;
    case '08-end':
      place(1998,171,2540,0,3,0);
      pose(s.kite,30,-6,-33,0,4,-4);s.kite.gear=1;
      shot([-8,6,22],[.5,-1.2,-1],31,2);flash=.29;
      break;
    case '09':
      place(22500,2700,21150,68,41,11,1);
      shot([-12,2,17],[1,-1,-2],32,-7);cover=.18;
      sun=[.05,.18,-1];break;
    case '09-end':{
      const x=45800,z=10450,y=ground(x,z);
      place(x-85,y+49,z+60,308,-23,11,.98);
      impact(0,-49,103,.56,1.65,'ground');
      shot([-16,6,-20],[2,-4,6],31,2);break;
    }
    case '10':
      cutaway([-27250,0,32800],[-48,12,70],[4,3,7],32,-3);
      pose(s.lanes[1].ship,0,0,0,-90);pose(s.lanes[1].gun,96,0,-20,-78);
      pose(s.lanes[1].shell,48,7,-10,-80);flash=.88;break;
    case '10-end':
      cutaway([-28600,0,5600],[-29,11,25],[0,6.5,0],36,1);
      pose(s.lanes[0].ship,2,0,4,-80,6);
      pose(actor(s,'heli','Mercy',f.pos),-2,12,-6,-12,3);
      flash=.48;break;
    case '11':
      place(-21500,174,4450,345,-19,1);
      shot([7,24,12],[1,0,0],37,-7);clock=420;
      break;
    case '11-end':
      place(-19800,105,-1500,184,17,4);
      shot([19,3,-12],[0,-.85,0],29,3);
      sun=[-.5,.17,.65];cover=.29;
      break;
    case '12':
      place(19650,4180,-6250,41,-49,8,.96);
      shot([9,7.6,15],[-1,-1,-2],32,7);
      clock=240;break;
    case '12-end':{
      const x=30550,z=-12200,y=ground(x,z);
      cutaway([x,y,z],[-21,15,33],[0,7,0],34,-4);
      pose(s.receivers[1],0,0,0);
      clock=220;break;
    }
    case '13':
      place(carrier.x-28,112,carrier.z+215,350,27,-7);
      shot([-10,8,19],[-1.5,-1.8,-3],33,-6);
      pose(s.vey,103,-55,-110,-23);cover=.29;
      break;
    case '13-end':
      cutaway([carrier.x,carrier.y,carrier.z],[-92,32,139],[1,11,19],30);
      pose(s.vey,-9,11,59,8,4,3);
      sun=[-.76,.17,-.58];cover=.3;
      break;
    case '14':
      cutaway([-25100,0,15950],[42,52,170],[-9,3,37],32,4);
      pose(s.ferry,0,0,56);pose(s.rescue,-30,0,96);
      clock=455;break;
    case '14-end':
      cutaway([-25100,0,13450],[-37,14,-113],[1,5,-30],30,-2);
      pose(s.ferry,0,0,-28);pose(s.rescue,-25,0,18);
      s.gates[1].leaves.forEach((a,i)=>a.pos.x+=(i?1:-1)*50);
      clock=380;break;
    case '15':
      place(9100,2120,18500,163,-38,9,.87);
      pose(s.mercy,-50,-5,-132,19);
      companion('Kite',23,0,-57,-6,38,6);
      shot([3,3.3,21],[0,-.9,-4],34,-6);cover=.32;
      break;
    case '15-end':
      place(2000,37.05,690,0,0,2);
      f.gear=f.gearTarget=1;f.grounded=true;f.surface='runway';f.speed=65;
      shot([16,.5,-20],[1,-.1,.5],22,0);cover=.31;
      break;
    case 'inquiry':
      cutaway([850,ground(850,-1845)+2.67,-1845],[-47,33,144],[4,22,0],38);
      sun=[-.62,.36,.63];clock=82;break;
    default:throw Error('Unknown frame '+name);
  }
  w.startTime=clock;
  blendWeather(w,light,15,{pos:f.pos,time:f.time+clock},g.noise);
  if(cover!==null)w.cloud=cover;
  if(name==='06-end'||name==='12-end')Object.assign(w,{mist:.055,base:3750,cloud:.46,fog:.000055});
  if(name==='15')Object.assign(w,{mist:.04,base:3000});
  if(sun)w.sun.set(...sun).normalize();
  const input={orbitX:0,orbitY:0,range:1,weaponCamera:{phase:show?'return':'outbound',apply(camera){
    camera.position.copy(eye);camera.up.copy(up);camera.lookAt(aim);
    camera.rotateZ(roll);camera.fov=lens;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();return true;
  }}};
  return {f,m,input,w,flash};
}
