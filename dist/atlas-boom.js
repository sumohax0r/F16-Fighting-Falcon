// All distances are in the tanker's frame, with the boom extending aft (+Z).
// The receiver supplies the actual tip position. Both the elbow and the
// telescoping section follow that point, even in a bank or when replaying.
import * as T from './three.module.js';
import {metalwork} from './pursuit.js';

const pivot=new T.Vector3(0,-1.2,15.6),coupling=.68;
const paint=0x849098,edge=0xa6b0b4,slate=0x49555e,seam=0x29313b,seal=0x161c22;
const alloy=0xb4c0c5,white=0xe1e3d9,amber=0xedb83c,red=0xba4034;
const sides=[-1,1],tau=Math.PI*2;
const mix=(a,b,f)=>a+(b-a)*f;

function turned(b,rows,n=16){
  b.hull(paint,0,rows.map(([z,r,c])=>[z,0,r,r,1,c]),n);
}

// Facing outboard, across the axis of the main tube.
function pin(b,s,y,z,r,x0,x1,c){
  b.surface(c,12,1,(u,v)=>[s*mix(x0,x1,v),y+r*Math.cos(tau*u),z+r*Math.sin(tau*u)]);
  b.surface(c,12,1,(u,v)=>[s*x1,y+r*v*Math.cos(tau*u),z+r*v*Math.sin(tau*u)]);
}

function saddle(){
  const b=metalwork();
  // The fore edge intersects the ventral stripe, and the aft fork
  // leaves a pocket for the swinging pitch bearing under the tail.
  const housing=[
    [12.67,-.85,.29,.087,.65],[13,-.984,.68,.35,.7],
    [13.58,-.937,.89,.588,.59],[14.87,-.861,.872,.717,.56],
    [15.12,-.785,.843,.695,.58,slate],[15.42,-.57,.743,.424,.62],
    [15.97,-.296,.594,.288,.7],[16.45,-.008,.18,.12,1,slate]
  ];
  b.hull(paint,0,housing,24);
  const stripe=[[12.67,-.94],[13,-1.345],[13.58,-1.536],[14.87,-1.589],[15.12,-1.492]];
  b.surface(amber,1,4,(u,v,i,j)=>[(u-.5)*.155,stripe[j][1],stripe[j][0]]);
  for(const s of sides){
    b.hull(slate,s*.487,[
      [13.05,-1.218,.22,.127,.4],[13.55,-1.375,.218,.184,.4],
      [14.86,-1.422,.191,.189,.4],[15.13,-1.294,.18,.177,.55],
      [15.48,-1.187,.115,.264,.64],[15.76,-1.17,.088,.224,.64],
      [15.89,-1.166,.064,.043,.78]
    ],12);
    for(const [x,r,c] of [[.601,.229,seam],[.636,.182,edge],[.652,.123,slate],[.675,.072,alloy]]){
      pin(b,s,-1.2,15.6,r,.48,x,c);
    }
    for(let i=0;i<6;i++){
      const a=tau*i/6;
      pin(b,s,-1.2+.153*Math.cos(a),15.6+.153*Math.sin(a),.015,.637,.647,seal);
    }
    // Trace each window across the same facets as the blister.
    // The sharp change in curvature at the aft frame stays flush.
    for(const station of [2,3,4]){
      b.surface(seam,6,6,(u,v,i,j)=>{
        const at=(n,k)=>{
          const [z,y,w,h,e]=housing[n],a=tau*k/24,ct=Math.cos(a);
          return [s*(w*Math.sin(a)**e+.009),y+h*Math.sign(ct)*Math.abs(ct)**e,z];
        };
        const k=5+(j>>1);
        const row=n=>at(n,k).map((x,d)=>mix(x,at(n,k+1)[d],(j%2)*.5));
        const p=row(station),q=row(station+1);
        const c=!i||!j||i===6||j===6?seal:j===1?0x6c899b:0x223545;
        return [...p.map((x,d)=>mix(x,q[d],u)),c];
      });
    }
    // Both light rails face down and aft so they are legible from below.
    b.hull(slate,s*.465,[[13.35,-1.464,.19,.107,.42],[13.46,-1.581,.238,.109,.42],
      [14.771,-1.527,.238,.109,.42],[14.909,-1.481,.171,.093,.42]],12);
    const point=(x,z)=>[s*x,-1.681+.048*(z-14.15),z];
    b.panel(seal,point(.224,13.446),point(.706,13.446),point(.706,14.771),point(.224,14.771));
    for(const x of [.223,.708]){
      b.hull(edge,s*x,[[13.424,-1.716,.022,.032],[14.795,-1.65,.022,.032]],8);
    }
  }
  return b.finish('Atlas · boom cradle and bearing housings');
}

