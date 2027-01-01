import * as T from './three.module.js';
import {lampBlend} from './airborne.js';
import {lighthouseLots} from './vessels.js';
import {shipSolid,coastalSolids,routes,berths,ferryPose,ferryHull,hullStations,channel,gantries,pierRows,containerTiers,
  lighthouseSites,windSites,rotorAngle,turbineHit,turbineDown} from './vessels.js';
import {onStrike as windStrike} from './worldDamage.js';
import {breakable} from './shipwreck.js';
import {settlements} from './settlements.js';
import {expressway} from './gateway.js';
import {roads,lanes,roadCurve,belowRunway,tracks,streetPlan} from './roads.js';
export {roads};
import {span} from './landmarks.js';
import {ferryEquipment,workboatEquipment,containerDoors,shedEquipment,quayEquipment,
  gantryEquipment,lanternEquipment,turbineEquipment} from './coast-detail.js';
export {landmarks} from './landmarks.js';

const V=(...a)=>new T.Vector3(...a);
const tau=2*Math.PI;
const up=V(0,1,0);
const white=0xdededa, red=0xbd322c, slate=0x484d50, glass=0x264056, cream=0xc7bca7;
const cube=new T.BoxGeometry(1,1,1);

// Bake each group of static parts into one mesh. At low altitude, colour
// changes on the sides of the ferries and piers add a sense of scale.
function parts(){
  const pos=[],rgb=[];
  const p=V(),col=new T.Color();
  function add(geometry,x,y,z,c,sx=1,sy=1,sz=1,q=null){
    const {position}=geometry.attributes;
    col.setHex(c);
    for(let i=0;i<geometry.index.count;i++){
      p.fromBufferAttribute(position,geometry.index.getX(i));
      p.set(p.x*sx,p.y*sy,p.z*sz);
      if(q)p.applyQuaternion(q);
      pos.push(p.x+x,p.y+y,p.z+z);
      rgb.push(col.r,col.g,col.b);
    }
  }
  function box(x,y,z,sx,sy,sz,c,angle=0){
    add(cube,x,y,z,c,sx,sy,sz,angle?new T.Quaternion().setFromAxisAngle(up,angle):null);
  }
  function pole(x,y,z,bottom,top,h,c,n=10){
    add(new T.CylinderGeometry(top,bottom,h,n),x,y+h*.5,z,c);
  }
  function beam(a,b,w,d,c){
    const v=b.clone().sub(a),l=v.length();
    const rot=new T.Quaternion().setFromUnitVectors(up,v.normalize());
    add(cube,(a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5,c,w,l,d,rot);
  }
  function triangle(a,b,c,color){
    col.setHex(color);
    for(const v of [a,b,c]){
      pos.push(...v);
      rgb.push(col.r,col.g,col.b);
    }
  }
  function quad(a,b,c,d,color){
    triangle(a,b,c,color);triangle(a,c,d,color);
  }
  // Flush deck and roof details only need their exposed face.
  function plate(x,y,z,w,d,color){
    const l=x-w/2,r=x+w/2,u=z-d/2,v=z+d/2;
    quad([l,y,u],[l,y,v],[r,y,v],[r,y,u],color);
  }
  // The tail is a second draw range, sharing the same material and
  // buffers. A close pass and a distant pass still each cost one draw.
  function geometry(detail){
    const g=new T.BufferGeometry();
    function attribute(main,tail){
      const data=new Float32Array(main.length+(tail?.length??0));
      data.set(main);
      if(tail)data.set(tail,main.length);
      return new T.BufferAttribute(data,3);
    }
    g.setAttribute('position',attribute(pos,detail?.pos));
    g.setAttribute('color',attribute(rgb,detail?.rgb));
    if(detail)g.userData.silhouette=pos.length/3;
    g.computeVertexNormals();
    return g;
  }
  return {box,pole,beam,triangle,quad,plate,geometry,pos,rgb,get cursor(){return pos.length/3}};
}

function indexed(g){
  const n=g.attributes.position.count;
  const index=n>65535?new Uint32Array(n):new Uint16Array(n);
  for(let i=0;i<n;i++)index[i]=i;
  g.setIndex(new T.BufferAttribute(index,1));
  return g;
}

function detailScale(camera,tier){
  const zoom=Math.min(4,Math.max(1,camera.projectionMatrix.elements[5]*.69));
  return (.4+.15*tier)*zoom;
}

// Quays and lights have world-space bounds. Moving ferries share a
// buffer, so choose their ranges independently just before each draw.
function rangeDetail(mesh,reach,moving=false){
  const g=mesh.geometry;
  if(!moving)g.computeBoundingBox();
  const origin=V(),eye=V();
  const total=g.attributes.position.count;
  mesh.onBeforeRender=(_,scene,camera)=>{
    eye.setFromMatrixPosition(camera.matrixWorld);
    const scale=detailScale(camera,mesh.material.uniforms.fidelityTier.value);
    const distance=moving?origin.setFromMatrixPosition(mesh.matrixWorld).distanceTo(eye):
      g.boundingBox.distanceToPoint(eye);
    const close=distance<reach*scale;
    g.setDrawRange(0,close?total:g.userData.silhouette);
  };
}

function ferry(index){
  const {box,pole,quad,plate,geometry}=parts();
  const [navy,trim,deck]=[
    [0x1e394a,red,0x747574],[0x234741,0xdf9e38,0x6b7772],[0x5d2924,0x314653,0x78736b]
  ][index];
  const hull=ferryHull;
  for(const side of [-1,1]){
    for(let i=1;i<hull.length;i++){
      const [a,l]=hull[i-1],[b,r]=hull[i];
      const topA=8+Math.max(0,-a-49)*.14,topB=8+Math.max(0,-b-49)*.14;
      for(const [lo,hi,c] of [[-3,.53,0x742b23],[.53,1.12,0x1d262c],
        [1.12,6,navy],[6,7.1,trim],[7.1,8,white]]){
        const p=[l*side,lo,a],q=[r*side,lo,b];
        const s=[l*side,hi===8?topA:hi,a],t=[r*side,hi===8?topB:hi,b];
        if(side>0)quad(p,s,t,q,c);else quad(q,t,s,p,c);
      }
    }
  }
  for(let i=1;i<hull.length;i++){
    const [a,l]=hull[i-1],[b,r]=hull[i];
    const u=8+Math.max(0,-a-49)*.14,v=8+Math.max(0,-b-49)*.14;
    quad([-l,u,a],[-r,v,b],[r,v,b],[l,u,a],deck);
  }
  box(0,4,-69,1.2,13.5,.16,navy);
  box(0,4.6,62.8,16.7,7,.6,navy);
  box(0,11.8,3,19.8,8,87,white);
  // The inclined wreck cut opens both passenger saloons. Keep floors,
  // corridor partitions and roof supports in the hull so they tear with it.
  for(const y of [8.08,11.91]){
    box(0,y,-2,19.72,.28,12,slate);
    for(const s of [-1,1]){
      box(s*2.12,y+1.93,-2,.16,3.83,12,cream);
      for(const z of [-5.6,.4]){
        box(s*6.34,y+1.93,z,.31,3.83,.31,slate);
        box(s*5.92,y+3.62,z,7.45,.29,.34,slate);
      }
    }
  }
  // Bow and stern watertight doors at deck level, tinted salons above.
  // A single fascia shades the upper panes underneath the overhang.
  for(const end of [-1,1]){
    const z=3+end*43.5;
    const panel=(x,y,w,h,offset,c)=>{
      const front=z+end*offset,l=x-end*w*.5,r=x+end*w*.5;
      quad([l,y,front],[r,y,front],[r,y+h,front],[l,y+h,front],c);
    };
    panel(0,8,19.78,.54,.06,navy);
    panel(0,12.26,19.79,2.62,.05,0xa4aeb0);
    for(let i=-4;i<=4;i++){
      panel(i*2.1,12.56,1.83,1.85,.11,glass);
      if(Math.abs(i)>2)panel(i*2.1,9.57,1.74,1.32,.12,glass);
    }
    box(0,14.98,z+end*.27,19.83,.21,.66,cream);
    panel(0,8.05,8.2,3.85,.14,0x303b3e);
    for(const s of [-1,1]){
      panel(1.91*s,8.08,3.69,3.59,.19,0x687579);
      panel(1.91*s,10.07,2.72,.63,.24,glass);
      panel(1.91*s,8.35,3.66,.28,.24,0xe0b353);
      box(4.66*s,10.24,z+end*.19,.28,4.44,.43,cream);
    }
    plate(0,8.04,z+end*1.42,9.93,2.8,0x535757);
    plate(0,8.11,z+end*2.79,9.94,.19,0xd4ad58);
  }
  for(const s of [-1,1]){
    for(let i=0;i<22;i++)for(const y of [10,13.6]){
      const x=10*s,z=-36+3.72*i,a=z-1.43*s,b=z+1.43*s;
      quad([x,y-.71,a],[x,y+.71,a],[x,y+.71,b],[x,y-.71,b],glass);
    }
    box(10*s,8.6,3,.2,.6,86,navy);
    // Enclosed rescue launches hang outboard in paired davits. Only
    // model the visible side and lid, as the inner wall is flush.
    for(let i=0;i<4;i++){
      const center=i*14-14;
      const point=(r,y,d)=>[s*(9.91+r),y,center+d];
      const frames=[[-4.48,.06],[-3.2,1.51],[2.89,1.51],[4.36,.06]];
      for(let n=1;n<frames.length;n++){
        const [a,r]=frames[n-1],[b,t]=frames[n];
        const skin=(lo,hi,q,w,c)=>quad(point(r*q,lo,a),point(r*w,hi,a),point(t*w,hi,b),point(t*q,lo,b),c);
        skin(13.49,14.48,.31,1,0xb23916);
        skin(14.48,14.7,1,1,0xecdbb6);
        skin(14.7,15.75,1,.71,0xe96718);
        quad(point(0,15.75,a),point(r*.71,15.75,a),point(t*.71,15.75,b),point(0,15.75,b),0xf4801d);
      }
      for(const d of [-4.48,4.36])quad(point(0,13.49,d),point(.06,13.49,d),point(.06,15.75,d),point(0,15.75,d),0xe96718);
      for(const d of [-2.44,2.44]){
        box(s*10.47,16.04,center+d,2.38,.28,.31,white);
        box(s*10.69,15.83,center+d,.23,.28,.25,slate);
      }
      plate(10.34*s,15.8,center,.58,2.56,cream);
    }
    for(const x of [2,6.1]){
      box(x*s,18.86,25,3.6,1,10,slate);
      for(let i=0;i<5;i++)plate(x*s,19.42,21+i*2,3,1.25,0x969792);
    }
    // Foredeck windlasses and anchor chains, then the covered promenade.
    pole(s*4.4,8.18,-52,1.42,1.42,1.31,slate,7);
    box(s*4.4,8.22,-47,1.67,.51,9,cream);
    box(s*8.4,18,-13,.31,1.34,26,glass);
    for(let i=0;i<7;i++)box(s*8.59,18,-25+i*4,.22,1.5,.38,white);
    for(let i=0;i<4;i++){
      box(s*4.3,19.64,-22+i*6.2,5.2,.63,4.55,0xb4b7b8);
      plate(s*4.3,20.02,-22+i*6.2,4.3,3.74,glass);
    }
    pole(s*2.14,28,16,1.36,1.36,.81,0x222935,7);
    box(s*8,8.6,54,.42,1.2,13,white);
    box(s*4.5,8.52,54,3.7,1.1,8.8,0x72868c);
    for(let i=0;i<4;i++)plate(s*4.5,9.17,51+i*2.15,3.1,.87,white);
  }
  box(0,16,1,21,.9,84,cream);
  box(0,17.8,-19,16.8,3.1,41,white);
  box(0,19.4,-34,22.2,.8,13,white);
  // Splayed glass panels with chamfered forward corners. Lean the
  // glass outward at its head and carry the brow over the bridge wings.
  const wall=[[-9.86,-28],[-9.86,-37.26],[-7.86,-39.68],[7.86,-39.68],[9.86,-37.26],[9.86,-28]];
  const pane=(i,top)=>[wall[i][0]+(top?.46*Math.sign(wall[i][0]):0),top?22.04:19.78,wall[i][1]-(top?.4:0)];
  for(let j=0;j<wall.length;j++){
    const next=(j+1)%wall.length;
    quad(pane(j,0),pane(j,1),pane(next,1),pane(next,0),j===2?0x1b2b34:glass);
  }
  box(0,22.2,-34,22.5,.35,12.8,white);
  for(let i=-4;i<=4;i++){
    const x=i*1.96;
    quad([x-.082,19.77,-39.73],[x-.082,22.04,-40.14],[x+.082,22.04,-40.14],[x+.082,19.77,-39.73],cream);
  }
  box(0,17.4,24,16,2,26,white);
  // The stern lounge has an outside observation terrace. Keep the
  // working door apron below clear for the vehicle crew.
  plate(0,18.47,33.7,15.82,6.53,0x9d8972);
  box(0,19.38,36.84,15.64,.14,.17,cream);
  for(const x of [-7.7,-3.9,0,3.9,7.7])box(x,18.97,36.84,.16,1.1,.17,cream);
  for(const s of [-1,1]){
    box(7.67*s,19.35,33.53,.18,.16,6.6,cream);
    box(5.36*s,18.84,32.23,3.86,.6,.91,cream);
    box(5.36*s,19.34,31.89,3.86,.41,.26,cream);
    box(5.54*s,19.03,30.36,3.33,1.17,.45,slate);
  }
  box(0,21,16,8,9,9,navy);
  box(0,26,16,8.6,2,9.6,trim);
  box(0,27.5,16,8.8,1.12,9.9,slate);
  pole(0,22.2,-33,.56,.24,9,white);
  box(0,28,-33,6.9,.36,.5,white);
  box(0,31,-33,4.7,.36,.5,white);
  pole(0,8,53,.38,.16,15,slate);
  box(0,20.7,53,4,.28,.36,white);
  return geometry();
}

// Share one close-detail mesh across all sailings. Hairline details use
// single faces so the far hull and its fracture meshes stay inexpensive.
function ferryFittings(){
  const {box,beam,pole,plate,quad,triangle,geometry}=parts();
  const black=0x283237;
  for(const sign of [-1,1]){
    const S=(x,y,z)=>V(x*sign,y,z);
    // Outboard faces of trim and recessed panels.
    const strip=(x,y,z,h,d,color)=>{
      const a=z-sign*d*.5,b=z+sign*d*.5;
      quad([sign*x,y,a],[sign*x,y+h,a],[sign*x,y+h,b],[sign*x,y,b],color);
    };
    // Sloped lifeboat glazing follows the canopy taper. Lifting straps
    // wrap over the shoulder into the two davit heads.
    for(let i=0;i<4;i++){
      const center=i*14-14;
      const shoulder=(y,z)=>[sign*(11.44-.438*(y-14.7)/1.05),y,center+z];
      for(let pane=-2;pane<=2;pane++){
        const a=pane*.86-.35,b=a+.7;
        quad(shoulder(14.93,a),shoulder(15.48,a),shoulder(15.48,b),shoulder(14.93,b),glass);
      }
      for(const d of [-2.44,2.44]){
        beam(S(11.48,14.52,center+d),S(10.9,15.99,center+d),.12,.14,cream);
        beam(S(11.48,14.52,center+d),S(10.4,13.52,center+d),.12,.14,slate);
        box(sign*10.28,16.67,center+d,.29,.63,.32,slate);
        beam(S(10.28,16.94,center+d),S(11.56,16.13,center+d),.16,.18,white);
      }
      plate(sign*10.34,15.84,center,.4,2.12,slate);
      for(const d of [-.74,.74])plate(sign*10.34,15.87,center+d,.4,.17,white);
    }
    // Salon reveals, opening lights and a continuous rain gutter.
    for(let i=0;i<22;i++)for(const y of [10,13.6]){
      const z=-36+i*3.72;
      strip(10.03,y-.81,z,.14,3.11,slate);
      strip(10.03,y+.47,z,.15,2.85,0x618390);
      strip(10.05,y-.7,z,1.42,.12,cream);
    }
    box(sign*9.97,15.34,3,.22,.22,86.9,cream);
    // Recessed axial fans in the aft air-conditioning banks.
    for(const x of [2,6.1])for(let j=0;j<5;j++){
      const z=21+j*2;
      for(const offset of [-.74,.74]){
        const cx=x*sign+offset;
        const rim=(i,r,y)=>[cx+r*Math.sin(i*tau/10),y,z+r*Math.cos(i*tau/10)];
        for(let k=0;k<10;k++){
          triangle([cx,19.45,z],rim(k,.57,19.45),rim(k+1,.57,19.45),black);
          if(k%2===0)triangle([cx,19.49,z],rim(k,.5,19.49),rim(k+1,.46,19.49),0x607479);
        }
        plate(cx,19.52,z,.23,.23,cream);
      }
    }
    // Skylight glazing bars, roof access gangways and the ladder to
    // the bridge top. Stand the rungs off the angled rear glass.
    for(let j=0;j<4;j++){
      const z=-22+j*6.2;
      for(const d of [-1.04,0,1.04])plate(sign*(4.3+d),20.07,z,.11,3.74,cream);
      plate(sign*4.3,20.08,z,4.3,.12,cream);
    }
    plate(sign*7.5,19.39,-13,1.16,27,0x99948b);
    for(const x of [4.55,5.43]){
      box(sign*x,21.12,-27.35,.1,3.66,.1,slate);
      box(sign*x,22.26,-27.58,.1,.1,.52,slate);
    }
    for(let j=0;j<8;j++)box(sign*4.99,19.61+j*.39,-27.35,.92,.09,.09,slate);
    // Covered sun deck between the saloons. The canopy sits on two
    // trestles and leaves a continuous center walkway.
    for(const z of [3.1,9.65]){
      for(const x of [3,7.5])box(sign*x,17.76,z,.14,2.73,.14,cream);
      box(sign*5.25,19.04,z,4.9,.16,.21,slate);
    }
    for(const x of [3.56,6.94]){
      box(sign*x,16.81,6.38,.86,.75,4.92,0x987456);
      box(sign*x,17.47,6.38,.18,.63,4.92,cream);
    }
    box(sign*5.25,19.18,6.38,5.23,.14,7.39,white);
    for(let j=0;j<5;j++)plate(sign*(3.15+j*1.05),19.28,6.38,.54,7.37,0x487687);
    // Paired mooring bitts, capstan clutch and chain guides.
    for(const z of [-45,57]){
      const x=sign*(z<0?7.76:9.23);
      box(x,8.09,z,1.22,.22,2.99,slate);
      for(const d of [-.77,.77]){
        pole(x,8.19,z+d,.37,.32,.88,black,7);
        pole(x,9.07,z+d,.49,.49,.14,slate,7);
      }
    }
    pole(sign*4.4,9.49,-52,1.07,.88,.43,cream,9);
    pole(sign*4.4,9.92,-52,.42,.42,.22,black,8);
    for(const dx of [-.63,.63])box(sign*(4.4+dx),8.53,-47,.17,.22,7.84,slate);
    for(let j=0;j<9;j++)plate(sign*4.4,8.54,-50+j*.79,.65,.42,black);
    // Rubber hull fenders carried on two short chains along the flat
    // midbody. The polished rubbing strake runs beneath the windows.
    box(sign*11.77,5.89,8,.2,.27,68,slate);
    for(let j=0;j<7;j++){
      const z=-20.22+j*9.15;
      box(sign*11.84,4.43,z,.42,2.13,1.13,black);
      for(const d of [-.37,.37]){
        strip(12.07,3.54,z+d,1.81,.14,0x515453);
        beam(S(11.98,5.41,z+d),S(11.61,7.44,z+2*d),.13,.13,slate);
      }
    }
    // Observation terrace lifelines and rails around the sun deck.
    for(const [x,base,a,b] of [[7.67,18.4,30.25,36.81],[10.12,16.45,1.5,11.18]]){
      for(let j=0;j<=5;j++)box(sign*x,base+.48,a+(b-a)*j/5,.11,1.05,.11,cream);
      box(sign*x,base+.48,(a+b)/2,.08,.09,b-a,slate);
      if(base<18)box(sign*x,base+.98,(a+b)/2,.13,.13,b-a,cream);
    }
    // Continuous glazing beneath the stern terrace.
    strip(8.04,16.94,23.92,1,24.97,glass);
    for(let j=0;j<12;j++)strip(8.07,16.94,12.19+j*2.15,1,.17,cream);
    // Funnel intakes beneath weather hoods, annular exhaust lips and
    // a maintenance platform at the base of each casing.
    for(const z of [12.23,19.77])box(sign*4.08,22.01,z,.23,7,.2,slate);
    for(let j=0;j<6;j++){
      const y=19.31+j*1.22;
      box(sign*4.19,y,16,.4,.13,7.57,0x879394);
      strip(4.13,y-.68,16,.59,.21,cream);
    }
    pole(sign*2.14,28.8,16,1.48,1.48,.23,slate,12);
    pole(sign*2.14,29.03,16,1.17,1.17,.035,0x14191a,12);
    box(sign*4.88,18.49,16,1.86,.23,9.5,slate);
    for(let j=0;j<5;j++)plate(sign*4.88,18.63,12.28+j*1.86,1.52,1.52,0x899597);
    // Side shields and whip aerials on the bridge wings. Gussets
    // transfer the weight of the scanner arms into the mast.
    box(sign*10.33,22.73,-37,.15,.74,1.93,slate);
    box(sign*10.72,22.73,-36.1,.9,.74,.16,slate);
    pole(sign*8.65,22.36,-29.2,.37,.23,.73,slate,7);
    pole(sign*8.65,23.09,-29.2,.11,.04,3.39,white,5);
    for(const [y,x] of [[28,3.21],[31,2.17]]){
      beam(S(.18,y-1.36,-33),S(x-.36,y,-33),.17,.17,white);
      pole(sign*x,y+.17,-33,.21,.21,.33,slate,6);
      pole(sign*x,y+.5,-33,.15,.1,.41,red,6);
    }
    // Hydraulic rams and protected hinge blocks on the stern ramp.
    box(sign*7.19,4.54,63.27,.91,6.32,.46,slate);
    pole(sign*7.19,2.07,63.6,.29,.29,3.12,black,7);
    pole(sign*7.19,5.19,63.6,.17,.17,1.97,cream,7);
    for(const y of [2.07,7.16])box(sign*7.19,y,63.5,.8,.54,.84,0xbd903a);
    for(const x of [1.34,4.92]){
      box(sign*x,1.65,63.39,1.39,.54,.59,black);
      box(sign*x,1.65,63.72,.65,.37,.13,cream);
    }
    for(let j=0;j<7;j++){
      const x=sign*(.23+j*.85);
      quad([x,6.73,63.27],[x+sign*.4,6.73,63.27],[x+sign*.73,7.18,63.27],[x+sign*.33,7.18,63.27],0xe0bc5a);
    }
    // Two rails trace the sheer of the foredeck above the anchor gear.
    for(let i=1;i<=3;i++){
      const [a,l]=ferryHull[i-1],[b,r]=ferryHull[i];
      const u=8+Math.max(0,-a-49)*.14,v=8+Math.max(0,-b-49)*.14;
      for(const h of [.52,1.04])beam(S(l,u+h,a),S(r,v+h,b),.084,.084,cream);
      for(let j=0;j<3;j++){
        const x=l+(r-l)*j/3,y=u+(v-u)*j/3,z=a+(b-a)*j/3;
        box(x*sign,y+.49,z,.08,1.09,.08,cream);
      }
    }
    beam(S(4.4,9.53,-52),S(3.15,9.81,-59),.27,.32,black);
    pole(sign*3.15,9.29,-59,.64,.61,.58,black,7);
    // Life raft canisters, bridge lookouts, side running lights and
    // weather radar under the mast crossbar.
    for(let j=0;j<4;j++){
      const z=-35+j*2;
      pole(sign*5.52,22.38,z,.6,.56,.84,cream,7);
      plate(sign*5.52,23.25,z,.18,1.08,slate);
      for(const s of [-1,1]){
        box(sign*(5.52+s*.6),22.64,z,.12,.57,.15,slate);
        beam(S(5.52+s*.6,22.89,z),S(5.52+s*.025,23.26,z),.12,.14,slate);
      }
    }
    pole(sign*2.63,22.38,-33,.88,.88,.83,slate,8);
    pole(sign*2.63,23.21,-33,.98,.55,1.63,white,8);
    box(sign*10.73,22.64,-37,.65,.52,1.52,sign>0?0x36b882:0xe03525);
    for(let j=0;j<4;j++){
      const z=-36+2.5*j;
      beam(S(9.87,19.8,z),S(10.34,22,z-.4),.165,.16,white);
    }
    for(let j=0;j<11;j++){
      const z=-37.7+7.95*j;
      quad([sign*10.01,10.91,z],[sign*10.01,11.38,z],[sign*10.01,11.38,z+6.7],[sign*10.01,10.91,z+6.7],0xacb3b3);
    }
    // Aft loading door, chevrons and parking lines.
    box(3.26*sign,4.42,63.15,6.4,5.82,.18,0x404749);
    for(let j=0;j<6;j++)box(3.26*sign,2.2+j*.86,63.32,6.01,.13,.18,0x757a75);
    for(let j=0;j<5;j++)plate(1.85*sign,8.14,48+j*3,.21,1.8,0xe0bc5a);
    for(let j=0;j<6;j++){
      const x=sign*4.1,y=18.5+j*1.22;
      quad([x,y,12.3],[x,y+.79,12.3],[x,y+.79,19.72],[x,y,19.72],black);
    }
    // Side returns of the bridge brow, rigging and painted aft coamings.
    beam(S(2.81,22.39,-38.53),S(.18,30.88,-33),.078,.078,slate);
    beam(S(3.86,22.38,-28.54),S(.18,30.88,-33),.078,.078,slate);
    box(sign*7.34,8.48,59.84,.35,1.02,.35,slate);
    beam(S(7.34,8.99,59.84),S(.2,20.75,53),.082,.082,slate);
    for(let j=0;j<4;j++){
      const x=(1.05+j*2.03)*sign;
      quad([x-.83,17.23,-39.56],[x-.83,18.51,-39.56],[x+.83,18.51,-39.56],[x+.83,17.23,-39.56],glass);
    }
    for(let j=0;j<7;j++){
      const z=-21+j*9.15;
      quad([sign*11.74,4,z],[sign*11.74,5.1,z],[sign*11.74,5.1,z+1.57],[sign*11.74,4,z+1.57],0x111e24);
    }
  }
  // A slotted-array scanner on its mast-head pedestal.
  pole(0,31.16,-33,.41,.3,.6,slate,8);
  box(0,31.92,-33,4.62,.37,.54,white);
  box(0,31.91,-33.28,4.38,.18,.08,glass);
  const detail=parts();
  ferryEquipment(detail);
  return geometry(detail);
}

function lighthouses(terrain,sites,register){
  for(const [x,z] of sites){
    const batch=parts(),detail=parts(),{pole}=batch,{box,beam}=detail;
    const y=terrain(x,z)+3;
    pole(x,y-12,z,10,9,13,slate,12);
    pole(x,y+.78,z,9.2,8.97,.32,0x99988d,12);
    pole(x,y+1.1,z,6.58,5.8,.92,cream,14);
    for(let i=0;i<4;i++){
      pole(x,y+i*8,z,6-i*.6,5.4-i*.6,8,i%2?white:red,14);
      if(i) pole(x,y+i*8-.16,z,5.98-i*.6,5.83-i*.6,.32,0x8f8980,14);
    }
    // The service door opens onto the plinth, with a hood and two
    // recessed panels set into the jambs of the tapered wall.
    box(x,y+2.7,z+5.83,2.38,3.25,.77,cream);
    box(x,y+2.65,z+6.23,1.85,3.1,.11,0x274047);
    for(const h of [1.97,3.33])box(x,y+h,z+6.31,1.49,1.15,.08,0x43616a);
    box(x+.68,y+2.54,z+6.42,.28,.1,.19,0xd2a75c);
    box(x,y+4.33,z+6,2.77,.22,1.32,slate);
    for(let i=0;i<3;i++)box(x,y+1.18+i*.12,z+7.52-i*.4,2.6,.16+i*.24,.45,0xbcb6a6);
    for(const sign of [-1,1]){
      const post=x+sign*1.17;
      box(post,y+1.7,z+7.59,.1,1,.1,slate);
      box(post,y+1.94,z+6.68,.1,1,.1,slate);
      beam(V(post,y+2.16,z+7.75),V(post,y+2.48,z+6.53),.13,.13,slate);
    }
    // Chamfered corbel and iron gallery with knee braces under the walk.
    pole(x,y+29.84,z,3.8,4.4,1.2,cream,14);
    pole(x,y+31,z,5,5,1.4,slate,14);
    pole(x,y+32.21,z,5.12,5.12,.21,0x858984,14);
    pole(x,y+32,z,3.3,3.3,4,0xf3d897);
    pole(x,y+32.42,z,3.55,3.41,.66,0x3e4348);
    pole(x,y+35.74,z,3.45,3.98,.3,slate);
    pole(x,y+36,z,4,.4,2.5,red);
    pole(x,y+38.34,z,.7,.7,.37,slate);
    pole(x,y+38.71,z,.89,.28,.52,red);
    pole(x,y+38,z,.32,.08,4,slate);
    // Lantern framing and the outside gallery project a readable
    // silhouette even when the lamp is turned away.
    for(let j=0;j<10;j++){
      const a=j*tau/10,b=(j+1)*tau/10;
      const at=(t,r,h)=>V(x+r*Math.sin(t),y+h,z+r*Math.cos(t));
      beam(at(a,3.3,32.98),at(a,3.3,35.94),.22,.22,slate);
      // Louvered air intakes in the metal apron below the lantern glass.
      for(const h of [32.68,32.87]){
        beam(at(a+.13,3.42,h),at(b-.13,3.42,h),.1,.17,0x1d2629);
      }
      for(const h of [33.81,35.04])beam(at(a,3.34,h),at(b,3.34,h),.09,.09,slate);
      beam(at(a,4,36),at(a,.53,38.45),.11,.11,0x81281e);
      beam(at(a,3.65,29.36),at(a,4.78,31.06),.24,.24,slate);
      beam(at(a,4.75,32.4),at(a,4.75,33.6),.15,.15,slate);
      for(const h of [33,33.6])beam(at(a,4.75,h),at(b,4.75,h),.14,.14,slate);
    }
    for(const side of [-1,1])for(let i=1;i<4;i++){
      const face=x+side*(6-i*.6),mid=y+i*8;
      box(face,mid,z,.57,2.45,1.62,cream);
      box(face+.29*side,mid,z,.09,2,1.17,glass);
      box(face+.36*side,mid,z,.09,2,.1,white);
      box(face+.36*side,mid+.24,z,.09,.1,1.2,white);
      box(face+.12*side,mid-1.15,z,.85,.2,1.94,slate);
    }
    lanternEquipment(detail,x,y,z);
    register(indexed(batch.geometry(detail)));
  }
  // Channel markers share the lighthouse flash pass. Red port
  // cans and green starboard cones differ in shape as well as hue.
  const {pole,beam,geometry}=parts();
  for(const [x,z,side] of channel){
    const color=side<0?0xd32e24:0x12814a;
    pole(x,-1.63,z,.83,1.36,1.78,slate,8);
    pole(x,.15,z,1.36,1.36,.72,color,8);
    pole(x,.87,z,1.36,.73,.59,color,8);
    pole(x,1.46,z,.32,.23,2.48,white,6);
    for(const sign of [-1,1]){
      beam(V(x+.99*sign,.87,z),V(x+.2*sign,3.71,z),.13,.13,color);
      beam(V(x,.87,z+.99*sign),V(x,3.71,z+.2*sign),.13,.13,color);
    }
    pole(x,3.63,z,.72,side<0?.72:.11,1.13,color,7);
    pole(x,4.76,z,.21,.21,.32,white,6);
  }
  return geometry();
}

export function streetMap(){
  // Store distance to pavement instead of drawing floating geometry over
  // the terrain. All levels of detail read the same road boundaries.
  const w=2048,h=4096,pixels=new Uint8Array(2*w*h);
  const point=V();
  for(const line of [...roads,...lanes,expressway]){
    if(line===span)continue;
    const local=lanes.includes(line),track=tracks.includes(line);
    const spline=roadCurve(line);
    const n=Math.ceil(spline.getLength()*.5);
    for(let i=0;i<=n;i++){
      spline.getPointAt(i/n,point);
      if(belowRunway(point.x,point.z))continue;
      const x=(point.x+4100)/5-.5,z=(point.z+11800)/5-.5;
      for(let j=Math.floor(z)-4;j<=z+4;j++)for(let k=Math.floor(x)-4;k<=x+4;k++){
        const d=Math.sqrt((j-z)**2+(k-x)**2);
        pixels[2*(j*w+k)]=Math.max(pixels[2*(j*w+k)],255*(track?.62-.38*d:local?.75-.29*d:line===expressway?1-.19*d:1-.25*d));
      }
    }
  }
  const map=new T.DataTexture(pixels,w,h,T.RGFormat);
  map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

// A coaster unloading alongside the gantry and two shorter harbour craft.
// Hull stations run from bow to transom.
function alongside({box,beam,plate,quad,pole},x,z,length,width,height,color){
  const stations=hullStations;
  const point=(i,s,y)=>[x+stations[i][0]*length,y,z+s*stations[i][1]*width*.5];
  for(let i=1;i<stations.length;i++){
    for(const s of [-1,1]){
      const a=s<0?i:i-1,b=s<0?i-1:i;
      for(const [y,h,c] of [[-2,.45,red],[.45,height-.32,color],[height-.32,height,cream]])
        quad(point(a,s,y),point(b,s,y),point(b,s,h),point(a,s,h),c);
    }
    quad(point(i-1,-1,height),point(i-1,1,height),point(i,1,height),point(i,-1,height),0x696d69);
  }
  for(const s of [-1,1]){
    const i=s>0?stations.length-1:0;
    quad(point(i,s,-2),point(i,-s,-2),point(i,-s,height),point(i,s,height),color);
  }
  const large=length>50,b=large?x+length-12:x+length*.39,w=large?11:6;
  const h=height+(large?6:2.4);
  // Foredeck anchor chains lead from the hawse pipes to twin capstans.
  // Keep the painted draft scale on the parallel section of the hull.
  for(const s of [-1,1]){
    const az=z+s*width*.2,ax=x+length*.11;
    pole(ax,height,az,.48,.39,.21,slate,8);
    pole(ax,height+.2,az,.24,.24,.05,0x282f32,8);
    beam(V(ax,height+.23,az),V(x+length*.22,height+.66,az),.13,.14,0x303335);
    const side=z+s*(width*.5+.025);
    for(let i=0;i<6;i++){
      const l=x+length*.31,y=.64+i*.24,r=l+(i%2?.24:.51);
      quad([l,y,side],[r,y,side],[r,y+.09,side],[l,y+.09,side],white);
    }
    // Aft mooring bitts share a welded base and flared rope stops.
    const aft=x+length*.94,edge=z+s*width*.33;
    box(aft,height+.09,edge,1.72,.18,.76,slate);
    for(const dx of [-.45,.45]){
      pole(aft+dx,height+.16,edge,.21,.21,.54,slate,6);
      pole(aft+dx,height+.69,edge,.29,.29,.09,cream,6);
    }
  }
  box(b,(height+h)*.5,z,w,h-height,width*.67,white);
  box(b-.37,h+1.08,z,w*.93,2.22,width*.85,glass);
  box(b-.37,h+2.3,z,w*.98,.42,width*.91,white);
  for(const s of [-1,1]){
    box(b,h-1,z+s*width*.338,w*.8,.71,.17,glass);
    box(b-w*.465-.4,h+1,z+s*width*.22,.16,2.15,.28,white);
    beam(V(x+length*.24,height,z+s*width*.47),V(x+length*.24,height+1.1,z+s*width*.47),.43,.43,slate);
    for(let i=-2;i<=2;i++){
      const dx=b+w*.173*i;
      box(dx,h+1.13,z+s*width*.427,.12,2.14,.17,cream);
    }
    pole(b+s*w*.26,h+2.46,z+.19*width,.48,.35,1.04,cream,8);
    box(b,h+2.67,z+s*width*.415,.88,.44,.44,s>0?red:0x009953);
    const start=x+length*.22;
    box(start,height+.31,z+s*width*.2,.94,.6,.98,slate);
    pole(start,height+.6,z+s*width*.2,.52,.51,.41,cream,8);
  }
  box(b,h+5.2,z,.56,5.6,.56,cream);
  box(b,h+7.41,z,.86,.52,4.7,white);
  // Mast stays and roof radar, plus louvres on the funnel casing.
  for(const s of [-1,1]){
    beam(V(b,h+2.48,z+s*width*.32),V(b,h+6.9,z),.09,.09,slate);
    pole(b,h+7.65,z+s*2,.12,.1,.44,s>0?red:0x009953,6);
    const side=z+s*(width*.2+.025);
    for(let i=0;i<4;i++){
      const l=b+w*.61,r=b+w*.85,y=h-.21-i*.32;
      quad([l,y,side],[r,y,side],[r,y+.16,side],[l,y+.16,side],0x252d31);
    }
  }
  pole(b-w*.27,h+2.46,z,.4,.24,1.2,slate,8);
  box(b-w*.27,h+3.8,z,.45,.33,width*.38,white);
  box(b+w*.73,h-1,z,w*.32,h-height+2,width*.4,color);
  box(b+w*.73,h+1,z,w*.34,1.24,width*.43,slate);
  plate(x+length*.12,height+.08,z,length*.057,width*.44,cream);
  if(!large){
    // Stern towing winch, rubber belting and a safety orange A-frame.
    box(x+length*.72,height+.82,z,2.5,1.64,4.4,slate);
    for(const s of [-1,1]){
      box(x+length*.57,height-.9,z+s*width*.50,length*.59,.62,.64,0x24292d);
      beam(V(x+length*.73,height,z+s*3),V(x+length*.9,height+5,z+s*3),.54,.56,0xd27933);
      // Large cylindrical fenders on the working sides of each tug.
      for(let j=0;j<5;j++)pole(x+length*(.32+j*.12),height-2.1,z+s*width*.48,.58,.58,2.15,0x1d2428,7);
      beam(V(x+length*.72,height+1.6,z+s*1.2),V(x+length*.9,height+4.9,z+s*1.2),.13,.13,slate);
    }
    box(x+length*.9,height+5,z,.62,.61,6.52,0xd27933);
    // Exposed tow drum with cheeks, sheaves and a centre fairlead.
    const drum=x+length*.72;
    for(const s of [-1,1]){
      box(drum,height+1.83,z+s*1.75,1.74,1.24,.18,0xcd7433);
      box(x+length*.9,height+4.73,z+s*1.2,.8,.86,.34,0x262e31);
    }
    for(let i=0;i<8;i++){
      const p=(j,v)=>[drum+.66*Math.cos(j*tau/8),height+1.72+.66*Math.sin(j*tau/8),z+v];
      quad(p(i,-1.69),p(i+1,-1.69),p(i+1,1.69),p(i,1.69),i%2?0x777572:0x66645c);
    }
    box(x+length*.96,height+.56,z,.63,1.12,2.14,slate);
    box(x+length*.96,height+1.18,z,.78,.23,2.45,cream);
  }else{
    for(const s of [-1,1]){
      box(x+length*.53,height+.99,z+s*7.86,61,.15,.15,cream);
      for(let i=0;i<15;i++)box(x+length*.53+i*4.31-30,height+.52,z+s*7.86,.14,1,.14,cream);
      box(b+7.9,h+1.75,z+s*1.66,2.6,.31,1.68,0x24282c);
      box(b-3.11,height+4.2,z+s*6.36,3.74,.42,1.91,cream);
      box(b-3.11,height+5,z+s*6.36,3.25,1.33,1.49,0xee7129);
      plate(b-3.11,height+5.69,z+s*6.36,1.46,1.08,glass);
      for(const dx of [-2,2]){
        const davit=b-3.11+dx;
        beam(V(davit,height,z+s*5),V(davit,height+6.4,z+s*5.9),.22,.22,white);
        box(davit,height+6.36,z+s*6.32,.24,.24,1.23,white);
        beam(V(davit,height+6.36,z+s*6.43),V(davit-dx*.37,height+5.41,z+s*6.43),.08,.08,slate);
      }
    }
  }
}

// Fold each container into two buckled side sheets and throw its end
// frames separately. Use the quay elevation even over submerged terrain.
function crushedStack(batch,b,ground,origin,chunks){
  const point=(u,h,v)=>[b.x+u,b.bottom+h,b.z+v];
  batch.solid(point,0,.02,0,12.13,.11,2.46,0x292728);
  for(let n=0;n<b.tiers;n++)for(const s of [-1,1]){
    const base=.14+n*.29;
    const sheet=(u,h,v)=>point(u,h+base+.21*Math.abs(Math.sin(.74*u+n)),v*s);
    for(let i=0;i<8;i++){
      const u=-5.5+1.375*i,r=u+1.375;
      batch.face(i%2?0x524944:0x625950,[sheet(u,.06,.03),sheet(r,.06,.03),
        sheet(r,.19,1.16),sheet(u,.19,1.16)]);
    }
    batch.solid(point,0,base,s*1.15,11.8,.17,.16,0x383536);
    const x=b.x+s*(4.6-.59*n),z=b.z,y=b.bottom+base+.34;
    const start=3*batch.vertexCount;
    const door=(u,h,v)=>[x+u,y+h+s*.22*u,z+v];
    batch.solid(door,0,0,0,1.84,.16,2.28,0x554d43);
    for(const v of [-.59,.59])batch.solid(door,0,.08,v,1.69,.11,.1,0x94897d);
    const speed=3+n,above=1+2.6*n;
    chunks.push({start,end:3*batch.vertexCount,x,y,z,above,speed,
      duration:(speed+Math.sqrt(speed*speed+19.62*above))/9.81,
      dx:x-b.x-s*5.9,dz:0,bearing:Math.atan2(z-origin.z,x-origin.x),spin:s*(2+n)});
  }
}

function harbor(ground,berth,port,lots){
  let mesh=parts(),detail=parts();
  const {beam,plate}=mesh;
  // Each reversible span owns its fittings and solid boxes. Keep road
  // paint, aprons and the supporting pier outside the spans.
  function begin(x,z,w,d,bottom,eaves,tiers=0){
    const start=mesh.cursor,first=port.length,offset=detail.cursor;
    return ()=>lots.push({x,z,w,d,bottom,eaves,tiers,boxes:port.slice(first),
      start,count:mesh.cursor-start,offset,extra:detail.cursor-offset});
  }
  function box(x,y,z,w,h,d,color){
    mesh.box(x,y,z,w,h,d,color);
    port.push([x-w/2,y-h/2,z-d/2,x+w/2,y+h/2,z+d/2]);
  }
  const orange=0xe19636;
  const freight=[0x955343,0x38637f,0xb3b2a7,0x9e402f,0x44736b,0xcd8839,0x445169];
  // Stagger the stacks, leaving aisles between bays and a visible roof lip.
  function containers(x,y,z,bays,rows,seed,hull,fine=detail){
    const crate=hull?.box??box,{plate,quad}=fine;
    for(let i=0;i<bays;i++)for(let j=0;j<rows;j++){
      const a=x+i*12.6,b=z+(j-(rows-1)/2)*2.73,k=seed+11*i+17*j;
      const tiers=containerTiers(i,j,seed);
      const finish=hull?null:begin(a,b,12.15,2.48,y,y+2.6*tiers,tiers);
      for(let n=0;n<tiers;n++){
        crate(a,y+1.3+n*2.6,b,12.15,2.6,2.48,freight[(k+2*n+i*j)%freight.length]);
        const base=y+n*2.6;
        // Fit locking bars and a central door gasket on exposed ends only.
        if(i===0||containerTiers(i-1,j,seed)<=n){
          const end=a-6.1;
          for(const offset of [-.68,0,.68]){
            const l=b+offset-.055,r=l+.11;
            quad([end,base+.12,l],[end,base+.12,r],[end,base+2.47,r],[end,base+2.47,l],offset?cream:slate);
          }
          containerDoors(fine,end,base,b);
        }
        for(const s of [-1,1]){
          if(j+s>=0&&j+s<rows&&containerTiers(i,j+s,seed)>n)continue;
          const side=b+s*1.265;
          for(let rib=-4;rib<=4;rib++){
            const l=a+rib*1.33,r=l+.14;
            quad([l,base+.11,side],[r,base+.11,side],[r,base+2.5,side],[l,base+2.5,side],0x565959);
          }
        }
        // The freighter fractures at local x=.11*z-.16*y after rotation.
        // Recess the cargo faces on both sides of that cut. The intact
        // crate conceals them until the two sections separate.
        if(hull&&Math.abs(a-(.11*b-.16*base))<5){
          for(const s of [-1,1]){
            const p=(u,v,d)=>[.11*(b+u)-.16*(base+v)+s*d,base+v,b+u];
            hull.quad(p(-1.23,0,.22),p(1.23,0,.22),p(1.23,2.6,.22),p(-1.23,2.6,.22),0x332e28);
            for(const u of [-1.12,.03])for(const v of [.1,1.3])
              hull.quad(p(u,v,.18),p(u+1.08,v,.18),p(u+1.08,v+1.1,.18),p(u,v+1.1,.18),0xb89a6b);
          }
        }
      }
      for(let rib=-3;rib<=3;rib++)plate(a+rib*1.53,y+tiers*2.6+.033,b,.14,2.19,0x726f65);
      for(const s of [-1,1])plate(a+s*5.73,y+tiers*2.6+.052,b,.28,2.34,0x8e8f87);
      finish?.();
    }
  }
  // The quays meet the shoreline on the west side of the airfield.
  box(1035,1.2,1260,72,4,380,0x78766e);
  box(996,1.12,1230,21,4.27,96,0x64635d);
  for(const x of [991,1011])plate(x,3.56,1230,.86,94,slate);
  for(const z of pierRows){
    quayEquipment(detail,z);
    box(937,2,z,150,3,22,0x99968b);
    plate(936,3.55,z,144,8.1,0x757570);
    for(const side of [-1,1]){
      plate(937,3.59,z+side*4.21,146,.37,0xd2c397);
      box(871,4,z+side*10,17,1,.86,orange);
    }
    for(let i=0;i<8;i++)for(const side of [-1,1]){
      const x=867+i*18;
      box(x,.05,z+side*10.51,2,8.1,2,slate);
      // Rubber facing bolted to the outboard side of each pile.
      const face=z+side*11.53;
      mesh.quad([x-.79,.13,face],[x+.79,.13,face],[x+.79,3.38,face],[x-.79,3.38,face],0x292e30);
      plate(x,4.14,z+side*10.51,1.75,1.38,orange);
      plate(x+7,3.64,z+side*7.69,.22,5.8,0x686965);
    }
  }
  // Bake each moored hull and its cargo about the keel, independently of
  // the pier. Rotate local -Z to face west when placing it in the harbour.
  for(const [x,z,length,width,height,color] of berths){
    const hull=parts(),fine=parts();
    alongside(hull,-length/2,0,length,width,height,color);
    workboatEquipment(fine,length,width,height);
    if(length>50)containers(27-length/2,height,0,5,5,7,hull,fine);
    berth(hull.geometry().rotateY(-Math.PI/2),x+length/2,z,length,width,height,
      fine.geometry().rotateY(-Math.PI/2));
  }
  containers(919,3.5,1093,4,2,3);
  containers(898,3.5,1227,3,2,23);
  containers(954,3.5,1213,2,2,14);
  containers(1020,3.2,1425,4,4,11);
  containers(1024,3.2,1084,3,3,2);
  // Road through the terminal and striped loading bays outside each shed.
  plate(1018,3.26,1259,9,326,0x595d5c);
  for(let i=0;i<29;i++)plate(1018,3.32,1101+11*i,.32,5.3,cream);
  for(const z of [1150,1310,1370]){
    const finish=begin(1041,z,36,49,3.2,15.8);
    box(1041,9,z,34,12,47,cream);
    box(1041,15.3,z,36,1,49,0x6a6f71);
    for(let j=-1;j<=1;j++){
      const b=z+j*13;
      box(1024,7,b,.9,7,9,slate);
      // Roller shutter slats, safety jambs and a recessed vision strip.
      const shutter=(l,r,y,h,c)=>detail.quad([1023.51,y,l],[1023.51,y,r],[1023.51,y+h,r],[1023.51,y+h,l],c);
      for(let i=1;i<8;i++)shutter(b-4.14,b+4.14,3.5+i*.84,.09,0x737978);
      for(const s of [-1,1]){
        shutter(b+s*4.26-.14,b+s*4.26+.14,3.5,6.93,orange);
        shutter(b+s*1.91-1.6,b+s*1.91+1.6,6.15,.54,glass);
      }
      box(1022.7,10.8,b,3.7,.46,10.7,0x4f5b61);
      box(1041,16.03,b,26,.58,3.53,0x9c9c98);
      for(let i=-2;i<=2;i++)plate(1041+4.94*i,16.36,b,4.43,2.8,0x506472);
    }
    shedEquipment(detail,1041,3.2,z,false);
    finish();
    for(let j=-1;j<=1;j++)for(const s of [-1,1])plate(1013.2,3.34,z+j*13+s*5.4,20,.31,cream);
  }
  for(const z of gantries){
    gantryEquipment(detail,z);
    for(const s of [-1,1]){
      beam(V(991,3,z+8*s),V(1001,33,z+6*s),2,2,orange);
      beam(V(1011,3,z+8*s),V(1001,33,z+6*s),2,2,orange);
    }
    box(988,32,z,79,3,8,orange);
    box(973,29,z,5.6,3.8,4.9,glass);
    box(973,27,z,6,.73,5.46,orange);
    for(const s of [-1,1]){
      box(991,3.98,z+8*s,3.41,1.43,5.93,slate);
      box(1011,3.98,z+8*s,3.41,1.43,5.93,slate);
      box(978,33.6,z+s*3.5,56,.32,.38,slate);
      beam(V(994,12,z+7.4*s),V(1008,12,z+7.4*s),1.21,1.1,orange);
      for(let j=0;j<12;j++){
        const a=950+j*6.4,b=z+s*4.08,dy=j%2?1.36:-1.36;
        detail.beam(V(a,32+dy,b),V(a+6.4,32-dy,b),.28,.33,0x865024);
      }
      beam(V(958,30.51,z+2*s),V(958,16.1,z+.53*s),.13,.13,slate);
      beam(V(962,30.51,z+2*s),V(962,16.1,z+.53*s),.13,.13,slate);
    }
    box(1012,35,z,16,5,9,slate);
    box(997,46,z,3,25,5,orange);
    beam(V(997,56,z),V(950,33,z),1.25,1.25,orange);
    beam(V(997,56,z),V(1025,33,z),1.25,1.25,orange);
    box(960,24,z,.45,15,.45,slate);
    box(960,16,z,5,1.2,1.2,orange);
    // Crossheads join the side frames to the jib. Flanged trolley
    // girders carry the paired hoists over the container spreader.
    for(const s of [-1,1]){
      mesh.box(1001,32,z+s*4.95,3.8,2.44,4.68,orange);
      mesh.box(960,30.08,z+s*2,7,1,1.16,slate);
      mesh.box(960,16,z+s*.56,5.82,.47,.34,slate);
      for(const end of [-1,1]){
        mesh.box(960+end*2,29.49,z+s*2,.95,.57,1.25,orange);
        mesh.box(960+end*2.31,15.41,z+s*.5,.39,.49,.41,slate);
      }
      for(let i=0;i<5;i++)
        mesh.box(1006+i*2.87,37.65,z+s*2.24,2.23,.36,3.65,0x343b40);
    }
  }
  // Keep the service strip separate from the terminal. Their roofs
  // are more than a kilometre apart, often on opposite sides of the jet.
  const quay=indexed(mesh.geometry(detail));
  mesh=parts();detail=parts();
  const firstService=lots.length;
  const frontage=streetPlan();
  frontage.survey(roads[0],roadCurve(roads[0]));
  for(let i=0;i<9;i++){
    const x=1305,z=735-143*i,y=ground(x,z);
    const finish=begin(x,z,44,76,y,y+9.6);
    box(x,y+3,z,42,12,74,0xaea796);
    box(x,y+9,z,44,1.2,76,i%2?0x767575:slate);
    for(let j=-1;j<=1;j++)box(x-21.2,y+4,z+j*21,1,7.6,14,0x494b4c);
    for(let j=0;j<4;j++)box(x,y+10,z+(j-1.5)*19,26,1.2,3.1,0x9fa7aa);
    shedEquipment(detail,x,y,z,true);
    finish();
    // End the aprons on the east kerb, including the bend at the north
    // sheds. A rectangular slab would cover both traffic lanes here.
    for(const {quad:[,a,b]} of frontage.tiles){
      const lo=Math.max(z-41,b[1]),hi=Math.min(z+41,a[1]);
      if(lo>=hi)continue;
      const verge=v=>{
        const u=a[0]+(b[0]-a[0])*(v-a[1])/(b[1]-a[1]);
        return [u,ground(u,v)+.15,v];
      };
      mesh.quad(verge(lo),verge(hi),[x-19,y+.15,hi],[x-19,y+.15,lo],0x686866);
    }
  }
  const service=indexed(mesh.geometry(detail));
  for(const [i,lot] of lots.entries()){
    lot.geometry=i<firstService?quay:service;
    lot.offset+=lot.geometry.userData.silhouette;
  }
  return {quay,service};
}

let detachWind;
export function windFarm(parent,mat){
  const mast=parts(),rotor=parts(),gold=0xc99530,trim=0x959c9c;
  // Tidal pile, boat landing and access hatch above the splash zone.
  mast.pole(0,-4,0,8.7,7.7,14,gold,12);
  mast.pole(0,9.5,0,8,8,.5,slate,12);
  mast.pole(0,10,0,6,3.6,121,white,12);
  mast.box(0,11.6,5.94,1.7,3.2,.18,slate);
  mast.box(0,11.5,6.05,1.38,2.94,.12,trim);
  for(const side of [-1,1]){
    mast.box(1.52*side,5,7.86,.52,10,.66,slate);
    mast.box(.62*side,6.4,8.14,.14,9.4,.22,gold);
    mast.beam(V(.62*side,11.1,8.14),V(.62*side,10,7),.15,.15,gold);
  }
  for(let y=2;y<=10;y+=.5)mast.quad([-.62,y,8.18],[.62,y,8.18],[.62,y+.11,8.18],[-.62,y+.11,8.18],trim);
  // Section flanges, yaw bearing and ventilated generator housing.
  for(const y of [50,90,130]){
    const r=6.12-(y-10)*2.4/121;
    mast.pole(0,y,0,r,r,y===130?1:.38,y===130?slate:trim,12);
  }
  mast.box(0,135,0,9,9,18,white);
  mast.box(0,135,-11,4,4,5,slate);
  mast.box(0,139.76,2,6,.54,9,trim);
  mast.pole(0,140.03,5,.31,.31,.82,red,6);
  for(const x of [-4.52,4.52]){
    mast.quad([x,133,2],[x,133,8],[x,137,8],[x,137,2],slate);
    for(let y=133.5;y<137;y+=.8)
      mast.quad([x*1.02,y,2],[x*1.02,y,8],[x,y+.32,8],[x,y+.32,2],trim);
  }
  // A twisted, swept airfoil narrows to a red warning band at each tip.
  for(let i=0;i<3;i++){
    const a=tau*i/3,x=Math.sin(a),y=Math.cos(a);
    const blade=(r,w,z)=>[r*x+w*y,r*y-w*x,z];
    let prev;
    for(const [r,w,h,d,pitch] of [[2,0,1.48,1.3,.14],[10,.65,1.65,.94,.42],
      [16,1.15,2.82,.58,.52],[30,1.53,2.24,.5,.33],[46,1.97,1.5,.43,.19],
      [60,2.45,.97,.34,.08],[66,2.68,.81,.28,.05],[71,2.86,.61,.21,.04],[73,3,.29,.12,.02]]){
      const next=[blade(r,w-h,pitch),blade(r,w-.24*h,d),blade(r,w+h,-pitch),blade(r,w-.24*h,-d)];
      if(prev)for(let k=0;k<4;k++){
        const j=(k+1)%4;
        rotor.quad(prev[k],prev[j],next[j],next[k],r===71?red:k===0?0xc2c7c6:white);
      }
      prev=next;
    }
    rotor.quad(...prev,white);
    rotor.beam(V(...blade(2,0,0)),V(...blade(4,.12,0)),2.85,2.85,trim);
  }
  // Conical spinner and cylindrical flange around the main shaft.
  for(let i=0;i<12;i++){
    const ring=(j,z)=>[2.75*Math.cos(j*tau/12),2.75*Math.sin(j*tau/12),z];
    rotor.triangle(ring(i,-1),[0,0,-3],ring(i+1,-1),white);
    rotor.quad(ring(i,-1),ring(i+1,-1),ring(i+1,1.8),ring(i,1.8),white);
  }
  function instances(parts,name){
    const mesh=new T.InstancedMesh(parts.geometry(),mat,windSites.length);
    mesh.name=name;parent.add(mesh);
    return mesh;
  }
  const towers=instances(mast,'Offshore towers'),blades=instances(rotor,'Wind turbines');
  const balcony=parts(),bearing=parts();
  turbineEquipment(balcony,bearing);
  const galleries=instances(balcony,'Turbine galleries'),hubs=instances(bearing,'Pitch bearings');
  // Bound each rotating part about its axle. Its swept volume is fixed
  // until a mast falls or the camera changes the visible set.
  for(const mesh of [blades,hubs]){
    const geometry=mesh.geometry;
    geometry.computeBoundingSphere();
    const sphere=geometry.boundingSphere;
    sphere.radius+=sphere.center.length();
    sphere.center.set(0,0,0);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  function commit(mesh,count,refit){
    mesh.count=count;
    mesh.visible=count>0;
    if(!count)return;
    if(refit)mesh.computeBoundingSphere();
    mesh.instanceMatrix.needsUpdate=true;
  }
  const fallen=new Map(),base=new T.Matrix4(),hub=new T.Matrix4();
  const visibility=new Uint8Array(windSites.length),ages=new Float64Array(windSites.length);
  // Local projectiles already touched a particular blade during trace.
  // A replicated blast instead carries its own exact match time.
  const tracedAt=new WeakMap();
  let clock=0,offset=0,lastDraw;
  detachWind?.();
  function reset(){
    for(let i=0;i<windSites.length;i++)turbineDown(i,false);
    fallen.clear();clock=offset=0;
  }
  reset();
  detachWind=windStrike({
    reset,
    trace(a,b){
      const t=turbineHit(a,b,0,clock);
      if(t<=1){
        const p=V().lerpVectors(a,b,t);
        p.kind='tower';tracedAt.set(p,clock);
        return p;
      }
    },
    strike(p,radius,time=clock-offset,store,report){
      if(!(radius>=0)||!Number.isFinite(p.x+p.y+p.z+radius+time))return 0;
      let count=0;
      const sample=tracedAt.get(p)??time+offset;
      turbineHit(p,p,0,sample,radius,i=>{
        if(fallen.has(i))return;
        fallen.set(i,time);turbineDown(i,true);count++;
      });
      if(count)report?.('tower',count);
      return count;
    }
  });
  return (time,flightTime=time,camera)=>{
    clock=time;offset=time-flightTime;
    for(const [i,at] of fallen)turbineDown(i,flightTime>=at);
    if(!parent.visible)return;
    let refit=lastDraw===undefined;
    const tier=mat?.uniforms?.fidelityTier?.value??2;
    const range=(13000+2250*tier)**2,close=(650+370*tier)**2;
    const p=camera?.position;
    for(let i=0;i<windSites.length;i++){
      const age=fallen.size?Math.max(0,flightTime-(fallen.get(i)??Infinity)):0;
      const [x,z]=windSites[i];
      const d=p?(x-p.x)**2+(z-p.z)**2+(p.y-104)**2:0;
      const level=age>=8||d>range?0:d<close?2:1;
      if(visibility[i]!==level||(level&&age!==ages[i]))refit=true;
      visibility[i]=level;
      ages[i]=age;
    }
    if(!refit&&lastDraw===time)return;
    lastDraw=time;
    let n=0,near=0;
    for(let i=0;i<windSites.length;i++){
      if(!visibility[i])continue;
      const [x,z]=windSites[i],age=ages[i];
      // The pile folds at the waterline. The rotor freewheels to rest
      // before the entire assembly disappears beneath the surface.
      if(refit||age){
        const tilt=Math.min(Math.PI/2,.063*age*age);
        base.makeRotationX(tilt).setPosition(x,-3*Math.max(0,age-4)**2,z);
        if(refit)towers.setMatrixAt(n,base);
      }
      const coast=Math.min(3,age);
      hub.makeRotationZ(rotorAngle(time-age+coast-coast*coast/6,i));
      if(age)hub.setPosition(0,135,-14).premultiply(base);
      else hub.setPosition(x,135,z-14);
      blades.setMatrixAt(n++,hub);
      if(visibility[i]===2){
        if(refit)galleries.setMatrixAt(near,base);
        hubs.setMatrixAt(near++,hub);
      }
    }
    if(refit){commit(towers,n,true);commit(galleries,near,true)}
    commit(blades,n,refit);commit(hubs,near,refit);
  };
}

export function coast(scene,ground,uniforms,common){
  const mat=new T.ShaderMaterial({
    uniforms,vertexColors:true,side:T.DoubleSide,
    vertexShader:common+`
      varying vec3 tint;
      varying vec4 sheet;
      varying vec2 waterline;
      void main(){
        mat4 transform=modelMatrix;
        #ifdef USE_INSTANCING
          transform=modelMatrix*instanceMatrix;
        #endif
        vec3 p=(transform*vec4(position,1.)).xyz;
        vec3 n=normalize(mat3(transform)*normal);
        vec3 diffuse=ambient*(.7+.25*n.y)+sunlight*(.14+.77*max(0.,dot(n,sun)));
        vec3 lit=color*diffuse;
        // Dominant planes are local to each ship or rotating blade.
        // Coating and wear therefore stay fixed to the part in motion.
        vec3 axis=abs(normal);
        vec2 uv=axis.y>max(axis.x,axis.z)?position.xz:
          (axis.x>axis.z?position.zy:position.xy);
        float range=distance(cameraPosition,p)/clamp(projectionMatrix[1][1]*.69,1.,4.);
        float detail=1.-smoothstep(134.,430.+218.*fidelityTier,range);
        float pane=1.-smoothstep(.009,.021,length(color-vec3(.0194,.0513,.0931)));
        sheet=vec4(uv,detail,pane);
        waterline=vec2(p.y,1.-abs(n.y));
        // Glazing picks up the sky and a narrow moving glint. Warm
        // interior light remains visible beyond the fine coating range.
        float glazing=smoothstep(.048,.073,color.b-color.r);
        if(glazing>0.){
          vec3 eye=normalize(cameraPosition-p);
          vec3 ray=reflect(-eye,n);
          float rim=1.-abs(dot(eye,n));
          float flash=pow(max(0.,dot(sun,ray)),37.);
          lit+=glazing*(ambient*(.066+.27*rim*rim)+sunlight*.72*flash);
          lit+=pane*night*vec3(.29,.157,.054)*(.72+.28*cos(uv.x*.71));
        }
        tint=atmosphere(lit,p);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying vec4 sheet;
      varying vec2 waterline;
      uniform sampler2D earth;
      uniform float storm,fidelityTier,clock;
      uniform vec3 ambient;
      void main(){
        // Reuse the terrain grain and its mip chain. Fine seams fade
        // independently when a shallow sight angle foreshortens a plate.
        vec2 uv=sheet.xy*vec2(.24,.43);
        vec2 dx=dFdx(uv),dy=dFdy(uv),pixel=max(abs(dx)+abs(dy),vec2(.0001));
        vec3 paint=tint;
        if(sheet.z>.001&&fidelityTier>.5){
          vec2 stretch=vec2(.51,.077);
          vec3 grain=textureGrad(earth,uv*stretch,dx*stretch,dy*stretch).rgb-.5;
          vec2 cell=fract(uv+vec2(.317,.134));
          vec2 seam=(1.-smoothstep(vec2(.002),vec2(.014)+pixel,min(cell,1.-cell)))*
            (1.-smoothstep(vec2(.004),vec2(.068),pixel));
          // Measure the splash zone in metres. Interpolating a wetness
          // factor instead would stain an entire tall pile or hull plate.
          float wash=0.,growth=0.;
          vec3 sheen=vec3(0.);
          if(waterline.x<3.5&&waterline.y>.05){
            float level=waterline.x-.49*grain.x-.21*grain.y;
            wash=(1.-smoothstep(.54,2.72,level))*waterline.y;
            if(fidelityTier>1.5){
              // Broken salt deposits above a darker band of weed. A
              // moving glint catches the wet face below the drying line.
              float salt=1.-smoothstep(.07,.34,abs(level-1.49));
              float surge=.58+(.12+.19*storm)*sin(1.42*clock+sheet.x*.38);
              float film=1.-smoothstep(.03,.22,abs(level-surge));
              growth=wash*(1.-smoothstep(.29,1.28,level));
              sheen=ambient*waterline.y*(.057*salt+.13*film)*(.78+grain.z);
            }
          }
          float oxide=smoothstep(.14,.37,grain.x+grain.z*.16+wash*.12);
          float wet=clamp(wash+.52*storm+grain.x*.28,0.,1.);
          vec3 steel=vec3(1.+.23*grain.x+.077*grain.y-.22*max(seam.x,seam.y)-.19*wet);
          steel-=vec3(.023,.153,.246)*oxide;
          steel*=1.-growth*vec3(.32,.16,.27);
          paint=mix(paint,paint*steel+sheen,sheet.z*(1.-sheet.w));
        }
        gl_FragColor=vec4(paint,1.);
        #include <colorspace_fragment>
      }`
  });
  const shore=new T.Group(),turbines=new T.Group();
  shore.name='Lighthouse Point';turbines.name='Wind farms';
  scene.add(shore,turbines);
  const add=(parent,g,name)=>{
    const obj=new T.Mesh(g,mat);
    obj.name=name;
    parent.add(obj);
    return obj;
  };
  const points=lighthouseSites;
  const spans=[];
  const markers=lighthouses(ground,points,g=>{
    spans.push({geometry:g,index:g.index,start:0,count:g.index.count});
    rangeDetail(add(shore,g,'Lighthouses'),2000);
  });
  add(shore,markers,'Channel markers');
  const moored=[],port=[],lots=[];
  let clock=0;
  const {quay,service}=harbor(ground,(geometry,x,z,length,width,height,fine)=>{
    const root=new T.Group();
    root.name=length>50?'Moored freighter':'Harbour tug';
    root.position.set(x,0,z);root.rotation.y=Math.PI/2;
    shore.add(root);
    const shell=add(root,geometry,'Hull'),sink=breakable(root,shell,length,width,height);
    const near=add(shell,fine,'Deck tackle and cargo hardware');
    const id=routes.length+moored.length;
    shipSolid(id,root,root.children[0],id);
    moored.push({root,sink,near,duration:length>50?13:7});
  },port,lots);
  rangeDetail(add(shore,quay,'Port and warehouses'),1430);
  rangeDetail(add(shore,service,'Service sheds'),1080);
  coastalSolids(ground,port,()=>clock);
  const updateSettlements=settlements(scene,ground,uniforms,common,roads,register=>{
    for(const {x,z,w,d,bottom,eaves,tiers,boxes,start,count,offset,extra,geometry} of lots){
      const lot=register(x,z,w,d,eaves);
      lot.kind=tiers?'cargo':'warehouse';
      lot.bottom=bottom;
      const {index}=geometry;
      lot.parts=[{index,geometry,start,count}];
      if(extra)lot.parts.push({index,geometry,start:offset,count:extra});
      if(tiers){
        lot.tiers=tiers;
        lot.wreck=crushedStack;
      }else{
        // Roof lights and projecting door hoods share the shed's damage.
        lot.crown=boxes.filter(([l,,u,r,h,v])=>h>eaves||l<x-w/2||r>x+w/2)
          .map(([l,y,u,r,h,v])=>({x:(l+r)/2,z:(u+v)/2,w:(r-l)/2,d:(v-u)/2,
            dx:1,dz:0,rise:0,bottom:y,eaves:h}));
      }
      for(const box of boxes)box.lot=lot;
    }
  });
  const beacons=new T.BufferGeometry();
  const lamps=points.flatMap(([x,z])=>[x,ground(x,z)+37,z]);
  const codes=points.map(()=>0);
  for(const [x,z,side] of channel){
    lamps.push(x,5.11,z);codes.push(side);
  }
  beacons.setAttribute('position',new T.Float32BufferAttribute(lamps,3));
  beacons.setAttribute('code',new T.Float32BufferAttribute(codes,1));
  // The same reversible spans hide the structure and extinguish its lamp.
  const enabled=new T.Float32BufferAttribute(codes.map(()=>1),1);
  beacons.setAttribute('enabled',enabled);
  points.forEach(([x],i)=>{
    lighthouseLots.get(x).parts.push(spans[i],
      {index:enabled,start:i,count:1});
  });
  const glows=new T.Points(beacons,new T.ShaderMaterial({
    uniforms,...lampBlend,
    vertexShader:`
      uniform float clock,fog;
      attribute float code;
      attribute float enabled;
      varying vec4 lamp;
      void main(){
        float d=distance(cameraPosition,position);
        bool beacon=code==0.;
        float phase=beacon?clock*1.7+position.x*.5:clock*2.55+code*.29;
        float pulse=enabled*exp(-d*fog)*(.09+.91*pow(max(.0,cos(phase)),beacon?19.:7.));
        lamp=vec4(beacon?vec3(1.,.7,.32):code<0.?vec3(1.,.08,.02):vec3(.06,1.,.35),pulse);
        // Bring the lamp in front of the glass but still depth-test it
        // against nearby docks, hills and the moving airframe.
        vec3 p=position+(cameraPosition-position)*(beacon?3.46:.24)/max(4.,d);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=clamp((beacon?34000.:6100.)/max(d,1.),1.,beacon?32.:19.);
      }`,
    fragmentShader:`
      varying vec4 lamp;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(lamp.rgb,lamp.a*(exp(-14.*r)+.4*exp(-6.*r))*(1.-smoothstep(.4,.5,r)));
        #include <colorspace_fragment>
      }`
  }));
  shore.add(glows);

  const updateWind=windFarm(turbines,mat);
  const fittings=ferryFittings();
  const boats=routes.map((route,i)=>{
    const mesh=new T.Group();
    mesh.name='Passenger ferry';scene.add(mesh);
    const sink=breakable(mesh,add(mesh,ferry(i),'Hull'),132,23.4,8,i%2?1:-1);
    shipSolid(i,mesh,mesh.children[0],i);
    const near=add(mesh,fittings,'Ferry deck equipment');
    rangeDetail(near,820,true);
    return {mesh,near,sink,route,pose:{}};
  });
  return (camera,time,weather)=>{
    clock=time;
    const pos=camera.position;
    updateSettlements(camera,time,weather.startTime||0);
    shore.visible=Math.hypot(pos.x,pos.z+4200)<17500;
    turbines.visible=Math.min(Math.hypot(pos.x+20200,pos.z+12800),Math.hypot(pos.x+3400,pos.z-10500))<23000;
    updateWind(time,time-(weather.startTime||0),camera);
    const hits=scene.userData.wrecks,flightTime=time-(weather.startTime||0);
    const scale=detailScale(camera,uniforms.fidelityTier.value);
    for(let i=0;i<moored.length;i++){
      const {root,sink,duration,near}=moored[i];
      const age=flightTime-(hits?.[i+boats.length]??Infinity);
      const fade=shore.visible?Math.min(1,Math.max(0,age/duration-.24)*1.7):1;
      uniforms.mooredShadow.value.setComponent(i,25*fade);
      root.visible=age<duration;
      near.visible=age<0&&root.position.distanceToSquared(pos)<(1270*scale)**2;
      if(root.visible)sink(age,duration);
    }
    for(let i=0;i<boats.length;i++){
      const {mesh,near,sink,route,pose}=boats[i];
      const age=flightTime-(hits?.[i]??Infinity);
      // An unpowered ferry coasts to rest over five seconds. Stop
      // emitting the open-water wake as soon as the engines fail.
      const drift=Math.min(5,age);
      const clock=age<0?time:time-age+drift-drift*drift/10;
      const {x,z,dx,dz,curve,speed}=ferryPose(route,clock,pose);
      mesh.position.set(x,.3*Math.sin(1.2*time+i),z);
      mesh.rotation.set(.009*Math.cos(time+.4*i),Math.atan2(-dx,-dz),.016*Math.sin(time*.86+i)*(1+(weather.storm||0)),'YXZ');
      const distance=mesh.position.distanceToSquared(pos);
      mesh.visible=age<15&&distance<14000**2;
      near.visible=age<0&&distance<(1650*scale)**2;
      if(mesh.visible)sink(age,15);
      const underway=mesh.visible&&age<0;
      if(underway)uniforms.ferries.value[i].set(x,z,dx,dz);
      else uniforms.ferries.value[i].set(1e6,1e6,0,0);
      uniforms.curve.value.setComponent(i,curve);
      uniforms.ferryPower.value.setComponent(i,underway?Math.min(1.1,speed/12):0);
    }
  };
}
