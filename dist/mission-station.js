import * as T from './three.module.js';
import {assembly,dish,iron,alloy,ivory,ochre,vermilion,glass,red,warm,sea,sides,halfPi} from './ground-kit.js';

const tau=2*Math.PI, teal=0x396365, zinc=0xb4bdba, rust=0x915134, navy=0x24343b;
const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-halfPi);

export function station(){
  const kit=assembly('Bell Station');
  const {box,drum,bar,part,finish}=kit;
  function shell(color,x,y,z,bottom,top,h,n=32,lit=false){
    part(new T.CylinderGeometry(top,bottom,h,n),color,x,y,z,1,1,1,undefined,lit);
  }
  // Local X runs along the circumference, local Z points away from the axis.
  function radial(color,cx,a,r,y,w,h,d,lit=false){
    box(color,cx+r*Math.sin(a),y,r*Math.cos(a),w,h,d,0,a,0,lit);
  }
  function arc(color,ri,ro,y,start=0,length=tau,n=96){
    part(new T.RingGeometry(ri,ro,n,1,start,length),color,0,y,0,1,1,1,flat);
  }
  // Pile shoes, tide marks, flanged load collars and the operations floor.
  for(const s of sides){
    for(const d of sides){
      const x=8*s,z=8*d;
      drum(iron,x,4.5,z,1.17,9);
      shell(navy,x,.89,z,1.51,1.32,1.78,16);
      for(const [y,r,h,c] of [[1.84,1.34,.19,rust],[2.13,1.29,.38,alloy],
        [3.76,1.19,.95,ochre],[4.19,1.21,.11,rust],[7.66,1.31,.37,iron],[7.91,1.45,.17,zinc]])
        drum(c,x,y,z,r,h);
      shell(iron,x,8.4,z,1.35,1.97,.84,12);
      for(let i=0;i<8;i++){
        const a=i*tau/8;
        box(navy,x+1.32*Math.sin(a),8.28,z+1.32*Math.cos(a),.15,.87,1.08,0,a);
      }
      bar(alloy,[x,2,z+s*d*.2],[-x,8.64,z+s*d*.2],.39);
      bar(alloy,[x+s*d*.22,2,z],[x+s*d*.22,8.64,-z],.4);
    }
    for(const k of [-1,1]){
      const x=k===1?s*8:0,z=k===1?0:s*8,a=k===1?0:halfPi;
      box(navy,x,8.99,z,1,.76,18,0,a);
      box(iron,x,8.63,z,1.35,.16,18.12,0,a);
      box(iron,x,5.32,z,.71,1.02,1.02,0,a);
      box(ochre,x*1.05,5.32,z*1.05,.13,.47,.47,0,a);
    }
  }
  box(iron,0,9.32,0,18.61,.59,18.61);
  box(ivory,0,10.31,0,18,1.42,18);
  box(glass,0,11.7,0,17.97,1.52,17.97);
  for(let i=0;i<4;i++){
    const a=i*halfPi;
    radial(navy,0,a,9,10.94,18,.17,.32);
    radial(zinc,0,a,9,11.04,18,.08,.4);
    radial(iron,0,a,9,12.29,18,.24,.34);
    for(let j=-3;j<=3;j++){
      const x=j*3*Math.cos(a),z=-j*3*Math.sin(a);
      function wall(c,r,y,w,h,d){
        box(c,x+r*Math.sin(a),y,z+r*Math.cos(a),w,h,d,0,a);
      }
      if(j!==3)wall(ivory,9,11.69,.21,1.61,.29);
      if(Math.abs(j)===2){
        wall(iron,9.02,10.24,1.97,.87,.1);
        for(let l=0;l<5;l++)wall(alloy,9.11,9.97+l*.137,1.8,.058,.16);
      }
      if(j!==3){
        box((j+i)%3?0x3b6069:0x4b7078,x+1.5*Math.cos(a)+9*Math.sin(a),11.95,
          z-1.5*Math.sin(a)+9*Math.cos(a),2.77,.41,.04,0,a);
      }
    }
  }

  // Radial steel support webs and a segmented nonskid deck.
  shell(navy,0,12.84,0,15.31,15.76,.79,64);
  shell(ochre,0,13.46,0,15.76,15.95,.46,64);
  shell(iron,0,13.81,0,15.95,15.95,.26,64);
  const deck=[teal,0x3e6869,0x41696a,0x396164,0x3b6566];
  for(let i=0;i<32;i++){
    const a=tau*i/32;
    radial(iron,0,a,11.8,12.38,1.03,.22,6.67);
    if(i%2===0){
      const r=9/Math.max(Math.abs(Math.sin(a)),Math.abs(Math.cos(a)));
      bar(iron,[r*Math.sin(a),10.49,r*Math.cos(a)],[14.94*Math.sin(a),12.37,14.94*Math.cos(a)],.28);
    }
    radial(navy,0,a,15.84,13.52,.26,.76,.25);
    radial(zinc,0,a,15.974,13.53,.14,.24,.04);
    arc(deck[i%5],9.36,15.91,13.982,a+.001,tau/32-.002,4);
    arc(deck[(i+2)%5],3.89,9.32,13.982,a+.002,tau/32-.004,4);
    arc(ivory,14.43,14.68,13.99,a+.01,tau/32-.02,4);
    if(i%2===0){
      radial(navy,0,a,15.46,13.996,.77,.095,.67);
      drum(sea,15.46*Math.sin(a),14.09,15.46*Math.cos(a),.225,.11,0,0,true);
      radial(ochre,0,a,11.8,13.99,.25,.028,.91);
      radial(navy,0,a,10.61,13.995,.36,.035,.36);
      radial(alloy,0,a,10.61,14.02,.23,.025,.08);
    }
  }
  shell(teal,0,13.96,0,3.86,3.86,.044,48);
  arc(ochre,9.05,9.64,13.996);
  arc(0xbe8024,9.58,9.65,14);
  for(const s of sides){
    box(ivory,s*2.36,13.996,0,1.34,.03,8.29);
    for(const d of sides){
      box(ivory,s*1.28,13.993,d*12.1,.22,.024,1.31);
      box(ivory,s*.72,13.993,d*12.65,.92,.024,.21);
    }
  }
  box(ivory,0,13.996,0,3.38,.03,1.34);

  // Low service bridge with open trusses and twin pump lines.
  box(iron,16.64,10.38,0,15.28,.32,4);
  for(let i=0;i<24;i++)box(i%2?alloy:0x839295,9.31+.625*i,10.55,0,.6,.044,3.55);
  for(const s of sides){
    const z=s*1.91;
    box(navy,16.62,9.57,z,15.24,.19,.17);
    box(ochre,16.62,10.6,z,15.24,.15,.15);
    box(ochre,16.62,11.55,z,15.24,.09,.09);
    box(alloy,16.62,11.07,z,15.24,.064,.064);
    for(let i=0;i<=10;i++){
      const x=9.12+i*1.5;
      box(ochre,x,11.03,z,.1,1.05,.1);
      if(i<10)bar(alloy,[x,i%2?9.58:10.25,z],[x+1.5,i%2?10.25:9.58,z],.118);
    }
    drum(s>0?rust:teal,16.6,9.79,s*1.26,.26,15.25,0,halfPi);
    for(let i=0;i<5;i++)drum(iron,10+i*3.14,9.79,s*1.26,.34,.18,0,halfPi);
  }
  // Isolation valves by the bridge entrance.
  for(const s of sides){
    const z=s*1.25;
    drum(iron,10.94,10.51,z,.21,1.35);
    drum(vermilion,10.94,10.79,z,.28,.36);
    drum(zinc,10.94,11.14,z,.13,.26);
    part(new T.TorusGeometry(.303,.041,6,16),vermilion,10.94,11.26,z,1,1,1,flat);
    for(const a of [0,halfPi])box(vermilion,10.94,11.26,z,.614,.053,.048,0,a);
  }
  // Watertight entry at the operations end of the bridge.
  box(navy,9.21,11.49,0,.16,1.94,1.68);
  box(vermilion,9.32,11.47,0,.11,1.78,1.45);
  drum(iron,9.396,11.8,0,.32,.08,0,halfPi);
  drum(glass,9.44,11.8,0,.245,.025,0,halfPi);
  box(zinc,9.43,11.29,-.47,.15,.09,.29);

  // Tapered keeper's tower. The lamp and the approach to the pad stay clear.
  const tower=(c,y,b,t,h,n=32,lit=false)=>shell(c,27,y,0,b,t,h,n,lit);
  tower(navy,1.43,4.77,4.26,2.86);
  tower(rust,2.92,4.31,4.31,.18);
  tower(iron,3.5,4.29,3.74,1);
  for(let i=0;i<5;i++){
    const b=3.61-i*.2;
    tower(i%2?vermilion:ivory,5.5+3*i,b,b-.2,3);
    tower(i===0?iron:i%2?0x913426:zinc,4.05+3*i,b+.047,b+.047,.105);
  }
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    radial(iron,27,a,4.21,1.69,.45,2.57,.77);
    radial(ochre,27,a,4.61,2.52,.47,.39,.09);
    if(i===6)continue;
    for(const j of [0,1]){
      const r=3.48-j*.39,y=5.67+j*6;
      radial(navy,27,a,r,y,.89,1.55,.21);
      radial(i%3===1?0xcca165:glass,27,a,r+.12,y,.67,1.29,.08);
      radial(zinc,27,a,r+.18,y,.77,.09,.07);
      radial(zinc,27,a,r+.14,y-.76,1.02,.12,.3);
    }
  }
  box(navy,23.81,11.56,0,.21,2.23,1.63);
  box(teal,23.68,11.55,0,.11,2,1.39);
  box(ochre,23.6,11.48,.52,.11,.14,.33);
  box(iron,23.49,12.73,0,1.01,.17,2.06);
  for(const s of sides)bar(iron,[24,14.24,s*.87],[23.44,15.82,0],.21);
  drum(iron,23.79,15.8,0,.49,.99,0,halfPi);
  dish(kit,23.03,15.95,0,1.87,[-1,.28,.04]);

  // Cantilevered lantern gallery with double safety rail.
  tower(iron,18.86,2.73,3.96,.53);
  tower(navy,19.23,4,4,.24);
  tower(zinc,19.43,3.98,3.98,.17);
  tower(iron,19.68,2.6,2.48,.42);
  for(let i=0;i<24;i++){
    const a=tau*i/24;
    radial(iron,27,a,3.79,20.02,.086,1.09,.086);
    for(const y of [19.99,20.54])
      radial(y>20?ochre:iron,27,a+tau/48,3.76,y,1,.072,.072);
    if(i%2===0)radial(iron,27,a,3.04,18.74,.19,.85,1.06);
  }
  tower(warm,21.18,2.26,2.26,2.65,24,true);
  for(let i=0;i<7;i++)tower(i===3?0xfff6c8:0xffc35f,20.21+i*.317,2.29,2.29,.103,24,true);
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    radial(iron,27,a,2.31,21.18,.147,2.73,.19);
    radial(zinc,27,a,2.31,22.44,.31,.21,.28);
  }
  tower(iron,22.59,2.51,2.68,.23);
  tower(0x853329,22.78,3.32,3.32,.18);
  tower(vermilion,23.72,3.32,.49,1.71);
  for(let i=0;i<16;i++){
    const a=i*tau/16;
    bar(0xd4653d,[27+3.29*Math.sin(a),22.91,3.29*Math.cos(a)],
      [27+.46*Math.sin(a),24.6,.46*Math.cos(a)],.078);
  }
  tower(iron,24.64,.61,.42,.18,16);
  drum(iron,27,25,0,.117,.63);
  drum(alloy,27,25.33,0,.25,.13);
  drum(red,27,25.5,0,.19,.22,0,0,true);
  const model=finish();
  const services=assembly('Rescue landings, bridge and gallery services');
  rescueGear(services);
  gallery(services);
  model.add(fittings(services),deckHardware());
  return model;
}

