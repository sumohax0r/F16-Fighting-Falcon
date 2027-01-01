// Eye-relative cockpit shell and controls. Parts are laid out in millimetres,
// then batched by surface finish and by pivot. +Y is up and -Z forward.
import * as T from './three.module.js';
import {tailoring,printSkin} from './tailoring.js';

const P=(...v)=>new T.Vector3(...v), X=P(1,0,0),Y=P(0,1,0),Z=P(0,0,1);
const tau=2*Math.PI, half=Math.PI/2, {sin,cos,max,min,abs}=Math;
const rubber=0x191d21, black=0x101419, plate=0x282f35, graphite=0x323b42, rim=0x465057;
const tub=0x646e72, alloy=0xa2a7a5, darkMetal=0x4b5151, ivory=0xe9e4cd;
const orange=0xeaaf2b, crimson=0xbc2f26, desert=0x93927c;
const random=()=>{let state=134172;return ()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)};
const turn=(axis,angle)=>new T.Quaternion().setFromAxisAngle(axis,angle);
function rotation(r){
  return r?.isQuaternion?r:new T.Quaternion().setFromEuler(new T.Euler(...(r||[0,0,0])));
}

// The atlas contains only lettering, markings and silkscreen ink. The plates,
// rims, switch hardware, illuminated lenses and detents are all solid parts.
function markings(compact){
  const canvas=document.createElement('canvas'),n=2048;
  canvas.width=canvas.height=compact?n/2:n;
  const c=canvas.getContext('2d'),rand=random(),k=2.36;
  if(compact)c.scale(.5,.5);
  // Texture the enamel once, under the ink. A single tile replaces the
  // many thousands of individual flecks previously drawn over the legends.
  const tile=document.createElement('canvas');
  tile.width=tile.height=192;
  const enamel=tile.getContext('2d');
  enamel.fillStyle='#20282d';enamel.fillRect(0,0,192,192);
  for(let i=0;i<1310;i++){
    enamel.fillStyle=rand()<.45?'#fff3d317':'#00000030';
    enamel.fillRect(rand()*192,rand()*192,.5+rand()*1.9,.5+rand()*1.4);
  }
  c.fillStyle=c.createPattern(tile,'repeat');c.fillRect(0,0,n,n);
  const skyline=new Uint16Array(n/4);
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
  function plateUV(w,h,paint,density=1){
    const width=Math.ceil(w*k*density),height=Math.ceil(h*k*density);
    const columns=Math.ceil((width+8)/4);
    let u=4,v=n;
    for(let i=0;i<=skyline.length-columns;i++){
      let y=4;
      for(let j=i;j<i+columns&&y<v;j++)y=max(y,skyline[j]);
      if(y<v){u=i*4+4;v=y}
    }
    skyline.fill(v+height+8,u/4-1,u/4-1+columns);
    if(v+height+4>n)throw new Error('Interior legends exceed the atlas');
    const box=[u/n,1-(v+height)/n,width/n,height/n];
    c.save();c.translate(u,v);c.scale(width/w,height/h);
    c.beginPath();c.rect(-.9,-.9,w+1.8,h+1.8);c.clip();
    const ink='#e2e2d2';
    const text=(t,x,y,size=4.1,color=ink,weight=600,align='center')=>{
      c.textAlign=align;c.textBaseline='middle';c.font=weight+' '+size+'px Arial, sans-serif';
      c.fillStyle=color;c.fillText(t,x,y);
    };
    const line=(x,y,a,b,color=ink,thickness=.62)=>{
      c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.lineWidth=thickness;c.strokeStyle=color;c.stroke();
    };
    const rect=(x,y,w,h,color=ink,weight=0)=>{
      if(weight){c.lineWidth=weight;c.strokeStyle=color;c.strokeRect(x,y,w,h)}
      else {c.fillStyle=color;c.fillRect(x,y,w,h)}
    };
    const disc=(x,y,r,fill)=>{
      c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=fill;c.fill();
    };
    paint({c,w,h,text,line,rect,disc,ink});
    c.restore();
    return box;
  }
  return {tex,plateUV};
}

function surfaces(atlas){
  const {map,scale}=atlas.clothing;
  const randomValue=random(),N=256;
  const noise=new Uint8Array(N*N*4);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=(x+N*y)*4;
    noise[i]=125+100*randomValue()+20*cos(.5*Math.PI*(x+y));
    noise[i+1]=187+67*randomValue();
    noise[i+2]=noise[i+3]=255;
  }
  const weave=new Uint8Array(N*N*4),dye=new Uint8ClampedArray(N*N);
  for(let step=4;step<=32;step*=2){
    const a=Float32Array.from({length:step*step},randomValue);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const u=i*step/N,v=j*step/N,k=Math.floor(u),l=Math.floor(v);
      const f=u-k,g=v-l,r=(k+1)%step,s=(l+1)%step;
      dye[j*N+i]+=8*((1-g)*(a[l*step+k]*(1-f)+a[l*step+r]*f)+g*(a[s*step+k]*(1-f)+a[s*step+r]*f));
    }
  }
  // Woven twill with slightly uneven dye and a repeating reinforcement thread.
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const k=j*N+i,grain=157+2.65*dye[k]+41*randomValue()+12*cos(half*(j+i));
    const c=Math.min(255,grain+(i%8===0||j%8===0?9:0));
    weave.set([c,c,c,255],4*k);
  }
  function tile(data,size){
    const tex=new T.DataTexture(data,size,size);
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter;
    tex.generateMipmaps=true;tex.needsUpdate=true;
    return tex;
  }
  const fabric=tile(weave,N),grit=tile(noise,N);
  // Soft hide has shallow pores and small polished ridges, independent
  // of the suit's diagonal twill. Store height and roughness together.
  const grain=new Uint8ClampedArray(128*128*4);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const i=y*128+x,r=randomValue(),valley=r<.085?1-r/.085:0;
    const relief=1.4*dye[2*(x+N*y)]+28*r-79*valley;
    grain.set([144+relief,243-.65*relief,255,255],i*4);
  }
  const hide=tile(new Uint8Array(grain.buffer),128);
  hide.repeat.setScalar(2.7);
  const finish=(roughness,metalness,extra={})=>new T.MeshStandardMaterial({
    roughness,metalness,vertexColors:true,envMapIntensity:.8,...extra
  });
  return {
    paint:finish(.59,.27,{roughnessMap:grit,bumpMap:grit,bumpScale:.00006}),
    rubber:finish(.81,.03,{roughnessMap:grit,bumpMap:grit,bumpScale:.00014}),
    // Opaque fabric casts shadows into the cockpit. The same woven thread
    // controls the roughness and the height of the surface.
    seat:finish(.97,.006,{map,color:new T.Color(0xf2f2f2).multiplyScalar(scale),aoMap:fabric,aoMapIntensity:1.32,roughnessMap:fabric,bumpMap:fabric,bumpScale:.00039}),
    leather:finish(.81,.008,{map,color:new T.Color(0xffffff).multiplyScalar(scale),aoMap:hide,aoMapIntensity:.82,roughnessMap:hide,bumpMap:hide,bumpScale:.00022}),
    steel:finish(.35,.71,{roughnessMap:grit}),
    alloy:finish(.19,.78,{envMapIntensity:1.18}),
    stencil:finish(.63,.22,{map:atlas.tex}),
    lens:finish(.27,.16,{envMapIntensity:1.12}),
    glow:new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  };
}

function chamferBox(w,h,d,r){
  r=Math.min(r,w*.48,h*.48,d*.48);
  const geom=new T.BoxGeometry(w,h,d,3,3,3),p=geom.attributes.position,n=geom.attributes.normal;
  const side=[w/2,h/2,d/2],offset=P(),dir=P();
  for(let i=0;i<p.count;i++){
    const src=[p.getX(i),p.getY(i),p.getZ(i)];
    for(let j=0;j<3;j++){
      const sign=Math.sign(src[j]);
      offset.setComponent(j,sign*(side[j]-r));
      dir.setComponent(j,abs(src[j])>.65*side[j]?sign:0);
    }
    dir.normalize();offset.addScaledVector(dir,r);
    p.setXYZ(i,offset.x,offset.y,offset.z);n.setXYZ(i,dir.x,dir.y,dir.z);
  }
  return geom;
}

function factory(atlas,materials,shadowDetails){
  const cache=new Map(),zero=P(),one=P(1,1,1),matrix=new T.Matrix4(),model=new T.Matrix4();
  const normalMatrix=new T.Matrix3(),point=P(),normal=P(),tint=new T.Color();
  function stored(key,make){
    if(!cache.has(key))cache.set(key,make());return cache.get(key);
  }
  const cube=new T.BoxGeometry(1,1,1);
  function batch(name,shadowTier=2){
    const bins=new Map();
    let frame=new T.Matrix4();
    function pose(at,angle,fn){
      const previous=frame;
      frame=matrix.compose(P(...at),rotation(angle),one).premultiply(frame).clone();
      fn();frame=previous;
    }
    function add(geom,at,col,kind='paint',angle,scale=one,uvBox=null){
      if(!bins.has(kind))bins.set(kind,{p:[],n:[],rgb:[],uv:[],uv1:[],idx:[]});
      const dst=bins.get(kind),offset=dst.p.length/3;
      model.compose(at?P(...at):zero,rotation(angle),scale).premultiply(frame);
      normalMatrix.getNormalMatrix(model);
      tint.setHex(col);
      const {position:p,normal:n,uv,uv1,color}=geom.attributes;
      for(let i=0;i<p.count;i++){
        point.fromBufferAttribute(p,i).applyMatrix4(model);
        normal.fromBufferAttribute(n,i).applyNormalMatrix(normalMatrix);
        dst.p.push(point.x,point.y,point.z);
        dst.n.push(normal.x,normal.y,normal.z);
        // Contact shading in deep areas of the tub and on downward faces.
        const fold=geom.attributes.foldShade?.getX(i)??1;
        const shade=kind==='glow'?1:fold*(.84+.16*normal.y)*max(.46,min(1,1+(point.y+500)*.00102));
        if(color)dst.rgb.push(tint.r*shade*color.getX(i),tint.g*shade*color.getY(i),tint.b*shade*color.getZ(i));
        else dst.rgb.push(tint.r*shade,tint.g*shade,tint.b*shade);
        if(uvBox)dst.uv.push(uvBox[0]+uvBox[2]*uv.getX(i),uvBox[1]+uvBox[3]*uv.getY(i));
        else if(kind==='seat'||kind==='leather'){
          dst.uv.push((point.x+.62*point.y)/115,(point.z-.41*point.y)/115);
          dst.uv1.push(uv1?.getX(i)??.003,uv1?.getY(i)??.997);
        }
        else if(abs(normal.y)>.66)dst.uv.push(point.x/200,point.z/200);
        else dst.uv.push((point.x+point.z)/196,point.y/196);
      }
      if(geom.index)for(const ix of geom.index.array)dst.idx.push(offset+ix);
      else for(let i=0;i<p.count;i++)dst.idx.push(offset+i);
    }
    function box(at,w,h,d,c,kind='paint',radius=0,angle){
      if(radius){
        const g=stored('b'+[w,h,d,radius],()=>chamferBox(w,h,d,radius));
        add(g,at,c,kind,angle);
      }else add(cube,at,c,kind,angle,P(w,h,d));
    }
    // Project the flat print onto the rounded panel itself, including its
    // bevel. The panel stays part of the same seat material batch.
    function flap(at,w,h,d,c,radius,front,paint){
      const g=chamferBox(w,h,d,radius),chart=atlas.clothing.chart(w,front?h:d,3);
      const p=g.attributes.position,uv=[];
      for(let i=0;i<p.count;i++)uv.push(...chart.uv(.5+p.getX(i)/w,.5+(front?-p.getY(i)/h:p.getZ(i)/d)));
      paint(chart);g.setAttribute('uv1',new T.Float32BufferAttribute(uv,2));
      add(g,at,c,'seat');
    }
    function ellipsoid(at,rx,ry,rz,c,kind='rubber',angle,count=16){
      const g=stored('s'+count,()=>new T.SphereGeometry(1,count,Math.floor(count*.66)));
      add(g,at,c,kind,angle,P(rx,ry,rz));
    }
    function cyl(at,r,h,c,kind='steel',angle,segments=14,top=r){
      const g=stored('c'+[top/r,segments],()=>new T.CylinderGeometry(top/r,1,1,segments));
      add(g,at,c,kind,angle,P(r,h,r));
    }
    function rod(a,b,r,c,kind='steel',segments=10,r2=r){
      const v=P(...b).sub(P(...a)),L=v.length(),pos=P(...a).lerp(P(...b),.5);
      cyl(pos.toArray(),r,L,c,kind,new T.Quaternion().setFromUnitVectors(Y,v.normalize()),segments,r2);
    }
    function bar(a,b,w,d,c,kind='steel',radius=0){
      const delta=P(...b).sub(P(...a)),L=delta.length(),center=P(...a).lerp(P(...b),.5);
      box(center.toArray(),w,L,d,c,kind,radius,new T.Quaternion().setFromUnitVectors(Y,delta.normalize()));
    }
    function pipe(points,r,c,kind='rubber',segments=24,sides=9){
      const curve=new T.CatmullRomCurve3(points.map(v=>P(...v)));
      add(new T.TubeGeometry(curve,segments,r,sides,false),null,c,kind);
      return curve;
    }
    function ring(at,r,t,c,kind='steel',angle=[-half,0,0],sides=18){
      const geo=stored('t'+[r,t,sides],()=>new T.TorusGeometry(r,t,6,sides));
      add(geo,at,c,kind,angle);
    }
    function label(at,w,h,paint,angle=[-half,0,0],density=1,round=false){
      const geom=round?new T.CircleGeometry(w/2,44):new T.PlaneGeometry(w,h);
      add(geom,at,0xffffff,'stencil',angle,one,atlas.plateUV(w,h,paint,density));
    }
    function screw(x,y,z,r=3.3){
      cyl([x,y+.23,z],r*1.18,.8,black,'rubber',null,9);
      cyl([x,y+.94,z],r,1.28,0x939a97,'steel',null,10,r*.83);
      box([x,y+1.62,z],r*1.37,.16,r*.29,0x13171a,'paint',0,[0,(x-z)*.29,0]);
    }
    function build(){
      const result=new T.Group();result.name=name;
      for(const [kind,d] of bins){
        const geom=new T.BufferGeometry();
        geom.setIndex(d.idx);
        geom.setAttribute('position',new T.Float32BufferAttribute(d.p,3));
        geom.setAttribute('normal',new T.Float32BufferAttribute(d.n,3));
        geom.setAttribute('color',new T.Float32BufferAttribute(d.rgb,3));
        geom.setAttribute('uv',new T.Float32BufferAttribute(d.uv,2));
        if(d.uv1.length)geom.setAttribute('uv1',new T.Float32BufferAttribute(d.uv1,2));
        const obj=new T.Mesh(geom,materials[kind]);
        obj.name=name+' • '+kind;
        obj.castShadow=kind!=='glow'&&kind!=='stencil';
        obj.receiveShadow=kind!=='glow';
        // At the coarsest shadow resolution, bolts and stitching-sized
        // details are subpixel. The visible geometry never changes.
        const minTier=max(shadowTier,kind==='steel'||kind==='alloy'?1:0);
        if(obj.castShadow&&minTier)shadowDetails.push({obj,minTier});
        result.add(obj);
      }
      return result;
    }
    return {add,box,flap,chart:atlas.clothing.chart,cyl,rod,ring,bar,ellipsoid,pipe,pose,label,screw,build};
  }
  return batch;
}

