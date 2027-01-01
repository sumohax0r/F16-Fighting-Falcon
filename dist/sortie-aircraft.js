import * as T from './three.module.js';
import {metalwork} from './pursuit.js';

const ink=0x111921,glass=0x233747,steel=0x69747e,slate=0x495864,light=0xa2aeb4;
const snow=0xe2e8df,amber=0xf89b23,red=0xb43f30;
const sides=[-1,1];

const tau=2*Math.PI;
const mix=(a,b,t)=>a+(b-a)*t;
const pow=(a,k)=>Math.sign(a)*Math.abs(a)**k;
const seam=0x394754,alloy=0x89969e,gray=0x74818b;

// Captive fasteners sit inside the clipped corners of the cover. Heights
// are relative to the local skin, including the compound curve of the nose.
function inspection(detail,at,paint=steel){
  const rim=[[1,.014,seam],[.941,.021,ink],[.901,.031,alloy],[.821,.032,paint],[.012,.03,paint]];
  const corners=[[-1,-.72],[-.72,-1],[.72,-1],[1,-.72],[1,.72],[.72,1],[-.72,1],[-1,.72]];
  detail.surface(paint,8,rim.length-1,(u,v,i,j)=>{
    const [r,d,c]=rim[j],[x,y]=corners[i%8];
    return [...at(r*x,r*y,d),c];
  });
  for(const x of sides)for(const y of sides)
    detail.surface(seam,1,1,(u,v)=>at(x*(.56+.09*u),y*(.56+.122*v),.037));
  detail.surface(seam,2,1,(u,v)=>at(.72*(u-.5),.34*(v-.5),.037));
  detail.surface(light,2,1,(u,v)=>at(.58*(u-.5),.1*(v-.5),.041));
}

