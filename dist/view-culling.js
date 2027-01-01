import {Frustum,Matrix4} from './three.module.js';

// The terrain and sea use shader-generated positions, so a mesh sphere
// cannot tell us when the whole view is above them. Find the lowest corner
// of the far plane, including bank, off-centre projection and AA padding.
export function lowestViewHeight(camera){
  const p=camera.projectionMatrix.elements,b=camera.matrixWorld.elements;
  const down=(b[1]*p[8]-Math.abs(b[1])*1.01)/p[0]+
    (b[5]*p[9]-Math.abs(b[5])*1.01)/p[5]-b[9];
  return b[13]+Math.min(0,down)*camera.far;
}

// Same support corner as Frustum.intersectsBox, with the translation and
// roof sink allowance applied directly instead of rewriting a scratch Box3.
function inView(planes,{min,max},position){
  const lx=min.x+position.x,ly=min.y+position.y-80,lz=min.z+position.z;
  const hx=max.x+position.x,hy=max.y+position.y+8,hz=max.z+position.z;
  for(let i=0;i<6;i++){
    const plane=planes[i],{x,y,z}=plane.normal;
    if(x*(x>0?hx:lx)+y*(y>0?hy:ly)+z*(z>0?hz:lz)+plane.constant<0)return false;
  }
  return true;
}

// Apply only during the main pass. The targeting pod and shadow cameras
// have their own view, and paused/replay frames reuse these same meshes.
export function mainViewMask(scene){
  const frustum=new Frustum(),clip=new Matrix4(),hidden=[];
  let land,sea,towns;
  function hide(o){
    if(o?.visible){o.visible=false;hidden.push(o)}
  }
  function begin(camera){
    land??=scene.getObjectByName('Haldor Range');
    sea??=scene.getObjectByName('Open water');
    towns??=scene.getObjectByName('Coastal settlements');
    const bottom=lowestViewHeight(camera);
    if(bottom>5)hide(sea);
    if(bottom>3900)hide(land);
    if(!towns?.visible)return;
    // Static district vertices share world coordinates. Bound long, thin
    // street batches more tightly than their default circumscribed spheres.
    clip.copy(camera.projectionMatrix);
    clip.elements[0]*=.99;clip.elements[5]*=.99;
    frustum.setFromProjectionMatrix(clip.multiply(camera.matrixWorldInverse));
    const children=towns.children;
    for(let i=0;i<children.length;i++){
      const o=children[i];
      if(!o.visible||!o.frustumCulled)continue;
      const g=o.geometry;
      if(!g?.boundingBox||o.isInstancedMesh||g.isInstancedBufferGeometry||
         o.quaternion.w!==1||o.scale.x!==1||o.scale.y!==1||o.scale.z!==1)continue;
      if(!inView(frustum.planes,g.boundingBox,o.position))hide(o);
    }
  }
  function end(){while(hidden.length)hidden.pop().visible=true}
  return {begin,end};
}
