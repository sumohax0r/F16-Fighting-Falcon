import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleSortie,settleSortie,careerSummary,careerHeader,briefingReward,sortieBadge} from '../dist/commendations.js';

const settings=()=>({records:{}});
const jet=()=>({time:120,landRate:1.3,landSpeed:82,gearTarget:0});
function finish(id,profile=settings(),mission={},flight={}){
  const m={id,done:true,...mission},f={...jet(),...flight};
  sampleSortie(f,m,1/60);
  const report=settleSortie(f,m,profile);
  return {report,profile,f,m};
}

test('free flight, multiplayer, unfinished sorties and crashes never change the career',()=>{
  const profile=settings();
  for(const m of [{id:0},{id:5,online:true},{id:99}]){
    assert.equal(finish(m.id,profile,m).report,'');
  }
  for(const [m,f] of [[{done:false},{}],[{}, {failure:'Impact'}],[{}, {crashed:true}]]){
    const {report}=finish(3,profile,m,f);
    assert.equal(report.includes('pilotDebrief'),false);
    assert.doesNotMatch(report,/Ribbon earned/);
  }
  assert.deepEqual(profile,settings());
  assert.equal(careerSummary(profile).xp,0);
});

test('each mission has its own earnable ribbon, a matching challenge and a permanent record',()=>{
  const profile=settings();
  const perfectStrike={strike:{precision:1,passes:1,misses:0,hits:1,guidance:1,evidence:1}};
  const set=[null,{},{},{},{},{droneKill:true,shots:1},{frameLosses:0},{guidanceLoss:0},{},perfectStrike,perfectStrike,perfectStrike];
  const names=new Set();
  for(let id=12;id<=19;id++)set[id]={storyFlight:{clean:true}};
  for(let id=1;id<set.length;id++){
    const before=briefingReward(id,profile);
    assert.match(before,/Optional \+100 XP/);
    assert.equal(sortieBadge(id,profile),'');
    names.add(before.match(/<b>([^·]+)/)[1]);
    const {report}=finish(id,profile,set[id]);
    assert.match(report,/Ribbon earned/);
    assert.match(report,/Grade S/);
    assert.match(report,/\+1,100 XP/);
    assert.match(sortieBadge(id,profile),/Grade S/);
    assert.match(briefingReward(id,profile),/Best S/);
    assert.deepEqual(profile.career[id],{score:1000,ribbon:true});
  }
  assert.equal(names.size,19);
  const summary=careerSummary(JSON.parse(JSON.stringify(profile)));
  assert.equal(summary.rank,'Ace');
  assert.equal(summary.ribbons,19);
  assert.equal(summary.xp,20900);
  assert.match(careerHeader(profile),/19 \/ 19 ribbons/);
  assert.match(careerHeader(profile,[1,2,3,5,6,7,9,10,11,4]),/Northstar complete/);
  assert.doesNotMatch(careerHeader(profile),/undefined|NaN/);
});

test('rescues and second attempts earn partial skill credit, then clean runs award the difference once',()=>{
  const challenges=new Set();
  for(let id=12;id<=19;id++){
    const profile=settings();
    const recovered={storyFlight:{clean:false}},clean={storyFlight:{clean:true}};
    const failed=finish(id,profile,clean,{failure:'Impact'});
    assert.match(failed.report,/Next attempt/);
    assert.doesNotMatch(failed.report,/undefined/);
    assert.equal(careerSummary(profile).xp,0);
    const first=finish(id,profile,recovered);
    assert.match(first.report,/Ribbon challenge/);
    assert.deepEqual(profile.career[id],{score:860,ribbon:false});
    const goal=briefingReward(id,profile).match(/<span>([^<]+)<\/span>/)[1];
    challenges.add(goal);
    assert.ok(first.report.includes(goal));
    const second=finish(id,profile,clean);
    assert.match(second.report,/Ribbon earned/);
    assert.match(second.report,/\+240 XP/);
    assert.match(finish(id,profile,clean).report,/Ribbon retained/);
    finish(id,profile,recovered);
    assert.equal(careerSummary(profile).xp,1100);
    assert.deepEqual(profile.career[id],{score:1000,ribbon:true});
  }
  assert.equal(challenges.size,8);
});

test('older completed courses retain credit but do not invent a grade or a ribbon',()=>{
  const profile={records:{1:84,2:99,'northstar3-7':80}};
  const records={...profile.records};
  const old=careerSummary(profile);
  assert.equal(old.xp,800);
  assert.equal(old.ribbons,0);
  assert.equal(sortieBadge(1,profile),'');
  assert.doesNotMatch(careerHeader(profile,[1,2,7]),/Northstar complete/);
  const {report}=finish(1,profile);
  assert.match(report,/\+700 XP/);
  assert.equal(careerSummary(profile).xp,1500);
  assert.deepEqual(profile.records,records);
});

