import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground,resetTerrain} from '../dist/terrain.js';
import {Flight,clamp,NM} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {orderPicker,orderSummary,tourProgress,tourXP} from '../dist/wing-tour.js';
import {careerSummary,settleSortie} from '../dist/commendations.js';
import {strikeControls} from '../dist/strike-optics.js';
import {passPilot} from './pass-pilot.js';

const quiet=()=>{},stick=n=>clamp(n,-1,1);
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
});

function fly(id,code,pilot,difficulty=1){
  resetTerrain();
  const m=sortie(id,{difficulty,wingOrders:{[id]:code}}),s=m.storyFlight;
  const f=new Flight(missions[id].start,ground,quiet);
  attach(f,m,{});
  tick(f,m,0,quiet,quiet,ground);
  for(let i=0;i<300*60&&!m.done&&!f.failure;i++){
    m.action=m.ready;
    const input=pilot(f,m,s,i);
    f.step(1/120,input,id!==24);
    f.step(1/120,input,id!==24);
    tick(f,m,1/60,quiet,quiet,ground);
  }
  return {f,m,s};
}

function river(skip=0){
  let u;
  return (f,m,s,i)=>{
    if(i%6===0)u=passPilot(f,m);
    if(skip===m.index+1)m.action=false;
    return u;
  };
}
function lantern(f,m,s){
  const range=f.pos.distanceTo(s.two.pos);
  const u=passPilot(f,{lead:s.engaged?s.two.pos:m.target,bend:320+(range-.5*NM)*.14});
  if(f.time>40&&f.time<43)u.roll=1;
  return u;
}
function finch(f,m,s){
  const lead=m.target;
  const input=passPilot(f,{lead,bend:s.label==='Finch wing'?375:410});
  const err=Math.atan2(lead.x-f.pos.x,f.pos.z-lead.z)-f.heading;
  const bearing=Math.atan2(Math.sin(err),Math.cos(err));
  if(Math.abs(bearing)>.3)input.roll=Math.sign(bearing);
  const skip=m.order.code==='rear'&&s.label==='Red';
  if(m.warning?.includes('BANK')&&(m.rockets.length||skip||s.label==='Grey'))input.roll=1;
  if(skip)m.action=false;
  return input;
}
function cargo(f,m){
  const bearing=Math.atan2(m.target.x-f.pos.x,f.pos.z-m.target.z);
  if(m.order.code==='pair'&&m.incoming)m.action=false;
  return {roll:clamp((bearing-f.heading)*3,-.56,.56)};
}
function quarry(f,m){
  const p=m.strike;
  if(p.optics){
    const dx=p.target.x-p.aim.x,dz=p.target.z-p.aim.z,r=p.screenUp??p.runIn;
    m.action=m.ready&&p.releaseIn<.94;
    return strikeControls(f,m,{slewX:stick((-r.z*dx+r.x*dz)/6),slewY:stick((-r.x*dx-r.z*dz)/6)},1/60);
  }
  const [x,y,z]=m.target.clone().sub(f.pos).toArray();
  const a=Math.atan2(x,-z)-f.heading,bearing=Math.atan2(Math.sin(a),Math.cos(a));
  const bank=clamp(bearing*1.8,-1.04,1.04);
  const climb=clamp(1.6*y*f.speed/Math.max(1300,Math.hypot(x,z)),-106,100);
  const delta=207-f.speed;
  return {roll:stick((bank-f.bank)*1.6-.15*f.roll),yaw:stick(bearing*1.2),
    pitch:stick((climb-f.climb)*.018-.21*f.pitch+.035*f.bank*f.bank),
    throttle:stick(delta*.18),burner:delta>15,brake:delta< -28};
}
function harbor(){
  let input;
  return (f,m,s,i)=>{
    if(i%6===0){
      const y=m.target===s.channel.pos?160:!m.phase?138:m.index?645:360;
      input=passPilot(f,{lead:m.target.clone().setY(y),bend:335});
      const error=Math.atan2(m.target.x-f.pos.x,f.pos.z-m.target.z)-f.heading;
      input.roll=stick(Math.atan2(Math.sin(error),Math.cos(error))*1.9);
      if(m.incoming||m.order.code==='silent'&&m.threat>.5){input.roll=-1;input.pitch=.35}
    }
    m.action=i%6===0&&m.ready&&(m.button==='Arm'||m.drop?.seconds<.1);
    return input;
  };
}
for(const [id,first,second,pilot] of [
  [18,'relay','express',river],[20,'guard','ambush',()=>lantern],
  [21,'channel','silent',harbor],[22,'shield','pair',()=>cargo],
  [23,'screen','rear',()=>finch],[24,'film','drift',()=>quarry],
  [25,'survey','sprint',river]
]){
  for(const code of [first,second])test('Wing tour · '+code+' is achievable with flight controls',()=>{
    const {m,f}=fly(id,code,pilot());
    assert.ok(m.done&&!f.failure,f.failure||m.text);
    assert.ok(m.order.met,m.order.line+' at '+f.time+' · '+m.order.progress);
    const settings={};
    const report=settleSortie(f,m,settings);
    assert.match(report,/New star \+100 XP/);
    assert.equal(tourXP(settings),100);
    assert.deepEqual(settings.wingTour,{[code]:1});
    assert.equal(settleSortie(f,m,settings),report);
  });
}
