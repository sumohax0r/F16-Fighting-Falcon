import test from 'node:test';
import assert from 'node:assert/strict';
import {biomeWeights,biomeRegions,biomeSize,biomePixels} from '../dist/biomes.js';

test('each outer region has a distinct core and the airfield keeps its native climate',()=>{
  for(const [key,{x,z}] of Object.entries(biomeRegions)){
    const weights=biomeWeights(x,z);
    assert.equal(weights[key],1);
    assert.equal(Object.values(weights).reduce((a,b)=>a+b),1);
  }
  for(let x=-4000;x<=6000;x+=500)for(let z=-11000;z<=8000;z+=500){
    assert.ok(Object.values(biomeWeights(x,z)).every(value=>value===0));
  }
});

test('the climate texture follows the same transitions as the tree tiles',()=>{
  const data=biomePixels(),keys=['tropical','desert','frozen','forest'];
  const sample=(x,z,k)=>data[4*(x+biomeSize*z)+k]/255;
  for(let z=0;z<biomeSize-1;z+=2)for(let x=0;x<biomeSize-1;x+=2){
    const b=biomeWeights((x+1)*400-40200,(z+1)*400-61200);
    for(let k=0;k<4;k++){
      const mid=(sample(x,z,k)+sample(x+1,z,k)+sample(x,z+1,k)+sample(x+1,z+1,k))/4;
      assert.ok(Math.abs(mid-b[keys[k]])<.017,keys[k]+' at '+x+','+z);
    }
  }
});

test('coarse rejection preserves exact weights on both sides of every tile boundary',()=>{
  const b={},regions=Object.entries(biomeRegions);
  // Include one extra ring offshore and reuse the same scratch object
  // across transitions, like the relief chart does.
  for(let i=-1;i<=65;i++)for(let j=-1;j<=65;j++)for(const delta of [-.01,.01]){
    const x=i*1600-40200+delta,z=j*1600-61200-delta;
    const u=x+1320*Math.sin(z*.00034)+510*Math.sin((x+z)*.00081);
    const v=z+1470*Math.sin(x*.00027)+460*Math.cos((z-x)*.00117);
    assert.equal(biomeWeights(x,z,b),b);
    for(const [key,r] of regions){
      const a=((key==='alpine'?x:u)-r.x)/r.rx;
      const c=((key==='alpine'?z:v)-r.z)/r.rz;
      const t=Math.max(0,Math.min(1,(1.21-a*a-c*c)/.72));
      assert.equal(b[key],t*t*(3-2*t));
    }
  }
});
