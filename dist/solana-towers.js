// Solana's hotel district. Everything goes into the owning lot's damage
// span, including the open roof decks and their individual shade beams.
const stone=0xfff2d9,sand=0xd5b58c,teak=0xa96540,shade=0x315558;
const lagoon=[0x31bbbc,0x65b7bf,0x30a69a,0x419bbe];
const canvas=[0xc65f49,0x398887,0xd19648,0x47769a];

export function solanaTower(layer,b,city,design,trim=layer){
  const {x,z,w,d,bottom,eaves,glassId}=b,h=eaves-bottom;
  const P=(u,y,v)=>[x+u,bottom+y,z+v];
  const cap=(u,y,v,width,height,depth,rise=0)=>{
    (b.crown??=[]).push({x:x+u,z:z+v,w:width/2,d:depth/2,dx:1,dz:0,
      bottom:bottom+y,eaves:bottom+y+height,rise});
  };
  function block(u,y,v,width,height,depth,color,roof=color,wall=0){
    layer.solid(P,u,y,v,width,height,depth,color,wall,roof);
    if(y>=h)cap(u,y,v,width,height,depth);
  }
  const side=x<city.x?1:-1,phase=(glassId%7)*.9;
  const glass=glassId*4+design+1,cloth=canvas[(glassId+design)%4];
  // Stagger the roof uses along the two avenues. They are tied to the
  // block coordinates, independent of the order of the outlying lots.
  const column=(x-city.x)/120+2.5,row=(z-city.z)/120+1.5;
  const use=h>375?'sail':['pool','garden','plant','pool','court','garden','lounge'][
    (2*column+4*row+2)%7];
  const deck={pool:sand,sail:sand,garden:0xc9b696,plant:0x797f80,court:0xcf9368,lounge:0xb7825d}[use];
  block(0,-.2,0,2*w,h+.2,2*d,lagoon[design],sand,glass);
  block(0,0,0,2*w+.9,1,2*d+.9,sand);
  block(0,h-1.4,0,2*w+1.9,1.4,2*d+1.9,stone,deck);

  // Attached finishes use a single outward face each in the near batch.
  // All wall frames take coordinates along the wall, outwards, then up.
  function panel(point,a,b,low,high,out,color,surface=0){
    trim.face(color,[point(a,out,low),point(b,out,low),point(b,out,high),point(a,out,high)],surface);
  }
  for(const s of [-1,1]){
    const wall=(a,r,y)=>P(a,y,s*(d+r));
    panel(wall,-6.2,6.2,1,5.8,.08,shade);
    // Transom over two pairs of sliding doors, with fluted timber cheeks.
    for(const end of [-1,1]){
      panel(wall,end*3.4,end*6,1,5.55,.17,teak,-2);
      panel(wall,end*3.08,end*3.4,1,5.55,.23,stone);
      panel(wall,end*.07,end*3,4.08,5.35,.16,lagoon[design],-4);
      for(const start of [.07,1.58])
        panel(wall,end*start,end*(start+1.42),1.14,3.91,.18,0x548b95,-4);
      panel(wall,end*.18,end*.28,1.88,2.98,.24,sand);
      panel(wall,end*.09,end*3,2.29,2.44,.21,stone);
    }
    trim.face(stone,[wall(-6.4,0,5.94),wall(6.4,0,5.94),wall(6.4,1.17,5.72),wall(-6.4,1.17,5.72)]);
    panel(wall,-6.4,6.4,5.43,5.72,1.17,cloth);

    // A glazed sunrise over the marquee echoes the sun in the paving.
    // Set the fan between the awning and the first balcony soffit.
    panel(wall,-3.75,3.75,5.96,7.04,.06,shade);
    const fan=(i,r)=>wall(3.6*r*Math.cos(i*Math.PI/7),.11,6+.96*r*Math.sin(i*Math.PI/7));
    for(let i=0;i<7;i++){
      const a=fan(i,.36),c=fan(i+1,.36);
      trim.face(0xffb53a,[fan(0,0),a,c]);
      trim.face(i%2?lagoon[design]:stone,[a,fan(i,1),fan(i+1,1),c]);
    }
  }

  // Offset loggias migrate along the facade a little each floor. Chamfered
  // ends, pale fascias and shaded soffits share the same trapezoid.
  function loggia(turn,sign,mid,span,y,reach){
    // Keep the rail at the old fascia's upper edge for sweep clearance.
    y-=.48;
    const point=(a,r,t)=>turn?P(sign*(w+r),y+t,mid+a):P(mid+a,y+t,sign*(d+r));
    const run=span-reach;
    const edge=(t,inset=0)=>[point(-span+inset,0,t),point(-run,reach-inset,t),
      point(run,reach-inset,t),point(span-inset,0,t)];
    const low=edge(0),high=edge(.29);
    layer.face(sand,low);
    layer.face(stone,high);
    // The windscreen uses the owning facade's damage map. The teak cap
    // folds inward to give the rail a visible top from above.
    function band(a,b,color,code=0){
      for(let i=0;i<3;i++)layer.face(color,[a[i],a[i+1],b[i+1],b[i]],code);
    }
    const lip=edge(1.18),rail=edge(1.31);
    band(low,high,stone);
    band(high,lip,lagoon[design],glass);
    band(lip,rail,teak);
    band(rail,edge(1.31,.19),sand);
    // Fewer, wider bays leave room in the near batch for the fabric.
    const bays=Math.round(2*run/4.95);
    for(let i=1;i<bays;i++){
      const a=run*(2*i/bays-1);
      panel(point,a-.09,a+.09,.29,1.18,reach+.026,stone);
    }
    // Tapered slab brackets sit beneath each suite partition. Leave a
    // passage between the timber screens and the outside rail.
    for(const a of [-run*.48,run*.48]){
      layer.face(teak,[point(a,0,.29),point(a,reach*.62,.29),
        point(a,reach*.62,1.02),point(a,0,1.31)],-1);
      for(const offset of [-.14,.14])layer.face(sand,[point(a+offset,0,-.81),
        point(a+offset,0,0),point(a+offset,reach*.89,0)]);
      layer.face(shade,[point(a-.14,0,-.81),point(a+.14,0,-.81),
        point(a+.14,reach*.89,0),point(a-.14,reach*.89,0)]);
    }

    // Alternate occupied suites. Skip plant floors, the roof fascia and
    // the projecting limestone blades on the two short ends.
    const key=glassId+Math.round(y/3.8)+2*sign+(turn?3:0);
    if(y>h-14||key%5>2||y>42&&(y-42)%57<8)return;
    if(key%5===2){
      // A striped beach towel turns over the rail between two posts.
      // Keep the drape tight to the glass, inside the chamfered ends.
      const a=run*((2*(key%bays)+1)/bays-1),drop=.48+.09*(key%4);
      const linen=(s,t)=>point(a+s*(.61-.05*t),reach+.026-.009*t,1.28-t*(drop+s*.053));
      trim.face(cloth,[point(a-.61,reach,1.31),point(a+.61,reach,1.31),linen(1,0),linen(-1,0)]);
      for(const [lo,hi] of [[0,.66],[.66,.83],[.83,1]])
        trim.face(lo===.66?stone:cloth,[linen(-1,lo),linen(1,lo),linen(1,hi),linen(-1,hi)]);
      return;
    }
    const dir=mid>0?-1:1;
    const spanLimit=Math.min(run*.39,key%5===0?4.6:3.4);
    const a=turn?dir*run*.54:-spanLimit;
    const c=turn?dir*Math.min(run*.92,Math.abs(mid)+.54*d):spanLimit;
    if(Math.abs(c-a)<2)return;
    if(key%5===0){
      // Sew the three drops separately so the centre of the canvas
      // sags between the folding arms. Match the stripes on the hem.
      const r=.86*reach;
      const hem=(i,t)=>point(a+(c-a)*i/3,r,(i===1||i===2?2.49:2.63)-t);
      for(let i=0;i<3;i++){
        const l=a+(c-a)*i/3,t=a+(c-a)*(i+1)/3;
        const stripe=i===1?stone:cloth;
        trim.face(stripe,[hem(i,0),hem(i+1,0),point(t,0,3.42),point(l,0,3.42)]);
        trim.face(stripe,[hem(i,.29),hem(i+1,.29),hem(i+1,0),hem(i,0)]);
      }
      for(const t of [a,c])
        trim.face(sand,[point(t,0,1.86),point(t,r,2.63),point(t,r,2.51),point(t,0,1.74)]);
    }else{
      // Clipped planting inside the guard. The glass hides the outer
      // face of the trough, leaving the slatted back and uneven crown.
      const r=reach-.56,p=reach-.12;
      panel(point,a,c,.29,1.28,r,teak,-2);
      for(const t of [a,c])
        trim.face(teak,[point(t,r,.29),point(t,p,.29),point(t,p,1.28),point(t,r,1.28)]);
      trim.face(0x496442,[point(a,r,1.28),point(c,r,1.28),point(c,p,1.28),point(a,p,1.28)]);
      for(let i=0;i<4;i++){
        const t=(c-a)/4,l=a+i*t;
        trim.face(i%2?0x788f49:0x53744b,[point(l,r,1.28),point(l+t,r,1.28),
          point(l+t*.87,p,1.48+.14*((key+i)%3)),point(l+t*.12,p,1.61)]);
      }
    }
  }
  const stride=[7.6,11.4,7.6,15.2][design];
  for(let y=3.8*Math.ceil((bottom+7)/3.8)-bottom;y<h-3;y+=stride){
    const wave=Math.sin(phase+y*.047);
    for(const s of [-1,1]){
      if(design!==2)loggia(false,s,wave*w*.28*s,w*.69,y,1.55+.34*wave*s);
      if(design!==1)loggia(true,s,-wave*d*.23*s,d*.74,y,1.67-.24*wave*s);
    }
  }
  for(const s of [-1,1]){
    // Vertical limestone blades frame the unshaded bays. Keep the main
    // pane visible between blades even on the narrowest corner lots.
    if(design===1||design===3)for(const k of [-.77,-.61,.61,.77])
      block(s*w,0,k*d,2.1,h-1.4,1.7,stone);
    if(design===2||design===3)for(const k of [-.82,.82])
      block(k*w,0,s*d,2.6,h-1.4,2.2,stone);
    block(s*(w-.68),0,0,2.1,h-1.4,d*.21,design===0?sand:teak,stone,-2);
  }
  for(let y=45.6;y<h-14;y+=57){
    block(0,y,0,2*w+1.1,3.2,2*d+1.1,shade,shade,-1);
    block(0,y+3.2,0,2*w+2.4,.74,2*d+2.4,stone);
  }

  if(use==='sail'){
    // Two wind-filled shells sweep back towards a common beacon mast.
    // Narrow collision slices preserve the air between the curved leeches.
    block(0,h,0,1.68*w,7,1.52*d,shade,stone,-2);
    block(0,h+7,0,2.4,85,2.4,sand);
    block(0,h+92,0,1.4,1.8,1.4,0xff5438,0xff5438,-3);
    for(const s of [-1,1]){
      const height=s>0?78:54;
      function section(t){
        const tip=1-t,bulge=Math.sin(Math.PI*t);
        const width=w*(.73*tip+.19*bulge)+1.45,depth=d*(.58*tip+.12*bulge)+.55;
        const y=h+7+t*height;
        // A folded nose catches sunlight even when the broad faces are dark.
        return [[.9,-depth],[width*.82,-depth*.66],[width,0],
          [width*.82,depth*.66],[.9,depth]].map(([u,v])=>P(s*u,y,v));
      }
      let lower=section(0);
      for(let i=1;i<=16;i++){
        const upper=section(i/16);
        for(let j=0;j<5;j++){
          const k=(j+1)%5;
          layer.face(j===0||j===3?(i%4?0x47aeb9:sand):stone,
            [lower[j],lower[k],upper[k],upper[j]]);
        }
        // Follow the taper and bow of both glazed sails with ribs.
        // Stop before the narrow mast collar where the seams converge.
        if(i<16)for(const face of [-1,1]){
          const edge=face<0?0:4;
          // Fan the ribs out from the mast foot like battens sewn into
          // a sail. The same station belongs to both adjoining panels.
          const rib=(section,f,t)=>{
            const a=section[edge],c=section[edge-face];
            const sweep=f+(1-f)*.57*t*t;
            return [a[0]+sweep*(c[0]-a[0]),a[1],a[2]+sweep*(c[2]-a[2])+face*.065];
          };
          const start=(i-1)/16,end=i/16;
          for(const f of [.06,.29,.55,.83])
            trim.face(f===.06?sand:stone,[rib(lower,f,start),rib(lower,f+.028,start),
              rib(upper,f+.028,end),rib(upper,f,end)]);
          // A two-colour pennant curves up the limestone nose. Tuck its
          // point into the collar instead of crossing the mast.
          const ribbon=(section,t,f)=>{
            const a=section[edge-face],b=section[2],k=.13+.62*t+f*(1-t);
            return [a[0]+k*(b[0]-a[0])+s*.06,a[1],a[2]+k*(b[2]-a[2])];
          };
          for(const [a,c] of [[0,.38],[.38,.49]])
            trim.face(a?0xe7a444:0x197b8a,[ribbon(lower,start,a),ribbon(lower,start,c),
              ribbon(upper,end,c),ribbon(upper,end,a)]);
        }
        const width=Math.abs(lower[2][0]-x);
        cap(s*(width+.9)/2,h+7+(i-1)*height/16,0,width-.9,height/16,2*(z-lower[0][2]));
        lower=upper;
      }
      for(let i=1;i<4;i++)layer.face(stone,[lower[0],lower[i],lower[i+1]]);
    }
    return;
  }

  // Keep each crown inside the original height allowance. The main
  // roofs, screens and courts stay legible after the near batch drops out.
  const tiers=[2,3,4,2][design]+(h>235?2:0);
  const rise=design===1?8:5.7;
  const limit=tiers*rise;
  function gallery(u,v,width,depth,height,color){
    block(u,h,v,width,height,depth,color,color,-2);
    for(const s of [-1,1])for(const turn of [true,false]){
      const window=(a,t,r)=>turn?P(u+s*(width*.5+r),h+t,v+a):P(u+a,h+t,v+s*(depth*.5+r));
      const span=(turn?depth:width)*.5-.53;
      const floors=Math.max(1,Math.floor(height/4)),step=height/floors;
      for(let i=0;i<floors;i++){
        const low=step*i+.64,high=step*(i+1)-.41;
        layer.face(0x44747f,[window(-span,low,.08),window(span,low,.08),
          window(span,high,.08),window(-span,high,.08)],-4);
      }
      const n=Math.max(2,Math.round(span*.68));
      for(let i=1;i<n;i++){
        const a=span*(2*i/n-1);
        trim.face(sand,[window(a-.095,.53,.13),window(a+.095,.53,.13),
          window(a+.095,height-.29,.13),window(a-.095,height-.29,.13)]);
      }
    }
  }
  function gable(u,v,width,depth,base,pitch,color,surface){
    cap(u,h+base,v,width,0,depth,pitch);
    const n=Math.ceil(width/3.7);
    for(const s of [-1,1]){
      const slope=(a,f,lift=0)=>P(u+a*width*.5,h+base+pitch*f+lift,v+s*depth*.5*(1-f));
      layer.face(color,[slope(-1,0),slope(1,0),slope(1,1),slope(-1,1)],surface);
      layer.face(teak,[P(u+s*width*.5,h+base,v-depth*.5),P(u+s*width*.5,h+base,v+depth*.5),
        P(u+s*width*.5,h+base+pitch,v)],-2);
      for(let j=0;j<=n;j++){
        const a=j*2/n-1,lip=.18/width;
        trim.face(sand,[slope(a-lip,0,.08),slope(a+lip,0,.08),
          slope(a+lip,1,.08),slope(a-lip,1,.08)]);
      }
    }
  }
  if(use==='garden'){
    // A tall winter garden with parallel glass ridges, a lower wing
    // and two planted lawns separated by a tiled walk.
    const u=-side*w*.31,v=-d*.35,span=w*1.04;
    const n=design%2?2:3,step=d*.96/n;
    const pitch=Math.min(4.6,step*.39);
    gallery(u,v,span,d*.96,limit-pitch,0x7e6d52);
    for(let i=0;i<n;i++)
      gable(u,v+(i+.5-n/2)*step,span,step,limit-pitch,pitch,0x639794,-4);
    const wing=limit*.43;
    gallery(side*w*.57,-.34*d,.48*w,.81*d,wing,0x98856a);
    block(side*w*.57,h+wing,-.34*d,.49*w,.55,.82*d,teak,0x74854a);
    for(const s of [-1,1]){
      block(s*w*.46,h,d*.55,w*.8,.44,d*.61,0x61814a);
      const count=Math.round(w*.17);
      for(let i=0;i<count;i++){
        const a=s*w*(.18+.56*i/(count-1));
        const z=d*(i%2?.39:.72),r=1.12+.17*((i+design)%4);
        // Large planters with clipped, bevelled crowns.
        block(a,h+.44,z,2*r,.82,2*r,0xb48156,0x6e573e);
        const y=h+1.26;
        const leaf=(j,t,scale)=>P(a+r*scale*Math.sin(j*Math.PI/3),y+t,z+r*scale*Math.cos(j*Math.PI/3));
        for(let j=0;j<6;j++){
          layer.face(j%2?0x4d683e:0x35593b,[leaf(j,0,.68),leaf(j+1,0,.68),
            leaf(j+1,r,.98),leaf(j,r,.98)]);
          layer.face(i%2?0x94a64f:0x789446,[leaf(j,r,.98),leaf(j+1,r,.98),P(a,y+1.46*r,z)]);
        }
        cap(a,y,z,r*1.6,r*1.35,r*1.6);
      }
    }
    return;
  }
  if(use==='plant'){
    // A narrow lift core and a screened cooling yard. Fan openings and
    // their guards sit on the lids, with no hidden ductwork below them.
    const core=-side*w*.56;
    block(core,h,-d*.2,w*.48,limit-.62,d*1.23,0x657176,shade,-2);
    block(core,h+limit-.62,-d*.2,w*.53,.62,d*1.28,0x434849);
    for(const s of [-1,1]){
      block(side*w*.34,h,d*.77*s,w*1.04,4.9,.64,0x9da498,0x475250,-1);
      block(core+s*w*.17,h,d*.43,1.08,limit-.7,1.12,sand);
    }
    const n=d>26?3:2;
    for(let j=0;j<n;j++){
      const v=(j-(n-1)/2)*d*1.34/n;
      const width=w*.85,depth=d*1.11/n;
      block(side*w*.34,h,v,width,4.1,depth,0x849398,0xbdc1bb,-1);
      for(const s of [-1,1]){
        const u=side*w*.34+s*width*.245,r=Math.min(width*.21,depth*.4);
        const fan=(a,f,t)=>P(u+Math.cos(a)*r*f,h+4.1+t,v+Math.sin(a)*r*f);
        for(let k=0;k<10;k++){
          const a=k*Math.PI/5;
          layer.face(0x233532,[fan(0,0,.06),fan(a,1,.06),fan(a+Math.PI/5,1,.06)]);
          trim.face(0x657875,[fan(a,.12,.1),fan(a+.13,.91,.1),
            fan(a+.43,.91,.1),fan(a+.45,.12,.1)]);
        }
        for(const t of [0,Math.PI/2])trim.face(0xbecac2,[fan(t-.038,-1,.18),
          fan(t+.038,-1,.18),fan(t-.038,1,.18),fan(t+.038,1,.18)]);
      }
    }
    return;
  }
  if(use==='court'){
    // A regulation doubles court on the wide southern deck. The taller
    // clubhouse backs onto the north side, clear of the service lines.
    const v=d*.45;
    const club=-side*w*.44;
    gallery(club,-d*.43,w*.72,d*.78,limit-.67,0xbf935b);
    block(club,h+limit-.67,-d*.43,w*.77,.67,d*.82,0x926341,0x5c695b);
    const bar=limit*.47;
    gallery(side*w*.41,-d*.46,w*.78,d*.66,bar,0x657c6a);
    block(side*w*.41,h+bar,-d*.46,w*.8,.57,d*.73,sand,0x7b9767);
    block(0,h,v,34,.27,17,0x417a68);
    const line=(a,b,c,e,lift=.35,color=stone)=>layer.face(color,[
      P(a,h+lift,v+c),P(b,h+lift,v+c),P(b,h+lift,v+e),P(a,h+lift,v+e)]);
    line(-11.89,11.89,-5.49,5.49,.31,0x407493);
    for(const s of [-1,1]){
      line(s*11.89-.06,s*11.89+.06,-5.49,5.49);
      line(s*6.4-.06,s*6.4+.06,-4.12,4.12);
      for(const t of [4.12,5.49])line(-11.89,11.89,s*t-.06,s*t+.06);
      block(0,h+.27,v+s*6.11,.16,1.15,.16,shade);
      block(s*17,h,v,.17,2.7,17,shade,stone,-1);
    }
    line(-6.4,6.4,-.06,.06);
    layer.face(shade,[P(0,h+.27,v-6.03),P(0,h+.27,v+6.03),
      P(0,h+1.31,v+6.03),P(0,h+1.31,v-6.03)],-1);
    trim.face(stone,[P(0,h+1.31,v-6.03),P(0,h+1.31,v+6.03),
      P(0,h+1.4,v+6.03),P(0,h+1.4,v-6.03)]);
    return;
  }
  if(use==='lounge'){
    // A club pavilion under one long terracotta roof. Parasols follow
    // the outside edge of the sunset terrace, facing the water.
    const u=side*w*.12,v=-d*.32,width=1.42*w,depth=.91*d;
    const pitch=Math.min(6.7,limit*.35);
    gallery(u,v,width,depth,limit-pitch,0xb4694a);
    gable(u,v,width+.62,depth+.62,limit-pitch,pitch,design%2?0xb35e43:0x9a4936,-8);
    for(const sign of [-1,1]){
      const eave=(a,b)=>P(u+a,h+limit-pitch,v+b);
      const x=sign*width*.5,z=sign*depth*.5;
      layer.face(teak,[eave(-width*.5,z),eave(width*.5,z),
        eave(width*.5,z+sign*.31),eave(-width*.5,z+sign*.31)]);
      layer.face(teak,[eave(x,-depth*.5-.31),eave(x,depth*.5+.31),
        eave(x+sign*.31,depth*.5+.31),eave(x+sign*.31,-depth*.5-.31)]);
    }
    const count=Math.floor(w*.19);
    for(let i=0;i<count;i++){
      const x=(i+.5-count*.5)*w*1.64/count,z=d*(i%2?.65:.49);
      block(x,h,z,.23,3.68,.23,teak);
      block(x,h+.74,z,2.1,.16,2.1,sand,stone);
      const hem=j=>P(x+2.54*Math.sin(j*Math.PI/4),h+2.9,z+2.54*Math.cos(j*Math.PI/4));
      for(let j=0;j<8;j++)layer.face(j%2?stone:cloth,[hem(j),hem(j+1),P(x,h+3.68,z)]);
      for(const s of [-1,1]){
        const chair=(a,t,b)=>P(x+a,h+t,z+s*b);
        trim.face(teak,[chair(-.58,.46,1.08),chair(.58,.46,1.08),
          chair(.58,.46,1.84),chair(-.58,.46,1.84)]);
        trim.face(cloth,[chair(-.58,0,1.84),chair(.58,0,1.84),
          chair(.58,1.26,1.99),chair(-.58,1.26,1.99)]);
      }
    }
    return;
  }

  // Leave a strip of roof facing the sea for the pool and pergola.
  for(let i=0;i<tiers;i++){
    const t=i/tiers,u=side*t*w*(design===2?.49:.24),y=h+i*rise;
    const width=w*(1.56-1.11*t),depth=d*(1.09-.68*t);
    block(u,y,-d*.26,width,rise,depth,shade,sand,-2);
    block(u,y+rise-.9,-d*.26,width+1.8,.91,depth+1.8,stone);
    // Set-back penthouse galleries have tall glazed bays protected by
    // projecting shade fins. Rotate the closed shutters between tiers.
    for(const s of [-1,1])for(const turn of [false,true]){
      const wall=(a,r,t)=>turn?P(u+s*(width*.5+r),y+t,-d*.26+a):
        P(u+a,y+t,-d*.26+s*(depth*.5+r));
      const length=turn?depth:width;
      const bays=Math.max(2,Math.round(length/4.4)),step=(length-1.2)/bays;
      for(let j=0;j<bays;j++){
        const a=step*(j-bays*.5),c=a+step;
        const closed=(i+j*2+s+glassId)%7===0;
        panel(wall,a+.12,c-.12,.6,rise-1.43,.056,closed?teak:lagoon[design],closed?-1:-4);
        if(j)trim.face(sand,[wall(a,.02,.48),wall(a+.21,.78,.48),
          wall(a+.21,.78,rise-.9),wall(a,.02,rise-.9)]);
      }
      // At deck level terminate the inlay above the pool before the
      // pergola joists meet the fascia on the shallower roofs.
      if(!turn&&s>0&&i===0)panel(wall,-side*w*.76,side*w*.2,rise-.86,rise-.68,.94,teak);
      else panel(wall,-length*.5,length*.5,rise-.86,rise-.68,.94,teak);
    }
    // Flush solar collectors on the uppermost flat roof only.
    if(i===tiers-1){
      const cols=Math.floor(width*.38),rows=Math.floor(depth*.46);
      const roof=(a,v)=>P(u+a,y+rise+.065,-d*.26+v);
      for(let j=0;j<cols;j++)for(let k=0;k<rows;k++){
        const a=(j-cols*.5)*2.3,v=(k-rows*.5)*1.6;
        trim.face(0x324f63,[roof(a,v+1.48),roof(a+2.2,v+1.48),roof(a+2.2,v),roof(a,v)],-5);
      }
    }
  }
  const pool=-side*w*.32;
  block(pool,h,d*.64,w*1.04,.36,d*.48,stone);
  block(pool,h+.36,d*.64,w*.96,.08,d*.39,0x27cada);
  // Coping and overflow slots frame the water. Three shallow treads
  // lighten towards the deck at the pergola end.
  for(const s of [-1,1]){
    block(pool,h+.36,d*(.64+s*.216),w*1.04,.17,d*.042,sand,stone);
    block(pool,h+.53,d*(.64+s*.208),w*.96,.025,.13,shade);
    block(pool+s*w*.50,h+.36,d*.64,w*.04,.17,d*.39,sand,stone);
  }
  for(let i=0;i<3;i++)
    block(pool+side*(w*.48-.25-i*.5),h+.44,d*.64,.5,.08-.025*i,d*.21,
      [0xb6f4e7,0x80e5df,0x50d4d8][i]);
  // The tiled compass in the deep end repeats the hotel forecourt.
  const rays=8+design*2;
  const tile=(i,r)=>{
    const a=2*Math.PI*i/rays;
    return P(pool-side*w*.19+Math.cos(a)*r,h+.467,d*.64+Math.sin(a)*r);
  };
  for(let i=0;i<rays;i++){
    const tip=tile(i,d*(i%2?.107:.156)),root=tile(i,0);
    trim.face(0x91ede4,[root,tip,tile(i+.5,d*.046)]);
    trim.face(0x148fa5,[root,tile(i-.5,d*.046),tip]);
  }
  const u=side*w*.55,v=d*.59;
  // Paired loungers with sloped headrests and folded timber trestles
  // face the water under each pergola. Leave a walkway down the centre.
  for(const s of [-1,1])for(const k of [-1,1]){
    const seat=(a,x,y)=>P(u+side*x,h+y,v+s*d*.087+k*.65+a);
    for(const a of [-.39,.39])
      trim.face(teak,[seat(a,-.95,0),seat(a,.92,0),seat(a,.69,.43),seat(a,-.73,.43)]);
    for(const [a,c] of [[-1.18,.42],[.42,1.06]]){
      const y=c>1?.94:.43;
      trim.face(k===s?cloth:stone,[seat(-.46,a,.43),seat(.46,a,.43),seat(.46,c,y),seat(-.46,c,y)]);
    }
  }
  for(const a of [-1,1])for(const c of [-1,1]){
    const post=u+a*w*.21,row=v+c*d*.17;
    block(post,h,row,.8,4.3,.8,stone);
    block(post,h,row,1.14,.6,1.14,sand);
    // Timber knee braces run from the post to the underside of the beam.
    const knee=r=>[P(post-a*.4,h+2.55,row+r),P(post-a*2.15,h+4.3,row+r),
      P(post-a*1.67,h+4.3,row+r),P(post-a*.4,h+3.03,row+r)];
    const front=knee(.19),back=knee(-.19);
    layer.face(teak,front);layer.face(teak,back);
    for(const i of [0,2])layer.face(sand,[front[i],front[i+1],back[i+1],back[i]]);
  }
  for(const c of [-1,1])block(u,h+4.3,v+c*d*.17,w*.54,.52,.83,teak);
  for(let i=-3;i<=3;i++)block(u+i*w*.08,h+4.82,v,w*.046,.45,d*.53,stone);
  // A partially drawn fabric shade sags between the existing joists.
  for(let i=-3;i<glassId%5-1;i++){
    const fold=(t,s)=>P(u+((i+.5)*.08+t*.017)*w,h+4.92+.22*Math.abs(t),v+s*d*.244);
    for(const t of [-1,1])trim.face(i%2?cloth:stone,[fold(0,-1),fold(t,-1),fold(t,1),fold(0,1)]);
  }
}
