import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {attach,remaining} from '../dist/payload.js';
import {cycleMissionWeapon,missionWeapon} from '../dist/mission-stores.js';
import {along} from '../dist/pass.js';
import {launch} from '../dist/operations.js';
import {releaseCue} from '../dist/drops.js';
import {spendWeapon,reloadWeapons} from '../dist/reload.js';
import {tickStoryFlight} from '../dist/story-flights.js';

const quiet=()=>{},sea=()=>-160;
const cycle=m=>cycleMissionWeapon(m,quiet,quiet);

test('Glacier Pursuit cycles only stocked air weapons and preserves lock and cooldown',()=>{
  const m=sortie(5),f=new Flight(missions[5].start,sea,quiet);
  attach(f,m,{tip:'missile',outer:'missileHeavy',inner:'missileLite'});
  const step=()=>{
    along(m.advance-530,f.pos);f.alt=f.pos.y;
    f.forward.subVectors(m.target,f.pos).normalize();
    f.time+=1/30;
    tick(f,m,1/30,quiet,quiet,sea);
  };
  for(let n=0;n<120&&!m.ready;n++)step();
  assert.ok(m.ready);
  const target=m.target;
  for(const code of ['V-6','K-2','AIM-9','V-6']){
    assert.ok(cycle(m));
    assert.equal(missionWeapon(m),code);
  }
  assert.equal(m.target,target);
  assert.equal(m.aim,1);
  assert.ok(m.ready);
  m.action=true;step();
  const shot=m.rockets[0];
  assert.equal(shot.store,'missileHeavy');
  assert.equal(remaining(m.loadout,'tip'),2);
  assert.equal(remaining(m.loadout,'outer'),1);
  assert.equal(remaining(m.loadout,'inner'),2);
  assert.ok(cycle(m));
  assert.equal(missionWeapon(m),'K-2');
  assert.equal(shot.store,'missileHeavy');
  assert.equal(m.cooldown,4);
  assert.equal(m.shots,1);
});

test('Black Tide discards stale laser and drop cues but never interrupts a released bomb',()=>{
  const f=new Flight({pos:[0,346,0],speed:176,throttle:.55},sea,quiet),m=sortie(7);
  attach(f,m,{tip:'missile',outer:'bomb',inner:'bombLaser'});
  const ship=m.ships[0];
  ship.pos.set(0,0,-1660);m.target.copy(ship.pos).setY(18);
  m.armed=true;m.phase=1;
  releaseCue(f,m,quiet);
  f.pos.z-=m.drop.seconds*f.speed;
  releaseCue(f,m,quiet);
  assert.ok(m.ready);
  m.action=true;
  assert.ok(cycle(m));
  assert.equal(missionWeapon(m),'L-12');
  assert.ok(!m.action&&!m.ready&&!m.drop&&m.armed);
  assert.equal(m.code,'HOLD');
  releaseCue(f,m,quiet,'',.35);
  assert.ok(m.drop.charge>0&&!m.ready);
  cycle(m);cycle(m);
  releaseCue(f,m,quiet,'',.35);
  assert.ok(!m.ready);
  releaseCue(f,m,quiet,'',.35);
  assert.equal(m.code,'LASE');
  launch(f,m,false,quiet);
  assert.equal(m.bomb.store,'bombLaser');
  assert.equal(m.bomb.origin.x,2.158);
  assert.ok(cycle(m));
  assert.equal(missionWeapon(m),'L-12');
  assert.equal(remaining(m.loadout,'outer'),2);
  assert.equal(remaining(m.loadout,'inner'),1);
});

test('Duplicate and empty pairs are skipped until resupply',()=>{
  const m=sortie(5),f=new Flight(missions[5].start,sea,quiet);
  attach(f,m,{tip:'missile',outer:'missileHeavy',inner:'missile'});
  cycle(m);
  assert.equal(missionWeapon(m),'V-6');
  spendWeapon(m.loadout,'missiles',0);
  spendWeapon(m.loadout,'missiles',1);
  assert.equal(missionWeapon(m),'');
  assert.equal(cycle(m),false);
  assert.equal(m.loadout.selectedStore,'missile');
  f.time=6;
  assert.ok(reloadWeapons(f,m,quiet,quiet));
  assert.equal(missionWeapon(m),'AIM-9');
  cycle(m);
  assert.equal(missionWeapon(m),'V-6');
});

test('The Empty Deck can fire the outboard K-2 first without changing Kite’s patrol',()=>{
  const m=sortie(13,{difficulty:0}),f=new Flight(missions[13].start,sea,quiet);
  attach(f,m,{inner:'bomb'});
  assert.equal(missionWeapon(m),'V-6');
  cycle(m);
  assert.equal(missionWeapon(m),'K-2');
  const foe=m.storyFlight.foe;
  for(let i=0;i<2400&&!m.shots;i++){
    f.pos.x-=215/60;f.time+=1/60;
    m.action=m.ready;
    tickStoryFlight(f,m,1/60,quiet,quiet,sea);
  }
  assert.equal(m.target,foe.pos);
  assert.equal(m.rockets[0].store,'missileLite');
  assert.equal(remaining(m.loadout,'tip'),2);
  assert.equal(remaining(m.loadout,'outer'),1);
  assert.equal(m.loadout.bombs,2);
});

test('Single-type, scripted, optical and story fits retain their original action',()=>{
  for(let id=0;id<missions.length;id++){
    if(id===13)continue;
    const m=sortie(id);
    attach({},m,{tip:'missile',outer:id===5?'missile':'bomb',inner:id===5?'bomb':'missileHeavy'});
    const kit={...m.loadout},target=m.target;
    assert.equal(missionWeapon(m),'',missions[id].name);
    assert.equal(cycle(m),false);
    assert.deepEqual(m.loadout,kit);
    assert.equal(m.target,target);
  }
});
