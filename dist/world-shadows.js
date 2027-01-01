// Sun-space cache for opaque world structures. Each square contains the
// light's first hit, not a decal on the ground. The receiver is reconstructed
// from the actual flight depth, including visible walls, sloping rock,
// rooftops, carrier and water. Trees keep their own cutout shadow pass.
import * as T from './three.module.js';

const presets=[
  null,null,
  {size:512,radii:[235]},
  {size:768,radii:[154,660]},
  {size:1024,radii:[120,460,1536]}
];
const up=new T.Vector3(0,1,0),north=new T.Vector3(0,0,-1);
const {abs,min,max,round}=Math;
export function shadowUniforms(){
  return {
    sunDepthAtlas:{value:null},
    sunTiles:{value:Array.from({length:4},()=>new T.Matrix4())},
    sunTileRadii:{value:new T.Vector3()},
    sunTileGain:{value:new T.Vector4()}
  };
}

export const worldShadowsGLSL=`
uniform highp sampler2D sunDepthAtlas;
uniform mat4 sunTiles[4];
uniform vec3 sunTileRadii;
// x = number of ground cascades, y = tile width, zw = terrain and jet strengths.
uniform vec4 sunTileGain;

// Bilinear percentage-closer filtering. Depth comparators are applied to
// each texel before interpolation. A two-pixel gutter keeps fetches in tile.
float blocker(vec3 clip,vec2 at){
  // The only live tile is the jet's. Half-width is already four
  // centimetres per pixel at Ultra and saves 75% of its fill rate.
  float extent=at.x*at.y>.5 ? .5 : 1.;
  vec2 p=((clip.xy*.5+.5)*extent+at)*sunTileGain.y-.5;
  ivec2 i=ivec2(floor(p));
  vec2 a=fract(p);
  vec4 z=vec4(texelFetch(sunDepthAtlas,i,0).r,
    texelFetch(sunDepthAtlas,i+ivec2(1,0),0).r,
    texelFetch(sunDepthAtlas,i+ivec2(0,1),0).r,
    texelFetch(sunDepthAtlas,i+ivec2(1),0).r);
  vec4 hit=step(z,vec4(clip.z*.5+.5-.000018));
  return mix(mix(hit.x,hit.y,a.x),mix(hit.z,hit.w,a.x),a.y);
}
vec3 worldShadow(vec3 p,float distanceM){
  float shade=0.;
  if(sunTileGain.z>0.){
    float rest=1.;
    for(int i=0;i<3;i++){
      if(float(i)>=sunTileGain.x||rest<.005)break;
      float radius=sunTileRadii[i];
      if(distanceM>1.6*radius)continue;
      vec3 q=(sunTiles[i]*vec4(p,1.)).xyz;
      float edge=max(max(abs(q.x),abs(q.y)),distanceM/(1.65*radius));
      if(edge>=.966||abs(q.z)>=1.)continue;
      float blend=rest*(1.-smoothstep(.72,.966,edge));
      vec2 tile=vec2(i==1?1.:0.,i==2?1.:0.);
      shade+=blocker(q,tile)*blend;
      rest-=blend;
    }
    shade*=sunTileGain.z;
  }
  if(sunTileGain.w>0.&&distanceM<1700.){
    vec3 q=(sunTiles[3]*vec4(p,1.)).xyz;
    if(max(abs(q.x),abs(q.y))<.89&&abs(q.z)<1.){
      float shadow=blocker(q,vec2(1.));
      // The penumbra spreads with distance from the airframe. Keep tire
      // and wing contact crisp while a low pass casts a softer silhouette.
      float spread=smoothstep(-.945,-.58,q.z);
      if(spread>.005){
        vec2 d=vec2(.083,.031)*spread;
        shadow=.33*shadow+.1675*(blocker(q+vec3( d,0.),vec2(1.))
          +blocker(q-vec3( d,0.),vec2(1.))
          +blocker(q+vec3(-d.y,d.x,0.),vec2(1.))
          +blocker(q-vec3(-d.y,d.x,0.),vec2(1.)));
      }
      shade=max(shade,sunTileGain.w*shadow*(1.-smoothstep(900.,1700.,distanceM)));
    }
  }
  return vec3(1.)-vec3(1.,.95,.83)*shade;
}
`;

