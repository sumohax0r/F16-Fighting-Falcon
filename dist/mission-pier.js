import {yard,ivory,steel,rubber,yellow,deck,sides,orange} from './harbor-kit.js';

const iron=0x36444b, zinc=0xa8b4b4, shadow=0x253239, oxide=0x805039;
const concrete=[0xaba99d,0x9e9f94,0xaaa79b,0xa4a397,0xada99a];
const asphalt=[0x505e63,0x536265,0x566368,0x546165];

function buildPier(broken=false){
  const {box:solid,post,rod,line,panel,finish}=yard('Ferry pier');
  // Only the wreck needs bend points in the full-length members. Match
  // the paving joints so the beams and the slab fold together.
  function box(c,x,y,z,w,h,d){
    if(!broken||d<59)return solid(c,x,y,z,w,h,d);
    let start=z-d/2;
    for(const end of [5,10,z+d/2]){
      solid(c,x,y,(start+end)/2,w,h,end-start);
      start=end;
    }
  }
  const fittings=yard('Quay fittings');
  // Local Z runs from the compression seal at the nose to the shore.
  const strip=draw=>(c,x,z,w,d,y=3.532,skew=0,end=c)=>{
    const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2;
    draw(c,[l,y,a-skew],[l,y,b-skew],[r,y,b+skew],[r,y,a+skew],end);
  };
  const stripe=strip(panel),tread=strip(fittings.panel);
  box(iron,0,2.95,30,11.84,.88,59.95);
  box(shadow,0,1.01,30,9.9,3,59.92);
  box(rubber,0,1.007,.064,10.18,3.014,.074);
  box(iron,0,1.007,59.92,10.12,3.014,.106);

  // Segmented paving with worn wheel paths and sealed expansion joints.
  for(let i=0;i<12;i++){
    const z=2.5+5*i;
    box(asphalt[i%4],0,3.45,z,7.02,.14,4.961);
    for(const s of sides){
      box(concrete[(i*3+s+5)%5],4.75*s,3.44,z,2.5,.12,4.962);
      for(const x of [.79,2.52]){
        const dx=s*(x+.04*Math.sin(4*i+x));
        stripe(0x475459,dx,z,.41,4.953,3.523,0,asphalt[i%4]);
        stripe(0x49575b,dx,z,.18,4.953,3.525,0,0x404f54);
      }
      stripe(ivory,s*3.27,z,.13,4.94);
      stripe(0xb3ad93,s*3.54,z,.06,4.92,3.51);
      // Short skips in the edge paint under tyre scuffs. Run the tar
      // repairs out of the expansion joints with a taper at the loose end.
      const offset=Math.sin(7*i+s);
      for(let j=0;j<3;j++)
        tread(j===1?asphalt[i%4]:0x888f89,s*3.27,z+offset*1.6+j*.113,.121,.04+.02*j,3.536,.04*s);
      if((i+s+2)%3===0){
        const crack=(t,u)=>[s*(2.17+u+.203*Math.sin(t*4+i)),3.53,z+2.46-t];
        for(let j=0;j<7;j++){
          const a=.19*j,b=a+.19;
          fittings.panel(0x29373b,crack(a,0),crack(a,.042*s),crack(b,.042*s),crack(b,0),0x3c4547);
        }
        tread(0x424f51,s*2.22,z+.52,.818,.962,3.527,.062*s,0x515d60);
        for(const t of sides)tread(iron,s*2.22,z+.52+t*.466,.815,.029,3.529,.062*s);
      }
      box(iron,5.77*s,3.508,z,.4,.066,4.966);
      box(i%4===1?0xe6a437:yellow,5.77*s,3.559,z,.33,.058,4.91);
      // Segment the curb and recess the reflectors into the lane paint.
      for(let j=-2;j<=2;j++){
        tread(iron,5.77*s,z+j*.968,.326,.331,3.595,s*.123);
        tread(0x725324,5.77*s,z+j*.968+.151,.326,.03,3.596,s*.123);
      }
      fittings.box(iron,s*3.052,3.544,z,.142,.048,.178);
      tread(0xfdd27b,s*3.052,z,.103,.125,3.573);
      for(const t of sides)tread(zinc,s*3.052,z+t*.059,.118,.018,3.576);
      for(const t of sides){
        box(iron,s*5.77,3.592,z+2.26*t,.085,.014,.085);
        box(zinc,s*5.77,3.599,z+2.26*t,.044,.012,.044);
      }
      if(i%3===0){
        box(iron,s*3.87,3.507,z,.49,.036,1.48);
        box(shadow,s*3.87,3.527,z,.39,.016,1.36);
        for(let j=-5;j<=5;j++)box(steel,s*3.87,3.54,z+.118*j,.41,.022,.051);
      }
    }
    if(i>0&&i<11&&i!==6)stripe(ivory,0,z,.14,2.51);
  }
  // Impact guards around the amber lenses at the moving end. Recess
  // bright bands between iron collars so they remain legible from above.
  for(const s of sides){
    const x=s*4.32,z=2.39;
    fittings.box(shadow,x,3.536,z,.61,.074,.57);
    fittings.box(iron,x,3.963,z,.318,.82,.308);
    for(const y of [3.79,4.128])fittings.box(ivory,x,y,z,.328,.121,.318);
    fittings.post(rubber,x,4.404,z,.225,.084);
    fittings.post(orange,x,4.57,z,.173,.254);
    fittings.post(0xffc868,x,4.573,z,.179,.119);
    fittings.post(iron,x,4.724,z,.194,.055);
    for(const t of sides){
      const u=x+.23*t;
      fittings.line(steel,.048,[u,3.561,z],[u,4.813,z]);
      fittings.line(steel,.048,[u,4.813,z],[x,4.876,z]);
      tread(steel,u,z+t*.192,.066,.066,3.576);
    }
  }
  for(const s of sides){
    // Stop bars and transfer lane at the merge.
    for(const z of [2.83,56.9])stripe(ivory,1.63*s,z,2.97,.26);
    for(const z of [1.1,1.91])stripe(yellow,1.58*s,z,2.91,.39,3.544,s*.47);
    for(const z of [11.8,46]){
      stripe(ivory,s*1.67,z,.25,2.45);
      for(const t of sides)stripe(ivory,s*1.67+t*.33,z+s*1.08,.67,.46,3.545,-s*t*.46);
    }
    for(let j=0;j<4;j++)stripe(0xd4d5cb,s*(.39+.77*j),32.44,.43,2.38);
    for(const z of [5,25,50]){
      box(steel,s*1.6,3.526,z,3.11,.022,.31);
      for(let j=0;j<9;j++){
        const x=s*(.21+.35*j);
        stripe(shadow,x,z,.15,.27,3.54,.03);
        for(const t of sides){
          tread(iron,x+s*.161,z+t*.084,.078,.082,3.544);
          tread(zinc,x+s*.161,z+t*.084,.049,.049,3.548);
        }
      }
    }
    for(const z of s===1?[6,20,34,49.2,54]:[10,21,31,45,59]){
      const x=s*4.57;
      box(iron,x,3.507,z,1.28,.03,1.54);
      box(zinc,x,3.531,z,1.19,.022,1.45);
      box(deck,x,3.547,z,1.1,.019,1.35);
      for(const t of sides){
        box(iron,x+.41,3.565,z+t*.41,.13,.024,.29);
        box(steel,x-.52,3.573,z+t*.43,.15,.06,.32);
      }
      for(let j=-3;j<=3;j++)box(steel,x-.05,3.56,z+.16*j,.63,.018,.042);
      // Fold-flat lifting handles, locking dogs and the hinge pins.
      for(const t of sides){
        tread(rubber,x+.41,z+t*.41,.08,.224,3.579);
        tread(steel,x+.41,z+t*.41,.102,.046,3.583,0,zinc);
        fittings.box(iron,x-.52,3.591,z+t*.43,.067,.064,.415);
        tread(yellow,x+.14,z+t*.627,.26,.077,3.559,0,0xdd9a2a);
        tread(iron,x+.14,z+t*.627,.063,.063,3.563);
        for(const d of sides){
          tread(iron,x+d*.463,z+t*.649,.088,.075,3.565);
          tread(zinc,x+d*.463,z+t*.649,.044,.043,3.568);
        }
      }
    }
  }
  // End closures with vertical seals, wear plates and diagonal warning paint.
  for(const t of sides){
    const z=t<0?0:60;
    for(const x of sides)box(rubber,x*4.93,1.01,z-t*.046,.36,3.02,.092);
    for(let j=-5;j<=5;j++){
      box(iron,j*.86,1.17,z-t*.085,.71,2.68,.15);
      box(steel,j*.86,1.25,z-t*.037,.095,2.42,.065);
      for(const u of sides)box(zinc,j*.86+u*.25,2.39,z-t*.009,.09,.09,.015);
    }
    for(let i=-7;i<=7;i++){
      const x=i*.72;
      const p=(a,y)=>[x+t*a,y,z-t*.018];
      panel(0xd6932a,p(-.35,2.62),p(.01,2.62),p(.35,3.27),p(-.01,3.27),yellow);
    }
    box(steel,0,3.416,z-t*.068,11.91,.15,.136);
  }

  function fender(s,z,i){
    const x=s*5;
    box(iron,5.42*s,1.19,z,1.03,2.7,1.06);
    box(steel,5.85*s,1.66,z,.24,3.42,1.29);
    box(rubber,6.11*s,1.72,z,.4,3.26,1.1);
    for(const t of sides){
      box(0x31393d,6.335*s,1.72,z+t*.295,.128,3.12,.39);
      box(0x20272b,6.375*s,1.72,z+t*.29,.05,2.95,.23);
      for(const y of [.52,1.64,2.86]){
        box(iron,6.04*s,y,z+t*.57,.18,.19,.1);
        box(zinc,6.138*s,y,z+t*.57,.052,.08,.077);
        // Countersunk sockets on the face of each replaceable rub strip.
        for(const [x,r,c] of [[6.403,.075,shadow],[6.407,.043,steel]]){
          const p=(v,w)=>[s*x,y+v,z+t*.29+w*s];
          fittings.panel(c,p(-r,-r),p(r,-r),p(r,r),p(-r,r));
        }
      }
    }
    box(iron,6.15*s,3.404,z,.48,.149,1.24);
    box(steel,6.15*s,3.51,z,.48,.09,1.26);
    for(let j=-1;j<=1;j++)stripe(yellow,6.15*s,z+j*.37,.46,.17,3.56,.14*s);
    // Bolted bitts. A pair of grooved warping drums serve each end.
    box(iron,x,3.543,z,1.035,.086,1.11);
    box(steel,x,3.604,z,.977,.055,1.04);
    for(const t of sides)for(const u of sides){
      box(iron,x+.389*t,3.647,z+.407*u,.106,.062,.11);
      box(zinc,x+.389*t,3.69,z+.407*u,.06,.03,.06);
    }
    post(rubber,x,3.68,z,.43,.11);
    if(i===1||i===7){
      // Guarded foot switch and a drive socket on the capstan head.
      fittings.box(iron,s*4.28,3.56,z,.32,.12,.43);
      fittings.box(orange,s*4.28,3.64,z,.21,.066,.28);
      for(const t of sides)fittings.box(steel,s*4.28,3.64,z+t*.19,.32,.135,.05);
      fittings.box(rubber,x,4.39,z,.164,.018,.164);
      post(steel,x,3.81,z,.36,.17);
      post(iron,x,4.07,z,.286,.38);
      for(let j=0;j<4;j++)post(0x978469,x,3.938+.08*j,z,.314,.066);
      post(yellow,x,4.29,z,.399,.092);
      post(iron,x,4.363,z,.175,.054);
      mooringLine(s,z);
    }else{
      // A transverse horn keeps mooring loops from riding off.
      fittings.box(iron,x,4.193,z,.163,.128,.951);
      for(const t of sides)fittings.box(yellow,x,4.216,z+t*.446,.19,.167,.105);
      const c=i%3===2?0xe3a032:yellow;
      post(c,x,3.788,z,.344,.122);
      post(c,x,4.036,z,.245,.393);
      post(iron,x,4.048,z,.254,.122);
      post(c,x,4.27,z,.37,.103);
      post(0xffcf62,x,4.334,z,.329,.04);
    }
  }

  function mooringLine(s,z){
    // Lead a hawser off the drum, then flake it flat beside the switch.
    // A pair of strips forms the crown and the shaded edge of the rope.
    const path=[];
    for(let j=0;j<=36;j++){
      const a=j*Math.PI/9;
      path.push([s*(5-.347*Math.sin(a)),4.18-j*.004,.347*Math.cos(a)+z]);
    }
    path.push([4.64*s,3.715,z+.396]);
    for(let j=0;j<=54;j++){
      const a=j*Math.PI/9,r=.414-j*.0046;
      path.push([s*(4.22+r*Math.cos(a)),3.548,z+.877+r*Math.sin(a)]);
    }
    let last;
    for(let j=0;j<path.length;j++){
      const [x,y,k]=path[j],a=path[Math.max(0,j-1)],b=path[Math.min(path.length-1,j+1)];
      const dx=b[0]-a[0],dz=b[2]-a[2],n=.039/Math.hypot(dx,dz);
      const p=[[x+dz*n,y,k-dx*n],[x,y+.034,k],[x-dz*n,y,k+dx*n]];
      if(last)for(let i=0;i<2;i++)
        fittings.panel(i?0x927554:0xc4ad83,last[i+1],p[i+1],p[i],last[i],j%2?0xb1976e:0xd2b588);
      last=p;
    }
  }

  function tower(s,z){
    const x=5*s;
    box(iron,x,3.55,z,.64,.1,.67);
    post(steel,x,4.08,z,.18,.96);
    post(0x96a4a7,x,7.22,z,.11,5.55);
    for(const y of [4.53,6.58,9.32,9.92])post(iron,x,y,z,.137,.1);
    box(shadow,x-s*.14,4.2,z,.24,.71,.36);
    box(deck,x-s*.25,4.21,z,.068,.624,.309);
    for(let j=0;j<4;j++)box(zinc,x-s*.29,4.35+.046*j,z,.015,.017,.194);
    box(iron,x,4.07,z-s*.17,.32,.69,.13);
    box(orange,x,4.15,z-s*.237,.26,.27,.032);
    line(iron,.055,[x,4.48,z+.115],[x,9.95,z+.115]);
    rod(steel,.077,[x,9.87,z],[s*4.65,10.24,z]);
    rod(steel,.077,[s*4.65,10.24,z],[s*3.91,10.24,z]);
    line(iron,.067,[x,9.32,z],[s*4.14,10.23,z]);
    box(iron,s*3.65,10.24,z,.94,.204,.547);
    box(steel,s*3.65,10.352,z,.85,.066,.493);
    box(ivory,s*3.65,10.117,z,.823,.052,.451);
    for(let j=-2;j<=2;j++)box(zinc,s*3.65+j*.138,10.067,z,.036,.083,.463);
    // Finned heat sink, split yoke and the cable gland behind the lamp.
    for(let j=-4;j<=4;j++)
      fittings.box(iron,s*3.65+j*.084,10.426,z,.028,.086,.435);
    for(const t of sides){
      fittings.box(steel,s*3.996,10.242,z+t*.298,.339,.141,.067);
      fittings.box(zinc,s*3.881,10.241,z+t*.343,.083,.084,.047);
      fittings.line(iron,.054,[s*4.25,10.234,z],[s*4.098,10.245,z+t*.293]);
    }
    fittings.line(rubber,.039,[x,9.96,z+.116],[s*4.71,10.177,z+.13]);
    fittings.line(rubber,.039,[s*4.71,10.177,z+.13],[s*4.108,10.185,z+.129]);
    for(const y of [5.53,7.87,9.72])fittings.box(iron,x,y,z+.115,.129,.07,.129);
  }
  function rescueStation(s,z){
    // Recessed retrieval ladder and a ring in a wall cradle.
    for(const t of sides){
      const k=z+t*.34;
      // Return the ladder above deck to provide a handhold at the lip.
      const a=[6.184*s,4.237,k],b=[5.46*s,4.237,k];
      fittings.line(yellow,.074,[6.184*s,3.45,k],a);
      fittings.line(yellow,.074,a,b);
      fittings.line(yellow,.074,b,[5.46*s,3.51,k]);
      fittings.box(iron,5.46*s,3.547,k,.2,.094,.18);
      fittings.box(rubber,5.83*s,4.237,k,.354,.088,.088);
      rod(yellow,.044,[6.184*s,-.26,k],[6.184*s,3.48,k]);
      for(const y of [.34,1.87,3.39]){
        box(iron,5.97*s,y,k,.095,.217,.175);
        box(steel,5.6*s,y,k,1.34,.086,.088);
      }
      box(yellow,6.083*s,3.513,k,.284,.071,.086);
    }
    for(let j=0;j<=11;j++)box(j%4?zinc:yellow,6.189*s,-.158+.31*j,z,.078,.069,.68);
    const center=z+s*1.28;
    box(iron,s*5.69,1.77,center,.11,1.19,1.03);
    for(const t of sides){
      box(steel,s*5.356,1.77,center+t*.36,.84,.092,.102);
      box(steel,s*5.814,1.44,center+t*.231,.268,.073,.083);
      box(steel,s*5.934,1.528,center+t*.231,.059,.211,.083);
    }
    const point=j=>[s*5.841,1.795+.396*Math.cos(j*Math.PI/10),center+.396*Math.sin(j*Math.PI/10)];
    for(let j=0;j<20;j++)rod(j%5===2?ivory:orange,.09,point(j-.055),point(j+1.055));
    box(0x95422b,s*5.986,2.987,center,.046,.434,.855);
    box(ivory,s*6.019,2.987,center,.029,.068,.278);
    box(ivory,s*6.02,2.987,center,.032,.276,.068);
  }
  function gauge(s,z){
    box(iron,s*5.38,1.461,z,.845,2.11,.409);
    box(ivory,s*5.814,1.461,z,.046,2.102,.36);
    for(let j=0;j<=20;j++){
      const major=j%5===0;
      box(major?oxide:iron,s*5.844,.46+.1*j,z+(major?0:.071)*s,.022,major?.062:.033,major?.316:.172);
    }
  }
  for(const s of sides){
    for(const z of [18.5,46.5])rescueStation(s,z);
    for(const z of [3,53])gauge(s,z);
    // The waterline is darker than the dry upper plating.
    for(const [a,b,c,d] of [[-.46,.29,0x243333,0x384b45],[.29,2.52,0x415356,0x28353b]]){
      let lo=.05;
      for(const hi of broken?[5,10,59.95]:[59.95]){
        const l=s>0?lo:hi,r=s>0?hi:lo;
        panel(c,[s*4.951,a,l],[s*4.951,b,l],[s*4.951,b,r],[s*4.951,a,r],d);
        lo=hi;
      }
    }
    box(steel,s*5.93,3.34,30,.14,.18,59.95);
    box(deck,s*5.93,2.64,30,.14,.17,59.95);
    box(iron,s*5.14,.4,30,.4,.17,59.96);
    // Back-to-back channels support the overhang and the service conduit.
    box(iron,s*5.646,2.429,30,.319,.214,59.94);
    box(steel,s*5.646,2.31,30,.398,.047,59.94);
    box(0x887057,s*5.84,2.436,30,.082,.089,59.94);
    for(let i=0;i<9;i++){
      const z=1+i*7;
      fender(s,z,i);
      if(i===8)continue;
      const m=z+3.5;
      // Short chain guards leave the loading points and ladders clear.
      if(i!==2&&i!==6){
        for(const t of sides){
          const k=m+t*2.46;
          fittings.box(iron,s*5.77,3.63,k,.29,.095,.295);
          fittings.box(steel,s*5.77,4.12,k,.093,1.03,.093);
          fittings.box(yellow,s*5.77,4.58,k,.119,.163,.119);
        }
        // Continuous folded strip with alternating wear on the crown.
        // Adjacent links share the cross section instead of two end caps.
        for(const y of [4.14,4.56]){
          const link=(j,u,h)=>[s*5.77+u,y-.29*(1-j*j/9)+h,m+.82*j];
          const profile=[[-.021,0],[0,.026],[.021,0],[0,-.021],[-.021,0]];
          for(let j=-3;j<3;j++)for(let k=0;k<4;k++){
            const a=profile[k],b=profile[k+1];
            const c=y===4.14?(k<2?steel:iron):(k<2?yellow:0xbd822d);
            fittings.panel(c,link(j,...a),link(j+1,...a),link(j+1,...b),link(j,...b),j%2?c:deck);
          }
        }
      }
      // Contact streaks on the fender's leading edge. A broken tide line
      // separates the wet rubber from the chalkier, abraded upper face.
      for(const t of sides){
        const p=(u,h)=>[s*6.402,h,z+t*.29+s*u];
        const level=.72+.18*Math.sin(i*5+t+s);
        fittings.panel(0x232f2c,p(-.109,.25),p(-.109,level),p(.109,level+.056*t),p(.109,.25),0x38433f);
        for(let j=0;j<3;j++){
          const u=.057*(j-1),h=2.25+.19*Math.sin(i+j+s*t);
          fittings.panel(0x30383a,p(u-.009,h-.42),p(u-.018,h+.15),p(u+.025,h+.31),p(u+.005,h),0x474e4d);
        }
      }
      // Scupper outlet below the coping with a weighted flap and rust wash.
      const face=(x,y,d)=>[s*x,y,m+s*d];
      fittings.panel(oxide,face(5.973,2.74,-.095),face(5.973,3.03,-.18),
        face(5.973,3.03,.18),face(5.973,2.74,.065),0x604538);
      fittings.box(iron,s*5.99,3.075,m,.072,.264,.47);
      fittings.box(rubber,s*6.033,3.075,m,.033,.188,.39);
      fittings.box(steel,s*6.077,3.113,m,.039,.158,.366,0,0,s*.32);
      fittings.box(zinc,s*6.057,3.19,m,.066,.054,.461);
      box(i%3===0?deck:0x47565b,s*5.92,2.994,m,.095,.522,5.72);
      box(zinc,s*5.04,1.495,m,.18,2.14,.149);
      for(const t of sides){
        line(steel,.227,[s*5.165,.444,z+3.5+t*2.945],[s*5.165,2.514,m]);
        line(iron,.197,[s*5.235,.464,z+3.5+t*2.945],[s*5.235,2.501,m]);
        const mount=m+t*2.28;
        line(deck,.142,[s*5.01,1.69,mount],[s*5.763,2.351,mount]);
        box(iron,s*5.407,2.406,mount,.96,.236,.163);
        box(zinc,s*5.888,2.427,mount,.049,.165,.084);
        box(steel,s*5.98,3.02,m+t*2.28,.073,.595,.109);
        box(yellow,s*5.985,2.996,m+t*2.621,.055,.375,.242);
        const k=m+t*(2.28+.039*Math.sin(i));
        panel(oxide,[s*5.975,3.23,k+s*.11],[s*5.975,2.73,k+s*.014],
          [s*5.975,2.73,k-s*.011],[s*5.975,3.23,k-s*.04],0x47565b);
      }
    }
    for(const z of [12,40])tower(s,z);
  }
  const model=finish();
  const hardware=fittings.finish().children[0];
  hardware.name='Quay fittings';
  hardware.userData.closeFittings=true;
  // The body gates the entire leaf on impact, even when zoom changes
  // independently toggle the fine equipment underneath it.
  model.children[0].add(hardware);
  return model;
}

