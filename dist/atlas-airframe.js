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

function fuselage(b,close){
  const rows=close?body:body.filter((_,i)=>[0,2,4,7,9,12,14,16,18,20,22,24].includes(i));
  b.surface(skin,close?48:10,rows.length-1,(u,v,i,j)=>{
    const [z,y,w,h]=rows[j],a=u*tau;
    return [w*Math.sin(a),y+h*Math.cos(a),z,
      z<=-19.42?seam:Math.cos(a)>.45?upper:Math.cos(a)<-.45?lower:skin];
  });
  b.disk(graphite,0,-.35,-21,.031,8);
  b.disk(black,0,1.4,22,.18,12);
  if(!close)return;

  // Join lines, pressure bulkheads, nose radome and APU exhaust ring.
  for(const z of [-19.39,-14.1,-10.46,-6.97,-2.5,2.5,6,10.95,15.1,18.96,20.98]){
    b.surface(seam,48,1,(u,v)=>onBody(z+v*.031,u*tau,.009));
  }
  b.tube(steel,0,1.4,21.97,.114,.186,.171,20);
  b.tube(graphite,0,1.4,22,.089,.157,.155,20);
  b.surface(lip,20,1,(u,v)=>[Math.sin(u*tau)*(.155+v*.016),1.4+Math.cos(u*tau)*(.155+v*.016),22.089]);

  for(const s of sides){
    const patch=(col,z,l,a,h,lift=.02,n=2,m=2)=>
      b.surface(col,n,m,(u,v)=>onBody(z+u*l,s*(a+h*v),lift));
    // Faceted glazing curves around the nose. The upper lip picks up sky.
    const panes=[
      [[-17.27,.04],[-17.18,.69],[-18.24,.042],[-17.97,.762]],
      [[-17.15,.736],[-16.92,.927],[-17.92,.801],[-17.49,1.035]],
      [[-16.85,.932],[-16.09,.967],[-17.41,1.055],[-16.1,1.214]],
      [[-16.01,.974],[-15.42,.987],[-16.017,1.215],[-15.46,1.224]]
    ];
    for(const [a,d,c,e] of panes){
      b.surface(black,8,6,(u,v,i,j)=>{
        const at=k=>mix(mix(a[k],d[k],u),mix(c[k],e[k],u),v);
        return [...onBody(at(0),s*at(1),.022),!i||i===8||!j||j===6?graphite:
          j===1?0x658096:j<3?0x364d61:0x162632];
      });
    }
    b.surface(black,4,1,(u,v)=>onBody(-18.04+.56*u,s*(.53-.3*u+.026*v),.048));
    // Cargo hatch and access doors have rounded corners, gasket edges,
    // handles, hinge plates and emergency release paint.
    for(const [z,w,a,h] of [[-15.24,.92,1.18,1.04],[-13.35,3.37,.99,1.08],[6.42,1.01,1.19,.99]]){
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
    for(const z of [-14.81,-12.78,-10.78,6.96,8.34,9.84]){
      b.surface(black,14,3,(u,v,i,j)=>{
        const r=[.002,.143,.175,.195][j];
        return [...onBody(z+Math.cos(tau*u)*r,s*(1.37+Math.sin(tau*u)*r*.5),.022),
          [0x304451,black,lip,graphite][j]];
      });
    }
    lettering(b,'ATLAS',graphite,(x,y)=>onBody(-8.42+s*(1.33-x*.555),s*(1.21+.278*y),.017));
    for(let i=0;i<6;i++)patch(graphite,-16.7+i*.132,.07,1.684,.17);
    patch(amber,-16.52,.68,1.51,.065);
    b.surface(amber,1,1,(u,v)=>onBody(-15.84+.271*u,s*(1.542+(v-.5)*.196*(1-u)),.026));
    for(const [z,l] of [[-16.4,2.8],[-3.87,6.72]]){
      for(const e of [0,1]){
        patch(seam,z+e*l,.042,2.57,.474,.016,1,6);
        patch(seam,z,l,2.57+e*.474,.018,.016,8,1);
      }
      for(const v of [.25,.7])patch(steel,z+v*l,.22,2.61,.089);
    }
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
}

// Chord sampling follows the slat, front spar and moving control surfaces.
// The thickness peaks forward of the quarter chord then tapers to a lip.
function foil(b,rows,side,close){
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
      .map(([l,h,w,d,col])=>[z+l*r,y+h*r,w*r,d*r,1,col??steel]),10);
  }
  if(!main)return;
  for(const k of sides){
    for(const t of [.182,.488])b.surface(k>0?lip:steel,24,1,(u,v)=>pt(2.21+16.38*u,t+.007*v,k,.009));
    for(const q of [3.09,4.85,6.63,8.36,10.39,12.36,14.44,16.22,18.37]){
      const [,start,end]=section(rows,q);
      b.surface(steel,12,3,(u,v,i,j)=>{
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

function engine(b,x,y,z,close){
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
    [1.49,.315,black],[1.88,.294,steel],[2.18,.17,0x696868],[2.43,.01,graphite]],28);
  rotor([[-1.89,.271,graphite],[-1.99,.245,steel],[-2.17,.148,lip],[-2.224,.015,seam]],16);
  for(let j=0;j<22;j++){
    b.surface(steel,2,2,(u,v,i)=>{
      const a=tau*(j+u+.62*v*v)/22,r=mix(.232,.845,v);
      return [x+r*Math.cos(a),y+r*Math.sin(a),z-1.951+.11*u+.02*v,[steel,seam,black][i]];
    });
  }
  // Cooling slots, access latches, pylon shadow and hot-section seams.
  for(const s of sides){
    function mark(col,d,l,a,h,r){
      b.surface(col,2,2,(u,v)=>{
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
    b.surface(c,10,6,(u,v)=>{
      const a=u*tau,e=(v-.5)*Math.PI,r=Math.cos(e);
      return [x+w*r*Math.cos(a),y+h*Math.sin(e),z+d*r*Math.sin(a)];
    });
  }
  for(const s of sides){
    lens(s<0?0xff3520:0x14ff8d,s*21.494,1,9.748,.096,.091,.236);
    lens(0xd8efff,s*21.494,1,11.057,.068,.065,.112);
    lens(0xffefbf,s*3.017,-.78,-3.90,.094,.075,.064);
  }
  lens(0xff3b27,0,2.027,1.61,.081,.083,.14);
  lens(0xfff3d5,0,7.985,21.668,.079,.068,.072);
  const mesh=b.finish('Atlas · position lights');
  mesh.material.dispose();
  mesh.material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide});
  return mesh;
}

function build(close){
  const group=new T.Group(),b=metalwork();
  group.name=close?'Atlas · refuelling aircraft':'Atlas · distant aircraft';
  fuselage(b,close);
  foil(b,fin,1,close);
  for(const s of sides){
    foil(b,wing,s,close);
    foil(b,tail,s,close);
    for(const [q,y,z] of [[6.7,-2.6,-1.9],[12.5,-2,2.3]]){
      const deck=section(wing,q)[3];
      if(close)b.wing(s,[[y+.777,z-1.12,z+2.05,q,.179],[y+1.123,z-.76,z+2.39,q,.191],
        [y+1.22,z-.627,z+2.46,q,.151],[deck-.596,z+.256,z+2.92,q,.115],
        [deck,z+.896,z+3.21,q,.186]],[lower,seam,steel,lower],true);
      else b.panel(steel,[s*q,y+.55,z-1],[s*q,y+.55,z+2.18],[s*q,deck,z+3.11],[s*q,deck,z+.825]);
      engine(b,s*q,y,z,close);
    }
    if(close)b.hull(steel,21.428*s,[[9.33,.994,.02,.028],[9.59,.994,.094,.101],
      [10.39,.994,.11,.107],[11.03,.994,.083,.077],[11.25,.994,.024,.022]],12);
  }
  const shell=b.finish('Atlas · pressure hull, swept wings and four turbofans');
  shell.material.metalness=.24;shell.material.roughness=.54;
  group.add(shell);
  if(close)group.add(lights());
  return group;
}

// All tankers use the same immutable skin and lamp buffers. Each instance
// still has its own transform, visibility, and separately mounted boom.
const masters=[];
export function createAtlas(close=true){
  const i=close?1:0;
  masters[i]??=build(close);
  return masters[i].clone();
}
