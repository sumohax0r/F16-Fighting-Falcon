import assert from 'node:assert/strict';
import test from 'node:test';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {solanaTower} from '../dist/solana-towers.js';

// Classify the substantial roof pieces visible beyond the trim range.
// Count each use once per address, regardless of the number of units.
const finishes=new Map([
  [0x27cada,'pool'],[0x61814a,'garden'],[0x849398,'chillers'],
  [0x417a68,'tennis'],[0xb4694a,'lounge']
]);

test('Solana hotels retain distinct roof uses, flight clearances and the sail beacon',()=>{
  const city=cities.find(c=>c.name==='Solana');
  const offset=cities.slice(0,cities.indexOf(city)).reduce((n,c)=>n+cityLots(c).length,0);
  const counts=new Map();
  let hotels=0;
  for(const [index,lot] of cityLots(city).entries()){
    if(!lot.core)continue;
    hotels++;
    const {x,z,h,design}=lot,where=x+','+z;
    const b={...lot,w:lot.w/2,d:lot.d/2,bottom:city.y,eaves:city.y+h,glassId:offset+index};
    const sail=x===city.x-60&&z===city.z-60;
    const tiers=[2,3,4,2][design]+(h>235?2:0);
    const ceiling=b.eaves+(sail?93.8:tiers*(design===1?8:5.7)+.2);
    const uses=new Set(),roof=[],pitches=new Set();
    let fittings=0;
    // Balcony rails can project almost two metres. Roof equipment and
    // its collision boxes must stay over the slab and within the old cap.
    function point([px,py,pz]){
      const margin=py>b.eaves+.001?1:2;
      if(!(Math.abs(px-x)<=b.w+margin&&Math.abs(pz-z)<=b.d+margin&&
        py>=b.bottom-.21&&py<=ceiling+.001))assert.fail(where+' outside envelope at '+[px,py,pz]);
    }
    function batch(near){
      return {
        face(color,points,surface){
          for(const p of points)point(p);
          if(near&&points[0][1]>=b.eaves)fittings++;
          if(!near&&points.length===4&&points[0][1]>=b.eaves&&
            points[2][1]-points[0][1]>1&&Math.abs(points[2][2]-points[1][2])>1)
            pitches.add(surface);
        },
        solid(P,u,y,v,width,height,depth,color,wall){
          assert.ok(width>0&&height>0&&depth>0,where);
          point(P(u-width/2,y,v-depth/2));
          point(P(u+width/2,y+height,v+depth/2));
          if(y<h-.001)return;
          if(near){fittings++;return}
          if(finishes.has(color))uses.add(finishes.get(color));
          roof.push({u,y:y-h,v,width,height,depth,wall,color});
        }
      };
    }
    solanaTower(batch(false),b,city,design,batch(true));
    assert.ok(fittings>0,where+' missing near roof detail');
    assert.ok(b.crown?.length,where+' missing roof collision');
    for(const c of b.crown){
      assert.ok(c.w>0&&c.d>0&&c.bottom>=b.eaves-.001&&c.eaves>=c.bottom&&
        c.rise>=0&&c.eaves+c.rise>c.bottom&&c.dx===1&&c.dz===0,where+' invalid crown');
      point([c.x-c.w,c.bottom,c.z-c.d]);
      point([c.x+c.w,c.eaves+c.rise,c.z+c.d]);
    }
    if(sail){
      assert.equal(uses.size,0,where+' sail deck');
      const centered=roof.filter(r=>r.u===0&&r.v===0);
      assert.ok(centered.some(r=>Math.abs(r.y-7)<.001&&r.width===2.4&&r.depth===2.4&&r.height===85),
        'the sail mast spans 7 to 92 metres above the deck');
      assert.ok(centered.some(r=>r.wall===-3&&Math.abs(r.y-92)<.001&&r.height===1.8),
        'the navigation light sits on the mast');
      const targets=b.crown.filter(c=>c.x===x&&c.z===z);
      assert.ok(targets.some(c=>c.w===1.2&&c.d===1.2&&Math.abs(c.bottom-b.eaves-7)<.001&&
        Math.abs(c.eaves-b.eaves-92)<.001),'the mast retains its narrow collision box');
      assert.ok(targets.some(c=>Math.abs(c.eaves-ceiling)<.001),
        'the beacon remains a projectile target');
      uses.add('sail');
    }
    assert.equal(uses.size,1,where+' expected a single identifiable rooftop use');
    // Paint alone must not count as a change of silhouette or use.
    if(uses.has('garden'))assert.ok(pitches.has(-4)&&b.crown.filter(c=>c.rise>0).length>=2,
      where+' glazed conservatory ridges');
    if(uses.has('lounge'))assert.ok(pitches.has(-8)&&b.crown.some(c=>c.rise>0),
      where+' pitched club roof');
    if(uses.has('tennis'))assert.ok(roof.some(r=>r.color===0x417a68&&r.width>=32&&r.depth>=16),
      where+' court with run-off');
    if(uses.has('chillers'))assert.ok(roof.filter(r=>r.color===0x849398&&r.height>2).length>=2,
      where+' separate cooling banks');
    for(const use of uses)counts.set(use,(counts.get(use)??0)+1);
  }
  assert.equal(hotels,21);
  for(const use of finishes.values())assert.ok(counts.has(use),'missing '+use+' roof');
  assert.ok(counts.get('pool')>=5&&counts.get('pool')<=7,'pool count '+counts.get('pool'));
  assert.equal(counts.get('sail'),1);
});
