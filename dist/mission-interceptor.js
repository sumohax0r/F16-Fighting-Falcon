import * as T from './three.module.js';
import {metalwork} from './pursuit.js';

const ink=0x111921,steel=0x69747e,slate=0x495864,light=0xa2aeb4;
const snow=0xdce1d8,amber=0xf6b747,red=0xb43f30,seam=0x303e49;
const sides=[-1,1],tau=2*Math.PI;
const mix=(a,b,t)=>a+(b-a)*t;
const power=(a,k)=>Math.sign(a)*Math.abs(a)**k;
function sample(rows,x){
  let j=1;
  while(j<rows.length-1&&rows[j][0]<x)j++;
  const a=rows[j-1],b=rows[j];
  return a.map((n,i)=>mix(n,b[i],(x-a[0])/(b[0]-a[0])));
}

// Map skin appliqués onto the same facets as the underlying loft.
function shell(b,x,rows,n){
  // Reuse the radial vectors when laying many small parts on this loft.
  const radial=rows.map(([,,,,k=1])=>Array.from({length:n+1},(_,i)=>{
    const a=i*tau/n;
    return [power(Math.sin(a),k),power(Math.cos(a),k)];
  }));
  b.surface(steel,n,rows.length-1,(u,v,i,j)=>{
    const [z,y,w,h,,col=steel]=rows[j],[dx,dy]=radial[j][i];
    const shade=.87+.13*Math.cos(tau*u)+.07*Math.cos(3*tau*u);
    return [x+w*dx,y+h*dy,z,new T.Color(col).multiplyScalar(shade)];
  });
  return (z,a,h=.006)=>{
    let j=1;
    while(j<rows.length-1&&rows[j][0]<z)j++;
    const i=Math.floor(a),t=a-i,p=(n+i)%n;
    const lo=rows[j-1],hi=rows[j],f=(z-lo[0])/(hi[0]-lo[0]);
    const L=radial[j-1],H=radial[j];
    return [x+mix((lo[2]+h)*mix(L[p][0],L[p+1][0],t),(hi[2]+h)*mix(H[p][0],H[p+1][0],t),f),
      mix(lo[1]+(lo[3]+h)*mix(L[p][1],L[p+1][1],t),hi[1]+(hi[3]+h)*mix(H[p][1],H[p+1][1],t),f),z];
  };
}

// A stepped, clipped-corner cover. The local map keeps the rim, latch
// and quarter-turn fasteners seated on the same curved panel as the paint.
function accessCover(detail,at,paint=steel){
  const outline=[[-1,-.68],[-.72,-1],[.72,-1],[1,-.68],[1,.68],[.72,1],[-.72,1],[-1,.68]];
  const rim=[[1,.008,seam],[.93,.014,ink],[.87,.021,light],[.79,.021,paint],[.02,.019,paint]];
  detail.surface(paint,8,4,(u,v,i,j)=>{
    const [x,y]=outline[i%8],[r,d,c]=rim[j];
    return [...at(r*x,r*y,d),c];
  });
  for(const i of sides)for(const j of sides)
    detail.surface(seam,1,1,(u,v)=>at(i*(.53+.102*u),j*(.51+.136*v),.024));
  detail.surface(slate,2,1,(u,v)=>at(.74*(u-.5),.4*(v-.5),.023));
  detail.surface(light,2,1,(u,v)=>at(.58*(u-.5),.13*(v-.5),.027));
}

