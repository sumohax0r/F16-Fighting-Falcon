import test from 'node:test';
import assert from 'node:assert/strict';
import {stepNpcService} from '../dist/npc-service.js';
import {carrier,catapults,serviceAt} from '../dist/airfields.js';
import {coreFuel,fuelFlow} from '../dist/payload.js';
import {relief,scenarios} from '../server/simulation.mjs';

const terrain=relief(new URL('../dist/fjord.bin',import.meta.url));
const jet=props=>({pos:[2000,760,-3700],heading:.85,speed:240,ammo:4,alive:true,...props});
const xyz=p=>[p.x??p[0],p.y??p[1],p.z??p[2]];

test('idle, cruise and combat consume finite fuel using the same flow as the player',()=>{
  const idle=jet({burner:1}),cruise=jet({throttle:.6}),fight=jet({throttle:1,burner:1,turn:.24,speed:370});
  for(const a of [idle,cruise,fight]){
    const start=[...a.pos];
    for(let i=0;i<100;i++)assert.equal(stepNpcService(a,.1,terrain,a!==idle?scenarios.low:null),false);
    assert.deepEqual(a.pos,start,'combat movement belongs to the pilot AI');
  }
  assert.ok(idle.fuel<coreFuel&&idle.fuel>cruise.fuel&&cruise.fuel>fight.fuel);
  assert.ok(Math.abs(cruise.fuel-(coreFuel-10*fuelFlow(.6,0)))<1e-6);
  assert.ok(fight.fuel<coreFuel-10*fuelFlow(1,1));
});

test('pursuit counts time or path length across changes of target, excluding idle and paused ticks',()=>{
  for(const [speed,seconds,reason] of [[180,90,'time'],[450,60,'distance']]){
    for(const hz of [30,60,240]){
      const a=jet({speed,ammo:2}),dt=1/hz;
      for(let i=0;i<seconds*hz-1;i++){
        const target=i<30*hz?scenarios.low:scenarios.sea;
        assert.equal(stepNpcService(a,dt,terrain,target),false);
        if(i===20*hz){
          const [t,d]=[a.engagementTime,a.engagementDistance];
          for(let n=0;n<hz;n++)stepNpcService(a,dt,terrain,null);
          stepNpcService(a,0,terrain,target);
          assert.deepEqual([a.engagementTime,a.engagementDistance],[t,d]);
        }
      }
      assert.equal(stepNpcService(a,dt,terrain,scenarios.low),true);
      assert.equal(a.servicePhase,'return');
      assert.equal(a.serviceReason,reason);
      assert.equal(a.ammo,2);
      assert.ok(a.fuel>900,'diverts even with fuel above the low fuel warning');
      assert.ok(Math.abs(a.engagementTime-seconds)<1e-7);
      assert.ok(Math.abs(a.engagementDistance-speed*seconds)<1e-5);
    }
  }
});

test('a full squadron staggers its returns even if ordered to pursue at the same instant',()=>{
  const times=new Set();
  for(let slot=0;slot<25;slot++){
    const a=jet({slot});
    for(let i=0;i<1150&&!a.servicePhase;i++)stepNpcService(a,.1,terrain,scenarios.low);
    assert.equal(a.serviceReason,'time');
    times.add(Math.round(a.engagementTime));
  }
  assert.equal(times.size,25);
  assert.equal(Math.min(...times),90);
  assert.equal(Math.max(...times),114);
});