test('career credits only score improvements and the first ribbon, even on a worse run',()=>{
  const profile=settings();
  const first=finish(5,profile,{shots:3,droneKill:true});
  const score=profile.career[5].score;
  assert.equal(profile.career[5].ribbon,false);
  assert.match(first.report,/Promoted/);
  assert.equal(settleSortie(first.f,first.m,profile),first.report);
  const second=finish(5,profile,{shots:2,droneKill:true},{damage:.7});
  assert.match(second.report,/Ribbon earned/);
  assert.equal(profile.career[5].ribbon,true);
  assert.equal(profile.career[5].score,score);
  assert.equal(careerSummary(profile).xp,score+100);
  const third=finish(5,profile,{shots:2,droneKill:true},{damage:.7});
  assert.doesNotMatch(third.report,/\+[\d,]+ XP|Ribbon earned/);
  assert.equal(careerSummary(profile).xp,score+100);
  finish(5,profile,{shots:1,droneKill:true});
  assert.equal(careerSummary(profile).xp,1100);
  finish(5,profile,{shots:5,droneKill:true});
  assert.equal(careerSummary(profile).xp,1100);
});

test('handling penalizes time outside limits independent of frame rate and ignores post-success camera frames',()=>{
  const scores=[];
  for(const hz of [30,60,120,240]){
    const profile=settings(),m={id:1},f={...jet(),gearTarget:1,stall:.4};
    for(let i=0;i<3*hz;i++)sampleSortie(f,m,1/hz);
    f.gearTarget=0;f.stall=0;m.done=true;
    sampleSortie(f,m,1/hz);
    f.flameout=true;
    for(let i=0;i<2*hz;i++)sampleSortie(f,m,1/hz);
    const report=settleSortie(f,m,profile);
    assert.match(report,/Gear up in 3.0 s/);
    assert.match(report,/Handling <b>196/);
    assert.equal(profile.career[1].ribbon,true);
    scores.push(profile.career[1].score);
  }
  assert.equal(new Set(scores).size,1);
});

test('performing the core mission alone does not guarantee its optional challenge',()=>{
  for(const [id,m,f] of [
    [2,{exposure:.6}], [4,{},{landRate:3.5}], [4,{},{landSpeed:100}],
    [5,{droneKill:false,shots:1}], [6,{frameLosses:1}], [6,{peakExposure:.25}],
    [7,{guidanceLoss:.31}], [8,{},{time:216}],
    [9,{strike:{hits:1,passes:2,precision:1}}],
    [10,{strike:{hits:1,guidance:.94,precision:1}}],
    [11,{strike:{hits:1,precision:.49,evidence:1}}],
    [11,{strike:{hits:1,precision:1,evidence:.99}}]
  ]){
    const {report,profile}=finish(id,settings(),m,f);
    assert.equal(profile.career[id].ribbon,false,'mission '+id);
    assert.ok(profile.career[id].score<1000);
    assert.match(report,/Ribbon challenge/);
  }
});

test('radar spikes, interrupted framing and a slow gear retraction persist through a clean finish',()=>{
  for(const [id,pre] of [
    [1,[{gearTarget:1},{gearTarget:0}]],
    [2,[{exposure:.6},{exposure:0}]],
    [3,[{lock:.6},{lock:0},{lock:5}]],
    [7,[{bomb:{lost:.8}},{bomb:null}]]
  ]){
    const f=jet(),m={id},profile=settings();
    for(const sample of pre){
      Object.assign(id===1?f:m,sample);
      sampleSortie(f,m,4);
    }
    m.done=true;
    settleSortie(f,m,profile);
    assert.equal(profile.career[id].ribbon,false);
    assert.ok(profile.career[id].score<1000);
  }
});

test('saved data never supplies markup or invalid progress values',()=>{
  const profile={career:{1:{score:'<img>',ribbon:'<script>'},2:{score:Infinity},3:{score:9e9}}};
  const html=[careerHeader(profile),sortieBadge(1,profile),briefingReward(1,profile),finish(1,profile).report].join('');
  assert.doesNotMatch(html,/NaN|Infinity|undefined|<img|<script/);
  assert.equal(briefingReward(0,profile),'');
  assert.ok(careerSummary(profile).xp<=2200);
});
