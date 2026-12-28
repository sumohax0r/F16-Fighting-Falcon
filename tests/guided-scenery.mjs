import test from 'node:test';
import assert from 'node:assert/strict';
import {airport} from '../dist/airfields.js';
import {airfieldDamage} from '../dist/airfield-damage.js';
import {Flight,position} from '../dist/flight.js';
import {sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {launch} from '../dist/operations.js';
import {practiceBase} from '../dist/practice-bases.js';
import {pressure} from '../dist/pressure.js';
import {ballistic} from '../dist/drops.js';
import {updateFree} from '../dist/practice.js';

const quiet=()=>{},field=()=>airport.y;
const point=(z,h=12)=>position(airport.x+400,airport.y+h,z);
function setup(t,height=12){
  const layer=airfieldDamage();
  t.after(()=>layer.dispose());
  const hangar=layer.add(400,-613,'hangar');
  const f=new Flight({pos:point(-540,height).toArray(),speed:240,throttle:.7},field,quiet);
  const m=sortie(0,{targets:true});
  attach(f,m,{tip:'missile',outer:'bomb'});
  return {f,m,hangar};
}

// One simulation step spans both the wall and the intended point of contact.
for(const air of [false,true])for(const blocked of [true,false]){
  test('guided '+(air?'missile':'bomb')+' reaches the '+(blocked?'hangar':'target')+' first',t=>{
    const {f,m,hangar}=setup(t);
    m.air=air;
    m.target=point(blocked?-590:-555);
    m.site={pos:m.target.clone(),aim:m.target,hdg:0,disabled:false};
    launch(f,m,air,quiet);
    const shot=air?m.rockets[0]:m.bomb;
    f.time=.26;
    tick(f,m,f.time,quiet,quiet,field);
    assert.equal(shot.result,blocked?'miss':'hit');
    assert.equal(air?m.kills:m.hits,blocked?0:1);
    if(!blocked)return;
    assert.equal(m.burstWater,false);
    assert.ok(hangar.broken);
    assert.equal(m.impacts.length,1);
    const [event]=m.impacts;
    assert.equal(event.kind,'hangar');
    assert.equal(event.store,shot.store);
    assert.equal(event.serial,shot.serial);
    assert.ok(Math.abs(event.pos.z+570)<1e-6);
    pressure(f,m,quiet);
    assert.equal(m.fronts.length,1);
  });
}

test('a designated hangar and its collidable facade score once on simultaneous contact',t=>{
  const {f,m,hangar}=setup(t);
  m.site=practiceBase({pos:point(-613)},m);
  m.target=m.site.aim;
  launch(f,m,false,quiet);
  f.time=.26;
  tick(f,m,f.time,quiet,quiet,field);
  assert.ok(hangar.broken&&m.site.disabled);
  assert.equal(m.hits,1);
  assert.equal(m.blast.z,-570);
  assert.equal(m.fronts.length,1);
  assert.ok(!m.impacts?.length);
});

for(const hz of [30,120])test('free-aim cue finds an undesignated hangar roof at '+hz+' Hz',t=>{
  const {f,m,hangar}=setup(t,210);
  m.freeAim=true;
  f.pos.z+=-613-ballistic(f,()=>airport.y+16).point.z;
  updateFree(f,m,0,quiet,quiet,field);
  const prediction=m.prediction.point.clone(),time=m.prediction.time;
  assert.equal(prediction.y,airport.y+16);
  assert.equal(hangar.broken,false);
  m.action=true;
  updateFree(f,m,0,quiet,quiet,field);
  while(!m.impacts?.length&&f.time<10){
    f.time+=1/hz;
    updateFree(f,m,1/hz,quiet,quiet,field);
  }
  assert.ok(hangar.broken);
  assert.equal(m.impacts[0].kind,'hangar');
  assert.ok(m.impacts[0].pos.distanceTo(prediction)<.1);
  assert.ok(Math.abs(m.impacts[0].time-time)<1/hz+.001);
  assert.equal(m.prediction.point.y,airport.y);
});
