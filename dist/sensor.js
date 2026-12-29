import * as T from './three.module.js';
import {clamp,DEG} from './flight.js';
import {survey} from './payload.js';
import {carrier} from './airfields.js';

// The zoomed pod sees the ground tens of kilometres from the jet. Its
// normal outer terrain rings can easily hide a small structure. Draw a
// single immutable survey grid instead, tightly sampled around the site
// and gradually coarser outside the search area. Coordinates are even
// multiples of the shader's 6.25 m cell, unchanged by its edge morph.
function surveyGrid(){
  const steps=[0];
  for(const [count,step] of [[32,2],[16,4],[10,8],[7,16],[6,40],[5,112],[5,400],[4,1024]]){
    for(let i=0;i<count;i++)steps.push(steps.at(-1)+step);
  }
  const axis=steps.slice(1).reverse().map(x=>-x).concat(steps);
  const n=axis.length,g=new T.BufferGeometry();
  const pos=new Float32Array(n*n*3),index=new Uint16Array(6*(n-1)*(n-1));
  let k=0,j=0;
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    pos[k++]=axis[x];pos[k++]=-2;pos[k++]=axis[z];
    if(x===n-1||z===n-1)continue;
    const a=z*n+x;
    index[j++]=a;index[j++]=a+n;index[j++]=a+1;
    index[j++]=a+1;index[j++]=a+n;index[j++]=a+n+1;
  }
  g.setAttribute('position',new T.BufferAttribute(pos,3));
  g.setIndex(new T.BufferAttribute(index,1));
  return g;
}

// The optics keep the exact landscape vertices, material and mip levels.
// Select ranges of the immutable sector indices. Reusing the main mesh's
// onBeforeRender would repack and upload its indices twice per exposure.
function scopeLandscape(scene,optics){
  const layer=1,terrain=scene.getObjectByName('Haldor Range'),water=scene.getObjectByName('Open water');
  const forest=scene.children.filter(o=>o.userData.sensorForest);
  const grids=new WeakMap(),dir=new T.Vector3(),matrix=new T.Matrix4(),frustum=new T.Frustum();
  const hidden=[],bounds=new T.Box3();
  let patch,towns,site;
  optics.layers.enable(layer);
  function hide(obj){hidden.push(obj);obj.visible=false}
  function select(grid,reach,cone){
    const {source,starts,ringEnds,minimumRadius}=grid.sectors;
    let g=grids.get(grid);
    if(!g){
      g=new T.BufferGeometry();
      g.setAttribute('position',grid.attributes.position);
      g.boundingSphere=grid.boundingSphere;
      // The compact tier already uses the immutable index directly.
      g.setIndex(grid.index.array===source?grid.index:new T.BufferAttribute(source,1));
      grids.set(grid,g);
    }
    if(!patch){
      patch=new T.Mesh(g,[terrain.material]);
      patch.name='Scope terrain';patch.renderOrder=terrain.renderOrder;
      patch.frustumCulled=false;patch.layers.set(layer);scene.add(patch);
    }
    // Circumscribe all four corners. Retain the grid's angular guard
    // for snapping and morphing, including across the north seam.
    const n=starts.length-1,units=n/(2*Math.PI);
    const axis=Math.atan2(dir.x,-dir.z),xz=Math.hypot(dir.x,dir.z);
    const half=xz<=Math.sin(cone)?Math.PI:Math.asin(Math.sin(cone)/xz)+.17;
    const begin=Math.floor((axis-half)*units),end=Math.min(begin+n,Math.ceil((axis+half)*units));
    let level=ringEnds.length-1;
    while(level>0&&minimumRadius[level]>reach)level--;
    const counts=ringEnds[level];
    g.clearGroups();g.addGroup(0,counts[0],0);
    for(let k=begin;k<end;k++){
      const sector=(k+n)%n;
      if(counts[sector+1])g.addGroup(starts[sector],counts[sector+1],0);
    }
    patch.geometry=g;patch.visible=true;
    hide(terrain);
  }
  function prepare(focus){
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(optics.projectionMatrix,optics.matrixWorldInverse));
    optics.getWorldDirection(dir);
    const cone=Math.atan(Math.SQRT2*Math.tan(.5*optics.fov/DEG));
    const elevation=Math.asin(clamp(dir.y,-1,1)),y=optics.position.y;
    let reach=optics.far/Math.cos(cone);
    const tilt=Math.abs(elevation)-cone;
    if(tilt>0)reach=Math.min(reach,(dir.y<0?y+240:3890-y)/Math.sin(tilt));
    if(focus&&terrain?.visible&&terrain.geometry.sectors){
      if(!site){
        site=new T.Mesh(surveyGrid(),terrain.material);
        site.name='Sensor relief';site.renderOrder=terrain.renderOrder;
        site.frustumCulled=false;site.layers.set(layer);scene.add(site);
      }
      // Put the origin safely inside a cell, away from floor() boundaries.
      site.position.set(roundCell(focus.x)-optics.position.x,0,roundCell(focus.z)-optics.position.z);
      site.visible=true;
      if(patch)patch.visible=false;
      hide(terrain);
    }
    else if(terrain?.visible&&terrain.geometry.sectors)select(terrain.geometry,reach,cone);
    else if(patch)patch.visible=false;
    // Only omit the sea when even the lowest ray passes above all waves.
    const down=Math.sin(clamp(elevation-cone,-Math.PI*.5,0));
    if(water?.visible&&y+reach*down>3)hide(water);
    for(const mesh of forest)if(mesh.userData.sensorForest(frustum,layer))hide(mesh);
    // District meshes have world-space vertices. Their long thin boxes
    // are much tighter than Three's default spheres. Allow roof LOD sink.
    towns??=scene.getObjectByName('Coastal settlements');
    if(towns?.visible)for(const mesh of towns.children){
      if(!mesh.visible||mesh.isInstancedMesh||!mesh.geometry?.boundingBox)continue;
      bounds.copy(mesh.geometry.boundingBox);bounds.min.y-=80;bounds.max.y+=8;
      if(!frustum.intersectsBox(bounds))hide(mesh);
    }
  }
  const roundCell=x=>Math.round(x/12.5)*12.5+1;
  return function render(renderer,focus,pod){
    // Model the dedicated monochrome filter on the ground camera only.
    // Long slant paths in a front otherwise lose all contrast before
    // the image reaches the display. Restore both kinds of scene haze.
    const air=scene.fog,land=terrain?.material?.uniforms?.fog;
    const density=air?.density,haze=land?.value;
    try{
      if(pod&&density>.000038)air.density=.000038;
      if(pod&&haze>.000038)land.value=.000038;
      prepare(focus);
      renderer.render(scene,optics);
    }
    finally{
      if(pod&&density>.000038)air.density=density;
      if(pod&&haze>.000038)land.value=haze;
      if(site)site.visible=false;
      for(const obj of hidden)obj.visible=true;
      hidden.length=0;
    }
  };
}

