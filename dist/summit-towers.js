// Summit's roof ridges follow the long side of each block. Work in that
// frame for both the facade mesh and the projectile collision volumes.
export function summitTower(layer,b,city,design){
  const {x,z,bottom,eaves,glassId}=b;
  const h=eaves-bottom,spire=h>400;
  const w=Math.max(b.w,b.d),d=Math.min(b.w,b.d);
  const dx=Number(b.w>=b.d),dz=1-dx;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const variant=Math.abs((x-city.x)/60+2*(z-city.z)/60)%3;
  const stone=0xe0ded2,slate=0x324458,steel=0x93a5b0,cedar=0xb57443;
  const glass=[0x46677c,0x87969b,0x4c8290,0x355473][design];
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
    for(const t of [-1,1]){
      box(s*(w-.85),0,t*(d-.85),2.5,h,2.5,design===0?steel:stone);
      if(design===1||design===2){
        box(s*w*.57,0,t*d,design===1?2.7:1.5,h,1.5,design===1?cedar:stone);
        box(s*w,0,t*d*.48,1.45,h,1.8,design===1?cedar:steel);
      }
    }
    if(design===3)box(s*w,0,0,1.5,h,4.8,stone);
  }
  const bays=Math.max(1,Math.round((h-7)/[50,34,62,71][design]));
  const step=(h-7)/bays;
  for(let i=0;i<bays;i++){
    const y=6.6+i*step;
    if(i){
      box(0,y-1.9,0,2*w+1,2,2*d+1,slate,-1);
      box(0,y+.1,0,2*w+1.8,.78,2*d+1.8,design===1?cedar:stone);
    }
    if(design===0||spire){
      // Flat steel ribbons laid over the glass in alternating chevrons.
      for(const side of [-1,1])for(const sign of [-1,1]){
        const v=side*(d+.28),end=sign*(w-1.6);
        const a=i%2?0:end,c=i%2?end:0;
        const r=sign*(spire?1.12:.76);
        layer.face(spire?stone:steel,[P(a-r,y,v),P(a+r,y,v),
          P(c+r,y+step,v),P(c-r,y+step,v)]);
      }
    }
  }

  // A triangular prism has the same pitched profile as a house in the
  // damage model. Clad the ends in timber and cap the standing seams.
  function ridge(u,y,v,a,r,halfDepth,color){
    cap(u,y,v,2*a,0,2*halfDepth,r);
    for(const s of [-1,1]){
      const e=v+s*halfDepth,end=u+s*a;
      layer.face(color,[P(u-a,y,e),P(u+a,y,e),P(u+a,y+r,v),P(u-a,y+r,v)],-2);
      layer.face(cedar,[P(end,y,v-halfDepth),P(end,y,v+halfDepth),P(end,y+r,v)],-2);
      // Zinc verge flashing folds over the timber at both rake edges.
      const gable=(t,f)=>P(end+s*.055,y+r*f,v+t*halfDepth);
      for(const t of [-1,1]){
        layer.face(stone,[gable(t,0),gable(.91*t,0),gable(0,.91),gable(0,1)]);
      }
      layer.face(0x263642,[gable(-.35,.25),gable(.35,.25),gable(.15,.62),gable(-.15,.62)],-1);
      // Snow retention rails run parallel to the eaves on inclined roofs.
      if(!spire){
        const rail=(i,f,lift)=>P(u+i*a*.91,y+r*f+lift,v+s*halfDepth*(1-f));
        layer.face(steel,[rail(-1,.17,0),rail(1,.17,0),rail(1,.17,.45),rail(-1,.17,.45)]);
        layer.face(stone,[rail(-1,.17,.45),rail(1,.17,.45),rail(1,.19,.45),rail(-1,.19,.45)]);
      }
    }
    box(u,y+r-.32,v,2*a+.16,.6,.69,stone);
  }
  // Continuous observation windows behind the fascia, with corner posts
  // and three structural divisions across the long span.
  function gallery(u,y,width,height,depth){
    box(u,y,0,width,height,depth,slate,-2);
    for(const s of [-1,1]){
      const band=(i,f)=>P(u+width*i,y+height*f,s*(depth*.5+.06));
      for(let i=0;i<4;i++){
        const a=i*.23-.45;
        layer.face(0x779aab,[band(a,.2),band(a+.21,.2),band(a+.21,.85),band(a,.85)]);
      }
      const end=(i,f)=>P(u+s*(width*.5+.06),y+height*f,depth*i);
      layer.face(0x577c91,[end(-.45,.2),end(.45,.2),end(.45,.85),end(-.45,.85)]);
    }
  }
  if(spire){
    // Two observation galleries beneath a steep, narrow metal lantern.
    for(let i=0;i<2;i++){
      const a=1.55-.55*i,c=1.6-.42*i;
      gallery(0,h+9*i,w*a,8,d*c);
      box(0,h+9*i+8,0,w*a+1.7,1,d*c+1.7,stone,0,steel);
    }
    ridge(0,h+18,0,5,34,d*.53,steel);
    box(0,h+52,0,1.5,10,1.5,steel);
    box(0,h+62,0,.71,9,.71,slate);
    box(0,h+71,0,1.25,1.6,1.25,0xff5531,-3);
  }else if(design===0){
    box(0,h,0,w*1.72,5,d*1.34,steel,-1,slate);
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
      ridge(0,h+4,v,a,(n-i)*5+4,d*.83/n,i%2?steel:slate);
    }
  }else{
    for(let i=0;i<3;i++){
      const u=(variant-1)*i*w*.17,a=w*(1.68-.42*i),c=d*(1.55-.31*i);
      gallery(u,h+6*i,a,5.2,c);
      box(u,h+6*i+5.2,0,a+1,.8,c+1,stone,0,steel);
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
    }
    // Exhaust stacks opposite the intakes. Each plinth, shaft, louvred
    // outlet and rain hood participates in the parent strike volume.
    box(u,h,-v,3.4,.55,2.7,slate);
    box(u,h+.55,-v,2.4,3.1,1.9,steel,-2);
    box(u,h+3.65,-v,2.1,1.2,1.7,0x263642,-1);
    box(u,h+4.85,-v,2.8,.24,2.2,stone,0,steel);
  }
}
