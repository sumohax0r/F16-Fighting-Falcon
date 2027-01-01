// Port Alder. The positive local depth axis points towards the street.
// All faces stay in the calling lot's damage range, including the roof plant.
import {finishes,roofBank,roofDeck,shopSign} from './frontage-materials.js';
// Mill conversions by the docks, stone and buff brick around the market,
// pale weatherboard and zinc on recently developed streets.
const siding=[
  [0xcfac74,0x608584,0x934f41,0xddd1bc,0xb9936f,0x7f9684],
  [0xdcc6a3,0xb2bdb0,0xa59b82,0xf1e3c7,0xb9795a,0x849b9a],
  [0xb7c7cc,0xe0e2de,0x65869a,0xa9b9a4,0x557380,0xe3d9c6]
];
const masonry=[
  [0x974f3b,0xab7159,0x77483a,0xb68f6a,0xb1a697,0xd2c0a8],
  [0xb79f85,0xc3b9a4,0x946f57,0xcbaf83,0xd9cfb8,0x907e70],
  [0x809098,0xabbabd,0x788583,0xcacdc7,0xd8d4c9,0x98a9a6]
];
const shingles=[
  [0x434542,0x715246,0x85473a,0x564a43,0x354845,0x905d44],
  [0x76685b,0x594d47,0x696a61,0x906452,0x525350,0x3c4144],
  [0x465765,0x4c716b,0x677783,0x35404a,0x9a9c93,0x485761]
];
const membrane=[0x4c5051,0x807c73,0xa09f97,0x646866,0xb7b9b0,0x636f72];
const standingSeam=[0x81908c,0x58827d,0x8a5c4d,0x55716e,0x606c75,0xa3a7a1];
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
  const {key:seed,wall,cover}=finishes(b,city);
  const pick=(colors,shift)=>colors[(seed>>>shift)%colors.length];
  const west=x-city.x< -430&&Math.abs(z-city.z)<510;
  const mill=h<=15.2&&(west?design!==0:w>13&&design===2);
  const house=!mill&&h<13&&w<12;
  const paint=pick(house?siding[wall]:masonry[wall],9);
  const roof=pick(house?shingles[cover]:mill?standingSeam:membrane,17);
  const trim=design===2?0xcacdc9:cream;
  const sign=Math.imul(glassId+31,0x9e3779b1)&256?1:-1;
  box(0,-.18,0,2*w,h+.18,2*d,paint,code,roof);
  box(0,-.12,0,2*w+.2,.65,2*d+.2,0x777470);

  if(house){
    const pitch=b.rise=Math.min(4.6,d*(.47+.075*design));
    const ridge=h+pitch,course=cover===2?-7:-9;
    const joinery=pick(awnings,7),copper=cover===0?0x59847b:lead;
    const fretwork=design===0||design===3;
    for(const s of [-1,1]){
      const a=w+.4,v=s*(d+.4),edge=h-.4*pitch/d;
      layer.face(roof,[P(-a,edge,v),P(a,edge,v),P(a,ridge,0),P(-a,ridge,0)],course);
      layer.face(paint,[P(s*w,h,-d),P(s*w,h,d),P(s*w,ridge,0)],-1);
      // The gutter folds under the overhang. A single sloping face
      // catches light on the lip without a second strip over the fascia.
      const lip=v+s*.03,heel=edge-.23;
      face(copper,P(-a,heel,v),P(a,heel,v),P(a,edge,lip),P(-a,edge,lip));
      face(iron,P(-a,heel,v),P(a,heel,v),P(a,heel,s*d),P(-a,heel,s*d));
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
    panel(door,.45,d+.12,1.35,2.4,joinery);
    panel(door,1.72,d+.16,.87,.83,iron,-4);
    panel(door,.68,d+.16,1.01,.76,iron,-1);
    // Brass letter slot, latch and the two exposed faces of the doorstep.
    panel(door,1.5,d+.16,.54,.105,0xc2a167);
    panel(door+sign*.54,1.27,d+.17,.11,.22,0xc2a167);
    panel(door,.02,d+2.46,2.01,.21,stone);
    face(trim,P(door-1.005,.23,d+2.02),P(door+1.005,.23,d+2.02),
      P(door+1.005,.23,d+2.46),P(door-1.005,.23,d+2.46));
    // Knee braces tie the porch beam into the posts. Keep the stair opening clear.
    for(const s of [-1,1]){
      const post=door+s*(porch/2-.25);
      box(post,.45,d+1.76,.22,2.68,.22,trim);
      face(trim,P(post,2.3,d+1.76),P(post,2.6,d+1.76),
        P(post-s*.52,3.12,d+1.76),P(post-s*.82,3.12,d+1.76));
      panel(post,.45,d+1.89,.37,.54,stone);
      const rail=porch/2-1.32;
      if(rail>.18){
        if((seed&4)&&rail>1.1){
          const end=post-s*rail;
          // Open cross-braced balustrade between the porch and newel.
          panel(end,.45,d+1.76,.16,.99,joinery);
          for(const [a,b] of [[post,end],[end,post]])
            face(trim,P(a,.49,d+1.76),P(a,.64,d+1.76),P(b,1.4,d+1.76),P(b,1.25,d+1.76));
        }else panel(post-s*rail/2,.57,d+1.76,rail,.73,fretwork?joinery:paint,fretwork?-2:-1);
        panel(post-s*rail/2,1.3,d+1.76,rail,.14,trim);
      }
    }
    box(door,3.12,d+1.07,porch+.52,.24,2.28,trim,0,roof);
    if(h>4)box(0,3.73,0,2*w+.27,.16,2*d+.27,trim);
    roofBank(layer,P,b,seed,-sign,ridge,pitch/d);

    // The cheeks run back into the main slope. Wider houses get twin gables.
    const count=w>8&&design!==1?2:1;
    for(let i=0;i<count;i++){
      const u=count===1?0:(i-.5)*w;
      const a=Math.min(2.25,w*.26),v=d*.76,y=h+pitch*.24;
      const e=y+pitch*.39,top=e+pitch*.27;
      panel(u,y,v,2*a,e-y,trim,-1);
      panel(u,y+.06,v+.05,a*1.39,e-y-.12,iron,-4);
      panel(u,y+.06,v+.09,.12,e-y-.12,trim);
      panel(u,(y+e)/2,v+.09,a*1.39,.09,trim);
      panel(u,y,v+.1,a*1.56,.13,stone);
      const g=top-e;
      face(fretwork?joinery:paint,P(u-a,e,v),P(u+a,e,v),P(u,top,v));
      if(fretwork){
        // A lozenge of glass between two pierced bargeboard brackets.
        layer.face(0x528293,[P(u,e+.04*g,v+.04),P(u+a*.27,e+.37*g,v+.04),
          P(u,e+.73*g,v+.04),P(u-a*.27,e+.37*g,v+.04)],-4);
      }else panel(u,e+.04,v+.04,a*.58,g*.52,iron,-1);
      for(const side of [-1,1]){
        const end=u+side*a;
        face(paint,P(end,y,v),P(end,e,v),P(end,e,0));
        layer.face(roof,[P(end,e,v+.24),P(end,e,0),P(u,top,0),P(u,top,v+.24)],course);
        face(trim,P(end,e,v+.24),P(u,top,v+.24),P(u,top-.14,v+.24),P(end,e-.14,v+.24));
        if(fretwork)face(trim,P(u+side*a*.32,e+.04*g,v+.05),
          P(u+side*a*.88,e+.04*g,v+.05),P(u+side*a*.41,e+.46*g,v+.05));
      }
      crown(u,y,d*.58,2*a,e-y,d*.36);
    }
    const flue=sign*w*.61;
    // Metal apron follows the back pitch beneath the brick stack.
    const flash=(u,v)=>P(flue+u,ridge+v*pitch/d+.045,v);
    const rear=-d*.42-.8,front=-d*.42+.8;
    face(copper,flash(-.69,rear),flash(.69,rear),flash(.69,front),flash(-.69,front));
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
  box(0,h-.52,0,2*w+.95,.54,2*d+.95,stone,0,roof);
  if(mill){
    // Steep glazed roof lights alternate with broad standing-seam pitches.
    const teeth=Math.max(2,Math.round(2*d/6)),step=2*d/teeth;
    const rise=step*.44;
    for(let i=0;i<teeth;i++){
      const v=-d+i*step,peak=v+.22*step,top=h+rise;
      layer.face(0x719ba2,[P(-w,h,v),P(w,h,v),P(w,top,peak),P(-w,top,peak)],-4);
      layer.face(roof,[P(-w,h,v+step),P(w,h,v+step),P(w,top,peak),P(-w,top,peak)],-7);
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
      const timber=west&&(i===0||design===1);
      panel(u,0,d+.08,span-.9,3.36,iron);
      panel(u,.33,d+.14,span-1.24,2.84,timber?0x875038:lead,timber?-2:-1);
      panel(u,1.68,d+.18,span-1.58,.66,iron,-4);
      // Barn doors at the wharves keep their diagonal timber braces.
      // Steel shutters inland have split lights and a pull handle.
      if(timber){
        for(const s of [-1,1]){
          const edge=u+s*(span/2-.65);
          face(stone,P(u,.42,d+.19),P(u,.63,d+.19),P(edge,1.64,d+.19),P(edge,1.43,d+.19));
        }
      }else{
        panel(u,1.68,d+.21,.12,.66,lead);
        panel(u,.77,d+.19,.67,.14,iron);
      }
      panel(u,.26,d+.18,span-1.17,.15,iron);
      for(const s of [-1,1]){
        panel(u+s*(span/2-.52),.05,d+.22,.19,1.18,0xe1ae47);
        const post=u+s*(span/2-.52);
        for(const y of [.31,.81])
          face(iron,P(post-s*.095,y,d+.25),P(post+s*.095,y+.14,d+.25),
            P(post+s*.095,y+.32,d+.25),P(post-s*.095,y+.18,d+.25));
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
  const entry=(seed>>>21)%bays;
  if(h>6)shopSign(layer,P,sign*(w-.4),4.72,d+.3,0,accent,seed);
  for(let i=0;i<bays;i++){
    const u=(i+.5-bays/2)*span;
    panel(u,.47,d+.08,span-.8,2.82,iron,-4);
    panel(u,2.31,d+.13,span-.8,.14,trim);
    panel(u,.35,d+.13,span-.8,.18,stone);
    for(const s of [-1,1])panel(u+s*(span-.8)*.23,.51,d+.13,.12,1.8,trim);
    const a=(span-.68)/2;
    const fabric=i%2&&design===1?cream:accent;
    if(i!==entry&&(design===1||design===3)){
      // Pitched market stalls. The folded canvas meets over a triangular
      // valance, with a contrasting panel facing along the shopping row.
      const peak=P(u,3.2,d+1.84),back=P(u,3.47,d);
      for(const s of [-1,1]){
        const edge=u+s*a,toe=P(edge,2.76,d+1.84),heel=P(edge,3.03,d);
        face(s===sign?accent:cream,heel,toe,peak,back);
        face(fabric,heel,toe,P(edge,2.76,d));
      }
      face(fabric,P(u-a,2.76,d+1.84),P(u+a,2.76,d+1.84),peak);
      continue;
    }
    face(fabric,P(u-a,3.43,d),P(u+a,3.43,d),P(u+a,2.98,d+1.84),P(u-a,2.98,d+1.84));
    panel(u,2.73,d+1.84,2*a,.26,fabric);
    panel(u,2.73,d+1.86,2*a,.07,cream);
    if(i===entry){
      // Double doors open through the stone sill. The matching strip
      // on the awning marks the entrance when seen from above.
      const half=(span-.8)*.23;
      panel(u,.03,d+.18,half*2,2.36,accent);
      for(const s of [-1,1]){
        panel(u+s*half*.5,.44,d+.21,half-.16,1.82,iron,-4);
        panel(u+s*.17,.9,d+.24,.085,.59,0xd8b075);
        panel(u+s*half*.5,.09,d+.21,half-.16,.2,lead);
        const x=u+s*(half-.13);
        face(cream,P(x-.13,3.46,d),P(x+.13,3.46,d),P(x+.13,3.01,d+1.84),P(x-.13,3.01,d+1.84));
      }
    }
    for(const end of [u-a,u+a])
      face(fabric,P(end,3.43,d),P(end,2.98,d+1.84),P(end,2.98,d));
  }
  box(0,3.48,0,2*w+.9,.4,2*d+.9,stone);
  for(let y=7.6;y<h-2;y+=design===0?3.8:11.4)
    panel(0,y-.31,d+.1,2*w,.5,design===0?stone:paint);
  // Within the two existing roof curbs, older mills keep their louvred
  // fans. Conversions often have clerestories or glazed collector boxes.
  const works=(seed>>>13)%6,model=layer.fittings??layer;
  for(const s of [-1,1]){
    box(0,h,s*d,2*w+.44,.57,.44,paint,0,stone);
    box(s*w,h,0,.44,.57,2*d-.44,paint,0,stone);
    const u=s*2.24,v=d*.48;
    crown(u,h,v,3.54,1.47,3.1);
    if(works>2||works===2&&s===sign){
      const glazed=works===3||works===4;
      model.solid(P,u,h,v,3.54,1.35,3.1,glazed?0x506e77:stone,glazed?-4:-1,glazed?trim:iron);
      model.solid(P,u,h+1.35,v,2.46,.12,2.46,iron,0,glazed?0x46606a:0x213e58,0,glazed?-4:-5);
      continue;
    }
    box(u,h,v,3.54,1.35,3.1,works?lead:0x515961,-1,works?0xb3b5ae:0x828884);
    model.solid(P,u,h+1.35,v,2.46,.12,2.46,iron);
    // The fan intake has a slatted guard, a central hub and two fixing rails.
    const deck=h+1.49;
    for(const t of [-.8,-.4,0,.4,.8])
      face(lead,P(u+t-.1,deck,v-1),P(u+t+.1,deck,v-1),P(u+t+.1,deck,v+1),P(u+t-.1,deck,v+1));
    for(const t of [-.76,.76])
      face(iron,P(u-1.2,deck+.02,v+t),P(u+1.2,deck+.02,v+t),
        P(u+1.2,deck+.02,v+t+.11),P(u-1.2,deck+.02,v+t+.11));
    face(iron,P(u-.3,deck+.02,v),P(u,deck+.02,v-.3),P(u+.3,deck+.02,v),P(u,deck+.02,v+.3));
  }
  const u=sign*w*.44,v=-d*.38;
  const conversion=(seed>>>18)%5;
  const cladding=conversion===0?0x66817d:conversion===1?0x775242:paint;
  box(u,h,v,6,3.8,5,cladding,conversion===0?-6:0);
  model.solid(P,u,h+3.8,v,6.55,.27,5.55,stone,0,
    conversion<2?cladding:conversion===2?0x818885:roof,0,conversion===0?-7:0);
  panel(u-1.1,h,v+2.54,1.72,2.71,iron);
  panel(u-1.1,h,v+2.58,1.46,2.55,lead);
  panel(u+1.34,h+1.79,v+2.54,1.75,1.26,iron,-1);
  crown(u,h,v,6,4.07,5);
  const reuse=(seed>>>23)%5;
  if(reuse<3&&w>7&&d>6)
    roofDeck(layer,P,-sign*w*.49,h,-d*.47,w*.62,d*.59,reuse===0?'garden':'solar',seed);
}
