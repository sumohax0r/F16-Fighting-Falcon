import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {beacon} from '../dist/mission-beacon.js';
import {station} from '../dist/mission-station.js';
import {missionDetail} from '../dist/mission-detail.js';

const light=readFileSync(new URL('../dist/mission-light.bin',import.meta.url));
const bake=JSON.parse(light.subarray(0,light.indexOf(10)));
for(const [kind,make,draws] of [['beacon',beacon,3],['station',station,4]]){
  test(kind+' keeps its baked body and shaded lenses through a zoom change',()=>{
    const model=make(),[body,lamps]=model.children;
    assert.equal(model.children.length,draws);
    assert.equal(body.geometry.attributes.position.count,bake[kind][1]);
    assert.ok(model.children.every(mesh=>mesh.geometry.attributes.position.count<=bake[kind][1]));
    const {color}=lamps.geometry.attributes;
    const intensities=new Set();
    for(let i=0;i<color.count;i++)intensities.add(color.getY(i));
    assert.ok(intensities.size>=6);
    missionDetail(model,.6);
    assert.equal(model.children.filter(mesh=>mesh.visible).length,2);
    assert.ok(body.visible&&lamps.visible);
    missionDetail(model,.02);
    assert.ok(model.children.every(mesh=>mesh.visible));
  });
}
