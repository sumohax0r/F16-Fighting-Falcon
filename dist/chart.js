import {points as passLine} from './pass.js';
import {carrier} from './airfields.js';
import {baseTarget} from './battle-hud.js';
import {ground} from './terrain.js';
import {biomeWeights} from './biomes.js';
import {regionStarts} from './region-starts.js';
import {routes as regionalRoads} from './regional-roads.js';
import {cities,cityPlan} from './skyline-plan.js';
import {crosswind,crossPoint} from './field.js';
import * as coast from './coast.js';
import {clamp,headingText,NM,FT} from './flight.js';
import {waypoint,guidance,setWaypoint,clearWaypoint} from './navigation.js';
import {selectTanker} from './fuel-guide.js';
import {activeTanker} from './atlas-hud.js';

const tau = Math.PI*2, ink='#081b29', paper='#f4f8f6', amber='#ffbf45', ice='#98f5f4';
const field={x:2000,z:0},cyan='#74efff';
const fuelInk='#acffd1';
const runwayEnds=[-1,1].map(side=>{
  const [x,z]=crossPoint(0,side*crosswind.half);
  return {x:crosswind.x+x,z};
});
const gates=['TIDE','INLET','ELBOW','SPIRE','PASS','NORTH'];
const beacons=[[-1125,1750],[25,-1680],[1390,-7570],[2090,-9500]];
const windFarms=[[-20000,-13000],[-3300,10300]];
const span=102400, pixels=768;
const wrap=(v,origin)=>v-span*Math.floor((v-origin)/span);
let raster;

// Hypsometric tints, indexed by elevation in meters. The bathymetric palette
// stops at the shore so shallow water and low coastal land stay distinct.
const stops=[
  [-224,13,36,59],[-175,19,52,78],[-95,24,80,104],[-42,41,108,125],
  [-12,77,150,154],[-1,130,179,167],[0,129,151,111],[190,100,134,105],
  [490,111,139,108],[870,152,151,111],[1210,168,141,112],[1640,177,163,145],
  [1980,193,190,179],[2520,224,223,217],[3900,240,242,241]
];
const tints=new Uint8ClampedArray(4125*3);
for(let i=1;i<stops.length;i++){
  const a=stops[i-1],b=stops[i];
  for(let j=a[0];j<=b[0];j++)for(let c=0;c<3;c++)
    tints[(j+224)*3+c]=a[c+1]+(b[c+1]-a[c+1])*(j-a[0])/(b[0]-a[0]);
}

// Render directly from the same elevation samples that the aircraft flies over.
// Only the large, paused chart gets full-resolution contours. In flight the HUD
// crops and rotates a single cached texture, with a 102.4 km seamless repeat.
function relief(ctx,w,h,x,z,step,fine,offset=0){
  const stride=w+2,y=new Float32Array(stride*(h+2));
  for(let j=-1,i=0;j<=h;j++)for(let k=-1;k<=w;k++)y[i++]=ground(x+k*step,z+j*step);
  const image=ctx.createImageData(w,h),rgb=image.data,zone={};
  for(let row=0,out=0;row<h;row++){
    const northing=wrap(z+row*step,-61200);
    for(let col=0,i=(row+1)*stride+1;col<w;col++,i++){
      const alt=y[i],land=alt>=0;
      const dx=(y[i+1]-y[i-1])*.5,dz=(y[i+stride]-y[i-stride])*.5;
      const k=(224+clamp(Math.floor(alt),-224,3900))*3;
      const slope=Math.sqrt(dx*dx+dz*dz);
      const shade=(.64*step+.55*(dx+dz))/Math.sqrt(step*step+slope*slope);
      let light=land?.74+.41*shade:.915+.13*shade;
      if(fine){
        // Approximate perpendicular screen-space distance to each isoline.
        const interval=land?1000/FT:50;
        const level=Math.round(alt/interval);
        const distance=Math.abs(alt-level*interval)/(slope+.01);
        if(level!==0&&distance<.76&&slope>.84)light*=1-(1-distance/.76)*(land?.25:.17);
        if(Math.abs(alt)/(slope+.1)<.85&&slope>1.1)light=land?1.49:1.15;
      }
      // Keep elevation bands and hillshade legible through the climate wash.
      // The cached radar tile straddles both edges of the elevation survey.
      biomeWeights(wrap(x+col*step,-40200),northing,zone);
      let r=tints[k],g=tints[k+1],b=tints[k+2];
      if(land){
        const low=clamp(1-alt/2300,0,1);
        const sand=zone.desert,ice=zone.frozen*low,trees=zone.forest*low;
        const jungle=zone.tropical*low,rock=zone.alpine;
        r+=56*sand+65*ice-32*trees-37*jungle-9*rock;
        g+=9*sand+62*ice-14*trees+13*jungle;
        b+=-21*sand+96*ice-12*trees+12*jungle+17*rock;
      }else{
        const reef=zone.tropical*clamp(1+alt/160,0,1);
        g+=43*reef;
        b+=21*reef+18*zone.frozen;
      }
      rgb[out++]=r*light;
      rgb[out++]=g*light;
      rgb[out++]=b*light;
      rgb[out++]=255;
    }
  }
  ctx.putImageData(image,0,offset);
}
export function warmChart(){
  if(raster)return;
  raster=document.createElement('canvas');
  raster.width=raster.height=pixels;
  relief(raster.getContext('2d'),pixels,pixels,-span*.5,-span*.5,span/pixels,false);
}
function line(c,color,width,...points){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  c.stroke();
}
function polygon(c,points,color,border,width=2){
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  c.closePath();
  if(border){c.strokeStyle=border;c.lineWidth=width;c.stroke()}
  c.fillStyle=color;c.fill();
}
function circle(c,x,y,r,fill,edge,width=1){
  c.beginPath();c.arc(x,y,r,0,tau);
  if(fill){c.fillStyle=fill;c.fill()}
  if(edge){c.lineWidth=width;c.strokeStyle=edge;c.stroke()}
}
function label(c,text,x,y,size,color=paper,align='left',font='Cond',halo=true){
  c.textAlign=align;c.textBaseline='middle';
  c.font=(font==='Mono'?500:700)+' '+size+'px '+font+', sans-serif';
  if(halo){c.strokeStyle='#081924ed';c.lineWidth=4;c.strokeText(text,x,y)}
  c.fillStyle=color;c.fillText(text,x,y);
}
function jet(c,x,y,a,small){
  c.save();c.translate(x,y);c.rotate(a);
  if(small)polygon(c,[[0,-11],[7,8],[0,5],[-7,8]],paper,ink,3);
  else polygon(c,[[0,-23],[3,-16],[4,-5],[18,4],[18,8],[4,6],[4,11],[10,16],[10,19],[0,17],[-10,19],[-10,16],[-4,11],[-4,6],[-18,8],[-18,4],[-4,-5],[-3,-16]],paper,ink,5);
  c.restore();
}
function diamond(c,x,y,r,fill,edge){
  polygon(c,[[x,y-r],[x+r,y],[x,y+r],[x-r,y]],fill,edge,3);
}
const nautical=d=>(d/NM).toFixed(1)+' NM';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const brg=(a,b)=>headingText(Math.atan2(b.x-a.x,a.z-b.z))+'°';
const gateName=i=>String(i+1).padStart(2,'0')+' '+(gates[i]||'FIX');
const altitude=p=>Math.round(p.y*FT).toLocaleString('en-US')+' FT';

