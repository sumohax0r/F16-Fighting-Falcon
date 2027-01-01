import * as T from './three.module.js';

const {sin,cos,min,max,abs}=Math;
const smooth=(a,b,t)=>{
  const u=max(0,min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
};
const broken=new WeakMap();

// Cut the baked, non-indexed deck, superstructure and hull together. Only
// build these two meshes on first damage, then share them across copies.
// The split follows an inclined bulkhead passing through the keel.
function fracture(source,beam,deck){
  if(broken.has(source))return broken.get(source);
  const p=source.attributes.position.array,c=source.attributes.color.array;
  const cut=(x,y)=>-.11*x-.16*y;
  const halves=[-1,1].map(sign=>{
    const positions=[],colors=[];
    const face=i=>sign*(p[i+2]-cut(p[i],p[i+1]));
    function vertex(i,j,t){
      const x=p[i]+t*(p[j]-p[i]),y=p[i+1]+t*(p[j+1]-p[i+1]),z=p[i+2]+t*(p[j+2]-p[i+2]);
      positions.push(x,y,z);
      // The paint blisters to an oxide band between the charred edge
      // and intact steel. Keep the stain fixed in hull coordinates.
      const d=abs(z-cut(x,y))/beam;
      const soot=.085+.64*smooth(0,1.18,d);
      const scorch=d<.62?.051*(1-smooth(.07,.62,abs(d-.14)*1.8)):0;
      colors.push((c[i]+t*(c[j]-c[i]))*soot+scorch,
        (c[i+1]+t*(c[j+1]-c[i+1]))*soot+.42*scorch,
        (c[i+2]+t*(c[j+2]-c[i+2]))*soot+.15*scorch);
    }
    for(let i=0;i<p.length;i+=9){
      const a=face(i),b=face(i+3),d=face(i+6);
      if(max(a,b,d)<=0)continue;
      if(min(a,b,d)>=0){
        vertex(i,i,0);vertex(i+3,i+3,0);vertex(i+6,i+6,0);
        continue;
      }
      const poly=[];
      for(let j=i;j<i+9;j+=3){
        const k=j===i+6?i:j+3,h=face(j),v=face(k);
        if(h>=0)poly.push([j,j,0]);
        if(h*v<0)poly.push([j,k,h/(h-v)]);
      }
      for(let j=2;j<poly.length;j++){
        vertex(...poly[0]);vertex(...poly[j-1]);vertex(...poly[j]);
      }
    }
    // Close the exposed interior with dark transverse framing and torn
    // sheets of deck plate. Neither half becomes a hollow paper shell.
    const edge=(x,y,offset=0)=>[x,y,cut(x,y)-sign*offset];
    function plate(a,b,d,color,tip=color){
      positions.push(...a,...b,...d);
      colors.push(color,color*.84,color*.72,color,color*.84,color*.72,tip,tip*.84,tip*.72);
    }
    function sheet(a,b,d,e,color){
      plate(a,b,d,color);plate(a,d,e,color);
    }
    const bay=beam/14;
    for(let i=0;i<14;i++){
      const x=bay*(i-7),r=x+bay;
      const a=edge(x,deck),b=edge(r,deck),u=edge(x*.86,-2),v=edge(r*.86,-2);
      sheet(a,b,v,u,i%2?.016:.021);
      // Stiffener webs with bright sheared flanges. The lower feet
      // follow the same taper as the bulkhead all the way to the keel.
      if(i){
        const head=edge(x,deck,.23*bay),foot=edge(x*.86,-2,.23*bay);
        sheet(a,u,foot,head,.062);
        sheet(head,foot,edge(x*.86+.09*bay,-2,.23*bay),edge(x+.09*bay,deck,.23*bay),.17);
      }
      // Exposed tween deck and its downturned edge with knee brackets.
      const y=deck*.54,k=.86+.14*(y+2)/(deck+2);
      const l=edge(x*k,y,.34*bay),h=edge(r*k,y,.34*bay);
      sheet(edge(x*k,y),l,h,edge(r*k,y),.091);
      sheet(l,edge(x*k,y-.1*bay,.34*bay),edge(r*k,y-.1*bay,.34*bay),h,.14);
      plate(l,edge(x*k,y),edge(x*k*.97,y-.42*bay),.056);
      // Kink the plating at a fold before the ragged tip. The narrow
      // return beneath each tear catches light as the section rolls.
      const tear=.5+.5*sin(29*i+sign),reach=bay*(.32+.84*tear);
      const fold=deck+bay*(.45*tear-.13),tipY=deck+bay*(1.74*tear-.53);
      const left=edge(x+.06*bay,fold,.46*reach),right=edge(r-.14*bay,fold,.46*reach);
      const tip=edge(x+(.23+.51*tear)*bay,tipY,reach);
      sheet(a,b,right,left,.064);
      plate(left,right,tip,.069,.26);
      sheet(left,tip,edge(tip[0],tipY-.07*bay,reach),edge(left[0],fold-.07*bay,.46*reach),.22);
      // Broken cable trays hang from the underside of the upper deck.
      // Their paired flanges bend along with the severed web.
      if(i%4===1){
        const endY=deck-bay*(.72+.63*tear);
        for(const side of [-1,1]){
          const q=x+bay*(.48+.09*side);
          const top=edge(q,deck-.1*bay),knee=edge(q,deck-.21*bay,.59*bay);
          const end=edge(q+.24*bay,endY,.92*bay);
          const lip=edge(q,deck-.29*bay,.52*bay);
          sheet(top,knee,lip,edge(q,deck-.18*bay),.16);
          sheet(knee,end,edge(q+.24*bay,endY,.84*bay),lip,side<0?.058:.13);
          if(side<0){
            sheet(top,knee,edge(q+.18*bay,deck-.21*bay,.59*bay),edge(q+.18*bay,deck-.1*bay),.086);
            sheet(knee,end,edge(q+.42*bay,endY,.92*bay),edge(q+.18*bay,deck-.21*bay,.59*bay),.12);
          }
        }
      }
    }
    // Two ruptured service mains just below the deck. A rolled lip and
    // a recessed black bore read from above as the halves roll away.
    for(const side of [-1,1]){
      const x=side*bay*4.39,y=deck-.87*bay;
      const length=bay*(side===sign?.86:1.15);
      const rim=(i,r,d)=>edge(x+r*bay*cos(i*Math.PI/3),y+r*bay*sin(i*Math.PI/3)-.23*d,d);
      for(let i=0;i<6;i++){
        const a=rim(i,.18,length),b=rim(i+1,.18,length);
        const u=rim(i,.126,length),v=rim(i+1,.126,length);
        sheet(rim(i,.18,0),a,b,rim(i+1,.18,0),.13);
        sheet(a,u,v,b,.38);
        plate(u,v,rim(0,0,length-.15*bay),.008);
      }
      // Curl the cracked outer skin outboard at each strake. Alternate
      // glints on the bare edges with the dark backs of the peeled plates.
      for(let i=0;i<4;i++){
        const low=-2+(deck+2)*i/4,high=low+(deck+2)*.25;
        const l=side*beam*(.43+.0175*i),h=l+side*beam*.0175;
        const reach=bay*(.57+.29*sin(14*i+side+sign*2));
        const a=edge(l,low),b=edge(h,high),tip=edge(h+side*.36*reach,high-.23*bay,reach);
        const fold=edge(l+side*.12*reach,low+.08*bay,.41*reach);
        plate(a,b,fold,.046,.11);
        plate(b,fold,tip,.11,.23);
        sheet(fold,tip,edge(tip[0]-side*.06*bay,tip[1],reach),
          edge(fold[0]-side*.06*bay,fold[1],.41*reach),.28);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  });
  broken.set(source,halves);
  return halves;
}

// A broken band of white water around the settling hull, visible even
// after the short pressure wave of the initial impact has passed.
let wakeGeometry,froth;
// Bake one seamless, mipmapped tile for every wake. Separate small
// bubbles from the larger clear patches between rafts of white water.
function frothMap(){
  const size=128,data=new Uint8Array(size*size*4),field=new Float32Array(size*size);
  let seed=8129;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216;
  for(let n=8;n<=size;n*=2){
    const samples=Float32Array.from({length:n*n},random),weight=1/Math.sqrt(n);
    for(let y=0;y<size;y++){
      const v=y*n/size,j=v|0,f=v-j,a=j*n,b=((j+1)%n)*n;
      for(let x=0;x<size;x++){
        const u=x*n/size,i=u|0,k=(i+1)%n,t=u-i;
        const top=samples[a+i]*(1-t)+samples[a+k]*t;
        const base=samples[b+i]*(1-t)+samples[b+k]*t;
        field[y*size+x]+=weight*(top*(1-f)+base*f-.5);
      }
    }
  }
  for(let i=0;i<field.length;i++){
    const density=smooth(-.21,.09,field[i]);
    data[i*4]=99+156*density;
    data[i*4+1]=187+68*density;
    data[i*4+2]=214+41*density;
    data[i*4+3]=8+247*density;
  }
  const texture=new T.DataTexture(data,size,size);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
function washGeometry(){
  const points=[],colors=[],indices=[],uv=[];
  // A low aerated trough, white crest and broken ripple beyond it.
  // Shorter rings concentrate churn around the two sides of the breach.
  function band(width,length,offset,phase,count){
    const rows=[[.4,0,0],[.68,.31,.06],[.72,.76,.36],[.84,.24,.09],[.91,0,0],[.94,.38,.12],[1,0,0]];
    for(let i=0;i<=count;i++){
      const t=i*2*Math.PI/count,r=1+.07*sin(t*7+phase)+.06*cos(t*19);
      const swell=.63+.36*sin((count===96?31:13)*t+phase);
      const start=points.length/3;
      for(const [scale,alpha,height] of rows){
        const x=offset+width*sin(t)*scale*r,z=length*cos(t)*scale*r;
        points.push(x,height*swell*width,z);
        uv.push(1.8*x+.13*sin(7*t+phase),5.4*z+.1*cos(5*t));
        colors.push(.47+1.42*height,.8+.54*height,1,min(1,alpha*swell*1.35));
      }
      if(i)for(let j=start;j<start+rows.length-1;j++){
        const prev=j-rows.length;
        indices.push(prev,j,j+1,prev,j+1,prev+1);
      }
    }
  }
  band(1,1,0,0,96);
  for(const side of [-1,1])band(.38,.21,.35*side,side,32);
  const geometry=new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  return geometry;
}
function wash(){
  const foam=new T.Mesh(wakeGeometry??=washGeometry(),new T.MeshBasicMaterial({
    map:froth??=frothMap(),transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide,forceSinglePass:true
  }));
  foam.name='Flooding wake';
  foam.position.y=.44;
  return foam;
}

// Input is elapsed simulation time, never accumulated frame deltas. The
// intact vessel remains in place for replay and subsequent sorties.
export function breakable(root,shell,length,beam,deck,side=1){
  let bow,stern,foam;
  return (age,duration)=>{
    shell.visible=age<0;
    if(age<0||age>=duration){
      if(bow)bow.visible=stern.visible=foam.visible=false;
      return;
    }
    if(!bow){
      const [front,rear]=fracture(shell.geometry,beam,deck);
      bow=new T.Mesh(front,shell.material);stern=new T.Mesh(rear,shell.material);
      bow.name='Flooding bow';stern.name='Flooding stern';
      foam=wash();
      root.add(bow,stern,foam);
    }
    bow.visible=stern.visible=foam.visible=true;
    const t=age/duration;
    const stress=smooth(.025,.37,t),split=smooth(.13,.67,t),dive=smooth(.33,1,t);
    const jolt=sin(age*6)*Math.exp(-age*2);
    const drop=deck*(.36*stress+.84*split)+length*.26*dive;
    const gap=beam*(.32*split+.24*dive);
    // Flood the central compartments first. Buoyancy lifts the intact
    // ends as the keel folds. The stern rolls over and founders first.
    bow.position.set(0,-drop+deck*.12*jolt,-gap);
    bow.rotation.set(.17*split+.12*dive,side*.054*split,side*(.28*stress+.55*dive+.08*jolt),'YXZ');
    stern.position.set(0,-drop-deck*.52*split,gap);
    stern.rotation.set(-.28*split-.17*dive,-side*.08*split,side*(.21*stress-1.52*split),'YXZ');
    foam.scale.set(beam*(.68+.72*t+.04*sin(age*6)),1+.9*stress-.81*dive+.17*sin(age*4),length*(.42+.28*t));
    foam.material.opacity=smooth(0,.12,t)*(1-smooth(.7,1,t));
  };
}
