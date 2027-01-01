// Coastal listening station. Ground elevations are sampled from the same
// terrain used by the flight model, including each individual fence post.
import * as T from './three.module.js';
import {lampBlend} from './airborne.js';
import {fieldParts} from './field-parts.js';
import {registerSolids,boxHit} from './solids.js';
import {onStrike} from './worldDamage.js';
import {baseGround,ground} from './terrain.js';

const X=-10100,Z=-11650,TAU=Math.PI*2,PI=Math.PI;
const V=(...a)=>new T.Vector3(...a),up=V(0,1,0);
// A client can first assemble the station after a blast has cut the soil.
// Its original footings must still match those of a pilot already nearby.
const yAt=(x,z)=>baseGround(X+x,Z+z);
const scanAngle=time=>.17+time*1.091;
const dishTilt=[.12,.22,.97];
const dishAxis=(x,z)=>V(x,0,z).applyEuler(new T.Euler(...dishTilt)).toArray().map(n=>n.toFixed(7)).join(',');

const compound=[[-11,-93],[-47,-88],[-72,-48],[-78,17],[-54,31],[3,31],[51,16],[54,-44],[38,-91],[-1,-93]];
const steel=0x727c80,zinc=0xa9afab,cream=0xd5d4c8,white=0xe2e3de;
const navy=0x283a41,iron=0x414747,concrete=0x88867f,red=0xb53c29;
const amber=0xe0a12f,drab=0x646955,glass=0x304454,tire=0x282a29,grey=0x898d8a;
const vertex=`
attribute vec3 color;
attribute float finish;
varying vec3 albedo,world,axis,local;
varying float kind;
void main(){
  world=(modelMatrix*vec4(position,1.)).xyz;
  local=position;
  axis=normalize(mat3(modelMatrix)*normal);
  albedo=color;kind=finish;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const fragment=`
