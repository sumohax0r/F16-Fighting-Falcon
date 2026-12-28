import * as T from './three.module.js';

const ivory=0xe5e4dc, navy=0x143555, blue=0x19849c, glass=0x112938, steel=0x859399;
const orange=0xe4511e, rubber=0x1b232a, yellow=0xffc341, deck=0x52656a, red=0xb13429;
const sides=[-1,1], cube=new T.BoxGeometry(), drum=new T.CylinderGeometry(1,1,1,10);
const ball=new T.SphereGeometry(1,10,6), up=new T.Vector3(0,1,0);
const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.09});

// Bake the fittings and the hull into one mesh. Local Y=0 is the waterline.
function yard(name){
  const xyz=[],rgb=[],color=new T.Color(),v=new T.Vector3();
  function vertex(x,y,z){
    xyz.push(x,y,z);
    rgb.push(color.r,color.g,color.b);
  }
  function part(shape,c,x,y,z,w,h,d,q){
    color.setHex(c);
    const {position}=shape.attributes;
    for(const i of shape.index.array){
      v.fromBufferAttribute(position,i);
      v.set(v.x*w,v.y*h,v.z*d);
      if(q)v.applyQuaternion(q);
      vertex(x+v.x,y+v.y,z+v.z);
    }
  }
  function box(c,x,y,z,w,h,d,pitch=0,yaw=0,roll=0){
    const q=new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll));
    part(cube,c,x,y,z,w,h,d,q);
  }
  function rod(c,r,a,b){
    const dir=new T.Vector3(...b).sub(new T.Vector3(...a));
    const mid=new T.Vector3(...a).addScaledVector(dir,.5);
    const length=dir.length();
    part(drum,c,...mid,r,length,r,new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
  }
  function post(c,x,y,z,r,h){part(drum,c,x,y,z,r,h,r)}
  // Thin railing, cables and windshield blades use square stock.
  function line(c,r,a,b){
    const v=new T.Vector3(...a),dir=new T.Vector3(...b).sub(v);
    part(cube,c,...v.addScaledVector(dir,.5),r,dir.length(),r,
      new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
  }
  // Painted panels follow the rake and flare of the plating at both ends.
  function panel(c,a,b,d,e,upper=c){
    for(const p of [a,b,d,a,d,e]){
      color.setHex(p===b||p===d?upper:c);
      vertex(...p);
    }
  }
  // Fleet class stencil, read from either side.
  function number(s,x,y,z,h){
    const stroke=(u,v,w,t)=>line(ivory,h*.135,[s*x,y+h*v,z-s*h*u],[s*x,y+h*t,z-s*h*w]);
    stroke(-.27,.48,-.61,-.12);
    stroke(-.66,-.12,-.04,-.12);
    stroke(-.19,.48,-.19,-.52);
    stroke(.05,.44,.65,.44);
    stroke(.59,.44,.19,-.52);
  }
  // Each station is [half beam, longitudinal position]. Rows describe
  // height, width scale, length scale, aft shift and paint below the seam.
  function loft(stations,rows,top){
    const outline=[...stations,...stations.slice().reverse().map(([x,z])=>[-x,z])];
    let last;
    for(const [y,w,d,shift,c] of rows){
      const ring=outline.map(([x,z])=>[x*w,y,z*d+shift]);
      color.setHex(c);
      for(let i=0;i<ring.length;i++){
        const j=(i+1)%ring.length;
        if(last){
          const a=last[i],b=ring[i],d=ring[j],e=last[j];
          if(c===glass){
            // Horizon reflection, darker beneath the roof visor.
            const blend=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
            const l=blend(a,b,.41),r=blend(e,d,.41);
            panel(0x193445,a,l,r,e,0x355263);
            panel(0x658899,l,b,d,r,0x102331);
          }else panel(c,a,b,d,e,c===navy?0x224765:c===orange?0xf66928:c);
        }else{
          vertex(0,y,shift);vertex(...ring[i]);vertex(...ring[j]);
        }
      }
      last=ring;
    }
    color.setHex(top);
    const [y,,,shift]=rows[rows.length-1];
    last.forEach((p,i)=>{vertex(0,y,shift);vertex(...last[(i+1)%last.length]);vertex(...p)});
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setAttribute('uv',new T.BufferAttribute(new Float32Array(xyz.length/3*2),2));
    g.computeVertexNormals();
    const group=new T.Group();
    group.name=name;
    group.add(new T.Mesh(g,paint));
    return group;
  }
  return {box,rod,post,loft,finish,part,line,number,panel};
}

export {yard,ivory,navy,blue,glass,steel,orange,rubber,yellow,deck,red,sides,cube,drum,ball,up};
