import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {ground,createTerrain,resetTerrain} from '../dist/terrain.js';
import {attach} from '../dist/payload.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {strikeControls,drawStrikeOptics} from '../dist/strike-optics.js';
import {createStrikeSite} from '../dist/strike-campaign.js';
import {prepareOperation} from '../dist/operations.js';
import fuse from '../dist/long-fuse.js';

before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
});
const quiet=()=>{},stick=x=>clamp(x,-1,1);
function steer(f,m){
  const [x,y,z]=m.target.clone().sub(f.pos).toArray();
  const a=Math.atan2(x,-z)-f.heading,bearing=Math.atan2(Math.sin(a),Math.cos(a));
  const bank=clamp(bearing*1.8,-1.04,1.04);
  const climb=clamp(1.6*y*f.speed/Math.max(1300,Math.hypot(x,z)),-106,100);
  const delta=207-f.speed;
  return {roll:stick((bank-f.bank)*1.6-.15*f.roll),yaw:stick(bearing*1.2),
    pitch:stick((climb-f.climb)*.018-.21*f.pitch+.035*f.bank*f.bank),
    throttle:stick(delta*.18),burner:delta>15,brake:delta< -28};
}
function fly(mode,hz=30,steadyAt=0){
  resetTerrain();
  const f=new Flight(fuse.spec.start,ground,quiet);
  const path=fuse.spec.route.map(p=>position(...p));
  const m=prepareOperation({path,id:24,target:path[0],index:0,storyFlight:{}});
  fuse.prepare(m,m.storyFlight);
  attach(f,m,{outer:'empty',inner:'empty'});
  const p=m.strike,dt=1/hz;
  const sounds=[],toasts=[],calls=new Set(),labels=new Set();
  let firstMiss,readyText,still=0,resumed=false;
  while(!m.done&&!f.failure&&f.time<285){
    let u;
    if(!p.optics)u=steer(f,m);
    else{
      const goal=mode==='road'?p.hatch:p.target;
      const missed=(mode==='retry'||mode==='missThenHold')&&p.passes===1||mode==='spent';
      const dx=goal.x-p.aim.x-(missed&&m.bomb?90:0),dz=goal.z-p.aim.z;
      const r=p.screenUp??p.runIn;
      p.pilotView=mode==='blank'&&!!m.bomb&&p.impactIn<=8&&p.impactIn>=4;
      const handsOff=mode==='drift'&&m.bomb;
      u=strikeControls(f,m,handsOff?{}:{slewX:stick((-r.z*dx+r.x*dz)/6),slewY:stick((-r.x*dx-r.z*dz)/6)},dt);
    }
    m.action=mode!=='late'&&!(mode==='missThenHold'&&p.passes>1)&&m.ready&&p.releaseIn<.94;
    if(m.button==='Steady'){
      assert.ok(m.bomb&&p.impactIn<=8&&!m.ready);
      if(p.impactIn<=steadyAt)m.action=true;
    }
    for(let i=0;i<120/hz;i++)f.step(1/120,u,false);
    m.aim=0;m.ready=false;
    const before=steadyAt&&m.bomb?p.aim.clone():null;
    fuse.tick(f,m,dt,cue=>sounds.push(cue),text=>toasts.push(text),ground,m.storyFlight);
    if(before&&m.bomb&&p.steady!==null){
      if(before.distanceTo(p.aim)<1e-8)still+=dt;
      else resumed=true;
      assert.equal(m.button,'');
    }
    labels.add(m.storyFlight.label);
    if(m.ready)readyText=m.text;
    if(m.transmission&&m.until>=f.time)calls.add(m.transmission);
    if(m.bombMiss)firstMiss??=m.burst.clone();
  }
  return {f,m,p,firstMiss,sounds,toasts,calls,labels,readyText,still,resumed};
}

test('The Long Fuse can be flown with real terrain, stores, sight controls and a recorded descent',()=>{
  const {f,m,p,sounds,calls,labels,readyText}=fly('clear',60);
  assert.ok(labels.has('Climb 13,000 ft')&&labels.has('Sight 15,000 ft'));
  assert.ok(calls.has(fuse.spec.order));
  assert.equal(readyText,'Window open · Check paint');
  assert.equal(sounds.filter(c=>c==='roomReady').length,1);
  assert.ok(sounds.indexOf('roomReady')<sounds.lastIndexOf('gate'));
  assert.ok(!f.failure,f.failure);
  assert.ok(m.done,m.text);
  assert.equal(p.hits,1);assert.equal(p.evidence,1);assert.equal(m.loadout.bombs,1);
  assert.ok(m.blast.distanceTo(p.target)<2);
  assert.ok(m.storyFlight.clean);
  assert.match(m.storyFlight.reward,/Freehand finish/);
  assert.equal(m.sensor,null);assert.equal(p.optics,false);
});