// Revolved sections follow the flow from the lip to the turbine fairing.
function nacelle(b,detail,x,y,z){
  function rings(profile,n=32){
    b.surface(steel,n,profile.length-1,(u,v,i,j)=>{
      const [d,r,c]=profile[j];
      return [x+r*Math.sin(u*tau),y+r*Math.cos(u*tau),z+d,c];
    });
  }
  rings([[.87,.21,ink],[.87,.79,ink],[.52,.815,0x303943],[.21,.846,slate],[.07,.866,alloy],
    [.01,.91,light],[0,.96,snow],[.033,1.014,light],[.13,1.063,alloy],
    [.27,1.086,light],[.285,1.085,seam],[.31,1.09,steel],[.54,1.1,gray],
    [1.14,1.094,steel],[1.165,1.083,seam],[1.2,1.09,gray],[2.64,1.059,steel],
    [2.68,1.045,seam],[2.71,1.052,alloy],[2.8,1.053,steel],[3.06,1.027,steel],
    [3.09,1.006,ink],[3.17,1,ink],[3.2,1.008,slate],[3.63,.984,steel],
    [4.44,.902,slate],[4.49,.886,0x303944],[4.58,.889,steel],[4.67,.876,0x978f84],
    [4.71,.855,0x474344],[4.89,.84,0x615957],[4.92,.816,ink]]);
  rings([[.83,.28,seam],[.61,.253,steel],[.44,.195,light],[.32,.099,alloy],[.285,.008,slate]],16);
  // Swept blades with a polished leading edge and shaded trailing edge.
  for(let k=0;k<24;k++){
    b.surface(ink,2,2,(u,v)=>{
      const a=tau*(k+.8*u+.8*v*v)/24,r=.25+.545*v;
      return [x+r*Math.cos(a),y+r*Math.sin(a),z+.69+.138*u+.025*v,u===0?steel:u===.5?seam:ink];
    });
  }
  // Separate hot section, inner cone and scalloped outer petals.
  rings([[4.89,.822,0x363537],[5.48,.688,0x29282a],[5.52,.665,slate],
    [5.49,.643,0x423f40],[4.78,.584,ink],[4.77,.37,ink],[4.87,.34,seam],
    [5.05,.284,0x756961],[5.39,.155,0x524d4c],[5.48,.01,ink]],24);
  for(let k=0;k<16;k++){
    // Temper colour shifts from bronze at the overlap through blue-grey
    // to the burnished trailing lip. Keep the ribs dark in silhouette.
    const heat=k%2?[0x827465,0x544f5c,0xa4a1a0]:[0x75675e,0x484957,0x939698];
    b.surface(slate,2,2,(u,v)=>{
      const a=tau*(k+u)/16,r=.844-.151*v+.018*Math.sin(Math.PI*u);
      return [x+r*Math.cos(a),y+r*Math.sin(a),z+4.89+v*(.645+.036*Math.sin(Math.PI*u)),
        u===0?ink:heat[2*v]];
    });
  }
  for(const s of sides){
    // Bypass cooling outlets with raised, aft-facing lips.
    for(let j=0;j<5;j++){
      b.surface(ink,2,3,(u,v,i,k)=>{
        const a=.46+.38*u,d=3.32+.135*j+[0,.066,.071,.109][k];
        const r=.981-.084*(d-3.32)+[0,.086,.084,0][k]*Math.sin(Math.PI*u);
        return [x+s*r*Math.cos(a),y-r*Math.sin(a),z+d,[slate,alloy,ink,ink][k]];
      });
    }
    // Service latches and safety band painted over the fan case.
    for(const [d,w,c,h] of [[.62,.325,red],[1.38,.19,seam],[2.28,.19,seam],[1.4,.116,light,.024],[2.3,.116,light,.024]]){
      const r=1.116-.022*d+(h ? .009 : 0);
      b.surface(c,1,2,(u,v)=>{
        const a=(v-.5)*(h||.095);
        return [x+s*(r-.018*w*u)*Math.cos(a),y+r*Math.sin(a),z+d+w*u];
      });
    }
  }
  // Clamshell fan case, split at the lower seam. Access doors and seam
  // strips stop short of the bypass louvers and front service handles.
  const polar=(a,r,d)=>[x+r*Math.sin(a),y+r*Math.cos(a),z+d];
  const fan=(a,d,h)=>polar(a,(d<1.14?1.105-.01*d:1.094-.023*(d-1.14))+h,d);
  for(const s of sides){
    for(const a of [.93,2.28,3.102])
      detail.surface(seam,5,1,(u,v)=>fan(s*(a+.014*v),.323+2.297*u,.008));
    for(const a of [1.193,1.948])
      inspection(detail,(u,v,h)=>fan(s*(a+.196*v),1.934+.346*u,h),gray);
    // Flow strake and mounting flange above the split cowling.
    const keel=[[.373,.006],[.633,.136],[.905,.221],[1.163,.159],[1.284,.01]];
    detail.surface(steel,6,keel.length-1,(u,v,i,j)=>{
      const [d,h]=keel[j];
      return [...fan(s*(.736+[-.058,-.018,-.008,0,.008,.018,.058][i]),d,
        [.005,.019,h,h+.005,h,.019,.005][i]),[seam,alloy,steel,light,steel,alloy,seam][i]];
    });
    // Banded safety arrows mark the intake hazard around the nacelle.
    for(const a of [1.299,1.826,2.497]){
      detail.surface(red,1,2,(u,v)=>fan(s*(a+.163*(v-.5)*(1-.92*u)),.813-.189*u,.014));
      detail.surface(snow,1,2,(u,v)=>fan(s*(a+.09*(v-.5)*(1-.9*u)),.787-.104*u,.018));
    }
  }
  detail.surface(red,40,1,(u,v)=>fan(tau*u,.482+.043*v,.012));
  for(let i=0;i<32;i++){
    const a=tau*i/32;
    detail.surface(slate,1,1,(u,v)=>polar(a+.023*u,1.082+.004*v,.178+.035*v));
    if(!(i%4))detail.surface(seam,1,5,(u,v,k,j)=>{
      const [r,d]=[[.87,.072],[.919,.013],[.967,-.004],[1.022,.034],[1.07,.129],[1.093,.273]][j];
      return polar(a+.012*u,r,d);
    });
  }
  // Painted spinner spiral follows the conical nose of the fan hub.
  const spiral=[[.009,.279],[.099,.312],[.195,.433],[.253,.601]];
  detail.surface(snow,1,24,(u,v,i,j)=>{
    const n=Math.min(2,Math.floor(j/8)),f=j/8-n;
    const [r,d]=spiral[n],[R,D]=spiral[n+1];
    return polar(v*tau*1.47+.313*u,mix(r,R,f),mix(d,D,f));
  });
  // Outlet guide vanes between the hot core and the outer nozzle, with
  // alternating overlapping joints at the roots of the exhaust petals.
  for(let i=0;i<16;i++){
    const angle=t=>(i+t)*tau/16;
    detail.surface(slate,2,2,(u,v,k)=>[
      ...polar(angle(.46*u+.226*v),.357+.224*v,4.823+.165*u),
      [ink,0x5d534e,0xa29383][k]
    ]);
    detail.surface(slate,2,3,(u,v,k,j)=>[
      ...polar(angle(.146*(u-.5)),[.892,.888,.87,.852][j]+(k===1?.028:0),
        [4.563,4.68,4.747,4.926][j]),k===1?0xa09587:seam
    ]);
  }
}

// Aircraft lofts use mirrored superellipses. Return a skin coordinate
// function so paint, doors and glazing follow the same station transitions.
function loft(b,sections,steps){
  function point(z,a,lift=0){
    let i=1;
    while(i<sections.length-1&&z>sections[i][0])i++;
    const p=sections[i-1],q=sections[i],t=(z-p[0])/(q[0]-p[0]);
    const xy=r=>[(r[2]+lift)*pow(Math.sin(a),r[4]),r[1]+(r[3]+lift)*pow(Math.cos(a),r[4])];
    const l=xy(p),r=xy(q);
    return [mix(l[0],r[0],t),mix(l[1],r[1],t),z];
  }
  b.surface(steel,steps,sections.length-1,(u,v,i,j)=>{
    const [z,y,w,h,k,c]=sections[j];
    return [w*pow(Math.sin(tau*u),k),y+h*pow(Math.cos(tau*u),k),z,c];
  });
  return point;
}

