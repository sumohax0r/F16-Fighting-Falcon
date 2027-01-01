import {points as passLine,nearest} from './pass.js';
import {carrier,catapults,onDeck,airport as field} from './airfields.js';
import {ground,riverWater} from './terrain.js';
import {biomeWeights} from './biomes.js';
import {campaignRoute} from './chart-campaign.js';
import {sortieRoute} from './chart-sorties.js';
import {drawChartRoads} from './chart-roads.js';
import {chartPlaces} from './chart-places.js';
import {chartLabels,labelLeader} from './chart-labels.js';
import {cities,cityPlan,districtRadius} from './skyline-plan.js';
import {crosswind,crossPoint} from './field.js';
import {landmarks} from './landmarks.js';
import {clamp,headingText,NM,FT} from './flight.js';
import {waypoint,guidance,setWaypoint,clearWaypoint} from './navigation.js';
import {selectTanker} from './fuel-guide.js';
import {activeTanker} from './atlas-hud.js';

const tau = Math.PI*2, ink='#081b29', paper='#f4f8f6', amber='#ffbf45', ice='#98f5f4';
const cyan='#74efff',fuelInk='#acffd1',hostile='#ff8773';
const sea=[17,52,75],ocean='rgb('+sea.join(',')+')';
const runwayEnds=[-1,1].map(side=>{
  const [x,z]=crossPoint(0,side*crosswind.half);
  return {x:crosswind.x+x,z};
});
const carrierBeam=Math.max(...carrier.rim.map(([,port,starboard])=>Math.max(port,starboard)));
// The elevation survey starts 1,608 columns west and 2,448 rows north
// of the runway origin. World coordinates continue into open water.
export const chartBounds=Object.freeze({x:-40200,z:-61200,span:102400});
const {x:west,z:north,span}=chartBounds,east=west+span,south=north+span;
const pixels=768;
function smooth(t){
  t=clamp(t,0,1);
  return t*t*(3-2*t);
}
export function chartGround(x,z){
  return x<west||x>=east||z<north||z>=south?-224:ground(x,z);
}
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
// The HUD and the interactive chart share one north-up survey. Only the
// large chart needs a second, high-resolution pass for contours.
function relief(ctx,w,h,x,z,step,fine,offset=0){
  const stride=w+2,y=new Float32Array(stride*(h+2));
  for(let j=-1,i=0;j<=h;j++)for(let k=-1;k<=w;k++)y[i++]=chartGround(x+k*step,z+j*step);
  const image=ctx.createImageData(w,h),rgb=image.data,zone={};
  for(let row=0,out=0;row<h;row++){
    const v=z+row*step;
    for(let col=0,i=(row+1)*stride+1;col<w;col++,i++){
      const u=x+col*step,edge=Math.min(u-west,east-u,v-north,south-v);
      if(edge<=0){
        rgb[out++]=sea[0];rgb[out++]=sea[1];rgb[out++]=sea[2];rgb[out++]=255;continue;
      }
      const alt=y[i],river=alt>=0&&riverWater(u,v,alt),land=alt>=0&&!river;
      const dx=(y[i+1]-y[i-1])*.5,dz=(y[i+stride]-y[i-stride])*.5;
      const k=(224+(river?-42:clamp(Math.floor(alt),-224,3900)))*3;
      const slope=Math.sqrt(dx*dx+dz*dz);
      const shade=(.64*step+.55*(dx+dz))/Math.sqrt(step*step+slope*slope);
      let light=land?.74+.41*shade:.915+.13*shade;
      if(fine&&(land||step<35)){
        // Approximate perpendicular screen-space distance to each isoline.
        const interval=land?1000/FT:50;
        const level=Math.round(alt/interval);
        const distance=Math.abs(alt-level*interval)/(slope+.01);
        if(level!==0&&distance<.76&&slope>.84)light*=1-(1-distance/.76)*(land?.25:.17);
        if(Math.abs(alt)/(slope+.1)<.85&&slope>1.1)light=land?1.49:1.15;
      }
      biomeWeights(u,v,zone);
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
      // Let depth define the outline of the shelf. Keep shallow reefs,
      // suppress deep seabed noise and fade into open sea beyond the grid.
      const mix=land||river?1:Math.max(smooth(1+alt/44),
        smooth(edge/19500)*smooth((alt+118)/112));
      rgb[out++]=sea[0]+(r*light-sea[0])*mix;
      rgb[out++]=sea[1]+(g*light-sea[1])*mix;
      rgb[out++]=sea[2]+(b*light-sea[2])*mix;
      rgb[out++]=255;
    }
  }
  ctx.putImageData(image,0,offset);
}
export function warmChart(){
  if(raster)return;
  raster=document.createElement('canvas');
  raster.width=raster.height=pixels;
  relief(raster.getContext('2d'),pixels,pixels,west,north,span/pixels,false);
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
function jet(c,x,y,a,small,scale=1){
  c.save();c.translate(x,y);c.rotate(a);
  if(scale!==1)c.scale(scale,scale);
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
const altitude=p=>Math.round(p.y*FT).toLocaleString('en-US')+' FT';
const inCanyon=m=>m.id===8||m.id===25||m.id===5||m.id===18;

// The compass rotates with the aircraft. Only resizing changes the ticks.
let compassTicks,compassRadius;
function drawTicks(c,r){
  c.strokeStyle='#9fffb4b0';c.lineWidth=1;
  if(compassTicks&&compassRadius===r){c.stroke(compassTicks);return}
  const path=typeof Path2D==='function'?new Path2D():c;
  if(path===c)c.beginPath();
  for(let i=0;i<36;i++){
    const a=i*tau/36,dx=Math.sin(a),dy=Math.cos(a),b=r-(i%3?4:8);
    path.moveTo(r*dx,r*dy);path.lineTo(b*dx,b*dy);
  }
  if(path===c)c.stroke();
  else{compassRadius=r;compassTicks=path;c.stroke(path)}
}
function radarStroke(c,border,width,color,inner){
  c.strokeStyle=border;c.lineWidth=width;c.stroke();
  c.strokeStyle=color;c.lineWidth=inner;c.stroke();
}

export function miniMap(c,f,m,x,y,r){
  warmChart();
  const canyon=inCanyon(m);
  const scale=r/(canyon?3300:6*NM),len=scale*span;
  c.save();c.translate(x,y);c.lineJoin='round';
  c.beginPath();c.arc(0,0,r,0,tau);c.clip();
  c.rotate(-f.heading);
  circle(c,0,0,r,'#031e1ac4');
  c.globalAlpha=.27;
  const u=(west-f.pos.x)*scale,v=(north-f.pos.z)*scale;
  if(u<r&&v<r&&u+len>-r&&v+len>-r)c.drawImage(raster,u,v,len,len);
  c.globalAlpha=1;
  const green='#9fffb4';
  for(const k of [1/3,2/3])circle(c,0,0,r*k,null,'#9fffb495',.95);
  drawTicks(c,r);
  for(const site of landmarks){
    const x=(site.x-f.pos.x)*scale,y=(site.z-f.pos.z)*scale;
    if(x*x+y*y<r*r)circle(c,x,y,2,null,'#a5ffe8b0',1);
  }
  // Reject only districts whose entire street grid (plus the stroke or
  // small-scale marker) is beyond the clip, even at a diagonal heading.
  const reach=r+districtRadius*scale+4;
  for(const city of cities){
    const x=(city.x-f.pos.x)*scale,y=(city.z-f.pos.z)*scale;
    if(Math.abs(x)<reach&&Math.abs(y)<reach)drawDistrict(c,city,x,y,scale,ice);
  }
  if(canyon){
    const j=Math.floor((m.station||0)/40);
    c.beginPath();
    for(let i=Math.max(0,j-100);i<Math.min(passLine.length,j+111);i+=3){
      const [x,z]=passLine[i];
      c.lineTo((x-f.pos.x)*scale,(z-f.pos.z)*scale);
    }
    radarStroke(c,'#0c211f',7,'#9dffbc',2);
  }
  const point=p=>[(p.x-f.pos.x)*scale,(p.z-f.pos.z)*scale];
  const [ax,ay]=point(field);
  const [bx,by]=point(carrier);
  const deck=m.battle?'#ff998f':ice,runway=m.battle?'#85dcff':ice;
  c.beginPath();c.moveTo(bx,by+5);c.lineTo(bx,by-5);radarStroke(c,ink,6,deck,3);
  c.beginPath();
  for(const p of runwayEnds)c.lineTo((p.x-f.pos.x)*scale,(p.z-f.pos.z)*scale);
  radarStroke(c,ink,4,runway,2);
  c.beginPath();c.moveTo(ax,ay-1600*scale);c.lineTo(ax,ay+1600*scale);
  radarStroke(c,ink,4,runway,2);
  if(m.battle){
    // A home mark at the edge keeps the return course visible in a fight.
    const red=m.team==='red',x=red?bx:ax,y=red?by:ay,d=Math.hypot(x,y);
    if(d>r){
      c.save();c.translate(x*(r-9)/d,y*(r-9)/d);c.rotate(f.heading);
      polygon(c,[[-5,4],[-5,-1],[0,-6],[5,-1],[5,4]],red?deck:runway,ink,2);
      c.restore();
    }
  }
  // The HUD runs every frame. Keep the live lock ahead of a chapter's
  // planned gates without building the large chart's label catalogue.
  const mark=m.target||(m.freeAim?m.lead:null),index=m.index||0;
  const path=m.path?.length&&(!m.storyFlight||m.path[index]===mark)?
    m.path.slice(index).map(point):mark?[point(mark)]:[];
  if(path.length){
    if(!canyon){
      c.beginPath();c.moveTo(0,0);
      for(const [x,y] of path)c.lineTo(x,y);
      radarStroke(c,ink,3.6,amber,1.8);
    }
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

const mapRoute=m=>campaignRoute(m)||sortieRoute(m);

// Route fit and world overview are separate. In portrait the map shifts
// left slightly so the zoom controls never sit over the eastern coastline.
function overview(w,h){
  const right=w<h+70?58:0;
  const step=span/Math.max(1,Math.min(w-right-18,h-22));
  return {x:west+(span-(w+right)*step)/2,z:north+(span-h*step)/2,step,overview:true};
}

// Pan to either edge, including aircraft that have left the survey. Never
// wrap a waypoint or the aircraft to the opposite side of the chart.
function limitPan(box,w,h,f,m){
  const wp=waypoint(f),xs=[west,east,f.pos.x],zs=[north,south,f.pos.z];
  if(wp){xs.push(wp.x);zs.push(wp.z)}
  for(const {pos} of m.tankers||[]){xs.push(pos.x);zs.push(pos.z)}
  const dx=w*box.step/2,dz=h*box.step/2;
  box.x=clamp(box.x,Math.min(...xs)-dx-6000,Math.max(...xs)-dx+6000);
  box.z=clamp(box.z,Math.min(...zs)-dz-6000,Math.max(...zs)-dz+6000);
}
// Initially show the remaining route, current position and nearby airfield.
function extent(f,m,w,h,fit=false){
  const {points,index,contacts,track=[]}=mapRoute(m);
  const all=[f.pos,...points.slice(index),...track];
  if(!m.online||fit)all.push(...contacts);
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
  const nearby=distance(f.pos,field)<42000;
  if(m.battle||!m.id&&nearby)all.push(carrier,field);
  if(!m.id&&nearby)all.push(field,{x:0,z:-7300});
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
  c.strokeStyle='#eff7e61d';c.lineWidth=1;c.beginPath();
  for(let i=x%spacing;i<w;i+=spacing){c.moveTo(i,0);c.lineTo(i,h)}
  for(let i=y%spacing;i<h;i+=spacing){c.moveTo(0,i);c.lineTo(w,i)}
  c.stroke();
  drawChartRoads(c,at,step,w,h);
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
  if(step>190){
    line(c,ink,8,[x,y-7],[x,y+7]);line(c,ice,4,[x,y-7],[x,y+7]);
    line(c,ice,2,[x-5,y-5],[x+5,y-1]);
    return [x,y];
  }
  c.setLineDash([8,7]);
  line(c,'#f3fafdb0',1.5,[x,y-a-2.6*NM/step],[x,y+a+2.6*NM/step]);
  c.setLineDash([]);
  const cross=runwayEnds.map(p=>at(p.x,p.z));
  line(c,ink,12,...cross);line(c,ice,7,...cross);line(c,ink,3,...cross);
  c.fillStyle=ink;c.fillRect(x-8,y-a-2,16,a*2+4);
  c.fillStyle=ice;c.fillRect(x-5,y-a,10,a*2);
  c.fillStyle=ink;c.fillRect(x-2,y-a+3,4,a*2-6);
  if(step<45)windsock(c,x+21,y-14);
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

// Work in CSS pixels. Reserve labels in priority order but paint text last
// so a leader or a second symbol never runs through earlier lettering.
function labels(c,w,h,compact){
  const short=h<=265,tools=short?66:119;
  const blocked=[
    h<340?[0,0,60,40]:[w-70,0,w,80],[0,h-51,202,h],
    [w-(short?104:64),h/2-tools,w,h/2+tools]
  ];
  if(w>610&&h>360)blocked.push([w-271,h-51,w,h]);
  const layout=chartLabels(w,h,compact,blocked),rows=[];
  function text(s,x,y,color,{size=16,right=false,margin=12,range=100,hit}={}){
    if(x<0||y<0||x>w||y>h)return false;
    const lines=Array.isArray(s)?s:[s];
    size-=compact?2:0;
    c.font='700 '+size+'px Cond, sans-serif';
    const width=Math.max(...lines.map(row=>c.measureText(row).width));
    const pitch=size*1.06;
    const box=layout.place(x,y,width,pitch*lines.length,{right,margin,range});
    if(!box)return false;
    if(hit)hit.box=box;
    const leader=labelLeader(x,y,box,margin-7);
    if(leader){
      line(c,'#07192399',2.7,...leader);
      line(c,color,1.05,...leader);
    }
    for(const [i,row] of lines.entries())rows.push([row,box[0],box[1]+(i+.5)*pitch,size,color]);
    return true;
  }
  function paint(){for(const row of rows)label(c,...row)}
  return {...layout,text,paint};
}

// Leave the pilot and landing sites selectable at close formation. If a
// tanker would cover one of them, use a leader to its actual position.
function tankerPins(m,selected,point,notes,w,h,overview){
  const pins=[];
  for(const t of m.tankers||[]){
    const [x,y]=point(t.pos);
    if(x<0||y<0||x>w||y>h)continue;
    const active=t===selected,small=overview&&!active,r=small?8:16;
    let tx=x,ty=y;
    for(const [dx,dy] of [[0,0],[0,-50],[0,50],[52,0],[-52,0],[-47,-47],[47,-47],[-47,47],[47,47],[-94,0],[94,0]]){
      if(notes.room(x+dx-r,y+dy-r,x+dx+r,y+dy+r)){
        tx=x+dx;ty=y+dy;break;
      }
    }
    notes.reserve(tx,ty,r);
    pins.push({t,x,y,tx,ty,active,small,color:active?cyan:fuelInk});
  }
  return pins.sort((a,b)=>+b.active-+a.active);
}
function tankerSymbols(c,pins,notes,step){
  for(const pin of pins){
    const {x,y,tx,ty,small,color,t}=pin;
    if(x!==tx||y!==ty)line(c,color,1.3,[x,y],[tx,ty]);
    else if(!small){
      // A short heading vector projects approximately ten seconds ahead.
      const len=clamp(t.speed*10/step,25,64);
      c.setLineDash([4,4]);
      line(c,color,1.6,[x,y],[x+Math.sin(t.heading)*len,y-Math.cos(t.heading)*len]);
      c.setLineDash([]);
    }
    if(small)continue;
    // Fall back to a two-line tag before dropping altitude on phones.
    const rows=[t.name.toUpperCase(),altitude(t.pos)];
    const options={hit:pin,margin:24,right:true,range:220};
    if(!notes.text(rows.join('  ·  '),tx,ty,color,{...options,size:18,range:55})&&
       !notes.text(rows,tx,ty,color,options))
      notes.text(rows[0],tx,ty,color,options);
  }
  for(const {tx,ty,active,small,color,t} of pins){
    c.save();c.translate(tx,ty);c.rotate(t.heading);
    if(small)c.scale(.53,.53);
    circle(c,0,0,16,ink,color,active?3:1.4);
    polygon(c,[[0,-13],[2,-10],[2,-4],[13,2],[13,4],[2,1],[1.5,7],[6,10],[6,11],
      [0,10],[-6,11],[-6,10],[-1.5,7],[-2,1],[-13,4],[-13,2],[-2,-4],[-2,-10]],color);
    c.restore();
  }
}
function tankerAt(pins,px,py){
  let nearest=null,best=23;
  for(const {t,tx,ty,small,box} of pins){
    const d=Math.hypot(tx-px,ty-py);
    if(d<best&&(!small||d<13)){best=d;nearest=t}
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
        const alt=chartGround(x,z);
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
    if(!notes.room(u-6,v-6,u+6,v+6)||
       !notes.text(Math.ceil(alt*FT/10)*10+'′',u,v,'#efeee3',{size:14,right:true,range:16}))continue;
    notes.reserve(u,v,6);
    polygon(c,[[u,v-6],[u+6,v+5],[u-6,v+5]],ink,'#f9f5df',2);
    drawn.push([u,v]);
  }
}
const placeOrder=['city','town','region','port','bridge','wind','beacon','landmark','road'];
let places;
function geography(c,point,notes,w,h,step,mission,overview){
  places??=chartPlaces().filter(p=>placeOrder.includes(p.kind)).sort((a,b)=>
    placeOrder.indexOf(a.kind)-placeOrder.indexOf(b.kind));
  const smallWorld=overview&&(w<700||h<420);
  const detail=smallWorld?Infinity:overview?Math.max(100,step):step;
  const visible=[];
  for(const place of places){
    const {kind,name,maxStep}=place;
    if(detail>maxStep)continue;
    const [x,y]=point(place);
    if(x<0||y<0||x>w||y>h)continue;
    const text=name.toUpperCase();
    if(mission.some(p=>p.label===text&&distance(p,place)<step*30))continue;
    const city=kind==='city',town=kind==='town',region=kind==='region';
    const icon=step<=60&&{port,beacon,wind:turbine}[kind];
    let radius=icon?14:city&&!smallWorld?6:town||city?4:3;
    const fits=r=>notes.room(x-r,y-r,x+r,y+r);
    if(!fits(radius))radius=fits(3)?3:0;
    if(radius)notes.reserve(x,y,radius);
    visible.push({text,x,y,icon,radius,city,town,region});
  }
  for(const {text,x,y,icon,radius,city,town,region} of visible){
    const color=city?ice:town?paper:region?'#fff1c1':'#d7f4ef';
    const size=city?19:town?16:region?15:14;
    const placed=notes.text(text,x,y,color,{size,margin:radius+8,
      range:city?140:town?90:region?45:step<50?68:32,right:smallWorld?x>w*.5:x<w*.5});
    if(!radius||!placed&&!city&&!town)continue;
    if(icon&&radius===14)icon(c,x,y);
    else{
      circle(c,x,y,radius,color,ink,1.7);
      if(city)circle(c,x,y,radius*.45,ink);
    }
  }
}

// Connect surveyed canyon gates via the real bends. Straight chords across
// a switchback would point through the ridge instead of along the river.
function routeLine(c,legs,canyon,point,notes,color,width){
  if(legs.length<2)return;
  c.beginPath();
  let last,origin;
  function segment(p,force){
    const end=point(p);
    c.lineTo(...end);
    if(!origin){origin=end;return}
    // Match the river at chart scale without testing all 913 terrain
    // stations against every candidate label.
    if(!force&&Math.hypot(end[0]-origin[0],end[1]-origin[1])<24)return;
    notes.route(origin,end);origin=end;
  }
  for(const p of legs){
    if(canyon){
      const current=nearest(p);
      if(last&&last.offset<400&&current.offset<400){
        const direction=Math.sign(current.station-last.station);
        for(let i=Math.round(last.station/40)+direction;direction*(current.station-i*40)>0;i+=direction){
          const [x,z]=passLine[i];
          segment({x,z},false);
        }
      }
      last=current;
    }
    segment(p,true);
  }
  c.strokeStyle='#081722c9';c.lineWidth=width+2.6;c.stroke();
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}

function objective(c,{x,y,kind,active,color,past}){
  if(active){
    circle(c,x,y,15,null,ink,5);
    circle(c,x,y,15,null,amber,2.5);
  }
  if(kind==='target'){
    circle(c,x,y,8,ink,color,2.4);
    for(const d of [-1,1]){
      line(c,color,1.8,[x+4*d,y],[x+11*d,y]);
      line(c,color,1.8,[x,y+4*d],[x,y+11*d]);
    }
    circle(c,x,y,1.8,paper);
  }else if(kind==='friendly'){
    c.fillStyle=ink;c.fillRect(x-7,y-7,14,14);
    c.strokeStyle=color;c.lineWidth=2;c.strokeRect(x-6,y-6,12,12);
    circle(c,x,y,2.5,color);
  }else if(kind==='contact')circle(c,x,y,7,ink,color,2.5);
  else diamond(c,x,y,active?9:past?5:7,color,ink);
}

function symbols(c,f,m,box,w,h,plan,crosshair){
  const compact=w<600||h<350,{step}=box;
  const world=step===overview(w,h).step;
  const at=(x,z)=>[(x-box.x)/step,(z-box.z)/step];
  const point=p=>at(p.x,p.z);
  const notes=labels(c,w,h,compact);
  const [px,py]=point(f.pos);
  const {points,index,contacts,track=[]}=plan;
  c.save();c.lineJoin='round';
  grid(c,at,step,w,h);
  const [ax,ay]=airfield(c,at,step);
  const [cx,cy]=point(carrier),size=Math.max(step>190?7:11,carrier.halfLength/step);
  c.setLineDash([6,5]);line(c,ice,1.5,[cx,cy+size],[cx,cy+size+2300/step]);c.setLineDash([]);
  const beam=Math.max(step>190?3:4,carrier.halfWidth/step);
  if(step>6){
    polygon(c,[[cx-beam,cy+size],[cx-beam,cy-size*.65],[cx,cy-size],[cx+beam,cy-size*.65],[cx+beam,cy+size]],ice,ink,2);
  }else{
    // At deck scale, show the real overhangs, arresting wires and launch rails.
    const local=(x,z)=>[cx+x/step,cy+z/step];
    const edge=carrier.rim.map(([z,left])=>local(-left,z));
    for(let i=carrier.rim.length-1;i>=0;i--){
      const [z,,right]=carrier.rim[i];
      edge.push(local(right,z));
    }
    polygon(c,edge,ice,ink,2);
    for(const z of carrier.wires)line(c,ink,1.3,local(-carrier.wireHalfWidth,z),local(carrier.wireHalfWidth,z));
    for(const rail of catapults)line(c,ink,1.3,local(rail.x,rail.z),local(rail.x,-carrier.halfLength*.9));
  }
  const planeScale=clamp(95/step,.54,1);
  notes.reserve(px,py,22*planeScale);notes.reserve(ax,ay,12);
  notes.reserve(cx,cy,Math.max(12,carrierBeam/step),Math.max(12,size));
  if(crosshair)notes.reserve(w/2,h/2,15);
  if(step<45)notes.reserve(ax+30,ay-14,14);

  const len=NM*1.8/step;
  c.setLineDash([7,5]);
  line(c,'#faffffdb',1.7,[px,py],[px+len*Math.sin(f.heading),py-len*Math.cos(f.heading)]);
  if(index>0)routeLine(c,[...points.slice(0,index),f.pos],inCanyon(m),point,notes,'#acd5c8',1.6);
  c.setLineDash([]);
  routeLine(c,points.slice(index),inCanyon(m),point,notes,'#ffdb87',2.3);
  routeLine(c,track,false,point,notes,'#ffdb87',2.3);
  if(points[index])routeLine(c,[f.pos,points[index]],inCanyon(m),point,notes,amber,3.6);

  const marks=[];
  function add(p,active=false,past=false){
    const [x,y]=point(p);
    if(x<0||x>w||y<0||y>h)return;
    const color=past?'#b7d1ca':p.kind==='target'?hostile:p.kind==='friendly'?ice:
      p.kind==='contact'?paper:active?amber:'#ffe6a7';
    marks.push({...p,x,y,active,past,color});
    notes.reserve(x,y,active?16:9);
  }
  if(points[index])add(points[index],true);
  for(const p of points.slice(index+1))add(p);
  for(const p of track)add(p);
  for(const p of contacts)add(p);
  for(const p of points.slice(0,index))add(p,false,true);

  const selected=activeTanker(f,m)?.target,wp=waypoint(f);
  if(wp){
    const [x,y]=point(wp);
    notes.route([px,py],[x,y]);
    c.setLineDash([10,7]);
    line(c,ink,5,[px,py],[x,y]);line(c,cyan,2.7,[px,py],[x,y]);
    c.setLineDash([]);
    if(!selected||distance(wp,selected.pos)/step>38){
      // The moving join point is distinct from the tanker itself.
      notes.reserve(x,y,16);
      if(selected)diamond(c,x,y,8,cyan,ink);
      else{
        circle(c,x,y,13,null,ink,6);circle(c,x,y,13,null,cyan,3);
        circle(c,x,y,3.5,cyan,ink,2);
      }
      notes.text(selected?'JOIN':'WP',x,y,cyan,{size:18,right:true,margin:20,range:140});
    }
  }
  const pins=tankerPins(m,selected,point,notes,w,h,world);
  tankerSymbols(c,pins,notes,step);
  for(const {x,y,color,label,active,past} of marks){
    const options={size:active?19:past?15:17,margin:active?21:14,range:active?220:126,right:x<w/2};
    if(!notes.text(label,x,y,color,options)&&!past)
      notes.text(label,x,y,color,{...options,size:15,range:180});
  }
  // Draw the selected target last, even when two contacts are in formation.
  for(let i=marks.length-1;i>=0;i--)objective(c,marks[i]);
  const base={size:18,margin:18,range:135,right:step>190};
  const deck=m.battle?'RED  ·  CARRIER':'CARRIER 72';
  const runway=m.battle?'BLUE  ·  NORTH COAST':'NORTH COAST';
  const runwayColor=m.battle?'#85dcff':ice,deckColor=m.battle?'#ff998f':ice;
  if(compact||step>100||!notes.text(deck+'  ·  360°',cx,cy,deckColor,base))
    notes.text(deck,cx,cy,deckColor,base);
  if(compact||step>100||!notes.text(runway+'  ·  36 / 18   11 / 29',ax,ay,runwayColor,{...base,right:true}))
    notes.text(runway,ax,ay,runwayColor,base);
  geography(c,point,notes,w,h,step,[...points,...contacts],world);
  if(!compact&&step<52)heights(c,box,w,h,at,notes);
  notes.paint();
  jet(c,px,py,f.heading,false,planeScale);
  key(c,w,h,step);
  c.restore();
  return pins;
}

function background(c,box,w,h,detail){
  c.fillStyle=ocean;c.fillRect(0,0,w,h);
  const len=span/box.step,u=(west-box.x)/box.step,v=(north-box.z)/box.step;
  if(u<w&&v<h&&u+len>0&&v+len>0){
    c.drawImage(raster,u,v,len,len);
    if(detail){
      const k=detail.step/box.step;
      c.drawImage(detail.image,(detail.x-box.x)/box.step,(detail.z-box.z)/box.step,
        detail.image.width*k,detail.image.height*k);
    }
  }
  // A broad depth wash continues across the survey limits.
  const x=u+len/2,y=v+len/2;
  const fade=c.createRadialGradient(x,y,len*.34,x,y,len*1.18);
  if(fade){
    fade.addColorStop(0,'#03182500');
    fade.addColorStop(1,'#03182583');
    c.fillStyle=fade;c.fillRect(0,0,w,h);
  }
}

// The chart owns these commands while open. The flight shortcuts that
// can be reassigned in settings do not change any chart actions.
function chartHints(device,tankers){
  const mark=tankers?'Mark or select tanker':'Set waypoint';
  const rows=device==='pad'?[['A',mark],['Left stick','Pan'],['LT','RT','Zoom'],['B','Resume']]:
    device==='keyboard'?[['Enter',mark],['Arrows','Pan'],['−','+','Zoom'],['M','Resume']]:
    [[device==='touch'?'Tap':'Click',mark],['Drag','Pan'],[device==='touch'?'Pinch':'Scroll','Zoom']];
  if(device==='mouse')rows.push(['Home',tankers?'Fit route and tankers':'Fit route']);
  return rows.map(row=>'<span>'+row.slice(0,-1).map(key=>'<kbd>'+key+'</kbd>').join('')+row.at(-1)+'</span>').join('');
}
export function drawMap(canvas,f,m,weather='',initialDevice){
  warmChart();
  const c=canvas.getContext('2d'),panel=canvas.closest('#panel');
  const status=panel.querySelector('#chartStatus'),clear=panel.querySelector('#chartClear');
  const [pilot,fix,sky]=panel.querySelector('#chartInfo').children;
  const overviewButton=panel.querySelector('[data-chart="overview"]');
  let plan=mapRoute(m);
  function updateInfo(){
    const redHome=m.battle&&m.team==='red',active=plan.points[plan.index];
    const target=active||(redHome?carrier:field),name=active?.label||(redHome?'CARRIER':'RWY 36');
    pilot.textContent='HDG '+headingText(f.heading)+'°  ·  '+altitude(f.pos);
    fix.textContent=name+'  '+brg(f.pos,target)+'  /  '+nautical(distance(f.pos,target));
    sky.textContent=weather||'RWY 36 / 18   11 / 29';
  }
  updateInfo();

  let w,h,box,detail,frame,timer,crosshair=false,pins=[],selected,selectedCourse;
  let buffer=document.createElement('canvas');
  const pointers=new Map();
  function paint(){
    frame=null;
    background(c,box,w,h,detail);
    pins=symbols(c,f,m,box,w,h,plan,crosshair);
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
    overviewButton?.setAttribute('aria-pressed',String(!!box.overview));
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
    if(box?.overview)box=overview(width,height);
    else if(box){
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
    const world=overview(w,h);
    if(factor>1&&box.step*factor>=world.step){
      if(!box.overview){box=world;refresh()}
      return;
    }
    const step=Math.max(1,box.step*factor);
    box.overview=false;
    box.x+=x*(box.step-step)-dx*step;
    box.z+=y*(box.step-step)-dy*step;
    box.step=step;
    limitPan(box,w,h,f,m);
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
    }else status.innerHTML=chartHints(device,hasTankers);
    invalidate();
  }
  function selectInput(mode){
    if(mode===device)return;
    device=mode;
    crosshair=device==='keyboard'||device==='pad';
    clear.innerHTML=(device==='pad'?'<kbd>Y</kbd>':device==='keyboard'?'<kbd>Del</kbd>':'')+'Clear';
    if(box)readout();
  }
  function mark(px,py){
    if(m.tankers?.length){
      // A keypress or a gamepad can pan and mark in the same frame.
      if(frame!=null){cancelAnimationFrame(frame);paint()}
      const t=tankerAt(pins,px,py);
      if(t&&selectTanker(f,m,t.id)){readout();return}
    }
    const x=box.x+px*box.step,z=box.z+py*box.step;
    if(onDeck(x,z)||Math.hypot(x-carrier.x,z-carrier.z)<box.step*17)
      setWaypoint(f,carrier.x,carrier.z,carrier.y);
    else setWaypoint(f,x,z,chartGround(x,z));
    readout();
  }
  function action(key){
    if(key==='clear'){clearWaypoint(f);readout()}
    else if(key==='aircraft'){
      box.overview=false;
      box.x=f.pos.x-w*box.step/2;
      box.z=f.pos.z-h*box.step/2;
      refresh();
    }else if(key==='fit'){box=extent(f,m,w,h,true);refresh()}
    else if(key==='overview'){box=overview(w,h);refresh()}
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
    e.preventDefault();selectInput(e.ctrlKey?'touch':'mouse');crosshair=false;
    const {x,y}=coords(e);
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?h:1);
    move(x,y,0,0,Math.exp(clamp(pixels*(e.ctrlKey?.012:.0028),-.7,.7)));
  },{passive:false});
  let tap=false;
  listen(canvas,'pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return;
    if(canvas.style)canvas.style.cursor='';
    selectInput(e.pointerType==='touch'?'touch':'mouse');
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
    const key={Equal:'in',NumpadAdd:'in',Minus:'out',NumpadSubtract:'out',Home:'fit',End:'overview',Delete:'clear',Backspace:'clear'}[e.code];
    if(delta||key||e.code==='Enter'&&e.target===canvas)selectInput('keyboard');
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
  let padTimer,closing=false,device;
  const pointer=document.body?.classList?.contains('touchDevice')?'touch':'mouse';
  selectInput(initialDevice||(initial?'pad':pointer));
  if(device==='keyboard')canvas.focus({preventScroll:true});
  if(initial){
    let held=initial.buttons.map(b=>b.pressed);
    padTimer=setInterval(()=>{
      const pad=gamepad();
      if(!pad){clearInterval(padTimer);if(device==='pad')selectInput(pointer);return}
      const down=i=>pad.buttons[i]?.pressed;
      const press=i=>down(i)&&!held[i];
      if(press(1)||press(2))closing=true;
      if(closing&&!down(1)&&!down(2)){panel.querySelector('#close').click();return}
      const axis=n=>Math.abs(n)>.18?Math.sign(n)*(Math.abs(n)-.18)/.82:0;
      const dx=axis(pad.axes[0]),dy=axis(pad.axes[1]);
      const zoom=axis(pad.buttons[6]?.value-pad.buttons[7]?.value);
      if(dx||dy||zoom||press(0)||press(3)){
        selectInput('pad');
        crosshair=true;
        if(dx||dy||zoom)move(w/2,h/2,-17*dx,-17*dy,Math.exp(.064*zoom));
        if(press(0))mark(w/2,h/2);
        if(press(3))action('clear');
      }
      held=pad.buttons.map(b=>b.pressed);
    },1000/30);
  }
  const observer=new ResizeObserver(resize);
  // Multiplayer aircraft and targets keep moving while the map is open.
  // Refresh the overlay and bearing without resampling the terrain.
  const trafficTimer=m.online?setInterval(()=>{
    if(pointers.size)return;
    plan=mapRoute(m);updateInfo();
    const t=activeTanker(f,m)?.target;
    if(t!==selected||t&&headingText(t.heading)!==selectedCourse)readout();
    else invalidate();
  },250):null;
  resize();
  if(!lifetime.signal.aborted)observer.observe(canvas);
  function dispose(){
    if(lifetime.signal.aborted)return;
    lifetime.abort();observer.disconnect();
    clearInterval(padTimer);clearInterval(trafficTimer);clearTimeout(timer);cancelAnimationFrame(frame);
    canvas.width=canvas.height=1;detail=buffer=null;
  }
  return dispose;
}

// Cache in district metres so the same vectors stay sharp at every HUD
// size. The detailed view also includes narrow streets.
const districtPaths=new WeakMap();
function drawDistrict(c,city,x,y,scale,color){
  c.save();c.strokeStyle=color;c.lineWidth=1.15;
  if(720*scale<5){
    c.beginPath();c.arc(x,y,2.45,0,Math.PI*2);c.stroke();
  }else{
    c.globalAlpha*=.69;c.translate(x,y);c.scale(scale,scale);c.lineWidth=1.15/scale;
    const detailed=scale>=.035;
    let paths=districtPaths.get(city);
    if(!paths){paths={};districtPaths.set(city,paths)}
    let path=paths[detailed];
    if(!path){
      path=typeof Path2D==='function'?new Path2D():c;
      if(path===c)c.beginPath();
      for(const {line,width} of cityPlan(city).roads){
        if(width<8&&!detailed)continue;
        path.moveTo(line[0][0],line[0][1]);
        for(let i=1;i<line.length;i++)path.lineTo(line[i][0],line[i][1]);
      }
      if(path!==c)paths[detailed]=path;
    }
    if(path===c)c.stroke();else c.stroke(path);
  }
  c.restore();
}