// Keep the two fine assemblies separate from the structural steel. At a
// distance the existing pad, bridge and tower carry the whole silhouette.
function fittings(kit){
  const mesh=kit.finish().children[0];
  mesh.name=mesh.parent.name;
  mesh.userData.closeFittings=true;
  return mesh;
}

function rescueGear(kit){
  const {box,bar,drum,part}=kit;
  const ring=new T.TorusGeometry(.397,.097,7,24);
  const band=new T.TorusGeometry(.397,.102,7,3,.32);
  const rope=new T.TorusGeometry(.545,.024,5,24);
  const hose=new T.TorusGeometry(.31,.046,6,20);
  const flange=new T.CylinderGeometry(.38,.38,.086,16);
  const nut=new T.CylinderGeometry(.045,.045,.066,6);
  const flangeRotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),halfPi);
  for(const s of sides){
    // Recessed rescue ladders between the piles. Offset the rails from
    // the brace plane, then return the handles over the grating.
    const z=10.62*s;
    box(navy,0,9.3,9.98*s,5.82,.21,1.61);
    for(let i=-16;i<=16;i++)box(alloy,i*.174,9.44,9.98*s,.114,.09,1.56);
    for(const d of sides){
      const x=d*2.74;
      bar(iron,[x,7.73,s*8],[x,9.28,z],.17);
      box(iron,x,9.17,9.45*s,.22,.19,3.04);
      box(ochre,d*.44,5.53,z,.097,9.98,.115);
      bar(ochre,[d*.44,10.49,z],[d*.44,10.49,10.1*s],.1);
      box(ochre,d*.44,9.98,10.1*s,.1,1.07,.1);
      for(const y of [1.7,4.64,7.58]){
        bar(iron,[d*.44,y,z],[8*d,y+.34,s*8],.138);
        box(zinc,d*.44,y,z,.17,.19,.19);
      }
      for(const u of [.78,1.79,2.8])box(ochre,d*u,9.98,z,.077,1.09,.077);
      for(const y of [9.55,10,10.51]){
        box(y===10?alloy:ochre,d*1.79,y,z,2.1,.073,.073);
        box(ochre,d*2.8,y,s*9.81,.073,.073,1.64);
      }
    }
    for(let i=0;i<26;i++)box(i%5?alloy:ochre,0,.72+i*.336,z,.87,.077,.12);
    box(navy,0,10.18,s*9.06,1.34,1.42,.17);
    box(teal,0,10.18,s*9.17,1.17,1.36,.09);
    box(zinc,.37,10.12,s*9.25,.32,.08,.09);
    // Fire hose reel on the bulkhead, with a clipped brass nozzle.
    const reel=-1.84*s;
    box(navy,reel,10.18,9.08*s,1.46,1.18,.19);
    drum(iron,reel,10.18,9.37*s,.18,.56,halfPi);
    for(const r of [9.2,9.61])drum(vermilion,reel,10.18,s*r,.43,.052,halfPi);
    for(let j=0;j<4;j++)part(hose,0x512f24,reel,10.18,s*(9.26+.095*j),1,1,1);
    drum(zinc,reel,10.18,9.66*s,.086,.072,halfPi);
    const nozzle=reel+.57*s;
    for(const y of [10,10.35])box(iron,nozzle,y,9.27*s,.2,.065,.22);
    drum(ochre,nozzle,10.17,s*9.37,.074,.63);
    drum(iron,nozzle,10.46,s*9.37,.103,.12);
    bar(0x512f24,[nozzle,9.88,9.37*s],[reel,9.86,9.37*s],.078);
    // Lifebuoy, keeper straps and a grab line on the landing rail.
    const bx=1.79*s,bz=10.79*s;
    box(iron,bx,10.35,z,.32,.39,.23);
    part(ring,vermilion,bx,10.03,bz,1,1,1);
    part(rope,ivory,bx,10.03,bz,1,1,1);
    for(let i=0;i<4;i++){
      const a=i*halfPi;
      const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),a-.16);
      part(band,ivory,bx,10.03,bz,1,1,1,q);
      bar(ivory,[bx+.47*Math.cos(a),10.03+.47*Math.sin(a),bz],
        [bx+.55*Math.cos(a),10.03+.55*Math.sin(a),bz],.04);
    }
    // Support saddles, gasket lips, opposing bolt heads and the two
    // pressure gauges immediately downstream of the isolation wheels.
    const pipe=s*1.26;
    for(let i=0;i<5;i++){
      const x=10+i*3.14;
      box(iron,x,10.22,pipe,.23,.36,.32);
      box(zinc,x,10.2,pipe,.55,.08,.54);
      for(const d of sides){
        part(flange,alloy,x+d*.096,9.79,pipe,1,1,1,flangeRotation);
        for(let b=0;b<8;b++){
          const a=b*tau/8;
          part(nut,iron,x+d*.162,9.79+.318*Math.cos(a),pipe+.318*Math.sin(a),1,1,1,flangeRotation);
        }
      }
    }
    drum(iron,11.65,10.45,pipe,.065,1.34);
    drum(zinc,11.65,10.67,pipe,.127,.112);
    drum(iron,11.65,11.13,pipe,.221,.135,halfPi);
    drum(ivory,11.65,11.13,pipe-s*.074,.184,.025,halfPi);
    bar(vermilion,[11.65,11.13,pipe-s*.093],[11.72,11.25,pipe-s*.093],.027);
  }
}

