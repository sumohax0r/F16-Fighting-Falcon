import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {packFrame} from '../server/frames.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';
import {serviceAt} from '../dist/airfields.js';
import {coreFuel} from '../dist/payload.js';

const dt=.05;
function pursuit(speed,aiCount=1){
  const players=new Map([['p',{id:'p',name:'Pilot',team:'blue'}]]);
  const game=new Match({match:1,mode:'coop',players,scenario:'low',separation:16000,aiCount},()=>0);
  const [pilot,lead,...wing]=game.actors.values();
  // Fly away outside the weapons envelope. Neither reserve fuel nor an
  // empty rack should be needed to end this pursuit.
  function step(velocity=speed){
    const [x,y,z]=pilot.pos;
    assert.ok(game.state(pilot.id,{...pilot,pos:[x,y,z+velocity*dt],speed:velocity,
      rot:[0,1,0,0],seq:pilot.seq+1,crashed:false}));
    game.step(dt);
  }
  return {game,pilot,lead,wing,step};
}

test('a sustained co-op chase ends on the clock, with staggered relief and fresh limits on respawn',()=>{
  const {game,lead,wing,step}=pursuit(150,3);
  for(let i=0;i<10/dt;i++)game.step(dt);
  assert.equal(lead.engagementTime,0,'waiting for a pilot is not combat');
  for(let i=0;i<60/dt;i++)step();
  game.paused=true;game.step(90);game.paused=false;
  assert.ok(Math.abs(lead.engagementTime-60)<dt);
  const start=game.time;
  while(!lead.servicePhase&&game.time-start<35)step();
  assert.ok(Math.abs(game.time-start-30)<=dt+.001);
  assert.equal(lead.servicePhase,'return');
  assert.equal(lead.serviceReason,'time');
  assert.equal(lead.ammo,4);
  assert.ok(lead.fuel>coreFuel/2);
  assert.ok(wing.every(a=>!a.servicePhase),'the entire wing must not peel off together');
  game.down(lead);game.step(5);
  assert.equal(lead.life,2);
  assert.equal(lead.engagementTime,0);
  assert.equal(lead.engagementDistance,0);
  assert.equal(lead.servicePhase,'');
  assert.equal(lead.serviceReason,'');
  step();
  assert.ok(lead.engagementTime>0&&lead.engagementTime<=dt);
});

test('a recall cancels an active track in the same multiplayer frame',()=>{
  const {game,lead,pilot,step}=pursuit(74);
  for(let i=0;i<90/dt-1;i++)step();
  assert.equal(lead.target,pilot.id);
  assert.ok(lead.lock>.3);
  step();
  const contact=unpackFrame(packFrame(game.frame())).actors[1];
  assert.equal(contact.servicePhase,'return');
  assert.equal(contact.target,null);
  assert.equal(contact.lock,0);
  assert.equal(game.shots.length,0);
});

test('a fast co-op chase ends on distance while still armed and returns only after a real service stop',()=>{
  const {game,lead,step}=pursuit(350);
  lead.ammo=2;
  let distance=0;
  while(!lead.servicePhase&&game.time<90){
    const [x,y,z]=lead.pos;
    step();
    distance+=Math.hypot(lead.pos[0]-x,lead.pos[1]-y,lead.pos[2]-z);
  }
  assert.equal(lead.servicePhase,'return');
  assert.equal(lead.serviceReason,'distance');
  assert.ok(game.time<80&&Math.abs(distance-27000)<50);
  assert.equal(lead.ammo,2);
  const phases=[];
  let parked;
  for(let i=0;i<260/dt;i++){
    if(lead.servicePhase!==phases.at(-1)){
      const phase=lead.servicePhase;
      phases.push(phase);
      const frame=unpackFrame(packFrame(game.frame()));
      assert.equal(frame.actors[1].servicePhase,phase||undefined);
      if(!phase)break;
      if(phase==='refuel'){
        assert.equal(serviceAt(lead),'carrier');
        parked=game.time;
      }
      if(phase==='launch'){
        assert.ok(game.time-parked>=4.99);
        assert.equal(lead.ammo,4);
        assert.equal(lead.fuel,coreFuel);
        assert.equal(lead.serviceReason,'');
      }
    }
    assert.equal(lead.lock,0);
    assert.equal(lead.target,null);
    assert.equal(game.shots.length,0);
    step(0);
  }
  assert.deepEqual(phases,['return','approach','refuel','launch','rejoin','']);
  step(0);
  assert.equal(lead.life,1);
  assert.equal(lead.servicePhase,'');
  assert.ok(lead.engagementTime>0&&lead.engagementTime<=dt);
  for(let i=0;i<30/dt&&!game.shots.length;i++)step(0);
  assert.equal(game.shots[0]?.from,lead.id,'the rearmed jet can attack again');
  assert.equal(lead.ammo,3);
});