function airframe(b,detail){
  const skin=shell(b,0,[
    [-9.7,-.22,.009,.009,1,light],[-9.15,-.21,.021,.021,1,steel],[-9.1,-.21,.057,.057,1,ink],
    [-8.72,-.193,.237,.206,1,seam],[-8.12,-.154,.461,.43,1,0x394650],
    [-7.18,-.11,.632,.59,1,seam],[-7.15,-.11,.638,.596,1,ink],[-7.125,-.11,.642,.6,1,light],
    [-7.06,-.102,.646,.608,1,steel],[-6.3,-.07,.707,.667,.98,0x81919d],
    [-5.68,-.04,.744,.717,.98,0x84919b],[-5,0,.79,.76,.94,0x788a97],
    [-4.25,.034,.872,.8,.89,0x758592],[-3,.09,1.14,.86,.78],[-1.3,.046,1.456,.89,.7],
    [0,0,1.55,.86,.7,0x788795],[2,0,1.47,.839,.72],[3.8,0,1.24,.81,.84],
    [4.7,.028,1.046,.715,.91,0x52616c],[6.1,.06,.76,.52,1,slate],[7.3,.07,.467,.309,1,steel],
    [8.02,.09,.243,.2,1,steel],[8.058,.09,.239,.198,1,ink],[8.12,.09,.226,.19,1,light],
    [8.4,.09,.13,.14,1,seam],[8.66,.09,.01,.01,1,ink]
  ],32);
  for(const s of sides){
    const band=(c,z,Z,a,A,steps=1,h=.007)=>b.surface(c,steps,Math.ceil(Math.abs(A-a)),(u,v)=>skin(mix(z,Z,u),s*mix(a,A,v),h));
    for(const z of [-6.3,-5,-4.25,-3,-1.3,2,4.7,7.3])band(slate,z,z+.017,.05,15.95);
    band(seam,-7.05,-3.2,8,8.12,7);
    band(steel,-7.05,-4.4,9.85,9.97,5);
    band(ink,-6.14,-5.98,7.17,7.74);
    band(light,-6.12,-6.01,7.31,7.56,1,.012);
    // Rescue arrow, ejection warning triangle and service stencils.
    band(amber,-5.47,-5.08,6.35,6.79,2);
    b.panel(amber,skin(-5.46,s*6),skin(-5.46,s*7.14),skin(-5.63,s*6.61),skin(-5.63,s*6.55));
    for(let k=0;k<5;k++)band(ink,-5.39+k*.052,-5.36+k*.052,6.48,6.69,1,.011);
    for(const [c,r,h] of [[red,1,.011],[snow,.69,.015],[ink,.37,.019]]){
      const at=(z,a)=>skin(-4.61+z*r,s*(6.35+a*r),h);
      b.panel(c,at(-.196,-.59),at(.196,-.59),at(.006,1.1),at(-.006,1.1));
    }
    for(let i=0;i<3;i++)band(seam,-4.22,-3.87+i*.054,5.42+i*.24,5.53+i*.24);
    // Dorsal brake and belly doors.
    for(const a of [1.6,13.35,15.78])band(seam,-1.3,3.79,a,a+.085,9);
    band(slate,.18,3.56,.05,1.55,9);
    for(let i=0;i<6;i++)band(ink,2.16+i*.154,2.25+i*.154,1.98,3.1);
    band(light,5.11,6.02,2.35,2.72,3);
    // Paired radome lightning diverters and flush avionics bay catches.
    for(const a of [3,7,11,15]){
      for(const [z,Z] of [[-8.72,-8.12],[-8.12,-7.18]])
        detail.surface(slate,1,1,(u,v)=>skin(mix(z,Z,u),s*(a+.105*v)));
    }
    for(const a of [8.5,9.24])for(const z of [-6.92,-6.46,-6.17,-5.82,-5.53,-5.17]){
      for(const [c,w,h,d] of [[seam,.057,.184,.009],[light,.035,.097,.014]])
        detail.surface(c,1,1,(u,v)=>skin(z+(2*u-1)*w,s*(a+(2*v-1)*h),d));
    }
    // Raised brake hinges on either side of the dorsal spine.
    for(const z of [.34,1.77,3.18]){
      const [x,y]=skin(z,s*1.59);
      detail.hull(steel,x,[[z-.15,y-.03,.057,.05],[z-.08,y,.068,.061,1,light],
        [z+.072,y,.068,.061,1,slate],[z+.16,y-.024,.039,.04]],8);
    }
    // Avionics trays under the nose and a proud incidence vane forward
    // of the cockpit. The spindle tapers into a swept, balanced paddle.
    for(const [z,a,w,h] of [[-6.65,5.14,.238,1.11],[-6,5.09,.211,1.18],
      [-6.64,11.53,.252,1.1],[-5.97,11.53,.273,1.1],[-5.32,11.53,.25,1.1]]){
      accessCover(detail,(u,v,d)=>skin(z+u*w,s*(a+h*v),d),0x768792);
    }
    const [x,y,z]=skin(-6.78,s*7.22);
    const shaft=[[0,.105,slate],[.034,.091,steel],[.042,.053,ink],
      [.049,.042,light],[.157,.025,slate],[.165,.004,steel]];
    detail.surface(steel,10,shaft.length-1,(u,v,i,j)=>{
      const [span,r,c]=shaft[j];
      return [x+s*span,y+r*Math.cos(tau*u),z+r*Math.sin(tau*u),c];
    });
    detail.hull(slate,x+s*.14,[[z-.111,y,.009,.009,1,light],[z,y,.023,.03],
      [z+.139,y-.019,.013,.064,1,steel],[z+.181,y-.021,.009,.058]],6);
    // Bleed doors along the spine, each with a dark throat under its lip.
    for(let i=0;i<6;i++)detail.surface(slate,4,3,(u,v,k,j)=>{
      const d=[.006,.05,.05,.012][j]*Math.sin(Math.PI*u)+.006;
      return [...skin(2.13+i*.154+[0,.073,.086,.09][j],s*(1.98+1.12*u),d),
        [slate,steel,light,ink][j]];
    });
    for(const z of [.63,1.19,2.97])
      accessCover(detail,(u,v,d)=>skin(z+.221*u,s*(.87+.425*v),d),slate);
  }
  b.hull(slate,0,[[-3.85,1.017,.482,.36],[-3.08,1.02,.497,.327],[-2.1,.979,.429,.227],
    [-.25,.837,.331,.191],[1.95,.776,.198,.118],[3.25,.754,.045,.027]],16);
  b.hull(slate,0,[[-5.14,-.676,.218,.113,.6],[-4.83,-.69,.284,.164,.57],
    [-3.21,-.724,.342,.169,.59],[-2.98,-.722,.338,.119,.61]],12);
  // Low, swept radio blades grow out of flared mounting shoes. The
  // lower one sits between the ducts, clear of the chin fairing.
  for(const [z,y,k] of [[-.18,1.018,1],[-2.81,-.76,-1]]){
    const blade=[[-.04,-.24,.27,.074,seam],[.012,-.21,.247,.068,steel],
      [.035,-.142,.206,.028,slate],[.257,.049,.224,.015,steel],
      [.284,.081,.221,.011,light],[.285,.087,.215,.002,seam]];
    detail.surface(steel,8,blade.length-1,(u,v,i,j)=>{
      const [h,a,b,w,c]=blade[j];
      return [w*Math.sin(tau*u),y+k*h,z+mix(a,b,.5+.5*Math.cos(tau*u)),c];
    });
  }
  // Offset optical tracker beside the windscreen. A black gasket
  // separates its convex blue-green lens from the swept fairing.
  detail.hull(slate,.379,[[-6.722,.58,.009,.01,1,0x91b6b5],[-6.699,.58,.074,.074,1,0x476f79],
    [-6.648,.58,.12,.12,1,0x213b4d],[-6.594,.58,.137,.137,1,ink],
    [-6.586,.58,.15,.15,1,light],[-6.553,.57,.169,.17,1,steel],
    [-6.464,.515,.191,.214,.82,0x798993],[-6.225,.485,.165,.166,.78,steel],
    [-5.97,.445,.089,.065,.84,slate]],16);
  cap(detail,0xa0babb,.379,.58,-6.722,.01,8);
}

