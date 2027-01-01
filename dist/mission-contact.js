import * as T from './three.module.js';
import {craterUniforms} from './craters.js';

// A single ground-following mesh. Local coordinates stay in metres so both
// vehicle models share the same six tire patches, even on a sloping road.
const capacity=16,cols=5,rows=9,vertices=cols*rows;
const vertexShader=`
  attribute vec4 footprint;
  varying vec4 patchData;
  void main(){
    patchData=footprint;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const fragmentShader=`
  varying vec4 patchData;
  void main(){
    vec2 p=abs(patchData.xy);
    float blur=min(.32,.5*length(fwidth(patchData.xy)));
    float shade;
    if(patchData.z>0.5){
      // The square concrete pad has chamfered corners and a dark lower lip.
      float lip=max(max(p.x,p.y)-2.37,(p.x+p.y-4.57)*.7071);
      float edge=length(max(p-2.1,0.));
      shade=.42*(1.-smoothstep(.05,1.22,edge))
        +.39*(1.-smoothstep(-blur,.18+blur,lip));
    }else{
      vec2 edge=max(p-vec2(.57,3.12),0.);
      float body=1.-smoothstep(.05,1.88,length(edge));
      float z=patchData.y;
      float axle=min(abs(z+2.8),min(abs(z-1.79),abs(z-3.16)));
      float housing=1.-smoothstep(.05,.71,length(vec2(max(p.x-.94,0.),axle)));
      // Soft penumbra from the sidewall and a short, denser patch of
      // rubber at road level. Filter the contact edge on distant flybys.
      vec2 tire=vec2(abs(p.x-1.09),axle);
      float wall=1.-smoothstep(.06,.67,length(tire*vec2(1.,.84)));
      float tread=1.-smoothstep(-blur,.09+blur,length(max(tire-vec2(.16,.11),0.)));
      shade=.47*body+.12*housing+.22*wall+.17*tread;
    }
    gl_FragColor=vec4(.006,.009,.014,shade*patchData.w);
    #include <colorspace_fragment>
  }`;

export function createMissionContact(scene,ground){
  const geometry=new T.BufferGeometry(),indices=[];
  const attribute=size=>new T.BufferAttribute(new Float32Array(capacity*vertices*size),size).setUsage(T.DynamicDrawUsage);
  const position=attribute(3),footprint=attribute(4);
  geometry.setAttribute('position',position);
  geometry.setAttribute('footprint',footprint);
  for(let n=0;n<capacity;n++)for(let row=0;row<rows-1;row++)for(let col=0;col<cols-1;col++){
    const i=n*vertices+row*cols+col;
    indices.push(i,i+cols,i+1,i+1,i+cols,i+cols+1);
  }
  geometry.setIndex(indices);
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({vertexShader,fragmentShader,
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  mesh.name='Mission ground contact';
  mesh.visible=mesh.frustumCulled=false;
  mesh.renderOrder=-1;
  scene.add(mesh);
  // Cache by draw slot, including a copy of the pose. Replay may reuse an
  // actor object, or replace one entirely without moving its footprint.
  const slots=Array.from({length:capacity},()=>({}));
  let used=0;
  function upload(attr,count){
    attr.clearUpdateRanges();
    attr.addUpdateRange(0,count*vertices*attr.itemSize);
    attr.needsUpdate=true;
  }
  return (actors,camera)=>{
    let count=0,moved=false,changed=false;
    // Seeking before the first impact empties the bounds without writing
    // the atlas. Treat that undamaged surface as its own revision.
    const bounds=craterUniforms.craterBounds.value;
    const revision=bounds.x>bounds.z?0:craterUniforms.craterAtlas.value.version;
    if(actors)for(const actor of actors){
      const {kind,pos,hidden}=actor,beacon=kind==='beacon';
      if(hidden||!pos||(!beacon&&kind!=='truck'&&kind!=='launcher'))continue;
      const d2=camera.position.distanceToSquared(pos);
      if(d2>=520*520)continue;
      const floor=ground(pos.x,pos.z),gap=Math.abs(pos.y-floor);
      if(floor<=0||gap>=1)continue;
      const fade=(1-T.MathUtils.smoothstep(Math.sqrt(d2),220,520))*(1-T.MathUtils.smoothstep(gap,.25,1));
      const h=actor.hdg||0,slot=slots[count],first=count*vertices;
      const resize=slot.beacon!==beacon;
      if(resize||slot.fade!==fade){
        let i=first;
        for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
          const u=(2*col/(cols-1)-1)*(beacon?3.4:2.5),v=(2*row/(rows-1)-1)*(beacon?3.4:5);
          footprint.setXYZW(i++,u,v,beacon?1:0,fade);
        }
        slot.beacon=beacon;slot.fade=fade;changed=true;
      }
      if(resize||slot.x!==pos.x||slot.z!==pos.z||slot.h!==h||slot.gap!==gap||slot.floor!==floor||slot.revision!==revision){
        const c=Math.cos(h),s=Math.sin(h),lift=Math.min(.25,gap+.025);
        for(let i=first;i<first+vertices;i++){
          const u=footprint.getX(i),v=footprint.getY(i);
          const x=pos.x+c*u-s*v,z=pos.z+s*u+c*v;
          position.setXYZ(i,x,(u||v?ground(x,z):floor)+lift,z);
        }
        slot.x=pos.x;slot.z=pos.z;slot.h=h;slot.gap=gap;slot.floor=floor;slot.revision=revision;
        moved=true;
      }
      if(++count===capacity)break;
    }
    // Slots can be compacted before the renderer consumes a pending upload.
    for(let i=count;i<used;i++)slots[i].beacon=undefined;
    used=count;
    mesh.visible=count>0;
    geometry.setDrawRange(0,count*(rows-1)*(cols-1)*6);
    if(moved)upload(position,count);
    if(changed)upload(footprint,count);
  };
}
