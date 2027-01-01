// Bay 04. All dimensions are metres. Only the hangar's dynamic import
// builds these meshes. Each wall and the roof occupy one static draw.
import * as T from './three.module.js';

const V=(...p)=>new T.Vector3(...p),half=Math.PI/2;
const dark=0x20282e,iron=0x36434b,edge=0x607078,steel=0x819095,
  wall=0x4c555b,black=0x171c20,yellow=0xd99528,red=0xa33526;
const metal=0,concrete=1,siding=2,windowPane=3,light=4,paint=5,stencil=6;
const cube=new T.BoxGeometry(),sheet=new T.PlaneGeometry(),round=new T.CylinderGeometry(1,1,1,9);
const loop=new T.TorusGeometry(1,.066,5,24);
const Y=V(0,1,0);
function build(emitters){
  // Retain full precision for sub-centimetre clearances. The directions
  // and linear colours can share a much smaller signed-normalized buffer.
  let positions=new Float32Array(26624*3),details=new Int16Array(26624*9);
  let index=new Uint16Array(53248);
  function grow(buffer){
    const larger=new buffer.constructor(buffer.length*2);
    larger.set(buffer);return larger;
  }
  let count=0,used=0;
  const point=V(),n=V(),color=new T.Color(),matrix=new T.Matrix4(),nm=new T.Matrix3();
  let frame=new T.Matrix4();
  function pose(x,y,z,angle,fn){
    const old=frame;
    frame=new T.Matrix4().makeRotationY(angle).setPosition(x,y,z).premultiply(old);
    fn();frame=old;
  }
  function add(g,x,y,z,w,h,d,c,k,q){
    const base=count;
    matrix.identity();
    if(q)matrix.makeRotationFromQuaternion(q);
    matrix.scale(point.set(w,h,d)).setPosition(x,y,z).premultiply(frame);
    nm.getNormalMatrix(matrix);color.setHex(c);
    if(k===light&&w<2.5)emitters.push({point:V().setFromMatrixPosition(matrix),width:w});
    const a=g.attributes;
    if(count+a.position.count>65535)throw new RangeError('Hangar section exceeds 16-bit indices');
    if(count+a.position.count>positions.length/3){
      positions=grow(positions);details=grow(details);
    }
    if(used+g.index.count>index.length)index=grow(index);
    const r=Math.round(color.r*32767),green=Math.round(color.g*32767),b=Math.round(color.b*32767);
    for(let i=0;i<a.position.count;i++){
      point.fromBufferAttribute(a.position,i).applyMatrix4(matrix);
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(nm);
      point.toArray(positions,count*3);
      const j=count++*9;
      details[j]=Math.round(n.x*32767);details[j+1]=Math.round(n.y*32767);details[j+2]=Math.round(n.z*32767);
      details[j+3]=r;details[j+4]=green;details[j+5]=b;
      // Only stencil quads use UVs, and every corner is exactly 0 or 1.
      details[j+6]=k;details[j+7]=a.uv.getX(i);details[j+8]=a.uv.getY(i);
    }
    for(const i of g.index.array)index[used++]=base+i;
  }
  const box=(x,y,z,w,h,d,c,k=metal)=>add(cube,x,y,z,w,h,d,c,k);
  function span(g,a,b,w,d,c,k=metal){
    const v=V(...b).sub(V(...a)),l=v.length();
    add(g,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,l,d,c,k,
      new T.Quaternion().setFromUnitVectors(Y,v.multiplyScalar(1/l)));
  }
  const rod=(a,b,r,c,k)=>span(round,a,b,r,r,c,k);
  const bar=(a,b,w,d,c,k)=>span(cube,a,b,w,d,c,k);
  function hose(x,y,z,r,c){add(loop,x,y,z,r,r,r,c,paint)}
  function mark(x,y,z,w,h,c,id=0){add(sheet,x,y,z,w,h,1,c,stencil+id)}
  function mesh(name,material){
    const g=new T.BufferGeometry(),packed=new T.InterleavedBuffer(details.slice(0,count*9),9);
    g.setAttribute('position',new T.BufferAttribute(positions.slice(0,count*3),3));
    g.setAttribute('normal',new T.InterleavedBufferAttribute(packed,3,0,true));
    g.setAttribute('baseColor',new T.InterleavedBufferAttribute(packed,3,3,true));
    g.setAttribute('trait',new T.InterleavedBufferAttribute(packed,3,6));
    g.setIndex(new T.BufferAttribute(index.slice(0,used),1));g.computeBoundingBox();
    count=used=0;
    const obj=new T.Mesh(g,material);obj.name=name;
    // Opaque aircraft and floor depth can reject the expensive wall shader.
    obj.renderOrder=1;
    return obj;
  }
  return {box,bar,rod,hose,mark,pose,mesh};
}

