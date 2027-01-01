// Atlas tanker. One opaque batch with flush markings and one batch for
// navigation lamps. Axes follow the aircraft, nose down local -Z.
import * as T from './three.module.js';
import {metalwork} from './pursuit.js';

const tau=2*Math.PI,sides=[-1,1],mix=(a,b,t)=>a+(b-a)*t;
const skin=0x818c96,upper=0x959fa7,lower=0x747e86,seam=0x475663,steel=0x677581,
  graphite=0x293743,black=0x121a20,lip=0xb6c1c5,ice=0xd8dedc,amber=0xedb83c,red=0xbc4439;
// Body stations give longitudinal position, local centre and two radii.
// The raised tail leaves room for the operator blister and yaw bearing.
const body=[
  [-21,-.35,.03,.03],[-20.92,-.37,.36,.28],[-20.64,-.4,.71,.55],[-20,-.42,1.1,.83],
  [-19.42,-.41,1.31,1],[-19,-.38,1.42,1.10],[-18.5,-.34,1.55,1.2],
  [-17.6,-.16,1.73,1.57],[-16.9,-.08,1.82,1.78],[-16,-.03,1.9,1.89],
  [-15.1,0,1.946,1.965],[-14,0,1.97,2],[-11,0,1.99,2],[-6,0,2,2],[6,0,2,2],
  [9,.105,1.91,1.9],[11,.30,1.79,1.68],[13,.56,1.56,1.40],[15,.82,1.34,1.14],
  [17,1.05,1.14,.95],[19,1.2,.83,.72],[20.3,1.31,.605,.52],[21,1.35,.45,.39],
  [21.71,1.38,.269,.257],[22,1.4,.18,.18]
];
// Airfoil stations give span, leading edge, trailing edge, centre and depth.
const wing=[
  [1.3,-5.09,4.13,-.91,.64],[2,-4.6,4.4,-.85,.61],[4.1,-3.1,5.24,-.65,.535],
  [6.7,-1.25,6.27,-.4,.44],[9.5,.77,7.16,-.13,.37],[12.5,2.94,8.12,.15,.3],
  [15.21,4.89,9.06,.41,.242],[17.8,6.75,9.95,.65,.19],[19.8,8.19,10.58,.84,.136],
  [21,9.04,10.96,.952,.105],[21.5,9.4,11.1,1,.085]
];
const tail=[[.64,14.4,19,1.5,.3],[3.8,16.58,20.04,1.73,.215],[7.22,18.94,21.17,1.97,.108],[7.6,19.2,21.3,2,.09]];
const fin=[[1.35,9.65,20.8,0,.47],[2.45,13,21,0,.37],[4.4,14.74,21.23,0,.285],
  [6.5,16.62,21.47,0,.19],[7.62,17.62,21.6,0,.135],[8.05,18,21.65,0,.12]];
const doors=[[-15.24,.92,1.18,1.04],[-13.35,3.37,.99,1.08],[6.42,1.01,1.19,.99]];

function section(table,q){
  let i=1;
  while(i<table.length-1&&q>table[i][0])i++;
  const a=table[i-1],b=table[i],t=(q-a[0])/(b[0]-a[0]);
  return a.map((v,k)=>mix(v,b[k],t));
}
function onBody(z,a,lift=0){
  const [,y,w,h]=section(body,z);
  return [(w+lift)*Math.sin(a),y+(h+lift)*Math.cos(a),z];
}

// Vector stencils follow the skin curvature without a texture atlas.
const glyph={
  A:[[0,1,.45,0],[.55,0,1,1],[.2,.59,.8,.59]],
  T:[[0,0,1,0],[.5,0,.5,1]],L:[[0,0,0,1],[0,1,1,1]],
  S:[[1,0,.06,0],[0,0,0,.46],[0,.5,1,.5],[1,.54,1,1],[0,1,.96,1]],
  0:[[0,.12,0,.88],[1,.12,1,.88],[.12,0,.88,0],[.12,1,.88,1],
     [0,.15,.15,0],[.85,0,1,.15],[0,.85,.15,1],[.85,1,1,.85]],
  7:[[0,0,1,0],[1,0,.25,1]]
};
function lettering(b,text,paint,pixel){
  for(let n=0;n<text.length;n++){
    for(const [x0,y0,x1,y1] of glyph[text[n]]){
      const dx=(x1-x0)*.68,dy=y1-y0,d=.082/Math.hypot(dx,dy);
      b.surface(paint,3,1,(u,v)=>{
        const x=1.03*n+.68*x0+dx*u+(2*v-1)*dy*d;
        return pixel(x,y0+dy*u-(2*v-1)*dx*d);
      });
    }
  }
}