// Span stations store the leading edge, trailing edge, camber and thickness.
// Shared chord stations keep slat seals and rudder gaps flush with the skin.
function foil(b,s,rows,colors,fin=false){
  const ts=[0,.023,.088,.155,.164,.38,.58,.729,.74,.862,.967,1];
  function point(q,t,k,d=0){
    const [,a,z,y,w]=sample(rows,q);
    const h=k*(w*(.04+Math.sin(Math.PI*t)**.64)+d);
    return fin?[s*(y+.27*q+h),q,mix(a,z,t)]:[s*q,y+h,mix(a,z,t)];
  }
  for(let j=1;j<rows.length;j++){
    const q=rows[j-1][0],Q=rows[j][0],base=colors[j-1];
    for(const k of sides)for(let i=1;i<ts.length;i++){
      const a=ts[i-1],z=ts[i];
      const col=i===4||i===8?seam:i===1?light:base;
      const tone=i>8 ? .76 : i<4 ? .9 : 1;
      const tint=new T.Color(col).multiplyScalar(tone*(k<0&&!fin ? .81 : 1));
      b.panel(tint,point(q,a,k),point(Q,a,k),point(Q,z,k),point(q,z,k));
    }
    for(const t of [0,1])b.panel(seam,point(q,t,1),point(Q,t,1),point(Q,t,-1),point(q,t,-1));
  }
  for(const q of [rows[0][0],rows.at(-1)[0]])b.surface(slate,ts.length-1,1,(u,v,i)=>point(q,ts[i],2*v-1));
  // Interpolate chord facets exactly for flush paint at oblique angles.
  return (q,t,k=1,d=.007)=>{
    let i=1;
    while(i<ts.length-1&&ts[i]<t)i++;
    const a=ts[i-1],z=ts[i],lo=point(q,a,k,d),hi=point(q,z,k,d);
    return lo.map((v,j)=>mix(v,hi[j],(t-a)/(z-a)));
  };
}

// Pair opposite arc vertices to close an even-sided tube without
// collapsed faces at the centre. The first pair straddles the crown.
function cap(b,col,x,y,z,r,n){
  b.surface(col,n/2-1,1,(u,v,i)=>{
    const a=(v ? -i : i+1)*tau/n;
    return [x+r*Math.sin(a),y+r*Math.cos(a),z];
  });
}

