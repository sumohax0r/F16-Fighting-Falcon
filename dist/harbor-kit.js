import * as T from './three.module.js';

const ivory=0xe5e4dc, navy=0x143555, blue=0x19849c, glass=0x112938, steel=0x859399;
const orange=0xe4511e, rubber=0x1b232a, yellow=0xffc341, deck=0x52656a, red=0xb13429;
const sides=[-1,1], cube=new T.BoxGeometry(), drum=new T.CylinderGeometry(1,1,1,10);
// Main hulls have baked lighting tied to their original vertex order.
// Only redistribute sides from thin pins to larger close-up fittings.
const pin=new T.CylinderGeometry(1,1,1,8),capstan=new T.CylinderGeometry(1,1,1,16);
const closeGear=new Set(['Boarding and rescue gear','Quay fittings','Buoy safety equipment',
  'Rescue equipment','Tug deck equipment','Cutter deck fittings']);
const ball=new T.SphereGeometry(1,10,6), up=new T.Vector3(0,1,0);
let paint;

// One filtered sample for the whole yard. The channels hold staggered welds
// and fasteners, oxide runs, raised deck tread and aggregate respectively.
function marineGrain(){
  const size=256,data=new Uint8ClampedArray(size*size*4);
  let seed=3871;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216;
  const cloud=Float32Array.from({length:256},()=>rand()-.5);
  function mottling(x,y){
    const a=x|0,b=y|0,u=x-a,v=y-b;
    const i=a&15,j=(a+1)&15,p=(b&15)*16,q=((b+1)&15)*16;
    return (1-v)*(cloud[p+i]*(1-u)+cloud[p+j]*u)+v*(cloud[q+i]*(1-u)+cloud[q+j]*u);
  }
  for(let x=0;x<size;x++){
    for(let y=0;y<size;y++){
      const i=4*(x+size*y),u=(x+64*(y>>6))%128,v=y%64;
      const seam=Math.min(u,128-u,v,64-v);
      const chip=rand()-.5,fleck=rand()-.5;
      const patina=mottling(x/16,y/16)+.55*mottling(x/4,y/8);
      const weld=!seam?-94:seam===1?(u===1||v===1?34:-22):0;
      const fastener=Math.abs(u-64)-60,height=(v%16)-8;
      const d=fastener*fastener+height*height;
      const head=d===0?42:d<=2?(height>0?16:-92):0;
      const a=(x%8)-3.5,b=(y%8)-3.5;
      const ridge=a+(((x>>3)^(y>>3))&1?b:-b);
      const tread=Math.abs(a)+Math.abs(b)<5?(ridge===0?56:ridge===1?-62:0):0;
      data[i]=222+30*chip+24*patina+weld+head;
      data[i+1]=(seam<3||d<6)?Math.max(0,patina+chip)*152:0;
      data[i+2]=195+31*chip+22*patina+(seam<2?weld*.73:tread);
      data[i+3]=143+101*chip+53*fleck+87*patina;
    }
  }
  // Gravity carries oxide down from individual fasteners and chipped
  // horizontal joints. Wrap across tile edges, tapering each run.
  for(let i=0;i<132;i++){
    const row=i&3,bolt=i<64;
    const x=bolt?((i>>5)*128+row*64+(i&4?4:-4))&255:rand()*size|0;
    const y=64*row+(bolt?8+16*((i>>3)&3):0);
    const length=4+rand()**2*38,strength=63+rand()*170,drift=rand()-.5;
    for(let j=0;j<length;j++){
      const fade=1-j/length,centre=x+drift*j*.19;
      for(let k=-2;k<=2;k++){
        const u=Math.round(centre)+k;
        const offset=4*((u&255)+size*((y-j)&255));
        const edge=Math.max(0,1-Math.abs(u-centre)/(.87+fade*1.8));
        data[offset+1]+=strength*fade*edge*(.64+.48*rand());
      }
    }
  }
  // Scuffed primer and polished marks from boots and dragged moorings.
  for(let i=0;i<220;i++){
    const x=rand()*size|0,y=rand()*size|0,len=2+rand()**3*28,slope=rand()-.5;
    for(let j=0;j<len;j++){
      const offset=4*(((x+j)&255)+size*((y+Math.round(j*slope))&255));
      data[offset]-=rand()*39;
      data[offset+2]+=rand()*47;
      data[offset+3]-=rand()*57;
    }
  }
  const map=new T.DataTexture(new Uint8Array(data.buffer),size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(32,32);
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// The tug clones its paint on impact. Keep the finish on the prototype so
// the bent hull still uses the same map, UVs and shader as the clean one.
class MarinePaint extends T.MeshStandardMaterial {
  onBeforeCompile(shader){
    shader.vertexShader='attribute float coat; varying vec2 vMarine;\n'+
      shader.vertexShader.replace('#include <uv_vertex>',`
        #include <uv_vertex>
        vMarine=vec2(coat,position.y);
      `);
    shader.fragmentShader='varying vec2 vMarine;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec4 grain=texture2D(map,vMapUv);
        float plate=max(0.,1.-abs(vMarine.x-1.));
        float tread=max(0.,1.-abs(vMarine.x-2.));
        float paving=max(0.,1.-abs(vMarine.x-3.));
        float pane=max(0.,1.-abs(vMarine.x-4.));
        float alloy=max(0.,1.-abs(vMarine.x-5.));
        float fender=max(0.,1.-abs(vMarine.x-6.));
        float grit=grain.a-.56;
        float tide=vMarine.y+.24*grit-.14*grain.g;
        float spray=(plate+fender)*(1.-smoothstep(.06,.53,tide));
        float salt=plate*max(0.,1.-abs(tide-.39)*10.);
        float stain=grain.g*(.68*plate+.15*tread+.22*alloy);
        float relief=plate*(grain.r-.87)+tread*(grain.b-.76);
        diffuseColor.rgb*=1.+grit*(.095+.55*paving+.19*fender)+relief
          -spray*vec3(.31,.19,.23)-stain*vec3(.18,.64,.91);
      `)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.68,.59),salt*.091);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.076,.028),stain*.32);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor+=.13*grit+.08*plate+.19*tread+.34*paving-.27*pane-.25*spray
          -.15*alloy+.32*fender+.17*stain-.24*relief;
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor+=.43*alloy+.09*pane-.08*(paving+fender);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        // Use the filtered paint profile for a subtle glint on raised
        // chequers and welds. The relief fades with the same mip chain.
        vec3 slope=vec3(dFdx(relief),dFdy(relief),0.);
        normal=normalize(normal-.31*(slope-normal*dot(normal,slope)));
        float rim=1.-saturate(dot(normal,normalize(vViewPosition)));
        diffuseColor.rgb+=pane*rim*rim*vec3(.12,.19,.23);
      `);
  }
}

// Project on the undeformed triangles so grain follows the steel through
// a collision. Two normalized shorts and one finish byte replace blank
// float UVs. A 128 m field resolves 2 mm across the longest gate leaf.
function project(g,spans,pier){
  const {position:p,normal:n}=g.attributes;
  const uv=new Uint16Array(p.count*2),coat=new Uint8Array(p.count);
  for(const [start,end,type] of spans)coat.fill(type,start,end);
  for(let i=0;i<p.count;i+=3){
    const x=Math.abs(n.getX(i)),y=Math.abs(n.getY(i)),z=Math.abs(n.getZ(i));
    const horizontal=y>Math.max(x,z),side=!horizontal&&x>z;
    if(pier&&!coat[i])coat.fill(horizontal?3:1,i,i+3);
    for(let j=i;j<i+3;j++){
      uv[j*2]=Math.round(((side?p.getZ(j):p.getX(j))+32)*65535/128);
      uv[j*2+1]=Math.round(((horizontal?p.getZ(j):p.getY(j))+32)*65535/128);
    }
  }
  g.setAttribute('uv',new T.BufferAttribute(uv,2,true));
  g.setAttribute('coat',new T.BufferAttribute(coat,1));
}

// Bake the fittings and the hull into one mesh. Local Y=0 is the waterline.
function yard(name){
  const xyz=[],rgb=[],spans=[],color=new T.Color(),v=new T.Vector3();
  const close=closeGear.has(name);
  const roundStock=r=>!close?drum:r<.083?pin:r>=.32?capstan:drum;
  function vertex(x,y,z){
    xyz.push(x,y,z);
    rgb.push(color.r,color.g,color.b);
  }
  function part(shape,c,x,y,z,w,h,d,q){
    color.setHex(c);
    const start=xyz.length/3;
    const {position}=shape.attributes;
    for(const i of shape.index.array){
      v.fromBufferAttribute(position,i);
      v.set(v.x*w,v.y*h,v.z*d);
      if(q)v.applyQuaternion(q);
      vertex(x+v.x,y+v.y,z+v.z);
    }
    const finish=c===glass?4:c===steel?5:c===rubber?6:0;
    if(finish)spans.push([start,xyz.length/3,finish]);
  }
  function box(c,x,y,z,w,h,d,pitch=0,yaw=0,roll=0){
    const q=new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll));
    part(cube,c,x,y,z,w,h,d,q);
  }
  function rod(c,r,a,b){
    const dir=new T.Vector3(...b).sub(new T.Vector3(...a));
    const mid=new T.Vector3(...a).addScaledVector(dir,.5);
    const length=dir.length();
    part(roundStock(r),c,...mid,r,length,r,new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
  }
  function post(c,x,y,z,r,h){part(roundStock(r),c,x,y,z,r,h,r)}
  // Thin railing, cables and windshield blades use square stock.
  function line(c,r,a,b){
    const v=new T.Vector3(...a),dir=new T.Vector3(...b).sub(v);
    part(cube,c,...v.addScaledVector(dir,.5),r,dir.length(),r,
      new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
  }
  // Painted panels follow the rake and flare of the plating at both ends.
  function panel(c,a,b,d,e,upper=c){
    const start=xyz.length/3;
    for(const p of [a,b,d,a,d,e]){
      color.setHex(p===b||p===d?upper:c);
      vertex(...p);
    }
    if(c===glass)spans.push([start,start+6,4]);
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
      const start=xyz.length/3;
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
      spans.push([start,xyz.length/3,c===glass?4:c===rubber?6:1]);
      last=ring;
    }
    color.setHex(top);
    const [y,,,shift]=rows[rows.length-1];
    const start=xyz.length/3;
    last.forEach((p,i)=>{vertex(0,y,shift);vertex(...last[(i+1)%last.length]);vertex(...p)});
    spans.push([start,xyz.length/3,2]);
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals();
    project(g,spans,name==='Ferry pier');
    paint??=new MarinePaint({map:marineGrain(),vertexColors:true,roughness:.49,metalness:.09});
    const group=new T.Group();
    group.name=name;
    group.add(new T.Mesh(g,paint));
    return group;
  }
  return {box,rod,post,loft,finish,part,line,number,panel};
}

export {yard,ivory,navy,blue,glass,steel,orange,rubber,yellow,deck,red,sides,cube,drum,ball,up};
