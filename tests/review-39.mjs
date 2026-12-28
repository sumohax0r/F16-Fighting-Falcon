import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {prepareOperation} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {killBattery} from '../dist/batteries.js';
import mission from '../dist/ch14.js';

const quiet=()=>{},ground=()=>0,dt=1/60;

for(const rescue of [false,true]){
  test('South gun threatens both jet and ferry after destruction · '+(rescue?'rescue':'no rescue'),()=>{
    const s={actors:[],flags:rescue?{boat:'people'}:{}};
    const m=prepareOperation({id:39,difficulty:1,storyFlight:s});
    const f=new Flight(mission.spec.start,ground,quiet);
    attach(f,m,{});
    m.path=mission.spec.route.map(p=>position(...p));
    mission.prepare(m,s);
    const site=s.guns[0];
    // Stay in SAM range and align the ferry launch with the end of the scan.
    f.pos.set(site.actor.pos.x-2600,1000,site.actor.pos.z);
    site.delay=6;
    function step(){
      f.time+=dt;
      m.warning='';
      mission.tick(f,m,dt,quiet,quiet,ground,s);
    }
    for(let i=0;i<480&&!(m.incoming&&s.rounds.length);i++)step();
    assert.ok(m.incoming);
    assert.equal(s.rounds.length,1);
    killBattery(m,f,site,quiet);
    step();
    assert.match(m.warning,/BANK.*PULL/);
    assert.match(s.status,/MISSILE ON FERRY/);
    for(let i=0;i<480&&s.rounds.length;i++){
      assert.match(s.status,/MISSILE ON FERRY/);
      step();
    }
    assert.equal(s.rounds.length,0);
    assert.doesNotMatch(s.status,/MISSILE ON FERRY/);
    assert.equal(!!s.spent,rescue);
    assert.equal(s.hits,rescue?0:1);
  });
}
