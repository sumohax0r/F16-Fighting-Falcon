import {cities} from './skyline-plan.js';
// Closed circuits sampled from the same splines as the road mesh. Time is
// integrated along the curve once, slowing both lanes before sharp corners.
import * as T from './three.module.js';
import {lampBlend} from './airborne.js';
import {belowRunway} from './roads.js';
import {expressway,deckHeight} from './gateway.js';
import {vehicleView} from './vehicle-damage.js';
const {min,max,abs,floor}=Math;
const sides=[-1,1],V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

function circuit(segments,curve,speed){
  const spine=[],joins=[];
  for(const [line,first,last] of segments){
    const road=curve(line),a=first/(line.length-1),b=last/(line.length-1);
    const steps=max(8,Math.ceil(abs(b-a)*road.getLength()/6));
    const start=road.getPoint(a),end=road.getPoint(b);
    // The two adjacent streets meet here. Keep the common station so a
    // long segment cannot cut across a yard at a sharp junction.
    joins.push(spine.length);
    spine.push(start);
    for(let j=1;j<steps;j++){
      const q=road.getPoint(a+(b-a)*j/steps);
      if(q.distanceTo(start)>5&&q.distanceTo(end)>5)spine.push(q);
    }
  }
  // Round off the turn without pulling the path far from the junction.
  // A finite radius keeps the two offset lanes apart through the apex.
  const corner=V();
  for(const i of joins){
    const l=spine.length;
    corner.addVectors(spine[(i+l-1)%l],spine[(i+1)%l]).multiplyScalar(.5);
    spine[i].lerp(corner,min(.59,3.45/max(.01,corner.distanceTo(spine[i]))));
  }
  const path=new T.CatmullRomCurve3(spine,true);
  path.arcLengthDivisions=spine.length*3;
  const n=Math.ceil(path.getLength()/2.45),p=path.getSpacedPoints(n);
  const stamp=new Float32Array(n+1),speed2=new Float32Array(n),length=new Float32Array(n);
  // A signed approach for each direction of travel. The lights start
  // before the apex and cancel as that lane exits the turn.
  const inbound=new Int8Array(n),outbound=new Int8Array(n);
  const a=V(),b=V();
  for(let i=0;i<n;i++){
    a.subVectors(p[i],p[(i+n-6)%n]).normalize();
    b.subVectors(p[(i+6)%n],p[i]).normalize();
    const bend=1-a.dot(b);
    const velocity=speed/(1+2.48*bend);
    if(bend>.35){
      const side=a.x*b.z>a.z*b.x?1:-1;
      for(let k=0;k<=6;k++){
        inbound[(i+n-k)%n]=side;
        outbound[(i+k)%n]=-side;
      }
    }
    speed2[i]=velocity*velocity;
    length[i]=p[i].distanceTo(p[i+1]);
  }
  // Limit acceleration in either direction along the closed loop. The two
  // sweeps across the seam let cars brake before the bend even on replay.
  for(let k=0;k<2;k++){
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      speed2[j]=min(speed2[j],speed2[i]+5.5*length[i]);
    }
    for(let i=n-1;i>=0;i--)speed2[i]=min(speed2[i],speed2[(i+1)%n]+5.5*length[i]);
  }
  for(let i=0;i<n;i++){
    stamp[i+1]=stamp[i]+2*length[i]/(Math.sqrt(speed2[i])+Math.sqrt(speed2[(i+1)%n]));
  }
  const brake=i=>speed2[(i+n-2)%n]-speed2[(i+2)%n];
  function route(time,phase,lane,point,forward,vehicle){
    const z=time*lane+phase*stamp[n];
    const sec=z-stamp[n]*floor(z/stamp[n]);
    let i=0,j=n;
    while(j-i>1){
      const k=(i+j)>>1;
      if(stamp[k]>sec)j=k;else i=k;
    }
    const u=(sec-stamp[i])/(stamp[j]-stamp[i]);
    point.lerpVectors(p[i],p[i+1],u);
    a.subVectors(p[i+1],p[(i+n-1)%n]);
    b.subVectors(p[(i+2)%n],p[i]);
    forward.lerpVectors(a,b,u).normalize().multiplyScalar(lane);
    vehicle.signal=lane>0?inbound[i]:outbound[i];
    // Signed change of speed over ~10 metres lights only the slowing lane.
    return min(1,max(0,(lane*(brake(i)*(1-u)+brake(i+1)*u)-5)/39));
  }
  // Reject whole circuits when catching up a long history of strikes.
  // Lane centres are at most 8.9 m off the sampled path. The elevation
  // comes from the terrain under the lane, independent of the spline.
  const bounds=new T.Box3().setFromPoints(p).expandByScalar(9);
  bounds.min.y=-Infinity;bounds.max.y=Infinity;
  return {route,bounds};
}

// Glazing trim follows the rake and taper of each cabin. The two edges
// are measured at the belt and roof respectively, including the chamfers.
function cabin(face,P,paint,w,y,front,rear,W,Y,F,R,pillar,chamfer=0){
  const rubber=0x20272b;
  for(const k of sides){
    const post=(a,b,d,c)=>face(c,[P(k*w,y,a),P(k*w,y,a+d),P(k*W,Y,b+d),P(k*W,Y,b)]);
    post(front,F,.065,paint);
    post(rear-.1,R-.1,.1,paint);
    if(pillar!==null){
      post(pillar,pillar,.117,rubber);
      post(rear-.43,R-.28,.036,rubber);
    }
    face(rubber,[P(k*w,y,front),P(k*w,y,rear),
      P(k*(w-.005),y+.032,rear-.02),P(k*(w-.005),y+.032,front+.05)]);
    // Two swept wipers resting just above the scuttle.
    const blade=(x,t)=>P(x,y+(Y-y)*t,front+(F-front)*t-chamfer-.012);
    const u=k*w*.4;
    face(rubber,[blade(u-.308,.067),blade(u+.31,.103),blade(u+.31,.13),blade(u-.308,.094)]);
  }
}