function fuselage(b,detail){
  const skin=loft(b,[
    [-21,-.72,.02,.02,1,seam],[-20.85,-.67,.46,.395,1,slate],[-20.4,-.59,.88,.72,1,slate],
    [-19.3,-.48,1.38,.996,1,slate],[-19.26,-.48,1.375,.99,1,ink],[-19.2,-.47,1.408,1.009,1,alloy],
    [-19,-.46,1.46,1.04,1,gray],[-17.2,-.26,1.74,1.4,1,steel],[-15.2,-.1,1.93,1.9,1,gray],
    [-12,0,2.04,2.03,1,steel],[-11.96,0,2.031,2.023,1,slate],[-11.91,0,2.045,2.033,1,gray],
    [-7,0,2.09,2.06,.87,steel],[-6.94,0,2.084,2.052,.87,slate],[-6.89,0,2.09,2.06,.87,steel],
    [-2,0,2.072,2.036,.87,steel],[2,0,2.06,2.016,.87,slate],[5,0,2.04,2,.87,steel],
    [5.06,0,2.03,1.99,.87,slate],[5.11,0,2.04,2,.87,gray],[9,.12,1.94,1.91,1,gray],
    [10,.24,1.856,1.827,1,steel],[13,.66,1.58,1.52,1,steel],[15,.91,1.36,1.28,1,gray],
    [16.8,1.075,1.126,1.07,1,steel],[16.85,1.08,1.105,1.046,1,seam],
    [16.9,1.086,1.114,1.056,1,steel],[19,1.25,.82,.8,1,slate],[20.4,1.39,.47,.5,1,slate],
    [20.46,1.4,.446,.483,1,ink],[21,1.46,.304,.343,1,steel],[21.01,1.46,.002,.002,1,ink]],40);
  // Roll the last fuselage station inwards to form the auxiliary exhaust.
  // The dark back plate stays in the full airframe even at long range.
  detail.hull(ink,0,[[20.92,1.46,.322,.367,1,slate],[21.03,1.46,.31,.348,1,alloy],
    [21.24,1.46,.278,.313,1,0x75675e],[21.25,1.46,.252,.287,1,light],
    [21.19,1.46,.247,.283,1,seam],[21.022,1.46,.241,.273],[21.021,1.46,0,0]],24);
  // Recessed twin optical windows in the streamlined chin fairing.
  detail.hull(slate,0,[[-19.18,-1.423,.165,.084],[-18.98,-1.552,.391,.238,.69,steel],
    [-18.83,-1.584,.446,.292,.72,alloy],[-18.39,-1.61,.48,.297,.74,steel],
    [-17.61,-1.614,.326,.193],[-17.02,-1.574,.063,.059]],16);
  for(const s of sides)detail.hull(ink,s*.183,[[-18.88,-1.637,.176,.152,1,steel],
    [-19.042,-1.637,.168,.147,1,alloy],[-19.064,-1.637,.151,.132],
    [-19.055,-1.637,.127,.113,1,glass],[-19.071,-1.637,.073,.061,1,0x426578],
    [-19.074,-1.637,0,0,1,glass]],12);
  const roof=loft(b,[[-18.36,.38,.64,.18,.8,slate],[-18,.54,.935,.39,.74,steel],
    [-16.78,.99,1.42,.81,.65,steel],[-16.46,1.04,1.464,.845,.65,gray],
    [-15.99,1.07,1.49,.86,.65,steel],[-14.2,1.21,1.42,.9,.82,gray],[-12,1.42,.66,.57,1,steel]],32);
  for(const s of sides){
    // Each pane has a dark perimeter gasket and a graded reflection.
    for(const [f,r,l,h,p,q] of [[-18.08,-16.786,.058,.793,.058,.824],
      [-18,-16.786,.835,1.28,.872,1.495],[-16.685,-16.079,.944,1.48,.94,1.41],
      [-15.984,-15.32,.972,1.38,1.03,1.27]]){
      b.surface(glass,8,6,(u,v,i,j)=>{
        const a=mix(mix(l,p,u),mix(h,q,u),v);
        return [...roof(mix(f,r,u),s*a,.024),!i||i===8||!j||j===6?ink:j===1?0x56768a:j===2?0x375468:glass];
      });
    }
    // Wiper pivots sit on the lower frame. The blade follows the curved glass.
    b.surface(ink,5,1,(u,v)=>roof(-18.02+.756*u,s*(.726-.32*u+.032*v),.049));
    b.surface(slate,8,1,(u,v)=>roof(-17.57+.71*u,s*(.67-.526*u+.039*v),.058));
    const stripe=(c,z,w,a,d,lift=.016,n=2,m=1)=>b.surface(c,n,m,(u,v)=>skin(z+w*u,s*(a+d*v),lift));
    // Overhead escape hatch with a high-visibility release and hinge plates.
    stripe(seam,-11.72,1.49,0,.334,.018,3,5);
    stripe(gray,-11.65,1.35,0,.304,.035,3,5);
    stripe(amber,-11.42,.908,.22,.036,.049);
    for(const z of [-11.55,-10.61])stripe(alloy,z,.209,.284,.095,.056);
    // Boarding doors, cargo ramp edges and flush landing gear doors.
    for(const [z,w,a,d] of [[-11.3,1.12,1.135,.895],[6.16,1.13,1.195,.844],
      [9.35,5.08,1.866,.74],[-16,3.46,2.725,.397],[-3.26,6.78,2.49,.641]]){
      for(const t of [0,1]){
        stripe(seam,z+w*t,.046,a,d,.019,1,9);
        stripe(seam,z,w,a+t*d,.022,.019,9,1);
      }
      if(w<2){
        stripe(amber,z+.64,.29,a+.427,.057,.025);
        stripe(ink,z+.675,.214,a+.44,.025,.035);
        for(const offset of [.12,.71])stripe(alloy,z-.045,.146,a+offset,.041,.03);
      }
    }
    for(const z of [-10.74,-8.82,-7.71,5.57,6.7,8.37]){
      b.surface(glass,16,3,(u,v,i,j)=>{
        const r=[.001,.146,.174,.207][j];
        return [...skin(z+r*Math.cos(tau*u),s*(1.366+r*.54*Math.sin(tau*u)),.021),[glass,ink,alloy,seam][j]];
      });
    }
    // Low visibility bars, intake slots and rescue arrow.
    for(const z of [-9.76,7.68])stripe(light,z,.588,1.648,.052);
    for(let i=0;i<6;i++)stripe(seam,-14.15+i*.147,.074,1.762,.128,.021,1,3);
    stripe(amber,-12.68,.64,1.464,.051);
    b.surface(amber,1,1,(u,v)=>skin(-12.075+.27*u,s*(1.49+(v-.5)*(.144-.14*u)),.026));
    for(const a of [1.713,1.838])stripe(slate,-18.79,2.2,a,.016,.016,4,1);
    // Streamlined undercarriage blisters with separate wheel bay doors.
    const x=s*1.83;
    b.hull(steel,x,[[-4.79,-.71,.064,.111],[-3.69,-.792,.425,.471],
      [-2.52,-.868,.558,.639,.72,gray],[2.4,-.86,.547,.643,.72],
      [2.46,-.85,.518,.607,.72,seam],[2.55,-.84,.521,.605,.72,steel],
      [4.63,-.65,.302,.416,1,slate],[5.98,-.44,.032,.041]],16);
    for(const z of [-1.94,.34])b.surface(slate,8,1,(u,v)=>{
      const a=1.86+1.03*u;
      return [s*(1.83+.566*pow(Math.sin(a),.72)),-.866+.66*pow(Math.cos(a),.72),z+2.06*v];
    });
    // Paired pressure probes below the cockpit on tapered stand-offs.
    for(const [z,a] of [[-17.97,1.324],[-16.77,1.651]]){
      const [x,y]=skin(z,s*a);
      detail.hull(slate,x,[[z-.59,y,.017,.017,1,light,s*.264],[z-.312,y,.024,.024,1,alloy,s*.258],
        [z-.278,y,.045,.046,1,seam,s*.255],[z-.189,y,.054,.053,1,steel,s*.236],
        [z-.075,y,.136,.083,.67,gray,s*.106],[z+.153,y,.104,.087,.68,steel,s*.063],
        [z+.248,y,.047,.038,1,slate,s*.019]],8);
    }
    // Reinforced window brows, wiper pivots and windscreen de-icing slots.
    detail.surface(alloy,6,2,(u,v,k,j)=>[
      ...roof(-17.988+1.157*u,s*(.811+.036*u+.034*v),j===1?.058:.027),j===1?light:slate
    ]);
    detail.surface(steel,10,3,(u,v,i,j)=>{
      const r=[.084,.068,.046,.005][j];
      return [...roof(-17.964+r*Math.cos(tau*u),s*(.724+r*Math.sin(tau*u)),[.037,.072,.079,.076][j]),
        [seam,steel,light,ink][j]];
    });
    for(let i=0;i<7;i++)detail.surface(seam,1,2,(u,v)=>skin(-17.841+.166*i+.086*u,s*(1.109+.046*v),.021));
    // Boarding door frame. Seals, grab rails, hinge barrels and sill
    // markings remain flush with both the cylindrical and tapered bays.
    for(const [z,w,a,end] of [[-11.3,1.12,1.135,2.03],[6.16,1.13,1.195,2.039]]){
      const door=(u,v,d)=>skin(z+u*w,s*mix(a,end,v),d);
      for(const i of [0,1]){
        detail.surface(alloy,1,9,(u,v)=>door((i?.936:.06)+.012*u,.032+.944*v,.024));
        detail.surface(slate,3,1,(u,v)=>door(.06+.888*u,(i?.967:.026)+.012*v,.024));
      }
      for(const h of [.116,.667,.841]){
        detail.surface(steel,6,3,(u,v,i,j)=>[
          ...door(-.047+.14*u,h+.08*v,.029+.055*Math.sin(Math.PI*u)),
          j===1?seam:i===3?light:alloy
        ]);
      }
      detail.surface(alloy,4,4,(u,v,i,j)=>[
        ...door(.773+.046*Math.cos(Math.PI*u),.334+.126*v,.026+(j&&j<4?.094:.004)+.024*Math.sin(Math.PI*u)),
        i===2?light:slate
      ]);
      for(let i=0;i<6;i++)detail.surface(amber,1,1,(u,v)=>door(.116+.127*i+.064*u+.035*v,.912+.031*v,.033));
      for(const h of [.612,.753])
        detail.surface(slate,3,1,(u,v)=>door(.263+.384*u,h+.014*v,.024));
    }
    // Flush radio bays and mechanical latches along the lower skin.
    for(const [z,a,w,h] of [[-18.478,2.099,.34,.181],[-16.212,2.076,.411,.16],
      [-14.097,2.131,.49,.193],[-12.723,2.102,.428,.171],[-9.146,1.987,.508,.185],
      [-7.824,1.987,.49,.185],[5.592,2.123,.386,.165],[8.492,2.123,.459,.195],
      [10.74,1.472,.529,.194],[12.23,1.472,.498,.194]]){
      inspection(detail,(u,v,d)=>skin(z+u*w,s*(a+h*v),d),gray);
    }
    // Crown and belly stringers join circumferential frame joints.
    for(const z of [-15.2,-13.186,-9.926,-4.5,-2,.4,2,7.944,10,13,15,18.131])
      detail.surface(slate,1,20,(u,v)=>skin(z+.021*u,s*(.024+3.091*v),.009));
    for(const a of [.318,.727,2.29,2.866])
      detail.surface(seam,30,1,(u,v)=>skin(-11.901+21.773*u,s*(a+.008*v),.012));
    // Recessed cargo ramp latch plates, each held by a cross pin.
    for(const z of [9.667,10.626,11.62,12.625,13.874]){
      detail.surface(steel,4,4,(u,v,i,j)=>[
        ...skin(z+.221*u,s*(1.797+.149*v),[.012,.039,.076,.037,.012][j]),
        [seam,alloy,light,slate,seam][i]
      ]);
    }
    // The gear blister vents are backed by a dark slot.
    for(let i=0;i<6;i++)detail.surface(steel,4,3,(u,v,k,j)=>{
      const a=1.262+.485*u,r=[0,.052,.05,0][j]*Math.sin(Math.PI*u);
      return [s*(1.83+(.569+r)*pow(Math.sin(a),.72)),-.866+(.663+r)*pow(Math.cos(a),.72),
        -2.416+.12*i+[0,.068,.074,.088][j],[steel,alloy,slate,ink][j]];
    });
  }
  detail.hull(slate,0,[[-7.39,2.016,.083,.082],[-7.075,2.039,.344,.191,.73,alloy],
    [-6.672,2.06,.456,.244,.72,gray],[-6.284,2.056,.446,.219,.76,steel],
    [-5.638,2.027,.205,.116],[-5.355,2,.042,.051]],16);
  for(const [z,y,h] of [[-9.41,2,.56],[-4.8,2,.42],[6.36,1.95,.46],[-7.26,-2,-.51]]){
    b.wing(1,[[y,z,z+.78,0,.09],[y+h,z+.42,z+.72,0,.04]],[slate],true);
  }
}

