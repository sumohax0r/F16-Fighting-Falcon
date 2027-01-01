// Split a convex face in winding order. Only a true split shares boundary
// vertices between the two fans. A face on the plane belongs below.
export function clipPolygon(polygon,axis,cut){
  if(polygon.length<3)return [[],[]];
  let low=false,high=false;
  for(const v of polygon){
    if(v[axis]<cut)low=true;
    if(v[axis]>cut)high=true;
    if(low&&high)break;
  }
  if(!high)return [polygon,[]];
  if(!low)return [[],polygon];

  const below=[],above=[];
  let a=polygon[polygon.length-1];
  for(const b of polygon){
    if((a[axis]<cut&&b[axis]>cut)||(a[axis]>cut&&b[axis]<cut)){
      // Interpolate shared edges in the same direction on adjacent faces.
      const from=a[axis]<cut?a:b,to=from===a?b:a;
      const t=(cut-from[axis])/(to[axis]-from[axis]);
      const point=from.map((value,i)=>value+(to[i]-value)*t);
      point[axis]=cut;
      below.push(point);
      above.push(point);
    }
    if(b[axis]<=cut)below.push(b);
    if(b[axis]>=cut)above.push(b);
    a=b;
  }
  return [below,above];
}

export function clipTriangle(a,b,c,axis,cut){
  return clipPolygon([a,b,c],axis,cut);
}
