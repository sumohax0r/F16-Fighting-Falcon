// Unbroken ten-float slab records precede settled fragments. A second
// blast can break neighboring blocks without multiplying old scree.
export function fractureTalus(tile,p,radius,ground,slabHit){
  const src=tile.rocks;
  const limit=tile.intactEnd??src.length;
  let hits,rubble;
  for(let n=0;n<limit;n+=10){
    const x=src[n],y=src[n+1],z=src[n+2],w=src[n+3];
    if(radius<.35*w||Math.abs(x-p.x)>radius+2*w||Math.abs(z-p.z)>radius+2*w||
       slabHit(p,p,radius,src,n)===Infinity)continue;
    if(!hits){hits=[];rubble=[]}
    hits.push(n);
    if(w<.6)continue;
    const h=src[n+4],d=src[n+5],axis=src[n+6],water=src[n+7];
    const c=Math.cos(axis),s=Math.sin(axis);
    const force=Math.max(0,1-Math.hypot(x-p.x,y-p.y,z-p.z)/(radius+w));
    const side=(x-p.x)*c+(z-p.z)*s<0?-1:1;
    function seat(u,v,size,rise,depth,turn){
      const a=x+c*u-s*v,b=z+s*u+c*v;
      const dx=(ground(a+size,b)-ground(a-size,b))/(2*size);
      const dz=(ground(a,b+size)-ground(a,b-size))/(2*size);
      if(dx*dx+dz*dz>2.95)return;
      rubble.push(a,ground(a,b),b,size,rise,depth,axis+turn,water,dx,dz);
    }
    // Low bed, parted along the original joint. The far lip slides
    // outward under the wave, leaving a notch between the two faces.
    seat(-side*.42*w,-.09*d,.46*w,h*(.48-.28*force),.81*d,0);
    if(w<1.2)continue;
    seat(side*(.51+.24*force)*w,.08*d,.39*w,.31*h,.68*d,side*.18);
    // Thin spalls from the crown fan out across the ends of the seam.
    if(w>=2.25)for(const end of [-1,1])
      seat(side*.16*w,end*(.78+.23*force)*d,.23*w,.19*h,.22*d,end*.68);
    if(w>=5.5)for(const end of [-1,1])
      seat(side*1.13*w,end*.64*d,.15*w,.13*h,.16*d,end*1.07);
  }
  if(!hits)return null;
  // Copy unbroken runs directly into the final buffer. The last run
  // includes the old fragments, already covered by the source bounds.
  const removed=hits.length*10,intactEnd=limit-removed,append=src.length-removed;
  const rocks=new Float32Array(append+rubble.length);
  let start=0,write=0;
  for(const hit of hits){
    if(start<hit)rocks.set(src.subarray(start,hit),write);
    write+=hit-start;
    start=hit+10;
  }
  if(start<src.length)rocks.set(src.subarray(start),write);
  rocks.set(rubble,append);
  const box=tile.box.clone();
  for(let n=append;n<rocks.length;n+=10){
    const y=rocks[n+1],pad=rocks[n+3]*2;
    box.min.y=Math.min(box.min.y,y-pad);
    box.max.y=Math.max(box.max.y,y+pad);
  }
  return {rocks,intactEnd,box,fractureBands:undefined};
}