function deckHardware(){
  const kit=assembly('Helideck drains and tie downs');
  const {box,drum,part}=kit;
  for(let i=0;i<24;i++){
    const a=i*tau/24,x=27+3.79*Math.sin(a),z=3.79*Math.cos(a);
    drum(iron,x,19.537,z,.129,.068);
    box(zinc,x,19.614,z,.133,.098,.133,0,a);
  }
  const eye=new T.TorusGeometry(.122,.027,5,12);
  for(let i=0;i<32;i++){
    const a=(i+.5)*tau/32,sn=Math.sin(a),cs=Math.cos(a);
    const point=(r,u)=>[r*sn+u*cs,r*cs-u*sn];
    // Perimeter catch drains straddle the ends of the deck panels.
    const [x,z]=point(15.38,0);
    box(navy,x,13.99,z,1.56,.026,.42,0,a);
    for(const d of sides){
      const [u,v]=point(15.38+d*.215,0);
      box(alloy,u,14.012,v,1.62,.036,.045,0,a);
    }
    for(let j=-5;j<=5;j++){
      const [u,v]=point(15.38,j*.146);
      box(iron,u,14.012,v,.073,.037,.428,0,a);
    }
    // Low profile lashing eyes sit flush ahead of each drain.
    const [u,v]=point(12.84,0);
    drum(iron,u,14,v,.247,.032);
    drum(navy,u,14.019,v,.186,.014);
    part(eye,zinc,u,14.044,v,1,1,1,flat);
    box(alloy,u,14.038,v,.083,.053,.355,0,a);
    if(i%2)continue;
    // Sleeved scuppers turn down below the rim. A bolted saddle joins
    // each outlet to the sloping skirt without intruding onto the pad.
    const [cx,cz]=point(15.99,0);
    drum(iron,cx,13.07,cz,.126,1.24);
    const [ax,az]=point(15.59,0);
    box(iron,ax,12.49,az,.18,.13,.81,0,a);
    for(const y of [12.49,13.47]){
      drum(zinc,cx,y,cz,.168,.105);
      box(navy,cx,y,cz,.53,.14,.16,0,a);
      for(const d of sides){
        const [bx,bz]=point(16.085,d*.204);
        box(ochre,bx,y,bz,.069,.069,.069,0,a);
      }
    }
  }
  return fittings(kit);
}

