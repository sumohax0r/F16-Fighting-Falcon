// A harbour shunter works the siding under the container gantries. The
// track sits on the actual quay slab, above the submerged survey here.
import * as T from './three.module.js';
import {registerSolids,boxHit} from './solids.js';
let detachTrack;
const sides=[-1,1],x=1003,grade=3.82,spacing=13.8,tieStart=1085,tiePitch=1.05;
const P=(...p)=>p;

function track(batch){
  const trackBoxes=[];
  function member(u,h,z,w,height,d,...paint){
    g.solid(rail,u,h,z,w,height,d,...paint);
    trackBoxes.push([x+u-w/2,grade+h,z-d/2,x+u+w/2,grade+h+height,z+d/2]);
  }
  const g=batch(),rail=(u,h,z)=>[x+u,grade+h,z];
  const start=g.vertexCount;
  // The spring clips sit below the rail head. Two bent faces and a
  // raised fixing catch the light on close passes over the siding.
  for(let z=tieStart;z<1435;z+=tiePitch)for(const s of sides)for(const k of sides){
    const p=(u,h,d)=>rail(.74*s+u*k,h,z+d);
    const strip=(a,h,b,v,col)=>g.face(col,[p(a,h,-.056),p(b,v,-.056),p(b,v,.056),p(a,h,.056)]);
    strip(.045,-.108,.093,-.074,0x947259);
    strip(.093,-.074,.139,-.106,0x795540);
    strip(.139,-.106,.168,-.135,0x594235);
    g.face(0xb4a398,[p(.105,-.079,-.03),p(.159,-.079,-.03),p(.159,-.079,.03),p(.105,-.079,.03)]);
  }
  const sleepers=g.cursor;
  const timber=[0x534639,0x463e36,0x413932,0x6b5946,0x574c41];
  for(let z=tieStart;z<1435;z+=tiePitch){
    const wear=Math.floor((1+Math.sin(z*13))*2.49);
    member(0,-.25,z,2.54,.11,.23,0x3b342d,0,timber[wear]);
    // Flush bearing plates are painted onto the sleepers, so they don't
    // add hundreds of extra collision tests along the quay.
    for(const s of sides){
      const u=s*.74;
      g.face(0x292929,[rail(u-.2,-.135,z-.1),rail(u+.2,-.135,z-.1),
        rail(u+.2,-.135,z+.1),rail(u-.2,-.135,z+.1)]);
    }
  }
  const end=g.vertexCount,tieCount=trackBoxes.length;
  // Keep the continuous bed, rails and stops at the end of the index
  // buffer. Drop the individual sleepers when they become subpixel.
  const bed=g.cursor;
  // Use the quay's textured aggregate for the ballast, with a darker
  // oil-stained strip running between the rails under the bogies.
  member(0,-.68,1260,3.62,.45,351,0x504c48,0,0x665e57,0,13);
  g.face(0x413d39,[rail(-.51,-.226,1084.5),rail(.51,-.226,1084.5),
    rail(.51,-.226,1435.5),rail(-.51,-.226,1435.5)],13);
  for(const side of sides){
    const u=side*.74;
    member(u,-.14,1260,.17,.03,351,0x57392b);
    member(u,-.11,1260,.042,.07,351,0x744b36);
    member(u,-.04,1260,.088,.04,351,0x654433,0,0xadaca0,0,7);
    const z=1260+side*174;
    member(0,-.13,z,2.81,.86,.74,0x423e3b);
    member(0,.73,z,3.08,.25,.93,0xd79639);
    for(const k of sides){
      member(k*.91,.48,z-side*.48,.25,.24,.28,0x64625b);
      member(k*.91,.39,z-side*.64,.45,.41,.12,0x262424);
    }
    for(let j=-3;j<=3;j++){
      const a=j*.41,b=z-side*.47;
      g.face(0x302d28,[rail(a-.17,.73,b),rail(a+.02,.73,b),
        rail(a+.17,.98,b),rail(a-.02,.98,b)]);
    }
  }
  detachTrack?.();
  detachTrack=registerSolids('railway',(a,b,r)=>{
    if(boxHit(a,b,r,x-2,grade-1,1084,x+2,grade+1,1436)===Infinity)return Infinity;
    let first=Infinity;
    // Ties are ordered along Z. Include a full tie on either side for
    // end caps, grazing hits and accumulated floating point error.
    const from=Math.max(0,Math.floor((Math.min(a.z,b.z)-r-tieStart)/tiePitch)-1);
    const to=Math.min(tieCount,Math.ceil((Math.max(a.z,b.z)+r-tieStart)/tiePitch)+2);
    for(let i=from;i<to;i++)first=Math.min(first,boxHit(a,b,r,...trackBoxes[i]));
    for(let i=tieCount;i<trackBoxes.length;i++)first=Math.min(first,boxHit(a,b,r,...trackBoxes[i]));
    return first;
  });
  const geometry=g.geometry(),{color,position}=geometry.attributes;
  const clean=color.array.slice(start*3,end*3);
  let previous=0,stoppedAt;
  // Char the sleepers beneath each wreck. Rebuild from the clean timber
  // only on hit or replay transitions, including a rewind to a new strike.
  function scorch(mask,z,count){
    if(mask===previous&&(!mask||stoppedAt===z))return;
    previous=mask;stoppedAt=z;
    color.array.set(clean,start*3);
    if(mask)for(let i=start;i<end;i++){
      const offset=position.getZ(i)-z,car=Math.round(offset/spacing);
      if(car<0||car>=count||!(mask&(1<<car)))continue;
      const distance=Math.abs(offset-car*spacing);
      const shade=Math.min(1,.12+.025*distance*distance);
      color.setXYZ(i,color.getX(i)*shade,color.getY(i)*shade,color.getZ(i)*shade);
    }
    color.needsUpdate=true;
  }
  return {geometry,scorch,bed,sleepers};
}

