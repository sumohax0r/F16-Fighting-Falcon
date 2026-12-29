import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {frameLine} from '../server/frames.mjs';
import {createMultiplayer,unpackFrame} from '../dist/multiplayer-client.js';
import {airport,carrier,serviceAt,catapults} from '../dist/airfields.js';
import {Flight} from '../dist/flight.js';
import {beginRescue,stepRescue} from '../dist/rescue.js';
import {deploySeconds,cutHoldSeconds,maxDescentSeconds} from '../dist/rescue-limits.js';
import {createFormation} from '../dist/formation.js';

const noop=()=>{};
const room=(ground=()=>35,scenario='low',count=2)=>{
  const players=Array.from({length:count},(_,i)=>({id:'p'+i,team:i%2?'red':'blue',name:'Pilot '+i}));
  return new Match({players,mode:'teams',scenario,separation:8000,match:1},ground);
};
function sample(game){
  const frame=game.frame();
  const compressed=unpackFrame(JSON.parse(frameLine(frame,true)).compact);
  assert.deepEqual(compressed,JSON.parse(frameLine(frame,false)).frame);
  return compressed;
}
function pose(a,fields={}){
  return {seq:a.seq+1,life:a.life,pos:a.pos,rot:a.rot,gear:a.gear,speed:a.speed,
    burner:a.burner,crashed:false,recovery:true,...fields};
}
const canopy=(pos,status='descending',deploy=1)=>({pos,status,deploy,heading:0,bank:0});
function send(game,a,r){
  return game.state(a.id,pose(a,{crashed:true,rescue:r}));
}

test('self-inflicted losses cannot award a kill or a team point',()=>{
  const game=room(),[pilot]=game.actors.values();
  game.state(pilot.id,pose(pilot));
  game.down(pilot,pilot);
  assert.equal(pilot.kills,0);
  assert.equal(pilot.deaths,1);
  assert.equal(pilot.respawn,12);
  assert.equal(game.events[0].type,'crash');
  assert.deepEqual(game.scores,{blue:0,red:0});
});

test('manual ejection uses the same loss and chute as a shootdown even when the last hit races the pilot',()=>{
  for(const hitFirst of [false,true]){
    const game=room(),[pilot,enemy]=game.actors.values();
    const f=new Flight(pilot.spawn,game.ground,noop),m={online:true,rockets:[],flares:[],blastAge:Infinity};
    game.state(pilot.id,pose(pilot));
    const net=createMultiplayer();
    net.id=pilot.id;net.frame=sample(game);net.sample=()=>net.frame;
    net.send=(aircraft,target,r)=>{
      assert.equal(target,null);
      assert.ok(aircraft.crashed&&r);
      assert.ok(send(game,pilot,canopy(r.pos.toArray(),r.status,r.deploy)));
    };
    const formation=createFormation(net);
    if(hitFirst)game.down(pilot,enemy);
    // The last frame available to the client still shows a healthy jet.
    assert.ok(beginRescue(f,m,game.ground,true));
    formation.update(f,m,.1,noop,noop);
    assert.equal(m.code,'CHUTE');
    assert.match(f.failure,/manual ejection/i);
    assert.equal(pilot.canopy.status,'descending');
    assert.equal(game.fire(pilot.id,enemy.id,pilot.life),false);
    if(!hitFirst)game.down(pilot,enemy);
    assert.deepEqual(game.events.map(e=>e.type),[hitFirst?'kill':'crash']);
    for(let i=0;i<250&&pilot.canopy.deploy<1;i++){
      stepRescue(f,m,{},.1,game.ground);
      game.step(.1);
      net.frame=sample(game);
      formation.update(f,m,.1,noop,noop);
    }
    assert.equal(pilot.canopy.deploy,1);
    assert.equal(pilot.deaths,1);
    assert.equal(pilot.kills,0);
    assert.equal(enemy.kills,Number(hitFirst));
    assert.deepEqual(game.scores,{blue:0,red:Number(hitFirst)});
    game.sweep(pilot.canopy.pos,pilot.canopy.pos,5);
    net.frame=sample(game);
    formation.update(f,m,.1,noop,noop);
    assert.equal(m.rescue.status,'lost');
    assert.equal(m.respawn,12);
    game.step(12);
    assert.equal(serviceAt(pilot),'airport');
    assert.equal(pilot.life,2);
  }
});

