import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {attach,catalog,loseRack} from '../dist/payload.js';
import {ballistic,flyBomb,freeBomb,freeStore,releaseCue,sail} from '../dist/drops.js';
import {launch} from '../dist/operations.js';
import {updateFree} from '../dist/practice.js';

const silent=()=>{},sea=()=>-160;
const bombs=Object.keys(catalog).filter(id=>catalog[id].type==='bomb');
function sortie(outer,inner){
  const f=new Flight({pos:[0,346,0],speed:176,throttle:.55},sea,silent);
  const m={id:0,shots:0,rockets:[],index:0};
  attach(f,m,{tip:'empty',outer,inner});
  return {f,m};
}

test('free drops follow the displayed impact point across both pairs and every inner bomb',()=>{
  for(const inner of bombs){
    const {f,m}=sortie('bombLite',inner);
    f.aoa=.065;
    const step=()=>updateFree(f,m,0,silent,silent,sea);
    m.chooseWeapon=true;step();
    for(let i=0;i<4;i++){
      const store=i<2?'bombLite':inner,side=i%2?-1:1;
      assert.equal(m.text.includes('Unguided'),!!catalog[store].laser,store);
      const cue=m.prediction.point.clone(),predicted=ballistic(f,sea);
      assert.ok(cue.distanceTo(predicted.point)<.001);
      m.action=true;step();
      const shot=m.manualShots[i];
      assert.equal(shot.store,store);
      assert.equal(shot.side,side);
      assert.ok(Math.abs(shot.origin.x-side*(i<2?3.51:2.158))<1e-6);
      freeBomb(f,shot,30,sea);
      assert.ok(shot.pos.distanceTo(cue)<.2,store);
      assert.ok(Math.abs(shot.age-predicted.time)<.003);
    }
    assert.equal(m.prediction,null);
    assert.equal(m.loadout.bombs,0);
  }
});

test('guided inner drops use the actual release window and laser lock against a moving ship',()=>{
  for(const inner of bombs){
    const {f,m}=sortie('missileHeavy',inner);
    const ship={pos:position(0,0,-1660),hdg:.53};
    m.ships=[ship];m.target=ship.pos.clone().setY(18);
    releaseCue(f,m,silent);
    f.pos.z-=m.drop.seconds*f.speed;
    releaseCue(f,m,silent);
    if(catalog[inner].laser){
      assert.equal(m.ready,false);
      assert.match(m.text,/laser steady/);
      releaseCue(f,m,silent,'',catalog[inner].laser);
      assert.equal(m.code,'LASE');
    }
    assert.ok(m.ready,inner);
    const time=m.drop.time,preview=freeStore(f,1);
    launch(f,m,false,silent);
    const shot=m.bomb;
    assert.equal(shot.store,inner);
    assert.equal(shot.time,time);
    assert.equal(shot.origin.x,2.158);
    assert.ok(shot.origin.equals(preview.origin));
    for(let i=0;i<1200&&!shot.result;i++){
      f.time+=1/60;
      sail(ship,1/60,f.time);
      m.target.copy(ship.pos).setY(18);
      flyBomb(f,m,1/60,sea);
    }
    assert.equal(shot.result,'hit',inner);
  }
});

test('when the left inner rack is lost the last bomb still leaves the right pylon',()=>{
  const {f,m}=sortie('empty','bombGlide');
  loseRack(m.loadout,0);
  const cue=ballistic(f,sea);
  m.chooseWeapon=m.action=true;
  updateFree(f,m,0,silent,silent,sea);
  const shot=m.manualShots[0];
  assert.equal(shot.origin.x,2.158);
  assert.equal(m.loadout.bombs,0);
  freeBomb(f,shot,30,sea);
  assert.ok(shot.pos.distanceTo(cue.point)<.2);
});
