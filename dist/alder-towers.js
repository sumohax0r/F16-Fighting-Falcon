// Port Alder's old exchange faces all four approaches. The dial inlays
// share the clock chamber's collision volume and the tower's draw range.
function clocks(layer,P,y,r,detail){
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
    for(let i=0;i<60;i++)if(i%5){
      const a=i*Math.PI/30;
      detail.face(0x77553b,[polar(a-.009,6.56,.12),polar(a+.009,6.56,.12),
        polar(a+.009,6.12,.12),polar(a-.009,6.12,.12)]);
    }
    // The four Roman quarters sit inside the long indices and behind
    // the hands. Keep them upright from each approach to the exchange.
    for(const [u,v,numeral] of [[0,3.7,'XII'],[3.7,0,'III'],[0,-3.7,'VI'],[-3.7,0,'IX']]){
      const stroke=(lo,hi)=>detail.face(ink,[point(lo-.11,v-.72,.15),point(lo+.11,v-.72,.15),
        point(hi+.11,v+.72,.15),point(hi-.11,v+.72,.15)]);
      const advance=c=>c==='I'?.53:1.18;
      let left=u;
      for(const c of numeral)left-=advance(c)/2;
      for(const c of numeral){
        const mid=left+advance(c)/2;
        if(c==='I')stroke(mid,mid);
        else for(const s of [-1,1])stroke(c==='V'?mid:mid-s*.41,mid+s*.41);
        left+=advance(c);
      }
    }
    layer.face(brass,[polar(0,.57,.29),polar(Math.PI/2,.57,.29),
      polar(Math.PI,.57,.29),polar(-Math.PI/2,.57,.29)]);
    for(const sign of [-1,1]){
      const u=sign*9.25;
      layer.face(0x58988a,[point(u-.54,-9,.06),point(u+.54,-9,.06),
        point(u+.54,9,.06),point(u-.54,9,.06)],-1);
      // Faceted corner bosses are cast into the four dial surrounds.
      for(const t of [-1,1]){
        const rim=[point(5.4*sign,7*t,.04),point(7*sign,5.4*t,.04),
          point(8.6*sign,7*t,.04),point(7*sign,8.6*t,.04)];
        for(let i=0;i<4;i++)detail.face(i%2?brass:0xb67848,
          [rim[i],rim[(i+1)%4],point(7*sign,7*t,.45)]);
      }
    }
  }
}

// A folded brass compass set in dark enamel marks the exchange and the
// shipping offices. The points share a raised hub inside the cornice line.
function compass(detail,point,y){
  const polar=(i,r,out)=>point(r*Math.sin(i*Math.PI/4),y+r*Math.cos(i*Math.PI/4),out);
  const ring=(r,out)=>[0,2,4,6].map(i=>polar(i,r,out));
  detail.face(0xba8654,ring(3.78,.03));
  detail.face(0x15363e,ring(3.52,.06));
  const hub=point(0,y,.2);
  for(let i=0;i<8;i++){
    const tip=polar(i,i%2?2.16:3.32,.07);
    detail.face(i%2?0x80bcaa:0xffdf91,[hub,polar(i-.5,.94,.07),tip]);
    detail.face(i%2?0x42766e:0xb77939,[hub,tip,polar(i+.5,.94,.07)]);
  }
}