test('missile loss holds the real canopy until landing, scores once, then relaunches from the team base',()=>{
  for(const index of [0,1]){
    const game=room(()=>35,'high'),pilots=Array.from(game.actors.values());
    const a=pilots[index],enemy=pilots[1-index];
    const net=createMultiplayer();net.id=a.id;
    const f=new Flight(a.spawn,game.ground,noop),m={online:true,rockets:[],flares:[],blastAge:Infinity};
    net.sample=()=>net.frame;
    net.send=(_,target,r)=>{
      assert.equal(target,null);
      if(r)assert.ok(send(game,a,{...canopy(r.pos.toArray(),r.status,r.deploy),brake:r.brake,flare:r.flare}));
    };
    assert.ok(game.state(a.id,pose(a)));
    net.frame=sample(game);
    const formation=createFormation(net);
    game.down(a,enemy);
    const limit=maxDescentSeconds(a.pos[1]);
    for(let i=0;i<limit*10;i++){
      net.frame=sample(game);
      assert.ok(!formation.update(f,m,.1,noop,noop));
      if(i===0){
        assert.equal(f.failure,'Shot down');
        assert.ok(beginRescue(f,m,game.ground));
      }
      if(a.canopy?.status==='safe')break;
      stepRescue(f,m,{},.1,game.ground);
      game.step(.1);
      assert.equal(a.life,1);
      assert.equal(a.alive,false);
    }
    assert.ok(game.time>50&&game.time<limit);
    assert.equal(m.rescue.status,'safe');
    assert.equal(a.canopy?.status,'safe');
    assert.equal(game.descending.size,0);
    assert.equal(a.respawn,3);
    assert.equal(enemy.kills,1);
    assert.equal(game.scores[enemy.team],1);
    const terminal=pose(a,{crashed:true,rescue:canopy(a.canopy.pos,'lost')});
    game.step(1);
    game.state(a.id,terminal);
    assert.equal(a.canopy.status,'safe');
    assert.equal(a.respawn,2);
    net.frame=sample(game);
    formation.update(f,m,.1,noop,noop);
    assert.equal(m.respawn,2);
    assert.equal(m.returnBase,index?'Carrier':'Runway 36');
    assert.equal(game.events.filter(e=>e.type==='beacon').length,1);
    game.step(2);
    net.frame=sample(game);
    assert.equal(formation.update(f,m,.1,noop,noop),true);
    const start=net.spawn();
    assert.ok(start.grounded&&start.gear===1&&start.throttle===0&&start.speed===0);
    assert.equal(serviceAt(start),index?'carrier':'airport');
    assert.deepEqual(start.pos,a.pos);
    game.state(a.id,{...terminal,seq:terminal.seq+1});
    assert.ok(a.alive&&a.life===2&&a.canopy===null&&a.ammo===4&&a.deaths===1);
    assert.equal(game.events.filter(e=>e.type==='respawn').length,1);
  }
});

test('a steep 12 km freefall, opening and safe touchdown propagate through both network frame formats',()=>{
  const game=room(),[a]=game.actors.values();
  a.pos=[1200,12035,9000];
  const f=new Flight({...a.spawn,pos:a.pos},game.ground,noop),m={};
  const r=beginRescue(f,m,game.ground,true);
  let falling=false,opening=false,gliding=false;
  for(let i=0;i<900;i++){
    const report={...canopy(r.pos.toArray(),r.status,r.deploy),time:r.time,openAt:r.openAt,
      heading:r.heading,bank:r.bank,dive:r.dive,brake:r.brake,flare:r.flare,freefall:r.freefall};
    assert.ok(send(game,a,report));
    const wire=sample(game).actors[0].rescue;
    assert.ok(Math.abs(wire.pos[1]-r.pos.y)<.11&&Math.abs(wire.time-r.time)<.011);
    if(r.status==='safe')break;
    assert.ok(r.status==='descending'&&wire.status==='descending');
    if(r.freefall&&r.dive>.99)falling||=wire.freefall&&wire.openAt===null&&wire.dive>.95;
    if(r.deploy>.1&&r.deploy<.9)opening||=!wire.freefall&&wire.openAt>10;
    if(r.deploy===1)gliding||=!wire.freefall&&wire.deploy===1;
    stepRescue(f,m,{slewY:r.freefall?-1:0},.1,game.ground);
    game.step(.1);
  }
  assert.ok(falling&&opening&&gliding&&r.beacon);
  assert.equal(a.canopy.status,'safe');
  assert.equal(a.respawn,3);
});