function sortie(a,target,field,dt){
  const phases=[],p=a.pos,initialAmmo=a.ammo;
  let wait=0,prior=xyz(p),fuel=a.fuel;
  for(let i=0;i<540/dt;i++){
    const current=a.servicePhase;
    const busy=stepNpcService(a,dt,terrain,target);
    const [x,y,z]=xyz(p);
    if(a.servicePhase!==phases.at(-1))phases.push(a.servicePhase);
    assert.equal(a.pos,p,'a tracked aircraft must preserve its position object');
    assert.equal(a.alive,true);
    assert.ok(Number.isFinite(a.hdg??a.heading)&&Number.isFinite(a.pitch)&&Number.isFinite(a.turn));
    assert.ok(y>=terrain(x,z),'terrain clearance');
    assert.ok(Math.hypot(x-prior[0],y-prior[1],z-prior[2])<=640*dt+.01,'no teleporting');
    if(current==='refuel')wait+=dt;
    if(a.servicePhase==='refuel'){
      assert.equal(a.speed,0);
      assert.equal(serviceAt(a),field);
      if(field==='carrier'){
        const rail=catapults[a.slot%2];
        assert.equal(a.sortie.tz,carrier.z+carrier.touchdown);
        assert.equal(x,carrier.x+rail.x);
        assert.equal(z,carrier.z+rail.z);
      }
      assert.equal(a.ammo,initialAmmo);
    }
    if(a.fuel>fuel){
      assert.equal(current,'refuel');
      assert.equal(serviceAt(a),field);
      assert.ok(wait>=5-1e-6&&wait<=5+dt+1e-6);
      assert.equal(a.fuel,coreFuel);
      assert.equal(a.ammo,4);
    }
    fuel=a.fuel;prior=[x,y,z];
    if(!busy)break;
  }
  assert.deepEqual(phases,['return','approach','refuel','launch','rejoin','']);
  assert.equal(a.gear,0);
  assert.equal(a.sortie,null);
  assert.ok(a.fuel>0&&a.fuel<coreFuel);
  const [x,,z]=xyz(p),[tx,,tz]=xyz(target);
  assert.ok(Math.hypot(x-tx,z-tz)<3900,'back in pursuit range');
}

test('array positions return to the airport from each multiplayer theater and rejoin after a full service stop',()=>{
  for(const [slot,target] of Object.values(scenarios).entries()){
    sortie(jet({pos:[...target],heading:0,slot,fuel:coreFuel,ammo:0}),target,'airport',.05);
  }
});

test('Free Flight vector positions use both carrier catapults on low fuel, even with missiles remaining',()=>{
  for(const slot of [0,1]){
    const target={x:-3000,y:1800,z:29500};
    sortie({slot,pos:{...target},hdg:2.65,turn:-.09,speed:275,ammo:2,fuel:515,alive:true},target,'carrier',1/60);
  }
});

test('reserves account for the distance home and the time to descend from altitude',()=>{
  const near=jet({fuel:685}),far=jet({fuel:685,pos:[...scenarios.sea]});
  const high=jet({fuel:685,pos:[2000,14000,0]});
  assert.equal(stepNpcService(near,.1,terrain,scenarios.sea),false);
  assert.equal(stepNpcService(high,.1,terrain,scenarios.sea),true);
  assert.equal(stepNpcService(far,.1,terrain,scenarios.sea),true);
  assert.equal(far.servicePhase,'return');
  for(let i=0;i<30;i++)stepNpcService(far,.1,terrain,scenarios.sea);
  assert.ok(far.fuel<near.fuel);
});

test('a long sortie has enough fuel to rejoin and fight, without a second service stop',()=>{
  const target=[39000,9800,-38000];
  const a=jet({pos:[...target],heading:0,ammo:0,fuel:coreFuel});
  sortie(a,target,'airport',.1);
  for(let i=0;i<150;i++)assert.equal(stepNpcService(a,.1,terrain,target),false);
});

test('an empty room holds the serviced aircraft parked until there is a target',()=>{
  const a=jet({ammo:0});
  for(let i=0;i<3000;i++)stepNpcService(a,.1,terrain,null);
  assert.equal(a.servicePhase,'refuel');
  assert.equal(serviceAt(a),'airport');
  assert.equal(a.fuel,coreFuel);
  assert.equal(a.ammo,4);
  for(let i=0;i<100;i++)stepNpcService(a,.1,terrain,[125000,900,-12000]);
  assert.equal(a.servicePhase,'refuel','wait for the contact to come within round-trip range');
  stepNpcService(a,.1,terrain,scenarios.low);
  assert.equal(a.servicePhase,'launch');
});

test('a dry jet glides to a forced landing instead of refilling in mid-air',()=>{
  const a=jet({fuel:0});
  const initialY=a.pos[1];
  stepNpcService(a,.1,()=>0,scenarios.low);
  assert.ok(a.pos[1]<initialY&&a.pos[1]>0);
  for(let i=0;i<900;i++)stepNpcService(a,.1,()=>0,scenarios.low);
  assert.equal(a.servicePhase,'lost');
  assert.equal(a.fuel,0);
});