// A V pair of ruddervators. Paint, hinge slots and trim tabs use the
// same chord grid as the wing surfaces so they cannot flicker apart.
function vane(b,s){
  const chord=[0,.034,.085,.156,.18,.42,.63,.709,.729,.81,.952,1];
  const span=[.166,.274,.53,1.16,1.82,1.99,2.08,2.25,2.31,2.49,2.52];
  function point(q,t,k){
    const f=q/2.52;
    const h=(.013+.135*Math.sin(Math.PI*t)**.68)*(1-.62*f)*k;
    return [s*(q-.536*h),.69*q+.8*h,mix(7.76+1.984*f,11.22+.509*f,t)];
  }
  for(let j=0;j<span.length-1;j++){
    const a=span[j],z=span[j+1];
    for(let i=0;i<chord.length-1;i++){
      const u=chord[i],v=chord[i+1];
      const color=j===0||j===9||i===7||i===3?seam:
        j===8?amber:j===6?white:j===7?seal:i===0?edge:i>7?slate:paint;
      for(const k of sides){
        b.panel(color,point(a,u,k),point(z,u,k),point(z,v,k),point(a,v,k));
      }
      if(j===0||j===9){
        const q=j===0?a:z;
        b.panel(slate,point(q,u,1),point(q,v,1),point(q,v,-1),point(q,u,-1));
      }
    }
    for(const t of [0,1])b.panel(seam,point(a,t,1),point(z,t,1),point(z,t,-1),point(a,t,-1));
  }
  for(const q of [.542,1.677]){
    const [x,y,z]=point(q,.713,-1);
    b.hull(slate,x,[[z-.219,y+.023,.019,.02],[z-.103,y,.052,.067],
      [z+.04,y,.057,.069,1,edge],[z+.174,y,.023,.029]],8);
  }
}

function sleeve(){
  const b=metalwork();
  turned(b,[[-.34,.067,seam],[-.211,.319,slate],[0,.366,slate],[.246,.343,slate],
    [.421,.306,seam],[.491,.311,alloy],[.552,.299,paint],[1.55,.303,paint],
    [1.589,.304,seam],[1.62,.3,slate],[5.23,.269,paint],[5.26,.27,seam],
    [5.29,.268,paint],[7.63,.264,paint],[7.754,.287,slate],[8.05,.292,paint],
    [10.92,.273,paint],[11.08,.257,slate],[11.21,.249,slate],[11.23,.258,seam],
    [11.31,.253,alloy],[11.34,.245,slate],[11.67,.222,slate],[11.72,.216,edge],
    [11.76,.199,seal],[11.783,.153,seam],[11.78,.131,alloy],[11.71,.121,seal]],20);
  for(const s of sides){
    pin(b,s,0,0,.233,.197,.496,slate);
    // External hydraulic lines, line clamps and the fin-root fairing.
    for(const [x,y] of [[.16,-.212],[.203,-.162]]){
      b.tube(seam,s*x,y,.68,7.61,.031,.029,8);
      for(const z of [1,2.39,3.81,5.14,6.47,7.56])b.tube(edge,s*x,y,z,.076,.04,.04,8);
    }
    b.hull(slate,s*.214,[[7.48,.107,.034,.043],[7.99,.138,.155,.182,1,edge],
      [10.76,.131,.12,.149],[11.14,.127,.072,.095],[11.37,.119,.02,.03]],12);
    vane(b,s);
  }
  for(let i=0;i<12;i++){
    const a=tau*i/12;
    b.tube(alloy,.185*Math.sin(a),.185*Math.cos(a),11.671,.062,.016,.014,6);
  }
  return b.finish('Atlas · boom sleeve and ruddervators');
}

