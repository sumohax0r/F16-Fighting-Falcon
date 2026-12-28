// Port Alder's old exchange faces all four approaches. The dial inlays
// share the clock chamber's collision volume and the tower's draw range.
function clocks(layer,P,y,r){
  for(const s of [-1,1])for(const alongX of [true,false]){
    const point=(u,v,offset)=>alongX?P(s*u,y+v,s*(r+offset)):P(s*(r+offset),y+v,-s*u);
    const polar=(a,len,offset)=>point(Math.sin(a)*len,Math.cos(a)*len,offset);
    const brass=0xe6b263,ink=0x172b32;
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
      // A cast bezel slopes back into the case. Four raised keystones
      // pick out the quarters even when the minute marks disappear.
      layer.face(i%6===0?brass:0xa26b43,[polar(a,8,0),polar(b,8,0),
        polar(b,7.45,.08),polar(a,7.45,.08)]);
      layer.face(brass,[polar(a,7.45,.08),polar(b,7.45,.08),polar(b,6.8,.08),polar(a,6.8,.08)]);
      layer.face(0xffedbd,[point(0,0,.08),polar(a,6.8,.08),polar(b,6.8,.08)]);
      if(i%2===0){
        const inner=i%6===0?4.7:5.5;
        layer.face(ink,[polar(a-.044,6.5,.16),polar(a+.044,6.5,.16),
          polar(a+.044,inner,.16),polar(a-.044,inner,.16)]);
      }
    }
    for(const [angle,len] of [[-1,4.4],[1.05,6]])
      layer.face(ink,[polar(angle-1.57,.5,.22),polar(angle,len,.22),
        polar(angle+1.57,.5,.22),polar(angle,-1,.22)]);
    layer.face(brass,[polar(0,.57,.29),polar(Math.PI/2,.57,.29),
      polar(Math.PI,.57,.29),polar(-Math.PI/2,.57,.29)]);
    for(const sign of [-1,1]){
      const u=sign*9.25;
      layer.face(0x58988a,[point(u-.54,-9,.06),point(u+.54,-9,.06),
        point(u+.54,9,.06),point(u-.54,9,.06)],-1);
    }
  }
}

