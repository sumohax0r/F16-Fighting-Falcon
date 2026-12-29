import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {scenerySites} from '../dist/scenery-sites.js';
import {points} from '../dist/pass.js';
import {N,ALDER,GLACIER} from '../dist/scenery/forest-maps.js';
import {forestSurveyMap,sampleForest,surveyedCover,valleyShelter} from '../dist/forest-survey.js';
import {createForest} from '../dist/forest.js';
import {alderRoute} from '../dist/alder-route.js';
import {nearRoute} from '../dist/regional-roads.js';
import {inCity} from '../dist/skyline-plan.js';
import {damageTrees,resetTrees,traceTrees} from '../dist/blowdown.js';
import {solidHit} from '../dist/solids.js';

test('the placement survey and distant terrain atlas agree at pixel centres and between pixels',()=>{
  const {width,height,data}=forestSurveyMap().image;
  assert.equal(width,scenerySites.length*N);
  assert.equal(height,N);
  const out={};
  for(const [page,site] of scenerySites.entries()){
    const pitch=site.size/N;
    const source={alder:ALDER,glacier:GLACIER}[site.name];
    assert.equal(source.length,N*N);
    for(let j=24;j<N-24;j+=17)for(let i=24;i<N-24;i+=13){
      const x=site.x+(i+.5-N/2)*pitch,z=site.z+(j+.5-N/2)*pitch;
      const packed=source[j*N+i],kind=packed>>5;
      assert.equal(data[4*(j*width+page*N+i)+3],kind===3?255:0,'cropland mask must match classified pixels');
      sampleForest(x,z,out);
      assert.equal(Math.round(out.height),packed&31);
      if(kind>=5)assert.ok(out.stock>.5);
      if(kind===0)assert.equal(out.stock,0);
      if(kind===5)assert.ok(out.leaf<.25);
      if(kind===6)assert.ok(out.leaf>.75);
      for(const offset of [0,.5]){
        sampleForest(x+pitch*offset,z+pitch*offset,out);
        assert.equal(out.weight,1);
        for(const [k,v] of [out.stock,out.height/31,out.leaf].entries()){
          const p=4*(j*width+page*N+i)+k,q=p+4*width;
          const expected=offset?(data[p]+data[p+4]+data[q]+data[q+4])/4:data[p];
          assert.ok(Math.abs(v*255-expected)<.51,`${site.name} ${i},${j} channel ${k}`);
        }
      }
    }
    for(const sign of [-1,1]){
      const edge=sign*site.size/2;
      sampleForest(site.x+edge-sign*100,site.z,out);
      assert.ok(out.weight>0&&out.weight<1);
      sampleForest(site.x+edge+sign,site.z,out);
      assert.equal(out.weight,0);
      assert.equal(surveyedCover(.42,out),.42);
      assert.equal(surveyedCover(.42,sampleForest(site.x,site.z+edge)),.42);
    }
  }
});

test('every Glacier bend has full survey coverage and coarse edges vary within one cell',()=>{
  for(const [x,z] of points)assert.equal(sampleForest(x,z).weight,1);
  for(const [index,site] of scenerySites.entries()){
    const pitch=site.size/N;
    let changed=0;
    for(let j=24;j<N-24;j+=11){
      const x=site.x+(j-N/2)*pitch;
      const plain=sampleForest(x,site.z);
      const offset=sampleForest(x,site.z,{},index,1,0);
      const delta=.42*Math.max(0,pitch-40);
      const expected=sampleForest(x+delta,site.z-delta);
      assert.ok(Math.abs(expected.stock-offset.stock)<1e-10);
      assert.equal(offset.weight,1);
      if(Math.abs(plain.stock-offset.stock)>.01)changed++;
    }
    assert.equal(changed>0,site.name==='glacier');
  }
});