function piston(){
  const b=metalwork();
  // This is one rigid part sliding *inside* the sleeve. The travel
  // bands appear and disappear at the seal without changing width.
  b.tube(alloy,0,0,-11.94,11.78,.119,.119,18);
  for(const [z,length,color] of [
    [-9.17,.519,red],[-8.65,.08,white],[-8.563,.28,red],
    [-6.47,.327,amber],[-6.14,.123,seal],[-6.014,.209,amber],
    [-4.43,.143,seal],[-4.282,.321,white],[-3.956,.143,seal],
    [-2.67,.293,amber],[-2.372,.189,seal],[-2.175,.293,amber],
    [-1.05,.127,seal],[-.918,.179,white],[-.734,.218,red],[-.512,.066,seal]
  ])b.tube(color,0,0,z,length,.121,.121,18);
  for(let i=0;i<16;i++){
    const a=tau*i/16;
    b.tube(slate,.12*Math.sin(a),.12*Math.cos(a),-.398,.18,.013,.013,6);
  }
  turned(b,[[-.447,.126,seal],[-.405,.149,slate],[-.39,.141,edge],
    [-.246,.142,slate],[-.228,.164,edge],[-.189,.165,seam],
    [-.158,.14,alloy],[-.086,.158,slate],[.008,.175,slate],
    [.119,.104,slate],[.141,.064,seal],[.147,.013,seal]]);
  const mesh=b.finish('Atlas · sliding fuel tube');
  mesh.material.metalness=.61;mesh.material.roughness=.3;
  return mesh;
}

function nozzle(){
  const b=metalwork();
  turned(b,[[.021,.141,seam],[.127,.147,seal],[.157,.164,slate],
    [.181,.164,amber],[.337,.15,amber],[.345,.139,seal],[.392,.14,seam],
    [.403,.131,alloy],[.466,.131,alloy],[.48,.108,seal],[.546,.108,seal],
    [.563,.115,alloy],[.609,.116,slate],[.664,.088,edge],[coupling,.077,seal],
    [coupling,.061,seal],[.591,.057,seal]],20);
  b.disk(seal,0,0,.59,.061);
  for(const s of sides){
    pin(b,s,0,0,.102,.109,.187,slate);
    pin(b,s,0,0,.068,.178,.195,alloy);
    for(const x of [-.076,.076]){
      b.hull(slate,x,[[.116,s*.126,.026,.022],[.16,s*.131,.036,.036],
        [.311,s*.122,.031,.029],[.365,s*.117,.018,.016]],8);
    }
  }
  return b.finish('Atlas · articulated receiver coupling');
}

function directors(){
  const b=metalwork();
  for(const s of sides){
    const p=(x,z)=>[s*x,-1.688+.048*(z-14.15),z];
    for(let j=0;j<6;j++){
      const z=13.49+j*.208;
      b.panel(white,p(.263,z),p(.67,z),p(.67,z+.129),p(.263,z+.129));
    }
  }
  const lamps=b.finish('Atlas · director light rails');
  lamps.material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide});
  return lamps;
}

// Immutable pieces share buffers and materials across all tankers.
// Each set of director lights has its own 48-vertex animation buffer.
let master;
export function createBoom(){
  master??=[saddle(),sleeve(),piston(),nozzle()];
  const [cradle,arm,shaft,tip]=master.map(part=>part.clone());
  const group=new T.Group(),lamps=directors();
  group.name='Atlas · refueling boom';
  group.add(cradle,lamps,arm);
  arm.position.copy(pivot);
  arm.rotation.order='YXZ';
  arm.add(shaft);shaft.add(tip);
  const colors=lamps.geometry.attributes.color;
  colors.setUsage(T.DynamicDrawUsage);
  let prior=-1;
  function update(t,time=0){
    const {x,y,z}=t.nozzle;
    const dy=y-pivot.y,dz=z-pivot.z;
    const flat=Math.hypot(x,dz),reach=Math.hypot(flat,dy);
    // A universal joint cants the last 68 cm toward the receiver.
    // Solve the two-link triangle so the physical nozzle remains seated
    // at the requested point rather than swinging past it as it pivots.
    const bend=.39*t.boom,h=coupling*Math.sin(bend);
    const axial=Math.sqrt(Math.max(0,reach*reach-h*h));
    arm.rotation.set(-Math.atan2(dy,flat)-Math.atan2(h,axial),Math.atan2(x,dz),0,'YXZ');
    shaft.position.z=axial-coupling*Math.cos(bend);
    tip.rotation.x=bend;

    // Moving amber bars on approach. A solid green ladder confirms flow.
    lamps.visible=t.boom>.01;
    const phase=t.connected?6:Math.floor(time*9)%6;
    if(lamps.visible&&phase!==prior){
      prior=phase;
      for(let i=0;i<colors.count;i++){
        const row=(i>>2)%6,bright=row===phase||row===(phase+1)%6;
        if(phase===6)colors.setXYZ(i,.07,1,.38);
        else if(bright)colors.setXYZ(i,1,.54,.038);
        else colors.setXYZ(i,.11,.047,.009);
      }
      colors.needsUpdate=true;
    }
  }
  update({nozzle:{x:0,y:-1.05,z:29},boom:0});
  return {group,update};
}
