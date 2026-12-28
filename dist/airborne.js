import * as T from './three.module.js';

// Landscape alpha measures solid coverage when atmosphere.js restores
// the sky. Lamps add light to RGB, never coverage to a sprite's square.
export const lampBlend={
  transparent:true,depthWrite:false,blending:T.CustomBlending,
  blendSrc:T.SrcAlphaFactor,blendDst:T.OneFactor,
  blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
};

// The pod still renders these ordinary transparent meshes in the scene.
// The flight camera instead draws them once into the retired cloud history
// after reprojection. Keep the geometry, instances and uniforms shared.
const batches=new WeakMap();
export function airborne(mesh){
  let root=mesh;
  while(root.parent)root=root.parent;
  let batch=batches.get(root);
  if(!batch){
    batch={group:new T.Group(),sources:new Map(),active:[],
      solidDepth:{value:null},depthScale:{value:new T.Vector2()}};
    batches.set(root,batch);
  }
  const {group,sources,solidDepth,depthScale}=batch,source=mesh.material;
  const additive=source.blending===T.CustomBlending&&source.blendDst===T.OneFactor;
  const material=new T.ShaderMaterial({
    uniforms:{...source.uniforms,solidDepth,depthScale},vertexShader:source.vertexShader,
    side:source.side,forceSinglePass:true,transparent:true,depthTest:false,depthWrite:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    // Carry the same coverage-weighted root distance as the sky. Additive
    // sparks add light without erasing the smoke or sky underneath them.
    fragmentShader:`
      layout(location=1) out highp vec4 particleRange;
      uniform sampler2D solidDepth;
      uniform vec2 depthScale;
      #define main shadeParticle
      ${source.fragmentShader}
      #undef main
      void main(){
        if(gl_FragCoord.z>textureLod(solidDepth,gl_FragCoord.xy*depthScale,0.).r)discard;
        shadeParticle();
        float a=clamp(gl_FragColor.a,0.,1.);
        particleRange=vec4(sqrt(1./(50000.*gl_FragCoord.w))*a,a,0.,a);
        gl_FragColor=vec4(gl_FragColor.rgb*a,${additive?'0.':'a'});
      }`
  });
  const copy=new T.Mesh(mesh.geometry,material);
  copy.name=mesh.name;copy.visible=false;copy.matrixAutoUpdate=false;
  copy.frustumCulled=mesh.frustumCulled;copy.renderOrder=mesh.renderOrder;
  group.add(copy);
  sources.set(mesh,copy);
  mesh.addEventListener('removed',function release(){
    mesh.removeEventListener('removed',release);
    group.remove(copy);sources.delete(mesh);material.dispose();
  });
}

export function separateParticles(scene){
  const batch=batches.get(scene);
  if(!batch)return;
  for(const [mesh,copy] of batch.sources){
    copy.visible=false;
    if(!mesh.visible)continue;
    let parent=mesh.parent;
    while(parent&&parent!==scene&&parent.visible)parent=parent.parent;
    if(parent!==scene)continue;
    batch.active.push(mesh);
    mesh.visible=false;
  }
  return batch.active.length?batch:null;
}

export function restoreParticles(batch){
  if(!batch)return;
  for(const mesh of batch.active){
    mesh.visible=true;
    const copy=batch.sources.get(mesh);
    copy.matrix.copy(mesh.matrixWorld);
    copy.visible=true;
  }
  batch.active.length=0;
}