// A lathed profile in the local plane of a fan, journal or brake wheel.
// Profiles run from the outside in, with an optional cap at radius zero.
function turn(g,point,segments,profile){
  let last;
  for(const [radius,depth,paint,finish] of profile){
    const ring=[];
    for(let i=0;i<segments;i++){
      const a=i*2*Math.PI/segments;
      ring.push(point(radius*Math.cos(a),radius*Math.sin(a),depth));
    }
    if(last)for(let i=0;i<segments;i++){
      const j=(i+1)%segments;
      g.face(paint,radius?[last[i],last[j],ring[j],ring[i]]:[last[i],last[j],ring[i]],finish);
    }
    last=ring;
  }
}
function runningGear(g){
  const steel=0x8c8c83,iron=0x484342,black=0x242323;
  for(const s of sides){
    // Flanged side sill with a line of light-catching tie-down sockets.
    for(const h of [.64,1.05])g.solid(P,s*1.43,h,0,.054,.05,13.14,iron,0,steel);
    for(let i=-5;i<=5;i++){
      const z=1.16*i;
      g.solid(P,s*1.434,.7,z,.028,.35,.069,0x686464);
      g.solid(P,s*1.431,.82,z+.22,.022,.087,.23,i%3?black:0xefa943);
      g.solid(P,s*1.414,1.1,z,.068,.036,.16,0x77746c);
    }
    // Tapered cast bearing housings, grease caps and spring packs.
    for(const end of sides){
      const bogie=end*4.47;
      for(const k of sides){
        const axle=bogie+k*.83;
        turn(g,(u,v,d)=>[s*(1.37+d),.467+v,axle+u],12,[
          [.174,0],[.174,.038,iron],[.132,.067,steel],[.096,.067,iron],
          [.096,.076,black],[.071,.086,steel],[0,.086,0x5d5854]
        ]);
        for(let j=0;j<5;j++)
          g.solid(P,s*1.38,.306+j*.059,bogie+k*.282,.091,.033,.14,iron,0,steel);
        for(const h of [.338,.546])
          g.solid(P,s*1.371,h,axle+.24*k,.039,.06,.06,steel);
      }
      // Circular buffer faces leave clearance at the coupling.
      turn(g,(u,v,d)=>[s*.9+u,.835+v,end*(6.86+d)],12,[
        [.195,0],[.195,.022,iron],[.164,.03,steel],[0,.03,0x4b4949]
      ]);
    }
  }
}