// The mill windows have segmental brick heads. The narrow inner ring
// turns back into the glazing, making the masonry read in profile too.
function arches(detail,point,span,bays,top,variant,brick,stone,metal){
  const width=span*2/bays,n=7+variant*2;
  const spring=top-2.24-.56*variant;
  for(let i=0;i<bays;i++){
    const left=width*i-span+(i?1.14:2.49);
    const right=width*(i+1)-span-(i===bays-1?2.49:1.14);
    const mid=(left+right)/2,r=(right-left)/2;
    const hub=point(mid,spring,.11);
    function section(j){
      const a=(j/n-.5)*Math.PI,dx=Math.sin(a),dy=Math.cos(a);
      const y=spring+dy*(top-spring-.24);
      return [point(mid+r*dx,y,.48),
        point(mid+(r-.45)*dx,y-.48*dy,.53),point(mid+(r-.45)*dx,y-.48*dy,.04)];
    }
    let a=section(0);
    const rim=[a[0]];
    for(let j=1;j<=n;j++){
      const b=section(j);
      rim.push(b[0]);
      detail.face(j*2===n+1?stone:j%2?0xb88d6e:0xc69f79,[a[0],b[0],b[1],a[1]]);
      detail.face(0x673b30,[a[1],b[1],b[2],a[2]]);
      if(j%2===0){
        const tip=t=>point(mid+(r-.45)*Math.sin(t),spring+(top-spring-.72)*Math.cos(t),.12);
        const angle=(j/n-.5)*Math.PI;
        detail.face(metal,[hub,tip(angle-.03),tip(angle+.03)]);
      }
      a=b;
    }
    // Fan the flat brickwork from the two top corners. Pair adjacent
    // triangles and leave one quad spanning the central keystone.
    const half=(n-1)/2;
    function fan(u,start,dir){
      const corner=point(u,top,.48);
      for(let j=0;j<half;j+=2){
        const k=start+dir*j;
        const face=[corner,rim[k],rim[k+dir]];
        if(j+1<half)face.push(rim[k+2*dir]);
        detail.face(brick,face);
      }
      return corner;
    }
    const l=fan(left,0,1),rTop=fan(right,n,-1);
    detail.face(brick,[l,rTop,rim[half+1],rim[half]]);
    detail.face(metal,[point(left,spring-.19,.14),point(right,spring-.19,.14),
      point(right,spring,.14),point(left,spring,.14)]);
  }
}