// The street batch keeps parked cars in their individual damage ranges.
// Preserve the entire parking frame, including pitch and bank on hills.
export function parkedCar({face},P,paint,car){
  const [x,y,z]=P(0,0,0),[a,b,c]=P(1,0,0),[u,v,w]=P(0,0,1);
  car.parkingFrame=new T.Matrix4().set(a-x,0,u-x,x, b-y,1,v-y,y, c-z,0,w-z,z, 0,0,0,1);
  car.paint=paint;
  const trim=Math.imul(Math.round(x*11),317)^Math.imul(Math.round(z*17),991);
  const wagon=(paint&3)===1,hatch=(paint&3)===2,fastback=(paint&3)===3;
  const aft=wagon?1.87:hatch?1.76:fastback?1.72:1.55;
  const tip=wagon?1.69:hatch?1.4:fastback?.78:.98;
  const roofPaint=trim&4?paint:0x363d42,alloy=trim&2?0xb7bfc0:0x838d92;
  const dark=0x22272c,rubber=0x161a1e;
  const rect=(w,y,a,b)=>[P(-w,y,a),P(w,y,a),P(w,y,b),P(-w,y,b)];
  const ring=(w,y,a,b,r)=>[
    P(-w+r,y,a),P(w-r,y,a),P(w,y,a+r),P(w,y,b-r),
    P(w-r,y,b),P(-w+r,y,b),P(-w,y,b-r),P(-w,y,a+r)
  ];
  function band(a,b,c,kind){
    for(let i=0;i<8;i++){
      const j=(i+1)%8,post=kind===8&&i%2;
      face(post?paint:c,[a[i],a[j],b[j],b[i]],post?7:kind);
    }
  }
  function cap(r,c){
    face(c,[r[0],r[1],r[4],r[5]],7);
    face(c,[r[1],r[2],r[3],r[4]],7);
    face(c,[r[5],r[6],r[7],r[0]],7);
  }
  // Stepped valance, corner returns and highlights at the shoulder.
  face(0x353432,rect(1,.024,-2.19,2.21));
  const bumper=ring(.88,.3,-2.14,2.14,.15),belt=ring(.91,.71,-2.1,2.1,.15);
  const deck=ring(.865,.83,-2.02,2.02,.15);
  band(ring(.809,.15,-2.04,2.04,.15),bumper,dark,0);
  band(bumper,belt,paint,7);band(belt,deck,paint,7);cap(deck,paint);
  const cowl=ring(.85,.83,-1.22,aft,.1),roof=ring(.72,1.41,-.52,tip,.1);
  const lid=ring(.664,1.466,-.427,tip-.084,.08);
  band(cowl,roof,trim&8?0x203645:0x16252f,8);
  band(roof,lid,roofPaint,7);cap(lid,roofPaint);
  cabin(face,P,paint,.858,.83,-1.12,aft-.1,.728,1.41,-.42,tip-.1,.22,.1);

  // Roof options read from above. A dark surround separates the glass
  // from the paint, even on the plain-colour city frontage material.
  if(trim&1||fastback){
    const end=trim&16?tip-.23:.31;
    face(rubber,rect(.527,1.471,-.346,end));
    face(0x354b59,rect(.487,1.476,-.307,end>.7?.29:end-.04),8);
    if(end>.7)face(0x354b59,rect(.487,1.476,.375,end-.04),8);
  }
  if(wagon){
    for(const v of [-.23,1.29]){
      face(dark,[P(-.62,1.51,v),P(.62,1.51,v),P(.62,1.55,v),P(-.62,1.55,v)]);
      face(alloy,rect(.62,1.55,v,v+.065));
    }
  }
  if(hatch||wagon){
    face(roofPaint,rect(.626,1.462,tip-.081,tip+.105),7);
    face(dark,[P(-.626,1.415,tip+.105),P(.626,1.415,tip+.105),
      P(.626,1.462,tip+.105),P(-.626,1.462,tip+.105)]);
    face(0x97211b,[P(-.24,1.42,tip+.114),P(.24,1.42,tip+.114),
      P(.24,1.452,tip+.114),P(-.24,1.452,tip+.114)]);
  }
  const back=(u,t)=>P(u,.83+t*.58,aft+t*(tip-aft)+.01);
  for(const t of [.21,.39,.57,.75]){
    face(0x425059,[back(-.56,t),back(.56,t),back(.56,t+.021),back(-.56,t+.021)]);
  }
  if(hatch||wagon)face(rubber,[back(-.52,.147),back(.07,.074),back(.07,.12),back(-.52,.193)]);

  for(const k of sides){
    face(dark,[P(k*.594,1.475,-.402),P(k*.62,1.475,-.402),
      P(k*.62,1.475,tip-.131),P(k*.594,1.475,tip-.131)]);
    if(wagon)face(dark,[P(.59*k,1.466,-.405),P(.59*k,1.466,1.55),P(.59*k,1.54,1.5),P(.59*k,1.54,-.36)]);
    for(const v of [-1.39,1.38]){
      // A dark inset wheel remains behind each close-up rim.
      const point=(h,d)=>P(k*.918,h,v+d);
      face(rubber,[point(0,-.13),point(0,.13),point(.33,.32),point(.33,-.32)]);
      face(rubber,[point(.33,-.32),point(.33,.32),point(.66,.13),point(.66,-.13)]);
    }
  }
}

