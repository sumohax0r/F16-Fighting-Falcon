import {recordActors,actorContact} from './actor-solids.js';
import {frameCadence,flightRates} from './instrumentation.js';
import {preparing} from './assets.js';
import {Flight,clamp,damp,DEG,FT,towHoldSeconds} from './flight.js';
import {makeGraphics} from './visuals.js';
import {ground,resetTerrain,riverWater} from './terrain.js';
import {aircraftImpact} from './pressure.js';
import {setMatchCraters} from './craters.js';
import {resetWorld} from './worldDamage.js';
import {buzzCity} from './skyline.js';
import {resetScenery} from './settlements.js';
import {opposition} from './opposition.js';
import {missions,locations,sortie,tick} from './missions.js';
import {blendWeather,weather} from './atmosphere.js';
import {drawHud} from './hud.js';
import {drawMap,warmChart} from './chart.js';
import {recorder} from './recorder.js';
import {highlights,playMissionFilm} from './mission-film.js';
import {flightRadio} from './flight-radio.js';
import {portrait,titleShot,previewMission,drawTitleFrame} from './portrait.js';
import {flightReview} from './review.js';
import {controls} from './inputs.js';
import {openingHints,clearForHints,hintStrip,taskKey} from './control-guide.js';
import {standardPad} from './pad-menu.js';
import {createFormation} from './formation.js';
import {createWeaponCamera} from './weapon-camera.js';
import {weaponAssist} from './weapon-assist.js';
import {reloadWeapons,showReload} from './reload.js';
import {missionWeapon,cycleMissionWeapon} from './mission-stores.js';
import {attach,catalog,jettison,weaponCode,presets} from './payload.js';
import {startTankers,serviceStep} from './tankers.js';
import {deckCue} from './service.js';
import {selectTanker,toggleFuelRoute,sampleFuel} from './fuel-guide.js';
import {mobileQuality} from './mobile-quality.js';
import {deviceProfile} from './profile.js';
import {minimumFPS} from './fidelity.js';
import {benchmark,graphicsBenchmark} from './benchmark.js';
import {flightAnalytics} from './flight-analytics.js';
import {createImpactAudio} from './impact-audio.js';
import {missileTarget} from './sound.js';
import {updateBattleHud} from './battle-hud.js';
import {coastalContact} from './vessels.js';
import {beginRescue,stepRescue,holdEject,resetEject} from './rescue.js';
import {drawRescueHud} from './rescue-hud.js';
import {sampleSortie} from './commendations.js';
import {strikeControls,toggleStrikeView} from './strike-optics.js';
import {beginCombat,combat,finishCombat} from './ga-combat.js';