test('Steady pauses drift for two seconds while recording continues and keeps Cross mark available',()=>{
  for(const hz of [24,60]){
    const {f,m,p,still,resumed,toasts}=fly('clear',hz,4);
    assert.ok(m.done&&!f.failure,f.failure||m.text);
    assert.ok(Math.abs(still-2)<1e-8&&resumed);
    assert.equal(toasts.filter(t=>t.includes('Drift paused')).length,1);
    assert.equal(p.evidence,1);
    assert.ok(m.storyFlight.clean&&!p.freehand);
    assert.match(m.storyFlight.reward,/Cross mark/);
  }
});

test('a spare restores Steady but cannot earn a first-pass finish',()=>{
  const {f,m,p,toasts}=fly('retry',30,6);
  assert.ok(m.done&&!f.failure,f.failure||m.text);
  assert.equal(toasts.filter(t=>t.includes('Drift paused')).length,2);
  assert.ok(!m.storyFlight.clean&&!p.freehand);
  assert.match(m.storyFlight.reward,/Recovered on pass 2/);
});

test('the plain hatch can lock and a direct hit cuts the road',()=>{
  const {f,m,p,readyText}=fly('road');
  assert.equal(readyText,'Window open · Check paint');
  assert.match(f.failure,/service hatch/);
  assert.ok(m.burst.distanceTo(p.hatch)<2);
  assert.equal(p.hits,0);
});

test('manual correction after release matters and both spent stores end the sortie',()=>{
  const {f,p,firstMiss}=fly('spent');
  assert.ok(firstMiss.distanceTo(p.target)>60);
  assert.match(f.failure,/Both bombs spent/);
  assert.equal(p.misses,2);
});

test('a spare can rescue a physical miss on a second pass',()=>{
  const {f,m,p,firstMiss,calls}=fly('retry');
  assert.ok([...calls].some(t=>t.includes('No breach')));
  assert.match(p.reviewStats,/m off · 6\.0 s filmed/);
  assert.ok(!f.failure,f.failure);
  assert.ok(m.done,m.text);
  assert.ok(firstMiss.distanceTo(p.target)>60);
  assert.equal(p.passes,2);assert.equal(m.loadout.bombs,0);
  assert.equal(m.storyFlight.clean,false);
});

test('holding fire retains both stores but runs down the charge clock',()=>{
  const {f,m,toasts,calls}=fly('late');
  assert.ok(toasts.includes('Window closed · Two aboard · Turn west'));
  assert.ok(![...calls].some(t=>t.includes('No breach')));
  assert.match(f.failure,/charges fired/);
  assert.equal(m.loadout.bombs,2);
});

test('holding the spare on the second pass reports one bomb remaining',()=>{
  const {m,toasts}=fly('missThenHold');
  assert.equal(m.loadout.bombs,1);
  assert.ok(toasts.includes('Window closed · One aboard · Turn west'));
});

test('switching away from the recording costs proof even on a direct hit',()=>{
  const {f,p,sounds}=fly('blank');
  assert.ok(!sounds.includes('roomReady'));
  assert.match(f.failure,/video/);
  assert.equal(p.hits,1);
  assert.ok(p.evidence<1);
});

test('compact quarry optics give both lids the same paint check and preserve the release input',()=>{
  const labels=[],ctx=new Proxy({fillText:t=>labels.push(t)},{get:(obj,k)=>obj[k]??quiet});
  const m={id:24,path:fuse.spec.route.map(v=>position(...v)),ready:true,aim:1,inset:{x:210,y:18,size:220}};
  fuse.prepare(m,{});
  const p=m.strike;
  p.optics=true;p.releaseIn=.5;p.frame={point:position(),span:99};
  for(const lid of [p.target,p.hatch]){
    p.aim=lid.clone();
    labels.length=0;
    drawStrikeOptics(ctx,640,320,{alt:p.altitude},m,{},true);
    assert.ok(labels.includes('WINDOW OPEN · CHECK PAINT'));
    assert.ok(labels.includes('Tap Release'));
    assert.ok(!labels.includes('RELEASE NOW'));
  }
});

test('the laser follows an unattended drifting sight off the vent',()=>{
  const {f,p}=fly('drift');
  assert.ok(f.failure);
  assert.equal(p.hits,0);
});

test('quarry scenery has separate marked and plain lids, and hides outside the sortie',()=>{
  const scene=new Scene(),update=createStrikeSite(scene);
  update({id:24});
  const vent=scene.getObjectByName('Pressure vent'),hatch=scene.getObjectByName('Road service hatch');
  assert.equal(vent.count,hatch.count+2);
  assert.ok(vent.position.y>ground(vent.position.x,vent.position.z));
  assert.ok(hatch.position.y>ground(hatch.position.x,hatch.position.z));
  update({id:24,blast:vent.position.clone(),blastAge:2});
  assert.ok(vent.position.y<hatch.position.y);
  update({id:0});
  assert.equal(vent.parent.visible,false);
});
