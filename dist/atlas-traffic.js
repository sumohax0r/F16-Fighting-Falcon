import {createAtlas} from './atlas-airframe.js';
import {createBoom} from './atlas-boom.js';
import {tankerHit} from './atlas-contact.js';

// Share buffers across the fleet. Keep the smaller fittings out of the
// approach pass and leave a little overlap for a camera circling the join.
export function atlasTraffic(scene){
  const pool=[];
  function airframe(level){
    const plane=createAtlas(level>0,level===2);
    const boom=level?createBoom(level===2):null;
    if(boom)plane.add(boom.group);
    scene.add(plane);
    return {plane,boom};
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
      const entry=pool[i]??={levels:[],level:-1};
      const join=entry.level===2?220:180;
      const level=distance<join**2?2:distance<1650**2?1:distance<23500**2?0:-1;
      if(level!==entry.level){
        if(entry.level>=0)entry.levels[entry.level].plane.visible=false;
        entry.level=level;
        if(level>=0){
          entry.levels[level]??=airframe(level);
          entry.levels[level].plane.visible=true;
        }
      }
      if(level<0)continue;
      const {plane,boom}=entry.levels[level];
      plane.position.copy(t.pos);plane.quaternion.copy(t.rot);
      boom?.update(t,time);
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