function locomotive(g){
  const cream=0xe0dbbf,steel=0x969793,iron=0x3f4042,black=0x1e2325;
  // Paired rolled exhaust lips, heat-blued inside and oxidised outside.
  for(const s of sides){
    turn(g,(u,v,h)=>[u,h,1.25+s*.258+v],12,[
      [.216,3.702],[.207,3.814,0x695044],[.188,3.823,steel,7],
      [.164,3.813,0x544844],[.153,3.72,0x242729],[0,3.72,0x0e1012]
    ]);
  }
  // Two fan wells with pitched vanes under steel guards. The fan decks
  // sit above the ventilation bars which remain in the middle LOD.
  for(const z of [3.39,4.96]){
    const roof=(u,v,d)=>[u,d,z+v];
    turn(g,roof,24,[[.745,2.77],[.745,2.9,iron],[.69,2.9,steel],
      [.66,2.853,iron],[0,2.853,black]]);
    turn(g,roof,16,[[.153,2.853],[.153,2.914,iron],[0,2.914,steel]]);
    const vane=(r,t,h)=>roof(r*Math.cos(t),r*Math.sin(t),h);
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6;
      g.face(0x727579,[vane(.148,a,2.875),vane(.647,a+.12,2.86),
        vane(.647,a+.41,2.886),vane(.148,a+.365,2.889)]);
      const u=(j-5.5)*.116;
      g.solid(P,u,2.915,z,.027,.024,2*Math.sqrt(.51-u*u),iron,0,steel);
    }
    for(const k of sides)g.solid(P,0,2.939,z+.31*k,1.3,.023,.035,iron);
  }
  // Cab hatch, rain rail and a louvred air intake on the roof.
  g.solid(P,0,4.12,-3.88,1.57,.024,2.27,iron,0,0xc7c5b4);
  g.solid(P,0,4.144,-3.47,1.16,.025,.86,iron);
  for(let i=0;i<7;i++)g.solid(P,0,4.169,-3.82+i*.114,1.11,.028,.067,steel);
  for(const s of sides){
    g.solid(P,s*1.398,4.12,-3.84,.065,.043,3.27,iron);
    g.solid(P,s*.611,4.144,-4.45,.052,.039,.68,steel);
    // Reflective, gasketed side panes, a sliding sash and a drip rail.
    for(const z of [-4.62,-3.14]){
      g.solid(P,s*1.399,2.937,z,.018,.9,1.218,0x1f3742,8);
      g.solid(P,s*1.415,2.92,z,.067,.053,1.288,steel);
    }
    g.solid(P,s*1.407,2.95,-4.41,.038,.87,.04,iron);
    const wind=(u,v)=>[s*u,v,-5.445];
    g.face(0x273e4c,[wind(.093,2.877),wind(1.31,2.877),wind(1.31,3.95),wind(.093,3.95)],8);
    g.face(black,[[s*.35,2.93,-5.46],[s*.404,2.93,-5.46],[s*1.259,3.32,-5.46],[s*1.212,3.33,-5.46]]);
    g.solid(P,s*.96,3.145,-5.471,.692,.033,.03,black);
    // Split hood access doors and shaded louvres over the radiator bank.
    for(let j=0;j<8;j++){
      const z=2+j*.44;
      // Two exposed folds per louvre. The radiator backs the open side.
      for(let k=0;k<5;k++){
        const h=1.686+k*.143;
        const vane=(x,y,d)=>[s*x,h+y,z+d];
        g.face(iron,[vane(1.403,0,-.134),vane(1.403,0,.134),
          vane(1.403,.03,.134),vane(1.403,.03,-.134)]);
        g.face(steel,[vane(1.403,.03,-.134),vane(1.403,.03,.134),
          vane(1.364,.076,.134),vane(1.364,.076,-.134)],7);
      }
      g.solid(P,s*1.344,1.372,z,.038,.063,.26,black);
    }
    for(let j=0;j<4;j++){
      const z=-2.14+j*.958;
      g.solid(P,s*1.331,1.38,z,.016,1.247,.03,iron);
      g.solid(P,s*1.351,2.32,z+.15,.062,.076,.201,cream);
      g.solid(P,s*1.34,1.574,z+.483,.035,.172,.704,cream);
    }
    // Handrail stanchions, high-visibility nose and tail warning stripes.
    for(const z of [-5.93,-2.66,0,2.53,5.97]){
      g.solid(P,s*1.43,1.12,z,.042,1.1,.044,cream);
      g.solid(P,s*1.4,1.116,z,.117,.159,.096,iron);
    }
    g.solid(P,s*1.43,2.211,1.649,.051,.051,8.703,cream);
    g.solid(P,s*1.43,2.211,-5.621,.051,.051,.683,cream);
    for(const h of [1.415,1.732])g.solid(P,s*1.43,h,1.649,.034,.034,8.703,steel);
    for(let j=-5;j<=5;j++){
      const u=.211*j,z=s*6.41;
      g.face(iron,[[u-.127,1.72,z],[u-.019,1.72,z],[u+.147,2.09,z],[u+.039,2.09,z]]);
    }
    for(const k of sides){
      g.solid(P,s*.967,1.296,k*6.336,.386,.272,.136,iron);
      turn(g,(u,v,d)=>[s*.967+u,1.432+v,k*(6.404+d)],12,
        [[.118,0],[.118,.035,black],[.087,.035,steel],[0,.035,k<0?0xffdf87:0xb33323,10]]);
    }
  }
}

