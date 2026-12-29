import {airport,carrier} from './airfields.js';
import {cities} from './skyline-plan.js';
import {landmarks} from './landmarks.js';
import {hamletLayout} from './roadside.js';
import {routes} from './regional-roads.js';
import {regionStarts} from './region-starts.js';
import {lighthouseSites,windSites} from './vessels.js';
import {portX,portZ} from './port-site.js';
import {along,length} from './pass.js';
import {crossingSpecs} from './crossings.js';

function center(points){
  let x=0,z=0;
  for(const [u,v] of points){x+=u;z+=v}
  return {x:x/points.length,z:z/points.length};
}

// Survey metres, with north towards -Z. maxStep limits fine detail to a
// useful scale in metres per CSS pixel. The chart resolves label collisions.
export function chartPlaces(){
  const places=[];
  function add(kind,name,{x,z},maxStep=52){
    const id=name.toLowerCase().replaceAll(' ','-');
    places.push({id,name,x,z,kind,maxStep});
  }
  add('airfield','North Coast',airport,Infinity);
  add('carrier','Carrier 72',carrier,Infinity);
  for(const city of cities)add('city',city.name,city,Infinity);
  for(const site of landmarks){
    const kind=site.type==='city'||site.type==='marina'?'town':site.type==='bridge'?'bridge':'landmark';
    add(kind,site.name,site,kind==='town'?86:52);
  }
  // The access roads are sampled at uniform intervals. Weight by street
  // length so outlying branches do not pull a village pin off its center.
  for(const {name,curves} of hamletLayout()){
    add('town',name.replace(/\b[a-z]/g,s=>s.toUpperCase()),center(curves.flatMap(c=>c.points)),72);
  }
  // The three broad climate zones survive even the smallest world view.
  for(const {name,focus} of regionStarts)if(focus){
    const major=['Palm Isles','Redrock Canyon','Frost Crown'].includes(name);
    add('region',name,{x:focus[0],z:focus[1]},major?Infinity:225);
  }
  add('region','Glacier Pass',along(length/2),225);
  add('region','Island Sound',{x:-21700,z:-9250},225);
  add('region','South Channel',{x:carrier.x,z:20800},195);
  add('region','Lume Strait',{x:-25100,z:14700},160);
  add('region','Haldor Range',{x:6800,z:-5000});
  add('region','Sable Sound',{x:-26925,z:-22350});
  add('region','Plateau Delta',{x:46275,z:21275},160);
  add('region','Northern Glacial Inlet',{x:32475,z:-42750});
  add('region','Eastern Glacial Inlet',{x:37175,z:-33875});

  add('port','Summit Ferry',{x:portX,z:portZ},175);
  add('port','Container Port',{x:1000,z:1250});
  add('landmark','North Headland Listening Post',{x:-10100,z:-11650});
  const lights=['Lighthouse Point','Old Quay Light','Skala Light','North Channel Light'];
  lighthouseSites.forEach(([x,z],i)=>add('beacon',lights[i],{x,z}));
  add('wind','Island Sound Wind Farm',center(windSites.filter(([,z])=>z<0)));
  add('wind','South Channel Wind Farm',center(windSites.filter(([,z])=>z>0)));
  for(const {station,kind} of crossingSpecs){
    if(kind==='bridge')add('bridge','Glacier Pass Bridge',along(station));
    else add('landmark','Glacier Pass Power Lines',along(station));
  }
  add('landmark','West Spillway',along(10800),32);
  add('landmark','East Spillway',along(24470),32);

  // Number the highway spans along the same centerline as the bridge decks.
  for(const {name,line,bridges} of routes){
    add('road',name,line[Math.floor(line.length/2)],32);
    for(const [i,[a,b]] of bridges.entries()){
      const span=name+' Viaduct'+(bridges.length>1?' '+(i+1):'');
      add('bridge',span,line[Math.round((a+b)/2)],line[b].s-line[a].s>1000?24:5);
    }
  }

  // Local districts in settlements.js are bounded by road junctions.
  // Pin each district to a street or a croft inside the corresponding zone.
  for(const [name,x,z] of [
    ['West Shelf',-1408,475],['North Channel',1826,-8775],['Ridge Road',618,-4298],
    ['East Terrace',2713,-1141],['East Landing',2777,1033],['South Point',1540,2073],
    ['Harbour Heights',2221,2315],['Port Road',1250,350],['High Pastures',1975,-2768],
    ['Westbank',764,-1800],['West Ridge',930,-2270],['Market Bend',1345,-2223],
    ['Vesterport Heights',2260,4650],['South Crofts',2300,6160],['South Headland',2750,7550],
    ['East Foothills',3550,-6950],['Airport Quarter',2800,120],['Airport Bypass',2930,910],
    ['Harbor Siding',1003,1435],['Sable River Service Road',-25000,-28200]
  ])add('landmark',name,{x,z},8);
  return places;
}