export function alderTower(layer,b,city,design,detail=layer){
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
  const interval=[38,91.2,60.8,76][design];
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
    const point=(u,t,out)=>front?P(u,t,side*(d+out)):P(side*(w+out),t,u);
    const panel=(a,b,y,top,out,col,target=layer,code=0)=>{
      target.face(col,[point(a,y,out),point(b,y,out),point(b,top,out),point(a,top,out)],code);
    };
    arches(detail,point,span,bays,podium-1.6,variant,brick,stone,slate);
    for(let i=1;i<bays;i++){
      const u=span*(2*i/bays-1);
      pier(u,1,2.28,podium-2.6,.54,brick);
      // Splayed stone imposts and recessed, ribbed terracotta spandrels.
      const capital=(v,y,t)=>front?P(u+v,y,side*(d+t)):P(side*(w+t),y,u+v);
      layer.face(stone,[capital(-1.14,podium-2.8,.54),capital(1.14,podium-2.8,.54),
        capital(1.94,podium-1.6,.74),capital(-1.94,podium-1.6,.74)]);
      layer.face(0x643833,[capital(-.52,6.04,.59),capital(.52,6.04,.59),
        capital(.52,podium-2.8,.59),capital(-.52,podium-2.8,.59)],-1);
      if(exchange||design===1||design===2&&front||design===3&&!front){
        pier(u,podium+.52,exchange?2.1:1.24,h-podium-2.12,.48,trim);
        // Fold the narrow arrises to catch a moving highlight. Keep them
        // behind the mechanical belts and stepped crown ornament.
        const y=podium+.52,top=h-1.6;
        for(const s of [-1,1]){
          const v=u+s*(exchange?.86:.45);
          detail.face(s===1?bronze:steel,[point(v,y,.48),point(u,y,.61),
            point(u,top,.61),point(v,top,.48)]);
        }
      }
    }
    pier(0,4.58,11.5,.52,.86,copper);
    panel(-5.75,5.75,4.58,4.77,.89,bronze);
    for(const sign of [-1,1]){
      const u=sign*(bays%2?2.15:3.23);
      panel(u-1.95,u+1.95,1,4.58,.14,bronze);
      panel(u-1.75,u+1.75,3.8,4.43,.19,glass,layer,-4);
      for(const j of [-1,1]){
        const centre=u+j*.91;
        panel(centre-.82,centre+.82,1.22,3.61,.19,slate,layer,-4);
        panel(u+j*.2-.07,u+j*.2+.07,1.85,2.7,.25,stone);
        panel(centre-.8,centre+.8,1.26,1.62,.22,steel,detail);
      }
    }
    if(exchange||design===1){
      // The exchange reserves its full-height pier for the clock base.
      // Its medallion sits on the setback, clear of the flight corridor.
      if(exchange){
        const plinth=(u,y,out)=>front?P(u,y,side*(22+out)):P(side*(18+out),y,u);
        compass(detail,plinth,h+4);
      }else compass(detail,(u,y,out)=>point(u,y,.68+out),h-8.7);
      for(let i=-2;i<=2;i++){
        const rise=19-6*Math.abs(i);
        // Recess the backing by the thickness of the enamel. A wing
        // clipped by the ornament must still meet the surveyed pier line.
        pier(i*2.6,h-rise-1.6,2.38,rise,i?.62:.68,i%2?bronze:stone);
        if(!i)continue;
        const u=i*2.6,t=h-rise-1.6;
        for(const s of [-1,1])detail.face(s===1?copper:slate,[
          point(u,t+.6,.68),point(u+s*.79,t+2.12,.68),
          point(u+s*.79,h-1.6,.68),point(u,h-1.6,.68)]);
      }
    }
    for(let y=interval;y<h-15;y+=interval){
      // A row of copper brackets supports each projecting service floor.
      for(let j=0;j<bays;j++){
        const u=span*((2*j+1)/bays-1);
        panel(u-.42,u+.42,y,y+2.3,.76,exchange?bronze:trim,detail);
        detail.face(steel,[point(u-.42,y,.76),point(u+.42,y,.76),
          point(u+.26,y-1.32,.07),point(u-.26,y-1.32,.07)]);
        // The converted mills expose their zigzag steel trusses across
        // the louvres. Keep both ends tucked under the bracket plates.
        if(!exchange&&design!==1&&j+1<bays){
          const a=u+.38,b=u+2*span/bays-.38;
          const low=y+.08,high=y+1.88;
          const l=j%2?low:high,r=j%2?high:low;
          detail.face(trim,[point(a,l,.75),point(b,r,.75),
            point(b,r+.34,.75),point(a,l+.34,.75)]);
        }
      }
    }
  }
  for(const s of [-1,1])for(const t of [-1,1])
    block(s*(w-.93),1,t*(d-.93),3.12,h-2.58,3.12,trim);
  for(let y=interval;y<h-15;y+=interval){
    band(y,2.3,.72,slate,steel,-1);
    band(y+2.3,.52,.9,exchange?copper:trim);
  }
  band(h-1.6,1.12,.77,trim);
  band(h-.48,.48,.9,exchange?bronze:steel,0x484d4c);

  // Folded flashing and a dark perimeter gutter leave the roof deck
  // exposed. A mitre at each corner avoids overlapping coplanar quads.
  for(const side of [-1,1])for(const front of [true,false]){
    const edge=(s,lift,out)=>front?P(s*(w+out),h+lift,side*(d+out)):
      P(side*(w+out),h+lift,s*(d+out));
    detail.face(0x272f32,[edge(-1,.045,-.49),edge(1,.045,-.49),edge(1,.045,.39),edge(-1,.045,.39)]);
    detail.face(exchange?bronze:steel,[edge(-1,.22,.39),edge(1,.22,.39),edge(1,.22,.9),edge(-1,.22,.9)]);
    for(const out of [.39,.9])
      detail.face(trim,[edge(-1,0,out),edge(1,0,out),edge(1,.22,out),edge(-1,.22,out)]);
  }
  // Banks of roof lights survive on the older conversions. Others carry
  // low solar racks along one edge. Keep a maintenance aisle at each end.
  for(const s of [-1,1]){
    const solar=!exchange&&variant!==0&&s===1;
    if(s===-1&&variant===2&&!exchange)continue;
    const a=.755*w+.68,b=w-1.53,n=Math.floor(.26*d);
    const step=d*1.45/n;
    for(let i=0;i<n;i++){
      const v=(i-n*.5)*step;
      const corner=(u,t,y)=>P(s*u,h+y,v+t);
      const A=corner(a,.18,.12),B=corner(b,.18,.12);
      const C=corner(b,step-.18,.51),D=corner(a,step-.18,.51);
      detail.face(solar?0x243d53:0x60818b,[A,B,C,D],solar?-5:-4);
      const lowA=corner(a,.18,0),lowB=corner(b,.18,0);
      const lowC=corner(b,step-.18,0),lowD=corner(a,step-.18,0);
      detail.face(steel,[lowD,lowC,C,D]);
      detail.face(slate,[lowA,lowB,B,A]);
      detail.face(trim,[lowA,lowD,D,A]);
      detail.face(trim,[lowB,lowC,C,B]);
    }
  }

  // Recessed transoms divide the stepped copper lanterns. Only place
  // them on the exposed elevations of adjacent stairheads.
  function lantern(u,y,width,height,depth,ends=true){
    for(const side of [-1,1])for(const front of [true,false]){
      if(!front&&!ends)continue;
      const window=(a,t,out)=>front?P(u+a,y+t,side*(depth/2+out)):
        P(u+side*(width/2+out),y+t,a);
      const span=(front?width:depth)-1.4;
      const n=Math.max(1,Math.round(span/4.4)),step=span/n;
      const sill=height-Math.min(3.7,.84*height),head=height-.5;
      for(let i=0;i<n;i++){
        const a=-span*.5+step*i+.17,b=a+step-.34;
        detail.face(glass,[window(a,sill,.08),window(b,sill,.08),
          window(b,head,.08),window(a,head,.08)],-4);
      }
      detail.face(bronze,[window(-span*.5,sill-.21,.18),window(span*.5,sill-.21,.18),
        window(span*.5,sill,.18),window(-span*.5,sill,.18)]);
    }
  }

  // Setbacks, plant and signal lights are separate projectile targets
  // above the rectangular eaves, all destroyed with the same building.
  if(exchange){
    block(0,h,0,36,8,44,slate,copper,-1);
    block(0,h+8,0,29,7,32,stone,bronze,-2);
    lantern(0,h+8,29,7,32);
    block(0,h+15,0,22,18,22,slate);
    clocks(layer,P,h+24,11,detail);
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
      // Steel ties wrap the old brick shaft, with an inspection ladder
      // on the sheltered face. Neither crosses the throat of the flue.
      const ring=[[-1.86,-2.36],[1.86,-2.36],[1.86,2.36],[-1.86,2.36]];
      for(let t=h+8;t<y-.5;t+=3.2){
        const corner=(i,r)=>P(u+ring[i%4][0],t+r,ring[i%4][1]);
        for(let i=0;i<4;i++)detail.face(slate,[corner(i,0),corner(i+1,0),
          corner(i+1,.25),corner(i,.25)]);
        for(const a of [-.52,.52])detail.face(steel,[P(u+a,t,2.36),P(u+a,t,2.51),
          P(u+a,t+.25,2.51),P(u+a,t+.25,2.36)]);
      }
      for(const i of [-1,1]){
        const x=u+i*.52;
        detail.face(steel,[P(x-.07,h+7,2.51),P(x+.07,h+7,2.51),P(x+.07,y,2.51),P(x-.07,y,2.51)]);
      }
      for(let t=h+7.45;t<y-.1;t+=.43)detail.face(steel,[P(u-.52,t,2.54),P(u+.52,t,2.54),
        P(u+.52,t+.09,2.54),P(u-.52,t+.09,2.54)]);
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
      lantern(0,h+i*rise,width,rise-.7,depth);
    }
    if(design===1)block(0,h+tiers*rise,0,2,17,2,copper);
  }else{
    // Offset shoulders face the harbour, with a ribbed stairhead.
    for(let i=-1;i<=1;i++){
      const height=8+(i+1)*(4+variant*2);
      block(i*w*.46,h,0,w*.46,height,d*1.24,slate,steel,-2);
      block(i*w*.46,h+height,0,w*.46,1.45,d*1.24,copper);
      lantern(i*w*.46,h,w*.46,height,d*1.24,false);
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
