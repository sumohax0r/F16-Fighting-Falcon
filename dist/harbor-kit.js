import * as T from './three.module.js';

const ivory=0xe5e4dc, navy=0x143555, blue=0x19849c, glass=0x112938, steel=0x859399;
const orange=0xe4511e, rubber=0x1b232a, yellow=0xffc341, deck=0x52656a, red=0xb13429;
const sides=[-1,1], cube=new T.BoxGeometry(), drum=new T.CylinderGeometry(1,1,1,10);
const ball=new T.SphereGeometry(1,10,6), up=new T.Vector3(0,1,0);
let paint;

// One filtered sample for the whole yard. The channels hold staggered welds
// and fasteners, oxide runs, raised deck tread and aggregate respectively.
function marineGrain(){
  const size=256,data=new Uint8ClampedArray(size*size*4);
  let seed=3871;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216;
  for(let x=0;x<size;x++){
    const bleed=rand()**5,start=Math.floor(rand()*size),length=6+rand()*50;
    for(let y=0;y<size;y++){
      const i=4*(x+size*y),u=(x+64*(y>>6))%128,v=y%64;
      const rivet=(u===3||u===124)&&v%12<2;
      const weld=!u||!v?-88:u===1||v===1?28:rivet?-111:0;
      const run=bleed*Math.max(0,1-((start-y+size)%size)/length);
      const chip=rand(),fleck=rand();
      const a=(x%8)-3.5,b=(y%8)-3.5;
      const ridge=a+(((x>>3)^(y>>3))&1?b:-b);
      const tread=Math.abs(a)+Math.abs(b)<5?(ridge===0?50:ridge===1?-55:0):0;
      data[i]=204+36*chip+weld;
      data[i+1]=run*(115+140*fleck)+(rivet?112:0);
      data[i+2]=174+42*chip+tread;
      data[i+3]=62+100*chip+64*fleck;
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
        float pane=max(0.,vMarine.x-3.);
        float spray=plate*(1.-smoothstep(.08,.66,vMarine.y+.25*(grain.a-.5)));
        float stain=grain.g*(.52*plate+.15*tread);
        float grit=grain.a-.56;
        diffuseColor.rgb*=1.+grit*(.09+.55*paving)+plate*(grain.r-.87)
          +tread*(grain.b-.76)-.21*spray-stain*vec3(.23,.64,.92);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor+=.12*grit+.08*plate+.19*tread+.34*paving-.27*pane-.25*spray;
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
    if(pier)coat.fill(horizontal?3:1,i,i+3);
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
      spans.push([start,xyz.length/3,c===glass?4:1]);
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