export function alderTower(layer,b,city,design){
  const {x,z,w,d,bottom,eaves,glassId}=b,h=eaves-bottom;
  const P=(u,y,v)=>[x+u,bottom+y,z+v];
  const block=(u,y,v,width,height,depth,color,top=color,wall=0)=>{
    layer.solid(P,u,y,v,width,height,depth,color,wall,top);
    if(y>=h)(b.crown??=[]).push({x:x+u,z:z+v,w:width/2,d:depth/2,
      dx:1,dz:0,bottom:bottom+y,eaves:bottom+y+height,rise:0});
  };
  const band=(y,height,out,color,top=color,wall=0)=>
    block(0,y,0,2*(w+out),height,2*(d+out),color,top,wall);
  const stone=0xe1d6bb,slate=0x253943,steel=0x869194,copper=0x58988a,bronze=0xb27549;
  const variant=(glassId+Math.round(h/3.8))%3;
  const exchange=h>375;
  const brick=[0x914f3c,0x814639,0xa8654c][variant];
  const trim=exchange?stone:[steel,stone,bronze,copper][design];
  const glass=[0x497a91,0x769498,0x3c5f68,0x4e847e][design];
  const podium=11.4+3.8*variant;
  band(-.2,h-1.38,0,glass,slate,glassId*4+design+1);

  // Brick piers frame the original warehouse windows. Continue selected
  // bays as projecting flutes, with a stepped fan above the central bays.
  band(0,1,.68,steel);
  band(5.2,.84,.46,brick);
  band(podium-1.6,1.6,.74,brick);
  band(podium,.52,.9,stone);
  for(const side of [-1,1])for(const front of [true,false]){
    const span=front?w:d;
    const pier=(u,y,width,height,out,color)=>{
      if(front)block(u,y,side*d,width,height,out*2,color);
      else block(side*w,y,u,out*2,height,width,color);
    };
    const bays=Math.round(span/6);
    // Bond the copper canopy to the projecting pier line. A central
    // pier splits even bay counts into a pair of glazed vestibules.
    const panel=(a,b,y,top,out,col)=>{
      const point=(u,t)=>front?P(u,t,side*(d+out)):P(side*(w+out),t,u);
      layer.face(col,[point(a,y),point(b,y),point(b,top),point(a,top)]);
    };
    for(let i=1;i<bays;i++){
      const u=span*(2*i/bays-1);
      pier(u,1,2.28,podium-2.6,.54,brick);
      // Splayed stone imposts and recessed, ribbed terracotta spandrels.
      const capital=(v,y,t)=>front?P(u+v,y,side*(d+t)):P(side*(w+t),y,u+v);
      layer.face(stone,[capital(-1.14,podium-2.8,.54),capital(1.14,podium-2.8,.54),
        capital(1.94,podium-1.6,.74),capital(-1.94,podium-1.6,.74)]);
      layer.face(0x643833,[capital(-.52,6.04,.59),capital(.52,6.04,.59),
        capital(.52,podium-2.8,.59),capital(-.52,podium-2.8,.59)],-1);
      if(exchange||design===1||design===2&&front||design===3&&!front)
        pier(u,podium+.52,exchange?2.1:1.24,h-podium-2.12,.48,trim);
    }
    pier(0,4.58,11.5,.52,.86,copper);
    panel(-5.75,5.75,4.58,4.77,.89,bronze);
    for(const sign of [-1,1]){
      const u=sign*(bays%2?2.15:3.23);
      panel(u-1.95,u+1.95,1,4.58,.14,bronze);
      panel(u-1.75,u+1.75,3.8,4.43,.19,glass);
      for(const j of [-1,1]){
        const centre=u+j*.91;
        panel(centre-.82,centre+.82,1.22,3.61,.19,slate);
        panel(u+j*.2-.07,u+j*.2+.07,1.85,2.7,.25,stone);
      }
    }
    if(exchange||design===1){
      for(let i=-2;i<=2;i++){
        const rise=19-6*Math.abs(i);
        pier(i*2.6,h-rise-1.6,2.38,rise,.68,i%2?bronze:stone);
      }
    }
  }
  for(const s of [-1,1])for(const t of [-1,1])
    block(s*(w-.93),1,t*(d-.93),3.12,h-2.58,3.12,trim);
  const interval=[38,91.2,60.8,76][design];
  for(let y=interval;y<h-15;y+=interval){
    band(y,2.3,.72,slate,steel,-1);
    band(y+2.3,.52,.9,exchange?copper:trim);
  }
  band(h-1.6,1.12,.77,trim);
  band(h-.48,.48,.9,exchange?bronze:steel,0x484d4c);

  // Setbacks, plant and signal lights are separate projectile targets
  // above the rectangular eaves, all destroyed with the same building.
  if(exchange){
    block(0,h,0,36,8,44,slate,copper,-1);
    block(0,h+8,0,29,7,32,stone,bronze,-2);
    block(0,h+15,0,22,18,22,slate);
    clocks(layer,P,h+24,11);
    block(0,h+33,0,24,2,24,bronze,copper);
    for(let i=0;i<4;i++)block(0,h+35+i*3,0,20-4*i,3,20-4*i,copper,0x76afa0,-2);
    block(0,h+47,0,6,6,6,0xf3c474,bronze);
    block(0,h+53,0,8,1,8,slate,copper);
    block(0,h+54,0,1.4,16,1.4,stone);
    block(0,h+70,0,1.5,1.5,1.5,0xff4836,0xff4836,-3);
  }else if(design===0){
    // Two narrow boiler stacks on a ribbed mechanical penthouse.
    block(0,h,0,1.35*w,7,1.1*d,slate,steel,-1);
    for(const s of [-1,1]){
      const height=9+variant*5;
      block(s*w*.37,h+7,0,3.6,height,4.6,brick);
      // The coping surrounds a real open throat. A shot down the
      // centre strikes the dark flue floor below the four cap stones.
      const u=s*w*.37,y=h+7+height;
      for(const t of [-1,1]){
        block(u,y,t*2.15,4.2,1.2,.9,stone);
        block(u+t*1.65,y,0,.9,1.2,3.4,stone);
      }
      block(u,y-.12,0,2.4,.13,3.4,0x201f20);
    }
  }else if(design===1||design===2){
    const tiers=design===1?5:3;
    const rise=4.2+variant*1.5;
    for(let i=0;i<tiers;i++){
      const width=w*(1.45-.26*i),depth=d*(1.38-.23*i);
      block(0,h+i*rise,0,width,rise-.7,depth,design===1?stone:slate,steel,-2);
      block(0,h+(i+1)*rise-.7,0,width+.8,.7,depth+.8,bronze,copper);
    }
    if(design===1)block(0,h+tiers*rise,0,2,17,2,copper);
  }else{
    // Offset shoulders face the harbour, with a ribbed stairhead.
    for(let i=-1;i<=1;i++){
      const height=8+(i+1)*(4+variant*2);
      block(i*w*.46,h,0,w*.46,height,d*1.24,slate,steel,-2);
      block(i*w*.46,h+height,0,w*.46,1.45,d*1.24,copper);
    }
  }
  // North-light monitor opposite the ventilator bank. The raised
  // curb, glazed clerestory and metal flashing each intercept strikes.
  const v=-.82*d;
  block(0,h,v,16,1.1,4.2,brick,stone);
  block(0,h+1.1,v,15,1.9,3.4,glass,steel,-2);
  block(0,h+3,v,15.8,.36,4,copper);
  for(const u of [-6,-3,0,3,6])
    block(u,h+1.1,v,.24,1.9,3.65,steel);
  for(let i=-1;i<=1;i++){
    block(i*6,h,.83*d,4.6,1.8,3.6,steel,0xbabbb3,-1);
    block(i*6,h+1.8,.83*d,2.7,.21,2.7,slate);
    // Swept blades beneath a fixed safety cross on the exhaust grille.
    const hub=(a,r)=>P(i*6+r*Math.cos(a),h+2.04,.83*d+r*Math.sin(a));
    for(let j=0;j<6;j++){
      const a=j*Math.PI/3;
      layer.face(steel,[hub(a,.16),hub(a+.23,1.2),hub(a+.84,1.2),hub(a+.51,.16)]);
    }
    for(const axis of [true,false])
      layer.solid(P,i*6,h+2.01,.83*d,axis?2.7:.15,.12,axis?.15:2.7,0xbabbb3);
  }
}
