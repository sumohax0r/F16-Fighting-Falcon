// The wingtip rounds belong to the fighter itself. Additional range stores
// attach only to the active airframe and never to the aircraft on the ramp.
import * as T from './three.module.js';
import {catalog,remaining} from './payload.js';

const tau=2*Math.PI,signs=[-1,1];
const mix=(a,b,t)=>a+(b-a)*t;
const dim=0x343f45,nickel=0x929c9d,light=0xd5d4c4,ochre=0xe3a33f,blue=0x39759d;
const seams=[221,256,339,430,438,539,731,1047,1111,1134,1190,1226,1288,1380,1492];

// Filter between black oxide, nickel, brass and coated glass in the same
// fittings batch. The channels follow Three's roughness/metalness layout.
const finishes=new T.DataTexture(new Uint8Array([
  0,127,108,255, 0,76,183,255, 0,96,165,255, 0,39,83,255
]),4,1);
finishes.minFilter=finishes.magFilter=T.LinearFilter;
finishes.needsUpdate=true;
function coating(color){
  if(color===dim)return .125;
  if(color===light||color===nickel)return .375;
  const red=color>>16,blue=color&255;
  return blue>red+25?.875:red>blue+15?.625:.125;
}

// One linear atlas for every store. Red carries the depth of pressed ribs,
// screw heads and split lines, green the roughness of painted metal. Keep
// lettering out of the relief so stencils lie flat on the rolled skin.
let surface;
function finishMap(){
  if(surface||typeof document==='undefined')return surface??null;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=256;
  const c=canvas.getContext('2d');
  c.scale(.5,.5);
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  rect(0,0,2048,512,'#80cc00');
  for(const x of seams){
    rect(x-3,0,8,512,'#919f00');rect(x,0,2,512,'#2bfd00');
    for(let i=0;i<20;i++)rect(x-7,8+i*25.6,4,3,'#4d7d00');
  }
  for(const x of [1570,1901,1937,2016]){
    rect(x-3,0,6,256,'#998f00');
    for(let y=19;y<250;y+=27)rect(x-3,y-3,6,6,'#5b7100');
  }
  for(const y of [35,79]){
    rect(1617,y,261,10,'#9aba00');rect(1617,y+3,261,4,'#c0ab00');
  }
  for(let i=0;i<4400;i++){
    const x=(i*877)%2048,y=(i*397+Math.floor(i/7)*11)%512;
    rect(x,y,3+i%26,2,i%4?'rgba(106,152,0,.24)':'rgba(147,241,0,.34)');
  }
  rect(0,0,24,24,'#80ba00');
  surface=new T.CanvasTexture(canvas);
  surface.anisotropy=2;
  return surface;
}

// Axial markings on the shell and a separate UV island for stamped fins.
// Reserve a white texel in the upper left for unpainted edges and rings.
function livery(title,legend,full,bomb){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=full?2048:1024;canvas.height=full?512:256;
  const c=canvas.getContext('2d');
  if(!full)c.scale(.5,.5);
  c.fillStyle='#e7e9e6';c.fillRect(0,0,1536,512);
  const grad=c.createLinearGradient(0,0,1536,0);
  for(const [t,color] of [[0,'#a6aaac'],[.113,'#d1d5d9'],[.39,'#eff2f2'],[.735,'#dddfde'],[1,'#92999b']])grad.addColorStop(t,color);
  c.fillStyle=grad;c.fillRect(0,0,1536,512);
  let seed=81517;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<4300;i++){
    c.fillStyle='rgba(17,23,27,'+(.019+.107*rnd())+')';
    c.fillRect(rnd()*1536,rnd()*512,1+rnd()*(i%9===0?129:6),rnd()*1.78);
  }
  for(const x of seams){
    c.fillStyle='rgba(34,46,50,.11)';c.fillRect(x-4,0,8,512);
    c.fillStyle='#939c9e';c.fillRect(x,0,2,512);
    c.fillStyle='#fcfcf9';c.fillRect(x+3,0,1,512);
    for(let i=0;i<20;i++){
      c.fillStyle='#6d7376';c.fillRect(x-6,8+i*25.6,2.6,2.6);
    }
  }
  for(const side of signs){
    c.save();c.translate(768,256+128*side);c.scale(-side,-side);
    c.fillStyle='#475052';c.fillRect(-162,-33,13,73);
    c.font='900 23px Arial, sans-serif';c.fillText(title,-132,-8,194);
    c.font='bold 13px Arial, sans-serif';c.fillText(legend,-132,12,198);
    c.fillText('SERIAL   728  /  063',-132,32,186);
    for(let i=0;i<5;i++)c.fillRect(108,-23+i*9,92+rnd()*40,4);
    c.fillStyle='#848d8c';c.fillRect(-211,-87,342,2);
    for(const k of signs){
      c.beginPath();c.arc(211*k,56,14,0,tau);c.fillStyle='#898d8b';c.fill();
      c.beginPath();c.arc(211*k,56,11,0,tau);c.fillStyle='#d0d0c7';c.fill();
      c.fillStyle='#686b68';c.fillRect(211*k-3,51,6,10);
      // Witness paint crossing the latch, with split lines on the cover.
      c.fillStyle='#b9813f';c.fillRect(211*k+3,54,15,4);
      c.fillStyle='#78807e';c.fillRect(211*k-23,35,47,2);
      c.fillRect(211*k-23,76,47,2);
    }
    c.fillStyle='#4a5554';c.fillRect(77,-29,2,51);
    for(let i=0;i<31;i++)c.fillRect(103+4*i,36,i%4?1:3,13+i%2*4);
    c.font='bold 11px Arial';c.fillText('MFG  09  /  LOT  412',-131,53,121);
    // A chequered alignment tab and recessed latch on each side of the
    // motor section. Register the opening between the encircling seams.
    for(const x of [-295,290]){
      c.fillStyle='#8a928f';c.fillRect(x-21,-26,42,52);
      c.fillStyle='#e1e4dd';c.fillRect(x-19,-23,38,48);
      c.fillStyle='#556161';c.fillRect(x-11,-16,22,32);
      c.fillStyle='#adc0bf';c.fillRect(x-7,-11,7,21);
      c.fillStyle='#eda34d';c.fillRect(x+2,-9,7,17);
      for(let j=0;j<8;j++){
        c.fillStyle=j%2?'#687373':'#fffef1';
        c.fillRect(x-22+6*j,33,6,6);
      }
    }
    c.restore();
  }
  panelPaint(c,title,rnd,bomb);
  c.fillStyle='#ffffff';c.fillRect(0,0,24,24);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

// Share geometry and two draw calls per rigid store across all its stations.
// The articulated glide wings have separate pivots, with the same paint.
function casing(name,title,legend,length,full=false,bomb=false){
  const root=new T.LOD();
  root.name=name;
  const relief=finishMap();
  const matte=new T.MeshStandardMaterial({
    name:title+' paint',roughness:.606,metalness:.185,map:livery(title,legend,full,bomb),
    bumpMap:relief,roughnessMap:relief,bumpScale:.24,
    vertexColors:true,side:T.DoubleSide
  });
  const alloy=new T.MeshStandardMaterial({
    name:'Seeker and hinges',roughness:1,metalness:1,roughnessMap:finishes,metalnessMap:finishes,
    vertexColors:true,side:T.DoubleSide
  });
  let shell;
  function batch(material,name){
    const p=[],colors=[],uv=[],index=[],joins=[];
    const tint=new T.Color();
    // Collapse closed ends to a triangle fan. A shared centre gives the
    // dome one axial normal instead of a star of radial highlights.
    function grid(n,m,col,point,pole){
      let prev,prevPole;
      for(let j=0;j<=m;j++){
        const row=p.length/3,center=pole?.(j);
        for(let i=0;i<=(center?0:n);i++){
          const [x,y,z,c=col,u=.007,v=.982]=point(center?.5:i/n,j/m,j,i);
          p.push(x,y,z);tint.set(c);colors.push(tint.r,tint.g,tint.b);
          uv.push(material===alloy?coating(c):u,v);
        }
        if(j)for(let i=0;i<n;i++){
          const a=prev+i,b=row+i;
          if(!prevPole)index.push(a,center?row:b,a+1);
          if(!center)index.push(prevPole?prev:a+1,b,b+1);
        }
        prev=row;prevPole=center;
      }
    }
    function turn(col,sections,n=24,textured=false,orient=null){
      if(textured&&!shell)shell={col,sections};
      grid(n,sections.length-1,col,(u,v,j)=>{
        const [z,r,shade=col]=sections[j];
        if(u===0)joins.push(p.length/3,n);
        const x=r*Math.sin(u*tau),y=r*Math.cos(u*tau);
        const pt=orient?orient(x,y,z):[x,y,z];
        pt.push(typeof shade==='function'?shade(u):shade);
        if(textured)pt.push((z/length+.5)*.75,u);
        return pt;
      },j=>sections[j][1]===0);
    }
    function quad(c,a,b,d,e){
      grid(1,1,c,(u,v)=>[a,b,e,d][v*2+u]);
    }
    function plate(outline,holes,z){
      const start=p.length/3;
      const faces=T.ShapeUtils.triangulateShape(outline,holes);
      tint.set(dim);
      for(const loop of [outline,...holes])for(const {x,y} of loop){
        p.push(x,y,z);colors.push(tint.r,tint.g,tint.b);uv.push(coating(dim),.5);
      }
      for(const [a,b,c] of faces)index.push(start+a,start+b,start+c);
    }
    function finish(){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
      // Normalized 16-bit channels preserve dark glass and sub-texel
      // alignment on the 2K sheet while halving colour and UV traffic.
      for(const [key,data,size] of [['color',colors,3],['uv',uv,2]]){
        for(let i=0;i<data.length;i++)data[i]=Math.round(data[i]*65535);
        geo.setAttribute(key,new T.Uint16BufferAttribute(data,size,true));
      }
      geo.setIndex(index);geo.computeVertexNormals();geo.computeBoundingSphere();
      // UVs split at twelve o'clock. Keep the lighting continuous across
      // that edge, including the long highlight down the tank shoulders.
      const normals=geo.attributes.normal,a=new T.Vector3(),b=new T.Vector3();
      for(let i=0;i<joins.length;i+=2){
        const start=joins[i],end=start+joins[i+1];
        a.fromBufferAttribute(normals,start).add(b.fromBufferAttribute(normals,end)).normalize();
        normals.setXYZ(start,a.x,a.y,a.z);normals.setXYZ(end,a.x,a.y,a.z);
      }
      const mesh=new T.Mesh(geo,material);mesh.name=name;
      mesh.castShadow=mesh.receiveShadow=true;
      return mesh;
    }
    return {grid,turn,quad,plate,finish};
  }
  const body=batch(matte,title+' body'),metal=batch(alloy,title+' fittings');
  // Continue the band colours underneath the raised collars, so they stay
  // legible in the single distant draw and at shallow viewing angles.
  const paint=matte.map?.image.getContext('2d');
  body.stripe=(z,w,color)=>{
    if(!paint)return;
    const scale=1536/length,x=(z+length*.5)*scale;
    paint.fillStyle='#'+color.toString(16).padStart(6,'0');
    paint.fillRect(x,0,w*scale,512);
    paint.fillStyle='rgba(255,255,255,.42)';paint.fillRect(x,0,1,512);
    paint.fillStyle='rgba(0,0,0,.36)';paint.fillRect(x+w*scale-1,0,1,512);
  };
  // The distant copy reuses the actual shell stations, paint and outline
  // of each blade. Drop fasteners, shoes, bevels and internal parts as a
  // unit. Three selects the level per camera, including for pooled rounds.
  // At range the fins are only a few pixels wide. Keep the same paint
  // and skip the height derivatives and extra finish texture reads.
  const distantPaint=matte.clone();
  distantPaint.bumpMap=distantPaint.roughnessMap=null;
  distantPaint.roughness=.49;
  const distant=batch(distantPaint,title+' silhouette');
  function outline(target,angle,rows){
    const s=Math.sin(angle),c=Math.cos(angle);
    target.grid(1,rows.length-1,nickel,(u,v,j)=>{
      const [r,a,b,,color]=rows[j];
      return [s*r,c*r,u?b:a,color??rows[1][4]];
    });
  }
  body.outline=(angle,rows)=>outline(distant,angle,rows);
  function finish(nose,tail){
    const close=body.finish();
    close.add(metal.finish());
    distant.turn(shell.col,[...nose,...shell.sections,...tail],10,true);
    const far=distant.finish();
    far.visible=false;
    root.addLevel(close).addLevel(far,14*length,.12);
    return root;
  }
  function wing(rows){
    const panel=batch(rows?distantPaint:matte,'Glide wing');
    if(rows)outline(panel,Math.PI/2,rows);
    return panel;
  }
  return {root,body,metal,finish,wing,paint,distant};
}

