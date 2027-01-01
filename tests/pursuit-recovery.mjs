import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {missions,sortie} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';
import {recorder} from '../dist/recorder.js';
import {pursuit} from '../dist/pursuit.js';

test('Glacier Pursuit shows the drone tiring through its exhaust, including on rewind',()=>{
  const scene=new Scene(),cam=new PerspectiveCamera(),draw=pursuit(scene,new Scene());
  const f=new Flight(missions[5].start,()=>0,()=>{}),m=sortie(5),sky=weather(0),tape=recorder();
  cam.position.copy(f.pos);
  const glow=scene.getObjectByName('Motor glare and incandescent debris').geometry.attributes.tip;
  const smoke=scene.getObjectByName('Range smoke').geometry.attributes.state;
  const values=()=>[glow.getW(0),glow.getW(4),smoke.getZ(0),smoke.getZ(4)];
  function stage(fatigue){
    m.fatigue=fatigue;m.ratio=.93*fatigue;
    for(const time of [1,1.05]){
      f.time=time;m.target.set(f.pos.x+150,f.pos.y,f.pos.z-600-200*(time-1));
      draw(f,m,.05,cam,sky);
      if(fatigue===1)tape.record(f,m,sky,0,true);
    }
    return values();
  }
  const fresh=stage(0),tired=stage(.6),spent=stage(1);
  for(const i of [0,1])assert.ok(fresh[i]>tired[i]&&tired[i]>spent[i]&&spent[i]>0);
  assert.ok(fresh[2]<tired[2]&&tired[2]<spent[2]);
  assert.equal(fresh[3],spent[3],'wingtip vapor is unchanged');
  for(const time of [1,1.05]){
    const {jet,op,sky}=tape.sample(time);
    draw(jet,op,.05,cam,sky);
  }
  assert.deepEqual(values(),spent);
});
