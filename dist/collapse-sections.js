import {clipPolygon,clipTriangle} from './collapse-clip.js';

// The same two inclined cracks and storey cuts cross shell, window trim
// and roof. A tower wall can be just two triangles from grade to parapet.
export function fracture(group,b,fall,parts,levels){
  const {base,height}=fall,step=height/levels;
  const lean=Math.sin(b.x*2.13+b.z*.79);
  const cells=Array.from({length:4*levels},()=>[]);
  for(const {geometry,saved} of parts){
    const {position,color,surface}=geometry.attributes,cache=new Map();
    function vertex(id){
      let v=cache.get(id);
      if(v)return v;
      const i=3*id,x=position.array[i],y=position.array[i+1],z=position.array[i+2];
      const u=(x-b.x)*b.dx+(z-b.z)*b.dz,d=(z-b.z)*b.dx-(x-b.x)*b.dz;
      const slope=(y-base)/height-.5;
      v=[x,y,z,color.array[i],color.array[i+1],color.array[i+2],
        surface?.array[i]??0,surface?.array[i+1]??0,surface?.array[i+2]??0,
        u-b.w*(.18*lean+.31*slope),d+b.d*(.25*slope-.12*lean)];
      cache.set(id,v);
      return v;
    }
    for(let i=0;i<saved.length;i+=3){
      const halves=clipTriangle(vertex(saved[i]),vertex(saved[i+1]),vertex(saved[i+2]),9,0);
      for(let u=0;u<2;u++){
        if(!halves[u].length)continue;
        const sides=clipPolygon(halves[u],10,0);
        for(let v=0;v<2;v++){
          let face=sides[v];
          for(let level=0;face.length;level++){
            const k=level*4+v*2+u;
            if(level===levels-1){cells[k].push(face);break}
            const [below,above]=clipPolygon(face,1,base+step*(level+1));
            if(below.length)cells[k].push(below);
            face=above;
          }
        }
      }
    }
  }

  // Share original corners within a body, but separate the seams. Each
  // body occupies one continuous vertex span in the shared material draw.
  const sections=[];
  for(let k=0;k<cells.length;k++){
    if(!cells[k].length)continue;
    const seen=new Map(),start=group.xyz.length;
    for(const face of cells[k]){
      let first,previous;
      for(let i=0;i<face.length;i++){
        const p=face[i];
        let id=seen.get(p);
        if(id===undefined){
          id=group.xyz.length/3;seen.set(p,id);
          group.xyz.push(p[0],p[1],p[2]);
          group.paint.push(p[3],p[4],p[5]);
          group.panel.push(p[6],p[7],p[8]);
        }
        if(!i)first=id;
        else if(i>1)group.index.push(first,previous,id);
        previous=id;
      }
    }
    const u=(k&1?1:-1)*b.w*.5,v=(k&2?1:-1)*b.d*.5;
    sections.push({start,end:group.xyz.length,x:b.x+b.dx*u-b.dz*v,z:b.z+b.dz*u+b.dx*v,
      level:k>>2,levels});
  }
  return sections;
}