// The stabilized camera photographs the actual scene. Its optics and the
// cockpit CRT use a single texture, refreshed independently of flight rate.
export function targetingCamera(renderer,landscape){
  const optics=new T.PerspectiveCamera(5,1,4,15000);
  const capture=scopeLandscape(landscape,optics);
  const screen=new T.WebGLRenderTarget(320,320);
  const u={feed:{value:screen.texture},time:{value:0},lock:{value:0},reticle:{value:0},pod:{value:0}};
  const material=new T.ShaderMaterial({toneMapped:false,uniforms:u,
    vertexShader:`varying vec2 coords;
      void main(){coords=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 coords;
      uniform float time,lock,reticle,pod;
      uniform sampler2D feed;
      void main(){
        vec2 p=coords-.5;
        vec3 col=texture2D(feed,coords).rgb;
        float l=pow(max(0.,dot(col,vec3(.228,.687,.085))),.49);
        // The full-size sensor has its own overlay aligned to the exposure.
        // Keep bright water and the shaded sides of buildings distinguishable.
        if(pod>0.){
          vec2 px=floor(coords*pod);
          float grain=fract(52.982*fract(dot(px+floor(time*18.),vec2(.06711,.00583))));
          float luminance=clamp((l-.36)*1.36+.39,.016,.966);
          luminance*=1.-.54*dot(p,p)+.015*cos(px.y*3.14159);
          luminance+=.017*(grain-.5);
          vec3 monochrome=vec3(.01,.032,.049)+vec3(.90,.988,.97)*luminance;
          gl_FragColor=vec4(monochrome,1.);
          return;
        }
        l=clamp(l*1.37-.145,.045,.92);
        float noise=fract(52.982*fract(dot(floor(coords*218.)+floor(time*15.),vec2(.06711,.00583))));
        l*=.985+.049*sin(p.y*695.)+.054*(noise-.5)-.47*dot(p,p);
        vec2 st=abs(p);
        vec2 r=st-vec2(.18-reticle*.076);
        float crosshair=max(min(st.x,st.y),.313-max(st.x,st.y));
        float bracket=max(abs(max(r.x,r.y)), -min(r.x,r.y)-.055);
        float line=1.-smoothstep(.003,.011,min(bracket,crosshair));
        float box=max(st.x,st.y);
        float shade=smoothstep(.478,.49,box);
        vec3 lit=vec3(.82,1.04,.945)*l;
        lit=mix(lit,mix(vec3(1.),vec3(.29,1.,.54),lock),line);
        gl_FragColor=vec4(mix(lit,vec3(.33,.48,.45),shade),1.);
      }`
  });
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,3);
  const inset=new T.Mesh(new T.PlaneGeometry(2,2),material);inset.position.z=-1;
  inset.frustumCulled=false;
  let prev=null,last=-20,lastPod=false;
  const previousColor=new T.Color();
  function insetSize(W,H){
    const small=W<790||H<550;
    const size=Math.round(small?Math.min(W*.137,H*.226):Math.min(W*.147,H*.195));
    return size<76||small&&H<450?0:size;
  }
  function take(f,m,w,view,quality,visible=true){
    m.inset=null;
    const s=m.strike,pod=!!(s?.optics&&!s.pilotView);
    if(s?.optics&&!pod){m.scope=null;return}
    if(!visible||!m.sensor||f.crashed||view===3||m.sensor.distanceTo(f.pos)<25){m.scope=null;return}
    m.scope=material;
    u.time.value=f.time;u.reticle.value=clamp(m.aim);u.lock.value=m.ready||m.bomb||m.active?1:0;
    const interval=1/(pod?[15,24,30][quality]:[9,14,20][quality]);
    if(prev===m&&pod===lastPod&&f.time-last>=0&&f.time-last+1e-6<interval)return;
    prev=m;last=f.time;lastPod=pod;
    const resolution=pod?[384,576,768][quality]:320;
    if(screen.width!==resolution)screen.setSize(resolution,resolution);
    u.pod.value=pod?resolution:0;
    const d=f.pos.distanceTo(m.sensor);
    const span=pod?s.span??560:m.id===7||m.sandbox&&!m.air&&m.ships?264:m.id===6?192:m.sandbox&&!m.air?(m.surfaceLabel==='CARRIER'?carrier.halfLength*2.4:m.surfaceLabel==='HANGAR'?178:76):54;
    const burst=m.blastAge<2.8?1+Math.min(2.5,m.blastAge*.88):1;
    optics.position.copy(f.pos).addScaledVector(f.up,-1.1);
    if(pod)optics.up.copy(s.screenUp??s.runIn);
    else optics.up.set(0,1,0);
    optics.lookAt(m.sensor);
    const zoom=!pod&&survey(f)?1.35:1;
    optics.fov=clamp(2*DEG*Math.atan(.5*span*burst/(d*zoom)),.44,89);
    // Reserve more of the depth range for the distant ground pass. This
    // keeps ship markings from flickering against the deck at long range.
    optics.near=Math.max(.4,d*(pod?.18:.013));optics.far=d+13000;
    optics.updateProjectionMatrix();optics.updateMatrixWorld();
    // Hold the overlay in the same frame as the current video. The main
    // renderer may run several times before the next sensor exposure.
    if(pod){
      const shot=s.frame??={point:new T.Vector3(),impact:new T.Vector3()};
      shot.point.copy(s.target).project(optics);
      shot.prediction=!!s.impact;
      if(s.impact)shot.impact.copy(s.impact).project(optics);
      shot.span=span*burst;
      shot.range=d;
    }
    renderer.getClearColor(previousColor);
    renderer.setRenderTarget(screen);renderer.setClearColor(w.haze);renderer.clear();
    try{capture(renderer,pod&&s.plan?.kind!=='ship'?s.target:null,pod)}
    finally{renderer.setClearColor(previousColor);renderer.setRenderTarget(null)}
  }
  function show(m,W,H,touch=false,bounds){
    if(!m.scope)return;
    if(m.strike?.optics&&!m.strike.pilotView){
      // Leave the task card and view selector reachable in both orientations.
      // A squarer tablet has room below the card, a phone fits between thumbs.
      const tall=H>=W,tablet=!tall&&W<1.56*H&&H>=580;
      let size=Math.round(tall?Math.min(.92*W,.53*H):tablet?.66*H:
        Math.min(.41*W,.78*H,Math.max(120,.90*H-52)));
      const center=H*(tall?.445:tablet?.50:.467);
      let bottom=H*.95-52;
      if(touch){
        // The mobile stick and Release key stay visible in optics mode.
        // Use the cached flight bounds. Rotating with the other controls
        // hidden can leave only the layout defaults until the next run.
        const edge=Math.max(bounds?.left??12,bounds?.right??12);
        const between=W-2*(edge+(bounds?.columns??(W<=590?128:203))+6);
        const bar=bounds?.bar??46;
        const stick=clamp(Math.min(.35*W,.19*H),96,150);
        const deck=(bounds?.bottom??12)+(bounds?.key??52)+bar+stick+28;
        const above=H-deck-(bounds?.top??8)-bar-72;
        if(tall&&above>between){
          size=Math.min(size,Math.max(160,Math.floor(above)));
          bottom=Math.max(size+6,H-deck);
        }else size=Math.min(size,Math.max(160,Math.floor(between)));
      }
      const x=Math.round((W-size)*.5),y=Math.round(Math.min(center-size*.5,bottom-size));
      m.inset={x,y,size};
      inset.scale.set(size/W,size/H,1);
      inset.position.x=-1+(2*x+size)/W;
      inset.position.y=1-(2*y+size)/H;
      renderer.clearDepth();renderer.render(inset,camera);
      return;
    }
    const small=W<790||H<550;
    const size=insetSize(W,H);
    if(!size)return;
    const side=small?W*.177:W*.14,top=small?H*.27:H*.19;
    m.inset={x:side,y:top,size};
    inset.scale.set(size/W,size/H,1);
    inset.position.x=-1+(side*2+size)/W;
    inset.position.y=1-(2*top+size)/H;
    renderer.clearDepth();renderer.render(inset,camera);
  }
  return {take,show,insetSize};
}
