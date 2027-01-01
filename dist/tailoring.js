import * as T from './three.module.js';

// A second UV channel carries the tailoring independently of the repeating
// twill and leather grain. Artwork is in millimetres, including stitch pitch.
export function tailoring(compact){
  const size=2048,canvas=document.createElement('canvas');
  canvas.width=canvas.height=compact?size/2:size;
  const c=canvas.getContext('2d'),skyline=new Uint16Array(size/4);
  if(compact)c.scale(.5,.5);
  const neutral=196;
  c.fillStyle='#c4c4c4';c.fillRect(0,0,size,size);
  const map=new T.CanvasTexture(canvas);
  map.name='Flat stitching and zipper tape';map.channel=1;map.anisotropy=4;
  function chart(w,h,density=1.5){
    const width=Math.ceil(w*density),height=Math.ceil(h*density),columns=Math.ceil((width+12)/4);
    let x=0,y=size;
    for(let i=0;i<=skyline.length-columns&&y>16;i++){
      let top=16;
      for(let j=i;j<i+columns;j++){
        top=Math.max(top,skyline[j]);
        // Every intervening placement also covers this high column.
        if(top>=y){i=j;break}
      }
      if(top<y){x=i*4;y=top}
    }
    if(y+height+12>size)throw new Error('Flight suit markings exceed the atlas');
    skyline.fill(y+height+12,x/4,x/4+columns);
    x+=6;y+=6;
    const uv=(u,v)=>[(x+width*u)/size,1-(y+height*v)/size];
    function draw(fn){
      c.save();c.translate(x,y);c.scale(width/w,height/h);
      c.beginPath();c.rect(0,0,w,h);c.clip();
      fn();c.restore();
    }
    function stroke(points,thickness,thread=false){
      draw(()=>{
        c.beginPath();
        for(const [i,[u,v]] of points.entries()){
          if(i)c.lineTo(u*w,v*h);else c.moveTo(u*w,v*h);
        }
        c.lineCap=c.lineJoin='round';
        c.lineWidth=thickness*1.9;c.strokeStyle=thread?'#64604d42':'#63645956';c.stroke();
        if(thread)c.setLineDash([2.05,1.23]);
        else{
          // The folded edge catches light on either side of the seam.
          c.lineWidth=thickness*1.45;c.strokeStyle='#d3cfb9';c.stroke();
        }
        c.lineWidth=thickness;c.strokeStyle=thread?'#f9f5df':'#898b7d';c.stroke();
      });
    }
    // Two staggered chains in the cloth print. The slider and pull loop are
    // actual hardware, but no tooth casts a shadow or changes the silhouette.
    function zipper(u,v0,v1){
      draw(()=>{
        const x=w*u,y=h*v0,end=h*v1;
        c.fillStyle='#67695f';c.fillRect(x-3.4,y,6.8,end-y);
        c.fillStyle='#434539';c.fillRect(x-1.97,y,3.94,end-y);
        // Group teeth by finish to avoid hundreds of paint changes.
        function teeth(offset,width,height,color){
          c.beginPath();
          for(let p=y;p<end-1;p+=2.24){
            c.rect(x-offset-width/2,p-.53,width,height);
            c.rect(x+offset-width/2,p+.53,width,height);
          }
          c.fillStyle=color;c.fill();
        }
        teeth(1.05,2.48,1.43,'#bbb8a2');
        teeth(1.28,1.62,.41,'#e1d9b4');
      });
    }
    return {uv,stroke,zipper};
  }
  return {map,chart,scale:255/neutral};
}

// Unwrap an existing indexed cloth surface. UV cuts along the hidden side
// and across finger webs reuse the original triangles and smooth normals.
// A cut duplicates only the required vertex attributes, never a face.
export function printSkin(g,panels){
  const count=g.attributes.position.count,uv=new Array(count),ix=g.index.array;
  for(const {rows,chart,span=1,closed=true} of panels){
    for(const [i,row] of rows.entries())for(const [j,id] of row.entries()){
      const u=j/(row.length-(closed?0:1));
      const [x,y]=chart.uv(Math.min(1,u/span),i/(rows.length-1));
      uv[id]={x,y,u,chart};
    }
  }
  const values=new Array(count*2),cuts=new Map();
  for(let i=0;i<count;i++){
    values[i*2]=uv[i]?.x??.003;values[i*2+1]=uv[i]?.y??.997;
  }
  const split=(a,b)=>a?.chart!==b?.chart||(a&&Math.abs(a.u-b.u)>.51);
  for(let i=0;i<ix.length;i+=3){
    const a=uv[ix[i]],b=uv[ix[i+1]],c=uv[ix[i+2]];
    if(!split(a,b)&&!split(a,c)&&!split(b,c))continue;
    for(let j=i;j<i+3;j++){
      const id=ix[j];
      if(!cuts.has(id)){cuts.set(id,count+cuts.size);values.push(.003,.997)}
      ix[j]=cuts.get(id);
    }
  }
  if(cuts.size)for(const [name,attr] of Object.entries(g.attributes)){
    const dst=new T.BufferAttribute(new attr.array.constructor((count+cuts.size)*attr.itemSize),attr.itemSize,attr.normalized);
    dst.array.set(attr.array);
    for(const [id,target] of cuts)dst.copyAt(target,attr,id);
    g.setAttribute(name,dst);
  }
  g.setAttribute('uv1',new T.Float32BufferAttribute(values,2));
}
