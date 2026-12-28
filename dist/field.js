import {registerSolids,boxHit} from './solids.js';

// Distances in metres relative to the centre of runway 36.
// Shared by the concrete texture, taxi physics and approach obstruction checks.
// The crosswind strip runs east-southeast. Distances along the strip
// increase on heading 110°, from the 11 threshold to the 29 threshold.
const angle=20*Math.PI/180;
export const crosswind={x:2000,z:-960,sin:Math.sin(angle),cos:Math.cos(angle),
  half:1150,width:64,clearLength:1400,clearWidth:180};
export const alongCrosswind=(x,z)=>(x-crosswind.x)*crosswind.cos+(z-crosswind.z)*crosswind.sin;
export const acrossCrosswind=(x,z)=>(x-crosswind.x)*crosswind.sin-(z-crosswind.z)*crosswind.cos;
// Returns field-local [x,z], where x=0 is the centre of 36 / 18.
export const crossPoint=(across,along)=>[along*crosswind.cos+across*crosswind.sin,
  crosswind.z+along*crosswind.sin-across*crosswind.cos];
export const crossAt=x=>crosswind.z+x*crosswind.sin/crosswind.cos;
export function crosswindEdge(x,z){
  return Math.max(Math.abs(alongCrosswind(x,z))-crosswind.clearLength,Math.abs(acrossCrosswind(x,z))-crosswind.clearWidth);
}
export const crosswindReserved=(x,z,padding=0)=>crosswindEdge(x,z)<=padding;
export const turns=[-1500,-740,-425,0,425,960,1500];
export const stands=[-1120,-657,-242,160,591,1035,1224];
export const aprons=[[383,-1110,211,318],[419,1210,143,260],[246,1225,135,124],
  [265,211,201,1828],[392,-418,168,587],[366,624,212,972],[360,0,174,172]];
export const hangars=[-613,-508,-402,-296,-190,217,347,477,607,737,867,997];
export const westTurns=[-740,-425,0,960];
export const westAprons=[[-332,-290,328,408],[-277,111,196,138],[-352,805,372,406],
  [-238,364,53,62],[-204,-1260,128,74]];
export const gates=[730,783,836,889];
export const freight=[-412,-343,-274,-168];
export const terminal=[-389,810,72,218,12],ticketHall=[-441,810,32,105,18];
export const terminalRoof=u=>terminal[4]+4.64-.003*u*u;
export const warehouses=[[-385,-343,96,186,15],[-380,-164,62,97,11]];
export const fireStation=[-309,111,61,81,9];
export const parkingRows=[[-522,625],[-511,625],[-482,625],[-522,712],[-511,712],
  [-522,840],[-511,840],[-522,935],[-511,935],[-482,935]];
export const cars=[];
for(const [i,[x,z]] of parkingRows.entries())for(let j=0;j<12;j++){
  if((i*7+j*3+i*j)%13<4)cars.push([x,z+3.5*(j+.5),4.5,1.9,1.6]);
}
export const emergencyVehicles=[[-265,98.2,10.5,3.1,3.8],[-262,123.8,10.5,3.1,3.8]];
export const cargoStacks=[[-441,-171],[-453,-171],[-465,-171],[-452,-398],[-464,-398]];
export const baggageTrains=[[-316,755],[-316,863],[-319,-376],[-319,-194]];
// Every vertex below also drives the painted taxi lane. Sweep the same
// radius on either side for wheel contact, including the curved end returns.
export const westTaxi=[[[-116,crossAt(-116)],[-116,960]],
  ...westTurns.map(z=>[[-39,z],[-116,z]]),
  ...[-425,-242,112,659,960].map(z=>[[-116,z],[-220,z]])];