// Sample the airfoil at the breaks between slats, spoilers and flaps.
// The same point function locates panel joins, stencils and flap tracks.
function foil(b,s,stations,vertical=false){
  const chord=[0,.006,.025,.065,.129,.135,.141,.25,.41,.557,.562,.57,.731,.739,.747,.862,.94,.982,1];
  function point(span,t,k,lift=0){
    let i=1;
    while(i<stations.length-1&&span>stations[i][0])i++;
    const l=stations[i-1],r=stations[i],f=(span-l[0])/(r[0]-l[0]);
    const at=j=>mix(l[j],r[j],f);
    const z=mix(at(1),at(2),t);
    // Round nose, forward thickness peak and fine trailing wedge.
    const depth=at(4)*(.034+2.969*Math.sqrt(t)+t*(-1.26+t*(-3.516+t*(2.843-1.015*t))));
    const h=at(3)+k*(depth+lift);
    return vertical?[s*h,span,z]:[s*span,h,z];
  }
  for(const k of sides){
    for(let j=1;j<stations.length;j++){
      const [span,,,,,c]=stations[j],start=stations[j-1][0];
      const colors=[light,alloy,steel,c,c,slate,c,c,c,c,slate,c,c,seam,slate,c,c,c,slate];
      const cap=c===amber||c===snow||c===ink;
      b.surface(c,chord.length-1,1,(u,v,i)=>[
        ...point(mix(start,span,v),chord[i],k),cap?c:colors[i]
      ]);
      if(j>1&&!cap){
        b.surface(slate,chord.length-1,1,(u,v,i)=>point(start+.029*v,chord[i],k,.009));
      }
    }
  }
  const tip=stations.at(-1)[0];
  b.surface(slate,chord.length-1,1,(u,v,i)=>point(tip,chord[i],2*v-1));
  for(const t of [0,1])b.surface(seam,stations.length-1,1,(u,v,i)=>point(stations[i][0],t,2*v-1));
  return point;
}