function guard({rod,box},x,z,length){
  for(let i=0;i<=4;i++){
    const u=x+length*(i/4-.5);
    rod([u,.04,z],[u,1.13,z],.036,yellow,paint);
    box(u,.04,z,.18,.08,.16,iron);
  }
  for(const y of [.56,1.1])rod([x-length/2,y,z],[x+length/2,y,z],.033,yellow,paint);
}
function bollard({rod},x,z){
  rod([x,0,z],[x,.125,z],.147,dark);
  rod([x,.12,z],[x,1.36,z],.091,yellow,paint);
  for(const y of [.84,1.07])rod([x,y,z],[x,y+.115,z],.094,black);
}
function lamp({box},x,y,z,w){
  box(x,y,z,w+.15,.143,.37,dark);
  box(x,y-.066,z+.104,w,.115,.222,0xffd397,light);
}
function door(b,x){
  const {box,rod,mark}=b;
  box(x,1.32,.13,1.63,2.64,.19,dark);
  box(x,1.28,.25,1.41,2.54,.072,0x40494c);
  box(x,1.82,.31,.58,.53,.064,black);
  box(x,1.82,.35,.51,.46,.031,0x7696a1);
  box(x,1.02,.34,.93,.061,.132,steel);
  for(const k of [-1,1])box(x+.7*k,1.28,.32,.05,2.56,.05,edge);
  for(let i=0;i<6;i++)box(x,.38+i*.053,.31,.85,.022,.043,iron);
  rod([x-.63,.94,.31],[x-.63,1.09,.31],.027,steel);
  // Hinged fire door, kick plate and overhead closer with a jointed arm.
  box(x,.16,.298,1.32,.26,.025,steel);
  for(const y of [.28,1.18,2.29])rod([x+.67,y,.35],[x+.67,y+.16,.35],.026,steel);
  box(x+.36,2.44,.35,.45,.14,.135,iron);
  box(x-.12,2.59,.35,.18,.06,.1,edge);
  b.bar([x+.43,2.52,.36],[x+.14,2.55,.56],.034,.032,steel);
  b.bar([x+.14,2.55,.56],[x-.12,2.59,.36],.034,.032,iron);
  box(x,2.91,.19,.62,.28,.16,0x1f6652);
  mark(x,2.91,.282,.55,.19,0xe0ffef,1);lamp(b,x,3.56,.32,.87);
}
function fireStation({box,rod,bar},x){
  box(x,1.38,.21,.68,1.21,.36,red,paint);
  box(x,1.38,.408,.55,.99,.044,black);
  // Extinguisher in an open recess with a retaining strap and clipped hose.
  box(x,.905,.536,.54,.052,.31,iron);
  rod([x,.93,.548],[x,1.58,.548],.118,red,paint);
  rod([x,1.58,.548],[x,1.64,.548],.081,red,paint);
  rod([x,1.64,.548],[x,1.73,.548],.034,steel);
  rod([x,1.7,.55],[x,1.7,.635],.046,iron);
  rod([x,1.7,.63],[x,1.7,.64],.034,0xefe6c9);
  box(x-.073,1.741,.548,.211,.031,.06,steel);
  bar([x,1.75,.548],[x-.18,1.8,.548],.025,.056,red,paint);
  box(x,1.42,.664,.127,.174,.016,0xe3dbc3,paint);
  box(x,1.21,.677,.34,.049,.03,edge);
  for(const s of [-1,1])box(x+s*.161,1.21,.55,.023,.049,.262,iron);
  rod([x,1.69,.548],[x+.21,1.63,.548],.019,black);
  rod([x+.21,1.63,.548],[x+.21,1.19,.548],.019,black);
  rod([x+.21,1.22,.548],[x+.21,1.07,.548],.033,iron);
  box(x+.21,1.39,.51,.07,.037,.135,steel);
}
function equipment(b,x,variant=0){
  const {box,rod,mark,hose}=b;
  const side=variant%2?1:-1;
  // Wall-mounted disconnects, conduit, a wheeled tool chest and hose reels.
  for(let k=0;k<3;k++){
    const u=x-1.02*side+k*.132;
    rod([u,1.3,.14],[u,4.02,.14],.028,k===1?dark:edge);
    box(u,3.56,.14,.115,.045,.095,steel);
  }
  box(x-side,1.16,.30,.93,2.28,.48,iron);
  box(x-side,1.17,.56,.82,2.09,.076,edge);
  box(x-side,1.65,.602,.29,.22,.018,yellow,paint);
  mark(x-side,1.65,.617,.255,.13,black,2);
  box(x-.77*side,1.1,.63,.055,.24,.057,black);
  for(let j=0;j<7;j++)box(x-side,.39+j*.045,.606,.52,.019,.031,dark);
  for(let i=0;i<2;i++){
    const u=x+side*(.14+i*1.06),h=i?1.17:.98;
    box(u,.14+h/2,.67,1.02,h,.69,i?red:0x383e43,paint);
    box(u,.192+h,.67,1.045,.095,.724,black);
    for(let j=0;j<6;j++){
      const y=.25+h*.145*j;
      box(u,y,1.03,.911,h*.115,.056,i?0x942620:dark);
      box(u,y+.047,1.074,.806,.022,.04,steel);
    }
    for(const s of [-1,1]){
      rod([u+s*.386,.109,.93],[u+s*.386,.109,1.016],.1,black);
      box(u+s*.46,h*.51+.13,1.031,.034,h-.056,.064,edge);
    }
    const tone=i?black:0x9f3d2f;
    box(u,h+.412,.56,.608,.32,.436,tone);
    box(u,h+.508,.56,.611,.016,.45,edge);
    box(u,h+.58,.56,.21,.047,.081,black);
    if(i||variant%3!==0){
      const r=.362+.038*i;
      box(u,2.75,.33,.123,.39,.428,iron);
      for(let j=0;j<4;j++)hose(u+.028*Math.sin(j),2.56,.28+.059*j,r-.019*j,j===2?black:i?yellow:0xae7924);
      rod([u+r,2.52,.42],[u+r,1.56,.42],.022,black);
    }
  }
}
function vertical({box,rod},x,h=11.92){
  box(x,h/2,.34,.107,h,.58,dark);
  for(const z of [.08,.632])box(x,h/2,z,.454,h,.066,iron);
  box(x,.083,.391,.74,.166,.982,edge);
  box(x,1.01,.672,.44,1.68,.056,0xb58125,paint);
  for(const y of [2.39,6.00,10.28]){
    box(x,y,.678,.426,.54,.052,edge);
    for(const s of [-1,1])for(const t of [-1,1])rod([x+s*.14,y+t*.184,.684],[x+s*.14,y+t*.184,.731],.035,dark);
  }
}
function endWall(b,reverse){
  const {box,bar,rod,mark}=b;
  // Six individual sliding panels, corrugated leaves and crossed steel ties.
  box(0,6.26,-.166,38.12,12.6,.32,wall,siding);
  for(let i=0;i<6;i++){
    const x=(i-2.5)*3.85,z=i%2?.29:.115;
    box(x,4.665,z,3.83,9.22,.174,i%2?0x56636b:0x515e65,siding);
    for(let j=0;j<19;j++)box(x-1.8+j*.20,4.7,z+.099,.049,9.12,.042,0x49535d);
    for(let j=0;j<=6;j++)box(x,.152+j*1.505,z+.15,3.84,j%3?.062:.153,.12,j%3?iron:dark);
    for(const k of [-1,1])box(x+k*1.87,4.63,z+.145,.1,9.13,.165,iron);
    const y=i%2?9.12:.18;
    bar([x-1.79,y,z+.19],[x+1.79,4.67,z+.19],.097,.095,dark);
    bar([x-1.79,4.67,z+.19],[x+1.79,9.32-y,z+.19],.097,.095,dark);
    box(x,.057,z,3.8,.044,.07,0x928669,light);
    box(x-1.65,1.25,z+.218,.23,.4,.044,iron);
    box(x-1.65,1.25,z+.26,.048,.27,.07,steel);
    // Paired roller hangers pick up the overhead track. Reinforced shoes
    // at the sill run in a separate floor guide for each sliding plane.
    box(x,.018,z+.15,3.85,.036,.094,edge);
    for(const s of [-1,1]){
      const u=x+s*1.49;
      box(u,.19,z+.225,.37,.28,.052,edge);
      box(u,.076,z+.19,.19,.13,.08,dark);
      box(u,9.19,z+.225,.215,.31,.062,edge);
      box(u,9.12,z+.27,.38,.127,.048,iron);
      box(u,9.19,(z+1.04)/2,.108,.07,.62-z,iron);
      box(u,9.33,.807,.108,.34,.057,edge);
      rod([u,9.46,.61],[u,9.46,.73],.151,dark);
      rod([u,9.46,.637],[u,9.46,.854],.061,steel);
    }
  }
  for(const y of [9.47,10.90,11.79])box(0,y,.33,37.9,.24,.61,iron);
  box(0,9.28,.672,37.9,.066,.235,edge);
  for(let x=-10;x<=10;x+=2){
    box(x,10.22,.096,1.94,1.14,.043,reverse?0x556a73:0x2f414b,metal);
    for(const k of [-1,0,1])box(x+k*.91,10.2,.15,.065,1.21,.08,iron);
    box(x,10.22,.148,1.95,.062,.097,iron);
  }
  for(const side of [-1,1]){
    const x=side*15.32;
    box(x,5.64,.105,6.45,11.23,.22,side<0?0x686965:0x525b61,concrete);
    for(const u of [11.84,18.66])vertical(b,side*u);
    for(let j=0;j<3;j++){
      const u=side*(12.33+.178*j);
      rod([u,0,.41],[u,11.18,.41],j===2?.053:.084,j===2?0x9a6037:iron);
      for(const h of [1.02,3.25,7.47,10.67])box(u,h,.401,.211,.065,.226,edge);
    }
    if(side===(reverse?1:-1)){
      mark(x,6.62,.224,4.58,4.19,0xd9d4bd);
      door(b,x);bollard(b,x-1.25,.96);bollard(b,x+1.25,.96);
    }else{
      equipment(b,x,2);
      for(let i=0;i<2;i++){
        const u=x+(i-.5)*2.32;
        box(u,6.18,.355,2.24,2.56,.26,iron);
        for(let j=0;j<19;j++)box(u,5.04+j*.126,.554,2.17,.056,.207,dark);
      }
      lamp(b,x,3.56,.49,1.21);
    }
    guard(b,8.97*side,1.14,4.63);
  }
}
function sideWall(b,right){
  const {box,rod,bar}=b;
  box(0,5.97,-.144,52,11.94,.275,wall,concrete);
  for(let i=0;i<8;i++){
    const x=(i-3.5)*6.5;
    box(x,4.97,.043,6.35,2.57,.076,0x414a52,siding);
    if(right||i<2||i>5){
      box(x,8.46,.042,6.02,3.46,.091,black);
      box(x,8.46,.111,5.82,3.18,.061,right?0xffecd6:0x8197a9,right?windowPane:metal);
      for(let j=-4;j<=4;j++)box(x+j*.72,8.45,.178,j%4?.049:.116,3.32,.101,iron);
      for(let j=-2;j<=2;j++)box(x,8.45+j*.8,.182,5.87,j%2?.061:.092,.145,iron);
      box(x,6.71,.22,6.12,.117,.38,edge);
    }else{
      for(const k of [-1,1])bar([x-k*3,4.14,.11],[x+k*3,10.62,.11],.19,.21,iron);
    }
    for(const y of [3.71,6.34,10.48,11.79])box(x,y,.19,6.5,.144,.235,iron);
    for(const y of [3.36,3.5,5.96])rod([x-3.25,y,.22],[x+3.25,y,.22],.042,y>5?0xa56437:dark);
    if((i+(right?0:1))%3===0)equipment(b,x,i);
    else if(i===1||i===6)door(b,x);
    else if(i%2)guard(b,x,1.08,4.78);
    else fireStation(b,x);
    if(i!==1&&i!==6)lamp(b,x,3.24,.4,.86);
    if(i%2)bollard(b,x-2.59,1.12);
  }
  for(let i=-4;i<=4;i++){
    const x=i*6.5;vertical(b,x);
    bar([x,8.95,.60],[x,11.69,3.48],.26,.267,iron);
    rod([x+.44,.09,.33],[x+.44,11.57,.33],.046,dark);
  }
}
function roof(b){
  const {box,bar,rod}=b;
  box(0,14.89,0,39,.15,53,black,siding);
  for(const side of [-1,1]){
    // A shallow pitched roof. The girts and purlins are independently lit.
    for(let j=0;j<27;j++){
      const z=(j-13)*1.98;
      bar([0,14.47,z],[side*19.37,11.97,z],.185,1.998,dark,siding);
    }
    for(let x=side>0?0:1.5;x<=18;x+=1.5)box(x*side,14.17-.131*x,0,.143,.237,52.1,iron);
    for(const x of [6,13,17]){
      box(x*side,11.14,0,.22,.34,52.1,dark);
      box(x*side,10.95,0,.41,.061,52.1,edge);
    }
  }
  for(let i=-4;i<=4;i++){
    const z=i*6.5;
    box(0,11.5,z,38,.285,.16,iron);
    for(const y of [11.325,11.67])box(0,y,z,38,.052,.46,edge);
    for(let j=-7;j<=7;j++){
      const x=j*2.5,h=14.18-.131*Math.abs(x);
      box(x,(11.5+h)/2,z,.157,h-11.49,.153,iron);
      box(x,11.61,z,.575,.57,.218,iron);
      if(j<7)bar([x,11.61,z],[x+2.5,14.12-.131*Math.abs(x+2.5),z],.132,.138,edge);
    }
    if(i===4)continue;
    for(const x of [-12,-6,0,6,12]){
      const v=z+3.25;
      for(const k of [-1,1])rod([x+k*.56,10.77,v],[x+k*.56,13.98-.131*Math.abs(x),v],.018,iron);
      box(x,10.7,v,1.88,.16,.69,iron);
      box(x,10.59,v,1.75,.091,.552,0xffe2b3,light);
    }
  }
  bridgeCrane(b);
}
function bridgeCrane(b){
  const {box,rod,bar}=b;
  // End trucks run below the paired outer runway beams.
  for(const s of [-1,1]){
    const x=s*17;
    box(x,10.77,18.65,.62,.145,2.64,iron);
    for(const z of [17.64,19.66]){
      box(x,10.875,z,.58,.106,.32,edge);
      box(x,10.66,z,.43,.095,.43,dark);
    }
    box(x,10.56,18.65,.41,.36,1.94,0x8a5b21,paint);
    box(x,10.39,18.65,.53,.08,2.05,iron);
  }
  // Stiffeners on both web faces and buffers at the limits of travel.
  for(const y of [10.07,10.64])box(0,y,18.65,36.8,.13,.89,0x9d6b29,paint);
  box(0,10.36,18.65,36.5,.57,.27,0x8a5b21,paint);
  for(let i=-6;i<=6;i++)box(i*2.75,10.36,18.65,.063,.48,.81,0xb27a2c,paint);
  for(const s of [-1,1]){
    box(s*15.85,9.94,18.65,.2,.29,.81,iron);
    box(s*15.72,9.92,18.65,.095,.17,.67,black);
  }
  // Hoist carriage, winding drum and geared drive.
  box(10.9,9.94,18.65,2.15,.86,1.39,iron);
  rod([10.31,9.48,18.65],[11.49,9.48,18.65],.225,edge);
  rod([11.49,9.48,18.65],[11.94,9.48,18.65],.21,dark);
  for(const k of [-1,1]){
    const z=18.65+k*.702,x=10.9+k*.56;
    box(10.9,9.93,z,2.08,.71,.063,0x9d6b29,paint);
    box(10.9,9.625,z+k*.044,2.1,.066,.105,edge);
    for(const u of [10.17,11.63]){
      rod([u,10.15,z],[u,10.15,z+k*.08],.146,iron);
      rod([u,10.15,z+k*.08],[u,10.15,z+k*.105],.061,steel);
    }
    rod([x-.04,9.48,18.65],[x+.04,9.48,18.65],.28,dark);
    rod([10.9+k*.19,9.48,18.65],[10.9+k*.08,6.57,18.65],.037,black);
  }
  box(10.9,6.48,18.65,.38,.53,.3,yellow,paint);
  rod([10.9,6.55,18.47],[10.9,6.55,18.83],.106,iron);
  rod([10.9,6.55,18.455],[10.9,6.55,18.845],.043,steel);
  rod([10.9,6.13,18.65],[10.9,6.25,18.65],.084,dark);
  const hook=[[0,6.16],[-.02,6.02],[-.139,5.9],[-.134,5.77],[-.038,5.695],[.104,5.706],[.185,5.818],[.195,5.92]];
  for(let i=1;i<hook.length;i++){
    const [x,y]=hook[i-1],[u,v]=hook[i];
    rod([10.9+x,y,18.65],[10.9+u,v,18.65],i===7?.033:.047,steel);
  }
  bar([10.9,6.01,18.65],[11.083,5.879,18.65],.023,.045,yellow,paint);
}
export function shell(scene,material){
  const emitters=[],b=build(emitters);
  function section(name,x,z,a,model){
    b.pose(x,0,z,a,()=>model(b));scene.add(b.mesh(name,material));
  }
  section('Sliding doors',0,-26,0,b=>endWall(b,false));
  section('Crane end',0,26,Math.PI,b=>endWall(b,true));
  section('Service aisle',-19,0,half,b=>sideWall(b,false));
  section('Clerestory',19,0,-half,b=>sideWall(b,true));
  section('Trusses and lamps',0,0,0,roof);
  return emitters;
}
