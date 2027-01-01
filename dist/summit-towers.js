// Summit's roof ridges follow the long side of each block. Work in that
// frame for both the facade mesh and the projectile collision volumes.
export function summitTower(layer,b,city,design,trim=layer){
  const {x,z,bottom,eaves,glassId}=b;
  const h=eaves-bottom,spire=h>400;
  const w=Math.max(b.w,b.d),d=Math.min(b.w,b.d);
  const dx=Number(b.w>=b.d),dz=1-dx;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const variant=Math.abs((x-city.x)/60+2*(z-city.z)/60)%3;
  const stone=0xe0ded2,slate=0x324458,steel=0x93a5b0,cedar=0xb57443;
  const glass=[0x46677c,0x87969b,0x4c8290,0x355473][design];
  const ink=0x213441,alloy=[0xc6cfce,0xc99660,0xafc1c5,0xe0bb81][design];
  // The near batch only needs the exposed folds of a sill, jamb or rail.
  // Use the same coordinates on vertical walls and inclined roof lights.
  function panel(point,color,left,right,low,high,out,surface=0,lip=out){
    trim.face(color,[point(left,low,out),point(right,low,out),
      point(right,high,lip),point(left,high,lip)],surface);
  }
  const wall=(s,broad)=>(i,y,out)=>broad?P(i,y,s*(d+out)):P(s*(w+out),y,i);
  // The six-point ice crystal in Summit's plazas, cast in two finishes
  // over a hexagonal enamel plaque. Use metres on every elevation.
  function crystal(face,level,radius,out){
    const point=(i,size,lift)=>{
      const angle=i*Math.PI/3;
      return face(radius*size*Math.sin(angle),level+radius*size*Math.cos(angle),out+lift);
    };
    for(const [size,lift,color] of [[1,0,alloy],[.92,.04,0x1c4358]]){
      const edge=i=>point(i,size,lift);
      for(const i of [0,3])trim.face(color,[edge(i),edge(i+1),edge(i+2),edge(i+3)]);
    }
    const centre=face(0,level,out+.11);
    for(let i=0;i<6;i++){
      const tip=point(i,.84,.08);
      trim.face(0xfff2d9,[centre,point(i-.5,.31,.08),tip]);
      trim.face(0x79bfd7,[centre,tip,point(i+.5,.31,.08)]);
    }
  }
  const crown=b.crown=[];
  function cap(u,y,v,width,height,depth,rise=0){
    const [cx,base,cz]=P(u,y,v);
    crown.push({x:cx,z:cz,dx,dz,w:width/2,d:depth/2,bottom:base,eaves:base+height,rise});
  }
  function box(u,y,v,width,height,depth,color,wall=0,roof=color){
    layer.solid(P,u,y,v,width,height,depth,color,wall,roof);
    if(y>=h)cap(u,y,v,width,height,depth);
  }
  box(0,-.2,0,2*w,h+.2,2*d,glass,4*glassId+design+1,0x515d65);
  box(0,0,0,2*w+1.6,1.1,2*d+1.6,steel);
  box(0,5.8,0,2*w+1.8,.8,2*d+1.8,cedar,0,slate);
  box(0,h-1.4,0,2*w+1,1.4,2*d+1,stone,0,0x515d65);

  // Paired timber mullions, masonry piers and steel trusses distinguish
  // residential, commercial and station blocks on the approach.
  for(const s of [-1,1]){
    // Door pairs, glazed sidelights and a fanlight beneath the cedar beam.
    // The threshold sits just outside the existing projecting plinth.
    const front=wall(s,true),pairs=h>185?2:1,opening=(pairs+2)*1.3;
    panel(front,ink,-opening,opening,.06,5.8,.84);
    panel(front,alloy,-opening,opening,3,3.2,.91);
    panel(front,slate,-opening,opening,5.46,5.8,.9);
    for(let j=0;j<=pairs+1;j++){
      const mid=(j-(pairs+1)*.5)*2.6;
      panel(front,0x7094a3,mid-1.16,mid+1.16,3.3,5.34,.88,-4);
      if(j===0||j===pairs+1){
        panel(front,glass,mid-1.16,mid+1.16,.32,2.9,.88,-4);
        continue;
      }
      for(const t of [-1,1]){
        const leaf=mid+t*.65;
        panel(front,steel,leaf-.6,leaf+.6,.1,2.93,.88);
        panel(front,0x325266,leaf-.5,leaf+.5,.35,2.82,.92,-4);
        panel(front,alloy,mid+t*.16-.05,mid+t*.16+.05,1,1.82,.99);
      }
    }
    for(const t of [-1,1]){
      const edge=t*opening;
      panel(front,stone,edge-t*.1,edge+t*.35,0,5.8,.95);
      trim.face(steel,[front(edge+t*.35,1.1,.95),front(edge+t*.35,5.8,.95),
        front(edge+t*.35,5.8,0),front(edge+t*.35,1.1,0)]);
      box(s*(w-.85),0,t*(d-.85),2.5,h,2.5,design===0?steel:stone);
      if(design===1||design===2){
        box(s*w*.57,0,t*d,design===1?2.7:1.5,h,1.5,design===1?cedar:stone);
        box(s*w,0,t*d*.48,1.45,h,1.8,design===1?cedar:steel);
        // A continuous shadow joint splits the wide laminated posts.
        for(const broad of [true,false]){
          const post=wall(s,broad),axis=t*(broad?w*.57:d*.48);
          panel(post,design===1?0x693c2c:slate,axis-.21,axis+.21,6.6,h,.8);
          panel(post,alloy,axis+.14,axis+.23,6.6,h,.84);
        }
      }
    }
    if(design===3){
      box(s*w,0,0,1.5,h,4.8,stone);
      panel(wall(s,false),slate,-1.26,1.26,6.6,h,.79);
      panel(wall(s,false),alloy,-.18,.18,6.6,h,.84);
      if(!spire)crystal(wall(s,false),h-6,2.3,.88);
    }
  }
  const bays=Math.max(1,Math.round((h-7)/[50,34,62,71][design]));
  const step=(h-7)/bays;
  for(let i=0;i<bays;i++){
    const y=6.6+i*step;
    if(i){
      box(0,y-1.9,0,2*w+1,2,2*d+1,slate,-1);
      box(0,y+.1,0,2*w+1.8,.78,2*d+1.8,design===1?cedar:stone);
      // Fold the belt back under the overhang. Narrow dividers break
      // the ventilation grille into removable sections at each bay.
      for(const side of [-1,1])for(const broad of [true,false]){
        const face=wall(side,broad),span=broad?w:d,n=Math.round(span/5);
        const overhang=span+(broad?.9:.5);
        panel(face,ink,-overhang,overhang,y+.1,y+.1,.5,0,.9);
        panel(face,alloy,-span-.9,span+.9,y+.18,y+.32,.94);
        for(let j=1;j<n;j++){
          const mid=span*(2*j/n-1);
          if(!broad&&design===3&&Math.abs(mid)<2.5)continue;
          if(design===1||design===2){
            const post=span*(broad?.57:.48);
            const radius=broad?(design===1?1.35:.75):.9;
            if(Math.abs(Math.abs(mid)-post)<radius+.26)continue;
          }
          panel(face,steel,mid-.26,mid+.26,y-1.9,y+.1,.66);
        }
      }
    }
    // Keep the braced elevations clear. The other sides have folded
    // sunshades aligned to the 3.8 m storeys between service floors.
    // Chalet wings shade their outer bays, stations the central hall.
    for(const broad of [true,false]){
      if(broad&&(design===0||spire))continue;
      const span=broad?w:d,post=span*(broad?.57:.48);
      const pitch=[5,3,4,5][design],start=Math.ceil((y+2)/3.8);
      const first=start+(variant+Number(broad))%pitch;
      for(let floor=first;floor*3.8<y+step-2.2;floor+=pitch){
        // Deep timber window boxes mark the first shaded level of each
        // chalet wing. Their ends tuck into the paired cedar posts.
        const level=floor*3.8,reach=design===1?.71:.68;
        const planter=design===1&&floor===first,lip=level+(planter?.72:0);
        for(const s of [-1,1]){
          const face=wall(s,broad);
          const blade=(left,right,leftPost,rightPost)=>{
            panel(face,planter?0x466044:steel,left,right,lip+.12,lip,0,0,reach);
            panel(face,design===1?cedar:alloy,left,right,level-.24,lip,reach,planter?-2:0);
            panel(face,ink,left,right,level-.24,level-.46,reach,0,0);
            if(planter){
              // Repeat the pale lozenge inlaid in Summit's chalet rails.
              const mid=(left+right)*.5,point=(u,y)=>face(mid+u,level+y,reach+.04);
              trim.face(0xefd7a7,[point(-1,.24),point(0,.59),point(1,.24),point(0,-.11)]);
            }
            // End caps stop at the outer face of each adjoining post.
            for(const [end,postDepth] of [[left,leftPost],[right,rightPost]]){
              if(postDepth>=reach)continue;
              const f=1-postDepth/reach;
              trim.face(slate,[face(end,lip+.12*f,postDepth),face(end,lip,reach),
                face(end,level-.24,reach),face(end,level-.24-.22*f,postDepth)]);
            }
          };
          if(design===1||design===3&&!broad){
            const inner=design===3?2.4:post+(broad?1.35:.9);
            const jamb=design===3||broad?.75:.725;
            blade(-span+2.1,-inner,.4,jamb);
            blade(inner,span-2.1,jamb,.4);
          }else{
            const width=design===2?post-(broad?.75:.9):span*(.56+variant*.08);
            const jamb=design===2?(broad?.75:.725):0;
            blade(-width,width,jamb,jamb);
          }
        }
      }
    }
    if(design===0||spire){
      // Flat steel ribbons laid over the glass in alternating chevrons.
      for(const side of [-1,1])for(const sign of [-1,1]){
        const v=side*(d+.28),end=sign*(w-1.6);
        const a=i%2?0:end,c=i%2?end:0;
        const r=sign*(spire?1.12:.76);
        layer.face(spire?stone:steel,[P(a-r,y,v),P(a+r,y,v),
          P(c+r,y+step,v),P(c-r,y+step,v)]);
        // Recessed web and a folded flange. Keep the ends clear of the
        // service belt and terminate both diagonals in a common gusset.
        const web=(f,t,out)=>P(a+(c-a)*f+r*t,y+step*f,side*(d+out));
        const start=i%2?.055:.02,finish=i%2?.96:.945;
        trim.face(slate,[web(start,-.54,.33),web(start,.54,.33),
          web(finish,.54,.33),web(finish,-.54,.33)]);
        trim.face(alloy,[web(start,.54,.33),web(start,1,.28),
          web(finish,1,.28),web(finish,.54,.33)]);
        if(sign>0){
          const joint=i%2?start:finish,tip=i%2?0:1;
          const plate=(t,f)=>P(t*(a+(c-a)*f+r),y+step*f,side*(d+.36));
          trim.face(steel,[plate(-1,joint),plate(1,joint),plate(1,tip),plate(-1,tip)]);
        }
      }
    }
  }

  // A triangular prism has the same pitched profile as a house in the
  // damage model. Clad the ends in timber and cap the standing seams.
  function ridge(u,y,v,a,r,halfDepth,color,crest=false){
    cap(u,y,v,2*a,0,2*halfDepth,r);
    for(const s of [-1,1]){
      const e=v+s*halfDepth,end=u+s*a;
      layer.face(color,[P(u-a,y,e),P(u+a,y,e),P(u+a,y+r,v),P(u-a,y+r,v)],design===1?-9:-7);
      layer.face(cedar,[P(end,y,v-halfDepth),P(end,y,v+halfDepth),P(end,y+r,v)],-2);
      // Zinc verge flashing folds over the timber at both rake edges.
      const gable=(t,f,out=.055)=>P(end+s*out,y+r*f,v+t*halfDepth);
      for(const t of [-1,1]){
        layer.face(stone,[gable(t,0),gable(.91*t,0),gable(0,.91),gable(0,1)]);
        // Knee braces frame the louvred gable vent. A folded verge closes
        // the small gap between the flashing and the slope.
        trim.face(steel,[gable(t,0),gable(0,1),gable(0,1,0),gable(t,0,0)]);
        trim.face(ink,[gable(t*.78,.09,.09),gable(t*.69,.09,.09),
          gable(t*.11,.71,.09),gable(t*.14,.77,.09)]);
        trim.face(alloy,[gable(t*.39,.23,.13),gable(t*.35,.25,.13),
          gable(t*.15,.62,.13),gable(t*.17,.65,.13)]);
      }
      layer.face(0x263642,[gable(-.35,.25),gable(.35,.25),gable(.15,.62),gable(-.15,.62)],-1);
      panel(gable,ink,-.81,.81,.04,.1,.12);
      if(crest){
        const face=(i,level,out)=>P(end+s*out,y+level,v+i);
        crystal(face,.42*r,Math.min(.27*r,.36*halfDepth),.18);
      }else{
        panel(gable,alloy,-.4,.4,.21,.25,.19,0,.06);
        panel(gable,alloy,-.17,.17,.62,.66,.06,0,.29);
        panel(gable,stone,-.02,.02,.25,.62,.11);
      }
      // Raised glazing follows the actual roof normal, including the
      // steep sides of the observation lantern. Station roofs alternate
      // daylight glazing and dark photovoltaic strips across the valleys.
      const run=Math.hypot(r,halfDepth);
      const slope=(i,f,lift)=>P(u+i,y+r*f+lift*halfDepth/run,
        v+s*(halfDepth*(1-f)+lift*r/run));
      const pv=!spire&&s>0&&(design===2||variant===2);
      const lo=spire?.16:.3+.05*variant,hi=spire?.84:design===1?.62:.75;
      const span=a*(spire?.74:design===1?.56:.83),count=Math.max(3,Math.round(span*.57));
      panel(slope,ink,-span,span,lo,hi,.15);
      panel(slope,steel,-span,span,lo-.025,lo,0,0,.15);
      panel(slope,steel,-span,span,hi,hi+.025,.15,0,0);
      for(const t of [-1,1]){
        const edge=t*span;
        trim.face(alloy,[slope(edge,lo-.025,0),slope(edge,lo,.15),
          slope(edge,hi,.15),slope(edge,hi+.025,0)]);
      }
      for(let j=0;j<count;j++){
        const left=span*(2*j/count-1),right=left+2*span/count;
        panel(slope,pv?0x35516d:glass,left+.09,right-.09,lo+.014,hi-.014,.2,pv?-5:-4);
        if(spire||design===1)panel(slope,alloy,left-.055,left+.055,lo,hi,.23);
      }
      if(spire)for(let j=1;j<5;j++){
        const f=lo+(hi-lo)*j/5;
        panel(slope,stone,-span,span,f-.006,f+.006,.26);
      }
      // Snow retention rails run parallel to the eaves on inclined roofs.
      if(!spire){
        const rail=(i,f,lift)=>P(u+i*a*.91,y+r*f+lift,v+s*halfDepth*(1-f));
        layer.face(steel,[rail(-1,.17,0),rail(1,.17,0),rail(1,.17,.45),rail(-1,.17,.45)]);
        layer.face(stone,[rail(-1,.17,.45),rail(1,.17,.45),rail(1,.19,.45),rail(-1,.19,.45)]);
        for(let j=-2;j<=2;j++){
          const i=j*.45;
          trim.face(ink,[rail(i,.17,.45),rail(i,.17,0),rail(i,.22,0)]);
        }
      }
    }
    box(u,y+r-.32,v,2*a+.16,.6,.69,stone);
  }
  // Continuous observation windows behind the fascia, with corner posts
  // and three structural divisions across the long span.
  function gallery(u,y,width,height,depth){
    box(u,y,0,width,height,depth,slate,-2);
    for(const s of [-1,1])for(const broad of [true,false]){
      const span=broad?width:depth;
      const band=(i,f,out)=>broad?P(u+i,y+height*f,s*(depth*.5+out))
        :P(u+s*(width*.5+out),y+height*f,i);
      const n=broad?4:1,divisions=broad?3:Math.max(3,Math.round(depth/3));
      for(let i=0;i<n;i++){
        const left=span*(.92*i/n-.45),right=left+span*(.92/n-.02);
        layer.face(broad?0x779aab:0x577c91,[band(left,.2,.06),band(right,.2,.06),
          band(right,.85,.06),band(left,.85,.06)],-4);
        for(let j=1;j<divisions;j++){
          const mid=left+(right-left)*j/divisions;
          panel(band,steel,mid-.09,mid+.09,.2,.85,.14);
        }
        if(i)panel(band,alloy,left-.017*span,left-.003*span,.2,.85,.24);
      }
      // The sill projects over a dark drip edge. A clerestory is set
      // between the upper glazing bar and the underside of the fascia.
      const edge=.47*span;
      panel(band,ink,-edge,edge,.12,.18,0,0,.35);
      panel(band,stone,-edge,edge,.18,.22,.35,0,.06);
      panel(band,alloy,-edge,edge,.67,.71,.18);
      panel(band,steel,-edge,edge,.85,.88,.06,0,.38);
      panel(band,ink,-edge,edge,.88,1,.38,0,0);
    }
  }
  if(spire){
    // Two observation galleries beneath a steep, narrow metal lantern.
    for(let i=0;i<2;i++){
      const a=1.55-.55*i,c=1.6-.42*i;
      gallery(0,h+9*i,w*a,8,d*c);
      box(0,h+9*i+8,0,w*a+1.7,1,d*c+1.7,stone,0,steel);
    }
    ridge(0,h+18,0,5,34,d*.53,steel,true);
    box(0,h+52,0,1.5,10,1.5,steel);
    box(0,h+62,0,.71,9,.71,slate);
    box(0,h+71,0,1.25,1.6,1.25,0xff5531,-3);
  }else if(design===0){
    box(0,h,0,w*1.72,5,d*1.34,steel,-1,slate);
    // Glazed clerestories continue the facade's chevrons up to the eaves.
    for(const s of [-1,1]){
      const bank=(i,y,out)=>P(i,h+y,s*(d*.67+out));
      for(let i=-2;i<2;i++){
        const left=w*.4*i+.14,right=w*.4*(i+1)-.14;
        panel(bank,glass,left,right,.88,4.62,.08,-4);
        const a=i%2?4.62:.88,b=i%2?.88:4.62;
        trim.face(stone,[bank(left,a,.16),bank(left+.63,a,.16),
          bank(right,b,.16),bank(right-.63,b,.16)]);
      }
      panel(bank,slate,-.81*w,.81*w,.58,.88,.35,0,.08);
    }
    ridge(0,h+5,0,w*.86,9+variant*4,d*.67,slate);
  }else if(design===1){
    // Staggered chalet rooflines around a recessed mechanical court.
    for(const s of [-1,1]){
      const a=s===1?.57:.37,r=s===1?9+variant*2:5;
      const u=s*w*(.96-a);
      box(u,h,0,w*a*2,r,d*1.52,cedar,-2);
      ridge(u,h+r,0,w*a,s===1?d*.65:d*.43,d*.76,slate);
    }
  }else if(design===2){
    const n=variant===1?3:2;
    for(let i=0;i<n;i++){
      const v=(i-(n-1)*.5)*1.66*d/n;
      const a=w*(.85-.13*i);
      box(0,h,v,2*a,4,d*1.66/n,steel,-1);
      ridge(0,h+4,v,a,(n-i)*5+4,d*.83/n,i%2?steel:slate,i===0);
    }
  }else{
    for(let i=0;i<3;i++){
      const u=(variant-1)*i*w*.17,a=w*(1.68-.42*i),c=d*(1.55-.31*i);
      gallery(u,h+6*i,a,5.2,c);
      box(u,h+6*i+5.2,0,a+1,.8,c+1,stone,0,steel);
      if(i===2){
        // Two flush arrays with an access walk down the centre.
        const roof=(x,z,lift)=>P(u+x,h+18+lift,z);
        for(const side of [-1,1]){
          const start=side<0?-.41*c:.75,end=side<0?-.75:.41*c;
          panel(roof,ink,-.42*a,.42*a,start,end,.05);
          for(let j=-3;j<=3;j++){
            const mid=j*.118*a;
            panel(roof,0x32475e,mid-.056*a,mid+.056*a,start+.14,end-.14,.1,-5);
          }
        }
      }
    }
  }
  for(const s of [-1,1]){
    const u=s*w*.37,v=d*.91;
    box(u,h,v,5,1.8,2.5,steel,-1);
    box(u,h+1.8,v,4,.2,2,slate);
    // Twin axial fans with octagonal throats and steel guard bars.
    for(const t of [-1,1]){
      const fan=(x,z,lift=0)=>P(u+t+x,h+2.05+lift,v+z);
      const a=.34,b=.82;
      layer.face(0x182834,[fan(-a,-b),fan(a,-b),fan(a,b),fan(-a,b)]);
      for(const k of [-1,1])
        layer.face(0x182834,[fan(k*a,-b),fan(k*b,-a),fan(k*b,a),fan(k*a,b)]);
      layer.face(steel,[fan(-b,-.08,.04),fan(b,-.08,.04),fan(b,.08,.04),fan(-b,.08,.04)]);
      const blade=(angle,r)=>fan(r*Math.sin(angle),r*Math.cos(angle),.02);
      for(let i=0;i<5;i++){
        const angle=i*Math.PI*.4+t*.32;
        trim.face(0x617785,[blade(angle,.12),blade(angle+.18,.76),
          blade(angle+.86,.76),blade(angle+.58,.12)]);
      }
      trim.face(steel,[fan(-.08,-b,.04),fan(.08,-b,.04),fan(.08,b,.04),fan(-.08,b,.04)]);
      trim.face(stone,[fan(-.15,-.15,.08),fan(.15,-.15,.08),fan(.15,.15,.08),fan(-.15,.15,.08)]);
    }
    // Exhaust stacks opposite the intakes. Each plinth, shaft, louvred
    // outlet and rain hood participates in the parent strike volume.
    box(u,h,-v,3.4,.55,2.7,slate);
    box(u,h+.55,-v,2.4,3.1,1.9,steel,-2);
    box(u,h+3.65,-v,2.1,1.2,1.7,0x263642,-1);
    box(u,h+4.85,-v,2.8,.24,2.2,stone,0,steel);
  }
}