function flightControls(detail,s,wing,tail,fin){
  // The hinge knuckles span the moving gap. Alternating hinge leaves
  // terminate on the fixed and moving faces, with the pin in shadow.
  function hinge(surface,q,k,width){
    const profile=[[.645,.003],[.695,.041],[.731,.088],[.739,.103],
      [.747,.086],[.797,.036],[.832,.003]];
    detail.surface(steel,8,profile.length-1,(u,v,i,j)=>{
      const [t,h]=profile[j],edge=!i||i===8,pin=i===3||i===5;
      const d=edge?.007:.012+(pin?.73:1)*h;
      return [...surface(q+width*(u-.5),t,k,d),
        edge||pin?seam:j===3?light:(i===4)===(j<3)?alloy:steel];
    });
  }
  for(const q of [2.269,3.431,5.41,7.082,8.357])hinge(tail,q,-1,.236);
  for(const y of [3.32,4.217,5.584,6.807,7.558,8.554])hinge(fin,y,s,.251);
  for(const q of [4.21,5.821,7.566,8.854])
    inspection(detail,(u,v,d)=>tail(q+.246*u,.391+.063*v,1,d),gray);
  for(const y of [3.58,4.181,6.953])
    inspection(detail,(u,v,d)=>fin(y+.227*u,.427+.054*v,s,d),steel);
  // Rudder and elevator trim tabs with a narrow gasket and two straps.
  for(const [surface,k,q,Q] of [[fin,s,4.489,6.693],[tail,1,5.847,7.293],[wing,1,20.15,21.456]]){
    detail.surface(steel,6,4,(u,v,i,j)=>{
      const t=[.852,.87,.94,.981,.995][j];
      const end=i===0||i===6||!j||j===4;
      return [...surface(mix(q,Q,u),t,k,end?.012:.031),end?seam:gray];
    });
    for(const p of [q+.123,Q-.217])
      detail.surface(alloy,2,3,(u,v,i,j)=>[...surface(p+.094*u,.808+.104*v,k,.042),j===1?seam:light]);
  }
  for(const [surface,spans] of [[wing,[21.817,22.459,23.111,23.829,24.32]],
    [tail,[7.612,8.018,8.497,9.113]],[fin,[8.02,8.432,8.847]]]){
    // Fin wicks lie along its centreline and are shared by the two faces.
    if(surface===fin&&s<0)continue;
    for(const q of spans){
      const [a,b,z]=surface(q,1,1),[A,B]=surface(q,1,-1);
      const x=(a+A)/2,y=(b+B)/2;
      detail.hull(seam,x,[[z-.11,y,.036,.031,1,alloy],[z+.024,y,.028,.026],
        [z+.049,y,.012,.012,1,ink],[z+.349,y,.007,.007,1,ink]],6);
    }
  }
  // A rounded landing light behind a dark seal on each leading edge.
  // The recessed lens has a bright upper lip and a shaded reflector.
  for(const q of [4.418,18.912]){
    const [x,y,z]=wing(q,0,1);
    const rim=[[1,-.54,steel],[1,.003,seam],[.933,.047,ink],[.841,.053,light],
      [.759,.031,glass],[.554,.069,0x99adb8],[.307,.082,snow],[.018,.088,0xfff4cf]];
    detail.surface(steel,16,rim.length-1,(u,v,i,j)=>{
      const [r,d,c]=rim[j],dx=.313*r*Math.cos(tau*u),dy=.134*r*Math.sin(tau*u);
      return [x+s*dx,y+dy,z+.714*dx-d+.083*dy*dy/.018,c];
    });
  }
  // Removable leading edge panels, lower inspection doors and the
  // bolted straps over each junction between slat segments.
  for(const q of [3.45,5,6.85,8.2,10.4,12,14.3,16.4,18.6,20,21.52,23]){
    for(const k of sides){
      detail.surface(alloy,3,5,(u,v,i,j)=>{
        const t=[.004,.025,.065,.129,.135,.18][j];
        return [...wing(q+.164*(u-.5),t,k,i===0||i===3?.011:.025),j===4?seam:i===1?alloy:steel];
      });
    }
    const span=q-.516,chord=wing(span,1,1)[2]-wing(span,0,1)[2];
    inspection(detail,(u,v,d)=>wing(span+.286*u,.442+.298*v/chord,-1,d),gray);
  }
  for(const q of [5,8.2,10.4,12,16.4,18.6,20]){
    hinge(wing,q,-1,.309);
    // The forward fairing wraps over a sliding metallic shoe. Leave
    // the darker break visible as the wing tapers outboard.
    const [x,y,z]=wing(q,.83,-1);
    for(const k of sides){
      detail.hull(slate,x+k*.163,[[z-.611,y-.112,.026,.071,.74,steel],
        [z-.094,y-.126,.038,.091,.67,alloy],[z+.067,y-.132,.035,.087,.68,seam],
        [z+.152,y-.129,.036,.082,.67,light],[z+.423,y-.086,.028,.056,.73,steel]],6);
    }
  }
  // Wet wing spar lines, flush fasteners and chevrons pointing away
  // from the no-step area of the lift dump panels.
  for(const t of [.188,.523]){
    detail.surface(slate,32,1,(u,v)=>wing(2.061+20.801*u,t+.004*v,1,.018));
    for(let i=0;i<72;i++)detail.surface(seam,1,1,(u,v)=>
      wing(2.187+.286*i+.028*u,t+.009+.005*v,1,.022));
  }
  for(const q of [5.539,7.547,8.668,9.67,10.868,11.422,12.665,14.415,15.616,16.97,18.013,19.295]){
    for(const sign of sides)detail.surface(light,2,1,(u,v)=>
      wing(q+sign*.191*u,.599+.057*u+.012*v,1,.056));
  }
}

