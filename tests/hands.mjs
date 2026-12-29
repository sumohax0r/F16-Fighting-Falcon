import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createInterior} from '../dist/interior.js';

const original=globalThis.document,ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>{})});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
let rig;
try{rig=createInterior(true)}
finally{if(original)globalThis.document=original;else delete globalThis.document}
const get=name=>rig.group.getObjectByName(name),vec=(...args)=>new T.Vector3(...args);
const left=get('Throttle gate • leather'),right=get('Right side stick • leather'),thumb=get('Right thumb • leather');

// Work in control-local millimetres, welding the animated thumb to the
// palm by position. The stitches and turned edges are separate overlays.
function checkSkin(meshes){
  const points=new Map(),adj=[],vertices=[];
  let root=0;
  for(const mesh of meshes){
    const g=mesh.geometry,ix=g.index.array,ids=[];
    for(let i=0;i<g.attributes.position.count;i++){
      const p=mesh.getVertexPosition(i,vec()),key=p.toArray().map(x=>Math.round(1000*x)).join(',');
      if(!points.has(key)){
        points.set(key,vertices.length);
        if(!vertices.length||p.z>vertices[root].z)root=vertices.length;
        vertices.push(p);adj.push(new Map());
      }
      ids.push(points.get(key));
    }
    for(let i=0;i<ix.length;i+=3)for(let j=0;j<3;j++){
      const a=ids[ix[i+j]],b=ids[ix[i+(j+1)%3]];
      adj[a].set(b,(adj[a].get(b)||0)+1);
    }
  }
  const connected=new Set([root]);
  let boundary=0;
  for(const a of connected)for(const [b,count] of adj[a]){
    connected.add(b);
    assert.equal(count,1,'duplicate or reversed face in glove skin');
    if(!adj[b].has(a)){
      boundary++;
      assert.ok(vertices[a].z>85&&vertices[b].z>85,'open edge outside the cuff');
    }
  }
  assert.ok(boundary>0);
  assert.ok([...connected].some(i=>meshes[0]===left?
    vertices[i].x>45&&vertices[i].y>225:vertices[i].x< -18&&vertices[i].y>130),
    'thumb is disconnected from the wrist');
}

test('palm, four fingers and thumb form one skin up to the cuff throughout release',()=>{
  checkSkin([left]);
  const m={id:0,shots:0};
  rig.update(0,{},m);m.shots++;
  for(let i=0;i<=4;i++){
    if(i)rig.update(1/30,{},m);
    checkSkin([right,thumb]);
  }
});

// Probe from inside the control, through the contact patch and out through
// the glove. Test the actual triangles, including both sides of the leather.
function crossings(mesh,ray){
  const ix=mesh.geometry.index.array,a=vec(),b=vec(),c=vec(),p=vec(),hits=[];
  for(let i=0;i<ix.length;i+=3){
    mesh.getVertexPosition(ix[i],a);mesh.getVertexPosition(ix[i+1],b);mesh.getVertexPosition(ix[i+2],c);
    if(ray.intersectTriangle(a,b,c,false,p))hits.push(ray.origin.distanceTo(p));
  }
  return hits;
}
function contact(glove,part,origin,direction){
  const ray=new T.Ray(origin,direction),skin=crossings(glove,ray),control=crossings(get(part),ray);
  assert.ok(skin.length>=2&&control.length,'ray missed a pad or control');
  const gap=Math.min(...skin)-Math.max(...control);
  assert.ok(Math.abs(gap)<1,part+' pad gap '+gap+' mm');
}

