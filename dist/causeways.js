import * as T from './three.module.js';
import {routes} from './regional-roads.js';
import {track} from './ruins.js';
import {craterShader} from './craters.js';
import {urbanFilm,laneArrows} from './skyroads.js';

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
  fragmentShader:common+craterShader+urbanFilm+`
    ${laneArrows}
    varying vec3 pos,tint,road;
    float band(float d,float r,float w){
      return clamp(.5+(r-abs(d))/w,0.,1.)*min(1.,2.*r/w);
    }
    void main(){
      vec3 p=pos+cameraPosition;
      vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
      vec3 c=tint,sheen=vec3(0.);
      float glow=0.;
      vec2 fw=max(fwidth(road.xy),vec2(.001));
      float rise=max(fwidth(pos.y),.001);
      float f=fw.x*9.;
      float noise=texture2D(earth,p.xz*.074).g;
      if(road.z>.5){
        if(road.z<2.5&&craterSample(p.xz).y>.16)discard;
        // The final approach counts down to the ferry or two-lane road.
        // Bring the outer lane into the inner one before the road narrows.
        float a=abs(road.x)*9.,s=road.y;
        float exitLane=road.z>1.5&&road.z<2.5?1.-smoothstep(0.,130.,s):0.;
        float coast=road.z<2.15?exitLane:0.;
        // The city avenues have a third lane on each side. Continue
        // their paint across the fourth arm of the junction, merging
        // the outer turn lane as the boulevard narrows into a highway.
        float city=road.z<1.5?1.-smoothstep(40.,116.,s):0.;
        float white=8.4+exitLane*.19-coast*1.435+.15*city;
        float dash=band(mod(s,12.)-6.,2.,fw.y);
        float track=abs(mod(a*9./8.4,4.5)-2.25);
        float rubber=band(track-.87,.36,f);
        float close=1.-smoothstep(.16,1.4,max(f,fw.y));
        float grit=texture2D(earth,p.xz*.018).r;
        float wet=surfaceFilm(p);
        c*=.70+.50*noise+.17*grit-.14*rubber;
        float divide=band(a,.47*(1.-exitLane)*(1.-city),f);
        c=mix(c,vec3(.060,.065,.072)*(.70+.34*noise+.27*grit-.14*rubber),city);
        c=mix(c,vec3(.25,.225,.193),divide);
        c=mix(c,vec3(.179,.162,.139),coast*smoothstep(7.52,7.63,a));
        float paint=(road.z<1.5?smoothstep(23.,23.6,s):1.)*(1.-.38*close*smoothstep(.61,.91,noise));
        float split=mix(4.33,2.85,city);
        float marking=band(a-white,.14-.074*city,f)+band(a-mix(split,white,exitLane),.105-.037*city,f)*dash*(1.-exitLane);
        if(city>0.){
          float pixel=max(f,fw.y);
          float crossing=band(s-20.05,1.4,fw.y)*band(mod(a*1.333333,1.2)-.6,.3,f*1.333333);
          float stopBar=road.x<-.014?band(s-22.65,.23,fw.y):0.;
          float ink=max(crossing,stopBar);
          if(road.x<0.&&abs(s-33.)<3.5&&pixel<1.4)ink=max(ink,laneArrow(-road.x*12.,s-33.,3.8,3.,7.,pixel));
          c=mix(c,vec3(.66,.65,.59),ink*step(a,8.56)*(.63+.32*noise));
          marking+=band(a-mix(8.4,5.7,city),.068,f)*dash*smoothstep(.08,.24,city);
          paint*=1.-.22*city;
        }
        c=mix(c,vec3(.71,.69,.61),min(1.,marking)*paint);
        float median=mix(.65,.128,city);
        float yellow=band(a-median*(1.-exitLane),.095+.024*exitLane-.039*city,f);
        c=mix(c,vec3(.86,.51,.08),yellow*paint);
        if(close>0.){
          float rumble=band(a-white+.27,.11,f)*band(mod(s,.48)-.24,.085,fw.y);
          float stud=band(a-median,.089,f)*band(mod(s,9.)-4.5,.14,fw.y);
          float seam=band(a-split,.037,f)*(1.-dash);
          c*=1.-close*(.45*rumble+.29*seam);
          c+=vec3(.75,.59,.25)*stud*close*paint*(1.-exitLane);
        }
        if(wet>.002){
          float pool=wet*smoothstep(.39,.84,.42*noise+.58*grit+.14*rubber);
          c*=1.-.24*wet-.13*pool;
          if(fidelityTier>1.5){
            vec3 eye=-normalize(pos),ray=reflect(-eye,n);
            float rim=pow(1.-clamp(dot(eye,n),0.,1.),4.);
            sheen=roadSky(ray)*smoothstep(.0,.15,ray.y)*(.024+.27*rim)*(.22*wet+.78*pool);
            sheen+=sunlight*.16*pool*pow(max(0.,dot(ray,sun)),53.);
          }
        }
        float marker=mod(s+sign(road.x)*18.,72.)-36.;
        glow=night*band(a-white-.4,.25,f)*band(marker,.78,fw.y);
      }else if(road.z< -6.5){
        // Formwork seams and paired tie holes on the tower legs and piers.
        float lift=abs(mod(p.y,3.)-1.5);
        float tie=band(abs(road.x)-.31,.018,fw.x)*band(lift-.98,.058,rise);
        float salt=1.-smoothstep(1.45,3.8,p.y+.52*noise);
        float corner=band(abs(road.x)-.475,.019,fw.x);
        c*=.87+.23*noise-.33*band(lift,.037,rise)-.47*tie-.4*salt+.21*corner;
      }else if(road.z< -5.5){
        // Two interlocking finger plates with a row of recessed fixings.
        float tooth=band(mod(road.x,.22)-.11,.055,fw.x);
        float joint=band(road.y+.17*(tooth-.5),.035,fw.y);
        float bolt=band(abs(road.y)-.174,.027,fw.y)*band(mod(road.x,.44)-.22,.034,fw.x);
        c*=.89+.19*noise-.76*joint-.57*bolt;
      }else if(road.z< -4.5){
        // Concrete shoulders use the same longitudinal stations as the deck.
        float joint=band(mod(road.y+3.,6.)-3.,.031,fw.y);
        float grate=band(mod(road.y,24.)-18.,.47,fw.y)*band(road.x-.54,.20,fw.x);
        float slot=band(mod(road.y,.14)-.07,.038,fw.y);
        c*=max(.08,.78+.42*noise-.25*joint-.31*band(road.x+.91,.08,fw.x)-grate*(.24+.54*slot));
        if(road.y<36.){
          float landing=band(road.y-20.05,1.4,fw.y)*band(road.x+.8,.15,fw.x);
          c=mix(c,vec3(.52,.28,.055),landing);
        }
        c*=1.-.25*urbanDamp;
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
      gl_FragColor=vec4(atmosphere(lit+sheen+vec3(1.,.59,.21)*glow,p),1.);
      #include <colorspace_fragment>
    }`
});