// Instance the same fittings on all four profiles. White panels use
// surface 7 to pick up the registered car's paint in the street shader.
export function parkedTrim({face}){
  const dark=0x22272c,rubber=0x161a1e,paint=0xffffff,alloy=0xadb5b7;
  const P=(u,h,v)=>[u,h,v];
  // Follow the rake of each bumper. Wrap lamps around the chamfers.
  const fascia=(k,u,y,w,h,c,depth=.008)=>{
    const edge=(a,b)=>P(a,b,k*(2.14-(b-.3)*.04/.41+depth));
    face(c,[edge(u-w,y),edge(u+w,y),edge(u+w,y+h),edge(u-w,y+h)]);
  };
  fascia(-1,0,.365,.387,.329,rubber);
  for(const y of [.535,.593,.651])fascia(-1,0,y,.37,.022,alloy,.016);
  fascia(1,0,.402,.365,.215,dark);
  for(const k of sides){
    const plate=k<0?.393:.441;
    fascia(k,0,.318,.675,.032,dark);
    fascia(k,0,plate,.232,.122,0xd5d6cd,.022);
    for(const u of [-.123,-.04,.043,.126])fascia(k,u,plate+.034,.024,.059,0x555b5e,.03);
    for(const i of sides){
      const lamp=k>0?0xb12c24:0xbcc5c3;
      fascia(k,.582*i,.487,.164,.197,lamp);
      fascia(k,.582*i,.596,.152,.052,k>0?0xec5032:0xe4eadf,.017);
      const corner=(s,t)=>P(i*(.746+.014*t+.15*s),.487+t*.197,k*(2.13-.019*t-.15*s));
      face(lamp,[corner(0,0),corner(1,0),corner(1,1),corner(0,1)]);
      fascia(k,.573*i,.384,.077,.057,k>0?0x8d2721:0xcb8c38);
    }
    // Bonnet folds and the dark scuttle below the windscreen.
    face(0x41474c,[P(k*.47,.838,-1.993),P(k*.487,.838,-1.993),
      P(k*.705,.838,-1.23),P(k*.685,.838,-1.23)]);
    face(dark,[P(k*.032,.84,-1.296),P(k*.684,.84,-1.296),
      P(k*.696,.84,-1.226),P(k*.032,.84,-1.226)]);
    const door=(a,b,y,h,c,depth=.008)=>{
      const edge=(v,t)=>P(k*(.88+depth+.03*(t-.3)/.41),t,v);
      face(c,[edge(a,y),edge(b,y),edge(b,y+h),edge(a,y+h)]);
    };
    door(-1.018,1.018,.306,.063,dark);
    door(-1.889,1.889,.674,.025,alloy);
    for(const a of [-.984,.254,.962])door(a,a+.018,.369,.305,0x393d41);
    for(const a of [.026,.732]){
      door(a-.02,a+.189,.565,.079,dark);
      door(a,a+.174,.59,.047,alloy,.017);
    }
    const mirror=(u,h,v)=>P(k*u,h,v);
    face(dark,[mirror(.827,.836,-.99),mirror(1,.871,-.94),mirror(1,.959,-.94),mirror(.827,.953,-.98)]);
    face(paint,[mirror(.827,.953,-.98),mirror(1,.959,-.94),mirror(.994,.959,-.835),mirror(.824,.953,-.84)],7);
    face(dark,[mirror(1,.871,-.94),mirror(.994,.88,-.835),mirror(.994,.959,-.835),mirror(1,.959,-.94)]);
    face(0x687f87,[mirror(.842,.876,-.844),mirror(.994,.88,-.835),mirror(.994,.959,-.835),mirror(.824,.953,-.84)],8);
    for(const axle of [-1.39,1.38]){
      const edge=(u,h,v)=>P(k*u,h,axle+v);
      // The lower arc reaches the surveyed grade, even on banked drives.
      // A shallow rolled arch meets the tread above the axle.
      const hub=edge(.945,.33,0);
      for(let i=0;i<8;i++){
        const [a,b]=tyreProfile[i],[c,d]=tyreProfile[(i+1)%8];
        const left=edge(.929,.33+a,b),right=edge(.929,.33+c,d);
        const r=edge(.935,.33+a*.55,b*.55),s=edge(.935,.33+c*.55,d*.55);
        if(i)face(rubber,[left,right,edge(.739,.33+c,d),edge(.739,.33+a,b)]);
        if(i>=3&&i<=5)face(dark,[left,right,
          edge(.914,.33+c*1.153,d*1.153),edge(.914,.33+a*1.153,b*1.153)]);
        face(0x25272a,[left,right,s,r]);
        face(i%2?alloy:0x464e53,[r,s,hub]);
      }
      face(0xadada9,[edge(.949,.28,0),edge(.949,.33,.05),edge(.949,.38,0),edge(.949,.33,-.05)]);
    }
  }
}
const tyreProfile=[[-.33,-.137],[-.33,.137],[-.137,.33],[.137,.33],
  [.33,.137],[.33,-.137],[.137,-.33],[-.137,-.33]];

// At a distance the tyres cover just a few pixels. Keep their contact
// patches, the cabin silhouette, sunroof and lit clusters in the same
// locations as the close model, without sending the tread or door trim.
function distantTrim(face,x,z,sill,van){
  const white=0xffffff,glass=0x1f3344;
  for(const side of sides)for(const end of sides){
    const axle=end*(z-.71);
    const edge=(h,v,d=.047)=>[side*(x+d),h,axle+v];
    face(0x171a1d,[edge(0,-.14),edge(0,.14),edge(.33,.33),edge(.33,-.33)]);
    face(0x23262a,[edge(.33,-.33),edge(.33,.33),edge(.66,.14),edge(.66,-.14)]);
    face(0x80878b,[edge(.16,0,.06),edge(.33,.17,.06),edge(.5,0,.06),edge(.33,-.17,.06)]);
    const u=side*.61;
    const light=(a,b)=>[u+a,sill+b,end*(z-.025)];
    face(end>0?0xce2116:0xffedc5,[light(-.188,-.269),light(.188,-.269),
      light(.188,-.145),light(-.188,-.145)],end>0?9:10);
  }
  const rect=(w,y,a,b)=>[[-w,y,a],[w,y,a],[w,y,b],[-w,y,b]];
  function shell(lower,upper,color,kind){
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face(color,[lower[i],lower[j],upper[j],upper[i]],kind);
    }
    face(white,upper,7);
  }
  shell(rect(x-.055,sill,van?-2.43:-1.29,van?-.53:1.78),
    rect(x-.19,van?2.14:1.52,van?-1.82:-.48,van?-.6:1.09),glass,8);
  for(const end of sides){
    const w=x-.216;
    face(0x181d22,[[-w,.155,end*(z-.1)],[w,.155,end*(z-.1)],[w,.31,end*z],[-w,.31,end*z]]);
  }
  face(0x181d22,[[-.385,.39,-z],[.385,.39,-z],[.385,sill-.12,-z+.04],[-.385,sill-.12,-z+.04]]);
  if(van){
    shell(rect(1,sill,-.64,z-.104),rect(.96,2.3,-.56,z-.16),white,7);
    for(const s of sides){
      const rear=(u,y)=>[s*u,y,z-.09];
      face(glass,[rear(.09,1.4),rear(.82,1.4),rear(.82,2),rear(.09,2)],8);
      const flank=(v,y)=>[s*1.005,y,v];
      face(0x2f4857,[flank(1,1.04),flank(2.46,2.04),flank(2.46,2.13),flank(1,1.13)]);
    }
  }else face(0x273846,rect(.49,1.527,-.38,.26),8);
}

