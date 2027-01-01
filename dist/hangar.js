import * as T from './three.module.js';
import {gearY} from './flight.js';
import {shell} from './hangar-shell.js';

// Periodic, multi-scale surface wear. The broad mottling, fine aggregate
// and two grain channels all come from the same uncompressed 1 MiB tile.
function patina(){
  let seed=841762;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const n=512,pixels=new Uint8ClampedArray(n*n*4);
  const row=new Float32Array(n+1),ease=new Float32Array(n);
  for(let i=0;i<pixels.length;i+=4){
    pixels[i]=pixels[i+1]=128;pixels[i+2]=rand()*255;pixels[i+3]=rand()*255;
  }
  for(let m=4;m<=256;m*=2){
    const cells=Float32Array.from({length:m*m},()=>rand()-.5);
    const broad=139*m**(-.27),coarse=m<32?17:68;
    const span=n/m,shift=Math.log2(span);
    for(let i=0;i<n;i++){
      const u=(i%span)/span;
      ease[i]=u*u*(3-2*u);
    }
    for(let y=0;y<n;y++){
      const j=y>>shift,k=(j+1)%m,t=ease[y];
      for(let x=0;x<m;x++)row[x]=cells[j*m+x]*(1-t)+cells[k*m+x]*t;
      row[m]=row[0];
      for(let x=0;x<n;x++){
        const i=x>>shift,r=row[i]+(row[i+1]-row[i])*ease[x];
        const p=4*(x+n*y);
        pixels[p]+=r*broad;
        pixels[p+1]+=r*coarse;
      }
    }
  }
  const tex=new T.DataTexture(new Uint8Array(pixels.buffer),n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;return tex;
}

function legends(){
  const image=document.createElement('canvas');image.width=image.height=768;
  const c=image.getContext('2d');
  c.fillStyle='white';
  // Painted, bevel-cut stencil, with unpainted bridges left by the mask.
  c.beginPath();
  c.moveTo(23,95);c.lineTo(106,12);c.lineTo(280,12);c.lineTo(361,93);
  c.lineTo(361,448);c.lineTo(280,529);c.lineTo(106,529);c.lineTo(23,446);c.closePath();
  c.moveTo(143,147);c.lineTo(162,128);c.lineTo(221,128);c.lineTo(241,148);
  c.lineTo(241,395);c.lineTo(222,414);c.lineTo(163,414);c.lineTo(143,394);c.closePath();
  c.fill('evenodd');
  c.beginPath();c.moveTo(385,311);c.lineTo(545,12);c.lineTo(704,12);
  c.lineTo(704,317);c.lineTo(755,317);c.lineTo(755,419);c.lineTo(704,419);
  c.lineTo(704,529);c.lineTo(589,529);c.lineTo(589,419);c.lineTo(385,419);c.closePath();
  c.moveTo(492,317);c.lineTo(589,317);c.lineTo(589,128);c.closePath();c.fill('evenodd');
  for(const x of [184,578])c.clearRect(x,0,13,534);
  c.textBaseline='middle';c.textAlign='center';c.font='bold 88px sans-serif';
  c.fillText('EXIT',384,601);c.font='bold 62px sans-serif';c.fillText('DANGER',384,718);
  const tex=new T.CanvasTexture(image);tex.anisotropy=8;return tex;
}

const vertex=`
attribute vec3 trait,baseColor;
varying vec3 p,n,kind,tint;
void main(){
  p=position;n=normal;kind=trait;tint=baseColor;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`;
const shared=`
uniform sampler2D grain;
const vec3 sun=vec3(.854,.405,-.327);
const vec3 beam=vec3(1.,.475,-.383);
float stripe(float x,float width,float blur){
  return 1.-smoothstep(width,width+blur,abs(x));
}
float repeatBand(float x,float spacing){
  return abs(mod(x+spacing*.5,spacing)-spacing*.5);
}
// Trace back to the bank of high windows on the east wall. Mullions and
// vertical steelwork share the same spacing as the modeled frames.
float glazing(vec2 yz,float blur){
  float reach=stripe(yz.x-8.45,1.55,blur)*stripe(yz.y,25.4,blur);
  float z=mod(yz.y,6.5)-3.25;
  float h=repeatBand(yz.x-8.45,.8),v=repeatBand(z,.72);
  float panes=1.-.88*stripe(min(h,v),.028,blur);
  return reach*stripe(z,2.8,blur)*panes;
}
float pool(vec3 position){
  return glazing((position+beam*(18.89-position.x)).yz,.115);
}
`;
const finish=`
  gl_FragColor=vec4(max(vec3(0.),color),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const dustLight=`
// Integrate only the interval in which the view ray crosses the sunlit
// slab. The dust tints the air between beams, never the aircraft silhouette.
vec3 scattering(vec3 eye,vec3 ray){
  vec2 light0=(eye+(18.89-eye.x)*beam).yz;
  vec2 span=(ray-ray.x*beam).yz;
  vec2 t=(vec2(6.78,10.14)-light0.x)/(abs(span.x)<.001?.001:span.x);
  float a=clamp(min(t.x,t.y),0.,1.),b=clamp(max(t.x,t.y),0.,1.);
  float sum=0.;
  if(b>a){
    for(int j=0;j<10;j++){
      float k=mix(a,b,(float(j)+.5)*.1);
      vec2 q=light0+span*k;
      float d=eye.x+ray.x*k;
      float bay=abs(mod(q.y,6.5)-3.25);
      float trans=stripe(q.y,25.,1.)*stripe(bay,2.37,.66)*stripe(q.x-8.45,1.26,.4);
      trans*=.65+.35*cos(8.*q.x+q.y*.54);
      sum+=trans*smoothstep(-9.,17.,d)*(.14+.86*smoothstep(0.,19.,-q.y));
    }
  }
  float optical=sum*length(ray)*(b-a)*.00255;
  return vec3(1.,.842,.68)*optical;
}
`;
const walls=shared+dustLight+`
uniform sampler2D ink;
varying vec3 p,n,kind,tint;
void main(){
  vec3 N=normalize(n),D=p-cameraPosition;
  vec3 V=-normalize(D);
  float sky=clamp(.5+.5*N.y,0.,1.);
  float axis=abs(N.x)>.67?p.z:p.x;
  vec2 uv=abs(N.y)>.71?p.xz:vec2(axis,p.y);
  vec4 wear=texture2D(grain,uv*.174);
  vec3 albedo=tint;
  float k=kind.x;
  float noise=.54*wear.g+.46*wear.r;
  if(k>5.5){
    vec2 st=vec2(kind.y,1.-kind.z);
    if(k<6.5)st.y*=.71;
    else {
      st.x=.5+(st.x-.5)*(k<7.5?.37:.43);
      st.y=(k<7.5?.715:.858)+st.y*.135;
    }
    float coverage=texture2D(ink,vec2(st.x,1.-st.y)).a;
    if(coverage<.45||noise+.19*wear.a<.355)discard;
    albedo*=.88+.3*wear.r;
  }
  float concrete=step(.5,k)*step(k,1.5),ribbed=step(1.5,k)*step(k,2.5);
  vec2 panel=vec2(repeatBand(axis,2.16),repeatBand(p.y,1.55));
  float joint=min(panel.x,panel.y);
  float joints=1.-concrete*(.62*stripe(joint,.009,.019)+.18*stripe(joint,.036,.06));
  float run=texture2D(grain,uv*vec2(.45,.058)).r;
  float rib=sin(axis*31.416);
  albedo*=joints*(.43+.73*noise+.35*run);
  albedo*=1.+ribbed*(.115*rib-.091*max(0.,cos(axis*31.416)));
  // Form-tie holes, their chipped rims and mineral streaks down the
  // concrete. Use the longitudinal grain sample already used by the steel.
  if(concrete>.5){
    float hole=length(panel-vec2(.26,.24));
    albedo*=1.+.22*stripe(hole,.038,.018)-.88*stripe(hole,.021,.014);
    float stain=(1.-smoothstep(.19,.47,run))*(1.-smoothstep(.02,.42,panel.x));
    albedo*=1.-vec3(.23,.34,.43)*stain;
    float damp=1.-smoothstep(.12,.93,p.y+.56*(noise-.5));
    albedo*=1.-vec3(.29,.33,.36)*damp;
  }
  float ao=.35+.65*smoothstep(.06,1.9,p.y);
  ao*=.54+.46*smoothstep(0.,.51,min(19.-abs(p.x),26.-abs(p.z))+.25);
  float spec=pow(max(0.,dot(reflect(-sun,N),V)),28.)*(1.-.84*concrete);
  float edge=pow(max(0.,1.-abs(dot(N,V))),4.);
  vec3 light=mix(vec3(.085,.09,.098),vec3(.46,.524,.602),sky);
  light+=vec3(.17,.174,.17)*max(0.,dot(N,sun));
  light+=vec3(.48,.39,.288)*pool(p)*max(0.,dot(N,sun));
  // Wall washers above the service bays.
  float isEnd=step(abs(p.x),abs(p.z)*.731);
  float lampX=mix(abs(mod(p.z,6.5)-3.25),abs(abs(p.x)-15.32),isEnd);
  float lampY=mix(3.24,3.56,isEnd)-p.y;
  float cone=lampX/(.46+max(0.,lampY)*.36);
  float shaft=exp(-cone*cone-lampY*lampY*.38)*smoothstep(-.38,.27,lampY);
  light+=vec3(2.05,1.36,.71)*shaft;
  vec3 color=albedo*light*ao+vec3(.36,.35,.33)*spec*.29;
  color+=vec3(.033,.039,.047)*edge*(1.-concrete);
  if(k>2.5&&k<3.5){
    float dirty=texture2D(grain,uv*vec2(.8,.26)).r;
    color=tint*(1.65+2.8*dirty+.72*wear.g)*(.74+.28*smoothstep(-8.,-2.,-p.z));
  }
  if(k>3.5&&k<4.5)color=tint*4.1;
  float dust=1.-exp(-.005*length(D));
  color=mix(color,vec3(.049,.058,.067),dust);
  color+=scattering(cameraPosition,D);
`+finish;

const floorVertex=`
varying vec3 p,clip;
void main(){
  p=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  clip=gl_Position.xyw;
}`;
const floorShader=shared+dustLight+`
varying vec3 p,clip;
uniform sampler2D mirrored;
uniform bool glossy,roughSlab,marks;
float tire(vec2 v,vec2 at){
  vec2 q=(v-at)*vec2(3.25,2.78);
  return exp(-dot(q,q));
}
void main(){
  vec2 xy=p.xz;
  vec4 mottled=texture2D(grain,xy*.122),fine=texture2D(grain,xy*.58);
  vec2 cell=abs(fract(xy/4.84+.5)-.5)*4.84;
  float grit=.44*mottled.r+.38*mottled.g+.18*fine.g;
  float joint=min(cell.x,cell.y);
  float crack=stripe(joint+.006*(fine.b-.5),.007,.014);
  float seam=1.-.76*crack-.138*stripe(joint,.032,.048);
  vec2 tile=floor(xy/4.84);
  float slab=fract(sin(dot(tile,vec2(24.75,42.249)))*92.872);
  float lineWidth=.011+fwidth(length(xy))*.57;
  float r=length(xy),delta=r-8.68;
  float ring=stripe(delta,.068,lineWidth);
  float outer=stripe(abs(xy.x)-15.77,.075,lineWidth);
  float centerline=stripe(xy.x,.054,lineWidth)*smoothstep(8.55,8.8,r);
  float chevron=stripe(repeatBand(xy.y+.71*abs(xy.x),.67),.132,lineWidth);
  float hazard=chevron*stripe(abs(xy.x)-16.21,.29,lineWidth);
  float paint=max(max(centerline,ring),max(hazard,outer));
  paint*=smoothstep(.29,.49,grit+.21*fine.a)*(.7+.3*fine.b);
  vec3 base=vec3(.077,.081,.087)*(.17+1.32*grit+.21*slab);
  base=mix(base,vec3(.55,.285,.036),paint)*seam;
  float turn=length(xy-vec2(-1.73,.39));
  float wear=(stripe(turn-5.49,.095,.082)+stripe(turn-5.89,.1,.084))*smoothstep(.31,.77,mottled.g);
  if(marks)base*=1.-.52*wear*(.65+.35*sin(turn*128.));
  // Recessed steel channel drains just inside the marked service aisles.
  // Fade individual slots to their average as the camera looks along them.
  float channel=abs(abs(xy.x)-15.24);
  float footprint=fwidth(xy.y);
  float grate=1.-smoothstep(.133,.157,channel);
  if(channel<.157){
    float slots=stripe(repeatBand(xy.y,.094),.016,.014);
    slots=mix(slots,.49,smoothstep(.026,.088,footprint));
    float gap=stripe(repeatBand(xy.y,1.88),.008,.012);
    float voids=max(gap,slots*stripe(channel,.087,.012));
    vec3 steel=vec3(.095,.111,.119)*(.44+grit+.29*fine.g);
    steel*=1.+.66*stripe(channel-.119,.006,.009)-.93*voids;
    base=mix(base,steel,grate);
  }
  vec3 V=normalize(cameraPosition-p);
  float beamLight=pool(p)*(.22+.78*smoothstep(-2.,17.,-xy.y));
  vec3 color=base*(vec3(.46,.48,.515)+vec3(2.49,1.86,1.20)*beamLight);
  float underLamp=length(vec2(repeatBand(xy.x,6.),repeatBand(xy.y+3.25,6.5)));
  color+=vec3(.019,.015,.012)*exp(-underLamp*underLamp*.31)*seam;
  // The mirror camera reflects the entire scene in this floor plane.
  // Fine aggregate breaks up the reflection. A broad vertical lobe gives
  // polished concrete its long strips of reflected overhead light.
  if(glossy){
    vec2 uv=.5+.5*clip.xy/clip.z;uv.y=1.-uv.y;
    float rough=roughSlab?clamp(.33+.95*(mottled.r-.3)+.48*(fine.g-.36),.17,1.):.54;
    vec2 warp=(mottled.rg-.5)*vec2(.011,.028)+(fine.gb-.5)*vec2(.008,.017);
    uv+=warp*rough;
    vec2 blur=vec2(.001,.012)*rough;
    float mip=1.05+rough*1.84;
    vec3 reflection=.36*textureLod(mirrored,uv,mip).rgb;
    reflection+=.205*(textureLod(mirrored,uv-blur,mip).rgb+textureLod(mirrored,uv+blur,mip).rgb);
    reflection+=.115*(textureLod(mirrored,uv-2.7*blur,mip+.6).rgb+textureLod(mirrored,uv+2.7*blur,mip+.6).rgb);
    float fresnel=.088+.28*pow(max(0.,1.-V.y),3.);
    color+=reflection*fresnel*(1.25-.73*rough)*seam*(1.-.84*grate);
  }
  // Local contact occlusion under the belly, swept wings and all three
  // tires. The directional shadow itself comes from the live gear meshes.
  float c=cos(2.12),s=sin(2.12);
  vec2 v=mat2(c,s,-s,c)*xy;
  vec2 d=v*vec2(.49,.173),wing=(v-vec2(0.,1.13))*vec2(.21,.484);
  color*=1.-.71*exp(-dot(d,d))-.18*exp(-dot(wing,wing));
  color*=1.-.96*(tire(v,vec2(0.,-3.006))+tire(vec2(abs(v.x),v.y),vec2(1.177,.506)));
  color*=.43+.57*smoothstep(.0,2.2,min(19.-abs(xy.x),26.-abs(xy.y)));
  color+=scattering(cameraPosition,p-cameraPosition);
`+finish;

// Soft halation around the industrial light strips, depth tested against
// the steelwork. A single static batch serves both the eye and the mirror.
function lamps(sources){
  const pos=[],offset=[],index=[];
  for(const {point:p,width:w} of sources){
    const i=pos.length/3;
    for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
      pos.push(p.x,p.y,p.z);offset.push(x,y,w);
    }
    index.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('offset',new T.Float32BufferAttribute(offset,3));g.setIndex(index);
  const halo=new T.Mesh(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`attribute vec3 offset; varying vec2 uvGlow;
      void main(){
        uvGlow=offset.xy;
        vec4 q=modelViewMatrix*vec4(position,1.);
        q.xy+=offset.xy*vec2(2.3,1.34)*offset.z;
        q.z+=.32;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:`varying vec2 uvGlow;
      void main(){
        float r=dot(uvGlow,uvGlow);
        gl_FragColor=vec4(1.,.78,.48,.16*exp(-r*8.)+.285*exp(-r*66.));
      }`
  }));
  halo.name='Light bloom';return halo;
}

