import {yard,ivory,navy,blue,glass,steel,orange,rubber,deck,red,sides,ball} from './harbor-kit.js';
import {BufferGeometry} from './three.module.js';

function buildFerry(){
  const shell=yard('Passenger ferry'),close=yard('Boarding and rescue gear');
  const {box,rod,post,loft,finish,part,line,number,panel}=shell;
  const alloy=0xb7c7ca, teak=0xae774b, seam=0x364853;
  // Continuous pipe runs with shared corner stanchions. Paths use half beam.
  function rail(s,y,path,h=1.04){
    for(let i=1;i<path.length;i++){
      const [x,z]=path[i-1],[u,t]=path[i];
      const at=(f,v)=>[s*(x+(u-x)*f),y+h*v,z+(t-z)*f];
      const n=Math.ceil(Math.hypot(x-u,z-t)/1.52);
      for(const v of [.32,.65,1])line(v===1?ivory:alloy,v===1?.083:.049,at(0,v),at(1,v));
      line(steel,.1,at(0,.035),at(1,.035));
      for(let j=i===1?0:1;j<=n;j++){
        if(j===n&&u===0&&s<0)continue;
        line(ivory,.068,at(j/n,0),at(j/n,1.02));
        box(deck,...at(j/n,.07),.12,.14,.12);
      }
    }
  }
  function lifering(s,x,y,z){
    box(ivory,x*s,y,z,.12,.84,.82);
    for(let k=0;k<16;k++){
      const p=i=>[s*(x+.13),y+.32*Math.sin(i*Math.PI/8),z+.32*Math.cos(i*Math.PI/8)];
      line(k%4?orange:alloy,.154,p(k-.08),p(k+1.08));
    }
  }
  // Deck passengers are grouped around the rails and the after seating.
  function passenger(x,y,z,a,i,seated=false){
    const coat=[0x355a72,0xbd6d37,0x8a3643,0x466962,0xd5c6a6,0x35384a][i%6];
    const skin=[0xd99f76,0x865838,0xb67b55,0xe3b591][i%4];
    const hair=[0x40332b,0x241f20,0xa18d68,0x5c4333,0x918b82][i%5];
    const pants=i%3?0x293745:0x786d59;
    const h=[.98,.93,1,.89,1.04][i%5],lift=seated?.54-.84*h:0;
    const p=(u,v,w)=>[x+h*(u*Math.cos(a)+w*Math.sin(a)),y+h*v+lift,z+h*(w*Math.cos(a)-u*Math.sin(a))];
    const limb=(c,r,b,d)=>line(c,r*h,p(...b),p(...d));
    for(const k of sides){
      const foot=seated?-.45:k*.088;
      const knee=[k*.099,.51,foot];
      limb(pants,.157,[k*.09,.92,0],knee);
      const boot=p(k*.12,.068,foot-.047);
      boot[1]=y+.068;
      if(seated)line(pants,.131,p(...knee),boot);
      else limb(pants,.135,knee,[k*.12,.1,foot]);
      box(rubber,...boot,.151,.132,.246,0,a);
      const waving=!seated&&k===1&&i%3===0;
      const elbow=[k*(waving?.38:.253),waving?1.53:1.105,-.096];
      const hand=[k*(waving?.42:.21),waving?1.79:seated?.73:.94,seated?-.36:-.21];
      limb(coat,.135,[k*.158,1.337,0],elbow);
      limb(coat,.117,elbow,hand);
      box(skin,...p(...hand),.104,.138,.106,0,a);
    }
    box(coat,...p(0,1.13,0),.374*h,.54*h,.261*h,0,a);
    box(coat,...p(0,1.33,0),.436*h,.151*h,.233*h,0,a);
    box(skin,...p(0,1.444,0),.144,.21,.14,0,a);
    part(ball,skin,...p(0,1.606,-.03),.123*h,.154*h,.126*h);
    part(ball,hair,...p(0,1.682,.001),.131*h,.104*h,.135*h);
    if(i%2)box(hair,...p(0,1.55,.063),.224,.25,.11,0,a);
    // Clip the two lobes of a flotation vest together over each coat.
    // Work in the passenger's own pose so seated and waving groups match.
    const vest=i%3?0xf67924:0xeeb935;
    const pad=(c,x,v,z,w,t,d)=>close.box(c,...p(x,v,z),w*h,t*h,d*h,0,a);
    pad(vest,0,1.206,.145,.376,.417,.063);
    pad(vest,0,1.417,.11,.348,.094,.124);
    for(const k of sides){
      pad(vest,k*.105,1.213,-.147,.165,.434,.084);
      pad(vest,k*.147,1.408,-.026,.105,.076,.28);
      // Sewn reflective patches have only one visible face.
      const u=k*.147,v=k*.107;
      close.panel(ivory,p(u-.044,1.455,-.102),p(u-.044,1.455,-.026),
        p(u+.044,1.455,-.026),p(u+.044,1.455,-.102));
      close.panel(alloy,p(v-.039,1.31,-.2),p(v-.039,1.395,-.2),
        p(v+.039,1.395,-.2),p(v+.039,1.31,-.2),ivory);
    }
    pad(rubber,0,1.094,0,.394,.043,.39);
    pad(alloy,0,1.094,-.198,.072,.062,.023);
    if(i%4===1){
      pad(navy,0,1.703,-.012,.239,.119,.226);
      pad(steel,0,1.665,-.15,.219,.028,.115);
    }
  }
  const hull=[[.12,-30],[2.8,-27],[5.2,-23],[6.5,-18],[7,-11],[7,23],[6.4,28],[5,30]];
  loft(hull,[[-2.5,.73,.88,1,red],[-.14,.95,.95,1,red],[.48,.97,.96,.9,rubber],
    [.7,.974,.965,.82,0x344951],[2.58,.994,.989,.24,navy],[2.7,.995,.99,.22,ivory],[3.1,1,.994,.15,blue],[3.8,1,1,0,ivory]],deck);
  // Saloon, promenade and upper lounge with chamfered forward corners.
  for(const [y,w,d,z] of [[3.8,11.8,41,2],[7,10,29,-1]]){
    const plan=[[w/2-1.6,-d/2],[w/2,-d/2+1.6],[w/2,d/2-1],[w/2-1,d/2]];
    loft(plan,[[y,1,1,z,ivory],[y+.84,1,1,z,ivory],[y+1,1,1,z,navy],[y+2.32,1,1,z,glass],
      [y+2.48,1,1,z,navy],[y+2.86,1,1,z,ivory],[y+2.9,1.14,1.07,z,steel],[y+3.2,1.14,1.07,z,ivory]],deck);
    for(const s of sides){
      const x=w/2, mid=z+.3;
      box(steel,s*(x+.047),y+.95,mid,.12,.083,d-2.6);
      box(blue,s*(x+.024),y+.35,mid,.076,.3,d-2.6);
      box(alloy,s*(x+.086),y+2.48,mid,.195,.115,d-2.6);
      const bays=Math.round((d-5.3)/1.95),pitch=(d-5.3)/bays;
      for(let i=0;i<bays;i++){
        const a=-d/2+2+i*pitch;
        const t=z+a;
        box(seam,s*(x+.015),y+1.66,t,.077,1.42,.256);
        box(ivory,s*(x+.071),y+1.66,t,.08,1.47,.143);
        box(steel,s*(x+.034),y+2.06,t+pitch/2,.074,.049,pitch-.15);
        // Sun blinds at different heights behind clerestory lights.
        const drop=[.08,.19,.3,.1,.11,.27,.31][i%7];
        box(i%4?0x607984:0x977e63,s*(x+.012),y+2.31-drop/2,t+pitch/2,.032,drop,pitch-.24);
        if(i%3===0){
          box(deck,s*(x+.2),y+2.77,t,.35,.21,.5);
          box(0xffe3ad,s*(x+.24),y+2.72,t,.32,.12,.38);
        }
      }
      for(let a=-w/2+2;a<=w/2-2;a+=2)
        box(ivory,a,y+1.66,z+s*d/2,.15,1.34,.08);
      const door=z+d/2-2.4;
      box(seam,s*x,y+1.24,door,.145,2.48,1.64);
      box(alloy,s*(x+.03),y+1.2,door,.15,2.4,1.4);
      for(const k of sides)box(ivory,s*(x+.13),y+1.24,door+k*.71,.13,2.48,.09);
      box(steel,s*(x+.16),y+.22,door,.12,.39,1.29);
      box(rubber,s*(x+.16),y+1.06,door+.41,.12,.075,.31);
      box(glass,s*(w/2+.12),y+1.65,z+d/2-2.4,.05,.88,.88);
    }
  }
  box(deck,0,6.85,24.6,12,.3,5.5);
  for(const s of sides){
    // Bow fairlead, anchor and draft scale.
    rod(steel,.67,[s*5.15,1.88,-21.6],[s*5.62,1.88,-21.8]);
    rod(rubber,.49,[s*5.62,1.88,-21.8],[s*5.68,1.88,-21.83]);
    line(steel,.2,[s*5.68,1.87,-21.83],[s*5.85,.99,-21.6]);
    line(steel,.21,[s*5.48,1.16,-22.35],[s*6.02,1.16,-20.92]);
    for(let j=0;j<6;j++)box(ivory,s*(6.86+j*.02),.83+j*.26,-10,.055,.07,j%2?.28:.54);
    number(s,6.99,1.89,-7.43,.96);
    for(const z of [-15,-9,-3,3,9,15,21]){
      box(ivory,s*6.55,5.24,z,.14,2.92,.18);
      line(steel,.105,[s*6.55,5.88,z],[s*6.55,6.59,z+.72]);
    }
    for(const z of [4,11,18]){
      box(rubber,s*7.035,2.15,z,.26,2.45,.46);

    }
    box(ivory,s*5.6,6.83,24.7,.86,.34,5.5);
    for(const z of [24,26.81])box(ivory,s*5.6,5.25,z,.35,3,.35);
    for(const z of [-5,0,6,13,20]){
      box(steel,s*7,2,z,.08,.62,1.22);
      box(glass,s*7.045,2,z,.04,.49,1.09);
    }
    box(rubber,s*7,1,6,.22,.3,33);
    box(steel,s*7.067,1.145,6,.094,.063,33);
    for(let j=0;j<12;j++){
      const z=-10+j*2.87;
      box(seam,s*7,3.48,z,.069,.21,1.31);
      box(rubber,s*7.046,3.48,z,.051,.132,1.16);
      box(alloy,s*7.06,3.62,z,.08,.063,1.45);
    }
    for(const z of [-5,0,6,13,20]){
      box(0x517483,s*7.071,2.14,z,.025,.16,1.055);
      box(alloy,s*7.089,2,z,.044,.517,.07);
      box(steel,s*7.07,2.34,z,.13,.076,1.33);
    }
    for(const z of [4,11,18]){
      for(const h of [1.49,2.89]){
        box(alloy,s*7.17,h,z,.075,.19,.5);
        for(const k of sides)rod(seam,.05,[s*7.18,h,z+.15*k],[s*7.24,h,z+.15*k]);
      }
      for(const k of sides)box(seam,s*7.165,2.2,z+.151*k,.065,1.05,.053);
    }
    // Stern loading doors, rams and transom fairleads.
    box(seam,s*1.71,2.23,29.79,3.37,2.93,.562);
    box(steel,s*1.71,2.24,30.083,3.24,2.78,.07);
    for(let j=0;j<6;j++)box(deck,s*(.36+j*.53),2.23,30.134,.12,2.71,.11);
    for(const h of [1.02,2.4,3.34])box(alloy,s*1.71,h,30.16,3.27,.1,.114);
    rod(deck,.13,[s*.14,.94,30.24],[s*3.28,.94,30.24]);
    for(const x of [.45,1.67,2.97])rod(alloy,.188,[s*x-.17,.94,30.24],[s*x+.17,.94,30.24]);
    box(deck,s*4.17,3.97,28.05,.87,.34,1.42);
    for(const k of sides){
      post(rubber,s*4.17,4.39,28.05+.38*k,.179,.53);
      post(steel,s*4.17,4.67,28.05+.38*k,.24,.08);
    }
    rail(s,3.8,[...hull.slice(0,4),[6.88,-11],[6.88,23],[6.28,28],[4.91,29.85],[0,29.85]]);
    rail(s,7,[[0,-19.8],[4.8,-19.8],[6.62,-18],[6.62,-8],[5.66,-7.58]]);
    rail(s,7,[[5.66,8.58],[6.62,9],[6.62,21.9],[5.86,23.42],[5.86,27.22],[0,27.22]]);
    rail(s,10.2,[[0,-16.35],[3.74,-16.35],[5.55,-14.65],[5.55,-12.7]],.91);
    rail(s,10.2,[[5.55,-7.7],[5.55,13.28],[4.4,14.36],[0,14.36]],.91);
    for(const z of [-12,0,12,24])lifering(s,6.91,4.55,z);
    for(const z of [-10,16])lifering(s,6.65,7.73,z);
    for(const z of [24,26.81]){
      box(deck,s*5.59,4,z,.55,.4,.55);
      for(const k of sides)line(alloy,.14,[s*5.6,5.81,z],[s*(5.6+k*.38),6.71,z]);
    }
    // Teak passenger benches on the afterdeck, with a central aisle.
    for(const z of [16,18.58,21.16,23.74,26.32]){
      for(let k=-2;k<=2;k++){
        box(k%2?teak:0xbe8a5e,s*3,7.49,z+k*.125,3.42,.081,.104);
        box(k%2?teak:0xbe8a5e,s*3,7.84+k*.116,z+.28+k*.022,3.42,.093,.083,.19);
      }
      for(const x of [1.55,3,4.45]){
        box(deck,s*x,7.04,z,.25,.08,.62);
        box(alloy,s*x,7.25,z,.119,.43,.51);
        box(steel,s*x,7.72,z+.34,.084,.83,.081,.19);
        box(alloy,s*x,7.71,z,.088,.07,.66);
        box(steel,s*x,7.58,z-.23,.088,.27,.072);
      }
    }
    const offset=s>0?1:0;
    for(const [i,x,z] of [[0,5.34,16],[1,5.35,16.85],[2,4.72,17.52],[3,2.4,25.53],
        [4,.52,24],[5,.7,22.4],[6,4.26,25.49],[7,4.81,19.88]]){
      passenger(s*x,7,z+.09*offset,-s*(1.29+.46*(i%3)),i+offset*3);
    }
    for(const [i,x,z] of [[0,2.32,18.58],[1,3.62,21.16],[2,2.07,23.74],[3,3.76,16]])
      passenger(s*x,7,z-.1,0,i+offset*5,true);
    passenger(s*5.63,7,-15,-s*.72,2+offset);
    passenger(s*3.25,3.8,28.87,-s*2.7,3+offset);
    // The rubber collar is the widest section of each launch.
    for(const z of [-4,5]){
      const x=6.26*s;
      const half=[[.08,-3.26],[.57,-2.85],[.9,-2.19],[1,-1.48],[1,1.84],[.86,2.78],[.58,3.1]];
      const outline=half.concat(half.slice().reverse().map(([u,t])=>[-u,t]));
      let prev;
      for(const [y,w,d,c] of [[7.4,.38,.73,red],[7.64,.79,.89,0x9f361b],[8.01,.97,.98,orange],
          [8.06,1.04,1,rubber],[8.19,1.04,1,rubber],[8.26,.96,.97,ivory],
          [8.54,.84,.84,orange],[8.62,.8,.75,0xff8a32],[8.94,.69,.64,glass],
          [9.04,.66,.61,orange],[9.14,.48,.47,0xff923e]]){
        const ring=outline.map(([u,t])=>[x+u*w,y,z+t*d]);
        if(prev)ring.forEach((p,i)=>{
          const j=(i+1)%ring.length;
          panel(c,prev[i],p,ring[j],prev[j],c===glass?0x456579:c===orange?0xff7c20:c);
        });
        prev=ring;
      }
      for(let i=1;i<half.length;i++)
        panel(0xff923e,prev[i-1],prev[prev.length-i],prev[prev.length-i-1],prev[i]);
      box(0x963d1c,x,7.41,z,.61,.091,3.98);
      box(red,x,9.17,z+.48,.85,.084,1.15);
      box(orange,x,9.22,z+.48,.72,.072,.98);
      post(alloy,x,9.22,z-.85,.29,.18);
      post(orange,x,9.34,z-.85,.32,.08);
      for(const k of sides){
        for(const t of [-1.21,-.46,.29,1.04])
          line(orange,.108,[x+k*.81,8.58,z+t],[x+k*.69,8.98,z+t*.88]);
        for(const t of [-2,-1,0,1]){
          line(alloy,.043,[x+k*1.017,8.21,z+t],[x+k*.971,7.94,z+t+.51]);
          line(alloy,.043,[x+k*.971,7.94,z+t+.51],[x+k*1.017,8.21,z+t+1]);
        }
        line(ivory,.054,[x+k*.53,9.22,z-1.22],[x+k*.53,9.22,z+1.22]);
        for(const t of [-1,0,1])box(steel,x+k*.53,9.12,z+t,.052,.22,.057);
        for(const t of [-1.6,1.6]){
          box(ivory,x+k*.99,8.12,z+t,.12,.16,.26);
          line(ivory,.12,[x+k*.952,8.26,z+t],[x+k*.809,8.62,z+t*.83]);
        }
      }
      for(const t of [-2.51,2.51]){
        const p=z+t;
        box(seam,s*5.32,7.13,p,.66,.26,.76);
        line(steel,.24,[s*5.32,7.23,p],[s*5.32,9.83,p]);
        line(ivory,.195,[s*5.32,9.37,p],[s*6.13,10.05,p]);
        box(ivory,s*5.92,10.05,p,1.48,.2,.25);
        rod(deck,.235,[x,9.98,p-.17],[x,9.98,p+.17]);
        rod(alloy,.114,[x,9.98,p-.2],[x,9.98,p+.2]);
        for(const k of sides)line(seam,.044,[x+.18*k,9.97,p],[x+.065*k,8.64,z+t*.86]);
        box(steel,x,8.62,z+t*.86,.17,.28,.18);
        box(steel,x,7.22,z+t*.77,1.16,.44,.22);
      }
    }
    // Inflatable rafts strapped into cradles on the boat deck.
    for(const z of [-5.17,-3.19,-1.21,.77,2.75,4.73,6.71]){
      const x=s*4.76;
      box(deck,x,10.31,z,1.1,.22,1.72);
      rod(ivory,.475,[x,10.91,z-.81],[x,10.91,z+.81]);
      for(const k of sides){
        const t=z+k*.52;
        rod(steel,.5,[x,10.91,t-.058],[x,10.91,t+.058]);
        rod(alloy,.37,[x,10.91,z+k*.8],[x,10.91,z+k*.85]);
        box(alloy,x+k*.46,10.57,z,.11,.31,1.65);
      }
      box(orange,x,11.378,z,.34,.052,.56);
      box(ivory,x,11.41,z,.19,.021,.44);
    }
    box(steel,s*2,4.18,-23,1.3,.76,2);
    post(rubber,s*2,4.76,-23,.52,.5);
    post(steel,s*2,5.03,-23,.62,.12);
    line(rubber,.21,[s*2,4.52,-23],[s*.94,3.98,-27]);
    for(const z of [-26,-20]){
      const x=z===-26?2:4.8;
      box(steel,s*x,3.91,z,.78,.22,1.52);
      for(const k of [-.43,.43]){
        post(rubber,s*x,4.33,z+k,.22,.7);
        post(steel,s*x,4.66,z+k,.29,.1);
      }
    }
    // Anchor windlasses, grooved rope drums and chain stoppers.
    post(deck,s*2,5.13,-23,.41,.118);
    post(alloy,s*2,5.24,-23,.184,.14);
    for(let j=0;j<5;j++)post(j%2?0x896f54:0xb69e7d,s*2,4.58+j*.079,-23,.565,.067);
    for(const k of sides){
      rod(steel,.49,[s*2.88,4.51,-22.89+k*.32],[s*2.88,4.51,-22.89+k*.41]);
      box(deck,s*2.88,4.15,-22.89+k*.42,.55,.69,.12);
    }
    rod(seam,.37,[s*2.88,4.51,-23.24],[s*2.88,4.51,-22.54]);
    rod(alloy,.16,[s*2.88,4.51,-23.41],[s*2.88,4.51,-22.37]);
    for(let i=0;i<15;i++){
      const f=i/15;
      box(i%2?deck:steel,s*(2-1.06*f),4.521-.54*f,-23-4*f,.29,.21,.14,0,s*.259);
    }
    box(deck,s*.96,3.968,-26.87,.66,.336,.79);
    post(steel,s*.96,4.17,-26.87,.31,.085);
    post(rubber,s*.96,4.215,-26.87,.218,.043);
    // Raked funnels with rolled coamings and twin silenced exhausts.
    const fx=s*2.65;
    const contour=[[.82,-1.93],[1.13,-1.57],[1.13,1.57],[.82,1.93],[-.82,1.93],[-1.13,1.57],[-1.13,-1.57],[-.82,-1.93]];
    let lower;
    for(const [y,r,c] of [[10.19,1.12,deck],[10.52,1.12,steel],[10.61,1,ivory],
        [12.87,1,navy],[13,1,ivory],[13.56,1,blue],[13.7,1,ivory],[14.34,1,rubber],
        [14.42,1.04,steel],[14.55,1.04,rubber],[14.55,.92,seam],[14.32,.92,rubber]]){
      const ring=contour.map(([x,z])=>[fx+x*r,y,z*r+9+(y-11.65)*.24]);
      if(lower)ring.forEach((p,i)=>{
        const j=(i+1)%ring.length;
        panel(c,lower[i],p,ring[j],lower[j],c===navy?0x294d69:c);
      });
      lower=ring;
    }
    box(rubber,fx,14.29,9.64,1.95,.12,3.42);
    for(const t of [-.84,.84]){
      post(seam,fx,14.57,9.64+t,.71,.51);
      post(steel,fx,14.84,9.64+t,.76,.1);
      post(0x0a1015,fx,14.88,9.64+t,.63,.09);
    }
    for(const k of sides){
      const x=fx+k*1.14;
      box(rubber,x,11.66,9,.064,1.41,2.77,.235);
      for(let j=0;j<8;j++)box(steel,x+k*.07,11.08+j*.17,8.86+j*.041,.17,.064,2.69,.235,0,k*.39);
    }
    for(const z of [-3,1]){
      const x=s*2.8;
      box(seam,x,10.38,z,2.45,.36,3);
      box(steel,x,10.77,z,2.23,.62,2.78);
      for(const k of sides)for(let i=-3;i<=3;i++)
        box(deck,x+k*1.117,10.8,z+i*.35,.067,.43,.21);
      post(rubber,x,11.08,z,.998,.1);
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        box(steel,x+.52*Math.sin(a),11.15,z+.52*Math.cos(a),.19,.063,.8,.05,a+.14);
      }
      post(alloy,x,11.2,z,.23,.19);
      for(let i=-5;i<=5;i++)box(alloy,x,11.32,z+i*.17,2*Math.sqrt(1-(i*.17)**2),.038,.04);
      for(const k of sides)box(alloy,x+k*.4,11.36,z,.04,.052,1.82);
    }
  }
  const bridge=[[4.3,-3.8],[6.15,-2.3],[6.15,2],[4,3.6]];
  loft(bridge,[[10.2,.87,.9,-10,ivory],[11.35,.92,.94,-10,ivory],
    [12.85,1,1,-10,glass],[13.18,1.06,1.08,-10,ivory]],ivory);
  for(let x=-4;x<=4;x+=1.6)box(ivory,x,12.1,-13.69,.13,1.54,.14,-.15);
  for(let x=-3.2;x<4;x+=1.6)
    line(rubber,.062,[x,11.36,-13.64],[x+.52,12.47,-13.82]);
  box(navy,0,11.06,-13.59,7.9,.25,.1);
  // Bridge visor, inclined corner posts, and roof-mounted electronics.
  loft(bridge,[[13.161,1.064,1.083,-10,navy],[13.255,1.064,1.083,-10,blue],
    [13.31,1.012,1.022,-10,ivory]],alloy);
  for(const s of sides){
    for(const [x,z] of bridge)line(ivory,.153,[s*x*.92,11.34,-10+z*.94],[s*x,12.87,-10+z]);
    for(const t of [-1,0,1]){
      line(ivory,.117,[s*(4.812+t*.43),11.34,-12.86+t*.33],[s*(5.23+t*.46),12.87,-13.05+t*.37]);
      line(ivory,.108,[s*(4.67+t*.49),11.34,-7.368-t*.38],[s*(5.075+t*.54),12.87,-7.2-t*.4]);
    }
    for(let j=0;j<3;j++)
      line(ivory,.12,[s*(.59+j*1.29),11.33,-6.58],[s*(.59+j*1.29),12.88,-6.36]);
    box(navy,s*5.63,11.12,-10.1,.155,.26,4.02);
    box(steel,s*4.77,13.43,-10,.74,.25,2.68);
    for(const t of [-10.74,-9.26]){
      post(seam,s*4.77,13.62,t,.27,.18);
      post(alloy,s*4.77,13.87,t,.095,.4);
      post(ivory,s*4.77,14.67,t,.04,1.32);
    }
    post(deck,s*3,13.52,-9.6,.75,.46);
    post(alloy,s*3,13.76,-9.6,.734,.073);
    post(steel,s*2.5,13.48,-12.19,.36,.34);
    rod(ivory,.268,[s*2.5,13.85,-11.86],[s*2.5,13.85,-12.46]);
    rod(rubber,.297,[s*2.5,13.85,-12.46],[s*2.5,13.85,-12.56]);
    rod(0xffe4b6,.239,[s*2.5,13.85,-12.56],[s*2.5,13.85,-12.589]);
    box(deck,s*5.8,13.5979,-10,.63,.19,.78);
    line(steel,.049,[s*3.84,13.36,-11.67],[s*2.83,16.22,-8]);
    line(seam,.042,[s*2.83,16.22,-8],[s*1.36,10.22,4.67]);
    post(navy,s*2.83,16.35,-8,.136,.32);
    post(ivory,s*2.83,17.95,-8,.112,.24);
    line(alloy,.081,[0,14.78,-8],[s*2.15,16.15,-8]);
    post(alloy,s*1.28,16.52,-8,.079,.76);
    part(ball,ivory,s*1.28,16.98,-8,.256,.29,.256);
  }
  for(let j=0;j<11;j++)box(steel,0,13.61+j*.328,-7.64,.83,.058,.096);
  for(const k of sides)box(alloy,k*.394,15.23,-7.64,.071,3.86,.087);
  post(deck,0,13.6,-8,.635,.63);
  post(ivory,0,17.53,-8,.5,.44);
  post(blue,0,17.76,-8,.46,.103);
  box(steel,0,17.92,-8.27,4.16,.083,.044);
  for(const k of sides)box(navy,k*2.15,17.91,-8,.13,.33,.55);
  post(rubber,0,19.33,-8,.129,.16);
  post(red,0,19.51,-8,.102,.21);
  post(steel,0,15.5,-8,.24,4.8);
  box(ivory,0,17.9,-8,4.4,.3,.52);
  post(steel,0,18.7,-8,.065,1.5);
  for(const s of sides){
    line(steel,.06,[s*4.4,13.19,-10],[0,17.45,-8]);
    box(steel,s*1.44,16.16,-8,2.92,.13,.24);
    post(steel,s*2.83,17.12,-8,.045,1.91);
    for(const z of [-11,-9])line(ivory,.13,[s*5.65,11.35,z],[s*6.16,12.86,z]);
    rod(steel,.12,[s*1.9,13.2,-8],[0,16.7,-8]);
    part(ball,ivory,s*3,13.99,-9.6,.68,.72,.68);
    post(s<0?red:0x209f65,s*5.8,13.597,-10,.17,.28);
  }
  const equipment=fittings(shell,close);
  const model=finish();
  model.add(equipment,breaches());
  return model;
}

