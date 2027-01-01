import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Quaternion,Scene,Vector3} from '../dist/three.module.js';
import {connectForestDamage,damageTrees,resetTrees} from '../dist/blowdown.js';
import {traceScenery} from '../dist/ruins.js';
import {beginSweep,solidHit,sweepJet} from '../dist/solids.js';
import {fractureTalus} from '../dist/rock-fracture.js';
import {clearStoneRoots} from '../dist/scree.js';

test('separate fractures retain the ordered survivors and older debris without moving the source',()=>{
  const slab=x=>[x,2,0,6,4,3,0,4096,0,0];
  const records=[0,2,4,6,8,10,12].map(slab);
  const tile={rocks:new Float32Array(records.flat()),intactEnd:60,
    box:new Box3(new Vector3(-30,-30,-30),new Vector3(30,30,30))};
  const strike=()=>fractureTalus(tile,new Vector3(4,2,0),10,()=>2,
    (a,b,r,src,n)=>n===10||n===20||n===40?0:Infinity);
  const result=strike();
  assert.equal(result.intactEnd,30);
  assert.deepEqual([...result.rocks.subarray(0,40)],[0,6,10,12].flatMap(slab));
  assert.equal(result.rocks.length,40+3*60);
  assert.equal(result.rocks[64],Math.fround(.19*4),'retain the crown chip collision height');
  assert.equal(result.rocks[74],result.rocks[64]);
  assert.deepEqual(result.rocks,strike().rocks);
  assert.deepEqual([...tile.rocks],records.flat());
});

test('rock clearances compact runs of roots across successive overlaps in planting order',()=>{
  const tree=x=>[x,0,0,8,4,1,0,0,0,0];
  const tile={data:new Float32Array([0,2,3,4,6,10,11,12,14,16].flatMap(tree))};
  const near={rocks:new Float32Array([3,11,16].flatMap(x=>[x,0,0,1,1,1,0,4096,0,0]))};
  clearStoneRoots(tile,{near,box:new Box3(new Vector3(),new Vector3(18,1,1))},0,0,144);
  assert.deepEqual([...tile.data],[0,6,14].flatMap(tree));
});

test('a river blast splits the bed and scatters crown chips once, with reversible collisions',()=>{
  const p=new Vector3(10300,12,-18300),span=144;
  const id=Math.floor(p.x/span)*65536+Math.floor(p.z/span);
  const tile={box:new Box3().setFromCenterAndSize(p,new Vector3(70,40,70)),
    data:new Float32Array(),rocks:new Float32Array([p.x,p.y,p.z,8,6,4,0,10,0,0])};
  const empty={box:new Box3(),data:new Float32Array(),rocks:new Float32Array()};
  const u={relief:{value:1},runoff:{value:{image:{width:20,height:20}}}};
  const scene=new Scene();
  const state=connectForestDamage(scene,u,'',()=>12,span,()=>{},(i,j,far,map)=>{
    const key=i*65536+j;
    return map.get(key)??(key===id?tile:empty);
  });
  const crown=p.clone().setY(16);
  assert.equal(solidHit(crown,crown),0);
  damageTrees(p,10,2);
  const broken=state.near.get(id);
  assert.equal(broken.rocks.length,60);
  assert.equal(scene.children.length,0);
  assert.equal(solidHit(crown,crown),Infinity);
  for(let i=0;i<60;i+=10){
    const root=new Vector3().fromArray(broken.rocks,i);
    assert.equal(solidHit(root,root),0);
  }
  damageTrees(p,10,3);
  assert.equal(state.near.get(id),broken);
  state.seek(1,p);
  assert.equal(solidHit(crown,crown),0);
  state.seek(4,p);
  assert.equal(state.near.get(id),broken);
  resetTrees();
  assert.equal(solidHit(crown,crown),0);
});

for(const [region,x,y,z] of [['west coast',-153,0,87],['alpine ridge',263,3250,-97]]){
  test(region+' boulders and their chips collide, fracture and rewind beyond the parent tile',()=>{
    const span=144,id=x*65536+z;
    // A slide settled 28 m outside its source tile. A blast with a 6 m
    // radius must reach it even without the glacier runoff texture.
    const p=new Vector3((x+1)*span+28,y,(z+.5)*span);
    const crown=p.clone().setY(y+7);
    const tile={box:new Box3().setFromCenterAndSize(p,new Vector3(42,44,42)),
      data:new Float32Array(),rocks:new Float32Array([p.x,y,p.z,12,10,8,0,4096,0,0])};
    const empty={box:new Box3(),data:new Float32Array(),rocks:new Float32Array()};
    let reads=0;
    const state=connectForestDamage(new Scene(),{relief:{value:1}},'',()=>y,span,()=>{},(i,j,far,map)=>{
      reads++;
      const key=i*65536+j;
      return map.get(key)??(key===id?tile:empty);
    });
    const a=crown.clone().setZ(p.z+24),b=crown.clone().setZ(p.z-24);
    const t=solidHit(a,b);
    assert.ok(t>0&&t<1);
    assert.ok(solidHit(a,b,1)<t);
    const projectile=traceScenery(a,b);
    assert.equal(projectile.kind,'rock');
    assert.equal(projectile.z,a.z+t*(b.z-a.z));
    const f={pos:a.clone(),rot:new Quaternion(),aoa:0,losses:0,gear:0,sync(){}};
    reads=0;
    beginSweep(f);
    f.pos.copy(b);
    assert.equal(sweepJet(f),true);
    assert.equal(f.failure,'Collision with a rock.');
    assert.ok(reads<=8,'scan tiles once per airframe, never once per wing and fuselage station');
    assert.equal(solidHit(crown,crown),0);
    damageTrees(p,6,2);
    const broken=state.near.get(id);
    assert.equal(broken.rocks.length,60);
    assert.equal(solidHit(crown,crown),Infinity);
    assert.equal(traceScenery(a,b),null);
    for(let n=0;n<broken.rocks.length;n+=10){
      const root=new Vector3().fromArray(broken.rocks,n);
      assert.equal(solidHit(root,root),0);
      assert.equal(traceScenery(root,root)?.kind,'rock');
    }
    damageTrees(p,6,3);
    assert.equal(state.near.get(id),broken);
    state.seek(1,p);
    assert.equal(solidHit(crown,crown),0);
    assert.deepEqual(traceScenery(a,b),projectile);
    state.seek(4,p);
    assert.equal(solidHit(crown,crown),Infinity);
    resetTrees();
    assert.equal(solidHit(crown,crown),0);
  });
}

test('high-altitude sweeps and airbursts do not generate forest tiles over low ground',()=>{
  const relief={value:{image:{data:new Uint8Array(4096*4096*4)}}};
  let prepares=0;
  connectForestDamage(new Scene(),{relief},'',()=>0,144,()=>prepares++,()=>{
    assert.fail('no planting or tile fetches above the local survey ceiling');
  });
  const p=new Vector3(-27600,3950,9200);
  assert.equal(solidHit(p,p),Infinity);
  assert.equal(traceScenery(p,p),null);
  damageTrees(p,30,2);
  assert.equal(prepares,0);
  for(const y of [3250,900]){
    p.y=y;
    assert.equal(solidHit(p,p.clone().setX(p.x+220)),Infinity);
    assert.equal(traceScenery(p,p.clone().setX(p.x+220)),null);
    damageTrees(p,30,3);
  }
});