// The right quarter of the atlas holds a stamped fin skin above
// a circular inspection cover. All projections use the same paint batch.
function panelPaint(c,title,rnd,bomb){
  const ink='#384448',chalk='#fffef3',code=title.split(' ')[0];
  function rect(x,y,w,h,color){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function disc(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
  }
  function rivet(x,y,r){
    disc(x,y+1,r+1,'#697171');disc(x,y,r,'#faf9ea');disc(x,y,r*.55,'#656865');
  }
  function panel(x,y,w,h){
    for(const [offset,color] of [[2,chalk],[0,'#818887']]){
      c.lineWidth=2;c.strokeStyle=color;c.beginPath();
      for(const [u,v] of [[6,0],[w-6,0],[w,6],[w,h-6],[w-6,h],[6,h],[0,h-6],[0,6]]){
        c.lineTo(x+u,y+v+offset);
      }
      c.closePath();c.stroke();
    }
    for(const u of [9,w-9])for(const v of [9,h-9])rivet(x+u,y+v,3);
  }
  if(bomb)for(let i=0;i<4;i++){
    const y=64+i*128;
    panel(358,y-29,65,58);
    for(let j=-2;j<=2;j++)rect(378,y+j*7,24,3,ink);
    panel(1145,y-37,71,74);
    disc(1180,y,19,ink);disc(1180,y,16,'#babcb5');
    rect(1168,y-2,24,4,ink);
    rect(449,y-1,76,3,'#a7aaa7');
    rect(965,y-1,73,3,'#a7aaa7');
    for(const x of [1306,1344]){
      rect(x,y-49,4,98,'#929795');rect(x+4,y-49,2,98,chalk);
      for(let v=-48;v<=48;v+=16)rivet(x+11,y+v,2.5);
    }
    if(i%2===0){
      c.font='900 32px Arial';c.fillStyle=ink;c.fillText(code,680,y+9,120);
      rect(669,y-22,4,38,ink);
      for(let j=0;j<20;j++)rect(809+j*4,y-12,j%3?1:3,20,ink);
    }
  }
  c.save();c.translate(1536,0);
  rect(0,0,512,512,'#c2c6c4');
  const rib=c.createLinearGradient(0,0,512,0);
  for(const [t,v] of [[0,chalk],[.1,'#afb8bb'],[.14,chalk],[.65,'#c2c9c8'],[.74,'#e6e8e7'],[.75,ink],[.76,chalk],[1,'#929997']])rib.addColorStop(t,v);
  rect(0,0,512,256,rib);
  for(const x of [34,365,401,480])for(let y=19;y<250;y+=27)rivet(x,y,3);
  panel(88,129,235,98);
  rect(101,145,210,63,'#707978');
  c.fillStyle=chalk;c.font='900 29px Arial';c.fillText(code,114,178,132);
  c.font='bold 14px Arial';c.fillText('NO STEP',115,197);
  for(let i=0;i<6;i++)rect(261,154+i*8,37,4,chalk);
  for(const y of [35,79]){
    rect(81,y,261,5,'#939b9b');rect(81,y+5,261,4,chalk);
  }
  for(let i=0;i<8;i++){
    rect(427,25+i*20,36,5,'#57615d');rect(427,30+i*20,36,3,chalk);
  }
  for(let i=0;i<26;i++)rect(101+i*8,98,i%5?3:5,i%5?9:18,ink);
  if(bomb){
    for(const [r,color] of [[123,ink],[119,'#b2b5ad'],[106,chalk],[103,'#727978'],[100,'#dddcd4'],[62,ink],[56,'#8d948f']])disc(256,384,r,color);
    for(let i=0;i<12;i++){
      const a=i*tau/12;
      rivet(256+84*Math.sin(a),384+84*Math.cos(a),7);
    }
  }
  c.restore();
  for(let i=0;i<6000;i++){
    const x=2048*rnd(),y=512*rnd();
    rect(x,y,1+rnd()**4*22,1+rnd(),i%3?'rgba(47,39,30,.10)':'rgba(255,253,228,.35)');
  }
}

// Tapered pressed channels at each fin root. Local radial coordinates
// follow the narrowing casing so the end fasteners seat on the channel.
function finShoes(metal,angles,stations,compact=false){
  for(const angle of angles){
    const s=Math.sin(angle),c=Math.cos(angle);
    function at(z,r,d){return [s*r+c*d,c*r-s*d,z]}
    const section=[[-1,-.012],[-1,.004],[-.8,.013],[.8,.013],[1,.004],[1,-.012]];
    metal.grid(section.length-1,stations.length-1,dim,(u,v,j,i)=>{
      const [z,r,w]=stations[j],[d,h]=section[i];
      return [...at(z,r+h,d*w),i===2||i===3?(j===0||j===stations.length-1?dim:0x838c87):dim];
    });
    for(const [z,r,w] of [stations[0],stations.at(-1)]){
      metal.quad(dim,at(z,r-.012,-w),at(z,r+.013,-.8*w),at(z,r+.013,.8*w),at(z,r-.012,w));
    }
    if(compact)continue;
    for(const [z,r,w] of stations.slice(1,-1)){
      for(const k of signs){
        const d=k*w*.58;
        metal.turn(nickel,[[.012,.009],[.016,.008],[.016,.004,dim],[.016,0,dim]],6,false,
          (x,y,t)=>at(z+y,r+t,d+x));
      }
    }
  }
}

// Radial access plates, recessed connectors and the opposing pair of
// brass contacts. The faint shadow around the foot is painted into the rim.
function servicePlate(metal,angle,z,r,w){
  const s=Math.sin(angle),c=Math.cos(angle);
  function seat(x,y,h){
    return [s*(r+h)+c*x,c*(r+h)-s*x,z+y];
  }
  metal.turn(dim,[[-.012,w],[.002,w],[.006,w*.91,nickel],[.007,w*.76,0x647575],
    [.006,w*.62,dim],[.014,w*.58,nickel],[.016,w*.51,0xb4b7ad],[.016,w*.37],
    [.01,w*.34,0x151d23],[.01,0,0x151d23]],16,false,seat);
  for(let i=0;i<6;i++){
    const a=i*tau/6;
    metal.turn(nickel,[[.006,.005],[.009,.004],[.009,0]],6,false,
      (x,y,h)=>seat(x+w*.77*Math.sin(a),y+w*.77*Math.cos(a),h));
  }
  for(const k of signs){
    metal.turn(0x99734b,[[.01,.006],[.014,.005],[.014,0]],8,false,
      (x,y,h)=>seat(x,y+k*.145*w,h));
  }
}

const crossFins=[1,3,5,7].map(i=>i*tau/8);
function casingDetails(metal,r,h){
  for(const k of signs)servicePlate(metal,k*.94,.135*h,r,.051);
  servicePlate(metal,Math.PI+.69,-.12*h,r,.059);
  for(const z of [-.195*h,.203*h]){
    metal.turn(dim,[[z-.007,r-.002],[z-.004,r+.003],[z+.003,r+.003,nickel],[z+.006,r-.002]],32);
    for(let i=0;i<8;i++){
      const a=(i+.5)*tau/8;
      metal.turn(nickel,[[r+.001,.009],[r+.006,.008],[r+.006,.004,dim],[r+.006,0,dim]],
        6,false,(x,y,d)=>[d*Math.sin(a)+x*Math.cos(a),d*Math.cos(a)-x*Math.sin(a),z+y]);
    }
  }
}

// Recess the aft cover inside a rolled lip with a dark gasket. The narrow
// outer annulus catches the sky as the camera swings around behind the store.
function tailCover(body,metal,start,end,r,compact=false){
  const n=compact?16:32;
  const profile=compact?[[0,.86,dim],[.27,1,dim],[.72,1,nickel],[.93,.89,light],
    [.93,.78,dim],[.8,.75,dim]]:[
    [0,.84,dim],[.13,.98,nickel],[.21,1,dim],[.29,1,dim],[.34,.95,0x19212a],
    [.39,.99,nickel],[.68,.99,0x566160],[.74,.98,nickel],[.91,.9,light],
    [.93,.85,nickel],[.93,.79,dim],[.84,.76,0x1a2328],[.8,.75,dim]];
  metal.turn(dim,profile.map(([t,f,col])=>[mix(start,end,t),r*f,col]),n);
  const face=mix(start,end,.81);
  body.grid(n,1,light,(u,v)=>{
    const x=Math.sin(tau*u)*v,y=Math.cos(tau*u)*v;
    return [x*r*.76,y*r*.76,face,light,.875+.061*x,.25+.244*y];
  },j=>j===0);
  metal.turn(dim,[[face,.36*r],[end,.31*r,nickel],[end,.21*r,dim],[mix(face,end,.4),.18*r],[mix(face,end,.4),0,0x1c2223]],8);
  if(compact)return;
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    metal.turn(nickel,[[0,.049*r],[.026*r,.044*r],[.028*r,.021*r,dim],[.028*r,0,dim]],
      6,false,(x,y,z)=>[x+.517*r*Math.sin(a),y+.517*r*Math.cos(a),face+z]);
  }
}

