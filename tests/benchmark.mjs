import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmark,sustainedTime} from '../dist/benchmark.js';

// Simulate independently paced refresh, GPU query results, and fences.
// A query can be created on one frame and become readable on a later one.
function rig({gpu=[12,15,17,18,19],idle=1000/60,cadence=()=>idle,
  lag=1,disjoint=false,fences=0,valid=()=>true,failDraw=0}={}){
  let frame=0,time=0,draws=0,level=4,active=null;
  const selected=[],queries=new Set(),syncs=new Set();
  const gl={
    TIMEOUT_EXPIRED:10,ALREADY_SIGNALED:11,CONDITION_SATISFIED:12,
    QUERY_RESULT:2,QUERY_RESULT_AVAILABLE:1,SYNC_GPU_COMMANDS_COMPLETE:3,
    getExtension(){return gpu?{TIME_ELAPSED_EXT:4,GPU_DISJOINT_EXT:5}:null},
    getParameter(){return disjoint&&queries.size>=2},
    createQuery(){const q={ready:frame+lag,ms:gpu[level]};queries.add(q);return q},
    beginQuery(k,q){assert.equal(active,null);active=q},
    endQuery(){assert.ok(active);active=null},
    getQueryParameter(q,k){
      if(k===1)return frame>=q.ready;
      assert.ok(frame>=q.ready,'unavailable query must never be read');
      return q.ms*1e6;
    },
    deleteQuery(q){assert.ok(queries.delete(q))}
  };
  if(fences){
    gl.fenceSync=()=>{const f={ready:frame+fences};syncs.add(f);return f};
    gl.clientWaitSync=(f,flags,timeout)=>{
      assert.equal(flags,0);assert.equal(timeout,0);
      return frame>=f.ready?gl.ALREADY_SIGNALED:gl.TIMEOUT_EXPIRED;
    };
    gl.deleteSync=f=>assert.ok(syncs.delete(f));
  }
  return {
    selected,clean(){assert.equal(active,null);assert.equal(queries.size+syncs.size,0)},
    async run(){
      return benchmark({gl,select:t=>{selected.push(t);level=t},
        draw(){if(++draws===failDraw)throw Error('render failed')},
        next:async()=>{frame++;time+=draws?cadence(level,draws):idle;return time},
        valid:()=>valid(draws),now:()=>time});
    },get time(){return time}
  };
}