function container(g){
  const steel=0x97988e,iron=0x494541,cream=0xeee4cd,black=0x252626;
  for(const s of sides){
    // Folded shoulder on each roof rib and grime in the troughs. Use
    // surface 7 so the weathering follows each wagon's paint.
    for(let i=-10;i<=10;i++){
      const z=i*.55;
      g.face(0xd2d0c5,[[-1.055,3.778,z+s*.07],[1.055,3.778,z+s*.07],
        [1.055,3.733,z+s*.132],[-1.055,3.733,z+s*.132]],7);
      g.face(0xb4ac9f,[[s*.96,3.732,z+.14],[s*1.094,3.732,z+.098],
        [s*1.094,3.732,z+.456],[s*(.82+.11*Math.sin(i*47)),3.732,z+.387]],7);
      // Tapered rust blooms follow selected welds down the valley between
      // ribs. Keep bare oxide independent of the container's paint colour.
      const rust=Math.sin(13*i+2*s);
      if(rust>.45){
        const stain=(u,h)=>[s*1.233,h,z+u];
        g.face(0x89563c,[stain(.128,3.65),stain(.205,3.65),
          stain(.157,3.45-.71*rust)]);
        g.face(0xba8057,[stain(.211,3.65),stain(.244,3.65),
          stain(.217,3.59-.38*rust)]);
      }
      for(const h of [1.186,3.636])
        g.solid(P,s*1.257,h,z,.046,.07,.121,0xe4e1d8,7,0xe4e1d8,0,7,s>0?13:7);
    }
    for(const h of [1.13,3.64])g.solid(P,s*1.24,h,0,.074,.077,11.86,0xaba59c,7,0xe2ddd0,0,7);
    // Painted chevrons on the raised waybill panel, inspection label and
    // reflective corner strips. The loading end changes between wagons.
    g.solid(P,s*1.266,2.07,-4.12,.028,1.12,2.47,0xb5b9b4,7,steel);
    const logo=(u,v)=>[s*1.285,v,u];
    for(const z of [-4.77,-4.17,-3.57])for(const k of sides){
      g.face(cream,[logo(z-.37,2.62+.37*k),logo(z-.11,2.62+.37*k),
        logo(z+.278,2.62),logo(z+.01,2.62)]);
    }
    g.solid(P,s*1.256,2.63,4.87,.046,.68,.79,cream);
    for(let j=0;j<5;j++)g.solid(P,s*1.282,2.74+j*.105,4.91,.018,j===4?.09:.043,.58,black);
    for(const k of sides){
      g.solid(P,s*1.271,3.25,k*5.71,.03,.352,.096,0xe7ad3a);
      g.solid(P,s*1.161,3.734,k*5.971,.132,.025,.156,black);
      // Twist lock sockets at deck level.
      g.solid(P,s*1.318,1.12,k*6.031,.157,.194,.249,iron);
      g.solid(P,s*1.314,1.314,k*6.031,.124,.055,.163,0xc7953e);
    }
    for(const bar of [.26,.74])for(const y of [1.46,2.18,2.95,3.38]){
      g.solid(P,s*bar,y,6.147,.14,.085,.065,steel);
      g.solid(P,s*bar,y+.029,6.188,.183,.029,.043,iron);
    }
    for(const y of [1.24,2.45,3.54]){
      g.solid(P,s*1.147,y-.036,6.161,.06,.178,.049,steel);
      g.solid(P,s*.975,y+.035,6.158,.046,.046,.035,black);
    }
    for(let j=0;j<4;j++)g.solid(P,s*.992,1.2+j*.268,-6.242,.39,.048,.14,steel);
    for(const k of sides)g.solid(P,s*.992+k*.194,1.12,-6.22,.053,1.27,.079,iron);
  }
  // Deck-mounted hand brake and spoked wheel at the ladder end.
  g.solid(P,0,1.12,-6.32,.196,.828,.151,iron);
  const wheel=(u,v,d)=>[u,1.949+v,-6.398-d];
  turn(g,wheel,20,[[.354,0],[.354,.071,iron],[.309,.071,0xc98b38],[.309,0,iron]]);
  turn(g,wheel,10,[[.082,0],[.082,.095,iron],[0,.095,steel]]);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    const spoke=(r,w)=>wheel(Math.cos(a)*r-Math.sin(a)*w,Math.sin(a)*r+Math.cos(a)*w,.045);
    g.face(0xcb9647,[spoke(.078,-.025),spoke(.324,-.025),spoke(.324,.025),spoke(.078,.025)]);
  }
}

