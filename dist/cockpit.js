// Live, heading-up aircraft displays for the two recessed cockpit MFDs.
import {RAD, NM, clamp, headingText} from './flight.js';
const {PI,sin,cos,atan2,round,max,min,abs,hypot} = Math;
const TAU=2*PI, green='#97ff98', mint='#96edc0', dim='#55a586', aqua='#74def7', amber='#ffd874', bone='#c2caca';
const R=87;
const home={x:2000,z:0};
const compass=Array.from({length:12},(_,i)=>{
  const h=i*30*RAD;
  return {x:sin(h),y:-cos(h),label:['N',3,6,'E',12,15,'S',21,24,'W',30,33][i]};
});

// Keep the etched markings in local coordinates. A single path works at
// any atlas scale, on both displays, without an extra texture or upload.
function marking(build,color,width){
  let path;
  return c=>{
    c.strokeStyle=color;c.lineWidth=width;
    if(typeof Path2D==='undefined'){
      c.beginPath();build(c);c.stroke();
    }else{
      if(!path){path=new Path2D();build(path)}
      c.stroke(path);
    }
  };
}
const raster=marking(p=>{
  for(let y=-86;y<=86;y+=3){p.moveTo(-87,y);p.lineTo(87,y)}
},'#050f0b2b',.78);
const grid=marking(p=>{
  for(let j=-2;j<=2;j++){
    p.moveTo(j*31,-51);p.lineTo(j*31,59);
    if(abs(j)<2){p.moveTo(-61,j*28);p.lineTo(61,j*28)}
  }
},'#356353',.62);
const graduations=marking(p=>{
  for(let j=-2;j<=2;j++){p.moveTo(j*31,-59);p.lineTo(j*31,-54)}
  for(let i=1;i<8;i++)for(const side of [-1,1]){
    const y=58-i*111/8;
    p.moveTo(side*62,y);p.lineTo(side*(i%2?60:58),y);
  }
},mint,1.1);
const rose=marking(p=>{
  for(let i=0;i<72;i++){
    const x=sin(i*5*RAD),y=-cos(i*5*RAD),r=i%6===0?66:i%2===0?68:69.5;
    p.moveTo(x*r,y*r);p.lineTo(x*71,y*71);
  }
},mint,1.08);

const palettes=new WeakMap();
const record=(ctx)=>{
  if(palettes.has(ctx))return palettes.get(ctx);
  const c=ctx;
  function line(x,y,u,v,col,w=1){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=w;c.strokeStyle=col;c.stroke();
  }
  function poly(p,fill,edge,w=1,close=true){
    c.beginPath();c.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);
    if(close)c.closePath();
    if(fill){c.fillStyle=fill;c.fill()}
    if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke()}
  }
  function box(x,y,w,h,color,r=0,edge=null,stroke=1){
    c.beginPath();
    if(r)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h);
    if(color){c.fillStyle=color;c.fill()}
    if(edge){c.lineWidth=stroke;c.strokeStyle=edge;c.stroke()}
  }
  function disc(x,y,r,color,edge=null,w=1){
    c.beginPath();c.arc(x,y,r,0,TAU);
    if(color){c.fillStyle=color;c.fill()}
    if(edge){c.lineWidth=w;c.strokeStyle=edge;c.stroke()}
  }
  function label(str,x,y,size,col=bone,align='center',mono=false,weight=600){
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=col;
    c.font=weight+' '+size+'px '+(mono?'Mono, "IBM Plex Mono", Menlo, monospace':'Cond, "Arial Narrow", Arial,sans-serif');
    c.fillText(str,x,y);
  }
  function shade(x,y,u,v,...colors){
    const g=c.createLinearGradient(x,y,u,v);
    colors.forEach((z,i)=>g.addColorStop(i/(colors.length-1),z));return g;
  }
  const tools={c,line,poly,box,disc,label,shade};
  palettes.set(c,tools);
  return tools;
};