export function miniMap(c,f,m,x,y,r){
  warmChart();
  const canyon=m.id===8||m.id===25||m.id===5;
  const scale=r/(canyon?3300:6*NM),len=scale*span;
  c.save();c.translate(x,y);c.lineJoin='round';
  c.beginPath();c.arc(0,0,r,0,tau);c.clip();
  c.rotate(-f.heading);
  const repeat=v=>((v/span+.5)%1+1)%1*len;
  const u=repeat(f.pos.x),v=repeat(f.pos.z);
  const left=u<r?-1:0,top=v<r?-1:0;
  circle(c,0,0,r,'#031e1ac4');
  c.globalAlpha=.27;
  for(let i=left;i<=(u+r>len?1:0);i++)for(let j=top;j<=(v+r>len?1:0);j++)
    c.drawImage(raster,i*len-u,j*len-v,len+.4,len+.4);
  c.globalAlpha=1;
  const green='#9fffb4';
  for(const k of [1/3,2/3])circle(c,0,0,r*k,null,'#9fffb495',.95);
  c.strokeStyle='#9fffb4b0';c.lineWidth=1;c.beginPath();
  for(let i=0;i<36;i++){
    const a=i*tau/36,dx=Math.sin(a),dy=Math.cos(a),b=r-(i%3?4:8);
    c.moveTo(r*dx,r*dy);c.lineTo(b*dx,b*dy);
  }
  c.stroke();
  for(const site of coast.landmarks||[]){
    const x=(site.x-f.pos.x)*scale,y=(site.z-f.pos.z)*scale;
    if(x*x+y*y<r*r)circle(c,x,y,2,null,'#a5ffe8b0',1);
  }
  for(const city of cities){
    const x=(city.x-f.pos.x)*scale,y=(city.z-f.pos.z)*scale;
    drawDistrict(c,city,x,y,scale,ice);
  }
  if(canyon){
    const j=Math.floor((m.station||0)/40);
    const bends=[];
    for(let i=Math.max(0,j-100);i<Math.min(passLine.length,j+111);i+=3){
      const [x,z]=passLine[i];
      bends.push([(x-f.pos.x)*scale,(z-f.pos.z)*scale]);
    }
    line(c,'#0c211f',7,...bends);
    line(c,'#9dffbc',2,...bends);
  }
  const point=p=>[(p.x-f.pos.x)*scale,(p.z-f.pos.z)*scale];
  const [ax,ay]=point(field);
  const [bx,by]=point(carrier);
  const deck=m.battle?'#ff998f':ice,runway=m.battle?'#85dcff':ice;
  line(c,ink,6,[bx,by+5],[bx,by-5]);line(c,deck,3,[bx,by+5],[bx,by-5]);
  const cross=runwayEnds.map(point);
  line(c,ink,4,...cross);line(c,runway,2,...cross);
  line(c,ink,4,[ax,ay-1600*scale],[ax,ay+1600*scale]);
  line(c,runway,2,[ax,ay-1600*scale],[ax,ay+1600*scale]);
  if(m.battle){
    // A home mark at the edge keeps the return course visible in a fight.
    const red=m.team==='red',x=red?bx:ax,y=red?by:ay,d=Math.hypot(x,y);
    if(d>r){
      c.save();c.translate(x*(r-9)/d,y*(r-9)/d);c.rotate(f.heading);
      polygon(c,[[-5,4],[-5,-1],[0,-6],[5,-1],[5,4]],red?deck:runway,ink,2);
      c.restore();
    }
  }
  const {points,index}=mapRoute(m);
  const path=points.slice(index).map(point);
  if(path.length){
    if(!canyon){line(c,ink,3.6,[0,0],...path);line(c,amber,1.8,[0,0],...path)}
    for(const [px,py] of path)circle(c,px,py,3,amber,ink,1);
    const [dx,dz]=path[0],d=Math.hypot(dx,dz);
    const factor=Math.min(1,(r-6)/Math.max(1,d));
    diamond(c,dx*factor,dz*factor,5,amber,ink);
  }
  const wp=waypoint(f);
  if(m.tankers?.length){
    const tracked=activeTanker(f,m)?.target;
    for(const t of m.tankers){
      const [tx,ty]=point(t.pos),d=Math.hypot(tx,ty);
      if(d<15||d>r-7||t===tracked&&distance(t.pos,wp)*scale<14)continue;
      const tint=t===tracked?cyan:fuelInk;
      circle(c,tx,ty,4,ink,tint,1.4);
      line(c,tint,1.75,[tx,ty],[tx+Math.sin(t.heading)*8,ty-Math.cos(t.heading)*8]);
    }
  }
  if(wp){
    const [dx,dz]=point(wp),k=Math.min(1,(r-8)/Math.max(1,Math.hypot(dx,dz)));
    c.setLineDash([4,4]);line(c,cyan,1.65,[0,0],[dx*k,dz*k]);c.setLineDash([]);
    circle(c,dx*k,dz*k,6.5,null,cyan,2);
    if(!path.length)circle(c,dx*k,dz*k,1.6,cyan);
  }
  const nx=-Math.sin(f.heading)*(r-11),ny=-Math.cos(f.heading)*(r-11);
  c.rotate(f.heading);
  label(c,'N',nx,ny,13,paper,'center','Mono');
  jet(c,0,0,0,true);
  circle(c,0,0,r-.8,null,green,1.5);
  c.restore();
}