const at=(p,x,h=0)=>[p.x-p.dz*x,p.deck+h,p.z+p.dx*x];
const cement=0x9b9a92,steel=0x404e58,silver=0xc6c7c0;
function cable(layer,a,b){
  const [x,y,z]=a,[u,v,w]=b;
  const l=hypot(x-u,z-w),len=hypot(l,y-v),dx=(x-u)/l,dz=(z-w)/l;
  // Two perpendicular ribbons retain the stay's diameter even on steep
  // runs. The anchorage sleeve and hazard collar fall with the same stay.
  for(const [i,j,k] of [[-dz,0,dx],[dx*(v-y)/len,l/len,dz*(v-y)/len]]){
    const point=(d,r)=>[u+(x-u)*d/len+i*r,v+(y-v)*d/len+j*r,w+(z-w)*d/len+k*r];
    const strip=(s,t,r,h,c)=>layer.face(c,[point(s,-r),point(s,r),point(t,h),point(t,-h)]);
    strip(0,2.65,.36,.29,steel);
    strip(2.65,3.05,.29,.16,0xd7993a);
    strip(3.05,len,.16,.16,silver);
  }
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
    const pole=(y,h,w,c)=>layer.solid(P,0,y,x,w,h,3.6,c,-7);
    pole(-5,H-1,5.6,color);
    pole(H-6,6.3,5.96,silver);
    pole(H+.3,1.25,2.1,0xff5533);
    layer.solid(P,0,H+1.55,x,1.1,.75,1.1,0xff4827,-1,0xff4827,0,-1);
    for(const y of [22,H-13,H-6])layer.solid(P,0,y,x,6.24,1,4.18,steel);
    (owner.crown??=[]).push({x:p.x-p.dz*x,z:p.z+p.dx*x,w:2.8,d:1.8,
      dx:p.dx,dz:p.dz,bottom:p.deck-5,eaves:p.deck+H+2.3,rise:0});
    for(const dir of [-1,1]){
      let k=index;
      for(let j=1;j<=10;j++){
        // Leave one full station between the opposing centre sockets.
        while(k>start&&k<end&&abs(line[k].s-p.s)<16.6*j)k+=dir;
        const h=28+(H-34)*j/10;
        layer.solid(P,dir*2.85,h-.46,x,.66,.92,.9,steel);
        stays.push({owner,k,side,head:P(dir*3.16,h,x)});
      }
    }
  }
  layer.solid(P,0,23,0,4.6,4,22.2,color);
  layer.solid(P,0,H-12,0,4.6,4,22.2,color);
  for(const y of [23,H-12]){
    layer.face(color,[P(-2.3,y,-9.3),P(2.3,y,-9.3),P(2.3,y,9.3),P(-2.3,y,9.3)]);
    layer.solid(P,0,y+4,0,5.4,.34,22.2,silver);
    // Closed haunches transfer the crossbeam load to the two uprights.
    for(const sign of [-1,1]){
      const brace=u=>[P(u,y,sign*5.9),P(u,y,sign*9.3),P(u,y-3.4,sign*9.3)];
      const a=brace(-2.1),b=brace(2.1);
      layer.face(color,a);layer.face(color,b);
      layer.face(steel,[a[0],b[0],b[2],a[2]]);
      owner.crown.push({x:p.x-p.dz*sign*8.45,z:p.z+p.dx*sign*8.45,w:2.1,d:.85,
        dx:p.dx,dz:p.dz,bottom:p.deck+y-1.7,eaves:p.deck+y,rise:0});
    }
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
    // Recess each bulkhead inside its own bay. The two end plates never
    // compete for the same plane, including during a replay restore.
    for(const p of [a,b]){
      const inset=p===a?.03:-.03;
      const end={...p,x:p.x+p.dx*inset,z:p.z+p.dz*inset};
      const plate=layer.cursor;
      layer.face(0x283137,[at(end,-11.2),at(end,11.2),at(end,10.8,-3.3),at(end,-10.8,-3.3)]);
      layer.markRoad(plate,false);
      for(const sign of [-1,1]){
        layer.face(cement,[at(end,sign*10.6),at(end,sign*11.2),at(end,sign*11.2,.96),at(end,sign*10.6,.96)]);
      }
    }
    const joint=(u,v)=>[a.x+a.dx*u-a.dz*v,a.deck+.031+section.grade*u,a.z+a.dz*u+a.dx*v];
    const seam=layer.cursor;
    layer.face(0x868985,[joint(.01,-10.6),joint(.01,10.6),joint(.47,10.6),joint(.47,-10.6)],-6,21.2,-.23,.23);
    layer.markRoad(seam,false);
    for(let k=i;k<j;k++){
      const p=line[k],q=line[k+1];
      p.span=section;
      surface(layer,p,q,3);
      layer.face(steel,[at(p,-10.8,-3.3),at(p,10.8,-3.3),at(q,10.8,-3.3),at(q,-10.8,-3.3)],-4,21.6,p.s,q.s);
      for(const side of [-1,1]){
        const stripe=(x,u,y,v,c,type=0)=>layer.face(c,[at(p,side*x,y),at(p,side*u,v),at(q,side*u,v),at(q,side*x,y)],type,abs(y-v),p.s,q.s);
        layer.face(cement,[at(p,side*9),at(p,side*11.2),at(q,side*11.2),at(q,side*9)],-5,2.2,p.s,q.s);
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
      // Building boxes have no floors. Close the exposed bottoms of the
      // hammerhead and corbels for a low pass between the piles.
      const cap=(y,v,w,height,d)=>{
        layer.solid(P,0,y,v,w,height,d,cement,-7);
        layer.face(0x686a68,[P(-w/2,y,v-d/2),P(w/2,y,v-d/2),P(w/2,y,v+d/2),P(-w/2,y,v+d/2)]);
      };
      cap(h-2.3,0,4.6,1.8,19.7);
      section.pier=a;
      for(const side of [-1,1]){
        const r=tower?6:2.6,v=side*6.4;
        layer.solid(P,0,h-.5,v,3.8,.38,3.7,0x2b3135);
        layer.solid(P,0,h-.12,v,4.2,.23,4.12,silver);
        cap(h-3.3,v,r+.74,1,r+.7);
        layer.solid(P,0,-4,v,r,h+.7,r,cement,-7);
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
// Surface codes: 1 highway, 2 coastal merge, 2.3 ferry ramp, 3 bridge.
function surface(layer,p,q,kind,ground,length){
  const start=layer.cursor;
  const approach=kind===2||kind===2.3;
  const a=approach?length-p.s:p.s,b=approach?length-q.s:q.s;
  // Both coastal roads are split by the survey at their centre. Match
  // that crown as well as both kerbs, easing down from the elevated fill.
  if(kind===2&&length-q.s<32){
    for(const sign of [-1,1]){
      layer.face(0x484e53,[seat(p,0),seat(p,p.w*sign),seat(q,q.w*sign),seat(q,0)],
        kind,sign,a,b,sign*.5);
    }
  }else layer.face(0x484e53,[at(p,-p.w),at(p,p.w),at(q,q.w),at(q,-q.w)],kind,2,a,b);
  layer.markRoad(start,true,p.span);
  function seat(r,u){
    const v=at(r,u),t=max(0,1-(length-r.s)/32);
    v[1]+=(ground(v[0],v[2])+.15-v[1])*t;
    return v;
  }
}

// Continue the parapets onto the fill. The wing walls and back wall
// stay on land when the first or last suspended bay is knocked down.
function abutment(layer,line,index,dir,ground){
  const p=line[index];
  let base=p.deck-3.4;
  for(const u of [-11.2,-6,0,6,11.2]){
    const [x,,z]=at(p,u);
    base=min(base,ground(x,z)-1);
  }
  const face=layer.cursor;
  layer.face(0x737672,[at(p,-11.2),at(p,11.2),at(p,11.2,base-p.deck),at(p,-11.2,base-p.deck)],-7);
  layer.markRoad(face,false);
  let r=p;
  for(let i=index+dir;i>=0&&i<line.length;i+=dir){
    const q=line[i],run=abs(q.s-p.s);
    r.approach=max(0,1-abs(r.s-p.s)/26);
    q.approach=max(0,1-run/26);
    for(const side of [-1,1]){
      const rail=(t,u,top)=>at(t,side*(11.7-.5*t.approach-u),top?.96*t.approach:0);
      for(const w of [0,.6]){
        const a=rail(r,w,0),b=rail(r,w,1),c=rail(q,w,1);
        layer.face(cement,q.approach?[a,b,c,rail(q,w,0)]:[a,b,c],-3,.96,r.s,q.s);
      }
      layer.face(silver,[rail(r,0,1),rail(r,.6,1),rail(q,.6,1),rail(q,0,1)]);
    }
    if(!q.approach)break;
    r=q;
  }
}

// Each road is one indexed draw in route order. Bound consecutive groups
// of complete triangles before damage can blank their indices. A replay
// restores the original indices, and wrecks have separate geometry.
function cullRoadEnds(mesh){
  const g=mesh.geometry,indices=g.index.array,position=g.attributes.position;
  const stride=3*1024,boxes=[],point=new T.Vector3();
  for(let start=0;start<indices.length;start+=stride){
    const box=new T.Box3(),end=min(indices.length,start+stride);
    for(let i=start;i<end;i++)box.expandByPoint(point.fromBufferAttribute(position,indices[i]));
    boxes.push(box.expandByScalar(1));
  }
  const clip=new T.Matrix4(),view=new T.Frustum();
  const {start,count}=g.drawRange;
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    // The road shader reads world positions directly. Use the actual
    // camera for each pass and keep a small margin around the viewport.
    clip.makeScale(.99,.99,1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    view.setFromProjectionMatrix(clip);
    let first=0,end=boxes.length;
    while(first<end&&!view.intersectsBox(boxes[first]))first++;
    if(first===end){g.setDrawRange(0,0);return}
    while(end>first+1&&!view.intersectsBox(boxes[end-1]))end--;
    g.setDrawRange(first*stride,min(indices.length,end*stride)-first*stride);
  };
  // The shadow proxy uses the same geometry with a different camera.
  mesh.onAfterRender=()=>g.setDrawRange(start,count);
}

export function createCauseways(parent,ground,uniforms,common,batch,register,addSolids){
  const roadMat=material(uniforms,common),pieces=[];
  for(const [style,road] of routes.entries()){
    const {line,bridges}=road,length=line.at(-1).s,port=style===1;
    const layer=batch(),spans=batch();
    for(const p of line){
      const exit=min(1,max(0,(p.s-18)/132)),entry=port?1:min(1,(length-p.s)/125);
      p.w=9+3*(1-exit)-3*(1-entry);
      // The ferry terminal has 24 mm of asphalt over the concrete ramp.
      p.deck=p.y+(port&&p.s===length?.224:.2);
      delete p.span;
    }
    for(const [a,b] of bridges){
      bridge(spans,road,a,b,register,style);
      abutment(spans,line,a,-1,ground);abutment(spans,line,b,1,ground);
    }
    for(let i=0;i<line.length-1;i++){
      let p=line[i];const q=line[i+1];
      if(q.s<=18||p.span)continue;
      if(p.s<18)p={...p,s:18,x:line[0].x+p.dx*18,z:line[0].z+p.dz*18,deck:line[0].y+.18};
      surface(layer,p,q,length-q.s<135?(port?2.3:2):1,ground,length);
      for(const sign of [-1,1]){
        if(p.turnoffs?.has(sign))continue;
        function verge(r){
          const city=max(0,1-(r.s-18)/38),end=max(0,1-(length-r.s)/32);
          const wall=r.approach||0;
          const w=r.w+2.7+city*2.8+end*(port?.3:.93)-wall*.5;
          const lip=r.s===18?-.04:port&&r.s===length?-.024:0;
          const edge=at(r,sign*r.w,lip),kerb=at(r,sign*w,lip);
          const toe=at(r,sign*(w+3.6*(1-max(city,end,wall))));
          if(end&&!port)for(const v of [edge,kerb])v[1]+=(ground(v[0],v[2])+.15-v[1])*end;
          toe[1]=ground(toe[0],toe[2])-.18;
          return [edge,kerb,toe];
        }
        const [a,b,c]=verge(p),[d,e,f]=verge(q);
        if(p.s===18)layer.face(cement,[at(p,sign*p.w),a,d]);
        if(port&&q.s===length)layer.face(cement,[at(q,sign*q.w),d,a]);
        layer.face(0x797b77,[a,b,e,d],-5,2.2,p.s,q.s);
        layer.face(p.approach||q.approach?0x85847b:0x695f4a,[b,c,f,e]);
      }
    }
    for(const b of [layer,spans]){
      const g=b.geometry();if(!g)continue;
      if(b===spans)addSolids(g);
      const mesh=new T.Mesh(g,roadMat);
      cullRoadEnds(mesh);
      mesh.name=road.name+(b===spans?' · viaducts':' · highway');
      mesh.matrixAutoUpdate=false;
      parent.add(mesh);pieces.push(mesh);
    }
  }
  return camera=>{
    for(const mesh of pieces)mesh.visible=mesh.geometry.boundingBox.distanceToPoint(camera.position)<25000;
  };
}
