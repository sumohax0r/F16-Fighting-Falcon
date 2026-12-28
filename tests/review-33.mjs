import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import mission from '../dist/ch08.js';
import {passPilot} from './pass-pilot.js';

const original=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}

function approach(offset,recover){
  const quiet=()=>{},s={actors:[],flags:{}};
  const m={id:33,difficulty:1,rockets:[],shots:0,aim:0,storyFlight:s};
  const f=new Flight({...mission.spec.start,skinSeed:22},ground,quiet);
  attach(f,m,{});
  mission.prepare(m,s);
  m.target=position(...mission.spec.route[0]);
  const dt=1/60;
  let correction;
  for(let i=0;i<400*60&&!m.done&&!f.failure&&!f.crashed;i++){
    const lead=m.target.clone();
    let bend=284;
    if(s.phase==='cape'){
      bend=320;
      lead.y=1060;
      const range=lead.distanceTo(f.pos);
      if(range>3000)lead.lerp(f.pos,1-3000/range);
    }else if(s.phase==='lead'){
      bend=clamp(218+(1600-f.pos.distanceTo(s.kite.pos))*.04,183,270);
      if(s.station>1900&&!(recover&&correction))lead.x+=offset;
    }
    const input=passPilot(f,{lead,bend});
    input.brake=f.ias>bend+20;
    if(m.incoming&&m.shots){input.roll=.92;input.pitch=.18}
    m.action=m.ready;
    f.step(dt,input,true,1);
    Object.assign(m,{warning:'',ready:false,button:'',aim:0});
    mission.tick(f,m,dt,quiet,quiet,ground,s);
    if(f.pos.z>1600&&f.pos.z<=4700&&Math.abs(f.pos.x-2000)>415&&/\b(left|right)\b/i.test(m.text)){
      correction??={text:m.text,tracked:s.tracked};
    }
  }
  assert.ok(correction,'Give the pilot a correction before the threshold');
  assert.match(correction.text,offset>0?/\bleft\b/i:/\bright\b/i);
  assert.ok(s.tracked>=correction.tracked,'A lateral miss must preserve guided distance');
  return {f,m};
}

for(const offset of [-560,560]){
  const side=offset>0?'east':'west';
  test('One Engine · diagnose a sustained miss '+side+' of 36',()=>{
    const {f,m}=approach(offset,false);
    assert.ok(!m.done);
    assert.match(f.failure,new RegExp(side,'i'));
  });
  test('One Engine · following the correction from the '+side+' saves Kite',()=>{
    const {f,m}=approach(offset,true);
    assert.ok(m.done,f.failure);
    assert.ok(Math.abs(f.pos.x-2000)<415);
  });
}
