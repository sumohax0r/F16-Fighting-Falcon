import {cityPlan,gateways} from './skyline-plan.js';
import {parkedCar,parkedTrim} from './traffic.js';
import * as T from './three.module.js';
import {track} from './ruins.js';

// The low two paint bits select the parked body's roof and backlight.
const paint=[0xe5e4df,0x9fa6a9,0xc4c8ca,0x394556,0x29526d,0x323537,
  0x922b24,0x527265,0xb7a486,0x843a32,0x4b5050,0xdaae61];
const parking=new WeakMap();
const cell=x=>Math.floor(x/32);

// Small parts follow the common bumper rake on all four body styles.
// Bake these into the near fittings once, never into the street tiles.
function bumperDetails({face}){
  for(const side of [-1,1]){
    const front=(u,h,d)=>[side*u,h,-2.14+(h-.3)*.04/.41-d];
    const vent=(a,b,h,t,d)=>[front(a,h,d),front(b,h,d),front(b-.018,t,d),front(a+.018,t,d)];
    face(0x272b2f,vent(.421,.714,.356,.465,.012));
    face(0x949ea1,vent(.458,.689,.364,.39,.022));
    face(0xe2dfc8,vent(.516,.642,.403,.452,.026));
    const rear=(u,h)=>[side*u,h,2.14-(h-.3)*.04/.41+.019];
    face(0xecdfc5,[rear(.432,.51),rear(.518,.51),rear(.518,.579),rear(.432,.579)]);
    face(0x751d1c,[rear(.594,.355),rear(.724,.355),rear(.696,.417),rear(.594,.417)]);
  }
  // Flush exhaust surround follows the steeper lower valance.
  const outlet=(h,w,depth)=>[.52+w,h,2.04+(h-.15)*2/3+depth];
  for(const [r,d,c] of [[1,.009,0x93999a],[.74,.016,0x111517]]){
    const a=.225-.053*r,b=.225+.053*r;
    face(c,[outlet(a,-.092*r,d),outlet(a,.092*r,d),outlet(b,.12*r,d),outlet(b,-.12*r,d)]);
  }
}

// A parking space may span multiple collision cells. Collect it once,
// keeping the body in its destructible tile and the fittings in one draw.
export function drivewayTrim(parent,buildings,batch,mat){
  const cars=new Set();
  for(const cell of buildings.values())for(const car of cell)if(car.parkingFrame)cars.add(car);
  if(!cars.size)return ()=>{};
  const layer=batch();
  parkedTrim(layer);
  bumperDetails(layer);
  const mesh=new T.InstancedMesh(layer.geometry(),mat,cars.size);
  mesh.name='Driveway fittings';
  mesh.frustumCulled=false;mesh.visible=false;mesh.count=0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const colour=new T.Color(),matrix=new T.Matrix4();
  mesh.setColorAt(0,colour);
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  parent.add(mesh);

  const cells=new Map(),tile=x=>Math.floor(x/192),center=new T.Vector3();
  for(const car of cars){
    const key=tile(car.x)*65536+tile(car.z);
    if(!cells.has(key))cells.set(key,{cars:[],box:new T.Box3()});
    const cell=cells.get(key);
    center.setFromMatrixPosition(car.parkingFrame);center.y+=.7;
    cell.box.expandByPoint(center);
    cell.cars.push(car);
  }
  const visible=[],frustum=new T.Frustum(),bounds=new T.Sphere(new T.Vector3(),2.8);
  for(const {box} of cells.values())box.expandByScalar(bounds.radius);
  return camera=>{
    const pos=camera.position;
    const zoom=camera.projectionMatrix?.elements[5]??1;
    // Even a zoomed view cannot extend the fittings past the frontage.
    const range=Math.min(mat.uniforms.quality.value===0?345:520,Math.max(170,zoom*115));
    const left=tile(pos.x-range),right=tile(pos.x+range);
    const back=tile(pos.z-range),front=tile(pos.z+range);
    let count=0,changed=false,prepared=false;
    for(let i=left;i<=right;i++)for(let j=back;j<=front;j++){
      const cell=cells.get(i*65536+j);
      if(!cell)continue;
      // Discard whole blocks above the detail ceiling or behind the view.
      if(pos.y-range>cell.box.max.y||pos.y+range<cell.box.min.y)continue;
      if(camera.projectionMatrix){
        if(!prepared){
          frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
          prepared=true;
        }
        if(!frustum.intersectsBox(cell.box))continue;
      }
      for(const car of cell.cars){
        if(car.destroyed)continue;
        bounds.center.setFromMatrixPosition(car.parkingFrame);
        bounds.center.y+=.7;
        if(bounds.center.distanceToSquared(pos)>range*range)continue;
        if(prepared&&!frustum.intersectsSphere(bounds))continue;
        if(visible[count]!==car){
          visible[count]=car;changed=true;
          mesh.setMatrixAt(count,car.parkingFrame);
          mesh.setColorAt(count,colour.setHex(car.paint));
        }
        count++;
      }
    }
    visible.length=count;mesh.count=count;mesh.visible=count>0;
    if(changed){
      for(const attribute of [mesh.instanceMatrix,mesh.instanceColor]){
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0,attribute.itemSize*count);
        attribute.needsUpdate=true;
      }
    }
  };
}