function toggle(b,x,z,tilt,guard){
  const {cyl,rod,pose,ellipsoid,box}=b;
  cyl([x,1,z],7.8,1.8,black,'rubber');
  cyl([x,2.5,z],6.4,2.4,alloy,'steel',null,6);
  cyl([x,5,z],4.3,3,darkMetal,'steel');
  pose([x,5,z],[tilt,0,0],()=>{
    cyl([0,8,0],1.78,17,alloy,'alloy',null,9,2.15);
    ellipsoid([0,16,0],2.56,3.5,2.56,alloy,'alloy',null,9);
  });
  if(guard){
    for(const s of [-1,1]){
      box([x+s*9,9,z],3,16,27,crimson,'paint',1.2);
      rod([x+s*9,16,z-13],[x+s*9,16,z+13],1.44,0xe04b31,'paint');
    }
    rod([x-11,15,z+10],[x+11,15,z+10],2.5,crimson,'paint');
  }
}

function rotary(b,x,z,r,angle,white=false){
  const {cyl,box,pose}=b;
  const base=white?0xc3bca3:0x282d30;
  cyl([x,1,z],r+1.7,1.4,black,'rubber');
  cyl([x,3,z],r,3,0x717578,'steel',null,18,r-.5);
  cyl([x,10,z],r-.4,12,base,'rubber',null,18,r-1.3);
  for(let j=0;j<13;j++){
    const a=tau*j/13;
    box([x+(r-1)*sin(a),10,z+(r-1)*cos(a)],1.84,10,1.9,base,'rubber',0,[0,a,0]);
  }
  pose([x,16,z],[0,angle,0],()=>{
    box([0,1,0],r*.62,5.6,r*1.72,base,'paint',1.9);
    box([0,3.95,-r*.37],2,.4,r*.8,white?black:ivory);
  });
}

function switchPlate(b,x,z,w,d,name,rows){
  const {pose,box,label,screw}=b;
  pose([x,0,z],null,()=>{
    box([0,-3,0],w,8,d,0x41484b,'paint',2.1);
    label([0,1.12,0],w-2.4,d-2.4,({text,line,rect,disc,w:W,h:H,ink})=>{
      // The rim catches light where the silkscreen meets the bevel.
      rect(.45,.45,W-.9,H-.9,'#87989a4d',.52);
      rect(1.15,1.15,W-2.3,H-2.3,'#080c1048',.86);
      for(const x of [3.8,W-3.8])for(const y of [3.8,H-3.8])disc(x,y,3.92,'#06080b73');
      text(name,W/2,7.5,5.6);
      line(10,13,W-10,13,'#aab4ac',.53);
      rows.forEach((row,j)=>{
        const cols=row.length;
        const cy=15+(j+.5)*(H-16)/rows.length;
        const step=(W-7)/cols;
        row.forEach((control,i)=>{
          const [caption,type='switch',position=-.43,top='ON',bottom='OFF']=control;
          const cx=3.5+(i+.5)*step,X=cx-W/2,Z=cy-H/2+1.7;
          text(caption,cx,cy-19,4.42);
          // Soft contact behind raised hardware survives low shadow settings.
          if(type!=='lamp'){
            const r=type==='dial'||type==='light'?min(11.6,step*.21)+1.7:7.8;
            for(const spread of [3.2,1.9,.8])disc(cx,cy+1.7,r+spread,'#03070a40');
          }
          if(type==='dial'||type==='light'){
            const radius=min(11.6,step*.21);
            for(let k=-5;k<=5;k++){
              const a=k*.443,r=radius+1.6;
              line(cx+r*sin(a),cy+1.7-r*cos(a),cx+(r+2.7)*sin(a),cy+1.7-(r+2.7)*cos(a),ink,k%2?.46:.89);
            }
            text(top,cx-step*.27,cy+16.5,3.7);text(bottom,cx+step*.27,cy+16.5,3.7);
            rotary(b,X,Z,radius,position,type==='light');
          }else if(type==='lamp'){
            rect(cx-13,cy-6,26,14,'#090d10');
            rect(cx-12,cy-5,24,12,'#66745e',.68);
            text(top,cx,cy+1,4,'#b5ecbe');
          }else{
            disc(cx,cy+1.7,8.4,'#121619');
            text(top,cx+10,cy-8.9,3.6);
            text(bottom,cx+10,cy+12.6,3.6);
            toggle(b,X,Z,position,type==='guard');
          }
        });
      });
    });
    for(const side of [-1,1])for(const end of [-1,1])screw(side*(w/2-5),1,end*(d/2-5),2.7);
  });
}

function cautionPanel(b){
  const {pose,box,label,screw}=b;
  pose([0,7,-557],[.22,0,0],()=>{
    box([0,-6,0],185,13,132,graphite,'paint',3);
    box([0,1.3,0],172,4.5,121,black,'rubber',1.4);
    label([0,3.62,0],165,116,({text,rect,w,h})=>{
      rect(0,0,w,h,'#090d0f');
      const messages=[
        'FLCS FAULT','ELEC SYS','PROBE HEAT','CADC',
        'STORES CFG','SEC','CAPSULE','FWD FUEL',
        'ATF NOT ENG','EQUIP HOT','INLET ICING','AFT FUEL',
        'TRIM','OVERHEAT','NWS FAIL','FUEL LOW',
        'AVIONICS','ENGINE','ANTI SKID','ALT LOW',
        'IFF','CABIN PRESS','OXY LOW','EPU',
        'ECM','BUC','SEAT','NWS',
        'RADAR ALT','HYD/OIL','DUCT TEMP','AIR SOURCE'
      ];
      messages.forEach((t,i)=>{
        const x=41.25*(i%4),y=14.5*Math.floor(i/4);
        rect(x+1,y+1,39.25,12.5,'#36342c');
        rect(x+1,y+1,39.25,12.5,'#555349',.5);
        text(t,x+20.6,y+7.5,4.73,'#9c9378');
      });
    });
    for(let i=1;i<4;i++)box([(i-2)*41.25,4.3,0],1.7,2,117,black,'rubber');
    for(let i=1;i<8;i++)box([0,4.3,(i-4)*14.5],165,2,1.7,black,'rubber');
    for(const s of [-1,1])for(const v of [-1,1])screw(87*s,1,58*v);
  });
}

function rail(b,side){
  const {box,pose,pipe,rod,cyl,label,screw}=b;
  const x=side;
  // A continuous inflated canopy seal, machined sill, bolt strip and cable
  // tray curve away from the main coaming. There is no forward windshield bow.
  const path=[[-953,333,-340],[-810,393,-317],[-625,422,-305],[-342,436,-289],[55,448,-276],[360,444,-261],[591,411,-247],[802,325,-218],[927,246,-184]];
  const poly=(ox,oy)=>path.map(([z,a,h])=>[x*(a+ox),h+oy,z]);
  pipe(poly(25,-12),25,graphite,'paint',36,10);
  pipe(poly(36,7),13,0x373d42,'paint',36,12);
  pipe(poly(30,16),7.1,0x161a1c,'rubber',36,10);
  pipe(poly(12,7),5.2,0x879091,'steel',36,10);
  pipe(poly(-1,-17),8,black,'rubber',36,9);
  pipe(poly(-3,-32),5.3,0x4a5052,'steel',40,9);
  pipe(poly(-11,-69),9.5,0x202529,'rubber',36,9);
  pipe(poly(-8,-82),6.5,0x191c1e,'rubber',36,8);
  for(let i=0;i<path.length-1;i++){
    const [z1,x1,y1]=path[i],[z2,x2,y2]=path[i+1];
    const dz=z2-z1,L=Math.hypot(x2-x1,y2-y1,dz);
    const q=new T.Quaternion().setFromUnitVectors(Z,P(x*(x2-x1),y2-y1,dz).normalize());
    pose([x*(x1+x2)/2,(y1+y2)/2,(z1+z2)/2],q,()=>{
      box([x*9,-5,0],42,14,L+2,0x363e47,'paint',2.2);
      box([x*23,-170,0],43,309,L+9,tub,'paint',2);
      box([x*2,-23,0],15,42,L+3,0x282e34,'paint',2.7);
      box([-x*5,-8,0],8,10,L+2,0x62686a,'steel',1.3);
      box([x*2,-3.4,0],15,3,L-3,0x565f65,'paint');
      const count=Math.ceil(L/52);
      for(let j=0;j<count;j++){
        const z=((j+.5)/count-.5)*L;
        screw(x*3,2,z,3.4);
        pose([-x*6,-24,z],[0,0,x*half],()=>screw(0,0,0,2.6));
        if(j%3===0){
          box([-x*10,-73,z],25,36,6.5,0x79817e,'steel',1.1);
          box([-x*13,-111,z],12,41,19,graphite,'paint',1.8);
          pose([-x*20,-103,z],[0,0,x*half],()=>screw(0,0,0,4));
        }
      }
      if(i===2||i===3||i===4){
        const z=-L*.26;
        box([-x*12,-12,z],29,39,62,0x30363b,'paint',4.4);
        box([-x*12,6,z],24,6,49,0x696d69,'steel',1.35);
        screw(-x*12,9,z+14,4);screw(-x*12,9,z-14,4);
        rod([-x*26,-8,z-23],[-x*26,-8,z+23],5.3,alloy,'steel');
        box([-x*27,-14,z],9,18,20,0x21272b,'rubber',2.2);
      }
      if(i===2||i===4){
        pose([-x*9,-20,32],[0,x*half,0],()=>{
          label([0,0,0],101,15,({text,rect,w,h})=>{
            rect(0,0,w,h,'#20262b');rect(.9,.9,w-1.8,h-1.8,'#9a9f93',.58);
            text(i===2?'NO HAND HOLD':'CANOPY LOCK',w/2,h/2,6.6,'#d8d0a2',700);
          },[0,Math.PI,0]);
        });
      }
    });
  }
  // The rear horseshoe is aft of the head, keeping the view above clear.
  const loop=[];
  for(let i=0;i<=18;i++){
    const a=i*half/18;
    loop.push([x*431*cos(a),-251+493*sin(a),517+89*sin(a)]);
  }
  pipe(loop,24,graphite,'paint',32,14);
  pipe(loop.map(([x,y,z])=>[x,y,z-19]),7,darkMetal,'steel',32,10);
  pipe(loop.map(([x,y,z])=>[x*1.045,y+6,z-4]),7,rubber,'rubber',32,9);
  for(let i=1;i<loop.length;i+=2){
    const [a,h,z]=loop[i];
    cyl([a,h,z-25],4.2,4,alloy,'steel',[half,0,0],7);
  }
}

function bay(b){
  const {box,pipe,pose,rod,cyl,screw,label}=b;
  box([0,-992,-242],894,46,1688,0x30373c,'paint',8);
  box([0,-700,-1074],862,46,584,0x353c41,'paint',9,[half,0,0]);
  // Recessed backing behind the panel, and a central dividing rib.
  box([0,-449,-891],854,231,106,0x171c20,'rubber',6);
  box([0,-811,-898],98,308,326,plate,'paint',12);
  box([0,-630,478],886,739,72,0x3e4549,'paint',12);
  box([0,-292,737],845,80,562,tub,'paint',9);
  box([0,-301,908],693,77,322,0x454b4f,'paint',12);
  for(const side of [-1,1]){
    rail(b,side);
    box([side*440,-722,-232],46,612,1611,0x394249,'paint',8);
    box([side*348,-761,-113],242,447,1037,0x42494e,'paint',11);
    box([side*301,-779,-815],139,391,404,graphite,'paint',10);
    box([side*155,-963,-763],205,8,455,0x14191b,'rubber',2.4);
    for(let i=0;i<11;i++)box([side*155,-956,-949+36*i],161,5,7,0x313636,'rubber');
    for(let j=0;j<4;j++){
      const z=-508+256*j;
      box([side*220,-692,z],21,302,35,0x656d71,'paint',3);
      box([side*229,-547,z],36,31,48,darkMetal,'steel',3.6);
      box([side*432,-407,z],16,176,32,darkMetal,'paint',2.8);
      for(const off of [-54,11])pose([side*421,-413+off,z],[0,0,side*half],()=>screw(0,0,0,4.7));
    }
    // Aft avionics trays and cable bundles, visible on a shoulder check.
    box([side*287,-205,625],185,116,304,graphite,'paint',7);
    box([side*287,-144,625],166,11,284,plate,'paint',2);
    for(let k=0;k<15;k++)box([side*290,-138,530+k*12],111,4.2,4,black,'rubber');
    for(let i=0;i<3;i++){
      const a=side*(240+i*28);
      pipe([[a,-159,521],[a,-121,484],[a-37*side,-126,418],[a-62*side,-205,380],[a-35*side,-319,362]],7,0x272c30,'rubber');
      cyl([a,-149,510],10,18,darkMetal,'steel',null,8);
    }
    // Hydraulic canopy linkage and its ribbed actuator.
    rod([side*395,-392,171],[side*384,-244,420],13,tub);
    rod([side*384,-244,420],[side*375,-168,539],7,alloy,'alloy');
    for(let k=0;k<5;k++){
      const z=290+22*k,h=-321+13*k;
      rod([side*390,h,z],[side*389,h+3,z+5],15,0x27292c,'rubber');
    }
    box([side*365,-277,378],45,68,52,0x575d60,'paint',7);
    // Inboard side of the canopy sill, rising into the panel at the front.
    const start=[side*407,-415,-469];
    pose(start,[0,0,side*1.1],()=>{
      box([0,-8,0],103,19,278,graphite,'paint',5);
      box([0,1.7,0],95,4,267,0x1d2428,'paint',1.6);
      for(const x of [-40,40])for(const z of [-122,122])screw(x,4,z,3.3);
      if(side===1){
        label([0,4,0],92,260,({text,rect,line,ink})=>{
          text('AVIONICS',46,10,5.2);
          rect(8,17,76,51,'#0b1013');rect(8,17,76,51,'#727c79',.72);
          text('COMM 1',46,25,4,'#d4d9b6');
          text('305.000',46,41,12,'#96ecc0');
          text('PRESET   04',46,57,5.5,'#86c5a0');
          text('VOL',22,79,4.5);text('SQL',67,79,4.5);
          line(6,116,86,116);
          text('AIR SOURCE',46,128,5.2);
          for(let i=-4;i<=4;i++){
            const a=i*.49;line(46+20*sin(a),162-20*cos(a),46+24*sin(a),162-24*cos(a));
          }
          text('NORM',46,136);text('OFF',12,157);text('RAM',77,157);
          line(6,189,86,189);
          text('ANTI ICE',22,204);text('DEFOG',68,204);
          text('AUTO',22,241);text('MAX',68,241);
        });
        rotary(b,-23,-35,11,.88);toggle(b,22,-35,-.47);
        rotary(b,0,32,15,.02,true);toggle(b,-23,91,0);rotary(b,22,91,11,.62);
      }else{
        label([0,4,0],92,260,({text,line,rect,w,h})=>{
          rect(6,7,80,119,'#171a18');
          rect(8,9,76,115,'#d6ae48',.94);
          text('CANOPY',46,20,6,'#efc748');
          text('JETTISON',46,29,6,'#efc748');
          text('PULL',46,110,6,'#ffdc68');
          text('EMERGENCY',46,139,5.3);
          text('POWER',46,146,5.3);
          text('NORM',24,159);text('AUTO',67,159);
          text('OFF',24,190);text('OFF',67,190);
          line(6,198,86,198);text('EPU',20,209);
          text('RUN',64,209);text('OFF',20,245);
          rect(52,220,24,13,'#0a1113');text('AIR',64,226,4.5,'#92db9e');
        });
        box([0,12,-64],39,21,58,0x524b39,'paint',4);
        rod([-24,23,-66],[24,23,-66],5,darkMetal);
        box([0,34,-66],54,16,62,orange,'paint',6);
        for(let i=-2;i<=2;i++)box([0,42.4,-66+10*i],46,.9,5,black,'rubber',0,[0,.23,0]);
        toggle(b,-22,45,-.48,true);toggle(b,21,45,0);
        toggle(b,-24,97,.45,true);
      }
    });
    pipe([[side*415,-397,-322],[side*412,-430,-262],[side*396,-434,-205],[side*413,-443,-129]],5,rubber);
  }
}