// Keep large shapes and painted identification in the hull batch. Small
// fittings across all decks drop out together as the camera pulls away.
function fittings(shell,{box,line,post,rod,panel,finish}){
  const yellow=0xf9b637,alloy=0xb7c7ca,seam=0x364853;
  // Weathered boarding lanes. Stagger the butt joints on successive
  // strips and let the steel deck show through the narrow caulking gaps.
  const plank=[0x99816c,0xa38c72,0x947965,0x99806c,0xaa9277];
  for(const s of sides){
    for(let j=0;j<16;j++){
      const w=.245,x=s*(1.183+j*.261)-(s<0?w:0);
      let z=13.85;
      for(let i=0;z<27.1;i++){
        const end=Math.min(27.1,z+(i?3.35:.7+.83*(j%4)));
        const color=plank[(i*3+j*7+s+1)%plank.length];
        panel(color,[x,7.015,z],[x,7.015,end],[x+w,7.015,end],[x+w,7.015,z],0x806c5b);
        z=end+.018;
      }
    }
    for(const z of [16,18.58,21.16,23.74,26.32]){
      const a=s*3-1.71,b=s*3+1.71;
      // Soft contact shade between the seat supports.
      for(const k of sides){
        const x=k>0?a:b,u=k>0?b:a;
        panel(0x594c41,[x,7.024,z],[x,7.024,z+k*.31],[u,7.024,z+k*.31],[u,7.024,z],0x85705e);
      }
    }
    // Match the flare of the straight midship plating. Iron oxide washes
    // out below the drain slots and each fender leaves a different scuff.
    const skin=(y,z)=>[s*(7*(1+(y-3.8)*.005/.7)+.013),y,z];
    for(let j=0;j<12;j++){
      const z=-10+j*2.87,r=(j*5+7+s)%9;
      for(const k of sides){
        const t=z+k*.505,h=3.13+.026*((r+3*k+9)%8);
        panel(0xc8beb0,skin(h,t-.014*s),skin(3.375,t-.064*s),skin(3.375,t+.064*s),
          skin(h,t+.014*s),r%3?0x946644:0x735846);
      }
    }
    for(const z of [4,11,18]){
      for(let j=0;j<5;j++){
        const h=1.74+j*.19,offset=.019*((z+j*3)%9-4),x=s*7.176;
        panel(0x313c41,[x,h,z+offset-.11*s],[x,h+.035,z+offset-.1*s],
          [x,h+.078,z+offset+.124*s],[x,h+.049,z+offset+.128*s],j===2?0x968675:0x566064);
      }
    }
    // Painted load line and graduated freeboard marks beside the rub rail.
    const load=(y,z)=>[s*(7*(.974+.02*(y-.7)/1.88)+.014),y,z];
    const mark=(j,r)=>load(1.79+r*Math.cos(j*Math.PI/10),2+s*r*Math.sin(j*Math.PI/10));
    for(let j=0;j<20;j++)panel(ivory,mark(j,.233),mark(j,.287),mark(j+1,.287),mark(j+1,.233));
    const dash=(y,z,h,w)=>panel(ivory,load(y-h,z-w*s),load(y+h,z-w*s),load(y+h,z+w*s),load(y-h,z+w*s));
    dash(1.79,2,.027,.448);
    dash(1.823,1.376,.37,.025);
    for(let j=0;j<5;j++)dash(1.51+j*.154,1.22,.021,.167);
  }
  // A folded swallowtail pennant on the starboard spreader. The two
  // skins share the crease so either side reads on a banking pass.
  line(alloy,.037,[2.61,16.23,-8],[2.61,17.7,-8]);
  const folds=[[0,0,0],[.41,.12,.036],[.86,-.11,-.08],[1.28,.19,-.125],[1.92,.08,-.21]];
  const flag=(i,f)=>{
    const [z,x,y]=folds[i];
    return [2.61+x,17.31+y+f*(.415-.024*i),-8+z-(i===4&&!f?.49:0)];
  };
  for(let i=0;i<4;i++)for(const k of sides){
    const c=!i?ivory:k>0?blue:red;
    const a=flag(i,0),b=flag(i,k),d=flag(i+1,k),e=flag(i+1,0);
    panel(c,a,b,d,e);
    panel(c,e,d,b,a);
  }
  // Aft saloon exits face the boarding ramp and the upper bench aisle.
  for(const [y,z] of [[3.8,22.5],[7,13.5]]){
    shell.box(navy,0,y+1.3,z+.06,2.35,2.6,.1);
    shell.box(steel,0,y+2.64,z+.14,2.54,.16,.31);
    box(0x277557,0,y+2.76,z+.08,.86,.22,.13);
    for(const s of sides){
      const x=s*.53;
      shell.box(ivory,x,y+1.22,z+.13,1.02,2.44,.09);
      shell.box(rubber,x,y+1.72,z+.18,.81,.98,.04);
      shell.box(glass,x,y+1.72,z+.21,.74,.91,.033);
      box(0xb7c7ca,x,y+.24,z+.18,.96,.43,.05);
      box(deck,x,y+1.03,z+.23,.86,.086,.12);
      for(const h of [.52,1.98])box(steel,s*1.05,y+h,z+.19,.093,.25,.091);
      box(yellow,s*1.06,y+.017,(z+(y===7?27:29.6))/2,.086,.034,(y===7?27:29.6)-z);
    }
    for(let i=-3;i<=3;i++)box(steel,i*.27,y+.022,z+.51,.19,.044,.64);
  }
  // Match the hull number on a dark recognition panel atop the bridge.
  // Keep the painted strokes flat even where they run diagonally.
  function paint(draw,c,y,x,z,u,t,w){
    const a=Math.atan2(u-x,t-z);
    draw(c,(x+u)*.5,y,(z+t)*.5,w,.022,Math.hypot(u-x,t-z),0,a);
  }
  shell.box(ivory,0,13.321,-11.688,4.04,.026,2.914);
  shell.box(navy,0,13.346,-11.688,3.906,.03,2.788);
  for(const [x,z,u,t] of [[-1.602,-11.24,-.899,-12.771],[-1.741,-11.24,-.196,-11.24],
    [-.55,-12.744,-.55,-10.642],[.134,-12.586,1.645,-12.586],[1.488,-12.586,.552,-10.702]])
    paint(shell.box,ivory,13.37,x,z,u,t,.289);
  // Raised access trunk between the fans, with hinged deck plates and
  // a pair of cable runs feeding the wheelhouse from the engine room.
  shell.box(seam,0,10.257,2.202,1.768,.114,15.09);
  for(let j=0;j<10;j++){
    const z=-4.574+1.505*j;
    shell.box(j%2?steel:0x78878c,0,10.335,z,1.701,.064,1.444);
    for(const s of sides){
      box(seam,.478*s,10.371,z-.521,.312,.026,.135);
      box(alloy,.478*s,10.385,z-.512,.212,.028,.044);
    }
  }
  for(const s of sides){
    line(alloy,.124,[s*1.121,10.299,-6.56],[s*1.121,10.299,10.37]);
    line(seam,.093,[s*1.284,10.277,-6.56],[s*1.284,10.277,10.37]);
    for(let j=0;j<8;j++)box(steel,s*1.17,10.374,-5.578+j*2.184,.488,.075,.145);
  }
  // Painted arrows lead back along the unobstructed central aisle.
  for(const [y,z] of [[3.8,24.43],[3.8,27.29],[7,15.75],[7,19.24],[7,22.73],[7,26.14]]){
    paint(box,yellow,y+.018,0,z-.65,0,z+.36,.17);
    for(const s of sides)paint(box,yellow,y+.018,.439*s,z-.055,0,z+.457,.189);
  }
  for(const s of sides){
    // Boarding ramp hinges, hydraulic lifting eyes and striped sill.
    const x=3.58*s;
    box(deck,x,2.07,29.98,.38,2.48,.26);
    for(const h of [1.21,3.22]){
      box(steel,x,h,30.15,.37,.36,.38);
      rod(rubber,.117,[x-.26,h,30.23],[x+.26,h,30.23]);
    }
    rod(steel,.125,[x,1.21,30.23],[x,2.61,30.23]);
    rod(ivory,.081,[x,2.61,30.23],[x,3.22,30.23]);
    box(yellow,1.69*s,3.68,30.09,3.36,.2,.13);
    for(let i=0;i<8;i++)box(rubber,s*(.23+i*.41),3.68,30.16,.195,.217,.025,0,0,s*.45);
    // Fire stations with hose reels, nozzle, and supply pipe.
    for(const z of [-18.5,22.5]){
      const k=Math.sign(z),x=2.8*s;
      shell.box(red,x,5.06,z+k*.12,1.21,1.72,.27);
      box(0x692520,x,5.06,z+k*.27,1.07,1.55,.055);
      rod(ivory,.44,[x,5.23,z+k*.28],[x,5.23,z+k*.49]);
      rod(red,.39,[x,5.23,z+k*.48],[x,5.23,z+k*.53]);
      rod(steel,.086,[x,5.23,z+k*.53],[x,5.23,z+k*.59]);
      line(orange,.083,[x,3.8,z+k*.15],[x,4.41,z+k*.15]);
      line(0xb7c7ca,.076,[x-.34,4.5,z+k*.35],[x+.37,4.67,z+k*.35]);
    }
    // The bridge roof carries two opposed rescue loudhailers on yokes.
    const cx=s*4.65;
    post(steel,cx,13.56,-11.86,.091,.52);
    rod(deck,.136,[cx,13.83,-11.64],[cx,13.83,-11.99]);
    const rim=(i,r,z)=>[cx+r*Math.cos(i*Math.PI/6),13.83+r*Math.sin(i*Math.PI/6),z];
    for(let i=0;i<12;i++){
      const a=rim(i,.29,-12.39),b=rim(i+1,.29,-12.39);
      panel(ivory,rim(i+1,.12,-11.93),rim(i,.12,-11.93),a,b);
      panel(rubber,rim(i,.079,-11.98),rim(i+1,.079,-11.98),b,a,steel);
    }

    // Split the side panes of the bridge with angled gaskets. A narrow
    // band of reflected sky sits directly below the roof overhang.
    const pane=(h,t)=>[s*(5.677+.492*h),11.35+1.5*h,-10+t*(.94+.06*h)];
    for(const t of [-2.25,-1,1,1.95])line(seam,.068,pane(.026,t),pane(.994,t));
    for(const [t,u] of [[-2.191,-1.065],[-.941,.935],[1.059,1.879]]){
      const points=[pane(.724,t),pane(.974,t),pane(.974,u),pane(.801,u)];
      panel(0x425d69,...(s>0?points:points.reverse()),0x142634);
    }
    for(const h of [.045,.947])line(alloy,.075,pane(h,-2.28),pane(h,1.973));

    // Lifeboat inspection hatches, release toggles and slung recovery
    // lines. The reflective flashes follow the taper of each canopy.
    for(const z of [-4,5]){
      const x=s*6.26;
      box(yellow,x,9.263,z+.48,.614,.026,.871);
      box(seam,x,9.291,z+.464,.46,.031,.293);
      for(const k of sides){
        box(ivory,x+k*.27,9.289,z+.83,.112,.078,.192);
        box(alloy,x+k*.156,9.315,z+.478,.062,.081,.12);
        for(const t of [-1.28,1.27])
          line(ivory,.132,[x+k*.674,8.99,z+t],[x+k*.423,9.147,z+t*.758]);
      }
      line(rubber,.065,[x-.183,9.367,z+.478],[x+.183,9.367,z+.478]);
      for(const t of [-2.51,2.51]){
        const a=[s*5.41,8.79,z+t],b=[x,10.04,z+t];
        line(steel,.087,a,b);
        line(rubber,.044,[s*5.26,7.33,z+t],[s*5.26,10.181,z+t]);
        line(rubber,.044,[s*5.26,10.181,z+t],[x,10.181,z+t]);
        box(yellow,s*5.32,9.15,z+t,.305,.167,.316);
      }
    }
    for(let j=0;j<7;j++){
      const x=s*4.76,z=-5.17+1.98*j;
      for(const k of sides){
        box(seam,x,11.42,z+k*.52,.259,.059,.176);
        box(yellow,x,11.458,z+k*.52,.173,.044,.102);
      }
      box(red,x,11.428,z,.123,.019,.114);
    }

    // Paired engine-room ventilators aft of the funnels. Rolled drip
    // edges shield the slatted intakes from sea spray.
    const vx=s*2.69;
    shell.box(seam,vx,10.28,12.64,3.132,.159,1.979);
    shell.box(steel,vx,10.618,12.64,2.917,.588,1.773);
    box(navy,vx,10.663,13.539,2.79,.443,.082);
    for(let j=0;j<4;j++)box(alloy,vx,10.504+j*.108,13.609,2.788,.051,.131,-.417);
    shell.box(ivory,vx,10.941,12.686,3.066,.105,1.936);
    for(const k of sides){
      box(seam,vx+k*.722,11.005,12.68,1.294,.04,1.582);
      for(let j=-3;j<=3;j++)
        box(steel,vx+k*.722,11.064,12.68+j*.209,1.216,.047,.198,.36);
    }

    // Forward mooring hatch and eye splice. Shape the hawser coils as
    // annular bands so the winding is legible from above.
    const hx=s*2.933;
    shell.box(rubber,hx,3.848,-20.48,1.816,.096,1.879);
    shell.box(steel,hx,3.915,-20.48,1.687,.08,1.764);
    for(const k of sides)box(alloy,hx+k*.519,3.976,-19.684,.314,.073,.121);
    const turn=(i,r,h)=>{
      const a=i*Math.PI/9;
      return [hx+Math.cos(a)*r,h,-20.537+Math.sin(a)*r];
    };
    for(let j=0;j<4;j++){
      const r=.233+.122*j;
      for(let i=0;i<18;i++){
        const a=turn(i,r,4.05),b=turn(i+1,r,4.05);
        panel(0xc4a575,a,b,turn(i+1,r+.112,4.05),turn(i,r+.112,4.05),0xecce9d);
        panel(0x95734e,turn(i,r+.112,3.95),turn(i,r+.112,4.05),
          turn(i+1,r+.112,4.05),turn(i+1,r+.112,3.95),0xbb9866);
      }
    }
    line(0xc7a675,.103,[hx,4.004,-21.185],[s*4.79,3.979,-20.409]);
  }
  const mesh=finish().children[0];
  mesh.userData.closeFittings=true;
  return mesh;
}

