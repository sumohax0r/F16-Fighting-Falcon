import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {drawHud} from '../dist/hud.js';
import {setWaypoint,waypoint} from '../dist/navigation.js';

function render({view=1,w=1280,h=720,bounds,stop,state,input,hide=false,grounded=true,readability=0,tanker=false}={}){
  const f=new Flight({pos:[0,20,0],speed:0,hdg:0,throttle:0},()=>0,()=>{});
  f.grounded=grounded;
  const camera=new PerspectiveCamera(60,w/h,1,70000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  setWaypoint(f,1000,-500);
  const parking={active:true,base:'carrier',duration:5,elapsed:1.5,fuel:.47,ammo:2,capacity:6,integrity:.76,...stop};
  const text=[],rects=[];
  let depth=0;
  const c=new Proxy({
    save(){depth++},restore(){depth--},
    fillRect(x,y,width,height){rects.push({x,y,width,height})},
    fillText(label,x,y,width){text.push({label,x,y,width,align:this.textAlign})}
  },{get:(obj,key)=>obj[key]??(()=>{})});
  const m={id:0,parking,...state};
  if(tanker)m.refueling={mark:waypoint(f),target:{name:'Atlas 1'}};
  // Like atlas-hud, bypass the browser-only minimap in Node.
  drawHud(c,w,h,f,m,camera,{},view,0,{bounds,...input},hide,0,true,readability);
  assert.equal(depth,0);
  return {text,rects,labels:text.map(t=>t.label)};
}

test('both views show actual fuel, ammo and airframe values while parked, independent of elapsed time',()=>{
  for(const view of [0,1]){
    const {labels,rects}=render({view,tanker:true});
    assert.deepEqual(labels.slice(0,8),['DECK CREW','3.5 S LEFT','FUEL','47%','AMMO','2/6','AIRFRAME','76%']);
    assert.doesNotMatch(labels.join(' '),/ATLAS|WP/);
    assert.equal(rects[2].width,rects[1].width*.47);
    assert.equal(rects[4].width,rects[3].width*(2/6));
    const empty=render({view,stop:{base:'airport',ammo:0,capacity:0,integrity:1}});
    assert.deepEqual(empty.labels.slice(0,8),['GROUND CREW','3.5 S LEFT','FUEL','47%','AMMO','—','AIRFRAME','100%']);
    assert.equal(empty.rects[4].width,0);
  }
});

test('service strip yields to takeoff, departure, ejection and HUD hiding',()=>{
  for(const view of [0,1]){
    for(const options of [{stop:{active:false}},{state:{parking:null}},{grounded:false},
      {input:{weaponCamera:true}},{state:{ejectProgress:.3}},{hide:true}]){
      const {labels}=render({view,...options});
      assert.ok(!labels.includes('DECK CREW'));
    }
  }
});

test('compact gauges leave room for mobile deck prompts, tools and safe areas',()=>{
  for(const [w,h,edges] of [
    [844,390,{left:47,right:47,top:8,nav:209,bar:42}],
    [670,320,{left:44,right:44,top:5,nav:185,bar:37}],
    [568,320,{left:8,right:8,top:5,nav:175,bar:35}],
    [320,568,{left:12,right:12,top:28,nav:36,bar:37}]
  ]){
    const bounds={...edges,key:40,stack:80,bottom:10,columns:120};
    for(const view of [0,1]){
      const {text,labels}=render({view,w,h,bounds,readability:2});
      assert.deepEqual(labels.slice(0,6),['FUEL','47%','AMMO','2/6','AIRFRAME','76%']);
      for(const {x,y,align,width} of text.slice(0,6)){
        const left=x-(align==='left'?0:align==='right'?width:width/2);
        assert.ok(width>0&&left>=bounds.left&&left+width<=w-bounds.right);
        if(w>h){
          assert.ok(left>=bounds.left+Math.min(w*.28,320)&&left+width<=w-bounds.right-bounds.nav);
          assert.ok(y>=bounds.top&&y<bounds.top+bounds.bar);
        }else assert.ok(y>bounds.top+bounds.bar+74&&y<h*.31);
      }
    }
  }
});
