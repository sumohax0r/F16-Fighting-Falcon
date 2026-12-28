import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position,RAD} from '../dist/flight.js';
import channel from '../dist/ch12.js';

const ground=()=>2000,noop=()=>{};

for(const c09 of [false,true]){
  const seconds=c09?58:75;
  test(`East Ice only accelerates the last quarter on a level eastbound run (${seconds} s link)`,()=>{
    const s={actors:[],flags:{c09}};
    const m={id:37,difficulty:1,path:channel.spec.route.map(p=>position(...p)),storyFlight:s};
    const f=new Flight(channel.spec.start,ground,noop);
    channel.prepare(m,s);
    // Isolate antenna geometry from scan timing. Both stations still need Send.
    for(const site of s.batteries)site.active=false;
    function fly(dt,heading=90,bank=0,send=false){
      f.time+=dt;
      f.heading=heading*RAD;
      f.bank=bank*RAD;
      m.action=send;
      channel.tick(f,m,dt,noop,noop,ground,s);
    }
    function checkCopy(fraction){
      assert.ok(Math.abs(s.copy-fraction)<1e-9,`received ${s.copy}, expected ${fraction}`);
    }
    f.pos.copy(m.path[0]).setY(4300);
    fly(seconds*.75,90,0,true);
    fly(seconds*.05);
    checkCopy(.8);
    fly(seconds*.21);
    assert.equal(m.index,1);
    f.pos.copy(m.path[1]).setY(4300);
    fly(seconds*.5,90,0,true);
    fly(seconds*.25);
    checkCopy(.75);
    fly(seconds*.01,111);
    fly(seconds*.01,90,-11);
    fly(seconds*.01,90,55);
    checkCopy(.78);
    fly(seconds*.01,73,-9);
    checkCopy(.83);
    // An active scan cancels the bonus. Break the lock and rejoin the run.
    for(const site of s.batteries)site.active=true;
    fly(seconds*.01);
    assert.ok(m.warning);
    checkCopy(.84);
    fly(1,120,66);
    assert.ok(!m.warning);
    checkCopy(.84);
    fly(seconds*.01,107,9);
    checkCopy(.89);
    assert.ok(!m.done);
    fly(seconds*.025);
    assert.ok(m.done&&s.clean);
  });
}