// Work in metres in the tangent plane of each panel. The callback projects
// the rings back onto the skin, including the twist along swept panels.
function inset(b,project,rings,n=16){
  b.surface(steel,n,rings.length-1,(u,v,i,j)=>{
    const [r,h,c]=rings[j];
    return [...project(r*Math.cos(u*tau),r*Math.sin(u*tau),h),c];
  });
}
// Fasteners account for nearly a thousand fittings. One raised centre
// and an octagonal edge keep the close airframe within a 16-bit index.
function screw(b,project){
  b.surface(seam,2,2,(u,v,i,j)=>{
    if(i===1&&j===1)return [...project(0,0,.006),lip];
    const d=i===1||j===1?.022:.01555;
    return project((2*u-1)*d,(2*v-1)*d,0);
  });
}

function bodyDetail(b,s,patch){
  // Lightning diverters on the radome and two short air-data probes.
  for(const a of [.29,.93,1.6,2.3,2.85]){
    b.surface(steel,8,1,(u,v)=>onBody(-20.89+1.4*u,s*(a+.026*v),.014));
  }
  for(const z of [-17.01,-16.18]){
    const [x,y]=onBody(z,s*1.62);
    b.hull(steel,x,[[z-.42,y,.018,.018,1,lip,.16*s],[z-.18,y,.031,.034,1,steel,.16*s],
      [z-.04,y,.096,.089,1,seam,.104*s],[z+.13,y,.118,.096],[z+.34,y,.035,.02]],12);
  }
  for(const z of [-14.04,-9.85,-6.86,-2.37,2.62,6.17,10.78,14.97,18.84]){
    const h=section(body,z)[3];
    // Keep the rows clear of glazing, the tail vents and the belly stripe.
    for(const a of [.25,.4,.55,.7,.85,2.24,2.39,2.54,2.69,2.84,2.99]){
      screw(b,(x,t,d)=>onBody(z+x,s*(a+t/h),.012+d));
    }
  }
  // Lap joints on the crown and flanks follow the actual body sections.
  for(const a of [.43,.83,1.929,2.344]){
    b.surface(steel,body.length-10,1,(u,v,i)=>onBody(body[i+6][0],s*(a+.011*v),.009));
  }
  // Forward avionics covers and paired aft pressure relief shutters.
  for(const [z,a,r] of [[-17.44,2.05,.209],[-9.3,2.03,.275],[7.97,1.82,.253],[11.64,2.2,.318]]){
    const h=section(body,z)[3];
    const point=(x,t,d)=>onBody(z+x,s*(a+t/h),.012+d);
    inset(b,point,[[r,0,graphite],[r*.92,.018,lip],[r*.84,.012,steel],[.001,.012,lower]],20);
    for(let j=-2;j<=2;j++){
      b.surface(seam,5,2,(u,v)=>point((u-.5)*r*(1.24-.103*Math.abs(j)),r*(j*.232+v*.149),.021+.021*v));
    }
  }
  // The dark rails frame the amber centre stripe. Breaks leave room for
  // paired alignment chevrons visible from the receiver's cockpit.
  const belly=(z,x,d)=>onBody(z,s*(Math.PI-x/section(body,z)[2]),d);
  for(const [z,end] of [[-14,-6],[-6,6],[6,9],[9,11],[11,12.65]]){
    b.surface(graphite,4,1,(u,v)=>belly(mix(z,end,u),.078+.062*v,.024));
  }
  for(const z of [6.43,7.38,8.33,9.28,10.23,11.18,12.13]){
    for(const [offset,col] of [[0,graphite],[.055,amber]]){
      b.surface(col,9,1,(u,v)=>belly(z+.41*u+offset+v*(.19-2*offset),.177+.621*u,.027+offset*.12));
    }
  }
  // Door locks, doubled sill plates and warning paint.
  for(const [z,w,a,h] of doors){
    patch(steel,z+.141,w-.282,a+h+.015,.044,.023,8,1);
    for(let j=0;j<(w>2?8:3);j++){
      const p=z+.181+j*(w-.39)/(w>2?7:2);
      patch(graphite,p,.078,a+h-.091,.062,.024);
      patch(lip,p+.018,.042,a+h-.081,.037,.029);
    }
    for(const t of [.23,.72])patch(ice,z+.055,.056,a+h*t,.111,.031);
    patch(red,z+w-.163,.042,a+.076,.13,.029);
  }
}

