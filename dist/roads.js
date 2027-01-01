// One surveyed centreline for the chart, pavement, terrain, buildings and vehicles.
import * as T from './three.module.js';
import {highways,span,avenues,farms} from './landmarks.js';
import {connectors,localStreets,expressway,junctions} from './gateway.js';
import {crosswindReserved} from './field.js';
import {routes} from './regional-roads.js';
import {track} from './ruins.js';
export {crosswindReserved as belowRunway};
const {abs,ceil,floor,min,max,hypot,round}=Math;

// Narrow unpainted farm tracks end at the barn aprons. They keep their
// own surface but share grade, junctions and the forest exclusion mask.
export const tracks=[
  [[2055,-4180],[1980,-4160],[1910,-4162],[1878,-4159]],
  [[2290,-4080],[2240,-4030],[2222,-3978]],
  [[2260,5530],[2176,5570],[2146,5666]],
  [[2190,6040],[2262,6090],[2301,6141]],
  [[2015,-9030],[1865,-9060],[1735,-9140],[1640,-9230],[1530,-9260],[1443,-9319],[1404,-9388],[1395,-9430],[1439,-9444],[1445,-9418]],
  [[2700,-6350],[2785,-6401],[2870,-6550],[3010,-6635],[3140,-6700],[3285,-6810],[3440,-6910],[3503,-6954],[3508,-6997],[3554,-6995],[3550,-6968]],
  [[2210,6260],[2320,6337],[2328,6450],[2304,6494]],
  [[2280,6660],[2245,6850],[2225,7020],[2315,7180],[2480,7310],[2600,7425],[2673,7514],[2738,7507],[2745,7533]],
  [[2515,3550],[2580,3660],[2643,3784],[2694,3832]],
  [[2210,-4430],[2300,-4585],[2340,-4760],[2352,-4970],[2354,-5088],[2362,-5130],[2408,-5124],[2403,-5098]],
  [[2571,-1870],[2700,-1980],[2860,-2080],[2990,-2076],[3082,-2046],[3078,-2020]],
  [[3132,120],[3210,137],[3325,220],[3330,405],[3396,532]]
];
// Roads follow the flattest available grade along the shore. These points
// also serve as the shared centre lines for the navigation chart.
export const roads=[
  [[1075,1100],[1175,950],[1248,800],[1250,350],[1250,-100],[1242,-400],[1182,-550],[1125,-675],[1090,-850],[1032,-1000],[908,-1150],[818,-1300],[699,-1450],[550,-1600],[400,-1729],[300,-1750],[200,-1800],[64,-1710]],
  [[1125,-675],[1215,-803],[1342,-975],[1370,-1125],[1375,-1375],[1375,-1575],[1389,-1725],[1450,-1870],[1575,-1924],[1880,-1925],[2175,-1925],[2474,-1924],[2571,-1870],[2597,-1725],[2600,-1375]],
  [[1075,1100],[1132,1250],[1229,1400],[1261,1550],[1309,1700],[1361,1848],[1500,1923],[1740,1925],[2100,1925],[2400,1925],[2520,1924],[2581,1825],[2600,1675],[2600,1375],[2590,1200],[2524,1150]],
  [[300,-1750],[446,-1900],[521,-2050],[530,-2200],[568,-2350],[473,-2500],[524,-2650],[528,-2800],[400,-2950],[254,-3100],[174,-3250],[250,-3400],[381,-3550],[525,-3700],[648,-3850],[642,-4000],[613,-4150],[618,-4298],[750,-4368],[900,-4419],[1050,-4519],[1200,-4616],[1311,-4702],[1361,-4849],[1453,-4912],[1600,-4949],[1750,-5050],[1898,-5156],[1964,-5299],[1999,-5353],[2100,-5402],[2239,-5550],[2342,-5700],[2465,-5850],[2525,-5950]],
  [[1374,-7604],[1344,-7650],[1326,-7800],[1440,-7934],[1590,-8051],[1625,-8200],[1669,-8350],[1729,-8497],[1795,-8626],[1826,-8775],[1908,-8920],[2015,-9030],[2074,-9172],[2090,-9301],[2050,-9450],[2074,-9600],[2114,-9750],[2139,-9900],[2174,-10050],[2220,-10250]],
  [[-1125,1750],[-1150,1900],[-1232,2049],[-1366,2178],[-1477,2305],[-1625,2353],[-1755,2458],[-1842,2600],[-1846,2750],[-1760,2900],[-1772,3050],[-1824,3200],[-1825,3275]],
  [[-1125,1750],[-1228,1650],[-1326,1515],[-1409,1375],[-1461,1225],[-1398,1075],[-1377,925],[-1420,775],[-1385,625],[-1408,475],[-1519,325],[-1533,175],[-1525,25],[-1465,-123],[-1522,-258],[-1626,-407],[-1666,-550],[-1626,-691],[-1610,-831],[-1545,-952],[-1485,-1105],[-1470,-1250]],
  [[-2325,7225],[-2284,7075],[-2173,6925],[-2124,6775],[-2189,6626],[-2227,6500],[-2326,6400],[-2470,6339],[-2514,6200],[-2499,6050],[-2478,5900],[-2463,5750],[-2475,5600],[-2481,5450],[-2525,5250]],
  [[2581,1825],[2605,1910],[2625,2140],[2625,2500],[2635,2800],[2658,3100],[2714,3250],[2625,3400],[2515,3550],[2439,3700],[2406,3850],[2400,3975]],
  [[2600,-1375],[2600,-400],[2600,400],[2600,950],[2590,1200]],
  [[174,-3250],[546,-3440],[1010,-3770],[1500,-3740],[1740,-3460],[1785,-2890],[1720,-2490],[1550,-2150],[1575,-1924]],
  ...highways,span,...connectors
];

