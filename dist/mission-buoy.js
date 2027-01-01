import {yard,ivory,rubber,steel,deck,sides,orange} from './harbor-kit.js';

export function buoy(){
  const {box,post,rod,line,panel,loft,finish}=yard('Marine buoy');
  const gear=yard('Buoy safety equipment');
  const rust=0x944425, primer=0xbc481e, enamel=0xf56c24, lip=0xff9243;
  const iron=0x35444a, zinc=0xb9c1bd, gasket=0x242c30;
  const tau=2*Math.PI;
  const radial=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
  function turn(rows,top,n=12){
    const stations=Array.from({length:n},(_,i)=>{
      const a=(i+.5)*Math.PI/n;
      return [Math.sin(a),-Math.cos(a)];
    });
    loft(stations,rows.map(([y,r,c])=>[y,r,r,0,c]),top);
  }

  // Ballast collar, tide stain, twin rubbing strakes and sloped shoulder.
  turn([
    [-.79,.74,iron],[-.69,1.1,deck],[-.32,1.86,iron],[-.08,2.08,0x493d33],
    [.09,2.11,0x765039],[.17,2.11,rust],[.2,2.2,gasket],[.31,2.2,rubber],
    [.34,2.1,iron],[.62,2.1,orange],[.65,2.2,gasket],[.74,2.2,rubber],
    [.77,2.1,deck],[.81,2.06,lip],[1.05,1.68,orange],[1.09,1.58,lip]
  ],primer);
  turn([[1.085,1.48,rust],[1.12,1.48,enamel],[1.14,1.44,lip]],0xd85c24);
  // Follow the flat sides of the turned drum, including the shoulder bevel.
  // u is a fraction across one facet, measured from its centre.
  function strip(a,l,r,y0,r0,y1,r1,c,edge=c,draw=panel,offset=.003){
    const point=(u,y,r)=>radial(a+Math.atan(u),r*Math.cos(tau/48)*Math.hypot(1,u)+offset,y);
    draw(c,point(l,y0,r0),point(r,y0,r0),point(r,y1,r1),point(l,y1,r1),edge);
  }
  for(let i=0;i<24;i++){
    const a=tau*i/24;
    const plate=(c,y,w,h,d,r)=>box(c,...radial(a,r,y),w,h,d,0,a);
    // Irregular salt crust over the tide stain, with dark weed caught
    // under the lower belt. Follow each facet instead of floating decals.
    const stain=(u,h)=>radial(a+Math.atan(u),2.11*Math.cos(tau/48)*Math.hypot(1,u)+.006,.09+.08*h);
    const peak=.36+.071*((i*13)%9);
    gear.panel(0x544735,stain(-.13,.02),stain(.13,.02),stain(.096,peak*.51),stain(-.12,peak),0x83754b);
    gear.panel(0xc88e60,stain(-.12,peak),stain(.096,peak*.51),
      stain(.067,peak*.51+.085),stain(-.058,peak+.06),0xad6941);
    // A faded sector and a chipped paint edge beside each lifting eye.
    if(i%3===2){
      strip(a,-.126,.126,.824,2.038,1.043,1.691,
        0xe2561b,0xf98538,gear.panel,.005);
      const u=.017*((i*7)%10-5);
      strip(a,u-.018,u+.031,.853,1.992,.89,1.933,0x974426,0xf5a95f,gear.panel,.009);
    }
    // Eight wedge-shaped foam sections under the skin. Keep the lifting
    // eyes clear and mark the intervening footholds with abrasive tread.
    if(i%3===0){
      strip(a,-.091,.091,.836,2.019,1.027,1.716,ivory,0xfff9de);
      // The reflector has a recessed border and three prismatic segments.
      for(const u of [-.058,0,.058])
        strip(a,u-.025,u+.025,.852,1.993,1.009,1.745,0xfca526,0xffde64,gear.panel,.009);
    }else{
      strip(a,-.122,.122,1.144,1.303,1.144,1.126,iron,deck);
      for(const u of [-.08,-.04,0,.04,.08])
        strip(a,u-.006,u+.006,1.148,1.277,1.148,1.15,steel);
    }
    if(i%3===1){
      strip(a,-.011,.011,.81,2.06,1.05,1.68,rust,primer);
      strip(a,.011,.018,.81,2.06,1.05,1.68,lip);
      // The grab line runs in the channel between the two rubbing belts.
      // Support it at each seam, leaving enough slack for a gloved hand.
      const rope=t=>radial(a+t*tau/8,2.155,.562-.184*4*t*(1-t));
      for(let k=0;k<8;k++)gear.line(k===0||k===7?iron:0xe3b66f,.036,rope(k/8),rope((k+1)/8));
      for(const k of sides){
        gear.line(zinc,.027,radial(a,2.117,.565+k*.045),radial(a,2.172,.565+k*.045));
      }
      gear.line(iron,.034,radial(a,2.172,.61),radial(a,2.172,.52));
    }
    // Interrupted scrape marks on the two rubber fenders, down to the
    // backing fabric where the launch tends to come alongside.
    for(const y of [.2,.65]){
      const u=.01*((i*17+Math.round(y*100))%12-6);
      strip(a,-.13,u+.061,y+.018,2.2,y+.033,2.2,0x484844,iron);
      if(i%4===1)strip(a,u-.04,u+.068,y+.046,2.2,y+.068,2.2,0xa78562,deck);
    }
    if(i%3===0)plate(ivory,.48,.43,.217,.016,2.087);
    else if(i%3===1)plate(primer,.48,.034,.28,.024,2.09);
    // Oxide trails run down from the exposed seam fasteners.
    const length=.07+.017*((i*7)%9);
    plate(rust,.58-length/2,.034+.008*(i%4),length,.01,2.085);
    plate(iron,.573,.074,.065,.032,2.098);
    plate(steel,.578,.039,.038,.015,2.12);
    post(i%5?iron:rust,...radial(a,1.38,1.15),.034,.037);
    if(i%3===0){
      plate(primer,1.155,.34,.04,.22,1.19);
      for(const s of sides)rod(iron,.035,
        radial(a+s*.096,1.19,1.17),radial(a+s*.059,1.19,1.33));
      rod(zinc,.043,radial(a-.069,1.19,1.33),radial(a+.069,1.19,1.33));
    }
  }

  // Sealed battery housing and mirrored access hatches.
  turn([[1.13,.78,iron],[1.2,.78,rust],[1.24,.68,lip],[2.04,.62,orange],
    [2.09,.68,primer],[2.15,.68,enamel]],primer,8);
  for(const s of sides){
    box(gasket,0,1.634,s*.65,.69,.699,.10);
    box(lip,0,1.634,s*.708,.636,.64,.043);
    box(primer,0,1.634,s*.735,.548,.56,.016);
    for(const y of [1.445,1.84]){
      box(iron,-.299*s,y,.746*s,.103,.095,.024);
      post(zinc,-.29*s,y,.769*s,.024,.121);
      box(steel,.26*s,y,.759*s,.08,.053,.034);
    }
    box(ivory,0,1.743,.749*s,.344,.19,.018);
    for(let j=-2;j<=2;j++)box(iron,j*.052,1.743,.762*s,j===1?.037:.019,.114,.01);
    for(let j=0;j<4;j++)box(iron,0,1.425+j*.05,.755*s,.299,.021,.027);
    box(zinc,s*.185,1.627,.772*s,.122,.028,.038);
  }

  // Raked tower legs sit in bolted shoes on the deck.
  for(const x of sides)for(const z of sides){
    box(rust,x*.694,1.17,z*.694,.34,.072,.34);
    box(enamel,x*.694,1.23,z*.694,.216,.105,.216);
    for(const i of sides)for(const j of sides)
      post(steel,x*.694+i*.126,1.22,z*.694+j*.126,.022,.04);
    rod(enamel,.076,[x*.694,1.23,z*.694],[x*.337,3.84,z*.337]);
    rod(ivory,.08,[x*.428,3.18,z*.428],[x*.401,3.37,z*.401]);
  }
  for(const s of sides){
    for(const [y,r] of [[2.16,.565],[3.03,.447],[3.78,.345]]){
      box(primer,0,y,s*r,2*r,.095,.093);
      box(lip,s*r,y,0,.094,.095,2*r);
    }
    for(const t of sides){
      line(orange,.058,[s*.56,2.16,t*.56],[s*.449,3.03,-t*.449]);
      line(lip,.054,[t*.45,3.03,s*.45],[-t*.345,3.78,s*.345]);
      line(orange,.054,[s*.45,3.03,t*.45],[s*.345,3.78,-t*.345]);
    }
    // Two outward-facing solar arrays with bus strips and stand-offs.
    const tilt=.5;
    const cell=(c,x,y,d,w,h,b,draw=box)=>draw(c,x,2.62+y*Math.cos(tilt)+d*Math.sin(tilt),
      s*(.798-y*Math.sin(tilt)+d*Math.cos(tilt)),w,h,b,-s*tilt);
    for(const x of [-.414,.414]){
      line(iron,.048,[x,2.16,s*.56],[x,2.28,s*.955]);
      line(steel,.046,[x,3.03,s*.445],[x,2.96,s*.582]);
    }
    cell(zinc,0,0,0,1.205,.9,.069);
    cell(iron,0,0,.037,1.147,.846,.012);
    // Fine silver conductors and sky glare over the existing cell faces.
    const glass=(x,y,d)=>[s*x,2.62+y*Math.cos(tilt)+d*Math.sin(tilt),
      s*(.798-y*Math.sin(tilt)+d*Math.cos(tilt))];
    for(let i=0;i<6;i++)for(let j=0;j<4;j++){
      const x=(i-2.5)*.187,y=(j-1.5)*.205;
      const p=(u,v,d=.054)=>glass(x+u,y+v,d);
      cell([0x193556,0x22466b,0x275375,0x326187][j],x,y,.047,.174,.193,.014);
      cell(0x81999e,x,y,.055,.008,.19,.003);
      for(const u of [-.041,.041])
        gear.panel(0x789aa9,p(u-.003,-.095,.058),p(u+.003,-.095,.058),
          p(u+.003,.095,.058),p(u-.003,.095,.058));
      if(i+j===4||i+j===5){
        const h=i+j===4?.054:-.054;
        gear.panel(0x497696,p(-.086,h+.004,.056),p(.086,h-.039,.056),
          p(.086,h-.017,.056),p(-.086,h+.036,.056),0x38668a);
      }
    }
    // Clamped corners and the narrow return bus along each side of the array.
    const frame=(c,x,y,w,h,d)=>cell(c,x,y,d,w,h,.014,gear.box);
    for(const k of sides){
      frame(iron,k*.586,0,.031,.9,.043);
      frame(0xc79b57,k*.561,0,.01,.807,.055);
      for(const j of sides){
        frame(steel,k*.53,j*.398,.138,.096,.063);
        frame(zinc,k*.53,j*.41,.102,.037,.078);
        frame(gasket,k*.53,j*.41,.021,.02,.092);
      }
    }
  }
  post(iron,0,2.97,0,.118,1.66);
  // An aluminium corner reflector around the mast. Crossing vanes and
  // the horizontal divider give eight open trihedral pockets.
  for(const y of [3.121,3.414,3.707]){
    box(zinc,0,y,0,.514,.018,.514);
    post(deck,0,y,0,.137,.043);
  }
  box(steel,0,3.414,0,.514,.58,.016);
  box(zinc,0,3.414,0,.016,.58,.514);

  // Service ladder follows the taper of the tower. Offset the rails
  // from the cross braces to give boots clearance behind the rungs.
  const leg=y=>.694-(y-1.23)*.357/2.61;
  const rail=(y,s)=>[leg(y)+.194,y,s*.184];
  for(const s of sides){
    line(zinc,.046,rail(1.16,s),rail(3.79,s));
    box(iron,leg(1.16)+.194,1.173,s*.184,.16,.064,.12);
    for(const y of [2.16,3.03,3.78]){
      line(iron,.052,[leg(y),y,s*.184],rail(y,s));
      box(steel,leg(y)+.194,y,s*.184,.064,.088,.063);
    }
  }
  for(let j=0;j<9;j++){
    const y=1.422+j*.269;
    line(j===8?lip:steel,.042,rail(y,-1),rail(y,1));
    const x=leg(y)+.194;
    line(rubber,.047,[x,y,-.122],[x,y,.122]);
  }
  // Weatherproof junction box and armoured cable drops from both
  // solar arrays. The two feeds share a gland over the battery hatch.
  box(iron,-.658,1.831,0,.18,.329,.356);
  box(zinc,-.756,1.831,0,.033,.295,.322);
  box(deck,-.775,1.831,0,.014,.178,.206);
  for(const s of sides){
    box(iron,-.27,2.507,s*.773,.208,.137,.167,-s*.5);
    const path=[[-.33,2.494,s*.763],[-.413,2.371,s*.624],
      [-.56,2.168,s*.513],[-.665,2.066,s*.351],[-.68,2.057,s*.092],[-.68,1.98,s*.092]];
    for(let i=1;i<path.length;i++)line(gasket,.031,path[i-1],path[i]);
    post(steel,-.68,2.002,s*.092,.038,.061);
    box(zinc,-.556,2.168,s*.51,.109,.061,.074);
  }
  // Fresnel lens beneath a wire cage and peaked rain cap.
  turn([[3.78,.55,iron],[3.86,.55,enamel],[3.9,.49,lip],[3.96,.49,ivory],
    [3.98,.367,zinc],[4.13,.367,primer],[4.16,.39,lip],[4.25,.39,gasket],
    [4.27,.285,zinc],[4.73,.285,0xffc747],[4.76,.38,iron],[4.84,.38,enamel],
    [4.96,.21,lip],[4.99,.094,orange]],zinc);
  for(let i=0;i<5;i++){
    const y=4.276+i*.09;
    turn([[y,.283,0xff9619],[y+.036,.31,0xffea89],[y+.08,.287,0xfff5be]],0xffb12c);
  }
  for(let i=0;i<8;i++){
    const a=tau*i/8;
    rod(iron,.019,radial(a,.344,4.22),radial(a,.344,4.78));
    line(steel,.025,radial(a,.344,4.5),radial(a+tau/8,.344,4.5));
  }
  // Ribbed fog horn on the face opposite the ladder. Turn the bell back
  // into the dark throat so it reads as hollow in a low pass.
  function bell(x,r,i){
    const a=tau*i/20;
    return [-x,2.612+r*Math.cos(a),r*Math.sin(a)];
  }
  const section=[[.51,.126],[.645,.126,iron],[.654,.14,zinc],[.697,.14,steel],
    [.718,.066,iron],[.798,.074,enamel],[.892,.115,orange],[.979,.188,enamel],
    [1.034,.272,lip],[1.046,.293,steel],[1.074,.293,zinc],[1.076,.263,ivory],
    [1.01,.165,0xd29449],[.943,.1,0x854c27],[.83,.056,0x352d25],[.703,.05,gasket]];
  for(let j=1;j<section.length;j++){
    const [x,r]=section[j-1],[u,v,c]=section[j];
    for(let i=0;i<20;i++)gear.panel(c,bell(x,r,i),bell(u,v,i),bell(u,v,i+1),bell(x,r,i+1));
  }
  for(const s of sides){
    gear.line(iron,.052,[-.55,2.16,s*.287],[-.576,2.564,s*.101]);
    gear.line(steel,.037,[-.457,3.03,s*.287],[-.576,2.66,s*.101]);
    gear.rod(zinc,.046,[-.576,2.612,s*.092],[-.576,2.612,s*.154]);
  }
  gear.box(iron,-.525,2.612,0,.064,.215,.211);
  gear.line(gasket,.029,[-.576,2.514,0],[-.697,2.298,0]);
  gear.line(gasket,.029,[-.697,2.298,0],[-.697,1.975,0]);
  gear.post(zinc,-.697,2.006,0,.035,.053);
  // A yellow high-voltage plate on the feed box and a slack safety lead
  // clipped to each leg, above the bolted shoes.
  gear.box(0xfac335,-.786,1.831,0,.009,.145,.168);
  for(const [a,b,c,d] of [[-.051,.024,.007,-.036],[.007,-.036,-.007,.036],[-.007,.036,.051,-.024]])
    gear.line(gasket,.015,[-.795,1.831+a,b],[-.795,1.831+c,d]);
  for(const s of sides)for(const t of sides){
    const p=(y,r=leg(y))=>[s*r,y,t*r];
    for(const y of [1.412,2.085])gear.rod(iron,.084,p(y-.034),p(y+.034));
    const wire=[p(1.412),p(1.387,.789),p(1.505,.841),p(1.711,.776),p(2.085)];
    for(let j=1;j<wire.length;j++)gear.line(zinc,.019,wire[j-1],wire[j]);
    gear.box(gasket,...p(1.505,.841),.048,.085,.048);
  }

  // Stays protect the lantern, with a bolted flange and black rubber
  // seal under the cage. The amber optic remains clear of the guard.
  for(let i=0;i<8;i++){
    const a=tau*(i+.5)/8;
    gear.line(steel,.026,radial(a,.45,3.977),radial(a,.396,4.188));
    gear.post(iron,...radial(a,.45,3.969),.032,.061);
    gear.line(gasket,.031,radial(a,.413,4.193),radial(a+tau/8,.413,4.193));
    gear.line(zinc,.017,radial(a,.37,4.819),radial(a,.12,4.986));
  }
  // Offset radio whip and its insulated feed-through. The short bracket
  // keeps the lead outside the lens cage, clear of the service ladder.
  gear.box(iron,-.524,3.817,0,.414,.061,.172);
  gear.line(steel,.046,[-.38,3.51,0],[-.69,3.809,0]);
  gear.line(gasket,.026,[-.38,3.582,0],[-.659,3.72,0]);
  gear.line(gasket,.026,[-.659,3.72,0],[-.659,3.815,0]);
  gear.post(zinc,-.659,3.881,0,.067,.094);
  gear.post(iron,-.659,4.007,0,.046,.171);
  for(const y of [3.963,4.011,4.059])gear.post(rubber,-.659,y,0,.058,.023);
  gear.line(ivory,.028,[-.659,4.072,0],[-.704,5.32,0]);
  gear.line(enamel,.036,[-.704,5.32,0],[-.707,5.404,0]);
  const model=finish(),mesh=gear.finish().children[0];
  mesh.userData.closeFittings=true;
  model.add(mesh);
  return model;
}
