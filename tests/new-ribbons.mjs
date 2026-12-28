import test from 'node:test';
import assert from 'node:assert/strict';
import {briefingReward,careerHeader,careerSummary,settleSortie,sortieBadge} from '../dist/commendations.js';

const missions=[21,20,22,23,24,18,25];
const chapters=Array.from({length:15},(_,i)=>i+26);
const clear=(id,clean,profile)=>settleSortie({},{id,done:true,storyFlight:{clean}},profile);

test('every new flight and Switchback have an independent challenge and repeatable award',()=>{
  const names=new Set(),tips=new Set();
  for(const id of [...missions,...chapters]){
    const profile={};
    const goal=briefingReward(id,profile);
    assert.match(goal,/Optional \+100 XP/);
    names.add(goal.match(/<b>([^·]+)/)[1]);
    const failed=settleSortie({failure:'Impact'},{id,done:true,storyFlight:{clean:true}},profile);
    assert.match(failed,/Next attempt/);
    assert.doesNotMatch(failed,/undefined/);
    tips.add(failed.match(/<small>(.+?)<\/small>/)[1]);
    assert.deepEqual(profile,{});
    const recovered=clear(id,false,profile);
    assert.ok(recovered.includes(goal.match(/<span>(.+?)<\/span>/)[1]));
    assert.equal(careerSummary(profile).xp,860);
    assert.match(clear(id,true,profile),/\+240 XP/);
    assert.match(clear(id,true,profile),/Ribbon retained/);
    assert.match(sortieBadge(id,profile),/Grade S/);
    clear(id,false,profile);
    assert.deepEqual(profile,{career:{[id]:{score:1000,ribbon:true}}});
  }
  assert.equal(names.size,22);
  assert.equal(tips.size,22);
});

test('legacy scores count for rank while ribbon totals and completion belong to each board',()=>{
  const profile={records:{1:30},career:{17:{score:1000,ribbon:true}}};
  assert.equal(careerSummary(profile).xp,1500);
  assert.match(careerHeader(profile,missions),/0 \/ 7 ribbons/);
  for(const id of missions)clear(id,true,profile);
  assert.match(careerHeader(profile,missions),/All missions clear.*7 \/ 7 ribbons/);
  assert.match(careerHeader(profile,chapters),/0 \/ 15 ribbons/);
  for(const id of chapters)clear(id,true,profile);
  assert.match(careerHeader(profile,chapters),/Campaign complete.*15 \/ 15 ribbons/);
  assert.equal(careerSummary(profile).xp,1500+22*1100);
});
