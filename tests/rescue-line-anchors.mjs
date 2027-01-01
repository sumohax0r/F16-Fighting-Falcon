import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {wing} from '../dist/rescue-canopy.js';
import {createRescueRig} from '../dist/rescue-rig.js';

function endpoint(lines,index,y=.5){
  const pose=new T.Matrix4();
  lines.getMatrixAt(index,pose);
  return new T.Vector3(0,y,0).applyMatrix4(pose);
}

test('all 32 suspension and six steering sleeves follow their tabs even during release',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),draw=createRescueRig(scene);
  const {stitches}=wing();
  const pilot={pos:new T.Vector3(0,600,0),time:6,deploy:1,heading:1,agl:600,
    bank:.5,steer:1,elapsed:0,status:'descending'};
  for(const state of [{deploy:.52},{brake:1},{status:'cut',elapsed:.68}]){
    draw({...pilot,...state},camera,1/60);
    const cloth=scene.getObjectByName('Recovery canopy').geometry.attributes.position;
    const lines=scene.getObjectByName('Suspension lines');
    const ends=Array.from({length:lines.count},(_,i)=>endpoint(lines,i));
    for(const [i,rib] of stitches.entries()){
      for(const k of rib.slice(0,i===3||i===4?4:5)){
        const tab=new T.Vector3().fromBufferAttribute(cloth,k);
        assert.ok(ends.some(p=>p.distanceTo(tab)<1e-5),'detached tab on rib '+i);
      }
    }
  }
});

test('remote risers connect separate shoulders to real fabric as body and wing rotate',()=>{
  const scene=new T.Scene(),draw=createRescueRig(scene);
  const rescue={pos:[15,170,-32],time:4,status:'descending',heading:2.7,bank:-.53,brake:1,deploy:.68};
  draw(null,new T.PerspectiveCamera(),1/60,{actors:[{id:'pilot',rescue}]});
  const lines=scene.getObjectByName('Remote risers'),body=scene.getObjectByName('Remote pilots');
  const canopy=scene.getObjectByName('Remote recovery canopies');
  const wingPose=new T.Matrix4(),bodyPose=new T.Matrix4();
  canopy.getMatrixAt(0,wingPose);
  body.getMatrixAt(0,bodyPose);
  bodyPose.invert();
  const cloth=canopy.geometry.attributes.position;
  const points=Array.from({length:cloth.count},(_,i)=>
    new T.Vector3().fromBufferAttribute(cloth,i).applyMatrix4(wingPose));
  for(let i=0;i<lines.count;i++){
    const top=endpoint(lines,i),root=endpoint(lines,i,-.5).applyMatrix4(bodyPose);
    assert.ok(points.some(p=>p.distanceTo(top)<.0001));
    assert.ok(Math.abs(root.x)>.1&&Math.abs(root.x)<.24&&Math.abs(root.y-1.45)<.08);
    assert.ok(root.x*top.applyMatrix4(bodyPose).x>0);
  }
});