// Give the close tyre a rounded shoulder, a turned rim and recessed spokes.
function wheels(face,x,z,van){
  const n=20,step=2*Math.PI/n;
  for(const side of sides)for(const end of sides){
    const axle=end*(z-.71);
    const point=(r,i,depth=.047)=>[side*(x+depth),.329+r*Math.sin(step*i),axle+r*Math.cos(step*i)];
    const band=(i,r,d,R,D,c,kind=0)=>face(c,[point(r,i,d),point(r,i+1,d),point(R,i+1,D),point(R,i,D)],kind);
    for(let i=0;i<n;i++){
      band(i,.33,-.135,.33,.023,0x131518);
      band(i,.33,.023,.303,.053,0x1b1f21);
      band(i,.303,.053,.211,.049,0x25272a);
      band(i,.211,.049,.185,.062,0xabb0b5);
      face(0x373e43,[point(.185,i,.062),point(.185,i+1,.062),point(0,0,.021)]);
      if(i<n/2){
        // Follow the bodywork down to the sill on either side of the arch.
        band(i,.338,.051,.372,.046,0x161a1d);
        band(i,.372,.046,.402,-.011,van?0x4c5055:0xffffff,van?0:7);
      }
    }
    const spokes=van?8:5;
    for(let j=0;j<spokes;j++){
      const i=j*n/spokes;
      face(van?0x959ea3:0xcbd0d1,[point(.05,i-1,.079),point(.05,i+1,.079),
        point(.194,i+.5,.07),point(.194,i-.31,.07)]);
      face(0x656e75,[point(.05,i+1,.079),point(.194,i+.5,.07),
        point(.194,i+.76,.065),point(.05,i+1.2,.059)]);
      face(0x969fa4,[point(0,0,.087),point(.064,i,.079),point(.064,i+n/spokes,.079)]);
    }
    if(van){
      const flap=(u,h)=>[side*(x+u),h,axle+.389-.16*h];
      face(0x1e2123,[flap(-.18,.087),flap(.041,.087),flap(.041,.33),flap(-.18,.33)]);
    }
  }
}

// Small fittings share the car's material, including the sky reflections in
// the glass, body-coloured coachwork and the emissive portions of each lamp.
function fittings(face,solid,P,x,z,sill,van,endPanel){
  const dark=0x22282c,metal=0xb9c1c2,white=0xffffff;
  const hood=van?-2.43:-1.29;
  const flat=(y,a,b,u,v,c,kind=0)=>face(c,[P(a,y,u),P(b,y,u),P(b,y,v),P(a,y,v)],kind);
  // An inset intake at the base of the windscreen and two shallow stamped
  // creases along the bonnet catch light from above.
  flat(sill+.005,-.67,.67,hood-.095,hood,dark);
  for(let i=-7;i<=7;i++)flat(sill+.009,i*.083-.026,i*.083+.026,hood-.073,hood-.029,0x50565b);
  for(const s of sides){
    if(!van){
      const ridge=(u,h)=>[P(s*(.39+u),sill+h,-z+.232),P(s*(.58+u),sill+h,hood-.092)];
      const [a,b]=ridge(0,.004),[c,d]=ridge(.034,.028),[e,f]=ridge(.116,.004);
      face(white,[a,b,d,c],7);face(white,[c,d,f,e],7);
    }
    const start=van?-2.302:-1.15,stop=van?-.653:1.598;
    solid(P,s*(x-.056),sill+.006,(start+stop)*.5,.034,.023,stop-start,metal);
    const vent=van?-1.66:-.341;
    const trim=(u,t)=>P(s*(x-.042-.101*t),sill+(van?1.04:.58)*t,vent+u);
    face(dark,[trim(0,0),trim(.029,0),trim(.029,1),trim(0,1)]);
    // Indicator strip and painted shell on the forward face of each mirror.
    const mirror=van?-2.07:-.85;
    solid(P,s*(x+.055),sill+.105,mirror-.066,.271,.087,.07,white,7,white,0,7);
    solid(P,s*(x+.166),sill+.121,mirror-.09,.055,.022,.045,0xffaf3e,10);
    const corner=van?-1.546:-1.051;
    solid(P,s*(x+.004),sill-.226,corner,.024,.045,.111,0xf5ac43);
    for(const end of sides){
      const y=sill-.269;
      // Two lenses sit inside each housing. The red reflector wraps around
      // the tail corner and the amber reflector picks out the front.
      endPanel(end,s*.603,y,.022,.123,dark,0,.018);
      endPanel(end,s*.514,y+.025,.137,.062,end<0?0xfff8dd:0xff4024,end<0?10:9,.019);
      endPanel(end,s*.705,y+.025,.114,.058,end<0?0xd8e6e7:0xdd846f,0,.019);
      endPanel(end,s*.59,.391,.19,.034,end<0?0xc8d9db:0xa22d20);
      const returnLamp=(u,h)=>P(s*(x-.032+.032*u),sill-.149-h,end*(z-.155-.204*u));
      face(end<0?0xf5a239:0x9e201a,[returnLamp(0,0),returnLamp(1,0),returnLamp(1,.095),returnLamp(0,.095)]);
    }
  }
  endPanel(-1,0,sill-.207,.092,.064,metal,0,.024);
  endPanel(-1,0,sill-.189,.056,.025,dark,0,.031);
  for(const end of sides){
    const plate=end<0?.398:.513;
    endPanel(end,-.201,plate+.003,.046,.114,0x2f5591,0,.026);
    for(let j=0;j<6;j++){
      const u=-.135+.055*j+(j>1?.021:0);
      endPanel(end,u,plate+.026,.031,.067,dark,0,.028);
      endPanel(end,u+.004,plate+.043,.014,.028,0xdfded5,0,.034);
    }
  }
  // Recess the dark throat of the tailpipe just inside its rolled edge.
  const pipe=(i,r,d)=>P(.496+r*Math.cos(i*Math.PI/5),.216+r*Math.sin(i*Math.PI/5),z+d);
  for(let i=0;i<10;i++){
    const a=pipe(i,.061,.014),b=pipe(i+1,.061,.014);
    const c=pipe(i,.048,.014),d=pipe(i+1,.048,.014);
    face(0x696d70,[a,b,pipe(i+1,.061,-.108),pipe(i,.061,-.108)]);
    face(metal,[a,b,d,c]);
    face(0x141516,[c,d,pipe(0,0,-.01)]);
  }
  if(van){
    // The roof ribs run into a raised rear header above the split doors.
    for(const s of sides){
      solid(P,s*.16,2.296,1.4,.064,.038,2.11,0xa9afb2,0,white,0,7);
      solid(P,s*.37,2.296,1.06,.064,.038,2.79,0xa9afb2,0,white,0,7);
      solid(P,s*.44,2.2,z-.108,.124,.061,.057,0xbd2d17,9);
      solid(P,s*.093,1.14,z-.065,.081,.181,.059,dark);
      solid(P,s*.092,1.162,z-.033,.036,.14,.023,metal);
      solid(P,s*.816,.81,z-.018,.105,.176,.042,0xb1271a,9);
      // The two-tone diagonal delivery stripe crosses the sliding door
      // below the handle and rises onto the fixed rear quarter.
      const stripe=(a,b,c)=>{
        const edge=(v,h)=>P(s*1.016,h+.704*max(0,v-1.032),v);
        for(const [u,v] of [[-.45,.982],[1.04,2.466]])
          face(c,[edge(u,a),edge(v,a),edge(v,b),edge(u,b)]);
      };
      stripe(1.041,1.09,0x2f4857);
      stripe(1.104,1.128,0xd5812d);
      for(const v of [-.23,1.945])solid(P,s*1.018,.615,v,.021,.063,.13,0xeda434);
    }
    solid(P,0,2.173,z-.117,.391,.041,.069,0xf3381d,9);
    // A flush ventilation hatch between the forward roof channels.
    solid(P,0,2.299,-.06,.626,.045,.682,0x78828a,0,dark);
    for(let i=-4;i<=4;i++){
      const v=i*.063-.06;
      face(metal,[P(-.267,2.344,v),P(.267,2.344,v),P(.267,2.367,v+.043),P(-.267,2.367,v+.043)]);
    }
  }else{
    for(const s of sides){
      flat(1.525,s*.602,s*.63,-.431,1.014,0x535d61);
      flat(1.525,s*.495,s*.531,-.398,.277,dark);
      flat(1.525,-.527,.527,s*.335-.061,s*.335-.032,dark);
    }
    const rear=(u,t)=>P(u,sill+.58*t,1.789-.6*t);
    for(let i=1;i<9;i++){
      const t=i/10,w=.707-.096*t;
      face(0x605652,[rear(-w,t),rear(w,t),rear(w,t+.011),rear(-w,t+.011)]);
    }
    face(0xcf261a,[rear(-.22,.84),rear(.22,.84),rear(.22,.914),rear(-.22,.914)],9);
    solid(P,0,sill+.001,1.984,1.39,.039,.085,white,7,white,0,7);
    for(const s of sides)face(0x363e44,[P(s*.031,1.52,.695),P(s*.031,1.52,.913),P(0,1.619,.858)]);
  }
}

