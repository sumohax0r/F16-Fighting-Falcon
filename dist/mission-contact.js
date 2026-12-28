import * as T from './three.module.js';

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
    vec2 p=patchData.xy;
    float shade;
    if(patchData.z>0.5){
      float edge=length(max(abs(p)-2.1,0.));
      shade=.62*(1.-smoothstep(.05,1.22,edge));
    }else{
      vec2 edge=max(abs(p)-vec2(.57,3.12),0.);
      float body=1.-smoothstep(.05,1.88,length(edge));
      float axle=min(abs(p.y+2.8),min(abs(p.y-1.79),abs(p.y-3.16)));
      float tire=1.-smoothstep(.12,.75,length(vec2(abs(p.x)-1.09,axle*.84)));
      shade=.56*body+.41*tire;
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
  return (actors,camera)=>{
    let count=0;
    if(actors)for(const actor of actors){
      const {kind,pos,hidden}=actor,beacon=kind==='beacon';
      if(hidden||!pos||(!beacon&&kind!=='truck'&&kind!=='launcher'))continue;
      const distance=camera.position.distanceTo(pos);
      if(distance>=520)continue;
      const floor=ground(pos.x,pos.z),gap=Math.abs(pos.y-floor);
      if(floor<=0||gap>=1)continue;
      const fade=(1-T.MathUtils.smoothstep(distance,220,520))*(1-T.MathUtils.smoothstep(gap,.25,1));
      const h=actor.hdg||0,c=Math.cos(h),s=Math.sin(h);
      let i=count*vertices;
      for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        const u=(2*col/(cols-1)-1)*(beacon?3.4:2.5),v=(2*row/(rows-1)-1)*(beacon?3.4:5);
        const x=pos.x+c*u-s*v,z=pos.z+s*u+c*v;
        position.setXYZ(i,x,ground(x,z)+Math.min(.25,gap+.025),z);
        footprint.setXYZW(i++,u,v,beacon?1:0,fade);
      }
      if(++count===capacity)break;
    }
    mesh.visible=count>0;
    geometry.setDrawRange(0,count*(rows-1)*(cols-1)*6);
    if(count)position.needsUpdate=footprint.needsUpdate=true;
  };
}
