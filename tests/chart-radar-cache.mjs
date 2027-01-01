import test from 'node:test';
import assert from 'node:assert/strict';
import {miniMap} from '../dist/chart.js';
import {cities,cityPlan,districtRadius} from '../dist/skyline-plan.js';

test('radar reuses street vectors, retains edge streets and switches detail on zoom',t=>{
  const strokes=[];
  class Path {
    points=[];
    moveTo(x,z){this.points.push([x,z])}
    lineTo(x,z){this.points.push([x,z])}
  }
  const ctx=new Proxy({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    stroke(path){if(path)strokes.push(path)}
  },{get:(o,k)=>o[k]??(()=>{})});
  for(const [key,value] of Object.entries({Path2D:Path,document:{createElement:()=>({getContext:()=>ctx})}})){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  }
  function paint(pos,id=0,r=90){
    strokes.length=0;
    miniMap(ctx,{pos,heading:.6},{id},0,0,r);
    return [...strokes];
  }
  const [ticks]=paint({x:2000,z:0});
  assert.equal(strokes.length,1);
  assert.equal(ticks.points.length,72);
  assert.equal(paint(cities[0])[0],ticks);
  for(const city of cities){
    const roads=cityPlan(city).roads;
    const points=roads=>roads.flatMap(({line})=>line.map(([x,z])=>[x,z]));
    const [,main]=paint(city);
    assert.deepEqual(main.points,points(roads.filter(r=>r.width>=8)));
    assert.equal(paint({x:city.x+3500,z:city.z},8)[1],main);
    const [,detail]=paint(city,8,116);
    assert.deepEqual(detail.points,points(roads));
    assert.ok(detail.points.every(([x,z])=>Math.max(Math.abs(x),Math.abs(z))<=districtRadius));
    assert.equal(paint(city,8,116)[1],detail);
    assert.equal(paint(city)[1],main);
  }
});
