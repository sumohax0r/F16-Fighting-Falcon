import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion,Scene,PerspectiveCamera} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {sortie,missions,tick} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';
import {recorder} from '../dist/recorder.js';
import {pursuit} from '../dist/pursuit.js';
import {burstMotion} from '../dist/burst-motion.js';

const silent=()=>{},sea=()=>-40;
test('paired missile hits retain the destroyed pilots’ own motion after handoff',()=>{
  const f=new Flight(missions[0].start,sea,silent);
  const m=sortie(0,{enemies:true,wingman:true,difficulty:0});
  attach(f,m,{});
  tick(f,m,0,silent,silent,sea);
  const jets=m.foes.slice();
  for(let i=0;i<720&&m.kills<2;i++){
    f.step(1/120,{},true,0);f.step(1/120,{},true,0);
    m.action=m.ready&&m.shots<2;
    tick(f,m,1/60,silent,silent,sea);
  }
  assert.equal(m.kills,2);
  for(const jet of jets){
    const hit=m.impacts.find(h=>h.pos.equals(jet.pos));
    assert.ok(hit.motion.rot.equals(jet.rot));
    assert.notEqual(hit.motion.rot,jet.rot);
    assert.ok(hit.motion.velocity.distanceTo(new Vector3(0,0,-jet.speed).applyQuaternion(jet.rot))<1e-5);
  }
});

test('nearby kills stay fixed on tape and the original panel paths survive a rewind',()=>{
  const tape=recorder(),f=new Flight(missions[0].start,sea,silent),m=sortie(0),w=weather(0);
  const scene=new Scene(),draw=pursuit(scene,new Scene()),cam=new PerspectiveCamera();
  const panels=scene.getObjectByName('Tumbling target panels');
  const rot=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-Math.PI/2);
  m.sandbox=true;m.impacts=[];
  for(let i=0;i<2;i++){
    f.time=1+i;m.blastAge=0;
    m.blast=new Vector3(80*i,650,-700);
    m.blastMotion=burstMotion(rot,220);
    m.impacts.push({pos:m.blast,kind:'air',time:f.time,motion:m.blastMotion});
    tape.record(f,m,w,0,true);
    rot.invert();
  }
  const frame=t=>{
    const {jet,op,sky}=tape.sample(t);
    draw(jet,op,0,cam,sky);
    return Array.from(panels.instanceMatrix.array.slice(0,panels.count*16));
  };
  const sample=frame(1.6);
  assert.equal(tape.sample(1.6).op.blast.x,0);
  assert.equal(panels.count,30);
  assert.ok(sample.filter((x,i)=>i%16===12&&x>50).length>=25);
  frame(2);
  assert.deepEqual(frame(1.6),sample);
});

test('low aircraft wreckage disturbs the water while intercepted rounds leave no panels',()=>{
  const scene=new Scene(),draw=pursuit(scene,new Scene()),cam=new PerspectiveCamera(),w=weather(0);
  const m={id:0,impacts:[{kind:'air',pos:new Vector3(0,11,-80),time:0,
    motion:{rot:new Quaternion(),velocity:new Vector3(81,-53,0)}}]};
  const panels=scene.getObjectByName('Tumbling target panels');
  const puffs=scene.getObjectByName('Combustion and spray').geometry;
  const sample=t=>{
    draw({ground:sea,time:t},m,0,cam,w);
    return Array.from({length:puffs.instanceCount},(_,i)=>puffs.attributes.style.getW(i));
  };
  assert.ok(sample(.55).includes(3));
  m.impacts=[{kind:'air',airMiss:true,pos:new Vector3(0,11,-80),time:1}];
  assert.ok(sample(1.3).length);
  assert.ok(!panels.visible);
});
