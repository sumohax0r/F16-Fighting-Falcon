import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createJet,nozzlePosition} from '../dist/airframe.js';
import {stores} from '../dist/stores.js';
import {freeBomb,freeStore} from '../dist/drops.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {pursuit} from '../dist/pursuit.js';
import {attach,catalog,configure,presets,rails} from '../dist/payload.js';
import {portrait,titleShot,previewMission} from '../dist/portrait.js';
import {Flight} from '../dist/flight.js';
import {sortie} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';
import {recorder} from '../dist/recorder.js';
import {updateFree} from '../dist/practice.js';

function aircraft(t){
  const previous=globalThis.document;
  const gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  return createJet(true);
}
const vec=(...args)=>new T.Vector3(...args);
const near=(p,q)=>assert.ok(p.distanceTo(q)<1e-6,`${p.toArray()} versus ${q.toArray()}`);

test('the near lens sits outside its retaining ring and the far light is occluded',t=>{
  const jet=aircraft(t),camera=new T.PerspectiveCamera(),opaque=[];
  jet.group.position.set(13450,1220,-7400);
  jet.group.rotation.set(.12,-.8,.66);
  jet.group.updateMatrixWorld(true);
  jet.group.traverseVisible(o=>{if(o.isMesh&&!o.material.transparent)opaque.push(o)});
  for(const side of [-1,1]){
    const glow=jet.group.getObjectByName((side<0?'Port':'Starboard')+' navigation light');
    const center=glow.getWorldPosition(vec());
    assert.ok(glow.material.depthTest);
    for(const d of [[.78*side,.284,-.57],[side,.1,0],[0,.04,-1],[-side,.1,0]]){
      const axis=vec(...d).normalize().applyQuaternion(jet.group.quaternion);
      camera.position.copy(center).addScaledVector(axis,5);
      camera.updateMatrixWorld(true);
      glow.onBeforeRender(null,null,camera);
      const [hit]=new T.Raycaster(camera.position,axis.negate()).intersectObjects(opaque,false);
      if(d[0]===-side){
        assert.ok(hit.distance<5);
        assert.equal(glow.material.opacity,0);
      }else{
        assert.equal(hit.object.material.name,'Navigation lenses');
        assert.ok(hit.distance>5&&hit.distance<5.012);
        assert.ok(glow.material.opacity>.7);
      }
    }
  }
});

test('power contracts the nozzle, gas aperture and cockpit gauge together',t=>{
  const jet=aircraft(t),gas=jet.group.getObjectByName('afterburner');
  const petals=jet.group.getObjectByName('variable nozzle');
  let previous=Infinity;
  for(const [throttle,burner] of [[0,0],[.35,0],[.7,0],[1,0],[1,.2],[1,.6],[1,1]]){
    jet.update(.016,{time:3,throttle,burner});
    const fraction=nozzlePosition(throttle,burner);
    for(const mesh of petals.children)assert.equal(mesh.morphTargetInfluences[0],fraction);
    const radius=gas.material.uniforms.uMouth.value;
    assert.ok(radius<previous&&radius>.42&&radius<.59);
    previous=radius;
  }
});

