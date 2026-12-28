import * as T from './three.module.js';
import {routes} from './regional-roads.js';
import {track} from './ruins.js';
import {craterShader} from './craters.js';

const {min,max,abs,hypot}=Math;
const material=(uniforms,common)=>new T.ShaderMaterial({
  uniforms,side:T.DoubleSide,vertexColors:true,polygonOffset:true,polygonOffsetUnits:-1,
  vertexShader:`
    attribute vec3 surface;
    varying vec3 pos,tint,road;
    void main(){
      pos=position-cameraPosition;
      tint=color;
      road=surface;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*pos,1.);
    }`,
  fragmentShader:common+craterShader+`
    varying vec3 pos,tint,road;
    float band(float d,float r,float w){
      return clamp(.5+(r-abs(d))/w,0.,1.)*min(1.,2.*r/w);
    }
    void main(){
      vec3 p=pos+cameraPosition;
      vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
      vec3 c=tint;
      float glow=0.;
      vec2 fw=max(fwidth(road.xy),vec2(.001));
      float f=fw.x*9.;
      float noise=texture2D(earth,p.xz*.074).g;
      if(road.z>=1.){
        if(road.z<2.5&&craterSample(p.xz).y>.16)discard;
        float a=abs(road.x),s=road.y;
        float dash=band(mod(s,12.)-6.,2.,fw.y);
        float track=abs(mod(a*9.,4.1)-2.);
        c*=.70+.50*noise+.17*texture2D(earth,p.xz*.018).r;
        c*=1.-.13*band(track-.85,.30,f);
        float marking=band(a*9.-8.4,.14,f)+band(a*9.-4.33,.105,f)*dash;
        c=mix(c,vec3(.71,.69,.61),min(1.,marking));
        float divide=band(a*9.,.47,f);
        c=mix(c,vec3(.25,.225,.193),divide);
        c=mix(c,vec3(.86,.51,.08),band(a*9.-.65,.095,f));
        float marker=mod(s+sign(road.x)*18.,72.)-36.;
        glow=night*band(a*9.-8.8,.3,f)*band(marker,.78,fw.y);
      }else if(road.z< -1.5){
        // Local coordinates in metres follow the girder around each bend.
        float bay=abs(mod(road.y+3.,6.)-3.);
        float u=abs(road.x);
        c*=.82+.34*noise;
        if(road.z< -3.5){
          // Box girder soffit, continuous ribs and transverse diaphragms.
          float rib=band(mod(u+1.8,3.6)-1.8,.16,fw.x);
          c*=.68+.36*max(rib,band(bay,.21,fw.y));
        }else if(road.z< -2.5){
          // Reflector pockets, drainage slots and cast panel joints.
          float lens=band(bay,.20,fw.y)*band(road.x+.17,.10,fw.x);
          c*=1.-.38*band(bay-2.7,.036,fw.y)
               -.73*band(bay-1.5,.43,fw.y)*band(road.x-.37,.095,fw.x);
          c=mix(c,vec3(.96,.48,.065),lens);
          glow=night*lens;
        }else{
          float flange=band(u-1.46,.15,fw.x);
          float plate=band(bay,.27,fw.y);
          float stud=band(bay-.17,.044,fw.y)*band(mod(u+.16,.32)-.16,.045,fw.x);
          c*=.80+.49*flange+.32*plate+.82*stud-.25*band(bay-.36,.07,fw.y);
        }
      }else if(road.z<-.5){
        glow=1.1*night;
      }else{
        c*=.79+.42*noise;
      }
      vec3 lit=c*(ambient*(.62+.30*n.y)+sunlight*(.09+.82*max(0.,dot(n,sun))));
      gl_FragColor=vec4(atmosphere(lit+vec3(1.,.59,.21)*glow,p),1.);
      #include <colorspace_fragment>
    }`
});

const at=(p,x,h=0)=>[p.x-p.dz*x,p.deck+h,p.z+p.dx*x];
const cement=0x9b9a92,steel=0x404e58,silver=0xc6c7c0;
function cable(layer,a,b){
  const [x,y,z]=a,[u,v,w]=b;
  const l=hypot(x-u,z-w),dx=.16*(z-w)/l,dz=.16*(u-x)/l;
  layer.face(silver,[[x-dx,y,z-dz],[x+dx,y,z+dz],[u+dx,v,w+dz],[u-dx,v,w-dz]]);
  layer.face(silver,[[x,y-.19,z],[x,y+.19,z],[u,v+.19,w],[u,v-.19,w]]);
}