function planes(b,s,detail){
  const wing=foil(b,s,[[.53,-5,5.8,.14,.28],[1.54,-3.12,5.58,.188,.252],[2,-2.29,5.46,.19,.24],
    [2.94,-.912,5.361,.15,.203],[3.68,.147,5.3,.118,.175],[4.95,2,5.16,.06,.13],
    [5.56,2.9,5.08,0,.09],[5.78,3.2,5.05,0,.08],[6.46,4.15,4.99,0,.055]],
    [slate,steel,0x75848f,0x73828e,0x81919c,slate,snow,red]);
  const tail=foil(b,s,[[1.11,4.32,7.82,.13,.15],[1.84,4.98,7.95,-.016,.13],[3.42,6.4,8.23,-.35,.077],
    [3.75,6.7,8.29,-.414,.064],[3.88,6.81,8.31,-.44,.06]],[slate,steel,0x788693,seam]);
  const fin=foil(b,s,[[.35,1.7,6.94,1.27,.16],[.93,2.39,7.11,1.27,.144],[1.64,3.24,7.31,1.27,.127],
    [2.68,4.48,7.604,1.27,.096],[2.88,4.72,7.66,1.27,.09],[3.1,4.97,7.71,1.27,.07],
    [3.57,5.49,7.835,1.27,.044],[3.67,5.62,7.86,1.27,.04]],
    [seam,slate,0x566673,slate,snow,red,0x832f28],true);
  for(const k of sides){
    function patch(f,c,q,Q,a,A,n=1,m=1,d=.008){
      b.surface(c,n,m,(u,v)=>f(mix(q,Q,u),mix(a,A,v),k,d));
    }
    for(const q of [2,2.94,3.68,4.95,5.54])patch(wing,seam,q,q+.018,.024,.97,1,13);
    for(const q of [2.175,3.422,4.08,4.79,5.294]){
      patch(wing,slate,q,q+.096,.68,.83,1,5);
      patch(wing,light,q+.012,q+.078,.699,.783,1,4,.014);
    }
    patch(wing,slate,2.19,3.48,.371,.382,4);
    patch(wing,slate,2.19,3.48,.57,.58,4);
    patch(tail,seam,1.84,1.862,.05,.97,1,12);
    patch(tail,slate,3.414,3.43,.03,.73,1,10);
    for(const y of [.93,1.64,2.68])patch(fin,seam,y,y+.018,.033,.975,1,12);
    for(const y of [1.05,1.95,2.51])patch(fin,steel,y,y+.075,.687,.805,1,4);
    patch(fin,0xccc5a3,1.13,1.207,.34,.617,1,5);
    // Paired swept flashes against the charcoal tail.
    for(const t of [.305,.42])b.surface(t===.305?snow:light,6,2,(u,v)=>fin(1.76+.793*u,t+.159*u+.076*v,k));
    patch(fin,ink,3.204,3.456,.212,.592,2,6);
    patch(fin,steel,3.226,3.417,.236,.538,2,5,.013);
    // Low-visibility wing cockade.
    for(const [r,R,col] of [[.284,.372,seam],[.206,.284,light],[.004,.206,slate]])
      b.surface(col,20,2,(u,v)=>{
        const q=4.38+mix(r,R,v)*Math.cos(tau*u);
        return wing(q,.434+mix(r,R,v)*Math.sin(tau*u)/4,k,.011);
      });
  }
  // Removable tank covers follow the wing camber. The latch sits
  // across the centre of a recessed cap inside a bolted retaining ring.
  for(const [q,t,r,chord] of [[2.46,.47,.224,6.7],[3.18,.47,.187,5.9],[4.22,.621,.132,4.4]]){
    const cover=(a,f,h)=>wing(q+r*f*Math.cos(a),t+r*f*Math.sin(a)/chord,1,h);
    const rings=[[1,.01,seam],[.92,.019,light],[.71,.019,steel],[.65,.011,ink],[.56,.014,slate],[.01,.014,steel]];
    detail.surface(steel,16,rings.length-1,(u,v,i,j)=>{
      const [f,h,c]=rings[j];
      return [...cover(tau*u,f,h),c];
    });
    for(let j=0;j<8;j++){
      const a=j*tau/8;
      detail.surface(ink,1,1,(u,v)=>cover(a+.14*(u-.5),.749+.123*v,.023));
    }
    detail.surface(light,2,1,(u,v)=>wing(q+r*(u-.5)*.83,t+r*(v-.5)*.22/chord,1,.021));
  }
  // Boundary-layer fences with flanged feet spanning the leading slat.
  for(const q of [2.94,4.95]){
    const section=[[.023,.01],[.088,.105],[.155,.137],[.164,.134],[.38,.087],[.58,.008]];
    detail.surface(steel,6,section.length-1,(u,v,i,j)=>{
      const [t,h]=section[j];
      return [...wing(q+[-.044,-.014,-.008,0,.008,.014,.044][i],t,1,
        [.009,.018,h,h+.006,h,.018,.009][i]),[slate,steel,steel,light,steel,steel,slate][i]];
    });
  }
  // Seal strips and two staggered rows of countersunk fasteners run
  // along the spar. Split the walk line at the fences and filler caps.
  for(const t of [.214,.663]){
    detail.surface(slate,20,1,(u,v)=>wing(1.98+3.53*u,t+.004*v,1,.009));
    for(let i=0;i<35;i++)detail.surface(seam,1,1,(u,v)=>
      wing(2.017+.101*i+.016*u,t+.009+.003*v,1,.012));
  }
  for(const [q,Q] of [[2.04,2.87],[3.022,3.618],[3.741,4.88],[5.019,5.483]]){
    for(const t of [.264,.313])detail.surface(light,5,1,(u,v)=>wing(mix(q,Q,u),t+.006*v,1,.012));
    for(let i=0;i<4;i++){
      const p=(i+.5)/4;
      detail.surface(slate,1,1,(u,v)=>wing(mix(q,Q,p+.056*u),.27+.043*v,1,.014));
    }
  }
  for(const q of [2.34,2.73,3.39,4.04,4.68,5.24]){
    const chord=wing(q,1)[2]-wing(q,0)[2];
    accessCover(detail,(u,v,d)=>wing(q+.143*u,.459+.174*v/chord,-1,d));
  }
  // Underwing actuator shoes bridge the slat hinge. Separate inspection
  // panels and spar lines follow both faces of the tailplanes.
  for(const q of [2.26,2.78,3.18,3.86,4.55,5.22]){
    const rib=[[.092,.003],[.155,.045],[.164,.048],[.176,.046],[.227,.004]];
    detail.surface(steel,6,rib.length-1,(u,v,i,j)=>{
      const [t,h]=rib[j];
      return [...wing(q+.112*(u-.5),t,-1,.006+h*Math.sin(Math.PI*u)),
        [slate,steel,seam,light,steel][j]];
    });
  }
  for(const k of sides){
    for(const q of [2.11,2.56,3.16])
      accessCover(detail,(u,v,d)=>tail(q+.154*u,.442+.072*v,k,d),0x748491);
    for(const t of [.214,.628])detail.surface(slate,8,1,(u,v)=>tail(1.87+1.53*u,t+.009*v,k,.01));
    for(const h of [1.411,2.247])accessCover(detail,(u,v,d)=>fin(h+.152*u,.252+.052*v,k,d),slate);
  }
  // Rudder actuator covers and formation light louvers.
  for(const y of [1.085,1.988,2.55]){
    const ribs=[[.52,.01],[.67,.076],[.729,.085],[.74,.074],[.862,.009]];
    detail.surface(slate,6,ribs.length-1,(u,v,i,j)=>{
      const [t,h]=ribs[j];
      return [...fin(y+.124*(u-.5),t,1,.01+h*Math.sin(Math.PI*u)),j===2?light:slate];
    });
  }
  for(let i=0;i<=8;i++)detail.surface(seam,1,1,(u,v)=>fin(1.13+.077*v,.34+.034*i+.005*u,1,.014));
  // Bonded static dischargers project aft from the flying surfaces.
  for(const [surface,stations] of [[wing,[5.66,5.98,6.27]],[tail,[3.33,3.56,3.8]],[fin,[3.18,3.43,3.59]]]){
    for(const q of stations){
      const [x,y,z]=surface(q,1,1,0);
      detail.hull(seam,x,[[z-.085,y,.022,.022,1,light],[z+.026,y,.018,.018],
        [z+.04,y,.009,.009,1,ink],[z+.252,y,.006,.006,1,ink]],6);
    }
  }
  for(const q of [2.34,3.81,4.98]){
    const [x,y,z]=wing(q,.773,-1);
    b.hull(slate,x,[[z-.57,y+.065,.027,.037],[z-.14,y+.02,.107,.13,.8,steel],
      [z+.16,y-.014,.098,.102],[z+.54,y+.017,.015,.026,1,light]],10);
  }
  const x=s*6.44;
  b.hull(snow,x,[[2.42,0,.012,.012,1,ink],[2.58,0,.047,.047,1,seam],[2.93,0,.082,.082,1,slate],
    [3,0,.082,.082],[3.2,0,.082,.082],[3.22,0,.082,.082,1,amber],[3.31,0,.082,.082,1,amber],
    [3.34,0,.082,.082],[4.58,0,.082,.082],[4.67,0,.081,.081,1,slate],[5.02,0,.063,.063,1,ink]],12);
  cap(b,s===1?0x4edbbb:0xff5040,x,0,5.02,.063,12);
  // The outboard navigation lens faces abeam as well as aft. Recess
  // the reflector behind a rolled rim on the cylindrical tip rail.
  const lens=[[1,.044,slate],[.97,.082,steel],[.83,.096,light],
    [.76,.096,ink],[.65,.105,s===1?0x14b493:0xdb382c],[.01,.125,s===1?0x93e3cd:0xff9180]];
  detail.surface(steel,10,lens.length-1,(u,v,i,j)=>{
    const [r,w,c]=lens[j];
    return [x+s*w,.069*r*Math.sin(tau*u),3.694+.192*r*Math.cos(tau*u),c];
  });
}

