// North Coast. Local (0, 0) is the runway midpoint. All distances are metres.
import * as T from './three.module.js';
import {lampBlend} from './airborne.js';
import {airport} from './airfields.js';
import {surfaceClimate,surfaceContactGLSL} from './surface-climate.js';
import {airfieldDamage,bindParts} from './airfield-damage.js';
import {fieldParts} from './field-parts.js';
import {attachFieldParts,turns,stands,aprons,hangars,parked,crosswind as cw,crossPoint,crossAt,acrossCrosswind,alongCrosswind,
  crossTaxi,crossExits,westTaxi,westAprons,westTurns,terminal,terminalRoof,ticketHall,gates,fireStation,warehouses,freight,
  parkingRows,cars,emergencyVehicles,cargoStacks,baggageTrains,rampService} from './field.js';

function sequence() {
  let s = 71432;
  return () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
}
function sheet(width, height, m, n, cx = 0, cz = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(width/m, 0, 0, height/n, width*(.5-cx/m), height*(.5-cz/n));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const rect = (x,z,w,h,c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x-w/2,z-h/2,w,h);
  };
  const stripe = (w,c,...points) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i=1;i<points.length;i++) {
      if (points[i].length===4) ctx.quadraticCurveTo(...points[i]);
      else ctx.lineTo(...points[i]);
    }
    ctx.lineWidth=w;
    ctx.strokeStyle=c;
    ctx.stroke();
  };
  return {ctx,map,rect,stripe};
}

function strip(cross=false) {
  const half=cross?cw.half:1600,width=cross?cw.width:78,edge=cross?22.5:30;
  const {ctx,map,rect,stripe} = sheet(512,4096,width,2*half);
  const rand=sequence();
  const white='#e5e4da';
  rect(0,0,width,2*half,'#76746d');
  rect(0,0,edge*2,2*half,cross?'#595b5c':'#53565a');
  // Restrict weathering to each strip's own survey. Equal seeds otherwise
  // mirror every pothole and touchdown smear between the two runways.
  if(cross)for(let i=0;i<137;i++)rand();
  // Paver passes and repairs, including hairline tar seals.
  for (let x=-edge;x<edge;x+=5) {
    rect(x+2.5,0,5,2*half,'rgba(255,243,217,'+(.048*rand())+')');
    rect(x,0,.1,2*half,'#3f4142');
    for(let i=0;i<27;i++){
      const z=(rand()*2-1)*half;
      const length=3+rand()*18;
      rect(x+2.5,z,4.85,length,rand()<.45?'#452f1b16':'#151f301b');
      // The saw-cut ends of a full-depth repair retain sealant and a
      // chipped lip. Leave the smaller surface dressings unframed.
      if(length>15){
        for(const s of [-1,1]){
          const cut=z+s*length/2;
          rect(x+2.5,cut,4.85,.48,'#1b1c2090');
          rect(x+2.5,cut+s*.51,4.85,.42,'#d2c7ac40');
          stripe(.22,'#302c2970',[x+2+s,cut],[x+1.6+s,cut+1.2*s],[x+2+s,cut+2*s]);
        }
      }
      stripe(.15,'#32343777',[x,z],[x+2,z+rand()*2-1],[x+3,z-.22],[x+5,z+.3]);
    }
  }
  for (let i=0;i<140;i++) {
    const x=(rand()*2-1)*edge,z=(rand()*2-1)*half;
    stripe(.14,'#2828298c',[x,z],[x+1,z+2],[x+2,z+9],[x+3,z+11],[x+3,z+13]);
  }
  for (const sign of [-1,1]) {
    // Shoulder seams, patch tones, pale saw cuts and discoloured edging.
    rect((edge+1.7)*sign,0,3.4,2*half,'#665f534d');
    // Slot drain at the outboard fall of the shoulder. The turn pads
    // and crossing are poured over it below.
    const drain=sign*(width/2-1.28);
    rect(drain,0,1.54,2*half,'#938e80');
    rect(drain,0,.32,2*half,'#37393a');
    for(let z=12-half;z<half;z+=12){
      const x=(edge+4.5)*sign;
      rect(x,z,9,.42,'#33333173');
      if(rand()<.15)rect(x,z+6,8.9,11.7,'#4b43362b');
      if((z+half)%48===0){
        rect(drain,z,1.36,4.7,'#343536');
        rect(drain,z,1.08,4.18,'#1f2123');
        for(let j=-2;j<=2;j++)rect(drain,z+j*.84,1.14,.38,'#999682');
      }
    }
    rect((edge-.4)*sign,0,.95,2*half,white);
    for(let z=20-half;z<half;z+=60){
      const skew=(z<0?1:-1)*5;
      stripe(1.55,'#dbc375bc',[(edge+1.2)*sign,z],[(width/2-2.36)*sign,z+skew]);
    }
    if(!cross){
      // Runway 36 retains the centreline through the intersection.
      // Carry the asphalt across its shoulder on the exact oblique cut.
      ctx.beginPath();
      for(const [i,[x,s]] of [[29,-1],[40,-1],[40,1],[29,1]].entries()){
        ctx[i?'lineTo':'moveTo'](sign*x,crossAt(sign*x)+s*cw.width/(2*cw.cos));
      }
      ctx.fillStyle='#54575a';ctx.fill();
    }
  }
  // Between the touchdown zones the paired wheel tracks persist as a
  // softer polish. Keep the oblique return through 36 in the same frame.
  function rollout(){
    for(const s of [-1,1]){
      for(const [w,c] of [[6,'#1b1c2010'],[2.9,'#22212314'],[1.45,'#1e202410']])
        rect(s*2.22,0,w,2*half-318,c);
    }
  }
  rollout();
  if(!cross){
    ctx.save();ctx.translate(0,cw.z);ctx.rotate(-Math.atan2(cw.cos,cw.sin));
    rollout();ctx.restore();
  }
  for(let z=130-half;z<=half-130;z+=60){
    rect(0,z,1.43,33,'#292b2d89');
    rect(0,z,.96,32,white);
  }
  const exit=(side,z,radius=18.5)=>{
    rect((edge+4.5)*side,z,10,radius*2,'#5a5b59');
    for(const s of [-1,1]){
      if(Math.abs(z)>=half-100&&s*z>0)continue;
      // Rubber follows the inside and outside radii around the return.
      for(const r of [-2.2,2.2]){
        const a=[side*width/2,z+s*r],b=[side*r,z+s*r,side*r,z+s*44];
        stripe(2.65,'#1b1c201c',a,b);
        stripe(.86,'#1b1c201c',a,b);
      }
      stripe(.58,'#dcb441',[side*width/2,z],[0,z,0,z+s*44]);
    }
  };
  if(cross){
    for(const side of [-1,1]){
      for(const s of crossExits)exit(side,side*s,15);
      // The north/south parallel taxi lanes also tie into this runway.
      const x=116*side;
      for(const k of side===1?[-1,1]:[-1]){
        const s=(x-k*cw.width/2*cw.sin)/cw.cos;
        rect(27*k,s,10,36,'#5a5b59');
        for(const j of [-1,1])stripe(.61,'#dcb441',[k*cw.width/2,s],[0,x/cw.cos,0,x/cw.cos+j*34]);
      }
    }
  }else{
    for(const z of turns)exit(1,z);
    for(const z of westTurns)exit(-1,z);
  }
  // Angular pavement stencil. No font files or runtime font measurement.
  const shapes={
    '2':[[0,2],[2,0],[10,0],[12,2],[12,10],[3,21],[3,23],[12,23],[12,26],[0,26],[0,20],[9,9],[9,3],[3,3],[3,7],[0,7]],
    '9':[[0,2],[2,0],[10,0],[12,2],[12,23],[9,26],[0,26],[0,20],[3,20],[3,23],[8,23],[9,22],[9,15],[2,15],[0,13]],
    '3':[[0,0],[12,0],[12,11],[9,13],[12,15],[12,26],[0,26],[0,20],[3,20],[3,23],[9,23],[9,15],[4,15],[4,12],[9,12],[9,3],[3,3],[3,6],[0,6]],
    '6':[[0,3],[3,0],[12,0],[12,6],[9,6],[9,3],[4,3],[3,4],[3,11],[10,11],[12,13],[12,24],[10,26],[2,26],[0,24]],
    '1':[[1,5],[6,0],[8,0],[8,23],[11,23],[11,26],[1,26],[1,23],[5,23],[5,6],[1,10]],
    '8':[[0,2],[2,0],[10,0],[12,2],[12,11],[10,13],[12,15],[12,24],[10,26],[2,26],[0,24],[0,15],[2,13],[0,11]]
  };
  function number(key,x) {
    ctx.fillStyle=white;
    ctx.beginPath();
    for (const [i,[u,v]] of shapes[key].entries()) ctx[i?'lineTo':'moveTo'](x+u,half-90+v);
    ctx.closePath();
    if (key==='8'||key==='9') ctx.rect(x+3,half-87,6,8);
    if (key==='8'||key==='6') ctx.rect(x+3,half-75,6,8);
    ctx.fill('evenodd');
  }
  for (let end=0; end<2; end++) {
    rect(0,half-5,2*edge,1.85,white);
    for(const side of [-1,1]) {
      for(let i=0;i<(cross?6:8);i++)rect((3.1+i*3.32)*side,half-26,1.94,31,white);
      rect(11.5*side,half-280,7.6,46,white);
      for(const [d,n] of [[160,3],[460,2],[605,2],[755,1],[905,1]]) {
        if(cross&&d>755)continue;
        for(let i=0;i<n;i++)rect((9+i*3.25)*side,half-d,1.82,24,white);
      }
    }
    const digits=cross?(end?'11':'29'):(end?'18':'36');
    number(digits[0],-15.5);
    number(digits[1],3.5);
    // Staggered pairs of wheels spin up on contact. Short, dark bites
    // thin into longer, feathered streaks with the occasional yaw offset.
    for(let i=0;i<275;i++) {
      const x=(rand()+rand()+rand()-1.5)*5.4,z=half-96-(rand()+rand())*218,length=22+rand()*462;
      const drift=(rand()-.5)*3,span=1.26+rand()*1.85;
      for(const side of [-1,1]) {
        const u=x+side*span,v=z-rand()*5;
        stripe(.19+.48*rand(),'rgba(18,20,20,'+(.018+.074*rand())+')',[u,v],[u+drift*.15,v-length*.5,u+drift,v-length]);
        if(i%3===0)stripe(.22+rand()*.46,'#15181b45',[u,v],[u+drift*.048,v-7-rand()*23]);
      }
    }
    // Set the touchdown lights in dark core holes with a stainless rim
    // and inset lens. Match the physical lamp exclusions at the crossing.
    for(const hand of [-1,1])for(let i=1;i<=(cross?7:12);i++){
      const z=half-60*i;
      for(let k=0;k<3;k++){
        const x=hand*(12.1+1.55*k);
        if(!cross&&Math.abs(acrossCrosswind(cw.x+(end?-x:x),end?-z:z))<=cw.width/2)continue;
        rect(x,z,.88,1.22,'#26282a');
        rect(x,z,.64,.86,'#aeada5');
        rect(x,z,.42,.53,'#464747');
        rect(x,z+.21,.32,.29,'#f2e4bc');
      }
    }
    if(!cross){
      // Recessed arresting gear markings on the military strip only.
      // Draw in the pavement layer so there is no step under the tyres.
      const z=half-378;
      rect(0,z,60,1.7,'#363a3e');
      rect(0,z+.74,60,.4,'#958d7f');
      for(let i=-3;i<=3;i++){
        ctx.beginPath();ctx.arc(i*8.9,z,1.55,0,2*Math.PI);
        ctx.fillStyle='#d7af4e';ctx.fill();
      }
      rect(0,z,60,.42,'#23262c');
      for(const side of [-1,1]){
        const x=side*34;
        rect(x,z,7.3,9.2,'#46494a');rect(x,z,5.6,6.8,'#373a3c');
        for(const k of [-1,1])rect(x,z+k*3.93,7,.75,'#d0a446');
        for(let i=-2;i<=2;i++)rect(x+i,z,.4,4.9,'#78766b');
      }
    }
    ctx.rotate(Math.PI);
  }
  return map;
}
function taxiPaint({ctx,stripe},paths){
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  // Paint each course across the entire network at once. The next coat
  // opens up the junctions in the twin yellow shoulder lines.
  for(const [inset,c] of [[0,'#85837e'],[4,'#bc9f57'],[5.3,'#555457'],[6.5,'#c2a767'],[7.7,'#666668']]){
    for(const path of paths)stripe(31-inset,c,...path);
    for(const path of crossTaxi)stripe(26-inset,c,...path);
  }
  for(const [w,c] of [[6.6,'#26293026'],[3,'#636366'],[1.72,'#414144'],[.88,'#ebc152']]){
    for(const path of paths)stripe(w,c,...path);
    for(const path of crossTaxi)stripe(w,c,...path);
  }
  ctx.restore();
}
// Looking up the local -Z axis toward the runway, the two solid lines
// face the waiting pilot. Farther away the bars break into short dashes.
function holdingPoint({ctx,rect},x,z,angle,left,right,width=23){
  ctx.save();ctx.translate(x,z);ctx.rotate(angle);
  const yellow='#efc65c';
  rect(0,0,2,6.8,'#57575a');
  for(const y of [-2.7,-.9,.9,2.7]){
    if(y>0)rect(0,y,width,.94,yellow);
    else for(let i=-3;i<=3;i++)rect(i*width/7,y,width/11,.94,yellow);
  }
  ctx.font='bold 6.8px Arial, sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(const side of [-1,1]){
    const offset=side*width*.288;
    rect(offset,8.3,8.6,7.4,'#4f3936');
    rect(offset,8.3,8,6.8,'#ad412f');
    ctx.fillStyle='#f3eddc';ctx.fillText(side<0?left:right,offset,8.5,7.1);
    for(let j=0;j<3;j++)rect(side*1.5,6+j*5.1,.65,3.1,yellow);
  }
  ctx.restore();
}
function crossLane(deck,paths=[]){
  taxiPaint(deck,paths);
  const angle=Math.atan2(cw.sin,cw.cos);
  for(const side of [-1,1])for(const s of crossExits){
    // The outer return is a 68 m quarter-circle. Stamp perpendicular
    // to its tangent rather than parallel to the entire runway.
    const bend=s===1060?Math.asin((65-32)/68):0;
    const [x,z]=crossPoint(side*65,side*(bend?992+68*Math.cos(bend):s));
    holdingPoint(deck,x,z,angle+(side>0?Math.PI:0)-bend,side>0?'29':'11',side>0?'11':'29',19);
  }
  for(const [x,side] of [[116,1],[116,-1],[-116,-1]]){
    const z=crossAt(x)-side*65/cw.cos;
    holdingPoint(deck,x,z,side>0?Math.PI:0,side>0?'29':'11',side>0?'11':'29');
  }
  return deck.map;
}
// Feather the asphalt into the apron. The taxiway boundary ends at
// concrete and the lead-ins turn onto the aircraft parking aisle.
function apronEntry({rect,stripe},aisle,z,bends,through=false){
  const side=Math.sign(aisle),join=174*side;
  rect((join+aisle)/2+side*18,z,Math.abs(aisle-join)+36,32,'#92908a');
  for(const edge of [-1,1])for(let j=0;j<3;j++)
    rect(join+side*1.65,z+edge*(3+j*4.4),1.1,2.4,'#d7d2b8');
  const elbow=aisle-side*21;
  const yellow='#e4b843';
  stripe(.92,yellow,[join,z],[through?aisle+20*side:elbow,z]);
  for(const s of bends){
    stripe(3.7,'#302f321f',[elbow,z],[aisle,z,aisle,z+21*s]);
    stripe(.92,yellow,[elbow,z],[aisle,z,aisle,z+21*s]);
  }
}
function ramp() {
  const deck=sheet(1024,4096,490,3200,284);
  const {ctx,map,rect,stripe}=deck;
  const line='#e4b843';
  const standZ=[-682,-590,-497,-405,-314,-220,-128,115,207,299,391,483,575,667,759,851,943,1035];
  // Access roads, parking and taxi network.
  rect(467,0,11,2800,'#676762');
  for(const z of [-1220,-1000,-655,-72,365]) rect(406,z,171,9,'#646464');
  // The southern spur meets the access road at the eastern map edge.
  rect(424.75,1150,208.5,9,'#646464');
  for(const [x,z,w,h] of aprons) {
    rect(x,z,w+4,h+4,'#78766b');
    rect(x,z,w,h,'#92908a');
  }
  for (let z=-1200;z<=1200;z+=26) rect(467,z,.8,12,'#d8d3ba');
  const paths=[];
  paths.push([[38,-1500],[116,-1500,116,-1422],[116,1422],[116,1500,38,1500]]);
  for (const z of turns.slice(1,-1)) {
    paths.push([[38,z],[116,z]]);
    for(const side of [-1,1]) paths.push([[73,z],[116,z,116,z+42*side]]);
  }
  for(const z of stands) {
    paths.push([[116,z],[z===-1120?354:244,z]]);
    for(const side of [-1,1]) paths.push([[156,z],[116,z,116,z+40*side]]);
  }
  crossLane(deck,paths);
  for (const z of turns) {
    // Solve the end return's quadratic at the hold lights.
    const t=Math.abs(z)===1500?1-Math.sqrt((116-71)/78):0;
    const turn=Math.sign(z)*Math.atan2(t,1-t);
    holdingPoint(deck,71,z-Math.sign(z)*78*t*t,-Math.PI/2-turn,'36','18');
  }
  for(const z of stands)if(z>=-700&&z<1100)apronEntry(deck,224,z,[-1,1],standZ.includes(z));
  // Individually weathered concrete slabs, patched spalls and dark grout
  // near the bays. The shader adds finer grain and hairline joints.
  const random=sequence();
  for(const [x,z,w,h] of aprons){
    ctx.save();ctx.beginPath();ctx.rect(x-w/2,z-h/2,w,h);ctx.clip();
    for(let i=7*Math.floor((x-w*.5)/7);i<x+w*.5;i+=7){
      for(let j=7*Math.floor((z-h*.5)/7);j<z+h*.5;j+=7){
        const a=random();
        rect(i+3.5,j+3.5,7,7,a<.05?'#2c29241b':a<.45?'#181c240b':'#eddfc80d');
        if(a<.07){
          stripe(.26,'#312a2a79',[i,j+4],[i+2.5,j+3.8],[i+5,j+2.4],[i+7,j+3.3]);
        }
      }
    }
    ctx.restore();
  }
  // Oblique haul routes and baggage / GPU parking boxes.
  for(const r of [-620,-521,-341,244,429,523,785,922,1008]){
    stripe(.47,'#d6d2bc',[311,r-4],[325,r-4],[325,r+4],[311,r+4],[311,r-4]);
    for(let i=0;i<6;i++)stripe(.39,'#c6b799',[326,r+i*1.6-4],[330,r+i*1.6-5]);
  }
  for(const [i,z] of hangars.entries()){
    const d=i<5?86:104;
    rect(358,z,2.2,d*.93,'#cab59850');
    for(let k=-8;k<=8;k++)stripe(.5,'#dcb55e',[357,z+k*4.4],[360,z+k*4.4-2.6]);
    rect(399,z,80,d+6,'#131c2956');rect(399,z,76,d+3,'#1017225e');
    for(const k of [-1,1]){
      rect(334,z+k*d*.412,56,.55,'#eee8d6');
      rect(352,z+k*d*.38,5,2.1,'#50473d49');
      rect(444,z+k*d*.27,6.2,21,'#313b451c');
      for(let j=0;j<6;j++)rect(445,z+k*(d*.27+j*3.83-9),6.9,.46,'#e1dac4');
    }
  }
  rect(224,212,1,1770,line);
  for(const [i,z] of standZ.entries()){
    // The flight line faces west. Twin bays use the actual jet positions
    // from parking.js, with a common lead-out and a stop at each nose tyre.
    const slots=parked.filter(p=>Math.abs(p-z)<20);
    if(!slots.length)slots.push(z);
    const direction=i===0?1:-1;
    stripe(.88,line,[224,z+direction*31],[224,z,244,z]);
    rect(289,z+25,121,.86,'#dbd4c6');
    rect(348,z,1.2,51,'#cf6957');
    for(const p of slots){
      const branch=[[244,z],[251,z,255,(p+z)/2],[259,p,266,p],[287,p]];
      stripe(3.5,'#302f3236',...branch);
      stripe(.83,line,...branch);
      rect(281,p,.88,5.8,line);
      // Interrupted wing-clearance corners and a hatched blast zone.
      for(const side of [-1,1]){
        const v=p+side*7.7;
        stripe(.62,'#eee7d3',[274,v-side*2.8],[274,v],[281,v]);
        stripe(.62,'#eee7d3',[286,v],[293,v],[293,v-side*2.8]);
        rect(284.5,p+side*1.1,3.2,.82,'#37353b71');
        rect(278,p+side*4,.92,1.15,'#35353291');
      }
      for(let k=0;k<6;k++)stripe(.56,'#d7b259',[294,p+2.1*k-5.7],[298,p+2.1*k-7.7]);
      for(let k=0;k<7;k++){
        const v=p+random()*5-2.5;
        stripe(.34+random()*.71,'#2725263a',[281+random()*5,v],[265,v],[253,z],[242,z]);
      }
      for(let k=0;k<20;k++)rect(280+random()*11,p-2.4+random()*4.8,.7+random()*2,.33+random()*1.65,'#352c2a2c');
    }
    const labelZ=z-direction*12.5;
    rect(239,labelZ,8.8,8,'#444543');
    ctx.save();ctx.translate(239,labelZ);ctx.rotate(Math.PI/2);
    ctx.fillStyle='#e3bb5b';ctx.font='bold 6px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(String(i+1).padStart(2,'0'),0,0);ctx.restore();
  }
  for(const [x,z,w,d] of [[193,937,27,29],[362,17,58,68],[371,-56,51,38],[245,1249,47,42],[394,1190,74,52],[422,1273,78,36],[413,-1029,43,38]]){
    for(let k=1;k<5;k++)rect(x,z,w+k*1.4,d+k*1.4,'#14223329');
  }
  for(const x of [318,377,436])for(const z of [-1193,-1133]){
    rect(x,z,53,53,'#21293252');
    for(let i=0;i<4;i++)stripe(.54,'#d0c3a0',[x-25+i*1.96,z+25],[x-23+i*1.96,z+22]);
  }
  for(const z of [-305,-116,172,632,737,962,1068,1210]){
    const x=z>1100?270:336;
    rect(x,z,4.1,8.9,'#18213352');
    rect(x,z,2.76,7.65,'#1424347b');
  }
  return map;
}

