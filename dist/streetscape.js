// A public terrace and a service court on opposite sides of each tower.
// Coordinates are local to the court. The tree rows are at x = ±41 m.
const schemes=[
  {rim:0xbab6a5,base:0x384c55,accent:0xe5aa54,shade:0xbd4932,green:0x617c44,pavers:[0x997661,0x897b6d,0x9c8267]},
  {rim:0xb9baba,base:0x343e48,accent:0x89bbcb,shade:0xa72e31,green:0x385442,pavers:[0x68737c,0x817e78,0x737984]},
  {rim:0xffe3b8,base:0x237882,accent:0xffb53a,shade:0xf35645,green:0x749642,pavers:[0xd99d72,0xca8e63,0xd5ad88]}
];
const cream=0xfff0d2,wood=0xad7145,iron=0x333a3b;
const cars=[0xdcdaca,0x334955,0xad392a,0x838e98,0x383839,0xecac38];

// Only the paving and broad planted beds need to survive the long view.
// Keep entire pieces of furniture on one LOD, including their contact marks.
function court(layer,shell,P,style,key,front){
  const {rim,base,accent,shade,green,pavers}=schemes[style];
  const box=(x,y,z,w,h,d,c,top=c)=>layer.solid(P,x,y,z,w,h,d,c,0,top);
  function tile(x,y,z,w,d,c,target=layer){
    const a=x-w/2,b=x+w/2,u=z-d/2,v=z+d/2;
    target.face(c,[P(a,y,u),P(b,y,u),P(b,y,v),P(a,y,v)]);
  }
  function panel(x,y,z,w,h,c){
    const a=x-w/2,b=x+w/2;
    layer.face(c,[P(a,y,z),P(b,y,z),P(b,y+h,z),P(a,y+h,z)]);
  }
  // Folded steel trestles support three cedar boards. Keep these thin
  // surfaces in the same indexed range as their property for replay.
  function seat(x,z,w,d,h,back=false){
    const y=.19+h,t=y-.085;
    tile(x,t,z,w,d,iron);
    for(const s of [-1,1]){
      const a=x+s*w*.36;
      layer.face(iron,[P(a,.19,z-d*.34),P(a,.19,z+d*.34),P(a,t,z+d*.48),P(a,t,z-d*.48)]);
      panel(x,t,z+s*d/2,w,.085,wood);
      if(back)panel(a,y,z-d/2,.115,.48,iron);
    }
    for(const s of [-1,0,1])tile(x,y,z+s*d/3,w,d/3-.022,s?wood:0xc28a5d);
    if(back)for(const low of [.055,.285])panel(x,y+low,z-d/2+.05,w,.195,wood);
  }
  // Granite coping doubles as seating. Stagger the hedge and slatted
  // timber ends to keep the paving visible between the beds.
  function bed(x,z,w,y=.09){
    tile(x,y+.045,z,w+.6,3.8,0x505453);
    shell.solid(P,x,y,z,w,.49,3.2,base,0,rim);
    shell.solid(P,x,y+.49,z,w-3,.61,2.55,0x31482d,0,green);
    for(const s of [-1,1]){
      const end=x+s*(w/2-.77);
      box(end,y+.49,z,1.14,.1,2.9,wood);
      for(const k of [-1,1])tile(end+k*.19,y+.61,z,.04,2.9,iron);
      // Dark soil reveal between clipped foliage and the granite lip.
      tile(x,y+.51,z+s*1.35,w-2.8,.15,0x453931);
      // Split the side planting into drifts, exposing dark green between
      // the flowering spikes. The back row is staggered half a bed.
      const n=Math.floor((w-3.5)/1.9),step=(w-3.5)/n;
      for(let j=0;j<n;j++){
        const a=x+(j+.5-n/2+s*.08)*step,u=z+s*.74;
        const h=y+1.27+((key+j)%3)*.08;
        const c=(key+j)%4===1?cream:style===1?0x92688b:shade;
        layer.face(0x799449,[P(a-step*.42,y+1.1,u+s*.45),P(a+step*.42,y+1.1,u+s*.45),
          P(a+step*.32,h,u),P(a-step*.32,h,u)]);
        tile(a,h,u,step*.62,.31,c);
      }
    }
  }
  // Harbour glass shelters and valley timber arcades share the same
  // open bench bays. Braces sit above seated head height.
  function shelter(x){
    const paint=style===1?wood:base;
    for(const a of [x-8.62,x-3,x+3,x+8.62]){
      box(a,.19,.7,.21,2.33,.23,paint);
      panel(a,.19,.84,.36,.43,iron);
      layer.face(paint,[P(a,1.86,.8),P(a,2.17,.8),P(a,2.64,1.61),P(a,2.64,2.03)]);
    }
    for(const s of [-1,1])panel(x,style===1?2.5:2.5+s*.11,1.63+s*1.15,18,.15,paint);
    if(style===1){
      // Three zinc gables span the bench bays. Leave the ends open
      // behind the timber bargeboards so the braces remain visible.
      for(const ridge of [x-6,x,x+6]){
        for(const s of [-1,1]){
          const eave=ridge+s*3;
          layer.face(s<0?0x62747a:0x53636d,[P(eave,2.68,.48),P(eave,2.68,2.78),
            P(ridge,3.55,2.78),P(ridge,3.55,.48)]);
          for(const z of [.46,2.8])
            layer.face(wood,[P(eave,2.68,z),P(ridge,3.55,z),P(ridge,3.38,z),P(eave,2.51,z)]);
        }
        tile(ridge,3.56,1.63,.21,2.36,rim);
      }
    }else{
      for(let j=0;j<6;j++){
        const a=x-9+3*j,b=a+2.955;
        layer.face(0x648991,[P(a,2.54,.48),P(b,2.54,.48),P(b,2.76,2.78),P(a,2.76,2.78)],-4);
      }
    }
    panel(x,2.58,2.83,18,.064,accent);
  }
  // A narrow directory standing at the outer corner, with an enamel
  // header, a diagram and stacked destination strips below the hood.
  function directory(x,z){
    tile(x+.08,.225,z+.03,1.5,.73,iron);
    box(x,.19,z,1.15,1.95,.32,base);
    box(x,2.14,z,1.32,.12,.51,rim);
    for(const s of [-1,1]){
      const v=z+s*.19;
      panel(x,1.76,v,1.03,.29,shade);
      panel(x,.86,v,.96,.79,rim);
      panel(x-.18,1.06,v+s*.03,.28,.39,green);
      panel(x+.21,.96,v+s*.03,.15,.62,base);
      for(let j=0;j<3;j++)panel(x,.38+j*.14,v,.85,.07,j===0?accent:rim);
    }
  }
  // A brass compass rose, ice crystal or two-tone sunburst set in stone.
  function mosaic(){
    const n=[16,12,24][style],step=Math.PI*2/n;
    const point=(i,r)=>P(Math.cos(i*step)*r,.18,Math.sin(i*step)*r);
    for(let i=0;i<n;i++){
      const a=point(i,4.3),b=point(i+1,4.3);
      const r=style===0?(i%4===0?4.05:i%2===0?3:1.15):i%2?1.7:4.1;
      const tip=point(i,r),left=point(i-.5,.96),right=point(i+.5,.96);
      layer.face(i%2?rim:accent,[a,b,point(i+1,4.8),point(i,4.8)]);
      tileRay(left,tip,right);
    }
    function tileRay(left,tip,right){
      // Lift the inlay above the stone without overlapping adjacent rays.
      const lift=p=>[p[0],p[1]+.045,p[2]];
      layer.face(cream,[P(0,.225,0),lift(left),lift(tip)]);
      layer.face(accent,[P(0,.225,0),lift(tip),lift(right)]);
    }
  }
  function parasol(x,c,sail){
    tile(x+.31,.23,.24,3.5,3.5,0x544e42);
    box(x,.19,0,.36,.56,.36,iron);
    box(x,.75,0,1.23,.09,1.23,base,rim);
    for(const s of [-1,1])seat(x,s*1.12,1.67,.45,.47);
    if(sail){
      // The high corners pull diagonally across the court. Scallop
      // each edge inwards and sew a contrasting hem under the cloth.
      const centre=P(x,2.47,0),edge=[];
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        const a=x+u*1.88,b=v*1.88,y=u===v?2.71:2.23;
        box(a,.19,b,.12,y-.19,.12,base);
        edge.push(P(a,y,b),P(x+.81*(u-v),2.37,.81*(u+v)));
      }
      for(let i=0;i<8;i++){
        const a=edge[i],b=edge[(i+1)%8];
        layer.face(i===1||i===2||i===5||i===6?cream:c,[a,b,centre]);
        layer.face(base,[a,b,[b[0],b[1]-.11,b[2]],[a[0],a[1]-.11,a[2]]]);
      }
      return;
    }
    tile(x,.855,0,.29,.29,iron);
    box(x,.84,0,.12,1.87,.12,iron);
    const edge=(i,y=2.29,r=2.1)=>P(x+r*Math.cos(i*Math.PI/4),y,r*Math.sin(i*Math.PI/4));
    const peak=P(x,2.71,0);
    for(let i=0;i<8;i++){
      const j=i+1,a=edge(i),b=edge(j),u=edge(i,2.63,.4),v=edge(j,2.63,.4);
      layer.face(i%2?cream:c,[a,b,v,u]);
      layer.face(base,[u,v,peak]);
      // Alternating drops give the canvas valance a shallow zigzag.
      layer.face(i%2?cream:c,[a,b,edge(j,j%2?2.09:2.17),edge(i,i%2?2.09:2.17)]);
    }
  }
  function parked(x,paint,model){
    tile(x+.12,.22,.12,2.23,4.92,0x252929);
    box(x,.15,0,1.68,.29,4.2,0x1f2224);
    box(x,.44,0,1.92,.58,4.61,paint);
    // Raked windshield, a shorter rear slope and a coloured roof panel.
    const corners=(y,w,a,b)=>[P(x-w,y,a),P(x+w,y,a),P(x+w,y,b),P(x-w,y,b)];
    // A long estate roof, a short two-door coupe and a saloon share
    // the same wheelbase and parking envelope.
    const rear=model===0?-2.13:model===1?-1.43:-1.68;
    const back=model===0?-1.94:model===1?-.68:-1.17;
    const height=model===1?1.46:1.6;
    const sill=corners(1.02,.88,rear,1.44),roof=corners(height,.74,back,.76);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      layer.face(i%2?0x24343b:0x415564,[sill[i],sill[j],roof[j],roof[i]],-4);
    }
    layer.face(model===1?iron:paint,roof);
    for(const s of [-1,1]){
      // Follow the inward rake of the glass with the centre pillar.
      const low=x+s*.89,high=x+s*.75;
      layer.face(paint,[P(low,1.02,-.35),P(low,1.02,-.19),P(high,height,-.19),P(high,height,-.35)]);
      tile(x+s*.66,1.05,2.14,.45,.23,cream);
      panel(x+s*.66,.76,2.32,.47,.19,cream);
      panel(x+s*.66,.76,-2.32,.47,.19,0xa42722);
      const edge=x+s*.984;
      for(const u of model===1?[-.13]:[-1.17,-.13])
        layer.face(rim,[P(edge,.91,u),P(edge,.91,u+.27),P(edge,.97,u+.27),P(edge,.97,u)]);
      for(const axle of [-1.44,1.44]){
        const a=x+s*.97;
        const tire=0x191b1d,left=P(a,.42,axle-.33),right=P(a,.42,axle+.33);
        const heel=P(a,.15,axle-.17),toe=P(a,.15,axle+.17);
        layer.face(tire,[heel,toe,right,left]);
        layer.face(tire,[left,right,P(a,.7,axle+.15),P(a,.7,axle-.15)]);
        layer.face(tire,[heel,left,P(x+s*.81,.42,axle-.33),P(x+s*.81,.15,axle-.17)]);
        layer.face(tire,[toe,right,P(x+s*.81,.42,axle+.33),P(x+s*.81,.15,axle+.17)]);
        layer.face(rim,[P(a+s*.015,.23,axle),P(a+s*.015,.41,axle+.18),
          P(a+s*.015,.59,axle),P(a+s*.015,.41,axle-.18)]);
      }
    }
    panel(x,.55,2.32,.94,.25,iron);
    panel(x,.56,-2.32,.48,.16,rim);
  }
  if(front){
    tile(0,.14,0,10,10,base,shell);
    mosaic();
    for(const s of [-1,1]){
      tile(s*18,.15,0,23,8,rim,shell);
      tile(s*18,.19,0,22,7,pavers[(key>>2)%3],shell);
      directory(s*28,2.65);
      for(const t of [-1,1]){
        tile(s*18,.224,t*3.17,21.7,.52,base);
        // Harbour pennants, snow peaks and glazed lozenges. Use the
        // border's spare triangles for the four-post shade canopies.
        const count=style===2?5:7;
        for(let i=0;i<count;i++){
          const a=s*(18+21*((i+.5)/count-.5)),z=t*3.17;
          const mark=(u,v)=>P(a+s*u,.25,z+t*v);
          const c=i%2?accent:cream;
          if(style===0)layer.face(c,[mark(-1,-.21),mark(-1,.21),mark(1,0)]);
          else if(style===1)layer.face(c,[mark(-.94,.2),mark(0,-.21),mark(.94,.2)]);
          else layer.face(c,[mark(-.85,0),mark(0,-.21),mark(.85,0),mark(0,.21)]);
        }
      }
      if(style===2||key%3===1){
        for(let i=0;i<3;i++)parasol(s*(11+i*6),i===1?base:shade,style===2&&i===key%3);
      }else{
        bed(s*18,-1.7,20,.19);
        for(const x of [12,18,24])seat(s*x,1.4,3.5,.72,.43,true);
        if(key%5!==2)shelter(s*18);
      }
    }
  }else{
    tile(0,.15,0,34,7,0x475054,shell);
    for(let i=-5;i<=5;i++)tile(i*3.1,.19,0,.13,5.5,rim);
    for(let i=0;i<10;i++){
      const x=(i-4.5)*3.1;
      if((key+7*i)%11<5)parked(x,cars[(key+i)%cars.length],(key+5*i)%3);
      box(x,.15,-2.66,1.83,.17,.28,iron);
      for(const side of [-1,1])tile(x+side*.62,.341,-2.66,.29,.28,accent);
    }
    for(const s of [-1,1]){
      bed(s*24,0,10);
      // Small metal payment stations separated from the end spaces.
      const x=s*16.27;
      box(x,.15,-2.48,.79,1.68,.59,base,rim);
      panel(x,1.15,-2.16,.57,.47,iron);
      panel(x,1.28,-2.13,.42,.24,0x7bacae);
      panel(x,.92,-2.16,.36,.12,accent);
      panel(x,.49,-2.16,.5,.19,iron);
    }
  }
}