test('the recessed chamber follows the nozzle and shares a continuous local flow field',t=>{
  const jet=aircraft(t),gas=jet.group.getObjectByName('afterburner'),cam=new T.PerspectiveCamera();
  const throat=gas.getObjectByName('Afterburner throat'),u=gas.material.uniforms;
  assert.equal(gas.material.side,T.BackSide);
  assert.equal(throat.material.side,T.FrontSide);
  assert.equal(throat.material.uniforms.uMouth,u.uMouth);
  assert.equal(throat.material.uniforms.uCells.value,u.uCells.value);
  assert.equal(u.uCells.value.image.data.length,65536);
  jet.group.position.set(40217,1286,-31811);
  jet.group.rotation.set(.78,.337,-1.32);
  for(const burn of [0,.1,.5,1]){
    jet.update(0,{burner:burn,throttle:1,time:31.21});
    assert.equal(throat.visible,burn>0);
    assert.ok(u.uMouth.value>.42&&u.uMouth.value<.59);
    jet.group.updateMatrixWorld(true);
    for(const position of [[0,0,13],[0,0,8.8],[0,0,1.72],[1.16,0,2],[-1.16,1.16,0],[3,.82,0]]){
      cam.position.copy(vec(...position)).applyMatrix4(gas.matrixWorld);
      cam.updateMatrixWorld(true);gas.onBeforeRender(null,null,cam);
      near(u.uEye.value,vec(...position));
    }
  }
  // Check both independent wrap points at low and high refresh rates.
  for(const hz of [30,60,120,144,240,360])for(const boundary of [32,32/10.8]){
    let clock,inside;
    for(let i=-4;i<=4;i++){
      jet.update(1/hz,{time:boundary+i/hz,burner:1,throttle:1});
      const now=throat.material.uniforms.uClock.value;
      if(i>-4){
        assert.ok(Math.abs((32+u.uClock.value-clock)%32-1/hz)<1e-10);
        assert.ok(Math.abs((32+now-inside)%32-Math.min(.045,10.8/hz))<1e-10);
      }
      clock=u.uClock.value;inside=now;
    }
  }
  // In the static inspection camera, dt is always zero. A pause or
  // dropped frame must not advance by more than a single normal frame.
  let time=0;
  for(const delta of [0,1/240,.15,0,1/60,1/360,1/240]){
    const before=throat.material.uniforms.uClock.value;
    time+=delta;
    jet.update(0,{time,throttle:1,burner:1});
    const after=throat.material.uniforms.uClock.value;
    if(time>0)assert.ok(Math.abs((32+after-before)%32-Math.min(.045,10.8*delta))<1e-10);
  }
  jet.update(0,{time:7,throttle:0});
  assert.equal(gas.visible,false);
});

test('nozzle sightlines end at different depths on the hub, recessed holders and sidewalls',t=>{
  const jet=aircraft(t),gas=jet.group.getObjectByName('afterburner');
  const throat=gas.getObjectByName('Afterburner throat'),outer=jet.group.getObjectByName('variable nozzle');
  jet.update(0,{throttle:1,burner:1});jet.group.updateMatrixWorld(true);
  // Three's raycaster sees the original mesh. Apply the same radial
  // deformation as the chamber vertex shader before probing the bore.
  const xyz=throat.geometry.attributes.position;
  const mouth=gas.material.uniforms.uMouth.value;
  for(let i=0;i<xyz.count;i++){
    const travel=T.MathUtils.clamp(1+xyz.getZ(i)/.827,0,1);
    const scale=1+(mouth-.58024)*travel/.55;
    xyz.setXY(i,xyz.getX(i)*scale,xyz.getY(i)*scale);
  }
  throat.geometry.computeBoundingSphere();
  const depth=(angle,x)=>{
    const eye=gas.position.clone().add(vec(8*Math.sin(angle),0,8*Math.cos(angle)));
    const dir=gas.position.clone().add(vec(x,0,0)).sub(eye).normalize();
    const [hit]=new T.Raycaster(eye,dir).intersectObjects([throat,outer],true);
    return hit.object===throat?gas.position.z-hit.point.z:0;
  };
  assert.ok(depth(0,0)>.74);
  assert.ok(depth(0,.13)>depth(0,0)+.025);
  assert.ok(depth(0,.51)<.33);
  const offset=.55*mouth;
  const near=depth(.54,-offset),far=depth(.54,offset);
  assert.ok(near>.17&&near<.43&&far>.73);
  assert.ok(depth(-.54,-offset)>.73&&depth(-.54,offset)<.43);
  assert.ok(depth(1.1,0)>.21&&depth(1.1,0)<.35);
  assert.equal(depth(1.1,-mouth*.93),0);
});