const quayLink=[[1022.5,1100],[1075,1100]];
export const lanes=[
  // Old waterfront and west hillside.
  [[218,-1904],[322,-1876],[446,-1900]],
  [[240,-2000],[218,-1904],[200,-1800],[204,-1676]],
  [[333,-2030],[322,-1876],[300,-1750],[308,-1686]],
  [[400,-1729],[473,-1596],[600,-1560],[704,-1620],[890,-1625],[1010,-1540],[1122,-1530]],
  [[534,-1410],[600,-1560],[622,-1733],[626,-1850],[785,-1890],[960,-1900],[1125,-1860],[1389,-1725]],
  [[785,-1890],[764,-1800],[743,-1710],[704,-1620]],
  [[958,-1900],[946,-1764],[903,-1632],[890,-1625]],
  [[700,-1785],[764,-1800],[946,-1764],[1180,-1658],[1375,-1575]],
  [[473,-1596],[473,-1710],[650,-1704],[743,-1710],[903,-1632],[1122,-1530],[1375,-1575]],
  [[473,-1596],[551,-1654],[600,-1560]],
  [[764,-1800],[722,-1748],[743,-1710]],
  [[1082,-1875],[1122,-1530]],
  [[1248,800],[1208,690],[1196,510],[1192,224],[1184,-74],[1184,-281],[1182,-550]],
  [[1249,350],[1194,350],[1153,326]],
  [[1250,-100],[1184,-74],[1144,-65]],

  // The market town follows the bend on the north side of the airfield.
  [[446,-1900],[665,-2007],[875,-2050],[1114,-2074],[1330,-2087],[1550,-2056]],
  [[875,-2050],[930,-2270],[995,-2417],[1160,-2504],[1310,-2550],[1508,-2540],[1720,-2490]],
  [[785,-1890],[875,-2050],[1030,-2245],[1240,-2312],[1419,-2330],[1601,-2270]],
  [[956,-1898],[1114,-2074],[1161,-2186],[1160,-2320],[1160,-2504]],
  [[1225,-1813],[1213,-1950],[1222,-2076],[1240,-2312],[1310,-2550],[1494,-2865],[1720,-2970],[1785,-2890]],
  [[1389,-1725],[1352,-1901],[1330,-2087],[1345,-2223],[1419,-2330],[1508,-2540]],
  [[930,-2270],[1030,-2245],[1161,-2186],[1345,-2223],[1550,-2150]],
  [[995,-2417],[1160,-2390],[1333,-2435],[1472,-2448],[1683,-2407]],
  [[1450,-1870],[1450,-1994],[1468,-2156],[1508,-2250],[1557,-2380],[1616,-2520],[1630,-2724],[1785,-2890]],
  [[1114,-2074],[1138,-1994],[1275,-1994],[1450,-1994]],
  [[1310,-2550],[1520,-2692],[1630,-2724]],
  [[1494,-2865],[1520,-2692],[1508,-2540]],
  [[1785,-2890],[1896,-2932],[2076,-2990],[2196,-2950],[2245,-2835],[2251,-2640],[2136,-2559],[1915,-2568],[1720,-2490]],
  [[1851,-2549],[1825,-2750],[1842,-2914]],
  [[1986,-2568],[1975,-2768],[1953,-2955]],
  [[2136,-2559],[2126,-2784],[2076,-2990]],
  [[1774,-2743],[1825,-2750],[1975,-2768],[2126,-2784],[2245,-2835]],
  [[199,-3640],[198,-3520],[236,-3430],[340,-3360],[546,-3440]],
  [[254,-3100],[344,-3200],[510,-3212],[546,-3440]],
  [[506,-2840],[643,-2996],[731,-3074],[858,-3107],[941,-2998],[1001,-2832],[1183,-2703],[1310,-2550]],
  [[333,-3015],[505,-3048],[643,-2996],[781,-2950],[941,-2998]],
  [[648,-3850],[707,-3752],[825,-3660],[785,-3633]],

  // Housing along the eastern perimeter, with two distinct street grids.
  [[2600,-1375],[2702,-1352],[2820,-1290],[2843,-1130],[2815,-966],[2704,-912],[2600,-977]],
  [[2702,-1352],[2713,-1141],[2704,-912],[2665,-948],[2630,-1025],[2600,-1100]],
  [[2600,-1100],[2713,-1141],[2843,-1130]],
  [[2702,-1352],[2748,-1288],[2820,-1290]],
  [[2600,400],[2705,411],[2810,451],[2877,535],[2878,721],[2864,926],[2777,1033],[2596,1020]],
  [[2705,411],[2697,606],[2700,780],[2690,1005],[2698,1191],[2775,1287],[2820,1420],[2711,1546],[2600,1550]],
  [[2810,451],[2798,612],[2803,792],[2777,1033],[2775,1287]],
  [[2600,620],[2697,606],[2798,612],[2885,610]],
  [[2600,811],[2700,780],[2803,792],[2878,829]],
  [[2590,1200],[2698,1191],[2780,1149],[2834,1073]],
  [[2600,1375],[2703,1345],[2820,1420]],

  // Approach-side fishing village. Leave the centre line free of tall structures.
  [[1361,1848],[1350,1970],[1415,2044],[1540,2073],[1664,2067],[1740,1925]],
  [[1500,1923],[1510,1996],[1540,2073],[1602,2160],[1718,2188],[1787,2096],[1740,1925]],
  [[1350,1970],[1510,1996],[1711,1995]],
  [[1415,2044],[1408,2122],[1510,2157],[1602,2160]],
  [[2100,1925],[2096,2084],[2135,2220],[2221,2315],[2310,2328],[2412,2265],[2550,2250],[2625,2210]],
  [[2240,1925],[2235,2079],[2291,2199],[2310,2328],[2357,2436],[2465,2501],[2550,2488],[2625,2500]],
  [[2400,1925],[2383,2071],[2370,2174],[2412,2265],[2426,2382],[2465,2501]],
  [[2520,1924],[2510,2055],[2550,2250],[2552,2385],[2550,2488],[2533,2672],[2635,2800]],
  [[2096,2084],[2235,2079],[2383,2071],[2510,2055],[2618,2050]],
  [[2135,2220],[2291,2199],[2370,2174],[2532,2163]],
  [[2357,2436],[2426,2382],[2552,2385],[2625,2385]],

  // Small sites set into the outlying fjord shelves.
  [[1590,-8051],[1665,-8100],[1700,-8175],[1625,-8200]],
  [[-2326,6400],[-2400,6460],[-2360,6490]],
  [[-2173,6925],[-2135,6940],[-2081,7030]],
  ...avenues,
  [[1248,800],[1267,845],[1327,857],[1387,835],[1417,814],[1435,810],[1450,810]],
  [[-2149,6861],[-2122,6860],[-2104,6860]],
  [[240,-2000],[283,-2008],[333,-2030]],
  [[204,-1676],[254,-1658],[308,-1686]],
  ...localStreets,...tracks,quayLink
];