// Set the east and west gardens between the piers and street trees.
// A channel of blue tiles runs down each pool, with cedar footbridges.
function garden(layer,trim,b,side,style,key){
  if(b.w>31)return;
  const {rim,base,accent,green}=schemes[style];
  const x=Math.max(34,b.w+5);
  const P=(u,y,z)=>[b.x+side*(x+z),b.bottom+y,b.z-side*u];
  const half=Math.min(18,b.d-1);
  for(const s of [-1,1]){
    const mid=s*(half+4)/2,w=half-4;
    layer.solid(P,mid,.09,0,w,.42,4,base,0,rim);
    if(style===2||style===0&&key%2){
      const water=style===2?0x38c5c6:0x46869a;
      layer.solid(P,mid,.51,0,w-.8,.06,3.2,base,0,water);
      // A short slatted bridge spans the channel. End the contrasting
      // waterline tiles at its edge instead of continuing under the deck.
      for(const t of [-1,1]){
        const u=mid+t*(w/2-.5),v=mid+t*.9;
        trim.face(accent,[P(u,.6,-.22),P(v,.6,-.22),P(v,.6,.22),P(u,.6,.22)]);
        trim.face(iron,[P(v,.51,-2.1),P(v,.51,2.1),P(v,.69,2.1),P(v,.69,-2.1)]);
        for(const z of [-1.86,1.86])trim.solid(P,v,.69,z,.14,.72,.14,iron,0,rim);
        trim.solid(P,v,1.41,0,.16,.09,4.06,wood);
      }
      for(let j=0;j<10;j++){
        const z=-2.1+j*.42;
        trim.face(j%2?wood:0x985d34,[P(mid-.9,.69,z),P(mid+.9,.69,z),
          P(mid+.9,.69,z+.39),P(mid-.9,.69,z+.39)]);
      }
    }else{
      for(const j of [-1,0,1]){
        const h=j===0?1.14:.63;
        const a=mid+j*w*.32;
        layer.solid(P,a,.51,0,w*.29,h,3,0x29432c,0,j?green:0x52703d);
        // New growth on the clipped edges follows each step in the hedge.
        for(const t of [-1,1]){
          const low=.51+h,high=low+.23;
          trim.face(0x6d8a42,[P(a-w*.14,low,t*1.5),P(a+w*.14,low,t*1.5),
            P(a+w*.11,high,t*.76),P(a-w*.11,high,t*.76)]);
          trim.face(j?0x657a3d:0x517340,[P(a-w*.11,high,t*.76),P(a+w*.11,high,t*.76),
            P(a+w*.1,low,t*.44),P(a-w*.1,low,t*.44)]);
        }
      }
    }
  }
}

export function dressLot(layer,b,lot,city,trim=layer){
  if(!lot.core)return;
  const key=b.glassId*17+lot.design;
  for(const s of [-1,1]){
    garden(layer,trim,b,s,city.style,key);
    // Reserve the full 20 m flight lanes. On the deepest lots place the
    // wider public terrace on the side away from the centre boulevard.
    const inside=Math.abs(b.z-city.z+s*60)<1;
    const front=b.d>30?s===Math.sign(b.z-city.z):s===(key%2?1:-1);
    const radius=Math.min(inside?(front?35:36):41,b.d+10);
    if(radius-(front?5:3.5)<b.d+1.6)continue;
    const P=(x,y,z)=>[b.x+s*x,b.bottom+y,b.z+s*(radius+z)];
    court(trim,layer,P,city.style,key,front);
  }
}
