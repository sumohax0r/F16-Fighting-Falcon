import {cities} from './skyline-plan.js';
// Closed circuits sampled from the same splines as the road mesh. Time is
// integrated along the curve once, slowing both lanes before sharp corners.
import * as T from './three.module.js';
import {lampBlend} from './airborne.js';
import {belowRunway} from './roads.js';
import {expressway,deckHeight} from './gateway.js';
const {min,max,abs,hypot,floor}=Math;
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
  const a=V(),b=V();
  for(let i=0;i<n;i++){
    a.subVectors(p[i],p[(i+n-6)%n]).normalize();
    b.subVectors(p[(i+6)%n],p[i]).normalize();
    const velocity=speed/(1+2.48*(1-a.dot(b)));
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
  return (time,phase,lane,point,forward)=>{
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
    // Signed change of speed over ~10 metres lights only the slowing lane.
    return min(1,max(0,(lane*(brake(i)*(1-u)+brake(i+1)*u)-5)/39));
  };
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
// The tyre and hub relief on their sides is shaded in the shared material.
export function parkedCar({face},P,paint){
  const ring=(w,h,a,b)=>[P(-w,h,a),P(w,h,a),P(w,h,b),P(-w,h,b)];
  const base=ring(.87,.04,-2.14,2.14),belt=ring(.91,.83,-2.05,2.05);
  // Vary the silhouette without changing parking, hitboxes or lot seeds.
  const wagon=(paint&3)===1,hatch=(paint&3)===2;
  const aft=wagon?1.87:hatch?1.76:1.55,tip=wagon?1.69:hatch?1.4:.98;
  const cowl=ring(.88,.83,-1.22,aft),roof=ring(.73,1.47,-.52,tip);
  face(0x353432,ring(1,.024,-2.19,2.21));
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    face(paint,[base[i],base[j],belt[j],belt[i]],i%2?-5:7);
    face(0x182434,[cowl[i],cowl[j],roof[j],roof[i]],8);
  }
  face(paint,belt,7);face(paint,roof,7);
  cabin(face,P,paint,.887,.83,-1.22,aft,.737,1.47,-.52,tip,.22);
  if(!wagon)face(0x23333c,[P(-.51,1.476,-.36),P(.51,1.476,-.36),P(.51,1.476,.31),P(-.51,1.476,.31)],8);
  else{
    for(const v of [-.23,1.29]){
      face(0x373a3b,[P(-.62,1.51,v),P(.62,1.51,v),P(.62,1.55,v),P(-.62,1.55,v)]);
      face(0x616768,[P(-.62,1.55,v),P(.62,1.55,v),P(.62,1.55,v+.065),P(-.62,1.55,v+.065)]);
    }
    face(0x97211b,[P(-.25,1.39,1.725),P(.25,1.39,1.725),P(.25,1.44,1.711),P(-.25,1.44,1.711)]);
  }
  // Front air intake, grille bars and rear number plate recess.
  const fascia=(k,y,h,w,c,depth=.008)=>{
    const edge=(u,v)=>P(u,v,k*(2.14-(v-.04)*.09/.79+depth));
    face(c,[edge(-w,y),edge(w,y),edge(w,y+h),edge(-w,y+h)]);
  };
  fascia(-1,.38,.323,.398,0x151c21);
  fascia(-1,.622,.024,.387,0x83888a,.015);
  fascia(1,.416,.204,.37,0x363940);
  for(const k of sides){
    fascia(k,.185,.112,.843,0x252728);
    fascia(k,.45,.127,.234,0xd5d6cd,.019);
    // The lamp housings follow the rake of the body ends.
    for(const i of sides)face(k>0?0xb12c24:0xbcc5c3,[
      P(.41*i,.47,k*2.108),P(.806*i,.47,k*2.108),P(.806*i,.68,k*2.084),P(.41*i,.68,k*2.084)
    ]);
    const door=(a,b,y,h,c)=>{
      const edge=(v,t)=>P(k*(.878+.04*(t-.04)/.79),t,v);
      face(c,[edge(a,y),edge(b,y),edge(b,y+h),edge(a,y+h)]);
    };
    door(-1.018,1.018,.19,.078,0x343638);
    for(const a of [-.984,.254,.962])door(a,a+.018,.268,.547,0x393d41);
    for(const a of [.026,.732])door(a,a+.174,.701,.047,0xadada9);
    face(0x292e32,[P(k*.88,.833,-.98),P(k*1,.861,-.94),P(k*1,.947,-.88),P(k*.846,.926,-.91)]);
    face(0x505359,[P(k*.61,1.476,-.51),P(k*.639,1.476,-.51),P(k*.639,1.476,tip),P(k*.61,1.476,tip)]);
    if(wagon)face(0x3e4547,[P(.59*k,1.47,-.45),P(.59*k,1.47,1.55),P(.59*k,1.54,1.5),P(.59*k,1.54,-.4)]);
  }
}

