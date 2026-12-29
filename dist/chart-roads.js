import {roads,lanes,tracks,roadCurve,belowRunway} from './roads.js';
import {expressway} from './gateway.js';
import {span,marinaRoad} from './landmarks.js';
import {routes} from './regional-roads.js';
import {hamletLayout} from './roadside.js';
import {cities,cityPlan,districtRadius} from './skyline-plan.js';
import {crossingSpecs,crossingLayout} from './crossings.js';
import {pierRows} from './vessels.js';
import {portX,portZ} from './port-site.js';

// Follow the same splines and tunnel mouths as the coastal pavement. Keep
// the survey in metres so a drag, resize or zoom never rebuilds the curves.
const streets=new WeakMap();
const coastalLanes=[...lanes,marinaRoad];
const viaducts=routes.flatMap(({path,spans})=>spans.map(([a,b])=>path.slice(a,b+1)));
const levee=[[-25000,-27800],[-25000,-28786]]; // Sable River service road
function survey(road,width){
  if(streets.has(road))return streets.get(road);
  const curve=roadCurve(road),parts=[],spacing=road===marinaRoad?3.8:11;
  let line;
  for(const {x,z} of curve.getSpacedPoints(Math.ceil(curve.getLength()/spacing))){
    if(belowRunway(x,z,width)){line=null;continue}
    if(!line)parts.push(line=[]);
    line.push([x,z]);
  }
  streets.set(road,parts);
  return parts;
}

export function drawChartRoads(c,at,step,w,h){
  const [u,v]=at(0,0);
  const west=(-u-6)*step,east=(w-u+6)*step,north=(-v-6)*step,south=(h-v+6)*step;
  const visible=(x,z,r)=>x+r>=west&&x-r<=east&&z+r>=north&&z-r<=south;
  c.save();c.translate(u,v);c.scale(1/step,1/step);
  c.lineCap='round';c.lineJoin='round';c.setLineDash([]);

  // Cull whole segments rather than vertices. A bridge can cover the
  // viewport with both of its abutments well off screen. Merge stations
  // closer than half a pixel at overview scales, retaining both endpoints.
  function trace(path,dx=0,dz=0){
    let x=path[0][0]+dx,z=path[0][1]+dz,drawing=false;
    for(let i=1;i<path.length;i++){
      const a=path[i][0]+dx,b=path[i][1]+dz;
      if(i<path.length-1&&(x-a)**2+(z-b)**2<step*step*.25)continue;
      const show=!(x<west&&a<west||x>east&&a>east||z<north&&b<north||z>south&&b>south);
      if(show){
        if(!drawing)c.moveTo(x,z);
        c.lineTo(a,b);
      }
      drawing=show;x=a;z=b;
    }
  }
  function stroke(color,width,edge=0){
    if(edge){c.strokeStyle='#14242aaa';c.lineWidth=(width+edge)*step;c.stroke()}
    c.strokeStyle=color;c.lineWidth=width*step;c.stroke();
  }

  const coast=visible(500,-1400,9200);
  if(step<14){
    // Actual quay decks extend into the water beyond the terrain mesh.
    c.fillStyle='#bcc0b6';
    if(visible(1000,1260,200)){
      c.fillRect(999,1070,72,380);
      for(const z of pierRows)c.fillRect(862,z-11,150,22);
      c.beginPath();c.moveTo(1003,1085);c.lineTo(1003,1435);
      c.setLineDash([4*step,3*step]);stroke('#374248',1);c.setLineDash([]);
    }
    if(visible(portX,portZ,100)){
      c.fillRect(portX-50,portZ-50,100,93);
      c.fillRect(portX+50,portZ-12,50,24);
    }
    // City lot centres are absolute, while street lines are town-local.
    c.beginPath();
    for(const city of cities)if(visible(city.x,city.z,districtRadius)){
      for(const {x,z,dx=1,dz=0,w,d} of cityPlan(city).lots){
        if(!visible(x,z,w+d)||Math.min(w,d)<step*1.5)continue;
        const a=dx*w/2,b=dz*w/2,e=-dz*d/2,f=dx*d/2;
        c.moveTo(x-a-e,z-b-f);c.lineTo(x+a-e,z+b-f);
        c.lineTo(x+a+e,z+b+f);c.lineTo(x-a+e,z-b+f);c.closePath();
      }
    }
    c.fillStyle='#26374191';c.fill();
    if(step<5)stroke('#ebe6d976',.75);
  }

  // Batch by road class so junctions stay open. Minor streets and dirt
  // tracks drop away before their spacing falls below a few CSS pixels.
  if(step<32){
    c.beginPath();trace(levee);
    if(coast)for(const road of coastalLanes){
      const track=tracks.includes(road);
      if(track&&step>=12)continue;
      for(const part of survey(road,track?2.6:4.63))trace(part);
    }
    for(const {curves} of hamletLayout())for(const {points,gates} of curves){
      trace(points);
      for(const {p,start} of gates)trace([[p.x,p.z],points.at(start?0:-1)]);
    }
    for(const city of cities)if(visible(city.x,city.z,districtRadius)){
      for(const {line,width} of cityPlan(city).roads)if(width<8)trace(line,city.x,city.z);
    }
    stroke('#e3e1d0bd',Math.max(.8,Math.min(3,8/step)),step<16?1.2:0);
  }
  if(step<110){
    c.beginPath();
    for(const city of cities)if(visible(city.x,city.z,districtRadius)){
      for(const {line,width} of cityPlan(city).roads)if(width>=8)trace(line,city.x,city.z);
    }
    stroke('#eee7ce',Math.max(1,Math.min(5,16/step)),1.15);
  }
  c.beginPath();
  if(coast){
    for(const road of roads)if(road!==span)for(const part of survey(road,9.63))trace(part);
    for(const part of survey(expressway,12.5))trace(part);
  }
  for(const {path} of routes)trace(path);
  const width=Math.max(1,Math.min(1.6,105/step),Math.min(6,18/step));
  stroke('#f1d399',width,1.5);

  c.beginPath();trace(span);
  for(const bridge of viaducts)trace(bridge);
  stroke('#f8f2dc',width,2);
  if(step<42)for(const spec of crossingSpecs){
    const layout=crossingLayout(spec);
    if(!layout)continue;
    const {origin,right,spans}=layout;
    c.beginPath();trace(spans.map(s=>[origin.x+s*right.x,origin.z+s*right.z]));
    if(spec.kind==='bridge')stroke('#f8f2dc',width,2);
    else stroke('#eac398',1,1.5);
  }
  c.restore();
}