function gallery({bar,box,drum,part}){
  // Flush lens guards protect the approach lights from landing skids.
  const collar=new T.TorusGeometry(.251,.034,6,16);
  for(let i=0;i<16;i++){
    const a=i*tau/16,x=15.46*Math.sin(a),z=15.46*Math.cos(a);
    part(collar,alloy,x,14.072,z,1,1,1,flat);
    for(const d of sides){
      box(iron,x+d*.082*Math.cos(a),14.157,z-d*.082*Math.sin(a),.026,.029,.49,0,a);
      for(const end of sides)
        box(iron,x+d*.082*Math.cos(a)+end*.232*Math.sin(a),14.126,
          z-d*.082*Math.sin(a)+end*.232*Math.cos(a),.026,.07,.026,0,a);
    }
  }
  // Pane stays, storm braces and gutter downpipes on the lamp gallery.
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    const at=(r,y,u=0)=>[27+r*Math.sin(a)+u*Math.cos(a),y,r*Math.cos(a)-u*Math.sin(a)];
    for(const d of sides){
      bar(iron,at(2.5,17.34),at(3.84,19.17,d*.27),.116);
      box(alloy,...at(2.41,21.09,d*.099),.048,2.44,.069,0,a);
      for(const y of [20.03,21.18,22.32])
        box(iron,...at(2.456,y,d*.097),.092,.12,.047,0,a);
    }
    bar(iron,at(2.43,22.63),at(3.21,22.75),.132);
    if(i%3!==0)continue;
    const [x,,z]=at(3.49,0);
    drum(iron,x,21.07,z,.056,3.47);
    bar(iron,at(3.49,22.77),at(3.22,22.77),.115);
    for(const y of [19.6,20.52,22.64])drum(alloy,x,y,z,.097,.114);
  }
}