// Door profiles follow the belly. The central guidance stripe stays clear
// of the recessed locks and raised hinge covers along the outer edges.
function gearDoors(b,s,patch,detail){
  for(const [z,l,split] of [[-16.4,2.8,.33],[-3.87,6.72,.59]]){
    const panel=(u,v,h)=>onBody(z+l*u,s*(2.57+.474*v),h);
    for(const e of [0,1]){
      patch(seam,z+e*l,.042,2.57,.474,.016,1,6);
      patch(seam,z,l,2.57+e*.474,.018,.016,8,1);
    }
    b.surface(graphite,2,6,(u,v,i)=>[
      ...panel(split+.063*(1-v)+.05*(u-.5)/l,v,.019),i===2?lip:seam
    ]);
    for(const t of [.12,.29,.74,.9]){
      const n=detail?4:2;
      b.surface(steel,n,n,(u,v,i,j)=>{
        const crown=Math.sin(Math.PI*v)*Math.sin(Math.PI*u);
        return [...panel(t+.37*(u-.5)/l,.048+.18*v,.019+.06*crown),
          !j||j===n?seam:i===n/2?lip:steel];
      });
      if(detail){
        const point=(x,y,h)=>panel(t+x/l,.855+y,.018+h);
        inset(b,point,[[.074,0,graphite],[.059,.01,steel],[.043,.008,lip],[.001,.008,seam]],10);
        b.surface(graphite,1,1,(u,v)=>point((u-.5)*.072,(v-.5)*.021,.012));
      }
    }
  }
}

function fuselage(b,close,detail,glass){
  const rows=close?body:body.filter((_,i)=>[0,2,4,7,9,12,14,16,18,20,22,24].includes(i));
  const steps=detail?96:close?40:10;
  b.surface(skin,steps,rows.length-1,(u,v,i,j)=>{
    const [z,y,w,h]=rows[j],a=u*tau;
    return [w*Math.sin(a),y+h*Math.cos(a),z,
      z<=-19.42?seam:Math.cos(a)>.45?upper:Math.cos(a)<-.45?lower:skin];
  });
  b.disk(graphite,0,-.35,-21,.031,8);
  b.disk(black,0,1.4,22,.18,12);
  if(!close)return;

  // Join lines, pressure bulkheads, nose radome and APU exhaust ring.
  for(const z of [-19.39,-14.1,-10.46,-6.97,-2.5,2.5,6,10.95,15.1,18.96,20.98]){
    b.surface(seam,steps,1,(u,v)=>onBody(z+v*.031,u*tau,.009));
  }
  b.tube(steel,0,1.4,21.97,.114,.186,.171,20);
  b.tube(graphite,0,1.4,22,.089,.157,.155,20);
  b.surface(lip,20,1,(u,v)=>[Math.sin(u*tau)*(.155+v*.016),1.4+Math.cos(u*tau)*(.155+v*.016),22.089]);

  for(const s of sides){
    const patch=(col,z,l,a,h,lift=.02,n=2,m=2)=>
      b.surface(col,n,m,(u,v)=>onBody(z+u*l,s*(a+h*v),lift));
    if(detail)bodyDetail(b,s,patch);
    // Faceted glazing curves around the nose. The upper lip picks up sky.
    const panes=[
      [[-17.27,.04],[-17.18,.69],[-18.24,.042],[-17.97,.762]],
      [[-17.15,.736],[-16.92,.927],[-17.92,.801],[-17.49,1.035]],
      [[-16.85,.932],[-16.09,.967],[-17.41,1.055],[-16.1,1.214]],
      [[-16.01,.974],[-15.42,.987],[-16.017,1.215],[-15.46,1.224]]
    ];
    const nx=detail?8:6,ny=detail?6:4;
    const front=b.count;
    for(const [a,d,c,e] of panes){
      b.surface(black,nx,ny,(u,v,i,j)=>{
        const at=k=>mix(mix(a[k],d[k],u),mix(c[k],e[k],u),v);
        return [...onBody(at(0),s*at(1),.022),!i||i===nx||!j||j===ny?graphite:
          j===1?0x658096:v<.5?0x364d61:0x162632];
      });
    }
    glass.push([front,b.count]);
    b.surface(black,4,1,(u,v)=>onBody(-18.04+.56*u,s*(.53-.3*u+.026*v),.048));
    // Cargo hatch and access doors have rounded corners, gasket edges,
    // handles, hinge plates and emergency release paint.
    for(const [z,w,a,h] of doors){
      for(const k of sides){
        patch(graphite,z+.123,w-.246,a+h*.5+k*h*.5-.009,.018,.019,6,1);
        patch(graphite,z+w*.5+k*w*.5-.02,.04,a+.06,h-.12,.019,1,9);
        for(const l of sides)b.surface(graphite,8,1,(u,v)=>{
          const r=.125+.036*(v-.5);
          const x=k*(w*.5-.125+r*Math.cos(.25*tau*u));
          const t=l*(h*.5-.0625+.5*r*Math.sin(.25*tau*u));
          return onBody(z+w*.5+x,s*(a+h*.5+t),.019);
        });
      }
      for(const f of [.1,.8])patch(steel,z-.096,.22,a+h*f,.047,.032);
      patch(graphite,z+.7*w,.2,a+.44,.074);
      patch(lip,z+.7*w+.022,.132,a+.455,.025,.033);
      patch(red,z+.68*w,.215,a+.33,.027);
    }
    const windows=b.count;
    for(const z of [-14.81,-12.78,-10.78,6.96,8.34,9.84]){
      b.surface(black,detail?14:10,3,(u,v,i,j)=>{
        const r=[.002,.143,.175,.195][j];
        return [...onBody(z+Math.cos(tau*u)*r,s*(1.37+Math.sin(tau*u)*r*.5),.022),
          [0x304451,black,lip,graphite][j]];
      });
    }
    glass.push([windows,b.count]);
    lettering(b,'ATLAS',graphite,(x,y)=>onBody(-8.42+s*(1.33-x*.555),s*(1.21+.278*y),.017));
    for(let i=0;i<6;i++)patch(graphite,-16.7+i*.132,.07,1.684,.17);
    patch(amber,-16.52,.68,1.51,.065);
    b.surface(amber,1,1,(u,v)=>onBody(-15.84+.271*u,s*(1.542+(v-.5)*.196*(1-u)),.026));
    gearDoors(b,s,patch,detail);
    // Tapered wing-root fillet enclosing the retractable landing gear.
    b.hull(lower,s*1.54,[[-6.78,-.98,.085,.096],[-5.24,-1,.358,.396],
      [-3.23,-1.065,.568,.506],[2.8,-1.07,.586,.512],[4.54,-1.008,.36,.31],
      [5.34,-.941,.056,.064]],14);
    for(const z of [-12.64,-6.22,5.46,8.53])patch(lip,z,.57,1.805,.054);
    for(const z of [14.32,14.49,14.66,14.83,15])patch(graphite,z,.102,1.61,.23);
  }
  // Centreline reference for formation flight, stopping at the blister.
  const marks=[-18.3,-17.6,-16.9,-16,-15.1,-14,-11,-6,6,9,11,12.72];
  b.surface(amber,2,marks.length-1,(u,v,i,j)=>{
    const z=marks[j],w=section(body,z)[2];
    return onBody(z,Math.PI+(u-.5)*.155/w,.022);
  });
  for(const [z,y,h] of [[-8.19,1.96,.57],[-5.78,1.98,.33],[4.91,1.94,.46]]){
    b.wing(1,[[y,z,z+.89,0,.058],[y+h,z+.53,z+.84,0,.027]],[steel],true);
  }
  b.hull(upper,0,[[-3.84,1.939,.092,.104],[-3,1.931,.35,.297],[-1.79,1.96,.362,.29],[-.74,1.967,.063,.08]],16);
  // Recess the beacon in a stepped, oval collar on the crown.
  inset(b,(x,t,h)=>onBody(1.61+1.48*t,x*.5,h),
    [[.173,.006,seam],[.147,.024,steel],[.114,.041,lip],[.07,.043,graphite]],12);
}