// Reject drives along bends, at junctions and beside later infill. Keep
// only the accepted addresses after the one-time clearance survey.
function survey(city){
  const {roads,lots,trees}=cityPlan(city),grid=new Map(),spaces=new Map();
  function add(x,z,w,d,test){
    for(let i=cell(x-w);i<=cell(x+w);i++)for(let j=cell(z-d);j<=cell(z+d);j++){
      const key=i*65536+j;
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(test);
    }
  }
  function segment(x,z,a,b,r){
    x+=city.x;z+=city.z;
    const len=a*a+b*b;
    add(x+a/2,z+b/2,Math.abs(a)/2+r,Math.abs(b)/2+r,(u,v)=>{
      const t=Math.max(0,Math.min(1,((u-x)*a+(v-z)*b)/len));
      return (u-x-t*a)**2+(v-z-t*b)**2<r*r;
    });
  }
  for(const {line,width} of roads)for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1];
    segment(x,z,line[i][0]-x,line[i][1]-z,width+(width>7?5.5:3)+2.6);
  }
  const [gx,gz,tx,tz]=gateways[city.style];
  segment(gx,gz,tx*260,tz*260,19);
  for(const l of lots){
    const w=(l.wx??l.w)/2+5.3,d=(l.wz??l.d)/2+5.3;
    add(l.x,l.z,w,d,(x,z,owner)=>owner!==l&&Math.abs(x-l.x)<w&&Math.abs(z-l.z)<d);
  }
  for(const [x,,z] of trees)add(x,z,3.3,3.3,(a,b)=>(x-a)**2+(z-b)**2<10.89);
  for(const l of lots){
    if(!l.entry||l.spur||l.core||l.h>=13||l.w>=24)continue;
    if(city.style===0&&l.x-city.x< -430&&Math.abs(l.z-city.z)<510&&l.design!==0)continue;
    const seed=Math.imul(Math.round(l.x*16),73856093)^Math.imul(Math.round(l.z*16),19349663);
    const k=Math.imul(seed^(seed>>>16),0x45d9f3b)>>>0;
    if(k%100>=30)continue;
    const reach=Math.hypot(l.entry[0]+city.x-l.x,l.entry[1]+city.z-l.z);
    const stop=Math.min(reach-l.streetWidth-(l.streetWidth>7?5.5:3)-2.65,
      l.turn===undefined?Infinity:l.turn-6.2);
    // Reserve 2.8 metres for steps and porch columns before the bumper.
    const start=l.d/2+5.25;
    if(stop<start)continue;
    const v=start+Math.min(5,stop-start)*((k>>>11)&255)/255;
    const u=((k>>>19)&255)/255-.5;
    const x=l.x+l.dx*u-l.dz*v,z=l.z+l.dz*u+l.dx*v;
    if(grid.get(cell(x)*65536+cell(z))?.some(block=>block(x,z,l)))continue;
    add(x,z,5,5,(a,b)=>(a-x)**2+(b-z)**2<25);
    spaces.set(l,{x,z,k});
  }
  return spaces;
}

export function parkDriveway(layer,register,lot,city){
  if(!parking.has(city))parking.set(city,survey(city));
  const space=parking.get(city).get(lot);
  if(!space)return;
  const {x,z,k}=space,colour=paint[(k>>>5)%paint.length];
  const angle=((k>>>27)-15.5)*.003,dir=k&1?1:-1;
  const a=dir*Math.cos(angle),b=dir*Math.sin(angle);
  const dx=lot.dx*a-lot.dz*b,dz=lot.dz*a+lot.dx*b;
  const length=(colour&3)===2?.91:(colour&3)===1?1.06:1;
  const y=city.y+.11,height=(colour&3)===1?1.55:1.476;
  const car=register(x,z,2,4.42*length,y+height,0,dx,dz);
  const done=track(car,y,'car',[layer]);
  const P=(u,h,v)=>[x+dx*u-dz*v*length,y+h,z+dz*u+dx*v*length];
  // The frontage shader interprets street paint codes as glazed offices
  // and beacons, so keep these faces plain.
  const face=(c,q)=>layer.face(c,q);
  parkedCar({face},P,colour,car);
  done();
  return car;
}