test('all symmetric loadouts fit without duplicate stores, leaving parked jets unchanged',t=>{
  const jet=aircraft(t),parked=jet.group.clone(true),f={time:0,losses:0};
  const mounts=stores(new T.Scene(),new T.Scene(),jet);
  const visible=(root,s)=>{
    const found=[];
    root.traverseVisible(o=>{if(!o.isMesh&&o.name.includes(s))found.push(o)});
    return found;
  };
  const bombName=id=>id==='bomb'?'T-47 range store':catalog[id].name;
  const bombNames=new Set(Object.keys(catalog).filter(id=>catalog[id].type==='bomb').map(bombName));
  for(const tip of rails.tip)for(const outer of rails.outer)for(const inner of rails.inner){
    const loadout=configure({tip,outer,inner});
    const m={loadout};
    function inspect(){
      mounts.fit(f,m);
      const groups=[];
      jet.group.traverseVisible(o=>{if(!o.isMesh)groups.push(o)});
      const pods=groups.filter(o=>o.name==='P-6 rocket pod').sort((a,b)=>b.getWorldPosition(vec()).x-a.getWorldPosition(vec()).x);
      assert.equal(pods.length,outer==='rocketPod'?2:0);
      const loaded=pods.map(p=>p.getObjectByName('Loaded tubes').count);
      if(pods.length)assert.ok(loaded[1]>=loaded[0]&&loaded[1]-loaded[0]<=1);
      const stores=groups.filter(o=>o.name.includes('wingtip missile')||o.name.includes('underwing missile')||bombNames.has(o.name));
      // Count from the innermost reserves first. The right store should
      // leave each pair first even when adjacent pairs share a model.
      let missiles=loadout.missiles,bombs=loadout.bombs;
      for(const [id,x] of [[inner,2.158],[outer,3.51],[tip,4.901]]){
        const item=catalog[id],air=item.type==='missile';
        const count=air?Math.min(2*(item.rounds??1),missiles):item.type==='bomb'?Math.min(2,bombs):0;
        if(air)missiles-=count;
        else bombs-=count;
        if(x===2.158){
          const fitted=item.type==='tank'||item.type==='pod';
          assert.equal(jet.parts[0].visible,fitted||count>=1);
          assert.equal(jet.parts[1].visible,fitted||count===2);
        }
        if(item.rounds){
          assert.equal(loaded[0]+loaded[1],count);
          continue;
        }
        for(let i=0;i<count;i++){
          const side=i?'right':'left',station=x===4.901?'wingtip':'underwing';
          const name=air?side+' '+station+' missile'+(id==='missile'?'':' '+item.name):bombName(id);
          const y=x===2.158?(air?-.416:-.581):x===4.901?.028:air?-.374:-.533;
          const z=x===2.158?.128:air?1.13:1.241;
          const pos=vec(i?x:-x,y,z);
          const match=stores.findIndex(o=>o.name===name&&o.getWorldPosition(vec()).distanceTo(pos)<1e-6);
          assert.ok(match>=0,name+' missing at '+pos.toArray());
          stores.splice(match,1);
        }
      }
      assert.equal(missiles+bombs+stores.length,0);
      for(const [id,name] of [['tankXL','High-capacity drop tank'],['tankLite','Compact drop tank'],['recon','R-3 survey pod']]){
        assert.equal(groups.filter(o=>o.name===name).length,inner===id?2:0);
      }
    }
    inspect();
    while(loadout.missiles){loadout.missiles--;inspect()}
    while(loadout.bombs){loadout.bombs--;inspect()}
  }
  assert.equal(visible(parked,'wingtip missile').length,2);
  assert.equal(visible(parked,'High-capacity drop tank').length,0);
  assert.equal(visible(parked,'underwing missile').length,0);
  for(let shots=0;shots<=4;shots++){
    mounts.fit(f,{id:5,shots});
    assert.equal(visible(jet.group,'wingtip missile').length,Math.max(0,2-shots));
    assert.equal(visible(jet.group,'underwing missile').length,Math.min(2,4-shots));
  }
  mounts.fit(f,{id:7,shots:2});
  assert.equal(visible(jet.group,'T-47 range store').length,0);
});