export function roadCurve(points){
  return new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)));
}

// Two separate surveys that continue around a corner must share the same
// cross section. Bisect the outside angle, even when both run away from it.
// Keep through streets at three-way junctions for the polygon cutter.
function terminalTangents(){
  const nodes=new Map(),seams=new Map();
  for(const line of [...roads,...lanes]){
    if(line===span)continue;
    for(const [i,pt] of line.entries()){
      const key=pt.join(',');
      if(!nodes.has(key))nodes.set(key,[]);
      for(const j of [i-1,i+1])if(line[j]){
        const x=line[j][0]-pt[0],z=line[j][1]-pt[1],d=hypot(x,z);
        nodes.get(key).push({pt,x:x/d,z:z/d,sign:j-i});
      }
    }
  }
  for(const arms of nodes.values()){
    const [a,b]=arms;
    if(arms.length!==2||a.pt===b.pt)continue;
    const x=a.x-b.x,z=a.z-b.z,L=hypot(x,z);
    if(L<1)continue;
    seams.set(a.pt,[a.sign*x/L,a.sign*z/L]);
    seams.set(b.pt,[-b.sign*x/L,-b.sign*z/L]);
  }
  return seams;
}
const seams=terminalTangents();
// Uninhabited shore tips have lookout parking. Short residential spurs
// have just enough space to turn around clear of the driveways.
const lookouts=new Set([roads[0].at(-1),roads[4][0],roads[5].at(-1),roads[6].at(-1),roads[7].at(-1)]);
const courts=new Set([lanes[4][0],lanes[7][0],lanes[32][0],...[13,14,46,60].map(i=>lanes[i].at(-1))]);

