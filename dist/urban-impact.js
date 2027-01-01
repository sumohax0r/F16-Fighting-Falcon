const {abs,min,max,sqrt}=Math;

// The walls and each rooftop addition have their own local frame.
export function impactPoint(b,p){
  let best=Infinity,x,y,z;
  const count=b.crown?.length??0;
  for(let i=-1;i<count;i++){
    const part=i<0?b:b.crown[i];
    const {dx,dz,w,d,bottom,eaves,rise=0}=part;
    const px=p.x-part.x,pz=p.z-part.z;
    const u=px*dx+pz*dz,v=pz*dx-px*dz;
    const du=max(-w,min(w,u))-u;
    let depth=min(d,abs(v)),height=max(bottom,min(eaves,p.y));
    if(rise>0&&p.y>eaves){
      const ridge=eaves+rise;
      if(p.y<=ridge-rise*depth/d)height=p.y;
      else{
        // Project onto the nearer roof slope, bounded by ridge and eave.
        const t=max(0,min(1,(abs(v)*d+(ridge-p.y)*rise)/(d*d+rise*rise)));
        depth=t*d;
        height=ridge-t*rise;
      }
    }
    const dv=(v<0?-depth:depth)-v,dy=height-p.y;
    const distance2=du*du+dv*dv+dy*dy;
    if(distance2>=best)continue;
    best=distance2;
    x=p.x+du*dx-dv*dz;
    y=height;
    z=p.z+du*dz+dv*dx;
    if(!best)break;
  }
  return {x,y,z,distance:sqrt(best)};
}
