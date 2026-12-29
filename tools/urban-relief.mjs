// Bake pre-grading terrain suitability since cities must be identical in
// offline map views, the multiplayer simulation and the browser renderer.
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {cities,cityPlan} from '../dist/skyline-plan.js';
const raw=gunzipSync(readFileSync(new URL('../dist/fjord.bin',import.meta.url)));
const height=new Int16Array(4096*4096);
let k=0;
for(let z=0;z<4096;z++){
  let d=0;
  for(let i=z*4096;i<(z+1)*4096;i++){
    let code=raw[k++];
    if(code===255){code=raw.readUInt16LE(k);k+=2}
    d+=(code>>>1)^-(code&1);
    height[i]=d+(height[i-4096]??0);
  }
}
function terraces(city){
  const rows=[];
  for(let z=-2300;z<=2300;z+=100){
    let row='';
    for(let x=-2300;x<=2300;x+=100){
      const i=1608+(city.x+x)/25+4096*(2448+(city.z+z)/25);
      let lo=Infinity,hi=-Infinity,wet=0;
      for(let j=-2;j<=2;j++)for(let u=-2;u<=2;u++){
        const sample=height[i+j*4096+u];
        lo=Math.min(lo,sample);hi=Math.max(hi,sample);
        if(sample<0)wet++;
      }
      // Each character stores a hectare. Prefer gentle benches near town
      // grade. Reserve steeper headlands and wet ground for woods.
      const rise=Math.abs(height[i]-city.y);
      const resistance=(hi-lo)/58+rise/360+.19*wet;
      row+=Math.min(15,Math.floor(resistance*11)).toString(16);
    }
    rows.push(row);
  }
  return rows;
}
const rows=cities.map(terraces);
const data='// Pre-grading terrain costs. Regenerate with node tools/urban-relief.mjs.\nexport const terraces='+JSON.stringify(rows,null,2)+';\n';
const out=new URL('../dist/city-terraces.js',import.meta.url);
if(process.argv.includes('--check')){
  if(readFileSync(out,'utf8')!==data)throw new Error('Regenerate the city survey with node tools/urban-relief.mjs');
  // The finished terrain alone cannot catch a road that has pushed an
  // entire bay out to sea. Check physical addresses on the original DEM.
  for(const city of cities){
    const {roads,lots}=cityPlan(city);
    const dry=(x,z,kind)=>{
      const y=height[Math.round(x/25)+1608+4096*(Math.round(z/25)+2448)];
      if(!(y>=0))throw new Error(city.name+' '+kind+' in water before grading at '+x+', '+z);
    };
    for(const lot of lots)dry(lot.x,lot.z,'lot');
    for(const {line} of roads)for(let k=1;k<line.length;k++){
      const [a,b]=line[k-1],[x,z]=line[k];
      const samples=Math.ceil(Math.hypot(x-a,z-b)/4);
      for(let j=0;j<=samples;j++)dry(city.x+a+(x-a)*j/samples,city.z+b+(z-b)*j/samples,'street');
    }
  }
}else writeFileSync(out,data);