// Built only after the loadout dialog opens. The bay and aircraft are
// stationary. Dragging orbits both the eye and its reflected counterpart.
export async function makeBay(renderer,jet,mounts,environment,options=()=>({})){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(34,1,.075,92),below=cam.clone();
  const grain={value:patina()},ink={value:legends()};
  scene.background=new T.Color(0x22272a);
  const emitters=shell(scene,new T.ShaderMaterial({uniforms:{grain,ink},vertexShader:vertex,fragmentShader:walls}));
  // A wall's bounding sphere reaches halfway across the bay. Test the
  // static world-space boxes against each eye's actual view instead.
  const sections=scene.children.slice(),view=new T.Frustum(),vp=new T.Matrix4();
  function draw(eye){
    eye.updateMatrixWorld();
    view.setFromProjectionMatrix(vp.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse));
    for(const section of sections)section.visible=view.intersectsBox(section.geometry.boundingBox);
    renderer.clear();renderer.render(scene,eye);
  }
  const glow=lamps(emitters);scene.add(glow);
  const hdr=renderer.extensions?.has('EXT_color_buffer_float');
  const type=hdr?T.HalfFloatType:T.UnsignedByteType;
  // Capture a static local environment once. Glazing and polished edges
  // on the fighter pick up the actual windows, rafters and light fittings.
  scene.environment=environment;
  if(renderer.isWebGLRenderer){
    const cube=new T.WebGLCubeRenderTarget(128,{type});
    const probe=new T.CubeCamera(.18,64,cube);
    probe.position.set(0,2.37,0);
    probe.update(renderer,scene);
    scene.environment=cube.texture;
  }
  scene.environmentIntensity=.68;
  for(const section of sections)section.frustumCulled=false;
  const sun=new T.DirectionalLight(0xfff1df,3.95);
  sun.position.set(12,9,-4.6);sun.castShadow=true;
  sun.shadow.mapSize.setScalar(1536);sun.shadow.autoUpdate=false;
  Object.assign(sun.shadow.camera,{left:-11,right:11,top:11,bottom:-11,near:.1,far:38});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.00015;sun.shadow.normalBias=.015;sun.shadow.radius=2;
  const rim=new T.DirectionalLight(0xcde6ff,1.57);rim.position.set(-9,6,1);
  const fill=new T.HemisphereLight(0xdcf2ff,0x675343,1.01);
  scene.add(sun,rim,fill);
  const mirror=new T.WebGLRenderTarget(896,504,{
    type,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  });
  const floor=new T.Mesh(new T.PlaneGeometry(38.1,52.1),new T.ShaderMaterial({
    uniforms:{grain,mirrored:{value:mirror.texture},glossy:{value:true},roughSlab:{value:true},marks:{value:true}},vertexShader:floorVertex,fragmentShader:floorShader
  }));
  floor.name='Polished concrete';floor.rotation.x=-Math.PI/2;
  const shadow=new T.Mesh(new T.PlaneGeometry(30,30),new T.ShadowMaterial({
    color:0x06090e,opacity:.68,depthWrite:false,transparent:true
  }));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.002;shadow.receiveShadow=true;
  scene.add(floor,shadow);
  const parked={gear:1,grounded:true,time:1.14,throttle:0,losses:0};
  // Flight axes point down local -Z. Place the default camera twenty
  // degrees to the viewer's right of a head-on shot, including on reset.
  const parkedYaw=2.12,front=Math.PI-parkedYaw-20*Math.PI/180;
  const omitted=[],size=new T.Vector2(),location=new T.Vector3(),orientation=new T.Quaternion();
  let shadowKit;
  return (loadout,turn=0,lift=0)=>{
    const effects=options(),surface=floor.material.uniforms;
    surface.glossy.value=effects.reflections!==false;
    surface.roughSlab.value=effects.roughness!==false;
    surface.marks.value=effects.wear!==false;
    scene.environmentIntensity=surface.glossy.value?.68:0;
    glow.visible=effects.bloom!==false;
    sun.castShadow=effects.shadows!==false;
    renderer.getDrawingBufferSize(size);
    const aspect=size.x/size.y,phone=aspect<.92;
    cam.aspect=aspect;
    cam.fov=2*Math.atan((phone?1.085:1)*.346*Math.max(1,1.74/aspect))*180/Math.PI;
    const aim=phone?2.69:Math.max(1.79,Math.min(2.39,3.42/aspect));
    // The vertical orbit stops below the lamps. Keep enough distance at
    // full elevation for the pitot to clear the lower station buttons.
    const radius=16.65-.72*lift;
    cam.position.set(-radius*Math.sin(front+turn),3.23+6.82*lift,radius*Math.cos(front+turn));
    // Aim just forward of the pivot, keeping the long pitot clear of the
    // frame during broadside views without pushing the tail into the UI.
    cam.lookAt(-.69,aim,.42);cam.updateProjectionMatrix();
    below.copy(cam);below.position.y=-cam.position.y;below.lookAt(-.69,-aim,.42);
    const root=jet.group,parent=root.parent,target=renderer.getRenderTarget();
    location.copy(root.position);orientation.copy(root.quaternion);
    try{
      scene.add(root);root.position.set(0,gearY,0);root.rotation.set(0,parkedYaw,0);
      jet.surfaceEffects?.(effects,parked,{},0);
      jet.update(0,parked);mounts.fit(parked,{id:0,loadout});
      root.traverse(o=>{
        if(o.visible&&(o.isSprite||/^pilot /.test(o.name)||o.name==='afterburner')){
          omitted.push(o);o.visible=false;
        }
      });
      // The parked aircraft and light don't move with the orbit. Reuse
      // their shadow until a rack changes or shadows are switched back on.
      const kit=sun.castShadow?[loadout.tip,loadout.outer,loadout.inner].join('/'):null;
      sun.shadow.needsUpdate=sun.castShadow&&(kit!==shadowKit||!sun.shadow.map);
      if(surface.glossy.value){
        floor.visible=shadow.visible=false;
        renderer.setRenderTarget(mirror);draw(below);
      }
      floor.visible=true;shadow.visible=sun.castShadow;
      renderer.setRenderTarget(target);draw(cam);
      shadowKit=kit;
    }finally{
      renderer.setRenderTarget(target);
      root.position.copy(location);root.quaternion.copy(orientation);
      if(parent)parent.add(root);else root.removeFromParent();
      for(const obj of omitted)obj.visible=true;
      omitted.length=0;
    }
  };
}