// Select the smallest practical view that still contains the remaining route,
// current position and, when nearby, the airfield. Never let altitude zoom it.
function extent(f,m,w,h,fit=false){
  const all=[f.pos,...(m.path||[]).slice(m.index)];
  if(mapContact(m))all.push(mapContact(m));
  if(m.air&&m.sandbox&&m.lead)all.push(m.lead);
  if(waypoint(f))all.push(waypoint(f));
  // Initially include a reachable donor without shrinking the whole
  // route to a dot. Fit shows every active tanker in the patrol area.
  if(m.tankers?.length){
    if(fit)for(const t of m.tankers)all.push(t.pos);
    else{
      const nearest=activeTanker(f,m)?.target||m.tankers.reduce((a,b)=>
        distance(a.pos,f.pos)<distance(b.pos,f.pos)?a:b);
      all.push(nearest.pos);
    }
  }
  if(m.battle||!m.id&&distance(f.pos,field)<42000)all.push(carrier,field);
  if(distance(f.pos,field)<42000)all.push(field,{x:0,z:-7300});
  const xs=all.map(p=>p.x),zs=all.map(p=>p.z);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  const step=Math.max(30500/Math.max(w,h),(maxX-minX)/Math.max(w*.55,w-230),
    (maxZ-minZ)/Math.max(h*.58,h-160));
  return {step,x:(minX+maxX-w*step)/2,z:(minZ+maxZ-h*step)/2};
}
function unit(step){
  const n=step*100/NM,scale=10**Math.floor(Math.log10(n));
  return Math.round((n<2*scale?1:n<5*scale?2:5)*scale*100)/100;
}
function grid(c,at,step,w,h){
  const [x,y]=at(0,0);
  const spacing=unit(step)*2*NM/step;
  c.strokeStyle='#eff7e629';c.lineWidth=1;c.beginPath();
  for(let i=x%spacing;i<w;i+=spacing){c.moveTo(i,0);c.lineTo(i,h)}
  for(let i=y%spacing;i<h;i+=spacing){c.moveTo(0,i);c.lineTo(w,i)}
  c.stroke();
  for(const route of [...coast.roads||[],...regionalRoads.map(r=>r.path)]){
    const dots=route.map(([x,z])=>at(x,z));
    line(c,'#372c28ba',3.3,...dots);line(c,'#e7c386',1.6,...dots);
  }
}
function key(c,w,h,step){
  const x=22,y=h-23,n=unit(step),len=n*NM/step;
  c.fillStyle='#081a2bd9';c.fillRect(x-9,y-24,len+88,38);
  c.fillStyle=paper;c.fillRect(x,y-2,len,5);
  c.fillStyle=ink;c.fillRect(x+len*.5,y-1,len*.5-1,3);
  for(const z of [x,x+len*.5,x+len])line(c,paper,1.6,[z,y-5],[z,y+4]);
  label(c,n+' NM',x+len+9,y-4,15,paper,'left','Mono',false);
  label(c,'0',x,y-13,12,paper,'left','Mono',false);
  if(w>610&&h>360){
    const base=w-255;
    c.fillStyle='#081a2bd9';c.fillRect(base-12,y-24,254,38);
    for(let i=0;i<15;i++){
      const k=(224+Math.floor(i*800/FT))*3;
      c.fillStyle='rgb('+tints[k]+','+tints[k+1]+','+tints[k+2]+')';
      c.fillRect(base+15*i,y-2,15,9);
    }
    for(const [text,dx,a] of [['0',0,'left'],['6k',112,'center'],['12k FT',225,'right']])
      label(c,text,base+dx,y-13,14,paper,a,'Mono',false);
  }
  if(h<340){label(c,'↑ N',21,21,17,paper);return}
  c.save();c.translate(w-36,49);c.scale(.66,.66);
  circle(c,0,0,38,'#091929cb','#cfebeab3',1);
  for(let i=0;i<24;i++){
    line(c,'#f7fafacc',1.3,[0,37],[0,i%6?33:29]);c.rotate(tau/24);
  }
  polygon(c,[[0,-24],[10,15],[0,10],[-10,15]],paper);
  polygon(c,[[0,-24],[10,15],[0,10]],'#ffae31');
  label(c,'N',0,-43,22,paper,'center');
  c.restore();
}