function chassis(g,engine,close){
  const iron=0x302f30,grey=0x5a5c5f,orange=0xe18838,cream=0xe0dbbf;
  g.solid(P,0,.64,0,2.86,.48,13.16,iron,0,grey);
  g.solid(P,0,.38,0,2.41,.43,6,0x272728);
  for(const s of sides){
    g.solid(P,0,.24,s*4.47,2.58,.53,2.73,grey);
    g.solid(P,0,.64,s*6.61,.54,.24,.61,iron);
    // At distance the wheels, springs and journals read as one shadow.
    if(!close){
      g.solid(P,0,0,s*4.47,1.93,.24,2.28,iron);
      continue;
    }
    for(const k of sides)for(const axle of [-1,1]){
      const z=s*4.47+axle*.83;
      // Wheel tread and recessed outer disc sit under the side frame.
      const rim=i=>[.33+.33*Math.cos(i*Math.PI/4),z+.33*Math.sin(i*Math.PI/4)];
      for(let i=0;i<8;i++){
        const a=rim(i),b=rim(i+1);
        g.face(0x646365,[[k*.65,...a],[k*.86,...a],[k*.86,...b],[k*.65,...b]]);
        g.face(iron,[[k*.86,...a],[k*.86,...b],[k*.86,.33,z]]);
      }
      g.solid(P,k*1.37,.36,z,.12,.2,.21,0x99958b);
      for(const edge of sides)g.solid(P,k*1.31,.27,z+.24*edge,.12,.37,.064,0x403f3d);
      g.solid(P,k*1.26,.32,z,.19,.31,.39,iron);
    }
    for(const k of sides){
      for(let i=0;i<3;i++)g.solid(P,k*1.31,.31+i*.09,s*4.47,.14,.055,.92-i*.16,iron);
      g.solid(P,k*1.36,.26,s*4.47,.09,.36,.15,grey);
      for(const edge of sides)g.solid(P,k*1.33,.75,s*4.47+edge*1.26,.21,.27,.15,0x666461);
      g.solid(P,k*.9,.69,s*6.61,.33,.28,.36,grey);
      g.solid(P,k*.9,.63,s*6.82,.49,.41,.08,iron);
    }
  }
  if(engine){
    g.solid(P,0,1.12,0,2.66,1.59,12.63,orange,7,grey);
    g.solid(P,0,2.71,-3.84,2.79,1.31,3.17,0x26353f);
    g.solid(P,0,4.02,-3.84,2.93,close?.1:.18,3.32,cream);
    g.solid(P,0,2.71,1.25,.73,.94,1.22,iron);
    if(close){
      g.solid(P,0,3.61,1.25,.82,.08,1.31,grey);
      g.solid(P,0,3.69,1.25,.62,.012,1.09,0x131417);
      g.solid(P,0,2.71,4.18,2.12,.06,3.25,iron);
      for(let i=0;i<10;i++)g.solid(P,0,2.77,2.77+i*.31,2,.07,.12,grey);
      for(const s of sides){
        g.solid(P,s*.56,2.71,-.94,.98,.055,1.78,0x777879);
        g.solid(P,s*.94,2.765,-.94,.08,.035,.48,iron);
        g.solid(P,s*1.31,2.7,-3.84,.24,.22,3.18,orange);
        g.solid(P,s*1.31,3.87,-3.84,.24,.15,3.18,orange);
        g.solid(P,0,2.72,-3.84+s*1.59,.14,1.3,.12,orange);
        g.solid(P,s*1.39,1.19,-3.13,.07,1.42,.08,cream);
        for(const h of [1.21,2.52])g.solid(P,s*1.36,h,-3.13,.12,.075,.08,cream);
        g.solid(P,s*1.37,1.33,-4.46,.09,1.25,1,0xa85324);
        g.solid(P,s*1.42,2.2,-4.16,.06,.09,.22,cream);
        for(const k of sides)g.solid(P,s*1.37,.33,-4.46+k*.44,.12,.72,.08,iron);
        for(let i=0;i<3;i++)g.solid(P,s*1.39,.36+i*.25,-4.46,.12,.09,.89,grey);
      }
    }
    for(const s of sides){
      g.solid(P,0,1.72,s*6.34,2.65,.37,.12,cream);
      g.solid(P,s*1.34,1.13,0,.13,.19,12.59,cream);
      g.solid(P,s*1.15,2.09,-6.34,.31,.24,.13,cream,10);
      if(!close)continue;
      for(let j=0;j<8;j++)g.solid(P,s*1.33,1.62,2+j*.44,.07,.79,.26,grey);
      for(const z of [-5.33,-3.91,-2.37])g.solid(P,s*1.4,2.68,z,.11,1.4,.14,orange);
    }
  }else{
    g.solid(P,0,1.12,0,2.46,2.61,12.18,close?0xffffff:0xe8e5db,7,0xf2eee5,0,7);
    if(!close)return g.cursor;
    if(close){
      // Pressed roof, paired locking bars, hinge straps and cast corners.
      for(let i=-10;i<=10;i++){
        const cap=Math.sin(i*19)>.49?0xd8d4c8:0xf4f0e7;
        g.solid(P,0,3.73,i*.55,2.11,.048,.14,0xc8c5ba,7,cap,0,7);
      }
      for(const s of sides){
        g.solid(P,0,1.16,s*6.1,.051,2.52,.06,iron);
        for(const k of sides){
          g.solid(P,k*1.18,1.14,s*6,.16,2.56,.19,0xc6c4bd,7);
          g.solid(P,k*.26,1.23,s*6.1,.074,2.42,.074,grey);
          for(const y of [1.24,2.45,3.54]){
            g.solid(P,k*1.06,y,s*6.11,.32,.105,.08,grey);
          }
          for(const y of [1.13,3.53])g.solid(P,k*1.16,y,s*6.01,.21,.19,.23,grey);
          for(const bar of [.26,.74]){
            g.solid(P,k*(bar+.09),1.92,s*6.15,.32,.085,.06,iron);
            for(const y of [1.16,3.59])g.solid(P,k*bar,y,s*6.12,.16,.12,.1,grey);
          }
        }
      }
    }
    for(const s of sides){
      // Pressed corrugation is one continuous folded sheet, with no
      // concealed box faces behind the raised flutes.
      for(let j=-10;j<=10;j++){
        const rib=(u,h,d)=>[s*u,h,j*.55+d];
        g.face(0xd5d1c5,[rib(1.265,1.22,-.047),rib(1.265,1.22,.047),
          rib(1.265,3.63,.047),rib(1.265,3.63,-.047)],7);
        for(const k of sides)
          g.face(k>0?0xccc9bd:0x878679,[rib(1.265,1.22,k*.047),rib(1.265,3.63,k*.047),
            rib(1.23,3.63,k*.108),rib(1.23,1.22,k*.108)],7);
      }
      g.solid(P,s*1.14,3.73,0,.08,.053,12.14,0xc8c5ba,7,0xc8c5ba,0,7);
      for(const k of sides)g.solid(P,k*.74,1.23,s*6.1,.086,2.42,.074,grey);
    }
  }
  const basic=g.cursor;
  if(close){
    runningGear(g);
    if(engine)locomotive(g);
    else container(g);
  }
  return basic;
}