// Chapter 14 uses pairs of these piers as sliding gates. Crush the two
// meeting ends on a ferry strike. Keep the pristine pooled buffers intact.
let original;
function crushedLeaf(side){
  const wreck=buildPier(true);
  wreck.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry;
    const {position:p,color:c}=g.attributes;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      if(z>=10)continue;
      const load=z<5?1-.16*z:.04*(10-z);
      const fold=Math.sin(z*2.8+x*.53);
      const buckle=z<5?.28*z-1.17:.046*(10-z);
      p.setXYZ(i,x-side*load*2.55,y+buckle,z+load*1.12);
      const soot=1-load*(.64+.25*fold);
      c.setXYZ(i,c.getX(i)*soot,c.getY(i)*soot,c.getZ(i)*soot);
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
  });
  return wreck;
}

const wrecks=new Map();
export function pier(){
  original??=buildPier();
  const model=original.clone();
  let damage;
  model.userData.animate=(_,actor,f,story)=>{
    const struck=f.failure&&story?.ferry&&story.gates?.some(g=>
      g.open<.2&&g.leaves.includes(actor)&&Math.abs(story.ferry.pos.z-g.p.z)<=30);
    const side=struck?Math.sign(actor.hdg):0;
    if(side===(damage?.side??0))return;
    model.userData.pose=side;
    if(damage)model.remove(damage.mesh);
    for(const mesh of model.children)mesh.visible=!side;
    damage=null;
    if(side){
      if(!wrecks.has(side))wrecks.set(side,crushedLeaf(side));
      damage={side,mesh:wrecks.get(side).clone()};
      model.add(damage.mesh);
    }
  };
  return model;
}