// A stay belongs to two different bays. Store one index range so multiple
// strikes and out-of-order replay restores cannot revive a severed cable.
function tie(layer,tower,anchor,a,b){
  const start=layer.cursor,link={parts:[]};
  cable(layer,a,b);
  layer.mark(link,start);
  const refresh=()=>{
    const part=link.parts[0],{index,start,count}=part;
    if(tower.destroyed||anchor.destroyed){
      if(part.saved)return;
      part.saved=index.array.slice(start,start+count);
      index.array.fill(0,start,start+count);
    }else{
      if(!part.saved)return;
      index.array.set(part.saved,start);part.saved=null;
    }
    index.addUpdateRange(start,count);index.needsUpdate=true;
  };
  for(const bay of new Set([tower,anchor])){
    if(!bay.stays){
      bay.stays=[];
      bay.onBreak=()=>{for(const update of bay.stays)update()};
    }
    bay.stays.push(refresh);
  }
}

// Leave a wide navigable central span. The stays end at the deck edge
// rather than fanning through the roadway or hanging above the water.
function pylons(layer,road,start,end,index,owner,style,stays){
  const {line}=road,p=line[index];
  const color=style===2?0xeee9d9:0xa55341;
  const P=(u,y,v)=>[p.x+p.dx*u-p.dz*v,p.deck+y,p.z+p.dz*u+p.dx*v];
  const H=style===2?98:83;
  owner.towerHeight=H;
  for(const side of [-1,1]){
    const x=side*11.1;
    const pole=(y,h,w,c)=>layer.solid(P,0,y,x,w,h,3.6,c);
    pole(-5,H+5,5.6,color);
    pole(H-6,6.3,5.96,silver);
    pole(H+.3,1.25,2.1,0xff5533);
    layer.solid(P,0,H+1.55,x,1.1,.75,1.1,0xff4827,-1,0xff4827,0,-1);
    for(const y of [22,H-13,H-6])layer.solid(P,0,y,x,6.24,1,4.18,steel);
    (owner.crown??=[]).push({x:p.x-p.dz*x,z:p.z+p.dx*x,w:2.8,d:1.8,
      dx:p.dx,dz:p.dz,bottom:p.deck-5,eaves:p.deck+H+2.3,rise:0});
    for(const dir of [-1,1]){
      let k=index;
      for(let j=1;j<=10;j++){
        while(k>start&&k<end&&abs(line[k].s-p.s)<18*j)k+=dir;
        const h=28+(H-34)*j/10;
        layer.solid(P,dir*2.85,h-.46,x,.66,.92,.9,steel);
        stays.push({owner,k,side,head:P(dir*3.16,h,x)});
      }
    }
  }
  layer.solid(P,0,23,0,4.6,4,22.2,color);
  layer.solid(P,0,H-12,0,4.6,4,22.2,color);
  for(const y of [23,H-12]){
    layer.solid(P,0,y+4,0,5.4,.34,22.2,silver);
    owner.crown.push({x:p.x,z:p.z,w:2.7,d:11.1,dx:p.dx,dz:p.dz,
      bottom:p.deck+y,eaves:p.deck+y+4.34,rise:0});
  }
}