// Keep all three levels in a single index buffer. A magnified targeting
// pod selects its own range during the draw, then restores the main view.
function perView(mesh,select){
  const g=mesh.geometry;
  let start=0,count=g.index.count;
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    start=g.drawRange.start;count=g.drawRange.count;
    select(camera);
  };
  mesh.onAfterRender=()=>g.setDrawRange(start,count);
  return select;
}
function viewDistance(camera,along){
  const scale=camera.projectionMatrix?.elements[5]??Math.sqrt(3),p=camera.position;
  return camera.isOrthographicCamera?1/(scale*scale):
    ((p.x-x)**2+(p.y-grade)**2+along*along)*3/(scale*scale);
}
export function harborTrain(scene,batch,material,damage){
  const {geometry,scorch,bed,sleepers}=track(batch);
  const rails=new T.Mesh(geometry,material);rails.name='Harbor siding';scene.add(rails);
  const railDetail=perView(rails,camera=>{
    const z=Math.abs(camera.position.z-1260);
    const start=viewDistance(camera,Math.max(0,z-175))<145**2?0:
      viewDistance(camera,z)<1350**2?sleepers:bed;
    geometry.setDrawRange(start,geometry.index.count-start);
  });
  const paint=[0xffffff,0x9f4134,0x306271,0xc2bfac,0x315281,0xc8822e];
  const bodies=paint.map((color,i)=>({
    color:new T.Color(color),target:damage.body('train',2.9,i?3.78:4.2,13.2,
      (time,matrix)=>place(i,head(time),matrix))
  }));
  // The first hit stops the whole consist, even if several hits arrive
  // before the first frame. Seeking before that hit restores motion.
  function head(time){
    for(const {target} of bodies)time=Math.min(time,target.hit);
    return 1260-(bodies.length-1)*spacing/2+118*Math.sin(time*.056);
  }
  function place(i,z,matrix){
    // A half turn swaps loading ends without changing the contact box.
    const facing=i%2?-1:1;
    matrix.makeScale(facing,1,facing).setPosition(x,grade,z+i*spacing);
    return true;
  }
  const fleet=[true,false].map(engine=>{
    const g=batch(),far=chassis(g,engine,false),medium=chassis(g,engine,true);
    const model=g.geometry(),mesh=new T.InstancedMesh(model,material,engine?1:bodies.length-1);
    mesh.name=engine?'Harbor locomotive':'Container wagons';
    // The consist moves while the meshes stay at the world origin. Keep
    // both frustum bounds in sync, even when replay restores lost wagons.
    const middle=engine?0:bodies.length*spacing/2;
    mesh.boundingSphere=new T.Sphere(new T.Vector3(x,grade+2,0),engine?7.5:middle-spacing+7.5);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const detail=perView(mesh,camera=>{
      const distance=viewDistance(camera,camera.position.z-mesh.boundingSphere.center.z);
      if(distance>=650**2)model.setDrawRange(0,far);
      else model.setDrawRange(far,(distance<260**2?model.index.count:medium)-far);
    });
    scene.add(mesh);return {mesh,detail,middle};
  });
  return (camera,time)=>{
    const z=head(time);
    const p=camera.position;
    rails.visible=(p.x-x)**2+(p.y-grade)**2+(p.z-1260)**2<4300**2;
    railDetail(camera);
    for(const {mesh,detail,middle} of fleet){
      mesh.count=0;
      mesh.boundingSphere.center.z=z+middle;
      detail(camera);
    }
    let mask=0;
    for(let i=0;i<bodies.length;i++){
      const {target,color}=bodies[i];
      target.ready=time<target.hit;
      if(!target.ready){mask|=1<<i;continue}
      place(i,z,target.matrix);
      if(!rails.visible)continue;
      const {mesh}=fleet[i?1:0];
      mesh.setMatrixAt(mesh.count,target.matrix);
      mesh.setColorAt(mesh.count++,color);
    }
    scorch(mask,z,bodies.length);
    for(const {mesh} of fleet){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
  };
}
