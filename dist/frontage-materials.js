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
  // Roof lights have a broad apron on the downhill side. Tilt the solar
  // rack up at the ridge, keeping the top within the old frame height.
  const heel=v-(solar?.97:.78),head=2*v-heel;
  const a=heel+(solar?.1:.24),c=head-.1;
  const point=(x,z,y)=>P(x,peak+z*slope+y,z);
  const low=x=>point(x,a,solar?.055:.135),high=x=>point(x,c,.135);
  const frame=solar?0x434d56:0x858f93;
  const apron=solar?0x889398:(key&16)?0x73968a:0xb5b8b2;
  layer.face(apron,[point(u-.1,heel,0),point(u+span+.1,heel,0),low(u+span),low(u)]);
  layer.face(frame,[point(u-.1,head,0),point(u+span+.1,head,0),high(u+span),high(u)]);
  for(const x of [u,u+span]){
    const outer=x===u?x-.1:x+.1;
    layer.face(frame,[point(outer,heel,0),point(outer,head,0),high(x),low(x)]);
  }
  for(let i=0;i<n;i++){
    const x=u+i*width;
    layer.face(solar?0x1c3549:0x557788,
      [low(x),low(x+width),high(x+width),high(x)],solar?-5:-4);
  }
}

const water=[0x2d9da9,0x46a69d,0x308da7];
const sedum=[0x728051,0x7c884c,0x596c44,0x909958];
const planks=[0xbd9570,0xb58c69,0xbb926e];

// Pavers, planting or a flush solar bank share one curb. Tile the lid
// edge-to-edge so there's no underlying cap fighting the water or cells.
// Keep the rim and the field together as a single middle-distance feature.
export function roofDeck(layer,P,u,y,v,width,depth,use,key){
  const model=layer.fittings??layer;
  const pool=use==='pool',solar=use==='solar',garden=use==='garden';
  const rim=pool?0xe9e1cf:solar?0x919a9e:garden?0xb7ad99:0x917058;
  const side=pool?0xa6bfbc:solar?0x465158:garden?0x897968:0x6c5446;
  const border=pool?.31:.15,lip=y+.24,top=lip-(pool?.105:garden?.055:.015);
  const w=width*.5-border,d=depth*.5-border;
  // Mitred coping falls towards the pool or soil. Reuse its four faces
  // for the reveal, leaving a single continuous surface below the lip.
  const ring=(r,h)=>[P(u-w-r,h,v-d-r),P(u+w+r,h,v-d-r),
    P(u+w+r,h,v+d+r),P(u-w-r,h,v+d+r)];
  const foot=ring(border,y),edge=ring(border,lip),inner=ring(0,top);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    model.face(side,[foot[i],foot[j],edge[j],edge[i]]);
    model.face(rim,[edge[i],edge[j],inner[j],inner[i]]);
  }
  const tile=(x1,x2,z1,z2,color,surface=0,turn=false)=>{
    const a=P(u+x1,top,v+z1),b=P(u+x2,top,v+z1);
    const c=P(u+x2,top,v+z2),e=P(u+x1,top,v+z2);
    model.face(color,turn?[b,c,e,a]:[a,b,c,e],surface);
  };
  const seed=key>>>4;
  if(pool){
    model.face(water[seed%water.length],inner);
  }else if(garden){
    // A narrow gravel walk separates a continuous hedge from two beds.
    const path=(key&8?1:-1)*w*.28;
    const left=path-.38,right=path+.38;
    tile(left,right,-d,d,0xd4c8ac);
    const x1=path<0?right:-w,x2=path<0?w:left;
    tile(path<0?-w:right,path<0?left:w,-d,d,0x4c6940);
    tile(x1,x2,-d,0,sedum[seed%4]);
    tile(x1,x2,0,d,sedum[(seed+1)%4]);
  }else if(solar){
    // On deep decks split long strings into two rows. Turn the cell grid
    // with landscape modules, using no more panes than the old single row.
    const count=Math.max(1,Math.min(8,Math.round(width/1.3)));
    const rows=count>=4&&d*count>2.5*w?2:1,cols=Math.floor(count/rows);
    const dx=2*w/cols,dz=2*d/rows;
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      tile(i*dx-w,(i+1)*dx-w,j*dz-d,(j+1)*dz-d,j?0x1d364e:0x213e58,-5,dx>dz);
    }
  }else{
    // Lay four ribbed deck panels with opposing grain at each joint.
    for(let i=0;i<2;i++)for(let j=0;j<2;j++)
      tile((i-1)*w,i*w,(j-1)*d,j*d,planks[(seed+i+j)%3],-6,i!==j);
  }
}

// Projecting signs read from either direction along the street. Mix local
// emblems with the occasional café or pharmacy along each shopping row.
export function shopSign(layer,P,u,y,v,style,paint,key){
  const tenant=(key>>>8)%6;
  if(!tenant)return;
  if(tenant===1)paint=0x237363;
  const p=(x,h,z=0)=>P(u+z,y+h,v+x);
  const bracket=0x373f43,letter=0xffefd2,brass=0xcaa261;
  const taper=tenant===5?.15:0;
  layer.face(bracket,[p(0,.44),p(.43,.77),p(.23,.77),p(0,.59)]);
  layer.face(bracket,[p(0,.77),p(1.69,.77),p(1.69,.88),p(0,.88)]);
  layer.face(paint,[p(.35+taper,-.55),p(1.55-taper,-.55),p(1.55,.77),p(.35,.77)]);
  layer.face(tenant>3?brass:bracket,[p(0,.88,-.054),p(1.69,.88,-.054),p(1.69,.88,.054),p(0,.88,.054)]);
  for(const z of [-.028,.028]){
    const icon=(...coords)=>layer.face(letter,coords.map(([x,h])=>p(x,h,z)));
    if(tenant===4){
      // An open book. The bookmark replaces the stripe under the crest.
      icon([.48,-.07],[.91,-.21],[.91,.38],[.48,.52]);
      icon([.99,-.21],[1.42,-.07],[1.42,.52],[.99,.38]);
      icon([.82,-.23],[1.08,-.23],[.95,-.43]);
      continue;
    }
    icon([.45+taper,-.43],[1.45-taper,-.43],[1.45-taper,-.35],[.45+taper,-.35]);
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