function controlDetail(b,rows,pt,a,d,k,j){
  if(d-a<.7)return;
  const main=rows===wing;
  // Narrow spanwise recess and raised trim tab. Keep the tab inside
  // the original trailing edge, even on the short outer wing sections.
  const span=[.055,.067,.082,.918,.933,.945];
  const chord=[.843,.854,.87,.972,.978];
  b.surface(seam,5,4,(u,v,i,r)=>{
    const rim=!i||i===5||!r||r===4;
    return [...pt(mix(a,d,span[i]),chord[r],k,rim?.007:.022),
      rim?graphite:r===1?steel:r===3?lip:j%2?skin:lower];
  });
  for(const f of [.19,.8]){
    const q=mix(a,d,f);
    b.surface(steel,4,5,(u,v,i,r)=>{
      const h=[0,.032,.055,.055,.032,0][r]*Math.sin(Math.PI*u);
      return [...pt(q+.117*(u-.5),.794+.133*v,k,.023+h),!i||i===4?seam:r===3?lip:steel];
    });
  }
  if(!main)return;
  // Reinforcing straps and removable leading-edge panels.
  for(const f of [.072,.489,.906]){
    const q=mix(a,d,f);
    b.surface(steel,2,8,(u,v,i)=>[...pt(q+.052*(u-.5),.011+.107*v,k,.013),i===1?lip:seam]);
  }
  for(const t of [.165,.51]){
    const length=section(rows,(a+d)/2);
    for(let i=0;i<5;i++){
      const q=mix(a,d,(i+.5)/5);
      screw(b,(x,y,h)=>pt(q+x,t+y/(length[2]-length[1]),k,.012+h));
    }
  }
  // Underside hydraulic fairing, actuator rod, retaining sleeves and
  // two covers that wrap around the spar behind the slat.
  if(k>0)return;
  for(const f of [.24,.74]){
    const q=mix(a,d,f);
    const [x,y,z]=pt(q,.645,-1);
    const l=section(rows,q),travel=.15*(l[2]-l[1]);
    b.hull(steel,x,[[z-.28*travel,y+.01,.024,.019],[z,y,.106,.103],
      [z+.18*travel,y,.093,.098,1,seam],[z+.24*travel,y,.074,.084,1,steel],
      [z+.33*travel,y,.049,.07,1,graphite]],10);
    b.tube(lip,x,y-.017,z+.29*travel,.44*travel,.044,.044,8);
    b.hull(steel,x,[[z+.68*travel,y-.017,.066,.067,1,seam],
      [z+.74*travel,y-.017,.084,.085,1,lip],[z+.81*travel,y,.09,.087],
      [z+.94*travel,y+.085,.083,.089],[z+1.1*travel,y+.121,.026,.024]],10);
  }
}

