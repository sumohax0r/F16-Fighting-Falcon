// Positions are local to the recovery rig. The canopy uses the same four
// hard points as the articulated figure so the lines cannot leave its hands.
import * as T from './three.module.js';
import {createPlume} from './seat-plume.js';
import {seatSeconds,ignitionSeconds,burnoutSeconds} from './rescue-limits.js';
import {ejectionSeat} from './rescue-seat.js';
const {sin,cos,sqrt,max,min,abs,PI}=Math;
const tau=PI*2, sides=[-1,1];
const vec=(...p)=>new T.Vector3(...p);
const sat=x=>max(0,min(1,x));
const smooth=x=>(x=sat(x),x*x*(3-2*x));
const pairs=()=>[vec(),vec()];

// One skinned draw, with separate responses for the nylon, painted shell,
// visor, rubber seals and buckles. The seat can be culled after separation.
const suit=0x626a4f,nylon=0x555e44,web=0x303629,knot=0x867f58,olive=0x48503c,
  rubber=0x202322,slate=0x434948,steel=0x999f9d,white=0xe1e0ce,
  brass=0xb29559,amber=0xe9a92f,red=0xb33725,black=0x14191a;
const textile=[.86,.01],leather=[.59,.05],iron=[.34,.61],shell=[.33,.14],glass=[.115,.68];
const pow=(x,k)=>Math.sign(x)*abs(x)**k;
const padX=[.74,1,1,.74,-.74,-1,-1,-.74],padZ=[1,.74,-.74,-1,-1,-.74,.74,1];
const padY=[-.5,-.37,.37,.5];
function material(){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
  mat.userData.burn={value:0};
  mat.customProgramCacheKey=()=>'rescue-suit';
  mat.onBeforeCompile=s=>{
    s.uniforms.seatBurn=mat.userData.burn;
    const varyings='varying vec2 reflectance; varying vec2 weave; varying float bounce;\n';
    s.vertexShader=varyings+'attribute vec2 finish; uniform float seatBurn;\n'+s.vertexShader
      .replace('#include <color_vertex>',`
        #include <color_vertex>
        reflectance=finish;
        // Diagonal weave in bind space stays attached as the sleeve bends.
        weave=vec2(dot(position,vec3(620.,927.,771.)),dot(position,vec3(1089.,-555.,935.)));
      `)
      .replace('#include <project_vertex>',`
        #include <project_vertex>
        // Warm reflected light from the nearer exhaust, evaluated on
        // articulated vertices during the launch without a scene light.
        bounce=0.;
        if(seatBurn>0.){
          vec3 toward=vec3(.135*sign(transformed.x),.36,-.074)-transformed;
          float d2=dot(toward,toward)+.001;
          float incidence=dot(normalize(transformedNormal),mat3(modelViewMatrix)*toward)*inversesqrt(d2);
          bounce=seatBurn*(.19+max(0.,incidence))/(.52+11.*d2);
        }
      `);
    s.fragmentShader=varyings+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        // Fade each thread direction independently below screen resolution.
        vec2 thread=(1.-smoothstep(vec2(.68),vec2(3.1),fwidth(weave)))*sin(weave);
        diffuseColor.rgb*=1.+smoothstep(.78,.86,reflectance.x)*dot(thread,vec2(.105,.068));
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=reflectance.x;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=reflectance.y;')
      .replace('#include <opaque_fragment>',`
        vec3 view=normalize(vViewPosition);
        float rim=1.-clamp(dot(normal,view),0.,1.);
        rim*=rim;
        // Soft sky glints keep the hardware legible against the ground.
        outgoingLight+=vec3(.61,.79,1.)*(rim*(.028+.084*reflectance.y)+.12*diffuseColor.rgb);
        outgoingLight+=bounce*vec3(1.,.38,.09)*(.13+.43*reflectance.y+1.7*diffuseColor.rgb);
        // Curved smoked visor. The sky reflection follows the pilot's head.
        if(reflectance.x<.15){
          vec3 ray=inverseTransformDirection(reflect(-view,normal),viewMatrix);
          float sky=smoothstep(-.07,.19,ray.y);
          vec3 tint=mix(vec3(.032,.059,.084),vec3(.20,.13,.064),sky);
          outgoingLight+=tint*(.07+.18*sky+rim+.21*exp(-14.*abs(ray.y-.04)));
        }
        #include <opaque_fragment>
      `);
  };
  return mat;
}