function consoles(b){
  const {pose,box,label,screw,cyl,rod}=b;
  for(const s of [-1,1]){
    pose([s*323,-527,-1],[0,0,s*.112],()=>{
      box([0,-21,-116],208,32,1044,0x242c30,'paint',4);
      for(const edge of [-1,1]){
        box([edge*99,-3,-117],8,9,1040,0x84898a,'steel',1.8);
        for(let j=0;j<=16;j++)screw(edge*99,1,-622+j*62,2.5);
      }
      if(s<0){
        switchPlate(b,0,-577,188,116,'FLT CONTROL',[
          [['FLCS','switch',-.47,'TEST','NORM'],['PROBE HEAT','switch',0,'TEST','AUTO'],['MAIN PWR','guard',-.45,'MAIN','OFF'],['ENG CONT','switch',-.43,'PRI','SEC']],
          [['PITCH','switch',-.4,'NORM','OVRD'],['ALT FLAPS','switch',.4,'EXT','NORM'],['BIT','switch',0,'BIT','OFF'],['TRIM','switch',0,'NORM','DISC']]
        ]);
        switchPlate(b,0,-458,188,114,'FUEL',[
          [['MASTER','guard',-.4],['ENG FEED','light',.1,'AFT','FWD'],['AIR REFUEL','switch',.44,'OPEN','CLOSE']],
          [['EXT TRANS','switch',.44,'WING','NORM'],['TANK INERT','switch',.44,'ON','OFF'],['FUEL QTY','dial',-.65,'TEST','EXT']]
        ]);
        switchPlate(b,0,-345,188,108,'MANUAL TRIM',[
          [['ROLL','dial',0,'L','R'],['YAW','light',.08,'L','R'],['PITCH','dial',.22,'UP','DN']],
          [['AP DISC','switch',.5,'OFF','NORM'],['TRIM','switch',0,'NORM','DISC'],['LE FLAPS','switch',.45,'LOCK','AUTO']]
        ]);
        switchPlate(b,-62,-127,62,317,'ENGINE',[
          [['JFS','switch',0,'START','OFF']],[['AB','switch',.43,'RESET','NORM']],
          [['BLEED','guard',-.45]],[['FUEL','switch',-.4]],[['EPU','switch',0,'ON','OFF']]
        ]);
        // Arcuate throttle gate, slot, idle lockout and maximum-power detent.
        box([33,-2,-124],118,17,317,graphite,'paint',4);
        label([33,6.66,-124],112,311,({text,line,rect,w,h})=>{
          for(const [name,z] of [['MAX AB',24],['MIL',69],['IDLE',236],['OFF',275]]){
            text(name,21,z,5.6);line(39,z,52,z);
          }
          for(let i=0;i<=16;i++)line(76,66+i*10.5,i%4?83:90,66+i*10.5);
          text('THROTTLE',56,302,6);
        });
        box([36,7,-127],18,2,267,black,'rubber');
        for(const side of [-1,1]){
          box([36+side*11,9,-127],4,6,267,0x8c9090,'steel',1.1);
          for(const z of [-271,21])screw(33+side*46,7,z,3.3);
        }
        for(const z of [-226,-33,0])box([52,13,z],12,12,11,0xc1aa77,'steel',1.5);
        switchPlate(b,0,102,188,127,'AUDIO 1',[
          [['COMM 1','dial',-.87,'OFF','VOL'],['COMM 2','dial',-.81,'OFF','VOL'],['MSL','dial',.57,'OFF','VOL'],['THREAT','dial',.2,'OFF','VOL']],
          [['UHF','switch',-.48,'BOTH','MAIN'],['VHF','switch',0,'BOTH','MAIN'],['HOT MIC','switch',.45],['TONE','dial',-.7,'OFF','VOL']]
        ]);
        switchPlate(b,0,232,188,128,'EXT LIGHTING',[
          [['POSITION','dial',-.19,'OFF','BRT'],['FLASH','switch',.42,'FLASH','STDY'],['ANTI COLL','dial',.2,'OFF','BRT']],
          [['MASTER','switch',-.48],['WING','switch',-.45,'BRT','DIM'],['FUSELAGE','switch',-.45,'BRT','DIM']]
        ]);
        switchPlate(b,0,349,188,98,'GROUND JETTISON',[[['PWR','guard',.4],['TEST','switch',.4,'TEST','OFF'],['SEAT','switch',0,'NORM','SAFE']]]);
      }else{
        cautionPanel(b);
        switchPlate(b,0,-432,188,111,'LIGHTING',[
          [['CONSOLES','dial',.33,'OFF','BRT'],['INST PNL','dial',.27,'OFF','BRT'],['DED','dial',.08,'OFF','BRT']],
          [['FLOOD','dial',-.73,'OFF','BRT'],['MAL IND','switch',.4,'BRT','DIM'],['CHART','dial',-.33,'OFF','BRT']]
        ]);
        switchPlate(b,0,-324,188,101,'OXYGEN REGULATOR',[
          [['SUPPLY','switch',-.44],['DILUTER','switch',.43,'100%','NORM'],['OXY','lamp',0,'FLOW']],
          [['MASK','switch',0,'TEST','NORM'],['EMER','guard',.48],['PRESS','dial',0,'LO','HI']]
        ]);
        box([0,-9,-112],188,15,311,0x272f34,'paint',5);
        switchPlate(b,65,-106,57,308,'AV PWR',[
          [['MMC','switch',-.41]],[['MFD','switch',-.48]],[['UFC','switch',-.44]],[['GPS','switch',-.4]],[['MAP','switch',-.45]]
        ]);
        box([-31,13,-171],110,43,122,0x373f46,'paint',8);
        box([-31,34,-171],105,11,106,rubber,'rubber',6);
        for(const x of [-75,13])for(const z of [-216,-126])screw(x,40,z,3);
        for(let i=0;i<5;i++)cyl([-31,41+i*5,-171],42-i*5,7,0x171b1e,'rubber',null,24,39-i*5);
        // Adjustable forearm pad directly behind the side stick.
        box([-29,32,-17],80,47,142,rim,'paint',7);
        box([-26,67,-17],102,39,174,0x2c3133,'rubber',13,[-.12,0,0]);
        rod([-82,47,-10],[-92,47,-10],11,alloy,'steel',12);
        switchPlate(b,0,129,188,126,'AIR COND',[
          [['TEMP','dial',-.1,'COOL','WARM'],['AIR SOURCE','dial',-.26,'NORM','RAM'],['SUIT TEMP','dial',.5,'COOL','WARM']],
          [['CABIN','switch',0,'DUMP','NORM'],['ANTI ICE','switch',.41,'ON','AUTO'],['DEFOG','dial',0,'MIN','MAX']]
        ]);
        switchPlate(b,0,258,188,123,'SENSOR POWER',[
          [['RADAR','switch',-.45],['RALT','switch',-.4],['LEFT HDPT','switch',.4],['RIGHT HDPT','switch',.4]],
          [['HUD','switch',-.44],['INS','light',.23,'OFF','NAV'],['DTE','switch',-.47],['DATA','switch',0]]
        ]);
        switchPlate(b,0,362,188,77,'INTERNAL LIGHTING',[[['PANEL','dial',-.4,'OFF','BRT'],['STBY','switch',.4],['DAY','switch',0,'DAY','NITE']]]);
      }
    });
  }
}

