import * as T from './three.module.js';

// Each station draws a left and right quad per layer. Put the smallest
// particles last so a shorter index range skips their vertex work too.
export function washGeometry(capacity,fields,layers,vertices=[],indices=[]){
  const geo=new T.InstancedBufferGeometry();
  for(let layer=1;layer<=layers;layer++)for(const side of [-1,1]){
    const i=vertices.length/3,k=layer*side;
    vertices.push(-1,-1,k,1,-1,k,-1,1,k,1,1,k);
    indices.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setIndex(indices);
  for(const name of fields)
    geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));
  geo.instanceCount=0;
  return geo;
}

// A draw consumes these ranges. Coalesce outstanding writes if the camera
// skipped several draws, including when the circular buffer wraps around.
export function uploadStations(geo,fields,start,write){
  if(write===start)return;
  for(const field of fields){
    if(field.updateRanges.length>4){
      field.clearUpdateRanges();
      field.addUpdateRange(0,geo.instanceCount*4);
    }else if(write<start){
      field.addUpdateRange(start*4,(field.count-start)*4);
      if(write)field.addUpdateRange(0,write*4);
    }else field.addUpdateRange(start*4,(write-start)*4);
    field.needsUpdate=true;
  }
}