// Draw the exterior as one articulated batch. The shadow follows detached
// wing panels, flaperons, tail, gear and fuel tanks. No cockpit internals,
// alpha flames, lights, material maps or per-frame vertex uploads.
const exterior=new Set(['skin','radome and nose','fin','lifting surfaces','belly and stores',
  'heat-stained titanium','tire and wheel','captive training store','canopy coating']);
function airplane(root){
  const pieces=[],pose=Array.from({length:32},()=>new T.Matrix4());
  let vertices=0,indices=0;
  root.traverse(mesh=>{
    if(!mesh.isMesh||!exterior.has(mesh.material?.name)||pieces.length>=pose.length)return;
    const g=mesh.geometry;
    if(!g.index||!g.attributes.position)return;
    vertices+=g.attributes.position.count;indices+=g.index.count;pieces.push(mesh);
  });
  if(!pieces.length)return null;
  const pos=new Float32Array(vertices*3),section=new Uint8Array(vertices);
  const index=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
  let end=0,offset=0;
  for(const [part,mesh] of pieces.entries()){
    const {attributes:{position},index:idx}=mesh.geometry;
    pos.set(position.array,offset*3);
    section.fill(part,offset,offset+position.count);
    for(let i=0;i<idx.count;i++)index[end++]=idx.array[i]+offset;
    offset+=position.count;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(pos,3));
  g.setAttribute('section',new T.BufferAttribute(section,1));
  g.setIndex(new T.BufferAttribute(index,1));
  const proxy=new T.Mesh(g,new T.ShaderMaterial({
    colorWrite:false,side:T.DoubleSide,uniforms:{pose:{value:pose}},
    vertexShader:`attribute float section;
      uniform mat4 pose[32];
      void main(){gl_Position=pose[int(section)]*vec4(position,1.);}`,
    fragmentShader:'void main(){gl_FragColor=vec4(0.);}'
  }));
  proxy.frustumCulled=false;
  // Traverse only the hinges used by the exterior. The root itself may
  // be hidden in cockpit view, but a detached or hidden hinge casts nothing.
  function hinge(node){
    if(node===root)return true;
    if(!node?.visible||!hinge(node.parent))return false;
    node.updateWorldMatrix(false,false);
    return true;
  }
  function position(clip){
    root.updateWorldMatrix(true,false);
    let parent=root,attached=true;
    for(let i=0;i<pieces.length;i++){
      const mesh=pieces[i];
      if(parent!==mesh.parent){parent=mesh.parent;attached=hinge(parent)}
      if(!attached||!mesh.visible){pose[i].makeScale(0,0,0);continue}
      mesh.updateWorldMatrix(false,false);
      pose[i].multiplyMatrices(clip,mesh.matrixWorld);
    }
  }
  return {root,proxy,position,dispose(){g.dispose();proxy.material.dispose()}};
}

// Cache the permanent shell batches. Their shared indices/positions also
// receive collapse and replay edits. No traversals of the flight scene,
// no transparent decals, windows, local fittings or distant terrain rings.
function structure(root,mesh){
  if(!mesh.isMesh||!mesh.geometry.index)return false;
  if(root==='Coastal settlements')return / · (skyline|houses|viaducts)$/.test(mesh.name)||mesh.name==='Summit ferry · terminal';
  if(root==='North Coast Airfield')return /^(Building shells|Fuel tanks|Weather dome)$/.test(mesh.name);
  if(root==='Carrier 72')return mesh.name==='Hull and island';
  return root.startsWith('Glacier Pass ')&&mesh.material.isMeshLambertMaterial;
}