function bridge(layer,road,first,last,register,style){
  const {line}=road,length=line[last].s-line[first].s;
  const centre=(line[first].s+line[last].s)*.5;
  const towers=[],stays=[];
  if(length>2400){
    for(const s of [centre-184,centre+184]){
      let i=first;while(i<last&&line[i].s<s)i++;
      towers.push(i);
    }
  }
  for(let i=first;i<last;){
    let j=i+1;
    while(j<last&&line[j].s-line[i].s<64&&!towers.includes(j))j++;
    const a=line[i],b=line[j],w=hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/w,dz=(b.z-a.z)/w;
    const section=register((b.x+a.x)/2,(b.z+a.z)/2,w,23,max(a.deck,b.deck)+1,0,dx,dz);
    const done=track(section,min(a.deck,b.deck)-3.4,'viaduct',[layer]);
    section.wreck=fallenDeck;
    section.level=(a.deck+b.deck)*.5;
    section.grade=(b.deck-a.deck)/w;
    // Closed diaphragms remain visible when a neighbouring bay falls.
    for(const p of [a,b]){
      const inset=p===a?.09:-.09;
      const end={...p,x:p.x+p.dx*inset,z:p.z+p.dz*inset};
      layer.face(0x283137,[at(end,-11.2),at(end,11.2),at(end,10.8,-3.3),at(end,-10.8,-3.3)]);
      for(const v of [-9,-4.5,0,4.5,9]){
        layer.face(steel,[at(p,v-.24),at(p,v+.24),at(p,v+.24,-3.3),at(p,v-.24,-3.3)]);
      }
    }
    const joint=(u,y,v)=>[a.x+a.dx*u-a.dz*v,a.deck+y+section.grade*u,a.z+a.dz*u+a.dx*v];
    layer.solid(joint,.24,-.05,0,.46,.076,21.2,0x252629);
    layer.solid(joint,.23,.026,0,.12,.012,21.2,silver);
    for(let k=i;k<j;k++){
      const p=line[k],q=line[k+1];
      p.span=section;
      surface(layer,p,q,true);
      layer.face(steel,[at(p,-10.8,-3.3),at(p,10.8,-3.3),at(q,10.8,-3.3),at(q,-10.8,-3.3)],-4,21.6,p.s,q.s);
      for(const side of [-1,1]){
        const stripe=(x,u,y,v,c,type=0)=>layer.face(c,[at(p,side*x,y),at(p,side*u,v),at(q,side*u,v),at(q,side*x,y)],type,abs(y-v),p.s,q.s);
        stripe(9,11.2,0,0,cement);
        stripe(11.2,10.8,0,-3.3,steel,-2);
        stripe(11.2,11.2,.96,0,cement,-3);
        stripe(10.6,11.2,.96,.96,silver);
        stripe(10.6,10.6,.96,0,cement,-3);
      }
    }
    const tower=towers.includes(i);
    if(tower)pylons(layer,road,first,last,i,section,style,stays);
    if(i!==first&&(tower||!towers.length||abs(a.s-centre)>190)){
      const P=(u,h,v)=>[a.x+a.dx*u-a.dz*v,h,a.z+a.dz*u+a.dx*v];
      const h=a.deck-3.3;
      layer.solid(P,0,h-2.3,0,4.6,1.8,19.7,cement);
      section.pier=a;
      for(const side of [-1,1]){
        const r=tower?6:2.6,v=side*6.4;
        layer.solid(P,0,h-.5,v,3.8,.38,3.7,0x2b3135);
        layer.solid(P,0,h-.12,v,4.2,.23,4.12,silver);
        layer.solid(P,0,h-3.3,v,r+.74,1,r+.7,cement);
        layer.solid(P,0,-4,v,r,h+1.75,r,cement);
        layer.solid(P,0,-.7,v,r+1.85,2.1,r+1.55,steel);
        (section.crown??=[]).push({x:a.x-a.dz*v,z:a.z+a.dx*v,w:r/2,d:r/2,dx:a.dx,dz:a.dz,bottom:-4,eaves:h,rise:0});
      }
    }
    done();i=j;
  }
  for(const {owner,k,side,head} of stays){
    const p=line[k],bay=p.span??line[k-1].span;
    const socket=(u,h,v)=>[p.x+p.dx*u-p.dz*v,p.deck+h,p.z+p.dz*u+p.dx*v];
    const start=layer.cursor;
    layer.solid(socket,0,-.15,side*9.82,2.6,.87,1.25,steel);
    layer.mark(bay,start);
    tie(layer,owner,bay,head,at(p,side*9.82,.72));
  }
}
// Use the district's replay clock and collision grid for the fallen pieces.
// Fracture across the carriageway first, then peel off the perimeter beams.
function fallenDeck(batch,b,ground,origin,chunks){
  const {dx,dz,w}=b;
  const runs=max(1,Math.ceil(w/6));
  function fragment(u,v,length,width,height,col,lift,spin,level){
    const sx=b.x+dx*u-dz*v,sz=b.z+dz*u+dx*v;
    const bearing=Math.atan2(sz-origin.z,sx-origin.x);
    const reach=1.4+abs(spin)*.48;
    const x=sx+Math.cos(bearing)*reach,z=sz+Math.sin(bearing)*reach;
    const y=max(-2.2,ground(x,z))+.14;
    const above=max(.1,level-y);
    const speed=lift+.85*Math.sin(u+v);
    const duration=(speed+Math.sqrt(speed*speed+19.62*above))/9.81;
    const P=(a,h,c)=>[x+dx*a-dz*c,y+h+a*.12*Math.sin(v)+c*.31*Math.cos(u),z+dz*a+dx*c];
    const start=batch.vertexCount*3;
    batch.solid(P,0,-height*.5,0,length,height,width,col);
    batch.face(0x313337,[P(-length/2,-height/2,-width/2),P(length/2,-height/2,-width/2),
      P(length/2,-height/2,width/2),P(-length/2,-height/2,width/2)]);
    chunks.push({start,end:batch.vertexCount*3,x,y,z,above,speed,duration,
      dx:x-sx,dz:z-sz,bearing,spin});
  }
  for(const side of [-1,1]){
    for(let i=0;i<runs;i++){
      const u=w*((2*i+1)/runs-1),level=b.level+b.grade*u;
      fragment(u,side*4.9,1.84*w/runs,9.2,.95,i%2?0x4c5050:0x393d3f,1.6,side*2.3,level-.6);
      fragment(u,side*10,1.91*w/runs,1.22,2.5,0x3e474a,3.2,side*4.6,level-1.64);
    }
    if(b.pier){
      const p=b.pier,v=side*6.4;
      if(b.towerHeight){
        const n=Math.ceil(b.towerHeight/11);
        for(let i=0;i<n;i++){
          const h=(i+.5)*b.towerHeight/n;
          fragment(-w,side*11.1,b.towerHeight/n,3.6,3.2,0x646462,
            1+i*.4,side*(2+i*.6),p.deck+h);
        }
      }
      const P=(a,h,c)=>[p.x+p.dx*a-p.dz*c,h,p.z+p.dz*a+p.dx*c];
      const top=min(p.deck-4.3,max(0,ground(p.x,p.z))+(side===1?1.8:2.7));
      batch.solid(P,0,-4,v,2.6,top+4,2.6,0x686760);
      for(const a of [-.86,.86])batch.solid(P,a,top,v,.13,.82+side*.24,.13,0x4e4237);
    }
  }
}
function surface(layer,p,q,deck){
  layer.face(0x484e53,[at(p,-p.w),at(p,p.w),at(q,q.w),at(q,-q.w)],deck?3:1,2,p.s,q.s);
}