test('Glacier Pass keeps healthy sheltered woods below sparse alpine survey cells',()=>{
  const ice={stock:0,height:0,leaf:0,weight:1};
  const river={...ice},ridge={...ice},wood={...ice,stock:.98,height:26};
  valleyShelter(river,120,.18);
  valleyShelter(ridge,950,2);
  valleyShelter(wood,120,.18);
  assert.ok(surveyedCover(1,river)>.55);
  assert.ok(surveyedCover(1,ridge)<.25);
  assert.ok(river.height>ridge.height+10);
  assert.equal(wood.height,26);
  assert.equal(wood.weight,1);
});

// Offsets into the two satellite footprints. Compare a mature stand with
// a nearby clearing, both away from streets and the boundary blend.
const patches={
  alder:{wood:[-3200,-2000],clearing:[3200,-1200]},
  glacier:{wood:[-2400,-400],clearing:[-4000,-4000]}
};
const meanHeight=trees=>trees.length?trees.reduce((sum,tree)=>sum+tree[3],0)/trees.length:0;

test('surveyed woods keep their density, collision and blast history across graphics presets',()=>{
  // Isolate land classification from elevation, slope and procedural noise.
  const image=(n,v)=>({value:{image:{width:n,height:n,data:new Uint8Array(n*n*4).fill(v)}}});
  const scene=new Scene(),camera=new PerspectiveCamera(60,1,1,74000);
  const forest=createForest(scene,{relief:image(4096,20),earth:image(512,115),street:image(1,0)},'',()=>97);
  function over({x,z},time,quality,far=false){
    camera.position.set(x,far?1300:430,z);
    camera.rotation.x=-Math.PI/2;
    camera.updateMatrixWorld();
    forest(camera,time,{},quality);
    const geometry=scene.getObjectByName(far?'Distant groves':'Coastal forest').geometry;
    const a=geometry.attributes.root.data.array,trees=[];
    for(let i=0;i<10*geometry.instanceCount;i+=10){
      if(Math.abs(a[i]-x)<=140&&Math.abs(a[i+2]-z)<=140)trees.push(a.slice(i,i+10));
    }
    return trees;
  }
  for(const site of scenerySites){
    const at=([dx,dz])=>({x:site.x+dx,z:site.z+dz});
    const wood=at(patches[site.name].wood),clearing=at(patches[site.name].clearing);
    const bare=over(clearing,0,0,true),groves=over(wood,0,0,true);
    assert.ok(groves.length>1.35*bare.length,site.name);
    assert.ok(meanHeight(groves)>meanHeight(bare)+3,site.name);
    const sparse=over(clearing,0,0),dense=over(wood,0,0);
    assert.ok(dense.length>1.35*sparse.length,site.name);
    assert.ok(meanHeight(dense)>meanHeight(sparse)+3,site.name);
    assert.deepEqual(over(wood,1,2),dense);
    const [x,y,z,h]=dense.reduce((a,b)=>a[3]>b[3]?a:b);
    const p=new Vector3(x,y,z),crown=new Vector3(x,y+h*.56,z);
    assert.equal(solidHit(crown,crown),0);
    assert.ok(damageTrees(p,26,2)>0);
    const after=over(wood,8,0);
    assert.ok(after.length<dense.length);
    assert.equal(traceTrees(crown,p),null);
    assert.equal(solidHit(crown,crown),Infinity);
    assert.deepEqual(over(wood,1,2),dense);
    assert.equal(solidHit(crown,crown),0);
    resetTrees();
  }
  // Check the actual highway entrance where the two street surveys meet.
  const [x,z]=alderRoute[0];
  for(const far of [false,true]){
    const trees=over({x,z},0,0,far);
    assert.ok(trees.length>0);
    for(const tree of trees){
      const radius=tree[4]*.5;
      assert.equal(nearRoute(tree[0],tree[2],radius),false);
      assert.equal(inCity(tree[0],tree[2],far?radius:12),false);
    }
  }
});