// Far trim, common body and close fittings are contiguous ranges within
// one immutable index. Either range takes a single draw for the whole class.
export function chassis(batch,van=false){
  const g=batch(),{face,solid}=g,white=0xffffff,black=0x181d22;
  const x=van?1.01:.91,z=van?2.76:2.21,sill=van?1.04:.87;
  const P=(...p)=>p;
  distantTrim(face,x,z,sill,van);
  const closeStart=g.cursor;
  const ring=(w,y,a,b,r)=>[
    [-w+r,y,a],[w-r,y,a],[w,y,a+r],[w,y,b-r],
    [w-r,y,b],[-w+r,y,b],[-w,y,b-r],[-w,y,a+r]
  ];
  function strip(a,b,color,kind){
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      const post=kind===8&&i%2;
      face(post?white:color,[a[i],a[j],b[j],b[i]],post?7:kind);
    }
  }
  function cap(r){
    face(white,[r[0],r[1],r[4],r[5]],7);
    face(white,[r[1],r[2],r[3],r[4]],7);
    face(white,[r[5],r[6],r[7],r[0]],7);
  }
  // Dark contact under the axles, at the road plane used by the tyres.
  face(0x232527,[[-x,.025,-z+.08],[x,.025,-z+.08],[x,.025,z-.07],[-x,.025,z-.07]]);
  const valance=ring(x-.036,.31,-z,z,.18);
  const shoulder=ring(x,sill-.145,-z+.05,z-.04,.14);
  const bonnet=ring(x-.055,sill,-z+.21,z-.15,.15);
  strip(valance,shoulder,white,7);strip(shoulder,bonnet,white,7);cap(bonnet);
  const far=g.cursor;
  strip(ring(x-.077,.155,-z+.1,z-.09,.15),valance,black,0);
  const cowl=ring(x-.055,sill,van?-2.43:-1.29,van?-.53:1.78,.112);
  const roof=ring(x-.156,van?2.08:1.45,van?-1.88:-.57,van?-.53:1.18,.102);
  strip(cowl,roof,0x1f3344,8);
  const rim=ring(x-.22,van?2.14:1.52,van?-1.82:-.48,van?-.6:1.09,.117);
  strip(roof,rim,white,7);cap(rim);
  cabin(face,P,white,x-.047,sill,van?-2.318:-1.178,van?-.642:1.668,
    x-.148,van?2.08:1.45,van?-1.778:-.468,van?-.632:1.078,van?null:.123,.112);
  if(!van)face(0x273846,[[-.49,1.527,-.38],[.49,1.527,-.38],[.49,1.527,.26],[-.49,1.527,.26]],8);
  if(van){
    const box=ring(1,2.21,-.64,z-.104,.09),top=ring(.92,2.3,-.56,z-.19,.09);
    strip(ring(1,sill-.03,-.64,z-.104,.09),box,white,7);
    strip(box,top,white,7);cap(top);
    // Split rear doors, window seals and the pressed channels in the roof.
    solid(P,0,.33,z-.094,.042,1.89,.038,black);
    for(const side of sides){
      solid(P,side*.456,1.4,z-.093,.733,.596,.042,0x263947,8);
      solid(P,side*.59,2.297,1.06,.07,.047,2.79,0xa7a9a6);
      solid(P,side*1.002,1.28,.86,.026,.083,2.73,0xb7bab9);
      // Sliding freight door, recessed pull and pressed upper panel.
      const skin=(a,b,y,h,c)=>face(c,[[side*1.007,y,a],[side*1.007,y,b],
        [side*1.007,y+h,b],[side*1.007,y+h,a]]);
      for(const a of [-.488,1.005])skin(a,a+.025,1.035,1.072,black);
      skin(-.46,1.01,2.084,.023,black);
      skin(-.37,.905,1.482,.506,0xd2d4d3);
      skin(-.398,-.191,1.128,.066,black);
      for(const h of [1.13,1.96])solid(P,side*.831,h,z-.073,.136,.09,.058,0x64686c);
    }
  }
  const endPanel=(end,u,y,w,h,color,kind=0,depth=.009)=>{
    const edge=(a,b)=>{
      const setback=end<0?.05:.04,top=end<0?.21:.15;
      const t=b-(sill-.145);
      const rake=t>0?setback+(top-setback)*t/.145:setback*(b-.31)/(sill-.455);
      return [a,b,end*(z-rake+depth)];
    };
    face(color,[edge(u-w/2,y),edge(u+w/2,y),edge(u+w/2,y+h),edge(u-w/2,y+h)],kind);
  };
  endPanel(-1,0,.39,.77,sill-.51,black);
  endPanel(1,0,.47,.65,.234,0x24262a);
  for(const end of sides){
    endPanel(end,0,end<0?.398:.513,.46,.12,0xdfded5,0,.021);
    endPanel(end,0,.323,1.396,.045,0x565960);
    if(end<0)for(const y of [.553,.61,.667])endPanel(end,0,y,.742,.018,0x777c81,0,.017);
    for(const side of sides){
      endPanel(end,side*.61,sill-.269,.375,.124,end>0?0xce2116:0xffedc5,end>0?9:10);
      endPanel(end,side*.61,sill-.145,.363,.042,end>0?0x801411:0xffae45);
    }
  }
  for(const side of sides){
    const seam=(a,b)=>face(0x383d40,[[side*(x-.018),.336,a],[side*(x-.018),.336,a+.019],
      [side*(x+.007),sill-.145,b+.019],[side*(x+.007),sill-.145,b]]);
    if(van){seam(-1.64,-1.61);seam(-.53,-.53);seam(1.005,1.005)}
    else{seam(-1.044,-1.012);seam(.147,.147);seam(1.081,1.34)}
    solid(P,side*(x-.01),sill*.47,0,.044,.059,z*1.39,black);
    solid(P,side*(x+.044),sill+.083,van?-2.07:-.85,.308,.136,.178,black);
    const glassZ=van?-1.975:-.755;
    face(0x748791,[[side*x,sill+.109,glassZ],[side*(x+.176),sill+.109,glassZ],
      [side*(x+.176),sill+.195,glassZ],[side*x,sill+.195,glassZ]],8);
    solid(P,side*x,sill-.198,van?-.88:.05,.037,.058,.22,0x7d8184);
    if(!van)solid(P,side*x,sill-.198,1.29,.037,.058,.22,0x7d8184);
  }
  wheels(face,x,z,van);
  fittings(face,solid,P,x,z,sill,van,endPanel);
  const geometry=g.geometry();
  geometry.userData.closeStart=closeStart;
  geometry.setDrawRange(0,far);
  return geometry;
}