function practiceStore(){
  const {body,metal,finish}=casing('T-47 range store','T-47    RANGE','INERT TRAINING STORE',3.592,true,true);
  body.turn(0x7e8b7c,[
    [-1.65,.052],[-1.587,.101],[-1.504,.124],[-1.317,.127],
    [-1.249,.117],[-1.11,.116],[-1.044,.129],[-.888,.163],[-.721,.202],[-.58,.219],
    [-.399,.227],[.412,.228],[.588,.221],[.742,.212],[.969,.174],[1.206,.141],
    [1.474,.128],[1.619,.116],[1.711,.094],[1.733,.04]
  ],32,true);
  metal.turn(0x182d38,[[-1.769,.001],[-1.761,.038],[-1.739,.067],[-1.69,.085],[-1.652,.088]]);
  metal.turn(0x657076,[[-1.682,.086],[-1.665,.101],[-1.633,.109],[-1.591,.113],[-1.57,.105]]);
  body.turn(dim,[[-1.588,.111],[-1.54,.124],[-1.32,.135],[-1.306,.128]]);
  body.turn(ochre,[[-1.539,.125],[-1.509,.127]]);
  metal.turn(nickel,[[-1.37,.136],[-1.354,.136],[-1.348,.133]]);
  for(const [z,r,w,c] of [[-1.272,.131,.036,nickel],[-1.175,.119,.041,dim],[-.578,.225,.052,blue],
    [-.439,.23,.033,ochre],[.419,.231,.062,blue],[.589,.223,.027,nickel],[1.162,.153,.037,dim],
    [1.43,.134,.047,blue],[1.619,.119,.041,ochre]]){
    body.stripe(z,w,c);
    body.turn(c,[[z-.004,r-.007],[z,r],[z+w,r],[z+w+.005,r-.009]],32);
  }
  // The raised fuse cover terminates in a stepped, closed tail plug.
  finShoes(metal,crossFins,[[.866,.191,.024],[.962,.175,.036],[1.188,.144,.035],
    [1.4,.132,.033],[1.603,.118,.033],[1.657,.109,.021]]);
  casingDetails(metal,.227,1.76);
  metal.turn(0x38505b,[[-1.748,.06],[-1.729,.078,0x62909a],[-1.722,.079,nickel],
    [-1.706,.082,dim],[-1.691,.086],[-1.678,.086,dim]],32);
  tailCover(body,metal,1.661,1.768,.129);
  for(let i=0;i<4;i++){
    const a=(i+.5)*Math.PI/2,s=Math.sin(a),c=Math.cos(a);
    const pt=(z,r,d)=>[r*s+c*d,r*c-s*d,z];
    // Diamond section fins with closed edges and contrasting tips.
    for(const [lead,swept,tip,trail,rootR,tipR,tint] of [
      [-1.329,-1.112,-1.048,-.937,.114,.296,0x66757a],
      [.894,1.32,1.641,1.691,.125,.424,0x596564]
    ]){
      body.outline(a,[[rootR,lead,trail],[tipR,swept,tip,0,tint]]);
      const skin=(u,v,k)=>{
        const t=.5-.5*Math.cos(Math.PI*u),r=mix(rootR,tipR,v);
        const d=mix(.019,.009,v)*(.067+.933*Math.sin(Math.PI*t)**.694);
        return pt(mix(mix(lead,swept,v),mix(trail,tip,v),t),r,k*d);
      };
      for(const k of signs){
        body.grid(8,5,tint,(u,v)=>[...skin(u,v,k),v>.91?light:u===0?nickel:tint,.752+.246*(.5-.5*Math.cos(Math.PI*u)),.507+.485*(k===1?1-v:v)]);
        body.grid(2,1,dim,(u,v)=>skin(k>0?1:0,u,v*2-1));
      }
      body.grid(8,1,light,(u,v)=>skin(u,1,v*2-1));
      const z=lead<0?-1.184:1.421;
      metal.grid(10,1,nickel,(u,v)=>pt(z+.032*Math.cos(u*tau),rootR+.027+.032*Math.sin(u*tau),mix(-.021,.021,v)));
      for(const k of signs)metal.grid(10,1,dim,(u,v)=>pt(z+.032*v*Math.cos(u*tau),rootR+.027+.032*v*Math.sin(u*tau),k*.021),j=>j===0);
    }
    body.quad(dim,pt(-.752,.196,.006),pt(-.39,.229,.009),pt(-.39,.229,-.009),pt(-.752,.196,-.006));
    body.quad(dim,pt(-.39,.229,.009),pt(.389,.23,.009),pt(.389,.23,-.009),pt(-.39,.229,-.009));
    // Raised service fasteners in the sensor's dark locking collar.
    metal.grid(10,1,nickel,(u,v)=>pt(-1.42+.013*Math.sin(u*tau),.123+.016*v,.013*Math.cos(u*tau)));
    metal.grid(10,1,dim,(u,v)=>pt(-1.42+.013*v*Math.sin(u*tau),.139,.013*v*Math.cos(u*tau)),j=>j===0);
  }
  suspension(metal);
  return finish([[-1.769,0,dim],[-1.7,.084,dim]],[[1.768,.112,dim],[1.768,0,dim]]);
}

function suspension(metal,base=.202){
  // A through-eye with a rolled crown replaces the solid pad. The short
  // eye on a heavy store still ends at the same pylon contact height.
  const top=.278,mid=(top+base+.017)*.5,half=top-mid;
  const edges=[[-.029,1],[-.033,.87],[-.033,.54],[-.026,.42],
    [.026,.42],[.033,.54],[.033,.87],[.029,1],[-.029,1]];
  for(const z of [-.431,.45]){
    metal.grid(10,edges.length-1,nickel,(u,v,j)=>{
      const [x,r]=edges[j],a=u*tau,dy=Math.cos(a);
      const seat=dy<0&&r===1?mid-base:half;
      return [x,mid+dy*seat*r,z+.081*r*Math.sin(a),j===3||j===4?dim:j===1||j===6?light:nickel];
    });
  }
}

// Raised seams and ID bands sit just clear of the paint. The bevels tuck
// under the hull to keep narrow stripes intact at grazing angles.
function bands(body,rows){
  for(const [z,w,r,color] of rows){
    body.stripe(z,w,color);
    body.turn(color,[[z-.004,r-.008],[z,r],[z+w,r],[z+w+.004,r-.008]],r<.12?24:28);
  }
}

// Each section gives span, leading and trailing edges, half thickness and
// panel colour. Build both skins and the exposed cut edges in the same batch.
function foil(body,angle,rows){
  const s=Math.sin(angle),c=Math.cos(angle);
  body.outline?.(angle,rows);
  function point(row,u,k){
    const [r,a,b,h]=row,t=.5-.5*Math.cos(Math.PI*u);
    const d=k*h*(.073+.927*Math.sin(t*Math.PI)**.64);
    return [s*r+c*d,c*r-s*d,mix(a,b,t)];
  }
  for(let i=1;i<rows.length;i++){
    const color=rows[i][4];
    for(const k of signs){
      body.grid(8,1,color,(u,v)=>{
        const row=rows[i-1+v],span=(row[0]-rows[0][0])/(rows.at(-1)[0]-rows[0][0]);
        return [...point(row,u,k),u===0?nickel:color,
          .752+.246*(.5-.5*Math.cos(Math.PI*u)),.507+.485*(k===1?1-span:span)];
      });
      body.grid(1,1,dim,(u,v)=>point(rows[i-1+u],k>0?1:0,2*v-1));
    }
  }
  for(const row of [rows[0],rows.at(-1)])body.grid(8,1,light,(u,v)=>point(row,u,v*2-1));
}

// The underside is the face seen from the chase camera. A folded conduit
// runs between two split clips. Each raised lip has a bright bare edge.
function conduit(metal,r,front,aft){
  const section=[[-1,-.005],[-1,.004],[-.69,.009],[.69,.009],[1,.004],[1,-.005]];
  function channel(z,w,height,half){
    metal.grid(5,3,dim,(u,v,j,i)=>{
      const [d,y]=section[i],t=j===0||j===3;
      return [d*half*(t?.7:1),-r-(t?-.005:height+y),z+w*[-1,-.85,.85,1][j],
        t?dim:i===2||i===3?height?light:0x697984:nickel];
    });
  }
  channel((front+aft)*.5,(aft-front)*.5,0,.017);
  for(const z of [mix(front,aft,.17),mix(front,aft,.83)]){
    channel(z,.013,.005,.024);
    for(const side of signs){
      metal.turn(nickel,[[.01,.006],[.016,.005],[.016,0,dim]],6,false,
        (x,y,h)=>[x+side*.014,-r-h,z+y]);
    }
  }
}

// Dissimilar seekers share a common lock ring. Brass catches break up
// the dark seal around a recessed glass aperture or a ceramic fairing.
function collar(metal,z,r,count=8){
  metal.turn(dim,[[z-.021,r-.004],[z-.017,r+.003,nickel],[z-.011,r+.005],
    [z+.011,r+.005],[z+.017,r+.003,nickel],[z+.021,r-.004]],24);
  for(let i=0;i<count;i++){
    metal.grid(2,2,dim,(u,v,j,k)=>{
      const a=tau*(i+.5)/count+.17*(u-.5),h=r+(j===1&&k===1?.009:.004);
      return [h*Math.sin(a),h*Math.cos(a),z+(v-.5)*.021,k===1?0xc8a475:dim];
    });
  }
}

// Heat bluing fades to bronze along the lip. Vary the temper between
// stiffeners using the existing 24-sector rings, including the UV seam.
const tempered=[0x676779,0x746457,0x997b59,0x826556,0x625d68,0x676158];
const burnished=u=>tempered[Math.round(24*u)%tempered.length];
const liner=u=>Math.round(24*u)%2?0x3d3534:0x785846;

// The short K-2 has a dark optical dome, an ivory shoulder, swept strakes
// and orange fin tips. Its rails and launched copies share one mesh set.
let swift;
export function swiftMissile(){
  if(!swift){
    const {body,metal,finish}=casing('K-2 Swift','K-2    SWIFT','OPTICAL WINDOW',2.72);
    metal.turn(0x132938,[[-1.348,0],[-1.344,.022,0x527880],[-1.331,.044],[-1.298,.06],[-1.259,.062]]);
    // The window seats in a black seal, inside a polished retaining lip.
    metal.turn(0x606668,[[-1.279,.059,0x151c21],[-1.275,.064,dim],
      [-1.269,.067,light],[-1.258,.068,nickel],[-1.213,.072]]);
    body.turn(0xe5e8e2,[[-1.226,.07],[-1.142,.078],[-1.057,.078],[-.981,.075]]);
    body.turn(0x9babb7,[[-.997,.075],[-.95,.077],[-.77,.078],[.846,.078],
      [1.171,.076],[1.258,.071]],28,true);
    conduit(metal,.078,-.604,.411);
    // Coated centre and gold aperture hide behind a narrow blue rim.
    metal.turn(0x0f2330,[[-1.349,0],[-1.347,.014,0x183844],[-1.346,.02,0x72babe],
      [-1.345,.022,0xb69f6e],[-1.338,.029,0x2b6075]],20);
    bands(body,[[-1.2,.015,.076,dim],[-1.057,.095,.08,0xef682d],[-.961,.018,.081,dim],
      [-.773,.017,.081,nickel],[-.679,.036,.081,blue],[.438,.019,.081,dim],
      [.702,.066,.081,0xe67538],[.796,.023,.081,dim],[1.102,.052,.08,light]]);
    metal.turn(dim,[[1.228,.071],[1.253,.078],[1.302,.078,burnished],[1.344,.066,nickel],
      [1.347,.059,light],[1.343,.056,liner],[1.301,.05],[1.274,.047,0x1d1614],
      [1.274,.032,0x58473b],[1.24,0,0x100f10]]);
    // Twelve raised ribs bridge the heat shield and the tapered exit lip.
    for(let i=0;i<12;i++){
      metal.grid(2,2,dim,(u,v,j,k)=>{
        const angle=(i+.5)*tau/12+(u-.5)*.134;
        const [z,r]=[[1.257,.078],[1.302,.078],[1.337,.068]][j];
        const radius=r+(k===1?.004:-.001);
        return [radius*Math.sin(angle),radius*Math.cos(angle),z,k===1?nickel:dim];
      });
    }
    // Flush service sockets on the exposed flanks between the strakes.
    for(const side of signs){
      metal.turn(dim,[[.071,.028],[.08,.028],[.082,.024,nickel],
        [.082,.016,light],[.079,.014,dim],[.079,0,0x192631]],8,false,
        (x,y,r)=>[side*r,y,.31-side*x]);
    }
    finShoes(metal,crossFins,[[-.714,.078,.009],[-.563,.078,.016],
      [.25,.078,.016],[.377,.078,.009]],true);
    finShoes(metal,crossFins,[[.589,.078,.01],[.79,.078,.022],
      [1.17,.076,.022],[1.237,.072,.012]],true);
    for(let i=0;i<4;i++){
      const a=(i+.5)*Math.PI/2;
      foil(body,a,[[.072,-.718,.376,.008],[.14,-.304,.172,.005,0x63727b],
        [.161,-.068,.126,.004,light]]);
      foil(body,a,[[.07,.585,1.235,.012],[.211,1.003,1.259,.007,dim],
        [.245,1.103,1.262,.006,0xf47132],[.267,1.163,1.264,.005,0xf47132]]);
    }
    swift=finish([[-1.348,0,dim],[-1.269,.067,dim],[-1.142,.078,light],[-1.057,.078,0xef682d]],
      [[1.347,.065,dim],[1.347,0,dim]]);
  }
  return swift.clone();
}

