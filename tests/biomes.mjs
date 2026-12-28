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
