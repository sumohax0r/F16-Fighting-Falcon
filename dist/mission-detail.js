// Keep the shape and paint of the close model. At distance, skip fittings
// smaller than a pixel using a second index over the same vertex buffers.
// Batches in the same pool can be at different distances at the same time.
import {BufferGeometry,BufferAttribute} from './three.module.js';

const levels=new WeakMap(),bindings=new WeakMap();

export function fullMissionGeometry(g){
  return levels.get(g)?.[0]??g;
}

function trim(g,span){
  const a=g.attributes.position.array,idx=g.index?.array;
  const count=idx?.length??a.length/3;
  const out=a.length/3>=65535?new Uint32Array(count):new Uint16Array(count);
  // Collapse nearby vertices instead of deleting small faces. A round
  // object such as a tire is still a visible shape even when each tread
  // and sidewall triangle is smaller than a pixel.
  const cells=new Map(),remap=new Uint32Array(a.length/3);
  for(let i=0,j=0;i<a.length;i+=3,j++){
    const key=(Math.round(a[i]/span)*4096+Math.round(a[i+1]/span))*4096+Math.round(a[i+2]/span);
    let slot=cells.get(key);
    if(slot===undefined){slot=j;cells.set(key,j)}
    remap[j]=slot;
  }
  let n=0;
  for(let i=0;i<count;i+=3){
    const x=remap[idx?idx[i]:i],y=remap[idx?idx[i+1]:i+1],z=remap[idx?idx[i+2]:i+2];
    if(x===y||y===z||x===z)continue;
    out[n++]=x;out[n++]=y;out[n++]=z;
  }
  if(n===0||n>count*.9)return g;
  const result=new BufferGeometry();
  for(const [key,attr] of Object.entries(g.attributes))result.setAttribute(key,attr);
  if(!g.boundingSphere)g.computeBoundingSphere();
  result.boundingSphere=g.boundingSphere;
  result.setIndex(new BufferAttribute(out.slice(0,n),1));
  return result;
}

function bind(model){
  const state={tier:0,parts:[],fittings:[]};
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    // Cloning a far slot also copies its visibility flags.
    if(mesh.userData.closeFittings){
      mesh.visible=true;
      state.fittings.push(mesh);
      return;
    }
    const g=mesh.geometry;
    let variants=levels.get(g);
    if(!variants&&(g.groups.length||Number.isFinite(g.drawRange.count)||
       (g.index?.count??g.attributes.position.count)<4500))return;
    if(!variants){variants=[g];levels.set(g,variants)}
    // A pooled clone may have been made while its source was distant.
    if(variants[0]!==g)mesh.geometry=variants[0];
    state.parts.push({mesh,variants});
  });
  bindings.set(model,state);
  return state;
}

export function missionDetail(model,metresPerPixel){
  const state=bindings.get(model)??bind(model);
  const old=state.tier;
  const tier=metresPerPixel>(old===2?.62:.76)?2:
    metresPerPixel>(old>0?.125:.16)?1:0;
  if(tier===old)return;
  for(const mesh of state.fittings)mesh.visible=tier===0;
  for(const {mesh,variants} of state.parts){
    if(!variants[tier]){
      const g=trim(variants[0],tier===1?.055:.32);
      variants[tier]=g;levels.set(g,variants);
    }
    mesh.geometry=variants[tier];
  }
  state.tier=tier;
}