// Two long strakes on each side distinguish the heavy round from the
// compact Swift. Captive and released copies share paint and geometry.
let longbow,rocket;
export function longbowMissile(){
  if(!longbow){
    const {body,metal,finish}=casing('V-6 Longbow','V-6    LONGBOW','ACCESS PANEL',3.62);
    body.turn(0xdcdccf,[[-1.81,0],[-1.77,.021],[-1.54,.069],[-1.32,.092],[-1.19,.096]],32);
    body.turn(0xb7c3c8,[[-1.2,.096],[1.31,.096],[1.58,.094],[1.71,.086]],32,true);
    conduit(metal,.096,-.675,.801);
    collar(metal,-1.22,.096);
    bands(body,[[-1.18,.041,.099,dim],[-1.02,.077,.099,ochre],[-.74,.027,.099,nickel],
      [.24,.034,.099,dim],[.86,.069,.099,0x925841],[.95,.016,.099,dim],[1.22,.04,.099,nickel]]);
    // A rolled exhaust rim steps down to a scorched liner and recessed throat.
    metal.turn(dim,[[1.658,.085],[1.693,.096],[1.745,.097,nickel],[1.796,.085,burnished],
      [1.8,.081,light],[1.8,.068,nickel],[1.788,.066,liner],[1.718,.043,0x231f20],[1.7,0,0x101419]]);
    // Three tapered stiffeners between each pair of tail roots.
    for(let i=0;i<12;i++){
      metal.grid(2,2,dim,(u,v,j,k)=>{
        const a=i*tau/12+(u-.5)*.128;
        const [z,r]=[[1.701,.096],[1.745,.097],[1.788,.087]][j];
        const h=r+(k===1?.005:-.001);
        return [h*Math.sin(a),h*Math.cos(a),z,k===1?nickel:dim];
      });
    }
    // Opposing inspection plugs sit between the two forward ID bands.
    for(const side of signs){
      metal.turn(dim,[[.088,.034],[.098,.034],[.101,.029,light],[.101,.021,nickel],
        [.098,.018,dim],[.098,0,0x202831]],8,false,(x,y,r)=>[side*r,y,-.843-side*x]);
    }
    finShoes(metal,crossFins,[[-.562,.096,.009],[-.405,.096,.02],
      [.777,.096,.02],[.915,.096,.008]],true);
    finShoes(metal,crossFins,[[1.04,.096,.01],[1.241,.096,.021],
      [1.58,.094,.021],[1.702,.096,.01]],true);
    for(let i=0;i<4;i++){
      const a=(i+.5)*tau/4;
      foil(body,a,[[.09,-.57,.92,.012],[.16,-.14,.88,.007,light],[.226,.263,.818,.005,0x758893]]);
      foil(body,a,[[.087,1.03,1.707,.011],[.274,1.395,1.726,.006,light],[.314,1.473,1.725,.005,dim]]);
    }
    longbow=finish([[-1.81,0,light],[-1.54,.069,light],[-1.32,.092,light]],
      [[1.8,.081,dim],[1.8,0,dim]]);
  }
  return longbow.clone();
}
const guidedModels=new Map();
export function guidedModel(id){
  if(id==='missileLite')return swiftMissile();
  if(id==='missileHeavy')return longbowMissile();
  if(!guidedModels.has(id)){
    const bolt=id==='missileSprint',h=bolt?1.37:1.81,r=bolt?.079:.099;
    const tint=bolt?0xb9372a:0x397a83;
    const {body,metal,finish}=casing(catalog[id].name,catalog[id].code+'   '+(bolt?'BOLT':'COMET'),'KEEP CLEAR',2*h);
    const dome=bolt?0x2e3943:light;
    metal.turn(dome,[[-h,0,bolt?0x15334a:light],[-.997*h,.13*r,bolt?0x63b6bb:light],
      [-.988*h,.21*r,bolt?0x1e3945:light],[-.96*h,.36*r],[-.91*h,.638*r],
      [-.86*h,.836*r],[-.82*h,.94*r],[-.79*h,.983*r],[-.76*h,r]],28);
    collar(metal,-.78*h,r);
    conduit(metal,r,-.46*h,.38*h);
    finShoes(metal,crossFins,[[.54*h,r,.008],[.63*h,r,.021],
      [.82*h,r,.021],[.91*h,.96*r,.011]],true);
    body.turn(bolt?0xe2d9bd:0x82939c,[[-.77*h,r],[.83*h,r],[.95*h,.92*r]],28,true);
    bands(body,[[-.76*h,.13,r+.003,tint],[-.52*h,.04,r+.003,dim],[.4*h,.12,r+.003,tint],[.53*h,.05,r+.003,light]]);
    metal.turn(dim,[[.93*h,.94*r],[.941*h,1.01*r,nickel],[.948*h,1.01*r],
      [.954*h,.96*r,0x423837],[.97*h,r,nickel],[.994*h,.91*r,burnished],
      [h,.87*r,light],[h,.75*r,nickel],[.994*h,.71*r,liner],
      [.956*h,.52*r,0x241e1c],[.954*h,.43*r,0x543829],[.954*h,0,0x101216]]);
    for(let i=0;i<12;i++){
      metal.grid(2,2,dim,(u,v,j,k)=>{
        const a=(i+.5)*tau/12+(u-.5)*.18;
        const radius=r*[.964,1.002,.921][j]+(k===1?.004:-.001);
        return [radius*Math.sin(a),radius*Math.cos(a),h*[.954,.97,.991][j],k===1?nickel:dim];
      });
    }
    for(let i=0;i<4;i++){
      const a=(i+.5)*tau/4;
      if(bolt)foil(body,a,[[.07,-.48,-.12,.012],[.194,-.41,-.23,.006,tint]]);
      else foil(body,a,[[.09,-.91,.64,.014],[.256,-.03,.45,.007,tint],[.29,.13,.33,.005,light]]);
      foil(body,a,[[r*.89,.54*h,.91*h,.012],[.232,.72*h,.92*h,.008,dim],[.276,.79*h,.93*h,.005,tint]]);
    }
    guidedModels.set(id,finish([[-h,0,bolt?dim:light],[-.82*h,.94*r,bolt?dim:light]],
      [[h,.87*r,dim],[h,0,dim]]));
  }
  return guidedModels.get(id).clone();
}

export function podRocket(){
  if(!rocket){
    const {body,metal,finish}=casing('P-6 rocket','P-6    ROCKET','',1.66);
    body.turn(0x8b9686,[[-.83,0],[-.736,.036],[-.68,.046],[.741,.046]],16,true);
    collar(metal,-.588,.046,6);
    bands(body,[[-.66,.064,.049,ochre],[.492,.053,.049,dim]]);
    metal.turn(dim,[[.7,.044],[.722,.049,nickel],[.752,.05],[.81,.045,0x806450],
      [.828,.044,nickel],[.828,.032],[.816,.031,0x785548],[.759,.021],[.759,0,0x111417]],16);
    for(let i=0;i<4;i++)foil(body,i*tau/4,[[.044,.445,.772,.008],[.123,.711,.793,.004,nickel]]);
    rocket=finish([],[[.828,.044,dim],[.828,0,dim]]);
  }
  return rocket.clone();
}
function rocketPod(){
  const {body,metal,finish}=casing('P-6 rocket pod','P-6    SIX TUBE','STAND CLEAR',2.24);
  body.turn(0x76838c,[[-1.036,.196],[-.93,.218],[-.75,.22],[.74,.22],[.92,.216],[1.064,.193]],32,true);
  bands(body,[[-.82,.058,.223,dim],[-.74,.035,.223,ochre],[.741,.075,.222,dim]]);
  // The aft seal and forward ogive leave together on firing. Empty tubes
  // have continuous open bores through the front and rear bulkheads.
  const front=-1.037,rear=1.065;
  function rim(n,r,x=0,y=0){
    return Array.from({length:n},(_,i)=>new T.Vector2(x+r*Math.sin(tau*i/n),y+r*Math.cos(tau*i/n)));
  }
  const centers=rim(6,.119),holes=centers.map(({x,y})=>rim(14,.054,x,y));
  const profile=[
    [0,rear+.018,dim],[.023,rear+.018,0x796350],[.037,rear+.023,0xb99871],
    [.045,rear+.021,nickel],[.045,front-.013,dim],[.044,front-.032,ochre],
    [.039,front-.043,0xd6bf84],[.023,front-.081,0xd6bf84],
    [.012,front-.097,nickel],[0,front-.106,light]
  ];
  const round=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,-z)),10).rotateX(-Math.PI/2);
  const colors=[];
  for(let i=0;i<round.attributes.position.count;i++)
    colors.push(...new T.Color(profile[i%profile.length][2]).toArray());
  round.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const tips=new T.InstancedMesh(round,
    new T.MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:.42}),6);
  tips.name='Loaded tubes';
  tips.castShadow=tips.receiveShadow=true;
  for(const sign of signs){
    const z=sign<0?front:rear;
    metal.plate(rim(32,.19),holes,z);
    metal.turn(dim,[[z-sign*.011,.19],[z,.198],[z+sign*.012,.198,nickel],[z+sign*.012,.185],[z,.185]],32);
    for(const [i,{x,y}] of centers.entries()){
      // Rolled ferrules expose a heat-stained liner and dark bore when empty.
      metal.turn(nickel,[[0,.054,dim],[.004,.059,dim],[.027,.059],[.031,.054,light],[.028,.05,0x67574b],
        [.01,.048,0x302a26],[-.039,.048,0x141719],[-.23,.047,0x080b0d],[-sign*z,.047,0x05070a]],
        14,false,(u,v,d)=>[u+x,v+y,z+sign*d]);
      const angle=(i+.5)*tau/6;
      metal.turn(nickel,[[0,.009],[.009,.008],[.01,0,dim]],6,false,
        (u,v,d)=>[u+.16*Math.sin(angle),v+.16*Math.cos(angle),z+sign*d]);
      if(sign<0)tips.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,0));
    }
    metal.turn(nickel,[[z,.032],[z+sign*.016,.032],[z+sign*.016,0]],12);
    metal.turn(dim,[[.016,.021],[.024,.021],[.026,.017,light],[.026,0,nickel]],
      6,false,(x,y,d)=>[x,y,z+sign*d]);
    // Paired strap clamps on the two dark shell bands.
    for(const side of signs){
      const center=sign<0?-.791:.7785;
      metal.grid(4,3,dim,(u,v,j,k)=>{
        const h=[.214,.231,.231,.214][j];
        return [side*(h+(k===2?.005:0)),(u-.5)*.091,center+(v-.5)*.054,k%2?nickel:dim];
      });
      for(const edge of signs)
        metal.quad(dim,[side*.214,edge*.0455,center-.027],[side*.231,edge*.0455,center-.009],
          [side*.231,edge*.0455,center+.009],[side*.214,edge*.0455,center+.027]);
    }
  }
  suspension(metal);
  tips.computeBoundingSphere();
  const model=finish([[front,0,dim]],[[rear,0,dim]]);
  model.levels[0].object.add(tips);
  return model;
}