// The escort records a hit count, not contact coordinates. Expose successive
// damaged bays, starting with the machinery space on loss of propulsion.
function breaches(){
  const {panel,line,finish}=yard('Buckled plating');
  for(const [s,z] of [[1,15],[-1,-2.5],[1,8.5]]){
    const edge=(i,r,x)=>{
      const a=i*Math.PI/10,radius=r*(1+.14*Math.sin(7*a)+.09*Math.cos(3*a));
      return [s*x,2.17+.94*radius*Math.cos(a),z+1.53*radius*Math.sin(a)];
    };
    for(let j=0;j<20;j++){
      const i=s*j,k=i+s;
      const a=edge(i,.68,7.09),b=edge(k,.68,7.09);
      panel(0x241c18,a,edge(i,1.12,7.025),edge(k,1.12,7.025),b,0x34383a);
      panel(0x08090b,[s*7.073,2.17,z],a,b,edge(k,.25,7.08),0x211812);
      const lip=edge(i+.46*s,.47,7.24+.22*Math.cos(i*3));
      panel(j%3?0x654432:steel,b,edge(k,.54,7.19),lip,a,0x302b29);
    }
    for(const t of [-.44,.33]){
      line(rubber,.118,[s*7.09,2.81,z+t],[s*7.41,2.13,z+t+.21]);
      line(steel,.065,[s*7.41,2.13,z+t+.21],[s*7.34,1.74,z+t-.09]);
    }
  }
  return finish().children[0];
}

let template;
export function ferry(){
  const model=(template??=buildFerry()).clone(),damage=model.children[2];
  // Draw ranges are per actor. Share the immutable vertex arrays as with
  // the intact hull, even when two ferries occupy different replay slots.
  const source=damage.geometry;
  damage.geometry=new BufferGeometry();
  for(const [key,value] of Object.entries(source.attributes))damage.geometry.setAttribute(key,value);
  damage.visible=false;
  model.userData.animate=(_time,actor,_flight,story)=>{
    const hits=story?.ferry===actor?story.hits:story?.ship===actor&&story.shuttle?1:0;
    damage.visible=hits>0;
    damage.geometry.setDrawRange(0,source.attributes.position.count*Math.min(3,hits||0)/3);
  };
  return model;
}
