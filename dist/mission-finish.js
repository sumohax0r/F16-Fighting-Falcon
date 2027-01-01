import * as T from './three.module.js';

// One linear, two-metre repeat for the cold-formed panels on aircraft and
// service vehicles. Channels carry the joint profile, coating variation,
// dirt caught at the seam and exposed primer. Construct on first use.
let stock;
export function sheetFinish(){
  if(stock)return stock;
  const n=512,pixels=new Uint8ClampedArray(n*n*4);
  let state=673;
  const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)>>>8)/16777216;
  const cloud=Float32Array.from({length:32*32},()=>random()-.5);
  function noise(x,y){
    const u=x|0,v=y|0,i=u&31,j=(u+1)&31,l=(v&31)*32,k=((v+1)&31)*32;
    return (1-y+v)*(cloud[i+l]*(1-x+u)+cloud[j+l]*(x-u))
      +(y-v)*(cloud[i+k]*(1-x+u)+cloud[j+k]*(x-u));
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4;
    // Stagger the splices and put slotted quarter-turn fasteners either
    // side of the lap. The strands of oxide start under individual heads.
    const u=((x+((y>>7)&1)*128+128)&255)-128,v=((y+64)&127)-64;
    const seam=Math.min(Math.abs(u),Math.abs(v));
    const a=Math.abs(u)-6,b=(y&31)-16;
    const d=a*a+b*b;
    const speck=random()-.5,grain=noise(x/16,y/4),fog=noise(x/64,y/32);
    const run=1-((x+8)&255)/256;
    const edge=Math.max(0,1-seam*.104);
    const stain=Math.max(0,1-Math.abs(b)*.35)*run**6;
    pixels[i]=d<2?198:d<7?52:seam===0?36:seam===1?165:128+grain*16+fog*12+speck*23;
    pixels[i+1]=126+speck*71+fog*105+grain*54+edge*24;
    pixels[i+2]=stain*(148+speck*56)+edge*(75+grain*72)+Math.max(0,grain+fog)*50;
    pixels[i+3]=d<2?142:d<7?0:edge*Math.max(0,grain+speck-.17)*240;
  }
  for(let i=0;i<930;i++){
    const x=random()*n|0,y=random()*n|0,length=1+random()**4*62,drift=.36*(random()-.5);
    for(let j=0;j<length;j++){
      const k=4*(((x+j)&511)+512*((y+Math.round(j*drift))&511));
      pixels[k]-=21;pixels[k+1]*=.64;pixels[k+3]+=32+random()*119;
    }
  }
  stock=new T.DataTexture(new Uint8Array(pixels.buffer),n,n);
  stock.name='Lap joints, quarter turns and primer';
  stock.wrapS=stock.wrapT=T.RepeatWrapping;
  stock.minFilter=T.LinearMipmapLinearFilter;stock.magFilter=T.LinearFilter;
  stock.generateMipmaps=true;stock.needsUpdate=true;
  return stock;
}

// Triplanar projection in model coordinates keeps cowls, tapered hulls,
// and rotating components free from UV stretching at sharp changes of rake.
// Ground vehicles also carry a finish code, independent of baked lighting.
export class PressedMetal extends T.MeshStandardMaterial{
  customProgramCacheKey(){return 'formed panels'}
  onBeforeCompile(shader){
    shader.uniforms.sheetTile={value:sheetFinish()};
    const varyings='varying vec3 vSheetPoint, vSheetNormal; varying float vFinishCode;\n';
    shader.vertexShader=varyings+`
      #ifdef GROUND_COAT
        attribute float finishCode;
      #endif
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vSheetPoint=position;
      vSheetNormal=normal;
      vFinishCode=0.;
      #ifdef GROUND_COAT
        vFinishCode=finishCode;
      #endif
    `);
    shader.fragmentShader=varyings+'uniform sampler2D sheetTile;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 nWeight=vSheetNormal*vSheetNormal;
        nWeight*=nWeight;
        nWeight/=max(dot(nWeight,vec3(1.)),.0001);
        vec3 qSheet=vSheetPoint*.5+vec3(.312,.218,.537);
        vec4 sheet=texture2D(sheetTile,qSheet.zy)*nWeight.x
                  +texture2D(sheetTile,qSheet.zx)*nWeight.y
                  +texture2D(sheetTile,qSheet.xy)*nWeight.z;
        float rubberCoat=max(0.,1.-abs(vFinishCode-1.));
        float bareMetal=max(0.,1.-abs(vFinishCode-2.));
        float glazing=max(0.,vFinishCode-2.);
        #ifdef USE_COLOR_ALPHA
          glazing=max(glazing,1.-smoothstep(.74,.97,vColor.a));
        #endif
        float painted=max(0.,1.-rubberCoat-bareMetal-glazing);
        float tone=sheet.g-.5;
        float lipHeight=sheet.r-.5;
        diffuseColor.rgb*=1.+painted*(.48*lipHeight+.175*tone-.28*sheet.b);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.43,.36),sheet.a*painted*.54);
        roughnessFactor+=painted*(tone*.38+sheet.b*.14-sheet.a*.31);
        #ifdef GROUND_COAT
          float roadDust=(1.-smoothstep(.13,1.78,vSheetPoint.y+.52*tone))*(1.-glazing);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.138,.07),roadDust*(.11+.2*sheet.b+.13*tone));
          roughnessFactor=mix(roughnessFactor,.37+.31*tone,bareMetal);
          roughnessFactor=mix(roughnessFactor,.86+.14*tone,rubberCoat);
        #endif
        roughnessFactor=mix(roughnessFactor,.165+.085*tone,glazing);
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor=mix(metalnessFactor,.64,bareMetal);
        metalnessFactor=mix(metalnessFactor,.31,glazing);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 crease=vec2(dFdx(lipHeight),dFdy(lipHeight));
        vec3 reliefNormal=vec3(crease,0.);
        normal=normalize(normal-(reliefNormal-normal*dot(normal,reliefNormal))*(painted*.26));
      `);
  }
}