function tailor(){
  const p=[],rgb=[],idx=[],finish=[],bones=[],joint=[],weights=[];
  const c=new T.Color();
  let bone=0,mixed=0,blend=0;
  function part(name){
    const b=new T.Bone();b.name=name;
    mixed=bone=bones.push(b)-1;blend=0;
    return b;
  }
  function vertex(x,y,z,gain,mat){
    p.push(x,y,z);rgb.push(c.r*gain,c.g*gain,c.b*gain);
    finish.push(mat[0],mat[1]);
    if(bones.length){
      joint.push(bone,mixed,0,0);
      const w=Math.round(blend*65535);
      weights.push(65535-w,w,0,0);
    }
  }
  function surface(color,mat,n,rows,point,wrap=true){
    c.setHex(color);
    for(let i=0;i<rows;i++){
      for(let k=0;k<n;k++){
        const j=p.length/3,h=!k?j+n-1:j-1;
        point(i,k,k/(wrap?n:n-1),mat);
        if(i&&(wrap||k))idx.push(h-n,h,j,j,j-n,h-n);
      }
    }
  }
  // Transverse patterns, with pinched fabric where a web or cuff bears
  // against the garment. Rows are [height, halfWidth, halfDepth, z, x, profile].
  function loft(color,rows,n=12,mat=textile,crease=0){
    surface(color,mat,n,rows.length,(i,k,u)=>{
      const [y,w,d,z=0,x=0,e=.86]=rows[i],a=u*tau;
      const fold=crease*min(1,w*100,d*100)*(.61*sin(127*y+3*sin(2*a))+.41*cos(192*y-3*cos(3*a)));
      const gain=.95+.225*fold+.042*cos(4*a+i)+(i===0||i===rows.length-1?-.31:0);
      vertex(x+(w+.005*fold)*pow(sin(a),e),y,z+(d+.004*fold)*pow(cos(a),e),gain,mat);
    });
  }
  function pad(col,x,y,z,w,h,d,mat=textile){
    // Chamfered rectangular pads, with closed ends instead of pinched
    // rings. Leave a narrow bevel along the broad faces to catch light.
    const start=p.length/3;
    surface(col,mat,8,4,(i,k)=>{
      const edge=i===0||i===3,f=edge?.88:1;
      vertex(x+w*.5*f*padX[k],y+h*padY[i],z+d*.5*f*padZ[k],edge?(i?1.06:.65):.95,mat);
    });
    for(let k=1;k<7;k++){
      idx.push(start,start+k,start+k+1,start+24,start+25+k,start+24+k);
    }
  }
  // Continuous sweeps around guide curves. Carry the local transverse
  // frame around each bend to avoid rolling a flat strap upside down.
  function tube(col,path,radius,mat=leather,n=7,axis,ratio=1){
    const points=path.map(a=>vec(...a)),dir=vec(),side=axis?vec(...axis):vec(1,0,0),cross=vec();
    let r=radius;
    surface(col,mat,n,path.length,(i,k,u)=>{
      const a=u*tau,q=points[i];
      if(!k){
        if(typeof radius==='function')r=radius(i);
        dir.subVectors(points[min(i+1,path.length-1)],points[max(0,i-1)]).normalize();
        if(abs(side.dot(dir))>.995)abs(dir.y)>.95?side.set(1,0,0):side.set(0,1,0);
        cross.crossVectors(dir,side).normalize();
        side.crossVectors(cross,dir).normalize();
      }
      const x=cos(a)*r,y=sin(a)*r*ratio;
      vertex(q.x+x*side.x+y*cross.x,q.y+x*side.y+y*cross.y,q.z+x*side.z+y*cross.z,
        ratio<.45?.74+.29*abs(sin(a)):1,mat);
    });
  }
  const strap=(col,path,w,axis)=>tube(col,path,w/2,textile,8,axis,.14);
  function disc(col,x,y,z,w,h,mat=iron){
    const a=[x,y,z],b=[x,y,z+h*.1],d=[x,y,z+h*.88],e=[x,y,z+h];
    tube(col,[a,b,d,e],i=>i===3?.00005:w*(i?.98:.91),mat,12);
  }
  function mesh(name){
    const g=new T.BufferGeometry();
    for(const [label,a,size] of [['position',p,3],['color',rgb,3],['finish',finish,2]])
      g.setAttribute(label,new T.Float32BufferAttribute(a,size));
    g.setIndex(idx);g.computeVertexNormals();
    let result;
    if(bones.length){
      // This skeleton fits in one byte per index. Complementary integer
      // weights still sum to one when the GPU expands them.
      g.setAttribute('skinIndex',new T.Uint8BufferAttribute(joint,4));
      g.setAttribute('skinWeight',new T.Uint16BufferAttribute(weights,4,true));
      result=new T.SkinnedMesh(g,material());
      result.add(...bones);
      result.bind(new T.Skeleton(bones));
    }else result=new T.Mesh(g,material());
    result.name=name;result.frustumCulled=false;
    return result;
  }
  return {part,loft,pad,tube,strap,disc,surface,vertex,mesh,
    mix(other,w,base){
      if(base)bone=bones.indexOf(base);
      mixed=bones.indexOf(other);blend=w;
    }};
}