test('all ten resting pads meet the barrel, trigger, stick, paddle and hat switches',()=>{
  rig.update(0,{},{id:0});
  const x=vec(1,0,0),forward=vec(0,0,-1);
  for(const u of [14,-9,-31,-51])
    contact(left,'Throttle gate • rubber',vec(u,187,0),forward.clone().applyAxisAngle(x,.04));
  // Probe the ridged top switch and the lower hat in their own tilted frames.
  contact(left,'Throttle gate • rubber',vec(40,27,-13).applyAxisAngle(x,.04).add(vec(0,187,0)),
    vec(0,1,0).applyAxisAngle(x,.04));
  for(const [y,finish] of [[110,'paint'],[87,'rubber'],[65,'steel'],[46,'steel']])
    contact(right,'Right side stick • '+finish,vec(0,y,0),forward);
  const face=new T.Quaternion().setFromEuler(new T.Euler(-.83,-.68,.12,'YXZ'));
  contact(thumb,'Right side stick • rubber',vec(-13,-13,1).applyQuaternion(face).add(vec(-12,138,-6)),
    vec(0,0,1).applyQuaternion(face));
});

test('a free-flight release from rest reaches the button and returns at different frame rates',()=>{
  const button=vec(-27.92,151.21,-18.4),p=vec();
  for(const hz of [30,60,120]){
    const m={id:0,shots:0};
    rig.update(0,{},m);m.shots++;
    for(let i=0;i<hz;i++){
      rig.update(1/hz,{},m);
      if(i+1===hz/5){
        let gap=Infinity;
        for(let j=0;j<thumb.geometry.attributes.position.count;j++)
          gap=Math.min(gap,thumb.getVertexPosition(j,p).distanceTo(button));
        assert.ok(gap<1);
      }
    }
    assert.deepEqual(thumb.morphTargetInfluences,[0,0]);
  }
});

test('gathered fabric stays outward facing from elbow to cuff',()=>{
  const a=vec(),b=vec(),c=vec(),normal=vec(),radial=vec();
  for(const side of ['Left','Right']){
    // In forearm space the sleeve runs down -Z. A tilted ring can
    // reverse a face even when the elbow and wrist still line up.
    const g=get(side+' sleeve • seat').geometry,p=g.attributes.position,ix=g.index.array;
    let count=0;
    for(let i=0;i<ix.length;i+=3){
      a.fromBufferAttribute(p,ix[i]);b.fromBufferAttribute(p,ix[i+1]);c.fromBufferAttribute(p,ix[i+2]);
      if(Math.min(a.z,b.z,c.z)<-142)continue; // rolled cuff starts at 146 mm
      radial.copy(a).add(b).add(c).setZ(0);
      normal.crossVectors(b.sub(a),c.sub(a));
      assert.ok(normal.dot(radial)>0,side+' sleeve folds back at face '+i/3);
      count++;
    }
    assert.ok(count>0);
  }
});

test('the upper and lower sleeves share an unbroken elbow through the control range',()=>{
  const p=vec(),n=vec(),q=vec(),m=vec();
  for(const lever of [0,.2,.5,.8,1,1.2]){
    rig.update(1/60,{lever:Math.min(lever,1),burner:Math.max(0,5*(lever-1)),
      roll:Math.sin(lever*7),pitch:Math.cos(lever*7),g:3+6*Math.cos(lever*7)});
    rig.group.updateMatrixWorld(true);
    for(const side of ['Left','Right']){
      const upper=get(side+' shoulder • seat'),lower=get(side+' sleeve • seat');
      const a=upper.geometry.attributes,b=lower.geometry.attributes;
      const toLower=lower.matrixWorld.clone().invert().multiply(upper.matrixWorld);
      const join=[];
      for(let i=0;i<a.position.count;i++){
        p.fromBufferAttribute(a.position,i).applyMatrix4(toLower);
        if(Math.abs(p.z+80)<.05)join.push(i);
      }
      // Each point on the forearm's open end must have a matching vertex
      // on the bent upper sleeve. Check its lighting normal as well.
      const rim=new Set();
      for(let i=0;i<b.position.count;i++){
        q.fromBufferAttribute(b.position,i);
        if(Math.abs(q.z+80)>.001)continue;
        rim.add(q.toArray().join(','));
        m.fromBufferAttribute(b.normal,i);
        assert.ok(join.some(j=>p.fromBufferAttribute(a.position,j).applyMatrix4(toLower).distanceTo(q)<.05&&
          n.fromBufferAttribute(a.normal,j).transformDirection(toLower).dot(m)>.999),side+' elbow seam');
      }
      assert.equal(rim.size,28);
    }
  }
});
