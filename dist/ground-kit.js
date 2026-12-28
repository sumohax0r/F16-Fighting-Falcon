import * as T from './three.module.js';

// Metres, +Y up, -Z forward. Bake each static assembly into two draws.
const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.78});
const lamps=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const iron=0x374349, rubber=0x1e2628, alloy=0x8b999c, ivory=0xe1e3d9,
  ochre=0xefa72c, vermilion=0xb84329, glass=0x244653, olive=0x677155,
  red=0xff4128, warm=0xffde88, sea=0x66ffe2;
const sides=[-1,1], halfPi=Math.PI/2;
const block=new T.BoxGeometry(), round=new T.CylinderGeometry(1,1,1,12);
const up=new T.Vector3(0,1,0);
function assembly(name){
  const root=new T.Group();
  root.name=name;
  const bins=[paint,lamps].map(material=>({material,p:[],n:[],c:[],i:[]}));
  const v=new T.Vector3(), q=new T.Quaternion(), m=new T.Matrix4(), normal=new T.Matrix3();
  function part(shape,tint,x,y,z,w,h,d,rotation,lit=false){
    const {p,n,c,i}=bins[+lit], offset=p.length/3, color=new T.Color(tint);
    m.compose(v.set(x,y,z),rotation || q.identity(),new T.Vector3(w,h,d));
    normal.getNormalMatrix(m);
    const {position,normal:normals}=shape.attributes;
    for(let j=0;j<position.count;j++){
      v.fromBufferAttribute(position,j).applyMatrix4(m).toArray(p,p.length);
      v.fromBufferAttribute(normals,j).applyNormalMatrix(normal).toArray(n,n.length);
      color.toArray(c,c.length);
    }
    for(const index of shape.index.array)i.push(offset+index);
  }
  function box(t,x,y,z,w,h,d,rx=0,ry=0,rz=0,lit=false){
    part(block,t,x,y,z,w,h,d,q.setFromEuler(new T.Euler(rx,ry,rz)),lit);
  }
  function drum(t,x,y,z,r,h,rx=0,rz=0,lit=false){
    part(round,t,x,y,z,r,h,r,q.setFromEuler(new T.Euler(rx,0,rz)),lit);
  }
  function bar(t,a,b,width){
    const start=new T.Vector3(...a), delta=new T.Vector3(...b).sub(start);
    const middle=start.addScaledVector(delta,.5);
    part(block,t,middle.x,middle.y,middle.z,width,delta.length(),width,q.setFromUnitVectors(up,delta.normalize()));
  }
  function finish(){
    for(const {material,p,n,c,i} of bins){
      if(!i.length) continue;
      const g=new T.BufferGeometry();
      for(const [key,data] of [['position',p],['normal',n],['color',c]])
        g.setAttribute(key,new T.Float32BufferAttribute(data,3));
      g.setIndex(i);
      g.computeBoundingSphere();
      root.add(new T.Mesh(g,material));
    }
    return root;
  }
  return {box,drum,bar,part,finish};
}

// Cab-over six-wheel chassis with split windshield and exposed rear bogie.
function chassis({box,drum},body){
  box(iron,0,.91,0,2.06,.5,8);
  box(body,0,1.63,-2.82,2.56,.85,2.28);
  box(glass,0,2.48,-2.76,2.44,.87,2.07);
  box(body,0,2.98,-2.81,2.62,.18,2.29);
  box(body,0,2.48,-3.81,.087,.88,.06);
  box(iron,0,.88,-4,2.59,.33,.25);
  box(rubber,0,1.55,-3.97,1.5,.69,.09);
  for(let i=0;i<4;i++)box(alloy,0,1.32+i*.15,-4.03,1.42,.04,.03);
  for(const s of sides){
    for(const z of [-2.8,1.79,3.16]){
      drum(rubber,1.09*s,.6,z,.6,.47,0,halfPi);
      drum(iron,1.34*s,.6,z,.35,.06,0,halfPi);
      drum(body,1.39*s,.6,z,.19,.06,0,halfPi);
    }
    for(const z of [-3.77,-1.85])box(body,1.2*s,2.48,z,.14,.91,.18);
    box(iron,1.4*s,2.65,-3.58,.39,.06,.07);
    box(rubber,1.56*s,2.49,-3.58,.15,.39,.16);
    box(alloy,1.13*s,.78,-.72,.35,.7,1.37);
    box(warm,s,1.4,-3.99,.34,.22,.07,0,0,0,true);
    box(red,s,1,4.02,.32,.16,.06,0,0,0,true);
  }
  box(body,0,1.33,1.24,2.69,.21,5.54);
}

// One spun shell with a rolled lip, exposed back ribs and a tripod feed.
const reflector=new T.LatheGeometry([
  [0,-.08],[.35,-.05],[.68,.03],[.99,.15],[1,.21],
  [.96,.22],[.67,.095],[.34,.025],[0,0]
].map(([r,y])=>new T.Vector2(r,y)),24);
function dish({part,bar},x,y,z,r,axis){
  const q=new T.Quaternion().setFromUnitVectors(up,new T.Vector3(...axis).normalize());
  const point=(a,h,d)=>new T.Vector3(a,h,d).multiplyScalar(r).applyQuaternion(q).add(new T.Vector3(x,y,z)).toArray();
  part(reflector,ivory,x,y,z,r,r,r,q);
  part(round,iron,...point(0,-.12,0),.24*r,.21*r,.24*r,q);
  for(let i=0;i<6;i++){
    const a=Math.sin(i*Math.PI/3),d=Math.cos(i*Math.PI/3);
    bar(alloy,point(.19*a,-.16,.19*d),point(.98*a,.15,.98*d),.055*r);
    if(i%2===0)bar(iron,point(.93*a,.19,.93*d),point(0,.79,0),.038*r);
  }
  part(round,iron,...point(0,.79,0),.103*r,.21*r,.103*r,q);
  part(round,ochre,...point(0,.9,0),.11*r,.045*r,.11*r,q);
}

export {assembly,chassis,dish,iron,rubber,alloy,ivory,ochre,vermilion,glass,olive,red,warm,sea,sides,halfPi,block,round,up};