// Keep pack, life preserver and riser anchors together as the torso banks.
function vest(g){
  const {loft,pad,strap,disc,tube}=g;
  const chest=g.part('Survival vest');
  loft(suit,[[.812,.008,.008],[.82,.135,.108],[.883,.194,.144],[.938,.199,.146],
    [.989,.179,.132],[1.018,.165,.127],[1.06,.18,.138],[1.087,.174,.134],[1.116,.186,.141],
    [1.18,.182,.135],[1.307,.212,.153],[1.372,.226,.15],[1.423,.232,.132],
    [1.461,.205,.121],[1.489,.114,.105],[1.491,.015,.011]],18,textile,.77);
  loft(web,[[.971,.173,.124],[.978,.191,.147],[1.027,.184,.143],[1.029,.16,.121]],18);
  loft(rubber,[[1.455,.139,.129],[1.478,.131,.119],[1.53,.111,.117],[1.59,.104,.108],[1.597,.01,.01]],16,leather);
  // Center zip and map pocket stay underneath the Y harness.
  strap(web,[[0,1.155,-.154],[0,1.315,-.161],[0,1.415,-.155],[0,1.48,-.128]],.021);
  strap(knot,[[0,1.155,-.156],[0,1.315,-.163],[0,1.415,-.157],[0,1.48,-.13]],.005);
  pad(brass,0,1.4,-.159,.015,.036,.006,iron);
  pad(olive,.062,1.316,-.148,.084,.127,.025);
  pad(web,.062,1.351,-.16,.081,.032,.005);
  pad(0xc5b781,.061,1.351,-.164,.053,.007,.003);
  // Survival pack with an overlapping flap and compressing cinches.
  pad(web,0,1.247,.177,.362,.484,.158);
  pad(olive,0,1.243,.237,.329,.388,.093);
  pad(0x787b57,0,1.321,.259,.331,.183,.076);
  pad(web,0,1.261,.294,.305,.019,.014);
  pad(rubber,0,1.35,.299,.136,.05,.007);
  pad(white,0,1.354,.303,.096,.017,.004);
  pad(amber,0,1.336,.304,.062,.005,.003);
  // Tensioned flaps on the lower pack converge at the closure pin.
  // Pin, loop and cover share the torso bone through the freefall arch.
  for(const s of sides){
    strap(olive,[[.104*s,1.226,.284],[.066*s,1.21,.29],[.026*s,1.164,.292],
      [.086*s,1.101,.285]],.036);
    tube(knot,[[.1*s,1.219,.287],[.066*s,1.206,.294],[.026*s,1.162,.296],
      [.082*s,1.105,.289]],.002,textile,4);
  }
  pad(web,0,1.165,.294,.076,.081,.012);
  disc(steel,0,1.166,.3,.021,.006);
  disc(black,0,1.166,.306,.012,.002,leather);
  tube(knot,[[-.006,1.166,.308],[-.005,1.156,.319],[.004,1.157,.321],[.007,1.168,.307]],.003,textile,5);
  tube(brass,[[-.045,1.142,.303],[-.022,1.151,.312],[0,1.164,.314],
    [.021,1.188,.31],[.024,1.197,.309],[.016,1.2,.309],[.012,1.193,.31],[.021,1.188,.31]],.003,iron,6);
  strap(web,[[.019,1.195,.305],[.024,1.217,.308],[.067,1.25,.299]],.014);
  for(const s of sides){
    const x=s*.122;
    strap(web,[[x,1.447,.23],[x,1.403,.292],[x,1.369,.30],[x,1.264,.302],
      [x,1.211,.289],[x,1.105,.284],[x,1.047,.246],[x,1.034,.177]],.033);
    pad(slate,x,1.18,.29,.048,.058,.023,leather);
    pad(knot,x,1.18,.303,.026,.038,.008);
    // Compression strap feeds through a ladder lock and folds back
    // into its keeper. Binding follows the edge of the pack flap.
    for(const y of [1.166,1.183,1.199])
      tube(steel,[[x-.02,y,.3],[x-.017,y,.309],[x+.017,y,.309],[x+.02,y,.3]],.003,iron,6);
    strap(knot,[[x,1.164,.308],[x,1.145,.3],[x,1.113,.29],[x,1.09,.283]],.024);
    pad(web,x,1.118,.289,.04,.014,.013);
    tube(olive,[[.16*s,1.389,.287],[.16*s,1.265,.288],[.148*s,1.239,.29],
      [.086*s,1.233,.295],[0,1.232,.296]],.004,textile,6);
    strap(web,[[x,1.102,.252],[x,1.046,.226],[.144*s,1.008,.137],
      [.156*s,.973,.109],[.101*s,.894,.132],[.059*s,.849,.11]],.049);
    tube(rubber,[[.153*s,1.086,.25],[.166*s,1.154,.266],[.169*s,1.276,.275],
      [.165*s,1.37,.281],[.152*s,1.404,.269],[.132*s,1.423,.232]],.005,leather);
    // Inflatable collar, load-bearing harness, adjuster and belt pouch.
    tube(0x7b805a,[[.1*s,1.442,.125],[.143*s,1.485,.066],[.157*s,1.49,-.055],
      [.146*s,1.425,-.12],[.131*s,1.346,-.147],[.125*s,1.29,-.145],
      [.123*s,1.272,-.135]],i=>i===6?.008:.054,textile,10);
    const route=[[.139*s,1.076,.207],[.155*s,1.417,.182],[.161*s,1.515,.112],
      [.16*s,1.543,.03],[.16*s,1.534,-.069],[.154*s,1.461,-.166],
      [.126*s,1.338,-.201],[.095*s,1.221,-.164],[.027*s,1.139,-.159]];
    strap(web,route,.062);
    strap(knot,route.slice(5).map(([x,y,z])=>[x,y,z-.007]),.032);
    pad(steel,.135*s,1.376,-.199,.066,.04,.022,iron);
    pad(web,.17*s,1.47,.135,.075,.076,.067);
    pad(olive,.124*s,1.232,-.131,.088,.167,.065);
    strap(web,[[.173*s,1.136,-.099],[.177*s,1.158,-.144],[.151*s,1.251,-.173],[.137*s,1.334,-.181]],.029);
    pad(web,.135*s,1.376,-.211,.038,.028,.005);
    tube(brass,[[.111*s,1.376,-.208],[.117*s,1.376,-.216],
      [.153*s,1.376,-.216],[.158*s,1.376,-.208]],.004,iron,6);
    for(const edge of sides){
      tube(olive,route.slice(5).map(([x,y,z])=>[x+edge*.021,y,z-.005]),.002,textile,5);
    }
    pad(steel,.166*s,1.482,-.136,.056,.05,.039,iron);
    disc(rubber,.166*s,1.483,-.154,.014,-.009);
    strap(web,[[0,1.129,-.163],[s*.105,1.063,-.16],[s*.162,.981,-.121],
      [s*.155,.911,-.109],[s*.128,.85,-.088]],.051);
    pad(nylon,.167*s,1.053,-.062,.092,.149,.18);
    pad(olive,.17*s,1.095,-.144,.087,.064,.036);
    disc(brass,.17*s,1.079,-.164,.007,-.004);
  }
  pad(web,0,1.146,-.155,.122,.089,.022,leather);
  disc(steel,0,1.146,-.16,.042,-.025);
  disc(slate,0,1.146,-.183,.029,-.008);
  pad(brass,0,1.146,-.191,.019,.046,.005,iron);
  pad(rubber,-.143,1.175,-.143,.079,.105,.048,leather);
  disc(steel,-.143,1.185,-.163,.028,-.02);
  strap(red,[[.134,1.273,-.162],[.157,1.26,-.187],[.163,1.194,-.177],[.153,1.188,-.168]],.028);
  disc(brass,.152,1.259,-.185,.006,-.003);
  // Hinge each release lever at the rigid shoulder socket. The free
  // ends of the fabric pull tabs flex independently of the metal.
  for(const s of sides)disc(steel,.166*s,1.483,-.162,.009,-.006);
  const releases=sides.map(s=>{
    const x=.166*s,y=1.483,z=-.166,side=s<0?'Left ':'Right ';
    const lever=g.part(side+'riser latch');
    tube(steel,[[x,y,z],[x+.018*s,y+.005,z],[x+.025*s,y+.039,z+.005],
      [x+.018*s,y+.053,z+.012],[x-.012*s,y+.053,z+.012],
      [x-.019*s,y+.04,z+.005],[x-.015*s,y+.016,z]],.005,iron,7);
    pad(red,x+.022*s,y+.026,z+.002,.016,.029,.016,leather);
    const tab=g.part(side+'release tab');
    const pin=vec(x+.024*s,y+.022,z-.004);
    strap(red,[pin.toArray(),[x+.044*s,y+.017,z-.004],[x+.059*s,y+.004,z+.004],
      [x+.049*s,y-.022,z+.009],[x+.031*s,y-.032,z+.012]],.014,[0,1,0]);
    return {lever,tab,pin,hinge:vec(x,y,z)};
  });
  return {chest,releases};
}