// The lighter casing has a long neck. The larger stores have a broader
// shoulder, a second identification band and progressively larger fins.
function gravityStore(id){
  const small=id==='bombLite',large=id==='bombXL';
  const {name,code,mass}=catalog[id],length=small?2.62:large?4.02:3.51;
  const r=small?.158:large?.263:.234,h=length*.5;
  const {body,metal,finish}=casing(name,code+'    '+mass+' KG','LIFT AT LUGS',length,true,true);
  const color=small?0x899683:large?0x536657:0x687761;
  body.turn(color,[[-.944*h,.23*r],[-.886*h,.43*r],[-.77*h,.69*r],
    [small?-.48*h:-.63*h,.92*r],[-.398*h,r],[.32*h,r],[.465*h,.94*r],
    [.71*h,.61*r],[.921*h,.46*r],[.956*h,0]],32,true);
  metal.turn(dim,[[-h,0],[-.995*h,.019],[-.965*h,.028,nickel],[-.941*h,.27*r],[-.89*h,.43*r]]);
  const rows=[[-.359*h,.06,r+.003,ochre],[.295*h,.026,r+.003,dim]];
  if(!small)rows.push([-.285*h,.045,r+.003,ochre]);
  if(large)rows.push([-.228*h,.041,r+.003,ochre]);
  bands(body,rows);
  // The tail unit seats over the first taper. Four socket heads sit
  // between the fins, on the flat land of the retaining band.
  metal.turn(dim,[[.475*h,.918*r],[.48*h,.953*r,nickel],[.485*h,.958*r],
    [.509*h,.958*r],[.516*h,.864*r,nickel]],32);
  for(let i=0;i<4;i++){
    const a=i*tau/4,s=Math.sin(a),c=Math.cos(a);
    metal.turn(nickel,[[.945*r,.014],[.979*r,.013],[.979*r,.007,dim],
      [.962*r,.006],[.962*r,0,0x202728]],6,false,
      (x,y,d)=>[s*d+c*x,c*d-s*x,.497*h+y]);
    // Pressed stiffening bead and folded outer hem, with a clipped
    // leading corner. Keep the fin atlas continuous across both folds.
    foil(body,a+tau/8,[[.41*r,.599*h,.924*h,.015],[.83*r,.68*h,.953*h,.011,color],
      [.89*r,.697*h,.958*h,.016,0x89917d],[.95*r,.715*h,.962*h,.01,color],
      [1.25*r,.798*h,.974*h,.007,color],[1.32*r,.819*h,.977*h,.009,small?light:dim],
      [1.36*r,.846*h,.978*h,.004,nickel]]);
  }
  finShoes(metal,crossFins,[[.57*h,.815*r,.018],[.61*h,.745*r,.036],
    [.69*h,.637*r,.036],[.78*h,.563*r,.034],[.886*h,.486*r,.032],[.926*h,.448*r,.018]]);
  casingDetails(metal,r,h);
  // A rolled shoulder with four inset clamps.
  const neck=small?-.48:-.63;
  metal.turn(dim,[[neck*h-.022,.896*r],[neck*h-.018,.935*r,nickel],[neck*h-.01,.942*r],
    [neck*h+.009,.948*r],[neck*h+.014,.95*r,nickel],[neck*h+.02,.92*r]],32);
  for(const angle of crossFins){
    const s=Math.sin(angle),c=Math.cos(angle);
    metal.turn(dim,[[.91*r,.021],[.95*r,.021],[.96*r,.018,nickel],[.96*r,.012],
      [.978*r,.011,nickel],[.978*r,.005,dim],[.978*r,0]],8,false,
      (x,y,d)=>[s*d+c*x,c*d-s*x,neck*h+y]);
  }
  metal.turn(0x807058,[[-.975*h,.026],[-.966*h,.037,nickel],[-.954*h,.037],
    [-.952*h,.034,dim],[-.946*h,.034],[-.933*h,.31*r,nickel],[-.92*h,.33*r,dim]],16);
  // Hexagonal wrench flats around the nose plug.
  metal.turn(dim,[[-.991*h,.019],[-.988*h,.027,nickel],[-.984*h,.029],
    [-.98*h,.029],[-.978*h,.027,nickel],[-.976*h,.026],[-.974*h,.024]],6);
  tailCover(body,metal,.929*h,.975*h,.45*r);
  suspension(metal,r-.016);
  return finish([[-h,0,dim]],[]);
}

// The two broadside panels and the aft badge live on the same atlas as
// the fins. Flip both axes on the starboard side so the word reads upright.
function novaPaint(c,code){
  const ink='#14233a',amber='#ffb425',ivory='#fff9e9';
  function badge(x,y,r){
    function disc(radius,color){
      c.fillStyle=color;c.beginPath();c.arc(x,y,r*radius,0,tau);c.fill();
    }
    disc(1,amber);disc(.142,ink);
    for(let i=0;i<3;i++){
      const a=tau*i/3;
      c.beginPath();c.arc(x,y,r*.84,a-tau/6,a);
      c.arc(x,y,r*.23,a,a-tau/6,true);c.closePath();c.fill();
    }
  }
  for(const side of signs){
    c.save();c.translate(768,256+128*side);c.scale(-side,-side);
    c.fillStyle=ink;c.beginPath();
    for(const [x,y] of [[-283,-86],[238,-86],[284,-40],[284,66],[264,86],
      [-245,86],[-283,48]])c.lineTo(x,y);
    c.closePath();c.fill();
    c.fillStyle=ivory;c.font='italic 900 128px Arial, sans-serif';
    c.fillText(code,-118,45,346);
    c.fillStyle=amber;
    for(let i=0;i<3;i++)c.fillRect(234,-18+i*22,26,11);
    badge(-198,0,59);
    c.restore();
  }
  badge(1792,384,123);
}

function novaStore(){
  const {name,code}=catalog.bombNova;
  const {body,metal,finish,paint,distant}=casing(name,code,'',4.24,true,true);
  const ink=0x192b45,amber=0xffb425,ivory=0xfff9e9;
  if(paint)novaPaint(paint,code);
  body.turn(ivory,[[-1.94,.171,ink],[-1.81,.202,ink],[-1.79,.204],
    [-1.58,.234],[-1.28,.249],[-1.09,.252],[.914,.252],[.947,.251,ink],
    [1.103,.239,ink],[1.395,.173,ink],[1.544,.16,ink],[2.012,.16,ink]],32,true);
  metal.turn(ink,[[-2.116,0],[-2.109,.053],[-2.072,.104],[-2.013,.142],
    [-1.934,.174],[-1.868,.192],[-1.826,.192,nickel]],32);
  // Follow the curved shoulders under both ends of the amber trim.
  body.stripe(-1.847,.049,amber);
  body.turn(amber,[[-1.855,.188],[-1.847,.2],[-1.798,.208],[-1.793,.2]],32);
  body.stripe(.936,.094,amber);
  body.turn(amber,[[.932,.248],[.936,.256],[1.03,.25],[1.035,.24]],32);
  bands(body,[[-1.083,.073,.257,ink],[-1.01,.126,.257,amber],
    [-.884,.036,.257,ink],[.852,.084,.257,ink],[1.589,.038,.165,amber]]);
  collar(metal,-1.27,.249);
  suspension(metal,.232);
  conduit(metal,.252,-.796,.817);
  finShoes(metal,crossFins,[[1.096,.239,.02],[1.395,.173,.038],
    [1.544,.16,.038],[1.838,.16,.033],[2.019,.16,.021]]);
  // Four swept vanes each carry a curved section of the split tail ring.
  // Keep the gaps between sections even in the single-draw distant model.
  const arch=[[-.15,.219],[-.069,.302],[0,.331],[.069,.302],[.15,.219]];
  const bevel=[[0,-.012,dim],[.01,.001,nickel],[.027,.005,ink],[.127,.005,ink],
    [.135,.006,amber],[.187,.006,amber],[.199,0,amber],[.199,-.017,amber],
    [.185,-.022,dim],[.013,-.022,dim],[0,-.012,dim]];
  for(const a of crossFins){
    foil(body,a,[[.146,1.115,2.013,.022],[.212,1.352,2.06,.015,ink],
      [.266,1.583,2.064,.013,ivory],[.324,1.878,2.052,.01,ivory]]);
    const s=Math.sin(a),c=Math.cos(a);
    function edge(i,j){
      const [d,h]=arch[i],[z,lift,color]=bevel[j],r=h+lift;
      return [s*r+c*d,c*r-s*d,1.894+z-.055*Math.abs(d)/.15,color];
    }
    body.grid(4,10,ink,(u,v,j,i)=>edge(i,j));
    for(const i of [0,4])body.quad(amber,edge(i,1),edge(i,6),edge(i,8),edge(i,9));
    distant.grid(4,1,ink,(u,v,j,i)=>edge(i,j?6:2));
  }
  // The aft face points into the follow camera. Seat the painted badge
  // inside a rolled metallic rim with a dark inner bevel.
  metal.turn(ink,[[1.995,.154],[2.012,.169,nickel],[2.038,.171],[2.075,.165],
    [2.089,.16,nickel],[2.089,.141,ivory],[2.077,.133],[2.061,.13]],32);
  body.grid(32,1,0xffffff,(u,v)=>{
    const x=Math.sin(tau*u)*v,y=Math.cos(tau*u)*v;
    return [x*.137,y*.137,2.068,0xffffff,.875+.061*x,.25+.244*y];
  },j=>j===0);
  return finish([[-2.116,0,ink],[-2.072,.104,ink]],[[2.085,.157,ink],[2.085,0,amber]]);
}

function laserStore(id){
  const heavy=id==='bombLaserHeavy',r=heavy?.24:.184,h=heavy?1.89:1.59;
  const {body,metal,finish}=casing(catalog[id].name,catalog[id].code+'   LASER','OPTICAL WINDOW',h*2,true,true);
  const stripe=heavy?0xe89a37:0x48b5a8;
  metal.turn(0x182c39,[[-h+.022,.062],[-h+.052,.085],[-h+.12,.092]]);
  metal.turn(nickel,[[-h+.09,.09],[-h+.11,.102],[-.78*h,.102],[-.69*h,.122]]);
  body.turn(heavy?0x565d49:0x697e80,[[-.72*h,.115],[-.56*h,.8*r],[-.39*h,r],[.33*h,r],
    [.61*h,.68*r],[.85*h,.51*r],[.92*h,.49*r]],32,true);
  bands(body,[[-.34*h,.095,r+.004,stripe],[-.26*h,.029,r+.004,dim],[.23*h,.051,r+.004,stripe]]);
  for(let i=0;i<4;i++){
    const a=(i+.5)*tau/4;
    foil(body,a,[[.09,-.89*h,-.65*h,.013],[.244,-.8*h,-.693*h,.007,stripe]]);
    foil(body,a,[[.45*r,.58*h,.92*h,.016],[1.48*r,.78*h,.97*h,.009,dim],[1.69*r,.85*h,.98*h,.006,stripe]]);
  }
  finShoes(metal,crossFins,[[.552*h,.746*r,.02],[.608*h,.683*r,.037],
    [.689*h,.625*r,.037],[.79*h,.554*r,.034],[.863*h,.507*r,.033],[.894*h,.498*r,.023]]);
  finShoes(metal,crossFins,[[-.89*h,.102,.023],[-.849*h,.102,.035],
    [-.79*h,.102,.034],[-.74*h,.113,.022]]);
  casingDetails(metal,r,h);
  // A central aperture, reflection ring and dark seal inside the curved window.
  metal.turn(0x213449,[[-h,0],[-h+.0005,.015,0x0c1a26],[-h+.001,.018,0x61b5b4],
    [-h+.002,.031,0x31566b],[-h+.009,.052,0x6599a4],[-h+.013,.055,0x101f2b],
    [-h+.016,.059,0x1b3b45],[-h+.022,.064,nickel],[-h+.028,.065]],32);
  metal.turn(dim,[[-h+.072,.088],[-h+.078,.096,nickel],[-h+.092,.097],
    [-h+.108,.104],[-h+.153,.105,0x586267],[-h+.161,.103,nickel],[-h+.169,.1]],32);
  // Seat a stepped pivot and a hexagonal lock nut over each forward shoe.
  for(const a of crossFins)for(const side of signs){
    const s=Math.sin(a),c=Math.cos(a);
    const pivot=(x,y,d)=>[s*(.135+x)+side*c*d,c*(.135+x)-side*s*d,-.818*h+y];
    metal.turn(dim,[[.004,.024],[.017,.024],[.022,.019,nickel],[.022,.01]],6,false,pivot);
    metal.turn(0xb19e77,[[.021,.012],[.029,.012],[.029,0]],6,false,pivot);
  }
  // The split coupling wraps the conical neck between the canards.
  for(let i=0;i<4;i++){
    const lip=[[-.753,-.004],[-.751,.006],[-.745,.009],[-.716,.009],[-.711,.005],[-.71,-.004]];
    metal.grid(7,lip.length-1,dim,(u,v,j)=>{
      const a=i*tau/4+(u-.5)*1.08,[z,d]=lip[j];
      const radius=.102+.02*(z+.78)/.09+d;
      return [radius*Math.sin(a),radius*Math.cos(a),z*h,j===2||j===3?0x827e68:dim];
    });
  }
  // A strapped wiring fairing runs from the lower coupling to the first band.
  const channel=[[-1,-.009],[-1,.006],[-.68,.014],[.68,.014],[1,.006],[1,-.009]];
  function fairing(rows,color){
    metal.grid(channel.length-1,rows.length-1,dim,(u,v,j,i)=>{
      const [z,radius,w]=rows[j],[x,d]=channel[i];
      return [x*w,-radius-d,z*h,i===2||i===3?color:dim];
    });
  }
  fairing([[-.729,.106,.015],[-.713,.12,.022],[-.69,.122,.025],
    [-.56,.8*r,.025],[-.39,r,.025],[-.35,r,.021],[-.345,r-.016,.019]],0x65736c);
  for(const [z,slope] of [[-.603,(.8*r-.115)/.16],[-.455,.2*r/.17]]){
    fairing([[-.009,0],[-.007,.005],[.007,.005],[.009,0]].map(([d,lift])=>
      [z+d,.8*r+(z+d+.56)*slope+lift,.031]),nickel);
  }
  tailCover(body,metal,.9*h,.98*h,.53*r);
  suspension(metal,r-.016);
  return finish([[-h,0,dim],[-h+.052,.085,dim],[-.78*h,.102,nickel]],
    [[.98*h,.49*r,dim],[.98*h,0,dim]]);
}

