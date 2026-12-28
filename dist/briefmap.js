import {ground} from './terrain.js';
import {difficultyTier} from './difficulty.js';
import {missions,sortie,contactPath,route as signals} from './missions.js';
import {along,gateStations,length as passLength,nearest,passFloor} from './pass.js';
import {NM,FT,clamp,RAD,position} from './flight.js';

const {abs,cos,sin,sqrt,min,max,floor,round,PI}=Math;
const W=1280,H=960,yellow='#ffba13',paper='#f3fbff',ink='#03121d',aqua='#a0fbfb';
const fmt=n=>String(round(n)).replace(/(\d)(\d{3})$/,'$1,$2');
const pair=v=>[v.x,v.z];
const northField=[2000,-1600],southField=[2000,1600];
const sample=(n,get)=>Array.from({length:n+1},(_,i)=>get(i/n));

function plan(id,difficulty){
  const spec=missions[id],m=spec.route?null:sortie(id);
  const [x,,z]=spec.start.pos,start=[x,z];
  // Only the harder rescue sorties draw a second patrol over the ridge.
  // Keep the flight's waypoint numbers when the last lift goes straight home.
  const numbers=spec.route?.map((_,i)=>i+1).filter(n=>id!==12||n!==5||difficultyTier(difficulty)>=2);
  const waypoints=numbers?numbers.map(n=>{const [x,,z]=spec.route[n-1];return [x,z]}):m.path.map(pair);
  let path=[start,...waypoints],end=0;
  const limits=path.slice();
  // Keep the relay window locations separate from the densely surveyed
  // route. Straight segments between the windows would cross the ridges.
  const windows=id===18?waypoints.map(([x,z])=>nearest({x,z}).station):null;
  if(id===5||id===8||windows||id===25){
    end=windows?windows.at(-1):id===5?passLength:gateStations.at(-1);
    path=sample(Math.ceil(end/40),t=>pair(along(t*end)));
    limits.push(...path);
  }else if(id===3){
    const pos=position();
    path=[start,...sample(160,t=>pair(contactPath(120*t,difficulty,pos)))];
    limits.push(...path);
  }else if(id===1){
    path=[start,[2000,-11900]];
    limits.push(path[1]);
  }else if(id===4){
    path=[start,[1840,6060],[1970,4810],[2000,4080],pair(m.target)];
    limits.push(northField);
  }else if(!id)limits.push([-9300,-14200],[12000,7800]);
  const angle=[0,.56,.51,.32,.57,0,-.17,.21,0][id]??0;
  const a=cos(angle),b=sin(angle);
  let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
  for(const [x,z] of limits){
    const i=x*a-z*b,j=x*b+z*a;
    l=min(l,i);r=max(r,i);t=min(t,j);d=max(d,j);
  }
  const aspect=end?.65:.75,s=min(898/(r-l),650/((d-t)*aspect),spec.route ? .14 : Infinity);
  // Leave room for markers on high ground, even on a short course.
  const depth=min(end?.82:.54,.018/s+.22,spec.route?72/(3700*s):Infinity);
  const left=(l+r)*.5-(end?592:659)/s,top=(t+d)*.5-472/(s*aspect);
  const at=([x,z],height=0)=>[(x*a-z*b-left)*s,((x*b+z*a-top)*aspect-height*depth)*s];
  return {id,end,path,numbers,windows,at,angle,s,aspect,depth,left,top,heading:(spec.start.hdg||0)*RAD+angle};
}

// Rasterise a narrow channel along the actual river survey before drawing
// the course. Feathering the banks leaves the relief visible at the edges.
function river(image,p){
  const mask=new Uint8Array(W*H),color=image.data;
  for(let station=0;station<passLength;station+=40){
    const [x,y]=p.at(pair(along(station)),passFloor(station));
    const radius=15+3.5*sin(station*.0024)+1.9*cos(station*.0071)+6*cos(station*.00051)**8;
    for(let j=floor(y-radius);j<=y+radius;j++)for(let i=floor(x-radius);i<=x+radius;i++){
      const d=((j-y)**2+(i-x)**2)/(radius*radius);
      const k=i+j*W;
      if(d<1)mask[k]=max(mask[k],255*(1-d));
    }
  }
  for(let i=0;i<mask.length;i++)if(mask[i]){
    const k=i*4,r=mask[i]/255,depth=clamp(1.7*r),a=clamp(2*r-.14)*.86;
    const light=1+(color[k+1]-44)*.004;
    color[k]=color[k]*(1-a)+a*19;
    color[k+1]=color[k+1]*(1-a)+a*(132-54*r)*depth*light;
    color[k+2]=color[k+2]*(1-a)+a*(136-43*r)*depth*light;
  }
}

