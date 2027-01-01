import test from 'node:test';
import assert from 'node:assert/strict';
import {impactPoint} from '../dist/urban-impact.js';

const lot={x:10,z:-20,dx:1,dz:0,w:10,d:4,bottom:7,eaves:20,rise:0};
function check(b,p,x,y,z,distance){
  const hit=impactPoint(b,p);
  for(const [key,value] of Object.entries({x,y,z,distance}))
    assert.ok(Math.abs(hit[key]-value)<1e-8,`${key} expected ${value}, got ${hit[key]}`);
}

test('wall impacts follow the rotated footprint and preserve the strike height',()=>{
  const b={...lot,dx:.6,dz:.8};
  check(b,{x:20.6,y:13,z:-9.2},17.6,13,-13.2,5);
  check(b,{x:2.8,y:15,z:-14.6},6.8,15,-17.6,5);
  check(b,{x:12,y:16,z:-19},12,16,-19,0);
  check(b,{x:12,y:4,z:-19},12,7,-19,3);
});

test('gable impacts project onto either slope and stop at the ridge',()=>{
  const b={...lot,rise:2};
  for(const sign of [-1,1])
    check(b,{x:14,y:23,z:-20+3*sign},14,21,-20+2*sign,Math.sqrt(5));
  check(b,{x:14,y:27,z:-19},14,22,-20,Math.sqrt(26));
});

test('a rooftop strike chooses the closest crown or the main roof',()=>{
  const cap={...lot,dx:0,dz:1,w:2,d:1,bottom:20,eaves:30};
  const b={...lot,crown:[{...cap,x:3},{...cap,x:16}]};
  check(b,{x:20,y:26,z:-19.5},17,26,-19.5,3);
  check(b,{x:20,y:21,z:-19.5},20,20,-19.5,1);
});