test('Ultra starts first and passes at exactly 20 ms without needing a refresh rate above 60 Hz',async()=>{
  const bench=rig({gpu:[10,12,14,15,20],lag:2});
  const result=await bench.run();
  assert.deepEqual(bench.selected,[4]);assert.equal(result.method,'gpu');
  assert.equal(result.tier,4);assert.equal(result.floor,50);assert.ok(result.passed);
  assert.ok(bench.time<300);bench.clean();
  assert.equal(sustainedTime([.018,.018,.018,.018,.083]),.018);
});
test('each lower preset gets an independent GPU trial and the search stops at the highest passing one',async()=>{
  const bench=rig({gpu:[9,14,19,21,28],cadence:()=>16.67});
  const result=await bench.run();
  assert.deepEqual(bench.selected,[4,3,2]);
  assert.equal(result.tier,2);assert.equal(result.method,'gpu');bench.clean();
});
test('a pipelined renderer with misleading elapsed values must prove actual completion throughput',async()=>{
  const ready=rig({gpu:[10,12,15,18,34],fences:3});
  const result=await ready.run();
  assert.equal(result.method,'completion');assert.equal(result.tier,4);
  assert.ok(result.count>=12&&result.ms<=20);ready.clean();
  const backedUp=rig({gpu:[10,12,15,18,34],fences:200});
  assert.equal((await backedUp.run()).tier,3);backedUp.clean();
});
test('a steady display cap is different from slow rendering when no GPU timer is available',async()=>{
  const phone=rig({gpu:null,idle:1000/30});
  const result=await phone.run();
  assert.equal(result.tier,4);assert.equal(result.method,'frame');
  assert.equal(result.halfRate,true);assert.equal(result.floor,30);
  const slower=rig({gpu:null,cadence:t=>t>2?1000/30:20});
  assert.equal((await slower.run()).tier,2);
  assert.deepEqual(slower.selected,[4,3,2]);
});
test('only after exhausting 50 FPS tiers can the best 30 FPS tier win',async()=>{
  const bench=rig({gpu:[22,23,27,32,37]});
  const result=await bench.run();
  assert.deepEqual(bench.selected,[4,3,2,1,0]);
  assert.equal(result.tier,3);assert.equal(result.floor,30);assert.equal(result.passed,true);
  const slow=await rig({gpu:[40,44,47,55,61]}).run();
  assert.equal(slow.tier,0);assert.equal(slow.passed,false);
});
test('disjoint or delayed GPU clocks fall back to real frame intervals and release every query',async()=>{
  for(const opts of [{lag:99},{lag:3,disjoint:true}]){
    const bench=rig({...opts,gpu:[10,12,15,18,50]});
    assert.equal((await bench.run()).method,'frame');bench.clean();
  }
});
test('losing visibility or resizing aborts measurement, with cleanup even on a failed draw',async()=>{
  for(const n of [0,3,7,14]){
    const bench=rig({lag:2,valid:draws=>draws<n,gpu:[10,12,15,18,34],fences:3});
    assert.equal(await bench.run(),null);bench.clean();
  }
  const slow=rig({cadence:()=>320});
  assert.equal(await slow.run(),null);slow.clean();
  const failed=rig({failDraw:6,lag:3});
  await assert.rejects(failed.run(),/render failed/);failed.clean();
});
test('a GPU clock restricted browser sustaining 30 in flight can finish the fallback within the budget',async()=>{
  const bench=rig({gpu:null,cadence:()=>1000/30});
  const result=await bench.run();
  assert.deepEqual(bench.selected,[4,3,2,1,0]);
  assert.equal(result.tier,4);assert.equal(result.floor,30);
  assert.ok(bench.time<1550);
});
test('a slow display that exhausts the trial budget uses provisional Ultra Low without recording a pass',async()=>{
  const bench=rig({gpu:null,cadence:()=>110});
  const result=await bench.run();
  assert.equal(result.method,'timeout');
  assert.equal(result.passed,false);
  assert.equal(result.tier,0);
  assert.equal(result.floor,30);
  assert.ok(!bench.selected.includes(0));
  bench.clean();
});
test('a fast GPU cannot hide a sustained main-thread bottleneck',async()=>{
  const bench=rig({gpu:[8,9,10,11,12],cadence:t=>t>1?1000/30:1000/60});
  const result=await bench.run();
  assert.deepEqual(bench.selected,[4,3,2,1]);
  assert.equal(result.tier,1);assert.equal(result.floor,50);bench.clean();
  // Exactly 50 FPS on a 60 Hz panel with regular missed refreshes.
  const uneven=rig({cadence:(t,n)=>n%5===0?1000/30:1000/60});
  assert.equal((await uneven.run()).tier,4);uneven.clean();
});
test('first-use shader builds on each tier leave enough time to test a viable lower tier',async()=>{
  let last=-1;
  const bench=rig({gpu:null,cadence:t=>{
    if(t!==last){last=t;return t===4?650:180}
    return t>1?1000/30:1000/60;
  }});
  const result=await bench.run();
  assert.deepEqual(bench.selected,[4,3,2,1]);
  assert.equal(result.tier,1);assert.equal(result.floor,50);
  assert.ok(bench.time>1550&&bench.time<2850);bench.clean();
});
test('capped displays can select the best 30 FPS tier with or without a GPU timer',async()=>{
  for(const gpu of [null,[16,19,20,23,25]]){
    const bench=rig({gpu,idle:1000/29.97});
    const result=await bench.run();
    assert.deepEqual(bench.selected,[4]);
    assert.equal(result.floor,30);assert.ok(result.passed);bench.clean();
  }
});
test('disjoint timers and backed-up fences leave time to test lower presets',async()=>{
  for(const options of [{lag:99},{lag:3,disjoint:true}]){
    const bench=rig({...options,cadence:()=>1000/30});
    const result=await bench.run();
    assert.deepEqual(bench.selected,[4,3,2,1,0]);assert.equal(result.tier,4);
    assert.equal(result.method,'frame');assert.equal(result.floor,30);
    assert.ok(bench.time<1550);bench.clean();
  }
  const bench=rig({gpu:[18,27,33,35,40],fences:200});
  const result=await bench.run();
  assert.equal(result.tier,0);assert.equal(result.floor,50);bench.clean();
});
test('a timeout can reuse a completed fallback but cancellation discards it',async()=>{
  const cadence=t=>t===4?1000/30:90;
  const bench=rig({gpu:null,cadence});
  const result=await bench.run();
  assert.equal(result.tier,4);assert.equal(result.floor,30);
  const hidden=rig({gpu:null,cadence,valid:n=>n<12});
  assert.equal(await hidden.run(),null);hidden.clean();
});