// Project the height samples from the low side of the map. The visible
// horizon per column hides distant valleys behind real intervening ridges.
// Run a second horizon from the sun to keep the shaded slopes cool.
function relief(c,p){
  const {s,angle,depth,aspect,left,top}=p;
  const step=1/s,row=step/aspect,scale=depth*s,dx=cos(angle),dz=sin(angle);
  const stride=W+16,rows=H+Math.ceil(3700*scale),size=stride*(rows+16);
  const dem=new Float32Array(size),shadow=new Uint8Array(size);
  const horizon=new Float32Array(stride),peak=[];
  const image=c.createImageData(W,H),rgb=image.data,cover=new Int32Array(W).fill(H);
  for(let j=-8,k=0;j<rows+8;j++){
    const u=left-8*step,v=top+j*row;
    let x=dx*u+dz*v,z=dx*v-dz*u;
    for(let i=0;i<stride;i++,x+=dx*step,z-=dz*step){
      const h=ground(x,z);
      dem[k]=h;
      const sun=max(h,(horizon[i+1]||0)*.68+horizon[i]*.32-row*.46);
      horizon[i]=sun;
      shadow[k++]=min(255,(sun-h)*2.19);
    }
  }
  let seed=314159;
  for(let j=rows-1;j>=0;j--){
    const v=(j+8)*stride+8;
    for(let i=0;i<W;i++){
      const k=v+i,h=dem[k],y=max(0,round(j-max(0,h)*scale));
      const bottom=cover[i];
      if(y>=bottom)continue;
      cover[i]=y;
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const grain=seed/4294967296-.5;
      let r,g,b;
      if(h<=0){
        const shallow=1/(1-h*.022),foam=max(0,1+h*.22);
        const light=shallow*(.84+grain*.098)+foam*.41;
        const shimmer=grain*(.47+i/W)+.017*(dem[k+stride]-dem[k-stride]);
        const shelf=abs(h-50*round(h/50));
        const line=h< -32&&shelf<.47?.94-shelf*2:0;
        r=4+light*17+shimmer*5+line*8;g=18+light*84+shimmer*10+line*10;b=32+light*86+shimmer*11+line*11;
      }else{
        const nx=(dem[k-1]-dem[k+1])*.5*s;
        const nz=(dem[k-stride]-dem[k+stride])*.5*s*aspect;
        const ny=1/sqrt(1+nx*nx+nz*nz);
        const shape=h-.25*(dem[k+7]+dem[k-7]+dem[k+stride*7]+dem[k-stride*7]);
        const ridge=clamp(shape*s*.3,-.4,.35);
        const sun=max(0,(.57*nx-.709*nz+.408)*ny+grain*.077+ridge*.3)*(1-shadow[k]/261);
        const sky=max(.13,.24+.56*ny+ridge*.41);
        const foliage=clamp(1.61-(h/940+2.77*(1-ny))+grain*.55);
        const drift=clamp((h-1490)*.0022+2.95*(ny-.796)+shape*.0028+grain*.55);
        const snow=drift*drift*(3-2*drift);
        const level=h*FT*.001;
        const contour=abs(level-round(level))*305*s*ny;
        const grit=.93+grain*.24+ridge*.25;
        const terrain=(1-.68*foliage)*grit;
        const line=(level>.8&&contour<.5&&ny<.93?(1-contour*2)*23:0);
        r=6+sky*(13+97*snow)+sun*(92*terrain+81*foliage+142*snow)+line;
        g=15+sky*(24+8*foliage+123*snow)+sun*(59*terrain+66*foliage+91*snow)+line;
        b=23+sky*(33+143*snow)+sun*(31*terrain+11*foliage+38*snow)+line;
        if(h>720&&!(i%4)&&!(j%4)&&y>70&&y<H-75&&i>107&&i<W-110&&
          h>=dem[k+6]&&h>=dem[k-6]&&h>=dem[k+stride*6]&&h>=dem[k-stride*6]){
          peak.push([i,y,h]);
        }
      }
      const shade=.961+.088*i/W-.081*j/H;
      for(let q=y;q<bottom;q++){
        const out=(q*W+i)*4;
        rgb[out]=r*shade;rgb[out+1]=g*shade;rgb[out+2]=b*shade;rgb[out+3]=255;
      }
    }
  }
  if(p.end)river(image,p);
  c.putImageData(image,0,0);
  const haze=c.createRadialGradient(W*.87,-90,0,W*.87,-90,780);
  haze.addColorStop(0,'#ffd99948');haze.addColorStop(.54,'#ffdfbf0d');haze.addColorStop(1,'#b4d5ee00');
  c.fillStyle=haze;c.fillRect(0,0,W,H);
  return peak.sort((a,b)=>b[2]-a[2]);
}

