import * as T from './three.module.js';
import {parkingReference,simplify} from './parking.js';

// Both the story wingman and the nearest online interceptor use the same
// neutral ramp paint, pilot and hardware. A local repaint or breakup never
// changes the already assembled formation.
const assembled=new WeakMap();
const size=2048,tiles=new Map([
  ['skin',[0,0,1280,384]],['fin',[1280,0,768,288]],
  ['lifting surfaces',[0,384,1024,1024]],['radome and nose',[1024,384,1024,704]],
  ['captive training store',[1024,1088,1024,256]],['tire and wheel',[0,1408,640,640]],
  ['helmet composite',[640,1408,768,384]],['panel markings',[640,1792,384,256]],
  ['heat-stained titanium',[1408,1408,512,512]],['belly and stores',[1024,1792,384,256]]
]);

export function retract(model){
  model.traverse(o=>{
    if(/^(landing gear wells|nose well door|nose gear|main gear |gear door )/.test(o.name))o.visible=false;
    if(o.name.startsWith('flaperon '))o.quaternion.identity();
  });
}

// The two opaque draws contain everything from tire rubber to polished
// titanium. Keep the original material response in two bytes per vertex.
function finish(shader){
  const varying='varying vec2 vFormationFinish;\n';
  shader.vertexShader='attribute vec2 formationFinish;\n'+varying+shader.vertexShader
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvFormationFinish=formationFinish;');
  shader.fragmentShader=varying+shader.fragmentShader
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=vFormationFinish.x;')
    .replace('#include <metalnessmap_fragment>','float metalnessFactor=vFormationFinish.y;');
}

// Preserve the original split normals on fasteners, inlet edges, nozzle
// petals and gear links. Only the flaperons change angle. The two poses
// share every vertex buffer and choose their own set of triangles.
function merge(parts,painted){
  let vertices=0,upCount=0,downCount=0;
  for(const {mesh,up,down} of parts){
    const {attributes,index}=mesh.geometry;
    vertices+=attributes.position.count;
    if(up)upCount+=index.count;
    if(down)downCount+=index.count;
  }
  const position=new T.BufferAttribute(new Float32Array(3*vertices),3);
  const normal=new T.BufferAttribute(new Float32Array(3*vertices),3);
  const color=new T.BufferAttribute(new Float32Array(3*vertices),3);
  const response=new T.BufferAttribute(new Uint8Array(2*vertices),2,true);
  // A 16-bit UV step is 1/32 pixel on this atlas.
  const uv=painted&&new T.BufferAttribute(new Uint16Array(2*vertices),2,true);
  const Index=vertices>=65535?Uint32Array:Uint16Array;
  const retracted=new Index(upCount),extended=new Index(downCount);
  const identity=new T.Matrix4(),white=new T.Color(),transform=new T.Matrix3();
  let base=0,a=0,b=0;
  for(const {mesh,matrix,up,down} of parts){
    const {attributes:g,index}=mesh.geometry,tint=mesh.material.color;
    const rough=Math.round(255*(mesh.material.roughness??.5));
    const metal=Math.round(255*(mesh.material.metalness??0));
    for(let i=2*base,end=i+2*g.position.count;i<end;i+=2){
      response.array[i]=rough;
      response.array[i+1]=metal;
    }
    // Most batches are already in airframe coordinates. Transform only
    // the moving parts, in place on their segment of the new arrays.
    const start=3*base,end=start+3*g.position.count;
    position.array.set(g.position.array,start);
    normal.array.set(g.normal.array,start);
    if(!matrix.equals(identity)){
      new T.BufferAttribute(position.array.subarray(start,end),3).applyMatrix4(matrix);
      new T.BufferAttribute(normal.array.subarray(start,end),3).applyNormalMatrix(transform.getNormalMatrix(matrix));
    }
    if(tint.equals(white))color.array.set(g.color.array,start);
    else for(let i=0;i<g.color.count;i++){
      color.setXYZ(base+i,g.color.getX(i)*tint.r,g.color.getY(i)*tint.g,g.color.getZ(i)*tint.b);
    }
    if(painted){
      const [x,y,w,h]=tiles.get(mesh.material.name);
      for(let i=0;i<g.position.count;i++){
        const u=T.MathUtils.clamp(g.uv.getX(i),0,1),v=T.MathUtils.clamp(g.uv.getY(i),0,1);
        uv.setXY(base+i,(x+4+u*(w-8))/size,1-(y+4+(1-v)*(h-8))/size);
      }
    }
    const ids=index.array;
    for(let i=0;i<ids.length;i++){
      if(up)retracted[a++]=ids[i]+base;
      if(down)extended[b++]=ids[i]+base;
    }
    base+=g.position.count;
  }
  function pose(index){
    const g=new T.BufferGeometry();
    g.setAttribute('position',position);
    g.setAttribute('normal',normal);
    g.setAttribute('color',color);
    g.setAttribute('formationFinish',response);
    if(uv){
      g.setAttribute('uv',uv);
      g.userData.keepPaint=true;
    }
    g.setIndex(new T.BufferAttribute(index,1));
    return g;
  }
  return [pose(retracted),pose(extended)];
}

