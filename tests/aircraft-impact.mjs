import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {airfieldDamage} from '../dist/airfield-damage.js';
import {onStrike} from '../dist/worldDamage.js';
import {aircraftImpact} from '../dist/pressure.js';

const field=()=>35;
function strikes(t){
  const events=[];
  t.after(onStrike({strike(p,radius,time,store){events.push({p,radius,time,store})}}));
  return events;
}

test('a diving aircraft strikes the roof once and replay restores the hangar',t=>{
  const events=strikes(t),layer=airfieldDamage();
  t.after(()=>layer.dispose());
  const near=layer.add(400,-613,'hangar'),far=layer.add(400,-508,'hangar');
  const f=new Flight({pos:[2400,100,-613],pitch:-90,speed:220,throttle:.7},field,()=>{});
  for(let i=0;i<50&&!f.crashed;i++)f.step(1/120,{},false,0);
  assert.ok(f.crashed);
  const original=f.pos.clone(),m={id:0};
  assert.equal(aircraftImpact(f,m),1);
  assert.equal(aircraftImpact(f,m),0);
  assert.equal(events.length,1);
  assert.equal(events[0].store,'aircraft');
  assert.equal(events[0].time,f.time);
  assert.equal(events[0].p.y,near.boxes[0].max.y);
  assert.deepEqual(f.pos,original);
  assert.ok(near.broken&&!far.broken);
  layer.update(f.time-.01);
  assert.ok(!near.broken);
  layer.update(f.time+.5);
  assert.ok(near.broken&&!far.broken);
  assert.equal(events.length,1);
});

const jet=()=>({pos:position(-400,37,0),forward:position(1,0,0),ground:field,
  time:3,crashed:true,crashTime:0,speed:180,climb:-8,surface:'rock'});

test('scrapes, ejection, overwater, online and replay poses cause no extra blast',t=>{
  const events=strikes(t);
  for(const overrides of [{crashed:false},{crashTime:.2},{speed:70},{surface:'air'},
    {surface:'water'},{surface:'carrier'},{failure:'Aircraft destroyed by the NOVA shockwave.'}])
    aircraftImpact({...jet(),...overrides},{});
  for(const m of [{online:true},{replay:true},{rescue:{}}])aircraftImpact(jet(),m);
  assert.equal(events.length,0);
});

test('flight speed and fuel scale a ground strike while airborne structures retain their height',t=>{
  const events=strikes(t);
  for(const overrides of [{dry:true},{},{speed:360},{failure:'Collision with a building.',pos:position(-400,250,0)}])
    aircraftImpact({...jet(),...overrides},{});
  const [dry,full,fast,tower]=events;
  assert.ok(dry.radius>0&&dry.radius<full.radius&&full.radius<fast.radius);
  assert.equal(full.p.y,field());
  assert.equal(tower.p.y,250);
});