test('a freefall retry counts server time after seat separation and cannot become a beacon',()=>{
  const game=room(),[a]=game.actors.values();
  const r={...canopy(a.pos,'descending',0),time:1,openAt:null,freefall:true,dive:.5,cutting:true};
  send(game,a,r);
  const done={...r,status:'cut'};
  for(let i=1;i<=8;i++){
    game.step(.25);
    send(game,a,done);
    assert.equal(a.canopy.status,'descending');
  }
  game.step(.25);send(game,a,done);
  assert.equal(a.canopy.status,'cut');
  assert.equal(a.respawn,5);
  send(game,a,canopy(a.pos,'safe'));
  assert.equal(a.canopy.status,'cut');
  assert.equal(game.descending.size,0);
});

test('hard impacts, water, implausible landings, tall trees and canopy timeouts have longer waits',()=>{
  for(const outcome of ['impact','water','skip','jump','tree','timeout']){
    const game=room(()=>outcome==='water'?0:35);
    const [a]=game.actors.values();
    const [x,,z]=a.pos;
    if(outcome==='impact')assert.ok(game.state(a.id,pose(a,{crashed:true})));
    else if(outcome==='skip')send(game,a,canopy([x,35,z],'safe'));
    else{
      send(game,a,canopy(a.pos));
      if(outcome==='water'){
        game.step(20);send(game,a,canopy([x,0,z],'safe'));
      }
      if(outcome==='jump'){
        game.step(2);send(game,a,canopy([x+2000,35,z],'safe'));
      }
      if(outcome==='tree')send(game,a,canopy([x,49,z],'lost'));
      if(outcome==='timeout')game.step(maxDescentSeconds(a.pos[1]));
    }
    assert.ok(!a.alive&&a.respawn===12,outcome);
    assert.equal(game.descending.size,0);
    game.step(11.5);
    send(game,a,canopy([x,35,z],'safe'));
    assert.equal(a.respawn,.5);
    game.step(.5);
    assert.equal(a.life,2);
    assert.equal(serviceAt(a),'airport');
    assert.ok(!game.events.some(e=>e.type==='beacon'));
  }
});

test('status reports reject malformed state, duplicate entitlements and stale rescue traffic',()=>{
  const game=room(),[a,b]=game.actors.values();
  for(const bad of [{status:'rescued'},{pos:[0,1,NaN]},{pos:[0,1,2,3]},{deploy:2},{bank:Infinity},{heading:'0'},
      {brake:1.1},{brake:-.1},{flare:NaN},{flare:'0'},{cutting:1},{status:'cut',cutting:false},
      {freefall:true},{freefall:1},{dive:2},{dive:NaN},{time:-1},{openAt:Infinity},{time:'0'}]){
    assert.equal(send(game,a,{...canopy(a.pos),...bad}),false);
    assert.ok(a.alive);
  }
  assert.equal(game.state(a.id,pose(a,{rescue:canopy(a.pos)})),false);
  const initial=pose(a,{crashed:true,rescue:canopy(a.pos)});
  assert.ok(game.state(a.id,initial));
  game.step(2);
  assert.ok(game.state(a.id,{...initial,rescue:canopy(a.pos,'lost')}));
  assert.equal(a.canopy.status,'descending');
  game.down(a,b);
  assert.equal(b.kills,0);
  assert.equal(a.deaths,1);
  assert.equal(game.fire(a.id,b.id,a.life),false);
  game.remove(a.id);
  assert.equal(game.descending.size,0);
});