function windsock(c,x,y){
  line(c,ink,5,[x,y+13],[x,y-13]);line(c,'#dee8eb',2,[x,y+13],[x,y-13]);
  polygon(c,[[x+1,y-13],[x+20,y-4],[x+18,y+2],[x+1,y-3]],'#ff7839',ink,3);
  polygon(c,[[x+6,y-10],[x+11,y-8],[x+10,y-1],[x+5,y-2]],paper);
}
function airfield(c,at,step){
  const [x,y]=at(field.x,field.z),a=1600/step;
  c.setLineDash([8,7]);
  line(c,'#f3fafdb0',1.5,[x,y-a-2.6*NM/step],[x,y+a+2.6*NM/step]);
  c.setLineDash([]);
  const cross=runwayEnds.map(p=>at(p.x,p.z));
  line(c,ink,12,...cross);line(c,ice,7,...cross);line(c,ink,3,...cross);
  c.fillStyle=ink;c.fillRect(x-8,y-a-2,16,a*2+4);
  c.fillStyle=ice;c.fillRect(x-5,y-a,10,a*2);
  c.fillStyle=ink;c.fillRect(x-2,y-a+3,4,a*2-6);
  windsock(c,x+21,y-14);
  return [x,y];
}
function beacon(c,x,y){
  line(c,'#162431',4,[x,y],[x,y-9]);
  line(c,'#ffdb83',2,[x,y],[x,y-8]);
  circle(c,x,y,5,ink,'#fff4ca',1.5);
  circle(c,x,y,2,'#ffdb83');
  line(c,'#ffe29c',2,[x-9,y-5],[x-3,y-8],[x+3,y-8],[x+9,y-5]);
}
function turbine(c,x,y){
  circle(c,x,y,14,'#113047bd','#accfdb88');
  c.save();c.translate(x,y);
  for(let i=0;i<3;i++){
    polygon(c,[[-1,0],[-1,-11],[2,-4],[1,0]],'#deedf1');
    c.rotate(tau/3);
  }
  c.restore();
}
function port(c,x,y){
  circle(c,x,y,10,ink,'#c7efffcc');
  circle(c,x,y-4,2,null,paper,1.4);
  line(c,paper,1.7,[x,y-1],[x,y+6]);
  line(c,paper,1.7,[x-6,y+1],[x-4,y+4],[x,y+6],[x+4,y+4],[x+6,y+1]);
}

// Reserve occupied space before placing text. Route and field names win over
// geographic labels and the terrain spot heights, including on narrow screens.
function labels(c,w,h,compact){
  const occupied=[h<340?[0,0,60,40]:[w-78,0,w,84],[0,h-54,202,h],[w-72,h/2-96,w,h/2+96]];
  if(w>610&&h>360)occupied.push([w-283,h-62,w,h]);
  function reserve(x,y,r){occupied.push([x-r,y-r,x+r,y+r])}
  function room(l,t,r,b){
    return l>=12&&t>=8&&r<=w-12&&b<=h-10&&
      !occupied.some(([x0,y0,x1,y1])=>l<x1+5&&r>x0-5&&t<y1+3&&b>y0-3);
  }
  function text(s,x,y,color,primary=false,right=false,hit=null){
    const size=(primary?19:16)-(compact?2:0);
    c.font='700 '+size+'px Cond, sans-serif';
    const pair=Array.isArray(s),half=size*(pair?1.06:.56);
    const len=pair?Math.max(...s.map(row=>c.measureText(row).width)):c.measureText(s).width;
    const margin=hit?25:primary?18:14;
    const dx=right?1:-1;
    const candidates=[[dx*margin,0],[-dx*margin,0],[dx*margin,-24],[-dx*margin,-24],
      [dx*margin,24],[-dx*margin,24],[dx*margin,-41],[-dx*margin,-41]];
    if(hit)for(const side of [1,-1]){
      for(const v of pair?[42,61,88,116,148]:[33,61,88])candidates.push([0,v*side]);
      for(const v of [61,85])candidates.push([margin,v*side],[-margin,v*side]);
    }
    if(pair)for(const gap of [48,84,120]){
      for(const v of [0,35,-35,70,-70,105,-105])candidates.push([gap,v],[-gap,v]);
    }
    for(const [xo,yo] of candidates){
      const l=xo?x+xo-(xo<0?len:0):clamp(x-len/2,12,w-12-len);
      const t=y+yo-half,b=t+2*half,r=l+len;
      if(!room(l,t,r,b))continue;
      occupied.push([l,t,r,b]);
      if(hit)hit.box=[l,t,r,b];
      if(Math.abs(yo)>5||Math.abs(xo)>margin)line(c,'#dae9e4af',1.2,[x,y],
        [x+xo-Math.sign(xo)*3,y+yo+(xo?0:-Math.sign(yo)*half)]);
      if(pair){
        label(c,s[0],l,y+yo-size*.52,size,color);
        label(c,s[1],l,y+yo+size*.52,size,color);
      }else label(c,s,l,y+yo,size,color);
      return true;
    }
    return false;
  }
  return {text,reserve,room};
}