const $=id=>document.getElementById(id);
export async function createGame({settings,sound,pause:pauseMenu,result,showMap,requireNewBuild}){
  // Choose the actual starting tier before allocating the cockpit and
  // livery atlases. A saved manual selection never runs calibration.
  const canvas=$('world'),sizing=mobileQuality(settings,deviceProfile());
  sizing.layout(innerWidth,innerHeight,devicePixelRatio||1);
  const graphics=await makeGraphics(canvas,settings);
  const gl=canvas.getContext('webgl2'),calibration=graphicsBenchmark(gl,sizing,graphics);
  const hud=$('hud'),c=hud.getContext('2d');
  const deckGuide=$('deckGuide');
  let touch=settings.touch;
  document.body.classList.toggle('touchDevice',touch);
  function touchControls(){
    touch=settings.touch;
    document.body.classList.toggle('touchDevice',touch);
    if(!touch)input.disableTilt();
  }
  const cadence=frameCadence(),watch=createWeaponCamera(ground,settings);
  const impactAudio=createImpactAudio(watch,sound.play);
  let net=null,formation=null;
  let menuOpen=false;
  let f,m,w,view=0,last=0,notification=0,run=false,staged=false,hide=false,raf=0,paused=true;
  let flash=0,thunderAt=0,nextFlash=10;
  const flights=flightAnalytics();
  function endFlight(reason){
    if(!flights.active)return;
    const result=reason==='complete'||reason==='restart'?reason:reason==='failed'||reason==='crash'?'failure':'exit';
    finishCombat(m,result);
    flights.end(reason);
  }
  const play=(name,index,side,detail)=>{
    // The receiver handles hostile tracking and launch continuously. Do
    // not layer the generic three-beep caution over those same events.
    if(name==='alert'&&m?.sandbox&&(m.incoming||m.threat>=.32))return;
    if(name==='alert'&&m?.storyFlight&&missileTarget(m,f))return;
    if(!impactAudio.capture(name,index,side))sound.play(name,index,side,detail);
  };
  const toast=(text,seconds=2,stores)=>{
    const notice=$('notice');
    notice.textContent=text;notification=f.time+seconds;
    // Only build the strip when the selection changes. Other alerts
    // replace it immediately, including on the same simulation tick.
    if(!Array.isArray(stores)||stores.length<2||touch||m.refueling)return;
    const strip=document.createElement('div');
    strip.className='weaponOptions';
    const selected=m.loadout.selectedStore;
    for(const id of m.id?stores:[...stores,null]){
      const chip=document.createElement('span');
      chip.textContent=id?catalog[id].code:m.sandbox?'Auto':'Safe';
      if(id===selected)chip.setAttribute('aria-current','true');
      strip.append(chip);
    }
    notice.prepend(strip);
  };
  function change(v){
    if(f?.crashed||watch.active)return;
    if(v!==view)flights.camera(v);
    view=v;toast(['Chase camera','Cockpit','Wide chase'][v],1.15);
  }
  const cycle=()=>change((view+1)%3);
  function gear(){
    if(f.crashed||m.strike?.optics)return;
    if(f.grounded||f.settling)return toast('Weight on wheels');
    f.toggleGear();flights.gear(f.gearTarget);f.gearNoticeUntil=f.time+3;
  }
  const fuelButton=$('fuelReadout');
  function navigate(){
    if(run&&!paused&&!watch.active)toggleFuelRoute(f,m,toast);
  }
  fuelButton.onclick=navigate;
  const input=controls({cycle,gear,toast,navigate,
    drop(){
      if(!run||f.crashed||m.strike?.optics)return;
      const before=f.fuel;
      if(jettison(f)){
        flights.jettison();play('gear');
        toast('Tanks away  ·  '+Math.round(before-f.fuel)+' kg dropped  ·  '+Math.ceil(f.fuel)+' kg left',3);
      }
      else toast(f.grounded?'Drop tanks once airborne':'No external tanks');
    },
    reload(){if(run&&!watch.active&&reloadWeapons(f,m,play,toast))flights.resupply('manual')},
    switchTarget(){if(run&&!watch.active&&(m.sandbox||m.airTracks?.length>1))m.switchTarget=true},
    sensor(){if(run&&!f.crashed&&!watch.active)toggleStrikeView(m)},
    weapon(){
      if(!run||f.crashed||m.online&&!m.battle||watch.active)return;
      if(toggleStrikeView(m)||cycleMissionWeapon(m,play,toast))return;
      if(m.id===0)m.chooseWeapon=true;
      else toast('Mission equipment assigned',1.2);
    },
    action(){if((m.button||m.freeAim||m.chooseWeapon||m.battle)&&!f.crashed&&!watch.active)m.action=true},hud(){hide=!hide;ui()},throttle(n){
      if(m.refueling)m.refueling.powerChange=true;
      if(!f.deckParked&&!f.arrest&&!f.tow)f.lever=clamp(f.lever+n);
    },pause:pauseMenu,showMap},settings);
  let resizeGeneration=0;
  function resize(){
    calibration.cancel();
    resizeGeneration++;
    graphics.resize(sizing.layout(innerWidth,innerHeight,devicePixelRatio||1));
    const dpr=Math.min(2,devicePixelRatio||1);
    hud.width=Math.round(innerWidth*dpr);hud.height=Math.round(innerHeight*dpr);
    c.setTransform(dpr,0,0,dpr,0,0);
    if(staged)render(0,center);
  }
  window.addEventListener('resize',resize);resize();
  // Compile the actual forward, reflection and exterior passes before
  // control is handed to the player. First camera change is now a view
  // change with the same textures and programs already resident on the GPU.
  await preparing('Warming cockpit lighting');
  const sample=new Flight(missions[0].start,ground,()=>{}),check=sortie(0),sky=weather(settings.weather);
  attach(sample,check,settings.loadout);
  const center={orbitX:0,orbitY:0};
  const probe={...center,benchmark:true};
  graphics.draw(sample,check,probe,0,1,sky,0);
  await preparing('Checking exterior cameras');
  function drawProbe(){
    sample.time+=1/60;
    sample.pos.addScaledVector(sample.forward,sample.speed/60);
    graphics.draw(sample,check,probe,1/60,0,sky,0);
  }
  drawProbe();
  let testing=false;
  async function runBenchmark(visible=()=>true){
    if(testing||run||staged||!sizing.enabled()||document.hidden)return null;
    calibration.cancel();
    const generation=resizeGeneration,prior=sizing.tier;
    const valid=()=>!document.hidden&&!run&&!staged&&generation===resizeGeneration&&sizing.enabled()&&visible();
    testing=true;
    let measured=false;
    try{
      // Always start the same pass at the same place, including a re-test
      // after an override. Use the live renderer and its full effect mask.
      sample.pos.fromArray(missions[0].start.pos);sample.time=0;
      const result=await benchmark({gl,draw:drawProbe,valid,select:calibration.select});
      if(!result||!valid())return null;
      calibration.apply(result);
      measured=true;
      return result;
    }finally{
      testing=false;
      if(!measured&&generation===resizeGeneration&&sizing.enabled()&&sizing.tier!==prior)
        graphics.resize(sizing.trial(prior));
    }
  }
  function frameCost(dt){
    dt=sizing.interval(dt);
    if(sizing.sample(dt,graphics.unscaled))graphics.resize(sizing.scale);
    else graphics.sampleFrame(dt);
  }
  warmChart();
  await preparing('Flight systems ready');
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){calibration.cancel();flights.flush()}
  });
  canvas.addEventListener('webglcontextlost',calibration.cancel);
  window.addEventListener('pagehide',event=>{
    if(event.persisted)flights.flush();
    else endFlight('pagehide');
  });
  const coach=$('coach'),flightbar=document.querySelector('.flightbar');
  let coachedPad,coachedTilt;
  function instruction(node,key,label){
    const cap=node.firstElementChild,text=node.lastElementChild;
    if(cap.hidden!==!key)cap.hidden=!key;
    if(cap.textContent!==key)cap.textContent=key;
    if(text.textContent!==label)text.textContent=label;
  }
  function ui(){
    $('task').hidden=hide||!m.id&&!m.sandbox;
    $('taskName').textContent=net?.room?.title||missions[m.id].name;
    flightbar.hidden=hide;
    fuelButton.setAttribute('aria-keyshortcuts',settings.bindings?.N??'N');
    coach.hidden=true;
    coachedPad=undefined;
  }
  const tape=recorder(),reel=highlights(tape);
  const review=flightReview(tape,graphics,sound);
  const silent=()=>sound.update(.02,{paused:true});
  const radio=flightRadio(sound);
  function disarmSeat(){
    f?.interruptLaunch();
    resetEject(m);
    $('ejectHold').hidden=true;
  }
  window.addEventListener('blur',disarmSeat);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)disarmSeat()});
  function pause(){
    disarmSeat();
    if(run&&!net)tape.record(f,m,w,flash,true);
    watch.reset();impactAudio.reset();
    staged=false;run=false;paused=true;cancelAnimationFrame(raf);input.set(false);
    silent();radio.pause();
  }
  function resume(){
    if(run||net?.room?.paused)return;
    staged=false;paused=false;last=performance.now();run=true;input.set(!menuOpen);
    radio.resume();
    cadence.reset();ui();raf=requestAnimationFrame(frame);
  }
  // A personal multiplayer menu blocks controls only. The simulation must
  // keep sending poses, handling damage and counting down team respawns.
  function matchOverlay(open,frozenFrame=false){
    if(!net||net.room?.phase!=='playing')return;
    if(open!==menuOpen){
      menuOpen=open;
      if(open){
        disarmSeat();
        m.action=m.switchTarget=m.chooseWeapon=false;
        watch.reset();
      }
      input.set(!open&&run);
      if(!open&&run)ui();
    }
    if(net.room.paused){
      m.action=m.switchTarget=m.chooseWeapon=false;
      if(run)pause();
      // The pause notification can arrive before the final damage page.
      // Refresh the frozen landscape without ticking flight or ordnance.
      if(frozenFrame&&net.frame&&formation){
        m.worldTime=net.frame.time;
        formation.world(m,net.frame,0,play,f.pos,true);
        render(0,{...center});
      }
    }
    else if(!run)resume();
  }
  const shortcuts=['weapon','nextTarget','reload','dropTanks'].map(id=>$(id).querySelector('kbd'));
  function shortcut(index,key){
    const node=shortcuts[index];
    if(node.textContent!==key)node.textContent=key;
  }
  function render(dt,u){
    u.weaponCamera=watch.active?watch:null;
    graphics.camera.userData.hideGlass=hide||watch.active;
    const orbit=graphics.draw(f,m,u,dt,view,w,flash);
    $('flight').classList.toggle('wreck',!!f.crashed&&!m.rescue);
    $('flight').classList.toggle('recovering',!!m.rescue);
    $('flight').classList.toggle('imaging',!!m.strike?.optics&&!m.rescue);
    $('flight').classList.toggle('following',watch.active);
    updateBattleHud($('flight'),m,touch);
    const arming=$('ejectHold');
    arming.hidden=!m.ejectProgress||f.crashed;
    if(!arming.hidden){
      instruction(arming.firstElementChild,u.ejectKey||'E','Hold to eject');
      arming.lastElementChild.value=m.ejectProgress;
    }
    const guide=!hide&&!f.crashed&&!watch.active&&!m.ejectProgress&&!m.button&&!m.strike?.optics&&
      deckCue(f,m,u,touch,towHoldSeconds);
    if(deckGuide.hidden!==!guide)deckGuide.hidden=!guide;
    if(guide){
      instruction(deckGuide.firstElementChild,guide.key||'',guide.label);
      const bar=deckGuide.lastElementChild;
      if(bar.hidden!==(guide.progress==null))bar.hidden=guide.progress==null;
      if(!bar.hidden){
        if(bar.getAttribute('aria-label')!==guide.label)bar.setAttribute('aria-label',guide.label);
        bar.value=guide.progress;
      }
    }
    if(f.crashed||watch.active){
      c.clearRect(0,0,innerWidth,innerHeight);
      if(m.rescue)drawRescueHud(c,innerWidth,innerHeight,f,m,u,touch,ground);
      return;
    }
    if(touch)input.sync?.(f);
    u.gearKey=settings.bindings?.G||'G';
    drawHud(c,innerWidth,innerHeight,f,m,graphics.camera,w,view,orbit,u,hide,flash,touch,settings.readability);
    const trigger=$('trigger');
    trigger.hidden=!m.button||hide&&!touch;
    if(!trigger.hidden){
      const key=u.gamepad?'View':'Space';
      if(trigger.firstElementChild.textContent!==key)trigger.firstElementChild.textContent=key;
      if(trigger.lastElementChild.textContent!==m.button)trigger.lastElementChild.textContent=m.button;
      trigger.classList.toggle('ready',!!m.ready||m.button==='Arm');
    }
    const orders=$('orders');
    const optics=!!m.strike?.optics;
    orders.classList.toggle('sensorCall',optics&&!m.strike.pilotView&&m.id===24);
    orders.hidden=hide||optics&&!m.strike.pilotView&&m.id!==24||!m.transmission||f.time>(m.captionUntil??m.until);
    if(!orders.hidden&&orders.dataset.line!==m.transmission){
      const line=m.transmission;
      orders.dataset.line=line;
      const call=/^([A-Za-z ]{1,18}?)\s+[·•\/]\s+(.+)/u.exec(line);
      // Keep the call sign with the subtitle on compact screens, where
      // the fixed-width speaker column is hidden by the flight controls.
      orders.firstElementChild.textContent=call?.[1]??'Overwatch';
      orders.lastElementChild.textContent=call?.[2]??line;
      orders.lastElementChild.dataset.speaker=call?call[1]+' · ':'';
    }
    const kit=f.loadout;
    $('flightKit').hidden=hide||!kit;
    if(kit){
      const bindings=settings.bindings;
      const drop=$('dropTanks'),fuel=sampleFuel(f,m,touch,toast,bindings?.N);
      drop.hidden=!kit.extra||kit.droppedAt>=0||f.losses>=2||f.grounded;
      if(fuel){
        fuelButton.disabled=!!m.id;
        fuelButton.firstElementChild.textContent=fuel.label;
        fuelButton.title=fuel.note;
        fuelButton.setAttribute('aria-pressed',String(!!fuel.mark||!!fuel.donor));
        fuelButton.classList.toggle('low',!!fuel.level);
        fuelButton.classList.toggle('critical',fuel.level===2);
        const hint=fuelButton.lastElementChild;
        hint.hidden=!fuel.level&&!fuel.mark&&!fuel.flyable;
        if(!hint.hidden)instruction(hint,touch?'':bindings?.N??'N',fuel.hint);
        if(!drop.hidden){
          const label='Drop tanks'+(touch?'':'  −'+fuel.tanks+' kg');
          if(drop.lastElementChild.textContent!==label)drop.lastElementChild.textContent=label;
          drop.title='Drop '+fuel.tanks+' kg of external fuel';
        }
      }
      const activeStore=missionWeapon(m);
      $('weapon').hidden=!activeStore&&!optics&&!m.battle&&(m.online||m.id!==0||!(kit.missiles||kit.bombs||m.freeAim));
      shortcut(0,u.gamepad?'D-pad ←':optics?'X':bindings?.Q??'Q');
      shortcut(1,u.gamepad?'R3':net?'Y':'T');
      shortcut(2,u.gamepad?'D-pad →':bindings?.R??'R');
      shortcut(3,u.gamepad?'L3':bindings?.J??'J');
      const selected=m.battle?({air:'Dogfight',bomb:'Base · Bomb',missile:'Base · MSL'}[m.baseMode]||'Dogfight'):optics?(m.strike.pilotView?'Sensor':'Pilot view'):m.freeAim||m.sandbox&&kit.selectedStore?weaponCode(kit,m.air):activeStore||'Weapon';
      const labelNode=$('weapon').lastElementChild;
      if(labelNode.textContent!==selected)labelNode.textContent=selected;
      $('nextTarget').hidden=!!m.battle&&m.baseMode!=='air'||!(m.airTracks?.length>1||m.sandbox&&(m.online||m.freeAim||m.enemies&&m.targets));
      showReload($('reload'),f,m);
    }
    const tilt=touch&&$('stick').hidden;
    if(m.id||m.sandbox){
      if(m.online&&m.scores){
        for(const team of ['red','blue']){
          const label=$(team+'Kills'),count=String(m.scores[team]);
          if(label.textContent!==count)label.textContent=count;
        }
        if($('duel').dataset.team!==m.team)$('duel').dataset.team=m.team;
      }
      const photo=m.id===3&&m.idRemaining!==undefined;
      $('exposure').hidden=!m.radar&&!photo&&!m.order?.line;
      if(photo){
        const left=Math.ceil(m.idRemaining),speed=Math.round(Math.abs(m.closing)/5)*5;
        const trend=speed<10?'Speed matched':(m.closing>0?'Closing ':'Opening ')+speed+' kt';
        const line=m.opposition?.run?'ID clock paused  ·  Evade':Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+'  ·  '+trend;
        if($('exposure').textContent!==line)$('exposure').textContent=line;
        $('exposure').classList.toggle('hot',left<=15||m.closing>100&&m.lastRange<2100);
      }else if(m.radar){
        const line=m.exposure>.004?'Radar exposure  '+Math.round(m.exposure*100)+'%':'Below radar';
        if($('exposure').textContent!==line)$('exposure').textContent=line;
        $('exposure').classList.toggle('hot',m.exposure>.01);
      }else if(m.order){
        const strip=$('exposure');
        if(strip.textContent!==m.order.line)strip.textContent=m.order.line;
        strip.classList.toggle('hot',m.order.missed);
      }
      instruction($('taskText'),taskKey(settings,u.gamepad,m,f,tilt),m.text);
      $('progress').firstElementChild.style.width=clamp(m.ratio)*100+'%';
    }
    if(notification<=f.time && $('notice').textContent)$('notice').textContent='';
    const blocked=!run||menuOpen||hide||!!m.refueling||!settings.hints||!orders.hidden||!deckGuide.hidden||
      touch&&!$('task').hidden||!clearForHints(f,m,u,view);
    if(!blocked&&(coachedPad!==!!u.gamepad||coachedTilt!==tilt)){
      coachedPad=!!u.gamepad;coachedTilt=tilt;
      coach.innerHTML=hintStrip(openingHints(settings,coachedPad,m,locations[settings.location],tilt));
    }
    const hidden=!!blocked||!coach.firstElementChild;
    if(coach.hidden!==hidden)coach.hidden=hidden;
  }
  function start(id,session=null,respawn=false,storyFlags=null){
    calibration.cancel();
    sound.stopSpeech();
    if(!respawn)menuOpen=false;
    if(respawn)finishCombat(m,'respawn');
    else endFlight('restart');
    pause();radio.reset();
    // Replacing a pilot's aircraft must not revive a single bridge, tree
    // or ship. Only a new sortie starts with a pristine landscape.
    const world=respawn&&session&&session===net?formation?.world:undefined;
    if(!world){
      resetTerrain();resetScenery();resetWorld();
      if(session)setMatchCraters(true);
    }
    net=session;formation=net?createFormation(net,world):null;
    $('flight').classList.toggle('online',!!net);
    $('notice').textContent='';
    graphics.resize(sizing.scale);
    f=new Flight(net?net.spawn():id?missions[id].start:locations[settings.location||0].start,ground,play,riverWater);
    m=sortie(id,net?{}:id?{...settings,storyFlags}:settings);m.weather=net?0:settings.weather;
    if(!net&&m.sandbox)sound.prepareRadio(0);
    if(net)Object.assign(m,{online:true,sandbox:true,enemies:true,air:true,heard:true,playerId:net.id});
    attach(f,m,net?presets.Dogfight:settings.loadout);
    const practice=!net&&!id&&locations[settings.location]?.tanker;
    if(!id){
      startTankers(m,{practice,seed:net?net.room.code+':'+net.room.match:undefined,time:net?.frame?.time||0});
      if(practice){
        f.fuel=f.fuelCapacity*.42;
        selectTanker(f,m,0);
      }
    }
    if(!respawn){view=settings.view;hide=false}
    w=weather(m.weather);blendWeather(w,m.weather,15,f,graphics.noise);flash=thunderAt=0;nextFlash=5+Math.random()*4;
    notification=0;
    // The flight controls already show the live weapon, target, chat and
    // trigger bindings. Keep mode-specific resupply information separate.
    if(net&&!respawn&&['dogfight','hill'].includes(net.room?.mode))toast('4 missiles  ·  Empty racks reload in 12 s',5);
    else if(net&&!respawn&&net.room?.mode!=='teams')toast('4 missiles  ·  Land and stop for service',5);
    if(!net&&!id&&settings.location===10)toast('Aim for the wires  ·  Idle throttle on touchdown',7);
    if(!net&&!id&&settings.location===7)toast('After liftoff, climb and turn right to 180°',10);
    beginCombat(f,m);
    tick(f,m,0,play,toast,ground);
    tape.clear();reel.reset();
    if(net)formation.update(f,m,0,play,toast);
    else tape.record(f,m,w,flash,true);
    staged=!!id;ui();render(0,{...center,gamepad:!!standardPad()});
    if(respawn)flights.respawn(f,m);
    else if(!id)flights.start(f,m,view,settings.location||0);
    if(!id){play('launch');resume()}
  }
  function flyMission(){
    if(!m?.id||run||flights.active)return;
    flights.start(f,m,view,settings.location||0);
    play('launch');resume();
  }
  function frame(now){
    if(!run)return;
    if(!cadence.due(now,flightRates[settings.flightLimit])){raf=requestAnimationFrame(frame);return}
    const raw=(now-last)*.001,dt=clamp(raw,.0001,.075);last=now;
    const controls=menuOpen?null:input.poll(m.rescue,dt);if(!run)return;
    const u=menuOpen?{pitch:0,roll:0,yaw:0,throttle:0,orbitX:0,orbitY:0,deckBlocked:true}:controls;
    if(f.time>.3)frameCost(raw);
    const observer=m.rescue?{pos:m.rescue.pos,time:f.time+f.crashTime}:f;
    blendWeather(w,net?0:settings.weather,dt,observer,graphics.noise);
    const autopilot=!f.crashed&&m.strike?.optics?strikeControls(f,m,u,dt,settings.assist):null;
    if(!autopilot&&!f.crashed)watch.before(f,m,u,dt);
    // Resolve fresh cuts and missing structures before testing wheels or
    // the nose against them, including the first tick after a reconnect.
    if(net?.frame?.worldDamage!==m.networkFrame?.worldDamage&&net?.frame?.worldDamage){
      formation.world(m,net.frame,0,play,f.pos,net.reconnecting);
    }
    const steps=Math.ceil(dt*120);
    recordActors(f,m);
    for(let i=0;i<steps&&!f.crashed;i++){
      const pilot=autopilot||(watch.active?weaponAssist(f,u,settings.assist,m):u);
      if(pilot!==u&&f.deckParked)pilot.deckBlocked=true;
      f.step(dt/steps,pilot,settings.assist,w.storm*clamp((4700-f.alt)/1300));
      if(m.tankers)serviceStep(f,m,dt/steps,u,play,toast,net,watch.active);
      if(!net&&buzzCity(f))play('glass');
      if(!f.crashed&&!f.grounded){
        const offset=net?(m.worldTime??net.frame?.time??f.time)-f.time+dt*(i+1)/steps:0;
        coastalContact(f,m,dt/steps,(w.startTime||0)+offset);
      }
      flights.step();
      if(f.queue.length){toast(f.queue.shift(),2.5);if(f.losses>=4&&view===1)view=2}
      if(f.failure)break;
    }
    if(w.storm>.51&&(w.variable<.5||w.rain>.18||w.mist>.4)&&observer.time>=nextFlash&&observer.pos.y<3900){
      flash=1;nextFlash=observer.time+6+Math.random()*9;thunderAt=observer.time+.8+Math.random()*1.95;
    }
    if(thunderAt&&observer.time>thunderAt){thunderAt=0;play('thunder')}
    flash*=Math.exp(-dt*7);
    if(m.done&&watch.active&&m.blast)m.blastAge+=dt;
    tick(f,m,dt,play,toast,ground);
    if(!net&&m.id)opposition(f,m,dt,play,toast,ground);
    radio.update(f,m);
    if(m.id&&!m.rescue)sampleSortie(f,m,dt);
    if(!m.done&&!m.rescue&&f.losses>=5)beginRescue(f,m,ground);
    if(!m.rescue)holdEject(f,m,u,dt,ground);
    const respawn=formation?.update(f,m,dt,play,toast);
    if(!respawn)actorContact(f,m);
    flights.sample();
    if(respawn)return start(0,net,true);
    if(flights.active){
      combat(f,m);
      const winner=m.battle?.winner||m.contest?.winner;
      if(m.formationWon)endFlight(winner&&winner!==m.team?'failed':'complete');
    }
    if(!m.done&&!m.rescue&&f.crashed)beginRescue(f,m,ground);
    if(m.rescue){
      if(!m.rescue.time){
        input.disableTilt();watch.reset();hide=false;
        flightbar.hidden=false;
      }
      stepRescue(f,m,u,dt,ground,w);
    }else if(!autopilot)watch.after(f,m,dt);
    impactAudio.update(f,m);
    if(f.crashed){
      aircraftImpact(f,m);
      f.crashTime+=dt;
      if(m.tankers)serviceStep(f,m,dt,u,play,toast,net);
      f.impact=.175*Math.exp(-5*f.crashTime);
      silent();
    }else{
      const live=!!m.storyFlight||!!m.opposition||m.sandbox&&(!net||net.room?.phase==='playing'&&m.code!=='SYNC');
      const target=live&&!m.rescue&&!m.done&&missileTarget(m,f);
      sound.update(dt,{...f,storm:w.storm*clamp((4000-f.alt)/1100),rain:w.rain||0,mist:w.mist||0,
        cockpit:view===1&&!watch.active,paused,threat:live?m.threat:0,
        incoming:target==='pilot',escortUnderFire:target==='escort'});
    }
    if(!net){
      tape.record(f,m,w,flash);
      if(m.id)reel.collect(f,m);
    }
    render(dt,u);
    // A deliberate cut skips the recovery report. The multiplayer server
    // owns its own countdown and team spawn, and never takes this branch.
    if(!net&&m.rescue?.status==='cut'&&m.rescue.elapsed>=.9){
      const id=m.id;
      if(requireNewBuild?.()){pause();endFlight('crash');return}
      if(id)endFlight('crash');
      start(id,null,!id,id>=26?settings.storyFlags:null);
      if(id)flyMission();
      return;
    }
    const finished=m.rescue?m.rescue.status!=='descending'&&m.rescue.elapsed>=3.2:
      (f.failure&&(!f.crashed||f.crashTime>3.6))||m.done;
    if(!net&&!watch.active&&finished){
      if(m.done)radio.finish(m);
      pause();
      endFlight(f.crashed?'crash':f.failure?'failed':'complete');
      if(m.done&&m.id&&!f.crashed&&!f.failure&&!m.rescue){
        playMissionFilm({tape:reel.take(),f,m,name:missions[m.id].name,ground,graphics,sound,
          onFinish(){
            // Restore the pilot's view before showing the report or allowing
            // Continue. The film never becomes a frame of the flight recorder.
            render(0,center);
            result(f,m);
          }
        });
      }else result(f,m);
    }else raf=requestAnimationFrame(frame);
  }
  let cover,inspection;
  return {
    stats:graphics.stats,hangar:graphics.hangar,
    practice:()=>!net&&m?.id===0?m:null,
    runBenchmark,cancelMenuBenchmark:calibration.cancel,autoProfile:()=>sizing.recommended,
    get graphicsTarget(){return sizing.target},
    get benchmark(){return sizing.measurement},
    titleFrame(dt,dispatch,orbit,stamp=null){
      if(run||staged||testing)return;
      if(!cover)cover=titleShot();
      // During a trial, keep the preset's full scenery and cloud budgets.
      // Ordinary menu frames may scale them without training the profile.
      calibration.menuFrame(document.hidden||orbit?.held?null:stamp,measuring=>{
        if(!measuring&&dt>0)graphics.sampleFrame(dt*(settings.autoQuality?sizing.target/minimumFPS:1));
        drawTitleFrame(graphics,cover,settings.loadout,dt,dispatch,orbit,settings.weather,measuring);
      });
      c.clearRect(0,0,innerWidth,innerHeight);
    },
    start,flyMission,endFlight,pause,resume,matchOverlay,toast,touchControls,resize,cycle,view:change,disableTilt:input.disableTilt,
    review(close){
      c.clearRect(0,0,innerWidth,innerHeight);
      $('flight').hidden=true;
      review(()=>{
        $('flight').hidden=false;render(0,center);
        close();
      });
    },
    showcase(orbitX=0,orbitY=0,range=1,angle=0,elapsed=0){
      calibration.cancel();
      if(run)pause();
      if(inspection?.angle!==angle)inspection={...portrait(angle),angle};
      const scene=inspection;
      f=scene.f;w=scene.w;m=previewMission(scene,settings.loadout);
      f.time=angle===2?elapsed:0;
      graphics.camera.userData.hideGlass=false;
      graphics.draw(f,m,{orbitX,orbitY,range,angle,transform:scene.transform},0,3,w,0);
      c.clearRect(0,0,innerWidth,innerHeight);
    },map:(canvas,device)=>drawMap(canvas,f,m,!net&&settings.weather===3?w.condition||'Variable':'',device),
    continueFlight(){
      m=sortie(0,settings);f.missionFuel=false;m.loadout=f.loadout;m.heard=true;m.weather=settings.weather;
      startTankers(m,{time:f.time});
      beginCombat(f,m);flights.start(f,m,view);
      radio.reset();play('silence');resume();
    }
  };
}