// The moving fleet shares two instanced bodies. Each belt runs continuously
// over the corner chamfers, so paint picks up a highlight in a banked view.
export function chassis(batch,van=false){
  const {face,solid,geometry}=batch(),white=0xffffff,black=0x181d22;
  const x=van?1.01:.91,z=van?2.76:2.21,sill=van?1.04:.87;
  const P=(...p)=>p;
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
  strip(ring(x-.077,.155,-z+.1,z-.09,.15),valance,black,0);
  strip(valance,shoulder,white,7);strip(shoulder,bonnet,white,7);cap(bonnet);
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
      const wheel=end*(z-.71),tread=0x131518;
      const tyre=(r,k,offset=.047)=>[side*(x+offset),.329+r*Math.sin(k*Math.PI/5),wheel+r*Math.cos(k*Math.PI/5)];
      for(let j=0;j<10;j++){
        const a=tyre(.33,j),b=tyre(.33,j+1),c=tyre(.173,j),d=tyre(.173,j+1);
        face(tread,[a,b,tyre(.33,j+1,-.135),tyre(.33,j,-.135)]);
        face(0x23262a,[a,b,d,c]);
        face(j%2?0xabb0b4:0x555d61,[c,d,tyre(0,0)]);
      }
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
  return geometry();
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
      uniform float gold,storm,fog;
      void main(){
        vec3 eye=cameraPosition-position;
        float r=length(eye);
        float stretch=clamp(dot(lamp.xy,eye.xz/max(1.,r)),0.,1.);
        bool pole=lamp.z>1.5;
        vec3 col=pole?vec3(1.,.608,.253):lamp.z<.5?vec3(1.,.035,.006):vec3(.92,.92,.79);
        float dusk=max(gold,storm);
        float brake=max(0.,-lamp.z);
        float on=pole?dusk*.56:(.11+.73*dusk+brake*1.6)*(.22+.78*stretch);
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
      points.needsUpdate=tint.needsUpdate=true;n=0;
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
      uniform float gold,storm;
      void main(){
        coord=uv;
        gain=max(gold,storm)*(1.-smoothstep(390.,680.,distance(cameraPosition,position)));
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying float gain;
      void main(){
        float spread=abs(coord.x);
        float pair=1.-smoothstep(.03,.39,abs(spread-.52));
        float lobe=exp(-2.9*coord.y)*(1.-smoothstep(.33,.92,spread));
        gl_FragColor=vec4(1.,.84,.56,gain*lobe*(.092+.13*pair*(1.-coord.y)));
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
      beams.visible=!!n;g.setDrawRange(0,n/12*30);points.needsUpdate=true;n=0;
    }
  };
}

export function createTraffic(scene,ground,uniforms,roads,lanes,curve,batch,mat,poles,damage,portals=[]){
  let seed=89532;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const paint=[0x9f3021,0xd5d5d3,0x37393b,0x354a54,0x737f82,0xbebbb5,0x534944,0xe9e4de];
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
    const route=circuit(segments,curve,speed);
    const surface=({x,z})=>bypass&&x>2606?deckHeight(x,z,ground):ground(x,z)+(offset>2?.16:.115);
    for(const lane of sides)for(let i=0;i<count;i++){
      const van=rand()<.167;
      const color=new T.Color(van?0xd2d1c5:paint[floor(rand()*paint.length)]);
      const body=van?damage.body('car',2.02,2.3,5.52,surface):damage.body('car',1.82,1.52,4.42,surface);
      vehicles.push({body,route,lane,phase:(i+.67*rand())/count,color,van,offset:bypass&&i%2?8.9:offset,bypass,outerArc});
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
    const mesh=new T.InstancedMesh(chassis(batch,van),mat,vehicles.length);
    mesh.frustumCulled=false;mesh.name=van?'Delivery vans':'Road traffic';
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0,new T.Color());
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);return mesh;
  });
  const glow=glows(scene,uniforms,4*vehicles.length+poles.length);
  const beams=lowBeams(scene,uniforms,vehicles.length,ground);
  const deck=(x,z)=>deckHeight(x,z,ground);
  const p=V(),f=V(),right=V(),back=V(),up=V();
  return (camera,time)=>{
    const eye=camera.position,quality=uniforms.quality.value,dusk=max(uniforms.gold.value,uniforms.storm.value);
    const range=quality===0?1060:1950;
    for(const g of fleet)g.count=0;
    if(dusk>.035)for(const [x,y,z] of poles){
      if((eye.x-x)**2+(eye.z-z)**2+(eye.y-y)**2<range*range)glow.add(x,y,z,0,0,2);
    }
    for(const v of vehicles){
      const {body}=v;
      body.ready=false;
      if(time>=body.hit)continue;
      const brake=v.route(time,v.phase,v.lane,p,f);
      const merge=v.bypass?max(0,min(1,(p.x-2606)/28)):0;
      // Airport drivers use the outside lane of the wide perimeter road.
      // The express loop exits into its own inner lane. Vesterport's two
      // routes likewise keep separate lanes on their shared southern arc.
      const offset=v.bypass?1.28+(v.offset-1.28)*merge:
        v.outerArc?v.offset+1.95*max(0,min(1,(p.z-4250)/80)):v.offset;
      const x=p.x-f.z*offset,z=p.z+f.x*offset;
      if(underground(x,z))continue;
      const bypass=merge>0,grade=bypass?deck:ground,y=grade(x,z);
      const d=(x-eye.x)**2+(z-eye.z)**2+(y-eye.y)**2;
      if(y<1)continue;
      const front=grade(x+f.x*1.6,z+f.z*1.6),rear=grade(x-f.x*1.6,z-f.z*1.6);
      const bank=grade(x-f.z,z+f.x)-grade(x+f.z,z-f.x);
      right.set(-f.z,bank*.5,f.x).normalize();
      back.set(-f.x,(rear-front)/3.2,-f.z).normalize();
      up.crossVectors(back,right).normalize();right.crossVectors(up,back);
      const level=(bypass?0:offset>2?.16:.115)+max(y-.08,min(y+.12,.5*(front+rear)));
      const matrix=body.matrix.makeBasis(right,up,back).setPosition(x,level,z);
      body.ready=true;
      if(d>range*range)continue;
      const mesh=fleet[v.van?1:0];
      mesh.setMatrixAt(mesh.count,matrix);mesh.setColorAt(mesh.count++,v.color);
      const len=v.van?2.76:2.21;
      if(d<(dusk>.04?range*range:950**2))for(const side of sides)for(const sign of sides){
        const s=side*.61,along=sign*(len+.06),h=v.van?.884:.7;
        glow.add(x+right.x*s-back.x*along+up.x*h,
          level+right.y*s-back.y*along+up.y*h,z+right.z*s-back.z*along+up.z*h,
          sign*f.x,sign*f.z,sign<0?-brake:1);
      }
      if(dusk>.04&&d<(quality===0?290:680)**2)beams.add(x,z,f.x,f.z,len,bypass);
    }
    for(const g of fleet){
      g.visible=g.count>0;g.instanceColor.needsUpdate=g.instanceMatrix.needsUpdate=true;
    }
    glow.finish();beams.finish();
  };
}