export function formationJet(jet){
  const source=parkingReference(jet)??jet.group;
  if(assembled.has(source))return assembled.get(source);
  const model=source.clone();
  model.position.set(0,0,0);model.quaternion.identity();model.visible=true;
  model.traverse(o=>{
    if(o.name.endsWith('drop tank')||o.name==='afterburner'||o.isSprite)o.visible=false;
    if(o.name.startsWith('pilot '))o.visible=true;
  });
  model.updateMatrixWorld(true);
  const canvas=globalThis.document?.createElement('canvas');
  if(canvas)canvas.width=canvas.height=size;
  const ctx=canvas?.getContext('2d'),copied=new Set();
  const optics=[],extended=new Map(),cockpit=[];
  model.traverseVisible(o=>{
    if(!o.isMesh||!o.geometry.index||!o.geometry.attributes.color)return;
    const {name,map}=o.material;
    if(name==='canopy coating'||name==='mirrored polycarbonate visor'){
      const lens=o.geometry.clone().applyMatrix4(o.matrixWorld);
      optics.push({name,geometry:[lens,lens],material:o.material,renderOrder:o.renderOrder});
    }else if(/^(pilot |pressure stick|throttle grip)/.test(o.parent.name)&&!tiles.has(name)){
      // Hands and oxygen fittings are seen through the glass. Preserve the
      // helmet and visor separately, but collapse the sub-centimetre folds.
      cockpit.push(o);
      return;
    }else{
      extended.set(o,o.matrixWorld.clone());
      if(tiles.has(name)&&map&&ctx&&!copied.has(name)){
        const [x,y,w,h]=tiles.get(name);
        // Extend the edge texels through each gutter so mipmaps don't
        // pick up a black halo at the nose, wing roots or nozzle seams.
        const image=map.image,W=image.width,H=image.height;
        for(const [sx,sw,dx,dw] of [[0,1,x,4],[0,W,x+4,w-8],[W-1,1,x+w-4,4]]){
          ctx.drawImage(image,sx,0,sw,1,dx,y,dw,4);
          ctx.drawImage(image,sx,H-1,sw,1,dx,y+h-4,dw,4);
        }
        ctx.drawImage(image,0,0,1,H,x,y+4,4,h-8);
        ctx.drawImage(image,W-1,0,1,H,x+w-4,y+4,4,h-8);
        ctx.drawImage(map.image,x+4,y+4,w-8,h-8);
        if(name==='fin'){
          ctx.fillStyle='#24465c';ctx.fillRect(x+4,y+29,w-8,8);
          ctx.fillStyle='#edb658';ctx.fillRect(x+4,y+35,w-8,2);
        }
        copied.add(name);
      }
    }
    o.visible=false;
  });
  const crew=simplify(model,.018);
  for(const o of cockpit)o.visible=false;
  for(const o of extended.keys())o.visible=true;
  retract(model);
  model.updateMatrixWorld(true);
  const skin=[],hardware=[];
  const add=(mesh,matrix,up,down)=>{
    const parts=tiles.has(mesh.material.name)?skin:hardware;
    parts.push({mesh,matrix,up,down});
  };
  model.traverseVisible(o=>{
    const matrix=extended.get(o);
    if(!matrix)return;
    const fixed=o.matrixWorld.equals(matrix);
    add(o,o.matrixWorld,true,fixed);
    if(fixed)extended.delete(o);
  });
  for(const [o,matrix] of extended)add(o,matrix,false,true);
  // The simplified crew contributes cloth, gloves and mask fittings.
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.74,metalness:.04,side:T.DoubleSide});
  add(new T.Mesh(crew,metal),new T.Matrix4(),true,true);
  const map=ctx?new T.CanvasTexture(canvas):null;
  if(map){map.colorSpace=T.SRGBColorSpace;map.anisotropy=4}
  const paint=new T.MeshStandardMaterial({
    map,bumpMap:map,bumpScale:.0018,vertexColors:true,roughness:.49,metalness:.27,side:T.DoubleSide
  });
  metal.onBeforeCompile=paint.onBeforeCompile=finish;
  const kit=[
    {name:'hardware',geometry:merge(hardware,false),material:metal},
    {name:'skin',geometry:merge(skin,true),material:paint},
    ...optics
  ];
  assembled.set(source,kit);
  return kit;
}

export function wingmate(jet){
  const kit=formationJet(jet),flight=new T.Group();
  flight.name='Kite · F-16C';
  for(const {name,geometry,material,renderOrder} of kit){
    const mesh=new T.Mesh(geometry[0],material);
    mesh.name=name;
    mesh.renderOrder=renderOrder??0;
    if(name==='skin')mesh.userData.distantMaterial=kit[0].material;
    flight.add(mesh);
  }
  flight.userData.pose=false;
  flight.userData.animate=(_,actor)=>{
    const extended=actor.gear>.5;
    if(flight.userData.pose===extended)return;
    flight.userData.pose=extended;
    const pose=Number(extended);
    for(let i=0;i<kit.length;i++)flight.children[i].geometry=kit[i].geometry[pose];
  };
  return flight;
}