function helmet(g,chest){
  const {loft,pad,disc,tube,strap,surface,vertex}=g;
  const head=g.part('Helmet');
  // A dark padded liner closes the aperture below the shield. The shell
  // clears the headbox at the back and rises sharply over the temples.
  loft(rubber,[[1.526,.04,.049,-.025],[1.547,.079,.092,-.024],
    [1.571,.096,.113,-.021],[1.616,.109,.129,-.016],[1.67,.115,.138,-.009],
    [1.729,.113,.134,-.008],[1.767,.083,.096],[1.78,.011,.011]],18,leather);
  function crown(a,t,lift=0){
    const co=cos(a),bottom=1.559+.031*max(0,-co)+.174*smooth((co-.19)/.39);
    const y=bottom+(1.828-bottom)*sin(t*1.565);
    const cap=sqrt(max(0,1-sat((y-1.706)/.122)**2));
    return [(.126*cap+lift)*pow(sin(a),.91),y,.002-((co>0?.151:.128)*cap+lift)*pow(co,.95)];
  }
  surface(0xa4aeae,shell,32,12,(i,k,u)=>vertex(...crown(u*tau,i/11),i?.86+.018*i:.53,shell));
  tube(black,Array.from({length:33},(_,k)=>crown(k*tau/32,0,.001)),.005,leather,6);
  // Roll the opaque visor into the bridge of the oxygen mask, leaving a
  // slim rubber edge and a shallow brow shield above the lens.
  function lens(u,v){
    const a=u*2-1,m=abs(a),curve=sin(v*PI),theta=a*1.387;
    const bottom=1.602+.056*Math.exp(-24*a*a)+.072*m**3.8,top=1.742-.028*m**3;
    return [(.14+.005*curve-.017*(1-v)**2)*sin(theta),bottom+(top-bottom)*v,
      -.037-(.141+.012*curve)*cos(theta)];
  }
  surface(0x151d22,glass,27,9,(i,k,u)=>vertex(...lens(u,i/8),.73+.05*i,glass),false);
  for(const v of [0,1])
    tube(black,Array.from({length:27},(_,k)=>lens(k/26,v)),v?.006:.0045,leather,6);
  surface(0x879596,shell,27,5,(i,k,u)=>{
    const [x,y,z]=lens(u,1),v=i/4;
    vertex(x*(1-.155*v),y+.004+.052*v,z-.006+.067*v*v,i?1:.71,shell);
  },false);
  pad(slate,0,1.751,-.185,.032,.037,.012,leather);
  pad(steel,0,1.752,-.192,.022,.012,.004,iron);
  for(const s of sides){
    loft(0x899394,[[1.558,.006,.025,.004,.109*s],[1.57,.017,.055,.004,.114*s],
      [1.595,.024,.07,.002,.117*s,.66],[1.636,.023,.076,-.004,.12*s,.71],
      [1.668,.02,.07,-.011,.119*s],[1.692,.014,.054,-.012,.115*s],
      [1.705,.004,.034,-.016,.111*s]],12,shell);
    tube(black,[[.135*s,1.672,-.064],[.144*s,1.692,-.042],[.14*s,1.711,-.016]],.014,leather,9);
    tube(steel,[[.118*s,1.697,-.047],[.154*s,1.697,-.047],[.158*s,1.697,-.047]],
      i=>i===2?.001:.013,iron,10,[0,1,0]);
    // Reflective tape follows the compound curvature of the shell.
    // Carry it over the crown at constant width, with a bound edge.
    surface(white,shell,5,10,(i,k,u)=>{
      const t=.154+.079*i,a=.36+.036*i;
      const da=(u-.5)*.199/max(.24,cos(t*1.565));
      const [x,y,z]=crown(PI+s*(a+da),t,.0026);
      vertex(x,y+.002*t,z,k===0||k===4?.37:1,shell);
    },false);
    // Stepped ear cup and the channel for the mask strap.
    const ear=[.135,.143,.146,.147];
    tube(slate,ear.map(x=>[s*x,1.639,-.006]),i=>[.036,.037,.032,.001][i],leather,12,[0,1,0],.92);
    tube(black,[[s*.147,1.639,-.006],[s*.149,1.639,-.006],[s*.15,1.639,-.006]],
      i=>i===2?.0001:.022,leather,10,[0,1,0]);
    tube(steel,[[s*.148,1.639,-.006],[s*.152,1.639,-.006],[s*.153,1.639,-.006]],
      i=>i===2?.0001:.01,iron,6,[0,1,0]);
    strap(olive,[[.14*s,1.61,.025],[.137*s,1.609,-.059],[.114*s,1.595,-.107],
      [.052*s,1.59,-.155]],.029,[0,1,0]);
    pad(steel,.109*s,1.593,-.119,.028,.034,.019,iron);
  }
  pad(slate,0,1.652,.129,.084,.031,.009,leather);
  pad(white,0,1.653,.135,.065,.01,.004);
  loft(0x414946,[[1.534,.001,.001,-.118],[1.542,.043,.042,-.133],
    [1.564,.064,.05,-.144],[1.601,.068,.046,-.151],
    [1.636,.043,.029,-.166],[1.658,.019,.018,-.174],[1.66,.001,.001,-.17]],14,leather);
  disc(rubber,0,1.59,-.194,.027,-.014);
  disc(slate,0,1.59,-.207,.018,-.004);
  // Recessed side valves, molded face seal and a slotted exhale grille.
  for(const s of sides){
    tube(rubber,[[0,1.65,-.191],[.03*s,1.641,-.187],[.056*s,1.61,-.18],
      [.067*s,1.583,-.155],[.049*s,1.55,-.167],[0,1.544,-.178]],.004,leather,6);
    disc(slate,.043*s,1.59,-.178,.015,-.014);
    disc(black,.043*s,1.59,-.191,.01,-.003,leather);
    disc(steel,.043*s,1.59,-.194,.004,-.002);
    // Bayonet strap keeper and the two side rails of the visor track.
    disc(brass,.109*s,1.593,-.127,.006,-.004);
    for(const d of [-.009,.009])
      tube(slate,[[.137*s,1.68+d,-.064],[.157*s,1.696+d,-.034],
        [.148*s,1.711+d,.004],[.133*s,1.72+d,.032]],.003,iron,6);
  }
  for(let i=-2;i<=2;i++){
    const w=.015-.0015*i*i;
    tube(black,[[-w,1.59+.005*i,-.211],[w,1.59+.005*i,-.211]],.0017,leather,5);
  }
  // The corrugated oxygen hose interpolates between the helmet and chest
  // bones, keeping the connection seated when the pilot looks into a turn.
  const start=vec(-.012,1.564,-.176),end=vec(-.143,1.185,-.168);
  // A thinner comms lead drops from the ear cup to the shoulder.
  const lead=[[.13,1.633,.022],[.148,1.622,.043],[.151,1.589,.058],[.158,1.542,.073],
    [.178,1.517,.108],[.192,1.484,.135]];
  tube(black,lead,i=>{
    g.mix(chest,smooth(i/(lead.length-1)));
    return i===0||i===lead.length-1?.009:.0045;
  },leather,6);
  const path=new T.CatmullRomCurve3([start,vec(-.02,1.522,-.218),
    vec(-.047,1.392,-.25),vec(-.085,1.25,-.229),vec(-.134,1.18,-.199),end]).getPoints(56);
  tube(rubber,path.map(v=>v.toArray()),i=>{
    g.mix(chest,smooth(i/56));
    return i%2?.015:.02;
  },leather,9);
  g.mix(chest,0);
  return head;
}