function westRamp(){
  const deck=sheet(1024,3072,511,3200,-294.5);
  const {rect,stripe,ctx}=deck,white='#e0dac9',line='#e6bc53',road='#626364';
  const random=sequence();
  for(const [x,z,w,d] of westAprons){
    rect(x,z,w+4,d+4,'#73736c');rect(x,z,w,d,'#938f83');
    for(let i=x-w/2+5;i<=x+w/2-5;i+=10)for(let j=z-d/2+5;j<=z+d/2-5;j+=10){
      const r=random();
      rect(i,j,9.92,9.92,r<.035?'#362e2228':r<.4?'#24252b0f':'#f7f7f20c');
    }
  }
  // Perimeter service road, baggage loop and drop-off lane.
  rect(-495,256,12,1452,road);
  rect(-508,810,84,9.26,road);
  rect(-467,810,12,203,road);
  for(const side of [-1,1])rect(-481,810+side*96,31,11,road);
  for(let z=-460;z<=980;z+=17)rect(-495,z,.54,8,white);
  for(let k=0;k<8;k++)rect(-467,801+k*2.4,9,1,white);
  for(const [x,z] of parkingRows){
    rect(x,z+21,8.5,47,'#56565a');
    for(let i=0;i<=12;i++)rect(x,z+3.5*i,6.4,.45,white);
  }
  for(const [x,z] of cars)rect(x,z,5.6,2.55,'#131b298c');
  for(const [x,z] of cargoStacks)rect(x,z,8.5,28,'#28292c88');
  for(const [x,z] of emergencyVehicles)rect(x,z,12.2,4.1,'#23233263');
  for(const [x,z] of baggageTrains){
    rect(x,z,3.6,14.5,white);rect(x,z,2.75,13.63,'#393d4889');
  }
  for(const z of [690,931]){
    rect(-399,z,124,7.8,road);
    for(let j=0;j<11;j++)rect(-452+j*10.5,z,5,.51,white);
  }
  for(const z of [-447,-228,-108])rect(-413,z,148,7.8,road);
  crossLane(deck,westTaxi);
  for(const z of westTurns){
    holdingPoint(deck,-71,z,Math.PI/2,'18','36');
  }
  for(const path of westTaxi){
    const [x,z]=path[path.length-1];
    if(x===-220&&z!==112)apronEntry(deck,x,z,z===659?[1]:z===960?[-1]:[-1,1]);
  }
  const row=(stands,x,z0,z1,prefix)=>{
    rect(-220,(z0+z1)/2,1,z1-z0,line);
    for(const [i,z] of stands.entries()){
      stripe(.92,line,[-220,z-29],[-220,z,-245,z],[x,z]);
      rect(x,z,1.16,11,line);
      rect(x-17,z,1.31,42,'#b4543c');
      for(const k of [-1,1])rect(x+19,z+k*21,72,.61,white);
      for(let j=0;j<13;j++)stripe(.57,'#e4cf94',[x-26,z-16+j*2.8],[x-20,z-19+j*2.8]);
      rect(-241,z+8,9.5,9,'#484846');
      ctx.save();ctx.translate(-241,z+8);ctx.rotate(-Math.PI/2);
      ctx.fillStyle=line;ctx.font='bold 6px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(prefix+(i+1),0,0);ctx.restore();
      for(let k=0;k<16;k++){
        const d=(random()-.5)*8;
        stripe(.58,'#2625272d',[x+random()*6,z+d],[-245,z+d],[-220+d,z+d,-220+d,z-26]);
      }
    }
  };
  row(gates,-289,659+21,960-21,'T');
  row(freight,-303,-460,-140,'C');
  for(const [x,z,w,d] of [terminal,ticketHall,fireStation,...warehouses]){
    for(let k=1;k<5;k++)rect(x,z,w+k*1.5,d+k*1.5,'#14223327');
  }
  for(let j=0;j<6;j++){
    const z=79+j*12.8;
    rect(-263,z,31,.79,white);
    for(let k=0;k<7;k++)stripe(.45,line,[-249,z+k*1.6],[-246,z+k*1.6+1.4]);
  }
  return deck.map;
}