function buildings(){
  const scene=new T.Scene(),items=[],active=[];
  // prepare() supplies world transforms and select() does both culling tests.
  // Don't have the renderer repeat these for every cascade.
  scene.matrixWorldAutoUpdate=false;
  let roots=[];
  const material=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false,
    polygonOffset:true,polygonOffsetFactor:1.65,polygonOffsetUnits:2});
  let changes=0;
  function collect(source){
    // Missiles, debris and smoke can join the scene every frame. Only
    // rebuilding when a structural group changes also keeps the atlas
    // stable when an explosion adds transparent sprites.
    const next=source.children.filter(g=>g.isGroup&&(
      g.name==='Coastal settlements'||g.name==='North Coast Airfield'||
      g.name==='Carrier 72'||g.name.startsWith('Glacier Pass ')));
    if(next.length===roots.length&&next.every((root,i)=>roots[i]===root))return;
    roots=next;
    scene.clear();items.length=active.length=0;
    for(const group of roots){
      for(const mesh of group.children){
        if(!structure(group.name,mesh))continue;
        const g=mesh.geometry;
        let proxy;
        if(mesh.isInstancedMesh){
          proxy=new T.InstancedMesh(g,material,0);
          proxy.instanceMatrix=mesh.instanceMatrix;
          proxy.count=mesh.count;
          proxy.boundingSphere=mesh.boundingSphere;
        }else proxy=new T.Mesh(g,material);
        proxy.matrixAutoUpdate=proxy.matrixWorldAutoUpdate=proxy.frustumCulled=false;
        scene.add(proxy);
        items.push({mesh,group,proxy,vertices:g.attributes.position.data||g.attributes.position,
          version:-1,count:-1,local:null,world:null});
      }
    }
    changes++;
  }
  function revision(){
    for(const item of items){
      const {mesh,vertices}=item;
      const version=mesh.geometry.index.version+vertices.version+(mesh.instanceMatrix?.version||0);
      const count=mesh.geometry.drawRange.count;
      if(item.version!==version||item.count!==count){item.version=version;item.count=count;changes++}
    }
    return changes;
  }
  // Prepare only on a cache miss. Cuts, damage and replay seeks may
  // refresh three cascades, all with the same source transforms.
  function prepare(){
    active.length=0;
    let previous;
    for(const item of items){
      const {mesh,group,proxy}=item;
      proxy.visible=false;
      if(!group.visible||!mesh.visible)continue;
      if(group!==previous){group.updateWorldMatrix(true,false);previous=group}
      mesh.updateWorldMatrix(false,false);
      const bounds=!mesh.isInstancedMesh&&mesh.geometry.boundingBox;
      if(bounds){
        if(!item.local){
          item.local=new T.Box3();
          item.world=new T.Box3();
        }
        if(!item.local.equals(bounds)||!proxy.matrixWorld.equals(mesh.matrixWorld)){
          item.local.copy(bounds);
          item.world.copy(bounds).applyMatrix4(mesh.matrixWorld);
        }
      }else item.local=item.world=null;
      proxy.matrixWorld.copy(mesh.matrixWorld);
      active.push(item);
    }
  }
  const frustum=new T.Frustum();
  function select(clip){
    frustum.setFromProjectionMatrix(clip);
    let count=0;
    for(const {proxy,world} of active){
      proxy.visible=(!world||frustum.intersectsBox(world))&&frustum.intersectsObject(proxy);
      if(proxy.visible)count++;
    }
    return count;
  }
  return {scene,collect,prepare,select,revision,dispose(){material.dispose()}};
}