// Cut a shelf in the original survey *before* computing normals. The
// rendered surface and collision decoder both see the same roadbed. A
// low-pass filter along the centreline removes spikes from the cliff noise.
// Resolve cuts together so one branch never undoes an adjacent road.
export function gradeRoads(heights,n,step,x0,z0){
  const cuts=new Map();
  for(const road of [...roads,expressway,...lanes]){
    if(road===span||road===quayLink)continue;
    const track=tracks.includes(road),curve=roadCurve(road),length=curve.getLength();
    const count=ceil(length/8),rise=length/count*(track?.125:lanes.includes(road)?.099:.085);
    const profile=curve.getSpacedPoints(count);
    for(const p of profile){
      const a=x0+p.x/step,b=z0+p.z/step,i=floor(a)+floor(b)*n,u=a-floor(a),v=b-floor(b);
      p.y=max(4,(heights[i]*(1-u)+heights[i+1]*u)*(1-v)+(heights[i+n]*(1-u)+heights[i+n+1]*u)*v);
    }
    // Combine a cut-only and a fill-only profile. Favour cutting on
    // the steep coast to keep the hillside from pushing out into the sea.
    const upper=new Float32Array(count+1);
    for(let pass=0;pass<5;pass++){
      for(let i=1;i<count;i++)profile[i].y=(profile[i-1].y+2*profile[i].y+profile[i+1].y)/4;
      upper[count]=profile[count].y;
      for(let i=count-1;i>=0;i--){
        upper[i]=max(profile[i].y,upper[i+1]-rise);
        profile[i].y=min(profile[i].y,profile[i+1].y+rise);
      }
      for(let i=1;i<=count;i++){
        upper[i]=max(upper[i],upper[i-1]-rise);
        profile[i].y=min(profile[i].y,profile[i-1].y+rise);
      }
      for(let i=0;i<=count;i++)profile[i].y+=.27*(upper[i]-profile[i].y);
    }
    for(let i=0;i<=count;i++){
      const p=profile[i],a=x0+p.x/step,b=z0+p.z/step;
      const abutment=road===highways[0]?count-i:road===highways[1]?i:Infinity;
      if(abutment<=22)p.y=min(road===highways[0]?124:119,p.y);
      for(let z=round(b)-3;z<=round(b)+3;z++)for(let x=round(a)-3;x<=round(a)+3;x++){
        const d2=((a-x)**2+(b-z)**2)*step*step;
        const key=x+z*n;
        if(d2>68*68)continue;
        const current=cuts.get(key);
        if(!current||d2<current.d2)cuts.set(key,{d2,target:p.y,track,fixed:false});
      }
    }
  }
  // Include the entire terrain triangle under each shoulder. Fix the two
  // bridge seats and the quay before blending across neighbouring branches.
  for(const [key,bed] of cuts){
    const x=(key%n-x0)*step,z=(floor(key/n)-z0)*step;
    if(hypot(x-1100,z+7550)<36){bed.target=119;bed.fixed=true}
    if(hypot(x-2600,z+6450)<36){bed.target=124;bed.fixed=true}
    if(x>=1000&&x<=1075&&z>=1075&&z<=1425){bed.target=3;bed.fixed=true}
    if(crosswindReserved(x,z,157)||x>=1300&&x<=2950&&z>=-400&&z<=1950){
      bed.target=x>2850&&z>=-250&&z<=1750?36:35;bed.fixed=true;
    }
  }
  // Level the homestead first so its approach is graded as well.
  for(let k=4;k<farms.length;k++){
    const [x,z]=farms[k],[u,v]=tracks[k][0],approach=round(x0+u/step)+round(z0+v/step)*n;
    const a=x0+x/step,b=z0+z/step,centre=round(a)+round(b)*n;
    const height=min(cuts.get(centre)?.target??heights[centre],heights[approach]+.099*(hypot(x-u,z-v)-60));
    for(let i=round(a)-4;i<=round(a)+4;i++)for(let j=round(b)-4;j<=round(b)+4;j++){
      const key=i+j*n,t=min(1,max(0,(95-step*hypot(a-i,b-j))/45));
      const bed=cuts.get(key);
      if(bed){
        bed.target+=(height-bed.target)*t*t*(3-2*t);
        bed.fixed=t===1;
      }else heights[key]=round(heights[key]+(height-heights[key])*t*t*(3-2*t));
    }
  }
  // Constrain both axes and diagonals. Use a common height for all roads
  // sharing this vertex, even if two initial profiles disagree at a fork.
  const pairs=[];
  for(const [key,here] of cuts){
    here.high=here.low=here.target;
    here.floor=here.fixed?here.target:-Infinity;
    here.ceiling=here.fixed?here.target:Infinity;
    const x=(key%n-x0)*step,z=(floor(key/n)-z0)*step;
    const port=x>=1000&&x<=1325&&z>=700&&z<=1400;
    for(const dk of [1,n,n+1,n-1]){
      const there=cuts.get(key+dk);
      if(!there)continue;
      const limit=here.track&&there.track?2.86:port?2.64:2.12;
      pairs.push({here,there,limit:dk===1||dk===n?limit:limit*Math.SQRT2});
    }
  }
  function relax(a,b,step){
    a.high=min(a.high,b.high+step);a.low=max(a.low,b.low-step);
    a.ceiling=min(a.ceiling,b.ceiling+step);a.floor=max(a.floor,b.floor-step);
  }
  for(let pass=0;pass<12;pass++)for(let k=0;k<pairs.length;k++){
    const {here,there,limit}=pairs[pass%2?k:pairs.length-1-k];
    relax(here,there,limit);relax(there,here,limit);
  }
  for(const [key,bed] of cuts){
    const target=bed.fixed?bed.target:min(bed.ceiling,max(bed.floor,bed.high*.75+bed.low*.25));
    const t=bed.fixed?1:min(1,(68-Math.sqrt(bed.d2))/24);
    heights[key]=round(heights[key]+(target-heights[key])*t*t*(3-2*t));
  }
}