varying vec3 albedo,world,axis,local;
varying float kind;
uniform vec3 sun,sunlight,ambient,haze;
uniform float fog,storm,gold,clock;
float seam(float x,float width){
  float w=max(.0001,fwidth(x));
  return (1.-smoothstep(.003,width+w*.84,abs(fract(x+.5)-.5)))*min(1.,width*2.2/w);
}
float rivet(vec2 offset,float radius){
  float w=max(.001,length(fwidth(offset)));
  return (1.-smoothstep(radius-.5*w,radius+.5*w,length(offset)))*min(1.,radius/w);
}
void main(){
  vec3 N=normalize(axis)*(gl_FrontFacing?1.:-1.);
  vec3 view=normalize(cameraPosition-world);
  vec3 p=local;
  float d=distance(cameraPosition,world);
  vec2 uv=abs(N.y)>.7?p.xz:vec2(abs(N.x)>.7?p.z:p.x,p.y);
  vec3 color=albedo;
  float gloss=.052;
  float closeView=1.-smoothstep(95.,360.,d);
  if(kind>.5&&kind<1.5){
    // Fluted steel siding and panel joints.
    float rib=seam(uv.x*3.18,.116);
    color*=1.-rib*.22-seam(uv.x*.241,.021)*.18-seam(uv.y*.414,.028)*.12;
    if(closeView>0.){
      vec2 screws=fract(uv*vec2(1.59,.828)+vec2(.25,.46))-.5;
      color*=1.+closeView*(.146*seam(uv.x*3.18+.15,.086)-.46*rivet(screws*vec2(.629,1.208),.038));
    }
  }else if(kind>1.5&&kind<2.5){
    color*=1.-.28*max(seam(uv.x*.264,.018),seam(uv.y*.313,.021));
    float grit=fract(52.982*fract(dot(floor(uv*8.),vec2(.06711,.00584))));
    color*=1.+.145*(grit-.5)*(1.-smoothstep(45.,220.,d));
    color*=.65+.35*smoothstep(64.,80.,p.y);
  }else if(kind>2.5&&kind<3.5){
    gloss=.47;
    vec3 ray=reflect(-view,N);
    color=mix(color,haze*.56,smoothstep(.026,.33,ray.y));
    color*=1.-.79*seam(uv.x*.62,.033);
  }else if(kind>3.5&&kind<4.5){
    float a=seam(uv.y*3.4,.126);
    color*=.28+.84*a;
  }else if(kind>4.5&&kind<5.5){
    color*=.93+.08*sin(uv.x*1.6)*sin(uv.y*.62);
    gloss=.22;
  }else if(kind>6.5&&kind<7.5){
    // Stay in the reflector's own plane. Each radial facet is a pressed
    // sheet with a turned edge and staggered fasteners on the flange.
    gloss=.21;
    if(closeView>0.){
      vec3 q=p-vec3(-2.6,104.8,0.);
      vec2 xy=vec2(dot(q,vec3(${dishAxis(1,0)})),dot(q,vec3(${dishAxis(0,1)})));
      float r=length(xy);
      vec2 cell=vec2(atan(xy.y,xy.x)*8.912677,(r-1.17)*.587372);
      float width=max(.14,r*.1122);
      float edge=abs(fract(cell.x+.5)-.5)*width;
      float lap=seam(cell.y,.019);
      float sheet=fract(dot(floor(cell)+vec2(28.,0.),vec2(.382,.707)));
      float fastener=rivet(vec2(edge-.093,(fract(cell.y*4.)-.5)*.426),.041);
      float flange=1.-smoothstep(.065,.145+fwidth(edge),edge);
      color*=1.+closeView*(.131*(sheet-.5)-.127*flange-.19*lap-.47*fastener+.091*seam(cell.y+.032,.016));
      gloss+=closeView*(.18*sheet-.12*flange);
    }
  }else if(kind>7.5&&kind<8.5&&N.y>.7&&closeView>0.){
    // Welded landing deck with a bolted rim and worn touchdown zone.
    vec2 deck=(p.xz+vec2(9.,167.));
    float r=length(deck);
    vec2 plate=deck/2.88;
    float weld=max(seam(plate.x,.012),seam(plate.y,.012));
    float bolt=rivet((abs(fract(plate)-.5)-.46)*2.88,.057);
    float scuff=fract(52.982*fract(dot(floor(deck*5.),vec2(.06711,.00584))));
    float ring=1.-smoothstep(.06,.18,abs(r-15.86));
    color*=1.+closeView*(.12*(scuff-.5)-.32*weld-.58*bolt-.34*ring);
    color+=vec3(.036,.038,.032)*closeView*(1.-smoothstep(5.,13.,r))*(.62+.38*scuff);
  }else if(kind>8.5&&kind<9.5&&N.y>.7){
    // Fine cell dividers and silver collection strips under the cover.
    gloss=.39;
    if(closeView>0.){
      vec2 cell=uv*vec2(4.92,5.128);
      float grid=max(seam(cell.x,.049),seam(cell.y,.045));
      float bus=seam(cell.x*2.+.5,.031);
      color=mix(color,haze*.49,closeView*(.44*grid+.29*bus));
    }
  }
  // Salt streaks collect under fixing plates and along concrete joints.
  if(kind<2.5&&d<660.){
    float wear=1.-smoothstep(150.,660.,d);
    float streak=fract(52.982*fract(floor(uv.x*5.1)*.06711));
    float wash=.54+.46*sin(uv.y*.87+streak*9.);
    color*=1.-wear*(.12*streak*wash+.06*seam(uv.x*1.7,.061));
    if(kind>1.5){
      float form=fract(52.982*fract(dot(floor(uv*vec2(.264,.313)),vec2(.06711,.00584))));
      color*=1.+wear*(.19*(form-.5)-.18*seam(uv.y*.313+.031,.042)*streak);
    }
  }
  float lambert=max(0.,dot(N,sun));
  float shine=pow(max(0.,dot(N,normalize(sun+view))),43.);
  vec3 lit=color*(ambient*(.48+.37*N.y)+sunlight*lambert*.94);
  lit+=sunlight*gloss*shine*lambert;
  if(kind>5.5&&kind<6.5)lit+=albedo*(.4+1.92*smoothstep(.52,.95,cos(clock*4.1)));
  vec3 mist=mix(vec3(.038,.096,.176),vec3(.083,.105,.162),gold);
  mist=mix(mist,vec3(.144,.193,.242),storm);
  float amount=1.-exp(-fog*max(0.,d-150.));
  gl_FragColor=vec4(mix(lit,mist,amount),1.);
  #include <colorspace_fragment>
}`;

// Separate static structures from the sweeping antenna assembly, then
// merge by pivot rather than dispatching hundreds of small meshes.
function batch(material,name,parts,targets,origin){
  const pos=[],normal=[],rgb=[],finish=[],layers=[[],[],[],[]];
  const cube=new T.BoxGeometry(1,1,1),cache=new Map(),col=new T.Color();
  const tmp=V(),n=V(),zero=V(),one=V(1,1,1);
  const m=new T.Matrix4(),nm=new T.Matrix3();
  // Only reorder indices. Both the damage replay and the contact volumes
  // depend on the stable order of the original load-bearing parts.
  const fittings=[],closeups=[],ranges=[];
  let owner=null;
  function target(kind,floor){
    owner=kind?{kind,floor,solid:fieldParts(origin),ranges:[],broken:false}:null;
    if(owner)targets.push(owner);
    return owner;
  }
  let frame=new T.Matrix4(),trim=false,close=false;
  function near(callback){
    if(material)fittings.push([frame,callback,owner]);
  }
  function inspect(callback){
    if(material)closeups.push([frame,callback,owner]);
  }
  const rotation=q=>q?.isQuaternion?q:new T.Quaternion().setFromEuler(new T.Euler(...(q||[0,0,0])));
  function pose(at,q,callback){
    const saved=frame;
    frame=m.compose(V(...at),rotation(q),one).premultiply(saved).clone();
    callback();frame=saved;
  }
  function add(g,at,q,scale,c,k=0){
    const first=pos.length/3;
    m.compose(at?V(...at):zero,rotation(q),scale).premultiply(frame);
    const indexParts=owner?.solid||parts;
    if(!trim&&g.type==='BufferGeometry'){
      // Keep each radial strip of the dish hollow beneath the reflector.
      for(let i=0;i+3<g.attributes.position.count;i+=3){
        const boundingBox=new T.Box3();
        for(let j=0;j<6;j++)boundingBox.expandByPoint(tmp.fromBufferAttribute(g.attributes.position,i+j));
        indexParts.add({boundingBox},m);
      }
    }else if(!trim)indexParts.add(g,m);
    if(!material)return;
    if(owner){
      // Keep the original draw batches. Only record vertex boundaries
      // until a hit, including the deferred close-range pass.
      let range=owner.ranges.at(-1);
      if(!range||range.end!==first||range.trim!==trim){
        range={first,end:first,trim,ends:[]};
        ranges.push(range);owner.ranges.push(range);
      }
      range.end+=g.attributes.position.count;
      range.ends.push(range.end);
    }
    nm.getNormalMatrix(m);col.setHex(c);
    const a=g.attributes;
    for(let i=0;i<a.position.count;i++){
      tmp.fromBufferAttribute(a.position,i).applyMatrix4(m);
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(nm);
      pos.push(tmp.x,tmp.y,tmp.z);normal.push(n.x,n.y,n.z);
      rgb.push(col.r,col.g,col.b);finish.push(k);
    }
    // Group small hardware by its second largest dimension. Thin sheets
    // keep their broad face, while the wire weave and studs drop out early.
    const diameter=g.type==='CylinderGeometry'?2:1;
    const w=scale.x*diameter,h=scale.y,d=g.type==='PlaneGeometry'?0:scale.z*diameter;
    const span=Math.max(w,h,d),width=Math.max(Math.min(w,h),Math.min(d,Math.max(w,h)));
    const fine=span<.46||(width<.127&&span<5.5);
    const minor=g.type!=='BufferGeometry'&&(span<1.3||(width<.28&&span<6)||width<.1);
    const index=layers[trim?(close||fine?3:2):(minor?1:0)];
    for(const i of g.index.array)index.push(first+i);
  }
  function box(x,y,z,w,h,d,c,k,q){add(cube,[x,y,z],q,V(w,h,d),c,k)}
  function post(x,y,z,r,h,c,k=0,segments=10,ratio=1,q=null){
    const key=segments+'-'+ratio;
    let g=cache.get(key);
    if(!g){g=new T.CylinderGeometry(ratio,1,1,segments);cache.set(key,g)}
    add(g,[x,y,z],q,V(r,h,r),c,k);
  }
  function rod(a,b,r,c,k=0,round=false){
    const from=V(...a),to=V(...b),dir=to.clone().sub(from);
    const center=to.lerp(from,.5),h=dir.length();
    const q=new T.Quaternion().setFromUnitVectors(up,dir.normalize());
    if(round)post(...center.toArray(),r,h,c,k,8,1,q);
    else box(...center.toArray(),r,h,r,c,k,q);
  }
  function build(){
    trim=true;
    for(const [local,callback,t] of fittings){frame=local;owner=t;callback()}
    close=true;
    for(const [local,callback,t] of closeups){frame=local;owner=t;callback()}
    fittings.length=0;
    closeups.length=0;
    const g=new T.BufferGeometry();
    for(const [key,data,size] of [['position',pos,3],['normal',normal,3],['color',rgb,3],['finish',finish,1]]){
      g.setAttribute(key,new T.Float32BufferAttribute(data,size));
    }
    for(const range of ranges)range.attrs=g.attributes;
    const IndexArray=pos.length/3>=65535?Uint32Array:Uint16Array;
    const data=new IndexArray(layers.reduce((sum,layer)=>sum+layer.length,0));
    let count=0;
    for(const [i,key] of ['silhouette','base','near','close'].entries()){
      data.set(layers[i],count);count+=layers[i].length;
      g.userData[key]=count;
    }
    g.setIndex(new T.BufferAttribute(data,1));g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.name=name;return mesh;
  }
  return {pose,box,rod,post,build,add,near,inspect,target};
}

function dish(b){
  const {box,rod,post,pose,add}=b;
  post(0,76,0,16,16,concrete,2,24);
  post(0,84.32,0,15.65,.64,iron,0,36);
  post(0,84.69,0,14.99,.16,0x8f9187,2,36);
  b.target('radar',84.77);
  post(0,89,0,9.6,8.7,cream,1,24,.68);
  post(0,92.96,0,10.83,.97,iron,0,36);
  post(0,94.05,0,7.82,1.78,steel,4,32);
  post(0,95.1,0,8.17,.77,cream,0,32);
  for(let i=0;i<26;i++){
    const a=i*TAU/26,t=(i+1)*TAU/26;
    const v=(r,y,q=a)=>[r*Math.cos(q),y,r*Math.sin(q)];
    rod(v(10.4,93.3),v(10.4,94.8),.119,steel);
    for(const y of [94.1,94.79])rod(v(10.4,y),v(10.4,y,t),.105,zinc);
    rod(v(15.3,84.64),v(15.3,84.64,t),.145,zinc);
    rod(v(9.86,84.7),v(6.84,92.46),.43,white);
  }
  b.near(()=>{
    // Skirt access walk, bearing race, drive housings and hold-downs.
    for(let i=0;i<52;i++){
      const a=i*TAU/52;
      pose([0,0,0],[0,-a,0],()=>{
        box(15,85.29,0,.095,1.4,.095,steel);
        for(const y of [85.39,85.99])box(14.97,y,0,.09,.09,1.86,zinc);
        box(13.82,84.815,0,1.78,.105,1.61,i%2?steel:grey,4);
        box(8,94.01,0,.49,.91,.42,iron);
        post(10.12,93.49,0,.155,.14,zinc,0,6);
        if(i%2)return;
        box(15.78,77.8,0,.65,11.95,.98,0x73736b,2);
        box(15.72,83.54,0,.94,.74,1.36,0xaaa99f,2);
        for(const lift of [80.44,82.59]){
          box(16.11,lift,0,.125,.44,.77,iron);
          for(const k of [-1,1])post(16.2,lift,.243*k,.097,.113,zinc,0,6,1,[0,0,PI/2]);
        }
        // Radial cable trays terminate at the maintenance walkway.
        box(11.44,84.86,0,2.96,.205,.63,steel);
        for(const k of [-1,1])rod([10.23,85,.18*k],[12.88,85,.18*k],.099,iron,0,true);
        for(const dx of [10.78,11.78,12.78])box(dx,85.09,0,.117,.081,.648,zinc);
        box(9.83,84.96,0,1.48,.34,1.42,iron);
        for(const z of [-.49,.49])post(10.29,85.2,z,.154,.18,steel,0,6);
        rod([9.84,85,.37],[7.76,90.65,1.45],.13,steel);
        rod([7.76,90.65,1.45],[7.24,92.54,.19],.13,steel);
        rod([9.82,85,-.39],[7.76,90.65,-1.45],.13,steel);
        rod([10.32,92.49,0],[8.46,88.3,0],.22,iron);
        if(i%6!==2)return;
        box(9.15,94.15,0,1.39,1.48,1.77,0x626f70,4);
        box(9.15,94.95,0,1.46,.15,1.86,cream);
        post(10,94.09,0,.55,.46,steel,0,12,1,[0,0,PI/2]);
      });
    }
    for(const s of [-1,1]){
      for(const [r,z,c] of [[1.33,7.16,zinc],[.99,7.25,steel],[.6,7.37,iron]])
        post(3.43,103.51,z*s,r,.19,c,0,20,1,[PI/2,0,0]);
      for(let i=0;i<12;i++){
        const a=i*TAU/12;
        post(3.43+1.53*Math.cos(a),103.51+1.53*Math.sin(a),7.18*s,.104,.18,zinc,0,6,1,[PI/2,0,0]);
      }
      rod([5.6,95.41,5.5*s],[4.28,101.92,5.5*s],.31,navy,0,true);
      rod([4.28,101.92,5.5*s],[3.9,103.47,5.5*s],.19,cream,0,true);
    }
  });
  for(const s of [-1,1]){
    box(3.15,99.1,s*4.8,4.15,8,1.22,zinc);
    rod([-.42,95.41,s*4.8],[3.59,103.8,s*4.8],1.6,steel);
    rod([6.11,95.4,s*4.8],[3.59,103.8,s*4.8],1.23,iron);
    post(3.43,103.51,s*5.3,2.16,3.3,0x949b97,0,20,1,[PI/2,0,0]);
    post(3.43,103.51,s*6.98,1.75,.26,0x515c5f,0,20,1,[PI/2,0,0]);
  }
  b.inspect(()=>{
    // Oil coolers, inspection covers and projecting bosses on the nine
    // pinion drives. Keep the hardware inside the upper handrail.
    for(let i=2;i<52;i+=6)pose([0,0,0],[0,-i*TAU/52,0],()=>{
      box(9.15,95.051,0,1.09,.085,1.39,iron);
      for(let j=-3;j<=3;j++)box(9.15,95.13,j*.186,1.04,.084,.08,zinc);
      post(10.25,94.09,0,.377,.092,iron,0,12,1,[0,0,PI/2]);
      post(10.32,94.09,0,.173,.107,zinc,0,6,1,[0,0,PI/2]);
      for(let j=0;j<6;j++){
        const a=j*PI/3;
        box(10.26,94.09+.46*Math.cos(a),.46*Math.sin(a),.097,.095,.095,cream,0,[a,0,0]);
      }
      for(const s of [-1,1]){
        box(9.05,94.27,s*.903,.87,.77,.084,navy);
        box(9.05,94.27,s*.952,.73,.62,.052,grey);
        box(9.05,94.38,s*.994,.47,.16,.036,amber);
      }
    });
  });
  pose([-2.6,104.8,0],dishTilt,()=>{
    post(0,-1.64,0,5.38,3.31,zinc,0,32,.85);
    const wedges=28,rings=12,rad=21.6;
    const point=(r,a,offset=0)=>[r*Math.cos(a),r*r*.0118+offset,r*Math.sin(a)];
    // Individual rolled aluminium petals form a true parabolic surface.
    for(let i=0;i<wedges;i++){
      const p=[],n=[],ix=[],a=i*TAU/wedges,t=(i+1)*TAU/wedges;
      for(let j=0;j<=rings;j++){
        const r=1.17+(rad-1.17)*j/rings;
        for(const v of [a,.5*(a+t),t]){
          const q=point(r,v);
          p.push(...q);n.push(...V(-q[0]*.0236,1,-q[2]*.0236).normalize().toArray());
        }
        if(j)for(let k=0;k<2;k++){
          const u=(j-1)*3+k;
          ix.push(u,u+1,u+3,u+3,u+1,u+4);
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setIndex(ix);
      add(g,null,null,V(1,1,1),[0xcfd1ca,0xe0dfd6,0xd5d7d3,0xd9d8d0][i%4],7);
      for(let j=0;j<6;j++){
        const r=1.23+j*3.395,h=r+3.395;
        rod(point(r,a,.017),point(h,a,.017),.087,0x858f90);
        rod(point(r,a,-.24),point(h,a,-.24),.32,0x8d9997);
        if(i%2===0){
          rod(point(r,a,-1.72),point(h,a,-1.72),.27,steel);
          rod(point(r,a,-1.72),point(h,a,-.25),.16,zinc);
          rod(point(h,a,-1.72),point(h,a,-.25),.14,steel);
        }
      }
      rod(point(rad,a),point(rad,t),.39,white);
      rod(point(rad,a,-.51),point(rad,t,-.51),.22,iron);
      for(const r of [7.92,14.96,19.95])rod(point(r,a,-.74),point(r,t,-.74),.168,steel);
    }
    b.near(()=>{
      // Flush expansion joints between the bolted splines. Interpolate on
      // the actual facets so even the widest outer courses sit on the skin.
      const skin=[],faces=[];
      function strip(a,b,c,d){
        const i=skin.length/3;
        skin.push(...a,...b,...c,...d);
        faces.push(i,i+1,i+2,i+2,i+1,i+3);
      }
      const towards=(p,q,width)=>V(...q).sub(V(...p)).setLength(width).add(V(...p)).toArray();
      const step=(rad-1.17)/rings;
      for(let i=0;i<wedges;i++){
        const a=i*TAU/wedges,t=(i+1)*TAU/wedges,m=(a+t)/2;
        for(let j=1;j<=rings;j++){
          const r=1.17+j*step,u=r-step;
          const joint=h=>[a,t].map(v=>towards(point(h,m,.018),point(h,v,.018),.027));
          strip(...joint(u),...joint(r));
          if(j%2){
            for(const [lo,hi] of [[a,m],[m,t]]){
              const lap=v=>[u,r+step].map(h=>towards(point(r,v,.015),point(h,v,.015),.03));
              strip(...lap(hi),...lap(lo));
            }
          }
        }
        // Folded edge closes the gap between the lip and perimeter chord.
        strip(point(rad,a,-.1),point(rad,t,-.1),point(rad,a,-.52),point(rad,t,-.52));
      }
      const joints=new T.BufferGeometry();
      joints.setAttribute('position',new T.Float32BufferAttribute(skin,3));
      joints.setIndex(faces);joints.computeVertexNormals();
      add(joints,null,null,V(1,1,1),0x798485,5);
      // Circumferential panel splines follow the actual petal vertices.
      // Deep triangulated lattice on the reverse transfers load to the hub.
      for(let i=0;i<wedges;i++){
        const a=i*TAU/wedges,t=(i+1)*TAU/wedges,mid=(a+t)*.5;
        for(let j=2;j<=rings;j+=2){
          const r=1.17+(rad-1.17)*j/rings;
          const u=r-(rad-1.17)*2/rings;
          for(const [lo,hi] of [[a,mid],[mid,t]]){
            rod(point(r,lo,.033),point(r,hi,.033),.068,0xa2aaa8);
            rod(point(r,lo,-.39),point(r,hi,-.39),.195,steel);
          }
          pose(point(r,a,.055),[0,-a,Math.atan(.0236*r)],()=>{
            box(0,0,0,.39,.072,.52,0xb0b8b5);
            for(const s of [-1,1])post(0,.066,.166*s,.071,.066,iron,0,6);
          });
          if(j<4)continue;
          rod(point(u,a,-1.65),point(r,t,-.37),.145,iron);
          rod(point(r,a,-1.68),point(r,t,-1.68),.18,0x586569);
          if(i%2){
            rod(point(u,a,-1.69),point(r,a,-1.69),.23,steel);
            rod(point(u,a,-.32),point(r,a,-1.69),.15,zinc);
            rod(point(r,a,-1.69),point(r,a,-.32),.13,iron);
          }
          pose(point(r,a,-1.67),[0,-a,Math.atan(.0236*r)],()=>{
            box(0,0,0,.61,.31,.53,0x889495);
            post(0,-.19,0,.156,.12,iron,0,6);
          });
        }
        for(const v of [a,mid]){
          pose(point(rad,v,-.32),[0,-v,0],()=>{
            box(0,0,0,.44,.69,.41,zinc);
            post(.25,0,0,.108,.13,steel,0,6,1,[0,0,PI/2]);
          });
        }
        rod(point(rad,a,-.51),point(rad,t,-1.7),.128,zinc);
        rod(point(rad,a,-1.7),point(rad,t,-.51),.119,steel);
        rod(point(5,a,-3.19),point(11.36,a,-1.76),.28,iron);
      }
      for(const [y,r,h,c] of [[.49,1.64,.17,steel],[.64,1.34,.19,zinc],[.77,.89,.15,iron],
        [17.94,1.24,.31,steel],[17.71,.99,.16,navy],[18.57,1.91,.19,zinc],[20.85,1.77,.18,steel],
        [21.58,1.03,.15,iron],[22.18,.83,.14,zinc]]){
        post(0,y,0,r,h,c,0,24);
      }
      for(let i=0;i<16;i++){
        pose([0,0,0],[0,-i*TAU/16,0],()=>{
          box(1.71,19.68,0,.18,2.08,.11,0x788589);
          post(1.51,.62,0,.088,.11,iron,0,6);
          post(1.63,21.56,0,.081,.09,steel,0,6);
        });
      }
      for(let i=0;i<4;i++){
        const a=i*PI*.5+.72;
        const tip=V(1.36*Math.cos(a),19.43,1.36*Math.sin(a));
        const end=k=>V(...point(16.3,a+.084*k));
        for(const k of [-1,1]){
          const p=end(k);
          // Spread the feed legs over the reflector rather than point-load
          // the thin sheet. Each angled shoe has two clamping straps.
          pose(p.toArray(),[0,-a-.084*k,Math.atan(.0236*16.3)],()=>{
            box(0,.06,0,1.53,.16,1.18,steel);
            for(const x of [-.59,.59])box(x,.17,0,.17,.09,1.2,zinc);
          });
          rod(p.toArray(),p.clone().lerp(tip,.075).toArray(),.34,zinc,0,true);
          rod(p.toArray(),p.clone().lerp(tip,.025).toArray(),.45,iron,0,true);
        }
        for(let j=0;j<7;j++){
          const f=j*.106+.067;
          const v=(k,l)=>end(k).lerp(tip,l).toArray();
          rod(v(-1,f),v(1,f),.102,zinc);
          rod(v(-1,f),v(1,f+.106),.09,iron);
        }
        if(i===0){
          // Rectangular waveguide runs down one truss to the rear service bay.
          const run=f=>end(1).lerp(tip,f).add(V(-.23,.09,.11));
          const axis=run(1).sub(run(0)).normalize();
          const q=new T.Quaternion().setFromUnitVectors(up,axis);
          box(...run(.5).toArray(),.33,end(1).distanceTo(tip),.22,cream,0,q);
          for(const f of [.076,.28,.49,.705,.92]){
            box(...run(f).toArray(),.54,.11,.44,iron,0,q);
          }
          box(...run(.982).toArray(),.79,.68,.72,zinc);
        }
      }
    });
    post(0,.19,0,1.93,.56,navy,0,16);
    for(let i=0;i<4;i++){
      const a=i*PI*.5+.72;
      for(const k of [-1,1]){
        rod(point(16.3,a+.084*k),[1.36*Math.cos(a),19.43,1.36*Math.sin(a)],.2,steel,0,true);
      }
      rod(point(19.8,a),[1.1*Math.cos(a),19.03,1.1*Math.sin(a)],.086,iron);
    }
    post(0,19.79,0,1.84,2.93,navy,0,12,.88);
    post(0,21.32,0,1.76,.39,cream,0,12);
    post(0,21.92,0,.91,1.31,white,0,12,.63);
    post(0,18.27,0,1.77,.36,amber,0,12);
  });
}

function mast(b,bulbs){
  const {box,rod,post}=b;
  const x=18,z=-75,y=yAt(x,z);
  const point=(level,leg)=>{
    const a=TAU*leg/3+.23,r=3.11-level*.165;
    return [x+r*Math.cos(a),y+level*4.85,z+r*Math.sin(a)];
  };
  post(x,y-2,z,5.42,7.3,concrete,2,8);
  b.target('mast',y+1.65);
  for(let i=0;i<14;i++)for(let j=0;j<3;j++){
    const c=i%4<2?white:red;
    rod(point(i,j),point(i+1,j),.34,c);
    rod(point(i,j),point(i,j+1),.21,c);
    rod(point(i,j),point(i+1,j+1),.147,c);
    rod(point(i,j+1),point(i+1,j),.136,c);
    if([5,9,12].includes(i)){
      const p=point(i,j);
      box(p[0],p[1],p[2],.86,2.73,.81,zinc);
      box(p[0],p[1]+1.68,p[2],.42,.59,.44,red,6);bulbs.push(p[0],p[1]+1.7,p[2]);
    }
  }
  for(let i=0;i<3;i++){
    const p=point(11,i),u=x+(p[0]-x)*17,v=z+(p[2]-z)*17;
    rod(p,[u,yAt(u,v),v],.062,iron);
  }
  b.near(()=>{
    // Spread the three chords onto anchored shoes above the concrete cap.
    for(let j=0;j<3;j++){
      const [u,,v]=point(.36,j);
      b.pose([u,y+1.65,v],[0,-.23-TAU*j/3,0],()=>{
        box(0,.09,0,1.54,.18,1.36,iron);
        box(0,.49,0,.51,.72,.51,steel);
        for(const s of [-1,1]){
          rod([s*.64,.18,0],[s*.19,.77,0],.18,zinc);
          for(const t of [-1,1])post(s*.56,.21,t*.47,.11,.22,zinc,0,6);
        }
      });
    }
    // Sealed feeder termination box, rain hood and three cable glands.
    box(x,y+2.39,z+.78,1.46,1.51,.8,steel,1);
    box(x,y+3.18,z+.78,1.62,.1,1.02,zinc);
    box(x,y+2.41,z+1.21,1.3,1.29,.09,iron);
    box(x,y+2.41,z+1.27,1.23,1.21,.06,grey);
    box(x+.46,y+2.4,z+1.34,.09,.31,.1,iron);
    for(const u of [-.3,0,.3])post(x+u,y+3.28,z+.32,.145,.24,zinc,0,6);
    // Ladder and coaxial feeder runs inside the triangular truss.
    for(const u of [-.33,.33])box(x+u,y+33.8,z-.18,.088,67.6,.088,zinc);
    for(let j=0;j<145;j++)box(x,y+1.7+j*.452,z-.18,.72,.072,.082,steel);
    for(const u of [-.3,0,.3])post(x+u,y+33,z+.32,.106,66,iron,0,8);
    for(let i=1;i<=14;i++){
      const h=y+i*4.85,c=i%4<2?white:red;
      // Split cable clamps along the ladder spine.
      box(x,h,z+.32,.98,.16,.28,steel);
      for(const s of [-1,1])box(x+s*.42,h,z+.07,.11,.14,.58,zinc);
      for(let j=0;j<3;j++){
        const [u,,v]=point(i,j);
        post(u,h,v,.323,.51,c,0,8);
        post(u,h-.24,v,.365,.116,iron,0,8);
        rod([x,h,z],[u,h,v],.136,steel);
        // Paired flanges on the field joint and projecting stud ends.
        post(u,h+.19,v,.41,.105,steel,0,8);
        for(let k=0;k<4;k++){
          const a=k*PI/2;
          box(u+.334*Math.cos(a),h+.25,v+.334*Math.sin(a),.08,.1,.08,zinc);
        }
        if([5,9,12].includes(i)){
          box(u,h+1.38,v,.69,.11,.66,iron);
          box(u,h+2,v,.56,.09,.57,steel);
          for(const s of [-1,1])box(u+s*.247,h+1.69,v,.054,.61,.064,iron);
        }
      }
      if(![4,8,11,13].includes(i))continue;
      const r=4.61-i*.159;
      post(x,h,z,r,.26,iron,0,18);
      post(x,h+.15,z,r-.18,.11,grey,4,18);
      const ring=(j,lift)=>[x+(r-.11)*Math.cos(j*TAU/18),h+lift,z+(r-.11)*Math.sin(j*TAU/18)];
      for(let j=0;j<18;j++){
        rod(ring(j,.1),ring(j,1.45),.095,zinc);
        rod(ring(j,.32),ring(j+1,.32),.21,steel);
        for(const lift of [.84,1.45])rod(ring(j,lift),ring(j+1,lift),.095,c);
        if(j%3===0)rod(ring(j,-.11),point(i-.5,j/6),.15,steel);
      }
      // Shielded point-to-point link horns at staggered headings.
      for(const a of [.68,3.82])b.pose([x,h,z],[0,a+i*.55,0],()=>{
        box(r-.54,1.86,0,.26,3.65,.26,steel);
        // Deck-mounted azimuth bearing and braced elevation fork.
        post(r-.54,.28,0,.47,.19,iron,0,10);
        post(r-.54,.51,0,.33,.36,zinc,0,10);
        for(const s of [-1,1]){
          rod([r-.78,.22,s*.75],[r-.54,1.61,0],.13,steel);
          rod([r-.54,1.44,0],[r-.51,2.13,s*.52],.15,zinc);
          box(r-.51,2.36,s*.51,.32,.74,.16,zinc);
          post(r-.51,2.59,s*.53,.18,.29,steel,0,8,1,[PI/2,0,0]);
        }
        // Waveguide with a low drip loop, then a radial tray to the hub.
        const feed=[[r-.79,2.6,0],[r-1.06,2.6,0],[r-1.06,1.43,0],
          [r-.91,1.14,0],[r-.7,1.38,0],[r-.7,.25,0],[0,.25,0]];
        for(let k=1;k<feed.length;k++)rod(feed[k-1],feed[k],.118,tire);
        box(r-1.06,2.13,0,.18,.21,.18,amber);
        box(r-.51,2.59,0,.61,1.19,.83,iron);
        for(const [offset,radius,length,color] of [[0,.69,.77,steel],[.47,1.27,.79,zinc],
          [.81,1.35,.13,iron],[.92,1.26,.139,cream]]){
          post(r+offset,2.6,0,radius,length,color,0,20,1,[0,0,PI/2]);
        }
        for(let k=0;k<12;k++){
          const v=k*TAU/12;
          rod([r-.34,2.6+.55*Math.cos(v),.55*Math.sin(v)],
            [r+.12,2.6+1.23*Math.cos(v),1.23*Math.sin(v)],.105,steel);
          // Retaining clips bridge the radome seam.
          box(r+.89,2.6+1.286*Math.cos(v),1.286*Math.sin(v),.25,.119,.155,zinc,0,[v,0,0]);
        }
      });
    }
    // Close the upper truss and support the beacon and lightning rod.
    for(let j=0;j<3;j++){
      rod(point(14,j),point(14,j+1),.19,red);
      rod(point(14,j),[x,y+69.4,z],.129,zinc);
    }
    post(x,y+69.89,z,.66,.17,iron,0,12);
    post(x,y+70.81,z,.63,.14,steel,0,12);
    post(x,y+71.65,z,.058,1.62,zinc,0,6,.28);
    for(let i=0;i<3;i++){
      const p=point(11,i),u=x+(p[0]-x)*17,v=z+(p[2]-z)*17,h=yAt(u,v);
      post(u,h-.56,v,1.24,2.1,concrete,2,8);
      post(u,h+.55,v,.75,.24,iron,0,8);
      const line=t=>V(u,h,v).lerp(V(...p),t).toArray();
      rod(line(.009),line(.073),.21,steel,0,true);
      for(let j=0;j<4;j++)rod(line(.016+j*.015),line(.023+j*.015),.26,amber,0,true);
    }
  });
  post(x,y+67,z,.22,6.1,zinc);
  post(x,y+70.31,z,.56,.91,red,6);
  bulbs.push(x,y+70.5,z);
}

function scanner(b,rotor){
  const {box,post,rod}=b;
  const x=35,z=-29,y=yAt(x,z)+4.5;
  post(x,y-7,z,9.21,14,concrete,2,18);
  b.target('radar',y);
  for(const s of [-1,1])for(const k of [-1,1]){
    const u=x+s*3.4,v=z+k*3.4;
    for(let i=0;i<3;i++){
      const t=y+i*6.77;
      rod([u,t,v],[u,t+6.8,v],.48,zinc);
      rod([u,t,v],[x-s*3.4,t+6.8,v],.22,iron);
      rod([u,t,v],[u,t+6.8,z-k*3.4],.22,iron);
      rod([u,t,v],[x-s*3.4,t,v],.28,steel);
      rod([u,t,v],[u,t,z-k*3.4],.28,steel);
    }
  }
  post(x,y+20.22,z,7.45,1.26,iron,0,20);
  post(x,y+22.1,z,3.22,3.33,zinc,4,16);
  post(x,y+23.8,z,3.8,.56,red,0,16);
  box(x,y+23,z-1.9,3.3,1.62,2.9,zinc);
  for(let j=-6;j<=6;j++){
    const a=.071*j;
    rotor.box(j*1.99,2.85,j*j*.071,1.94,5.48,.52,0x61706f,4,[.11,-a,0]);
    rotor.box(j*1.99,2.83,j*j*.071+.29,.13,5.6,.17,zinc,0,[.11,-a,0]);
    for(const h of [.17,5.57])rotor.box(j*1.99,h,j*j*.071,2.13,.19,.77,white,0,[0,-a,0]);
    if(j%2===0)rotor.rod([j,0,-1],[j*2,4.91,j*j*.071-.37],.24,iron);
  }
  rotor.box(0,.13,0,13.2,.85,2.54,steel);
  rotor.post(0,.21,0,2.42,1.78,iron,0,16);
  b.inspect(()=>{
    // Switchgear and a shallow cable trunk beneath the radar deck. Both
    // ends line up with the risers on the positive-Z side of the truss.
    b.pose([x,y,z],null,()=>{
      box(0,.11,3.01,5.14,.21,1.03,iron);
      for(const s of [-1,1]){
        const u=s*1.18;
        box(u,.27,3.01,1.95,.22,1.02,zinc);
        box(u,1.37,3.01,1.86,2.11,.98,drab,1);
        box(u,2.49,3.01,2.01,.16,1.18,zinc);
        box(u,1.36,3.519,1.68,1.88,.083,iron);
        box(u,1.36,3.58,1.54,1.72,.071,grey);
        box(u+.59*s,1.34,3.67,.084,.43,.13,navy);
        for(const h of [.79,1.94])box(u-.77*s,h,3.61,.148,.256,.153,zinc);
        box(u,1.96,3.636,.74,.231,.059,amber);
        box(u,1.07,3.634,.96,.74,.074,iron);
        for(let i=0;i<5;i++)box(u,.79+i*.14,3.697,.918,.076,.118,zinc,0,[.35,0,0]);
        for(const h of [.6,1.8]){
          rod([2.09*s,h,3.01],[2.44*s,h,3.01],.092,iron,0,true);
          rod([2.44*s,h,3.01],[2.44*s,h,2.55],.092,iron,0,true);
        }
      }
      // Two open ends flank the ladder approach. The rail sits within
      // the concrete rim and follows its faceted plan.
      const rim=(i,h)=>[8.66*Math.sin(i*TAU/36),h,-8.66*Math.cos(i*TAU/36)];
      for(let i=1;i<36;i++){
        rod(rim(i,0),rim(i,1.25),.094,steel);
        const [a,,c]=rim(i,0);
        box(a,.088,c,.234,.162,.24,iron);
        if(i===35)break;
        for(const h of [.66,1.22])rod(rim(i,h),rim(i+1,h),.083,i%3?zinc:amber);
      }
    });
  });
  b.near(()=>{
    for(let i=0;i<32;i++)b.pose([x,y,z],[0,i*TAU/32,0],()=>{
      box(7.15,21.53,0,.094,1.55,.094,zinc);
      for(const h of [21.59,22.28])box(7.12,h,0,.097,.097,1.42,steel);
      box(6.18,20.91,0,1.77,.14,1.02,grey,4);
      if(i%2===0){
        rod([7,19.72,0],[4.48,17.13,0],.23,steel);
        rod([4.48,17.13,0],[3.21,17.13,0],.23,steel);
        box(3.28,22.22,0,.27,2.25,.23,zinc);
      }
    });
    for(const s of [-1,1]){
      box(x+.46*s,y+10,z-3.95,.148,20,.15,iron);
      post(x+2.44*s,y+9.81,z+2.55,.21,19.8,steel);
      for(const k of [-1,1]){
        const u=x+s*3.4,v=z+k*3.4;
        post(u,y+.39,v,1.12,.86,concrete,2,8);
        for(let i=0;i<3;i++){
          const h=y+.87+i*6.77;
          box(u,h,v,1.41,.23,1.41,iron);
          box(u,h+.42,v,.78,.68,.78,steel);
          for(const dx of [-.52,.52])for(const dz of [-.52,.52])
            post(u+dx,h+.19,v+dz,.133,.16,zinc,0,6);
          rod([u,h+.68,v],[u-s*2.61,h+5.86,v],.146,steel);
          rod([u,h+.68,v],[u,h+5.86,v-k*2.61],.146,steel);
        }
      }
    }
    for(let i=0;i<47;i++)box(x,y+.34+i*.41,z-3.95,.96,.095,.09,zinc);
    for(let i=0;i<12;i++){
      const h=y+2.14+1.5*i;
      const q=j=>[x+.78*Math.cos(PI*j/8),h,z-3.92-.78*Math.sin(PI*j/8)];
      for(let j=0;j<8;j++)rod(q(j),q(j+1),.087,steel);
      for(const s of [-1,1])box(x+s*.78,h,z-3.63,.096,.1,.72,steel);
    }
    for(const dx of [-.78,0,.78])box(x+dx,y+10.4,z-(dx?3.92:4.7),.08,16.61,.08,zinc);
    // Waveguide risers bolt to the rear cross rails and enter the drive
    // cabinets through the deck. Keep the service walk clear around them.
    for(const s of [-1,1]){
      const u=x+2.44*s;
      for(let i=0;i<3;i++){
        const h=y+.17+i*6.77;
        box(x+.46*s,h,z-3.66,.13,.16,.69,steel);
        box(x+.46*s,h,z-3.96,.23,.21,.2,zinc);
        box(u,h,z+3.01,.24,.32,1.06,iron);
        post(u,h,z+2.55,.293,.2,zinc,0,8);
        post(u,h+.42,z+2.55,.27,.13,amber,0,8);
      }
      box(u,y+20.45,z+2.55,.42,1.4,.42,steel);
      box(u,y+20.99,z+3.18,1.62,.3,1.77,iron);
      box(u,y+21.94,z+3.56,1.47,1.67,1.02,drab);
      box(u,y+22.8,z+3.56,1.62,.15,1.18,zinc);
      box(u,y+21.95,z+4.09,1.31,1.46,.07,iron);
      box(u,y+21.95,z+4.14,1.22,1.36,.06,grey);
      for(let j=0;j<5;j++)box(u,y+21.54+j*.12,z+4.22,.78,.061,.15,steel,0,[.38,0,0]);
      box(u+.51*s,y+22,z+4.22,.08,.36,.12,iron);
      for(const h of [21.49,22.46])box(u-.63*s,y+h,z+4.16,.13,.21,.14,zinc);
      box(u,y+21.31,z+2.79,.31,.46,.64,steel);
      box(u,y+21.31,z+3.01,.44,.55,.12,iron);
      box(u,y+22.43,z+4.18,.44,.16,.04,amber);
    }
  });
  rotor.near(()=>{
    // Flush slot mouths and retaining tabs on the emitting face. Reuse
    // a single quad for the inlays instead of solid boxes per aperture.
    const inlay=new T.PlaneGeometry(1,1);
    const slot=V(.137,.043,1),tab=V(.084,.128,1),strip=V(.72,.084,1);
    const feed=j=>V(0,0,-.84).applyEuler(new T.Euler(.11,-.071*j,0))
      .add(V(j*1.99,2.85,j*j*.071)).toArray();
    for(let j=-6;j<=6;j++){
      // Rear distribution trunk follows the curve of the panel bank.
      if(j<6)rotor.rod(feed(j),feed(j+1),.188,zinc);
      rotor.pose([j*1.99,2.85,j*j*.071],[.11,-.071*j,0],()=>{
        // Two flush slot rows flank every raised waveguide. Reverse the
        // cuts in adjacent rows and leave their end clips on the rail.
        rotor.inspect(()=>{
          for(const s of [-1,1])for(let i=-5;i<=5;i++)for(const side of [-1,1]){
            const h=i*.448+side*.149;
            rotor.add(inlay,[s*.46,h,.269],null,strip,0x75817b);
            for(let k=-1;k<=1;k++)
              rotor.add(inlay,[s*(.46+k*.19),h,.279],[0,0,(k?-1:1)*s*.22],slot,0x202c2e);
          }
        });
        for(const s of [-1,1]){
          rotor.box(.87*s,0,0,.122,5.43,.72,zinc);
          rotor.box(0,s*1.31,-.33,1.69,.119,.19,steel);
          rotor.rod([-.83,0,-.36],[.83,s*2.61,-.36],.113,zinc);
          for(let i=-5;i<=5;i++){
            const h=i*.448;
            rotor.box(.46*s,h,.307,.72,.092,.098,0x89938c);
            for(let k=-1;k<=1;k++)
              rotor.add(inlay,[s*(.46+k*.19),h,.363],[0,0,(k?1:-1)*s*.22],slot,0x202c2e);
            for(const edge of [.122,.794])
              rotor.add(inlay,[s*edge,h,.382],null,tab,cream);
          }
          for(const h of [-2.4,0,2.4])rotor.post(.86*s,h,-.41,.13,.127,iron,0,6,1,[PI/2,0,0]);
          // Shielded vertical branches terminate at the upper and lower
          // frame rails. Paired straps tie the branches into the braces.
          rotor.box(0,s*1.33,-.54,.174,2.31,.18,steel);
          for(const h of [.59,1.31,2.36]){
            rotor.box(0,s*h,-.45,.32,.11,.41,zinc);
            rotor.box(0,s*h,-.67,.25,.12,.08,iron);
          }
          rotor.box(0,s*2.47,-.42,.36,.23,.4,iron);
          rotor.box(s*.32,0,-.84,.1,.31,.35,steel);
        }
        rotor.box(0,0,-.39,1.85,.22,.22,iron);
        rotor.box(0,0,-.69,.61,.67,.54,iron);
        rotor.box(0,0,-.98,.55,.57,.079,grey);
        for(let i=-1;i<=1;i++)rotor.box(0,i*.121,-1.04,.39,.054,.08,steel);
        rotor.box(0,.232,-1.03,.25,.067,.034,amber);
        if(Math.abs(j)===6)for(const h of [-1.89,1.89])rotor.box(Math.sign(j)*.97,h,0,.18,1.18,.71,red);
      });
    }
    rotor.rod([0,.6,-1.53],[0,2.92,-1.53],.29,steel);
    rotor.rod([0,2.92,-1.53],feed(0),.29,steel);
    for(const h of [1.17,2.68])rotor.box(0,h,-1.53,.46,.14,.46,zinc);
  });
  return [x,y+24.3,z];
}

function equipment(b){
  const {box,post,rod}=b;
  // Flush deck paint. A single quad per stroke keeps the inlays out of
  // the collision index and avoids hidden undersides on narrow markings.
  let stencil;
  function stripe(x,y,z,w,d,c,angle=0){
    stencil??=new T.PlaneGeometry(1,1);
    b.add(stencil,[x,y,z],[-PI/2,0,angle],V(w,d,1),c);
  }
  function building(x,y,z,w,d,h,c){
    box(x,y-9,z,w+2,18,d+2,concrete,2);
    b.target('station',y);
    box(x,y+h*.5,z,w,h,d,c,1);
    box(x,y+h+.23,z,w+1.27,.51,d+1.27,iron,1);
    box(x,y+.64,z,w+.31,1.24,d+.31,0x61655e,2);
    const face=x-w/2,r=y+h+.48;
    for(const s of [-1,1]){
      box(x,r,z+s*d*.5,w+.51,.47,.51,zinc);
      box(x+s*w*.5,r,z,.51,.47,d+.51,zinc);
      box(x,y+h*.59,z+s*(d*.5+.08),w-2,1.37,.18,glass,3);
      post(face-.3,y+.47*h,z+s*(d*.5-.6),.17,h,steel);
      box(face-.14,y+h*.63,z+d*.27*s,.41,1.72,d*.31,iron);
      box(face-.37,y+h*.63,z+d*.27*s,.21,1.39,d*.295,glass,3);
      box(face-.46,y+h*.63+1,z+d*.27*s,.84,.18,d*.315,zinc);
      box(x,r+.85,z+s*d*.23,w*.365,1.71,d*.231,steel,4);
      box(x,r+1.78,z+s*d*.23,w*.376,.18,d*.242,zinc);
      for(const i of [-1,1])post(x+i*w*.089,r+1.99,z+s*d*.23,w*.067,.31,iron,4,12);
      for(let i=0;i<3;i++)box(face-.21,y+2,z+s*(d*.19+i*1.95),.41,1.29,1.36,0x4c5354,4);
    }
    box(face-.14,y+1.82,z,.26,3.64,3.67,navy);
    box(face-.66,y+3.84,z,1.9,.18,4.43,grey);
    for(const s of [-1,1])box(face-.31,y+2.44,z+.69*s,.15,1.1,1.02,glass,3);
    box(face-1.46,y+.27,z,2.98,.53,4.67,concrete,2);
    box(face-2.91,y+.15,z,1.1,.27,5.2,concrete,2);
    // A gallery above the sloping concrete retaining wall.
    box(face-1.69,y+.04,z,3.5,.41,d+2,steel);
    for(const h of [.91,1.54])box(face-3.39,y+h,z,.096,.11,d+2,iron);
    for(let i=0;i<=6;i++){
      const v=z+(i-3)*d/6;
      box(face-3.36,y+.83,v,.124,1.5,.124,iron);
      rod([face-3.36,y-.12,v],[face-1,y-2.84,v],.29,steel);
      box(face-1.16,y-6,v,.52,12,.64,0x797970,2);
    }
    for(let i=0;i<3;i++)post(x+w*.36,r+2.93,z+3.2*i,.15,6.12+1.84*i,zinc);
    b.near(()=>{
      // Flashings, scuppers, window reveals and gallery brackets.
      for(const s of [-1,1]){
        const end=z+s*d*.5;
        box(x,y+h-.38,end+s*.1,w,.41,.24,0x545f59);
        for(const a of [-.81,.84]){
          box(x,y+h*.59+a,end+s*.19,w-1.55,.16,.39,zinc);
        }
        for(let i=0;i<=10;i++){
          const u=x+(w-2)*(i/10-.5);
          box(u,y+h*.59,end+s*.19,.142,1.52,.21,iron);
          if(i%2)continue;
          box(u,y-4,end+s*1.12,.56,8,.49,0x7a7d73,2);
          box(u,y-.39,end+s*1.15,.88,.74,.59,0x99998f,2);
        }
        for(const u of [face+.19,x+w*.5-.19]){
          box(u,y+h*.5,end,.43,h-.09,.41,steel);
          box(u,r+.09,end,.72,.45,.75,iron);
        }
        const v=z+s*(d*.5-.6);
        for(let i=1;i<6;i++)post(face-.3,y+i*h/6,v,.216,.129,iron,0,10);
        rod([face-.31,y+.44,v],[face-.94,y+.38,v],.168,steel,0,true);
        for(let i=-2;i<=2;i++)box(face-.496,y+h*.63,z+d*s*.27+i*d*.058,.097,1.52,.099,steel);
        box(face-.39,y+h*.63-.81,z+d*s*.27,.68,.147,d*.315,zinc);
        box(face-.265,y+1.93,z+s*1.82,.32,3.74,.19,zinc);
        box(face-.32,y+1.59,z+s*.19,.19,.55,.081,zinc);
        rod([face-.29,y+2.93,z+2*s],[face-1.42,y+3.78,z+2*s],.118,steel);
        for(let i=0;i<3;i++){
          const l=z+s*(d*.19+i*1.95);
          for(let j=0;j<5;j++)box(face-.43,y+1.54+j*.23,l,.113,.075,1.28,zinc,0,[0,0,-.35]);
        }
        // Air handling units with axial fans, blade hubs and wire guards.
        const az=z+s*d*.23;
        for(const k of [-1,1]){
          const fx=x+k*w*.089,fr=w*.067,fy=r+2.15;
          post(fx,fy,az,fr*.9,.069,navy,0,20);
          post(fx,fy+.132,az,fr*.213,.234,zinc,0,10);
          for(let j=0;j<8;j++)b.pose([fx,fy+.109,az],[0,j*PI/4,0],()=>{
            box(fr*.48,0,0,fr*.64,.061,fr*.24,grey,0,[.26,0,0]);
          });
          for(const sign of [-1,1])for(const axis of [0,1])
            post(fx+axis*sign*fr,fy+.11,az+(1-axis)*sign*fr,.043,.28,steel,0,6);
          for(const radius of [.48,.83,1]){
            const pt=j=>[fx+fr*radius*Math.cos(j*PI/10),fy+.246,az+fr*radius*Math.sin(j*PI/10)];
            for(let j=0;j<20;j++)rod(pt(j),pt(j+1),.051,zinc);
          }
          for(let j=0;j<4;j++)box(fx,fy+.227,az,fr*2,.053,.056,steel,0,[0,j*PI/4,0]);
          for(let j=0;j<=6;j++){
            box(x+k*w*.184,r+.28+j*.195,az,.14,.085,d*.209,iron);
          }
          for(let j=-2;j<=2;j++)box(x+j*w*.086,r+.91,az+k*d*.117,.107,1.49,.124,zinc);
        }
        for(let j=0;j<2;j++){
          const u=x+w*.22+j*.47;
          post(u,r+.76,az,.171,1.43,steel);
          rod([x+w*.175,r+1.42,az],[u,r+1.42,az],.174,zinc,0,true);
          rod([u,r+.23,az],[u,r+.23,z],.165,steel,0,true);
        }
      }
      for(let i=0;i<3;i++){
        const u=x+w*.36,v=z+3.2*i;
        post(u,r+.235,v,.57,.46,iron,0,8);
        post(u,r+.69,v,.32,.56,grey);
        for(let j=0;j<4;j++)post(u,r+1.32+j*1.29,v,.209,.178,iron,0,8);
        for(const k of [-1,1]){
          rod([u,r+3,v],[u+k*1.39,r+.26,v],.087,zinc);
          box(u+k*1.39,r+.14,v,.34,.28,.43,steel);
        }
      }
      for(let i=0;i<=6;i++){
        const v=z+(i-3)*d/6;
        box(face-3.34,y-.28,v,.47,.38,.41,iron);
        box(face-1.42,y-2.72,v,.41,.75,.81,iron);
        for(const k of [-1,1])post(face-1.69,y-2.72+.21*k,v,.102,.159,zinc,0,6,1,[0,0,PI/2]);
        if(i<6)rod([face-3.36,y-.21,v],[face-1.28,y-.21,v+d/6],.136,iron);
      }
    });
    // Keep the photovoltaic rack clear of both air intakes.
    const rack=x-w*.332;
    for(let i=-2;i<=2;i++)box(rack,r+.26,z+i*1.26,w*.26,.25,1.17,0x344958,9);
    b.near(()=>{
      for(const s of [-1,1]){
        box(rack+s*w*.104,r+.064,z,.16,.165,6.22,iron);
        box(rack+s*w*.13,r+.27,z,.081,.282,6.3,zinc);
      }
      for(let i=-2;i<=2;i++){
        const v=z+i*1.26;
        box(rack,r+.362,v-.63,w*.26,.095,.105,zinc);
        box(rack,r+.389,v,w*.26,.017,.046,steel);
        for(let k=-2;k<=2;k++)box(rack+w*.043*k,r+.387,v,.042,.019,1.17,navy);
      }
      box(rack,r+.362,z+3.15,w*.26,.095,.105,zinc);

      // Wall-mounted escape ladder. Hoops above head height leave the
      // bottom open and the handrails return over the roof flashing.
      const rear=x+w*.5,v=z-d*.31,u=rear+.82,top=r+1.38;
      for(const s of [-1,1]){
        const a=v+s*.48;
        box(u,(top+y)*.5,a,.105,top-y,.105,amber);
        box(rear+.36,top,a,1.03,.108,.105,amber);
        box(rear-.1,r+.77,a,.105,1.26,.105,steel);
        for(let j=0;j<4;j++)box(rear+.4,y+.44+j*(h-.91)/3,a,.85,.133,.135,iron);
      }
      for(let j=1;j<=Math.floor((r-y)/.38);j++)box(u,y+j*.38,v,.13,.088,.94,zinc);
      const hoop=j=>[u+.63*Math.sin(j*PI/6),v+.55*Math.cos(j*PI/6)];
      for(let j=0;j<=6;j++){
        const [a,c]=hoop(j);
        if(j%2)box(a,(top+y+2.2)*.5,c,.06,top-y-2.2,.061,steel);
        if(!j)continue;
        const [p,q]=hoop(j-1);
        for(let k=0;k<=3;k++){
          const level=top-k*(top-y-2.2)/3;
          rod([a,level,c],[p,level,q],.092,amber);
        }
      }
      // Paired supply ducts with flanged joints and weatherproof curbs.
      for(const s of [-1,1]){
        box(x,r+.5,z+s*d*.065,1.81,.94,d*.106,zinc);
        box(x,r+.15,z+s*d*.041,2.12,.36,d*.058,iron);
        for(const t of [.02,.068,.11])box(x,r+.51,z+s*d*t,1.92,1.03,.105,steel);
      }
    });
    b.inspect(()=>{
      // The wall opposite the gallery carries the return-air plenums,
      // pipe drops and service isolator. Leave the fire ladder unobstructed.
      const rear=x+w*.5;
      b.pose([rear,y,z],null,()=>{
        const bay=d*.18,level=h*.57;
        for(const s of [-1,1]){
          const v=d*(.12+s*.127);
          box(.16,level,v,.36,2.34,bay,steel);
          box(.37,level,v,.11,2.11,bay-.21,navy);
          for(let i=-4;i<=4;i++)box(.51,level+i*.216,v,.27,.097,bay-.31,zinc,0,[0,0,.27]);
          for(const k of [-1,1])box(.49,level,v+k*bay*.203,.166,2.12,.105,iron);
          box(.41,level+1.24,v,1.02,.157,bay+.37,zinc,0,[0,0,-.095]);
          box(.34,level-1.17,v,.77,.15,bay+.24,iron);
          const a=d*.39+.29*s;
          post(.33,h*.5,a,.116,h-.32,s>0?steel:iron,0,8);
          for(let j=0;j<4;j++){
            const elev=.75+(h-1.52)*j/3;
            box(.176,elev,a,.37,.124,.196,steel);
            post(.33,elev,a,.161,.133,zinc,0,8);
          }
          rod([.33,h-.21,a],[.03,h-.21,a],.116,grey,0,true);
          rod([.33,.22,a],[.03,.22,a],.116,grey,0,true);
        }
        const v=-d*.153;
        box(.21,1.96,v,.49,1.71,1.26,steel);
        box(.46,1.96,v,.13,1.53,1.13,iron);
        box(.542,1.96,v,.082,1.41,1.04,zinc);
        box(.609,2.29,v,.063,.25,.64,amber);
        box(.63,1.91,v-.374,.122,.38,.084,iron);
        for(const t of [-.31,0,.31]){
          post(.24,.635,v+t,.074,1.14,iron,0,6);
          post(.24,1.048,v+t,.129,.17,zinc,0,6);
        }
      });
      // Non-slip service walk from the rooftop ladder to the antennas.
      const walk=x+w*.33,length=d*.258;
      for(let i=0;i<10;i++){
        const v=z-d*.32+length*(i+.5)/10;
        stripe(walk,r+.031,v,1.6,length*.094,i%2?0x565f5d:0x61696a);
      }
      for(const s of [-1,1])stripe(walk+s*.84,r+.046,z-d*.191,.089,length,amber);
      stripe((walk+rear)*.5,r+.03,z-d*.31,rear-walk,1.2,steel);
      // Solar combiner box and conduit along the low edge of the array.
      const u=rack+w*.023,v=z+4.14;
      box(u,r+.29,v,1.46,.58,.93,iron);
      box(u,r+.614,v,1.58,.122,1.04,zinc);
      stripe(u,r+.693,v,.82,.263,amber);
      for(const s of [-1,1]){
        rod([u+s*.46,r+.21,v-.38],[u+s*.46,r+.21,z+3.04],.069,steel,0,true);
        post(u+s*.56,r+.692,v,.051,.049,iron,0,6);
      }
    });
    b.target(null);
  }
  building(-22,76.8,-48,19,34,8.9,0x909585);
  building(-56,73.2,1,14,20,5.2,0x7f877b);
  box(-35,74.5,-8,22,9.1,38,concrete,2);
  box(-35,79.14,-8,22.4,.25,38.4,0x66685f,2);
  for(const z of [-24,7])box(-35,79.29,z,21.8,.08,.22,cream);
  for(let j=0;j<4;j++)box(-44+6*j,79.29,-18,.24,.08,12,cream);
  for(let i=0;i<14;i++){
    const z=-32+i*1.15;
    box(-22,76.8+.2*i,z,6.11,.77,1.31,concrete);
  }
  for(const s of [-1,1]){
    rod([-22+s*2.84,78.5,-31.85],[-22+s*2.84,81,-17.45],.12,zinc);
    for(let i=0;i<7;i++)box(-22+s*2.84,77.5+i*.4,-31+i*2.3,.13,1.83,.13,steel);
  }
  // A bridge connects the uphill lane to the vehicle ramp.
  box(-6.94,74.45,-34,8.15,8.55,20.36,concrete,2);
  box(-17.6,74.47,-25.4,25,9.59,6.5,concrete,2);
  box(-17.6,79.26,-25.4,24,.19,6.64,iron);
  b.near(()=>{
    // Expansion joints and crash rails on the exposed span only. Keep
    // the crossing at the lower stairs open on both sides.
    for(const u of [-18.5,-11.3]){
      box(u,79.367,-25.4,.17,.042,6.61,tire);
      for(const s of [-1,1])box(u+s*.13,79.38,-25.4,.1,.055,6.61,steel);
    }
    for(const s of [-1,1]){
      const v=-25.4+s*3.16;
      box(-14.9,79.43,v,7.31,.19,.32,concrete,2);
      for(const h of [79.98,80.26])box(-14.9,h,v-.13*s,7.35,.16,.15,zinc);
      for(let i=0;i<=4;i++){
        const u=-18.5+i*1.8;
        box(u,79.92,v,.17,1.02,.17,steel);
        box(u,80.46,v,.21,.115,.207,amber);
        box(u,78.85,v+s*.21,.24,.97,.32,iron);
        rod([u,78.39,v+s*.21],[u,79.28,v+s*.52],.132,zinc);
        box(u,79.28,v+s*.3,.24,.16,.59,steel);
      }
    }
  });
  for(let i=0;i<18;i++){
    box(-25.33+i*.598,79.19+i*.302,-6,.66,.49,3.39,steel);
  }
  for(const k of [-1,1]){
    const v=-6+1.57*k;
    rod([-25.33,80.62,v],[-15.1,85.77,v],.11,zinc);
    rod([-25.33,78.89,v],[-15.1,84.08,v],.32,iron);
    for(let j=0;j<7;j++)box(-25.33+1.7*j,79.9+.86*j,v,.128,1.62,.128,steel);
    for(let j=0;j<4;j++){
      const x=-24+2.73*j;
      const y=yAt(x,v),top=79.5+1.38*j;
      box(x,(y+top)*.5,v,.34,top-y+1.2,.34,iron);
    }
  }
  // Backup generator, exhaust and feed cables.
  b.target('workshop',yAt(-55,-22));
  box(-55,69,-22,9,6.4,13,0x65695c,1);
  box(-55,72.36,-22,9.42,.26,13.46,zinc);
  box(-59.55,69.1,-22,.28,2.44,9,iron,4);
  post(-53,73,-25,.48,5.32,iron,0,10);
  post(-53,75.61,-25,.84,.23,steel);
  for(let i=0;i<3;i++){
    rod([-51,71,-26+1.13*i],[-35,78,-32+1.13*i],.24,iron,0,true);
    rod([-35,78,-32+1.13*i],[-27,80,-35+1.13*i],.24,iron,0,true);
  }
  b.near(()=>{
    // Service side facing the apron. The cable glands occupy the aft bay.
    for(let j=0;j<3;j++){
      const v=-21.79+2.21*j;
      box(-50.465,69.32,v,.14,3.83,2.19,iron);
      box(-50.38,69.32,v,.12,3.66,2.02,drab,1);
      for(const s of [-1,1])box(-50.3,69.32+s*1.28,v-.94,.19,.44,.175,zinc);
      box(-50.295,69.22,v+.76,.084,.65,.296,navy);
      box(-50.222,69.22,v+.76,.085,.41,.091,zinc);
      box(-50.306,70.69,v,.063,.27,.81,j===0?amber:cream);
    }
    for(let j=0;j<3;j++)post(-50.45,71.24,-26.2+1.13*j,.42,.31,zinc,0,8,1,[0,0,PI/2]);
    // Generator skid, exhaust shield and hose brackets.
    box(-55,64.78,-22,9.63,2.19,13.68,concrete,2);
    for(const s of [-1,1]){
      box(-55+s*4.36,66.19,-22,.51,.68,13.36,iron);
      for(const k of [-1,1])box(-55+s*4.38,69,-22+6.39*k,.41,6.42,.44,zinc);
      for(let j=-2;j<=2;j++){
        const x=-55+1.54*j,z=-22+6.54*s;
        box(x,69.49,z,1.39,3.54,.195,iron);
        for(let i=0;i<10;i++)box(x,68.12+i*.303,z+.135*s,1.27,.119,.213,grey,0,[s*.37,0,0]);
      }
    }
    for(let j=0;j<=12;j++)box(-59.76,68.03+j*.18,-22,.16,.093,8.98,steel,0,[0,0,-.27]);
    for(let i=0;i<7;i++)post(-53,72.56+i*.42,-25,.574,.147,steel,0,14);
    for(let i=0;i<5;i++){
      const x=-49+3.06*i,z=-26-(x+51)*.375,h=71+(x+51)*.4375;
      box(x,h-.39,z+1.13,.23,.22,3.21,zinc);
      for(let j=0;j<3;j++)post(x,h,z+j*1.13,.319,.22,steel,0,10,1,[0,.359,-1.177]);
    }
  });
  b.target(null);
  function vehicle(x,z,c,van){
    const y=79.29;
    b.target('truck',y);
    box(x,y+.91,z,2.45,.87,5.73,c);
    box(x,y+1.78,z+.57,2.18,1.17,3.87,c);
    box(x,y+1.96,z+.6,2.26,.78,3.94,glass,3);
    box(x,y+2.41,z+.57,2.37,.23,4.22,c);
    box(x,y+.63,z-2.87,2.51,.23,.21,steel);
    box(x,y+1.08,z-2.9,1.53,.48,.096,iron,4);
    b.near(()=>{
      box(x,y+.55,z,2.1,.29,5.06,iron);
      box(x,y+.68,z+2.96,2.52,.245,.19,steel);
      box(x,y+.94,z+2.88,.64,.25,.097,cream);
      box(x,y+1.22,z-2.07,2.31,.32,1.36,c);
      // A bumper-mounted brush guard, with a recessed winch and fairlead.
      box(x,y+1.24,z-3.042,1.51,.074,.076,steel);
      box(x,y+.77,z-3.01,.79,.21,.21,iron);
      box(x,y+.77,z-3.125,.46,.13,.048,zinc);
      box(x,y+.77,z-3.153,.35,.056,.023,tire);
      box(x,y+1.965,z-1.387,.073,.8,.059,c);
      box(x,y+1.401,z-1.69,1.37,.063,.39,iron);
      for(let j=-1;j<=1;j++)box(x,y+1.44,z-1.69+j*.115,1.32,.042,.05,c);
      if(van){
        // Ventilated condenser and paired fan guards above the cargo bay.
        box(x,y+3.244,z+1.08,1.88,.082,1.37,iron);
        box(x,y+3.394,z+1.08,1.82,.24,1.3,grey);
        box(x,y+3.41,z+.416,1.64,.16,.052,iron,4);
        for(const s of [-1,1]){
          const u=x+s*.443;
          post(u,y+3.525,z+1.08,.39,.055,iron,0,12);
          for(let i=-2;i<=2;i++)
            box(u+i*.14,y+3.555,z+1.08,.038,.034,2*Math.sqrt(.39**2-(i*.14)**2),zinc);
          post(u,y+3.58,z+1.08,.088,.05,steel,0,8);
        }
      }else{
        // Field cases lashed to the rails. The radio whip leans aft.
        box(x,y+2.74,z+.58,1.69,.091,2.76,iron);
        post(x-.84,y+2.86,z+1.88,.12,.23,steel,0,8);
        rod([x-.84,y+2.94,z+1.88],[x-.84,y+4.12,z+2.33],.036,iron);
      }
      for(let i=-4;i<=4;i++)box(x+i*.16,y+1.06,z-2.96,.073,.39,.051,zinc);
      for(const s of [-1,1]){
        const u=x+s*.69;
        box(u,y+.93,z-3.027,.085,.74,.126,iron);
        box(x+.969*s,y+.87,z-2.924,.244,.083,.098,amber);
        box(x+1.366*s,y+1.91,z-1.044,.32,.18,.026,glass,3);
        box(x+1.21*s,y+1.38,z-.69,.092,.083,1.23,iron);
        box(x+1.19*s,y+1.23,z-.105,.093,.42,.045,iron);
        box(x+.986*s,y+1.4,z-2.55,.11,.071,.31,steel);
        box(x+.986*s,y+1.413,z-2.55,.051,.098,.18,iron);
        box(x+.89*s,y+2.536,z-1.23,.29,.082,.136,iron);
        box(x+.89*s,y+2.61,z-1.23,.214,.094,.122,amber);
        box(x+.925*s,y+1.03,z+2.914,.23,.36,.139,red);
        box(x+1.196*s,y+.64,z,.19,.14,2.46,steel);
        box(x+.46*s,y+1.727,z-1.4,.73,.058,.049,iron,0,[0,0,.28]);
        box(x+1.25*s,y+1.79,z-1.12,.32,.097,.12,steel);
        for(const k of [-1,1]){
          const v=z+1.87*k;
          box(x+1.162*s,y+.419,v+.575,.412,.486,.081,tire);
          post(x+1.46*s,y+.52,v,.172,.098,iron,0,10,1,[0,0,PI/2]);
          for(let i=0;i<6;i++){
            const a=i*PI/3;
            post(x+1.47*s,y+.52+.21*Math.cos(a),v+.21*Math.sin(a),.048,.076,zinc,0,6,1,[0,0,PI/2]);
          }
          for(let i=-2;i<=2;i++){
            const a=i*.61;
            box(x+1.25*s,y+.51+.62*Math.cos(a),v+.62*Math.sin(a),.255,.124,.412,c,0,[a,0,0]);
          }
        }
        for(let i=0;i<(van?1:3);i++){
          box(x+1.124*s,y+1.95,z-.045+i*1.22,.116,.79,.147,c);
          box(x+1.126*s,y+1.48,z-.29+i*1.22,.099,.088,.25,iron);
        }
        if(van){
          box(x+1.183*s,y+2.997,z+1.51,.089,.117,2.94,zinc);
          box(x+.123*s,y+1.905,z+3.067,.053,1.84,.093,iron);
          box(x+.27*s,y+1.638,z+3.129,.353,.091,.062,zinc);
          box(x+.91*s,y+1.131,z+3.059,.245,.153,.058,red);
          for(const h of [1.12,2.58]){
            box(x+1.054*s,y+h,z+3.058,.239,.147,.066,steel);
            post(x+1.14*s,y+h,z+3.104,.05,.211,zinc,0,6);
          }
          box(x+.58*s,y+1.99,z+2.99,1.08,1.81,.097,grey);
          box(x+.58*s,y+2.38,z+3.06,.81,.61,.069,glass,3);
          box(x+1.194*s,y+1.72,z+1.5,.062,.171,2.87,amber);
        }else{
          const v=z+.58+s*.56;
          box(x,y+2.957,v,1.32,.364,1.016,drab,1);
          box(x,y+3.148,v,1.38,.087,1.056,iron);
          box(x,y+3.194,v,.49,.025,.227,cream);
          for(const k of [-1,1]){
            box(x+.431*k,y+3.21,v,.089,.057,1.144,0x99876b);
            for(const end of [-1,1])
              box(x+.431*k,y+2.984,v+.546*end,.089,.452,.052,0x99876b);
            box(x+.889*s,y+2.566,z+.58+k*1.28,.157,.124,.324,steel);
          }
          box(x+.89*s,y+2.64,z+.58,.11,.15,3.89,iron);
          box(x,y+2.68,z+.58+s*1.28,1.97,.11,.116,steel);
          box(x+.62*s,y+1.94,z+2.565,.96,.68,.11,glass,3);
        }
      }
    });
    if(van)box(x,y+2.11,z+1.51,2.36,2.21,2.91,cream,1);
    for(const s of [-1,1]){
      box(x+.93*s,y+1.11,z-2.91,.28,.25,.1,cream);
      box(x+1.09*s,y+1.74,z-1.38,.14,1.31,.14,c);
      box(x+1.37*s,y+1.91,z-1.12,.41,.23,.14,iron);
      for(const k of [-1,1]){
        post(x+s*1.15,y+.52,z+1.87*k,.51,.42,tire,0,10,1,[0,0,PI/2]);
        post(x+s*1.39,y+.52,z+1.87*k,.28,.125,steel,0,10,1,[0,0,PI/2]);
      }
    }
    b.target(null);
  }
  vehicle(-41,-16,drab,false);vehicle(-34.8,-16,0xafab96,true);
  vehicle(-28.6,-16,0x454d44,false);
  for(const x of [-45,-39,-29]){
    b.target('cargo',79.29);
    box(x,79.94,5,1.95,1.4,2.43,drab,1);
    box(x,80.67,5,2.12,.18,2.55,iron);
    b.near(()=>{
      // Stamped lid, corner guards, recessed grips and over-centre catches.
      box(x,80.773,5,1.198,.055,2.26,drab,1);
      box(x,80.81,5,.817,.033,.503,cream);
      for(let i=-1;i<=1;i++)box(x,80.832,5+i*.123,i?.581:.411,.019,.061,iron);
      for(const s of [-1,1]){
        box(x+s*.976,80.105,5,.065,.34,.629,iron);
        box(x+s*1.067,80.12,5,.081,.078,.476,zinc);
        for(const k of [-1,1]){
          box(x+s*1.03,80.12,5+.23*k,.121,.117,.072,steel);
          box(x+s*.958,79.981,5+k*1.19,.123,1.29,.127,steel);
          box(x+.67*s,80.503,5+k*1.371,.125,.231,.064,iron);
        }
        box(x+.67*s,79.96,5,.159,1.49,2.49,0x464b42);
        box(x+.67*s,80.79,5,.155,.086,2.59,steel);
        for(const k of [-1,1]){
          box(x+.67*s,80.49,5+k*1.297,.21,.37,.127,zinc);
          box(x+.67*s,79.43,5+k*1.235,.39,.27,.148,iron);
        }
      }
      box(x,80.13,3.766,.69,.39,.071,cream);
    });
    b.target(null);
  }
  b.near(()=>{
    // Raised loading apron with drains, wheel stops and tie-downs.
    for(const x of [-41,-34.8,-28.6]){
      box(x,79.41,-19.36,3.61,.29,.39,0xaaaa9e,2);
      for(const s of [-1,1])box(x+s*1.22,79.43,-19.36,.52,.31,.44,amber);
      for(const d of [-1,1])for(let i=0;i<6;i++)
        box(x+d*1.19,79.298,-10.82+i*.64,.33,.057,.52,0x55574f);
    }
    for(const x of [-45.4,-24.7]){
      for(let i=0;i<11;i++){
        const v=-22.01+2.82*i;
        box(x,79.304,v,.56,.069,2.74,iron);
        for(let j=-6;j<=6;j++)box(x,79.36,v+j*.204,.47,.071,.09,steel);
      }
    }
    for(let i=0;i<12;i++){
      const z=-24.5+3.11*i;
      box(-46.2,74.36,z,.72,9.57,.81,0x818177,2);
      box(-46.26,78.69,z,.82,.77,1.24,0xa8a599,2);
      box(-46.08,79.94,z,.134,1.49,.139,iron);
      if(i<11)for(const h of [79.93,80.64])box(-46.08,h,z+1.555,.12,.123,3.17,zinc);
    }
    for(let i=0;i<18;i++){
      const x=-25.33+i*.598,h=79.19+i*.302;
      box(x-.26,h+.24,-6,.137,.084,3.34,i%5?zinc:amber);
      for(const k of [-1,1]){
        box(x,h,-6+k*1.731,.36,.298,.114,iron);
        post(x,h,-6+k*1.825,.098,.113,zinc,0,6,1,[PI/2,0,0]);
      }
    }
  });
  b.inspect(()=>{
    // Numbered parking bays between the wheel tracks. Keep the approach
    // to the stairs clear of the crosshatched loading zone.
    const paint=79.291;
    for(let i=0;i<3;i++){
      const x=-41+i*6.2,z=-9.28;
      for(const s of [-1,1]){
        stripe(x+s*1.92,paint,z+1.64,1.04,.124,cream);
        stripe(x+s*2.38,paint,z+1.19,.126,.81,cream);
        stripe(x+s*1.24,paint,-21.41,1.53,.142,amber);
      }
      if(!i){
        stripe(x,paint,z,.236,1.77,cream);
        stripe(x-.25,paint,z-.68,.395,.19,cream,.61);
      }else{
        for(const k of [-1,0,1])stripe(x,paint,z+.794*k,1.13,.199,cream);
        stripe(x+.47,paint,z-.392,.189,.61,cream);
        stripe(x+(i===1?-.47:.47),paint,z+.392,.189,.61,cream);
      }
    }
    for(const s of [-1,1])stripe(-35,paint,1.32+.65*s,19.04,.125,amber);
    for(let i=0;i<20;i++)stripe(-43.9+i*.938,paint,1.32,.203,1.55,amber,.72);
    for(const x of [-39,-29]){
      for(const s of [-1,1]){
        stripe(x+s*1.49,paint,4.97,.102,3.47,cream);
        for(const k of [-1,1])stripe(x+k*1.036,paint,4.97+1.68*s,.821,.107,cream);
      }
    }
  });
  // Terraced service lane from the access gate to the northern spur.
  const path=[];
  for(let i=0;i<35;i++){
    const z=-167+i*3.62,x=-6.8+2.9*Math.sin(.112*i);
    const y=Math.max(yAt(x,z),81.4-1.05*i,77.9-1.14*(34-i));
    path.push([x,y,z]);
  }
  for(let i=1;i<path.length;i++){
    const a=path[i-1],d=path[i],grade=Math.atan2(a[1]-d[1],d[2]-a[2]);
    box((a[0]+d[0])*.5,(a[1]+d[1])*.5-1.43,(a[2]+d[2])*.5,6.71,4.56,4.61,0x777568,2,[grade,0,0]);
    if(i>5)b.inspect(()=>{
      // Follow each concrete segment's pitch so paint stays on its crown.
      b.pose([(a[0]+d[0])*.5,(a[1]+d[1])*.5-1.43,(a[2]+d[2])*.5],[grade,0,0],()=>{
        for(const s of [-1,1])stripe(2.77*s,2.307,0,.112,3.37,cream);
        if(Math.abs(a[2]+93)>5)stripe(0,2.307,0,.133,1.87,amber);
        else for(const s of [-1,1])stripe(0,2.307,s*.27,5.04,.224,cream);
      });
    });
  }
  b.near(()=>{
    // Guardrail and edge delineators on the exposed downhill shoulder.
    for(let i=2;i<path.length-1;i++){
      const [u,h,v]=path[i];
      if(Math.abs(v+93)<4||v<-149)continue;
      const [x,y,z]=path[i+1];
      for(const s of [-1,1]){
        const a=u+s*3.19,c=x+s*3.19;
        box(a,h+1.39,v,.171,1.74,.187,iron);
        box(a,h+2.11,v,.241,.32,.251,i%3?zinc:amber);
        box(a,h+.94,v,.36,.27,.41,concrete,2);
        if(Math.abs(z+93)<4)continue;
        for(const lift of [1.44,1.66])rod([a,h+lift,v],[c,y+lift,z],.161,steel);
        box(a,h+1.56,v,.236,.51,.114,steel);
      }
    }
  });
  // A small helipad on a retaining wall at the end of the lane.
  post(-9,76,-167,18,13.1,concrete,2,24);
  post(-9,82.69,-167,17.45,.28,iron,8,24);
  for(let i=0;i<28;i++){
    const v=j=>[-9+13.8*Math.sin(j*TAU/28),82.93,-167+13.8*Math.cos(j*TAU/28)];
    rod(v(i),v(i+1),.32,amber);
  }
  for(const s of [-1,1])box(-9+s*3.7,82.94,-167,1.52,.25,12.72,white);
  box(-9,82.94,-167,7.1,.25,1.53,white);
  b.inspect(()=>{
    // Slotted gutter strips between the lamps, inspection plates and
    // painted L-shaped touchdown guides. Each follows a real rim chord.
    const edge=16.98*Math.cos(PI/24);
    for(let i=0;i<24;i++)b.pose([-9,0,-167],[0,(i+.5)*TAU/24,0],()=>{
      for(let j=-9;j<=9;j++){
        if(j)stripe(edge,82.862,j*.225,.296,.078,steel);
      }
      if(i%3)return;
      stripe(12.96,82.867,0,.62,.97,steel);
      stripe(12.96,82.883,0,.514,.844,iron);
      for(const s of [-1,1])for(const t of [-1,1])
        stripe(12.96+s*.207,82.899,t*.353,.071,.073,zinc);
    });
    for(const s of [-1,1])for(const t of [-1,1]){
      stripe(-9+s*7.69,82.888,-167+t*8.23,2.06,.312,cream);
      stripe(-9+s*8.56,82.888,-167+t*7.14,.312,1.91,cream);
    }
  });
  b.near(()=>{
    for(let j=0;j<48;j++){
      const a=j*TAU/48;
      b.pose([-9,0,-167],[0,a,0],()=>{
        box(15.15,82.868,0,.24,.081,1.45,j%2?cream:amber);
        if(j%2)return;
        // The steel apron drains into a segmented gutter behind the lamps.
        const edge=16.98*Math.cos(PI/24),span=2*16.98*Math.sin(PI/24);
        b.pose([0,0,0],[0,PI/24,0],()=>{
          box(edge,82.834,0,.39,.034,span,tire);
          for(const s of [-1,1])box(edge+s*.196,82.853,0,.049,.063,span,zinc);
          box(edge,82.858,0,.42,.065,.136,steel);
          box(12.88,82.837,0,7.72,.035,.062,0x272d2c);
        });
        box(17.77,76.05,0,.83,12.93,.86,0x74756c,2);
        box(17.51,82.23,0,1.48,.62,1.13,steel);
        rod([18.12,81.94,0],[17.93,80.42,0],.21,zinc);
        box(18.108,81.49,0,.216,.57,.453,iron);
        box(18.223,81.49,0,.047,.451,.327,grey);
        if(j===36)return;
        post(16.61,82.91,0,.459,.18,steel,0,8);
        post(16.61,83.12,0,.264,.31,0x76afa3,0,10,.71);
        for(const k of [-1,1])box(16.61,83.12,k*.294,.52,.36,.075,iron);
        if(j%4)return;
        post(10.82,82.88,0,.535,.12,0x323c3c,0,12);
        post(10.82,82.938,0,.371,.063,steel,0,8);
        box(10.82,82.99,0,.57,.092,.147,zinc);
      });
    }
  });
}

function security(b){
  const {box,post,rod}=b;
  const points=compound;
  let wire;
  for(let i=1;i<points.length;i++){
    const [x0,z0]=points[i-1],[x1,z1]=points[i];
    const n=Math.ceil(Math.hypot(x1-x0,z1-z0)/4.7);
    let prev;
    for(let j=0;j<=n;j++){
      const x=x0+(x1-x0)*j/n,z=z0+(z1-z0)*j/n,y=yAt(x,z);
      // Neighbouring runs share a single corner footing.
      if(!j&&i>1){prev=[x,y,z];continue}
      b.target('fence',y);
      box(x,y+1.29,z,.22,3.65,.22,iron);
      box(x,y+.08,z,.36,.76,.36,concrete);
      b.near(()=>{
        box(x,y+3.15,z,.292,.149,.292,zinc);
        box(x,y+.46,z,.314,.196,.313,steel);
        for(const h of [1.52,2.61])post(x,y+h,z,.189,.146,steel,0,6);
      });
      if(prev){
        const [u,h,v]=prev;
        b.near(()=>{
          // Welded perimeter panels with folded anti-climb extensions.
          const dx=x-u,dz=z-v,len=Math.hypot(dx,dz);
          const point=(t,lift,offset=0)=>[u+t*dx-offset*dz/len,h+t*(y-h)+lift,v+t*dz+offset*dx/len];
          // Clip both directions of the diamond weave to the raked rails.
          // Two-sided ribbons keep the cost below the old nine box pickets.
          const yaw=-Math.atan2(dz,dx);
          wire??=new T.PlaneGeometry(1,1);
          b.pose([u,h,v],[0,yaw,0],()=>{
            const rows=9,cols=Math.round(len/.25);
            for(const side of [-1,1]){
              for(let k=1-rows;k<cols;k++){
                const a=Math.max(0,k),c=Math.min(cols,k+rows);
                const lift=t=>.35+(y-h)*t/cols+2.26*(side>0?(t-k)/rows:1-(t-k)/rows);
                const l=lift(a),r=lift(c),w=(c-a)*len/cols;
                b.add(wire,[(a+c)*len/(2*cols),(l+r)/2,.024+side*.006],
                  [0,0,Math.atan2(r-l,w)],V(Math.hypot(w,r-l),.021,1),side>0?steel:0x606b6b);
              }
            }
            for(const t of [.136/len,1-.136/len])
              box(t*len,1.48+t*(y-h),.034,.078,2.29,.075,zinc);
          });
          rod(point(0,3.09),point(0,3.57,.45),.092,steel);
          if(j===n)rod(point(1,3.09),point(1,3.57,.45),.092,steel);
          for(const lift of [.18,.44])rod(point(0,3.09+lift,lift),point(1,3.09+lift,lift),.044,iron);
          if(j!==1)return;
          // Corner stays carry the pull of each run.
          rod(point(0,2.61,-.085),point(1,.35,-.085),.124,steel);
          b.pose(point(.5,1.62,.096),[0,yaw,0],()=>{
            for(const s of [-1,1]){
              box(.43*s,0,-.052,.064,.83,.088,iron);
              for(const h of [-.3,.3])box(.43*s,h,.078,.056,.056,.08,zinc);
            }
            box(0,0,0,1.14,.78,.086,cream);
            box(0,.236,.052,1.05,.209,.046,red);
            for(const h of [-.05,-.21])box(0,h,.052,.79,.076,.044,iron);
          });
        });
        for(const lift of [.35,1.52,2.61,3.05])rod([u,h+lift,v],[x,y+lift,z],lift>2?.096:.068,zinc);
        rod([u,h+.26,v],[x,y+2.66,z],.053,iron);
        rod([u,h+2.66,v],[x,y+.26,z],.053,iron);
      }
      prev=[x,y,z];
    }
  }
  b.target('gate',yAt(-6,-93));
  for(const x of [-11,-1]){
    const z=-93,y=yAt(x,z);
    post(x,y+1.7,z,.34,4.43,steel);
    box(x,y+3.65,z,.72,.43,.77,amber,6);
    for(const t of [1.73,2.22,2.71])post(x,y+t,z,.36,.24,amber);
  }
  b.near(()=>{
    for(const x of [-11,-1]){
      const y=yAt(x,-93);
      post(x,y-.42,-93,.94,1.42,concrete,2,8);
      post(x,y+.36,-93,.73,.18,iron,0,8);
      box(x,y+1.22,-93,1.08,1.46,1.17,0x636e67,1);
      box(x,y+2.01,-93,1.17,.13,1.29,zinc);
      box(x,y+1.35,-93.61,.87,.85,.11,navy);
      for(let j=0;j<5;j++)box(x,y+1.12+j*.11,-93.68,.72,.065,.11,grey);
      for(const k of [-1,1]){
        const z=-93+2.12*k,h=yAt(x,z);
        post(x,h+.61,z,.267,1.92,iron,0,10);
        for(const t of [.56,1.19])post(x,h+t,z,.281,.23,amber,0,10);
        post(x,h+1.59,z,.272,.11,zinc,0,10,.79);
      }
    }
  });
  const level=yAt(-6,-93)+2.21;
  box(-6,level,-93,10,.34,.23,white);
  for(let x=-10;x<0;x+=2)box(x,level,-93,.94,.36,.27,red);
  b.near(()=>{
    // Powered hinge, forked receiver and enclosed gear drive.
    box(-10.52,level,-93,.78,.68,.82,iron);
    for(const s of [-1,1]){
      const z=-93+s*.44;
      post(-10.52,level,z,.284,.125,zinc,0,10,1,[PI/2,0,0]);
      post(-10.52,level,z+s*.08,.134,.094,iron,0,6,1,[PI/2,0,0]);
      box(-1.44,level,-93+s*.21,.23,.62,.104,steel);
      box(-1.44,level+.28,-93+s*.21,.25,.105,.13,amber);
      // Edge reflectors and the pair of splice plates at midspan.
      box(-6,level,-93+s*.132,.58,.288,.047,zinc);
      for(const dx of [-.2,.2])for(const dy of [-.084,.084])
        box(-6+dx,level+dy,-93+s*.165,.056,.056,.038,iron);
      for(let x=-9;x<=-3;x+=2)box(x,level,-93+s*.12,.31,.096,.03,amber);
    }
    box(-1.44,level-.218,-93,.28,.105,.52,iron);
    box(-10.6,level-.52,-93,.57,.48,.73,drab,4);
    // Gate approach reader and weather hood on each cabinet.
    for(const x of [-11,-1]){
      const y=yAt(x,-93);
      box(x,y+1.7,-93.79,.65,.08,.31,steel);
      box(x,y+1.42,-93.765,.48,.49,.14,iron);
      box(x,y+1.5,-93.846,.36,.126,.04,glass,3);
      box(x,y+1.31,-93.846,.25,.05,.04,amber);
      for(const h of [3.45,3.88])box(x,y+h,-93,.816,.086,.852,iron);
      for(const dx of [-.365,.365])for(const dz of [-.39,.39])
        box(x+dx,y+3.65,-93+dz,.063,.44,.063,zinc);
    }
  });
}

// The listening station is small enough that its shadows can be evaluated
// on a patch of the elevation grid. The grid shares the land mesh diagonal.
function siteShadow(group,uniforms){
  const g=new T.BufferGeometry(),p=[],ix=[],side=17;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=(i-8)*25,z=(j-8)*25;
    p.push(x,yAt(x,z)+.093,z);
    if(i<side-1&&j<side-1){
      const a=side*j+i;
      ix.push(a,a+side,a+1,a+1,a+side,a+side+1);
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);
  const m=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetUnits:-2,
    vertexShader:`
      varying vec3 local,world;
      void main(){
        local=position;
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 local,world;
      uniform vec3 sun;
      uniform float storm,dishUp,mastUp,radarUp,hallUp,shedUp;
      float building(vec3 p,vec3 center,vec3 halfSize){
        vec3 d=p-center;
        vec3 inv=1./(sun+mix(vec3(-.0001),vec3(.0001),step(vec3(0.),sun)));
        vec3 h=abs(inv)*halfSize;
        vec3 lo=-d*inv-h,hi=-d*inv+h;
        float nearDist=max(0.,max(lo.x,max(lo.y,lo.z)));
        float farDist=min(hi.x,min(hi.y,hi.z));
        return smoothstep(-1.6,1.6,farDist-nearDist);
      }
      void main(){
        vec3 p=local;
        float shade=hallUp*building(p,vec3(-22.,75.,-48.),vec3(10.,11.,17.));
        shade=max(shade,shedUp*building(p,vec3(-56.,71.,1.),vec3(8.,8.,11.)));
        shade=max(shade,building(p,vec3(-35.,73.,-8.),vec3(11.,6.,19.)));
        shade=max(shade,building(p,vec3(0.,84.,0.),vec3(9.,9.,9.)));
        shade=max(shade,mastUp*building(p,vec3(18.,113.,-75.),vec3(1.6,34.,1.6))*.58);
        shade=max(shade,radarUp*building(p,vec3(35.,109.,-29.),vec3(6.,4.,6.))*.73);
        vec3 axis=normalize(vec3(-.81,.56,.21));
        vec3 v=p-vec3(-4.,106.,0.);
        float q=dot(sun,axis);
        float t=-dot(v,axis)/(q<0.?min(-.001,q):max(.001,q));
        float dish=(1.-smoothstep(20.,23.,length(v+t*sun)))*step(.0,t);
        shade=max(shade,dish*dishUp);
        float falloff=1.-smoothstep(1050.,1610.,distance(cameraPosition,world));
        falloff*=1.-smoothstep(159.,197.,max(abs(p.x),abs(p.z)));
        gl_FragColor=vec4(.011,.019,.031,shade*falloff*(.53-.39*storm));
      }`
  });
  const mesh=new T.Mesh(g,m);
  mesh.name='Station shadow';group.add(mesh);return mesh;
}

function signals(group,p,uniforms){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  const m=new T.ShaderMaterial({
    uniforms,...lampBlend,
    vertexShader:`
      uniform float clock,fog;
      varying float strength;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        strength=exp(-fog*length(p.xyz))*(.12+.88*smoothstep(.56,.95,cos(clock*4.1)));
        gl_PointSize=clamp(5.+3578./max(2.,length(p.xyz)),3.,23.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying float strength;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float r=dot(q,q);
        gl_FragColor=vec4(vec3(1.,.089,.013)*strength*(1.8*exp(-r*37.)+.28*exp(-r*7.)),1.-smoothstep(.15,.25,r));
      }`
  });
  const lights=new T.Points(g,m);
  lights.renderOrder=2;lights.name='Obstruction strobes';
  group.add(lights);return lights;
}

// Scatter loose hardware and buckle larger sheets around the impact.
// Preserve exact attribute slices only while a wreck exists. Base pieces
// supply the rubble contact volumes, so decorative trim stays inexpensive.
function wreck(t,down,origin){
  if(t.broken===down)return;
  t.broken=down;
  t.debris=down?fieldParts(origin):null;
  const bounds=new T.Box3(),point=V(),identity=new T.Matrix4();
  for(const range of t.ranges){
    const {first,end,attrs}=range;
    if(down)range.original={};
    for(const [key,attr] of Object.entries(attrs)){
      const start=first*attr.itemSize;
      if(down)range.original[key]=attr.array.slice(start,end*attr.itemSize);
      else attr.array.set(range.original[key],start);
      attr.needsUpdate=true;
    }
    if(!down){range.original=null;continue}
    const {position,color,finish,normal}=attrs;
    let start=first;
    for(const last of range.ends){
      bounds.makeEmpty();
      for(let i=start;i<last;i++)bounds.expandByPoint(point.fromBufferAttribute(position,i));
      const {x,y,z}=bounds.getCenter(point);
      const dx=x-t.x,dz=z-t.z;
      const h=Math.max(0,y-t.floor),width=bounds.max.x-x,depth=bounds.max.z-z;
      const wave=Math.sin(start*1.71),skew=Math.cos(start*.81);
      const drift=Math.min(3,h*.27)/Math.hypot(dx,dz,1);
      const u=x+dx*drift+.28*wave,v=z+dz*drift+.28*skew;
      const outside=t.kind==='fence'||t.kind==='gate'||(t.dish&&Math.hypot(u,v)>16)||
        (t.kind==='mast'&&Math.hypot(u-18,v+75)>5.42);
      const floor=outside?ground(X+u,Z+v):t.floor;
      const crush=Math.min(.45,1.7/(1+bounds.max.y-y))*(.67+.22*wave);
      const tilt=.32/(1+width+depth),sx=tilt*skew,sz=tilt*wave;
      const level=floor+(bounds.max.y-y)*crush+Math.abs(sx)*width+Math.abs(sz)*depth;
      bounds.makeEmpty();
      for(let i=start;i<last;i++){
        point.fromBufferAttribute(position,i);
        const a=point.x-x,b=point.z-z;
        point.set(u+a,level+(point.y-y)*crush+sx*a+sz*b,v+b);
        position.setXYZ(i,point.x,point.y,point.z);
        bounds.expandByPoint(point);
        point.fromBufferAttribute(normal,i);
        point.y/=crush;point.x-=point.y*sx;point.z-=point.y*sz;point.normalize();
        normal.setXYZ(i,point.x,point.y,point.z);
        point.fromBufferAttribute(color,i).multiplyScalar(.14+.07*wave).addScalar(.009);
        color.setXYZ(i,point.x,point.y,point.z);finish.setX(i,0);
      }
      if(!range.trim)t.debris.add({boundingBox:bounds.clone()},identity);
      start=last;
    }
  }
  if(t.attachment)t.attachment.visible=!down;
  if(t.shadow)t.shadow.value=down?0:1;
}

function assemble(mat){
  const origin=V(X,0,Z),fixed=fieldParts(origin),turning=fieldParts(V()),targets=[];
  const major=batch(mat,'Dish, mast and antenna tower',fixed,targets,origin);
  const detail=batch(mat,'Station, ramp and perimeter',fixed,targets,origin);
  const moving=batch(mat,'Surveillance radar',turning),bulbs=[];
  dish(major);mast(major,bulbs);
  const pivot=scanner(major,moving);
  const [reflector,tower,radar]=targets;
  reflector.dish=true;
  equipment(detail);security(detail);
  const rotor=V(...pivot).add(origin),a=V(),b=V(),history=[],tracedAt=new WeakMap();
  function sweep(start,end,r,weapons=false){
    let best=weapons?Infinity:fixed.hit(start,end,r),target;
    if(!radar.broken){
      a.copy(start).sub(rotor).applyAxisAngle(up,-site.angle);
      b.copy(end).sub(rotor).applyAxisAngle(up,-site.angle);
      const f=turning.hit(a,b,r);
      if(f<best){best=f;target=radar}
    }
    for(const t of targets){
      if(weapons&&t.broken)continue;
      const f=(t.debris||t.solid).hit(start,end,r);
      if(f<best){best=f;target=t}
    }
    if(!weapons)return best;
    if(!target)return null;
    const p=V().lerpVectors(start,end,best);
    p.kind=target.kind;
    if(target===radar)tracedAt.set(p,site.angle);
    return p;
  }
  const site={
    angle:scanAngle(0),hit:sweep,
    update(time){
      site.angle=scanAngle(time);
      for(const t of history)wreck(t,time>=t.when,origin);
    },
    strike(p,r,time,report){
      let count=0;
      // Keep an exact local contact on its traced assembly. A network
      // point has no prior trace and samples the sweep at impact time.
      a.copy(p).sub(rotor).applyAxisAngle(up,-(tracedAt.get(p)??scanAngle(time)));
      for(const t of targets){
        if(t.broken||t.when!=null)continue;
        if(t.solid.hit(p,p,r+.001)===Infinity&&(t!==radar||turning.hit(a,a,r+.001)===Infinity))continue;
        t.when=time;t.x=p.x-X;t.z=p.z-Z;history.push(t);
        wreck(t,true,origin);report?.(t.kind);count++;
      }
      return count;
    },
    reset(){
      for(const t of history){wreck(t,false,origin);t.when=null}
      history.length=0;site.angle=scanAngle(0);
    }
  };
  return {major,detail,moving,pivot,bulbs,site,reflector,tower,radar,buildings:targets.filter(t=>t.kind==='station')};
}
// Flight-only sessions can use the same placements without a material.
// In the game, all queries share the active station and its match clock.
let getStation,unregister;
const inRange=(a,b,r)=>boxHit(a,b,r,X-110,0,Z-210,X+90,180,Z+55)!==Infinity;
registerSolids('listening post',(a,b,r)=>{
  if(!inRange(a,b,r))return Infinity;
  if(!getStation){
    if(yAt(0,0)<1)return Infinity;
    const {site}=assemble(null);
    getStation=()=>site;
  }
  return getStation()?.hit(a,b,r)??Infinity;
});

export function outpost(landscape){
  const group=new T.Group();
  group.name='North headland listening post';group.position.set(X,0,Z);
  group.visible=false;landscape.add(group);
  const uniforms={
    sun:{value:V(-.83,.52,-.4).normalize()},sunlight:{value:new T.Color(1.14,1.03,.9)},
    ambient:{value:new T.Color(.38,.47,.59)},haze:{value:new T.Color(0xc6dded)},
    fog:{value:.00004},storm:{value:0},gold:{value:0},clock:{value:0}
  };
  let scannerRotor,small,shadow,tower,site,clock=0;
  function build(){
    if(site||yAt(0,0)<1)return site;
    const mat=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide});
    const built=assemble(mat);
    const {major,detail,moving,pivot,bulbs,reflector,radar,buildings}=built;
    site=built.site;
    for(const [key,t] of Object.entries({dishUp:reflector,mastUp:built.tower,radarUp:radar,hallUp:buildings[0],shedUp:buildings[1]})){
      t.shadow=uniforms[key]={value:1};
    }
    scannerRotor=moving.build();scannerRotor.position.set(...pivot);
    small=detail.build();
    tower=major.build();group.add(tower,small,scannerRotor);
    built.tower.attachment=signals(group,bulbs,uniforms);
    radar.attachment=scannerRotor;
    shadow=siteShadow(group,uniforms);
    site.update(clock);
    return site;
  }
  // Register before the first view. Only a nearby query or the camera
  // entering range pays the cost of building the station.
  unregister?.();
  getStation=build;
  unregister=onStrike({
    trace(a,b){
      if(!inRange(a,b,0))return null;
      return build()?.hit(a,b,0,true);
    },
    strike(p,r,time=0,store,report){
      if(!(r>=0)||!Number.isFinite(p.x+p.y+p.z+r+time)||!inRange(p,p,r))return 0;
      return build()?.strike(p,r,time,report)??0;
    },
    reset(){site?.reset();clock=0}
  });
  return (time,cam,w)=>{
    const p=cam.position,d=Math.hypot(p.x-X,p.y-104,p.z-Z);
    clock=time;
    site?.update(time);
    group.visible=d<15000;
    if(!group.visible||!build())return;
    const level=d<375?'close':d<1050?'near':d<3200?'base':'silhouette';
    for(const mesh of [tower,small,scannerRotor]){
      const g=mesh.geometry;
      g.setDrawRange(0,g.userData[level]);
    }
    small.visible=d<5900;
    shadow.visible=d<1810;
    scannerRotor.rotation.y=site.angle;
    uniforms.clock.value=time;
    for(const k of ['sun','sunlight','ambient','haze','fog','storm','gold']){
      if(w?.[k]!=null)uniforms[k].value=w[k];
    }
  };
}