test('new reports cannot keep a chute airborne indefinitely or bypass the timeout penalty',()=>{
  const game=room(),[a]=game.actors.values();
  send(game,a,canopy(a.pos));
  const limit=maxDescentSeconds(a.pos[1]);
  for(let i=0;i<limit*4;i++){
    game.step(.25);
    send(game,a,canopy(a.pos));
    assert.ok(!a.alive);
  }
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.respawn,12);
  assert.equal(game.descending.size,0);
  game.step(11.5);
  send(game,a,canopy(a.pos));
  assert.equal(a.respawn,.5);
  game.step(.5);
  assert.equal(a.life,2);
});

test('a sustained cut survives early completion packets, scores just once and returns each team to its own base',()=>{
  for(const index of [0,1]){
    const game=room(),pilots=Array.from(game.actors.values()),a=pilots[index],enemy=pilots[1-index];
    game.state(a.id,pose(a));
    game.down(a,enemy);
    const chute={...canopy(a.pos),brake:.72,flare:.25};
    send(game,a,chute);
    const wire=sample(game).actors[index].rescue;
    assert.equal(wire.brake,.72);
    assert.equal(wire.flare,.25);
    game.step(deploySeconds);
    const holding={...chute,cutting:true},finished={...holding,status:'cut'};
    send(game,a,holding);
    for(let i=1;i<=4;i++){
      game.step(.25);
      send(game,a,i<4?holding:finished);
    }
    // Authored client progress, sequence count and retries never advance time.
    for(let i=0;i<100;i++)send(game,a,{...finished,cutProgress:1});
    assert.equal(a.canopy.status,'descending');
    game.step(cutHoldSeconds-1+.001);
    send(game,a,finished);
    assert.equal(sample(game).actors[index].rescue.status,'cut');
    assert.equal(a.respawn,5);
    assert.equal(game.descending.size,0);
    game.step(1);
    const replay=pose(a,{crashed:true,rescue:finished});
    game.state(a.id,replay);
    send(game,a,canopy(a.pos,'safe'));
    assert.equal(a.respawn,4);
    assert.equal(a.canopy.status,'cut');
    assert.ok(!game.events.some(e=>e.type==='beacon'));
    game.step(4);
    game.state(a.id,{...replay,seq:a.seq+1});
    assert.equal(a.life,2);
    assert.equal(a.canopy,null);
    assert.equal(a.deaths,1);
    assert.equal(enemy.kills,1);
    assert.equal(game.scores[enemy.team],1);
    assert.equal(serviceAt(a),index?'carrier':'airport');
  }
});

test('deployment, a release, missing reports and contact all interrupt a cut hold',()=>{
  const game=room(),[a]=game.actors.values();
  const chute=canopy(a.pos),cut={...chute,status:'cut',cutting:true};
  send(game,a,cut);
  assert.equal(a.canopy,null);
  assert.equal(a.respawn,12);
  send(game,a,{...chute,deploy:0});
  const held=(seconds,deploy=1)=>{
    for(let i=0;i<seconds*8;i++){
      game.step(.125);send(game,a,{...cut,deploy});
      assert.equal(a.canopy.status,'descending');
    }
  };
  held(2);
  held(1.5,.5);
  held(1);
  send(game,a,chute);
  held(1);
  game.step(2);
  held(1.125);
  game.sweep(a.pos,a.pos,5);
  assert.equal(a.canopy.status,'lost');
  game.step(.25);send(game,a,cut);
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.respawn,11.75);
});

test('holding the airbrake above the service ceiling remains valid beyond the old deadline',()=>{
  const game=room(),[a]=game.actors.values();
  a.pos=[0,60000,0];
  const r={...canopy([...a.pos]),brake:1};
  send(game,a,r);
  const limit=maxDescentSeconds(60000);
  assert.equal(a.respawn,limit);
  for(let i=0;i<1000;i++){
    game.step(.125);
    r.pos=[0,r.pos[1]-3,0];
    send(game,a,r);
  }
  assert.equal(a.canopy.status,'descending');
  assert.deepEqual(a.canopy.pos,[0,57000,0]);
  assert.equal(a.respawn,limit-125);
  assert.equal(sample(game).actors[0].rescue.brake,1);
  game.step(limit-125);
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.respawn,12);
});