// Partition a convex street tile by its neighbour. Each outside sliver
// keeps the original road coordinates. The patch inside is emitted by
// just one street as plain asphalt without crossing lines or kerbs.
function cut(poly,quad,outside){
  for(let i=0;i<4;i++){
    const a=quad[i],b=quad[(i+1)%4],dx=b[0]-a[0],dz=b[1]-a[1];
    const inside=[],out=[];
    let prev=poly.at(-1),d=dz*(prev[0]-a[0])-dx*(prev[1]-a[1]);
    for(const p of poly){
      const next=dz*(p[0]-a[0])-dx*(p[1]-a[1]);
      if(next*d<0){
        const k=d/(d-next);
        const q=prev.map((v,j)=>v+(p[j]-v)*k);
        out.push(q);inside.push(q);
      }
      if(next>=0)inside.push(p);
      if(next<=0)out.push(p);
      prev=p;d=next;
    }
    if(out.length>2)outside.push(out);
    if(inside.length<3)return null;
    poly=inside;
  }
  return poly;
}
function separate(a,b){
  for(let i=0;i<4;i++){
    const p=a[i],q=a[(i+1)%4],x=q[1]-p[1],z=p[0]-q[0];
    let j=0;
    for(;j<b.length;j++){
      const v=b[j];
      if(x*(v[0]-p[0])+z*(v[1]-p[1])>=1e-6)break;
    }
    if(j===b.length)return true;
  }
  return false;
}
function hasArea(poly){
  const [x,z]=poly[0];
  let area=0;
  for(let i=2;i<poly.length;i++){
    const a=poly[i-1],b=poly[i];
    area+=(a[1]-z)*(b[0]-x)-(a[0]-x)*(b[1]-z);
  }
  return area>.0001;
}
export function streetPlan(){
  const bins=new Map(),tiles=[],portals=[],turns=[];
  // Lot gates are placed after the survey. Keep their frontage clear of
  // barriers and signs without holding a global list between map loads.
  const verges=new Map();
  function markDriveway([x,,z],halfWidth,lot){
    const key=floor(x/32)*65536+floor(z/32);
    if(!verges.has(key))verges.set(key,[]);
    verges.get(key).push({x,z,halfWidth});
    if(!lot)return;
    // Cut a splayed entrance through the footway. Use the original survey
    // frame so the kerb follows the street even when a house is set askew.
    const a=lot.dx*lot.sign,b=lot.dz*lot.sign,local=lot.road<6;
    const depth=local?1.83:4.79,w=halfWidth+.56;
    const at=(u,v)=>[x+a*u-b*v,z+b*u+a*v];
    const mouth=[at(-w,-depth),at(-halfWidth,.86),at(halfWidth,.86),at(w,-depth)];
    const r=w+depth;
    for(let i=floor((x-r)/32);i<=floor((x+r)/32);i++)for(let j=floor((z-r)/32);j<=floor((z+r)/32);j++){
      const bin=bins.get(i*65536+j);
      if(!bin)continue;
      for(const tile of bin){
        if(tile.type!==(local?5:6)||tile.cutBy.length||tile.aprons?.at(-1)===mouth)continue;
        if(separate(mouth,tile.quad)||separate(tile.quad,mouth))continue;
        (tile.aprons??=[]).push(mouth);
      }
    }
  }
  function clearVerge(x,z,margin=0){
    const key=floor(x/32)*65536+floor(z/32);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const list=verges.get(key+i*65536+j);
      if(list)for(const p of list)
        if((x-p.x)**2+(z-p.z)**2<=(p.halfWidth+margin)**2)return false;
    }
    return true;
  }
  function add(road,quad,type,prev){
    const x0=min(quad[0][0],quad[1][0],quad[2][0],quad[3][0]),x1=max(quad[0][0],quad[1][0],quad[2][0],quad[3][0]);
    const z0=min(quad[0][1],quad[1][1],quad[2][1],quad[3][1]),z1=max(quad[0][1],quad[1][1],quad[2][1],quad[3][1]);
    const tile={road,quad,type,x0,x1,z0,z1,id:tiles.length,prev,next:null,cutBy:[],checked:-1};
    if(prev)prev.next=tile;
    tiles.push(tile);
    for(let x=floor(x0/32);x<=floor(x1/32);x++)for(let z=floor(z0/32);z<=floor(z1/32);z++){
      const key=x*65536+z;
      if(!bins.has(key))bins.set(key,[]);
      const bin=bins.get(key);
      for(const other of bin){
        if(other===prev||other.checked===tile.id||other.x1<x0||other.x0>x1||other.z1<z0||other.z0>z1)continue;
        other.checked=tile.id;
        if(separate(quad,other.quad)||separate(other.quad,quad))continue;
        tile.cutBy.push(other);other.cutBy.push(tile);
      }
      bin.push(tile);
    }
    if(type===6&&x1>2580&&z0<1930&&z1>-265){
      for(const [x,z,dx,dz,w] of junctions){
        if(x<x0-16||x>x1+16||z<z0-16||z>z1+16)continue;
        const pt=(a,b)=>[x+dx*a+dz*b,z+dz*a-dx*b];
        for(const [from,to,id] of [[0,15,-1],[-11,0,Infinity]]){
          const patch=[pt(-w,from),pt(w,from),pt(w,to),pt(-w,to)];
          if(!separate(patch,quad)&&!separate(quad,patch))tile.cutBy.push({id,quad:patch});
        }
      }
    }
    return tile;
  }
  function turningHead(road,pair,first,big){
    const [a,b]=first?[pair[1],pair[0]]:pair;
    const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
    const width=abs(a[2]),dx=(b[1]-a[1])/(2*width),dz=(a[0]-b[0])/(2*width);
    const pt=(u,v)=>[x+dx*v-dz*u,z+dz*v+dx*u,u,v];
    const profile=big?[[3,11],[10,11],[12,10.6],[14,8.6],[15,6]]:[[3,6.8],[6,6.8],[8.5,5.6],[10,3.3]];
    let before=[pt(-width,0),pt(width,0)],prev=null;
    for(const [d,w] of profile){
      const next=[pt(-w,d),pt(w,d)];
      prev=add(road,[...before,next[1],next[0]],big?5.46:5.4,prev);
      before=next;
    }
    turns.push({x,z,dx,dz,pt,big});
  }
  function survey(road,curve,local=lanes.includes(road)){
    const path=tracks.includes(road),type=path?4.75:local?5:6;
    const length=curve.getLength(),steps=ceil(length/11);
    const p=new T.Vector3(),t=new T.Vector3();
    let previous=null,prev=null,hidden=false,approach;
    for(let j=0;j<=steps;j++){
      // Both samples use the same arc-length lookup on the surveyed spline.
      const parameter=curve.getUtoTmapping(j/steps);
      curve.getPoint(parameter,p);curve.getTangent(parameter,t);
      const distance=j*length/steps;
      const ramp=road===highways[0]?length-distance:road===highways[1]?distance:Infinity;
      if(ramp<.001)t.set(-1500,0,-1100).normalize();
      const end=j===0?road[0]:j===steps?road.at(-1):null;
      if(end){
        const tangent=seams.get(end);
        if(tangent)t.set(tangent[0],0,tangent[1]);
        if(!local){
          const q=routes.find(r=>r.line.at(-1).x===end[0]&&r.line.at(-1).z===end[1])?.line.at(-1);
          if(q){approach=q;t.set(j?-q.dx:q.dx,0,j?-q.dz:q.dz)}
        }
      }
      const apron=road===roads[2]?length-distance:Infinity;
      const farm=road===highways[2]?length-distance:Infinity;
      if(apron<.001){p.set(2529,0,1150);t.set(-1,0,0)}
      if(road===lanes[61]&&j===steps)t.set(54,0,90).normalize();
      const width=path?2.6:local?4.63:9.63+2.82*max(0,1-ramp/86)
        -5.13*max(0,1-apron/34)-7.03*max(0,1-farm/53);
      const edge=s=>[p.x-t.z*s*width,p.z+t.x*s*width,s*width,ramp<Infinity?ramp:distance];
      const pair=[edge(-1),edge(1)];
      const under=crosswindReserved(p.x,p.z,width);
      if(!local&&under!==hidden&&j)portals.push({pair:under?previous:pair,side:under?1:-1});
      if(!under&&previous){
        prev=add(road,[previous[0],previous[1],pair[1],pair[0]],
          min(ramp,previous[0][3])<86&&ramp<Infinity?6.36:farm<53?5.4:type,prev);
        if(approach){prev.approach=approach;approach=null}
      }
      if(end&&(lookouts.has(end)||courts.has(end)))turningHead(road,pair,!j,lookouts.has(end));
      if(under)prev=null;
      previous=under?null:pair;hidden=under;
    }
  }
  function emit(callback){
    for(const tile of tiles){
      const {quad,type,cutBy}=tile;
      if(tile.approach){
        // Match the two shoulder seams and centre crown on the last
        // highway panel, before projecting the local road onto terrain.
        const [a,b,c,d]=quad;
        const edge=(p,q,u)=>p.map((v,i)=>v+(q[i]-v)*(u+9.63)/19.26);
        let left=a,right=d;
        for(const u of [-6,0,6,9.63]){
          const above=edge(a,b,u),below=edge(d,c,u);
          callback([left,above,below,right],type,tile);
          left=above;right=below;
        }
        continue;
      }else if(!cutBy.length){
        const ahead=crosswalk(tile.next),behind=crosswalk(tile.prev);
        if((ahead||behind)&&(type===5||type===6)){
          const at=quad[ahead?2:0][3];
          callback(quad.map(([x,z,u,v])=>[x,z,ahead?u:-u,abs(v-at)]),type+.18,tile);
        }else if(tile.aprons){
          let pieces=[quad];
          for(const aperture of tile.aprons){
            const next=[];
            for(const poly of pieces){
              const inside=cut(poly,aperture,next);
              if(inside&&hasArea(inside))callback(inside,5.4,tile);
            }
            pieces=next;
          }
          for(const poly of pieces)if(hasArea(poly))callback(poly,type,tile);
        }else callback(quad,type,tile);
        continue;
      }
      // Subtract lower IDs first. At a three-way overlap those pieces
      // already belong to an earlier street and must not be filled again.
      let pieces=[quad];
      for(const other of cutBy.sort((a,b)=>a.id-b.id)){
        const next=[];
        for(const poly of pieces){
          const inside=cut(poly,other.quad,next);
          if(inside&&tile.id<other.id&&hasArea(inside))callback(inside,5.4,tile);
        }
        pieces=next;
      }
      for(const poly of pieces)if(hasArea(poly))callback(poly,type,tile);
    }
  }
  function obstructed(x,z,road){
    const bin=bins.get(floor(x/32)*65536+floor(z/32));
    return bin?.some(({road:line,quad})=>road!==line&&quad.every(([a,b],j)=>{
      const [u,v]=quad[(j+1)%4];
      return (v-b)*(x-a)>=(u-a)*(z-b);
    }));
  }
  return {survey,emit,portals,turns,tiles,obstructed,markDriveway,clearVerge};
}