function planes(b,detail){
  const fin=foil(b,1,[[.7,8,19.4,0,.55],[3,12.3,19.8,0,.4,steel],
    [4.4,13.6,20.03,0,.34,gray],[6.78,15.84,20.43,0,.231,steel],
    [7.8,16.8,20.6,0,.18,steel],[8.22,17.2,20.68,0,.16,snow],
    [8.96,17.9,20.82,0,.12,amber],[9.2,18.1,20.89,0,.09,ink]],true);
  for(const s of sides){
    // Tail code is plotted in aircraft coordinates to read from both sides.
    function stencil(y,z,h,w,c){
      b.surface(c,3,4,(u,v)=>{
        const a=y+h*v;
        const front=13.6+.941*(a-4.4),back=20.03+.168*(a-4.4);
        return fin(a,(z+w*u-front)/(back-front),s,.015);
      });
    }
    for(const [i,code] of ['0','7'].entries()){
      const z=16.53+.948*(s<0?i:1-i);
      stencil(6.24,z,.18,.754,seam);
      if(code==='0'){
        stencil(5.11,z,.18,.754,seam);
        for(const d of [0,.585])stencil(5.29,z+d,.95,.169,seam);
      }else stencil(5.11,z+(s<0 ? .585 : 0),.95,.169,seam);
    }
    for(let i=0;i<5;i++)stencil(4.66,16.56+i*.214,.196,.137,slate);
    const wing=foil(b,s,[[1,-7.3,4,1,.84],[3.45,-5.28,4.92,1,.699,steel],
      [5,-4,5.5,1,.61,gray],[6.85,-2.68,6.16,.897,.558,steel],
      [8.2,-1.71,6.65,.82,.519,gray],[10.4,-.14,7.43,.7,.456,steel],
      [12,1,8,.61,.41,gray],[14.3,2.64,8.72,.455,.361,steel],
      [16.4,4.14,9.38,.313,.317,gray],[18.6,5.7,10.06,.165,.27,steel],
      [20,6.7,10.5,.07,.24,gray],[21.52,7.78,10.97,-.104,.194,steel],
      [23,8.84,11.43,-.28,.15,gray],[23.6,9.27,11.64,-.35,.14,amber],
      [24.6,10,11.96,-.46,.085,slate]]);
    const tail=foil(b,s,[[.64,12.2,18,1.95,.34],[3,13.77,18.63,2.222,.274,gray],
      [5.67,15.55,19.34,2.53,.196,steel],[7.4,16.7,19.8,2.73,.15,gray],
      [8.8,17.63,20.17,2.89,.11,steel],[9.5,18.1,20.36,3,.08,slate]]);
    flightControls(detail,s,wing,tail,fin);
    // The upper wing shoulders round into the crown at the root.
    detail.surface(steel,6,14,(u,v,i)=>{
      const q=.96+1.93*u;
      const [x,y,z]=wing(q,v,1);
      const rise=Math.sin(Math.PI*v)*(1-u)**3;
      return [x,y+.47*rise+.012-.026*u**6,z,[slate,gray,gray,steel,steel,alloy,steel][i]];
    });
    for(const [span,y,z] of [[6.85,-1.66,-4.5],[14.3,-2.04,.9]]){
      b.wing(s,[[y+.5,z+.7,z+4.7,span,.16],[y+1.23,z+1.17,z+5.2,span,.19],
        [y+1.36,z+1.29,z+5.28,span,.167],[y+2.22,z+2.14,z+6.02,span,.11],
        [y+2.65,z+2.5,z+6.2,span,.19]],[slate,alloy,steel,slate],true);
      // Reinforced mounting rails at the pylon shoulders. Their roots
      // meet the fan casing, then taper into the aft fairing.
      for(const k of sides){
        // Pylon saddles blend the narrow strut into the underside of
        // the wing and cast a dark contact line at the load-bearing web.
        detail.surface(steel,4,8,(u,v,i)=>{
          const q=span+k*(.052+.409*u);
          const leading=wing(q,0,-1)[2],chord=wing(q,1,-1)[2]-leading;
          const [x,h,d]=wing(q,(z+2.56+3.28*v-leading)/chord,-1);
          return [x,h-.326*(1-u)**3*Math.sin(Math.PI*v)+.019*u-.012,d,
            [seam,slate,steel,gray,steel][i]];
        });
        detail.hull(slate,s*span+k*.144,[[z+1.386,y+1.05,.042,.049],
          [z+1.802,y+1.144,.123,.118,.63,steel],[z+2.577,y+1.198,.114,.148,.71,alloy],
          [z+3.552,y+1.204,.106,.141,.72,steel],[z+4.664,y+1.172,.073,.11,.82,slate],
          [z+5.057,y+1.225,.025,.036]],8);
        for(let i=0;i<5;i++)detail.surface(steel,4,3,(u,v,m,j)=>{
          const w=.135-.025*u+[0,.05,.054,0][j];
          return [s*span+k*w,y+1.44+.429*u,z+2.71+i*.252+.417*u+[0,.093,.107,.14][j],
            [seam,alloy,light,slate][j]];
        });
      }
      nacelle(b,detail,s*span,y,z);
    }
    for(const span of [5,8.2,10.4,12,16.4,18.6,20]){
      const [x,y,z]=wing(span,.83,-1);
      b.hull(slate,x,[[z-1.78,y-.082,.044,.098],[z-.86,y-.045,.167,.207,1,steel],
        [z,y-.075,.184,.199],[z+.07,y-.071,.166,.178,1,seam],
        [z+.16,y-.07,.169,.179,1,gray],[z+.89,y-.039,.116,.115],
        [z+1.47,y,.013,.02]],12);
    }
    // Walkway boundary and segmented no-step markings along the upper spar.
    // Recessed refuelling caps and slotted turn handles in the wet wing.
    for(const span of [4.18,7.56,11.2,15.45,17.52]){
      const chord=wing(span,1,1)[2]-wing(span,0,1)[2];
      b.surface(slate,12,4,(u,v,i,j)=>{
        const r=[.002,.132,.162,.188,.215][j];
        return [...wing(span+r*Math.cos(tau*u),.357+r*Math.sin(tau*u)/chord,1,.023),
          [gray,steel,ink,alloy,slate][j]];
      });
      b.surface(seam,1,1,(u,v)=>wing(span-.098+.196*u,.357+.047*(v-.5)/chord,1,.034));
    }
    // Independent lift dump panels with exposed hinge straps at the front spar.
    const tracks=[5,8.2,10.4,12,16.4,18.6,20];
    for(let i=1;i<tracks.length;i++){
      const a=tracks[i-1]+.09,d=tracks[i]-.09-a;
      b.surface(seam,4,4,(u,v,j,k)=>{
        const end=j===0||j===4||k===0||k===4;
        const x=[0,.052,d/2,d-.052,d][j],t=[.567,.581,.646,.712,.726][k];
        return [...wing(a+x,t,1,end?.014:.038),end?seam:i%2?gray:steel];
      });
      for(const offset of [.16,d-.34]){
        b.surface(alloy,2,2,(u,v,j,k)=>[...wing(a+offset+.18*u,.536+.068*v,1,.046),
          k===1?ink:j===1?light:slate]);
      }
    }
    for(const t of [.222,.489]){
      b.surface(light,20,1,(u,v)=>wing(2.14+10.5*u,t+.006*v,1,.021));
    }
    for(let j=0;j<14;j++)b.surface(slate,2,1,(u,v)=>wing(3.2+j*1.32+.61*u,.652+.012*v,1,.015));
    b.hull(slate,s*24.47,[[9.82,-.45,.02,.02],[10.16,-.45,.14,.14,1,alloy],
      [11.6,-.45,.121,.12],[12.2,-.45,.04,.048]],12);
    // Flush lens and retaining rings below the animated wingtip light.
    detail.hull(slate,s*24.485,[[10.58,-.45,.111,.117],[10.79,-.45,.157,.148,1,alloy],
      [10.82,-.45,.161,.15,1,ink],[11,-.45,.18,.154,1,s<0?0x712c24:0x165946],
      [11.18,-.45,.15,.136,1,ink],[11.21,-.45,.144,.133,1,alloy],[11.48,-.45,.107,.112]],12);
  }
}