test('the menu and inspector refit the shared jet after hangar edits, reload and campaign flights',t=>{
  const jet=aircraft(t),mounts=stores(new T.Scene(),new T.Scene(),jet),cam=new T.PerspectiveCamera();
  const menu=titleShot(),inspector=portrait(),empty=configure(presets.Ultralight);
  const custom=configure({tip:'missileLite',outer:'bombGlide',inner:'recon'});
  const preview=(scene,plan)=>{
    const m=previewMission(scene,plan);
    assert.equal(previewMission(scene,plan),m,'a second frame reuses the preview');
    assert.equal(m.loadout,scene.f.loadout);
    assert.notEqual(m.loadout,plan);
    assert.deepEqual(m.loadout,plan);
    jet.update(0,scene.f);
    mounts(scene.f,m,0,cam,scene.w);
    const visible=[];
    jet.group.traverseVisible(o=>{if(!o.isMesh)visible.push(o.name)});
    const count=name=>visible.filter(label=>label.includes(name)).length;
    return [count('wingtip missile'),count('K-2 Swift'),count('underwing missile'),count('G-8 glide bomb'),
      count('R-3 survey pod'),jet.parts.slice(0,2).filter(part=>part.visible).length];
  };
  const clean=[0,0,0,0,0,0],fitted=[2,2,0,2,2,2];
  for(const scene of [menu,inspector])assert.deepEqual(preview(scene,empty),clean);
  mounts.fit({losses:0,time:0},{id:0,loadout:custom});
  for(const scene of [menu,inspector])assert.deepEqual(preview(scene,custom),fitted);
  assert.deepEqual(preview(titleShot(),configure(JSON.parse(JSON.stringify(custom)))),fitted);
  assert.deepEqual(preview(portrait(2),configure(presets.Dogfight)),[2,0,2,0,0,0]);
  assert.deepEqual(preview(menu,empty),clean);
  const f={losses:0,time:0},mission={id:5};
  attach(f,mission,empty);
  assert.equal(mission.loadout.missiles,4);
  mounts.fit(f,mission);
  assert.deepEqual(preview(menu,empty),clean);
  assert.deepEqual(preview(inspector,empty),clean);
});

test('jettison separates both tanks from their exact pivots, restores on seek and respects wing damage',t=>{
  const jet=aircraft(t),land=new T.Scene(),plane=new T.Scene(),cam=new T.PerspectiveCamera();
  const mounts=stores(land,plane,jet),loadout=configure({inner:'tankXL'}),m={loadout};
  const pos=vec(12,480,-500),rot=new T.Quaternion().setFromEuler(new T.Euler(.12,.13,-.41));
  const pose={pos,rot,aoa:.126,yaw:.2,speed:233,losses:0};
  const f={time:2,losses:0};
  jet.group.position.copy(pos);cam.position.copy(pos);
  jet.group.quaternion.copy(rot).multiply(new T.Quaternion().setFromEuler(new T.Euler(.126,-.006,0)));
  loadout.droppedAt=2;loadout.dropPose=pose;
  const find=s=>plane.getObjectByName(s)??land.getObjectByName(s);
  const draw=time=>{f.time=time;mounts(f,m,0,cam)};
  draw(2);
  const left='Released left tank',right='Released right tank';
  assert.equal(jet.parts[0].visible,false);
  near(find(left).position,jet.parts[0].getWorldPosition(vec()));
  near(find(right).position,jet.parts[1].getWorldPosition(vec()));
  draw(3);
  const position=find(left).position.clone();
  draw(3);near(find(left).position,position);
  assert.ok(position.distanceTo(pos)>200);
  draw(1);assert.ok(!find(left)&&jet.parts[0].visible);
  draw(3);near(find(left).position,position);
  draw(12);assert.ok(!find(left)&&!find(right));
  pose.losses=f.losses=1;
  draw(2.4);assert.ok(!find(left)&&find(right));
  mounts.fit(f,m);assert.ok(!find(right));
  m.bomb={pos:pos.clone(),rot:rot.clone(),age:.1};
  draw(3);near(find('Released T-47').position,pos);
  mounts.fit(f,m);assert.ok(!find('Released T-47'));
});