// Never mark pedestrian crossings for dirt tracks or two contiguous
// lengths of the same road. Slip roads supply their own merge paint.
function crosswalk(tile){
  return tile?.cutBy.length&&tile.cutBy.some(other=>other.type>=5&&other.road!==tile.road);
}

// Existing district finishes share the weather uniforms and distance fade.
const enamel=7,reflector=9,concrete=13;

// Give-way signs stand on the inbound right verge of a side road where
// its lane meets a larger street. Faces share the close street batch.
function yieldSign(tile,plan,ground,layers){
  const ahead=crosswalk(tile.next);
  const junction=ahead?tile.next:tile.prev;
  if(!junction?.cutBy.length||!junction.cutBy.some(other=>other.type===6))return;
  const a=tile.quad[ahead?2:0],b=tile.quad[ahead?1:3];
  const dx=b[0]-a[0],dz=b[1]-a[1],len=hypot(dx,dz);
  if(len<6)return;
  const u=dx/len,v=dz/len,x=a[0]+u*4.58-v*.69,z=a[1]+v*4.58+u*.69;
  if(!plan.clearVerge(x,z,.83)||plan.obstructed(x,z,tile.road))return;
  const g=layers(x,z)[2],y=ground(x,z);
  const P=(w,h,d)=>[x+w*v+u*d,y+h,z-w*u+v*d];
  g.face(0x6e7777,[P(-.054,-.16,0),P(.054,-.16,0),P(.054,3.19,0),P(-.054,3.19,0)]);
  g.face(0x889091,[P(0,-.16,-.054),P(0,-.16,.054),P(0,3.19,.054),P(0,3.19,-.054)]);
  const plate=(d,w,h,t,color)=>g.face(color,[P(-w,h,d),P(w,h,d),P(0,t,d)],d>0?enamel:0);
  plate(-.06,.585,3.27,2.25,0x828784);
  plate(.06,.585,3.27,2.25,0xaf2e23);
  plate(.084,.39,3.15,2.47,0xf2ead5);
  // Rolled perimeter, rear channel clamps and the breakaway post sleeve.
  const rim=[[-.585,3.27],[.585,3.27],[0,2.25]];
  rim.forEach(([w,h],i)=>{
    const [s,t]=rim[(i+1)%3];
    g.face(0xb8b8aa,[P(w,h,-.06),P(s,t,-.06),P(s,t,.06),P(w,h,.06)]);
  });
  for(const h of [2.68,3.03])
    g.face(0x535e61,[P(-.19,h,-.067),P(.19,h,-.067),P(.19,h+.075,-.067),P(-.19,h+.075,-.067)]);
  g.solid(P,0,-.14,0,.16,.48,.16,0x525b5c);
}

