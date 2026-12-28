import {createAtlas} from './atlas-airframe.js';
import {createBoom} from './atlas-boom.js';
import {tankerHit} from './atlas-contact.js';

// Share both mesh buffers across the fleet. Only allocate the detailed
// boom when an aircraft comes into visual range.
export function atlasTraffic(scene){
  const pool=[];
  function airframe(i){
    if(!pool[i]){
      const far=createAtlas(false);
      scene.add(far);
      pool[i]={far};
    }
    return pool[i];
  }
  return function update(m,f,camera,time,external){
    const tankers=m?.tankers;
    let nearest=Infinity,limit=1;
    for(let i=0;i<Math.max(pool.length,tankers?.length||0);i++){
      const t=tankers?.[i];
      const distance=t?camera.position.distanceToSquared(t.pos):Infinity;
      nearest=Math.min(nearest,distance);
      if(distance<100**2&&external&&!f.crashed){
        limit=Math.min(limit,tankerHit(t,f.pos,camera.position,.65));
      }
      const close=distance<1650**2;
      if(distance>23500**2&&!pool[i])continue;
      const entry=airframe(i);
      if(close&&!entry.jet){
        entry.jet=createAtlas();
        entry.boom=createBoom();
        entry.jet.add(entry.boom.group);
        scene.add(entry.jet);
      }
      entry.far.visible=!close&&distance<23500**2;
      if(entry.jet)entry.jet.visible=close;
      if(!close&&!entry.far.visible)continue;
      const plane=close?entry.jet:entry.far;
      plane.position.copy(t.pos);plane.quaternion.copy(t.rot);
      if(close)entry.boom.update(t,time);
    }
    if(limit<1){
      camera.position.lerp(f.pos,Math.min(1,1-limit+.015));
      camera.updateMatrixWorld();
    }
    // At 25,000 ft the usual near plane is 75 m in front of the eye.
    // Bring it in before the tanker passes through the clipping plane.
    return Math.max(.45,(Math.sqrt(nearest)-65)*.52);
  };
}