function mfd(p,f,nav,side){
  const {c,line,box,poly,disc,label,shade}=p;
  c.save();
  box(-R,-R,R*2,R*2,shade(-60,-94,63,87,'#112b28','#061e1a','#021614','#071916'),3);
  c.clip();c.lineCap='round';
  const tgt=nav.target;
  const mapTarget=tgt||home;
  const s=sin(f.heading),k=cos(f.heading);
  const distance=hypot(mapTarget.x-f.pos.x,mapTarget.z-f.pos.z)/NM;
  const range=distance<2?5:distance<8?10:distance<17?20:40;
  const projection=(q,origin,scale)=>{
    const x=(q.x-f.pos.x)/NM,y=(q.z-f.pos.z)/NM;
    return [(x*k+y*s)*scale,origin+(y*k-x*s)*scale];
  };
  if(side<0){
    // Azimuth/elevation search scope, keyed to the current steerpoint or contact.
    label('CRM',-80,-75,10.6,green,'left',true);
    label('RWS',-21,-75,10.6,mint,'center',true);
    label('NORM',30,-75,10.3,green,'center',true);
    label('HI',78,-75,10.6,mint,'right',true);
    grid(c);graduations(c);
    for(let j=-2;j<=2;j++)if(j)label(String(3*abs(j))+(j<0?'L':'R'),31*j,-64,7.5,mint);
    line(-62,-53,62,-53,dim,.94);line(-62,58,62,58,dim,.94);
    // Let the afterglow trail the beam and fold back smoothly at each stop.
    const phase=f.time*2.45,scanX=59*sin(phase),tail=7*cos(phase);
    const start=scanX-10-tail,end=scanX+10-tail;
    const glow=c.createLinearGradient(start,0,end,0);
    glow.addColorStop(0,'#63ff9700');glow.addColorStop((10+tail)/20,'#73ff9938');glow.addColorStop(1,'#63ff9700');
    const left=max(-62,start);
    box(left,-51,min(62,end)-left,108,glow);
    line(scanX,-51,scanX,57,'#8ffdadd4',1.28);
    const [x,y]=projection(mapTarget,58,110/range);
    const az=atan2(x,58-y);
    const xx=clamp(az*59,-61,61),yy=clamp(58-110*distance/range,-49,56);
    if(tgt){
      line(xx-7,yy-8,xx-7,yy+8,'#d6fdea',1.52);line(xx+7,yy-8,xx+7,yy+8,'#d6fdea',1.52);
      box(xx-3,yy-3,6,6,amber);
    }
    label(range,-75,-37,9.5,green);label('4B',-74,13,8.5,green);label('A6',-74,43,8.5,green);
    label('16',73,-20,9.5,green);label('20',73,36,8.6,green);
    poly([-12,44,0,40,12,44],null,mint,1.2,false);
    line(0,38,0,51,mint,1.25);
    label('FCR',-62,73,10.5,green,'center',true);label('M '+f.mach.toFixed(2),-6,73,10.3,mint,'center',true);
    label(round(f.ias)+' K',58,73,10.3,green,'center',true);
  }else{
    // Heading-up horizontal situation display with course, route and destination.
    const origin=18,scale=71/range;
    for(const r of [24,47,71]){
      disc(0,origin,r,null,r===71?'#4a9274':'#386954',1.05);
    }
    c.save();c.translate(0,origin);c.rotate(-f.heading);rose(c);c.restore();
    for(const tick of compass){
      const a=tick.x*k+tick.y*s,b=tick.y*k-tick.x*s;
      if(origin+b*61<58)label(tick.label,a*61,origin+b*61,9.4,aqua,'center',true);
    }
    poly([-3,-59,3,-59,0,-54],green);
    c.save();disc(0,origin,68,null);c.clip();
    const [x,y]=projection(home,origin,scale);
    c.save();c.translate(x,y);c.rotate(-f.heading);
    box(-2.2,-max(6,.85*scale),4.4,max(12,1.7*scale),'#82cee7');
    line(0,-80,0,80,'#6db6d8',.82);c.restore();
    c.setLineDash([4,3]);line(0,origin,0,-70,mint,1.23);c.setLineDash([]);
    let a=0,b=origin;
    const points=nav.path?.length?nav.path:[mapTarget];
    for(let j=nav.index||0;j<points.length;j++){
      const [u,v]=projection(points[j],origin,scale);
      line(a,b,u,v,j===(nav.index||0)?amber:mint,1.36);
      disc(u,v,3.94,'#153721',j===(nav.index||0)?amber:mint,1.31);
      if(tgt)label(j+1,u+9,v+6,8.4,green);
      a=u;b=v;
    }
    if(tgt){
      const [u,v]=projection(tgt,origin,scale);
      // The lower data strip crops the compass. Keep the whole diamond
      // above it, sliding along the same bearing as an off-scale steerpoint.
      const factor=min(1,61/max(1,hypot(u,v-origin)),(55-origin)/max(1,v-origin));
      const xx=u*factor,yy=origin+(v-origin)*factor;
      poly([xx,yy-6,xx+5,yy,xx,yy+6,xx-5,yy],'#ffd8742e',amber,1.72);
    }
    c.restore();
    poly([0,5,2,15,11,19,11,21,2,20,1,26,5,28,-5,28,-1,26,-2,20,-11,21,-11,19,-2,15],mint);
    box(-86,-86,172,25,'#071f19');
    label('HSD',-65,-75,10.8,green,'center',true);
    box(-19,-83,38,16,null,1,green,.9);
    label(headingText(f.heading),0,-75,12.2,green,'center',true);
    label(range+' NM',59,-75,9.9,green,'center',true);
    box(-86,62,172,23,'#041611');
    label(tgt?'STPT '+String((nav.index||0)+1).padStart(2,'0'):'BASE',-79,74,10.4,amber,'left',true);
    label(distance.toFixed(1)+' NM',78,74,10.4,green,'right',true);
  }
  raster(c);
  poly([-87,-87,87,-87,87,-78,-87,-29],'#aae7ef0b');
  c.restore();
}

// Render just the phosphor layer, in local screen coordinates, for the
// recessed three-dimensional display units.
export function drawMFD(c,f,nav,side,x,y,size){
  c.save();
  c.translate(x+size/2,y+size/2);
  c.scale(size/(2*R),size/(2*R));
  mfd(record(c),f,nav,side);
  c.restore();
}