function engine(b,s,detail){
  const x=s*1.09,y=-.18;
  const skin=shell(b,x,[
    [-2.23,-.41,.624,.422,.43,light],[-2.136,-.41,.636,.44,.43,slate],
    [-1.94,-.41,.646,.461,.45,steel],[-.63,-.37,.7,.59,.54,0x7e909b],
    [.43,-.308,.757,.68,.73,0x758695],[2,-.204,.82,.8,1,steel],
    [3.39,-.19,.791,.788,1,steel],[4.44,y,.754,.754,1,slate],
    [5.25,y,.733,.733,1,steel],[5.47,y,.723,.723,1,seam],
    [5.52,y,.724,.724,1,0x928e86],[5.89,y,.7,.7,1,0x554f4a],
    [6.04,y,.696,.696,1,0x918e86],[6.12,y,.694,.694,1,ink],
    [6.24,y,.693,.693,1,steel],[6.34,y,.68,.68,1,ink]
  ],24);
  // Duct lip, throat, variable ramp and shadowed compressor.
  b.hull(ink,x,[[-2.23,-.41,.624,.422,.43,light],[-2.234,-.41,.566,.371,.46,steel],
    [-2.157,-.41,.561,.36,.46,seam],[-1.68,-.41,.514,.33,.56],[-1.27,-.41,.455,.323,.78,0x070d14],
    [-1.24,-.41,.006,.006,1,0x070d14]],24);
  for(let j=0;j<11;j++){
    const blade=(a,r,z)=>[x+Math.sin(a)*r,-.41+Math.cos(a)*r,z],a=tau*j/11;
    b.panel(0x1c242a,blade(a,.09,-1.355),blade(a+.29,.09,-1.36),blade(a+.64,.308,-1.36),blade(a+.43,.308,-1.355));
  }
  b.tube(seam,x,-.41,-1.58,.265,.017,.117,12);
  b.panel(slate,[x-.524,-.14,-2.16],[x+.524,-.14,-2.16],[x+.511,-.269,-1.716],[x-.511,-.269,-1.716]);
  b.panel(steel,[x-.486,-.161,-2.14],[x+.486,-.161,-2.14],[x+.486,-.183,-2.064],[x-.486,-.183,-2.064]);
  const strip=(c,z,Z,a,A,n=1,m=1)=>b.surface(c,n,m,(u,v)=>skin(mix(z,Z,u),s*mix(a,A,v)));
  for(const z of [-1.94,-.63,.43,2,3.39,4.44,5.25,5.89])strip(seam,z,z+.023,0,23.99,1,24);
  strip(seam,-1.93,3.39,8.97,9.08,9);
  strip(seam,-1.93,3.39,13,13.11,9);
  strip(slate,-.59,1.968,9.13,11.26,6,4);
  for(let i=0;i<7;i++)strip(ink,-1.655+i*.116,-1.6+i*.116,6.84,8.26,1,3);
  strip(red,-2.119,-2.017,5.13,9.02,1,5);
  strip(snow,-1.85,-1.11,5.51,5.84,3);
  for(let i=0;i<4;i++)strip(seam,4.533+i*.152,4.627+i*.152,9.36,10.73,1,3);
  // Two downward firing countermeasure cartridges with individual
  // cell mouths and bright retaining lips on the aft engine fairing.
  for(const z of [3.49,3.94]){
    const cassette=(c,Z,a,w,h,d,n=1)=>detail.surface(c,1,n,(u,v)=>skin(Z+u*w,s*(a+v*h),d));
    cassette(slate,z,9.15,.41,1.68,.012,4);
    for(let i=0;i<5;i++)for(let j=0;j<4;j++){
      const Z=z+.018+i*.076,a=9.23+j*.39;
      cassette(light,Z,a,.066,.332,.02);
      cassette(ink,Z+.006,a+.038,.054,.256,.023);
    }
  }
  // Ramp stiffeners follow the angle of the compression surface.
  for(let j=-2;j<=2;j++){
    const X=x+j*.183;
    detail.panel(seam,[X-.016,-.147,-2.16],[X+.016,-.147,-2.16],
      [X+.009,-.276,-1.716],[X-.009,-.276,-1.716]);
  }
  // A folded intake guide below the ramp, tied into the duct floor.
  // The bright leading bevel turns dark as it curves into the throat.
  const guide=[[-2.211,.007,light],[-2.191,.019,steel],[-2.12,.022,slate],
    [-1.934,.016,seam],[-1.74,.005,ink]];
  detail.surface(slate,4,guide.length-1,(u,v,i,j)=>{
    const [z,w,c]=guide[j],q=(z+2.211)/.471;
    return [x+s*(.178+.019*q+[-1,-1,0,1,1][i]*w),
      mix(-.12-.135*q,-.789+.033*q,[0,.95,1,.95,0][i]),z,c];
  });
  for(const z of [.75,1.51,2.38,3.02])
    accessCover(detail,(u,v,d)=>skin(z+.251*u,s*(8.06+.618*v),d));
  // The outer cooling slots have staggered swept lips casting a shadow
  // over the throat. Keep them clear of the white intake stripe.
  for(let i=0;i<7;i++)detail.surface(steel,3,3,(u,v,k,j)=>{
    const z=-1.692+i*.116+[0,.058,.072,.079][j]+.018*u;
    return [...skin(z,s*(6.82+1.47*u),.009+[0,.044,.044,0][j]*Math.sin(Math.PI*u)),
      [steel,light,slate,ink][j]];
  });
  // Paired ventral strakes cant out from the engine bays. Keep the
  // broad root fillet buried in the curved nacelle, taper to a fine tip.
  const strake=[[-.824,4.206,5.53,.111,seam],[-.896,4.269,5.56,.096,steel],
    [-.943,4.337,5.589,.048,slate],[-1.233,4.89,5.704,.027,steel],
    [-1.294,5.034,5.718,.019,slate],[-1.295,5.055,5.702,.003,seam]];
  detail.surface(steel,10,strake.length-1,(u,v,i,j)=>{
    const [h,a,b,w,c]=strake[j],t=.5-.5*Math.cos(tau*u);
    return [x+s*(.166-.38*(h+.89)+w*Math.sin(tau*u)*(1.28-.64*t)),h,mix(a,b,t),i===0||i===10?light:c];
  });
  // Articulated petals with raised stiffeners, a scalloped inner edge
  // and the interleaved dark seal strips showing between petals.
  const polar=(a,r,z)=>[x+r*Math.sin(a),y+r*Math.cos(a),z];
  b.tube(ink,x,y,6.32,.801,.674,.56,32);
  b.hull(ink,x,[[7.12,y,.56,.56,1,0x77675d],[7.06,y,.517,.517,1,0x594840],
    [6.667,y,.482,.482,1,0x422d27],[6.38,y,.442,.442,1,0x241e1b]],32);
  cap(b,0x281f1b,x,y,6.38,.451,24);
  // Stepped centrebody and flame-holder rings inside the afterburner.
  detail.hull(ink,x,[[6.389,y,.14,.14],[6.41,y,.128,.128,1,0x6b4937],
    [6.459,y,.117,.117,1,0xa87450],[6.474,y,.102,.102,1,0x42322e],
    [6.528,y,.051,.051,1,0x734c34],[6.543,y,.003,.003]],16);
  for(const r of [.204,.336,.416]){
    detail.surface(0xb06b43,32,2,(u,v,i,j)=>[
      ...polar(u*tau,r+.018*(v-.5),j===1?6.455:6.405),j===1?0xcf8958:0x563d2e
    ]);
  }
  for(let i=0;i<16;i++){
    const angle=u=>(i+u)*tau/16;
    detail.surface(0x482d22,2,1,(u,v,k)=>[
      ...polar(angle(.105*(u-.5)),.125+.298*v,k===1?6.47:6.392),k===1?0x996341:0x412a1f
    ]);
    // Folded seals on the inside of the variable-area exhaust.
    detail.surface(0x6e564c,3,3,(u,v,k,j)=>{
      const r=[.437,.466,.489,.509][j],z=[6.46,6.71,6.875,7.047][j];
      return [...polar(angle(.014+.972*u),r+(!k||k===3?.014:0),z),
        !k||k===3?0x302626:[0x563b30,0x6a4a3a,0x8d7261,0x79665e][j]];
    });
    // Each petal pivots under a clevis on the synchronising ring.
    const linkage=[[6.014,.7,slate],[6.085,.743,steel],[6.22,.744,steel],
      [6.248,.735,light],[6.278,.734,seam],[6.355,.718,steel]];
    detail.surface(steel,4,linkage.length-1,(u,v,k,j)=>{
      const [z,r,c]=linkage[j];
      return [...polar(angle(.32+.36*u),k===0||k===4?.69:r,z),c];
    });
    // Run the hinge pin through both cheeks, with a washer at each end.
    const pin=[[.275,.002,ink],[.275,.019,light],[.31,.019,slate],
      [.69,.019,slate],[.725,.019,light],[.725,.002,ink]];
    detail.surface(steel,8,pin.length-1,(u,v,k,j)=>{
      const [t,r,c]=pin[j];
      return [...polar(angle(t),.714+r*Math.cos(u*tau),6.24+r*Math.sin(u*tau)),c];
    });
    const rings=[[6.244,.701,0x736e69],[6.361,.709,0x99958d],[6.49,.688,0x756b64],
      [7.121,.582,i%2?0x67605d:0x6f6965],[7.17,.573,0xb1aaa0],[7.136,.553,0x413934],[6.872,.493,0x66574b]];
    b.surface(steel,4,rings.length-1,(u,v,k,j)=>{
      const [z,r,c]=rings[j],edge=k===0||k===4;
      return [...polar(angle(.026+.948*u),r+(edge?-.008:k===2?.008:0),z-(edge&&j===4?.017:0)),edge?0x443f3d:c];
    });
    b.panel(0xb1a699,polar(angle(.386),.718,6.329),polar(angle(.614),.718,6.329),
      polar(angle(.545),.646,6.82),polar(angle(.455),.646,6.82));
    for(const [r,R,c] of [[.144,.214,0x99462a],[.338,.406,0x9c4829],[.208,.34,0x603427]]){
      b.panel(c,polar(angle(.07),r,6.411),polar(angle(.93),r,6.411),
        polar(angle(.93),R,6.401),polar(angle(.07),R,6.401));
    }
  }
}