test('an aircraft passing through a canopy loses the rescue without scoring the same kill twice',()=>{
  const game=room(),[a,b]=game.actors.values();
  a.pos=[200,500,90];b.pos=[200,500,120];
  send(game,a,canopy(a.pos));
  game.state(b.id,pose(b));
  game.step(.1);
  game.state(b.id,pose(b,{pos:[200,500,60]}));
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.respawn,12);
  assert.equal(b.kills,0);
  assert.equal(a.deaths,1);
  assert.equal(game.descending.size,0);
});

test('a beacon on the flight deck is valid above water and an undamaged canopy cannot skip the descent',()=>{
  const game=room(()=>0);
  const [a,b]=game.actors.values();
  a.pos=[carrier.x,carrier.y+60,carrier.z];b.pos=[0,3000,0];
  send(game,a,canopy(a.pos));
  send(game,b,canopy(b.pos));
  game.step(14);
  send(game,a,canopy([carrier.x,carrier.y,carrier.z],'safe'));
  assert.equal(a.canopy.status,'safe');
  assert.equal(a.respawn,3);
  assert.equal(game.events.at(-1).type,'beacon');
  // The second pilot's position is never a candidate for a weapon lock.
  assert.ok(!game.fire(a.id,b.id,a.life));
  const high=room(()=>35),[c]=high.actors.values();
  c.pos=[0,3000,0];
  send(high,c,canopy(c.pos));
  high.step(1.8);
  for(let y=2000;y>35;y-=4)send(high,c,canopy([0,y,0]));
  send(high,c,canopy([0,35,0],'safe'));
  assert.equal(c.canopy.status,'lost');
  assert.equal(c.respawn,12);
});

test('a passing missile can strike an open canopy between snapshots without a second kill',()=>{
  const game=room(()=>0,'low',3),[a,b,c]=game.actors.values();
  a.pos=[0,350,-500];b.pos=[0,350,-1000];c.pos=[0,350,0];
  game.state(b.id,pose(b));
  game.state(c.id,pose(c));
  send(game,a,canopy(a.pos));
  b.rot=[0,-1,0,0];b.target=c.id;b.lock=1;
  assert.ok(game.fire(b.id,c.id,b.life));
  game.step(.65);
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.deaths,1);
  assert.equal(b.kills,0);
  assert.deepEqual(game.scores,{red:0,blue:0});
});

test('simultaneous grounded respawns have unique positions and adequate takeoff clearance',()=>{
  for(const team of ['blue','red']){
    const game=room((x,z)=>Math.abs(z-airport.z)<2100?airport.y:-100,'low',10);
    let slot=0;
    for(const a of game.actors.values()){
      a.slot=slot++;a.team=team;
      game.state(a.id,pose(a,{crashed:true}));
    }
    game.step(12);
    const actors=sample(game).actors;
    assert.equal(new Set(actors.map(a=>a.pos.join(','))).size,10);
    for(const actor of actors){
      const base=team==='blue'?airport:carrier;
      assert.ok(actor.relaunch&&actor.gear===1&&actor.speed===0);
      assert.equal(serviceAt(actor),team==='blue'?'airport':'carrier');
      if(team==='red')assert.ok(catapults.some(rail=>Math.abs(actor.pos[0]-carrier.x-rail.x)<=.05),'on a launch rail');
      const f=new Flight({pos:actor.pos,gear:1,grounded:true,speed:0,throttle:0},game.ground,noop);
      for(let i=0;i<12*120&&f.grounded;i++)f.step(1/120,{burner:1,pitch:f.ias>145?1:0},false);
      assert.ok(!f.crashed&&!f.grounded&&f.pos.z>base.z-(base.halfLength??1600));
    }
  }
});