// All grip coordinates are relative to the centre of the 28 mm toggle.
// The hand points along +Y. Individual fingertips curl back towards the
// palm, and the three shared flexion axes straighten in sequence on exit.
const baseJoint=vec(0,.014,.03),middleJoint=vec(0,.035,.006),
  tipJoint=vec(0,.018,-.026),thumbJoint=vec(0,-.045,.012);
function glove(g,s,side){
  const {part,loft,tube,strap}=g;
  const proximal=part(side+'knuckles'),fingers=part(side+'fingers'),tips=part(side+'fingertips');
  const thumb=part(side+'thumb'),hand=part(side+'glove');
  const hide=0x373e33,reinforcement=0x272d27;
  // Continuous gauntlet, thenar pad and arched palm. Flatten the heel
  // against the grip and let the pinky edge taper into the wrist.
  loft(hide,[[-.097,.031,.027],[-.09,.038,.032],[-.079,.04,.033],
    [-.071,.038,.03,.002],[-.06,.041,.029,.006,-.002*s],
    [-.045,.047,.029,.012,-.004*s],[-.029,.048,.023,.021,-.003*s,.74],
    [-.012,.047,.018,.03,0,.67],[.005,.046,.016,.033,0,.64],
    [.014,.043,.013,.032,0,.61],[.021,.034,.006,.031],[.022,.001,.001,.031]],14,leather);
  loft(reinforcement,[[-.084,.041,.034],[-.081,.043,.036],
    [-.069,.042,.033,.002],[-.067,.039,.031,.002]],12,leather);
  // Stitched back panel curves across the four metacarpals.
  for(const b of sides){
    tube(olive,[[b*.024,-.065,.026],[b*.029,-.044,.035],
      [b*.033,-.024,.04],[b*.032,.003,.044],[b*.018,.009,.048]],.0019,leather,5);
  }
  // Joint radii swell through the knuckles, narrowing over each flexion
  // crease. Separate lengths keep the fingers staggered even when open.
  for(let i=0;i<4;i++){
    const x=(i-1.5)*s*.022,reach=[.001,.005,0,-.009][i],width=[1,1.05,.99,.89][i];
    const path=[[x,.003,.032],[x,.011,.032],[x,.022,.029],
      [x,.031,.018],[x,.039,.002],[x,.033,-.012],[x,.025,-.021],
      [x,.018,-.029],[x,.006,-.029],[x,-.004-reach,-.027],
      [x,-.01-reach,-.024],[x,-.012-reach,-.022]];
    const radius=[.011,.012,.011,.0105,.0118,.0101,.0098,.0106,.0095,.0094,.007,.0003];
    tube(hide,path,j=>{
      if(j<3)g.mix(proximal,j*.5,hand);
      else if(j<6)g.mix(fingers,(j-3)*.5,proximal);
      else g.mix(tips,min(1,(j-6)*.5),fingers);
      return radius[j]*width;
    },leather,8);
  }
  tube(olive,[[-s*.023,-.056,.013],[-s*.036,-.044,.003],
    [-s*.045,-.033,-.009],[-s*.046,-.022,-.025],[-s*.04,-.014,-.038],
    [-s*.027,-.006,-.043],[-s*.016,.003,-.041],[-s*.012,.007,-.04]],i=>{
      g.mix(thumb,min(1,i*.5),hand);
      return [.014,.019,.018,.016,.015,.013,.011,.001][i];
    },leather,9);
  const toggle=part(side+'brake toggle');
  tube(amber,[[-.078,0,0],[-.074,0,0],[.074,0,0],[.078,0,0]],i=>i%3?.014:.003,leather,8,[0,1,0]);
  strap(amber,[[-.067,.003,0],[-.062,.037,0],[0,.084,0],[.062,.037,0],[.067,.003,0]],.018,[0,0,1]);
  return {hand,proximal,fingers,tips,thumb,toggle};
}