test('the compact tank and survey pod share their pylons but only the tank drops',t=>{
  const jet=aircraft(t),land=new T.Scene(),plane=new T.Scene(),cam=new T.PerspectiveCamera();
  const mounts=stores(land,plane,jet),f={time:1,losses:0};
  const m={loadout:configure({inner:'recon',tip:'missileLite',outer:'bombGlide'})};
  const standard=jet.parts[0].children.slice();
  const box=o=>new T.Box3().setFromObject(o,true);
  const draw=()=>{mounts(f,m,0,cam);jet.group.updateMatrixWorld(true)};
  const find=name=>jet.group.getObjectByName(name);
  draw();
  const swift=find('left wingtip missile K-2 Swift'),pod=find('R-3 survey pod');
  const bomb=find('G-8 glide bomb');
  // Folded wings clear the adjacent tip round, camera pod and compact tank.
  assert.ok(box(swift).max.x<box(bomb).min.x&&box(bomb).max.x<box(pod).min.x);
  assert.ok(box(pod).max.y>-.33&&box(pod).max.y<-.27);
  f.losses=1;draw();
  assert.ok(!jet.parts[0].visible&&jet.parts[1].visible);
  f.losses=0;m.loadout=configure({...m.loadout,inner:'tankLite'});draw();
  const tank=find('Compact drop tank');
  assert.ok(tank&&!find('R-3 survey pod'));
  assert.ok(box(bomb).max.x<box(tank).min.x);
  assert.ok(box(tank).max.y>-.33&&box(tank).max.y<-.27);
  for(const obj of [swift,bomb,pod,tank]){
    const meshes=obj.children.filter(o=>o.isMesh);
    assert.ok(meshes.length>=2&&meshes.length<=4);
    assert.ok(meshes.reduce((n,o)=>n+o.geometry.index.count/3,0)<4500);
    assert.ok(meshes.some(o=>o.material.map?.isCanvasTexture));
    for(const mesh of meshes)assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  jet.group.position.y=cam.position.y=200;
  m.loadout.droppedAt=f.time;draw();
  const left=plane.getObjectByName('Released left tank');
  assert.equal(left.children.length,1);
  assert.equal(left.children[0].name,'Compact drop tank');
  assert.equal(left.children[0].children[0].geometry,tank.children[0].geometry);
  assert.ok(!jet.parts[0].visible);
  f.time=0;draw();
  assert.ok(!plane.getObjectByName('Released left tank')&&jet.parts[0].visible);
  m.loadout=configure({inner:'tank'});draw();
  assert.deepEqual(jet.parts[0].children,standard);
});

test('NOVA keeps its marked shell and open tail from the hangar to the follow camera',t=>{
  const jet=aircraft(t),land=new T.Scene(),plane=new T.Scene(),mounts=stores(land,plane,jet);
  const cam=new T.PerspectiveCamera(60,16/9,.55,70000),sea=()=>-160,follow=createWeaponCamera(sea);
  const loadout=configure({tip:'empty',outer:'empty',inner:'bombNova'});
  const f={time:0,losses:0,loadout,pos:vec(0,500,0),rot:new T.Quaternion(),forward:vec(0,0,-1),speed:170};
  const m={id:0,shots:0,loadout,manualShots:[]};
  jet.group.position.copy(f.pos);
  mounts.fit(f,m);
  const [left,right]=jet.parts.slice(0,2).map(o=>o.getObjectByName('NOVA nuclear bomb'));
  const shell=left.getObjectByName('NOVA body');
  assert.ok(shell.material.map?.isCanvasTexture);
  assert.equal(shell.geometry,right.getObjectByName('NOVA body').geometry);
  for(const side of [1,-1]){
    follow.reset();follow.before(f,m,{fireHeld:true},.2);
    const shot={...freeStore(f,side),kind:'bomb',serial:++m.shots};
    near(shot.pos,(side>0?right:left).getWorldPosition(vec()));
    loadout.bombs--;m.manualShots.push(shot);
    for(const b of m.manualShots)freeBomb(f,b,.8,sea);
    follow.after(f,m,.2);
    assert.ok(follow.apply(cam));
    mounts(f,m,0,cam);
    const flying=plane.getObjectByName('Released NOVA');
    near(flying.position,shot.pos);
    assert.equal(flying.getObjectByName('NOVA body').geometry,shell.geometry);
    const body=flying.levels[0].object;
    flying.updateMatrixWorld(true);flying.update(cam);
    assert.ok(body.visible);
    // The sightline to the aft emblem clears the ring and its four vanes.
    const target=flying.localToWorld(vec(0,0,2.068));
    const ray=new T.Raycaster(cam.position,target.clone().sub(cam.position).normalize());
    const [hit]=ray.intersectObject(body);
    near(hit.point,target);
    assert.ok(Math.abs(hit.uv.x-.875)<.001&&Math.abs(hit.uv.y-.25)<.001);
    assert.equal(jet.parts[0].visible,side>0);
    assert.equal(jet.parts[1].visible,false);
  }
  cam.position.copy(f.pos);cam.updateMatrixWorld();
  mounts(f,m,0,cam);
  assert.equal(land.children.length,2);
  for(const bomb of land.children){
    bomb.updateMatrixWorld(true);bomb.update(cam);
    assert.ok(bomb.getObjectByName('NOVA silhouette').visible);
    assert.ok(!bomb.getObjectByName('NOVA body').visible);
  }
  mounts.fit(f,{loadout:configure(presets.Ultralight)});
  assert.equal(land.children.length+plane.children.length,0);
  assert.ok(!jet.group.getObjectByName('NOVA nuclear bomb'));
});

test('released G-8 wings open independently, rewind, and leave the captive pair folded',t=>{
  const jet=aircraft(t),land=new T.Scene(),plane=new T.Scene(),cam=new T.PerspectiveCamera();
  const mounts=stores(land,plane,jet),f={time:1,losses:0};
  const loadout=configure({outer:'bombGlide'}),m={loadout};
  const draw=()=>mounts(f,m,0,cam);
  const span=o=>new T.Box3().setFromObject(o,true).getSize(vec()).x;
  draw();
  const mounted=jet.group.getObjectByName('G-8 glide bomb'),folded=span(mounted);
  assert.ok(folded<1.05);
  const shot=age=>({kind:'bomb',store:'bombGlide',pos:vec(),rot:new T.Quaternion(),age});
  loadout.bombs=1;m.bomb=shot(.5);draw();
  const first=plane.getObjectByName('Released G-8'),partial=span(first);
  assert.ok(partial>folded+.5&&partial<2.4);
  assert.equal(span(mounted),folded);
  loadout.bombs=0;m.manualShots=[shot(.01)];m.bomb.age=1;draw();
  const second=plane.children.find(o=>o.name==='Released G-8'&&o!==first);
  assert.ok(span(first)>2.8&&Math.abs(span(second)-folded)<1e-6);
  m.bomb.age=.5;m.manualShots=[];draw();
  assert.equal(span(first),partial);
  assert.ok(!second.parent);
  m.bomb.store='bomb';draw();
  assert.ok(!first.parent&&plane.getObjectByName('Released T-47'));
});

test('short missile launches preserve their airframe mesh and never swap the two flight pools',t=>{
  const jet=aircraft(t),land=new T.Scene(),plane=new T.Scene(),cam=new T.PerspectiveCamera();
  const mounts=stores(land,plane,jet),draw=pursuit(land,plane),f={time:1,losses:0};
  const weather={ambient:new T.Color(),sunlight:new T.Color()};
  const shot={kind:'missile',age:0,pos:vec(0,0,-4),rot:new T.Quaternion(),store:'missileLite'};
  const m={id:0,loadout:configure({tip:'missileLite',outer:'missile'}),manualShots:[shot]};
  mounts.fit(f,m);
  const tip=jet.group.getObjectByName('right wingtip missile K-2 Swift');
  m.loadout.missiles--;mounts(f,m,0,cam);draw(f,m,0,cam,weather);
  const swift=plane.getObjectByName('K-2 Swift');
  assert.ok(!tip.visible&&swift.visible);
  assert.equal(swift.children[0].geometry,tip.children[0].geometry);
  assert.ok(!swift.children.some(o=>o.isInstancedMesh));
  shot.store='missile';draw(f,m,0,cam,weather);
  const regular=plane.getObjectByName('Training rocket');
  assert.ok(!swift.visible&&regular.visible);
  shot.store='missileLite';draw(f,m,0,cam,weather);
  assert.ok(swift.visible&&!regular.visible);
  shot.store='missileHeavy';draw(f,m,0,cam,weather);
  const heavy=plane.getObjectByName('V-6 Longbow');
  assert.ok(heavy.visible&&!swift.visible);
  shot.store='rocketPod';draw(f,m,0,cam,weather);
  const rocket=plane.getObjectByName('P-6 rocket');
  assert.ok(rocket.visible&&!heavy.visible);
  assert.ok(new T.Box3().setFromObject(rocket).getSize(vec()).z<1.7);
});

test('Q can empty an inner store before the others and replay the exact mounted and flying models',t=>{
  const jet=aircraft(t),land=new T.Scene(),plane=new T.Scene(),cam=new T.PerspectiveCamera();
  const mounts=stores(land,plane,jet),draw=pursuit(land,plane),sky=weather(0);
  const sea=()=>-80,silent=()=>{};
  for(const [tip,outer,inner] of [['missileLite','missileHeavy','missileSprint'],['empty','bombLite','bombGlide']]){
    const tape=recorder(),m=sortie(0),f=new Flight({pos:[0,1800,0],hdg:0,speed:220,throttle:.6},sea,silent);
    attach(f,m,{tip,outer,inner});
    jet.group.position.copy(f.pos);cam.position.copy(f.pos);f.aoa=0;
    const show=(pilot,op)=>{
      mounts(pilot,op,0,cam);draw(pilot,op,0,cam,sky);
      const xs=[];
      jet.group.traverseVisible(o=>{
        if(!o.isMesh&&[tip,outer,inner].some(id=>id!=='empty'&&o.name.endsWith(catalog[id].name)))
          xs.push(+o.getWorldPosition(vec()).x.toFixed(3));
      });
      return xs.sort((a,b)=>a-b);
    };
    const flying=id=>plane.children.find(o=>o.visible&&o.name===(catalog[id].type==='bomb'?'Released '+catalog[id].code:catalog[id].name));
    const frame=()=>{
      f.time+=.01;
      updateFree(f,m,0,silent,silent,sea);
      tape.record(f,m,sky,0);
      return f.time;
    };
    const select=id=>{
      for(let i=0;i<5&&m.loadout.selectedStore!==id;i++){m.chooseWeapon=true;frame()}
      assert.equal(m.loadout.selectedStore,id);
      assert.equal(tape.end,f.time,'selections between normal replay frames are retained');
      return f.time;
    };
    const all=show(f,m);
    frame();
    const selected=select(inner);
    assert.deepEqual(show(f,m),all);
    m.action=true;const first=frame();
    const oneOff=all.filter(x=>x!==2.158);
    assert.deepEqual(show(f,m),oneOff);
    near(flying(inner).position,m.manualShots[0].origin);
    select(outer);m.action=true;const second=frame();
    const twoOff=oneOff.filter(x=>x!==3.51);
    assert.deepEqual(show(f,m),twoOff);
    const survivor=flying(outer);
    near(survivor.position,m.manualShots[1].origin);
    m.manualShots.shift();frame();show(f,m);
    assert.ok(flying(outer)===survivor&&!flying(inner));
    for(const [time,expected,types] of [[second,twoOff,[inner,outer]],[first,oneOff,[inner]],[selected,all,[]]]){
      const {jet:pilot,op}=tape.sample(time);
      assert.equal(op.loadout.selectedStore,time===second?outer:inner);
      assert.deepEqual(show(pilot,op),expected);
      assert.deepEqual((op.manualShots||[]).map(s=>[s.store,s.side]),types.map(id=>[id,1]));
      for(const id of [inner,outer])assert.equal(!!flying(id),types.includes(id));
    }
  }
});

test('oleo travel keeps three tires grounded and a burst carcass stays flat through wheel rotation',t=>{
  const jet=aircraft(t),tires=[];
  jet.group.traverse(o=>{if(o.material?.name==='tire and wheel')tires.push(o)});
  const healthy=tires.map(o=>o.geometry);
  assert.equal(tires.length,3);
  const check=(side,strut)=>{
    jet.group.position.y=1.92-strut-(side?.056:0);
    jet.group.rotation.z=-.0475*side;
    jet.update(.017,{strut,gearSide:side,gearFailure:side?'tire':'',gear:1,speed:57,grounded:true});
    jet.group.updateMatrixWorld(true);
    const point=vec();
    for(const [i,tire] of tires.entries()){
      const p=tire.geometry.attributes.position;
      let height=10,drawn=0;
      for(let j=0;j<p.count;j++){
        point.fromBufferAttribute(p,j).applyMatrix4(tire.matrixWorld);
        height=Math.min(height,point.y);
        if(Math.abs(point.y)<.009)drawn++;
      }
      assert.ok(Math.abs(height)<.008,`wheel ${i} for side ${side} at ${height}`);
      if(side&&Math.sign(tire.parent.position.x)===side){
        assert.ok(drawn>78);
        assert.notEqual(tire.geometry,healthy[i]);
      }else assert.equal(tire.geometry,healthy[i]);
    }
  };
  for(const side of [0,-1,1,0])for(const strut of [0,.13,.29,.31,0])check(side,strut);
});

test('ejecting uncouples the original canopy and chair and resets the intact jet without copying vertices',async t=>{
  const {createSeatRelease,placeHarness}=await import('../dist/seat-release.js');
  const {Flight}=await import('../dist/flight.js');
  const {beginRescue,stepRescue}=await import('../dist/rescue.js');
  const jet=aircraft(t),scene=new T.Scene(),rig=new T.Group();
  scene.add(jet.group);
  const release=createSeatRelease(scene,jet);
  const initial=jet.releaseParts.map(({mesh})=>mesh.geometry);
  const glass=jet.releaseParts.find(({mesh})=>mesh.material.name==='canopy coating').mesh;
  const pilot=jet.group.getObjectByName('pilot body');
  assert.ok(glass.visible&&pilot.visible);
  const ground=()=>10,m={};
  const f=new Flight({pos:[3000,2300,-1800],speed:262,hdg:21,pitch:-3,throttle:1},ground,()=>{});
  f.surface='air';
  const r=beginRescue(f,m,ground,true);
  const draw=dt=>{
    stepRescue(f,m,{},dt,ground);
    release(f,r);
    placeHarness(rig,r,f);
    scene.updateMatrixWorld(true);
  };
  draw(0);
  const canopy=scene.getObjectByName('Released canopy');
  const shell=canopy.getObjectByName('Departing canopy coating');
  assert.ok(canopy.visible&&!glass.visible&&!pilot.visible);
  assert.equal(shell.geometry.attributes.position,glass.geometry.attributes.position);
  assert.equal(shell.material.side,T.DoubleSide);
  assert.notEqual(shell.material,glass.material);
  assert.ok(shell.matrixWorld.equals(glass.matrixWorld)||shell.matrixWorld.elements.every((n,i)=>Math.abs(n-glass.matrixWorld.elements[i])<1e-7));
  for(const [i,{mesh,spans}] of jet.releaseParts.entries()){
    const original=initial[i];
    assert.equal(mesh.geometry.attributes.position,original.attributes.position);
    const removed=spans.reduce((n,s)=>n+s.end-s.start,0);
    assert.equal(original.index.count-removed,mesh.visible?mesh.geometry.index.count:0);
  }
  draw(.15);
  const local=p=>jet.group.worldToLocal(p.clone());
  near(local(rig.position),vec(0,-.86,-3.994));
  const bow=vec(0,.42,-5.45).applyMatrix4(shell.matrixWorld);
  assert.ok(local(bow).y>3.5);
  draw(.32);
  assert.ok(rig.position.y-jet.group.position.y>7);
  draw(.34);
  near(rig.position,r.pos);
  release(f,null);
  assert.ok(!canopy.visible&&glass.visible&&pilot.visible);
  for(const [i,{mesh}] of jet.releaseParts.entries())assert.equal(mesh.geometry,initial[i]);
  release(f,r);
  assert.equal(scene.getObjectByName('Released canopy'),canopy);
  r.voluntary=false;
  assert.ok(release(f,r)>0);
});

test('campaign releases leave the visible stores at their actual launch positions',async t=>{
  const {launch}=await import('../dist/operations.js');
  const {consume,weight,weaponRail}=await import('../dist/payload.js');
  const jet=aircraft(t),mounts=stores(new T.Scene(),new T.Scene(),jet);
  const f={time:0,losses:0,engine:1,throttle:.8,burner:0,speed:225,aoa:0,heading:0,
    pos:vec(0,900,0),rot:new T.Quaternion(),forward:vec(0,0,-1)};
  for(const id of [20,21,22]){
    const air=id!==21,key=air?'missiles':'bombs';
    const m={id,shots:0,rockets:[],index:0,ships:[{hdg:0}],target:vec(0,0,-2500)};
    attach(f,m,presets.Ultralight);
    const kit=m.loadout;
    for(let n=air?6:4;n>=0;n--){
      mounts.fit(f,m);
      const objects=[];
      jet.group.traverseVisible(o=>{
        if(!o.isMesh&&(air?o.name.endsWith(' missile'):o.name==='T-47 range store'))objects.push(o);
      });
      assert.equal(kit[key],n);
      assert.equal(objects.length,n);
      assert.equal(weight(kit,f.fuel),kit.missiles*86+kit.bombs*230);
      consume(f,0);
      assert.ok(Math.abs(f.storeDrag-(kit.missiles*.095+kit.bombs*.28-1.16))<1e-9);
      if(!n)break;
      assert.equal(weaponRail(kit,air),n>4?'tip':n>2?'outer':'inner');
      launch(f,m,air,()=>{});
      const shot=air?m.rockets.at(-1):m.bomb;
      assert.equal(shot.side,n%2?-1:1);
      const origin=shot.origin.clone().sub(f.pos);
      assert.ok(objects.some(o=>o.getWorldPosition(vec()).distanceTo(origin)<1e-6),origin.toArray().join(','));
    }
  }
});