// Chord sampling follows the slat, front spar and moving control surfaces.
// The thickness peaks forward of the quarter chord then tapers to a lip.
function foil(b,rows,side,close,detail){
  const vertical=rows===fin,main=rows===wing;
  const stations=close?rows:[rows[0],rows.at(-1)];
  const ts=close?[0,.009,.035,.108,.116,.124,.252,.466,.542,.553,.564,.701,.708,.715,.84,.97,1]:[0,.27,1];
  function pt(q,t,k,lift=0){
    const [,z0,z1,y,r]=section(rows,q);
    const depth=r*(.028+2.61*Math.sqrt(Math.max(0,t))*(1-t));
    const z=mix(z0,z1,t),h=y+k*(depth+lift);
    return vertical?[h,q,z]:[q*side,h,z];
  }
  for(const k of sides){
    for(let j=1;j<stations.length;j++){
      const a=stations[j-1][0],d=stations[j][0];
      const base=vertical?skin:k<0?lower:upper;
      const paint=[lip,steel,skin,base,seam,base,base,base,base,steel,base,base,seam,steel,skin,skin,steel];
      b.surface(base,ts.length-1,1,(u,v,i)=>{
        const cap=j===stations.length-1;
        const c=!close?base:vertical&&cap?graphite:main&&cap?steel:paint[i];
        return [...pt(mix(a,d,v),ts[i],k),c];
      });
      if(!close)continue;
      if(j>1)b.surface(seam,ts.length-1,1,(u,v,i)=>pt(a+.025*v,ts[i],k,.006));
      if(detail&&j>1)controlDetail(b,rows,pt,a,d,k,j);
      if(main&&j>1&&j<9){
        // Spoiler wells, hinge plates and a narrow outer walkway.
        b.surface(seam,5,3,(u,v,i,r)=>{
          const x=mix(a+.054,d-.054,[0,.023,.416,.644,.977,1][i]);
          const t=[.552,.558,.689,.697][r];
          const frame=i===0||i===5||r===0||r===3;
          return [...pt(x,t,k,frame?.008:.027),frame?seam:k<0?lower:j%2?skin:upper];
        });
        for(const h of [.17,.83]){
          b.surface(steel,2,2,(u,v,i,r)=>[...pt(mix(a,d,h)+.108*(u-.5),.521+.07*v,k,.033),
            r===1?graphite:i===1?lip:steel]);
        }
      }
    }
  }
  const end=rows.at(-1)[0];
  b.surface(steel,ts.length-1,1,(u,v,i)=>pt(end,ts[i],v*2-1));
  for(const t of [0,1])b.surface(seam,stations.length-1,1,(u,v,i)=>pt(stations[i][0],t,2*v-1));
  if(!close)return;
  if(vertical){
    for(const s of sides){
      // Flight identification on both faces. The numeral baselines are
      // level even where the fin sweeps sharply aft.
      lettering(b,'07',graphite,(x,y)=>{
        const h=5.92-1.12*y,[,a,d]=section(rows,h);
        return pt(h,(18.31+s*(.855-x)-a)/(d-a),s,.022);
      });
      for(const [h,d,col] of [[7.04,.56,graphite],[6.86,.148,amber],[6.78,.043,ice]]){
        b.surface(col,ts.length-1,1,(u,v,i)=>pt(h+d*v,ts[i],s,.008));
      }
      // Squadron chevron, trim tab and hinge covers.
      for(let j=0;j<2;j++)b.surface(amber,10,1,(u,v)=>
        pt(3.32+j*.28+.182*v+.34*Math.abs(2*u-1),.25+.29*u,s,.016));
      for(const h of [2.58,3.76,5.04,6.22])b.surface(steel,4,2,(u,v)=>
        pt(h+.081*v,.682+.096*u,s,.008+.046*Math.sin(u*Math.PI)));
    }
    return;
  }
  // Slender flap track fairings visible from below the wing.
  const tracks=main?[3.01,5.08,8.3,10.56,14.31,16.45,18.63]:[2.49,5.72];
  for(const q of tracks){
    const [x,y,z]=pt(q,.8,-1),r=main?1:.54;
    b.hull(steel,x,[[-1.22,.05,.022,.04],[-.52,-.01,.14,.168],[.19,0,.147,.174],
      [.23,0,.141,.159,seam],[.28,0,.136,.162],[.92,.052,.10,.095],[1.32,.09,.017,.022]]
      .map(([l,h,w,d,col])=>[z+l*r,y+h*r,w*r,d*r,1,col??steel]),detail?10:8);
  }
  if(!main)return;
  for(const k of sides){
    for(const t of [.182,.488])b.surface(k>0?lip:steel,24,1,(u,v)=>pt(2.21+16.38*u,t+.007*v,k,.009));
    for(const q of [3.09,4.85,6.63,8.36,10.39,12.36,14.44,16.22,18.37]){
      const [,start,end]=section(rows,q);
      if(detail){
        // Undo sweep in the cap's local plane so the seal is circular.
        const center=mix(start,end,.356);
        function cap(x,z,h){
          const [,a,d]=section(rows,q+x);
          return pt(q+x,(center+z-a)/(d-a),k,.011+h);
        }
        inset(b,cap,[[.215,0,seam],[.199,.008,lip],[.142,.008,steel],
          [.128,.003,graphite],[.106,.007,lower],[.001,.007,skin]],16);
        for(let i=0;i<6;i++){
          const a=tau*i/6;
          screw(b,(x,z,h)=>cap(x+.17*Math.cos(a),z+.17*Math.sin(a),.009+h));
        }
        b.surface(graphite,2,1,(u,v)=>cap(.157*(u-.5),.031*(v-.5),.011));
        continue;
      }
      b.surface(steel,8,3,(u,v,i,j)=>{
        const r=[.002,.112,.15,.168][j];
        return [...pt(q+r*Math.cos(u*tau),.356+r*Math.sin(u*tau)/(end-start),k,.014),[skin,seam,lip,steel][j]];
      });
      b.surface(graphite,1,1,(u,v)=>pt(q-.084+.168*u,.356+.028*(v-.5)/(end-start),k,.021));
    }
  }
  for(let i=0;i<12;i++)b.surface(steel,1,1,(u,v)=>pt(3.33+i*1.35+.41*u,.454+.008*v,1,.015));
  for(const q of [18.08,19.2,20.35]){
    const [x,y,z]=pt(q,1,0);
    b.tube(graphite,x,y,z-.04,.39,.017,.006,5);
  }
}

