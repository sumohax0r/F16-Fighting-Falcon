import test from 'node:test';
import assert from 'node:assert/strict';
import {bomber} from '../dist/sortie-aircraft.js';
import {missionDetail} from '../dist/mission-detail.js';

test('port engine damage follows the escort across LOD changes and rewinds',()=>{
  const model=bomber(),body=model.children[0],actor={};
  const {position,color}=body.geometry.attributes;
  const intact=position.array.slice(),paint=color.array.slice();
  const changed=span=>intact.some((x,i)=>i%3===0&&Math.abs(x-span)<1.2&&position.array[i]!==x);
  missionDetail(model,1);
  model.userData.animate(1,{damaged:true},{});
  assert.ok(changed(-14.3)&&!changed(-6.85)&&!changed(14.3));
  missionDetail(model,0);
  const story={battle:{escort:actor,escortHits:2}};
  model.userData.animate(2,actor,{},story);
  assert.ok(changed(-14.3)&&changed(-6.85)&&!changed(6.85));
  assert.ok(position.array.every(Number.isFinite));
  assert.ok(color.array.some((value,i)=>value<paint[i]));
  model.userData.animate(0,{}, {},story);
  assert.deepEqual(position.array,intact);
  assert.deepEqual(color.array,paint);
});