function limbs(g,s){
  const {part,loft,tube,pad,strap}=g,side=s<0?'Left ':'Right ';
  const thigh=part(side+'thigh');
  loft(suit,[[.086,.01,.01],[.069,.077,.078],[.016,.091,.108],
    [-.048,.095,.114],[-.082,.089,.105],[-.12,.093,.105],[-.178,.099,.115],
    [-.241,.088,.102],[-.293,.091,.101],[-.323,.079,.089],[-.341,.083,.093],
    [-.387,.073,.076],[-.439,.066,.065],[-.466,.011,.01]],13,textile,.86);
  loft(web,[[-.061,.09,.108],[-.067,.098,.116],[-.115,.096,.113],[-.118,.089,.103]],14);
  pad(olive,.084*s,-.231,-.02,.068,.185,.143);
  pad(0x787c5b,.11*s,-.178,-.02,.032,.066,.137);
  tube(olive,[[.119*s,-.152,-.082],[.126*s,-.201,-.078],[.127*s,-.206,-.02],
    [.126*s,-.201,.038],[.119*s,-.152,.042]],.003,textile,6);
  tube(web,[[.111*s,-.212,.023],[.119*s,-.22,.023],[.119*s,-.297,.023],
    [.11*s,-.306,.023]],.004,leather,6);
  strap(knot,[[.12*s,-.224,.023],[.13*s,-.235,.026],[.127*s,-.255,.028]],.012,[0,0,1]);
  strap(knot,[[.122*s,-.185,-.044],[.117*s,-.221,-.044],[.114*s,-.289,-.044]],.018,[0,0,1]);
  const shin=part(side+'shin');
  loft(nylon,[[.073,.004,.004],[.057,.058,.067],[.01,.076,.084],
    [-.048,.072,.078],[-.067,.067,.075],[-.109,.071,.084,.012],[-.149,.073,.077,.011],
    [-.173,.068,.072,.011],[-.204,.067,.071],[-.23,.059,.065],
    [-.24,.063,.065],[-.25,.058,.062],[-.266,.066,.067],[-.287,.049,.05],[-.31,.001,.001]],12,textile,.97);
  loft(web,[[-.032,.074,.08],[-.041,.077,.082],[-.074,.074,.079],[-.079,.069,.075]],12);
  pad(web,0,-.021,-.061,.13,.163,.077);
  pad(olive,0,-.011,-.083,.109,.118,.046,leather);
  for(const h of sides){
    tube(nylon,[[.044*h,.033,-.101],[.05*h,.019,-.105],[.049*h,-.036,-.105],
      [.036*h,-.06,-.105],[0,-.063,-.106]],.004,leather,6);
    g.disc(slate,.045*h,-.017,-.103,.006,-.006);
  }
  const boot=part(side+'boot');
  loft(rubber,[[-.067,.06,.142,-.058,0,.59],[-.034,.065,.143,-.058,0,.6],
    [.004,.064,.136,-.056],[.019,.061,.115,-.032],[.05,.06,.088,-.011],
    [.103,.058,.071],[.133,.068,.071],[.154,.066,.068],[.159,.019,.021]],12,leather);
  loft(black,[[-.096,.001,.001],[-.095,.066,.145,-.059,0,.57],
    [-.063,.068,.148,-.059,0,.57],[-.055,.057,.13,-.059,0,.57]],12,leather);
  // Seen heel-first in freefall. Cut a central drainage channel through
  // the shallow chevrons, keeping the tread flush at ground contact.
  for(let i=0;i<9;i++){
    const z=-.177+.029*i;
    for(const h of sides){
      const w=h*(.052-.011*(abs(4-i)/4)**2);
      tube(0x343736,[[h*.007,-.091,z],[w*.75,-.091,z-.009],[w,-.091,z-.009]],
        .009,leather,6,[0,0,1],.65);
    }
  }
  for(let j=0;j<4;j++){
    const y=.038+.024*j,z=-.111+.011*j;
    tube(slate,[[-.043,y,z+.027],[0,y+.008,z],[.043,y,z+.027]],.004,leather,4, [0,1,0]);
  }
  loft(black,[[.095,.059,.073],[.101,.069,.079],[.139,.073,.081],[.149,.068,.072]],12,leather);
  const arm=part(side+'sleeve');
  loft(suit,[[.075,.002,.002],[.068,.05,.049],[.031,.074,.083],
    [-.015,.087,.094],[-.051,.086,.09],[-.087,.081,.086],[-.128,.072,.082],
    [-.186,.074,.079],[-.201,.079,.08],[-.214,.068,.071],[-.232,.074,.076],[-.246,.065,.069],
    [-.279,.063,.067],[-.32,.058,.06],[-.342,.022,.021]],14,textile,1.03);
  pad(olive,.071*s,-.131,0,.041,.143,.124);
  pad(web,.088*s,-.126,0,.018,.095,.091);
  const badge=s>0?0xca8a50:knot;
  pad(badge,.097*s,-.122,0,.011,.071,.068);
  strap(web,[[.104*s,-.121,-.031],[.105*s,-.111,0],[.104*s,-.121,.031]],.012,[0,1,0]);
  strap(web,[[.104*s,-.14,-.031],[.105*s,-.13,0],[.104*s,-.14,.031]],.012,[0,1,0]);
  const forearm=part(side+'cuff');
  // Offset the elbow point and the outer muscle belly. Gather the folds
  // against the narrow keeper band just above the glove.
  loft(suit,[[.061,.012,.012],[.046,.044,.043,.01],[.013,.062,.063,.008],
    [-.048,.07,.066,.003,.006*s],[-.081,.065,.066,.001,.007*s],
    [-.099,.068,.066,0,.006*s],[-.142,.059,.059,-.003,.005*s],
    [-.166,.059,.053,-.004,.004*s],[-.18,.055,.054,-.004,.003*s],
    [-.191,.062,.056,-.003],[-.207,.052,.049],[-.218,.047,.047],
    [-.234,.048,.046],[-.266,.039,.038],[-.279,.035,.033],[-.29,.01,.01]],12,textile,1.11);
  loft(web,[[-.198,.043,.046],[-.208,.056,.055],[-.235,.05,.05],[-.241,.044,.045]],12);
  loft(rubber,[[-.226,.045,.043],[-.233,.051,.049],[-.246,.049,.045],
    [-.251,.044,.042],[-.258,.045,.043],[-.276,.039,.037],[-.295,.023,.021]],12,leather);
  return {thigh,shin,boot,arm,forearm,...glove(g,s,side)};
}

