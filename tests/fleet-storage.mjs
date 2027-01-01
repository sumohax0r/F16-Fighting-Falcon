import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {fleet} from '../dist/fleet.js';
import {weather} from '../dist/atmosphere.js';

test('signals ship fittings stay compact without corrupting colours or fracture geometry',()=>{
  const scene=new Scene(),update=fleet(scene),cam=new PerspectiveCamera(),sky=weather(0);
  const ship={pos:new Vector3(),hdg:0,speed:3};
  const mission={id:10,ships:[ship]};
  update({time:1},mission,0,cam,sky);
  const vessel=scene.getObjectByName('North Coast signals ship 91');
  const [shell,gear,,scanner]=vessel.children;
  for(const mesh of [gear,scanner]){
    const attrs=mesh.geometry.attributes;
    const bytes=Object.values(attrs).reduce((sum,a)=>sum+a.array.byteLength,0);
    assert.ok(bytes<=30*attrs.position.count);
    const {color,normal}=attrs;
    for(let i=0;i<normal.count;i+=21){
      const length=Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i));
      assert.ok(length===0||Math.abs(length-1)<.007);
      assert.ok(color.getX(i)>=0&&color.getX(i)<=1);
    }
  }
  // The break reads raw linear colour components to interpolate the cut.
  assert.ok(shell.geometry.attributes.color.array instanceof Float32Array);
  ship.disabled=true;ship.hitTime=1;
  update({time:3},mission,0,cam,sky);
  for(const name of ['Flooding bow','Flooding stern']){
    const {color}=vessel.getObjectByName(name).geometry.attributes;
    assert.ok(color.array.every(v=>v>=0&&v<=1));
  }
});
