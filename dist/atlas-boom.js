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
  // Hex heads on the small bolts. Larger pin faces have a turned bevel.
  const n=r<.04?6:12;
  b.surface(c,n,2,(u,v,i,j)=>{
    const radius=j===2?r*.81:r;
    return [s*(j===0?x0:j===1?x1-(x1-x0)*.15:x1),
      y+radius*Math.cos(tau*u),z+radius*Math.sin(tau*u),j===1&&r>=.04?edge:c];
  });
  // Each quad spans a pair of fan triangles.
  const face=a=>[s*x1,y+.81*r*Math.cos(a),z+.81*r*Math.sin(a)];
  for(let i=0;i<n;i+=2)b.panel(c,[s*x1,y,z],face(tau*i/n),face(tau*(i+1)/n),face(tau*(i+2)/n));
}

// Chamfered collar with a dark seal on the inboard shoulder.
function collar(b,z,r,width,color){
  turned(b,[[z,r,seam],[z+width*.16,r+.014,slate],[z+width*.29,r+.017,color],
    [z+width*.76,r+.017,color],[z+width*.93,r+.012,edge],[z+width,r,seam]],24);
}

function saddle(detail){
  const b=metalwork();
  // The fore edge intersects the ventral stripe, and the aft fork
  // leaves a pocket for the swinging pitch bearing under the tail.
  const housing=[
    [12.67,-.85,.29,.087,.65],[13,-.984,.68,.35,.7],
    [13.58,-.937,.89,.588,.59],[14.87,-.861,.872,.717,.56],
    [15.12,-.785,.843,.695,.58,slate],[15.42,-.57,.743,.424,.62],
    [15.97,-.296,.594,.288,.7],[16.45,-.008,.18,.12,1,slate]
  ];
  b.hull(paint,0,housing,detail?48:24);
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
    if(detail){
      // The bearing lock sits on the outside of each fork. A segmented
      // dust seal is visible between the fixed and pivoting faces.
      pin(b,s,-1.2,15.6,.051,.672,.681,seam);
      pin(b,s,-1.2,15.6,.032,.679,.692,edge);
      for(let i=0;i<12;i++){
        b.surface(slate,3,2,(u,v,k,j)=>{
          const a=tau*(i+.91*u)/12,r=.189+.038*v;
          return [s*(.604+.015*Math.sin(v*Math.PI)),-1.2+r*Math.cos(a),15.6+r*Math.sin(a),
            k===0?seal:j===1?edge:slate];
        });
      }
    }
    // Trace each window across the same facets as the blister.
    // The sharp change in curvature at the aft frame stays flush.
    function frame(n,k){
      const [z,y,w,h,e]=housing[n],a=tau*k/24,ct=Math.cos(a);
      return [s*(w*Math.sin(a)**e+.009),y+h*Math.sign(ct)*Math.abs(ct)**e,z];
    }
    for(const station of [2,3,4]){
      b.surface(seam,6,6,(u,v,i,j)=>{
        const k=5+(j>>1);
        const row=n=>detail?frame(n,5+j*.5):frame(n,k).map((x,d)=>mix(x,frame(n,k+1)[d],(j%2)*.5));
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
      if(detail)for(let i=0;i<7;i++){
        const z=13.46+.212*i;
        b.hull(slate,s*x,[[z-.024,point(x,z)[1]-.025,.027,.034],
          [z,point(x,z)[1]-.025,.031,.04,1,alloy],[z+.024,point(x,z)[1]-.025,.027,.034]],8);
      }
    }
    if(detail){
      // Bevels stop short of the lamp faces. Avoid shading or obscuring
      // the green contact sequence when viewed from the cockpit.
      for(let i=0;i<6;i++){
        b.surface(edge,3,2,(u,v,k,j)=>{
          const p=point(.251+.431*u,13.463+.208*i+.021*v);
          p[1]-=j===1?.016:.007;
          return [...p,j===1?edge:slate];
        });
      }
      // Vent grille beside the observer blister and the aft fork plate.
      for(let i=0;i<6;i++){
        b.surface(slate,4,2,(u,v,k,j)=>{
          const a=5.5+u,p=frame(1,a),q=frame(2,a);
          const face=p.map((x,d)=>mix(x,q[d],.33+.1*i+.065*v));
          face[0]+=s*.017*v;
          return [...face,!j?seam:k===2?edge:slate];
        });
      }
      for(const z of [15.19,15.343,15.829]){
        pin(b,s,-1.182,z,.041,.51,.614,slate);
        pin(b,s,-1.182,z,.023,.613,.626,alloy);
      }
    }
  }
  return b.finish('Atlas · boom cradle and bearing housings');
}

// A V pair of ruddervators. Paint, hinge slots and trim tabs use the
// same chord grid as the wing surfaces so they cannot flicker apart.
function vane(b,s,detail){
  const chord=detail?[0,.016,.034,.085,.156,.18,.42,.63,.696,.709,.729,.742,.81,.952,1]
    :[0,.034,.085,.156,.18,.42,.63,.709,.729,.81,.952,1];
  const span=[.166,.274,.53,1.16,1.82,1.99,2.08,2.25,2.31,2.49,2.52];
  function point(q,t,k){
    const f=q/2.52;
    const recess=detail&&t>=.709&&t<=.729?.029:0;
    const h=(.013+.135*Math.sin(Math.PI*t)**.68-recess)*(1-.62*f)*k;
    return [s*(q-.536*h),.69*q+.8*h,mix(7.76+1.984*f,11.22+.509*f,t)];
  }
  for(let j=0;j<span.length-1;j++){
    const a=span[j],z=span[j+1];
    const stripe=j===0||j===9?seam:j===8?amber:j===6?white:j===7?seal:null;
    // Share normals around the rolled nose. Split spans at the painted
    // bands so the colour breaks stay sharp on both sides of the vane.
    for(const k of sides){
      b.surface(paint,chord.length-1,1,(u,v,i)=>{
        const t=chord[i],joint=t===.709||t===.729;
        const color=joint?seal:stripe??(t<=.034?edge:t===.156?slate:t>.729?slate:paint);
        return [...point(v?z:a,t,k),color];
      });
    }
    if(j===0||j===9){
      const q=j===0?a:z;
      b.surface(slate,chord.length-1,1,(u,v,i)=>point(q,chord[i],2*v-1));
    }
    for(const t of [0,1])b.panel(seam,point(a,t,1),point(z,t,1),point(z,t,-1),point(a,t,-1));
  }
  for(const q of [.542,1.677]){
    const [x,y,z]=point(q,.713,-1);
    b.hull(slate,x,[[z-.219,y+.023,.019,.02],[z-.103,y,.052,.067],
      [z+.04,y,.057,.069,1,edge],[z+.174,y,.023,.029]],8);
  }
  if(!detail)return;
  // Access hatches and paired actuator covers follow the vane's cant.
  // Offsets use the surface normal so both sides retain the same reveal.
  function lifted(q,t,k,lift){
    const p=point(q,t,k);
    p[0]-=s*.536*k*lift;p[1]+=.8*k*lift;
    return p;
  }
  for(const k of sides){
    for(const q of [.396,1.21]){
      b.surface(slate,4,4,(u,v,i,j)=>{
        const frame=!i||i===4||!j||j===4;
        return [...lifted(q+.562*u,.236+.33*v,k,frame?.005:.017),frame?seam:j===1?edge:paint];
      });
      for(const d of [.058,.491]){
        for(const t of [.261,.39,.537]){
          b.surface(edge,6,1,(u,v,i,j)=>{
            const r=.022-.019*v;
            return [...lifted(q+d+r*Math.cos(tau*u),t+r*.32*Math.sin(tau*u),k,.019+.007*v),j?alloy:slate];
          });
        }
      }
    }
    for(const q of [.481,1.117,1.743]){
      b.surface(slate,6,6,(u,v,i,j)=>{
        const h=.056*Math.sin(u*Math.PI)*Math.sin(v*Math.PI);
        return [...lifted(q+.089*u,.64+.168*v,k,h+.007),!i||i===6?seam:j===3?alloy:slate];
      });
    }
    // Set the trim tab proud of its rebate with two rolled hinge straps.
    b.surface(slate,4,4,(u,v,i,j)=>{
      const rim=!j||j===4||!i||i===4;
      return [...lifted(.72+.76*[0,.034,.5,.966,1][i],.868+.118*[0,.09,.48,.91,1][j],k,
        rim?.004:.012),rim?seal:j===1?alloy:edge];
    });
    for(const q of [.81,1.32]){
      b.surface(slate,1,4,(u,v,i,j)=>[...lifted(q+.061*u,.837+.084*v,k,
        [.004,.014,.032,.021,.014][j]),j===2?alloy:slate]);
    }
    for(let i=0;i<3;i++){
      b.surface(white,4,1,(u,v)=>lifted(.46+i*.23+.134*u+.033*v,.586+.04*v,k,.009));
    }
  }
}

// Two exposed hydraulic runs bend into the sleeve at each end. Keep their
// stand-off constant over the taper, including at the wide pivot end.
function hydraulics(b,s,detail){
  const stations=[[.56,.301,-.04],[.745,.301,.028],[1.55,.303,.028],
    [5.23,.269,.028],[7.48,.264,.028],[7.74,.284,-.04]];
  for(const [a,r,c] of [[.743,.029,seam],[1.008,.023,edge]]){
    b.hull(c,0,stations.map(([z,radius,lift])=>{
      const d=radius+lift;
      return [z,-d*Math.cos(a),r,r,1,lift<0?slate:c,s*d*Math.sin(a)];
    }),detail?8:6);
  }
  // A single stamped bridge spans the pressure and return pipes.
  for(const [z,r] of [[.78,.301],[1.66,.3],[3.73,.282],[5.061,.27],[6.44,.267],[7.4,.264]]){
    const bend=[[.51,0],[.626,.067],[.744,.074],[.874,.065],[1.008,.069],[1.117,.058],[1.24,0]];
    b.surface(slate,bend.length-1,detail?3:1,(u,v,i,j)=>{
      const [a,h]=bend[i],lip=detail&&(j===0||j===3),d=r+h+(lip?0:.006);
      return [s*d*Math.sin(a),-d*Math.cos(a),z+.086*v,lip?slate:i===2||i===4?alloy:edge];
    });
  }
}

function sleeve(detail){
  const b=metalwork();
  turned(b,[[-.34,.067,seam],[-.211,.319,slate],[0,.366,slate],[.246,.343,slate],
    [.421,.306,seam],[.491,.311,alloy],[.552,.299,paint],[1.55,.303,paint],
    [1.589,.304,seam],[1.62,.3,slate],[5.23,.269,paint],[5.26,.27,seam],
    [5.29,.268,paint],[7.63,.264,paint],[7.754,.287,slate],[8.05,.292,paint],
    [10.92,.273,paint],[11.08,.257,slate],[11.21,.249,slate],[11.23,.258,seam],
    [11.31,.253,alloy],[11.34,.245,slate],[11.67,.222,slate],[11.72,.216,edge],
    [11.76,.199,seal],[11.783,.153,seam],[11.78,.131,alloy],[11.71,.121,seal]],detail?40:20);
  for(const s of sides){
    pin(b,s,0,0,.233,.197,.496,slate);
    hydraulics(b,s,detail);
    b.hull(slate,s*.214,[[7.48,.107,.034,.043],[7.99,.138,.155,.182,1,edge],
      [10.76,.131,.12,.149],[11.14,.127,.072,.095],[11.37,.119,.02,.03]],12);
    vane(b,s,detail);
  }
  if(detail){
    for(const [z,r] of [[.78,.301],[1.66,.299],[3.73,.281],[5.061,.27],[6.44,.267],
      [7.479,.264],[8.168,.291],[10.625,.275],[11.412,.24]]){
      collar(b,z,r,.086,edge);
    }
    for(const s of sides){
      // Exposed return lines, swaged couplings and clamps under the arm.
      const x=s*.11;
      b.hull(slate,x,[[.55,-.224,.012,.016],[.74,-.306,.03,.03],[1.701,-.308,.03,.03],
        [5.014,-.285,.029,.029],[7.535,-.279,.029,.029],[7.786,-.212,.026,.026]],10);
      for(const z of [.79,1.68,3.73,5.067,6.44,7.492]){
        const y=-.309+.03*(z-.79)/6.7;
        b.hull(edge,x,[[z,y,.037,.037,1,slate],[z+.013,y,.042,.042,1,alloy],
          [z+.061,y,.042,.042],[z+.078,y,.036,.036,1,seam]],8);
      }
      for(let i=0;i<5;i++){
        b.surface(white,4,2,(u,v)=>[s*.264*Math.sin(.224+.485*u),
          -.271*Math.cos(.224+.485*u),6.61+i*.155+.116*u+.075*v]);
      }
    }
    for(let i=0;i<16;i++){
      const a=tau*i/16,y=.214*Math.sin(a);
      b.hull(slate,.214*Math.cos(a),[[11.537,y,.012,.009],
        [11.58,y,.022,.018,1,edge],[11.673,y,.019,.016],[11.707,y,.013,.011,1,seal]],8);
    }
  }
  for(let i=0;i<12;i++){
    const a=tau*i/12;
    b.tube(alloy,.185*Math.sin(a),.185*Math.cos(a),11.671,.062,.016,.014,6);
  }
  return b.finish('Atlas · boom sleeve and ruddervators');
}

function piston(detail){
  const b=metalwork();
  // This is one rigid part sliding *inside* the sleeve. The travel
  // bands appear and disappear at the seal without changing width.
  // Butt the paint against the chrome on one common radius. At grazing
  // angles a separate cylinder under the bands would flicker through.
  const n=detail?30:14;
  const bands=[
    [-11.94,alloy],[-9.17,red],[-8.65,white],[-8.563,red],[-8.283,alloy],
    [-6.47,amber],[-6.14,seal],[-6.014,amber],[-5.805,alloy],
    [-4.43,seal],[-4.282,white],[-3.956,seal],[-3.813,alloy],
    [-2.67,amber],[-2.372,seal],[-2.175,amber],[-1.882,alloy],
    [-1.05,seal],[-.918,white],[-.734,red],[-.512,seal],[-.446,alloy],[-.16]
  ];
  for(let j=0;j<bands.length-1;j++){
    const [z,c]=bands[j];
    b.tube(c,0,0,z,bands[j+1][0]-z,.119,.119,n);
  }
  if(detail){
    // Etched extension scale. Every fifth line wraps farther round the
    // sliding tube, always inside its seal, with gaps at the travel bands.
    for(const s of sides)for(const [start,count] of [[-8.14,15],[-5.71,12],[-3.72,10],[-1.78,7]]){
      for(let i=0;i<count;i++)b.surface(slate,i%5?2:5,1,(u,v,k)=>{
        const a=tau*(2+k)/n;
        return [s*.12*Math.sin(a),-.12*Math.cos(a),start+i*.1+.021*v];
      });
    }
    collar(b,-.424,.136,.063,edge);
    collar(b,-.259,.141,.079,alloy);
    for(let j=0;j<12;j++){
      b.surface(slate,4,4,(u,v,i,h)=>{
        const a=(j+.716*u)*tau/12,r=.155+.023*Math.sin(Math.PI*v);
        return [r*Math.cos(a),r*Math.sin(a),-.14+.121*v,h===1?alloy:i===1?seam:slate];
      });
    }
  }
  for(let i=0;i<16;i++){
    const a=tau*i/16;
    b.tube(slate,.12*Math.sin(a),.12*Math.cos(a),-.398,.18,.013,.013,6);
  }
  turned(b,[[-.447,.126,seal],[-.405,.149,slate],[-.39,.141,edge],
    [-.246,.142,slate],[-.228,.164,edge],[-.189,.165,seam],
    [-.158,.14,alloy],[-.086,.158,slate],[.008,.175,slate],
    [.119,.104,slate],[.141,.064,seal],[.147,.013,seal]],detail?32:16);
  const mesh=b.finish('Atlas · sliding fuel tube');
  mesh.material.metalness=.61;mesh.material.roughness=.3;
  return mesh;
}

function nozzle(detail){
  const b=metalwork();
  turned(b,[[.021,.141,seam],[.127,.147,seal],[.157,.164,slate],
    [.181,.164,amber],[.337,.15,amber],[.345,.139,seal],[.392,.14,seam],
    [.403,.131,alloy],[.466,.131,alloy],[.48,.108,seal],[.546,.108,seal],
    [.563,.115,alloy],[.609,.116,slate],[.664,.088,edge],[coupling,.077,seal],
    [coupling,.061,seal],[.591,.057,seal]],detail?40:20);
  if(detail){
    // Recessed poppet, annular seat and rubber lip inside the contact face.
    turned(b,[[.59,.06,seal],[.607,.049,seal],[.613,.046,edge],[.613,.04,slate],
      [.606,.038,seal],[.607,.03,seal],[.629,.023,slate],[.635,.017,alloy]],20);
    b.disk(slate,0,0,.635,.017,20);
  }else b.disk(seal,0,0,.59,.061);
  for(const s of sides){
    pin(b,s,0,0,.102,.109,.187,slate);
    pin(b,s,0,0,.068,.178,.195,alloy);
    for(const x of [-.076,.076]){
      b.hull(slate,x,[[.116,s*.126,.026,.022],[.16,s*.131,.036,.036],
        [.311,s*.122,.031,.029],[.365,s*.117,.018,.016]],8);
    }
  }
  if(detail){
    collar(b,.365,.138,.047,slate);
    collar(b,.481,.107,.045,seal);
    for(const s of sides){
      pin(b,s,0,0,.045,.194,.202,seam);
      pin(b,s,0,0,.029,.201,.21,edge);
      for(let i=0;i<6;i++){
        const a=tau*i/6;
        pin(b,s,.084*Math.cos(a),.084*Math.sin(a),.009,.185,.193,alloy);
      }
    }
    for(let j=0;j<12;j++){
      // Spring-loaded dogs behind the contact face. No part projects
      // beyond the coupling's fixed axial length.
      b.surface(slate,4,5,(u,v,i,k)=>{
        const a=tau*(j+.72*u)/12,r=[.114,.122,.132,.133,.116,.102][k];
        return [r*Math.sin(a),r*Math.cos(a),.542+.094*v,!i||i===4?seal:k===2?edge:slate];
      });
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
  lamps.material.dispose();
  lamps.material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide});
  return lamps;
}

// Immutable pieces share buffers and materials across all tankers.
// Each set of director lights has its own 48-vertex animation buffer.
const masters=[];
export function createBoom(detail=false){
  const master=masters[detail?1:0]??=[saddle(detail),sleeve(detail),piston(detail),nozzle(detail)];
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
