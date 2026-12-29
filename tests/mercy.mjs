import test from 'node:test';
import assert from 'node:assert/strict';
import {mercy} from '../dist/mercy.js';
import {missionDetail} from '../dist/mission-detail.js';

test('Mercy keeps both rotor hubs and translucent trails synchronized on a replay seek',()=>{
  const ship=mercy(),parts=[];
  ship.traverseVisible(mesh=>{if(mesh.isMesh)parts.push(mesh)});
  assert.equal(parts.length,4);
  const hubs=ship.children.filter(o=>o.name==='dynamic');
  const trails=parts.find(o=>o.material.transparent).geometry.attributes.position;
  assert.equal(hubs.length,2);
  const faces=()=>parts.reduce((n,o)=>n+(o.geometry.index??o.geometry.attributes.position).count/3,0);
  const close=faces();
  assert.ok(close>=150000&&close<200000);
  const pose=seconds=>{
    ship.userData.animate(seconds);
    ship.updateMatrixWorld(true);
    return [...hubs.map(o=>o.matrixWorld.toArray()),trails.array.slice()];
  };
  const original=pose(.67);
  let previous=close;
  for(const footprint of [.2,1,3]){
    missionDetail(ship,footprint);
    assert.ok(faces()<previous);
    previous=faces();
    pose(footprint).forEach((part,i)=>assert.notDeepEqual(part,original[i]));
  }
  assert.ok(previous<2000);
  missionDetail(ship,0);
  assert.deepEqual(pose(.67),original);
  assert.equal(faces(),close);
});