const down=vec(0,-1,0),pelvis=vec(0,.934,-.02),neck=vec(0,1.522,0);
const seatCenter=vec(0,1.24,.18);
function pivot(bone,origin){
  bone.position.copy(origin).applyQuaternion(bone.quaternion).negate().add(origin);
}

export function createRescuePilot(group){
  const g=tailor(),{chest,releases}=vest(g),head=helmet(g,chest),joints=sides.map(s=>limbs(g,s));
  const pilot=g.mesh('Flight suit'),seat=ejectionSeat(tailor());
  // Patterns are authored in their joint's own local frame. The bind pose
  // puts every joint at zero. Only the small bone palette changes each frame.
  chest.add(head);
  for(const {lever,tab} of releases){chest.add(lever);lever.add(tab)}
  for(const {arm,forearm,hand,proximal,fingers,tips,thumb,toggle} of joints){
    chest.add(arm,forearm,hand);
    hand.add(proximal,fingers,thumb,toggle);
    fingers.add(tips);
  }
  group.add(pilot,seat);
  const plume=createPlume(seat);
  const anchors={grips:pairs(),shoulders:pairs()};
  const direction=vec(),bend=vec(),tmp=vec(),swing=new T.Quaternion();
  function moveSeat(t,r){
    seat.visible=t<2.7&&r.status==='descending';
    if(!seat.visible)return;
    const d=max(0,t-seatSeconds);
    // The release kicks the seat aft. Give the harness time to clear
    // the headbox before the empty chair starts tumbling.
    const spin=d*smooth(d/.33);
    seat.rotation.set(2.76*spin,.69*spin,-1.63*spin);
    pivot(seat,seatCenter);
    seat.position.x-=1.17*d+1.64*d*d;
    seat.position.y-=1.64*d+5.81*d*d;
    seat.position.z+=4.28*d+2.1*d*d;
    plume(t);
  }
  function aim(bone,target){
    direction.subVectors(target,bone.position).normalize();
    bone.quaternion.setFromUnitVectors(down,direction);
  }
  function arms({arm,forearm,hand,proximal,fingers,tips,thumb,toggle},s,grip,raise,pull,cut,stand,t,sky,dive,spread,steer){
    arm.position.set(s*.203,1.406,0);
    grip.set(.057*s,1.069,-.279)
      .lerp(tmp.set(s*(.324+.041*pull),1.794-.585*pull,-.259-.028*pull),raise)
      .lerp(tmp.set(s*.296,.891,-.129),stand)
      .lerp(tmp.set(.718*s,1.549+.038*sin(7*t+s),-.268+.022*sin(5*t+s)),cut);
    // In the belly arch the elbows stay out and the hands frame the
    // helmet. Sweep the forearms aft to track, or present more area to
    // the wind when spreading. Lead with the inside shoulder on a bank.
    if(sky>0){
      const beat=.017*sin(7.7*t+2*s)+.008*sin(13.1*t+s);
      const x=.61+.126*spread-.276*dive;
      const y=1.706-.091*spread-.78*dive+.062*steer*s+beat;
      const z=.071+.075*dive-.052*spread-.087*steer*s+beat;
      grip.lerp(tmp.set(x*s,y,z),sky);
    }
    // Fixed lengths avoid telescoping sleeves as the hand moves from the
    // ejection handle onto the toggle. Keep the elbow outboard of the pack.
    direction.subVectors(grip,arm.position);
    const length=direction.length();
    direction.multiplyScalar(1/length);
    // When the hands sweep aft in a dive, favour the back of the
    // shoulder over the outside. A fixed outboard bias can line up with
    // the reach direction and flip the elbow during canopy deployment.
    bend.set(s*(.82-.62*sky),-.91,.63+sky*(.89*dive-.34));
    bend.addScaledVector(direction,-bend.dot(direction)).normalize();
    const reach=.5*(length+(.313**2-.326**2)/length);
    forearm.position.copy(arm.position).addScaledVector(direction,reach)
      .addScaledVector(bend,sqrt(max(0,.313**2-reach**2)));
    aim(arm,forearm.position);aim(forearm,grip);
    hand.position.copy(grip);
    // Carry the desired roll of each palm onto the elbow-to-grip axis.
    // The weighted aim keeps wrist flexion below 19 degrees even when
    // braking hard or bringing the arms down after touchdown.
    hand.rotation.set(-2.36*stand-.12*pull+.23*sky,-s*(.14+.29*sky),
      s*(.135*raise-.11*pull-(.48+2.18*dive+.49*spread)*sky));
    tmp.set(0,1,0).applyQuaternion(hand.quaternion);
    direction.lerp(tmp,.24).normalize();
    hand.quaternion.premultiply(swing.setFromUnitVectors(tmp,direction));
    const open=max(sky,smooth(cut*4),.62*stand);
    proximal.rotation.x=.76*open;
    pivot(proximal,baseJoint);
    fingers.rotation.x=2.04*open;
    // Both phalanges live in palm space. Place the middle hinge at the
    // moving end of the proximal bone, then rotate the tip in its frame.
    pivot(fingers,middleJoint);
    fingers.position.add(tmp.copy(middleJoint).applyQuaternion(proximal.quaternion)
      .add(proximal.position).sub(middleJoint));
    tips.rotation.x=1.05*open;
    pivot(tips,tipJoint);
    thumb.rotation.set(.26*open,s*.74*open,s*.11*open);
    pivot(thumb,thumbJoint);
    // Collapse the toggles into the glove until the hands reach the risers.
    toggle.scale.setScalar(max(.001,smooth((raise-.44)*2.5)*(1-stand)*(1-sat(cut*4))));
    grip.applyQuaternion(chest.quaternion).add(chest.position);
  }
  function legs({thigh,shin,boot},s,t,seated,lift,cut,stand,steer,settle,drop,sky,dive,spread){
    const swing=lift*(.104*sin(3.16*t+s)+.085*s*steer);
    // Knees trail the hips, heels above them. Extend and bring the
    // legs together in a dive. Offset the feet to trim the turn.
    const trim=sky*(.056*sin(4*t+s)+.137*s*steer);
    const a=seated*1.43+lift*.855+swing+settle*.60-(.72+.1*sin(4*t+s))*cut+
      sky*(-1.71-.38*dive+.09*spread)+.48*trim;
    const b=-.228*lift+.59*swing-settle*.68-(1.77+.14*cos(4*t+s))*cut+
      sky*(-2.56+.28*dive-.12*spread)+trim;
    thigh.position.set(.108*s,pelvis.y-drop,pelvis.z);
    thigh.rotation.set(a,0,s*(.012+.226*lift+.32*cut+sky*(.39-.29*dive+.18*spread)));
    shin.position.set(0,-.441,0).applyQuaternion(thigh.quaternion).add(thigh.position);
    shin.rotation.set(b,0,s*(-.057*lift+.096*cut+sky*(.138-.115*dive+.17*spread)));
    boot.position.set(0,-.397,0).applyQuaternion(shin.quaternion).add(shin.position);
    boot.rotation.set(-.193*lift-.09*seated-1.45*cut+sky*(-2.19-.13*spread)+trim,
      -s*(.1+.06*stand+.07*sky),s*(.045*lift+.125*sky));
  }
  return (r,t,fall)=>{
    moveSeat(t,r);
    const burn=smooth((t-ignitionSeconds-.056)/.051)*sat((burnoutSeconds-t)/.175)*(.95+.05*sin(79*t));
    pilot.material.userData.burn.value=seat.material.userData.burn.value=burn;
    // Reconstruct both stages from the rescue clock so replay scrubbing
    // has no effect on pose. Low exits transfer directly to the risers.
    const release=smooth((r.time-seatSeconds)/.72);
    const free=r.openAt===null?release:r.openAt>seatSeconds?smooth((r.openAt-seatSeconds)/.72):0;
    const sky=free*(1-smooth((r.deploy||0)/.46));
    const tension=release-sky;
    const stand=smooth(1.4*fall),steer=r.steer||0,brake=max(r.brake||0,r.flare||0);
    const dive=sat(r.dive||0),spread=sat(brake);
    const cut=r.status==='cut'&&r.openAt!==null?smooth((r.elapsed||0)/.69):0;
    const lift=tension*smooth(r.agl/16)*(1-stand)*(1-cut);
    const sway=sin(3.45*t)*.026*lift;
    // Bend both knees on a clean touchdown. Derive hip travel from the
    // shortening of both leg segments so the boots stay on the surface.
    const age=r.elapsed||0;
    const settle=r.status==='safe'?smooth(age/.16)*(1-smooth((age-.16)/.65)):0;
    const drop=.441*(1-cos(.60*settle))+.397*(1-cos(.68*settle));
    chest.rotation.set(.133*lift+.059*brake*(1-stand)+sway-1.13*cut-.21*settle+
      sky*(-1.37-.71*dive+.14*spread+.022*sin(4.17*t)),
      -.076*steer*lift+sky*(.336*steer+.031*sin(2.56*t)),
      -.13*steer*lift+(.043+.075*sin(4*t))*cut-.084*sky*steer);
    pivot(chest,pelvis);chest.position.y-=drop;
    head.rotation.set(-.133*lift-.053*brake+.48*cut+.03*cos(2.21*t)+sky*(.49-.13*dive),
      -.32*steer+.082*sin(1.72*t)*release,.046*steer);
    pivot(head,neck);
    for(let i=0;i<2;i++){
      const s=sides[i],pull=sat(brake+.78*max(0,steer*s));
      const {lever,tab,pin,hinge}=releases[i];
      const unlocked=smooth(cut*5);
      lever.rotation.z=-s*unlocked*(1.72+.36*sin(23*age)*Math.exp(-5*age));
      pivot(lever,hinge);
      tab.rotation.set(unlocked*(.85+.43*sin(34*age+s)),0,s*unlocked*.34*sin(25*age));
      pivot(tab,pin);
      arms(joints[i],s,anchors.grips[i],tension,pull,cut,stand,t,sky,dive,spread,steer);
      legs(joints[i],s,t,1-release,lift,cut,stand,steer,settle,drop,sky,dive,spread);
      anchors.shoulders[i].set(.166*s,1.482,-.136).applyQuaternion(chest.quaternion).add(chest.position);
    }
    return anchors;
  };
}
