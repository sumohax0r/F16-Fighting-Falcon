import test from 'node:test';
import assert from 'node:assert/strict';
import {position} from '../dist/flight.js';
import ferry from '../dist/ferry.js';

function sortie(difficulty=0,flags={}){
  const m={difficulty,path:ferry.spec.route.map(p=>position(...p))};
  const f={time:0,pos:position(),forward:position(0,0,-1)};
  const s={actors:[],flags:{...flags}},counts=[];
  ferry.prepare(m,s);
  function fly(seconds,west=0,shoot=false){
    for(let i=0;i<seconds*4&&!m.done&&!f.failure;i++){
      f.time+=.25;
      const convoy=s.shuttle&&!s.relief?s.boats[0]:s.ship;
      f.pos.copy(convoy.pos);f.pos.x-=west;f.pos.y=800;
      if(shoot!==true){
        f.forward.set(0,0,-1);
        if(s.warning&&shoot==='decoy')f.pos.x=s.escapeX-1;
      }else f.forward.subVectors(m.target,f.pos).normalize();
      m.action=shoot==='decoy'?m.button==='DECOY'&&m.ready:shoot;
      m.button='';m.aim=0;m.ready=false;
      ferry.tick(f,m,.25,()=>{},line=>counts.push(parseInt(line)),()=>0,s);
    }
  }
  return {m,s,f,fly,counts};
}

test('deliberate decoys and west breaks save the ferry across all tiers',()=>{
  for(let tier=0;tier<=3;tier++){
    const {m,s,fly,counts}=sortie(tier);
    fly(600,2700,'decoy');
    assert.ok(m.done&&s.clean&&s.flags.docked);
    assert.deepEqual(counts,[22,44,66,86]);
    assert.equal(s.patrol,tier?tier+2:1);
    assert.equal(s.scan,tier?2:0);
    assert.ok(!m.impacts);
    assert.deepEqual(s.ship.pos.toArray(),ferry.spec.route[2]);
  }
});

test('centered intercept and lighthouse assistance both save the ferry',()=>{
  const first=sortie();
  first.fly(540,500,true);
  assert.ok(first.s.clean);
  assert.equal(first.m.impacts.length,1);
  const helped=sortie(0,{lighthouse:true});
  helped.fly(600);
  assert.ok(helped.s.clean);
  assert.ok(!helped.m.impacts);
});

test('missed intercept freezes the ferry and roof pickups determine relief timing',()=>{
  for(const mercy of [false,true]){
    const {s,fly,m,counts}=sortie(0,{mercy});
    fly(125);
    assert.ok(s.shuttle);
    assert.equal(s.relief,mercy?0:30);
    const stopped=s.ship.pos.clone();
    fly(31);
    assert.ok(!s.mercy.hidden&&s.boats.every(b=>!b.hidden));
    fly(500);
    assert.ok(m.done&&!s.clean&&s.flags.rescued);
    assert.ok(s.ship.pos.equals(stopped));
    assert.deepEqual(counts,[22,44,66,86]);
  }
});

test('losing shuttle cover fails and a retry preserves groups already ashore',()=>{
  const run=sortie(0,{mercy:true});
  run.fly(516);
  assert.equal(run.s.flags.ashore,44);
  run.fly(50,6000);
  assert.match(run.f.failure,/lost cover/);
  const retry=sortie(0,run.s.flags);
  retry.fly(70);
  assert.ok(retry.m.done&&retry.s.flags.rescued);
  assert.deepEqual(retry.counts,[66,86]);
  const replay=sortie(0,retry.s.flags);
  assert.equal(replay.s.groups,0);
  assert.ok(!replay.s.shuttle);
});

test('ignoring shore warning fails while the crossing clock is paused',()=>{
  const {f,s,fly}=sortie(1,{lighthouse:true});
  fly(250);
  assert.match(f.failure,/Shore missile/);
  assert.equal(s.elapsed,136);
});

test('a west orbit alone cannot divert a patrol or instantly clear a scan',()=>{
  const {m,s,fly}=sortie(1);
  fly(65,2700);
  assert.equal(m.button,'DECOY');
  assert.equal(m.ready,true);
  assert.equal(s.patrol,0);
  fly(1,2700,'decoy');
  assert.equal(s.patrol,1);
  fly(76,2700);
  assert.ok(s.warning>0);
  assert.equal(s.scan,0);
  assert.equal(s.elapsed,136);
  fly(1,3500);
  assert.equal(s.scan,1);
});

test('last attack stops unloading and a retry preserves the rescue route and 44 safe',()=>{
  for(const shuttle of [true,false]){
    const run=sortie(1,{ashore:44,shuttle,stranded:60});
    run.fly(73,2700);
    assert.match(run.f.failure,/patrol reached the pier/);
    assert.equal(run.s.elapsed,462);
    assert.equal(run.s.flags.ashore,44);
    assert.equal(run.s.shuttle,shuttle);
    const retry=sortie(1,run.s.flags);
    retry.fly(70,500,true);
    assert.deepEqual(retry.counts,[66,86]);
    assert.ok(retry.m.done);
    assert.equal(retry.s.flags.docked,!shuttle);
    assert.equal(retry.s.flags.rescued,shuttle);
    assert.equal(retry.m.impacts.length,1);
    if(!shuttle)assert.ok(retry.s.ship.pos.equals(retry.s.berth));
  }
});

test('losing pier cover after docking never launches shuttles from the berth',()=>{
  const run=sortie(1,{ashore:66});
  run.fly(1);
  run.fly(46,6000);
  assert.match(run.f.failure,/pier lost cover/);
  assert.equal(run.s.shuttle,false);
});