// The port outboard nacelle fails first. Keep the original vertex paint and
// profile for tape rewind and pooled crew changes. LODs share these attributes.
function engineDamage(mesh){
  const {position:p,color:c}=mesh.geometry.attributes;
  let level=0,rest=[];
  return hits=>{
    if(hits===level)return;
    for(const [i,x,y,z,r,g,b] of rest){
      p.setXYZ(i,x,y,z);
      c.setXYZ(i,r,g,b);
    }
    rest=[];
    level=hits;
    if(hits)for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const outer=x<-10;
      if(!outer&&hits<2)continue;
      const dx=x+(outer?14.3:6.85),dy=y+(outer?2.04:1.66),d=z-(outer?.9:-4.5);
      if(Math.abs(dx)>1.18||dy>1.18||d<0||d>5.62)continue;
      rest.push([i,x,y,z,c.getX(i),c.getY(i),c.getZ(i)]);
      // Crease the cowling, splay the exhaust petals and char the fan disk.
      const buckle=Math.max(0,1-Math.abs(d-2.4)/1.8)*Math.max(0,-dx);
      const flare=Math.max(0,d-4.89)*(.14+.22*Math.sin(8*Math.atan2(dy,dx)));
      const sag=.09*d*Math.min(1,Math.max(0,1.15-dy));
      p.setXYZ(i,x+.36*buckle+dx*flare,y-sag+dy*flare,z-.15*buckle);
      const soot=.11+.18*Math.max(0,1-d/4);
      c.setXYZ(i,c.getX(i)*soot+.022*buckle,c.getY(i)*soot,c.getZ(i)*soot*.86);
    }
    p.needsUpdate=c.needsUpdate=true;
  };
}