// Leave the pilot and landing sites selectable at close formation. If a
// tanker would cover one of them, use a leader to its actual position.
function tankerPins(m,selected,point,notes,w,h){
  const pins=[];
  for(const t of m.tankers||[]){
    const [x,y]=point(t.pos);
    if(x<0||y<0||x>w||y>h)continue;
    let tx=x,ty=y;
    for(const [dx,dy] of [[0,0],[0,-50],[0,50],[52,0],[-52,0],[-47,-47],[47,-47],[-47,47],[47,47],[-94,0],[94,0]]){
      if(notes.room(x+dx-16,y+dy-16,x+dx+16,y+dy+16)){
        tx=x+dx;ty=y+dy;break;
      }
    }
    notes.reserve(tx,ty,16);
    const active=t===selected;
    pins.push({t,x,y,tx,ty,active,color:active?cyan:fuelInk});
  }
  return pins.sort((a,b)=>+b.active-+a.active);
}
function tankerSymbols(c,pins,notes,step){
  for(const pin of pins){
    const {x,y,tx,ty,active,color,t}=pin;
    if(x!==tx||y!==ty)line(c,color,1.3,[x,y],[tx,ty]);
    else{
      // A short heading vector projects approximately ten seconds ahead.
      const len=clamp(t.speed*10/step,25,64);
      c.setLineDash([4,4]);
      line(c,color,1.6,[x,y],[x+Math.sin(t.heading)*len,y-Math.cos(t.heading)*len]);
      c.setLineDash([]);
    }
    // Fall back to a two-line tag before dropping altitude on phones.
    const rows=[t.name.toUpperCase(),altitude(t.pos)];
    if(!notes.text(rows.join('  ·  '),tx,ty,color,true,true,pin)&&
       !notes.text(rows,tx,ty,color,false,true,pin))
      notes.text(rows[0],tx,ty,color,true,true,pin);
  }
  for(const {tx,ty,active,color,t} of pins){
    c.save();c.translate(tx,ty);c.rotate(t.heading);
    circle(c,0,0,16,ink,color,active?3:1.4);
    polygon(c,[[0,-13],[2,-10],[2,-4],[13,2],[13,4],[2,1],[1.5,7],[6,10],[6,11],
      [0,10],[-6,11],[-6,10],[-1.5,7],[-2,1],[-13,4],[-13,2],[-2,-4],[-2,-10]],color);
    c.restore();
  }
}
function tankerAt(pins,px,py){
  let nearest=null,best=23;
  for(const {t,tx,ty,box} of pins){
    const d=Math.hypot(tx-px,ty-py);
    if(d<best){best=d;nearest=t}
    if(box&&px>=box[0]&&px<=box[2]&&py>=box[1]-3&&py<=box[3]+3)return t;
  }
  return nearest;
}
function heights(c,box,w,h,at,notes){
  const peaks=[];
  const d=box.step*7;
  for(let a=0;a<5;a++)for(let b=0;b<3;b++){
    let peak=850,px,pz;
    for(let x=box.x+(a*w/5+16)*box.step;x<box.x+((a+1)*w/5-16)*box.step;x+=d){
      for(let z=box.z+(b*h/3+15)*box.step;z<box.z+((b+1)*h/3-15)*box.step;z+=d){
        const alt=ground(x,z);
        if(alt>peak){peak=alt;px=x;pz=z}
      }
    }
    if(px!==undefined)peaks.push([px,pz,peak]);
  }
  const drawn=[];
  for(const [x,z,alt] of peaks.sort((a,b)=>b[2]-a[2])){
    if(drawn.length===5)break;
    const [u,v]=at(x,z);
    if(v>h-60||drawn.some(([i,j])=>Math.hypot(i-u,j-v)<135))continue;
    if(!notes.text(Math.ceil(alt*FT/10)*10+'′',u,v,'#efeee3',false,true))continue;
    polygon(c,[[u,v-6],[u+6,v+5],[u-6,v+5]],ink,'#f9f5df',2);
    drawn.push([u,v]);
  }
}
function symbols(c,f,m,box,w,h){
  const compact=w<600||h<350,{step}=box;
  const at=(x,z)=>[(x-box.x)/step,(z-box.z)/step];
  const point=p=>at(p.x,p.z);
  const notes=labels(c,w,h,compact);
  const [px,py]=point(f.pos);
  const {points,index}=mapRoute(m);
  const route=points.map(point);
  c.save();c.lineJoin='round';
  grid(c,at,step,w,h);
  const [ax,ay]=airfield(c,at,step);
  const [cx,cy]=point(carrier),size=Math.max(11,160/step);
  c.setLineDash([6,5]);line(c,ice,1.5,[cx,cy+size],[cx,cy+size+2300/step]);c.setLineDash([]);
  const beam=Math.max(4,25/step);
  polygon(c,[[cx-beam,cy+size],[cx-beam,cy-size*.65],[cx,cy-size],[cx+beam,cy-size*.65],[cx+beam,cy+size]],ice,ink,2);
  notes.reserve(px,py,22);
  const selected=activeTanker(f,m)?.target;
  if(m.tankers?.length){
    notes.reserve(ax,ay,12);notes.reserve(cx,cy,12);
  }
  const pins=tankerPins(m,selected,point,notes,w,h);
  if(m.battle){
    notes.text(compact?'RED  ·  CARRIER':'RED  ·  CARRIER  ·  360°',cx,cy,'#ff998f',true);
    notes.text(compact?'BLUE  ·  NORTH COAST':'BLUE  ·  NORTH COAST  ·  36 / 18',ax,ay,'#85dcff',true);
  }else notes.text('CARRIER  ·  360°',cx,cy,ice,true);
  const wp=waypoint(f);
  if(wp)notes.reserve(...point(wp),16);
  for(const [x,y] of route)notes.reserve(x,y,10);
  for(const [x,z] of beacons) {
    const [u,v]=at(x,z);
    if(Math.hypot(px-u,py-v)<27||route.some(([i,j])=>Math.hypot(i-u,j-v)<22))continue;
    beacon(c,u,v);notes.reserve(u,v,8);
  }
  const [hx,hy]=at(1000,1250);
  if(Math.hypot(hx-px,hy-py)>32){port(c,hx,hy);notes.reserve(hx,hy,11)}
  for(const [x,z] of windFarms){
    const [u,v]=at(x,z);
    if(u<16||u>w-16||v<16||v>h-16)continue;
    turbine(c,u,v);notes.reserve(u,v,14);
  }
  const len=NM*1.8/step;
  c.setLineDash([7,5]);
  line(c,'#faffffdb',1.7,[px,py],[px+len*Math.sin(f.heading),py-len*Math.cos(f.heading)]);
  c.setLineDash([]);
  if(route.length){
    const path=[[px,py],...route.slice(index)];
    line(c,'#1a1b1dcc',6,...path);
    line(c,amber,3.25,...path);
    if(index>0){
      c.setLineDash([5,6]);line(c,'#b4f6df',2,...route.slice(0,index),[px,py]);c.setLineDash([]);
    }
    for(const [i,[x,y]] of route.entries()) {
      const active=i===index;
      const color=active?amber:i<index?'#8edbba':'#ffe9ad';
      if(active)circle(c,x,y,14,null,amber,2);
      diamond(c,x,y,active?9:7,color,ink);
      if(m.strike){
        const label=i===m.path.length-2?m.strike.plan.label.toUpperCase():i===m.path.length-1?'EXIT':
          Math.round(m.path[i].y*3.28084)+' FT';
        notes.text(label,x,y,color,true);
      }
      if(m.id===2)notes.text(gateName(i),x,y,color,true,i>=3);
      if(m.id===8)notes.text('PASS '+(i+1),x,y,color,true,i>=4);
      if(m.id===25&&!active)notes.text('GATE '+(i+1),x,y,color,true,i>=4);
      if(m.id===21&&!active)notes.text(['TENDER','SUPPLY SHIP','EXIT'][i],x,y,color,true);
      if(!baseTarget(m)&&(m.online||m.sandbox||m.id===3||m.id===5))notes.text(m.id===5?'DRONE':contactName(m),x,y,color,true);
      if(m.id===6)notes.text(['LOW','DISH','RIDGE','BAY','RELAY A','RELAY B','EXIT'][i],x,y,color,true,i>3);
      if(m.id===7)notes.text('JAMMER '+(i+1),x,y,color,true,i===1);
      if(active&&m.storyFlight?.label&&!m.strike)notes.text(m.storyFlight.label,x,y,color,true);
    }
  }
  if(wp){
    const [x,y]=point(wp);
    c.setLineDash([10,7]);
    line(c,ink,5,[px,py],[x,y]);line(c,cyan,2.7,[px,py],[x,y]);
    c.setLineDash([]);
    if(!selected){
      circle(c,x,y,13,null,ink,6);circle(c,x,y,13,null,cyan,3);
      circle(c,x,y,3.5,cyan,ink,2);
      notes.text('WP',x,y,cyan,true,true);
    }else if(distance(wp,selected.pos)/step>38){
      // The moving join point and the tanker's own position are distinct.
      diamond(c,x,y,8,cyan,ink);
      notes.text('JOIN',x,y,cyan,true,true);
    }
  }
  if(m.air&&m.sandbox&&m.lead&&!m.freeAim&&m.surfaceLabel){
    const [x,y]=point(m.lead);
    diamond(c,x,y,7,ice,ink);
    notes.text(m.surfaceLabel,x,y,ice,true);
  }
  const right= ax<w-(compact?285:238);
  if(!m.battle)notes.text('NORTH COAST   36 / 18   11 / 29',ax+(right?34:-7),ay-12,ice,true,right);
  notes.reserve(ax,ay,1600/step);
  tankerSymbols(c,pins,notes,step);
  for(const city of cities){
    const [u,v]=point(city),half=Math.max(4,720/step);
    if(u<-half||u>w+half||v<-half||v>h+half)continue;
    drawDistrict(c,city,u,v,1/step,ice);
    notes.text(city.name.toUpperCase(),u,v,ice);
  }
  const [ferryX,ferryZ]=point({x:46400,z:-4875});
  if(ferryX>0&&ferryX<w&&ferryZ>0&&ferryZ<h&&step<42)
    notes.text('SUMMIT FERRY',ferryX,ferryZ,ice);
  for(const {name,focus} of regionStarts){
    if(!focus)continue;
    const [u,v]=at(...focus);
    if(u<8||u>w-8||v<8||v>h-8)continue;
    if(notes.text(name.toUpperCase(),u,v,'#fff3cd'))circle(c,u,v,3,'#fff3cd',ink,1);
  }
  if(!compact){
    for(const {name,x,z} of coast.landmarks||[]){
      const [u,v]=at(x,z);
      if(u<16||u>w-16||v<16||v>h-16)continue;
      circle(c,u,v,3,ice,ink,1);
      notes.text(name.toUpperCase(),u,v,'#dcf5ed');
    }
    notes.text('LIGHTHOUSE PT',...at(-1125,1750),'#f3f2dc');
    for(const [x,z] of windFarms){
      const [u,v]=at(x,z);
      if(u>=16&&u<=w-16&&v>=16&&v<=h-16)notes.text('WIND FARM',u,v,'#c6e3e8');
    }
    heights(c,box,w,h,at,notes);
  }
  jet(c,px,py,f.heading,false);
  key(c,w,h,step);
  c.restore();
  return pins;
}