function roadsideStops(plan,ground,layers){
  for(const {x,z,pt,big} of plan.turns){
    const [,yard,near]=layers(x,z);
    const point=(u,y,d)=>{
      const [a,b]=pt(u,d);
      return [a,ground(a,b)+y,b];
    };
    // Timber guardrails at the outer rim, with reflective end strips.
    const r=big?2.8:1.46,v=big?14.76:9.73;
    for(let j=-2;j<=2;j++){
      const u=r*j;
      yard.solid(point,u,-.15,v,.22,1.26,.22,0x615447);
      near.solid(point,u,.91,v,.234,.122,.234,0xe9cd8c,reflector);
      if(j<2)yard.solid(point,u+r*.5,.645,v-.13,r,.18,.15,0x86705b);
    }
    if(!big)continue;
    for(let j=-2;j<2;j++){
      const u=2.84*(j+.5);
      near.solid(point,u,.145,13.17,1.87,.2,.29,0xada99c,concrete,0xc1bcac,0,concrete);
      for(const k of [-1,1])near.solid(point,u+k*.62,.34,13.17,.27,.017,.29,0xe1c266,reflector,0xe1c266,0,reflector);
    }
    // A single blue parking sign by the inbound shoulder.
    near.solid(point,10.27,-.23,4,.096,3.69,.096,0x7c868b);
    near.solid(point,10.27,2.19,4,.96,1.26,.1,0x24567e,enamel);
    for(const [u,y,w,h] of [[-.21,2.41,.13,.8],[.03,3.08,.37,.13],[.03,2.71,.37,.13],[.21,2.8,.13,.33]])
      near.solid(point,10.27+u,y,3.935,w,h,.034,0xe6e3d7,reflector);
  }
}

// Lower folds collect road salt first. Use a small set of baked finishes
// across adjoining panels so the whole rail needn't sample a texture.
const railFinishes=[
  [0x757e80,0xbec2bc,0x747c7d,0xa8adaa,0xd6d4c7,0x555a5a],
  [0x666e70,0xaab1ae,0x636a6b,0x989e9b,0xc6c9c0,0x504e48],
  [0x7d6856,0xa79c8d,0x756453,0x9b978c,0xbdbbb0,0x634d41],
  [0x798388,0xc2c9cc,0x7b8587,0xacb7b7,0xdadbd6,0x535e60]
];