export function createCauseways(parent,ground,uniforms,common,batch,register,addSolids){
  const roadMat=material(uniforms,common),pieces=[];
  for(const [style,road] of routes.entries()){
    const {line,bridges}=road,length=line.at(-1).s;
    const layer=batch(),spans=batch();
    for(const p of line){
      const exit=min(1,max(0,(p.s-17)/132)),entry=style===1?1:min(1,(length-p.s)/125);
      p.w=9+3*(1-exit)-3*(1-entry);
      p.deck=p.y+.2;
      delete p.span;
    }
    for(const [a,b] of bridges)bridge(spans,road,a,b,register,style);
    for(let i=0;i<line.length-1;i++){
      let p=line[i];const q=line[i+1];
      if(q.s<17||p.span)continue;
      if(p.s<17)p={...p,s:17,x:line[0].x+p.dx*17,z:line[0].z+p.dz*17};
      surface(layer,p,q,false);
      for(const sign of [-1,1]){
        const edge=(p,k)=>at(p,sign*(p.w+k));
        const toe=p=>{
          const a=edge(p,6.3);a[1]=ground(a[0],a[2])-.18;return a;
        };
        layer.face(0x797b77,[edge(p,0),edge(p,2.7),edge(q,2.7),edge(q,0)]);
        layer.face(0x695f4a,[edge(p,2.7),toe(p),toe(q),edge(q,2.7)]);
      }
    }
    for(const b of [layer,spans]){
      const g=b.geometry();if(!g)continue;
      if(b===spans)addSolids(g);
      const mesh=new T.Mesh(g,roadMat);
      mesh.name=road.name+(b===spans?' · viaducts':' · highway');
      parent.add(mesh);pieces.push(mesh);
    }
  }
  return camera=>{
    for(const mesh of pieces)mesh.visible=mesh.geometry.boundingBox.distanceToPoint(camera.position)<25000;
  };
}