export function bomber(){
  const b=metalwork(),detail=metalwork();
  fuselage(b,detail);
  planes(b,detail);
  const group=new T.Group();
  const body=b.finish('Long range escort · four engines'),fittings=detail.finish('Escort service fittings');
  fittings.userData.closeFittings=true;
  group.add(body,fittings);
  const damage=engineDamage(body),damageFittings=engineDamage(fittings);
  // Keep the silent aircraft dark even when the camera changes.
  const lamps=new T.Group(),pose=new T.Matrix4();
  const mounts=[[-24.56,-.45,11,0xff3020],[24.56,-.45,11,0x17ff85],[0,9.2,20.5,0xffffff]];
  const lights=new T.InstancedMesh(new T.SphereGeometry(.25,8,5),new T.MeshBasicMaterial({toneMapped:false}),3);
  for(const [i,mount] of mounts.entries())lights.setColorAt(i,new T.Color(mount[3]));
  lights.boundingSphere=new T.Sphere(new T.Vector3(),30);
  lamps.add(lights);
  group.add(lamps);
  let lampSize=0;
  group.userData.animate=(time,actor,f,story)=>{
    const battle=story?.battle;
    const hits=battle?.escort===actor?battle.escortHits||0:actor.damaged?1:0;
    damage(hits);
    damageFittings(hits);
    lamps.visible=!actor.dark&&actor.label!=='Two';
    // Keep navigation lights readable from the join point at night.
    const range=f.pos?.distanceTo(actor.pos)??0;
    const size=Math.max(1,Math.min(9,range/325));
    if(size!==lampSize){
      pose.makeScale(size,size,size);
      for(let i=0;i<mounts.length;i++){
        const [x,y,z]=mounts[i];
        lights.setMatrixAt(i,pose.setPosition(x,y,z));
      }
      lights.instanceMatrix.needsUpdate=true;
      lampSize=size;
    }
    lights.count=time%1.25<.16?3:2;
  };
  return group;
}

export {interceptor} from './mission-interceptor.js';
