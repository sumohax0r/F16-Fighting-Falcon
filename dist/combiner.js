import {sortieStatus,sortieWeapon,threatWarning} from './sortie-hud.js';
import {missileCue,drawSeeker} from './seeker.js';
import * as T from './three.module.js';
import {clamp,DEG,RAD,NM,FT,rangeLabel,headingText} from './flight.js';
import {activeWeaponLabel,weaponLabel,lowFuel,criticalFuel} from './payload.js';
import {baseTarget,battleWeapon,battleCue} from './battle-hud.js';
import {guidance,waypoint,waypointCue} from './navigation.js';

// The same contour cuts the laminated combiner and the projection aperture.
// The virtual image is at optical infinity. Each point on the pane selects
// the projector ray from the moving design eye. Nothing is drawn off glass.
export const glassOutline=[[-175,179],[-197,65],[-207,-168],[-166,-222],[-147,-230],
  [147,-230],[166,-222],[207,-168],[197,65],[175,179]];
const {sin,cos,atan2,abs,tan,round,max,min}=Math;
// Crop the empty margins in the uploaded image, without changing the
// 1390-pixel focal length or the size and position of any projected cue.
const layout=.84,focal=1390/layout,width=704,height=576,cx=width/2,cy=height/2;
const sides=[-1,1],dashes=[12,7],solid=[];
// A single-stroke vector character set. The generator traces both labels
// and flight symbology with the same beam diameter. Each pair is an XY
// point on the character grid, with spaces for pen-up transitions.
const strokes={
  0:'200207294967624020',1:'123039 1959',2:'0210506263080969',
  3:'006034546567491907',4:'4950400666',5:'600004446667491907',
  6:'50130407194967665505',7:'00606229',8:'140302105062635414 1406071959676654',
  9:'65150302204062674919',A:'090320406369 0565',B:'09004062635404 5465674909',
  C:'6250100207194967',D:'09004062674909',E:'60000969 0454',F:'600009 0454',
  G:'62501002071949676535',H:'0009 0464 6069',I:'0060 3039 0969',
  J:'106067491907',K:'0009 0660 2469',L:'000969',M:'0900356069',N:'09006960',
  O:'200207294967624020',P:'09005062635505',Q:'200207294967624020 4669',
  R:'09005062635505 3569',S:'625010020314556667591907',T:'0060 3039',
  U:'000719596760',V:'003960',W:'00092935596960',X:'0069 6009',Y:'003560 3539',
  Z:'00600969','-':'0565','.':'3938','+':'0565 3238','/':'0960','%':'0960 0002222000 4749696747',
  ':':'3233 3738','·':'3435','•':'3435','°':'201112233342413020',',':'3829','×':'1267 1762',' ':''
};
for(const [glyph,trace] of Object.entries(strokes)){
  strokes[glyph]=trace.split(' ').map(t=>Array.from(t,Number));
}
export function projector(deck){
  const geo=new T.ShapeGeometry(new T.Shape(glassOutline.map(([x,y])=>new T.Vector2(x,-y))));
  const panel=document.createElement('canvas');panel.width=width;panel.height=height;
  const c=panel.getContext('2d',{alpha:false});
  // Leave black texels at the clamp boundary, even for long callsigns.
  c.beginPath();c.rect(3,3,width-6,height-6);c.clip();
  c.lineWidth=3.05;c.lineJoin='round';c.lineCap='round';c.textBaseline='middle';c.textAlign='center';
  c.strokeStyle=c.fillStyle='#fff';
  const tex=new T.CanvasTexture(panel);
  tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;
  const unis={imagePlane:{value:tex},gain:{value:1},sunBeam:{value:new T.Vector4()},
    reflection:{value:new T.Vector3()}};
  const mat=new T.ShaderMaterial({
    uniforms:unis,depthWrite:false,transparent:true,toneMapped:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    vertexShader:`varying vec3 opticalRay;
      varying vec2 plate;
      varying vec3 paneNormal;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        opticalRay=p.xyz-cameraPosition;
        paneNormal=normalize(modelMatrix[2].xyz);
        plate=position.xy/vec2(205.,229.);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`uniform sampler2D imagePlane;
      uniform float gain;
      uniform vec4 sunBeam;
      uniform vec3 reflection;
      varying vec3 opticalRay,paneNormal;
      varying vec2 plate;
      const vec2 texel=1./vec2(${width}.,${height}.);
      void main(){
        vec2 q=opticalRay.xy/max(.01,-opticalRay.z);
        float r2=dot(plate,plate);
        // Keep boresight registered. The wedge and curvature of the outer
        // laminate bend peripheral tape strokes by a few projector pixels.
        vec2 wedge=plate*vec2(.0044,.0038)*r2+vec2(.0018*plate.x*plate.y,-.0015*plate.x*plate.x);
        vec2 uv=.5+texel*(1390.*q+896.*wedge*smoothstep(.014,.21,r2));
        float mask=(1.-smoothstep(.285,.319,max(abs(q.x),abs(q.y))))*
                   (1.-smoothstep(.82,1.64,r2));
        // Reflected sunlight competes with the phosphor image. A wider
        // scattering band follows the pilot's eye across the curved pane.
        vec3 view=normalize(opticalRay);
        vec3 reflected=reflect(view,normalize(paneNormal+vec3(plate*.017,0.)));
        float spec=clamp(dot(reflected,sunBeam.xyz),0.,1.);
        float glint=pow(spec,49.)+.54*pow(spec,388.);
        float haze=pow(clamp(dot(view,sunBeam.xyz),0.,1.),14.);
        float streak=reflected.y-.53*reflected.x-.27;
        float spill=exp(-streak*streak*139.)*(.3+.7*abs(plate.x));
        float glare=sunBeam.w*(.49*glint+.19*haze+.06*spill);
        float beam=texture2D(imagePlane,uv).r;
        vec2 px=texel*1.45;
        float scatter=.25*(texture2D(imagePlane,uv+vec2(px.x,0.)).r+
          texture2D(imagePlane,uv-vec2(px.x,0.)).r+texture2D(imagePlane,uv+vec2(0.,px.y)).r+
          texture2D(imagePlane,uv-vec2(0.,px.y)).r);
        // Restore contrast at the stroke edge after bilinear resampling.
        // Local spread also gives the glass a little extra density around
        // each glyph when seen against a very bright cloud.
        // Reuse the symmetric edge taps for a tight phosphor halo. It
        // fades inside the stroke, without blurring each canvas path.
        float core=clamp(1.104*beam-.104*scatter,0.,1.);
        float halo=.61*scatter*(1.-beam);
        float power=.90*mask*gain*(1.-.113*r2)*(1.-.29*glare);
        vec3 glow=vec3(.012,.26,.076)*halo;
        vec3 light=vec3(.059,.715,.126)*core+vec3(.128,.109,.134)*core*core+glow;
        vec3 sheen=glare*reflection+spill*vec3(.008,.018,.021);
        // Partial transmission lets the canopy reflection, scenery and
        // the sunlit bevel remain visible even through the beam core.
        float tint=.065*smoothstep(-.18,.87,plate.y);
        float contrast=.584*core+.74*max(0.,scatter-.54*core)+.22*halo;
        float coverage=min(.673,tint+.91*mask*contrast)*(1.-.25*glare);
        gl_FragColor=vec4(light*power+sheen,coverage);
      }`
  });
  const pane=new T.Mesh(geo,mat);
  pane.position.z=14.1;pane.renderOrder=14;
  pane.name='Collimated flight display';deck.add(pane);
  const up=new T.Vector3(),ray=new T.Vector3(),axis=new T.Vector3(1,0,0);
  const inverse=new T.Quaternion();
  let lastFlight=null;
  let last=-1,lastWarn='',lastMark,lastCode,lastTarget,lastStore;
  function path(...p){
    c.beginPath();c.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);
    c.stroke();
  }
  function circle(x,y,r){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke()}
  function text(s,x,y,size=24){
    s=String(s).toUpperCase();
    if(!s)return;
    const scale=size*.078,advance=scale*8.6;
    const centerX=x,centerY=y;
    x-=advance*(s.length-1)*.5+scale*3;y-=scale*4.5;
    c.beginPath();
    for(let k=0;k<s.length;k++){
      const glyph=strokes[s[k]];
      if(!glyph){
        c.font='500 '+size+'px Mono, monospace';c.fillText(s,centerX,centerY);return;
      }
      for(const path of glyph){
        if(!path.length)continue;
        c.moveTo(x+scale*path[0],y+scale*path[1]);
        for(let i=2;i<path.length;i+=2)c.lineTo(x+scale*path[i],y+scale*path[i+1]);
      }
      x+=advance;
    }
    c.stroke();
  }
  function tape(side,value,step,unit){
    const x=side*252,y=-5,w=side<0?44:60;
    const a=String(round(value));
    c.strokeRect(x-w,y-19,2*w,38);
    text(a,x,y,a.length>4?30:33);
    text(unit,x,y+39,19);
    const tick=value/step,start=max(0,Math.ceil(tick-136/26)),end=tick+136/26;
    c.beginPath();
    for(let i=start;i<=end;i++){
      const dy=(tick-i)*26;
      if(abs(dy)<28)continue;
      c.moveTo(side*193,y+dy);c.lineTo(side*(i%2?207:218),y+dy);
    }
    c.stroke();
    for(let i=start+start%2;i<=end;i+=2){
      const dy=(tick-i)*26;
      if(dy<=-28||dy>59)text(i,x,y+dy,20);
    }
  }
  function cue(position,f,selected,m,lock){
    ray.copy(position).sub(f.pos).applyQuaternion(inverse);
    const dist=ray.length();
    const scale=focal/max(.01,-ray.z);
    let x=ray.x*scale,y=-ray.y*scale;
    if(abs(x)>165||abs(y)>179||ray.z>=0){
      if(!selected)return;
      const a=atan2(y,x);
      c.save();c.translate(cos(a)*160,sin(a)*166);c.rotate(a);
      path(-11,-11,5,0,-11,11);
      if(lock)drawSeeker(c,-28,0,11,m,'#fff','#fff');
      c.restore();
    }else{
      const r=selected?21:11;
      const base=selected&&m&&baseTarget(m);
      if(base){
        const h=r*1.4;
        path(x,y-h,x+h,y-h*.54,x+h,y+h*.54,x,y+h,x-h,y+h*.54,x-h,y-h*.54,x,y-h);
      }else if(lock){
        drawSeeker(c,x,y,27,m,'#fff','#fff');
      }else if(selected&&m&&(m.storyFlight&&(m.button||m.aim||m.bomb||m.id===21&&m.index<2)||m.sandbox||m.id===3||m.id===5||m.id===7||m.strike&&m.phase>0&&m.phase<3||m.id===6&&m.phase===1)){
        circle(x,y,r);if(m.ready)circle(x,y,r+7);
        if(m.aim>.004){c.beginPath();c.arc(x,y,r+13,-Math.PI/2,Math.PI*(2*m.aim-.5));c.stroke()}
      }else path(x,y-r,x+r,y,x,y+r,x-r,y,x,y-r);
      if(base)text(base+' '+(dist/NM).toFixed(1),clamp(x,-125,125),y+(y>105?-47:47),20);
      else if(selected&&!m.air&&m.surfaceLabel)
        text(m.surfaceLabel+' '+(dist/NM).toFixed(1),clamp(x,-118,118),y+(y>105?-46:46),19);
      else if(selected&&!m.storyFlight)text((dist/NM).toFixed(1),x,y+(lock?(y>60?-54:54):42),21);
      if(lock)return y;
    }
  }
  return (f,m,w,cam)=>{
    pane.visible=!cam.userData.hideGlass;
    if(!pane.visible)return;
    const night=w.night||0,gold=w.gold||0;
    unis.gain.value=1-.105*(w.storm||0)-.045*gold;
    // The laminate catches warm sunset light or a weaker, cooler moon.
    unis.reflection.value.set(.201+.041*gold-.103*night,.187-.026*gold-.05*night,.122-.046*gold+.093*night);
    inverse.setFromAxisAngle(axis,f.aoa).premultiply(f.rot).invert();
    if(w.sun){
      up.copy(w.sun).applyQuaternion(inverse);
      unis.sunBeam.value.set(up.x,up.y,up.z,(1-.79*(w.storm||0))*(1-.89*(w.mist||0))*(1-.72*night));
    }else unis.sunBeam.value.set(0,0,0,0);
    // Collimation itself is evaluated at display rate. The source avionics
    // feed is allowed to refresh more slowly, like the two MFDs.
    if(f===lastFlight&&f.time>0&&f.time>=last&&f.time-last<.029&&m.warning===lastWarn&&waypoint(f)===lastMark&&m.code===lastCode&&m.target===lastTarget&&lastStore===m.loadout?.selectedStore)return;
    last=f.time;lastFlight=f;lastWarn=m.warning;lastMark=waypoint(f);lastCode=m.code;lastTarget=m.target;lastStore=m.loadout?.selectedStore;
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,width,height);
    c.setTransform(layout,0,0,layout,cx,cy);
    up.set(0,1,0).applyQuaternion(inverse);
    const pitch=Math.asin(clamp(-up.z,-1,1)),bank=atan2(-up.x,up.y);
    const fp=clamp(focal*tan(f.aoa),-125,159);
    // The horizon and flight path share the terrain projection.
    c.save();c.beginPath();c.rect(-177,-205,354,376);c.clip();c.rotate(bank);
    for(let a=-90;a<=90;a+=5){
      if(abs(pitch-a*RAD)>.29)continue;
      const y=focal*tan(pitch-a*RAD);
      if(y< -190||y>156)continue;
      for(const s of sides){
        const start=s*(a===0?62:40),end=s*(a===0?176:108);
        if(a<0)c.setLineDash(dashes);
        path(start,y,end,y);if(a<0)c.setLineDash(solid);
        if(a!==0){
          path(end,y,end,y+Math.sign(a)*12);
          text((a<0?'-':'')+String(abs(a)),s*136,y,22);
        }
      }
    }
    c.restore();
    // Boresight cross and winged velocity vector.
    path(-14,-121,14,-121);path(0,-135,0,-107);
    circle(0,fp,15.6);path(-52,fp,-16,fp);path(16,fp,52,fp);path(0,fp-16,0,fp-34);
    if(f.aoa>.115)path(-28,fp+25,-16,fp+25);
    tape(-1,f.ias,10,'KTS');tape(1,f.alt*FT,100,'FT');
    const heading=(360+f.heading*DEG)%360;
    c.beginPath();
    for(let i=Math.ceil((heading-19)/5)*5;i<=heading+19;i+=5){
      const x=(i-heading)*12.7;
      c.moveTo(x,-258);c.lineTo(x,i%10?-272:-283);
    }
    c.stroke();
    for(let i=Math.ceil((heading-19)/10)*10;i<=heading+19;i+=10){
      const label=((i%360)+360)%360;
      text(String(label/10).padStart(2,'0'),(i-heading)*12.7,-302,24);
    }
    path(-10,-244,0,-257,10,-244);text(headingText(f.heading),0,-218,28);
    const nav=m.refueling?.target&&m.refueling.mark===waypoint(f)?null:guidance(f);
    if(nav){
      text(nav.arrived?'WP ARR':'WP '+nav.course,-116,-218,21);
      text(nav.nm+' NM',116,-218,21);
      if(!nav.arrived){
        ray.copy(nav.point).sub(f.pos).applyQuaternion(inverse);
        const {x,y,angle}=waypointCue(ray,nav.turn,focal,131,135);
        if(angle!==null){
          c.save();c.translate(x,y);c.rotate(angle);
          path(-10,-10,0,0,-10,10);path(-21,-10,-11,0,-21,10);c.restore();
        }else{
          // Use a small flag on the monochrome glass to distinguish a
          // location from a weapon lock circle or the next mission gate.
          path(x,y,x,y-24,x+18,y-18,x,y-12);
        }
      }
    }
    if(!m.id&&f.fuel<=lowFuel)text((f.fuel<=criticalFuel?'MIN ':'FUEL ')+Math.ceil(f.fuel),225,-175,21);
    text(f.g.toFixed(1)+' G',-230,-175,23);
    text('M '+f.mach.toFixed(2),-221,175,24);
    text('R '+round(f.agl*FT),224,175,24);
    const lock=!f.grounded&&missileCue(m);
    text(f.gearTarget?'LDG':lock?'MSL':m.code?m.code.split(' ')[0]:m.target?'NAV':'CRUS',-193,217,22);
    text(f.burner>.12?'AB':round(f.throttle*100)+'%',190,217,23);
    text(f.gear>.05||f.gearTarget?(f.gear>.99?'GEAR DN':'GEAR'):f.brake>.15?'BRAKE':'',0,255,22);
    if(m.prediction&&!f.grounded){
      const mark=m.prediction;
      ray.copy(mark.point).sub(f.pos).applyQuaternion(inverse);
      const k=focal/max(.01,-ray.z),x=k*ray.x,y=-k*ray.y;
      if(abs(x)<202&&abs(y)<240&&ray.z<0){
        circle(x,y,20);circle(x,y,2);
        path(x-34,y,x-20,y);path(x+20,y,x+34,y);
        if(!m.air&&m.baseMode!=='missile'&&y>fp+40)path(0,fp+17,x,y-22);
      }else if(!m.air&&m.baseMode!=='missile')path(-10,144,0,156,10,144);
      if(!m.air)text(baseTarget(m)?battleCue(m,true):mark.time.toFixed(1)+' S',0,184,23);
    }
    if(m.drop&&!m.bomb&&m.button==='Release'){
      const {steer,seconds,window,aligned}=m.drop;
      const x=clamp(steer,-2,2)*53;
      path(-106,-166,106,-166);path(-53,-173,-53,-159);path(53,-173,53,-159);
      path(x-9,-154,x,-163,x+9,-154);
      text(m.ready?'DROP '+max(0,seconds+window).toFixed(1):!aligned?'ALIGN':seconds<0?'LATE':'IN '+max(0,seconds-window).toFixed(1),0,-188,22);
    }
    let targetY;
    if(m.target&&!f.grounded&&(m.id!==4||f.agl>20)){
      if(m.lead&&(!m.storyFlight||m.lead!==m.target))cue(m.lead,f,false);
      else if(m.id!==7&&m.id!==21&&m.path?.[m.index+1]&&(!m.storyFlight||m.target===m.path[m.index]))cue(m.path[m.index+1],f,false);
      targetY=cue(m.target,f,true,m,lock);
    }else if(m.freeAim&&m.lead&&!f.grounded)cue(m.lead,f,false);
    cam.userData.seekerOnGlass=targetY!==undefined;
    // Keep the name, range and clock on the glass through off-axis turns.
    if(m.storyFlight){
      const {label}=m.storyFlight;
      const status=lock&&!nav?m.storyFlight.status:sortieStatus(m,true);
      if(lock&&!nav)text(sortieWeapon(m,true),122,-218,20);
      if(status)text(status,0,m.drop&&m.button==='Release'?-137:-175,min(22,465/status.length));
      if(m.target){
        const name=label+' '+rangeLabel(f.pos.distanceTo(m.target));
        text(name,0,211,min(21,350/name.length));
      }
    }
    if(lock){
      // Move the lock readout clear of low targets on the combiner.
      const y=targetY>95?-134:151;
      c.clearRect(-115,y-18,230,36);
      text(lock==='LOCK'?'LOCK  FIRE':lock,0,y,29);
    }
    const warning=threatWarning(m);
    if(warning){
      c.clearRect(-216,-100,432,50);
      const alert=m.storyFlight?warning.replaceAll('•','·'):
        m.sandbox&&m.incoming&&!m.warning?'MISSILE INBOUND':warning.replace(/  ·  .*/,'');
      text(alert,0,-74,m.storyFlight||m.sandbox?min(31,610/alert.length):31);
    }else if(f.damage>.01)text('SYS '+round(100-f.damage*100),0,lock?-76:m.storyFlight?135:206,24);
    else if(m.id===5&&m.cooldown>0)text('WAIT '+m.cooldown.toFixed(1)+' S',0,209,21);
    else if(m.battle)text(battleWeapon(m,' '),0,209,21);
    else if(m.sandbox||m.freeAim||m.id===5||m.id===7)text((m.sandbox?activeWeaponLabel:weaponLabel)(m.loadout,m.id===5||m.air,' '),0,209,21);
    tex.needsUpdate=true;
  };
}