function turbineDetail(b,x,y,z){
  const ring=(a,r,d)=>[x+r*Math.cos(a),y+r*Math.sin(a),z+d];
  // Through the aft openings the inner turbine and the outer bypass
  // stator sit at different depths. Both are clear of the exhaust lips.
  for(const [count,r0,r1,d,pitch] of [[32,.318,.551,1.568,.64],[24,.713,.925,.565,-.36]]){
    for(let i=0;i<count;i++){
      b.surface(seam,3,2,(u,v,j)=>{
        const a=tau*(i+u*.48+v*pitch)/count;
        return [...ring(a,mix(r0,r1,v),d+.124*u-.036*v*v),
          [black,seam,steel,0x968770][j]];
      });
    }
  }
  // Segmented heat shield with a rolled rim and overlapping plates.
  for(let i=0;i<24;i++){
    b.surface(steel,3,4,(u,v,k,j)=>{
      const [d,r]=[[1.596,.668],[1.657,.66],[1.691,.656],[1.858,.63],[1.91,.604]][j];
      return [...ring(tau*(i+.975*u)/24,r+.011*(1-u),d),
        !k?graphite:k===3?0xa89b83:j===1?0x544f4d:i%3?0x837f76:0x767673];
    });
  }
  // The longitudinal cowl joints, service plates and latch screws run
  // around the full circumference, including the underside seen in trail.
  for(let j=0;j<8;j++){
    const a=tau*(j+.5)/8;
    b.surface(seam,6,1,(u,v)=>ring(a+.021*v,1.082-.005*u,-1.502+1.08*u));
    b.surface(steel,5,4,(u,v,i,h)=>{
      const edge=!i||i===5||!h||h===4;
      return [...ring(a+.065+.275*u,1.071+(edge?.009:.026),-1.343+.612*v),
        edge?seam:h===3?steel:upper];
    });
    for(const t of [.107,.298]){
      for(const d of [-1.247,-.838]){
        screw(b,(x,z,h)=>ring(a+t+x,1.099+h,d+z));
      }
    }
    for(let i=0;i<4;i++){
      b.surface(seam,2,2,(u,v,k)=>[...ring(a+.418+.175*u,1.061-.004*i+.019*v,-.22+i*.125+.069*v),
        k===1?black:steel]);
    }
  }
  // Bright spinner index spiral and bolted inlet collar.
  b.surface(ice,27,1,(u,v)=>ring(tau*1.24*u,.026+.219*u+.017*v,-2.228+.226*u*u));
  for(let i=0;i<28;i++){
    screw(b,(x,z,h)=>ring(tau*i/28+x,1.067+h,-2.169+z));
  }
}