export function worldShadows(renderer){
  const uniforms=shadowUniforms(),tiles=uniforms.sunTiles.value,gain=uniforms.sunTileGain.value;
  const camera=new T.OrthographicCamera(),casters=buildings();
  const light=new T.Vector3(),side=new T.Vector3(),vertical=new T.Vector3(),center=new T.Vector3();
  const forward=new T.Vector3(),cache=Array.from({length:3},()=>({
    origin:new T.Vector3(),sun:new T.Vector3(),revision:-1,filled:false
  }));
  let atlas,profile,source,groups,plane,last=-1;
  function release(){
    atlas?.dispose();atlas=null;
    uniforms.sunDepthAtlas.value=null;
    for(const tile of cache)tile.revision=-1;
  }
  function allocate(size){
    const n=2*size;
    atlas=new T.WebGLRenderTarget(n,n,{
      format:T.RedFormat,minFilter:T.NearestFilter,magFilter:T.NearestFilter,
      depthTexture:new T.DepthTexture(n,n,T.UnsignedIntType)
    });
    atlas.scissorTest=true;
    uniforms.sunDepthAtlas.value=atlas.depthTexture;
  }
  function project(i,radius,depth){
    // Snap in light space, not camera space. Turning the head never
    // rotates the shadow texel grid or resizes a cascade.
    const step=(i===3?4:2)*radius/profile.size;
    const x=center.dot(side),y=center.dot(vertical);
    center.addScaledVector(side,round(x/step)*step-x);
    center.addScaledVector(vertical,round(y/step)*step-y);
    camera.position.copy(center).addScaledVector(light,i===3?18:depth*.5);
    camera.up.copy(vertical);
    camera.lookAt(center);
    camera.left=camera.bottom=-radius;
    camera.right=camera.top=radius;
    camera.near=.1;camera.far=depth;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    tiles[i].multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  }
  function paint(i,object){
    const s=profile.size;
    if(!atlas)allocate(s);
    const span=i===3?s/2:s;
    atlas.viewport.set((i%2)*s,(i>>1)*s,span,span);
    atlas.scissor.copy(atlas.viewport);
    renderer.setRenderTarget(atlas);
    renderer.clearDepth();
    renderer.render(object,camera);
  }
  function render(scene,cam,f,w,jet,tier,time){
    gain.set(0,0,0,0);
    const preset=presets[tier];
    if(profile!==preset){release();profile=preset}
    if(!profile)return false;
    const strength=(1-(w.storm||0))*(1-(w.night||0))*(1-(w.mist||0));
    if(strength<.02||w.sun.y<=.018)return true;
    const {size,radii}=profile;
    const nearby=cam.position.y<800+1.6*radii.at(-1);
    const flyby=jet&&!f.crashed&&f.agl<238&&cam.position.distanceToSquared(f.pos)<1500**2;
    if(!nearby&&!flyby)return true;
    light.copy(w.sun).normalize();
    side.crossVectors(light.y>.998?north:up,light).normalize();
    vertical.crossVectors(light,side);
    gain.y=size;
    const previous=renderer.getRenderTarget();
    try{
      if(nearby){
        if(source!==scene||groups!==scene.children.length){
          source=scene;groups=scene.children.length;casters.collect(scene);
        }
        const revision=casters.revision();
        cam.getWorldDirection(forward);
        let prepared=false,painted=false;
        for(let i=0;i<radii.length;i++){
          const tile=cache[i],radius=radii[i];
          uniforms.sunTileRadii.value.setComponent(i,radius);
          center.copy(cam.position).addScaledVector(forward,.38*radius);
          const drift=center.distanceToSquared(tile.origin)/(radius*radius);
          // Refresh one moving tile per frame. The unused 28% fringe
          // covers a deferred update. Cuts, damage and sun changes must
          // instead replace every stale tile before the next composite.
          if(tile.revision!==revision||time<last||light.distanceToSquared(tile.sun)>.000001||
            drift>(painted?.28:.205)**2){
            tile.origin.copy(center);tile.sun.copy(light);tile.revision=revision;
            project(i,radius,2*radius+2300);
            if(!prepared){casters.prepare();prepared=true}
            tile.filled=casters.select(tiles[i])>0;
            if(tile.filled){paint(i,casters.scene);painted=true}
          }
          if(tile.filled){gain.x=i+1;gain.z=.32*strength}
          // Empty tiles should fall through to a coarser available map.
          else uniforms.sunTileRadii.value.setComponent(i,-1);
        }
      }
      if(flyby){
        if(plane?.root!==jet){plane?.dispose();plane=airplane(jet)}
        if(plane){
          center.copy(f.pos);
          project(3,11,960);
          plane.position(tiles[3]);
          paint(3,plane.proxy);
          gain.w=.55*strength*(1-T.MathUtils.smoothstep(f.agl,15,238));
        }
      }
    }finally{
      if(renderer.getRenderTarget()!==previous)renderer.setRenderTarget(previous);
    }
    last=time;
    return true;
  }
  return {render,uniforms,dispose(){release();plane?.dispose();casters.dispose()}};
}
