import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {tickStoryFlight} from '../dist/story-flights.js';
import double from '../dist/double.js';
import night from '../dist/night-shift.js';

const ocean=()=>-30,quiet=()=>{};
// Exercise the actual sortie ticks with a fixed player sight and two
// simultaneous, moving contacts. Hold the other actors on their normal routes.
function encounter(id,hz=60){
  const s={actors:[],clean:false},m=prepareOperation({id,difficulty:1,storyFlight:s});
  const script=id===23?double:night,dt=1/hz;
  script.prepare(m,s);
  const f=new Flight({...script.spec.start,hdg:id===23?0:-18},ocean,quiet);
  attach(f,m,{});
  const step=(fire=false,cycle=false,ground=ocean)=>{
    f.time+=dt;
    m.action=fire;m.switchTarget=cycle;
    tickStoryFlight(f,m,dt,quiet,quiet,ground);
    assert.ok(!f.failure,f.failure);
  };
  if(id===23){
    for(const [i,jet] of s.jets.slice(0,2).entries()){
      jet.pos.copy(f.pos);
      jet.pos.z-=3000;
      jet.pos.x+=i?70:-70;
      jet.rounds=0;
    }
  }else{
    s.visual=3;f.time=48;
    for(const r of s.raids){r.at=48;r.release=[]}
    step();
    f.pos.addVectors(s.raids[0].jet.pos,s.raids[1].jet.pos)
      .multiplyScalar(.5).addScaledVector(f.forward,-4650);
  }
  return {f,m,s,step};
}

for(const hz of [30,60,240])for(const id of [20,23]){
  test(`Sortie ${id} hands off on release, requires a second press at ${hz} Hz`,()=>{
    const {m,s,step}=encounter(id,hz);
    const [a,b]=s.jets??[s.raids[1].jet,s.raids[0].jet];
    for(let n=0;n<hz*1.1;n++)step();
    assert.deepEqual(m.airTracks.filter(t=>t.lock===1).map(t=>t.id).sort(),[a.label,b.label].sort());
    assert.equal(m.target,a.pos);
    assert.equal(m.code,'LOCK');
    assert.equal(m.shots,0);
    step(true);
    const first=m.rockets[0];
    assert.equal(first.track,a);
    assert.equal(m.target,b.pos);
    assert.equal(m.aim,1);
    assert.equal(m.code,'HOLD');
    assert.deepEqual(m.airTracks.filter(t=>t.selected).map(t=>t.id),[b.label]);
    assert.deepEqual(m.airTracks.filter(t=>t.away).map(t=>t.id),[a.label]);
    for(let n=1;n<hz*.7;n++){
      step(n===1);
      assert.equal(m.ready,false);
    }
    step();
    assert.equal(m.code,'LOCK');
    assert.equal(m.shots,1);
    step(true);
    const second=m.rockets[1];
    assert.equal(second.track,b);
    for(let n=0;n<hz;n++)step(false,n===0);
    assert.equal(m.shots,2);
    assert.equal(first.track,a);
    assert.equal(second.track,b);
    assert.ok(first.age>second.age&&second.age>.9);
    if(id===23){
      for(let n=0;n<4*hz;n++)step();
      assert.equal(s.kills,2);
      assert.ok(a.hidden&&b.hidden);
      assert.equal(m.rockets.length,0);
    }
  });
}

test('Cycle preserves each track and refuses to spend a simultaneous Fire press',()=>{
  const {m,s,step}=encounter(23);
  for(let n=0;n<65;n++)step();
  step(true,true);
  assert.equal(m.target,s.jets[1].pos);
  assert.equal(m.code,'LOCK');
  assert.equal(m.shots,0);
  step(true);
  assert.equal(m.rockets[0].track,s.jets[1]);
  assert.equal(m.target,s.jets[0].pos);
});

test('Blocked, allied, Finch-assigned and lost contacts never claim a shot',()=>{
  const {f,m,s,step}=encounter(23);
  const [red,blue]=s.jets;
  for(let n=0;n<65;n++)step(false,false,x=>x>f.pos.x+10?4000:0);
  assert.equal(m.airTracks.find(t=>t.target===blue).lock,0);
  assert.equal(m.code,'LOCK');
  s.role='cover';
  step(true);
  assert.ok(m.airTracks.every(t=>t.target!==red&&t.target!==s.finch));
  assert.equal(m.shots,0);
  for(let n=0;n<65;n++)step();
  step(true);
  const shot=m.rockets[0];
  assert.equal(shot.track,blue);
  blue.hidden=true;
  step(true);
  assert.equal(shot.result,'lost');
  assert.equal(m.rockets.length,0);
  assert.equal(m.shots,1);
  assert.equal(s.kills,0);
});