function engine(b,x,y,z,close,detail){
  function rotor(rows,n){
    b.surface(steel,n,rows.length-1,(u,v,i,j)=>{
      const [d,r,col]=rows[j];
      return [x+r*Math.sin(u*tau),y+r*Math.cos(u*tau),z+d,col];
    });
  }
  // The cowl lip curls into a deep inlet. The core stands proud of the
  // bypass nozzle, with an annular dark exit and a tapered centre plug.
  if(!close){
    rotor([[-2.42,.02,black],[-2.42,.85,graphite],[-2.47,.946,lip],
      [-2.2,1.067,upper],[.69,1.001,skin],[1.87,.66,steel],[2.21,.52,graphite],[2.21,.012,black]],9);
    return;
  }
  rotor([[-1.83,.01,graphite],[-1.83,.856,black],[-2.19,.861,seam],
    [-2.395,.866,steel],[-2.465,.891,lip],[-2.5,.95,ice],[-2.46,1,lip],
    [-2.34,1.037,upper],[-2.14,1.057,skin],[-2.1,1.057,graphite],[-2.065,1.058,skin],
    [-1.64,1.07,upper],[-1.61,1.07,red],[-1.55,1.07,red],[-1.532,1.07,upper],
    [-.43,1.065,skin],[-.395,1.061,seam],[-.353,1.066,skin],[.43,1.032,skin],
    [.455,1.026,graphite],[.49,1.025,steel],[.816,.986,steel],[.854,.986,lip],
    [.883,.958,graphite],[.417,.918,black],[.41,.722,black],[.647,.701,seam],
    [1.45,.672,0x595b5e],[1.6,.666,0x867e70],[1.67,.644,0x474341],
    [1.87,.612,0x7a7972],[1.902,.592,graphite],[1.53,.553,black],
    [1.49,.315,black],[1.88,.294,steel],[2.18,.17,0x696868],[2.43,.01,graphite]],detail?48:20);
  rotor([[-1.89,.271,graphite],[-1.99,.245,steel],[-2.17,.148,lip],[-2.224,.015,seam]],detail?32:16);
  if(detail)turbineDetail(b,x,y,z);
  // Inboard nacelle chine. A tapered blade stands off the curved cowl,
  // blending into the fan case through a wider, dark mounting shoe.
  const inward=-Math.sign(x);
  const chine=[[.91,-1.43,.19,.079],[1.087,-1.39,.16,.059],
    [1.111,-1.34,.12,.021],[1.398,-.5,-.066,.009]];
  function blade(j,u,k){
    const [r,a,d,w]=chine[j];
    return [x+inward*r,y+.382+(r-1)*.32+k*w,z+mix(a,d,u)];
  }
  for(const k of sides){
    b.surface(steel,2,3,(u,v,i,j)=>[...blade(j,u,k),!i?lip:j===1?seam:k>0?upper:lower]);
  }
  for(const e of [0,1])b.surface(e?seam:lip,1,3,(u,v,k,j)=>blade(j,e,2*u-1));
  b.surface(steel,1,1,(u,v)=>blade(3,u,2*v-1));
  for(let j=0;j<22;j++){
    b.surface(steel,detail?4:2,detail?5:2,(u,v,i)=>{
      const a=tau*(j+u+.62*v*v)/22,r=mix(.232,.845,v);
      const c=detail?[lip,steel,seam,graphite,black][i]:[steel,seam,black][i];
      return [x+r*Math.cos(a),y+r*Math.sin(a),z-1.951+.11*u+.02*v,c];
    });
  }
  // Cooling slots, access latches, pylon shadow and hot-section seams.
  for(const s of sides){
    function mark(col,d,l,a,h,r){
      b.surface(col,1,2,(u,v)=>{
        const angle=a+h*v;
        return [x+s*r*Math.cos(angle),y+r*Math.sin(angle),z+d+l*u];
      });
    }
    for(let i=0;i<6;i++)mark(graphite,-.312+i*.108,.047,-.46,.152,1.064-.004*i);
    for(const d of [-1.27,-.689]){
      mark(seam,d,.25,.06,.119,1.079);
      mark(lip,d+.034,.18,.103,.033,1.087);
    }
    mark(red,-1.594,.37,.296,.135,1.078);
    mark(ice,-1.55,.24,.343,.037,1.083);
  }
  for(let j=0;j<16;j++)b.surface(steel,1,2,(u,v)=>{
    const a=tau*(j+u*.11)/16,r=.694-.021*v;
    return [x+r*Math.cos(a),y+r*Math.sin(a),z+.987+.444*v];
  });
}

