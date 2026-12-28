// The trucks in Paper Cargo follow the service road on the east bank.
import * as T from './three.module.js';
import {craterShader} from './craters.js';
const axis=-25000,start=-27800,end=-28786;
export function onLevee(x,z,pad){
  return Math.abs(x-axis)<8+pad&&z>=end-pad&&z<=start+pad;
}

export function levee(scene,ground,uniforms,common){
  const xyz=[],uv=[],index=[];
  // Follow the centre grade to keep the wheel pairs level; the riprap
  // slopes back to the unmodified bank on either side.
  for(let i=0;i<=200;i++){
    const z=start+(end-start)*i/200;
    const top=ground(axis,z)+.205;
    for(const dx of [-7.8,-4.9,0,4.9,7.8]){
      const edge=ground(axis+dx,z);
      const y=Math.abs(dx)>5?edge-.12:Math.max(edge+.09,top-.011*Math.abs(dx));
      xyz.push(axis+dx,y,z);
      uv.push(dx,z-start);
    }
    if(i)for(let j=0;j<4;j++){
      const a=i*5+j;
      index.push(a-5,a-4,a,a,a-4,a+1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  const mesh=new T.Mesh(g,new T.ShaderMaterial({
    uniforms,polygonOffset:true,polygonOffsetUnits:-2,
    vertexShader:`
      varying vec3 point;
      varying vec2 lane;
      void main(){
        point=position;
        lane=uv;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(position-cameraPosition),1.);
      }`,
    fragmentShader:common+craterShader+`
      varying vec3 point;
      varying vec2 lane;
      void main(){
        vec2 grit=texture2D(earth,lane/7.).rg;
        vec2 runoff=texture2D(earth,lane/vec2(26.,69.)).rg;
        float burn=craterSample(point.xz).y;
        if(burn>.18+.12*(grit.r-.5))discard;
        float lateral=abs(lane.x+.57*(runoff.r-.5));
        float tracks=1.-smoothstep(.14,.54,abs(lateral-1.03));
        float bank=smoothstep(4.,5.55,lateral+.62*(grit.g-.5));
        vec3 gravel=mix(vec3(.246,.205,.153),vec3(.091,.073,.055),bank);
        gravel*=.44+.62*grit.x+.37*runoff.g-.19*tracks;
        vec3 l=gravel*(ambient+sunlight*.78*max(.04,sun.y))*(1.-.43*storm);
        l+=sunlight*.047*tracks*storm*pow(max(0.,normalize(sun+normalize(cameraPosition-point)).y),22.);
        gl_FragColor=vec4(atmosphere(l,point),1.);
        #include <colorspace_fragment>
      }`
  }));
  mesh.name='Sable River service road';
  scene.add(mesh);
}