export const crossTaxi=[];
export const crossExits=[560,1060];
for(const side of [-1,1]){
  const point=(u,s)=>crossPoint(side*u,side*s);
  const route=[point(100,(116-100*crosswind.sin)/crosswind.cos),point(100,992)];
  for(let i=1;i<=10;i++){
    const a=i*Math.PI/20;
    route.push(point(32+68*Math.cos(a),992+68*Math.sin(a)));
  }
  crossTaxi.push(route,[point(100,crossExits[0]),point(32,crossExits[0])]);
}
function taxiContact(x,z,lanes,r){
  for(const path of lanes)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    if(x<Math.min(a[0],b[0])-r||x>Math.max(a[0],b[0])+r||
      z<Math.min(a[1],b[1])-r||z>Math.max(a[1],b[1])+r)continue;
    const dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
    if((x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2<=r*r)return true;
  }
  return false;
}
const abs=Math.abs;
export const infield=(x,z)=>abs(x-2000)<710&&abs(z)<2100||crosswindReserved(x,z);
export const onPrimary=(x,z)=>abs(x-2000)<39&&abs(z)<=1600;
// A micrometre of tolerance keeps transformed threshold corners on-deck.
export const onCrosswind=(x,z)=>abs(acrossCrosswind(x,z))<=crosswind.width/2+1e-6&&abs(alongCrosswind(x,z))<=crosswind.half+1e-6;
export const onField=(x,z)=>onPrimary(x,z)||onCrosswind(x,z);
export function runwayNumber(x,z,forward){
  // At the crossing use the aircraft's heading to resolve the active strip.
  const dot=forward.x*crosswind.cos+forward.z*crosswind.sin;
  if(onCrosswind(x,z)&&(!onPrimary(x,z)||abs(dot)>abs(forward.z)))return dot>0?11:29;
  return onPrimary(x,z)?(forward.z<0?36:18):0;
}
export function fieldSurface(x,z){
  if(onField(x,z))return 'runway';
  const dx=x-2000,az=abs(z);
  if(z< -400&&z> -1420&&taxiContact(dx,z,crossTaxi,13))return 'pavement';
  if(dx<=-39&&dx>=-550&&az<1400){
    if(taxiContact(dx,z,westTaxi,15.5))return 'pavement';
    if(abs(dx+495)<=6&&z>=-470&&z<=982||dx<=-457&&abs(z-810)<5)return 'pavement';
    for(const [cx,cz,w,h] of westAprons)if(abs(dx-cx)<=w/2+2&&abs(z-cz)<=h/2+2)return 'pavement';
  }
  if(dx<39||dx>530||az>1520)return 'grass';
  if(abs(dx-116)<=15.5&&az<=1422)return 'pavement';
  if(dx<=131.5){
    if(az>1422){
      // Ramp centre follows a quadratic Bezier around the runway ends.
      const curve=78*(1-Math.sqrt(Math.max(0,(116-dx)/78)))**2;
      if(abs(1500-az-curve)<16||abs(dx-116)<16&&az<1464)return 'pavement';
    }
    for(const turn of turns)if(abs(turn-z)<15.5&&abs(turn)<1500)return 'pavement';
  }
  if(dx>100)for(const entry of stands)if(dx<=(entry===-1120?354:244)&&abs(entry-z)<15.5)return 'pavement';
  if(abs(dx-467)<5.5&&az<1400)return 'pavement';
  for(const [cx,cz,w,h] of aprons)if(abs(dx-cx)<=w/2+2&&abs(z-cz)<=h/2+2)return 'pavement';
  return 'grass';
}
// Broad-phase runway fixtures. Test nose, main body and wing tips only
// when the aircraft is low enough to encounter airport structures.
export const parked=[-694,-670,-590,-509,-485,-220,-128,195,219,299,471,495,575,667,931,955,1035];
// Aircraft face west. Leave the lead-in turns at x=224 clear, with the
// fuel bowser's rear hose reel just outside the port wingtip.
export const rampService=parked.flatMap(stand=>{
  if([-590,219,931].includes(stand))return [{stand,role:'fuel',bounds:[285.2,stand+10.6,2.94,8.1,3.85]}];
  if([-509,195,575].includes(stand))return [{stand,role:'tow',bounds:[273.15,stand,3.8,2.16,2.12]}];
  return [];
});
export const disabledFixtures=new WeakSet();
export const fixtures=[
  [...terminal.slice(0,4),terminalRoof(0)+.46,terminalRoof],
  ticketHall,fireStation,...warehouses,
  ...gates.map(z=>[-330,z,50,7,8]),
  ...emergencyVehicles,...cars,
  ...cargoStacks.map(([x,z])=>[x,z,7.5,26,5.3]),
  ...baggageTrains.map(([x,z])=>[x,z,2.2,12,2.5]),
  ...parked.map(z=>[2284-2000,z,14.8,9.6,5.1]),
  ...rampService.map(stop=>stop.bounds),
  [193,937,27,29,8],[193,937,13,14,59],[362,17,58,68,14],[371,-56,51,38,10],
  [245,1249,47,42,8],[394,1190,74,52,11],[422,1273,78,36,8],[413,-1029,43,38,8],
  [-238,364,26,36,44],[-192,407,2,2,61],[-173,-1260,26,45,7],[-235,-1260,26,45,7],
  ...hangars.map((z,i)=>[400,z,74,i<5?86:104,i<5?16:20])
];
for(const x of [318,377,436])for(const z of [-1193,-1133])fixtures.push([x,z,37,37,17]);
export function airportContact(f){
  const x=f.pos.x-2000,z=f.pos.z,y=f.pos.y-35;
  if(y>67||x>490||x< -535||abs(z)>1310||abs(x)<154)return false;
  for(const fixture of fixtures){
    const [cx,cz,w,d,h,profile]=fixture;
    const dx=x-cx,dz=z-cz;
    if(y>h+5||abs(dx)>w/2+9||abs(dz)>d/2+9||disabledFixtures.has(fixture))continue;
    for(const [dir,r] of [[f.forward,7],[f.forward,-6],[f.forward,0],[f.right,-4.9],[f.right,4.9]]){
      const u=dx+dir.x*r;
      if(abs(u)>=w/2+.65||abs(dz+dir.z*r)>=d/2+.65)continue;
      if(y+dir.y*r<(profile?profile(u)+.46:h)+.75)return true;
    }
  }
  return false;
}

// Flight-only simulations have no rendered batches. Use the shared
// fixture list until the corresponding scenery is attached.
const active=new Map();
export function attachFieldParts(name,hit){
  active.set(name,hit);
  return ()=>{if(active.get(name)===hit)active.delete(name)};
}
registerSolids('airfield structure',(a,b,r,jet)=>{
  if(boxHit(a,b,r,680,34,-1800,3320,115,1800)===Infinity)return Infinity;
  const buildings=active.get('station'),stands=active.get('parking');
  let best=buildings?buildings(a,b,r,jet):Infinity;
  if(stands)best=Math.min(best,stands(a,b,r,jet));
  if(!buildings||!stands)for(const f of fixtures){
    const [x,z,w,d,h]=f;
    if((x===284?stands:buildings)||disabledFixtures.has(f))continue;
    best=Math.min(best,boxHit(a,b,r,2000+x-w/2,35,z-d/2,2000+x+w/2,35+h,z+d/2));
  }
  return best;
},'field');
