// Choose materials once, when the lot is built. Neighbouring addresses
// share the same building stock, with a few infill projects and re-roofs.
// Use the parcel centre so adding a street never repaints the other towns.
function hash(x,z){
  let a=Math.imul(x,0x9e3779b1)^Math.imul(z,0x85ebca6b);
  a=Math.imul(a^(a>>>16),0x7feb352d);
  return (a^(a>>>15))>>>0;
}

export function finishes(b,city){
  const u=b.x-city.x,v=b.z-city.z;
  const key=hash(Math.round(b.x),Math.round(b.z));
  // Let the historic wharves keep their own character, then interpolate
  // between building traditions over several blocks, across street lines.
  const x=(u+.36*v)/495+city.style*13,z=(v-.36*u)/365;
  const i=Math.floor(x),j=Math.floor(z);
  const tx=x-i,tz=z-j;
  const a=hash(i,j)/4294967296,bx=hash(i+1,j)/4294967296;
  const c=hash(i,j+1)/4294967296,d=hash(i+1,j+1)/4294967296;
  const district=(a+(bx-a)*tx)*(1-tz)+(c+(d-c)*tx)*tz;
  const oldPort=city.style===0&&u< -310&&Math.abs(v)<560;
  const group=oldPort?0:district<.4?0:district<.6?1:2;
  const wall=key%7===0?(key>>>5)%3:group;
  const cover=(key&3)===0?(key>>>8)%3:group;
  return {key,wall,cover};
}

// The rear pitch is clear of dormers. Set either roof windows or a bank
// of modules opposite the chimney, with flashing rising out of the roof.
// Only exposed faces are needed. Each fitting fits the near mesh.
export function roofBank(layer,P,b,key,hand,peak,slope){
  const kind=(key>>>14)%5;
  if(kind===0)return;
  const solar=kind>2,n=solar?Math.min(4,Math.floor(b.w*.5)):kind;
  const width=solar?1.08:1.21,span=n*width;
  const u=hand*b.w*.46-span/2,v=-b.d*.51;
  const a=v-(solar?.87:.68),c=2*v-a;
  const point=(x,z,y=.135)=>P(x,peak+z*slope+y,z);
  const frame=solar?0x434d56:0x9a9c97;
  const A=point(u,a),B=point(u+span,a),C=point(u+span,c),D=point(u,c);
  layer.face(frame,[point(u-.1,a-.1,0),point(u+span+.1,a-.1,0),B,A]);
  layer.face(frame,[point(u-.1,c+.1,0),point(u+span+.1,c+.1,0),C,D]);
  for(const x of [u,u+span]){
    const outer=x===u?x-.1:x+.1;
    layer.face(frame,[point(outer,a-.1,0),point(outer,c+.1,0),point(x,c),point(x,a)]);
  }
  for(let i=0;i<n;i++){
    const x=u+i*width;
    layer.face(solar?0x1c3549:0x557788,
      [point(x,a),point(x+width,a),point(x+width,c),point(x,c)],solar?-5:-4);
  }
}

const water=[0x488591,0x568b85,0x407e92];
const sedum=[0x728051,0x7c884c,0x596c44,0x909958];
const planks=[0xbd9570,0xb58c69,0xbb926e];

// Pavers, planting or a flush solar bank share one curb. Tile the lid
// edge-to-edge so there's no underlying cap fighting the water or cells.
// Keep the rim and the field together as a single middle-distance feature.
export function roofDeck(layer,P,u,y,v,width,depth,use,key){
  const model=layer.fittings??layer;
  const x=u-width/2,z=v-depth/2,a=x+width,b=z+depth,top=y+.24;
  const rim=use==='pool'?0xe9e1cf:use==='solar'?0x636a6a:0x9e8970;
  const strip=(x1,x2,z1,z2,color,surface=0)=>model.face(color,
    [P(x1,top,z1),P(x2,top,z1),P(x2,top,z2),P(x1,top,z2)],surface);
  const border=use==='pool'?.31:.15;
  for(const t of [z,b])
    model.face(rim,[P(x,y,t),P(a,y,t),P(a,top,t),P(x,top,t)]);
  for(const t of [x,a])
    model.face(rim,[P(t,y,z),P(t,y,b),P(t,top,b),P(t,top,z)]);
  strip(x,a,z,z+border,rim);
  strip(x,a,b-border,b,rim);
  strip(x,x+border,z+border,b-border,rim);
  strip(a-border,a,z+border,b-border,rim);
  const count=use==='pool'?1:use==='solar'?Math.min(8,Math.round(width/1.3)):4;
  const step=(width-2*border)/count;
  for(let i=0;i<count;i++){
    const left=x+border+i*step;
    const palette=use==='pool'?water:use==='garden'?sedum:planks;
    const color=use==='solar'?0x213e58:palette[((key>>>4)+i)%palette.length];
    strip(left,left+step,z+border,b-border,color,use==='solar'?-5:0);
  }
}

// Projecting signs read from either direction along the street. Mix local
// emblems with the occasional café or pharmacy along each shopping row.
export function shopSign(layer,P,u,y,v,style,paint,key){
  const tenant=(key>>>8)%6;
  if(!tenant)return;
  if(tenant===1)paint=0x237363;
  const p=(x,h,z=0)=>P(u+z,y+h,v+x);
  const bracket=0x373f43,letter=0xffefd2;
  layer.face(bracket,[p(0,.44),p(.43,.77),p(.23,.77),p(0,.59)]);
  layer.face(bracket,[p(0,.77),p(1.69,.77),p(1.69,.88),p(0,.88)]);
  layer.face(paint,[p(.35,-.55),p(1.55,-.55),p(1.55,.77),p(.35,.77)]);
  layer.face(bracket,[p(0,.88,-.054),p(1.69,.88,-.054),p(1.69,.88,.054),p(0,.88,.054)]);
  for(const z of [-.028,.028]){
    const icon=(...coords)=>layer.face(letter,coords.map(([x,h])=>p(x,h,z)));
    icon([.45,-.43],[1.45,-.43],[1.45,-.35],[.45,-.35]);
    if(tenant===1){
      icon([.52,-.03],[1.38,-.03],[1.38,.23],[.52,.23]);
      icon([.82,-.32],[1.08,-.32],[1.08,-.03],[.82,-.03]);
      icon([.82,.23],[1.08,.23],[1.08,.52],[.82,.52]);
    }else if(tenant===2){
      icon([.68,-.21],[1.14,-.21],[1.24,.33],[.58,.33]);
      icon([1.2,.01],[1.34,.01],[1.42,.23],[1.24,.23]);
      icon([.85,.38],[.94,.38],[1.01,.6],[.92,.6]);
    }else if(style===0){
      icon([.49,.14],[.86,-.11],[1.24,.14],[.86,.39]);
      icon([1.24,.14],[1.43,-.09],[1.43,.37]);
    }else if(style===1){
      icon([.46,-.2],[1.22,-.2],[.84,.48]);
      icon([1.22,-.2],[1.43,-.2],[1.18,.23],[1.11,.0]);
    }else{
      icon([.51,-.04],[1.36,-.04],[1.18,-.21],[.66,-.21]);
      icon([.64,.04],[1.03,.04],[1.03,.58]);
    }
  }
}
