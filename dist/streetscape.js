// A public terrace and a service court on opposite sides of each tower.
// Coordinates are local to the court. The tree rows are at x = ±41 m.
const schemes=[
  {rim:0xbab6a5,base:0x384c55,accent:0xe5aa54,shade:0xbd4932,green:0x617c44},
  {rim:0xb9baba,base:0x343e48,accent:0x89bbcb,shade:0xa72e31,green:0x385442},
  {rim:0xffe3b8,base:0x237882,accent:0xffb53a,shade:0xf35645,green:0x749642}
];
const cream=0xfff0d2,wood=0xad7145,iron=0x333a3b;
const cars=[0xdcdaca,0x334955,0xad392a,0x838e98,0x383839,0xecac38];

function court(layer,P,style,key,front){
  const {rim,base,accent,shade,green}=schemes[style];
  const box=(x,y,z,w,h,d,c,top=c)=>layer.solid(P,x,y,z,w,h,d,c,0,top);
  function tile(x,y,z,w,d,c){
    const a=x-w/2,b=x+w/2,u=z-d/2,v=z+d/2;
    layer.face(c,[P(a,y,u),P(b,y,u),P(b,y,v),P(a,y,v)]);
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
    box(x,y,z,w,.49,3.2,base,rim);
    box(x,y+.49,z,w-3,.61,2.55,0x31482d,green);
    for(const s of [-1,1]){
      const end=x+s*(w/2-.77);
      box(end,y+.49,z,1.14,.1,2.9,wood);
      for(const k of [-1,1])tile(end+k*.19,y+.61,z,.04,2.9,iron);
      // Dark soil reveal between clipped foliage and the granite lip.
      tile(x,y+.51,z+s*1.35,w-2.8,.15,0x453931);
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
  function parasol(x,c){
    tile(x+.31,.23,.24,3.5,3.5,0x544e42);
    box(x,.19,0,.36,.56,.36,iron);
    box(x,.75,0,1.23,.09,1.23,base,rim);
    tile(x,.855,0,.29,.29,iron);
    for(const s of [-1,1])seat(x,s*1.12,1.67,.45,.47);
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
  function parked(x,paint){
    tile(x+.12,.22,.12,2.23,4.92,0x252929);
    box(x,.15,0,1.68,.29,4.2,0x1f2224);
    box(x,.44,0,1.92,.58,4.61,paint);
    // Raked windshield, a shorter rear slope and a coloured roof panel.
    const corners=(y,w,a,b)=>[P(x-w,y,a),P(x+w,y,a),P(x+w,y,b),P(x-w,y,b)];
    const sill=corners(1.02,.88,-1.68,1.44),roof=corners(1.6,.74,-1.17,.76);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      layer.face(i%2?0x24343b:0x415564,[sill[i],sill[j],roof[j],roof[i]]);
    }
    layer.face(paint,roof);
    for(const s of [-1,1]){
      // Follow the inward rake of the glass with the centre pillar.
      const low=x+s*.89,high=x+s*.75;
      layer.face(paint,[P(low,1.02,-.35),P(low,1.02,-.19),P(high,1.6,-.19),P(high,1.6,-.35)]);
      tile(x+s*.66,1.05,2.14,.45,.23,cream);
      panel(x+s*.66,.76,-2.32,.47,.19,0xa42722);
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
    tile(0,.14,0,10,10,base);
    mosaic();
    for(const s of [-1,1]){
      tile(s*18,.15,0,23,8,rim);
      tile(s*18,.19,0,22,7,style===2?0xc29362:0x83796b);
      if(style===2||key%3===1){
        for(let i=0;i<3;i++)parasol(s*(11+i*6),i===1?base:shade);
      }else{
        bed(s*18,-1.7,20,.19);
        for(const x of [12,18,24])seat(s*x,1.4,3.5,.72,.43,true);
      }
    }
  }else{
    tile(0,.15,0,34,7,0x475054);
    for(let i=-5;i<=5;i++)tile(i*3.1,.19,0,.13,5.5,rim);
    for(let i=0;i<10;i++){
      if((key+7*i)%11<5)parked((i-4.5)*3.1,cars[(key+i)%cars.length]);
    }
    for(const s of [-1,1])bed(s*24,0,10);
  }
}

// Set the east and west gardens between the piers and street trees.
// A channel of blue tiles runs down each pool, with cedar footbridges.
function garden(layer,b,side,style,key){
  if(b.w>31)return;
  const {rim,base,accent,green}=schemes[style];
  const x=Math.max(34,b.w+5);
  const P=(u,y,z)=>[b.x+side*(x+z),b.bottom+y,b.z-side*u];
  const half=Math.min(18,b.d-1);
  for(const s of [-1,1]){
    const mid=s*(half+4)/2,w=half-4;
    layer.solid(P,mid,.09,0,w,.42,4,base,0,rim);
    if(style===2||style===0&&key%2){
      layer.solid(P,mid,.51,0,w-.8,.06,3.2,base,0,style===2?0x38c5c6:0x46869a);
      layer.solid(P,mid,.57,0,w-1,.04,.43,accent);
      layer.solid(P,mid,.51,0,1.8,.19,4.2,wood,-2);
    }else{
      for(const j of [-1,0,1]){
        const h=j===0?1.14:.63;
        layer.solid(P,mid+j*w*.32,.51,0,w*.29,h,3,0x29432c,0,j?green:0x52703d);
      }
    }
  }
}

export function dressLot(layer,b,lot,city){
  if(!lot.core)return;
  const key=b.glassId*17+lot.design;
  for(const s of [-1,1]){
    garden(layer,b,s,city.style,key);
    // Reserve the full 20 m flight lanes. On the deepest lots place the
    // wider public terrace on the side away from the centre boulevard.
    const inside=Math.abs(b.z-city.z+s*60)<1;
    const front=b.d>30?s===Math.sign(b.z-city.z):s===(key%2?1:-1);
    const radius=Math.min(inside?(front?35:36):41,b.d+10);
    if(radius-(front?5:3.5)<b.d+1.6)continue;
    const P=(x,y,z)=>[b.x+s*x,b.bottom+y,b.z+s*(radius+z)];
    court(layer,P,city.style,key,front);
  }
}