// Loft soft sections around the long axis of a flight suit or boot. Small
// irregularities in the cross section produce folds along the seams.
function cloth(b,sections,c,kind='seat',fold=1){
  const p=[],ix=[],n=24;
  sections.forEach(([x,y,z,w,h],i)=>{
    for(let j=0;j<n;j++){
      const a=tau*j/n;
      const t=1+fold*(.033*sin(5*a+.53*i)+.015*sin(9*a-1.1*i));
      p.push(x+w*t*cos(a),y+h*t*sin(a),z+1.68*fold*sin(4*a+i));
      if(i){
        const l=(i-1)*n+j,r=(i-1)*n+(j+1)%n;
        ix.push(l,l+n,r,r,l+n,r+n);
      }
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);
  g.computeVertexNormals();
  b.add(g,null,c,kind);
}

function ejectionSeat(b){
  const {box,bar,pipe,pose,rod,ellipsoid,cyl,screw,label}=b;
  const sage=0x525444,web=0x47473c,seat=0x383e3e;
  box([0,-784,-79],448,93,534,0x343b41,'paint',20,[.13,0,0]);
  box([0,-708,-81],432,99,477,sage,'seat',37,[.12,0,0]);
  pose([0,-317,175],[.584,0,0],()=>{
    box([0,0,24],406,823,79,graphite,'paint',18);
    box([0,-40,-16],396,588,83,0x353935,'seat',32);
    for(let i=0;i<10;i++)box([0,198-i*51,-55],339,46,25,seat,'seat',10);
    box([0,317,-14],306,250,153,rubber,'rubber',26);
    box([0,338,-83],259,165,67,0x31363a,'seat',27);
    for(const s of [-1,1]){
      box([s*204,-19,16],28,875,56,0x43484c,'paint',5);
      box([s*198,-9,-13],13,798,26,0x686e70,'steel',2);
      box([s*162,302,-26],27,237,118,rim,'paint',8);
      rod([s*211,131,18],[s*211,408,18],8,darkMetal);
      for(let j=0;j<7;j++)cyl([s*206,268-j*88,-30],5.2,4,alloy,'steel',[half,0,0],7);
      box([s*109,-37,-76],57,515,14,web,'seat',4,[0,0,s*.054]);
      box([s*118,137,-79],67,78,13,darkMetal,'steel',5);
      box([s*118,137,-87],48,59,7,web,'seat',2);
      label([s*162,348,-85.27],23,52,({rect,text,w,h})=>{
        rect(0,0,w,h,'#ece3ce');
        text('ACES II',14,6,5,'#222629');
        for(let i=0;i<9;i++)rect(5,13+i*3.7,16+3*sin(i*4),1.2,'#262a2b');
      },[0,Math.PI,0]);
      box([s*169,254,-91],38,22,5,0xae9b46,'paint',1.5);
    }
  });
  for(const s of [-1,1]){
    box([s*211,-665,-82],23,162,472,0x464f52,'paint',7,[.132,0,0]);
    bar([s*203,-560,-322],[s*207,-610,44],24,18,0x2d3337,'rubber',5);
    for(let j=0;j<6;j++)screw(s*209,-590-6*j,-273+j*48,3);
    // Seat harness and shoulder return cables.
    pipe([[s*174,-204,206],[s*190,-242,151],[s*198,-455,52],[s*176,-627,-67]],10,web,'seat');
    pipe([[s*215,-684,32],[s*173,-612,-89],[s*97,-554,-149],[s*17,-572,-169]],18,web,'seat');
    box([s*89,-548,-145],59,11,47,darkMetal,'steel',4,[.12,s*.51,0]);
    box([s*89,-541,-145],42,6,29,web,'seat',2,[.12,s*.51,0]);
  }
  // Four harness tangs slot under the rotary lap buckle. The retaining
  // bridge has a recessed safety catch, two screws and a painted index.
  pose([0,-532,-190],[.36,0,0],()=>{
    for(const k of [-1,1]){
      box([k*29,-4,0],22,9,29,0x636a60,'steel',2.3);
      box([k*34,1,0],9,4,21,web,'seat',1.5);
      rod([k*36,2,-12],[k*36,2,12],2.3,alloy,'steel');
    }
    cyl([0,0,0],31,14,0x424b49,'steel',null,32,29);
    b.ring([0,7,0],27,1.8,0x9fa194,'steel',[-half,0,0],28);
    cyl([0,8,0],24.7,5,0x202827,'steel',null,32);
    for(let i=0;i<18;i++)box([22*sin(i*tau/18),10.7,22*cos(i*tau/18)],2,1,3.7,0x646a61,'steel',0,[0,i*tau/18,0]);
    box([0,13,0],49,8,14,0x929685,'steel',2.3);
    box([0,17,0],32,2,8,0x353d3c,'steel',.83);
    box([0,18.4,0],22,1.4,3.3,0xb8653a,'paint');
    for(const s of [-1,1])screw(s*20.5,17,0,2.11);
  });
  // Centre pull handle is one bent tube with individual dark grip bands.
  box([0,-646,-334],117,76,49,tub,'paint',7);
  box([0,-614,-334],108,24,48,black,'rubber',4);
  const loop=pipe([[-35,-616,-335],[-40,-562,-321],[-49,-522,-306],[-40,-508,-300],[0,-504,-298],[40,-508,-300],[49,-522,-306],[40,-562,-321],[35,-616,-335]],9,0xf6bd2f,'rubber',63,12);
  for(let i=0;i<16;i++){
    const t=(i+.24)/16;
    rod(loop.getPointAt(t).toArray(),loop.getPointAt(t+.029).toArray(),9.47,black,'rubber',12);
  }
}

function breathing(b){
  const {pipe,cyl,rod,box,pose,ring}=b;
  // The oxygen line leaves the survival pack below the left hip. The
  // upper run leads over the vest to the mask underneath the pilot's chin.
  const hose=pipe([[-181,-617,-39],[-193,-540,-132],[-180,-476,-164],[-165,-434,-163],
    [-142,-396,-148],[-120,-349,-125],[-98,-296,-99],[-77,-241,-53],
    [-68,-188,-22],[-51,-141,16],[-26,-126,66],[0,-133,115],[5,-153,146]],14.8,0x191f1f,'rubber',74,14);
  const at=t=>hose.getPointAt(t).toArray();
  const align=t=>new T.Quaternion().setFromUnitVectors(Y,hose.getTangentAt(t));
  for(let i=0;i<81;i++){
    const t=(i+.51)/81;
    if(abs(t-.43)<.054||t>.95)continue;
    const q=align(t);
    cyl(at(t),16.3,5.7,0x353b36,'rubber',q,14,16.6);
    cyl(at(t+.0026),16.37,.81,0x51564b,'rubber',q,14);
  }
  // Tapered strain relief, hex nut, swivel and keeper with safety wire.
  pose(at(.43),align(.43),()=>{
    for(const [y,r,h,c,mat,edges] of [
      [-41,17,9,0x292f2f,'rubber',20],[-32,18,10,0x46504f,'steel',18],
      [-26,18.7,3,alloy,'steel',18],[-20,18,8,0x313833,'rubber',22],
      [-11,20,12,0x777a68,'steel',8],[-3,17,4,0xbcab7b,'steel',18],
      [3,19.1,8,0x404744,'steel',16],[10,19.6,5,0x7a817a,'steel',20],
      [18,19,10,0x484e45,'steel',20],[25,18.4,4,0xa79c78,'steel',18],
      [34,17.8,14,0x262b28,'rubber',20],[42,17.3,3,0x606762,'steel',20]
    ])cyl([0,y,0],r,h,c,mat,null,edges);
    for(let i=0;i<24;i++){
      const a=i*tau/24;
      rod([19*cos(a),13,19*sin(a)],[19*cos(a),22,19*sin(a)],.91,0x84877b,'steel',5);
    }
    box([-18,2,0],8,29,13,0x605f51,'steel',2);
    rod([-19,3,-8],[-19,3,8],3.65,alloy,'steel');
    ring([-22,16,-2],6,1,0xa2a08a,'steel',[0,.14,0]);
    pipe([[-20,21,-1],[-27,21,-4],[-33,3,-7],[-29,-8,-9],[-20,-15,-3]],.91,0xbbac8e,'steel');
  });
  const lead=pipe([[-183,-570,-96],[-198,-515,-143],[-200,-477,-172],[-185,-439,-166],
    [-161,-395,-151],[-139,-351,-127],[-121,-296,-98],[-99,-241,-46],[-88,-188,-15],[-71,-139,23],[-50,-126,71],[-41,-158,128]],3.8,rubber,'rubber',48,8);
  for(const t of [.18,.28,.68,.8]){
    const h=lead.getPointAt(t);
    cyl(h.toArray(),5.1,7,0x6d7267,'steel',new T.Quaternion().setFromUnitVectors(Y,lead.getTangentAt(t)),10);
  }
  // Low-profile retainer band on the shoulder strap.
  pipe([[-151,-289,-16],[-121,-286,-97],[-96,-286,-111],[-79,-286,-89],[-59,-295,-37]],4.3,seamDark,'seat');
}

function vest(b){
  const {box,rod,pose,cyl,pipe}=b;
  const torso=tailored(b,[
    [0,-129,116,19,19],[0,-169,111,112,68],[0,-194,101,137,77],
    [0,-233,94,172,93],[0,-270,77,173,99],[0,-321,59,173,100],
    [0,-366,40,167,101],[0,-411,20,166,108],[0,-467,-4,160,106],
    [0,-536,-31,156,107],[0,-582,-57,154,107],[0,-625,-76,130,99]
  ],0x484f3e,'seat',{n:26,wrinkle:.66,m:38});
  torso.hem(.29,1.54);
  // Draw the chain directly on the torso, leaving a single metal slider.
  torso.chart.zipper(torso.arc(half),.22,.854);
  pose(torso.at(.268,half,1.8),[.41,0,0],()=>{
    box([0,0,0],13,17,5,0x646659,'steel',2);
    box([0,-3,-4],5,11,5,0x91947e,'steel',1.8);
    box([1,-16,-7],8,22,2.5,0x8e907e,'steel',1.1);
    pipe([[1,-23,-9],[6,-38,-9],[6,-51,-8],[0,-53,-8],[-3,-39,-8],[-2,-21,-9]],1.8,seamDark,'seat');
  });
  for(const s of [-1,1]){
    torso.seam(half+s*.044,.18,.87,1.65);
    torso.seam(half+s*.072,.19,.87,.57,true);
  }
  // Padded shoulder webbing, load spreaders and boxed harness stitching.
  for(const s of [-1,1]){
    const strap=tailored(b,[
      [s*148,-128,138,21,9],[s*172,-154,86,28,13],[s*166,-194,32,27,13],
      [s*147,-219,9,25,9],[s*135,-268,-19,24,9],[s*121,-321,-57,24,10],
      [s*115,-363,-98,25,8],[s*108,-396,-113,24,9],[s*98,-436,-130,24,8],
      [s*79,-474,-153,24,9],[s*51,-511,-172,23,9],[s*23,-544,-179,22,8]
    ],0x414738,'seat',{n:16,wrinkle:.15});
    for(const a of [.7,2.44]){
      strap.seam(a,.1,.95);
      strap.seam(a+.13,.1,.95,.55,true);
    }
    // Lockstitch across the return, with reinforced cross-lacing over
    // each shoulder. The two runs follow the curve of the webbing.
    for(const t of [.175,.34,.655]){
      for(const k of [-1,1]){
        strap.seam(u=>half+k*.61*(2*(u-t)/.09-1),t,t+.09,.51,true);
        const v=t+(k+1)*.045;
        strap.chart.stroke([[strap.arc(.896),v],[strap.arc(2.24),v]],.51,true);
      }
    }
    pose([s*143,-238,-3],[.46,-.2*s,-s*.23],()=>{
      box([0,0,-7],62,37,7,0x656a5f,'steel',2.6);
      box([0,0,-12],49,25,5,0x272f29,'seat',1.7);
      b.flap([0,1,-15],43,19,4,0x494d3d,1,true,ink=>ink.stroke([[.13,.81],[.87,.81]],.48,true));
      rod([-25,4,-19],[25,4,-19],3.7,alloy,'steel');
      for(const k of [-1,1]){
        rod([k*25,4,-19],[k*29,4,-19],4.18,0x555853,'steel');
        rod([k*29,4,-19],[k*29.9,4,-19],2.2,alloy,'steel');
      }
      for(const k of [-1,1])cyl([k*27,0,-10],3.2,6,0xa5a899,'steel',[half,0,0],10);
    });
    pose([s*99,-437,-131],[.472,.12*s,-.36*s],()=>{
      box([0,0,-8],57,54,9,0x595e57,'steel',3);
      box([0,0,-13.5],43,40,4,0x262f29,'seat',2);
      box([0,0,-16],35,34,4,0x4d5140,'seat',1);
      for(const j of [-1,1]){
        rod([-22,j*13,-19],[22,j*13,-19],3.9,alloy,'steel',10);
        cyl([j*24,0,-14],2.2,4,alloy,'steel',[half,0,0],10);
      }
      box([0,-2,-19],46,7,5,0x838476,'steel',1.1);
    });
    pose([s*64,-362,-88],[.45,0,-s*.05],()=>{
      b.flap([0,0,0],92,102,39,0x4e5540,13,true,ink=>{
        ink.stroke([[.12,.31],[.12,.89],[.88,.89],[.88,.31]],.57,true);
      });
      b.flap([0,27,-18],89,43,13,0x394132,6,true,ink=>{
        ink.stroke([[.08,.16],[.92,.16],[.92,.86],[.08,.86],[.08,.16]],.52,true);
      });
      box([0,13,-25],37,23,4,webbing,'seat',2);
      cyl([0,17,-29],5.4,5,0x818173,'steel',[half,0,0],12);
      box([0,51.4,-3],52,4.8,14,0x30382e,'seat',1.9);
      b.label([0,54,-3],47,10,({w,h,text,rect})=>{
        rect(0,0,w,h,'#31392f');
        text(s<0?'OXYGEN':'FALCON 01',w/2,h/2,5.8,'#c3c6a9',700);
      },[-half,0,0],1.5);
      for(const k of [-1,1])cyl([k*35,50,-3],3.85,3.6,0x65695b,'steel',null,11);
    });

  }
}

function legs(b){
  const {box,bar,pose,label,rod,cyl,pipe,ellipsoid}=b;
  // Recline the upper body about the hips, leaving the lap belt anchored.
  // The shoulders follow the backrest, opening the reach to both controls.
  pose([0,-16,179],[.289,0,0],()=>{vest(b);breathing(b)});
  for(const s of [-1,1]){
    const thigh=tailored(b,[
      [s*87,-645,69,56,51],[s*94,-647,34,97,90],[s*99,-644,-13,103,97],
      [s*103,-639,-61,103,96],[s*103,-630,-102,100,94],[s*105,-619,-148,102,97],
      [s*107,-611,-177,98,95],[s*110,-603,-218,94,92],[s*115,-598,-250,89,87],
      [s*119,-591,-282,86,88],[s*124,-583,-314,84,84],[s*127,-578,-336,81,82],
      [s*131,-570,-360,79,78],[s*136,-564,-383,76,78],[s*138,-558,-394,79,81],
      [s*141,-551,-411,74,73],[s*144,-544,-427,72,72],[s*146,-538,-446,73,77],
      [s*149,-539,-459,68,76],[s*151,-545,-478,67,74],[s*154,-561,-499,65,68],
      [s*154,-579,-521,64,64],[s*155,-606,-547,61,64],[s*154,-625,-567,65,66],
      [s*156,-639,-584,60,63],[s*157,-674,-622,58,61],[s*158,-703,-646,54,57],
      [s*157,-728,-672,52,55],[s*157,-747,-696,53,57],[s*155,-757,-710,57,56],
      [s*154,-775,-731,51,55],[s*155,-799,-754,53,51],[s*154,-833,-797,38,37]
    ],fatigue,'seat',{n:32,m:90,bias:5.45*s,wrinkle:1.01,tension:.88});
    // The longitudinal felled seams follow the quadriceps and dart around
    // the kneecap. Both rows are printed on the same displaced fabric.
    for(const k of [-1,1]){
      const line=t=>half+k*(.87+.27*sin(t*5.2)+.38*Math.exp(-((t-.56)**2)*205));
      thigh.seam(line,.07,.87,1.6);
      thigh.seam(t=>line(t)+k*.044,.08,.86,.55,true);
    }
    // Reinforced curved kneecap patches.
    const p=[],tri=[];
    for(let j=0;j<=14;j++)for(let i=0;i<=14;i++){
      const u=i/14,t=j/14;
      const a=half+(u-.5)*(1.69+.31*sin(t*Math.PI));
      p.push(...thigh.at(.455+.226*t+.012*cos(t*Math.PI)*((u-.5)**2),a,2.5+1.4*sin(Math.PI*t)*sin(Math.PI*u)));
      if(i&&j){const q=j*15+i;tri.push(q-16,q-1,q-15,q-15,q-1,q)}
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(tri);g.computeVertexNormals();
    const knee=b.chart(147,143);
    printSkin(g,[{chart:knee,rows:panelRows(15,15),closed:false}]);
    for(const t of [.012,.031])knee.stroke([[t,t],[1-t,t],[1-t,1-t],[t,1-t],[t,t]],
      t<.02?1.35:.54,t>.02);
    b.add(g,null,0x555c49,'seat');
    // The straps drape across the actual suit instead of cutting through it.
    for(const t of [.204,.364]){
      const band=[],ix=[];
      for(let j=0;j<=4;j++)for(let k=0;k<32;k++){
        band.push(...thigh.at(t+.0061*(j-2),tau*k/32,4.2));
        if(j){const l=(j-1)*32+k,r=(j-1)*32+(k+1)%32;ix.push(l,l+32,r,r,l+32,r+32)}
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(band,3));geo.setIndex(ix);geo.computeVertexNormals();
      const strip=b.chart(290,21);
      printSkin(geo,[{chart:strip,span:.54,rows:panelRows(5,32)}]);
      for(const v of [.14,.86])strip.stroke([[0,v],[1,v]],.52,true);
      b.add(geo,null,webbing,'seat');
      pose(thigh.at(t,half+s*.69,6),[.24,0,s*.68],()=>{
        box([0,0,0],22,6,33,0x717566,'steel',1.8);
        box([0,3.5,0],13,2.9,24,0x373f32,'seat',1.3);
        box([0,5.1,0],4.5,3.2,28,alloy,'steel',1.2);
      });
    }
    // Right thigh carries a zipped utility pocket with a pen sleeve.
    // The removable briefing card is secured on the opposite thigh.
    pose([s*124,-495,-311],[.30,-.14*s,0],()=>{
      if(s===1){
        const sleeve=tailored(b,[
          [0,-13,89,32,11],[0,-9,84,49,19],[0,-6,74,58,22],
          [0,-4,59,61,24],[0,-3,39,59,25],[0,-4,15,60,25],
          [0,-3,-11,60,25],[0,-3,-38,59,26],[0,-5,-60,58,23],
          [0,-5,-75,55,21],[0,-8,-84,49,16],[0,-9,-90,21,7]
        ],0x515941,'seat',{wrinkle:.63,n:24,bias:2.8});
        for(const a of [.63,2.52]){
          sleeve.seam(a,.13,.88,1.46);
          sleeve.seam(a-.05,.16,.86,.52,true);
        }
        b.flap([-26,19,-2],13,5.6,137,0x545948,2,false,ink=>{
          ink.zipper(.5,.048,.952);
          for(const u of [.14,.86])ink.stroke([[u,.044],[u,.957]],.47,true);
        });
        box([-26,24,-53],12,4,15,0x858978,'steel',1.6);
        box([-26,27,-41],7,3.1,24,0xa6ab9a,'steel',1.2);
        pipe([[-29,28,-35],[-35,29,-23],[-33,28,4],[-29,27,7],[-25,27,-21],[-24,27,-36]],1.7,0x2b3228,'seat',16,6);
        for(const [i,x] of [0,15,30].entries()){
          const y=26-i*1.4;
          rod([x,y,-59],[x,y,51],5,i===1?0xaf8350:0x2b302d,'paint');
          rod([x,y,-65],[x,y,-51],5.55,darkMetal,'steel');
          rod([x,y,-67],[x,y,-65],4.4,alloy,'steel');
          box([x,y+5,-45],2.8,2.2,31,alloy,'steel',1);
        }
        pose([15,27,21],[0,0,-.12],()=>{
          box([0,0,0],49,11,79,0x414835,'seat',5);
          for(const x of [-15,0,15])b.flap([x,3,0],13,8,74,0x49503c,3.7,false,ink=>{
            ink.stroke([[.16,.065],[.84,.065],[.84,.935],[.16,.935],[.16,.065]],.48,true);
          });
        });
      }else{
        box([0,0,0],119,19,175,0x393e32,'seat',7);
        box([0,11,0],116,8,165,0x252b2c,'rubber',3.2);
        // Offset paper leaves, a hinged spring clip and a retained pencil.
        for(let i=0;i<3;i++)box([.24*i,15.23+i*.39,-.35*i],103-i*.7,.53,150,0xb5b6a6,'seat',0,[0,(i-1)*.014,0]);
        label([0,16.41,0],101,149,({c,w,h,rect,text,line,disc})=>{
          rect(0,0,w,h,'#d3d4c3');const fg='#273139',ink='#203f51',pen='#a54e35';
          rect(3,5,95,14,ink);text('NORTH COAST',37,12.3,6,'#f5f0dd',700);
          text('RWY  36',82,12.3,4.7,'#e9b966');
          rect(3,19,95,14,fg,.45);
          for(const [x,k,val] of [[18,'ELEV','115 FT'],[50,'LENGTH','3200 M'],[82,'WIDTH','60 M']]){
            text(k,x,22.9,3.6,fg);text(val,x,29,4.5,ink,700);
            if(x!==82)line(x+16,19,x+16,33,fg,.47);
          }
          rect(3,36,95,7.5,'#a7b5ac');
          text('APPROACH CHECK',6,40,4.2,fg,700,'left');
          text('VHF   127.10',81,40,3.7,ink);
          for(const [i,[k,val]] of [['GEAR','DOWN'],['APPROACH','165 KT'],['GLIDE','3 DEG'],['LANDING','145 KT'],['BRAKES','AS REQ']].entries()){
            const y=48+i*8;
            text(k,7,y,4.56,fg,650,'left');text(val,75,y,4.65,ink,650,'right');
            line(5,y+4,96,y+4,'#88918b',.38);rect(86,y-2.1,4.6,4.6,fg,.43);
            if(i===1||i===3)line(60,y+2.9,76,y+2.47,pen,.45);
          }
          // Schematic of North Coast's single east-side taxiway and apron.
          rect(3,88,95,57,'#bbc8bc');
          for(let j=0;j<7;j++)line(3,90+8*j,98,90+8*j,'#a9b5aa',.25);
          for(let j=0;j<11;j++)line(7+8*j,88,7+8*j,145,'#a9b5aa',.25);
          rect(3,88,95,57,ink,.53);
          rect(34,92,4,46,fg);line(37,94,45,94,fg,1.46);line(37,136,45,136,fg,1.46);
          line(45,94,45,136,fg,1.46);rect(46,108,12,23,'#848d89');
          for(const y of [101,114,128])line(37,y,45,y,fg,1.23);
          for(let i=0;i<10;i++)line(36,93+i*4.5,36,95+i*4.5,'#ebe7de',.52);
          text('18',26,94,4,fg);text('36',26,136,4,fg);
          text('N',14,96,5,ink);line(14,101,14,111,ink,.8);
          line(14,101,12,105,ink,.8);line(14,101,16,105,ink,.8);
          for(const y of [118,122,126])rect(50,y,6,1.48,ink);
          text('RAMP',52,112,3.7,fg);text('TWR',75,103,4.3,ink);
          text('305.00',75,109,4.3,ink);line(63,115,89,115,fg,.58);text('FINAL',75,121,3.8,fg);
          text('360°',75,128,5.86,pen,650);
          c.beginPath();c.ellipse(26,136,5.3,4.1,-.23,0,tau);c.lineWidth=.79;c.strokeStyle=pen;c.stroke();
          line(36,145,36,139,pen,.83);line(36,139,34,141,pen,.83);line(36,139,38,141,pen,.83);
          disc(51,104,1.6,fg);
        },[-half,0,0],1.64);
        box([0,18,-78],67,6.4,8,0x737978,'steel',1.38);
        rod([-35,21,-78],[35,21,-78],2.7,alloy,'steel',12);
        for(const k of [-1,1]){
          for(let i=0;i<7;i++)b.ring([k*(19+1.11*i),21,-78],3.01,.6,0x848780,'steel',[0,half,0],10);
          pipe([[k*22,21,-78],[k*22,19,-73],[k*17,17.7,-71],[k*7,17.6,-71]],1.58,alloy,'steel',9,6);
          b.screw(k*30,21.6,-78,1.8);
        }
        box([0,17.6,-71],21,2.1,4,0x414847,'rubber',1);
        rod([54,19,-56],[54,19,47],3.42,0xd59440,'paint',6);
        rod([54,19,47],[54,19,58],3.55,0xc6a57d,'paint',6,.81);
        rod([54,19,57],[54,19,59.6],1.03,black,'rubber',6,.27);
        cyl([54,19,-58],3.7,9,alloy,'steel',[half,0,0]);
        cyl([54,19,-65],3.3,5.4,0xb66952,'rubber',[half,0,0]);
        for(const y of [-13,21])box([54,22,y],9,4,8,0x363e34,'seat',1.74);
      }
    });
  }
}

function foot(b){
  const {box,rod,cyl,pose}=b;
  pose([0,0,-113],[.37,0,0],()=>{
    box([0,13,-14],134,169,22,darkMetal,'steel',8);
    box([0,14,-1],123,149,12,0x565d60,'steel',6);
    for(let i=0;i<10;i++)box([0,-46+14*i,7],112,7,3,rubber,'rubber');
    for(const s of [-1,1])for(const v of [-1,1])cyl([s*55,13+v*69,7],4,5,alloy,'steel',[half,0,0],7);
    box([0,-74,8],138,9,41,alloy,'steel',2);
  });
  rod([-85,-60,-112],[85,-60,-112],12,alloy,'steel');
  rod([0,-60,-130],[0,-108,-220],18,darkMetal);
  // Toe and heel extend to the tread face of the rudder pedal.
  cloth(b,[[0,48,129,14,14],[0,53,111,53,52],[0,34,74,58,72],[0,34,27,61,78],[0,47,-14,55,98],[0,57,-53,54,106],[0,65,-78,51,106],[0,85,-106,46,82],[0,112,-129,33,56],[0,126,-142,3,2]],0x292c2c,'rubber',.28);
  box([0,53,-95],113,225,23,rubber,'rubber',10,[.38,0,0]);
  for(const s of [-1,1])rod([s*37,21,63],[s*29,122,-54],4,0x3f4343,'rubber');
  for(let i=0;i<6;i++){
    const y=32+i*15,z=63-i*17;
    rod([-33,y,z],[33,y+8,z-9],2.7,0x54554f,'rubber',7);
    rod([33,y,z],[-33,y+8,z-9],2.7,0x494d47,'rubber',7);
  }
  return b.build();
}

// Sweep elliptical sections along a bent limb. The path and the radii are
// splines. Stitches and welt seams use the very same displaced surface.
const panelRows=(m,n)=>Array.from({length:m},(_,i)=>Array.from({length:n},(_,j)=>i*n+j));
function tailored(b,nodes,c,kind='seat',opts={}){
  const {axis=X,n=16,m=nodes.length*3,wrinkle=0,bias=0,tension=0,crease,socket}=opts;
  const path=new T.CatmullRomCurve3(nodes.map(k=>P(k[0],k[1],k[2])),false,'catmullrom',.4);
  const radii=new T.CatmullRomCurve3(nodes.map(k=>P(k[3],k[4],0)),false,'catmullrom',.38);
  function profile(t){
    // Bridge a thumb to its opening in the palm. The rim stays fixed even
    // during a switch press. Panels and stitching follow the same surface.
    if(socket&&t<1/3){
      const k=t*3,f=k*(1.2-.2*k);
      const distal=section(1/3-.12*(1-k));
      return (a,offset=0)=>{
        const j=(a/tau%1+1)%1*n,i=Math.floor(j),p=distal(a,offset);
        const start=socket[i%n],end=socket[(i+1)%n];
        const v=start.point.clone().lerp(end.point,j-i).lerp(P(...p),f);
        return [v.x,v.y,v.z,(1-f)*(start.shade+(end.shade-start.shade)*(j-i))+f*p[3]];
      };
    }
    return section(t);
  }
  function section(t){
    const center=path.getPoint(t),dir=path.getTangent(t);
    // A millimetre of radial gathering on the short cuff sections must
    // not tip a whole 90 mm ring past its neighbour.
    if(opts.axial)dir.set(0,0,-1);
    // Carry the upper sleeve's frame around the elbow, through the point
    // where its original axis would be parallel to the forearm.
    if(opts.elbow===1&&t>=8/17){
      const angle=half*(17*t-8)/9;
      center.set(0,-166-80*sin(angle),80*(cos(angle)-1));
      dir.set(0,-cos(angle),-sin(angle));
    }
    const v=P().crossVectors(axis,dir).normalize();
    const u=P().crossVectors(dir,v);
    if(opts.elbow===1&&t>.39){
      u.crossVectors(dir,X).normalize();v.crossVectors(u,dir);
    }
    const amount=opts.elbow===undefined?1:min(1,t*7,abs(t-opts.elbow)*7);
    const bend=opts.elbow===1?T.MathUtils.smoothstep(t,.36,.51):0;
    const r=radii.getPoint(t);
    return (a,offset=0)=>{
      const A=t*21.+bias;
      const gather=sin(A*1.89+1.18*sin(2*a+t*7.2))+.53*sin(2.78*A+1.8*cos(3*a-A*.19));
      const sag=cos(3*a+.18*A)+.53*cos(5*a-.11*A)+.32*sin(9*a+.21*A);
      const compression=tension*sin(Math.PI*t);
      const relief=crease?crease(t,a):0;
      const d=1+amount*(1-bend*.46)*(wrinkle*(.028*sag+.037*gather)-compression*.017*cos(3*a)+relief);
      const point=center.clone().addScaledVector(u,(d*r.x+offset)*cos(a)).addScaledVector(v,(d*r.y+offset)*sin(a));
      point.addScaledVector(dir,amount*(opts.axial?.24:1-bend*.75)*wrinkle*(1.4*sin(4*a+.37*A)+2.2*cos(2*a-.6*A)));
      return [point.x,point.y,point.z,max(.47,1+amount*(wrinkle*(.031*sag+.099*gather)+relief*3.3))];
    };
  }
  const pos=[],ix=[],shade=[];
  for(let i=0;i<=m;i++){
    const row=profile(i/m);
    for(let j=0;j<n;j++){
      const [x,y,z,d]=row(j*tau/n);
      pos.push(x,y,z);shade.push(d);
      if(i){
        const a=(i-1)*n+j,e=(i-1)*n+(j+1)%n;
        ix.push(a,a+n,e,e,a+n,e+n);
      }
    }
  }
  if(socket){
    const tip=path.getPoint(1),last=m*n;
    pos.push(tip.x,tip.y,tip.z);shade.push(.82);
    for(let j=0;j<n;j++)ix.push(last+j,last+n,last+(j+1)%n);
  }else if(opts.elbow===1){
    const top=path.getPoint(0),cap=pos.length/3;
    pos.push(top.x,top.y,top.z);shade.push(1);
    for(let j=0;j<n;j++)ix.push(j,(j+1)%n,cap);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('foldShade',new T.Float32BufferAttribute(shade,1));
  g.setIndex(ix);g.computeVertexNormals();
  if(opts.elbow!==undefined)for(let j=0;j<n;j++){
    const a=tau*j/n-opts.elbow*half;
    g.attributes.normal.setXYZ(opts.elbow*m*n+j,cos(a),sin(a),0);
  }
  if(socket)for(let j=0;j<n;j++)for(let k=0;k<3;k++){
    const i=k*n+j,normal=g.attributes.normal;
    const p=P().fromBufferAttribute(normal,i).lerp(socket[j].normal,1-k/3).normalize();
    normal.setXYZ(i,p.x,p.y,p.z);
  }
  // Unwrap the finished skin. Only the front half of the long flight suit
  // panels carries tailoring. The palm and thumb use the whole perimeter.
  let chart,span=1;
  if(kind==='seat'||kind==='leather'){
    const length=path.getLength(),r=radii.getPoint(.5);
    span=length>420?.54:1;
    chart=b.chart((r.x+r.y)*Math.PI*span,length,socket?2.2:length>420?1:length>200?1.17:1.5);
    printSkin(g,[{rows:panelRows(m+1,n),chart,span}]);
  }
  b.add(g,null,c,kind);
  function at(t,a,d=0){
    if(!socket)return profile(t)(a,d).slice(0,3);
    // Fit the leather overlays to the rendered triangles. The curved thumb
    // can differ from its ideal spline by more than the thickness of a patch.
    const u=(a/tau%1+1)%1*n,v=t*m,i=Math.floor(u),j=min(m-1,Math.floor(v));
    const x=u-i,y=v-j,l=j*n+i%n,r=j*n+(i+1)%n;
    const p=P(),normal=P(),temp=P();
    const sample=(index,w)=>{
      p.addScaledVector(temp.fromBufferAttribute(g.attributes.position,index),w);
      normal.addScaledVector(temp.fromBufferAttribute(g.attributes.normal,index),w);
    };
    if(x+y<1){sample(l,1-x-y);sample(l+n,y);sample(r,x)}
    else{sample(r,1-y);sample(l+n,1-x);sample(r+n,x+y-1)}
    return p.addScaledVector(normal.normalize(),d).toArray();
  }
  const arc=a=>((a/tau%1+1)%1)/span;
  function seam(a,t0,t1,width=1.2,thread=false){
    chart.stroke(Array.from({length:33},(_,i)=>{
      const t=t0+(t1-t0)*i/32;
      return [arc(typeof a==='number'?a:a(t)),t];
    }),width,thread);
  }
  function hem(t,width,thread=false){
    chart.stroke([[0,t],[1,t]],width,thread);
  }
  function rib(t,r,col){
    // The non-fabric grip casting has actual moulded retaining ribs.
    const row=profile(t),p=Array.from({length:n+1},(_,i)=>row(tau*i/n).slice(0,3));
    b.pipe(p,r,col,kind,n*2,5);
  }
  return {seam,hem,rib,at,chart,arc};
}
const gloveShell=0x666e5e,pad=0x535a50;
const fatigue=0x5d644e,seamDark=0x3e4335,webbing=0x444a3b;

// A cut panel follows its parent surface, including every local crease.
// Its turned edge is shaded in the skin, with two fine rows of thread.
function applique(b,surface,outline,color,kind='leather',rows=15,cols=8,stitch=true){
  const p=[],ix=[],shade=[];
  for(let i=0;i<=rows;i++){
    const [t,a,r]=outline(i/rows);
    for(let j=0;j<=cols;j++){
      const u=2*j/cols-1,margin=min(1-abs(u),i/rows*4,(1-i/rows)*4);
      p.push(...surface.at(t,a+r*u,.64+.39*min(1,margin*4)));
      shade.push(.58+.48*min(1,margin*4));
      if(i&&j){
        const q=i*(cols+1)+j;
        ix.push(q-cols-2,q-1,q-cols-1,q-cols-1,q-1,q);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('foldShade',new T.Float32BufferAttribute(shade,1));
  g.setIndex(ix);g.computeVertexNormals();
  const chart=b.chart(29,rows*2.58,2.5);
  if(stitch)for(const u of [.11,.89]){
    chart.stroke([[u,.059],[u,.941]],.86);
    chart.stroke([[u,.059],[u,.941]],.51,true);
  }
  printSkin(g,[{rows:panelRows(rows+1,cols+1),chart,closed:false}]);
  b.add(g,null,color,kind);
}
// A pair of shallow, oblique folds across a bent joint. The leather gathers
// on the inside of the bend and stretches smoothly across the knuckle.
function knuckle(t,a,p){
  const x=t-p+.014*sin(2*a+p*4)+.01*cos(3*a);
  return (.021-.076*cos(x*92))*Math.exp(-x*x*412);
}
// The left palm lies flat, the right one stands on edge. In either pattern
// u runs from little finger to index and v points out of the back of the hand.
// The finger webs share their vertices with the palm and the adjacent finger.
// This keeps the silhouette and normals continuous all the way to the tips.
function flightGlove(b,side,palm,fingers){
  const pos=[],ix=[],shade=[],color=[],panels=[],left=side<0;
  // Sage stretch fabric on the back and grey hide on the grip surfaces.
  // Keep them in one draw, including the turned edges of the leather.
  const vertex=(u,v,z,d,hide=0)=>{
    const id=shade.length;
    if(left)pos.push(u,v,z);else pos.push(v,u,z);
    color.push(1-.46*hide,1-.48*hide,1-.27*hide);
    shade.push(d);return id;
  };
  const tri=(a,b,c)=>left?ix.push(a,b,c):ix.push(a,c,b);
  const N=52,back=[],start=left?4:1,end=start-8;
  function join(row,next,opening=false){
    for(let j=0;j<row.length;j++){
      if(opening&&(j<start||j>=N+end))continue;
      const k=(j+1)%row.length;
      tri(row[j],next[j],row[k]);tri(row[k],next[j],next[k]);
    }
  }
  const base=palm.length-8,tip=palm.length-2;
  const bell=x=>Math.exp(-x*x);
  for(const [k,[u,v,z,w,h]] of palm.entries()){
    const row=[],t=(palm[0][2]-z)/(palm[0][2]-palm.at(-1)[2]);
    for(let j=0;j<N;j++){
      // Round at the wrist, with a broader, flatter arch across the knuckles.
      const a=tau*j/N,y=sin(a),l=cos(a)*(1-t)+(abs(2-j/13)-1)*t;
      const crown=Math.sign(y)*abs(y)**(1-.57*t);
      // Four tendons fan out over the back. The bony arches sit at
      // different heights and the little finger falls away at the edge.
      const backFace=T.MathUtils.smoothstep(y,0,.48);
      const ridge=cos((j-4)*Math.PI/3+.4*(1-t)*cos(a));
      const tendon=backFace*ridge*(1.36*bell((z-30)/17)+2.45*bell((z-8)/11));
      const arch=backFace*(2.4-5.3*bell((j-22)/4.6))*bell((z-9)/15);
      // A pinched elastic band with compressed fabric on the heel side.
      const fold=sin(8*a+.13*z)+.62*sin(13*a-.16*z)+.48*cos(4*a+.46*z);
      const gather=bell((z-61)/11)*fold*1.5;
      const cuff=bell((z-63)/6);
      // Build the fleshy pad under the thumb out of the side of the palm.
      const root=Math.exp(4*(cos(a+.14)-1))*bell((z-41)/21)*(1-T.MathUtils.smoothstep(z,49,64));
      const x=u+(w+gather)*l+7*root,depth=z+1.6*sin(2*a-.066*z)+3*root+cuff*cos(5*a);
      let height=v+(h+gather)*crown+tendon+arch+(left?5:-5)*root;
      if(left&&y<0&&depth<46){
        // The heel of the palm beds into the radiused shoulder of the barrel.
        const dz=max(0,depth-18);
        height=max(height,14+Math.sqrt(max(0,14**2-dz**2))-max(0,depth-32));
      }
      const d=.78+.24*y+.084*tendon+.072*gather-.29*cuff;
      row.push(vertex(x,height,depth,d,max(cuff,1-backFace)));
    }
    if(k)join(back[k-1],row,k>base&&k<=tip);
    back.push(row);
  }
  const knuckles=back.at(-1),dorsal=[];
  let shared;
  for(const [i,{r,path}] of fingers.entries()){
    const web=[],rows=[web],line=new T.CatmullRomCurve3(path.map(([u,v,z])=>P(u,v,z)),false,'catmullrom',.45);
    // Six edges of the back and six of the palm flow into each digit.
    for(let j=1;j<=7;j++){
      web[j]=knuckles[i*6+j];
      web[16-j]=knuckles[N-i*6-j];
    }
    web[0]=shared??knuckles[0];
    shared=web[8]=i===3?knuckles[26]:vertex(
      .5*(path[0][0]+fingers[i+1].path[0][0]),path[0][1],path[0][2]-1,.49);
    const n=(path.length-1)*3;
    for(let k=1;k<=n;k++){
      // Cross sections turn over the controls at the joints. The pad flattens
      // against the grip while the outside stretches over each knuckle.
      const t=k/n,{x:u,y:v,z}=line.getPoint(t),p=path[Math.floor(k/3)],q=path[Math.ceil(k/3)],mix=k%3/3;
      const angle=(p[3]+mix*(q[3]-p[3]))*Math.PI/180,size=r*(p[4]+mix*(q[4]-p[4]));
      // Keep the inner pad planted. The outside is fuller over the two
      // joints, narrowing over the straight bones and again at the nail.
      const pip=.28+i*.012,dip=.61-i*.009;
      const joint=.124*bell((t-pip)/.084)+.084*bell((t-dip)/.069);
      const taper=.072*bell((t-.47)/.103)+.092*bell((t-.84)/.1);
      const row=[];
      for(let j=0;j<16;j++){
        const a=j*tau/16,out=sin(a),across=cos(a);
        const crease=knuckle(t,a,pip+.041)+knuckle(t,a,dip+.028);
        const bulge=.063*cos(2*a+3*t+i)+.029*sin(5*a-7*t);
        const width=size*(.98+.41*crease-.36*bulge+.37*joint-.65*taper);
        const depth=size*(1.08-.19*max(0,-out)**3+crease+bulge+max(0,out)*(joint-taper));
        const radial=out*depth,offset=.42*sin(2*a+10*t)*size/r;
        const inner=across>0?i>0:i<3;
        const occlusion=inner?1-.48*across**6:1;
        const hide=max(1-T.MathUtils.smoothstep(out,.16,.64),T.MathUtils.smoothstep(t,.77,.83));
        row.push(vertex(u+across*width,v+radial*cos(angle)+offset*sin(angle),
          z-radial*sin(angle)+offset*cos(angle),(.67+.32*out+3.1*crease+.31*bulge)*occlusion,hide));
      }
      join(rows.at(-1),row);rows.push(row);
    }
    const cap=vertex(...path.at(-1).slice(0,3),.58,1);
    for(let j=0;j<16;j++)tri(rows[n][j],cap,rows[n][(j+1)%16]);
    // Continue each metacarpal into its knuckle, preserving the deeper
    // folds at the three webs where the adjacent fingers part.
    for(let j=i===0?0:2;j<=(i===3?8:6);j++)
      dorsal.push([back[tip][i*6+j],...rows.slice(0,5).map(row=>row[j])]);
    // Keep the stitch pitch independent of the number of knuckle rings.
    const chart=b.chart(tau*r,line.getLength(),2.3);
    panels.push({rows:rows.slice(1),chart});
    chart.stroke([[.063,.01],[.063,.77],[.115,.805],[.385,.805],[.437,.77],[.437,.01]],.97);
    chart.stroke([[.1,.02],[.1,.758],[.14,.782],[.36,.782],[.4,.758],[.4,.02]],.47,true);
  }
  const palmInk=b.chart(222,91,2.1);
  panels.push({rows:back,chart:palmInk});
  for(const j of [7,13,19]){
    const u=j/N;
    const root=.25+(u-.25)*.63;
    palmInk.stroke([[root,.58],[u,.86],[u,1]],1.23);
    palmInk.stroke([[root+.009,.61],[u+.009,.86],[u+.009,.98]],.48,true);
  }
  for(const v of [.176,.275,.35,.44])palmInk.stroke([[0,v],[1,v]],1.23);
  for(const v of [.205,.41])palmInk.stroke([[0,v],[1,v]],.55,true);
  palmInk.stroke([[start/N,.58],[(N+end)/N,.58]],.48,true);
  // Walk the boundary in the same direction as the thumb's first ring.
  const rim=[];
  const collect=(k,j)=>rim.push(back[k][(j+N)%N]);
  for(let k=base+3;k<tip;k++)collect(k,start);
  for(let j=start;j>end;j--)collect(tip,j);
  for(let k=tip;k>base;k--)collect(k,end);
  for(let j=end;j<start;j++)collect(base,j);
  for(let k=base;k<base+3;k++)collect(k,start);
  // Ease each corner of the thumb gusset into a round cut.
  const position=new T.Float32BufferAttribute(pos,3);
  function ease(ids){
    const points=ids.map(i=>P().fromBufferAttribute(position,i));
    for(let i=1;i<ids.length-1;i++){
      const d=points[i].clone().lerp(points[i-1].clone().lerp(points[i+1],.5),.51);
      position.setXYZ(ids[i],d.x,d.y,d.z);
    }
  }
  for(let pass=0;pass<4;pass++){
    ease([rim.at(-1),...rim,rim[0]]);
    for(const row of dorsal)ease(row);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',position);
  g.setAttribute('foldShade',new T.Float32BufferAttribute(shade,1));
  g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  g.setIndex(ix);g.computeVertexNormals();printSkin(g,panels);b.add(g,null,gloveShell,'leather');
  if(!left)rim.push(...rim.splice(1).reverse());
  return rim.map(i=>({point:P().fromBufferAttribute(position,i),
    normal:P().fromBufferAttribute(g.attributes.normal,i),shade:shade[i]}));
}
function thumb(b,s,socket,raised=false){
  // Seat the base in the thumb-index web. The first metacarpal opposes the
  // grip and the last two bones lie over the nearest face switch.
  const nodes=raised?[
    [34,88,34,12,11],[28,95,33,18,17],[21,103,32,21,20],[12,111,34,20,18],
    [3,119,37,18,16],[-8,131,39,15,14],[-19,142,33,14,13],[-28,152,23,14,12.5],
    [-34,158,13,13,12],[-36,161,3,12.5,11],[-35,161,-6,11.5,10],[-32,157,-13,8,7.5],[-28,151,-18,.5,.5]
  ]:s>0?[
    [34,88,34,12,11],[28,95,33,18,17],[21,103,32,21,20],[12,111,34,20,18],
    [3,117,36,18,16],[-6,122,36,15,14],[-15,128,33,14,13],[-23,134,29,14,12.5],
    [-30,139,24,13,12],[-35,143,18,12.5,11],[-37,145,11,11.5,10],[-35,143,6,8,7.5],[-33,138.6,1.7,.5,.5]
  ]:[
    [4,24,38,15,12],[13,30,39,18,17],[23,34,40,20,18],[32,38,40,18,16],
    [40,42,38,16,14],[46,46,32,15,14],[50,47,24,14,13],[51,47,15,13,12],
    [51,47,6,13,12],[48,47,-2,12.5,11.5],[44,46,-10,12,10.5],[42,42.3,-15,8,7.5],[39,38.3,-18,.5,.5]
  ];
  const outer=half*s;
  const shell=tailored(b,nodes,0x5b6256,'leather',{
    axis:Y,n:socket.length,m:42,wrinkle:.19,bias:s*3,socket,
    crease:(t,a)=>.98*knuckle(t,a,.385)+1.04*knuckle(t,a,.64)
      +.086*Math.exp(-((t-.572)**2)*153)-.061*Math.exp(-((t-.482)**2)*212)
      -.105*max(0,-cos(a-outer))**4+.04*cos(2*a)*sin(Math.PI*t)
  });
  // A saddle-shaped reinforcement across the web of the thumb, then a
  // separately sewn wrap around the fleshy pad which touches the switch.
  applique(b,shell,t=>[.04+.439*t,outer+s*(.79*t+.05),.15+1.07*sin(Math.PI*t)**.53],pad,'leather',17,11);
  applique(b,shell,t=>[.655+.267*t,outer+s*(.65+.34*t),.18+1.34*sin(Math.PI*t)**.44],0x464f48,'leather',15,13);
  shell.seam(outer-s*.96,.12,.88,1.12);
  shell.seam(outer-s*1.086,.14,.86,.51,true);
}
function stickHand(b){
  // The trigger stands proud of the grip. The index rides higher and farther
  // forward while the bent middle and ring fingers draw in under the switch.
  return flightGlove(b,1,[
    [64,37,92,16,17],[65,36,76,32,32],[66,36,71,35,34],[66,36,68,35,34],
    [67,35,65,33,31],[67,35,62,33,31],[68,35,60,34,32],[68,34,58,36,34],
    [69,34,56,37,35],[70,34,53,37,34],
    [72,33,49,37,33],[73,33,45,38,32],[74,33,39,39,31],[76,33,32,41,29],
    [77,33,24,42,26],[78,34,16,43,24],[78,35,9,44,21],[78,36,2,44,18]
  ],[
    {r:11.8,path:[[110,36,-4,0,1],[111,36,-16,7,1.06],[111,34,-28,14,1],
      [112,30,-39,34,1.05],[112,23,-48,49,.98],[111,14,-54,65,.94],[110,4,-58.6,82,.92],
      [108,-6,-58.6,100,.97],[107,-14,-55,123,.9],[106,-20,-49,138,.85],
      [105,-24,-42,151,.81],[104,-26,-37,158,.62],[103,-27,-34,162,.08]]},
    {r:11.65,path:[[88,39,-6,0,1],[89,39,-16,12,1.08],[90,36,-27,24,1.02],
      [90,30,-36,43,1.07],[89,21,-42,61,1],[88,10,-45,79,.93],[87,-1,-46.2,94,.91],
      [85,-12,-44,109,.98],[84,-21,-39,131,.91],[83,-27,-31,151,.89],
      [82,-30,-21,170,.85],[81,-30,-14,182,.66],[81,-29,-10,189,.08]]},
    {r:10.85,path:[[66,39,-5,0,1],[67,39,-15,14,1.07],[68,34,-25,29,1.01],
      [68,27,-34,49,1.04],[67,18,-40,65,.98],[66,8,-43.2,80,.94],[65,-2,-43.2,95,.91],
      [64,-13,-41,113,.98],[63,-21,-36,132,.92],[62,-27,-28,152,.88],
      [61,-29,-19,171,.85],[61,-29,-12,183,.64],[61,-28,-8,192,.08]]},
    {r:9.65,path:[[46,35,-3,0,1],[46,34,-11,17,1.06],[47,30,-20,29,1.01],
      [47,24,-28,47,1.04],[47,17,-34,59,.96],[46,8,-38,72,.94],[46,0,-39.35,91,.93],
      [45,-9,-38,106,.99],[45,-17,-34,131,.93],[45,-22,-28,151,.89],
      [45,-25,-21,163,.83],[45,-26,-16,171,.65],[45,-26,-12,176,.08]]}
  ]);
}

// Interpolate between anatomically posed meshes. The intermediate target
// clears the adjacent switches as the thumb lifts onto the release button.
function releaseThumb(batch,socket){
  const make=up=>{
    const b=batch('Right thumb');thumb(b,1,socket,up);
    return b.build().children[0];
  };
  const mesh=make(false),g=mesh.geometry,to=make(true).geometry.attributes;
  const p=g.attributes.position,mid=p.clone();
  for(let i=0;i<p.count;i++){
    const t=min(1,max(0,-p.getX(i)/34));
    mid.setXYZ(i,(p.getX(i)+to.position.getX(i))*.5-t*5,
      (p.getY(i)+to.position.getY(i))*.5+t*7,(p.getZ(i)+to.position.getZ(i))*.5+t*4);
  }
  const bent=new T.BufferGeometry();
  bent.setAttribute('position',mid);bent.setIndex(g.index);bent.computeVertexNormals();
  for(let i=0;i<socket.length;i++)bent.attributes.normal.copyAt(i,g.attributes.normal,i);
  g.morphAttributes.position=[mid,to.position];
  g.morphAttributes.normal=[bent.attributes.normal,to.normal];
  mesh.updateMorphTargets();
  let amount=0,prev=null,shots=0,pressed=0;
  return {mesh,update(dt,m){
    if(m!==prev){amount=pressed=0;prev=m;shots=m?.shots||0}
    if((m?.shots||0)>shots){pressed=.24;shots=m.shots}
    const ready=m?.id===0?m.ready:(m?.id===5||m?.id===7)&&m.phase&&m.target&&m.aim>.51&&!m.rockets?.length&&!m.bomb;
    const goal=pressed>0?1:ready?.83:0;
    // A snap shot without a prior lock still has to bottom out on the switch.
    const speed=pressed>0?7.5:3.4;
    pressed=max(0,pressed-dt);
    amount+=Math.sign(goal-amount)*min(abs(goal-amount),dt*speed);
    mesh.morphTargetInfluences[0]=1-abs(2*amount-1);
    mesh.morphTargetInfluences[1]=max(0,2*amount-1);
  }};
}
function throttleHand(b){
  // The four fingers span the barrel at slightly different angles. Staggering
  // the first knuckles and distal joints produces a relaxed, cupped grip.
  const fingers=[14,-8.7,-30.7,-51].map((x,i)=>{
    const arc=[0,3,1,-4][i],reach=[0,4,1,-3][i],curl=[.45,.7,-.47,-2.8][i];
    return {r:[11.6,11.45,10.84,9.65][i],path:[
      [x,39+arc,-5-arc,2,1],[x,40+arc,-13-arc,7,1.09],[x-.3,39+arc,-21-arc,17,1],
      [x-1,36+arc,-29-arc,35,1.06],[x-1.5,30+arc,-36-arc*.42,51,.99],
      [x-2,22+arc,-40-curl,69,.94],[x-2.3,12+arc,-42-curl,84,.92],
      [x-2.4,3,-42-curl,94,.97],[x-2.2,-6-reach*.35,-41-curl,101,.88],
      [x-1.9,-15-reach*.62,-40,113,.87],[x-1.1,-23-reach,-37,130,.82],
      [x,-27-reach,-32,144,.63],[x+1,-29-reach,-28,153,.08]
    ]};
  });
  const socket=flightGlove(b,-1,[
    [-13,8,92,16,15],[-14,11,76,32,30],[-14,12,71,33,31],[-14,12,68,33,31],
    [-15,13,65,32,29],[-15,14,62,32,29],[-15,15,60,33,30],[-15,15,58,35,31],
    [-15,16,56,38,33],[-16,18,53,39,32],
    [-16,20,49,39,30],[-16,22,45,40,29],[-16,25,39,41,28],[-17,29,32,43,26],
    [-17,32,24,44,24],[-18,35,16,45,21],[-18,37,9,45,19],[-18,38,2,45,17]
  ],fingers);
  thumb(b,-1,socket);
}

function controlHat(b,at,type){
  const {cyl,box,ring,pose,rod}=b;
  pose(at,[half,0,0],()=>{
    cyl([0,0,0],12.1,3.4,black,'rubber',null,24,11.4);
    ring([0,1.2,0],10.9,1.08,0x505657,'steel',[-half,0,0],24);
    cyl([0,3,0],9.7,3.8,0x20262a,'rubber',null,20,7.2);
    if(type==='pickle'){
      ring([0,3,0],8.9,.91,0x737770,'steel',[-half,0,0],20);
      cyl([0,5,0],7.9,5,0x95231b,'paint',null,24);
      cyl([0,7.8,0],7.9,1.8,0xe03722,'paint',null,24,6.8);
      cyl([0,8.8,0],5.9,.38,0xf54a31,'paint',null,24);
      return;
    }
    cyl([0,5.2,0],5.8,4.7,0x676b67,'steel');
    if(type==='trim'){
      cyl([0,8.5,0],7.3,5.7,0x636960,'rubber',null,20,10.4);
      for(let j=0;j<16;j++){
        const a=j*tau/16,cs=cos(a),sn=sin(a);
        rod([7.2*cs,6.6,7.2*sn],[10.1*cs,11.1,10.1*sn],.83,0x929287,'rubber',5);
      }
      for(let i=1;i<5;i++)ring([0,11.3+.18*i,0],i*2.15,.69,0x898d80,'rubber',[-half,0,0],18);
      for(let i=0;i<4;i++)box([6*cos(i*half),12.2,6*sin(i*half)],7,1.4,2.2,0xb2af99,'rubber',.6,[0,-i*half,0]);
    }else{
      const tms=type==='tms',base=tms?0x393e40:0x77796c;
      box([0,8.6,0],tms?15:11,6.8,tms?14:11,base,'rubber',3);
      for(let j=0;j<4;j++){
        pose([0,0,0],[0,j*half,0],()=>{
          box([7,9.9,0],9.7,6.9,tms?9:6,base,'rubber',1.7,[0,0,.21]);
          for(let k=0;k<3;k++)box([6.8+k*1.7,13.45+k*.34,0],.97,1,tms?8:5,tms?0x616563:0xb1ad9c,'rubber');
        });
      }
      cyl([0,12,0],3.35,.89,tms?black:0x565b53,'rubber');
    }
  });
}

function stick(b,batch){
  const {box,cyl,rod,pose,ring,pipe}=b;
  cyl([0,8,0],15.3,39,0x44474a,'steel');
  for(let j=0;j<5;j++){
    cyl([0,12+j*4.9,0],26-j*1.6,5.5,0x202629,'rubber',null,22,22-j*1.6);
    ring([0,10+j*4.9,0],25-j*1.6,1.45,0x323637,'rubber',[-half,0,0],22);
  }
  // The moulded grip flares into the heel rest and the angled thumb plate.
  tailored(b,[[2,23,1,17,19],[2,26,1,25,26],[3,30,0,33,31],[3,35,-1,31,29],[3,40,-2,22,26],
    [1,54,-4,19,24],[-1,67,-7,19,26],[-1,84,-11,21,25],[1,101,-15,22,23],
    [0,118,-19,26,25],[-4,127,-20,23,22],[-7,137,-21,16,11]],0x252a2d,'rubber',{n:22});
  box([-2,111,-42],19,26,13,0xac2c21,'paint',4,[.21,0,0]);
  box([0,56,-28.4],16,28,8,rim,'steel',3,[-.14,0,0]);
  rod([19,117,-36],[-20,117,-36],5.1,darkMetal,'steel');
  rod([-22,117,-36],[-20,117,-36],3.8,alloy,'steel');
  const q=turn(Y,-.68).multiply(turn(X,-.83)).multiply(turn(Z,.12));
  pose([-12,138,-6],q,()=>{
    const cast=tailored(b,[[8,-10,-41,3,3],[5,-5,-36,19,14],[3,-1,-26,31,24],
      [0,0,-13,40,30],[-1,0,-4,41,31],[-1,0,0,39.4,29],[-1,0,1,34,25],[-1,0,1.05,.1,.1]],0x272d31,'rubber',{n:32});
    cast.rib(.60,.72,0x101619);
    cast.rib(.69,.59,0x555d5c);
    cast.rib(.73,.63,0x171b1e);
    controlHat(b,[-19,11,1],'pickle');
    controlHat(b,[8,13,1],'trim');
    controlHat(b,[-13,-13,1],'tms');
    controlHat(b,[16,-11,1],'dms');
    for(const [x,y] of [[-34,-2],[32,4],[-4,21],[3,-23]]){
      cyl([x,y,.4],2.45,2.8,darkMetal,'steel',[half,0,0],12);
      cyl([x,y,1.9],1.62,.43,alloy,'steel',[half,0,0],10);
      box([x,y,2.18],2.7,.54,.17,black,'rubber',0,[0,0,.21*y]);
    }
    pipe([[-32,16,-2],[-26,22,2],[-17,25,4],[-10,23,3],[-6,21,0]],1.74,0x393e42);
  });
  pose([-36.75,108,-4.2],[0,-1.29,0],()=>{
    box([0,-3,-7],31,37,26,0x262c2e,'rubber',10);
    controlHat(b,[0,2,5.2],'tms');
  });
  const release=releaseThumb(batch,stickHand(b)),group=b.build();
  group.add(release.mesh);
  return {group,release};
}

function throttle(b){
  const {box,cyl,rod,pose,ring,ellipsoid}=b;
  box([0,100,0],14,172,21,0x515859,'steel',3);
  box([0,150,0],36,71,32,plate,'paint',5);
  pose([0,187,0],[.04,0,0],()=>{
    box([-9,0,0],108,56,64,0x212529,'rubber',14);
    for(let i=0;i<12;i++)box([-53+i*8,26,0],2,5,42,0x363c3d,'rubber');
    box([41,-6,0],26,74,72,0x303639,'rubber',9);
    rod([49,17,-12],[62,17,-12],11,0x171a1c,'rubber');
    rod([57,17,-12],[66,17,-12],7,0x7c8483,'steel');
    for(let i=0;i<5;i++)ring([58+i*1.5,17,-12],7.3,.43,0xabada4,'steel',[0,half,0]);
    rod([65,17,-12],[67,17,-12],6.6,0x3f4442,'rubber',20,5.5);
    for(let i=-1;i<=1;i++)box([67.1,17+2.6*i,-12],.7,.94,8-abs(i),0x727974,'rubber');
    rod([49,-11,15],[61,-11,15],12,rubber,'rubber');
    box([61.8,-11,15],8,9,22,rim,'paint',2);
    box([61.8,-11,15],8,22,9,rim,'paint',2);
    // Dissimilar cap profiles help the pilot find the switches by feel.
    cyl([35,31,-13],10,6,black,'rubber',null,24,8);
    cyl([35,35,-13],7.4,4.8,0x515657,'rubber',null,24,9.6);
    for(let j=0;j<3;j++)ring([35,37.46,-13],2.6+2.68*j,.62,0x888b80,'rubber');
    for(let j=0;j<12;j++){
      const a=tau*j/12;
      rod([35+7.3*cos(a),33,-13+7.3*sin(a)],[35+9.4*cos(a),37,-13+9.4*sin(a)],.59,0x858980,'rubber',5);
    }
    ring([35,32,17],7.8,1.4,black,'rubber');
    cyl([35,33,17],7,5,crimson,'paint',null,20);
    cyl([35,35.9,17],7,1.6,0xd83a2f,'paint',null,20,5.9);
    for(const [y,z] of [[22,-27],[-29,-23],[-29,24]]){
      rod([52,y,z],[54.6,y,z],3.2,black,'rubber',12);
      rod([54.4,y,z],[55.2,y,z],2.28,0x929895,'steel',10);
      box([55.23,y,z],.25,3.21,.62,black,'rubber',0,[z*.31,0,0]);
    }
    ellipsoid([-63,1,0],12,24,26,plate,'rubber');
    box([-29,-28,-15],34,19,19,0x454a4a,'rubber',5);
    box([-20,-9,36],62,18,13,0x4b5050,'rubber',5);
    box([21,-19,40],13,23,16,crimson,'paint',4);
    for(const x of [-32,-12,8])cyl([x,-9,43],2,2.1,alloy,'steel',[half,0,0]);
    throttleHand(b);
  });
  return b.build();
}

// The case, bezel and fluted crown all share the sleeve mesh. The three
// hands share one small dynamic buffer and advance four times per second.
function fieldWatch(b,cuff){
  const {box,cyl,ring,label,rod}=b;
  const p=[],idx=[];
  const binding=[[.309,-1.4],[.31,1.39],[.317,2.2],[.378,2.28],[.442,2.35],[.51,2.28],
    [.574,2.2],[.581,1.39],[.582,-1.4]];
  for(const [j,[t,d]] of binding.entries())for(let i=0;i<36;i++){
    p.push(...cuff.at(t,i*tau/36,d));
    if(j){
      const q=36*(j-1)+i,r=36*(j-1)+(i+1)%36;
      idx.push(q,q+36,r,r,q+36,r+36);
    }
  }
  const band=new T.BufferGeometry();
  band.setAttribute('position',new T.Float32BufferAttribute(p,3));band.setIndex(idx);
  const chart=b.chart(257,22);
  for(const t of [.284,.716])chart.stroke([[0,t],[1,t]],.49,true);
  band.computeVertexNormals();printSkin(band,[{rows:panelRows(binding.length,36),chart}]);
  b.add(band,null,0x252d29,'seat');
  const center=[16.9,36.5,-187],tilt=[.124,0,-.421];
  b.pose(center,tilt,()=>{
    for(const side of [-1,1]){
      box([side*21,-1,0],11,5.4,21,0x2f342f,'seat',1.8,[0,0,-side*.44]);
      rod([side*23,.65,-12.4],[side*23,.65,12.4],1.23,alloy,'steel');
      for(const z of [-11.4,11.4]){
        box([side*19.5,2.76,z],11.2,6.2,3.5,0x575e5f,'steel',1.3,[0,0,-side*.39]);
        cyl([side*22,.93,z*1.156],1.23,.66,alloy,'steel',[half,0,0],8);
      }
    }
    cyl([0,2.1,0],21,6.5,0x222928,'steel',null,40,22.3);
    cyl([0,6,0],22.2,2.8,0x83878a,'steel',null,44,22);
    cyl([0,7.7,0],22.5,2.4,0x202627,'steel',null,48,21.8);
    for(let i=0;i<36;i++){
      const a=tau*i/36;
      box([22*sin(a),8,22*cos(a)],1.69,3.47,1.15,i%3?0x515656:0x7b807e,'steel',0,[0,a,0]);
    }
    ring([0,9.89,0],20.5,.61,0x989d99,'steel',[-half,0,0],44);
    ring([0,9.34,0],18.2,.82,0x383f41,'steel',[-half,0,0],44);
    for(let j=0;j<5;j++)cyl([0,4.6,-21-j*.81],3.15,j%2?.87:.66,j%2?darkMetal:alloy,'steel',[half,0,0]);
    b.pose([0,0,0],[0,half,0],()=>{
      label([0,9.1,0],36.2,36.2,({w,disc,text,line})=>{
        const h=w/2,ink='#e1e1c4';
        disc(h,h,h+.3,'#10191f');disc(h,h,15.2,'#192328');
        for(let i=0;i<60;i++){
          const a=i*tau/60,x=sin(a),y=-cos(a);
          const r=i%5?16.1:14.3;
          line(h+r*x,h+r*y,h+17.2*x,h+17.2*y,ink,i%5?.276:1.08);
          if(i%5===0){
            text(String(i/5||12),h+12.15*x,h+12.15*y,3.5,ink,700);
            if(i%15)text(String(i/5+12),h+8.53*x,h+8.53*y,1.77,'#c6a476',500);
          }
        }
        text('UTC',h,h-5.8,1.91,ink);text('24 H',h,h+6.1,1.74,'#95acad');
      },[-half,0,0],3,true);
      cyl([0,10.1,0],1.16,1.9,0x838781,'steel',null,14);
      cyl([0,11.2,0],.72,.52,0xe95d3e,'steel',null,12);
    });
  });
  const g=new T.BufferGeometry(),v=new T.BufferAttribute(new Float32Array(45),3).setUsage(T.DynamicDrawUsage);
  const tri=[],colors=[];
  for(let j=0;j<3;j++){
    const k=j*5,color=new T.Color(j===2?0xf25b36:0xe5e2c0);
    tri.push(k,k+2,k+1,k,k+3,k+2,k,k+4,k+3);
    for(let i=0;i<5;i++)colors.push(color.r,color.g,color.b);
  }
  g.setIndex(tri);g.setAttribute('position',v);g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const hands=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true}));
  hands.name='Watch hands';hands.position.set(...center);
  hands.quaternion.copy(rotation(tilt)).multiply(turn(Y,half));
  g.boundingSphere=new T.Sphere(P(0,10,0),17);
  function needle(j,a,l,r){
    const x=sin(a),z=-cos(a),y=9.46+.39*j;
    const set=(k,u,d)=>v.setXYZ(j*5+k,x*d-z*u,y,z*d+x*u);
    set(0,-r,-3.3);set(1,-r,l-2);set(2,0,l);set(3,r,l-2);set(4,r,-3.3);
  }
  let prev;
  return {hands,update(time){
    const t=Math.floor(time*4)/4;
    if(prev===t)return;
    prev=t;
    needle(0,tau*(10+8/60+t/3600)/12,10.6,1.03);
    needle(1,tau*(8+t/60)/60,14.11,.65);
    needle(2,tau*t/60,15.9,.245);
    v.needsUpdate=true;
  }};
}

// The inside of a bent sleeve bunches up around the elbow. The outside
// stays in tension, with diagonal folds fanning out from the inner bend.
function gathered(t,a,s){
  const inside=(1+cos(a))*.5,side=sin(a)*s;
  const fold=(x,w)=>.067*Math.exp(-((x/w+.99)**2))-.115*Math.exp(-((x/w-.35)**2)*1.74);
  return (.19+.81*inside)*(
    fold(t-.255+.085*side,.032)+fold(t-.36-.057*side+.015*cos(3*a),.042)
    +fold(t-.56+.092*side,.026)+.87*fold(t-.66-.061*side,.034)
  );
}
// Both forearms run along local -Z. There is no stretching at full power,
// so the diameter of the cuff, strap and watch stays constant in flight.
function forearm(b,s){
  const {box,cyl,pose,ring}=b;
  // The muscle on the thumb side rotates over the ulna when the palm
  // turns down on the throttle. Loose material pinches into the cuff.
  function crease(t,a){
    const angle=a-(s<0?.19:half)+s*.86*t;
    const radius=.11*Math.exp(2.4*(cos(angle)-1)-((t-.28)**2)*19);
    const fold=.06*sin(27*t-3*s*sin(a))*Math.exp(-((t-.7)**2)*64);
    return radius+fold+gathered(t,a-half,s)*.69;
  }
  const sleeve=tailored(b,[
    [0,0,-80,52,49],[0,0,-86,52,49],[0,0,-94,53,49],[-s,1,-102,53,48],
    [-s*2,2,-111,52,47],[-s*3,3,-122,49,45],[-s*3,3,-132,47,45],
    [-s*2,2,-141,46,44],[-s,1,-149,46,44],[0,1,-156,40,39],
    [0,1,-166,35,33],[0,0,-178,30,28]
  ],fatigue,'seat',{axial:true,elbow:0,n:28,m:39,wrinkle:.63,tension:.7,bias:6.7*s,crease});
  const line=t=>half+s*(.63-.28*t+.05*sin(7*t));
  sleeve.seam(line,.11,.84);
  sleeve.seam(t=>line(t)-s*.073,.12,.83,.53,true);
  sleeve.seam(half-s*.84,.22,.85,1.04);
  sleeve.hem(.785,1.1);
  // Rolled knit opening at the wrist. The turned edge overlaps the
  // elasticated glove even at full burner, where the hand angles down.
  const cuff=tailored(b,[
    [0,1,-146,42,40],[0,1,-153,48,46],[0,1,-161,46,45],[0,0,-173,42,40],
    [0,0,-187,40,40],[0,0,-198,38,38],[0,0,-204,40,39],[0,0,-212,40,39],
    [0,0,-216,41,40],[0,0,-219,29,28]
  ],0x4c513f,'seat',{axial:true,wrinkle:.29,bias:7*s,n:28,
    crease:(t,a)=>.055*cos(9*a+2*sin(a)+7*t)*Math.exp(-((t-.26)**2)*25)
      +.033*cos(12*a-3*t)*Math.exp(-((t-.77)**2)*82)});
  for(const t of [.11,.34,.59,.82,.92])cuff.hem(t,1.04);
  for(const t of [.151,.568,.785])cuff.hem(t,.52,true);
  cuff.seam(half+.76*s,.15,.81,.92);
  cuff.seam(half+.68*s,.15,.81,.48,true);
  const watch=s<0?fieldWatch(b,cuff):null;
  // Hook-and-loop tab with a stitched perimeter and a blackened press stud.
  if(!watch)pose([-s*12,37,-193],[.145,0,.33*s],()=>{
    box([0,0,0],33,6,22,0x202622,'seat',2);
    b.flap([0,3.1,0],30,2.1,19,0x373d31,1,false,ink=>{
      ink.stroke([[.1,.12],[.9,.12],[.9,.88],[.1,.88],[.1,.12]],.48,true);
    });
    cyl([-s*8,4.68,0],4.9,2.1,0x252a29,'steel');
    ring([-s*8,5.65,0],3.76,.64,0x666b64,'steel');
  });
  const group=b.build();
  if(watch)group.add(watch.hands);
  return {group,watch};
}
function upperSleeve(b,s){
  const sleeve=tailored(b,[
    [-s*35,56,0,2,2],[-s*23,42,0,45,46],[-s*10,14,0,62,61],
    [-s*3,-24,0,65,68],[0,-61,0,61,63],[0,-92,0,59,58],
    [0,-118,0,60,62],[0,-145,0,55,59],[0,-166,0,53,56],
    [0,-184,0,52,55],[0,-202,-8,51,54],[0,-218,-18,49,53],
    [0,-231,-31,48,52],[0,-240,-46,48,52],[0,-245,-60,49,52],
    [0,-246,-69,49,52],[0,-246,-75,49,52],[0,-246,-80,49,52]
  ],fatigue,'seat',{elbow:1,axis:Z,wrinkle:.92,bias:4.1*s,n:28,m:51,
    crease:(t,a)=>gathered(1.62*(1-t),a-Math.PI,-s)
      +.054*sin(73*t+2.2*cos(a)+s)*Math.exp(-((t-.681)**2)*45)});
  for(const a of [Math.PI-.76,Math.PI+.76]){
    sleeve.seam(a,.13,.76);
    sleeve.seam(a+.08,.13,.76,.52,true);
  }
  sleeve.hem(.304,1.65);
  sleeve.hem(.325,.57,true);
  return b.build();
}

// Bend one continuous sleeve about the elbow. The 28 vertices of its final
// ring coincide with the forearm in every pose. Rest coordinates also cover
// duplicate vertices at the fabric's UV seam, so the seam cannot split.
function elbowFlex(upper,arm){
  const g=upper.children[0].geometry,{position,normal}=g.attributes;
  const pivot=P(0,-246,0),q=new T.Quaternion(),last=new T.Quaternion(0,0,0,0);
  const points=[],p=P(),n=P(),smooth=T.MathUtils.smoothstep;
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i);
    const w=smooth(Math.atan2(-p.y-166,p.z+80),0,half);
    if(w>0)points.push({i,w,p:p.clone().sub(pivot),n:P().fromBufferAttribute(normal,i)});
  }
  position.setUsage(T.DynamicDrawUsage);normal.setUsage(T.DynamicDrawUsage);
  g.computeBoundingSphere();g.boundingSphere.radius+=55;
  // The shoulder and upper arm move with their parent. Only upload the
  // rows bending around the elbow, including the final UV duplicates.
  const start=3*points[0].i,count=3*(points.at(-1).i+1)-start;
  function upload(attr){
    attr.clearUpdateRanges();
    attr.addUpdateRange(start,count);
    attr.needsUpdate=true;
  }
  return ()=>{
    q.copy(upper.quaternion).invert().multiply(arm.quaternion);
    if(abs(q.dot(last))>1-1e-9)return;
    last.copy(q);
    for(const point of points){
      p.copy(point.p).applyQuaternion(q).lerp(point.p,1-point.w).add(pivot);
      n.copy(point.n).applyQuaternion(q).lerp(point.n,1-point.w).normalize();
      position.setXYZ(point.i,p.x,p.y,p.z);
      normal.setXYZ(point.i,n.x,n.y,n.z);
    }
    upload(position);upload(normal);
  };
}

// Intersect the upper and lower arm reach circles in the elbow plane.
// Pick the solution behind the wrist, leaving the shoulder fixed and the
// palm in firm contact with the moving control.
function articulatedArm(batch,s,handle,wrist){
  const name=s>0?'Right':'Left';
  const upper=upperSleeve(batch(name+' shoulder'),s);
  const {group:arm,watch}=forearm(batch(name+' sleeve'),s);
  const bend=elbowFlex(upper,arm);
  const shoulder=upper.position.set(s*214,-198,192),hand=P(),dir=P(),down=P(0,-1,0),ahead=P(0,0,-1);
  return {arm,upper,move(f){
    hand.copy(wrist).applyQuaternion(handle.quaternion).add(handle.position);
    const load=min(7,max(-3,(f.g??1)-1));
    const x=s*((s<0?292:305)+load*.52)+(f.roll||0)*2;
    const a2=246**2-(x-shoulder.x)**2,b2=216**2-(x-hand.x)**2;
    const dy=hand.y-shoulder.y,dz=hand.z-shoulder.z,d=Math.hypot(dy,dz);
    const l=(a2-b2+d*d)/(2*d),h=Math.sqrt(max(0,a2-l*l));
    arm.position.set(x,shoulder.y+(dy*l+dz*h)/d,shoulder.z+(dz*l-dy*h)/d);
    upper.quaternion.setFromUnitVectors(down,dir.subVectors(arm.position,shoulder).normalize());
    arm.quaternion.setFromUnitVectors(ahead,dir.subVectors(hand,arm.position).normalize());
    // Slightly turn the forearm about its long axis as the wrist extends.
    // The watch and cuff rotate together, leaving the hand planted.
    arm.rotateZ(s<0?-.12+.17*handle.rotation.x:.18+.67*handle.rotation.z);
    bend();
    watch?.update(f.time||0);
  }};
}

// The static batches surround the pilot. Pack triangles in bands below
// the design eye so forward views submit a single prefix of each index
// buffer. A wider lens or lower gaze simply includes more of the bands.
function forwardView(){
  const slopes=[.3,.42,.5,.62,.68,.73,.76,.79,.82,.85,.89,.93,1,1.1,1.2,1.35,1.6];
  const clearance=46,clip=new T.Matrix4();
  return group=>{
    for(const mesh of group.children){
      const g=mesh.geometry,ix=g.index.array,pos=g.attributes.position;
      const band=new Uint8Array(pos.count),ends=new Uint32Array(slopes.length+1);
      let width=0;
      for(let i=0;i<pos.count;i++){
        width=max(width,abs(pos.getX(i)));
        const y=pos.getY(i)+clearance,z=min(0,pos.getZ(i));
        let k=0;
        while(k<slopes.length&&y<slopes[k]*z)k++;
        band[i]=k;
      }
      // Classify a triangle by its highest vertex. Stable counting sort
      // keeps the full shadow mesh without a second copy of the indices.
      const bins=new Uint8Array(ix.length/3);
      for(let i=0,j=0;i<ix.length;i+=3,j++){
        const k=min(band[ix[i]],band[ix[i+1]],band[ix[i+2]]);
        bins[j]=k;ends[k]+=3;
      }
      for(let i=1;i<ends.length;i++)ends[i]+=ends[i-1];
      const cursor=new Uint32Array(ends.length),sorted=new ix.constructor(ix.length);
      cursor.set(ends.subarray(0,-1),1);
      for(let i=0,j=0;i<ix.length;i+=3,j++){
        const k=bins[j],at=cursor[k];
        cursor[k]+=3;
        sorted[at]=ix[i];sorted[at+1]=ix[i+1];sorted[at+2]=ix[i+2];
      }
      g.index.array=sorted;
      g.setDrawRange(0,ix.length);
      mesh.onBeforeRender=(renderer,scene,camera)=>{
        clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
        // Bottom clip plane in local millimetres, y_clip + w_clip >= 0.
        // A skipped vertex has y < slope * min(z,0) - clearance.
        // Bound the lateral term across the entire mesh (including yaw).
        const e=clip.elements,a=e[1]+e[3],b=e[5]+e[7],c=e[9]+e[11],d=e[13]+e[15];
        if(b<=0||c>0||abs(a)*width+d>=b*clearance)return;
        for(let i=0;i<slopes.length;i++)if(b*slopes[i]>=-c){
          g.setDrawRange(0,ends[i]);
          break;
        }
      };
      mesh.onAfterRender=()=>g.setDrawRange(0,sorted.length);
    }
    return group;
  };
}

export function createInterior(compact=false){
  const group=new T.Group(),unit=new T.Group();
  group.name='F-16C cockpit';unit.name='Seat and controls';unit.scale.setScalar(.001);
  group.add(unit);
  const atlas=markings(compact);atlas.clothing=tailoring(compact);
  const shadowDetails=[];
  const materials=surfaces(atlas),batch=factory(atlas,materials,shadowDetails);
  const cull=forwardView();
  const structure=batch('Canopy sills and foot wells',0);
  bay(structure);ejectionSeat(structure);unit.add(cull(structure.build()));
  const controls=batch('Console switchgear',1);
  consoles(controls);unit.add(cull(controls.build()));
  const pilot=batch('Flight suit',3);
  legs(pilot);unit.add(cull(pilot.build()));
  const {group:sidestick,release}=stick(batch('Right side stick'),batch),lever=throttle(batch('Throttle gate'));
  sidestick.position.set(289,-468,-172);lever.position.set(-286,-553,-145);
  const pedals=[foot(batch('Left pedal')),foot(batch('Right pedal'))];
  const arms=[articulatedArm(batch,-1,lever,P(-14,194,65)),articulatedArm(batch,1,sidestick,P(36,65,68))];
  unit.add(sidestick,lever,...pedals);
  for(const {arm,upper} of arms)unit.add(arm,upper);
  atlas.tex.needsUpdate=true;
  let lastTier=4;
  function update(dt,f,m,w,camera,tier=4){
    if(lastTier!==tier){
      for(const {obj,minTier} of shadowDetails)obj.castShadow=tier>=minTier;
      lastTier=tier;
    }
    // A force-sensing stick has very little travel. The exaggerated few
    // millimetres of tip motion let the pilot verify the input at a glance.
    sidestick.rotation.set(.051*(f.pitch||0),0,-.05*(f.roll||0));
    release.update(dt,m);
    lever.rotation.x=.39-.741*(f.lever??f.throttle??0)-.154*(f.burner||0);
    for(let i=0;i<2;i++){
      const side=i?1:-1,deflection=side*(f.yaw||0);
      arms[i].move(f);
      pedals[i].position.set(155*side,-865,-818-24*deflection);
      pedals[i].rotation.x=-.115*(f.brake||0)-.036*deflection;
    }
  }
  update(0,{});
  return {group,update};
}