// A repeatable aggregate texture. Tile seams disappear in the mip chain.
function aggregate() {
  const n=256, rand=sequence(), data=new Uint8ClampedArray(n*n*4);
  const noise=new Float32Array(n*n);
  for(let k=4;k<=256;k*=2) {
    const grid=Float32Array.from({length:k*k},rand);
    const get=(x,y)=>grid[(x%k)+(y%k)*k];
    for(let i=0;i<n*n;i++) {
      const u=(i%n)*k/n, v=(i>>8)*k/n, x=Math.floor(u), y=Math.floor(v);
      const a=u-x,b=v-y,fx=a*a*(3-2*a),fy=b*b*(3-2*b);
      noise[i]+=((1-fy)*((1-fx)*get(x,y)+fx*get(x+1,y))+fy*((1-fx)*get(x,y+1)+fx*get(x+1,y+1))-.5)*Math.pow(4/k,.32);
    }
  }
  for(let i=0;i<n*n;i++) {
    data[4*i]=128+noise[i]*155;
    // A little binder around the exposed chips keeps the bright grit
    // sparse. Wrap each row independently when sampling the normal.
    const chip=rand();
    data[4*i+1]=109+118*(chip-.5)+82*chip*chip*chip+23*noise[i];
    const row=i-i%n,l=row+(i+n-1)%n,r=row+(i+1)%n;
    data[4*i+2]=128+340*(noise[l]-noise[r]);
    data[4*i+3]=128+340*(noise[(i+n*n-n)%(n*n)]-noise[(i+n)%(n*n)]);
  }
  const tex=new T.DataTexture(new Uint8Array(data.buffer),n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipMapLinearFilter;
  tex.magFilter=T.LinearFilter;
  tex.anisotropy=2;
  tex.needsUpdate=true;
  return tex;
}

const pavementVertex=`
varying vec3 p;
varying vec2 st;
void main(){
  st=uv;
  p=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const pavementFragment=`
varying vec3 p;
varying vec2 st;
uniform sampler2D pattern, grit;
uniform vec3 sun, sunlight, ambient, haze, surfaceZenith;
uniform float fog, storm, gold, apron, crossRunway, direction, crossDirection;
uniform float surfaceTier, surfaceWet, surfaceRain, surfaceClock;
${surfaceContactGLSL}
// The mirrored inset lights lie 7 cm below the runway surface. Project
// through the wet film to that plane, then stretch each return along its
// viewing ray. Index and colour match the two real centreline light rows.
vec3 insetReturn(vec2 point,vec3 view,float footprint){
  vec2 ray=view.xz/max(.001,length(view.xz));
  float graze=1./max(.021,view.y);
  vec2 spot=point-view.xz*(.07*graze);
  float lamp=round(spot.y/30.);
  if(abs(lamp)>mix(52.,37.,crossRunway))return vec3(0.);
  if(crossRunway>.5&&abs(lamp*30.*${cw.cos})<=39.)return vec3(0.);
  vec2 offset=spot-vec2(0.,lamp*30.);
  float across=dot(offset,vec2(-ray.y,ray.x));
  float along=dot(offset,ray);
  float width=.078+.006*graze+min(.17,footprint*.33);
  vec2 delta=vec2(across/width,along/(.27+.116*graze));
  float remaining=mix(1600.+direction*lamp*30.,${cw.half}.+crossDirection*lamp*30.,crossRunway);
  vec3 bulb=remaining<300.||(remaining<900.&&mod(abs(lamp),2.)==0.)?
    vec3(1.,.05,.015):vec3(1.,.89,.69);
  float glow=exp2(-dot(delta,delta))*(1.-smoothstep(.19,.88,footprint));
  return bulb*glow*(.16+.58*(1.-smoothstep(.1,.4,ambient.g))+.18*storm);
}
// Wind-smudged rain rings in the pooled areas, antialiased away before
// they can sparkle at speed. A different drop lands each cycle.
vec2 rainTilt(vec2 xz,float metres){
  vec2 cell=xz*2.82,id=floor(cell);
  float age=surfaceClock*2.48+dot(fract(id*.317),vec2(1.,.75));
  vec3 value=fract(vec3(id,floor(age))*vec3(.1031,.11369,.13787));
  value+=dot(value,value.yzx+19.19);
  vec2 offset=fract(value.xy*value.z)-.5;
  vec2 dp=fract(cell)-.5-offset*.3;
  float t=fract(age),r=length(dp);
  float ring=(r-.295*t)*32.;
  return dp*(ring*exp2(-ring*ring)*.22*(1.-t)*(1.-smoothstep(.008,.046,metres)));
}
void main(){
  vec4 base=texture2D(pattern,st);
  if(base.a<.48)discard;
  vec2 field=p.xz-vec2(2000.,0.),point=field;
  vec3 eye=normalize(cameraPosition-p),localEye=eye;
  if(crossRunway>.5){
    point.y+=${(-cw.z).toFixed(1)};
    mat2 turn=mat2(${cw.sin},${cw.cos},-${cw.cos},${cw.sin});
    point=turn*point;
    localEye.xz=turn*eye.xz;
  }
  vec4 b=texture2D(grit,point/61.);
  vec4 a=vec4(.5),c=a;
  if(surfaceTier>.5)a=texture2D(grit,point/8.5);
  if(surfaceTier>1.5)c=texture2D(grit,point/vec2(3.6,105.));
  float d=length(cameraPosition-p);
  float footprint=max(length(dFdx(field)),length(dFdy(field)));
  float wet=(.32+.68*smoothstep(.26,.85,b.r+a.r*.25))*surfaceWet;
  vec2 rough=(a.ba-.5)*.136+(b.ba-.5)*.047;
  vec3 diffuse=base.rgb*(1.+.27*(a.r-.5)+.38*(a.g-.5)+.33*(b.r-.5)+.16*(c.r-.5));
  // Expansion joints, softened in the distance to hold still while rolling.
  vec2 cell=mix(vec2(5.,28.),vec2(7.,7.),apron);
  vec2 u=point/cell;
  vec2 w=max(fwidth(u),vec2(.0002));
  vec2 line=1.-smoothstep(vec2(.0),w+vec2(.012,.006),abs(fract(u+.5)-.5));
  float joins=max(line.x/(1.+w.x*85.),line.y/(1.+w.y*180.));
  diffuse*=1.-joins*.47;
  // Oil, aggregate and paint wear remain continuous when moving between
  // hand-marked pavement, concrete panels and fresh repair patches.
  float painted=smoothstep(.29,.62,max(base.r,base.g));
  float abrasion=smoothstep(.4,.76,.62*a.g+.21*b.r+.26*c.r);
  diffuse=mix(diffuse,vec3(.108,.109,.109),.58*painted*abrasion);
  vec2 edge=abs(fract(u+.5)-.5);
  float grime=(1.-smoothstep(.0,.11,min(edge.x,edge.y)))/(1.+w.x*14.);
  diffuse*=1.-grime*(.036+.15*a.g)-.091*joins;
  // Flush centreline fittings. Use the lamp survey directly, including
  // the gap where the primary strip cuts the oblique row. A machined ring
  // catches light around the two opposed windows without raised geometry.
  if(surfaceTier>1.5&&apron<.5&&abs(point.x)<.42&&footprint<.16){
    float station=round(point.y/30.)*30.;
    vec2 q=abs(point-vec2(0.,station));
    if(q.y<.42&&abs(station)<=mix(1560.,1110.,crossRunway)
        &&(crossRunway<.5||abs(station*${cw.cos})>39.)){
      float r=length(q),aa=max(.003,.48*footprint);
      float cover=(1.-smoothstep(.22-aa,.22+aa,r))*(1.-smoothstep(.055,.16,footprint));
      float rim=1.-smoothstep(.009,.017+aa,abs(r-.164));
      float port=1.-smoothstep(.0,aa,max(q.x-.076,abs(q.y-.079)-.031));
      vec3 metal=vec3(.042+.22*rim+.071*(1.-smoothstep(.12,.15,r)));
      diffuse=mix(diffuse,mix(metal,vec3(.38,.33,.21),port),cover);
      rough*=1.-.86*cover;
    }
  }
  float tracks=1.-smoothstep(.12,.84,abs(abs(abs(point.x)-116.)-2.2));
  diffuse*=1.-.148*tracks*apron*(.66+.67*c.r);
  float rubber=tireMark(field),pool=0.;
  if(surfaceTier>1.5||(surfaceReflections&&surfaceWet>.001)){
    // Wide, shallow depressions collect runoff along expansion joints
    // and in the wheel ruts. Stay in field space across the intersection.
    float traffic=mix(1.-smoothstep(.3,2.4,abs(abs(point.x)-2.22)),tracks,apron);
    float polish=traffic*(.43+.57*c.r);
    // A dry surface still has wheel polish and runway grooves. Only
    // standing water needs the drainage map and depression profile.
    if(surfaceWet>0.){
      float joint=min(edge.x,edge.y);
      float trough=(1.-smoothstep(.006,.071,joint))*smoothstep(.0,.013,joint);
      float basin=.62*b.r+.17*a.r+.23*polish+.14*trough;
      if(surfaceTier>2.5){
        vec4 low=texture2D(grit,mat2(.8,-.6,.6,.8)*field/169.);
        basin+=.43*(low.r-.5);
      }
      pool=surfaceWet*smoothstep(.57,.85,basin+.25*surfaceWet)*(1.-.56*joins);
      wet=mix(wet,.96,pool);
    }
    if(surfaceTier>2.5){
      // A lead-in groove catches rubber between the large slab cuts.
      float groove=point.y*23.8+.085*b.r;
      float cut=(1.-smoothstep(.08,.41,abs(fract(groove)-.5)))*(1.-smoothstep(.009,.048,footprint));
      diffuse*=1.-cut*.092*(1.-apron)*(1.-painted);
    }
    rough*=1.-.72*pool-.14*polish;
    if(surfaceGloss&&surfaceTier>3.5&&surfaceRain>.015&&pool>.01&&footprint<.046)
      rough+=rainTilt(field,footprint)*surfaceRain*pool;
  }
  diffuse*=1.-.56*rubber*(.76+.24*a.g);
  if(crossRunway>.5)rough=mat2(${cw.sin},-${cw.cos},${cw.cos},${cw.sin})*rough;
  vec3 normal=normalize(vec3(rough.x,1.,rough.y));
  diffuse*=1.-wet*.4;
  float beam=max(0.,dot(normal,sun));
  vec3 lit=diffuse*(ambient*.78+sunlight*beam*.97);
  float spec=max(0.,dot(normal,normalize(sun+eye)));
  lit+=sunlight*.027*pow(spec,37.)*beam;
  if(surfaceGloss&&wet>.001)lit+=sunlight*.68*wet*pow(spec,140.+100.*pool)*beam;
  float glancing=pow(1.-clamp(dot(eye,normal),0.,1.),5.);
  if(surfaceReflections&&wet>.001){
    vec3 mirrored=reflect(-eye,normal);
    vec3 sky=mix(haze,surfaceZenith,smoothstep(.01,.72,mirrored.y));
    float fresnel=.024+.855*glancing;
    float specular=wet*(.18+.59*pool+.12*painted)*(1.-rubber*.36);
    lit=mix(lit,sky,glancing*.043+fresnel*specular);
    if(surfaceTier>2.5&&apron<.5&&abs(point.x)<7.&&d<530.)
      lit+=insetReturn(point,localEye,footprint)*specular*(1.-smoothstep(325.,530.,d));
  }else lit=mix(lit,haze*.83,glancing*(.043+(surfaceGloss ? .31*wet : 0.)));
  float amount=1.-exp(-fog*max(0.,d-140.));
  vec3 mist=mix(vec3(.038,.096,.176),vec3(.083,.105,.162),gold);
  mist=mix(mist,vec3(.144,.193,.242),storm);
  lit=mix(lit,vec3(.064,.086,.069),smoothstep(11600.,15980.,d));
  gl_FragColor=vec4(mix(lit,mist,amount),1.);
  #include <colorspace_fragment>
}`;

// These stencils are the only lettering on the structures. Keep a generous
// bleed between tiles for oblique views and distant mip levels.
const boardRows=10;
function stencils(){
  const c=document.createElement('canvas');
  c.width=1024;c.height=1024;
  const ctx=c.getContext('2d');
  ctx.scale(1,8/boardRows);
  for(let i=0;i<boardRows*4;i++){
    ctx.save();ctx.translate(256*(i%4),128*Math.floor(i/4));
    const fill=(color,x=0,y=0,w=256,h=128)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
    const txt=(t,x,y,size,color)=>{
      ctx.font='bold '+size+'px Arial, sans-serif';ctx.textAlign='center';
      ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(t,x,y,235);
    };
    const ink='#232c2e',chalk='#ece8d8',blue='#324751',red='#ae402c',yellow='#edb644';
    if(i<12){
      fill(blue);fill('#adbdbe',6,5,244,118);fill(blue,9,8,238,112);
      txt('BAY',61,62,37, chalk);txt(String(i+1).padStart(2,'0'),169,64,95,chalk);
      fill('#9aada9',10,103,80,3);
    }else if(i<18){
      fill(chalk);fill(red,0,0,256,31);txt('FUEL STORAGE',128,17,25,chalk);
      txt('JP-8',128,66,65,ink);txt('TANK  0'+(i-11),128,108,22,ink);
    }else if(i===18){
      fill(chalk);fill(red,0,0,256,39);txt('DANGER',128,21,32,chalk);
      txt('FLAMMABLE',128,67,32,ink);txt('NO SMOKING',128,103,26,ink);
    }else if(i===19){
      fill(blue);txt('NORTH COAST',128,46,39,chalk);txt('AIR OPERATIONS',128,89,25,'#a4cee1');
    }else if(i===20){
      fill(red);txt('FIRE',128,65,81,chalk);
    }else if(i<28){
      const k=i===21?'A':String.fromCharCode(65+i-21);
      fill(yellow);fill(ink,7,6,111,116);txt(k,60,65,83,yellow);txt('36',185,64,70,ink);
    }else if(i===28){
      fill('#48483d');txt('GSE',128,68,84,chalk);
    }else if(i===29){
      fill(ink);for(let j=-2;j<6;j++){ctx.save();ctx.translate(j*83,0);ctx.rotate(-.48);fill(yellow,0,-40,43,266);ctx.restore()}
    }else if(i===30){
      fill(chalk);txt('NCA',128,63,90,blue);
    }else if(i===31){
      fill('#222527');for(let i=0;i<5;i++)fill('#879598',0,25*i+5,256,8);
    }else if(i===32){
      fill(blue);txt('NORTH COAST',128,45,40,chalk);txt('TERMINAL',128,91,30,'#b7dfec');
    }else if(i===33){
      fill(ink);fill(yellow,0,0,19,128);txt('AIR FREIGHT',137,67,43,chalk);
    }else if(i===34||i===35){
      fill(red);fill(chalk,7,7,242,114);fill(red,11,11,234,106);
      txt(i===34?'11–29':'29–11',128,66,72,chalk);
    }else{
      fill(yellow);txt('T'+(i-35),128,64,93,ink);
    }
    ctx.restore();
  }
  const result=new T.CanvasTexture(c);
  result.anisotropy=4;result.colorSpace=T.SRGBColorSpace;
  return result;
}
const stationVertex=`
attribute float finish;
varying vec3 world, n, paint;
varying vec2 panel;
varying float surface;
uniform float clock,storm;
void main(){
  vec3 local=(instanceMatrix*vec4(position,1.)).xyz;
  n=normalize(mat3(instanceMatrix)*normal);
  if(finish==14.){
    // A striped, tapered sock. Only the free end ripples in the airstream.
    float along=max(0.,local.x+96.);
    float phase=clock*(3.6+storm*2.)-along*1.15;
    local.z+=along*.14*sin(phase);
    local.y+=along*(.061*sin(phase*1.9)-.19+.16*storm);
  }
  if(finish==15.){
    vec2 axis=vec2(193.,937.);
    float t=clock*.82;
    mat2 heading=mat2(cos(t),sin(t),-sin(t),cos(t));
    local.xz=axis+heading*(local.xz-axis);
    n.xz=heading*n.xz;
  }
  world=(modelMatrix*vec4(local,1.)).xyz;
  panel=uv;
  paint=instanceColor;
  surface=finish;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const stationFragment=`
uniform sampler2D grit, boards;
uniform vec3 sun,sunlight,ambient,haze,surfaceZenith;
uniform float fog,storm,gold,clock,surfaceTier,surfaceWet;
uniform bool surfaceGloss;
varying vec3 world,n,paint;
varying vec2 panel;
varying float surface;
float seam(float v,float width){
  float d=abs(fract(v+.5)-.5);
  float w=max(.001,fwidth(v));
  return (1.-smoothstep(width*.4,width+w*.78,d))*min(1.,width*1.85/w);
}
void main(){
  vec3 p=world-vec3(2000.,35.,0.);
  vec3 eye=normalize(cameraPosition-world);
  float d=distance(cameraPosition,world);
  vec3 N=normalize(n);
  float kind=floor(surface+.5);
  bool roof=abs(N.y)>.65;
  vec2 st=roof?p.xz:vec2(abs(N.x)>.67?p.z:p.x,p.y);
  vec4 dust=texture2D(grit,st*.095);
  vec4 grain=vec4(.5),stain=dust;
  if(surfaceTier>.5)stain=texture2D(grit,st*vec2(.23,.026));
  if(surfaceTier>1.5)grain=texture2D(grit,st*.58);
  float shade=1.+(dust.r-.5)*.22+(grain.r-.5)*.16+(grain.g-.5)*.14;
  float finish=.078;
  float cavity=mix(.42,1.,smoothstep(-.44,1.54,p.y));
  vec3 coat=paint;
  float glass=0.;
  // Resolve the relief at metre scale, then fade before a fixing head
  // crosses a pixel. A row of fasteners costs no extra geometry or atlas.
  float detail=surfaceTier>.5?1.-smoothstep(38.,138.,d):0.;
  if(kind==1.||kind==2.){
    float course=st.x*(kind==1.?3.66:1.68);
    float rib=seam(course,kind==1.?.134:.046);
    float groove=seam(course-.16,.068);
    float join=seam(st.y/2.52,.017);
    vec3 lateral=roof||abs(N.x)<.67?vec3(1.,0.,0.):vec3(0.,0.,1.);
    N=normalize(N+lateral*(groove-rib)*.33);
    shade*=1.-rib*.27+groove*.056-join*.14;
    shade*=.99+.35*(stain.r-.5)-.11*seam(st.x/6.3,.014);
    finish=.118;
    if(detail>0.){
      // Paired fasteners beside the lap, dark washers with zinc centres.
      vec2 lap=vec2((fract(course*.5+.5)-.5)*2./(kind==1.?3.66:1.68),
                    abs(fract(st.y/2.52+.5)-.5)*2.52-.094);
      float w=clamp(fwidth(st.x)+fwidth(st.y),.003,.15);
      float r=length(lap);
      float head=(1.-smoothstep(.011,.017+w,r))*detail/(1.+w*12.);
      float washer=(1.-smoothstep(.023,.032+w,r))*detail/(1.+w*9.);
      shade*=1.-.52*washer+.83*head;
      finish+=.17*head;
      shade*=1.-.18*detail*join*(.51+stain.g);
    }
    if(kind==1.){
      float edge=min(min(panel.x,1.-panel.x),min(panel.y,1.-panel.y));
      shade*=.83+.17*smoothstep(.0,.041,edge);
    }
  }else if(kind==3.){
    float seamX=seam(st.x/4.63,.012),seamY=seam(st.y/2.65,.019);
    shade*=.91+.31*(dust.r-.5)+.22*(stain.r-.5)-.22*max(seamX,seamY);
    coat=mix(coat,vec3(.096,.087,.078),.31*(1.-smoothstep(.06,2.6,p.y)));
    if(!roof&&detail>0.){
      vec2 tie=abs(fract(st/vec2(4.63,2.65)+.5)-.5)*vec2(4.63,2.65)-vec2(.38,.28);
      float w=max(.002,fwidth(st.x)+fwidth(st.y));
      float hole=1.-smoothstep(.027,.047+w,length(tie));
      float lip=1.-smoothstep(.04,.071+w,length(tie));
      shade*=1.+detail*(.17*lip-.79*hole)/(1.+w*15.);
    }
    finish=.017;
  }else if(kind==4.||kind==13.){
    glass=1.;
    if(kind==13.){
      float mullion=max(seam(st.x/2.55,.034),seam(st.y/1.85,.025));
      coat=mix(coat,vec3(.24,.276,.28),mullion);
      glass=1.-mullion;
      if(detail>0.){
        float seal=max(seam(st.x/2.55,.047),seam(st.y/1.85,.042));
        coat*=1.-detail*max(0.,seal-mullion)*.81;
        glass*=1.-detail*max(0.,seal-mullion);
      }
    }
    finish=.36;
  }else if(kind==5.){
    float weld=seam(p.y/2.74,.014);
    float vertical=seam(panel.x*27.,.009);
    shade*=1.-.16*weld-.12*vertical+.4*(stain.r-.5);
    shade*=.89+.11*smoothstep(.0,.13,min(panel.y,1.-panel.y));
    finish=.15;
  }else if(kind==6.||kind==8.){
    finish=kind==6.?.23:.32;
  }else if(kind==7.){
    shade*=1.-.22*seam(panel.x*31.,.13);
    finish=.023;
  }else if(kind==9.){
    shade*=.38;
    finish=.025;
  }else if(kind==11.){
    // Staggered triangular panel joints on the curved weather enclosure.
    vec2 tile=panel*vec2(24.,14.);
    float flange=max(seam(tile.y,.008),max(seam(tile.x+.5*tile.y,.007),seam(tile.x-.5*tile.y,.007)));
    shade*=.96+.08*panel.y-.23*flange;
    finish=.14-.089*flange;
  }else if(kind==12.){
    shade*=.34+.58*seam(st.y*4.,.15);
    finish=.045;
  }else if(kind>=16.){
    float index=kind-16.;
    vec2 uv=(vec2(mod(index,4.),${boardRows-1}.-floor(index*.25))+.029+.942*panel)/vec2(4.,${boardRows}.);
    coat=texture2D(boards,uv).rgb;
    finish=.04;
  }
  if(surfaceTier>1.5&&surfaceWet>.001&&kind<10.){
    // Rain streaks on vertical siding, broad polished patches on roofs.
    // Keep the covered undersides of the jet bridges and eaves matte.
    float runoff=smoothstep(.18,.82,.73*stain.r+.32*dust.r);
    float film=surfaceWet*mix(.44*runoff,.62+.38*runoff,max(0.,N.y))*smoothstep(-.45,0.,N.y);
    coat*=1.-.22*film;
    if(surfaceGloss)finish+=film*.28;
  }
  float nx=max(0.,dot(N,sun));
  vec3 halfWay=normalize(eye+sun);
  vec3 spec=sunlight*pow(max(0.,dot(N,halfWay)),14.+102.*finish)*finish*nx;
  vec3 sky=ambient*(.55+.31*N.y);
  vec3 color=coat*shade*(sky+sunlight*nx*.94)*cavity+spec;
  if(surfaceGloss&&glass>.01){
    vec3 reflected=reflect(-eye,N);
    float ridge=.09+.046*sin(19.*reflected.x-12.*reflected.z)+.024*sin(37.*reflected.z);
    float floorY=reflected.y+.066*(stain.r-.5)-ridge;
    vec3 skyColor=mix(haze,surfaceZenith,smoothstep(.05,.7,floorY));
    vec3 ground=mix(vec3(.027,.044,.059),vec3(.123,.159,.169),smoothstep(-.62,.06,floorY));
    vec3 env=mix(ground,skyColor,smoothstep(.012,.069,floorY));
    float facing=1.-clamp(dot(eye,N),0.,1.);
    vec3 pane=vec3(.006,.019,.028)+env*(.227+.56*pow(facing,4.))*(1.-.37*storm);
    pane*=.54+.5*panel.y+.28*stain.r;
    pane+=sunlight*pow(max(0.,dot(sun,reflected)),86.)*.93;
    color=mix(color,pane*(.91+.2*stain.r),glass);
  }
  if(kind==10.)color+=paint*(.49+storm*.48+gold*.18);
  vec3 mist=mix(vec3(.038,.096,.176),vec3(.083,.105,.162),gold);
  mist=mix(mist,vec3(.144,.193,.242),storm);
  float amount=1.-exp(-fog*max(0.,d-130.));
  color=mix(color,vec3(.064,.086,.069),smoothstep(11200.,15870.,d));
  gl_FragColor=vec4(mix(color,mist,amount),1.);
  #include <colorspace_fragment>
}`;

// Parts share instances by cross-section and visibility range. Only coarse
// objects cast the sun-projected ground shadows, keeping near detail cheap.
function station(group, points, uniforms, damage, parts) {
  // Each logical object owns ranges in the existing detail and shadow batches.
  let target;
  const mark=(...args)=>{target=damage.add(...args)};
  const lights=(x,y,z,c,power,kind=0)=>points.push([x,y,z,c,power,kind,null,target]);
  const body=[], detail=[], drums=[], globes=[], beams=[], fine=[], tapered=[], fittings=[];
  const unit=new T.Object3D(),up=new T.Vector3(0,1,0),line=new T.Vector3();
  function part(batch,x,y,z,w,h,d,c,kind=0,rx=0,ry=0,rz=0) {
    unit.position.set(x,y,z);unit.scale.set(w,h,d);
    unit.rotation.set(rx,ry,rz);unit.updateMatrix();
    batch.push([unit.matrix.clone(),c,kind,target]);
  }
  const slab=(...a)=>part(body,...a);
  const trim=(...a)=>part(detail,...a);
  const tiny=(...a)=>part(fine,...a);
  // Shallow relief attached to a solid host. These fittings share its
  // blast and replay clock without enlarging the flight contact surface.
  const fit=(...a)=>part(fittings,...a);
  const drum=(x,y,z,r,h,c,k=5)=>part(drums,x,y,z,r,h,r,c,k);
  const pipe=(x,y,z,r,h,c,k=8,rx=0,ry=0,rz=0)=>part(beams,x,y,z,r,h,r,c,k,rx,ry,rz);
  const ball=(x,y,z,r,c)=>part(globes,x,y,z,r,r,r,c,11);
  function bar(a,b,width,color,kind=8,round=false,batch=round?beams:fine){
    line.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    unit.position.set((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5);
    unit.scale.set(width,line.length(),width);
    unit.quaternion.setFromUnitVectors(up,line.normalize());unit.updateMatrix();
    batch.push([unit.matrix.clone(),color,kind,target]);
  }
  const brace=(a,b,w,c,k=8)=>bar(a,b,w,c,k,false,fittings);
  const dark=0x293338,zinc=0x9aa0a0,sand=0xb6ad98,grey=0x747c7e;
  const blue=0x253d49,white=0xdad9cf,red=0xb9432b,iron=0x555b5a;
  const yellow=0xe3a836,teal=0x435a61,rubber=0x242527;
  const rand=sequence();
  function ac(x,y,z,w=5,d=4){
    trim(x,y+.24,z,w+.32,.44,d+.35,iron);
    trim(x,y+1.22,z,w,1.8,d,0x909690,1);
    trim(x,y+2.14,z,w+.18,.22,d+.22,0xb0b0a6);
    tiny(x-w*.5-.02,y+1.24,z,.12,1.3,d*.77,0x55585a,12);
    for(const s of [-1,1]){
      pipe(x,y+2.31,z+s*.22*d,.182*d,.16,iron);
      pipe(x,y+2.4,z+s*.22*d,.158*d,.1,dark);
      pipe(x,y+2.48,z+s*.22*d,.045*d,.15,zinc);
      // Recessed impellers. The guard crosses both the hub and the
      // blades, with its feet supported by the raised circular casing.
      const center=z+s*.22*d;
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3;
        fit(x+.093*d*Math.sin(a),y+2.485,center+.093*d*Math.cos(a),.044*d,.043,.105*d,grey,8,0,a+.29);
      }
      for(let i=-3;i<=3;i++){
        const u=.043*i;
        fit(x+u*d,y+2.581,center,.034,.043,d*2*Math.sqrt(.178**2-u*u),iron,8);
      }
      for(const k of [-1,1]){
        fit(x,y+2.61,center+k*.07*d,.335*d,.038,.034,zinc,8);
        fit(x+k*.17*d,y+2.49,center,.047,.21,.062,iron,8);
      }
      const edge=z+s*(d/2+.033);
      fit(x,y+1.26,edge,w*.85,1.29,.079,iron,12);
      for(const k of [-1,1])
        fit(x+k*w*.447,y+1.26,edge,.09,1.36,.16,zinc,8);
      for(let i=0;i<8;i++)
        fit(x,y+.72+.15*i,edge+s*.07,w*.83,.047,.14,grey,8,s*.38);
    }
    fit(x+w*.5+.023,y+1.17,z,.079,1.23,d*.52,grey);
    fit(x+w*.5+.08,y+1.17,z,.057,1.11,d*.48,zinc,8);
    fit(x+w*.5+.135,y+1.26,z+d*.185,.075,.36,.067,iron);
    fit(x+w*.5+.12,y+1.45,z-d*.06,.031,.25,.49,yellow,45);
  }
  function personnel(x,z,y=0){
    trim(x-.04,y+1.38,z,.12,2.76,1.56,0x292d2c,9);
    tiny(x-.13,y+1.24,z,.13,2.43,1.22,0x626f6f);
    tiny(x-.211,y+1.85,z,.07,.78,.74,blue,4);
    tiny(x-.254,y+1.16,z-.41,.11,.057,.33,zinc,8);
    tiny(x-.49,y+2.87,z,1.46,.16,2.36,zinc);
    tiny(x-.46,y+.12,z,1.35,.26,2.1,grey,3);
    // Recessed vision panel, overhead closer, key cylinder and push pad.
    fit(x-.22,y+2.34,z+.23,.114,.101,.59,iron,8);
    fit(x-.235,y+1.01,z-.41,.092,.13,.091,iron,8);
    fit(x-.21,y+.47,z,.049,.35,1.12,zinc,8);
    for(const s of [-1,1]){
      fit(x-.18,y+1.39,z+s*.68,.11,2.68,.113,zinc,8);
      fit(x-.244,y+1.85+s*.414,z,.054,.052,.84,iron);
      fit(x-.244,y+1.85,z+s*.399,.054,.79,.061,iron);
      brace([x-.113,y+2.39,z+s*.82],[x-.84,y+2.81,z+s*.82],.053,grey);
    }
    for(const h of [.48,1.28,2.17])fit(x-.235,y+h,z+.61,.083,.19,.073,grey,8);
    fit(x-.18,y+1.43,z-.919,.13,.381,.246,dark);
    fit(x-.253,y+1.531,z-.919,.027,.061,.171,0x73ac75,10);
    fit(x-.46,y+2.773,z,.18,.068,.87,white,10);
    for(let i=-3;i<=3;i++)fit(x-.73,y+.26,z+i*.24,.61,.02,.097,iron);
  }
  function hangar(x,z,w,d,h,shade,open,index){
    mark(x,z,'hangar');
    const face=x-w/2,rear=x+w/2,span=d*.84,bay=span/6;
    const crown=h+d*.042,angle=Math.atan(.084);
    // Different construction runs on the two aprons. Keep the structure
    // deterministic without advancing the vehicle and lighting RNG.
    const roof=[0x929b9c,0xa9aca3,0x7e8683,0x9a9a91][(index*3+Math.floor(index/3))%4];
    const band=index<3?0x495e69:index<5?0x716553:index<9?0x475d56:0x535e68;
    const bays=4+(index+Math.floor(index/4))%3;
    const pitch=w/bays;
    // Set the back of an open bay in shadow. Three sides and a separate
    // floor preserve real parallax across the open doorway.
    const recess=open?15:1.1;
    // Centre one section on the ridge to keep the collision centreline
    // inside a solid as the sections buckle independently.
    for(let i=-3;i<=3;i++)
      slab(x+recess*.5,h*.5,z+i*d/7,w-recess,h,d/7,shade,1);
    trim(face+recess-.08,h*.403,z,.21,h*.8,span+.3,0x1e2529,9);
    if(open){
      trim(face+7.8,.14,z,16,.12,bay*2.24,0x5f625f,9);
      trim(face+7.5,h*.788,z,15,.16,bay*2,0x464849,9);
      for(const s of [-1,1]){
        trim(face+7.6,h*.4,z+s*bay,15.2,h*.8,.33,0x434949,9);
        tiny(face+7.46,.212,z+s*bay*.57,14.9,.02,.17,0xb89a53);
        tiny(face+7.5,h*.694,z+s*(bay-.59),15,.54,.28,iron);
        for(let i=0;i<4;i++){
          const frame=face+2.7+3.26*i;
          tiny(frame,h*.39,z+s*(bay-.32),.27,h*.78,.32,grey);
          bar([frame,h*.65,z+s*(bay-.32)],[frame,h*.775,z+s*(bay-2.43)],.19,grey);
          tiny(frame,h*.775,z+s*bay*.5,.26,.28,bay,iron);
          tiny(frame,.53,z+s*(bay-.32),.56,.66,.57,yellow,45);
          tiny(frame,h*.775-.21,z+s*bay*.6,.49,.16,2.6,0xbebca0,10);
          // Exposed flange and diagonal web under the roof truss.
          fit(frame,h*.716,z+s*bay*.5,.24,.089,bay,grey,8);
          for(let k=0;k<7;k++){
            const lo=h*.716,hi=h*.769;
            brace([frame,k%2?hi:lo,z+s*bay*k/7],[frame,k%2?lo:hi,z+s*bay*(k+1)/7],.077,zinc);
          }
          fit(frame-.17,h*.387,z+s*(bay-.32),.091,h*.702,.437,zinc,8);
          for(const y of [1.14,h*.688])
            fit(frame-.223,y,z+s*(bay-.32),.055,.38,.46,iron,8);
        }
      }
      // Rear shelving, stocked bins, gantry and the safety cordon across
      // the open maintenance bay.
      trim(face+14.4,h*.477,z,.27,h*.62,bay*1.96,0x585e60,12);
      const trolley=z+bay*(index%2?.37:-.51),beam=h*.677;
      trim(face+6.1,beam,z,.59,.6,bay*2,0xc38d38);
      trim(face+6.1,beam-.32,z,.92,.16,bay*2,iron);
      tiny(face+6.1,beam-.65,trolley,1.18,.56,1.79,0x856632);
      fit(face+5.761,beam,z,.151,.39,1.73,yellow,45);
      fit(face+5.47,beam-.68,trolley,.161,.46,1.37,yellow,45);
      for(const s of [-1,1]){
        tiny(face+6.1,beam-1.95,trolley+s*.29,.06,2.12,.06,iron);
        tiny(face+6.1,beam-.36,z+s*(bay-.59),1.78,.29,.57,dark);
        fit(face+5.827,beam-.73,z+s*(bay-.59),.354,.397,.37,grey);
        fit(face+5.946,beam-1.91,trolley+s*.29,.034,2.07,.034,grey,8);
        fit(face+5.89,beam-3.03,trolley+s*.47,.445,.69,.066,iron,8);
      }
      tiny(face+6.1,beam-3.03,trolley,.41,.65,.93,yellow,45);
      bar([face+6.1,beam-3.3,trolley],[face+6.1,beam-3.93,trolley+.11],.16,iron);
      bar([face+6.1,beam-3.93,trolley],[face+6.1,beam-3.74,trolley-.28],.15,iron);
      for(const s of [-1,1])for(let j=0;j<4;j++){
        const v=z+s*(bay*.18+bay*j*.233);
        for(let i=0;i<3;i++){
          const y=.34+i*1.52,bin=(index*11+j*7+i*3+s+1)%13;
          tiny(face+13.2,y,v,2.69,.21,bay*.225,0x6e6754);
          if(bin<2)continue;
          const height=bin>8?1.18:bin>5?.78:.56;
          tiny(face+13.2,y+.1+height*.5,v,2.36,height,bay*(bin>5?.167:.194),bin>8?0x665a47:0x585b52,9);
          tiny(face+11.99,y+height*.7,v,.12,.13,.75,0xa89153);
          fit(face+12,y+.12+height,v,.121,.085,bay*.18,iron);
          for(const side of [-1,1]){
            fit(face+11.964,y+.1+height*.5,v+side*bay*.054,.114,height,.06,grey);
            fit(face+11.84,y+.026,v+side*bay*.077,.13,.129,.32,0xc08032);
            fit(face+11.891,y+.125+height*.5,v+side*bay*.054,.054,.117,.109,zinc,8);
            if(j===3&&side===s)continue; // The end upright is in the side wall.
            fit(face+11.809,y-.11,v+side*bay*.113,.163,.224,.262,iron,8);
            fit(face+11.69,y-.109,v+side*bay*.113,.087,.078,.085,zinc,8);
          }
        }
        tiny(face+11.86,2.25,v-s*bay*.116,.21,4.15,.17,0x696f69);
        if(j===3)tiny(face+11.86,2.25,v+s*bay*.116,.21,4.15,.17,0x696f69);
      }
      for(let j=0;j<=6;j++){
        const v=z-bay+j*bay/3;
        pipe(face+.11,.95,v,.115,1.75,0xc78e30);
        tiny(face+.1,.215,v,.6,.21,.6,dark);
        fit(face+.11,1.843,v,.243,.069,.243,iron);
        for(const s of [-1,1]){
          fit(face+.11,1.479,v+s*.129,.131,.278,.086,grey,8);
          for(const k of [-1,1])if(Math.abs(v+k*.216-z)<bay)
            fit(face+.1+s*.216,.338,v+k*.216,.069,.091,.069,zinc,8);
        }
        if(j<6)tiny(face+.07,1.49,v+bay/6,.093,.23,bay*.331,yellow,45);
      }
    }
    // Carry the pitched silhouette in the distant shell. Roof lights run
    // between the frames, with the curbs and flashings on the same slope.
    for(const s of [-1,1]){
      const depth=.5*d+1.2,cap=z+s*(d*.5+.34);
      for(let i=0;i<bays;i++){
        const a=face+i*pitch-(i===0?.95:0),b=face+(i+1)*pitch+(i===bays-1?.95:0);
        slab((a+b)/2,h+.12+.021*d,z+s*d*.25,b-a,.52,depth,roof,2,angle*s);
        if(i)tiny(a,h+.42+.021*d,z+s*d*.25,.18,.15,depth,grey,8,angle*s);
      }
      trim(x,h-.02,cap,w+2,.43,.62,0x576063,8);
      trim(x,1.37,cap-s*.21,w+.3,2.7,.31,0x6e716d,3);
      trim(x,h*.735,cap-s*.2,w-.95,1.68,.31,blue,13);
      tiny(x,h*.735-.92,cap-s*.12,w,.22,.41,0x808784);
      fit(x,h+.187,cap+s*.304,w+1.93,.079,.094,zinc,8);
      fit(x,h-.269,cap+s*.227,w+1.93,.108,.16,dark);
      for(let i=0;i<bays;i++){
        const q=face+pitch*(i+.5),len=depth*(index%2?.51:.37),width=bays===4?3.26:2.05;
        const y=h+.021*d;
        trim(q,y+.46,z+s*d*.25,width+.33,.25,len+.34,iron,8,angle*s);
        trim(q,y+.61,z+s*d*.25,width,.11,len,0x697c81,13,angle*s);
        // Raised glazing bars and folded side flashing follow the pitch.
        for(const k of [-1,1]){
          tiny(q+k*width*.5,y+.65,z+s*d*.25,.16,.22,len+.29,zinc,8,angle*s);
          for(const offset of [.25,.5]){
            const run=k*len*offset;
            tiny(q,y+.68-.084*run,z+s*(d*.25+run),width+.22,.15,.18,zinc,8,angle*s);
          }
        }
        tiny(q,h*.51,cap,.34,h-.26,.25,grey,8);
        for(const k of [-1,1]){
          fit(q+k*width*.423,y+.697,z+s*d*.25,.047,.047,len,iron,8,angle*s);
          fit(q+k*pitch*.254,h*.735,cap,.109,1.818,.117,zinc,8);
          fit(q+k*pitch*.31,h-.053,cap+s*.309,.144,.572,.109,zinc,8);
          // Foot pads at the concrete plinth, clear of the gutter.
          fit(q+k*.2,.674,cap+s*.074,.087,1.281,.151,iron,8);
        }
        fit(q,y+.69,z+s*d*.25,width+.23,.16,.182,zinc,8,angle*s);
        fit(q,1.381,cap+s*.119,.54,.153,.171,iron,8);
        fit(q,.233,cap+s*.171,.531,.273,.183,zinc,8);
      }
      for(const q of [face+1,x,rear-1]){
        tiny(q,h*.50,cap+s*.28,.29,h,.27,0x757c7a,8);
        tiny(q,1.12,cap+s*.28,.43,2.2,.46,iron);
        tiny(q,h-.41,cap+s*.23,.65,.58,.49,iron,8);
        for(const y of [2.32,h*.56,h-1.16])tiny(q,y,cap+s*.19,.42,.14,.57,zinc,8);
        for(const y of [2.32,h*.56,h-1.16]){
          for(const k of [-1,1])fit(q+k*.133,y,cap+s*.486,.081,.087,.096,iron,8);
        }
        fit(q,.323,cap+s*.541,.39,.299,.468,grey,8,s*.317);
        fit(q,.211,cap+s*.75,.293,.174,.097,dark,0,s*.317);
      }
      // Corner buttress, inset service door, high-visibility sacrificial poles.
      trim(face+recess*.5,h*.5,z+s*(d*.46),recess+.06,h,d*.08,shade,1);
      personnel(face,z+s*d*.458);
      trim(face-.13,h*.41,z+s*(span*.5+.41),.83,.82*h,.85,iron);
      tiny(face-.62,h*.41,z+s*(span*.5+.41),.24,.82*h,.18,zinc);
      for(const k of [1.68,4.71]){
        const f=face-k,q=z+s*(span*.5+.44);
        pipe(f,.83,q,.19,1.48,yellow);
        pipe(f,1.27,q,.197,.19,blackColor);
        pipe(f,.45,q,.197,.14,blackColor);
      }
      const lightZ=z+s*d*.265;
      bar([face,h*.896,lightZ],[face-1.55,h*.932,lightZ],.15,grey);
      trim(face-1.69,h*.945,lightZ,.84,.43,2.06,0x4b5050);
      tiny(face-1.73,h*.945+.24,lightZ,.88,.09,2.19,dark);
      trim(face-1.79,h*.921,lightZ,.82,.14,1.91,0xf3e9c7,10);
      for(let j=-4;j<=4;j++)
        fit(face-1.798,h*.921-.093,lightZ+j*.209,.842,.062,.037,iron,8);
      for(const k of [-1,1]){
        const corner=z+s*(span*.5+.411)+k*.278;
        for(let j=0;j<7;j++){
          const y=.461+j*(h*.732/6);
          fit(face-.562,y,corner,.144,.234,.189,grey,8);
          fit(face-.649,y,corner,.061,.088,.083,zinc,8);
        }
      }
      // Recessed door motor controls at the apron end of each guide.
      const controls=z+s*(span*.5+.791);
      fit(face-.367,1.43,controls,.352,.917,.471,dark);
      fit(face-.571,1.43,controls,.088,.866,.427,zinc,8);
      for(let j=0;j<3;j++)
        fit(face-.642,1.257+j*.21,controls,.069,.119,.119,[red,iron,0x61795d][j],6);
      fit(face-.211,h*.45+.916,controls+s*.187,.093,h*.9-1.83,.117,grey,8);
      for(const f of [.26,.49,.73,.887])
        fit(face-.144,h*f,controls+s*.187,.272,.109,.194,zinc,8);
      lights(face-2.25,h*.911,lightZ,0xffeba4,1.2);
    }
    trim(x,crown+.29,z,w+2,.47,1.1,0x707778);
    trim(face+recess*.5,h*.888,z,recess+.3,h*.224,span+.5,shade,1);
    trim(face-.53,h*.801,z,.99,.77,d*.91,band);
    tiny(face-.79,h*.775,z,.66,.1,d*.907,dark);
    // Recessed floor track and a continuous upper guide for the door leaves.
    tiny(face-.25,.135,z,.73,.09,d*.87,iron,8);
    tiny(face-.49,h*.762,z,.34,.19,d*.87,dark);
    for(const end of [-1,1]){
      const k=x+end*w*.5;
      // Two raked wall sections meet below the ridge cap. The lower
      // corners tuck inside the shell so the gable has no stair steps.
      for(const s of [-1,1]){
        trim(k-end*.34,h-.05,z+s*(d*.25-.10),.62,d*.042+.26,d*.502,shade,1,angle*s);
        trim(k+end*.52,h+.16+.021*d,z+s*d*.25,.61,.55,d*.509,iron,8,angle*s);
      }
    }
    for(let i=0;i<6;i++){
      const v=z+(i-2.5)*bay;
      if(open&&(i===2||i===3))continue;
      const q=face-.07-(i%2)*.17;
      trim(q,h*.395,v,.25,h*.78,bay-.114,shade===sand?0x919995:0xabaeaa,1);
      trim(q-.15,h*.60,v,.1,h*.141,bay-.58,0x363e42);
      trim(q-.217,h*.60,v,.071,h*.116,bay-.94,blue,13);
      trim(q-.15,h*.138,v,.12,h*.227,bay-.21,band,1);
      trim(q-.17,.39,v,.11,.48,bay-.13,0x4b5356);
      for(const k of [.262,.516,.68]){
        tiny(q-.19,h*k,v,.14,.135,bay-.32,zinc,8);
      }
      for(const s of [-1,1])tiny(q-.22,h*.397,v+s*(bay*.5-.19),.16,h*.76,.16,iron,8);
      for(const s of [-1,1]){
        const runner=v+s*bay*.36;
        tiny(q-.25,h*.731,runner,.29,.064*h,1.05,iron,8);
        tiny(q-.28,.45,runner,.28,.42,1.28,dark);
        tiny(q-.43,.47,runner,.06,.22,.72,zinc,8);
        // Paired roller boxes, end plates and maintenance caps.
        for(const k of [-1,1]){
          const end=runner+k*.412;
          fit(q-.443,h*.731,end,.14,.072*h,.11,zinc,8);
          fit(q-.53,h*.731,end,.057,.121,.135,dark);
          fit(q-.439,.464,runner+k*.523,.097,.484,.116,grey,8);
          fit(q-.489,.468,runner+k*.238,.078,.106,.106,iron,8);
        }
        fit(q-.349,h*.749,runner,.466,.109,1.25,grey,8);
        fit(q-.419,h*.731,runner,.114,.188,.39,grey,8);
        fit(q-.266,h*.6,v+s*(bay*.5-.43),.099,h*.147,.097,zinc,8);
        fit(q-.278,h*(.6+s*.063),v,.091,.114,bay-.78,grey,8);
        // Bolted end stiles and sill scuff strips.
        const stile=v+s*(bay*.5-.19);
        for(const f of [.07,.262,.516,.68]){
          fit(q-.319,h*f,stile,.064,.268,.305,grey,8);
          for(const u of [-1,1])fit(q-.371,h*f+.076*u,stile,.055,.061,.064,zinc,8);
        }
      }
      for(let j=-2;j<=2;j++)fit(q-.283,h*.6,v+j*(bay-.84)/6,.102,h*.127,.09,zinc,8);
      fit(q-.23,.676,v,.12,.111,bay-.17,zinc,8);
      fit(q-.26,h*.39,v,.085,.091,bay-.49,iron,8);
      for(const k of [-.245,0,.245]){
        fit(q-.204,h*.389,v+bay*k,.073,h*.25,.087,grey,8);
        fit(q-.29,h*.39,v+bay*k,.076,.221,.221,zinc,8);
      }
      const lock=v-bay*.37;
      tiny(q-.29,1.425,lock,.12,1.19,.42,iron,8);
      for(const y of [1.2,1.65]){
        tiny(q-.39,y,lock,.13,.11,.89,0xc2bc9e);
        tiny(q-.43,y,lock+.43,.21,.17,.15,dark);
      }
      tiny(q-.51,1.425,lock+.43,.12,.51,.12,yellow);
      for(const side of [-1,1]){
        fit(q-.363,1.425+side*.511,lock,.079,.079,.351,zinc,8);
        fit(q-.31,1.425+side*.647,lock,.131,.179,.362,grey,8);
      }
      fit(q-.331,1.425,lock,.072,2.41,.099,dark);
      fit(q-.341,2.75,lock,.11,.41,.761,yellow,45);
      if(i===0||i===5)tiny(q-.245,h*.375,v,.08,.88,1.67,white,34);
      if(open&&(i===1||i===4))tiny(q-.36,h*.383,v,.17,.93,bay-.65,yellow,45);
    }
    // Individual unit plates and a narrow access gangway above each bay.
    trim(face-.59,h*.911,z,.67,2.76,5.23,dark);
    trim(face-.973,h*.911,z,.102,2.52,4.96,white,index+16);
    trim(face-.96,h*.815,z,.76,.18,5.65,iron);
    for(const v of [-.17,.17])trim(face-.22,h*.901,z+d*v,.12,1.35,5.15,iron,12);
    // Service road elevation. Recess the utility station opposite the
    // loading shutter to leave both rear parking approaches unobstructed.
    const side=index%2?-1:1,dock=z+side*d*.23,utility=z-side*d*.28;
    trim(rear+.09,1.36,z,.24,2.69,d,0x6e716d,3);
    trim(rear+.17,h*.734,z,.41,1.98,span,blue,13);
    trim(rear+.41,h*.734+1.12,z,.94,.28,span+1,band,8);
    for(let i=-3;i<=3;i++)
      tiny(rear+.24,h*.5,z+i*bay,.47,h,.37,grey,8);
    trim(rear+.28,h+.89,z,.66,1.68,6.75,iron,12);
    trim(rear+.46,1.21,utility,1.23,2.37,7.78,0x91958d,3);
    trim(rear+.59,3.18,utility,1.14,1.86,6.64,teal,12);
    trim(rear+.91,4.27,utility,2.15,.33,8.31,grey,8);
    for(const s of [-1,1])
      tiny(rear+1.13,2.3,utility+s*3.41,.28,3.96,.23,zinc,8);
    trim(rear+.08,2.72,dock,.24,5.47,7.12,dark);
    trim(rear+.24,2.61,dock,.13,5.14,6.64,grey,12);
    trim(rear+1.14,5.63,dock,2.74,.26,8.15,band,8);
    for(const s of [-1,1]){
      tiny(rear+.68,.77,dock+s*3.69,.39,1.48,.42,yellow,45);
      bar([rear+.31,4.53,dock+s*3.61],[rear+2.08,5.51,dock+s*3.61],.13,iron);
      fit(rear+.354,2.677,dock+s*3.38,.167,5.371,.181,zinc,8);
      fit(rear+.433,.691,dock+s*2.391,.193,.151,.541,iron,8);
      for(let j=0;j<8;j++)
        fit(rear+1.196,2.47+j*.191,utility+s*1.633,.158,.066,3.113,grey,8,0,0,-.26);
    }
    fit(rear+.342,.191,dock,.152,.19,6.649,rubber);
    fit(rear+1.536,5.43,dock,.471,.161,2.366,white,10);
    for(let j=1;j<=9;j++)fit(rear+.322,.51*j,dock,.06,.049,6.547,iron,8);
    if(open||index%4===0){
      // Raised ridge ventilator. A projecting cap shades both louvre banks.
      const run=w*(open?.54:.31);
      trim(x,crown+.89,z,run,1.5,4.17,iron,12);
      trim(x,crown+1.74,z,run+.86,.32,5.1,roof,2);
      for(const s of [-1,1])for(const u of [-.48,0,.48])
        tiny(x+u*run,crown+1,z+s*2.11,.24,1.35,.23,zinc,8);
    }else ac(x-4,crown+.38,z,9,5.4);
    const plant=rear-pitch,plantZ=z+(index%2?1:-1)*d*.18;
    trim(plant,h+d*.026+.41,plantZ,5.4,.54,5,iron);
    ac(plant,h+d*.026+.65,plantZ,5,4.6);
  }
  const blackColor=0x242727;
  for(const [i,z] of hangars.entries()){
    hangar(400,z,74,i<5?86:104,i<5?12.5:16,i%3===0?sand:i%3===1?0x8c9088:0x808b8d,i%3===1,i);
  }
  function office(x,z,w,d,h,floors,main=false){
    mark(x,z,'office');
    const face=x-w*.5,stores=floors===1,step=h/floors;
    const cladding=main?0xb8b4a6:stores?0x9b9f92:sand;
    const fascia=main?blue:stores?0x4b5d54:teal;
    // Stack real storeys so upper floors can slide off the lower shell.
    for(let i=0;i<floors;i++)slab(x,step*(i+.5),z,w,step,d,cladding,stores?1:3);
    slab(x,h+.21,z,w+1.21,.54,d+1.21,stores?0x797d76:0x686e6f,3);
    trim(x,.84,z,w+.34,1.62,d+.34,grey,3);
    for(let i=0;i<floors;i++){
      const y=step*(i+(stores?.746:.591)),pane=stores?1.13:1.82;
      // High clerestories leave the store rooms clear for loading.
      // Break the curtain wall at the pilasters. Each narrow panel can
      // shed independently without a building-sized glass slab in the wreck.
      const bays=stores?4:6,dx=(w-1.5)/bays,dz=(d-1.5)/bays;
      for(const s of [-1,1]){
        for(let j=.5-bays/2;j<bays/2;j++){
          trim(x+s*(w*.5+.11),y,z+j*dz,.24,pane,dz,blue,13);
          trim(x+j*dx,y,z+s*(d*.5+.11),dx,pane,.24,blue,13);
        }
        const sill=y-pane*.5-.08,head=y+pane*.5+.18;
        trim(x+s*w*.5,sill,z,.64,.21,d-.64,zinc);
        trim(x,sill,z+s*d*.5,w+.64,.21,.64,zinc);
        trim(x+s*w*.5,head,z,1.06,.26,d-1.06,fascia);
        trim(x,head,z+s*d*.5,w+1.06,.26,1.06,fascia);
      }
    }
    for(const s of [-1,1]){
      const edge=z+s*(d*.5-.16);
      trim(x,h+.67,edge,w+1.11,.55,.46,zinc);
      trim(x+s*(w*.5+.18),h+.67,z,.5,.55,d+1.1,zinc);
      tiny(face-.58,h*.5,edge-s*.29,.28,h,.26,iron,8);
      // Scupper, downpipe collars and discharge shoe.
      tiny(face-.46,h+.32,edge-s*.29,.68,.72,.62,zinc,8);
      for(const y of [.82,h-.94])tiny(face-.4,y,edge-s*.29,.73,.15,.43,zinc,8);
      tiny(face-.78,.22,edge-s*.29,.58,.29,.28,iron,8,0,0,.36);
      const ribs=stores?2:3;
      for(let i=-ribs;i<=ribs;i++){
        trim(x+s*w*.5,h*.488,z+i*(d-1.5)/(2*ribs),.84,h,.98,cladding,3);
        trim(x+i*(w-1.5)/(2*ribs),h*.488,edge,.93,h,1.16,cladding,3);
      }
    }
    if(stores){
      const side=z<0?-1:1;
      personnel(face,z-side*d*.32);
      // Paired ribbed roll-up doors sit behind the canopy fascia.
      trim(face-.49,2.25,z,.64,4.42,15.43,dark);
      trim(face-1.29,4.52,z,3.61,.28,16.71,fascia,8);
      for(const s of [-1,1]){
        const v=z+s*3.8;
        trim(face-.84,2.17,v,.14,4.18,7.02,0x8a918d,12);
        tiny(face-.94,2.89,v,.09,.72,6.22,blue,13);
        tiny(face-.96,.26,v,.21,.32,7.06,rubber);
        for(const k of [-1,1]){
          tiny(face-.94,2.19,v+k*3.52,.28,4.25,.21,zinc,8);
          tiny(face-1.01,.69,v+k*2.68,.18,.21,.67,iron,8);
        }
        bar([face-.7,3.07,z+s*7.36],[face-2.71,4.46,z+s*7.36],.16,iron);
        tiny(face-1.24,.79,z+s*7.57,.37,1.52,.41,yellow,45);
        tiny(face-1.49,4.33,v,.3,.12,2.27,0xe4d6ae,10);
      }
      trim(face-.42,2.6,z+side*d*.338,.22,1.91,3.83,white,44);
    }else{
      trim(face-.52,1.94,z,1.36,3.94,9.65,fascia);
      trim(face-1.31,1.64,z,.26,3.23,7.7,blue,13);
      trim(face-2.53,3.84,z,6,.46,11.87,zinc,8);
      trim(face-2.6,.24,z,6,.34,11.98,grey,3);
      tiny(face-5.86,.17,z,.77,.19,11.98,0xa39d8a,3);
      tiny(face-5.54,3.87,z,.17,.65,12.06,fascia);
      for(const k of [-1,1]){
        trim(face-4.59,1.96,z+k*5.5,.35,3.5,.35,grey);
        trim(face-1.51,1.6,z+k*1.46,.23,2.98,.14,white);
        tiny(face-1.62,1.59,z+k*.18,.15,.74,.07,zinc,8);
        tiny(face-3.83,3.59,z+k*2.7,.45,.1,2.52,0xffefd2,10);
        tiny(face-4.59,.6,z+k*5.5,.62,.44,.62,iron,8);
        bar([face-4.59,2.55,z+k*5.5],[face-3.32,3.67,z+k*5.5],.15,grey);
        tiny(face-1.48,.61,z+k*.72,.13,.38,1.39,zinc,8);
        tiny(face-1.48,2.71,z+k*1.89,.13,.11,3.83,white);
      }
      tiny(face-1.48,1.85,z,.14,2.86,.1,iron,8);
      lights(face-3.83,3.46,z,0xffdfae,.8);
    }
    if(main){
      // Operations watch floor overlooking the flight line. Glazing leans
      // out over a recessed sill, shaded by a full-width projecting visor.
      const run=d*.67;
      trim(face-.73,h-2.13,z,1.15,2.98,run,blue,13,0,0,.12);
      trim(face-1.09,h-.4,z,3.46,.42,run+1.65,fascia,8);
      trim(face-.91,h-3.78,z,2.01,.49,run+1.25,iron,8);
      for(let k=-5;k<=5;k++)
        tiny(face-1.32,h-2.13,z+k*run*.1,.37,3.28,.23,zinc,8,0,0,.12);
      for(const s of [-1,1]){
        trim(face-.69,h-2.16,z+s*run*.5,1.99,3.66,.67,cladding,3);
        tiny(face-2.86,h-.42,z+s*(run*.5-.53),.18,.33,.46,red,10);
      }
      trim(face-.62,h*.524,z,.69,3.81,7.82,dark);
      trim(face-1.03,h*.524,z,.19,3.4,7.23,white,35);
    }
    ac(x-w*.2,h+.5,z+d*.19,6,5);
    if(!stores)ac(x+w*.28,h+.5,z-d*.25,5,4.7);
    else for(const k of [-1,1]){
      const skylight=z+d*.21*k;
      trim(x+w*.19,h+.66,skylight,w*.43,.43,2.83,blue,4);
      for(const side of [-1,1])
        tiny(x+w*.19,h+.74,skylight+side*1.44,w*.43,.49,.16,zinc,8);
      for(let n=0;n<=6;n++)
        tiny(x+w*(.19+.43*(n/6-.5)),h+.9,skylight,.16,.15,3.02,zinc,8);
    }
    // Raised maintenance hatch, head flashing, hinges and pull handle.
    const hatch=x-w*.33,access=z-d*.28;
    tiny(hatch,h+.71,access,2.27,.53,2.68,iron);
    tiny(hatch,h+1,access,2.43,.15,2.83,zinc,8);
    for(const k of [-1,1])tiny(hatch+1.14,h+1.1,access+k*.86,.24,.14,.42,dark);
    tiny(hatch-.92,h+1.12,access,.13,.16,.51,iron,8);
    // Duct runs terminate in the HVAC curb rather than crossing bare roof.
    trim(x-w*.2,h+.83,z+d*.095,1.21,.74,d*.19,zinc);
    if(!stores){
      trim(x+w*.04,h+.83,z,w*.48,.71,1.18,zinc);
      trim(x+w*.28,h+.83,z-d*.125,1.19,.73,d*.25,zinc);
      for(let i=1;i<6;i++)
        tiny(x+w*(-.2+i*.08),h+.85,z,.16,.79,1.29,iron,8);
    }else trim(x-w*.2,h+.85,z,2.08,.78,2.17,iron,12);
  }
  office(362,17,58,68,13.5,3,true);office(371,-56,51,38,9,2);
  office(245,1249,47,42,7,1);office(394,1190,74,52,10,2);
  office(422,1273,78,36,7,1);office(413,-1029,43,38,7,1);

  // West passenger concourse. The shallow barrel roof, glazed departure
  // level and taller landside hall stay visible beyond the detail cutoff.
  {
    const [x,z,w,d,h]=terminal,face=x+w/2;
    const clearOfGate=q=>gates.every(v=>Math.abs(v-q)>6.21);
    mark(x,z,'terminal');
    slab(x,h/2,z,w,h,d,0xa9aba5,3);
    slab(x,7.78,z,w+.52,6.96,d+.52,blue,13);
    trim(x,4.13,z,w+1.1,.67,d+1.1,teal);
    trim(x,h-.58,z,w+2.5,.73,d+2.5,iron);
    for(let i=-9;i<=9;i++){
      const q=z+i*11.82;
      trim(face+.59,5.65,q,1.36,11.27,.8,zinc,8,0,0,-.12);
      tiny(face+1.2,11.2,q,4.85,.33,.34,white);
      // Tapered column shoes and outriggers carry the projecting eaves.
      if(clearOfGate(q)){
        fit(face+.33,.39,q,1.19,.66,1.179,iron,8);
        fit(face+.41,.758,q,1.21,.147,1.24,grey,8);
      }
      brace([face+1.49,8.48,q],[face+3.41,11.09,q],.222,teal);
      for(const k of [-1,1]){
        fit(face+.583,5.65,q+.409*k,1.489,11.27,.106,teal,8,0,0,-.12);
        fit(face+2.03,10.773,q+.252*k,.453,.594,.122,iron,8);
      }
      if(i<9){
        for(const k of [1,2,3,4]){
          const v=q+11.82*k/5;
          if(!clearOfGate(v))continue;
          fit(face+.349,7.832,v,.213,6.78,.143,zinc,8);
          fit(face+.47,8.432,v,.113,.238,.267,iron,8);
        }
        fit(face+.402,8.432,q+5.91,.268,.111,11.47,grey,8);
        fit(face+3.47,11.267,q+5.91,.221,.236,11.83,white,8);
        for(const y of [5.21,8.47,11.04])
          fit(face+1.11,11.209,q+y,4.287,.094,.121,teal,8);
      }
    }
    for(let i=-5;i<5;i++){
      const u=7.7*(i+.5),top=terminalRoof(u),a=Math.atan(-.006*u);
      // Infill to the eaves beneath each curved section.
      const infill=terminalRoof(Math.abs(u)+3.85)-.2;
      if(infill>h)slab(x+u,(h+infill)/2,z,7.7,infill-h,d+.12,grey,1);
      trim(x+u,top,z,7.93,.68,d+3.35,i===0||i===-1?0x607b81:0xb8bdbb,2,0,0,a);
      for(let j=-8;j<=8;j++)
        fit(x+u,top+.38,z+12.57*j,7.91,.141,.101,grey,8,0,0,a);
      if(Math.abs(u)>4){
        for(const k of [-1,1]){
          fit(x+u+k*3.671,top+.385+k*3.671*Math.tan(a),z,.156,.14,d+3.4,zinc,8);
        }
      }
      for(const k of [-1,1])trim(x+u,top-.24,z+k*(d/2+1.71),7.96,1.11,.44,white,8,0,0,a);
    }
    for(const k of [-1,1]){
      for(let j=-3;j<=3;j++){
        trim(x+5*k,16.94,z+j*29,7.3,.37,23.82,blue,13,0,0,-.03*k);
      }
      trim(x+32*k,6,z+109.41,5.6,11.97,.76,white,1);
    }
    const [hx,hz,hw,hd,hh]=ticketHall;
    mark(hx,hz,'terminal');
    slab(hx,hh/2,hz,hw,hh,hd,0x858e90,2);
    slab(hx-.43,10.86,hz,hw,11.57,hd+.34,blue,13);
    slab(hx,hh+.44,hz,hw+3.8,.92,hd+4.3,white,2);
    trim(hx-17.21,12,hz,.89,5.99,17.96,white,48);
    for(const side of [-1,1]){
      trim(-457.61,2.35,hz+side*20,.91,4.4,26,blue,13);
      trim(-462,4.84,hz+side*20,11.53,.65,37.72,teal);
      for(const k of [-1,1])trim(-464.26,2.39,hz+side*20+k*13.55,.46,4.7,.46,zinc);
      ac(hx,hh+.89,hz+side*23,7,9);
      lights(-464,4.42,hz+side*20,0xffe7b1,1.27);
    }
    // Telescoping jet bridges. The rotunda is at the building, the dark
    // accordion seal and steering bogie at the aircraft end.
    for(const [i,q] of gates.entries()){
      mark(-330,q,'gate');
      slab(-348,4.71,q,10.7,9.36,11.83,0x879492,1);
      trim(-348,6.43,q,11.26,3.24,12.32,blue,13);
      trim(-348,9.53,q,11.46,.52,12.41,zinc);
      trim(-342.11,8.41,q,.51,2.68,5.44,yellow,52+i);
      pipe(-341,3.73,q,2.58,7.38,zinc,1);
      slab(-331,5.19,q,21.86,3.55,4.5,0xb0b6b2,1,0,0,-.037);
      trim(-331,5.55,q,21.73,1.49,4.58,blue,13,0,0,-.037);
      trim(-331,3.45,q,22.37,.45,4.7,iron,8,0,0,-.037);
      slab(-315,4.63,q,12.93,3.19,4.04,white,1,0,0,-.037);
      trim(-307.18,4.56,q,4.05,3.57,4.38,dark,12);
      // Accordion folds, aircraft seal and reinforced floor threshold.
      fit(-305.119,4.59,q,.094,3.102,3.523,rubber);
      fit(-305.043,4.598,q,.086,2.916,2.484,iron,12);
      fit(-304.937,3.139,q,.367,.162,3.41,yellow,45);
      fit(-305.003,6.189,q,.261,.271,4.412,rubber);
      fit(-319.43,1.057,q,.619,.471,3.128,iron,8);
      fit(-319.43,2.872,q,1.496,.269,4.312,grey,8);
      for(let j=0;j<11;j++){
        const u=-307.429+j*.212;
        fit(u,6.357,q,.089,.185,4.563,iron);
        for(const k of [-1,1])fit(u,4.593,q+2.226*k,.084,3.602,.213,iron);
      }
      for(const k of [-1,1]){
        tiny(-319.43,1.91,q+1.39*k,.43,3.16,.41,iron);
        pipe(-319.43,.71,q+1.39*k,.64,.59,rubber,7,Math.PI/2);
        tiny(-308.81,4.53,q+2.26*k,2.72,3.6,.42,grey);
        fit(-305.04,4.56,q+2.036*k,.288,3.441,.278,rubber);
        fit(-306.23,2.696,q+2.029*k,2.243,.176,.34,yellow,45);
        fit(-319.43,1.772,q+k*1.387,.657,1.827,.642,grey,8);
        fit(-319.43,.714,q+k*1.71,.691,.678,.142,zinc,8);
        fit(-319.43,.714,q+k*1.79,.307,.293,.094,iron,8);
        for(const s of [-1,1]){
          brace([-319.43,1.22,q+k*1.389],[-319.43+1.34*s,2.981,q+k*1.389],.153,iron);
          fit(-319.43+s*.413,2.709,q+k*1.391,.206,.285,.752,dark);
        }
        for(let j=0;j<10;j++){
          const u=-338.42+j*1.963,y=5.55-(u+331)*.037;
          fit(u,y,q+2.323*k,.112,1.659,.134,iron,8,0,0,-.037);
          fit(u,y-1.79,q+k*2.389,.291,.547,.163,grey,8,0,0,-.037);
        }
        for(const y of [4.74,6.359])fit(-329.91,y-.04,q+k*2.341,19.42,.103,.19,white,8,0,0,-.037);
        fit(-314.79,5.162,q+k*2.051,10.276,1.063,.093,blue,13,0,0,-.037);
        for(let i=0;i<5;i++){
          const u=-319.53+i*2.314;
          fit(u,5.162-(u+314.79)*.037,q+k*2.114,.133,1.139,.145,zinc,8,0,0,-.037);
        }
        fit(-320.063,4.796,q+k*2.303,.277,3.587,.254,grey,8,0,0,-.037);
        fit(-320.043,3.426,q+k*2.469,.404,.544,.123,yellow,45);
      }
      lights(-342,8.5,q+4.42,0xffe8bc,1.1);
    }
  }

  // The cargo sheds have separate airside shutters and landside loading
  // docks. Clerestories and roof lights distinguish them from the hangars.
  for(const [index,[x,z,w,d,h]] of warehouses.entries()){
    mark(x,z,'warehouse');
    const face=x+w/2;
    slab(x,h/2,z,w,h,d,index?0x9facae:0x73858a,1);
    slab(x,h+.43,z,w+2.43,.88,d+2.43,index?0x898883:0x9ba39e,2);
    trim(x,h*.71,z,w+.54,1.82,d+.57,blue,13);
    trim(x,h*.57,z,w+.68,1.24,d+.68,index?teal:0xb77235);
    trim(face+.59,h-.82,z,.78,3.16,11.4,white,49);
    const count=index?5:10;
    for(let i=0;i<count;i++){
      const q=z+d*((i+.5)/count-.5);
      trim(x,h+.99,q,w*.78,.37,3.47,0x748287,4);
      for(const s of [-1,1])fit(x,h+1.17,q+s*1.694,w*.78+.36,.23,.137,iron,8);
      for(let j=-6;j<=6;j++)
        fit(x+j*w*.065,h+1.206,q,.129,.144,3.633,zinc,8);
      for(const k of [-1,1]){
        const u=x+k*w/2;
        trim(u+.19*k,3.27,q,.57,6.46,10.23,dark);
        trim(u+.49*k,3.16,q,.23,6.09,9.48,index?zinc:0xafb0a5,2);
        trim(u+.66*k,3.97,q,.17,1.16,8.83,blue,13);
        trim(u+k*2.49,6.59,q,5.33,.45,11.53,teal);
        if(k<0)trim(u-2,.55,q,4,1.08,10.37,grey,3);
        else for(const s of [-1,1])tiny(u+1.66,.86,q+s*5.42,.41,1.51,.41,yellow);
        const foot=k<0?1.097:.152;
        fit(u+.672*k,foot+.117,q,.148,.263,9.514,rubber);
        fit(u+5.123*k,6.586,q,.188,.519,11.57,iron,8);
        fit(u+4.181*k,6.333,q,.627,.142,2.943,white,10);
        for(const s of [-1,1]){
          const edge=q+s*4.924;
          fit(u+.604*k,3.208,edge,.442,6.343,.274,grey,8);
          fit(u+.766*k,2.13,edge,.212,.48,.342,yellow,45);
          brace([u+.794*k,4.579,edge],[u+4.698*k,6.448,edge],.166,iron);
          fit(u+2.714*k,6.253,edge,4.368,.211,.213,zinc,8);
          fit(u+1.223*k,5.471,edge,.155,1.665,.183,grey,8);
          fit(u+.681*k,foot+.686,q+s*3.621,.203,.173,.867,iron,8);
          fit(u+.779*k,3.962+s*.621,q,.143,.11,9.033,zinc,8);
          if(k<0){
            fit(u-4.093,.608,q+s*3.79,.26,.744,.741,rubber);
            fit(u-4.031,.818,q+s*2.79,.116,.221,.861,yellow,45);
          }
        }
        for(let j=-2;j<=2;j++)fit(u+.808*k,3.97,q+1.479*j,.124,1.169,.12,iron,8);
        for(let j=1;j<6;j++)fit(u+.629*k,foot+j*(3.27-foot)/6,q,.067,.057,9.523,grey,8);
      }
      if(i%2===0)lights(face+4.61,6.27,q,0xffd795,1.12);
    }
  }
  const containerTints=[0x994937,0x516877,0x9a9c91,0x646b51,0xb37b38];
  for(const [i,[x,z]] of cargoStacks.entries())for(let k=0;k<6;k++){
    if(!k)mark(x,z,'cargo');
    const q=z+(k-2.5)*4.53;
    function container(y,h,tint){
      trim(x,y,q,7.01,h,3.1,tint,1);
      // Corner castings support the upper tier. Break the exposed end
      // into two leaves with cam locks, hinges and an inspection plate.
      fit(x+3.513,y,q,.047,h-.084,.086,rubber);
      for(const s of [-1,1]){
        fit(x+3.544,y,q+s*1.443,.102,h,.174,iron,8);
        fit(x,y+.5*h-.088,q+s*1.537,7.01,.161,.084,grey,8);
        for(const l of [-1,1]){
          fit(x+3.55,y+l*(.5*h-.073),q+s*.77,.113,.137,1.503,grey,8);
          fit(x+3.616,y+l*(.5*h-.116),q+s*1.393,.12,.201,.219,zinc,8);
          fit(x+3.609,y+l*.724,q+s*1.342,.092,.152,.284,zinc,8);
          const rod=q+s*(.738+.413*l);
          fit(x+3.602,y,rod,.082,h-.193,.083,zinc,8);
          fit(x+3.661,y-.391,rod-s*l*.137,.074,.092,.342,iron,8);
          for(const u of [-1,1])fit(x+3.616,y+.902*u,rod,.137,.143,.171,iron,8);
        }
      }
      fit(x+3.539,y+.553,q+.771,.053,.311,.517,white,46);
    }
    container(1.37,2.61,containerTints[(i+k)%5]);
    if((i+k)%3)container(4.01,2.6,containerTints[(i+2*k)%5]);
  }
  {
    const [x,z,w,d,h]=fireStation;
    mark(x,z,'station');
    slab(x,h/2,z,w,h,d,0xb65138,1);
    slab(x,h+.23,z,w+1.83,.68,d+1.96,grey,2);
    trim(x,7.22,z,w+.51,.92,d+.51,white);
    trim(x,5.34,z,w+.41,1.7,d+.4,blue,13);
    trim(-277.83,7.94,z,.92,2.33,5.21,white,36);
    for(let i=-2;i<=2;i++){
      const q=z+i*12.8;
      trim(-278.01,3.17,q,.39,6.2,10.71,iron);
      trim(-277.78,3.03,q,.24,5.64,10.14,white,2);
      trim(-277.61,3.81,q,.16,1.66,9.72,blue,13);
      trim(-277.54,.64,q,.34,.94,10.19,red);
      fit(-277.629,6.224,q,.784,.378,10.976,dark);
      fit(-277.428,6.396,q,.723,.171,3.91,zinc,8);
      fit(-277.072,6.423,q,.196,.114,3.41,white,10);
      for(const s of [-1,1]){
        fit(-277.642,3.132,q+s*5.181,.349,6.097,.221,white);
        fit(-277.511,1.053,q+s*5.184,.255,1.921,.383,yellow,45);
        fit(-277.496,3.81+.861*s,q,.149,.091,9.761,iron,8);
        fit(-277.375,.87,q+s*3.12,.127,.147,.819,zinc,8);
      }
      for(let j=-3;j<=3;j++)fit(-277.513,3.816,q+1.234*j,.146,1.689,.113,iron,8);
      for(const y of [1.25,1.85,2.45,5.19,5.762])fit(-277.647,y,q,.057,.051,10.218,grey,8);
      lights(-277.49,6.45,q,0xffd591,1.25);
    }
    ac(x,h+.62,z-20,7,5);
  }

  // Approach control. The concrete core and the cab support the roof even
  // past the range where individual windows and railings are culled.
  const x=193,z=937;
  mark(x,z,'tower');
  slab(x,3.5,z,27,7,29,sand,3);
  trim(x,4.6,z,27.5,2.1,29.41,blue,13);
  trim(x,7,z,28,.53,30,iron);
  personnel(x-13.5,z+2);
  trim(x-13.84,4.65,z-6.57,.53,2.71,6.18,white,35);
  // Protected access, card reader and an angled camera under the eave.
  tiny(x-15.34,1.02,z+.5,.23,1.87,.26,iron);
  tiny(x-15.37,1.93,z+.5,.39,.47,.47,dark,8,0,0,.3);
  tiny(x-15.55,1.94,z+.5,.07,.23,.24,0x609a6c,10,0,0,.3);
  tiny(x-13.79,3.49,z+4.9,.69,.11,.12,zinc);
  tiny(x-14.16,3.42,z+4.76,.68,.23,.25,white,8,0,-.57,.34);
  tiny(x-14.43,3.3,z+4.58,.14,.19,.19,dark,4,0,-.57,.34);
  tiny(x-14.45,2.75,z+2,.18,.12,1.33,white,10);
  for(const s of [-1,1]){
    tiny(x-15.42,.62,z+2+1.73*s,.29,1.11,.29,yellow);
    tiny(x-15.42,.94,z+2+1.73*s,.31,.24,.31,rubber);
    trim(x,7.42,z+14.53*s,27.73,.47,.25,zinc);
    trim(x+13.49*s,7.42,z,.25,.47,28.88,zinc);
  }
  // Concrete lifts and recessed joints break up the tall shaft on impact.
  for(let i=0;i<3;i++){
    slab(x,12.1+10.2*i,z,11,10.2,12,0xc3c3b7,3);
    if(i)tiny(x,7+10.2*i,z,11.16,.14,12.16,grey,3);
  }
  trim(x-5.56,20,z,.16,31,4,teal,1);
  trim(x,21,z+6.1,3.6,30,.24,iron,1);
  for(let i=0;i<7;i++){
    trim(x-5.68,9.22+i*3.61,z,.19,1.27,2.45,blue,4);
    trim(x,9.22+i*3.61,z+6.23,1.99,1.39,.13,blue,4);
    const y=9.22+i*3.61;
    tiny(x-5.81,y-.69,z,.43,.14,2.81,zinc,8);
    tiny(x-5.79,y,z,.1,1.29,.11,zinc,8);
    tiny(x,y-.75,z+6.29,2.34,.14,.39,zinc,8);
    tiny(x,y,z+6.31,.11,1.41,.1,zinc,8);
    for(const s of [-1,1]){
      fit(x-5.796,y,z+1.27*s,.151,1.411,.114,iron,8);
      fit(x+1.04*s,y,z+6.299,.107,1.433,.124,iron,8);
      fit(x-5.89,y-.862,z+.94*s,.23,.211,.14,grey);
      fit(x+.83*s,y-.893,z+6.362,.14,.211,.196,grey);
    }
    fit(x-5.771,y+.734,z,.438,.134,2.843,zinc,8);
    fit(x,y+.783,z+6.27,2.387,.136,.424,zinc,8);
    if(i<6){
      fit(x-5.858,y+.261,z,.08,.08,2.447,grey);
      fit(x,y+.319,z+6.384,1.993,.08,.084,grey);
    }
  }
  // Landward lift shaft, recessed vents and service risers. Vertical
  // ribs carry through to the thicker transfer floor above the stairs.
  trim(x+5.82,22.4,z-2.37,1.26,30.31,4.87,0x646e70,1);
  for(const s of [-1,1]){
    trim(x-5.51,22.42,z+4.9*s,1.08,30.42,.93,0xadb0aa,3);
    trim(x+4.79*s,22.42,z-5.97,.87,30.42,.96,0xc0bcae,3);
    tiny(x+6.51,22.39,z-2.37+1.84*s,.17,30.4,.18,zinc,8);
  }
  for(const y of [10,19,28,35])tiny(x+6.47,y,z-2.37,.19,1.43,2.56,dark,12);
  // Exposed feeder trunking, wall saddles and distribution boxes.
  for(const k of [-1,1])tiny(x+5.81,22.36,z+3+k*.29,.24,30.26,.24,iron,8);
  for(let i=0;i<8;i++){
    const y=8.6+3.8*i;
    tiny(x+5.75,y,z+3,.58,.16,1.17,zinc,8);
    if(i%3===0){
      tiny(x+5.92,y+.83,z+3,.88,1.26,1.57,grey,8);
      tiny(x+6.39,y+.83,z+3,.12,1.08,1.39,zinc,8);
      tiny(x+6.48,y+.83,z+3.51,.09,.39,.1,dark);
    }
  }
  for(const y of [31,34,37])trim(x,y,z,12.3,.72,13.1,grey);
  slab(x,39,z,17,3.1,18,zinc,1);
  trim(x,39.12,z,17.24,1.8,18.27,0x414e56,12);
  trim(x,37.7,z,17.43,.46,18.43,teal,8);
  slab(x,41,z,23,1.15,24,iron,8);
  trim(x,41.81,z,19,.56,20,dark);
  slab(x,44.24,z,17.47,5.38,18.42,0x394f57,9);
  slab(x,47.4,z,22,1.06,23,white);
  trim(x,47.84,z,20.18,.34,21.1,teal);
  for(const s of [-1,1]){
    // Short daymark panels alternate across the equipment floor.
    for(let i=-4;i<=4;i++){
      const tint=i%2?0xad482f:0xd2d4cb;
      trim(x+i*2.5,41,z+s*12.01,2.5,.84,.11,tint);
      trim(x+s*11.51,41,z+i*2.61,.11,.84,2.61,tint);
    }
    trim(x,46.84,z+s*10.82,21.68,.28,.93,dark);
    trim(x+s*10.36,46.84,z,.93,.28,20.83,dark);
    // Each inclined pane ends behind a mullion. The corner posts close
    // the remaining gap and each pane can detach from its neighbour.
    for(let i=-2.5;i<=2.5;i++){
      const lip=Math.abs(i)===2.5?.55:0,offset=Math.sign(i)*lip*.5;
      trim(x+i*2.86+offset,44.34,z+s*9.74,2.86+lip,5.43,.23,blue,4,.22*s);
      trim(x+s*9.24,44.34,z+i*3.03+offset,.23,5.43,3.03+lip,blue,4,0,0,-.22*s);
      // Individual glazing shoes and paired wiper arms hug the inclined
      // glass. Their pivots sit on the lower transom above the catwalk.
      const u=x+i*2.86,v=z+i*3.03;
      fit(u,42.08,z+s*9.439,.41,.29,.227,dark,8,.22*s);
      fit(x+s*8.929,42.08,v,.23,.29,.41,dark,8,0,0,-.22*s);
      for(const k of [-1,1]){
        const a=u+.047*k,b=v+.047*k;
        brace([a,42.12,z+s*9.451],[a+.89,44.28,z+s*9.943],.046,iron);
        brace([x+s*8.954,42.12,b],[x+s*9.443,44.28,b+.89],.046,iron);
        fit(u+k*.83,46.692,z+s*10.45,.383,.227,.147,iron,8,.22*s);
        fit(x+s*9.962,46.692,v+k*.83,.144,.227,.38,iron,8,0,0,-.22*s);
      }
      fit(u+.89,44.28,z+s*9.952,.078,2.109,.077,rubber,0,.22*s);
      fit(x+s*9.449,44.28,v+.89,.078,2.109,.077,rubber,0,0,0,-.22*s);
    }
    for(const k of [-1,1]){
      tiny(x,44.34+k*2.36,z+s*(9.85+k*.53),17.45,.16,.32,teal,8,.22*s);
      tiny(x+s*(9.35+k*.53),44.34+k*2.36,z,.32,.16,18.43,teal,8,0,0,-.22*s);
    }
    for(let i=-3;i<=3;i++){
      tiny(x+i*2.86,44.31,z+s*9.8,.24,5.53,.36,zinc,8,.22*s);
      tiny(x+s*9.29,44.31,z+i*3.03,.4,5.56,.24,zinc,8,0,0,-.22*s);
      tiny(x+s*11.21,42.21,z+i*3.87,.094,1.6,.094,zinc);
      tiny(x+i*3.74,42.21,z+s*11.69,.094,1.6,.094,zinc);
      const u=x+i*3.74,v=z+i*3.87;
      fit(x+s*11.21,41.627,v,.35,.126,.36,grey,8);
      fit(u,41.627,z+s*11.69,.36,.126,.35,grey,8);
      for(const y of [42.26,42.94]){
        fit(x+s*11.21,y,v,.15,.169,.144,iron,8);
        fit(u,y,z+s*11.69,.144,.169,.15,iron,8);
      }
      for(const k of [-1,1]){
        fit(x+s*11.21,41.71,v+k*.118,.077,.081,.069,zinc,8);
        fit(u+k*.118,41.71,z+s*11.69,.069,.081,.077,zinc,8);
      }
      if(Math.abs(i)<3){
        brace([x+s*8.49,38.37,v],[x+s*10.861,40.56,v],.24,grey);
        brace([u,38.37,z+s*9.01],[u,40.56,z+s*11.32],.24,grey);
        fit(x+s*10.33,40.405,v,1.83,.189,.41,zinc,8);
        fit(u,40.405,z+s*10.77,.41,.189,1.83,zinc,8);
      }
    }
    for(const y of [42.26,42.94]){
      tiny(x+s*11.22,y,z,.1,.105,23.4,zinc);
      tiny(x,y,z+s*11.69,22.47,.105,.1,zinc);
    }
    tiny(x+s*7,50.64,z+3,.18,5.37,.18,dark,8);
    tiny(x+s*7,48.33,z+3,.52,.67,.52,zinc);
    tiny(x+s*6,50.38,z-5,.16,4.96,.16,white,8);
    tiny(x+s*6,48.33,z-5,.46,.65,.46,iron);
    for(const y of [48.697,49.36,51.81]){
      fit(x+s*7,y,z+3,.244,.14,.24,zinc,8);
      fit(x+s*6,y,z-5,.237,.14,.226,grey,8);
    }
    fit(x+s*7,52.717,z+3,.149,.448,1.491,iron,8);
    fit(x+s*6,52.186,z-5,.119,.097,1.041,grey,8);
    for(const k of [-1,1]){
      fit(x+s*7,52.71,z+3+k*.693,.147,1.163,.126,white,8);
      fit(x+s*6,52.187,z-5+k*.447,.123,.891,.122,zinc,8);
      brace([x+s*7,49.846,z+3],[x+s*7,48.026,z+3+k*1.171],.084,grey);
      brace([x+s*6,49.681,z-5],[x+s*6,48.021,z-5+k*1.134],.079,iron);
    }
    for(const k of [-1,1]){
      trim(x+s*9.88,48.12,z+k*10.31,.48,.45,.48,iron);
      tiny(x+s*9.88,48.42,z+k*10.31,.32,.24,.32,red);
      lights(x+9.88*s,48.57,z+k*10.31,0xff3716,1.68,4);
      bar([x+s*5.4,36,z+k*5.6],[x+s*10.8,40.7,z+k*11.13],.68,iron);
      // Seal the expanding corners between the four raked glass faces.
      bar([x+s*8.94,41.67,z+k*9.44],[x+s*9.58,46.95,z+k*10.08],.94,teal);
      bar([x+s*5.26,48,z+k*5.9],[x+s*1.88,50.08,z+k*2],.22,zinc);
    }
  }
  trim(x,48.53,z-7.95,4.08,1.17,2.41,zinc,1);
  trim(x,49.16,z-7.95,4.29,.19,2.56,white,8);
  tiny(x,48.58,z-6.71,3.54,.84,.12,iron,12);
  trim(x+5.96,48.36,z+7.4,2.4,.77,2.02,iron,8);
  tiny(x+5.96,48.8,z+7.4,2.56,.18,2.16,zinc,8);
  drum(x,49,z,4.6,2.7,grey);
  // Bolted ring at the drive pedestal and radial gussets under the mount.
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,dx=Math.sin(a),dz=Math.cos(a);
    fit(x+4.34*dx,50.397,z+4.34*dz,1.16,.101,.272,iron,8,0,a);
    for(const k of [-1,1])
      fit(x+4.34*dx+k*.287*dz,50.472,z+4.34*dz-k*.287*dx,.088,.091,.088,zinc,8,0,a);
    if(i%2===0)brace([x+3.89*dx,50.38,z+3.89*dz],[x+1.57*dx,50.38,z+1.57*dz],.118,zinc);
  }
  // Service ladder from the roof to the radar pedestal, with grab rails.
  for(const k of [-1,1]){
    tiny(x+k*.57,49.65,z+4.94,.12,3.52,.12,zinc,8);
    for(const y of [48.37,50.14])tiny(x+k*.57,y,z+4.68,.14,.14,.63,iron,8);
  }
  for(let i=0;i<6;i++)tiny(x,48.29+.39*i,z+4.94,1.17,.09,.11,yellow,8);
  for(const s of [-1,1]){
    tiny(x,50.71,z+s*1.33,3.7,.67,.25,dark);
    bar([x+s*1.7,50.52,z+1.33],[x,54.93,z],.18,zinc);
    bar([x+s*1.7,50.52,z-1.33],[x,54.93,z],.18,zinc);
    bar([x+s*1.7,50.52,z+1.33],[x+s*1.7,50.52,z-1.33],.25,iron);
  }
  drum(x,53,z,.39,7.4,white);
  pipe(x,55.07,z,1.21,1.64,grey);
  // Reflector, feed and back braces all turn about the same axis in the
  // station vertex shader. Facets meet along a common arc in plan view.
  for(let i=-3;i<=3;i++){
    const a=i*.146,u=x+8.6*Math.sin(a),v=z+8.6*(1-Math.cos(a));
    trim(u,57,v,1.266,1.7,.19,0xabb3af,15,0,-a);
    tiny(u,57,v-.133,.099,1.92,.17,iron,15,0,-a);
    for(const k of [-1,1])tiny(u,57+k*.85,v,1.31,.11,.34,teal,15,0,-a);
    // Rear cross bracing and perforated reflector battens use the same
    // rotating shader as the dish. A strike drops them with its frame.
    const edge=(t,y,offset)=>[u+t*Math.cos(a)-offset*Math.sin(a),y,v+t*Math.sin(a)+offset*Math.cos(a)];
    for(const s of [-1,1]){
      brace(edge(.53*s,56.19,-.17),edge(-.51*s,57.81,-.17),.057,grey,15);
      fit(...edge(.58*s,57,.123),.053,1.69,.065,zinc,15,0,-a);
      for(const h of [56.25,57.75])
        fit(...edge(.44*s,h,.121),.091,.091,.076,iron,15,0,-a);
    }
    for(let j=-3;j<=3;j++)
      fit(...edge(0,57+j*.215,.107),1.179,.032,.047,grey,15,0,-a);
  }
  trim(x,56.04,z,8.12,.24,.64,iron,15);
  trim(x,57,z+2.32,3.78,.39,.31,white,15);
  // Feed horn faces back towards the curved reflector and turns with it.
  tiny(x,57,z+2.05,.46,.42,.61,iron,15);
  tiny(x,57,z+1.74,.82,.66,.23,zinc,15);
  tiny(x,57,z+1.61,.66,.51,.06,dark,15);
  tiny(x,57.97,z,.36,.22,.34,red,15);
  for(const s of [-1,1]){
    bar([x+s*3.65,56.18,z+.82],[x+s*1.66,57,z+2.32],.13,iron,15);
    bar([x+s*3.65,56.12,z+.82],[x+s*.34,55.49,z],.24,grey,15);
    bar([x+s*3.72,57.67,z+.61],[x+s*.79,56.04,z-.22],.15,iron,15);
  }
  lights(x,58,z,0xff6a34,2.5,4);
  ac(x+9,7.34,z+8.3,4.3,4.1);

  // Bulk fuel installation. Each bund has a ladder and safety cage, top
  // catwalk, product manifold, fill and return lines and an isolation valve.
  let tank=0;
  for(const q of [318,377,436])for(const r of [-1193,-1133]){
    mark(q,r,'fuel tank');
    slab(q,.41,r,50,.73,50,0x787970,3);
    drum(q,8.3,r,19,15,0xb7b7ae);
    drum(q,3.4,r,19.16,1.5,0x985341);
    drum(q,15.95,r,19.4,.45,0x858582);
    drum(q,16.45,r,2,.74,sand);
    trim(q-19.08,9.76,r,.33,3.12,5.87,white,28+tank++);
    trim(q-18.87,6.1,r+3.17,.16,1.38,2.7,white,34,0,.17);
    // The roof walk runs through the manway to the ladder landing.
    const access=Math.atan2(3.68,18.1);
    trim(q,16.24,r,37.22,.2,1.57,zinc,8,0,-access);
    // Raised tread bands and rolled lips on the radial catwalk. Keep a
    // gap for the bolted manway in the middle of the roof.
    const step=(u,y,v)=>[q+u*Math.cos(access)-v*Math.sin(access),y,r+u*Math.sin(access)+v*Math.cos(access)];
    for(const s of [-1,1]){
      for(let i=0;i<20;i++){
        const run=s*(2.35+i*.842);
        fit(...step(run,16.351,0),.126,.037,1.401,iron,8,0,-access);
      }
      for(const k of [-1,1]){
        fit(...step(s*10.31,16.379,k*.749),16.78,.143,.073,grey,8,0,-access);
        for(const u of [2.3,6.2,10.1,14,17.9])
          fit(...step(s*u,16.436,k*.749),.218,.101,.109,iron,8,0,-access);
      }
    }
    for(let i=0;i<16;i++){
      const a=Math.PI*i/8,u=Math.sin(a),v=Math.cos(a);
      fit(q+1.78*u,16.839,r+1.78*v,.71,.058,.286,grey,8,0,a);
      fit(q+1.78*u,16.903,r+1.78*v,.126,.106,.123,zinc,8,0,a);
    }
    for(const s of [-1,1]){
      fit(q+.79*s,17.003,r,.117,.116,.954,iron,8);
      for(const k of [-1,1])fit(q+.79*s,16.91,r+k*.406,.113,.211,.116,iron,8);
    }
    tiny(q-19.31,16.21,r-3.68,2.41,.29,1.9,iron,8);
    trim(q-21.18,1.05,r+9.87,3.07,.58,7.31,iron,3);
    trim(q-21.18,1.9,r+12.65,2.83,1.13,1.51,0x939388,1);
    tiny(q-21.18,2.06,r+11.86,2.15,.56,.15,white,45);
    for(const s of [-1,1]){
      trim(q+24.3*s,.91,r,.54,1.24,49,0x858781,3);
      trim(q,.91,r+24.3*s,49,1.24,.54,0x858781,3);
      tiny(q-19.48,9.02,r-3.68+s*.57,.15,16.54,.16,zinc,8);
      tiny(q-18.8,17.25,r-3.68+s*.57,1.48,.12,.12,yellow,8);
      for(const y of [2.12,8.42,14.76])tiny(q-18.82,y,r-3.68+s*.57,1.43,.12,.16,grey);
      pipe(q,16.87,r+s*3.4,.31,1.28,grey);
      pipe(q,17.54,r+s*3.4,.48,.19,dark);
      // Separate feed and return headers with a short elbow into the tank.
      const px=q-21.14+s*.63,start=r-6+s*1.2;
      pipe(px,2.23,(start+r+12.6)/2,.23,r+12.6-start,grey,8,Math.PI*.5);
      pipe((px+q-17)/2,2.23,start,.23,q-17-px+.38,grey,8,0,0,Math.PI*.5);
      pipe(px,2.23,r+7.34,.39,.56,red,8,Math.PI*.5);
      tiny(px,2.79,r+7.34,.19,.7,.19,dark,8);
      pipe(px,3.13,r+7.34,.38,.09,red);
      for(const dz of [-1.7,5.86])tiny(px,1.43,r+dz,.57,1.48,.25,iron);
      // Flanged joints at the shutoff, coded pipe bands and pressure
      // indicator on the approach side of each isolation valve.
      for(const dz of [1.27,5.16,9.36]){
        fit(px,2.23,r+dz,.481,.48,.274,s>0?red:yellow,6);
        for(const k of [-1,1])fit(px,2.23,r+dz+k*.146,.493,.491,.047,iron,8);
      }
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4,u=Math.sin(a),v=Math.cos(a);
        fit(px+.303*u,2.23+.303*v,r+7.34,.097,.094,.67,zinc,8);
        fit(px+.29*u,3.198,r+7.34+.29*v,.101,.069,.092,iron,8,0,a);
      }
      fit(px,2.633,r+4.13,.078,.46,.084,iron,8);
      fit(px,2.921,r+4.13,.19,.391,.397,grey,8);
      fit(px-.102,2.921,r+4.13,.039,.317,.319,white);
      fit(px-.136,2.981,r+4.083,.031,.183,.038,dark,0,-.61);
      for(const k of [-1,1]){
        fit(px+.214*k,1.96,r+5.86,.085,.433,.157,zinc,8);
          fit(px+.213*k,1.662,r+5.723,.079,.119,.154,dark);
      }
    }
    for(let k=0;k<34;k++)tiny(q-19.5,1.63+k*.448,r-3.68,.115,.09,1.32,grey);
    // Leave a gate centred on the ladder rather than fencing the exit.
    const r0=(Math.PI*2-.064)/20;
    for(let i=0;i<=20;i++){
      const a=1.5*Math.PI-access+.032+i*r0,u=q+18.46*Math.sin(a),v=r+18.46*Math.cos(a);
      tiny(u,16.72,v,.082,1.21,.082,iron);
      fit(u,16.255,v,.312,.152,.271,grey,8,0,a);
      fit(u,17.283,v,.143,.125,.145,zinc,8);
      for(const k of [-1,1])
        fit(u+k*.104*Math.cos(a),16.35,v-k*.104*Math.sin(a),.06,.087,.061,iron,8,0,a);
      fit(u,16.689,v,.132,.134,.141,zinc,8);
      const toe=[q+18.46*Math.sin(a+r0),16.249,r+18.46*Math.cos(a+r0)];
      if(i<20)brace([u,16.249,v],toe,.157,iron);
      // Perimeter wind girder, with a bolted clip above each roof strake.
      if(i<20){
        const half=a+.5*r0;
        fit(q+19.097*Math.sin(half),15.571,r+19.097*Math.cos(half),6.02,.16,.483,grey,8,0,half);
        fit(q+19.148*Math.sin(half),15.362,r+19.148*Math.cos(half),.32,.522,.413,zinc,8,0,half);
      }
      if(i<20)for(const y of [16.68,17.27])bar([u,y,v],[q+18.46*Math.sin(a+r0),y,r+18.46*Math.cos(a+r0)],.094,iron);
    }
    for(let j=0;j<7;j++){
      const y=5.42+j*1.66;
      tiny(q-20.55,y,r-3.68,.09,.12,1.38,iron);
      for(const s of [-1,1])tiny(q-20,y,r-3.68+s*.67,1.21,.11,.09,iron);
    }
    tiny(q-20.55,10.4,r-3.68,.12,10.1,.12,grey);
  }
  for(let i=0;i<5;i++){
    mark(334+i*12,-1058,'cargo',[10,19,4.2]);
    trim(334+i*12,2,-1058,10,4,19,i%2?0x52585a:0x975d44,1);
    trim(334+i*12,4.07,-1058,10.1,.18,19.2,zinc,2);
  }

  // West-side weather dome, triangulated lattice mast and workshops.
  mark(-238,364,'radar');
  slab(-238,4,364,26,8,36,0x747567,1);
  trim(-238,6.13,364,26.43,1.63,36.34,blue,13);
  trim(-238,8.32,364,27.4,.65,37.6,zinc,2);
  drum(-238,16,364,6.4,19,0x737a7a);
  drum(-238,25,364,12.4,1.47,grey);
  ball(-238,33,364,12,white);
  // Radome wind skirt, perimeter walk and supports under the cantilever.
  trim(-251.18,3.56,364,.43,4.64,8.51,iron,12);
  personnel(-251,375);
  for(let i=0;i<18;i++){
    const turn=i*Math.PI/9,dx=Math.sin(turn),dz=Math.cos(turn);
    const p=(radius,y)=>[-238+radius*dx,y,364+radius*dz];
    tiny(...p(11.94,26.32),.11,1.26,.11,iron);
    tiny(...p(11.76,26.86),4.24,.1,.1,zinc,8,0,turn);
    fit(...p(11.76,26.29),4.24,.074,.092,grey,8,0,turn);
    fit(...p(11.94,25.808),.364,.193,.291,iron,8,0,turn);
    fit(...p(10.77,25.774),3.863,.076,.278,zinc,8,0,turn);
    fit(...p(12.383,25.063),.132,1.249,.158,iron,8,0,turn);
    for(const y of [24.612,25.49])fit(...p(12.472,y),.12,.129,.083,zinc,8,0,turn);
    if(i%2===0){
      trim(...p(6.29,16.42),2.05,12.85,.48,teal,1,0,turn);
      bar(p(6.2,19.11),p(11.21,24.49),.49,zinc);
      trim(...p(9.28,26.34),6.82,1.29,.32,iron,12,0,turn);
      brace(p(6.44,22.186),p(9.731,22.955),.176,grey);
      fit(...p(10.948,24.118),.919,.297,.874,iron,8,0,turn);
      for(const y of [10.32,13.65,17.96]){
        fit(...p(6.534,y),2.137,.103,.184,zinc,8,0,turn);
        for(const s of [-1,1])
          fit(-238+6.541*dx+.883*s*dz,y,364+6.541*dz-.883*s*dx,.099,.194,.296,grey,8,0,turn);
      }
    }
  }
  mark(-192,407,'mast');
  // Three continuous tapered chords support alternating diagonal webs.
  // The three faces stay open from the runway and the crosswind approach.
  const chord=(tier,i)=>{
    const a=i*2*Math.PI/3,r=1.48-tier*.078;
    return [-192+r*Math.sin(a),tier*5,407+r*Math.cos(a)];
  };
  trim(-192,.35,407,3.48,.6,3.41,0x878783,3);
  for(let j=0;j<12;j++){
    const c=j%2?red:white;
    trim(-192,2.5+j*5,407,.24,5,.24,c);
    for(let k=0;k<3;k++){
      const lo=chord(j,k),top=chord(j+1,k),end=chord(j+1,k+1);
      bar(lo,top,.17,c);
      bar(top,end,.145,c);
      bar(lo,end,.108,c);
      bar(chord(j,k+1),top,.108,c);
      const a=k*2*Math.PI/3;
      fit(...top,.303,.406,.31,c,6,0,a);
      for(const y of [-.129,.129]){
        fit(top[0]+.165*Math.sin(a),top[1]+y,top[2]+.165*Math.cos(a),.092,.094,.088,iron,8,0,a);
      }
      // Pairs of gusset plates capture the intersecting diagonal stays.
      const opposite=chord(j,k+1),t=(1.48-.078*j)/(2.96-.078*(2*j+1));
      const joint=opposite.map((v,i)=>v+(top[i]-v)*t);
      fit(...joint,.234,.376,.193,c,6,0,a+Math.PI/3);
      fit(...joint,.127,.131,.249,zinc,8,0,a+Math.PI/3);
    }
    // Cable tray following the taper, carried on a bracket at each web.
    const a=chord(j,0),b=chord(j+1,0);
    for(const s of [-1,1])
      brace([a[0]+s*.192,a[1],a[2]-.212],[b[0]+s*.192,b[1],b[2]-.212],.058,iron);
    fit(b[0],b[1]-.214,b[2]-.108,.461,.091,.319,grey,8);
    // Start above the concrete footing and stop short of the bracket.
    for(let i=j===0?2:0;i<11;i++)
      fit(a[0],a[1]+5*(i+.5)/12,a[2]-.212-.078*(i+.5)/12,.382,.048,.048,zinc,8);
  }
  for(const s of [-1,1]){
    const y=s>0?53.52:44.34;
    trim(-192+s*.9,y,407,1.89,.26,.25,grey);
    trim(-192+s*1.52,y,407,.42,3.82,.69,zinc);
    tiny(-192+s*1.74,y,407,.1,3.64,.51,white);
  }
  trim(-192,60.11,407,.97,.36,.96,iron);
  tiny(-192,60.33,407,.4,.25,.4,red);
  lights(-192,60.5,407,0xff3d18,2.5,4);
  for(const q of [-173,-235]){
    mark(q,-1260,'workshop');
    slab(q,3.25,-1260,26,6.5,45,grey,1);
    trim(q,7,-1260,28,.62,47,0x626966,2);
    for(let i=0;i<4;i++){
      trim(q+13.1,3,-1275+10*i,.3,4.6,8,blue,1);
      trim(q+13.31,4,-1275+10*i,.14,.97,7.1,blue,13);
    }
    ac(q,7.3,-1260);
  }

  function truck(q,r,fuel,rescue=false){
    mark(q,r,'truck',[2.8,8.1,3.6]);
    const bodyColor=rescue?0xb5412b:fuel?0xb4ae93:0xd8b360;
    const nose=r+2.53;
    slab(q,1.08,r,2.39,.51,7.41,iron,6);
    trim(q,1.39,nose,2.55,1.12,2.18,bodyColor,6);
    trim(q,2.26,nose-.16,2.45,1.34,1.63,bodyColor,6);
    trim(q,2.44,nose-.04,2.47,.77,1.63,blue,4);
    trim(q,2.46,nose+.91,2.41,.87,.15,blue,4,-.241);
    trim(q,2.95,nose-.075,2.53,.16,1.98,bodyColor,6);
    tiny(q,2.92,nose+.98,2.42,.085,.27,iron,8,-.12);
    tiny(q,2.45,nose+.984,.074,.81,.06,iron,8,-.241);
    tiny(q,1.99,nose+1.05,2.46,.14,.13,dark);
    tiny(q,1.75,nose+1.19,1.42,.089,.073,zinc,8);
    tiny(q,1.04,nose+1.407,.68,.19,.044,white);
    tiny(q,1.49,nose+1.13,1.56,.76,.14,0x373e3e,12);
    tiny(q,1.02,nose+1.25,2.64,.3,.26,zinc,8);
    tiny(q,1.14,r-3.78,2.49,.16,.21,white,45);
    tiny(q,3.15,nose,1.62,.24,.38,dark);
    // Cooling pack, lower recovery eyes and a crossmember behind the bogie.
    for(const y of [1.31,1.45,1.59])tiny(q,y,nose+1.209,1.43,.046,.054,grey,8);
    tiny(q,.68,r-3.71,2.3,.14,.16,iron,8);
    for(const s of [-1,1]){
      tiny(q+s*.81,.85,nose+1.26,.13,.18,.24,yellow,6);
      tiny(q+s*.82,.86,r-3.71,.1,.44,.12,iron);
      tiny(q+s*1.29,1.33,nose-.76,.28,.08,.65,zinc,8);
      tiny(q+s*1.251,2.42,nose+.29,.058,.85,.066,dark);
      tiny(q+s*1.292,2.43,nose+.46,.045,.23,.063,zinc,8);
      tiny(q+s*1.63,2.43,nose+.601,.11,.4,.023,blue,4);
      tiny(q+s*.53,3.24,nose,.56,.33,.31,0xf28021,10);
      tiny(q+s*.98,1.51,nose+1.1,.39,.38,.19,0xe3e3c9,10);
      tiny(q+s*1.21,2.39,nose+.91,.12,.96,.15,bodyColor,6,-.241);
      tiny(q+s*1.23,2.39,nose-.65,.09,.95,.13,bodyColor);
      tiny(q+s*1.33,1.02,nose-.69,.41,.13,.9,iron);
      tiny(q+s*1.44,2.33,nose+.46,.45,.076,.083,iron);
      tiny(q+s*1.63,2.43,nose+.46,.13,.48,.27,iron);
      tiny(q+s*1.29,1.79,nose-.54,.054,.099,.31,dark);
      tiny(q+s*1.304,1.58,nose,.094,.37,.67,white,rescue?36:44);
      tiny(q+s*1.33,1.89,nose-.07,.054,.056,1.86,iron);
      tiny(q+s*1.318,1.67,nose-.81,.05,.65,.031,dark);
      tiny(q+s*1.318,1.67,nose+.82,.05,.65,.031,dark);
      tiny(q+s*1.356,1.08,r-.12,.21,.56,1.28,grey,12);
      tiny(q+s*1.377,.83,r-.09,.16,.065,1.34,zinc,8);
      bar([q+s*.22,2.02,nose+1.133],[q+s*.98,2.24,nose+1.079],.038,dark);
      tiny(q+s*1.09,1.29,r-3.73,.21,.19,.21,red,10);
      for(const a of [-2.83,-1.53,2.29]){
        pipe(q+s*1.12,.686,r+a,.571,.48,rubber,7,0,0,Math.PI/2);
        pipe(q+s*1.37,.686,r+a,.32,.095,grey,8,0,0,Math.PI/2);
        pipe(q+s*1.417,.686,r+a,.209,.09,dark,8,0,0,Math.PI/2);
        tiny(q+s*1.14,1.32,r+a,.62,.11,1.32,iron);
        tiny(q+s*1.14,.73,r+a-.62,.54,.65,.078,0x313636);
        for(let i=0;i<6;i++){
          const angle=i*Math.PI/3;
          tiny(q+s*1.467,.686+.154*Math.sin(angle),r+a+.154*Math.cos(angle),.041,.061,.061,zinc,8);
        }
      }
    }
    if(fuel){
      // Separate shell courses meet beneath the straps and buckle independently.
      const joints=[-3.56,-2.14,-.61,1.18];
      for(let i=1;i<joints.length;i++){
        const a=joints[i-1],b=joints[i];
        pipe(q,2.41,r+(a+b)*.5,1.21,b-a,0xbebcae,6,Math.PI*.5);
      }
      for(const a of [-3.5,-2.14,-.61,1.07]){
        pipe(q,2.41,r+a,1.24,.13,grey,8,Math.PI*.5);
      }
      trim(q,3.62,r-1.2,.71,.17,4.83,grey,8);
      for(const s of [-1,1]){
        tiny(q+s*1.184,2.63,r-1.22,.092,.107,4.52,0xb27533);
        trim(q+s*1.203,2.37,r-1.23,.05,.54,1.03,white,34);
        tiny(q+s*.44,2.41,r-3.68,.06,2.87,.07,iron);
        pipe(q+s*1.17,1.58,r-1.19,.115,4.48,grey,8,Math.PI*.5);
        for(let j=0;j<3;j++){
          const v=r-1.65+j*.85;
          pipe(q+s*1.17,1.58,v,.152,.09,0x464745,8,Math.PI*.5);
          tiny(q+s*1.17,1.51,v,.15,.32,.091,iron);
        }
        pipe(q,3.77,r-1.3+s*.87,.42,.17,iron);
        const cap=r-1.3+s*.87;
        pipe(q,3.865,cap,.355,.06,zinc);
        tiny(q,3.91,cap,.86,.065,.094,dark);
        tiny(q+.41,3.83,cap,.079,.2,.13,yellow);
        // Folded catwalk rail with hinges at the two saddles.
        tiny(q+s*.51,3.68,r-1.21,.051,.051,4.35,zinc,8);
        for(const a of [-2.14,-.61]){
          tiny(q+s*.43,3.65,r+a,.23,.093,.1,iron);
          tiny(q+s*.91,1.51,r+a,.19,.46,.31,iron);
        }
        tiny(q+s*.44,3.46,r-3.57,.061,.065,.28,iron);
        tiny(q+s*.9,2.43,r-3.58,.41,.38,.057,white,34);
      }
      for(let i=0;i<8;i++)tiny(q,1.2+i*.34,r-3.68,.95,.05,.05,iron);
    }else{
      // Separate locker bays can shear away from the roof on impact.
      for(let i=0;i<3;i++){
        const bay=r-2.79+i*1.6;
        trim(q,2.02,bay,2.43,1.59,1.6,bodyColor,6);
        for(const s of [-1,1]){
          tiny(q+s*1.234,2.04,bay,.1,.83,1.39,0x7c8684,12);
          tiny(q+s*1.294,1.67,bay,.06,.089,1.39,zinc,8);
          tiny(q+s*1.335,1.78,bay,.061,.093,.42,dark);
        }
      }
      trim(q,2.86,r-1.19,2.5,.22,4.84,grey,8);
      for(const s of [-1,1]){
        for(let i=0;i<4;i++)tiny(q+s*1.257,2.03,r-3.59+1.6*i,.14,1.11,.099,iron);
        tiny(q+s*1.26,2.65,r-1.2,.101,.15,4.82,white);
        tiny(q+s*.88,3.05,r-1.24,.094,.12,4.56,zinc);
      }
      tiny(q,2.07,r-3.61,1.96,1.09,.09,white,45);
      if(rescue){
        pipe(q,3.2,r-.25,.32,.7,dark);
        pipe(q,3.53,r+.16,.19,1.31,zinc,8,Math.PI/2);
        pipe(q,3.53,r+.83,.231,.19,red,6,Math.PI/2);
        pipe(q,3.53,r+.935,.134,.033,dark,7,Math.PI/2);
        for(const s of [-1,1])bar([q+s*.18,3.53,r-.43],[q+s*.31,3.24,r-.74],.059,iron);
        tiny(q,3.24,r-.74,.67,.065,.065,dark);
      }
    }
  }
  for(const r of [-305,-116,172,632,737,962,1068,1210])truck(r>1100?270:336,r,r===-305||r===172||r===737,r>900);
  truck(296,-1089,true);truck(327,-1082,true);truck(208,1225,false,true);
  // Active stands use the existing near batches and light atlas. A raised
  // pair of wands marks the tow, while the fuel operator holds a deadman.
  function lineCrew(x,z,facing,marshal){
    const coverall=0x454d3f,vest=marshal?0xc3c448:0xd96a2b;
    const P=(u,y,v)=>[x+facing*u,y,z+v];
    const limb=(a,b,r,c)=>bar(P(...a),P(...b),r,c,0,true);
    const seam=(a,b,w,c)=>bar(P(...a),P(...b),w,c,0);
    const web=0x30382f,reflector=0xe1e8dc;
    for(const side of [-1,1]){
      const toe=.092*side,ankle=side*.162;
      tiny(...P(.044+toe,.098,ankle),.291,.043,.153,rubber);
      tiny(...P(.044+toe,.157,ankle),.284,.098,.145,web);
      tiny(...P(.141+toe,.173,ankle),.092,.083,.149,dark);
      pipe(...P(toe,.227,ankle),.09,.119,rubber,0);
      limb([toe,.19,ankle],[toe+.037,.584,.131*side],.083,coverall);
      limb([toe+.012,.32,.152*side],[toe+.016,.36,.149*side],.087,reflector);
      tiny(...P(toe+.096,.581,.131*side),.074,.146,.147,web);
      limb([toe+.037,.584,.131*side],[0,.956,.102*side],.098,coverall);
      tiny(...P((toe+.037)*.57,.748,.204*side),.142,.163,.046,web);
      tiny(...P((toe+.037)*.57,.807,.227*side),.15,.049,.017,coverall);
      // Shoulder tape over the front and back of the vest.
      for(const sign of [-1,1]){
        seam([sign*.165,1.34,side*.093],[sign*.163,1.466,side*.093],.041,reflector);
      }
      tiny(...P(0,1.473,side*.093),.328,.019,.041,reflector);
      const elbow=marshal?[.04,1.594,side*.393]:[.118,1.147,side*.244];
      const wrist=marshal?[.079,1.84,side*.535]:[.327,1.232,side*.077];
      const shoulder=[0,1.438,side*.182];
      const along=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
      limb(shoulder,elbow,.071,coverall);
      limb(along(shoulder,elbow,.41),along(shoulder,elbow,.56),.075,vest);
      limb(along(shoulder,elbow,.56),along(shoulder,elbow,.67),.075,reflector);
      limb(elbow,wrist,.056,coverall);
      limb(along(elbow,wrist,.68),along(elbow,wrist,.83),.061,web);
      limb(along(elbow,wrist,.8),along(elbow,wrist,1.16),.066,dark);
      if(marshal){
        const end=[.116,2.194,side*.72];
        limb(along(wrist,end,-.22),along(wrist,end,.2),.028,rubber);
        limb(along(wrist,end,.17),along(wrist,end,.24),.043,zinc);
        limb(along(wrist,end,.24),end,.036,0xff651e);
        limb(along(wrist,end,.97),end,.038,white);
      }
      tiny(...P(0,1.702,.119*side),.094,.129,.06,dark);
      tiny(...P(0,1.702,.151*side),.081,.103,.031,yellow);
      seam([0,1.706,.166*side],[0,1.838,.132*side],.021,web);
    }
    if(!marshal){
      // Handheld ramp radio between the gloves, speaker facing the operator.
      tiny(...P(.337,1.235,0),.093,.19,.126,iron,8);
      tiny(...P(.288,1.279,0),.012,.052,.103,blue,4);
      tiny(...P(.288,1.222,0),.012,.038,.084,rubber);
      pipe(...P(.337,1.411,-.038),.009,.172,rubber,0);
      pipe(...P(.337,1.339,.034),.016,.032,dark,0);
    }
    pipe(x,1.196,z,.191,.557,vest,0);
    for(const y of [1.123,1.347])pipe(x,y,z,.196,.051,white,0);
    tiny(...P(.193,1.247,0),.014,.436,.016,web);
    tiny(...P(.176,1.245,-.079),.029,.104,.086,web);
    tiny(...P(.192,1.245,-.079),.007,.082,.068,white);
    pipe(x,.956,z,.185,.123,coverall,0);
    pipe(x,1.01,z,.197,.07,web,0);
    tiny(...P(.199,1.01,0),.019,.062,.083,zinc);
    tiny(...P(-.056,.99,.19),.122,.151,.076,dark);
    tiny(...P(-.056,1.041,.226),.128,.049,.018,web);
    pipe(x,1.535,z,.088,.174,coverall,0);
    pipe(x,1.497,z,.116,.048,web,0);
    pipe(x,1.698,z,.119,.235,0x976e54,0);
    pipe(x,1.735,z,.123,.072,dark,4);
    tiny(...P(.115,1.73,0),.038,.06,.174,blue,4);
    seam([.019,1.684,.147],[.155,1.63,.058],.012,rubber);
    tiny(...P(.155,1.63,.046),.028,.031,.054,dark);
    pipe(x,1.832,z,.142,.107,marshal?yellow:white,6);
    pipe(x,1.891,z,.106,.033,marshal?yellow:white,6);
    tiny(...P(.135,1.787,0),.127,.02,.201,marshal?yellow:white);
  }
  function safetyCone(x,z){
    // A clipped cone can break away without taking down the fuel bowser.
    const owner=target,orange=0xec5b21;
    mark(x,z,'safety cone',[.43,.43,.8]);
    tiny(x,.109,z,.43,.065,.43,rubber);
    tiny(x,.148,z,.394,.022,.394,dark);
    pipe(x,.17,z,.187,.036,orange,6);
    // Nested sleeves follow the same taper. Each new hem covers the
    // previous skin up to the neck without a cylindrical ledge.
    const slope=.277;
    for(const [i,base] of [.147,.345,.442,.522,.604].entries()){
      const r=.178-slope*(base-.147)+i*.0015,h=r*(1-.123)/slope,c=i%2?white:orange;
      part(tapered,x,base+h/2,z,r,h,r,c,6);
    }
    pipe(x,.754,z,.031,.086,orange,6);
    pipe(x,.797,z,.029,.004,dark,0);
    target=owner;
  }
  function towTractor(x,z){
    mark(x,z,'tractor');
    slab(x,.695,z,3.68,.883,2.02,0xd9bb5e,6);
    trim(x,1.112,z,3.72,.143,2.052,iron,8);
    trim(x-.711,1.54,z,1.52,.744,1.88,blue,4);
    trim(x-.711,1.97,z,1.663,.127,1.99,white,6);
    trim(x+1.064,1.252,z,1.34,.165,1.93,yellow,6);
    tiny(x+1.892,.766,z,.12,.476,1.96,white,45);
    tiny(x-1.891,.817,z,.119,.364,1.274,iron,47);
    // Windscreen seals, wiper and a raised cooling grille over the ballast.
    for(const y of [1.222,1.866])tiny(x-1.48,y,z,.067,.07,1.85,iron);
    bar([x-1.518,1.249,z-.58],[x-1.518,1.577,z+.34],.042,dark);
    tiny(x+1.03,1.34,z,.93,.042,1.38,dark,12);
    for(const dx of [.61,.91,1.21,1.51])tiny(x+dx,1.373,z,.064,.047,1.43,grey,8);
    tiny(x-.71,2.05,z,.65,.07,.91,grey,8);
    tiny(x-.71,2.094,z,.49,.045,.78,iron,12);
    pipe(x-.145,2.103,z,.098,.16,0xfa9126,10);
    lights(x-.145,2.19,z,0xffa32d,.58,-1-Math.abs(z)%19/19);
    for(const s of [-1,1]){
      for(const j of [-1,1]){
        const axle=x+j*1.163;
        pipe(axle,.503,z+s*.968,.43,.271,rubber,7,Math.PI/2);
        pipe(axle,.503,z+s*1.101,.246,.061,grey,8,Math.PI/2);
        tiny(x-.711+.729*j,1.537,z+s*.935,.081,.806,.079,yellow,6);
      }
      tiny(x+.861,1.017,z+s*1.03,1.036,.251,.037,iron,47);
      tiny(x-.724,1.023,z+s*1.037,.481,.266,.075,white,44);
      tiny(x-1.874,.933,z+s*.838,.091,.184,.225,white,10);
      tiny(x+1.93,.974,z+s*.852,.065,.181,.204,red,10);
      const face=z+s*1.035;
      tiny(x-.71,1.225,face,.97,.116,.093,yellow,6);
      tiny(x-.3,1.217,face+s*.051,.216,.052,.063,dark);
      tiny(x-.27,.51,face,.78,.102,.188,iron);
      tiny(x-.27,.73,face,.58,.066,.14,zinc,8);
      tiny(x-1.42,1.6,z+s*1.066,.057,.059,.258,iron);
      tiny(x-1.42,1.606,z+s*1.194,.125,.268,.078,dark);
      tiny(x-1.354,1.606,z+s*1.194,.027,.21,.068,blue,4);
      for(const j of [-1,1]){
        tiny(x+j*1.163,.97,face,1.016,.091,.173,iron);
        pipe(x+j*1.163,.503,z+s*1.136,.123,.048,iron,8,Math.PI/2);
      }
      // Clevis cheeks and tie rods share the tractor's wreck and replay.
      tiny(x+1.883,.563,z+s*.106,.215,.218,.06,iron);
      bar([277.66,.402,z+s*.201],[278.45,.443,z],.043,iron);
      // The fork closes on the actual nose-wheel axle (284 - 3.006).
      bar([279.99,.343,z],[280.671,.318,z+s*.133],.074,yellow,6);
      bar([280.671,.318,z+s*.133],[280.994,.312,z+s*.133],.074,yellow,6);
      pipe(280.994,.312,z+s*.137,.066,.123,iron,8,Math.PI/2);
    }
    bar([x+1.78,.552,z],[280.07,.339,z],.107,yellow,6);
    pipe(x+1.937,.563,z,.098,.276,iron,8);
    for(const d of [-1,1])pipe(277.66,.245,z+d*.204,.176,.102,rubber,7,Math.PI/2);
    tiny(277.66,.407,z,.185,.096,.53,iron);
    for(const dx of [1.95,2.94,4.05]){
      tiny(x+1.78+dx,.552-.213*dx/(280.07-x-1.78),z,.26,.134,.134,white,6);
    }
    pipe(280.026,.348,z,.098,.184,iron);
    lineCrew(x-.8,z-3.79,1,true);
    lineCrew(279.83,z+1.51,1,false);
  }
  function fuelStop(x,z,stand){
    truck(x,z,true);
    lights(x-.53,3.413,z+2.53,0xffa32d,.58,-1-Math.abs(z)%7/7);
    // Hose reel, valve block, flange and a slack loop clear of the cart
    // wheels. The line runs below the tank to the lower fuselage adapter.
    const a=z-2.96;
    pipe(x-1.43,1.561,a,.298,.361,rubber,7,0,0,Math.PI/2);
    for(const k of [-1,1])pipe(x-1.43+.184*k,1.561,a,.354,.035,zinc,8,0,0,Math.PI/2);
    pipe(x-1.637,1.561,a,.111,.071,red,6,0,0,Math.PI/2);
    // Reel cradle, crank and delivery meter on the outlet manifold.
    for(const side of [-1,1]){
      bar([x-1.06,1.286,a+side*.36],[x-1.43,1.343,a+side*.15],.096,iron);
      tiny(x-1.415,1.52,a+side*.317,.352,.093,.059,grey,8);
    }
    tiny(x-1.68,1.675,a,.054,.295,.069,yellow);
    tiny(x-1.767,1.81,a,.18,.063,.074,dark);
    tiny(x-1.268,1.969,a+.683,.274,.642,.58,iron,8);
    tiny(x-1.419,2.08,a+.683,.063,.259,.469,white);
    tiny(x-1.46,2.08,a+.683,.031,.134,.351,dark);
    for(const side of [-1,1])pipe(x-1.448,1.815,a+.683+side*.133,.067,.111,side>0?red:yellow,6,0,0,Math.PI/2);
    const hose=new T.CatmullRomCurve3([
      [x-1.49,1.567,a-.282],[283.421,1.021,stand+6.914],[282.84,.301,stand+6.52],
      [282.19,.129,stand+6.07],[281.45,.122,stand+5.054],[281.772,.122,stand+3.951],
      [282.518,.122,stand+2.19],[282.502,.247,stand+1.264],[282.334,1.105,stand+.945],
      [282.334,1.284,stand+.725]
    ].map(p=>new T.Vector3(...p)));
    const points=hose.getPoints(24);
    for(let i=1;i<points.length;i++){
      const u=points[i-1],v=points[i];u.y=Math.max(.126,u.y);v.y=Math.max(.126,v.y);
      bar(u.toArray(),v.toArray(),.054,i===23?zinc:rubber,7,true);
    }
    pipe(282.334,1.284,stand+.742,.118,.238,zinc,8,Math.PI*.5);
    pipe(282.334,1.284,stand+.857,.098,.081,red,6,Math.PI*.5);
    for(const side of [-1,1]){
      tiny(282.334+side*.107,1.284,stand+.863,.048,.054,.224,iron);
    }
    tiny(282.334,1.284,stand+.966,.248,.053,.046,yellow);
    lineCrew(x-2.239,a+.361,1,false);
    safetyCone(x+1.949,z+4.218);
    safetyCone(x-1.907,z+4.421);
    safetyCone(280.651,stand+4.582);
    // A wheeled extinguisher sits clear of the hose route.
    const u=x-3.13,v=z+.217;
    pipe(u,.685,v,.223,1.022,red,6);
    pipe(u,1.205,v,.182,.163,iron,8);
    pipe(u,.839,v,.229,.276,white,6);
    pipe(u,1.324,v,.058,.114,zinc);
    tiny(u+.072,1.399,v,.277,.052,.064,dark);
    bar([u,1.331,v],[u+.284,1.062,v],.048,rubber);
    bar([u+.284,1.062,v],[u+.284,.554,v],.069,dark);
    for(const side of [-1,1]){
      pipe(u,.274,v+.235*side,.201,.128,rubber,7,Math.PI/2);
      bar([u,.315,v+.18*side],[u-.239,1.35,v+.18*side],.039,iron);
    }
    tiny(u-.239,1.35,v,.056,.056,.42,dark);
  }
  for(const {stand,role,bounds:[x,z]} of rampService){
    if(role==='tow')towTractor(x,z);
    else fuelStop(x,z,stand);
  }
  // Three-axle crash tenders facing the apron. Keep small fittings in
  // the close batch and use a single wheel cylinder through each axle.
  for(const [x,z] of emergencyVehicles){
    mark(x,z,'truck');
    trim(x,1.08,z,10.32,.84,2.78,iron);
    trim(x-1.73,2.12,z,6.96,1.98,3.04,0xbc3f2a,6);
    trim(x-1.73,2.16,z,6.18,1.26,3.09,zinc,12);
    trim(x-1.73,2.94,z,6.97,.22,3.17,yellow);
    trim(x+3.49,1.68,z,3.52,1.26,3.08,red,6);
    trim(x+3.34,2.74,z,3.12,1.19,3.02,blue,4,0,0,.145);
    trim(x+3.14,3.41,z,3.45,.24,3.13,red);
    for(const k of [-1,1]){
      tiny(x+5.3,1.79,z+k*1.22,.13,.34,.49,0xffdeac,10);
      tiny(x+4.17,3.72,z+k*1.04,.63,.4,.58,0xff6c2d,10);
      tiny(x-.43,3.25,z+k*.75,3.54,.2,.13,zinc);
      const side=z+k*1.562;
      fit(x+3.33,2.335,side,3.34,.121,.141,red,6);
      fit(x+3.38,1.119,side,2.367,.13,.29,zinc,8);
      fit(x+4.574,2.717,side+.151*k,.164,.411,.186,iron,8);
      fit(x+4.563,2.612,side+.071*k,.093,.083,.213,iron);
      fit(x+2.16,1.847,side,.069,.35,.136,dark);
      fit(x-5.224,1.675,z+1.183*k,.149,.462,.383,red,10);
      for(const j of [-1,1])fit(x+3.346+j*1.476,2.791,side,.134,1.238,.136,red,6,0,0,.145);
      for(let j=0;j<4;j++){
        const bay=x-4.832+2.072*j;
        fit(bay,2.122,side,.113,1.354,.114,iron,8);
        if(j===3)break;
        fit(bay+1.044,1.716,side,.582,.093,.122,iron);
        fit(bay+1.02,2.858,side,1.87,.12,.153,white);
      }
      for(const j of [-3.67,-1.3,3.49]){
        fit(x+j,1.674,side,1.842,.116,.21,iron,8);
        fit(x+j,.86,side+.038*k,.633,.611,.171,grey,8);
        fit(x+j,.86,side+.126*k,.349,.364,.092,dark);
      }
    }
    fit(x+5.272,1.708,z,.122,.839,1.527,dark,12);
    fit(x+5.266,1.093,z,.336,.246,3.083,white,45);
    fit(x+4.896,2.767,z,.111,1.148,.113,iron,8,0,0,.145);
    fit(x-5.214,2.29,z,.093,.69,1.197,white,36);
    for(let j=0;j<8;j++)fit(x-1.99+j*.443,3.242,z,.081,.093,1.523,iron,8);
    for(const j of [-3.67,-1.3,3.49])pipe(x+j,.86,z,.76,3.17,rubber,7,Math.PI/2);
    pipe(x+1,3.45,z,.38,.85,iron);
    tiny(x+2.17,3.84,z,2.54,.26,.27,zinc);
  }
  for(const [x,z] of baggageTrains){
    mark(x,z,'tractor');
    trim(x,.85,z+4.69,2.05,1.31,2.75,yellow,6);
    trim(x,1.84,z+4.48,1.95,1.04,1.66,blue,4);
    trim(x,2.41,z+4.48,2.03,.16,1.81,white);
    for(const s of [-1,1]){
      for(const axle of [3.86,5.48])pipe(x+s*.992,.439,z+axle,.361,.293,rubber,7,0,0,Math.PI/2);
      tiny(x+s*.936,1.852,z+5.247,.091,1.031,.112,yellow,6);
      tiny(x+s*.747,1.01,z+6.081,.225,.198,.1,white,10);
      fit(x+s*.936,1.852,z+3.679,.097,1.031,.114,yellow,6);
      fit(x+s*1.053,1.029,z+4.562,.093,.426,.813,white,44);
      fit(x+s*1.037,.413,z+4.678,.187,.11,.832,iron,8);
      fit(x+s*1.073,1.963,z+5.152,.189,.237,.106,iron,8);
      for(const axle of [3.86,5.48]){
        fit(x+s*1.146,.439,z+axle,.111,.313,.313,zinc,8);
        fit(x+s*1.207,.439,z+axle,.061,.161,.16,iron,8);
      }
    }
    fit(x,.96,z+6.089,.932,.62,.067,dark,12);
    fit(x,.521,z+6.137,2.141,.191,.203,iron,8);
    fit(x,2.578,z+4.39,.19,.226,.187,yellow,10);
    tiny(x,.56,z-.88,.16,.16,9.22,iron);
    for(let i=0;i<3;i++){
      const q=z+1.58-3.1*i;
      trim(x,.68,q,2.04,.41,2.67,iron);
      const height=[1.18,.81,1.007][i];
      trim(x,.88+height*.5,q,1.86,height,2.48,i===0?sand:zinc,1);
      for(const side of [-1,1]){
        pipe(x,.38,q+.812*side,.31,2.153,rubber,7,0,0,Math.PI/2);
        tiny(x,.92+height,q+.673*side,1.94,.048,.088,yellow);
        for(const strap of [-1,1])tiny(x+side*.944,.875+height*.5,q+.673*strap,.046,height+.133,.088,yellow);
        for(const end of [-1,1]){
          fit(x+side*.971,.903+.5*height,q+1.247*end,.088,height+.167,.118,grey,8);
          fit(x+side*.991,.967+height,q+1.247*end,.126,.139,.137,iron,8);
          fit(x+side*1.091,.385,q+.812*end,.102,.29,.29,grey,8);
          fit(x+side*1.142,.385,q+.812*end,.084,.131,.131,iron,8);
          fit(x+side*.99,1.183,q+.673*end,.072,.217,.161,iron,8);
          fit(x+side*1.034,1.173,q+.673*end,.045,.079,.094,zinc,8);
        }
        fit(x+side*.964,.943+height,q,.116,.09,2.579,zinc,8);
        fit(x+side*1.034,.717,q,.105,.141,2.563,yellow,45);
      }
    }
  }
  const carTints=[0x832b22,0x4a5f6e,0x948e80,0xd0d5d7,0x434541,0xcac5bc,0x202931];
  for(const [i,[x,z]] of cars.entries()){
    mark(x,z,'car');
    const c=carTints[i%carTints.length],van=i%5===0;
    trim(x,.72,z,4.53,.89,1.95,c,6);
    trim(x+.14,1.33,z,van?3.51:2.64,van?.75:.52,1.83,blue,4);
    tiny(x+.13,van?1.73:1.63,z,van?3.63:2.69,.13,1.91,c,6);
    fit(x+2.278,.694,z,.076,.36,.831,dark,12);
    fit(x-2.274,.653,z,.091,.201,.519,white);
    for(const k of [-1,1]){
      tiny(x+1.45*k,.44,z,.69,.61,2.02,rubber);
      fit(x+2.273,.832,z+k*.658,.101,.209,.434,0xc7ccbf);
      fit(x-2.278,.824,z+k*.711,.102,.249,.361,0x8d3228);
      fit(x-.178,1.349,z+k*.919,.157,van?.677:.474,.084,c,6);
      fit(x+1.147,1.278,z+k*1.017,.245,.126,.263,c,6);
      for(const j of [-1,1]){
        fit(x+.144+j*(van?1.692:1.247),1.344,z+k*.89,.161,van?.71:.504,.154,c,6);
        fit(x+j*1.45,.441,z+k*1.024,.324,.333,.083,grey,8);
      }
    }
  }
  for(const r of [-620,-521,-341,244,429,523,785,922,1008]){
    const q=314+rand()*7;
    mark(q,r,'cart',[2.8,5.4,1.5]);
    // Compressed-air and power carts, tow bars and line cones.
    trim(q,.78,r,1.65,1.06,2.87,0xb0a750,6);
    trim(q,1.36,r,1.74,.12,2.95,zinc,8);
    for(const s of [-1,1]){
      tiny(q+s*.82,.87,r,.14,.57,1.76,iron,12);
      for(const k of [-1,1])pipe(q+s*.79,.41,r+k,.31,.26,rubber,7,0,0,Math.PI/2);
      bar([q+s*.64,.39,r+1.29],[q,.25,r+2.41],.13,iron);
      const a=r+s*2.6;
      tiny(q-1.48,.17,a,.55,.12,.55,rubber);
      part(tapered,q-1.48,.55,a,.24,.81,.24,0xdc5819,6);
      pipe(q-1.48,.56,a,.151,.159,white);
    }
  }
  for(let i=0;i<9;i++){
    const q=184,r=-652+i*194;
    mark(q,r,'mast',[1.3,1.3,20]);
    trim(q,.77,r,1.31,1.53,1.31,grey,3);
    pipe(q,10,r,.21,20,iron);
    trim(q,19.71,r,.36,.32,6.45,grey);
    for(let j=-2;j<=2;j++){
      tiny(q,20,r+1.24*j,1.13,.82,1.09,grey);
      tiny(q+.61,19.93,r+1.24*j,.15,.66,.89,white,10,0,0,-.36);
    }
    lights(q,20,r,0xffde98,2);
  }
  for(const [x,z] of [[-326,-449],[-326,-231],[-326,-106],[-341,675],[-341,944],
    [-310,704],[-310,812],[-310,917],[-528,680],[-528,911]]){
    const h=x< -500?8:14;
    mark(x,z,'mast',[1,1,14]);
    trim(x,h/2,z,.31,h,.31,iron);
    trim(x,h,z,1.02,.74,3.63,grey);
    tiny(x+.51,h-.21,z,.24,.59,3.44,white,10,0,0,-.53);
    lights(x+.72,h-.24,z,0xffe2ad,1.45);
  }
  // Runway holding-position signs either side of the two outer exits.
  // Sign order changes with the pilot's direction of travel.
  for(const side of [-1,1])for(const s of crossExits)for(const k of [-1,1]){
    const [x,z]=crossPoint(65*side,side*((s===1060?1052:s)+18*k));
    mark(x,z,'sign',[4,1.8,1.7]);
    const angle=-Math.PI/9;
    trim(x,.88,z,4.18,1.56,.42,dark,0,0,angle);
    trim(x+cw.sin*side*.24,1,z-cw.cos*side*.24,3.81,1.22,.11,white,side<0?50:51,0,angle);
    for(const a of [-1,1])tiny(x+1.56*cw.cos*a,.29,z+1.56*cw.sin*a,.17,.57,.54,zinc,0,0,angle);
  }
  for(const k of [-1,1])for(let i=0;i<7;i++){
    const q=k*48,r=-1200+i*400+(i===3?53:0);
    mark(q,r,'sign',[3.5,.6,1.7]);
    trim(q,.87,r,3.5,1.5,.24,dark);
    trim(q,1.1,r+.14,2.94,.97,.08,white,37+i);
    trim(q,1.1,r-.14,2.94,.97,.08,white,37+i);
    for(const s of [-1,1])tiny(q+s*1.44,.39,r,.17,.7,.43,grey);
  }
  // Precision approach lights stay operational along with the runway.
  target=null;
  for(let i=0;i<4;i++){
    const q=-83+i*8.5;
    for(const end of [-1,1]){
      trim(q*end,.6,1320*end,1.7,.93,1.7,white);
      trim(q*end,.86,1321*end,1.52,.48,.43,dark);
    }
    for(const end of [-1,1]){
      const [x,z]=crossPoint(end*q,end*(cw.half-280));
      trim(x,.54,z,1.7,.84,1.7,white,0,0,Math.PI*70/180);
      trim(x+cw.cos*end,.79,z+cw.sin*end,1.54,.43,.43,dark,0,0,Math.PI*70/180);
    }
  }
  for(const r of [-885,1125]){
    mark(-96,r,'windsock',[2.5,2.5,9.6]);
    trim(-96,.28,r,2.3,.44,2.3,grey,3);
    pipe(-96,4.52,r,.14,8.59,white,8);
    for(let i=0;i<4;i++)pipe(-96,2.3+1.71*i,r,.15,.75,red,8);
    for(let i=0;i<7;i++)pipe(-95.68+i*.62,8.55,r,.77-i*.08,.676,i%2?white:0xe95322,14,0,0,Math.PI/2);
    lights(-96,9.56,r,0xff4526,1.64,4);
  }
  const shadows=new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetUnits:-4,
    vertexShader:`uniform vec3 sun;
    uniform float surfaceTier,storm,night;
    varying float opacityAtGround;
    void main(){
      vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
      p.xz-=sun.xz*max(p.y,0.)/max(.128,sun.y);
      p.y=.115;
      // Keep contact under hangars during overcast weather and let the
      // nearby sun atlas supply the sharper part of the daylight shadow.
      float d=distance(cameraPosition,(modelMatrix*vec4(p,1.)).xyz);
      float reach=surfaceTier>3.5?1250.:(surfaceTier>2.5?550.:200.);
      float local=surfaceTier<1.5?0.:1.-smoothstep(reach*.73,reach,d);
      float directSun=(1.-night)*(1.-storm);
      opacityAtGround=(.13+.33*directSun)*(1.-.5*local*directSun);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`varying float opacityAtGround;
    void main(){gl_FragColor=vec4(.014,.025,.043,opacityAtGround);}`
  });
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,boards:{value:stencils()}},vertexShader:stationVertex,fragmentShader:stationFragment
  });
  // Frangible approach fittings can take fire but must not stop a jet
  // rolling through the overrun. Keep them out of the solid obstacle grid.
  const solidFineCount=fine.length;
  airfieldLights(group,uniforms,points,damage,fine);
  function instance(name,geometry,items,mat,solidCount=items.length){
    const batch=new T.InstancedMesh(geometry,mat,items.length);
    batch.name=name;
    const color=new T.Color(),types=new Float32Array(items.length);
    for(let i=0;i<items.length;i++){
      const [matrix,tint,kind]=items[i];
      batch.setMatrixAt(i,matrix);
      if(mat===material&&i<solidCount)parts.add(geometry,matrix,batch,i);
      if(mat===material){
        batch.setColorAt(i,color.setHex(tint));
        types[i]=kind;
      }
    }
    if(mat===material)geometry.setAttribute('finish',new T.InstancedBufferAttribute(types,1));
    bindParts(batch,items);
    batch.computeBoundingSphere();group.add(batch);return batch;
  }
  const box=()=>new T.BoxGeometry(1,1,1);
  const cylinder=new T.CylinderGeometry(1,1,1,36);
  const base=box();
  instance('Building shells',base,body,material);
  instance('Fuel tanks',cylinder,drums,material);
  instance('Weather dome',new T.SphereGeometry(1,24,14),globes,material);
  // A distant flyby needs the roof and door panels but not their battens.
  // Keep the broad pieces at the start of the same draw. The source index
  // still drives damage, so crossing a range boundary never moves debris.
  const siding=[],battens=[];
  for(const [i,item] of detail.entries()){
    item[4]=i;
    const e=item[0].elements;
    const w=Math.hypot(e[0],e[1],e[2]),h=Math.hypot(e[4],e[5],e[6]),d=Math.hypot(e[8],e[9],e[10]);
    const area=Math.max(w*h,w*d,h*d);
    (area>=16||item[2]===10||item[2]>=14?siding:battens).push(item);
  }
  const medium=instance('Siding',box(),siding.concat(battens),material);
  const sidingCount=siding.length,detailCount=detail.length;
  // Keep long members and runway lamp heads visible across the field. Split
  // sub-metre hardware by apron and northing, keeping a whole vehicle or
  // building together even if its footprint straddles a cell boundary.
  const cells=new Map(),local=[];
  function cell(item){
    const [x,z]=item[3].shapes[0];
    const key=Math.round(z/190)*3+(x<0?0:x<240?1:2);
    if(!cells.has(key))cells.set(key,{boxes:[],tubes:[],lamps:[],relief:[]});
    return cells.get(key);
  }
  const equipment=[],heads=[],pipes=[];
  for(const [i,item] of fine.entries()){
    item[4]=i;
    if(i>=solidFineCount){
      // The solid-coloured head is visible behind the long-range beam.
      // Cull the feet, bezels and glass with the nearby apron fittings.
      (item[2]===6?heads:cell(item).lamps).push(item);
      continue;
    }
    if(!item[3]||item[2]===10||item[3].kind==='sign'){equipment.push(item);continue}
    const e=item[0].elements;
    const a=Math.hypot(e[0],e[1],e[2]),b=Math.hypot(e[4],e[5],e[6]),c=Math.hypot(e[8],e[9],e[10]);
    const small=Math.max(a,b,c)<4&&Math.max(a*b,b*c,a*c)<2.55;
    (small?cell(item).boxes:equipment).push(item);
  }
  for(const [i,item] of beams.entries()){
    item[4]=i;
    const e=item[0].elements;
    const small=item[3]&&Math.hypot(e[0],e[1],e[2])<.47&&Math.hypot(e[4],e[5],e[6])<2.5;
    (small?cell(item).tubes:pipes).push(item);
  }
  for(const [i,item] of fittings.entries()){
    item[4]=fine.length+i;
    cell(item).relief.push(item);
  }
  // An extra submission for a handful of isolated couplings costs more
  // than drawing them with the long pipes.
  for(const {tubes} of cells.values())if(tubes.length<24){
    pipes.push(...tubes);
    tubes.length=0;
  }
  const pipeGeometry=()=>new T.CylinderGeometry(1,1,1,12);
  const close=instance('Service equipment',box(),equipment.concat(heads),material,equipment.length);
  const tubes=instance('Pipes and vehicles',pipeGeometry(),pipes,material);
  for(const {boxes,tubes,lamps,relief} of cells.values()){
    // The closest detail is a suffix. Adjust the draw count without
    // rewriting buffers or losing hidden parts during a replay seek.
    function district(name,geometry,items,count,solid=count){
      const mesh=instance(name,geometry,items,material,solid);
      mesh.computeBoundingBox();
      mesh.boundingBox.expandByScalar(8);
      mesh.boundingBox.min.y=0;
      mesh.boundingBox.getBoundingSphere(mesh.boundingSphere);
      local.push({mesh,count,full:items.length});
    }
    if(boxes.length||lamps.length||relief.length)
      district('Apron fittings',box(),boxes.concat(lamps,relief),boxes.length+lamps.length,boxes.length);
    if(tubes.length)district('Apron couplings',pipeGeometry(),tubes,tubes.length);
  }
  const cones=instance('Cones',new T.CylinderGeometry(.123,1,1,8),tapered,material);
  const shadowA=instance('Roof shadow',base,body,shadows);
  const shadowB=instance('Tank shadow',cylinder,drums,shadows);
  const reach=[.77,.87,1,1.12,1.24];
  const eye=new T.Vector3(),reliefReach=[0,72,98,119,135];
  return (d,tier,camera)=>{
    const range=reach[tier];
    close.visible=cones.visible=d<2490*range;
    tubes.visible=d<3280*range;
    medium.visible=d<6300*range;
    medium.count=d<3080*range?detailCount:sidingCount;
    shadowA.visible=shadowB.visible=d<7600*range;
    eye.subVectors(camera.position,group.position);
    for(const {mesh,count,full} of local){
      const distance=mesh.boundingBox.distanceToPoint(eye);
      mesh.count=distance<reliefReach[tier]?full:count;
      mesh.visible=mesh.count>0&&distance<420*range;
    }
  };
}

function airfieldLights(group,uniforms,points,damage,fine) {
  const firstFieldLamp=points.length;
  // One static point batch. Types 1–4 mark the edge, threshold, centre
  // and obstructions. 5–8 are the glide bank, 9 the touchdown zone,
  // 10 the threshold pair and 11+ the sequencer. Negative types carry
  // vehicle phase (-1…-2), guard pairs (-3/-4) or steady bars (-5).
  const gold=0xffbe4a, white=0xfff3d8;
  const blue=0x248aff,green=0x36ffa8;
  const westSpurs=westTaxi.filter(([,b])=>b[0]< -116).map(([a])=>a[1]);
  const add=(x,y,z,c,size,type=0)=>points.push([x,y,z,c,size,type]);
  const crossLamp=(u,y,s,c,size,type=0)=>{
    const [x,z]=crossPoint(u,s);
    if(Math.abs(x)>39)points.push([x,y,z,c,size,type,s]);
  };
  const taxiLamp=(x,y,z,c,size)=>{
    if(Math.abs(acrossCrosswind(x+cw.x,z))>cw.width/2)add(x,y,z,c,size);
  };
  // Follow the same quadratic centreline as the paint and wheel contact.
  // Offset the edge lights along its normal, leaving the turn mouths clear.
  for(const end of [-1,1])for(let i=0;i<=7;i++){
    const t=i/7,a=1-t,offset=13/Math.hypot(t,a);
    const x=116-78*a*a,z=1500-78*t*t;
    if(i>0)add(x,.14,z*end,green,.65);
    for(const side of [-1,1])add(x+t*offset*side,.33,end*(z+a*offset*side),blue,.75);
  }
  // Paired hold-position wig-wags. Stagger the two heads in the shader.
  // The west taxiway has no end loops.
  for(const side of [-1,1])for(const z of side===1?turns:westTurns){
    const atEnd=Math.abs(z)===1500;
    const turn=atEnd?1-Math.sqrt(45/78):0,normal=14.5/Math.hypot(turn,1-turn);
    const center=atEnd?Math.sign(z)*(1500-78*turn*turn):z;
    for(const hand of [-1,1]){
      add(71*side+hand*Math.sign(z)*turn*normal,.64,center+hand*(1-turn)*normal,gold,.99,hand<0?-3:-4);
      if(!atEnd)for(let j=0;j<4;j++)add((47+j*16)*side,.31,z+hand*12,blue,.74);
    }
    if(!atEnd)for(let j=0;j<4;j++)add((47+j*18)*side,.14,z,green,.63);
  }
  for(const side of [-1,1]) {
    // The last 600 m of each runway show amber in the outbound direction.
    for(let i=-26;i<=26;i++){
      const x=side*30.4,z=i*60;
      const opening=(side===1?turns:westTurns).some(turn=>Math.abs(z-turn)<16);
      if(!opening&&Math.abs(acrossCrosswind(x+cw.x,z))>cw.width/2)add(x,.45,z,white,1.13,1);
    }
    // Break the edge rows wherever an intersecting taxi lane opens.
    for(let i=-28;i<=28;i++){
      const z=i*50;
      if(!(side<0?turns:stands).some(t=>Math.abs(z-t)<16))taxiLamp(116+side*13,.33,z,blue,.79);
      if(Math.abs(i)<=19&&!(side>0?westTurns:westSpurs).some(t=>Math.abs(z-t)<16))taxiLamp(-116+side*13,.33,z,blue,.79);
    }
    for(let i=-12;i<=12;i++) add(i*2.5,.47,1596*side,0x25ff86,1.2,2);
    for(let i=0;i<4;i++)add(side*(-83+i*8.5),.9,1321.4*side,0xffffff,2.13,5+i);
    // Recessed touchdown barrettes face the arriving aircraft. Keep the
    // crossing free of a competing set of lights on the oblique strip.
    for(const hand of [-1,1]){
      add(hand*37,.76,1602*side,0xfffbef,2.27,10);
      crossLamp(hand*29,.76,side*(cw.half+2),0xfffbef,2.12,10);
      for(let i=1;i<=12;i++)for(let k=0;k<3;k++){
        const x=hand*(12.1+1.55*k),z=side*(1600-60*i);
        if(Math.abs(acrossCrosswind(x+cw.x,z))>cw.width/2)add(x,.12,z,white,.84,9);
        if(i<=7)crossLamp(x,.12,side*(cw.half-60*i),white,.82,9);
      }
    }
    const pad=side*1600;
    for(let j=1;j<=10;j++) {
      const z=pad+j*30*side;
      const count=j===6||j===10?8:2;
      for(let lamp=-count;lamp<=count;lamp++)add(lamp*2.18,.42,z,white,1.14,-5);
      add(0,.55,z,0xffffff,3,10+j);
    }
    for(let i=-9;i<=9;i++)crossLamp(i*2.5,.43,side*(cw.half-4),0x25ff86,1.2,2);
    for(let j=1;j<=8;j++){
      const s=side*(cw.half+30*j),count=j===5?7:1;
      for(let k=-count;k<=count;k++)crossLamp(k*2.2,.45,s,white,1.12,-5);
      crossLamp(0,.57,s,0xffffff,2.8,13+j);
    }
    for(let i=0;i<4;i++)crossLamp(side*(-83+i*8.5),.9,side*(cw.half-278.6),0xffffff,2.13,5+i);
    for(let i=-18;i<=18;i++){
      const x=i*60*cw.cos+23*side*cw.sin;
      if(Math.abs(x-116)<16||(side<0&&Math.abs(x+116)<16)||crossExits.some(s=>Math.abs(side*i*60-s)<15))continue;
      crossLamp(23*side,.38,i*60,white,1.13,1);
    }
    for(let s=130;s<990;s+=45){
      for(const k of [-1,1])crossLamp(side*(100+k*11.5),.33,side*s,0x248aff,.76);
      crossLamp(side*100,.14,side*s,0x36ffa8,.62);
    }
    for(const s of crossExits){
      for(const k of [-1,1])crossLamp(64*side,.64,side*((s===1060?1052:s)+14*k),gold,.99,k<0?-3:-4);
      for(let i=1;i<=3;i++){
        const a=.39*i;
        const u=s===1060?32+68*Math.sin(a):32+i*17,v=s===1060?992+68*Math.cos(a):s;
        crossLamp(u*side,.14,v*side,green,.68);
        for(const k of [-1,1]){
          const r=s===1060?a:0;
          crossLamp((u+11*k*Math.sin(r))*side,.33,(v+11*k*Math.cos(r))*side,blue,.74);
        }
      }
    }
  }
  for(let i=-37;i<=37;i++)crossLamp(0,.14,i*30,white,.75,3);
  for(let i=-52;i<=52;i++) {
    add(0,.14,i*30,white,.75,3);
    if(Math.abs(i)<48)taxiLamp(116,.17,i*30,0x36ffa8,.64);
    if(Math.abs(i)<=32)taxiLamp(-116,.17,i*30,0x36ffa8,.64);
  }
  for(let k=0;k<4;k++)add(-180+k*12,.51,-1392,gold,.92);
  // Build around the optical centre so the beam remains just beyond the
  // front glass. Guard lamps face the taxi lane, approach lamps the pilot.
  const fixture=new T.Object3D(),flashers=new Map();
  for(let i=firstFieldLamp;i<points.length;i++){
    const p=points[i];
    if(p[5]>10)flashers.set(p[0]+','+p[2],p);
  }
  for(let i=firstFieldLamp;i<points.length;i++){
    const lamp=points[i],[x,y,z,,,kind,s]=lamp;
    const guard=kind===-3||kind===-4,glide=kind>=5&&kind<=8;
    if(!guard&&!glide&&kind!==10&&kind!==-5)continue;
    // The sequencer sits on the centre lamp of its steady bar.
    const flash=kind===-5&&flashers.get(x+','+z);
    const side=Math.sign(s??(guard?x:z));
    const yaw=(s==null?0:Math.atan2(cw.cos,cw.sin))+(side<0?Math.PI:0)+(guard?Math.PI/2:0);
    const a=Math.sin(yaw),b=Math.cos(yaw);
    const w=glide?.94:guard?.44:kind===10?.36:.25;
    const h=glide?.32:guard?.36:kind===10?.29:.18;
    const d=glide?.64:guard?.29:.24;
    const target=lamp[7]=damage.add(x-a*d*.5,z-b*d*.5,'airfield light',
      [Math.abs(b)*w+Math.abs(a)*(d+.15),Math.abs(a)*w+Math.abs(b)*(d+.15),flash?flash[1]+.055:y+h*.5+.04]);
    function box(u,v,r,width,height,depth,paint,finish=8){
      fixture.position.set(x+b*u+a*r,v,z-a*u+b*r);
      fixture.rotation.set(0,yaw,0);
      fixture.scale.set(width,height,depth);
      fixture.updateMatrix();
      fine.push([fixture.matrix.clone(),paint,finish,target]);
    }
    const steel=0x656d70,dark=0x232929,amber=0xe6aa31;
    const top=y-h*.5;
    box(0,.046,-d*.5,w+.08,.092,d+.06,steel);
    for(const leg of glide?[-.32,.32]:[0]){
      box(leg,(top+.08)*.5,-d*.5,.075,top-.08,.075,amber);
      box(leg,.125,-d*.5,.118,.075,.118,steel);
    }
    box(0,y,-d*.5-.045,w,h,d,glide?0xe1ded0:amber,6);
    box(0,y,-.035,w*.94,h*.88,.032,dark);
    if(glide){
      for(const port of [-.285,0,.285]){
        box(port,y,-.015,.224,.127,.024,0x91a5aa,4);
        box(port,y+.085,.014,.25,.028,.09,dark);
      }
    }else{
      box(0,y,-.015,w*.62,h*.62,.024,guard?0xcb8121:0x95a8ad,4);
      box(0,y+h*.46,-.018,w,.03,.16,dark);
      if(flash){
        flash[7]=target;
        box(0,flash[1],-.123,.204,.108,.19,steel);
        box(0,flash[1],-.017,.156,.062,.023,0xc5dcda,4);
      }
    }
  }
  const positions=[],colors=[],metadata=[];
  for(const [x,y,z,hex,power,kind=0,s] of points) {
    positions.push(x,y,z);
    const c=new T.Color(hex);
    colors.push(c.r,c.g,c.b);
    metadata.push(power,kind,s??z,s==null?1600:cw.half);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('params',new T.Float32BufferAttribute(metadata,4));
  for(let i=0;i<points.length;i++)points[i][7]?.lights.push([geometry.attributes.params,i,points[i][4]]);
  const material=new T.ShaderMaterial({
    uniforms,...lampBlend,
    vertexShader:`
      attribute vec3 tint;
      attribute vec4 params;
      varying vec3 glow;
      varying float veil;
      uniform float clock,fog,storm,gold,glide,direction,crossDirection,crossGlide,station;
      uniform vec3 ambient;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float d=length(mv.xyz);
        bool secondary=params.w<1600.;
        float toward=(secondary?crossDirection:direction)*params.z;
        float remaining=params.w+toward;
        vec2 axis=secondary?vec2(${cw.cos},${cw.sin}):vec2(0.,1.);
        vec2 eye=cameraPosition.xz-(modelMatrix*vec4(position,1.)).xz;
        float axial=dot(eye,axis)/max(1.,d);
        float front=axial*sign(params.z);
        float kind=params.y;
        float gain=params.x;
        float power=1.;
        vec3 shade=tint;
        if(kind==1. && remaining<600.)shade=vec3(1.,.56,.05);
        if(kind==2. && toward<0.)shade=vec3(1.,.035,.01);
        if(kind==3. && (remaining<300. || (remaining<900. && mod(abs(params.z/30.),2.)==0.)))shade=vec3(1.,.05,.015);
        if(kind>=1. && kind<=3.)power=.25+.75*smoothstep(.4,.95,abs(axial));
        if(kind==4.)power=smoothstep(.58,.93,sin(clock*4.5));
        if(kind<=-1. && kind>=-2.){
          float phase=fract(clock*1.14-kind);
          power=1.-smoothstep(.024,.081,min(abs(phase-.09),abs(phase-.27)));
        }
        if(kind==-3. || kind==-4.){
          float blink=smoothstep(-.23,.23,sin(clock*5.27));
          power=kind==-3.?blink:1.-blink;
        }
        if(kind>=5. && kind<=8.){
          float target=2.5+(kind-5.)/3.;
          float slope=secondary?crossGlide:glide;
          shade=mix(vec3(1.,.012,.002),vec3(1.,1.,.88),smoothstep(target-.03,target+.03,slope));
          float approach=sign(params.z)*(secondary?station:cameraPosition.z);
          power=1.25*smoothstep(.60,.90,front)*smoothstep(params.w-280.,params.w-200.,approach);
        }
        // Steady approach bars, touchdown rows and sequenced flashers
        // have directional lenses. A departing flight sees no white chase.
        if(kind==-5. || kind>=9.)power=smoothstep(.72,.97,front);
        if(kind==10.)power*=1.-smoothstep(.028,.135,abs(fract(clock*1.5)-.16));
        if(kind>10.){
          float flash=abs(fract(clock*1.92)+(kind-21.)*.086);
          power*=1.-smoothstep(.012,.098,flash);
        }
        float dark=1.-smoothstep(.09,.42,ambient.g);
        // Keep approach cues legible farther out than the service lights.
        float field=(kind>0. || kind==-5.) ? 1. : 0.;
        float range=mix(4350.,11350.,field);
        power*=1.-smoothstep(range*.58,range,d);
        power*=min(1.,gain)*min(1.,mix(950.,2050.,field)/max(d,1.));
        power*=mix(.61,.92,field)+.54*storm+.25*gold+.44*dark;
        power*=exp(-fog*d);
        if(power<.001){
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;
          return;
        }
        glow=shade*power;
        veil=.17+.16*storm+.08*dark;
        gl_Position=projectionMatrix*mv;
        gl_Position.z-=.00000028*gl_Position.w;
        gl_PointSize=clamp((4.6+830./max(25.,d))*gain,1.,29.);
      }`,
    fragmentShader:`
      varying vec3 glow;
      varying float veil;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        // Small incandescent core inside a soft lens halo. The outer
        // falloff reaches zero before the square point-sprite boundary.
        float amount=(1.95*exp2(-r*32.)+veil*exp2(-r*6.))*(1.-smoothstep(.65,1.,r));
        gl_FragColor=vec4(glow*amount,1.);
        #include <colorspace_fragment>
      }`
  });
  const lamps=new T.Points(geometry,material);
  lamps.name='Airfield lights';
  lamps.renderOrder=2;
  group.add(lamps);
}

export function createAirport(scene,noiseTexture) {
  const group=new T.Group();
  group.name='North Coast Airfield';
  group.position.copy(airport);
  scene.add(group);
  const climate=surfaceClimate(airport,noiseTexture);
  const uniforms={
    ...climate.uniforms,
    sun:{value:new T.Vector3(-.82,.52,-.4).normalize()},
    sunlight:{value:new T.Color(1,1,1)},ambient:{value:new T.Color(.38,.47,.59)},
    haze:{value:new T.Color(0xc6dded)},fog:{value:.00004},gold:{value:0},storm:{value:0},night:{value:0},
    clock:{value:0},glide:{value:3},direction:{value:1},
    station:{value:0},crossGlide:{value:3},crossDirection:{value:1}
  };
  const grit=aggregate();
  uniforms.grit={value:grit};
  // Partition the pavement in plan view. Every face shares the same deck
  // elevation and the same cut vertices as its neighbours. No coplanar
  // layers, polygon bias tricks at the crossing, or physical height steps.
  function surface(name,texture,quads,uv,apron=0,crossRunway=0) {
    const mat=new T.ShaderMaterial({
      uniforms:{...uniforms,pattern:{value:texture},apron:{value:apron},crossRunway:{value:crossRunway}},
      vertexShader:pavementVertex,fragmentShader:pavementFragment,
      polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-2
    });
    const geom=new T.BufferGeometry(),points=[],coords=[],triangles=[];
    for(const quad of quads){
      const i=points.length/3;
      for(const [x,z] of quad){points.push(x,0,z);coords.push(...uv(x,z))}
      triangles.push(i,i+1,i+2,i,i+2,i+3);
    }
    geom.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
    geom.setIndex(triangles);
    geom.computeVertexNormals();
    const mesh=new T.Mesh(geom,mat);
    mesh.name=name;
    mesh.position.y=.07;
    group.add(mesh);
  }
  const north=x=>[x,crossAt(x)-cw.width/(2*cw.cos)];
  const south=x=>[x,crossAt(x)+cw.width/(2*cw.cos)];
  function taxi(name,x0,x1,z0,z1,map){
    surface(name,map,[
      [[x0,z0],north(x0),north(x1),[x1,z0]],
      [south(x0),[x0,z1],[x1,z1],south(x1)]
    ],(x,z)=>[(x-x0)/(x1-x0),(z1-z)/(z1-z0)],1);
  }
  surface('Runway 36 / 18',strip(),[
    [[-39,-1600],north(-39),north(39),[39,-1600]],
    [north(-39),south(-39),south(39),north(39)],
    [south(-39),[-39,1600],[39,1600],south(39)]
  ],(x,z)=>[x/78+.5,.5-z/3200]);
  const end=side=>[crossPoint(cw.width/2,side*cw.half),crossPoint(-cw.width/2,side*cw.half)];
  const cut=x=>[north(x),south(x)];
  const span=(...edges)=>edges.slice(1).map(([n,s],i)=>[...edges[i],s,n]);
  surface('Runway 11 / 29',strip(true),[
    ...span(end(-1),cut(-1040),cut(-550),cut(-39)),
    ...span(cut(39),cut(529),cut(1040),end(1))
  ],(x,z)=>[.5+acrossCrosswind(x+cw.x,z)/cw.width,.5-alongCrosswind(x+cw.x,z)/(2*cw.half)],0,1);
  taxi('Apron',39,529,-1600,1600,ramp());
  taxi('Terminal and cargo apron',-550,-39,-1600,1600,westRamp());
  // Keep the long, narrow returns separate so the two large apron maps
  // retain their texel density without allocating space for empty grass.
  taxi('11 return',-1040,-550,-1420,-920,crossLane(sheet(1024,1024,490,500,-795,-1170)));
  taxi('29 return',529,1040,-1000,-480,crossLane(sheet(1024,1024,511,520,784.5,-740)));
  const points=[];
  const damage=airfieldDamage();
  const parts=fieldParts(group.position);
  const detail=station(group,points,uniforms,damage,parts);
  const detach=attachFieldParts('station',parts.hit);
  return {
    dispose(){detach();damage.dispose()},
    update(camera,time,weather,f,tier=2,effects) {
      damage.update(time);
      const d=camera.position.distanceTo(group.position);
      group.visible=d<16000;
      if (!group.visible)return;
      climate.update(time,weather,tier,f,effects);
      detail(d,tier,camera);
      uniforms.night.value=weather.night||0;
      for(const k of ['sun','sunlight','ambient','haze','fog','gold','storm'])uniforms[k].value=weather[k];
      uniforms.clock.value=time;
      const eye=f?.pos||camera.position;
      uniforms.direction.value=eye.z>1600?1:eye.z< -1600?-1:f?.forward?.z>0?-1:1;
      uniforms.glide.value=Math.atan2(eye.y-36.92,Math.max(.01,Math.abs(eye.z)-1320))*180/Math.PI;
      const s=alongCrosswind(eye.x,eye.z),axis=f?.forward;
      uniforms.station.value=s;
      uniforms.crossDirection.value=Math.abs(s)>cw.half?Math.sign(s):axis&&axis.x*cw.cos+axis.z*cw.sin>0?-1:1;
      uniforms.crossGlide.value=Math.atan2(eye.y-36.92,Math.max(.01,Math.abs(s)-cw.half+280))*180/Math.PI;
    }
  };
}