// The visible prefix also contains the vehicles reserved for a second
// camera. Leave the unused capacity on the GPU untouched.
function upload(attribute,count){
  if(!count)return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,count*attribute.itemSize);
  attribute.needsUpdate=true;
}

function glows(scene,uniforms,count){
  const g=new T.BufferGeometry();
  const points=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  const tint=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',points);g.setAttribute('lamp',tint);
  const lights=new T.Points(g,new T.ShaderMaterial({
    uniforms,...lampBlend,
    vertexShader:`
      attribute vec3 lamp;
      varying vec3 light;
      uniform float gold,storm,fog,night;
      void main(){
        vec3 eye=cameraPosition-position;
        float r=length(eye);
        float stretch=clamp(dot(lamp.xy,eye.xz/max(1.,r)),0.,1.);
        bool signal=lamp.z>2.5,pole=lamp.z>1.5&&!signal;
        vec3 col=signal?vec3(1.,.29,.008):pole?vec3(1.,.608,.253):lamp.z<.5?vec3(1.,.035,.006):vec3(.92,.92,.79);
        float dusk=max(night,max(gold,storm));
        float brake=max(0.,-lamp.z);
        float on=pole?dusk*.56:(.11+.73*dusk+brake*1.6)*(.22+.78*stretch);
        if(signal)on=.65+1.4*stretch;
        light=col*on*exp(-r*fog)*(1.-smoothstep(1100.,1970.,r));
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        gl_PointSize=clamp(2240./r,3.,pole?18.:13.);
      }`,
    fragmentShader:`
      varying vec3 light;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=dot(p,p);
        gl_FragColor=vec4(light,(exp(-10.*d)*.43+exp(-93.*d))*(1.-smoothstep(.15,.25,d)));
        #include <colorspace_fragment>
      }`
  }));
  lights.name='Village lights';lights.frustumCulled=false;lights.renderOrder=5;scene.add(lights);
  let n=0;
  return {
    add(x,y,z,dx,dz,type){
      points.setXYZ(n,x,y,z);tint.setXYZ(n,dx,dz,type);n++;
    },
    finish(){
      lights.visible=n>0;g.setDrawRange(0,n);
      upload(points,n);upload(tint,n);n=0;
    }
  };
}