function jammerPod(){
  const {root,body,metal,finish}=casing(catalog.jammer.name,'J-4   ECHO','ANTENNA',3);
  root.position.y=.13;
  body.turn(0x66707a,[[-1.25,.16],[-1.05,.216],[1.05,.216],[1.25,.16]],32,true);
  for(const s of signs){
    // Split locking flange and insulating gasket at each antenna cover.
    const rows=[[1.186*s,.173],[1.199*s,.187,nickel],[1.237*s,.178,nickel],
      [1.246*s,.169,0x19262d],[1.254*s,.17,0x202a32],[1.31*s,.165],
      [1.37*s,.15],[1.423*s,.128],[1.46*s,.099],[1.489*s,.057],[1.5*s,0]];
    metal.turn(dim,s<0?rows.reverse():rows,20);
    for(let i=0;i<4;i++){
      const a=(i+.5)*tau/4,sn=Math.sin(a),cs=Math.cos(a);
      metal.turn(dim,[[.174,.012],[.188,.012],[.19,.008,light],[.19,0]],6,false,
        (x,y,h)=>[sn*h+cs*x,cs*h-sn*x,1.218*s+y]);
    }
    bands(body,[[s*.91,.078,.22,0xb07b48],[s*.71,.022,.22,light]]);
    for(const a of signs)foil(body,a*tau/4,[[.2,s*.76-.147,s*.76+.145,.05],
      [.235,s*.76-.104,s*.76+.105,.031,nickel],[.334,s*.76-.06,s*.76+.08,.017,dim]]);

    // Chamfered heat exchanger trays below the side stencils. The blades
    // slope aft and end inside the raised rails along the two long edges.
    const tray=(x,h,z)=>[s*(.8*h+.6*x),-.6*h+.8*x,z];
    const section=[[-.086,.19],[-.071,.231],[-.059,.233],[-.052,.221],
      [.052,.221],[.059,.233],[.071,.231],[.086,.19]];
    for(let i=1;i<section.length;i++){
      metal.grid(1,3,i===4?0x152129:i===2||i===6?nickel:dim,(u,v,j)=>{
        const [x,h]=section[i-1+u];
        return tray(x,j===0||j===3 ? .19 : h,[-.564,-.45,.45,.564][j]);
      });
    }
    for(let i=0;i<12;i++){
      const z=-.42+i*.071;
      // Fold the exposed lip back into the shadowed cooler cavity.
      metal.grid(1,3,dim,(u,v,j)=>[...tray(mix(-.056,.056,u),
        [.22,.234,.233,.223][j],z+[0,.038,.046,.04][j]),[dim,0x718288,nickel,0x1b252d][j]]);
    }
  }
  // Recessed test sockets on the belly, clear of both cooler trays.
  for(const z of [-.32,.32])metal.turn(dim,[[.204,.056],[.222,.056,nickel],
    [.228,.047],[.228,.032],[.22,.028,0x101920],[.22,0,0x101920]],10,false,
    (x,y,h)=>[x,-h,z+y]);
  return finish([[-1.5,0,dim],[-1.36,.154,dim]],[[1.36,.154,dim],[1.5,0,dim]]);
}

function glideStore(){
  const {root,body,metal,finish,wing}=casing('G-8 glide bomb','G-8    GLIDE','KEEP HINGE CLEAR',3.4,true,true);
  body.turn(0xc6cecb,[[-1.59,.056],[-1.54,.12],[-1.39,.173],[-1.174,.207],[-.86,.224],
    [-.56,.23],[.595,.23],[.806,.215],[1.045,.186],[1.366,.141],[1.564,.119]],32,true);
  metal.turn(0x2e373e,[[-1.66,0,0x66778b],[-1.649,.051],[-1.624,.078],[-1.569,.103],
    [-1.548,.11,nickel],[-1.535,.119,nickel]]);
  finShoes(metal,[.92,2.51,-.92,-2.51],[[.927,.201,.024],[1.045,.186,.034],
    [1.366,.141,.032],[1.517,.124,.022]],true);
  servicePlate(metal,Math.PI,.269,.23,.057);
  tailCover(body,metal,1.523,1.616,.128,true);
  for(const s of signs){
    // A paired V-tail leaves clearance for the wings to fold along the body.
    for(const angle of [.92,2.51])foil(body,s*angle,[[.119,.921,1.545,.018],
      [.36,1.286,1.615,.009,0x576879],[.411,1.41,1.626,.007,ochre]]);
    metal.turn(dim,[[-.533,.036],[-.526,.061],[-.486,.065,nickel],[-.397,.065],
      [-.372,.052],[-.367,0]],16,false,(x,y,z)=>[x+s*.211,y+.109,z]);
    // Thrust washers and recessed pin heads stay on the fixed pivot axis.
    for(const k of signs){
      metal.turn(dim,[[.038,.02],[.038,.044],[.065,.044],[.069,.04,nickel],[.069,.025],
        [.075,.022,light],[.075,.011,dim],[.071,0]],10,false,
        (x,z,h)=>[x+s*.218,.104+k*h,z-.444]);
    }
  }
  // Retaining ring and inset optical window on the blunt sensor dome.
  metal.turn(nickel,[[-1.646,.054],[-1.657,.055],[-1.663,.048],[-1.663,.04,dim],
    [-1.661,.036,0x182c38],[-1.665,.027,0x416178],[-1.667,0,0x698d99]],16);
  suspension(metal);
  const panel=wing();
  const sections=[[0,-.292,.012,.032],[.3,-.295,.011,.029,0x6f7f8c],
    [1.046,-.148,.032,.017,0xa1acb4],[1.119,-.132,.034,.016,blue],
    [1.234,-.111,.037,.013,0x344657],[1.294,-.073,.03,.01,ochre]];
  foil(panel,Math.PI/2,sections);
  // Seat the control surface on the same chord samples as foil(). Its
  // hinge line, trailing lip and actuator fairings move with each wing.
  const chord=i=>.5-.5*Math.cos(Math.PI*i/8);
  for(const k of signs){
    const skin=[[chord(5),dim],[chord(5)+.035,dim],[chord(5)+.044,0x778994],
      [chord(6),0x81929c],[chord(7),0x81929c],[1,nickel]];
    function flap(j,i,lift){
      const [x,a,b,h]=sections[j+1],[t,color]=skin[i];
      const y=h*(.073+.927*Math.sin(t*Math.PI)**.64);
      return [x,k*(y+lift),mix(a,b,t),color];
    }
    panel.grid(skin.length-1,1,dim,(u,v,j,i)=>flap(j,i,.0009));
    for(const end of [0,1]){
      panel.grid(skin.length-1,1,dim,(u,v,j,i)=>flap(end,i,v*.0009));
      panel.grid(1,1,dim,(u,v)=>flap(u,end*(skin.length-1),v*.0009));
    }
  }
  for(const f of [.12,.84]){
    const [x,a,b,h]=sections[1].slice(0,4).map((v,i)=>mix(v,sections[2][i],f));
    const z=mix(a,b,chord(5));
    panel.turn(dim,[[-.067,0],[-.032,.014,0x788993],[.004,.015],
      [.012,.015,nickel],[.021,.013,dim],[.057,0]],8,false,
      (dx,dy,dz)=>[x+dx,dy-h*(.87-3*dz),z+dz]);
  }
  const left=panel.finish(),right=left.clone();
  // Paint the stripes directly into the shell's three-quarter atlas strip
  // so the triangle budget goes to the folding mechanism.
  for(const [z,w,color] of [[-1.176,.042,ochre],[-.833,.047,dim],[-.794,.07,blue],
    [-.704,.013,dim],[.524,.053,blue],[.608,.019,nickel],[1.484,.031,ochre]])body.stripe(z,w,color);
  finish([[-1.667,0,dim],[-1.624,.078,dim]],[[1.616,.105,dim],[1.616,0,dim]]);
  const far=wing(sections).finish();
  for(const [level,pair] of [[0,[left,right]],[1,[far,far.clone()]]]){
    for(const [i,mesh] of pair.entries()){
      mesh.name=i?'Right glide wing':'Left glide wing';
      mesh.position.set(signs[i]*.218,.104,-.444);mesh.scale.x=signs[i];
      root.levels[level].object.add(mesh);
    }
  }
  deploy(root,0);
  return root;
}

// Drive the hinges from recorded age so pausing and scrubbing are exact.
function deploy(model,age){
  const t=T.MathUtils.smoothstep(age,.21,.79),angle=mix(Math.PI/2,.39,t);
  for(const {object} of model.levels){
    object.getObjectByName('Left glide wing').rotation.y=angle;
    object.getObjectByName('Right glide wing').rotation.y=-angle;
  }
}

function compactTank(){
  const {root,body,metal,finish}=casing('Compact drop tank','310    FUEL','EXTERNAL RESERVOIR',4.52);
  root.position.y=.079;
  body.turn(0xa5b4bf,[[-2.212,0],[-2.199,.041],[-2.149,.093],[-2.038,.142],[-1.786,.21],
    [-1.482,.249],[-.987,.278],[-.591,.284],[.696,.284],[1.035,.268],[1.421,.225],
    [1.832,.143],[2.076,.073],[2.169,.049]],36,true);
  bands(body,[[-1.487,.021,.255,dim],[-.947,.011,.282,nickel],[-.626,.026,.288,dim],
    [-.57,.068,.289,light],[.568,.017,.288,dim],[.607,.067,.289,0x476886],
    [.714,.019,.287,nickel],[1.802,.029,.152,dim]]);
  metal.turn(0x46505b,[[2.13,.06],[2.185,.057],[2.201,.038,nickel],[2.201,0]]);
  // The dry-break coupling sits between two curved pylon pads. Its exposed
  // contacts stay with the reservoir when the tank rolls away from the jet.
  servicePlate(metal,0,0,.284,.069);
  // Recessed drain and hex plug beneath the pickup, between the straps.
  const drain=(x,y,h)=>[x,-h,.169+y];
  metal.turn(dim,[[.274,.064],[.286,.064],[.291,.058,nickel],[.292,.043],
    [.295,.042,nickel],[.295,.032,0xab8255],[.29,.031],[.29,0]],16,false,drain);
  metal.turn(nickel,[[.289,.023],[.301,.023,dim],[.304,.019],[.304,0]],6,false,drain);
  for(const a of crossFins){
    metal.turn(dim,[[.289,.006],[.294,.005,nickel],[.294,0]],6,false,
      (x,y,h)=>drain(x+.05*Math.sin(a),y+.05*Math.cos(a),h));
  }
  for(const z of [-.431,.45]){
    const pad=[[-.092,.275],[-.082,.289],[-.053,.296],[.053,.296],[.082,.289],[.092,.275]];
    metal.grid(8,pad.length-1,dim,(u,v,j)=>{
      const a=(u-.5)*.74,[d,r]=pad[j];
      return [Math.sin(a)*r,Math.cos(a)*r,z+d,j===2||j===3?nickel:dim];
    });
    for(const s of signs)metal.grid(1,pad.length-1,dim,(u,v,j)=>{
      const [d,r]=pad[j],h=mix(.275,r,u);
      return [s*Math.sin(.37)*h,Math.cos(.37)*h,z+d];
    });
  }
  finShoes(metal,[-1.93,1.93],[[1.46,.217,.018],[1.832,.143,.026],
    [2.076,.073,.021],[2.105,.066,.016]],true);
  for(const s of signs){
    const facing=(x,y,z)=>[s*z,y,-.793+x];
    for(let i=0;i<5;i++){
      const a=i*tau/5;
      metal.turn(nickel,[[.286,.008],[.293,.007],[.293,0]],6,false,
        (x,y,h)=>facing(x+.063*Math.cos(a),y+.063*Math.sin(a),h));
    }
    // A recessed filler cup with a hinged D-ring folded against the cap.
    metal.turn(dim,[[.257,.081],[.28,.079],[.289,.071,nickel],[.29,.058],
      [.286,.053,0x191f24],[.288,.047,0xb3ada1],[.288,0]],20,false,facing);
    metal.turn(nickel,[[-.038,.005],[-.027,.007,dim],[.027,.007,dim],[.038,.005]],8,false,
      (x,y,d)=>facing(d,y-.016,x+.291));
    metal.grid(10,3,dim,(u,v,j)=>{
      const a=Math.PI*u,[r,h,col]=[[.037,.286,dim],[.037,.295,nickel],
        [.029,.295,light],[.029,.286,dim]][j];
      return [...facing(r*Math.cos(a),.045*Math.sin(a)-.016,h),col];
    });
    foil(body,1.93*s,[[.046,1.44,2.13,.015],[.277,1.821,2.091,.008,0x657689],
      [.344,1.94,2.079,.005,light]]);
  }
  return finish([],[[2.201,.038,dim],[2.201,0,dim]]);
}