// Cut-and-cover entrances keep the airport strip clear. Traffic disappears
// inside the portal, which has two concrete wing walls and a lit lintel.
export function streetFurniture(plan,ground,layers,register){
  roadsideStops(plan,ground,layers);
  for(const {pair:[a,b],side} of plan.portals){
    const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,y=ground(x,z);
    const dx=side*(b[0]-a[0])/19.26,dz=side*(b[1]-a[1])/19.26;
    const P=(u,h,v)=>[x+u*dx+v*dz,y+h,z+u*dz-v*dx];
    const [g,near]=layers(x,z);
    const finish=track(register(x,z,19,8,y+6.74,0,dx,dz),y-2,'tunnel',[g,near]);
    // Carry the road and curb into the shade before fading the paint.
    // The first recessed arch shares its exact lip with the street mesh.
    g.solid(P,0,-1,6.56,16,6.4,.86,0x0d0f13);
    g.face(0x353638,[P(-7,.15,0),P(7,.15,0),P(7,.15,6.14),P(-7,.15,6.14)],concrete);
    for(const k of [-1,1]){
      for(const [j,col] of [0xccccbf,0x8b8a82,0x535559].entries()){
        const strip=(u,h,d)=>P(k*u,h,2*j+d);
        near.face(col,[strip(4.64,.17,0),strip(4.84,.17,0),strip(4.84,.17,2),strip(4.64,.17,2)]);
        near.face(col,[strip(6.1,.17,0),strip(6.1,.42,0),strip(6.1,.42,2),strip(6.1,.17,2)],concrete,.25);
        near.face(col,[strip(6.1,.42,0),strip(6.9,.42,0),strip(6.9,.42,2),strip(6.1,.42,2)],concrete,.25);
      }
      near.face(0x32373a,[P(k*6.88,.41,0),P(k*6.88,5.38,0),P(k*6.88,5.38,6.14),P(k*6.88,.41,6.14)],concrete);
      for(const d of [1.7,4.3]){
        near.solid(P,k*6.81,.41,d,.21,4.29,.18,0x474d52);
        near.solid(P,k*6.36,4.7,d,1.12,.25,.18,0x585f63);
        near.solid(P,k*6.69,1.02,d,.14,.21,.16,0xd1994e,10);
      }
    }
    g.solid(P,0,5.4,3,19.2,1.1,8.2,0x888983,concrete);
    g.solid(P,0,6.5,3,18.9,.24,8,0x606949);
    // Coping, drip groove and construction joints across the headwall.
    near.solid(P,0,6.28,-1.14,19.2,.22,.28,0xb0ada1);
    near.solid(P,0,6.19,-1.11,19.2,.09,.08,0x494b46);
    for(let j=-3;j<=3;j++){
      const m=j*2.4;
      near.face(0x525551,[P(m,5.4,-1.11),P(m+.05,5.4,-1.11),P(m+.05,6.19,-1.11),P(m,6.19,-1.11)]);
    }
    for(const k of [-1,1]){
      g.solid(P,k*8,-2,3,2.2,7.5,8,0x90918c,concrete);
      g.face(0x777a75,[P(k*8.6,-.65,-14),P(k*8.6,-.65,0),P(k*8.6,5.8,0)],concrete);
      // Recessed strip lights hang from the slab on paired brackets.
      const lamp=k*3.5;
      near.solid(P,lamp,5.03,.54,4,.14,.38,0x44494a);
      for(const end of [-1,1])near.solid(P,lamp+end*1.63,5.17,.54,.12,.24,.19,0x676a67);
      near.solid(P,lamp,4.84,.54,3.8,.19,.2,0xffda89,10);
      // The stripes slope down towards the carriageway.
      near.solid(P,k*7.98,.55,-1.1,.51,4.64,.22,0xc88e33,reflector);
      for(let j=1;j<=4;j++)near.face(0x343436,[P(k*7.725,j,-1.22),P(k*8.235,j+.41,-1.22),
        P(k*8.235,j+.86,-1.22),P(k*7.725,j+.45,-1.22)]);
      // Cap the sloping wing, with a scupper and grate at its foot.
      const lip=(w,h,v)=>P(k*(8.6+w),h,v);
      near.face(0xb3b0a6,[lip(-.22,-.65,-14),lip(.22,-.65,-14),lip(.22,5.8,0),lip(-.22,5.8,0)],concrete,.25);
      near.solid(P,k*8.43,-.48,-6,.42,.72,10,0x888a82);
      near.solid(P,k*8.19,.045,-3,.1,.18,1.32,0x252a2a);
      for(let j=-2;j<=2;j++)near.solid(P,k*8.13,.045,-3+j*.23,.04,.18,.044,0x92958c);
    }
    finish();
  }
  // A shared point on each station keeps the folded rail continuous on
  // tight bends. Check beyond the graded shoulder to find the cliff edge.
  for(const tile of plan.tiles){
    if(tile.type===5&&!tile.cutBy.length)yieldSign(tile,plan,ground,layers);
    if(tile.type<6||tile.cutBy.length)continue;
    for(const i of [0,1]){
      const a=tile.quad[i],b=tile.quad[3-i],dx=b[0]-a[0],dz=b[1]-a[1],l=hypot(dx,dz);
      if(l<1)continue;
      const u=(i?1:-1)*(-dz/l),v=(i?1:-1)*dx/l;
      const y=ground(a[0],a[1]),far=ground(a[0]+u*42,a[1]+v*42);
      if(y-far<8.5&&tile.type!==6.36)continue;
      if(!plan.clearVerge(a[0]+dx*.5,a[1]+dz*.5,l*.5+.4))continue;
      const wall=layers(a[0],a[1])[1];
      const point=(q,r)=>{
        const d=tile.type===6.36?.36+.49*min(1,q[3]/86):.85;
        const x=q[0]+(r[0]-q[0])*d/(2*abs(q[2])),z=q[1]+(r[1]-q[1])*d/(2*abs(q[2]));
        return [x,ground(x,z),z];
      };
      const A=point(a,tile.quad[1-i]),B=point(b,tile.quad[2+i]);
      const rail=(t,h,d=0,w=0)=>[A[0]+(B[0]-A[0])*t+d*u+dx*w/l,
        A[1]+(B[1]-A[1])*t+h,A[2]+(B[2]-A[2])*t+d*v+dz*w/l];
      // Two pressed ribs with a recessed centre web. Leave the flange on
      // the outside so the corrugation never narrows the driving lane.
      const age=Math.imul(floor(a[3]/34)+i*127,0x9e3779b1)>>>29;
      const finish=railFinishes[age<4?0:age<6?1:age===6?2:3];
      let left=rail(0,.68,.08),right=rail(1,.68,.08);
      const fold=(h,d,c)=>{
        const l=rail(0,h,d),r=rail(1,h,d);
        wall.face(c,[left,right,r,l]);
        left=l;right=r;
      };
      fold(.75,0,finish[0]);
      fold(.835,.065,finish[1]);
      fold(.92,0,finish[2]);
      fold(.99,0,finish[3]);
      fold(.99,.18,finish[4]);
      for(const t of [0,.5]){
        wall.face(0x454d4d,[rail(t,.79,.03,-.085),rail(t,.79,.03,.085),rail(t,.88,.03,.085),rail(t,.88,.03,-.085)]);
        wall.face(0xb8bab1,[rail(t,1.04,.04,-.09),rail(t,1.04,.04,.09),rail(t,1.04,.19,.09),rail(t,1.04,.19,-.09)]);
        wall.face(finish[5],[rail(t,-.22,.11,-.09),rail(t,-.22,.11,.09),rail(t,1.04,.11,.09),rail(t,1.04,.11,-.09)]);
        wall.face(0x737676,[rail(t,-.22,.04),rail(t,-.22,.19),rail(t,1.04,.19),rail(t,1.04,.04)]);
      }
      if(tile.id%3===0){
        wall.face(0x373e40,[rail(.5,.705,-.01,-.31),rail(.5,.705,-.01,.31),rail(.5,.975,-.01,.31),rail(.5,.975,-.01,-.31)]);
        wall.face(0xe7b741,[rail(.5,.73,-.025,-.28),rail(.5,.73,-.025,.28),
          rail(.5,.95,-.025,.28),rail(.5,.95,-.025,-.28)],reflector);
      }
    }
  }
}
