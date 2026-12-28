// Port Alder. The positive local depth axis points towards the street.
// All faces stay in the calling lot's damage range, including the roof plant.
const siding=[0xe0c185,0x578581,0xa95843,0xe7deca,0x7596a7,0x96a289,0x486981,0xc18860];
const brick=[0x934f3a,0xa5674f,0x774637,0xb37c59,0x965342,0xbe9975];
const shingles=[0x3d4851,0x624f46,0x354142,0x666763,0x425561,0x725346];
const awnings=[0x24615c,0xaa412d,0x29485c,0xd69836,0x643342];
const cream=0xeee3ca,iron=0x32404a,stone=0xc0afa0,lead=0x818685;

export function alderFrontage(layer,b,lot,city){
  const {x,z,w,d,bottom,dx,dz,glassId}=b,{h,design}=lot;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const code=glassId*4+design+1;
  const box=(...args)=>layer.solid(P,...args);
  const face=(color,...points)=>layer.face(color,points);
  const panel=(u,y,v,width,height,color,type=0)=>{
    const a=u-width/2,c=u+width/2;
    layer.face(color,[P(a,y,v),P(c,y,v),P(c,y+height,v),P(a,y+height,v)],type);
  };
  function crown(u,y,v,width,height,depth){
    const [cx,cy,cz]=P(u,y,v);
    (b.crown??=[]).push({x:cx,z:cz,w:width/2,d:depth/2,dx,dz,bottom:cy,eaves:cy+height,rise:0});
  }
  // Mix address bits independently so adjacent streets don't repeat a pattern.
  const seed=Math.imul(glassId+31,0x9e3779b1)>>>0;
  const pick=(colors,shift)=>colors[(seed>>>shift)%colors.length];
  const west=x-city.x< -430&&Math.abs(z-city.z)<510;
  const mill=h<=15.2&&(west?design!==0:w>13&&design===2);
  const house=!mill&&h<13&&w<12;
  const paint=pick(house?siding:brick,9),roof=pick(shingles,17);
  const trim=design===2?0xcacdc9:cream;
  const sign=seed&256?1:-1;
  box(0,-.18,0,2*w,h+.18,2*d,paint,code,roof);
  box(0,-.12,0,2*w+.2,.65,2*d+.2,0x777470);

  if(house){
    const pitch=b.rise=Math.min(4.6,d*(.47+.075*design));
    const ridge=h+pitch;
    for(const s of [-1,1]){
      const a=w+.4,v=s*(d+.4),edge=h-.4*pitch/d;
      face(roof,P(-a,edge,v),P(a,edge,v),P(a,ridge,0),P(-a,ridge,0));
      layer.face(paint,[P(s*w,h,-d),P(s*w,h,d),P(s*w,ridge,0)],-1);
      panel(0,edge-.24,v,2*a,.25,trim);
      for(const end of [-a,a]){
        face(trim,P(end,edge,v),P(end,ridge,0),P(end,ridge-.2,0),P(end,edge-.2,v));
      }
      // Corner boards and a projecting porch with a solid plinth.
      panel(s*(w-.14),.53,d+.04,.28,h-.53,trim);
    }
    const porch=design===0?w*1.58:Math.min(7.5,w*.78);
    const door=design===0?0:sign*w*.37;
    box(door,.04,d+1,porch,.41,2.05,stone);
    panel(door,.45,d+.07,1.66,2.56,trim);
    panel(door,.45,d+.12,1.35,2.4,pick(awnings,7));
    panel(door,1.72,d+.16,.87,.83,iron,code);
    panel(door,.68,d+.16,1.01,.76,iron,-1);
    // Knee braces tie the porch beam into the posts. Keep the stair opening clear.
    for(const s of [-1,1]){
      const post=door+s*(porch/2-.25);
      box(post,.45,d+1.76,.22,2.68,.22,trim);
      face(trim,P(post,2.3,d+1.76),P(post,2.6,d+1.76),
        P(post-s*.52,3.12,d+1.76),P(post-s*.82,3.12,d+1.76));
      panel(post,.45,d+1.89,.37,.54,stone);
      const rail=porch/2-1.32;
      if(rail>.18){
        panel(post-s*rail/2,.57,d+1.76,rail,.73,paint,-1);
        panel(post-s*rail/2,1.3,d+1.76,rail,.14,trim);
      }
      // Eave gutters with a folded return towards the wall.
      const v=s*(d+.4),y=h-.4*pitch/d-.23;
      panel(0,y,v+s*.03,2*w+.8,.15,lead);
      face(iron,P(-w-.4,y,v),P(w+.4,y,v),P(w+.4,y,s*d),P(-w-.4,y,s*d));
    }
    box(door,3.12,d+1.07,porch+.52,.24,2.28,trim,0,roof);
    if(h>4)box(0,3.73,0,2*w+.27,.16,2*d+.27,trim);

    // The cheeks run back into the main slope. Wider houses get twin gables.
    const count=w>8&&design!==1?2:1;
    for(let i=0;i<count;i++){
      const u=count===1?0:(i-.5)*w;
      const a=Math.min(2.25,w*.26),v=d*.76,y=h+pitch*.24;
      const e=y+pitch*.39,top=e+pitch*.27;
      panel(u,y,v,2*a,e-y,trim,-1);
      panel(u,y+.06,v+.05,a*1.39,e-y-.12,iron,code);
      panel(u,y+.06,v+.09,.12,e-y-.12,trim);
      panel(u,(y+e)/2,v+.09,a*1.39,.09,trim);
      panel(u,y,v+.1,a*1.56,.13,stone);
      panel(u,e+.04,v+.04,a*.58,(top-e)*.52,iron,-1);
      face(paint,P(u-a,e,v),P(u+a,e,v),P(u,top,v));
      for(const side of [-1,1]){
        const end=u+side*a;
        face(paint,P(end,y,v),P(end,e,v),P(end,e,0));
        face(roof,P(end,e,v+.24),P(end,e,0),P(u,top,0),P(u,top,v+.24));
        face(trim,P(end,e,v+.24),P(u,top,v+.24),P(u,top-.14,v+.24),P(end,e-.14,v+.24));
      }
      crown(u,y,d*.58,2*a,e-y,d*.36);
    }
    const flue=sign*w*.61;
    box(flue,h+pitch*.43,-d*.42,.91,pitch*.57+.56,1.14,0x884738);
    box(flue,ridge+.56,-d*.42,1.15,.2,1.36,stone,0,iron);
    face(0x17191c,...[[-.31,-.4],[.31,-.4],[.31,.4],[-.31,.4]].map(
      ([u,v])=>P(flue+u,ridge+.78,v-d*.42)));
    crown(flue,h+pitch*.43,-d*.42,.91,pitch*.57+.76,1.14);
    return;
  }

  // Brick piers on the street elevation carry a pale stone cornice.
  const bays=Math.max(3,Math.round(2*w/5.8)),span=(2*w-.8)/bays;
  for(let i=0;i<=bays;i++)box(-w+.4+i*span,0,d,.78,h,.61,paint);
  box(0,h-.52,0,2*w+.95,.54,2*d+.95,stone,0,0x585e60);
  if(mill){
    // Steep glazed roof lights alternate with broad standing-seam pitches.
    const teeth=Math.max(2,Math.round(2*d/6)),step=2*d/teeth;
    const rise=step*.44;
    for(let i=0;i<teeth;i++){
      const v=-d+i*step,peak=v+.22*step,top=h+rise;
      layer.face(0x719ba2,[P(-w,h,v),P(w,h,v),P(w,top,peak),P(-w,top,peak)],code);
      layer.face(design===1?lead:0x55716e,[P(-w,h,v+step),P(w,h,v+step),P(w,top,peak),P(-w,top,peak)],-2);
      // Folded ridge flashing and steel glazing bars on each roof light.
      face(iron,P(-w,top+.03,peak),P(w,top+.03,peak),
        P(w,top+.03-rise*.07,peak+step*.0546),P(-w,top+.03-rise*.07,peak+step*.0546));
      for(let j=1;j<bays;j++){
        const u=w*(2*j/bays-1);
        face(lead,P(u-.1,h+.03,v),P(u+.1,h+.03,v),P(u+.1,top+.03,peak),P(u-.1,top+.03,peak));
      }
      for(const side of [-w,w])face(paint,P(side,h,v),P(side,h,v+step),P(side,top,peak));
      crown(0,h,v+step*.5,2*w,rise*.58,step);
      crown(0,h,v+step*.29,2*w,rise,step*.39);
    }
    for(let i=0;i<bays;i++){
      const u=(i+.5-bays/2)*span;
      panel(u,0,d+.08,span-.9,3.36,iron);
      panel(u,.33,d+.14,span-1.24,2.84,i===0?0x675748:lead,-1);
      panel(u,1.68,d+.18,span-1.58,.66,iron,code);
      panel(u,.26,d+.18,span-1.17,.15,iron);
      for(const s of [-1,1]){
        panel(u+s*(span/2-.52),.05,d+.22,.19,1.18,0xe1ae47);
        const edge=u+s*(span/2-.39);
        face(iron,P(edge,2.28,d+.28),P(edge,2.55,d+.28),
          P(edge,3.39,d+1.82),P(edge,3.39,d+2.1));
      }
    }
    box(0,3.39,d+1,2*w,.21,2.38,iron,0,lead);
    if(design===3){
      const u=w-1.5,v=-d+1.5;
      box(u,h,v,1.86,9,1.86,0x854532);
      box(u,h+9,v,2.1,.45,2.1,stone,0,iron);
      crown(u,h,v,1.86,9.45,1.86);
    }
    return;
  }

  const accent=pick(awnings,6);
  for(let i=0;i<bays;i++){
    const u=(i+.5-bays/2)*span;
    panel(u,.47,d+.08,span-.8,2.82,iron,code);
    panel(u,2.31,d+.13,span-.8,.14,trim);
    panel(u,.35,d+.13,span-.8,.18,stone);
    for(const s of [-1,1])panel(u+s*(span-.8)*.23,.51,d+.13,.12,1.8,trim);
    const a=(span-.68)/2;
    const fabric=i%2&&design===1?cream:accent;
    face(fabric,P(u-a,3.43,d),P(u+a,3.43,d),P(u+a,2.98,d+1.84),P(u-a,2.98,d+1.84));
    panel(u,2.73,d+1.84,2*a,.26,fabric);
    panel(u,2.73,d+1.86,2*a,.07,cream);
    for(const end of [u-a,u+a])
      face(fabric,P(end,3.43,d),P(end,2.98,d+1.84),P(end,2.98,d));
  }
  box(0,3.48,0,2*w+.9,.4,2*d+.9,stone);
  for(let y=7.6;y<h-2;y+=design===0?3.8:11.4)
    panel(0,y-.31,d+.1,2*w,.5,design===0?stone:paint);
  // Raised coping, freight elevator headhouse and paired rooftop fans.
  for(const s of [-1,1]){
    box(0,h,s*d,2*w+.44,.57,.44,paint,0,stone);
    box(s*w,h,0,.44,.57,2*d-.44,paint,0,stone);
    const u=s*2.24,v=d*.48;
    box(u,h,v,3.54,1.35,3.1,lead,-1,0xb3b5ae);
    box(u,h+1.35,v,2.46,.12,2.46,iron);
    // The fan intake has a slatted guard, a central hub and two fixing rails.
    const deck=h+1.49;
    for(const t of [-.8,-.4,0,.4,.8])
      face(lead,P(u+t-.1,deck,v-1),P(u+t+.1,deck,v-1),P(u+t+.1,deck,v+1),P(u+t-.1,deck,v+1));
    for(const t of [-.76,.76])
      face(iron,P(u-1.2,deck+.02,v+t),P(u+1.2,deck+.02,v+t),
        P(u+1.2,deck+.02,v+t+.11),P(u-1.2,deck+.02,v+t+.11));
    face(iron,P(u-.3,deck+.02,v),P(u,deck+.02,v-.3),P(u+.3,deck+.02,v),P(u,deck+.02,v+.3));
    crown(u,h,v,3.54,1.47,3.1);
  }
  const u=sign*w*.44,v=-d*.38;
  box(u,h,v,6,3.8,5,paint);
  box(u,h+3.8,v,6.55,.27,5.55,stone,0,roof);
  panel(u-1.1,h,v+2.54,1.72,2.71,iron);
  panel(u-1.1,h,v+2.58,1.46,2.55,lead);
  panel(u+1.34,h+1.79,v+2.54,1.75,1.26,iron,-1);
  crown(u,h,v,6,4.07,5);
}
