// The trucks in Paper Cargo follow the service road on the east bank.
import * as T from './three.module.js';
import {craterShader} from './craters.js';
import {routes,convoyLane} from './regional-roads.js';
const axis=-25000,start=-27800,end=-28786;
const fork=routes[0].line.filter(p=>p.z>=start-140&&p.z<=start+10&&Math.abs(p.x-axis)<20).reverse();
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>{const u=clamp(t);return u*u*(3-2*u)};
export function reserveLevee(){
  for(let i=1;i<fork.length;i++)(fork[i].turnoffs??=new Set()).add(-1);
}
export function onLevee(x,z,pad=0){
  if(z<end-pad||z>start+10+pad)return false;
  const half=z<end+68+pad?16:8;
  return x>=axis-half-pad&&x<=axis+(z>start-310-pad?29:half)+pad;
}

export function levee(scene,ground,uniforms,common){
  const xyz=[],uv=[],index=[];
  let previous;
  function row(section){
    const current=[];
    for(const [x,y,z,u] of section){
      const i=xyz.length/3;
      if(current.length&&x===xyz[3*i-3]&&z===xyz[3*i-1]){
        current.push(i-1);
      }else{
        xyz.push(x,y,z);uv.push(u,z-start);current.push(i);
      }
    }
    if(previous)for(let j=1;j<current.length;j++){
      const a=previous[j-1],b=previous[j],c=current[j-1],d=current[j];
      if(a!==b)index.push(a,b,c);
      if(c!==d)index.push(c,b,d);
    }
    previous=current;
  }
  // Open a single shared edge at the fork. The gravel lane widens first,
  // then the paved shoulder and the ditch return between the two roads.
  for(const p of fork){
    const run=fork[0].s-p.s,flare=smooth(run/52),split=smooth((run-50)/78);
    const deck=p.y+.2;
    function vertex(d,u,blend,bank=false){
      const x=p.x+p.dz*d,z=p.z-p.dx*d;
      // Match the scout's wheel contact as it leaves the paved lane.
      if(u===0||u===4.9)blend=Math.max(blend,smooth(run/17)*clamp((x-convoyLane-2)/7));
      if(!blend)return [x,deck,z,u];
      const y=ground(x,z)+(bank?-.18:.205);
      return [x,deck+(y-deck)*blend,z,u];
    }
    const left=9+9.2*split;
    row([vertex(9,-11,0),vertex(9+2.7*split,-10,0),vertex(9+6.3*split,-7.8,split,true),
      vertex(left,-4.9,split),vertex(left+2.7+2.2*flare,0,flare),
      vertex(left+2.7+7.1*flare,4.9,flare),vertex(left+6.3+6.4*flare,7.8,1,true)]);
  }
  previous=previous.slice(2);
  const origin=previous[2]*3,offset=xyz[origin]-axis,begin=xyz[origin+2];
  // Ease back to the bank once clear of the paved carriageway. A widened
  // gravel court at the roadblock lets a truck turn around at the cut.
  // Use two metre spacing for the final twenty metres of the turn.
  const straight=Math.ceil((begin-end-20)/5),count=straight+10;
  for(let i=1;i<=count;i++){
    const z=i>=straight?end+(count-i)*2:begin+(end+20-begin)*i/straight;
    const x=axis+offset*(1-smooth((begin-z)/165));
    const widen=smooth((end+66-z)/21),round=Math.sqrt(1-Math.max(0,1-(z-end)/19)**2);
    const width=(4.9+7.4*widen)*round;
    const centre=ground(x,z),top=centre+.205;
    const section=[];
    for(const offset of [-7.8,-4.9,0,4.9,7.8]){
      const u=i===count?0:offset;
      const bank=Math.abs(u)>5;
      const a=x+Math.sign(u)*(width+(bank?2.9*round:0)),edge=u?ground(a,z):centre;
      const y=bank?edge-.18:Math.max(edge+.12,top-.011*Math.abs(u));
      section.push([a,y,z,u]);
    }
    row(section);
  }
  // A road triangle can straddle a crest in the 25 m relief grid. Lift
  // only those gravel edges that cross one, leaving the merge untouched.
  // Each strip is at most seven vertices wide. Mark a shared edge by
  // its lower index and the offset to its neighbour. Once it clears
  // the relief, subsequent upward adjustments can only raise it.
  const surveyed=new Uint8Array(xyz.length/3);
  for(let j=0;j<index.length;j+=3)for(let k=0;k<3;k++){
    const a=index[j+k],b=index[j+(k+1)%3];
    if(Math.abs(uv[2*a])>5||Math.abs(uv[2*b])>5||uv[2*a+1]>-150)continue;
    const first=Math.min(a,b),bit=1<<Math.abs(a-b);
    if(surveyed[first]&bit)continue;
    surveyed[first]|=bit;
    const i=a*3,l=b*3;
    const rise=ground((xyz[i]+xyz[l])*.5,(xyz[i+2]+xyz[l+2])*.5)+.11-(xyz[i+1]+xyz[l+1])*.5;
    if(rise>0){xyz[i+1]+=rise;xyz[l+1]+=rise}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh=new T.Mesh(g,new T.ShaderMaterial({
    uniforms,polygonOffset:true,polygonOffsetUnits:-2,
    vertexShader:`
      varying vec3 point,camber;
      varying vec2 lane;
      void main(){
        point=position;
        camber=normal;
        lane=uv;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(position-cameraPosition),1.);
      }`,
    fragmentShader:common+craterShader+`
      varying vec3 point,camber;
      varying vec2 lane;
      void main(){
        vec4 grit=texture2D(earth,lane/7.);
        vec2 runoff=texture2D(earth,lane/vec2(26.,69.)).rg;
        vec2 pixel=fwidth(lane);
        float burn=craterSample(point.xz).y;
        if(burn>.18+.12*(grit.r-.5))discard;
        float lateral=abs(lane.x+.57*(runoff.r-.5));
        float rut=abs(lateral-1.03);
        float tracks=(1.-smoothstep(.14,.54,rut))*smoothstep(-970.,-930.,lane.y);
        float bank=smoothstep(4.,5.55,lateral+.62*(grit.g-.5));
        vec3 gravel=mix(vec3(.246,.205,.153),vec3(.091,.073,.055),bank);
        float nearDetail=1.-smoothstep(.05,.33,max(pixel.x,pixel.y));
        float drain=smoothstep(3.3,4.8,lateral)*smoothstep(.51,.82,runoff.y);
        gravel*=.44+.62*grit.x+.37*runoff.g-.19*tracks-.31*drain;
        vec3 n=camber;
        if(nearDetail>0.){
          float tread=smoothstep(.24,.48,abs(fract(lane.y*3.6+.69*rut)-.5));
          float stones=smoothstep(.62,.83,grit.y+.13*runoff.x);
          gravel*=1.+nearDetail*(.21*stones-.16*tread*tracks);
          // The atlas already stores filtered height gradients. Leave
          // the compacted tyre paths smoother than the loose aggregate.
          if(terrainNormals)n.xz+=(grit.ba-128./255.)*nearDetail*(.63-.42*tracks);
        }
        float grass=bank*smoothstep(.38,.73,runoff.r+.26*(grit.g-.5));
        gravel=mix(gravel,vec3(.048,.067,.023)*(.63+.68*grit.g),grass);
        if(lane.x< -7.8){
          gravel=mix(vec3(.141,.114,.069),vec3(.191,.198,.184),step(10.,-lane.x))*(.79+.42*grit.g);
        }
        n=normalize(n);
        vec3 l=gravel*(ambient+sunlight*.78*max(.04,dot(n,sun)))*(1.-.43*storm);
        if(storm>0.){
          float film=storm*max(tracks,.77*drain);
          vec3 halfRay=normalize(sun+normalize(cameraPosition-point));
          l+=sunlight*.047*film*pow(max(0.,dot(n,halfRay)),22.);
        }
        gl_FragColor=vec4(atmosphere(l,point),1.);
        #include <colorspace_fragment>
      }`
  }));
  mesh.name='Sable River service road';
  scene.add(mesh);
}