// A short, depth-tested beam draped over the ground ahead of each vehicle.
function lowBeams(scene,uniforms,count,ground){
  const g=new T.BufferGeometry(),coords=[],indices=[];
  for(let i=0;i<count;i++)for(let j=0;j<=5;j++){
    const p=i*12+2*j;
    coords.push(-1,j/5,1,j/5);
    if(j)indices.push(p-2,p-1,p,p,p-1,p+1);
  }
  const points=new T.BufferAttribute(new Float32Array(count*36),3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',points);
  g.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  g.setIndex(indices);
  const beams=new T.Mesh(g,new T.ShaderMaterial({
    uniforms,...lampBlend,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec2 coord;
      varying float gain;
      uniform float gold,storm,night;
      void main(){
        coord=uv;
        gain=max(night,max(gold,storm))*(1.-smoothstep(390.,680.,distance(cameraPosition,position)));
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying float gain;
      void main(){
        float spread=abs(coord.x);
        // The two hotspots converge as the cones widen. A shorter
        // cutoff on the driver's side keeps glare out of the other lane.
        float pair=1.-smoothstep(.04,.4,abs(spread-.61/(1.15+2.95*coord.y)));
        float reach=.78+.19*smoothstep(-.25,.18,coord.x);
        float lobe=exp(-2.45*coord.y)*(1.-smoothstep(.33,.92,spread));
        lobe*=1.-smoothstep(reach-.3,reach,coord.y);
        gl_FragColor=vec4(1.,.84,.56,gain*lobe*(.086+.16*pair*(1.-coord.y)));
        #include <colorspace_fragment>
      }`
  }));
  beams.name='Low beams';beams.renderOrder=4;beams.frustumCulled=false;scene.add(beams);
  let n=0;
  return {
    add(x,z,fx,fz,len,bypass){
      for(let j=0;j<=5;j++)for(const side of sides){
        const width=(1.15+.59*j)*side,d=len+3.75*j;
        const px=x+fx*d-fz*width,pz=z+fz*d+fx*width;
        points.setXYZ(n++,px,bypass?deckHeight(px,pz,ground)+.08:ground(px,pz)+.24,pz);
      }
    },
    finish(){
      beams.visible=!!n;g.setDrawRange(0,n/12*30);upload(points,n);n=0;
    }
  };
}

export function createTraffic(scene,ground,uniforms,roads,lanes,curve,batch,mat,poles,damage,portals=[]){
  let seed=89532;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const paint=[0x9f3021,0xd5d5d3,0x37393b,0x354a54,0x737f82,0xbebbb5,0x534944,0xe9e4de,
    0x2d495e,0x794e32,0x7d848c,0x31423a,0x9dadaf,0xc08635,0x6d303c,0x394053,
    0x292a2e,0xa3b8c2,0x1c5963,0x6e715c,0xd05633,0x275690,0xa29586,0xcccdc8];
  const commercial=[0xe4e6e1,0xa9b5be,0xe2b651,0xcccdc2,0x79a3a8,0xb9523b];
  const vehicles=[];
  // Use the actual planes of the tunnel mouths. The road tiles stop at
  // the last complete station, several metres outside the runway mask.
  const entrances=portals.map(({pair:[a,b],side})=>({
    x:(a[0]+b[0])*.5,z:(a[1]+b[1])*.5,
    dx:side*(b[0]-a[0])/19.26,dz:side*(b[1]-a[1])/19.26
  }));
  function underground(x,z){
    if(!belowRunway(x,z,26))return false;
    if(belowRunway(x,z,3))return true;
    for(const q of entrances){
      const u=x-q.x,v=z-q.z,d=u*q.dz-v*q.dx;
      if(d>=0&&d<30&&abs(u*q.dx+v*q.dz)<9.64)return true;
    }
    return false;
  }
  function loop(segments,speed,count,offset,bypass=false,outerArc=false){
    const {route,bounds}=circuit(segments,curve,speed);
    const surface=({x,z})=>bypass&&x>2606?deckHeight(x,z,ground):ground(x,z)+(offset>2?.16:.115);
    for(const lane of sides)for(let i=0;i<count;i++){
      const van=rand()<.167;
      // Use the existing seed for van liveries. An extra random draw here
      // would shift every subsequent vehicle's timing and lane assignment.
      const color=new T.Color(van?commercial[(seed>>>9)%commercial.length]:paint[floor(rand()*paint.length)]);
      const v={route,lane,phase:(i+.67*rand())/count,color,van,offset:bypass&&i%2?8.9:offset,bypass,outerArc};
      const pose=(time,matrix,area)=>(!area||area.intersectsBox(bounds))&&place(v,time,matrix,area);
      v.body=van?damage.body('car',2.02,2.3,5.52,pose,surface):damage.body('car',1.82,1.52,4.42,pose,surface);
      vehicles.push(v);
    }
  }
  const r=(n,i,j)=>[roads[n],i,j],l=(n,i,j)=>[lanes[n],i,j];
  // Perimeter and north shore, market circuit, high pastures, eastern
  // residential loops and the two approaches to the harbour.
  loop([r(0,0,15),r(3,0,10),r(10,0,8),r(1,8,14),r(9,0,4),r(2,14,0)],16.1,28,3.62);
  loop([l(16,0,5),l(20,5,2),l(15,4,2)],10.1,6,1.45);
  loop([l(27,2,6),l(30,0,2)],9.85,3,1.45);
  loop([l(4,2,4),l(5,0,3),l(3,3,2),l(4,1,2)],8.6,3,1.43);
  loop([l(37,1,5),l(38,2,0)],9.7,3,1.43);
  loop([l(41,1,6),l(43,3,4),l(42,5,0)],10.6,5,1.43);
  loop([l(48,2,5),l(49,6,3),l(51,3,0)],8.7,3,1.43);
  loop([l(56,0,3),l(55,1,4),l(53,6,3),l(52,4,1)],9.2,5,1.43);
  // Vesterport's waterfront and inland ring, and the Alder Valley farms.
  loop([r(13,1,5),r(14,9,4),l(66,0,3)],12.8,8,1.81,false,true);
  loop([l(63,1,6),r(14,8,7),l(64,5,0),r(14,2,1)],10.7,6,1.45);
  loop([r(15,0,7),l(74,5,0)],14.1,5,1.73);
  // The expressway reconnects to the perimeter road at both ends.
  // Sharing one clock keeps adjacent lanes staggered through the merges.
  // The perimeter spline is nonuniform even on its straight section.
  // Find the true meeting point so both lanes round the same junction.
  const north=roads[9],perimeter=curve(north);
  let lo=0,hi=1;
  for(let i=0;i<16;i++){
    const mid=(lo+hi)/2;
    if(perimeter.getPoint(mid).z<expressway[0][1])lo=mid;else hi=mid;
  }
  const join=(lo+hi)*.5*(north.length-1);
  loop([[expressway,0,expressway.length-1],r(8,1,0),r(2,11,14),r(9,4,join)],19.6,17,3.9,true);
  // Follow two nested blocks. Intermediate stations keep the spline on
  // the surveyed straightaways before the turn into each cross street.
  for(const city of cities){
    for(const [size,count] of [[120,8],[240,12]]){
      const way=[];
      for(const [x,z,dx,dz] of [[-1,-1,1,0],[1,-1,0,1],[1,1,-1,0],[-1,1,0,-1]]){
        for(let j=0;j<2*size;j+=12)way.push([city.x+x*size+dx*j,city.z+z*size+dz*j]);
      }
      way.push(way[0]);
      loop([[way,0,way.length-1]],size>120?12:9,count,size>120?2.4:3.2);
    }
  }
  const fleet=[false,true].map(van=>{
    const mesh=new T.InstancedMesh(chassis(batch,van),mat,vehicles.filter(v=>v.van===van).length);
    mesh.frustumCulled=false;mesh.name=van?'Delivery vans':'Road traffic';
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0,new T.Color());
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);return {mesh,prepare:vehicleView(mesh,4,210)};
  });
  const glow=glows(scene,uniforms,6*vehicles.length+poles.length);
  const beams=lowBeams(scene,uniforms,vehicles.length,ground);
  const deck=(x,z)=>deckHeight(x,z,ground);
  const p=V(),f=V(),right=V(),back=V(),up=V();
  const lights={signal:0,brake:0,bypass:false};
  function place(v,time,matrix,area){
    lights.brake=v.route(time,v.phase,v.lane,p,f,lights);
    const merge=v.bypass?max(0,min(1,(p.x-2606)/28)):0;
    // Airport drivers use the outside lane of the wide perimeter road.
    // The express loop exits into its own inner lane. Vesterport's two
    // routes likewise keep separate lanes on their shared southern arc.
    const offset=v.bypass?1.28+(v.offset-1.28)*merge:
      v.outerArc?v.offset+1.95*max(0,min(1,(p.z-4250)/80)):v.offset;
    const x=p.x-f.z*offset,z=p.z+f.x*offset;
    // Reject remote blasts before sampling the five road heights.
    if(area&&(x<area.min.x||x>area.max.x||z<area.min.z||z>area.max.z))return false;
    if(underground(x,z))return false;
    lights.bypass=merge>0;
    const grade=lights.bypass?deck:ground,y=grade(x,z);
    if(y<1)return false;
    const front=grade(x+f.x*1.6,z+f.z*1.6),rear=grade(x-f.x*1.6,z-f.z*1.6);
    const bank=grade(x-f.z,z+f.x)-grade(x+f.z,z-f.x);
    right.set(-f.z,bank*.5,f.x).normalize();
    back.set(-f.x,(rear-front)/3.2,-f.z).normalize();
    up.crossVectors(back,right).normalize();right.crossVectors(up,back);
    const level=(lights.bypass?0:offset>2?.16:.115)+max(y-.08,min(y+.12,.5*(front+rear)));
    matrix.makeBasis(right,up,back).setPosition(x,level,z);
    p.set(x,y,z);
    return true;
  }
  return (camera,time)=>{
    const eye=camera.position,quality=uniforms.quality.value,dusk=max(uniforms.night?.value??0,uniforms.gold.value,uniforms.storm.value);
    const range=quality===0?1060:1950;
    for(const {mesh} of fleet)mesh.count=0;
    if(dusk>.035)for(const [x,y,z] of poles){
      if((eye.x-x)**2+(eye.z-z)**2+(eye.y-y)**2<range*range)glow.add(x,y,z,0,0,2);
    }
    for(const v of vehicles){
      const {body}=v;
      const matrix=body.matrix;
      body.ready=time<body.hit&&body.pose(time,matrix);
      if(!body.ready)continue;
      const {x,y,z}=p,level=matrix.elements[13],{signal,brake,bypass}=lights;
      const d=(x-eye.x)**2+(z-eye.z)**2+(y-eye.y)**2;
      if(d>range*range)continue;
      const {mesh}=fleet[v.van?1:0];
      mesh.setMatrixAt(mesh.count,matrix);mesh.setColorAt(mesh.count++,v.color);
      const len=v.van?2.76:2.21;
      // Use the replay clock and the existing phase for the relay. Only
      // add the two corner bulbs on the active side, in the same draw.
      if(signal&&d<480**2&&(floor(time*3+v.phase*13)&1))for(const sign of sides){
        const s=signal*.76,along=sign*len,h=v.van?.913:.743;
        glow.add(x+right.x*s-back.x*along+up.x*h,
          level+right.y*s-back.y*along+up.y*h,z+right.z*s-back.z*along+up.z*h,
          sign*f.x,sign*f.z,3);
      }
      if(d<(dusk>.04?range*range:950**2))for(const side of sides)for(const sign of sides){
        const s=side*.61,along=sign*(len+.06),h=v.van?.884:.7;
        glow.add(x+right.x*s-back.x*along+up.x*h,
          level+right.y*s-back.y*along+up.y*h,z+right.z*s-back.z*along+up.z*h,
          sign*f.x,sign*f.z,sign<0?-brake:1);
      }
      if(dusk>.04&&d<(quality===0?290:680)**2)beams.add(x,z,f.x,f.z,len,bypass);
    }
    for(const {mesh,prepare} of fleet){
      mesh.visible=mesh.count>0;
      if(mesh.visible){
        prepare(camera);
        upload(mesh.instanceColor,mesh.count);upload(mesh.instanceMatrix,mesh.count);
      }
    }
    glow.finish();beams.finish();
  };
}