// While moving, transform the last detailed survey with the map and fill
// newly exposed terrain from the same seamless relief as the radar scope.
function background(c,box,w,h,detail){
  const len=span/box.step;
  const start=v=>-(((v/span+.5)%1+1)%1)*len;
  for(let x=start(box.x);x<w;x+=len)for(let y=start(box.z);y<h;y+=len)
    c.drawImage(raster,x,y,len+.4,len+.4);
  if(detail){
    const k=detail.step/box.step;
    c.drawImage(detail.image,(detail.x-box.x)/box.step,(detail.z-box.z)/box.step,
      detail.image.width*k,detail.image.height*k);
  }
}

function mapContact(m){
  return m.target||(m.freeAim?m.lead:null);
}
function mapRoute(m){
  const mark=mapContact(m),index=m.index||0;
  // An escort or intercept can leave the planned route temporarily.
  if(m.path?.length&&(!m.storyFlight||m.path[index]===mark))return {points:m.path,index};
  return {points:mark?[mark]:[],index:0};
}
function contactName(m){
  return m.online||!m.sandbox?'CONTACT':m.air&&!m.freeAim?'JET':m.surfaceLabel||'SITE';
}

export function drawMap(canvas,f,m,weather=''){
  warmChart();
  const c=canvas.getContext('2d'),panel=canvas.closest('#panel');
  const status=panel.querySelector('#chartStatus'),clear=panel.querySelector('#chartClear');
  const [pilot,fix,sky]=panel.querySelector('#chartInfo').children;
  const redHome=m.battle&&m.team==='red',objective=baseTarget(m);
  const markPoint=mapContact(m),target=markPoint||(redHome?carrier:field);
  const name=!markPoint?(redHome?'CARRIER':'RWY 36'):objective?objective:m.online||m.sandbox||m.id===3?contactName(m):
    m.strike?(m.phase===3?'EXIT':m.phase===0?'GATE':m.strike.plan.label.toUpperCase()):m.id===2?gateName(m.index):m.id===8?'PASS '+(m.index+1):m.id===5?'DRONE':
    m.id===6?(m.index===1?'DISH':'ROUTE'):m.id===7?'SHIP':m.storyFlight?.label||'RWY 36';
  pilot.textContent='HDG '+headingText(f.heading)+'°  ·  '+Math.round(f.pos.y*FT).toLocaleString('en-US')+' FT';
  fix.textContent=name+'  '+brg(f.pos,target)+'  /  '+nautical(distance(f.pos,target));
  sky.textContent=weather||'RWY 36 / 18   11 / 29';

  let w,h,box,detail,frame,timer,crosshair=false,pins=[],selected,selectedCourse;
  let buffer=document.createElement('canvas');
  const pointers=new Map();
  function paint(){
    frame=null;
    background(c,box,w,h,detail);
    pins=symbols(c,f,m,box,w,h);
    if(crosshair){
      for(const [color,width] of [[ink,4],[cyan,2]])for(const d of [-1,1]){
        line(c,color,width,[w/2+6*d,h/2],[w/2+16*d,h/2]);
        line(c,color,width,[w/2,h/2+6*d],[w/2,h/2+16*d]);
      }
    }
  }
  function invalidate(){
    if(frame==null)frame=requestAnimationFrame(paint);
  }
  function refresh(){
    invalidate();
    clearTimeout(timer);
    // Work in interruptible strips. Never show a mixture of two survey
    // extents if the pilot drags again while contours are being generated.
    const scale=Math.min(1,Math.sqrt(1200000/(w*h))),step=box.step/scale;
    let j=0;
    function strip(){
      if(!j){buffer.width=Math.ceil(w*scale);buffer.height=Math.ceil(h*scale)}
      const rows=Math.min(buffer.height-j,Math.ceil(86000/buffer.width));
      relief(buffer.getContext('2d'),buffer.width,rows,box.x,box.z+j*step,step,true,j);
      j+=rows;
      if(j<buffer.height){timer=setTimeout(strip,0);return}
      const image=buffer;
      buffer=detail?.image||document.createElement('canvas');
      detail={...box,image,step};invalidate();
    }
    timer=setTimeout(strip,90);
  }
  function resize(){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    // A multiplayer room may close while this modal is open.
    if(canvas.isConnected===false||canvas.parentElement?.closest('[hidden]')){dispose();return}
    if(!width||!height||w===width&&h===height)return;
    if(box){
      box.x+=(w-width)*box.step/2;
      box.z+=(h-height)*box.step/2;
    }else box=extent(f,m,width,height);
    w=width;h=height;
    const dpr=Math.min(2,window.devicePixelRatio||1,Math.sqrt(5400000/(w*h)));
    canvas.width=Math.round(dpr*w);canvas.height=Math.round(dpr*h);
    c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    refresh();readout();
  }
  // Coordinates and input thresholds stay in CSS pixels. Preserve the world
  // point under the pointer or the pinch midpoint while changing scale.
  function move(x,y,dx,dy,factor=1){
    const step=factor===1?box.step:clamp(box.step*factor,1,Math.max(span/Math.min(w,h),extent(f,m,w,h,true).step));
    box.x+=x*(box.step-step)-dx*step;
    box.z+=y*(box.step-step)-dy*step;
    box.step=step;
    refresh();
  }
  function readout(){
    const nav=guidance(f),t=activeTanker(f,m)?.target,hasTankers=!!m.tankers?.length;
    selected=t;selectedCourse=t&&headingText(t.heading);
    clear.hidden=!nav;
    status.classList.toggle('active',!!nav);
    if(nav){
      const {course,arrived,nm,point,ete}=nav;
      status.textContent=t?t.name.toUpperCase()+'  ·  '+altitude(t.pos)+(w<=980?'  ·  '+Math.round(t.ias)+' KT':''):
        arrived?'WP  ·  ARRIVED':'WP  '+course+'°  /  '+nm+' NM';
      const small=document.createElement('small');
      small.textContent=t?'TANKER  '+selectedCourse+'°  ·  '+Math.round(t.ias)+' KT  ·  Match speed behind it':
        (ete?'ETE '+ete+'  ·  ':'')+'ELEV '+altitude(point);
      status.append(small);
    }else if(padMode){
      status.innerHTML=(hasTankers?'A to mark or select a tanker':'A to mark  ·  B to resume')+'<small>Left stick to pan  ·  Triggers to zoom  ·  Y to clear</small>';
    }else if(hasTankers){
      status.innerHTML='Mark a point or select an Atlas tanker<small>Fit shows all tankers  ·  Drag to pan  ·  Scroll or pinch to zoom</small>';
    }else{
      status.innerHTML='Tap or click to set a waypoint<small>Drag to pan  ·  Scroll or pinch to zoom</small>';
    }
    invalidate();
  }
  function mark(px,py){
    if(m.tankers?.length){
      // A keypress or a gamepad can pan and mark in the same frame.
      if(frame!=null){cancelAnimationFrame(frame);paint()}
      const t=tankerAt(pins,px,py);
      if(t&&selectTanker(f,m,t.id)){readout();return}
    }
    const x=box.x+px*box.step,z=box.z+py*box.step;
    if(Math.hypot(x-carrier.x,z-carrier.z)<Math.max(32,box.step*17))
      setWaypoint(f,carrier.x,carrier.z,carrier.y);
    else setWaypoint(f,x,z,ground(x,z));
    readout();
  }
  function action(key){
    if(key==='clear'){clearWaypoint(f);readout()}
    else if(key==='aircraft'){
      box.x=f.pos.x-w*box.step/2;
      box.z=f.pos.z-h*box.step/2;
      refresh();
    }else if(key==='fit'){box=extent(f,m,w,h,true);refresh()}
    else move(w/2,h/2,0,0,key==='in'?1/1.5:1.5);
  }
  const lifetime=new AbortController();
  const listen=(el,type,fn,options={})=>el.addEventListener(type,fn,{...options,signal:lifetime.signal});
  for(const b of panel.querySelectorAll('[data-chart]')){
    if(b.dataset.chart==='fit'&&m.tankers?.length){
      b.title='Fit route and all tankers (Home)';
      b.setAttribute?.('aria-label',b.title);
    }
    listen(b,'click',()=>action(b.dataset.chart));
  }
  function coords(e){
    const rect=canvas.getBoundingClientRect();
    return {x:(e.clientX-rect.left)*w/rect.width,y:(e.clientY-rect.top)*h/rect.height};
  }
  listen(canvas,'wheel',e=>{
    e.preventDefault();crosshair=false;
    const {x,y}=coords(e);
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?h:1);
    move(x,y,0,0,Math.exp(clamp(pixels*(e.ctrlKey?.012:.0028),-.7,.7)));
  },{passive:false});
  let tap=false;
  listen(canvas,'pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return;
    if(canvas.style)canvas.style.cursor='';
    if(padMode){padMode=false;readout()}
    e.preventDefault();canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    tap=pointers.size===0;
    pointers.set(e.pointerId,coords(e));
    crosshair=false;invalidate();
  });
  function drag(e){
    const p=pointers.get(e.pointerId);
    if(!p){
      if(e.pointerType==='mouse'&&m.tankers?.length&&canvas.style){
        const {x,y}=coords(e);
        canvas.style.cursor=tankerAt(pins,x,y)?'pointer':'';
      }
      return;
    }
    const q=coords(e),dx=q.x-p.x,dy=q.y-p.y;
    if(tap&&Math.hypot(dx,dy)<(e.pointerType==='touch'?8:5))return;
    tap=false;canvas.classList.add('panning');
    if(pointers.size===2){
      const [a,b]=pointers.values(),r=p===a?b:a;
      const ratio=Math.max(8,distance2D(p,r))/Math.max(8,distance2D(q,r));
      move((p.x+r.x)/2,(p.y+r.y)/2,dx/2,dy/2,ratio);
    }else move(0,0,dx,dy);
    pointers.set(e.pointerId,q);
  }
  function distance2D(p,q){return Math.hypot(q.x-p.x,q.y-p.y)}
  function release(e){
    if(!pointers.has(e.pointerId))return;
    if(e.type==='pointerup'){
      drag(e);
      if(tap){
        const {x,y}=coords(e);
        if(x>=0&&x<=w&&y>=0&&y<=h)mark(x,y);
      }
    }
    tap=false;pointers.delete(e.pointerId);
    if(!pointers.size)canvas.classList.remove('panning');
  }
  listen(canvas,'pointermove',drag);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(canvas,type,release);
  listen(panel,'keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const delta={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[e.code];
    const key={Equal:'in',NumpadAdd:'in',Minus:'out',NumpadSubtract:'out',Home:'fit',Delete:'clear'}[e.code];
    if(delta){
      canvas.focus({preventScroll:true});crosshair=true;
      move(0,0,...delta);
    }else if(key)action(key);
    else if(e.code==='Enter'&&e.target===canvas)mark(w/2,h/2);
    else return;
    e.preventDefault();
  });
  // The flight input loop is paused. Ignore buttons already down (notably
  // the X press that opened the chart) and leave only after B/X is released
  // so the same press cannot toggle the landing gear on resume.
  function gamepad(){
    try{return Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard')}
    catch{return null}
  }
  const initial=gamepad();
  let padMode=!!initial,padTimer,closing=false;
  if(initial){
    crosshair=true;
    let held=initial.buttons.map(b=>b.pressed);
    padTimer=setInterval(()=>{
      const pad=gamepad();
      if(!pad){clearInterval(padTimer);padMode=false;readout();return}
      const down=i=>pad.buttons[i]?.pressed;
      const press=i=>down(i)&&!held[i];
      if(press(1)||press(2))closing=true;
      if(closing&&!down(1)&&!down(2)){panel.querySelector('#close').click();return}
      const axis=n=>Math.abs(n)>.18?Math.sign(n)*(Math.abs(n)-.18)/.82:0;
      const dx=axis(pad.axes[0]),dy=axis(pad.axes[1]);
      const zoom=axis(pad.buttons[6]?.value-pad.buttons[7]?.value);
      if(dx||dy||zoom||press(0)||press(3)){
        if(!padMode){padMode=true;readout()}
        crosshair=true;
        if(dx||dy||zoom)move(w/2,h/2,-17*dx,-17*dy,Math.exp(.064*zoom));
        if(press(0))mark(w/2,h/2);
        if(press(3))action('clear');
      }
      held=pad.buttons.map(b=>b.pressed);
    },1000/30);
  }
  const observer=new ResizeObserver(resize);
  resize();
  observer.observe(canvas);
  // Solo charts pause simulation. A multiplayer tanker keeps flying, so
  // refresh its symbols without resampling the underlying terrain.
  const trafficTimer=m.online&&m.tankers?.length?setInterval(()=>{
    if(pointers.size)return;
    const t=activeTanker(f,m)?.target;
    if(t!==selected||t&&headingText(t.heading)!==selectedCourse)readout();
    else invalidate();
  },250):null;
  function dispose(){
    if(lifetime.signal.aborted)return;
    lifetime.abort();observer.disconnect();
    clearInterval(padTimer);clearInterval(trafficTimer);clearTimeout(timer);cancelAnimationFrame(frame);
    canvas.width=canvas.height=1;detail=buffer=null;
  }
  return dispose;
}

function drawDistrict(c,city,x,y,scale,color){
  c.save();c.strokeStyle=color;c.lineWidth=1.15;
  if(720*scale<5){
    c.beginPath();c.arc(x,y,2.45,0,Math.PI*2);c.stroke();
  }else{
    c.globalAlpha*=.69;
    c.beginPath();
    for(const {line,width} of cityPlan(city).roads){
      if(width<8&&scale<.035)continue;
      c.moveTo(x+line[0][0]*scale,y+line[0][1]*scale);
      for(const [u,v] of line)c.lineTo(x+u*scale,y+v*scale);
    }
    c.stroke();
  }
  c.restore();
}