function surveyPod(){
  const {root,body,metal,finish}=casing('R-3 survey pod','R-3    SURVEY','PRECISION OPTICS',3.19);
  root.position.y=.126;
  body.turn(0x677682,[[-1.296,.181],[-1.212,.206],[-1.075,.23],[-.983,.238],
    [.777,.238],[.926,.229],[1.064,.209],[1.405,.191]],32,true);
  bands(body,[[-.998,.048,.242,dim],[-.921,.084,.243,0x4e91a2],[-.809,.017,.243,light],
    [-.721,.031,.243,nickel],[.622,.028,.243,nickel],[.793,.035,.241,ochre]]);
  // Two removable electronics trays. Wrap their stepped seals around the
  // belly so the broad faces clear the casing all the way to the corners.
  for(const z of [-.34,.265]){
    const rim=[[-1,-1],[-.5,-1],[0,-1],[.5,-1],[1,-1],[1,1],
      [.5,1],[0,1],[-.5,1],[-1,1],[-1,-1]];
    const steps=[[1,.234,dim],[1,.243,dim],[.95,.246,nickel],[.91,.246,0x495761]];
    const seat=(a,d,r)=>[r*Math.sin(a),-r*Math.cos(a),z+d];
    body.grid(10,3,dim,(u,v,j,i)=>{
      const [k,r,col]=steps[j], [a,d]=rim[i];
      return [...seat(a*.55*k,d*.279*k,r),col];
    });
    body.grid(4,1,0x546572,(u,v)=>seat((2*u-1)*.55*.91,(2*v-1)*.279*.91,.246));
    for(const side of signs)for(const end of signs){
      const a=side*.397;
      metal.turn(nickel,[[.235,.019],[.251,.016],[.251,0,dim]],6,false,
        (x,y,h)=>seat(a+x/.245,end*.203+y,h));
    }
  }
  // Forward gimbal and a recessed down-looking coated lens with a brass bezel.
  metal.turn(dim,[[-1.588,.001],[-1.568,.098],[-1.501,.17],[-1.425,.208],
    [-1.337,.223],[-1.222,.211],[-1.182,.176]],32);
  const lens=(x,y,z)=>[x,y*.848+z*.53,-1.35+z*.848-y*.53];
  metal.turn(0x101f2b,[[-.27,0,0x091828],[-.269,.024,0x0b2331],[-.268,.027,0x77adbe],
    [-.267,.031,0x2c5565],[-.263,.053,0x11708e],[-.256,.093,0x09151f],
    [-.256,.105],[-.273,.111,0xa28355],[-.275,.12,0xe3b970],[-.27,.145,0x30353a],
    [-.248,.164,nickel],[-.204,.171],[-.119,.157]],32,false,lens);
  // Eight overlapping iris blades behind the blue edge of the aperture.
  // Each sector has a dark trailing edge and a narrow coated highlight.
  for(let i=0;i<8;i++)metal.grid(2,2,dim,(u,v,j)=>{
    const a=(i+u)*tau/8+.61*v,r=[.028,.049,.074][j];
    const shade=u===0?0x0b1d29:j===0?0x75b5be:j===1?0x27627a:0x142f40;
    return [...lens(r*Math.sin(a),r*Math.cos(a),[-.269,-.266,-.261][j]),shade];
  });
  // Four keeper tabs overlap the brass lip without masking the glass.
  for(let i=0;i<4;i++){
    const a=(i+.5)*tau/4;
    metal.grid(2,3,nickel,(u,v,j)=>{
      const [r,z,col]=[[.114,-.272,dim],[.114,-.279,light],
        [.143,-.276,nickel],[.15,-.26,dim]][j];
      const b=a+(u-.5)*.19;
      return [...lens(r*Math.sin(b),r*Math.cos(b),z),col];
    });
    metal.turn(dim,[[-.281,0],[-.281,.007],[-.275,.008]],6,false,
      (x,y,z)=>lens(x+.133*Math.sin(a),y+.133*Math.cos(a),z));
  }
  for(const s of signs){
    metal.turn(dim,[[.144,.118],[.215,.114],[.224,.094,nickel],[.225,.073,0x1a252f],
      [.23,.055,0x415864],[.23,0]],20,false,(x,y,z)=>[z*s,y,-1.347+x]);
    // Captive hex heads on the two elevation bearing covers.
    for(let i=0;i<6;i++){
      const a=i*tau/6;
      metal.turn(nickel,[[.221,.01],[.23,.009],[.23,0,light]],6,false,
        (x,y,h)=>[s*h,y+.083*Math.cos(a),-1.347+x+.083*Math.sin(a)]);
    }
    // Deep cooling louvres follow the taper of the aft fairing.
    for(let i=0;i<8;i++){
      const z=1.065+.042*i;
      body.grid(6,1,0x17232b,(u,v)=>{
        const a=(u-.5)*1.21,r=.215-.053*(z-1.065)-.005*v;
        return [s*r*Math.cos(a),r*Math.sin(a),z+.032*v,v?0x0f1a21:0x42515b];
      });
    }
  }
  metal.turn(dim,[[1.375,.194],[1.419,.198,nickel],[1.438,.186],[1.47,.166],
    [1.47,.138],[1.445,.127,0x16242a],[1.445,0]]);
  // Exhaust stator bridges the recessed hub to the inside of the tail lip.
  metal.turn(dim,[[1.441,.045],[1.458,.045],[1.464,.036,nickel],
    [1.464,.018],[1.467,0,dim]],16);
  for(let i=0;i<10;i++){
    metal.grid(2,2,dim,(u,v)=>{
      const a=tau*i/10+.27*u+.24*v,r=.041+.093*u;
      return [r*Math.sin(a),r*Math.cos(a),1.447+.011*v,v===1?nickel:dim];
    });
  }
  return finish([[-1.588,0,dim],[-1.501,.17,dim],[-1.337,.223,dim]],
    [[1.47,.166,dim],[1.47,0,dim]]);
}

// The high-capacity shell retains the textured service panels, filler,
// seams and tail fins. Two reinforced bands follow the forward/aft ribs.
// The top of both tanks contacts the same suspension points on the wing.
let tankShape,tankBands;
function tankFittings(){
  const points=[],normals=[],colors=[],index=[],tint=new T.Color();
  // Build stepped fittings in an axial/tangential plane. Duplicate each
  // edge for hard bevels and keep everything in the released band's batch.
  function fitting(a,z,r,outline,profile,cap){
    const s=Math.sin(a),c=Math.cos(a);
    function vertex(i,j){
      const [u,v]=outline[i%outline.length],[h,w,d]=profile[j];
      return new T.Vector3(s*(r+h)+c*v*d,c*(r+h)-s*v*d,z+u*w);
    }
    function face(color,...vs){
      const k=points.length/3;
      const n=vs[1].clone().sub(vs[0]).cross(vs[2].clone().sub(vs[0])).normalize();
      tint.set(color);
      for(const p of vs){
        points.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);colors.push(tint.r,tint.g,tint.b);
      }
      for(let i=2;i<vs.length;i++)index.push(k,k+i-1,k+i);
    }
    for(let j=1;j<profile.length;j++)for(let i=0;i<outline.length;i++)
      face(profile[j][3],vertex(i,j-1),vertex(i+1,j-1),vertex(i+1,j),vertex(i,j));
    face(cap,...outline.map((_,i)=>vertex(i,profile.length-1)));
  }
  const plate=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const polygon=n=>Array.from({length:n},(_,i)=>[Math.cos(tau*i/n),Math.sin(tau*i/n)]);
  const hex=polygon(6);
  for(const [z,r,tilt] of [[-1.03,.357,.017],[.92,.354,-.028]]){
    const rings=[[-.048,0,dim],[-.043,.0035,nickel],[-.034,.004,0x566571],
      [-.022,.0045,0xbfc6c6],[-.018,.0045,0x465864],[.017,.0045,0x435361],
      [.021,.0045,0xbfc6c6],[.034,.004,0x67727c],[.042,.003,nickel],[.046,0,dim]];
    for(let j=0;j<rings.length;j++){
      const [offset,h,color]=rings[j];
      for(let i=0;i<=48;i++){
        const a=tau*i/48,s=Math.sin(a),c=Math.cos(a),radius=r+h+tilt*offset;
        const k=points.length/3;
        if(i*j)index.push(k-50,k-1,k-49,k-49,k-1,k);
        points.push(s*radius,c*radius,z+offset);normals.push(s,c,-tilt);
        tint.set(color);colors.push(tint.r,tint.g,tint.b);
      }
    }
    // Split strap joints with paired retaining bolts and torque witness marks.
    for(const side of signs){
      const a=side*1.88;
      fitting(a,z,r,plate,[[-.004,.061,.065],[.009,.061,.065,dim],
        [.014,.055,.059,nickel]],0x687986);
      for(const dz of [-.033,.033]){
        fitting(a,z+dz,r,hex,[[.013,.018,.018],[.018,.018,.018,dim],
          [.018,.013,.013,nickel],[.026,.013,.013,0x4b5963],[.028,.01,.01,nickel]],light);
        fitting(a,z+dz,r,plate,[[.027,.003,.008],[.029,.003,.008,ochre]],ochre);
      }
    }
    for(const a of [.72,1.31,2.48,Math.PI,tau-2.48,tau-1.31,tau-.72])
      fitting(a,z,r,hex,[[.003,.011,.011],[.008,.008,.008,dim]],nickel);
  }
  // Low-point sump with a recessed brass seat and a captive drain plug.
  fitting(Math.PI,.28,.36,polygon(16),[[-.012,.079,.079],[.005,.079,.079,dim],
    [.011,.069,.069,nickel],[.011,.05,.05,0x63717b],[.019,.045,.045,nickel],
    [.019,.034,.034,0xb69458],[.014,.034,.034,dim]],0x242c32);
  fitting(Math.PI,.28,.36,hex,[[.013,.024,.024],[.024,.024,.024,0x6b7479],
    [.027,.021,.021,nickel]],0xc9c5ae);
  const geo=new T.BufferGeometry();
  for(const [name,arr] of [['position',points],['normal',normals],['color',colors]])
    geo.setAttribute(name,new T.Float32BufferAttribute(arr,3));
  geo.setIndex(index);
  const bands=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.45}));
  bands.castShadow=bands.receiveShadow=true;
  return bands;
}
function extendedTank(source){
  const tank=new T.LOD(),close=new T.Group();
  tank.name='High-capacity drop tank';
  tank.scale.set(1.203,1.203,1.12);
  tank.position.y=-.073;
  for(const mesh of source)close.add(mesh.clone());
  // Only the donor shells are handed. Both straps and their sump use
  // identical buffers on the two racks and on jettisoned copies.
  tankBands??=tankFittings();
  close.add(tankBands.clone());
  if(!tankShape){
    const outline=[[-2.838,0],[-2.578,.171],[-2.226,.269],[-1.74,.338],[-.067,.362],
      [.92,.351],[1.628,.294],[2.135,.202],[2.675,.084],[2.929,0]];
    const geo=new T.LatheGeometry(outline.map(([z,r])=>new T.Vector2(r,z)),12);
    geo.rotateX(Math.PI/2);
    tankShape=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x939fac,roughness:.54,metalness:.19}));
    tankShape.castShadow=tankShape.receiveShadow=true;
    tankShape.visible=false;
  }
  tank.addLevel(close).addLevel(tankShape.clone(),97,.12);
  return tank;
}