function line(c,color,width,points){
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function fill(c,color,points,border,width=2){
  c.beginPath();for(const [x,y] of points)c.lineTo(x,y);
  c.closePath();c.fillStyle=color;c.fill();
  if(border){c.strokeStyle=border;c.lineWidth=width;c.stroke()}
}
function circle(c,x,y,r,color,edge,width=1){
  c.beginPath();c.arc(x,y,r,0,2*PI);
  if(color){c.fillStyle=color;c.fill()}
  if(edge){c.lineWidth=width;c.strokeStyle=edge;c.stroke()}
}
function font(c,size,face='Cond'){
  c.font=(face==='Mono'?500:700)+' '+size+'px '+face+', "Arial Narrow", sans-serif';
}
function label(c,text,x,y,size,color=paper,align='center',face='Cond',halo=true){
  c.textAlign=align;c.textBaseline='middle';font(c,size,face);
  if(halo){c.strokeStyle='#06121ed6';c.lineWidth=4.5;c.strokeText(text,x,y)}
  c.fillStyle=color;c.fillText(text,x,y);
}
function box(x,y,w,h,k=12){
  return [[x+k,y],[x+w,y],[x+w,y+h-k],[x+w-k,y+h],[x,y+h],[x,y+k]];
}
function tag(c,text,x,y,color=yellow){
  font(c,26);
  const w=c.measureText(text).width+46;
  x=clamp(x,90+w/2,W-54-w/2);y=clamp(y,54,H-53);
  fill(c,'#08131bed',box(x-w/2,y-21,w,42),color,2.4);
  label(c,text,x,y,26,paper,'center','Cond',false);
  return [x,y,w/2+9,28];
}
function jet(c,[x,y],heading){
  c.save();c.translate(x,y);c.rotate(heading);
  fill(c,yellow,[[0,-32],[4,-24],[6,-6],[32,6],[33,12],[6,9],[4,21],[13,26],[13,30],[0,28],
    [-13,30],[-13,26],[-4,21],[-6,9],[-33,12],[-32,6],[-6,-6],[-4,-24]],ink,3);
  line(c,'#78501d',2.2,[[0,-14],[0,8]]);c.restore();
}
function gate(c,[x,y]){
  circle(c,x,y,9.2,ink,yellow,3.1);circle(c,x,y,4.4,paper);
}
function flag(c,[x,y]){
  line(c,ink,6,[[x,y],[x,y-48]]);line(c,paper,2,[[x,y],[x,y-48]]);
  for(let i=0;i<5;i++)for(let j=0;j<3;j++){
    c.fillStyle=(i+j)%2?paper:ink;c.fillRect(x+1+i*8,y-46+j*8,8.5,8.5);
  }
}
function target(c,[x,y]){
  circle(c,x,y,16,ink,yellow,3);circle(c,x,y,6.4,yellow);
  for(let j=0;j<4;j++){
    const d=cos(PI*.5*j),v=sin(PI*.5*j);
    line(c,yellow,3.5,[[x+11*d,y+11*v],[x+23*d,y+23*v]]);
  }
}

function compass(c,p){
  c.save();c.translate(1174,106);c.rotate(p.angle);
  fill(c,paper,[[0,-24],[16,17],[0,6],[-16,17]],ink,2);
  fill(c,ink,[[0,-15],[0,4],[10,12]]);
  label(c,'N',0,-48,29);c.restore();
  const n=[.25,.5,1,2,3,5,10].find(d=>p.s*NM*d>=65)||10;
  const a=p.s*NM*n*.5;
  line(c,ink,6,[[1174-a,146],[1174+a,146]]);
  line(c,paper,2.8,[[1174-a,146],[1174+a,146]]);
  for(const x of [1174-a,1174+a])line(c,paper,3,[[x,139],[x,153]]);
  label(c,n+' NM',1174,169,22);
}
function profile(c,p){
  const x=572,y=696,w=645,h=196;
  fill(c,'#02111de3',box(x,y,w,h,18),'#c9dde994',1.55);
  label(c,'RIVER ELEVATION',x+25,y+27,25,paper,'left','Cond',false);
  const u=x+103,v=y+56,r=x+w-29,b=y+h-44;
  const chart=(s,feet)=>[u+s/p.end*(r-u),b-feet/800*(b-v)];
  for(let ft=0;ft<=800;ft+=400){
    const [i,j]=chart(0,ft);
    label(c,ft+' FT',i-16,j,19,paper,'right','Cond',false);
    line(c,'#eaf8ff55',1.2,[[i,j],[r,j]]);
  }
  for(let i=0;i<=4;i++){
    const [a]=chart(p.end*i/4,0);
    line(c,'#f3f6fc9a',1.7,[[a,b],[a,b+7]]);
    label(c,(p.end*i/4/NM).toFixed(1)+' NM',a,b+23,19,paper,'center','Cond',false);
  }
  const path=sample(180,t=>chart(t*p.end,passFloor(t*p.end)*FT));
  const g=c.createLinearGradient(0,v,0,b);
  g.addColorStop(0,'#ffbf3180');g.addColorStop(1,'#ffbd130b');
  fill(c,g,[[u,b],...path,[r,b]]);
  line(c,yellow,3.55,path);
  if(p.windows||p.id===8||p.id===25)for(const s of p.windows||gateStations)circle(c,...chart(s,passFloor(s)*FT),3.45,yellow,ink,1.3);
}

function route(c,p,peak){
  const {id,path,at,heading,end}=p;
  const course=path.map((a,i)=>at(a,end?passFloor(end*i/(path.length-1)):max(0,ground(...a))));
  const trail=p.windows?[course[0],...p.windows.map(s=>at(pair(along(s)),passFloor(s)))]:course;
  const start=trail[0],last=trail.at(-1);
  const boxes=[[1170,110,86,100],[...start,48,48],[...last,51,52]];
  const name=(...args)=>boxes.push(tag(c,...args));
  if(end)boxes.push([898,795,341,111]);
  if([0,1,2,4].includes(id)){
    const r=[at(northField,35),at(southField,35)];
    line(c,ink,16,r);line(c,paper,11,r);line(c,'#23323c',7,r);
    c.setLineDash([9,7]);line(c,paper,2,r);c.setLineDash([]);
  }
  if(id===7){
    for(const point of path.slice(1)){
      const ring=radius=>sample(100,t=>at([point[0]+radius*cos(t*2*PI),point[1]+radius*sin(t*2*PI)]));
      c.setLineDash([9,8]);line(c,'#9ee4e8a4',1.9,ring(2.3*NM));line(c,'#9ee4e873',1.9,ring(NM));c.setLineDash([]);
    }
  }
  const routes=[];
  const draw=(linePts,dashed=false,color=yellow)=>{
    routes.push(linePts);
    if(dashed)c.setLineDash([14,11]);
    c.shadowBlur=9;c.shadowColor='#00101e';
    line(c,'#03121d87',7.5,linePts);c.shadowBlur=0;
    line(c,color,dashed?4:5.1,linePts);
    c.setLineDash([]);
  };
  if(id===3){
    draw(trail.slice(0,2));draw(trail.slice(1),true,aqua);
  }else if(id===35){
    // The first gunboat sunk determines the return leg. Either light
    // can be visited first, and both crossings share the same corridor.
    const [,north,south]=trail;
    draw([start,north]);draw([start,south]);draw([north,south],true,aqua);
  }else if(id===36){
    // Low Water's survey follows the two curved banks defined in ch11.
    const [,west,north,east,south]=trail;
    const bank=(a,b)=>sample(80,t=>{
      const z=1-2*t;
      return [a[0]-850*p.s*sin(PI*z),a[1]+t*(b[1]-a[1])];
    });
    draw([start,...bank(west,north),...bank(south,east).reverse()]);
  }else if(id===38){
    // The two eastbound legs retrace the western intercept corridor.
    draw(trail.slice(0,3));draw(trail.slice(2,4),true,aqua);draw(trail.slice(3));
  }else if(id)draw(course,id===1||id===4);
  if(id===34){
    const west=trail[2];
    draw([start,west],true,aqua);
    name('DIRECT',(start[0]+west[0])/2,(start[1]+west[1])/2+49,aqua);
  }
  if(id===8||id===25){
    for(const station of gateStations)gate(c,at(pair(along(station)),passFloor(station)));
    for(const n of missions[id].boards||[]){
      const s=gateStations[n-1],[x,y]=at(pair(along(s)),passFloor(s));
      const dx=n===3?-94:88,dy=n===15?69:-61;
      line(c,aqua,2,[[x,y],[x+dx,y+dy]]);
      circle(c,x,y,14,null,aqua,2);
      name('PHOTO '+n,x+dx,y+dy,aqua);
    }
    flag(c,last);name('FINISH',last[0]-104,last[1]-55);
  }else if(id===5){
    target(c,last);name('EXIT',last[0]+84,last[1]+3);
    const lock=at(pair(along(760)),passFloor(760));
    line(c,paper,1.8,[lock,[lock[0]+46,lock[1]-26]]);
    name('DRONE',lock[0]+104,lock[1]-26);
  }else if(id===2){
    for(const [i,p] of trail.slice(1).entries()){
      gate(c,p);
      name(fmt(round(signals[i][1]*FT/100)*100)+' FT',p[0]+(i%2?104:-104),p[1]+[0,22,-22,0,0,0][i]);
    }
    flag(c,last);
  }else if(id===3){
    target(c,trail[1]);name('CONTACT',trail[1][0],trail[1][1]+56);
    name('120 S',last[0],last[1]-45,aqua);
  }else if(id===6){
    gate(c,trail[1]);target(c,trail[2]);gate(c,trail[3]);gate(c,trail[4]);
    target(c,trail[5]);target(c,trail[6]);gate(c,last);
    name('CLIMB',trail[1][0]-10,trail[1][1]+53);
    name('DISH',trail[2][0],trail[2][1]-55);
    name('RIDGE',trail[3][0],trail[3][1]+51);
    name('BAY',trail[4][0]+77,trail[4][1]);
    name('RELAY A',trail[5][0]-106,trail[5][1],aqua);
    name('RELAY B',trail[6][0]-106,trail[6][1],aqua);
    name('EXIT',last[0]-80,last[1]);
  }else if(id===7){
    for(let i=1;i<=2;i++){target(c,trail[i]);name('JAMMER '+i,trail[i][0],trail[i][1]+(i===1?-57:58))}
  }else if(id===21){
    for(const [i,label] of ['TENDER','SUPPLY SHIP','EXIT'].entries()){
      const point=trail[i+1];
      if(i===2)flag(c,point);else target(c,point);
      name(label,point[0]-(i===0?130:0),point[1]+(i===0?0:56));
    }
  }else if(id===35){
    const [,north,south]=trail;
    for(const [point,caption] of [[north,'RESCUE 045°'],[south,'CHARTS 135°']]){
      target(c,point);
      name(caption,point[0]+149,point[1]);
    }
    name('CROSS & RETURN',north[0]+157,(north[1]+south[1])/2,aqua);
  }else if(missions[id].route&&id!==24){
    if(id!==29)flag(c,last);
    for(const [i,[px,y]] of trail.entries()){
      if(!i)continue;
      // A second rescue circuit visits the same stops. Place both numbers
      // side by side so neither visit hides the other.
      const visits=trail.flatMap(([x,z],k)=>k&&x===px&&z===y?[k]:[]);
      let x=px+46*(visits.indexOf(i)-(visits.length-1)/2);
      // The roadblock and return fork are less than a mark apart.
      if(id===29&&i!==2){
        x+=i===1?-52:52;
        gate(c,[px,y]);
        line(c,paper,2,[[px,y],[x,y]]);
      }
      // The carrier approach returns directly over the entry jet.
      if(Math.hypot(x-start[0],y-start[1])<60){
        x+=66;
        line(c,paper,2,[[px,y],[x,y]]);
      }
      circle(c,x,y,21,ink,yellow,3);
      label(c,String(p.numbers[i-1]),x,y,27,paper,'center','Cond',false);
      boxes.push([x,y,24,24]);
    }
    if(id===26){
      // Mercy's range triggers the intercept, never a numbered gate.
      name('JOIN',trail[1][0]-106,trail[1][1]);
      name('INTERCEPT ON JOIN',trail[2][0]-198,trail[2][1],aqua);
      name('RIDGES',trail[6][0],trail[6][1]+94);
    }
  }else if(id>=9){
    const flight=sortie(id);
    for(const [i,wp] of flight.path.entries()){
      const point=trail[i+1],mark=i===flight.path.length-2,exit=i===flight.path.length-1;
      if(mark)target(c,point);else if(exit)flag(c,point);else gate(c,point);
      const caption=mark?flight.strike.plan.label.toUpperCase():exit?'EXIT':fmt(wp.y*FT)+' FT';
      const x=clamp(point[0],120,W-120),y=point[1]+(point[1]>H-130||i%2?-49:47);
      name(caption,x,y,mark?aqua:paper);
    }
  }else if(id===4){
    target(c,last);name('RWY 36',last[0]+107,last[1]+2);
  }else if(id===1){
    name('10,000 FT',last[0]-117,last[1]);target(c,last);
  }else{
    const r=at(northField);name('NORTH COAST',r[0]+102,r[1]-28);
  }
  const entryOffset=missions[id].route&&trail[1][1]>start[1]?-60:60;
  jet(c,start,heading);name(id===1?'RWY 36':id===0?'FREE FLIGHT':'ENTRY',start[0],start[1]+entryOffset);
  // Keep the peak labels outside the route, the profile and other labels.
  let count=0;
  for(const [i,j,h] of peak){
    if(i<155||i>W-128||j<80||j>H-95)continue;
    if(boxes.some(([x,y,r,d])=>abs(i-x)<r+86&&abs(j-y)<d+35))continue;
    let near=false;
    for(const points of routes)for(let k=1;k<points.length&&!near;k++){
      const [x,y]=points[k-1],a=points[k][0]-x,b=points[k][1]-y;
      const t=clamp(((i-x)*a+(j-y)*b)/(a*a+b*b+.01));
      near=abs(i-(x+t*a))<99&&abs(j-(y+t*b))<68;
    }
    if(near)continue;
    fill(c,ink,[[i-65,j+7],[i-58,j-7],[i-51,j+7]],paper,1.8);
    label(c,fmt(h*FT)+' FT',i-42,j,21,paper,'left');
    boxes.push([i,j,179,100]);if(++count===6)break;
  }
  compass(c,p);if(end)profile(c,p);
}

export function briefingMap(canvas,id,difficulty){
  const c=canvas.getContext('2d'),p=plan(id,difficulty);
  c.save();c.lineCap='round';c.lineJoin='round';
  const peak=relief(c,p);
  route(c,p,peak);c.restore();
}
