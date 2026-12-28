// Local +v faces the street. Leave the glass address on the main shell
// so the window damage and reflections follow rotated lots too.
const limewash=[0xfff9e9,0xfaf5eb,0xffedcc,0xf4ebdd,0xf4d2bd,0xe1ebe0,0xfffdf6];
const clay=[0xb85b3a,0xcd7046,0xad5134,0xcd8259,0x98513d];
const canvas=[0x167d82,0x21618a,0xd55f44,0xe59e39,0x34836d];
const white=0xfffaec,stone=0xdac8b3,teak=0x845133;

export function solanaFrontage(layer,b,lot,city){
  const {x,z,w,d,bottom,dx,dz,glassId}=b;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const h=lot.h,code=glassId*4+lot.design+1;
  const key=(Math.imul(Math.round(x-city.x),73856093)^Math.imul(Math.round(z-city.z),19349663))>>>0;
  const paint=limewash[key%7],tile=clay[(key>>>5)%5],accent=canvas[(key>>>10)%5];
  const villa=h<13&&w<12, pitched=villa&&lot.design!==3;
  const sign=key&1?1:-1;
  // Keep projecting trim on the lot's damage record. Model exposed
  // ledges separately so an open arcade stays open between the posts.
  const strike=(u,y,v,width,height,depth)=>{
    const [cx,cy,cz]=P(u,y,v);
    (b.crown??=[]).push({x:cx,z:cz,w:width/2,d:depth/2,dx,dz,bottom:cy,eaves:cy+height,rise:0});
  };
  const block=(u,y,v,width,height,depth,color,top=color,wall=0)=>{
    layer.solid(P,u,y,v,width,height,depth,color,wall,top);
    if(y>=h)strike(u,y,v,width,height,depth);
  };
  const panel=(color,u1,u2,y1,y2,v1,v2=v1)=>
    layer.face(color,[P(u1,y1,v1),P(u2,y1,v1),P(u2,y2,v2),P(u1,y2,v2)]);
  const sidePanel=(color,u,y1,y2,v1,v2,surface=0)=>
    layer.face(color,[P(u,y1,v1),P(u,y1,v2),P(u,y2,v2),P(u,y2,v1)],surface);
  const light=(u,r,y1,y2,v)=>
    layer.face(0x577c80,[P(u-r,y1,v),P(u+r,y1,v),P(u+r,y2,v),P(u-r,y2,v)],code);
  const shellHeight=villa?h:h-.43;
  block(0,-.18,0,2*w,shellHeight+.18,2*d,paint,0xe6d5bf,code);
  if(!villa)block(0,0,0,2*w+.25,.37,2*d+.25,stone);
  if(pitched){
    // The two tile fields meet on the physical gable ridge. Negative
    // surface code gives the tiles fine, distance-filtered courses.
    const pitch=b.rise=Math.min(d*.49,3.5);
    for(const s of [-1,1]){
      const u=w+.42,v=s*(d+.45);
      layer.face(paint,[P(s*w,h,-d),P(s*w,h,d),P(s*w,h+pitch,0)]);
      layer.face(0x675143,[P(s*(w+.025),h+.3,-.53),P(s*(w+.025),h+.3,.53),
        P(s*(w+.025),h+1.02,.53),P(s*(w+.025),h+1.02,-.53)],-1);
      layer.face(tile,[P(-u,h,v),P(u,h,v),P(u,h+pitch,0),P(-u,h+pitch,0)],-1);
      panel(0x87432d,-u,u,h-.2,h,v);
      panel(white,-w,w,h-.44,h-.2,s*(d+.03));
      // Timber soffit under the tile overhang and a turned metal drip edge.
      panel(0x996c4c,-u,u,h-.2,h-.2,s*d,v);
      panel(0x644437,-u,u,h-.19,h-.10,v+s*.025);
      for(const t of [-1,1]){
        const a=t*u;
        layer.face(tile,[P(a,h-.2,v),P(a,h,v),P(a,h+pitch,0),P(a,h+pitch-.2,0)]);
      }
    }
    block(0,h+pitch-.08,0,w*2+.87,.19,.32,0xdf8a5e);
    if(key%3!==1){
      block(w*.53,h,-d*.47,.77,pitch+.24,.82,paint);
      block(w*.53,h+pitch+.24,-d*.47,.92,.23,.99,tile);
      const a=w*.53,v=-d*.47;
      panel(0x402e29,a-.29,a+.29,h+pitch+.49,h+pitch+.49,v-.31,v+.31);
      for(const s of [-1,1])panel(0x996b50,a-.39,a+.39,h+pitch-.06,h+pitch+.04,v+s*.42);
    }
  }else{
    // Roof garden with a low perimeter wall and a stair pavilion.
    const lip=villa ? .24 : .36;
    for(const s of [-1,1]){
      block(0,h,s*(d-lip/2),2*w,.84,lip,paint,white);
      block(s*(w-lip/2),h,0,lip,.84,2*d-2*lip,paint,white);
    }
    const u=-sign*w*.49,v=-d*.51,span=villa ? .62 : .78;
    block(u,h,v,w*span,2.85,d*.55,paint,stone);
    block(u,h+2.85,v,w*span+.53,.26,d*.55+.49,white,lot.design===1?tile:white);
    panel(teak,u-.55,u+.55,h,h+2.36,v+d*.275+.03);
    const entry=v+d*.275;
    light(u,.39,h+.99,h+2.2,entry+.055);
    panel(0xd4ae65,u+.32,u+.4,h+.76,h+.95,entry+.075);
    panel(stone,u-.64,u+.64,h+.035,h+.035,entry,entry+.42);
    for(const s of [-1,1])
      sidePanel(0x565352,u+s*(w*span*.5+.025),h+1.72,h+2.51,v-d*.17,v+d*.17,-1);
    if((key>>>13)%5<(villa?1:2)){
      // Coping, shallow water along one edge and striped pool umbrellas.
      const a=sign*w*.39,r=w*.41;
      block(a,h,0,2*r+.57,.24,1.34*d+.57,white);
      panel(0x199fa8,a-r,a+r,h+.27,h+.27,-.67*d,.67*d);
      panel(0x61ddd6,a-r,a+r,h+.29,h+.29,.44*d,.67*d);
      for(const t of [-1,1]){
        const c=-sign*w*(t>0?.64:.25),p=d*.36;
        block(c,h,p,.097,2.04,.097,teak);
        const edge=i=>P(c+1.04*Math.cos(i*Math.PI/4),h+1.94,p+1.04*Math.sin(i*Math.PI/4));
        for(let i=0;i<8;i++)layer.face(i%2?white:accent,[edge(i),edge(i+1),P(c,h+2.4,p)]);
        // The lounger has a folded backrest and two low timber feet.
        panel(white,c-.37,c+.37,h+.17,h+.17,p-1.62,p-.42);
        panel(white,c-.37,c+.37,h+.17,h+.61,p-.42,p-.09);
        for(const z of [p-1.52,p-.49])panel(teak,c-.33,c+.33,h,h+.17,z);
      }
    }else{
      const c=sign*w*.44;
      if(key%3===0){
        block(c,h,-d*.37,w*.46,1.24,d*.31,0x9b9992,stone,-1);
        panel(0x504f4e,c-.15*w,c+.15*w,h+1.27,h+1.27,-d*.47,-d*.27);
      }else{
        // Cedar pergola, with slats over an open terrace.
        for(const s of [-1,1])for(const t of [-1,1])
          block(c+s*w*.29,h,d*(.22+t*.33),.16,2.48,.16,teak);
        for(const t of [-1,1])block(c,h+2.48,d*(.22+t*.33),w*.69,.19,.18,teak);
        for(let j=-3;j<=3;j++){
          const a=c+w*j*.1;
          panel(white,a-w*.038,a+w*.038,h+2.68,h+2.68,-d*.2,d*.64);
        }
      }
    }
  }
  if(villa){
    // Deep tiled loggia. Three bays of scalloped plaster over a recessed door.
    const r=w*(.55+.1*lot.design),front=d+1.75;
    panel(teak,-.96,.96,0,2.76,d+.15);
    panel(accent,-.69,.69,.09,2.51,d+.18);
    for(const s of [-1,1]){
      light(s*.32,.246,1.18,2.33,d+.205);
      panel(0xd6a85c,s*.11-.04,s*.11+.04,.83,1.09,d+.22);
      panel(teak,s*.32-.24,s*.32+.24,.37,.92,d+.2);
    }
    panel(white,-1.07,1.07,2.75,2.84,d+.21);
    block(0,.03,d+.94,2*r+.64,.18,1.81,stone);
    panel(pitched?tile:white,-r-.42,r+.42,3.61,3.15,d,front+.32);
    panel(teak,-r-.42,r+.42,3.03,3.15,front+.32);
    panel(0xa16c45,-r-.42,r+.42,3.03,3.03,front+.16,front+.32);
    panel(teak,-.037,.037,.21,2.51,d+.21);
    panel(stone,-1.07,1.07,2.84,2.84,d,d+.21);
    panel(stone,-1.01,1.01,.235,.235,d+.15,d+.48);
    panel(stone,-1.01,1.01,.21,.235,d+.48);
    for(const s of [-1,1]){
      const a=s*(r+.42);
      layer.face(teak,[P(a,3.61,d),P(a,3.15,front+.32),P(a,3.03,front+.32),P(a,3.49,d)]);
      sidePanel(teak,s*.96,.21,2.76,d,d+.15);
    }
    strike(0,3.03,front+.14,2*r+.84,.19,.36);
    strike(0,.03,d+.94,2*r+.64,.18,1.81);
    for(let i=0;i<=3;i++){
      const a=r*(2*i/3-1);
      block(a,.21,front,.36,2.91,.4,white);
      strike(a,.21,front,.36,2.91,.4);
      panel(stone,a-.25,a+.25,.21,.55,front+.22);
      panel(stone,a-.26,a+.26,2.24,2.42,front+.22);
      panel(white,a-.26,a+.26,2.42,2.42,front-.2,front+.22);
      if(i===3)break;
      const arch=k=>2.31+.61*Math.sin(k*Math.PI/4);
      for(let j=0;j<4;j++){
        layer.face(white,[P(a+r*j/6,arch(j),front+.16),P(a+r*(j+1)/6,arch(j+1),front+.16),
          P(a+r*(j+1)/6,3.19,front+.16),P(a+r*j/6,3.19,front+.16)]);
        layer.face(stone,[P(a+r*j/6,arch(j),front+.16),P(a+r*(j+1)/6,arch(j+1),front+.16),
          P(a+r*(j+1)/6,arch(j+1),front-.18),P(a+r*j/6,arch(j),front-.18)]);
      }
    }
  }else{
    // Shops behind a striped canvas shade. The outer piers frame rows
    // of open balconies, with the back elevation facing the gardens.
    const r=w*(.69+.07*lot.design);
    layer.face(0x375357,[P(-r,.39,d+.04),P(r,.39,d+.04),P(r,3.48,d+.04),P(-r,3.48,d+.04)],code);
    for(let i=0;i<9;i++){
      const a=r*(2*i/9-1),c=i%2?white:accent;
      panel(c,a,a+2*r/9,3.56,2.98,d,d+2.24);
      panel(c,a,a+2*r/9,2.98,2.71,d+2.24);
      if(i%3===1)panel(teak,a,a+.18,.39,3.43,d+.09);
    }
    panel(teak,-r,r,2.37,2.49,d+.09);
    panel(stone,-r,r,.38,.55,d+.1);
    strike(0,2.71,d+2.2,2*r,.27,.08);
    for(const side of [-1,1]){
      block(side*r,0,d+.64,.56,h-.43,1.56,white);
      strike(side*r,0,d+.71,.56,h-.43,1.42);
      // Paired bronze pulls and folding diagonal shade stays.
      panel(0xb28a50,side*.14-.05,side*.14+.05,.91,1.5,d+.13);
      panel(teak,side*r/9-.04,side*r/9+.04,.39,2.4,d+.11);
      const a=side*(r-.37);
      layer.face(0x615549,[P(a,2.34,d),P(a,2.46,d),P(a,2.98,d+2.24),P(a,2.86,d+2.24)]);
    }
    for(let y=3.8;y<h-.1;y+=3.8){
      for(const s of [1,-1]){
        if(s<0&&lot.design%2===0)continue;
        const edge=s*(d+1.54);
        panel(stone,-r,r,y,y,s*d,edge);
        panel(white,-r,r,y-.29,y+.22,edge);
        panel(lot.design===1?accent:0x729b99,-r,r,y+.22,y+.95,edge);
        panel(white,-r,r,y+.95,y+1.06,edge);
        strike(0,y-.29,s*(d+.77),2*r,.29,1.54);
        strike(0,y+.22,edge,2*r,.84,.08);
        panel(0xb19c87,-r,r,y-.29,y-.29,s*d,edge);
        panel(white,-r,r,y+1.06,y+1.06,edge,edge-s*.15);
        // Recessed timber screens shade the end bays. The alternating
        // opening leaves the corner view clear on every second floor.
        for(const t of [-1,1]){
          sidePanel(stone,t*r,y-.29,y,s*d,edge);
          sidePanel(0x729b99,t*r,y,y+.95,s*d,edge,code);
          sidePanel(white,t*r,y+.95,y+1.06,s*d,edge);
          const a=t*r*.5;
          panel(white,a-.065,a+.065,y+.22,y+.95,edge+s*.03);
          const end=t*(r-.38),inside=end-t*(Math.round(y/3.8)%2?1.34:2.04);
          layer.face(teak,[P(end,y,s*(d+.18)),P(inside,y,s*(d+.18)),
            P(inside,y+2.87,s*(d+.18)),P(end,y+2.87,s*(d+.18))],-1);
          panel(white,inside-.065,inside+.065,y,y+2.87,s*(d+.21));
          panel(stone,end,inside,y+2.87,y+3.02,s*(d+.21));
          panel(stone,end,inside,y+3.02,y+3.02,s*d,s*(d+.21));
        }
      }
    }
    block(0,h-.43,0,2*w+1,.43,2*d+3.32,white,0xe6d5bf);
  }
}