// Captive rounds share the full geometric and texture detail of the tips.
// Three recessed sliding shoes retain the body against each underwing rail.
function captiveRounds(templates,id='missile',tip=false){
  const short=id==='missileLite'||id==='missileSprint';
  const h=short?.05:.036,geo=new T.BoxGeometry(.061,h,.228,1,4,1);
  const xyz=geo.attributes.position,colors=[],tint=new T.Color();
  for(let i=0;i<xyz.count;i++){
    const j=Math.round((xyz.getY(i)/h+.5)*4);
    xyz.setX(i,xyz.getX(i)*[1,.92,.52,.52,.86][j]);
    xyz.setZ(i,xyz.getZ(i)*[1,.89,.83,.83,.94][j]);
    tint.set([dim,nickel,dim,dim,nickel][j]);colors.push(tint.r,tint.g,tint.b);
  }
  geo.computeVertexNormals();
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mount=new T.InstancedMesh(geo,new T.MeshStandardMaterial({vertexColors:true,metalness:.53,roughness:.42}),3);
  const centers=short?[-.497,.063,.904]:[-.454,.291,1.193];
  for(const [i,z] of centers.entries())mount.setMatrixAt(i,new T.Matrix4().makeTranslation(0,short?.09:.096,z));
  mount.castShadow=mount.receiveShadow=true;
  return templates.map((t,i)=>{
    const obj=t.clone(),shoe=i?mount.clone():mount;
    obj.name=(i?'left':'right')+(tip?' wingtip':' underwing')+' missile'+(id==='missile'?'':' '+catalog[id].name);
    obj.visible=true;
    if(tip)shoe.rotation.z=(i?-1:1)*Math.PI/2;
    (obj.isLOD?obj.levels[0].object:obj).add(shoe);
    return obj;
  });
}

export function stores(landscape,planeScene,jet){
  const stations=[{section:5,x:3.51},{section:3,x:-3.51}];
  const tanks=jet.parts.slice(0,2);
  const regular=tanks.map(t=>t.children.slice());
  const innerSets={tank:regular,empty:[[],[]]},outerSets={empty:[null,null]};
  const flying=[],released=[];
  const tipsByType={missile:jet.missiles,empty:[]};
  let attached=regular,mounted=outerSets.empty,activeTips=jet.missiles;
  let event=-1,releaseTime=-1;
  function guidedPair(id,tip){
    const model=guidedModel(id);
    return captiveRounds([model,model],id,tip);
  }
  function outerPair(id){
    if(outerSets[id])return outerSets[id];
    if(id==='missile')return outerSets[id]=captiveRounds(jet.missiles);
    if(catalog[id].type==='missile'&&id!=='rocketPod')return outerSets[id]=guidedPair(id,false);
    const model=id==='bombNova'?novaStore():catalog[id].laser?laserStore(id):id==='bombGlide'?glideStore():
      id==='rocketPod'?rocketPod():id==='bomb'?practiceStore():gravityStore(id);
    return outerSets[id]=[model,model.clone()];
  }
  function innerPair(id){
    if(!innerSets[id]){
      if(id==='tankXL')innerSets[id]=regular.map(meshes=>[extendedTank(meshes)]);
      else if(catalog[id].type==='missile'||catalog[id].type==='bomb'){
        // Outer stations start on the right. Inner pivots start on the
        // left, so mirror the order without moving the outer pair. Each
        // station needs its own transform even for two identical pairs.
        const height=catalog[id].type==='missile'?.253:.088;
        innerSets[id]=outerPair(id).slice().reverse().map(source=>{
          const model=source.clone();
          model.position.set(0,height,0);
          return [model];
        });
      }
      else{
        const model=id==='jammer'?jammerPod():id==='recon'?surveyPod():compactTank();
        innerSets[id]=[[model],[model.clone()]];
      }
    }
    const pair=innerSets[id];
    if(pair===attached)return;
    // Only the selected shell travels with a jettison or a broken pylon.
    for(let i=0;i<2;i++){
      for(const obj of attached[i])obj.removeFromParent();
      for(const obj of pair[i])tanks[i].add(obj);
    }
    attached=pair;
  }
  function equip(f,m){
    const config=m?.loadout,shots=m?.shots||0,losses=f?.losses||0;
    const tip=config?.tip??'missile',outer=config?.outer??(m?.id===7?'bomb':m?.id===5?'missile':'empty');
    const inner=config?.inner??'tank',when=config?.droppedAt??-1;
    const type=catalog[inner].type;
    const drop=when>=0&&f?.time>=when&&type==='tank';
    if(!tipsByType[tip]){
      const pair=tipsByType[tip]=guidedPair(tip,true);
      for(let i=0;i<2;i++){
        pair[i].position.copy(jet.missiles[i].position);
        jet.parts[2+i].add(pair[i]);
      }
    }
    if(activeTips!==tipsByType[tip]){
      for(const obj of activeTips)obj.visible=false;
      activeTips=tipsByType[tip];
    }
    innerPair(inner);
    const pair=outerPair(outer),missile=catalog[outer].type==='missile';
    const tips=config?remaining(config,'tip'):2-(m?.id===5?shots:0);
    const pending=config?remaining(config,'outer'):m?.id===5?Math.min(2,4-shots):2-shots;
    const inboard=type==='missile'||type==='bomb'?remaining(config,'inner'):type==='empty'?0:2;
    // Q can fire any installed type first. Draw each station from its own
    // remaining count. Tips and outer rails start on the right, inner
    // pivots start on the left. Releases take the right store first.
    for(let i=0;i<2;i++){
      const loaded=tips+i>=2&&losses<=i+2&&!f?.crashed;
      if(activeTips[i])activeTips[i].visible=loaded;
      const {section,x}=stations[i],wing=jet.parts[section];
      const pod=outer==='rocketPod';
      const show=!f?.crashed&&losses<=section&&wing.visible&&(pod||pending+i>=2);
      const model=show?pair[i]:null;
      if(model&&pod)model.getObjectByName('Loaded tubes').count=Math.floor((pending+i)/2);
      if(model!==mounted[i]&&mounted[i]?.parent)mounted[i].removeFromParent();
      if(model&&model.parent!==wing){
        if(missile&&!pod)model.position.set(x,-.374,1.13);
        else model.position.set(x,-.533,1.241);
        model.position.sub(wing.position);wing.add(model);
      }
      if(!f?.crashed)tanks[i].visible=!drop&&losses<=i&&(config?.innerRightOnly?i===1:i<inboard+losses);
    }
    mounted=pair;
    return drop?when:-1;
  }
  function clearDrop(){
    for(const {obj} of flying)obj.removeFromParent();
    flying.length=0;event=-1;releaseTime=-1;
  }
  function release(f,m,age){
    const pose=m.loadout.dropPose;
    const origin=(pose?.pos??jet.group.position).clone();
    const attitude=pose?pose.rot.clone().multiply(new T.Quaternion().setFromEuler(
      new T.Euler(pose.aoa??0,-.03*(pose.yaw??0),0))):jet.group.quaternion;
    const forward=new T.Vector3(0,0,-1);
    if(pose)forward.applyQuaternion(pose.rot);
    else if(f.forward)forward.copy(f.forward);
    else forward.applyQuaternion(attitude);
    const speed=pose?.speed??f.speed??0;
    if(!pose)origin.addScaledVector(forward,-speed*age);
    for(let i=0;i<2;i++){
      if((pose?.losses??f.losses)>i)continue;
      const tank=tanks[i],obj=tank.clone(true),side=signs[i];
      obj.name=i?'Released right tank':'Released left tank';
      obj.visible=true;obj.traverse(o=>{o.castShadow=false});
      const start=tank.position.clone().applyQuaternion(attitude).add(origin);
      const eject=new T.Vector3(side*.97,-1.99,0).applyQuaternion(attitude);
      const velocity=forward.clone().multiplyScalar(speed).add(eject);
      flying.push({obj,start,velocity,orientation:attitude.clone(),side});
    }
  }
  function place(obj,cam){
    const distance=cam.position.distanceTo(obj.position);
    const scene=distance<Math.max(17,cam.near+5)?planeScene:landscape;
    if(obj.parent!==scene)scene.add(obj);
    return distance;
  }
  function fall(f,m,cam,when){
    const age=f.time-when;
    if(when<0||age>8.4||f.crashed){if(event>=0)clearDrop();return}
    if(event!==when||f.time<releaseTime){
      clearDrop();release(f,m,age);event=when;
    }
    releaseTime=f.time;
    // Analytic drag and gravity. The ejected stores separate before
    // starting to tumble and do not drift when the replay is paused.
    const tumble=Math.max(0,age-.27),travel=(1-Math.exp(-.158*age))/.158;
    for(const {obj,start,velocity,orientation,side} of flying){
      obj.position.copy(start).addScaledVector(velocity,travel);
      obj.position.y-=4.9*age*age;
      obj.quaternion.copy(orientation);
      obj.rotateX(-.071*age-.156*tumble*tumble*(1+.11*side));
      obj.rotateY(-side*.16*Math.sin(tumble*1.54));
      obj.rotateZ(side*(.233*age+.16*tumble*tumble));
      const {x,y,z}=obj.position;
      if(y<Math.max(0,f.ground?.(x,z)??0)){obj.removeFromParent();continue}
      place(obj,cam);
    }
  }
  function airborne(bomb,index,cam,fitted){
    const key=bomb.store??fitted;
    const id=catalog[key]?.type==='bomb'?key:'bomb';
    let model=released[index];
    // An earlier drop may have hit or a replay may have jumped past it.
    // Reuse the matching store model instead of rebuilding it at the new
    // array slot. The unused slot is detached at the end of mounts().
    if(model&&model.userData.store!==id)for(let i=index+1;i<released.length;i++){
      const other=released[i];
      if(other.userData.store!==id)continue;
      released[i]=model;released[index]=model=other;
      break;
    }
    if(model?.userData.store!==id){
      model?.removeFromParent();
      model=released[index]=outerPair(id)[0].clone();
      model.userData.store=id;
      model.name='Released '+catalog[id].code;
      model.traverse(o=>{o.castShadow=false});
    }
    model.position.copy(bomb.pos);model.quaternion.copy(bomb.rot);
    const distance=place(model,cam);
    const t=Math.min(1,Math.max(0,(distance-90)/1030));
    model.scale.setScalar(1+1.32*t*t*(3-2*t));
    if(id==='bombGlide')deploy(model,bomb.age||0);
    else model.rotateZ(.216*Math.sin((bomb.age||0)*3.79));
  }
  function mounts(f,m,dt,cam,w){
    const when=equip(f,m);
    fall(f,m,cam,when);
    let used=0;
    if(m?.bomb&&!f.crashed)airborne(m.bomb,used++,cam,m.loadout?.outer);
    for(const shot of m?.manualShots||[])if(shot.kind==='bomb')airborne(shot,used++,cam,m.loadout?.outer);
    for(;used<released.length;used++)released[used].removeFromParent();
  }
  mounts.fit=(f,m)=>{
    clearDrop();
    for(const model of released)model.removeFromParent();
    equip(f,m);
  };
  return mounts;
}
