import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {launcher} from '../dist/mission-launcher.js';
import {missionDetail} from '../dist/mission-detail.js';

test('launcher roof gear shares the close batch and preserves the baked body',()=>{
  const model=launcher();
  const [body,lamps,gear]=model.children;
  assert.equal(model.children.length,3);
  assert.equal(gear.material,body.material);
  const bake=readFileSync(new URL('../dist/mission-light.bin',import.meta.url));
  const {launcher:[,vertices]}=JSON.parse(bake.subarray(0,bake.indexOf(10)).toString());
  assert.equal(body.geometry.attributes.position.count,vertices);
  assert.ok(gear.geometry.attributes.position.count<vertices);
  assert.ok(gear.geometry.index.array instanceof Uint16Array);
  missionDetail(model,.4);
  assert.ok(body.visible&&lamps.visible&&!gear.visible);
  missionDetail(model,.02);
  assert.ok(gear.visible);
});