function lights(){
  const b=metalwork();
  function lens(c,x,y,z,w,h,d){
    b.surface(c,8,4,(u,v)=>{
      const a=u*tau,e=(v-.5)*Math.PI,r=Math.cos(e);
      return [x+w*r*Math.cos(a),y+h*Math.sin(e),z+d*r*Math.sin(a)];
    });
  }
  for(const s of sides){
    lens(s<0?0xff3520:0x14ff8d,s*21.494,1,9.748,.096,.091,.236);
    lens(0xd8efff,s*21.494,1,11.057,.068,.065,.112);
    lens(0xffefbf,s*3.017,-.78,-4.067,.094,.075,.047);
  }
  lens(0xff3b27,0,2.027,1.61,.081,.083,.14);
  lens(0xfff3d5,0,7.985,21.668,.079,.068,.072);
  const mesh=b.finish('Atlas · position lights');
  mesh.material.dispose();
  mesh.material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide});
  return mesh;
}

// PressedMetal reads the fourth component as a gloss mask for glass.
// Normalized bytes carry it alongside the paint with no extra draw call.
function finishSkin(geometry,glass){
  const rgb=geometry.getAttribute('color'),rgba=new Uint8Array(rgb.count*4);
  for(let i=0;i<rgb.count;i++){
    rgba[i*4]=Math.round(rgb.getX(i)*255);
    rgba[i*4+1]=Math.round(rgb.getY(i)*255);
    rgba[i*4+2]=Math.round(rgb.getZ(i)*255);
    rgba[i*4+3]=255;
  }
  const index=geometry.index.array;
  for(const [start,end] of glass){
    for(let i=start;i<end;i++)rgba[index[i]*4+3]=180;
  }
  geometry.setAttribute('color',new T.Uint8BufferAttribute(rgba,4,true));
}

function build(close,detail){
  const group=new T.Group(),b=metalwork(),glass=[];
  group.name=close?'Atlas · refuelling aircraft':'Atlas · distant aircraft';
  fuselage(b,close,detail,glass);
  foil(b,fin,1,close,detail);
  for(const s of sides){
    foil(b,wing,s,close,detail);
    foil(b,tail,s,close,detail);
    // The landing light reflector and rubber seal sit in a teardrop
    // housing that blends into both faces of the swept leading edge.
    if(close)b.hull(steel,3.017*s,[
      [-4.044,-.78,.008,.008,1,ice],[-4.074,-.78,.092,.073,1,lip],
      [-4.088,-.78,.117,.094,1,black],[-4.08,-.78,.138,.115,1,steel],
      [-4.013,-.772,.176,.139,1,skin],[-3.59,-.751,.195,.145,1,upper]
    ],12);
    for(const [q,y,z] of [[6.7,-2.6,-1.9],[12.5,-2,2.3]]){
      const deck=section(wing,q)[3];
      if(close)b.wing(s,[[y+.777,z-1.12,z+2.05,q,.179],[y+1.123,z-.76,z+2.39,q,.191],
        [y+1.22,z-.627,z+2.46,q,.151],[deck-.596,z+.256,z+2.92,q,.115],
        [deck,z+.896,z+3.21,q,.186]],[lower,seam,steel,lower],true);
      else b.panel(steel,[s*q,y+.55,z-1],[s*q,y+.55,z+2.18],[s*q,deck,z+3.11],[s*q,deck,z+.825]);
      engine(b,s*q,y,z,close,detail);
    }
    if(close)b.hull(steel,21.428*s,[[9.33,.994,.02,.028],[9.59,.994,.094,.101],
      [10.39,.994,.11,.107],[11.03,.994,.083,.077],[11.25,.994,.024,.022]],12);
  }
  const shell=b.finish('Atlas · pressure hull, swept wings and four turbofans');
  if(close)finishSkin(shell.geometry,glass);
  shell.material.metalness=.24;shell.material.roughness=.54;
  group.add(shell);
  if(close)group.add(lights());
  return group;
}

// All tankers use the same immutable skin and lamp buffers. Each instance
// still has its own transform, visibility, and separately mounted boom.
const masters=[];
export function createAtlas(close=true,detail=false){
  const i=!close?0:detail?2:1;
  masters[i]??=build(close,i===2);
  return masters[i].clone();
}
