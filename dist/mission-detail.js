// Keep the shape and paint of the close model. At distance, skip fittings
// smaller than a pixel using a second index over the same vertex buffers.
// Batches in the same pool can be at different distances at the same time.
import {BufferGeometry,BufferAttribute} from './three.module.js';

const levels=new WeakMap(),bindings=new WeakMap(),paint=new WeakMap();

export function fullMissionGeometry(g){
  return levels.get(g)?.[0]??g;
}

function trim(g,span){
  const a=g.attributes.position.array,idx=g.index?.array;
  // A moving part can carry its own close-only fittings at the end of
  // the batch. Do not let that hardware pull the silhouette out of shape.
  const vertices=g.userData.closeVertexStart??a.length/3;
  const count=g.userData.closeIndexStart??idx?.length??vertices;
  const out=vertices>=65535?new Uint32Array(count):new Uint16Array(count);
  // Collapse nearby vertices instead of deleting small faces. A round
  // object such as a tire is still a visible shape even when each tread
  // and sidewall triangle is smaller than a pixel.
  const cells=new Map(),remap=new Uint32Array(vertices);
  for(let i=0,j=0;j<vertices;i+=3,j++){
    const key=(Math.round(a[i]/span)*4096+Math.round(a[i+1]/span))*4096+Math.round(a[i+2]/span);
    let slot=cells.get(key);
    if(slot===undefined){slot=j;cells.set(key,j)}
    remap[j]=slot;
  }
  // On approach, preserve hard normals and paint seams at corners
  // already coincident with the representative point in their cell.
  function corner(i,v){
    const j=i*3,k=v*3;
    return a[j]===a[k]&&a[j+1]===a[k+1]&&a[j+2]===a[k+2]?i:v;
  }
  // Distant welds often stack a dozen identical faces on one another.
  // Canonicalize the first index, but keep the reverse winding so
  // single-sided surfaces remain visible from both directions.
  const seen=span>.25&&Number.isSafeInteger(vertices**3)?new Set():null;
  let n=0;
  for(let i=0;i<count;i+=3){
    const u=idx?idx[i]:i,v=idx?idx[i+1]:i+1,w=idx?idx[i+2]:i+2;
    const x=remap[u],y=remap[v],z=remap[w];
    if(x===y||y===z||x===z)continue;
    if(seen){
      const key=x<y&&x<z?(x*vertices+y)*vertices+z:
        y<z?(y*vertices+z)*vertices+x:(z*vertices+x)*vertices+y;
      if(seen.has(key))continue;
      seen.add(key);
      out[n++]=x;out[n++]=y;out[n++]=z;
    }else{
      out[n++]=corner(u,x);out[n++]=corner(v,y);out[n++]=corner(w,z);
    }
  }
  // If the cells swallowed a small appendage (e.g. a tail rotor), use a
  // finer grid. Falling all the way back to the close model costs more
  // at the horizon than on approach.
  if(n===0&&span>.1)return trim(g,span*.5);
  const closeRange=count<(idx?.length??a.length/3);
  if(n===0||!closeRange&&n>count*.9)return g;
  const result=new BufferGeometry();
  for(const [key,attr] of Object.entries(g.attributes))result.setAttribute(key,attr);
  if(!g.boundingSphere)g.computeBoundingSphere();
  result.boundingSphere=g.boundingSphere;
  result.setIndex(new BufferAttribute(out.slice(0,n),1));
  return result;
}

function bind(model){
  const state={tier:0,parts:[],fittings:[],children:model.children.length,pose:model.userData.pose};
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
       (g.index?.count??g.attributes.position.count)<4500&&g.userData.closeVertexStart==null))return;
    if(!variants){variants=[g];levels.set(g,variants)}
    // A pooled clone may have been made while its source was distant.
    if(variants[0]!==g)mesh.geometry=variants[0];
    if(variants[0].userData.keepPaint){
      if(!paint.has(mesh))paint.set(mesh,mesh.material);
      else mesh.material=paint.get(mesh);
    }
    state.parts.push({mesh,variants});
  });
  bindings.set(model,state);
  return state;
}

// The old last step drew a sub-metre grid all the way to the horizon.
// Each new grid is smaller than one projected pixel at the changeover.
// Keep a dead band for shallow turns, and skip intermediate builds on cuts.
const thresholds=[.15,.29,.63,1.29,2.85,6.1];
const cells=[0,.106,.233,.51,1.08,2.32,4.87];
export function missionDetail(model,metresPerPixel){
  let state=bindings.get(model);
  // Pier strikes replace the intact structure. Kite swaps both vertex
  // buffers when the gear cycles, even if the camera stays at one range.
  if(!state||state.children!==model.children.length||state.pose!==model.userData.pose)state=bind(model);
  const old=state.tier;
  let tier=old;
  while(tier<thresholds.length&&metresPerPixel>thresholds[tier])tier++;
  while(tier&&metresPerPixel<thresholds[tier-1]*.84)tier--;
  if(tier===old)return;
  for(const mesh of state.fittings)mesh.visible=tier===0;
  for(const {mesh,variants} of state.parts){
    // UV islands can meet on the same airframe seam. Keep their original
    // corners until the paint becomes subpixel, then use the vertex tint.
    if(variants[0].userData.keepPaint){
      if(tier<3||!mesh.userData.distantMaterial){
        mesh.material=paint.get(mesh);
        mesh.geometry=variants[0];
        continue;
      }
      mesh.material=mesh.userData.distantMaterial;
    }
    if(!variants[tier]){
      const g=trim(variants[0],cells[tier]);
      variants[tier]=g;levels.set(g,variants);
    }
    mesh.geometry=variants[tier];
  }
  state.tier=tier;
}
