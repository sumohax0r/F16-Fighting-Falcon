// Solana's hotel district. Everything goes into the owning lot's damage
// span, including the open roof decks and their individual shade beams.
const stone=0xfff2d9,sand=0xd5b58c,teak=0xa96540,shade=0x315558;
const lagoon=[0x31bbbc,0x65b7bf,0x30a69a,0x419bbe];

export function solanaTower(layer,b,city,design){
  const {x,z,w,d,bottom,eaves,glassId}=b,h=eaves-bottom;
  const P=(u,y,v)=>[x+u,bottom+y,z+v];
  const cap=(u,y,v,width,height,depth)=>{
    (b.crown??=[]).push({x:x+u,z:z+v,w:width/2,d:depth/2,dx:1,dz:0,
      bottom:bottom+y,eaves:bottom+y+height,rise:0});
  };
  function block(u,y,v,width,height,depth,color,roof=color,wall=0){
    layer.solid(P,u,y,v,width,height,depth,color,wall,roof);
    if(y>=h)cap(u,y,v,width,height,depth);
  }
  const side=x<city.x?1:-1,phase=(glassId%7)*.9;
  const glass=glassId*4+design+1;
  block(0,-.2,0,2*w,h+.2,2*d,lagoon[design],sand,glass);
  block(0,0,0,2*w+.9,1,2*d+.9,sand);
  block(0,h-1.4,0,2*w+1.9,1.4,2*d+1.9,stone,sand);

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

  if(h>375){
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
        const width=Math.abs(lower[2][0]-x);
        cap(s*(width+.9)/2,h+7+(i-1)*height/16,0,width-.9,height/16,2*(z-lower[0][2]));
        lower=upper;
      }
      for(let i=1;i<4;i++)layer.face(stone,[lower[0],lower[i],lower[i+1]]);
    }
    return;
  }

  // Leave a strip of roof facing the sea for the pool and pergola.
  const tiers=[2,3,4,2][design]+(h>235?2:0);
  const rise=design===1?8:5.7;
  for(let i=0;i<tiers;i++){
    const t=i/tiers,u=side*t*w*(design===2?.49:.24),y=h+i*rise;
    const width=w*(1.56-1.11*t),depth=d*(1.09-.68*t);
    block(u,y,-d*.26,width,rise,depth,shade,sand,-2);
    block(u,y+rise-.9,-d*.26,width+1.8,.91,depth+1.8,stone);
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
  const u=side*w*.55,v=d*.59;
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
}