function cockpit(b,detail){
  // Sill, glare shield, seat and pilot. The flight helmet sits high
  // against the seat so the visor reads through the side window.
  b.hull(ink,0,[[-6.71,.447,.136,.107],[-6.03,.53,.418,.173],[-5.48,.562,.529,.22],
    [-4.51,.61,.614,.246],[-3.74,.739,.566,.214],[-3.13,.891,.411,.116]],20);
  b.hull(seam,0,[[-6.21,.676,.185,.045],[-5.78,.748,.317,.161,.6],
    [-5.36,.764,.344,.213,.6,ink],[-5.346,.757,.01,.01]],14);
  b.hull(ink,0,[[-4.625,.878,.238,.187,.54],[-4.38,.982,.297,.361,.42],
    [-4.15,1.012,.279,.333,.47,slate],[-3.91,.908,.226,.164,.71]],12);
  b.hull(0x3b4539,0,[[-5.11,.845,.079,.072],[-4.86,.907,.278,.193,.77],
    [-4.652,.958,.311,.205,.66],[-4.487,.911,.253,.169,.73]],14);
  b.hull(0xbfc3b7,0,[[-4.99,1.23,.057,.074],[-4.924,1.232,.155,.164],
    [-4.781,1.222,.186,.201],[-4.675,1.216,.17,.185],[-4.595,1.206,.114,.126],
    [-4.556,1.201,.028,.05]],18);
  b.hull(ink,0,[[-5.041,1.228,.061,.034],[-5.006,1.248,.148,.081,.78,0x384246],
    [-4.924,1.256,.183,.094,.74,0x101a22],[-4.804,1.248,.188,.053,.79,seam]],14);
  b.hull(slate,0,[[-5.052,1.121,.055,.061,.66],[-4.99,1.106,.103,.097,.71],[-4.861,1.111,.115,.11]],12);
  for(const s of sides){
    b.hull(0x515742,s*.235,[[-5.317,.858,.047,.076],[-5.061,.836,.086,.082],
      [-4.821,.94,.109,.118],[-4.679,.951,.101,.108]],10);
    b.hull(0x9f9677,s*.16,[[-4.941,.939,.041,.112],[-4.818,1.009,.047,.098],[-4.555,1.087,.038,.045]],8);
    b.hull(slate,s*.167,[[-4.872,1.196,.028,.072],[-4.788,1.187,.045,.089],
      [-4.719,1.18,.028,.068]],10);
    b.hull(amber,s*.265,[[-4.443,1.199,.016,.062],[-4.363,1.226,.044,.083],[-4.298,1.2,.021,.07]],8);
    // Visor pivots, headset cups, harness buckles and seat guide rails.
    for(const [z,y,r] of [[-4.826,1.251,.043],[-4.766,1.179,.069]]){
      detail.surface(slate,10,4,(u,v,i,j)=>{
        const radius=r*[.97,1,.84,.72,.03][j];
        return [s*[.174,.21,.218,.223,.223][j],y+radius*Math.cos(tau*u),z+radius*Math.sin(tau*u),
          [ink,slate,light,seam,steel][j]];
      });
    }
    detail.hull(steel,s*.162,[[-4.855,1.068,.057,.023,.45,ink],[-4.847,1.079,.06,.026,.4,light],
      [-4.779,1.082,.061,.026,.4,steel],[-4.764,1.072,.048,.014,.45,ink]],8);
    detail.hull(slate,s*.229,[[-4.36,1.14,.024,.18,.32],[-4.323,1.143,.026,.201,.32,light],
      [-4.265,1.142,.026,.201,.32,slate]],8);
    // Combiner side brackets rise above the glare shield.
    detail.hull(seam,s*.121,[[-5.69,.933,.024,.033],[-5.561,1.027,.021,.14,.43,slate],
      [-5.535,1.044,.019,.129,.48,ink],[-5.461,.969,.022,.046]],6);
  }
  detail.panel(0x497271,[-.121,.996,-5.638],[.121,.996,-5.638],[.121,1.157,-5.531],[-.121,1.157,-5.531]);
  // Ribbed oxygen hose curves down from the mask to the left console.
  detail.surface(slate,8,25,(u,v,i,j)=>{
    const r=j%2?.031:.038,a=tau*u,dz=.035-.102*Math.PI*Math.cos(Math.PI*v);
    const length=Math.hypot(.245,.209),c=.245/length,s=.209/length;
    const radial=r*Math.cos(a),bend=r*Math.sin(a)/Math.hypot(length,dz);
    return [-.245*v+s*radial+c*dz*bend,1.088-.209*v-c*radial+s*dz*bend,
      -5.016-.102*Math.sin(Math.PI*v)+.035*v+length*bend,j%2?ink:slate];
  });
  const rows=[[-6.72,.457,.155,.088],[-6.33,.498,.317,.332],[-5.84,.538,.463,.61],
    [-5.498,.56,.531,.78],[-5.407,.565,.541,.8],[-5.06,.584,.587,.888],[-4.696,.607,.607,.889],
    [-4.227,.666,.604,.811],[-4.103,.688,.593,.778],[-3.723,.747,.566,.673],[-3.125,.854,.496,.465]];
  function canopy(z,t,d=0){
    const [,y,w,h]=sample(rows,z),a=(t-.5)*Math.PI;
    return [(w+d)*Math.sin(a),y+(h+d)*Math.cos(a),z];
  }
  for(const [z,Z] of [[-5.498,-5.407],[-4.227,-4.103]]){
    b.surface(ink,24,4,(u,v,i,j)=>[...canopy(mix(z,Z,v),u,j===0||j===4?.005:.018),[ink,light,steel,slate,ink][j]]);
    for(let i=1;i<24;i++)detail.surface(light,1,1,(u,v)=>
      canopy(mix(z,Z,.39+.22*u),(i+.24*(v-.5))/24,.024));
  }
  for(const s of sides)b.surface(slate,4,rows.length-1,(u,v,i,j)=>{
    const [z,y,w]=rows[j];
    return [s*(w+[.007,.025,.016,-.024,-.12][i]),y+[.069,.024,-.013,-.086,-.161][i],z,[ink,light,steel,slate,seam][i]];
  });
  // The glazing is submitted last for depth testing against the cockpit
  // without a second material. Raised rails and bows remain opaque.
  const start=b.count;
  b.surface(ink,24,rows.length-1,(u,v,i,j)=>{
    const c=[0x243344,0x334951,0x415965,0x6c8487,0x95a4a0,0x7d969f,0x627989,
      0x556e80,0x4a677b,0x405968,0x496272,0x688293,0x8ca1a7][Math.min(i,24-i)];
    return [...canopy(rows[j][0],u),c];
  });
  const mesh=b.finish('Twin fin interceptor'),g=mesh.geometry;
  const rgb=g.attributes.color,rgba=new Float32Array(4*rgb.count);
  for(let i=0;i<rgb.count;i++){
    const z=g.attributes.position.getZ(i),y=g.attributes.position.getY(i);
    const tinted=z< -5.498||z> -4.103 ? .73 : y>1.4 ? .42 : .205;
    const alpha=i<g.index.getX(start) ? 1 : tinted;
    rgba.set([rgb.getX(i),rgb.getY(i),rgb.getZ(i),alpha],4*i);
  }
  g.setAttribute('color',new T.BufferAttribute(rgba,4));
  mesh.material.transparent=true;
  mesh.material.forceSinglePass=true;
  return mesh;
}

// Both contacts use this same tooling and paint. Their maneuvers are the
// pilot's only visual evidence during the challenge.
export function interceptor(){
  const b=metalwork(),detail=metalwork();
  airframe(b,detail);
  for(const s of sides){
    planes(b,s,detail);
    engine(b,s,detail);
  }
  // Preserve the main batch's baked lighting and shared distance tiers.
  const body=cockpit(b,detail),fittings=detail.finish('Interceptor flight hardware');
  fittings.userData.closeFittings=true;
  body.add(fittings);
  return body;
}
