// Coordinates relative to the centre of the ferry yard. The highway
// arrives from the east, 100 m from the centre and 5 m above the yard.
export const portX=46400,portZ=-4875,portHeight=3;
export function atPort(x,z,pad=0){
  const u=x-portX,v=z-portZ;
  return (Math.abs(u)<=54+pad&&v>=-54-pad&&v<=47+pad)||
    (u>=50-pad&&u<=100+pad&&Math.abs(v)<=13+pad);
}

export function gradePort(heights,n,step,x0,z0){
  // One full survey cell beyond the apron, drop back to the original
  // seabed. Keep the berth and the channel beyond it at chart depth.
  for(let j=Math.floor((portZ-125)/step);j<=(portZ+25)/step;j++){
    for(let i=Math.floor((portX-125)/step);i<=(portX+100)/step;i++){
      const u=i*step-portX,v=j*step-portZ;
      const edge=Math.max(0,-50-v,-50-u,u-50);
      const entry=Math.max(0,Math.abs(v)-25,50-u);
      const t=Math.min(1,Math.min(edge,entry)/75);
      if(t>=1)continue;
      const k=i+x0+(j+z0)*n;
      const h=portHeight+Math.max(0,u-50)/10;
      heights[k]=Math.round(h+(heights[k]-h)*t*t*(3-2*t));
    }
  }
}
