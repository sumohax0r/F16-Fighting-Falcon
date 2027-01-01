import {liveries,livery} from './liveries.js';
import {wrap,stencil,wingDetails,bodyDetails,finDetails} from './aircraft-paint.js';
import {aircraftFinish,panelProfile} from './aircraft-surface.js';
import {canopy,station} from './canopy.js';
/*
 * F-16C. All dimensions in metres, local nose along -Z.
 * The lofts and foils are built at load, then batched by material and hinge.
 * Surface paint and markings are drawn in the airframe's own coordinates.
 */
import * as THREE from './three.module.js';
import {wingRows,stationAt} from './wing.js';
import {tailhook} from './tailhook.js';

const V = THREE.Vector3, PI = Math.PI, TAU = PI*2, sides = [-1, 1];
const lerp = (a,b,t) => a+(b-a)*t;
const clamp = (x,lo=0,hi=1) => Math.max(lo,Math.min(hi,x));
const point = a => new V(...a);
const pow = (v,e) => Math.sign(v)*Math.pow(Math.abs(v),e);
// The game's visual power cue is shared with the cockpit NOZ gauge.
// Reserve the last third of travel for the afterburner light-up.
export function nozzlePosition(throttle=0,burner=0){
  const dry=clamp(throttle);
  return lerp(.38+.58*(1-dry)*(1-.28*dry),.055,clamp(burner));
}
const colorTable = new Map();
function rgb(s) {
  if (!colorTable.has(s)) colorTable.set(s, new THREE.Color(s).toArray());
  return colorTable.get(s);
}
function noise(seed) {
  return () => ((seed = Math.imul(seed,1664525)+1013904223|0) >>> 0)/4294967296;
}

function canvasPaint(w,h,left,top,width,height,draw,reuse,profile) {
  const canvas=reuse?.image??document.createElement('canvas');
  if(!reuse){canvas.width=w; canvas.height=h}
  const ctx=canvas.getContext('2d'), random=noise(162018);
  ctx.fillStyle='#f8f9fb';
  ctx.fillRect(0,0,w,h);
  ctx.save();
  ctx.scale(w/width,h/height); ctx.translate(-left,-top);
  const line=(p,color='rgba(16,26,36,.45)',size=.007,close=false) => {
    ctx.strokeStyle=color; ctx.lineWidth=size;
    ctx.beginPath(); p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    if(close) ctx.closePath();
    ctx.stroke();
  };
  const patch=(p,color) => {
    ctx.fillStyle=color;ctx.beginPath();
    p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.closePath();ctx.fill();
  };
  const circle=(x,y,r,color)=> {
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=color;ctx.fill();
  };
  const seam=(p,closed=false,dots=false) => {
    profile?.joint(ctx,p,closed,dots);
    line(p,'rgba(0,9,26,.068)',.03,closed);
    line(p.map(([x,y])=>[x+.005,y+.005]),'rgba(255,255,255,.86)',.011,closed);
    line(p,'rgba(22,32,40,.48)',.006,closed);
    if(dots) {
      for(let i=0;i<p.length-1+(closed?1:0);i++) {
        const [a,b]=p[i],[c,d]=p[(i+1)%p.length];
        const n=Math.max(1,Math.round(Math.hypot(c-a,d-b)/.055));
        for(let j=0;j<n;j++){
          const x=lerp(a,c,j/n)+.018,y=lerp(b,d,j/n)+.018;
          circle(x,y,.005,'rgba(15,24,32,.52)');
          profile?.rivet(x,y);
        }
      }
      profile?.seal();
    }
  };
  const panel=(x,y,a,b,d=.022)=> {
    const p=[[x+d,y],[x+a-d,y],[x+a,y+d],[x+a,y+b-d],[x+a-d,y+b],[x+d,y+b],[x,y+b-d],[x,y+d]];
    patch(p,'rgba(15,27,38,'+(.018+random()*.07)+')');seam(p,true,true);
  };
  const label=(str,x,y,h,c='#515660',width=Infinity,rotation=0)=> {
    ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(h/100,h/100);
    ctx.font='900 100px Arial, sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle=c;
    ctx.fillText(str,0,0,Math.min(99999,width*100/h));ctx.restore();
  };
  const roundel=(x,y,r,angle=0) => {
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(r,r);
    ctx.fillStyle='#414851';ctx.fillRect(-1.93,-.41,3.86,.82);
    circle(0,0,1,'#414851');
    for (const s of sides){
      ctx.fillStyle='#dee1e3';ctx.fillRect(s*1.03,-.29,s*.78,.58);
      ctx.fillStyle='#535964';ctx.fillRect(s*1.03,-.09,s*.78,.18);
    }
    patch(Array.from({length:10},(_,i)=>[Math.sin(i*PI/5)*(i%2?.335:.87),-Math.cos(i*PI/5)*(i%2?.335:.87)]),'#dee1e3');
    ctx.restore();
  };
  draw({ctx,line,patch,circle,seam,panel,label,roundel,random,profile});
  ctx.restore();

  // Worn paint, with fine-scale grain underneath broader oxide streaks.
  const tile=document.createElement('canvas');
  tile.width=tile.height=128;
  const tc=tile.getContext('2d'), img=tc.createImageData(128,128);
  for(let i=0;i<img.data.length;i+=4) {
    img.data[i]=img.data[i+1]=img.data[i+2]=Math.floor(255*random());img.data[i+3]=255;
  }
  tc.putImageData(img,0,0);
  for(const [sx,sy,alpha] of [[1,1,.064],[4,6,.036],[24,11,.032],[8,70,.035]]) {
    ctx.save();ctx.scale(sx,sy);ctx.globalAlpha=alpha;
    ctx.fillStyle=ctx.createPattern(tile,'repeat');ctx.fillRect(0,0,w/sx,h/sy);ctx.restore();
  }
  if(reuse){reuse.needsUpdate=true;return reuse}
  const t=new THREE.CanvasTexture(canvas);
  t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
  return t;
}

// High-frequency detail for the two near-mirror surfaces. The reflection
// rotates in world space with the distant sky, including the warm horizon
// facing the current sun. Keep the low-frequency IBL from the scene.
const reflectedLandscape=`
 uniform sampler2D localRidge;
 uniform float localGain;
 float ridgeHash(vec2 p){
   vec3 q=fract(vec3(p.xyx)*vec3(.13,.18,.11));q+=dot(q,q.yxz+33.);
   return fract((q.x+q.y)*q.z);
 }
 float ridgeNoise(vec2 p){
   vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
   return mix(mix(ridgeHash(i),ridgeHash(i+vec2(1.,0.)),f.x),mix(ridgeHash(i+vec2(0.,1.)),ridgeHash(i+vec2(1.)),f.x),f.y);
 }
 vec3 mirroredSky(vec3 ray,vec3 sunward){
   float heading=atan(ray.x,ray.z);
   float fade=1.-smoothstep(2.91,3.14,abs(heading));
   vec2 p=vec2(heading,ray.y)*vec2(8.,11.);
   float f=.58*ridgeNoise(p)+.25*ridgeNoise(p*2.39)+.12*ridgeNoise(p*5.17)+.05*ridgeNoise(p*12.7);
   f=mix(.54,f,fade);
   float ridge=.61*ridgeNoise(vec2(2.*p.x,-2.))+.31*ridgeNoise(vec2(6.17*p.x,4.))+.08*ridgeNoise(vec2(19.23*p.x,2.));
   float ground=(ridge-.52)*.153*fade-.044;
   vec4 local=vec4(0.);
   if(localGain>0.){
     local=textureLod(localRidge,vec2(.5+heading/6.2831853,.5),0.);
     ground=mix(ground,local.r*2.-1.+(ridge-.52)*.041,localGain);
   }
   float width=max(.004,fwidth(ray.y)*.59);
   float hue=smoothstep(ground-width,ground+width,ray.y);
   float haze=exp(-abs(ray.y-.09)*7.);
   float clouds=smoothstep(.45,.58,f)*haze;
   float hot=smoothstep(.6,1.,dot(ray,sunward));
   vec3 sky=mix(vec3(.085,.187,.373),vec3(.76,.77,.79),haze);
   sky=mix(sky,mix(vec3(.3,.24,.24),vec3(2.,1.73,1.22),smoothstep(.56,.73,f)),clouds);
   vec3 cliffs=mix(vec3(.04,.055,.083),vec3(.26,.24,.21),pow(f,1.83));
   cliffs=mix(cliffs,vec3(.035,.133,.201),local.b*localGain*.86);
   cliffs=mix(cliffs,vec3(.52,.56,.62),local.a*localGain*.8);
   cliffs*=1.+local.g*localGain*(.36*step(.82,fract(ray.y*32.))-.33);
   vec3 light=mix(vec3(.64,.82,1.14),vec3(2.47,1.13,.41),hot);
   return light*mix(cliffs,sky,hue);
 }
`;

function wingPaint(paint,scheme=livery) {
  return paint(1792,1792,-5.35,-3.5,10.7,10.7,p=>{
    const {ctx,line,patch,seam,panel,roundel,random}=p;
    const label=stencil(p.label,scheme);
    for(const s of sides) {
      ctx.save();ctx.scale(s,1);
      wrap(scheme,'wing',ctx,patch,line);
      // Leading edge flaps and chordwise breaks
      const edge=x=>stationAt(x)[1];
      const flap=x=>{
        const [,front,rear]=stationAt(x);
        return lerp(front,rear,.192);
      };
      const joint=[[1.387,flap(1.387)],[4.68,flap(4.68)]];
      patch([[1.387,edge(1.387)],[4.68,edge(4.68)],joint[1],joint[0]],'rgba(24,43,69,.099)');
      seam(joint,false,true);
      line(joint,'rgba(50,61,72,.68)',.012);
      for(const x of [1.49,1.72,2.58,2.73,3.49,4.05,4.43,4.61]) {
        const t=edge(x);
        seam([[x,t],[x,t+.065],[x-.059,t+.164],[x-.059,flap(x-.059)]]);
      }
      for(const x of [1.37,1.51,2.08,2.64,3.26,3.91,4.28,4.54]){
        seam([[x,flap(x)],[x,2.23]],false,true);
      }
      for(const z of [.063,.185,.84,1.344,1.584,1.69,1.955]){
        seam([[1.3,z],[Math.min(4.72,2.95+z*1.3),z-.086]],false,true);
      }
      seam([[1.4,-.24],[2.05,-.37],[2.05,.53],[1.44,.53]],true,true);
      for (let i=0;i<5;i++) {
        const x=1.55+.55*i;
        panel(x,1.11-i*.02,.25,.17);
        panel(x+.24,1.735-i*.03,.16,.105);
      }
      // Dark walkway border wraps around the shoulders
      line([[1.08,-1.9],[1.53,-1.32],[1.53,.4],[1.66,.62],[1.61,1.28],[1.36,1.64],[1.1,3.2]],'#787d82',.024);
      line([[1.08,-1.8],[1.48,-1.28],[1.48,.42],[1.61,.64],[1.56,1.26],[1.3,1.64],[1.06,3.2]],'#777f85',.009);
      // Grime at the actuator fairings and seals
      const shade=ctx.createLinearGradient(1.1,0,2.4,0);
      shade.addColorStop(0,'rgba(16,24,30,.41)');shade.addColorStop(.44,'rgba(34,42,50,.09)');shade.addColorStop(1,'rgba(55,64,72,0)');
      ctx.fillStyle=shade;ctx.fillRect(.1,-3,2.35,6.0);
      for(let j=0;j<90;j++){
        const u=1.4+random()*3.2,v=random()*3;
        line([[u,v],[u,v+.12+random()*.33]],'rgba(44,56,65,.048)',random()*.034);
      }
      // Panel fasteners and raised reinforcement strips around the flaperons.
      for(const q of [0,.114,.437]){
        seam([[1.386,1.957+q],[3.74,2.344+q]],false,true);
      }
      line([[1.386,1.957],[3.74,2.344],[3.74,2.826]],'#3d4851',.019);
      for(const x of [1.535,1.882,2.494,2.84,3.594,4.237,4.538]){
        seam([[x,1.998+.166*(x-1.36)],[x,2.82]],false,true);
        panel(x+.016,2.427+.052*(x-1.4),.114,.092);
      }
      seam([[1.387,-.925],[4.674,1.822]],false,true);
      // Streamwise dirt caught against the moving-surface hinges and latches.
      for(let j=0;j<126;j++){
        const x=1.455+random()*2.23,z=1.951+.166*(x-1.386);
        const h=.069+random()*.443,d=.012+random()*.052;
        patch([[x-d,z],[x+d,z],[x+.055,z+h]],'rgba(31,27,23,'+(.014+.056*random())+')');
      }
      // Stabilator skins are large continuous sheets between titanium
      // root fittings and the narrow erosion shield on the swept edge.
      patch([[1.04,4.008],[2.96,5.614],[2.96,5.827],[1.04,4.183]],'#c7cbd0');
      patch([[1.051,4.013],[1.201,4.12],[1.203,6.61],[1.047,6.61]],'#aab0b6');
      ctx.globalAlpha=.64;
      seam([[1.057,4.184],[2.937,5.819]],false,true);
      seam([[1.09,6.442],[2.624,6.442],[2.951,6.188]],false,true);
      seam([[1.21,4.296],[1.21,6.436]],false,true);
      seam([[1.222,5.367],[2.247,6.17],[2.728,6.17]],false,true);
      seam([[2.728,5.627],[2.728,6.368]]);
      panel(1.402,5.753,.28,.185);
      panel(1.309,4.746,.14,.201);
      for(const x of [1.473,2.02,2.531]){
        panel(x-.041,6.338,.082,.085,.009);
        line([[x,6.404],[x,6.571]],'rgba(38,46,49,.42)',.043);
      }
      ctx.globalAlpha=1;
      wingDetails(p,edge);
      ctx.restore();
      for(let j=0;j<5;j++) label('NO STEP',s*(1.7+.61*j),2.676-.006*j,.066,'#525d65',.232);
      for(let j=0;j<4;j++) label('NO STEP',s*(1.96+.56*j),edge(1.96+.56*j)+.3,.056,'#596068',.207,s*.696);
      label('NO STEP',s*1.542,5.847,.052,'#606972',.23);
    }
    roundel(-2.697,1.246,.334);
  });
}

function bodyPaint(paint,scheme=livery) {
  return paint(2560,768,-8.5,-PI,15.5,TAU,p=>{
    const {ctx,line,seam,panel,label,circle,roundel,patch,random}=p;
    const code=stencil(label,scheme);
    // Two-tone grey demarcation with a curved shoulder aft of the cockpit.
    if(scheme.id==='stock')patch([[-3.44,0],[-3.31,-.5],[-2.62,-1.21],[-2.44,-1.56],[3.7,-1.76],[5.85,-2.06],[6.38,-1.7],[6.38,1.7],[5.85,2.06],[3.7,1.76],[-2.44,1.56],[-2.62,1.21],[-3.31,.5]],'#b0b7c1');
    else for(const side of sides){
      ctx.save();ctx.scale(1,side);wrap(scheme,'body',ctx,patch,line);ctx.restore();
    }
    for (const z of [-6.36,-6.18,-5.74,-5.17,-4.61,-3.81,-3.04,-2.3,-1.91,-1.76,-1.27,-.31,.33,.99,1.68,2.28,2.75,3.24,3.36,4.25,4.97,5.23])seam([[z,-PI],[z,PI]],false,true);
    for(const s of sides){
      ctx.save();ctx.scale(1,s);
      for(const a of [.32,.61,1.13,1.46,1.72,1.96,2.45,2.79])seam([[-6.29,a],[-3.11,a],[-2.1,a+.11],[2.11,a+.16],[5.5,a+.049]],false,true);
      // Sun-faded panels around the crown. Paint follows the slightly
      // skewed chord of each flush joint as it wraps onto the sidewalls.
      const frames=[-5.74,-5.17,-4.61,-3.81,-3.04,-2.3,-1.91,-1.76,-1.27,-.31,.33,.99,1.68,2.28,2.75,3.24,3.36,4.25,4.97];
      const sweep=z=>z< -3.11?0:z< -2.1?(z+3.11)*.109:z<2.11?.11+(z+2.1)*.0119:.16-(z-2.11)*.0327;
      for(let i=1;i<frames.length;i++){
        const a=frames[i-1],b=frames[i],ra=sweep(a),rb=sweep(b);
        for(const [lo,hi] of [[.32,.61],[.61,1.13],[1.13,1.46]]){
          const c=random();
          patch([[a,lo+ra],[b,lo+rb],[b,hi+rb],[a,hi+ra]],
            c>.58?'rgba(249,241,228,'+(.053+.19*(c-.58))+')':'rgba(24,31,37,'+(.144*c)+')');
        }
        for(let j=0;j<17;j++){
          const angle=.347+random()*1.031+ra,d=.012+random()**2*.186;
          line([[a+.009,angle],[Math.min(a+d,b),angle+.002]],'rgba(29,34,38,'+(.035+random()*.14)+')',.004+random()*.011);
        }
        line([[a+.012,.596+ra],[a+.012,1.137+ra]],'rgba(33,32,26,.16)',.007);
      }
      // Countersunk latches and short maintenance legends around the sill.
      const sill=[[-5.69,.224],[-5.57,.462],[-5.28,.713],[-4.9,.886],[-4.21,.907],[-3.61,.81],[-3.04,.642],[-2.55,.41],[-2.16,.233]];
      for(const [size,alpha] of [[.16,.075],[.095,.13],[.042,.23]])line(sill,'rgba(31,28,27,'+alpha+')',size);
      seam([[-5.721,.37],[-5.59,.61],[-5.33,.862],[-5.078,.987],[-4.81,.995]],false,true);
      panel(-5.493,.844,.127,.086,.016);
      panel(-5.117,1.058,.226,.138,.021);
      panel(-3.618,1.285,.33,.179,.028);
      panel(-3.67,.96,.139,.176,.022);
      panel(-3.019,.881,.198,.246,.024);
      for(const [z,h] of [[-5.096,1.119],[-3.562,1.352],[-2.983,.977],[-1.661,.91],[.417,1.126],[.784,.501]]){
        for(let j=0;j<3;j++)line([[z,h+.018*j],[z+.068+random()*.068,h+.018*j]],'#686d70',.0085);
        circle(z-.016,h-.021,.008,'#4f565a');
      }
      for(let i=0;i<410;i++){
        const z=-5.8+random()*10.39,y=.093+random()**.77*1.42;
        const len=.033+.22*random()**2,w=.003+random()*.009;
        const stain=random()>.337?'35,34,32':'245,231,209';
        line([[z,y],[z+len,y+.011*(random()-.5)]],'rgba('+stain+','+(.05+.15*random())+')',w);
      }
      for(let i=0;i<11;i++){
        const z=-5.92+.98*i;
        panel(z,1.88,.37,.225);
        panel(z+.37,2.49,.315,.239);
        if(z>-2.75)panel(z,.48,.23,.26);
      }
      for(let i=0;i<7;i++) panel(-1.86+i*.92,.07,.37,.2);
      for (const z of [-5.27,-2.18,-.82,1.32,3.81]) {
        for(let i=0;i<6;i++)line([[z+.027*i,1.52],[z+.027*i,1.69]],'#6a7177',.015);
        panel(z-.046,1.485,.237,.23);
      }
      bodyDetails(p,s);
      patch([[-4.014,1.218],[-3.696,1.218],[-3.86,.789]],'#704641');
      patch([[-3.997,1.201],[-3.712,1.201],[-3.86,.834]],'#c3684b');
      patch([[-3.963,1.174],[-3.745,1.174],[-3.86,.911]],'#eceae0');
      for(const [y,w] of [[1.115,.071],[1.14,.059]])line([[-3.855-w,y],[-3.855+w,y]],'#635d56',.012);
      const arrow=[[-4.793,.978],[-4.451,.978],[-4.451,.915],[-4.278,1.053],[-4.451,1.188],[-4.451,1.121],[-4.793,1.121]];
      line(arrow,'rgba(243,239,220,.74)',.024,true);
      patch(arrow,'#dfc590');line(arrow,'#45494c',.012,true);
      circle(-4.207,1.053,.066,'#646461');circle(-4.207,1.053,.054,'#c6c5ba');
      line([[-4.222,1.067],[-4.192,1.039]],'#494c4f',.017);
      // Keep the full insignia upright above the gun blister on both cheeks.
      ctx.save();ctx.translate(-2.485,.944);ctx.scale(.835,1.477);roundel(0,0,.177);ctx.restore();
      for(let j=0;j<130;j++){
        let u=-2.4+random()*8, v=random()*3;
        line([[u,v],[u+.34*random(),v]],'rgba(16,22,30,.094)',.05*random());
      }
      ctx.restore();
      ctx.save();ctx.translate(-5.94,s*1.32);ctx.scale(-s,s);
      code('0837',-s*.151,-.097,.215,'#40474e',.22);
      label('RESCUE',-s*1.321,-.273,.076,'#343738',.28);
      label('WARNING',-s*.854,-.232,.032,'#404142',.174);
      label('CANOPY',-s*2.454,.043,.038,'#404142',.166);
      label('DANGER',-s*2.085,-.246,.055,'#3b4451',.114);
      ctx.restore();
    }
    // Dorsal refueling door and alignment markings
    panel(-1.32,-.287,.79,.574,.106);
    panel(-1.27,-.223,.617,.446,.07);
    circle(-.886,0,.16,'#555d67');circle(-.886,0,.117,'#879197');
    line([[-1.63,0],[-1.32,0]],'#f2e8cf',.046);
    line([[-.52,0],[.15,0]],'#f2e8cf',.048);
    line([[.088,-.233],[.088,.233]],'#f2e8cf',.05);
    const shadow=ctx.createLinearGradient(0,-.87,0,.87);
    shadow.addColorStop(0,'rgba(0,4,16,0)');shadow.addColorStop(.5,'rgba(0,4,16,.46)');shadow.addColorStop(1,'rgba(0,4,16,0)');
    ctx.fillStyle=shadow;ctx.fillRect(1.21,-.87,4.4,1.74);
  });
}

function tailPaint(paint,scheme=livery) {
  return paint(2048,768,3,-3.45,9,3.375,p=>{
    const {ctx,line,seam,panel,patch,circle}=p;
    const label=stencil(p.label,scheme);
    for(const side of sides){
      ctx.save();if(side>0)ctx.translate(4.5,0);
      wrap(scheme,'fin',ctx,patch,line);
      for(const y of [1.17,1.37,1.59,2.14,2.56,2.86,3.04,3.11]) seam([[3,-y],[7.4,-y]],false,true);
      for(const x of [3.04,3.24,3.57,4.58,4.793,5.36])seam([[x,-1.032],[x+2.171,-3.2]],false,true);
      line([[4.958,-1.107],[6.283,-3.117],[6.921,-3.117]],'#343c46',.024);
      finDetails(p);
      // The canton faces the leading edge on both sides of the fin.
      // Place the patch between the upper stiffener and the tail code.
      ctx.save();ctx.translate(5.405,-2.791);
      const h=.225,w=1.9*h;
      ctx.fillStyle='#e6e2d9';ctx.fillRect(0,0,w,h);
      ctx.fillStyle='#a52c37';
      for(let i=0;i<13;i+=2)ctx.fillRect(0,h*i/13,w,h/13);
      ctx.fillStyle='#213b61';ctx.fillRect(0,0,.4*w,h*7/13);
      for(let j=0;j<9;j++)for(let i=0;i<6-(j%2);i++){
        const x=.4*w*(1+2*i+j%2)/12,y=h*(j+1)*7/130;
        patch(Array.from({length:10},(_,k)=>[x+Math.sin(k*PI/5)*(k%2?.003:.007),y-Math.cos(k*PI/5)*(k%2?.003:.007)]),'#f4f3e9');
      }
      ctx.restore();
      function marking(x,y,size,str,w){
        ctx.save();ctx.translate(x,y);if(side>0)ctx.scale(-1,1);
        label(str,0,0,size,'#2d343a',w);ctx.restore();
      }
      marking(5.211,-2.235,.637,'AZ',.704);
      const left=side<0?4.239:5.131;
      marking(left,-1.824,.152,'AF',.213);
      marking(left,-1.666,.164,'88',.214);
      marking(4.703-side*.113,-1.733,.424,'0837',.72);
      marking(4.589,-1.335,.092,'F-16 FIGHTING FALCON',.969);
      circle(3.889,-1.325,.153,'#414a53');circle(3.889,-1.325,.139,'#c8d2d3');circle(3.889,-1.325,.127,'#435263');
      patch([[3.969,-1.43],[3.796,-1.291],[3.876,-1.299],[3.818,-1.2],[3.97,-1.345],[3.914,-1.34]],'#d8a65e');
      for(let i=0;i<4;i++)panel(5.317+.265*i,-1.636-.375*i,.157,.09);
      const base=ctx.createLinearGradient(0,-1.052,0,-1.611);
      base.addColorStop(0,'rgba(10,20,31,.47)');base.addColorStop(1,'rgba(10,20,31,0)');
      ctx.fillStyle=base;ctx.fillRect(3,-1.65,4,.84);
      ctx.restore();
    }
  });
}
// Alternate index buffers always share the original vertices, poses and bounds.
function indexedView(full,indices){
  const g=new THREE.BufferGeometry();
  g.attributes={...full.attributes};
  g.morphAttributes=full.morphAttributes;
  g.boundingSphere=full.boundingSphere;
  g.setIndex(indices);
  return g;
}

// Turned profiles with abrupt shoulders need an explicit list of stations.
// Preserve both sides of a UV seam and the crests of the flame holders.
function ringLevels(mesh,segments,flight,far,center){
  const full=mesh.geometry;
  function variant([step,rows]){
    const indices=[];
    for(let i=1;i<rows.length;i++){
      const lo=rows[i-1]*(segments+1),hi=rows[i]*(segments+1);
      for(let j=0;j<segments;j+=step){
        const a=lo+j,b=hi+j;
        indices.push(a,b,a+step,a+step,b,b+step);
      }
    }
    return indexedView(full,indices);
  }
  return {mesh,full,reduced:variant(flight),distant:variant(far),center};
}

// Shared-vertex parametric mesh builder. Each batch becomes a single draw call.
class Batch {
  constructor() {
    this.p=[];this.c=[];this.uv=[];this.tris=[];this.seams=[];this.flight=[];this.distant=[];
  }
  grid(nx,ny,fn,color,flip,wrap,zOffset,close,reduce) {
    const base=this.p.length/3,stride=nx+1;
    for(let i=0;i<=ny;i++){
      for(let j=0;j<=nx;j++) {
        const [x,y,z,u=0,v=0,tint=color]=fn(j/nx,i/ny);
        this.p.push(x,y,z+zOffset);this.uv.push(u,v);this.c.push(...rgb(tint));
      }
      if(wrap) this.seams.push(base+i*stride,base+i*stride+nx);
    }
    // All index lists share all vertex streams, including the animated poses.
    // Thin tubes need fewer sides in flight. Preserve both ends of every
    // profile, the UV seam, and every station on the damage-bearing skins.
    const indices=(out,xStep,yStep)=>{
      for(let i=0;i<ny;i+=yStep){
        const row=base+i*stride,next=base+Math.min(ny,i+yStep)*stride;
        for(let j=0;j<nx;j+=xStep){
          const k=Math.min(nx,j+xStep),a=row+j,b=next+j,c=row+k,d=next+k;
          if(flip)out.push(a,c,b,b,c,d);
          else out.push(a,b,c,b,d,c);
        }
      }
    };
    indices(this.tris,1,1);
    if(close)return;
    indices(this.flight,reduce&&nx>=6?2:1,reduce&&ny>=12?2:1);

    // Use each complete fitting's envelope, not individual triangle area.
    // Keep long thin antennae and the perimeter of every swept flight surface.
    const p=this.p,end=p.length;
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    for(let k=base*3;k<end;k+=3){
      x0=Math.min(x0,p[k]);x1=Math.max(x1,p[k]);
      y0=Math.min(y0,p[k+1]);y1=Math.max(y1,p[k+1]);
      z0=Math.min(z0,p[k+2]);z1=Math.max(z1,p[k+2]);
    }
    const extent=Math.max(x1-x0,y1-y0,z1-z0);
    // The middle dimension rejects thin straps even if one end spans a panel.
    const width=x1-x0+y1-y0+z1-z0-extent-Math.min(x1-x0,y1-y0,z1-z0);
    if(extent<.1||extent<.71&&width<.043)return;
    if(wrap&&extent<.71){
      // A diagonal hydraulic line can cover a wide box. Check its local
      // diameter across the rings before committing the distant indices.
      let diameter2=0;
      for(let a=3*base;a<end;a+=3*stride){
        const b=a+3*(nx>>1);
        diameter2=Math.max(diameter2,(p[a]-p[b])**2+(p[a+1]-p[b+1])**2+(p[a+2]-p[b+2])**2);
      }
      if(diameter2<.051**2)return;
    }
    const around=wrap?(extent>3?16:extent>.9?10:4):extent>2?8:2;
    const along=extent>3?18:extent>.9?8:3;
    // Preserve both rims of capped cylinders. Short profiles can reverse
    // direction at a flange and must keep those stations even at range.
    indices(this.distant,Math.max(1,Math.round(nx/around)),
      ny<5?1:Math.max(1,Math.round(ny/along)));
  }
  mesh(mat) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    g.setIndex(this.tris);g.computeVertexNormals();
    const n=g.attributes.normal, normal=new V(),b=new V();
    for(let i=0;i<this.seams.length;i+=2) {
      const j=this.seams[i],k=this.seams[i+1];
      normal.fromBufferAttribute(n,j).add(b.fromBufferAttribute(n,k)).normalize();
      n.setXYZ(j,normal.x,normal.y,normal.z); n.setXYZ(k,normal.x,normal.y,normal.z);
    }
    g.computeBoundingSphere();
    const result=new THREE.Mesh(g,mat);
    result.castShadow=result.receiveShadow=!mat.transparent;
    return result;
  }
}

function geometry(root) {
  const all=new Map();
  // Record contiguous index runs instead of splitting the exterior batches.
  // Attached seats and glazing still cost zero additional draws.
  let section;
  const releaseParts=[],levels=[];
  let close=false;
  function inspection(draw){close=true;draw();close=false}
  function detachable(name){section=name}
  let zOffset=0;
  function stationOffset(value){zOffset=value}
  function grid(mat,color,n,m,fn,flip=false,wrap=false,reduce=wrap,tiny=false) {
    if(!all.has(root)) all.set(root,new Map());
    const group=all.get(root);
    if(!group.has(mat))group.set(mat,new Batch());
    const batch=group.get(mat),start=batch.p.length/3;
    const index=batch.tris.length,flight=batch.flight.length,distant=batch.distant.length;
    batch.grid(n,m,fn,color,flip,wrap,zOffset,close||tiny,reduce);
    if(section){
      const spans=batch.release??=[];
      const last=spans.at(-1);
      if(last?.name===section&&last.end===index){
        last.end=batch.tris.length;last.flightEnd=batch.flight.length;last.distantEnd=batch.distant.length;
      }else spans.push({name:section,start:index,end:batch.tris.length,flight,flightEnd:batch.flight.length,distant,distantEnd:batch.distant.length});
    }
    return start;
  }
  function part(name,pivot,fn) {
    const prev=root;
    root=new THREE.Group();root.name=name;root.position.set(...pivot);prev.add(root);
    fn(root);
    const value=root;root=prev;
    return value;
  }
  function within(dest,fn) {
    const prev=root;root=dest;fn();root=prev;
  }
  function build(canReduce){
    for(const [group,batches] of all) {
      for (const [mat,batch] of batches){
        const m=batch.mesh(mat);
        const full=m.geometry,spans=batch.release;
        const release=spans&&{mesh:m,spans};
        if(release)releaseParts.push(release);
        if(canReduce(group,mat)&&batch.tris.length-batch.distant.length>=30){
          const reduced=batch.flight.length&&batch.tris.length-batch.flight.length>=180?indexedView(full,batch.flight):full;
          const distant=indexedView(full,batch.distant);
          const shorter=spans?.map(({name,flight,flightEnd})=>({name,start:flight,end:flightEnd}));
          const farSpans=spans?.map(({name,distant,distantEnd})=>({name,start:distant,end:distantEnd}));
          levels.push({mesh:m,full,reduced,distant,release,spans,shorter,farSpans});
        }
        m.name=group.name+' / '+mat.name;
        // Each mesh keeps its offset from the hinge as the parent moves.
        m.position.copy(group.position).negate();
        m.updateMatrix();m.matrixAutoUpdate=false;
        group.add(m);
      }
    }
    all.clear();
  }
  // Cross sections [z, halfwidth, center Y, upper R, lower R, roundness, center X].
  function loft(mat,color,sections,opt={}) {
    const {n=32,k=3,x=0,from=-PI,to=PI,flip=false,body=false,shoulder=false,skin=false}=opt;
    const rows=sections.map(([z,w,y,u,d=u,r=1,c=x])=>[z,w,y,u,d,r,c]);
    let current;
    const rings=opt.attach?[]:null;
    grid(mat,color,n,(rows.length-1)*k,(u,v)=>{
      if(u===0) current=k===1?rows[Math.round(v*(rows.length-1))]:station(rows,v);
      const [z,w,y,top,bottom,r,cx]=current,angle=lerp(from,to,u),a=Math.sin(angle),b=Math.cos(angle);
      const px=cx+w*pow(a,r),py=y+pow(b,r)*(b>0?top:bottom);
      if(rings){
        if(u===0)rings.push({z,x:[],y:[]});
        rings.at(-1).x.push(px);rings.at(-1).y.push(py);
      }
      if(shoulder)return [px,py,z,(z+4.89)/10.15,1-u,z< -2.969?0xb6c0c8:0x8d9aa7];
      if(skin)return [px,py,z,(z-rows[0][0])/(rows.at(-1)[0]-rows[0][0]),1-u];
      return [px,py,z,body?(z+8.5)/15.5:u,body?1-(angle+PI)/TAU:v];
    },flip,to-from>=TAU-.0001,!rings&&!body&&!skin&&!shoulder&&to-from>=TAU-.0001);
    // Locate flush fittings on the rendered triangles. The smooth loft
    // can differ from its tessellation by several mm at a tight radius.
    if(rings)return (a,z,lift=0)=>{
      const i=Math.max(1,rings.findIndex(r=>r.z>=z)),p=rings[i-1],q=rings[i];
      const t=clamp((a-from)/(to-from))*n,j=Math.min(n-1,Math.floor(t));
      const u=t-j,v=clamp((z-p.z)/(q.z-p.z));
      const sample=(lo,hi)=>u+v<=1
        ?lo[j]*(1-u-v)+lo[j+1]*u+hi[j]*v
        :hi[j+1]*(u+v-1)+lo[j+1]*(1-v)+hi[j]*(1-u);
      return [sample(p.x,q.x)+lift*Math.sin(a),sample(p.y,q.y)+lift*Math.cos(a),z];
    };
  }
  function ellipsoid(mat,color,[x,y,z],[w,h,l],n=12,m=8) {
    grid(mat,color,n,m,(s,t)=>{
      let a=TAU*s,b=(t-.5)*PI;
      return [x+w*Math.sin(a)*Math.cos(b),y+h*Math.cos(a)*Math.cos(b),z+l*Math.sin(b)];
    },false,true,true,Math.max(w,h,l)<.009);
  }
  function basis(a,b) {
    const p=point(a),q=point(b),dir=q.clone().sub(p).normalize();
    let X=new V(0,1,0);
    if(Math.abs(dir.y)>.95)X.set(0,0,1);
    X.cross(dir).normalize();
    const Y=dir.clone().cross(X);
    return (f,x,y)=>[lerp(p.x,q.x,f)+x*X.x+y*Y.x,lerp(p.y,q.y,f)+x*X.y+y*Y.y,lerp(p.z,q.z,f)+x*X.z+y*Y.z];
  }
  // Radius is specified along the axis as [fraction of length, radius].
  function turn(mat,color,a,b,profile,n=12,invert=false,tiny=false) {
    const transform=basis(a,b);
    grid(mat,color,n,profile.length-1,(u,v)=>{
      const [t,r]=profile[Math.round(v*(profile.length-1))];
      return transform(t,r*Math.sin(TAU*u),r*Math.cos(TAU*u));
    },invert,true,true,tiny);
  }
  function rod(mat,color,a,b,r,s=r,n=10,capped=false) {
    const tiny=Math.max(r,s)<.008&&Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<.021;
    turn(mat,color,a,b,capped?[[0,0],[0,r],[1,s],[1,0]]:[[0,r],[1,s]],n,false,tiny);
  }
  function block(mat,color,a,b,w,h=w,w2=w,h2=h) {
    const tr=basis(a,b);
    const p=[[-1,-1],[-1,1],[1,1],[1,-1]];
    function corner(i,z){return tr(z,p[i][0]*(z?w2:w)*.5,p[i][1]*(z?h2:h)*.5)}
    for(let j=0;j<4;j++) grid(mat,color,1,1,(u,v)=>corner((j+u)%4,v));
    grid(mat,color,1,1,(u,v)=>corner(v?3-u:u,0),true);
    grid(mat,color,1,1,(u,v)=>corner(v?3-u:u,1));
  }
  // Swept airfoils [span, leading Z, trailing Z, camber line Y/X, half thickness].
  function foil(mat,color,sections,params={}) {
    const {s=1,vert=false,uv=true,front=null,rear=null,m=14,ns=1}=params;
    const segs=(sections.length-1)*ns;
    function vertex(t,v,side,edge=false) {
      const [q,l,r,mid,h]=ns===1?sections[Math.round(v*segs)]:station(sections,v);
      const z0=front?front(q,l,r):l,z1=rear?rear(q,l,r):r;
      const z=lerp(z0,z1,t),u=clamp((z-l)/(r-l));
      const d=mid+side*h*(.026+2.56*Math.sqrt(u)*(1-u));
      // Carry one side's paint around thin caps. Interpolating between
      // opposite atlas halves smears the tail code across the rudder edge.
      if(vert) return [d,q,z,(z-3+(!edge&&side>0?4.5:0))/9,1-(-q+3.45)/3.375];
      const span=(!edge&&side<0?-s:s)*q;
      return [s*q,d,z,uv?(span+5.35)/10.7:0,uv?1-(z+3.5)/10.7:0];
    }
    for(const side of sides) {
      const start=grid(mat,color,m,segs,(t,v)=>vertex((1-Math.cos(PI*t))*.5,v,side),vert?side<0:s*side>0);
      params.surface?.(side,start,m+1);
    }
    const inverse=vert?false:s>0;
    grid(mat,color,m,1,(t,v)=>vertex((1-Math.cos(PI*t))*.5,1,v*2-1,true),!inverse);
    grid(mat,color,m,1,(t,v)=>vertex((1-Math.cos(PI*t))*.5,0,v*2-1,true),inverse);
    grid(mat,color,1,segs,(t,v)=>vertex(0,v,t*2-1,true),inverse);
    grid(mat,color,1,segs,(t,v)=>vertex(1,v,t*2-1,true),!inverse);
    // Project fittings onto the actual cosine-spaced skin facets. Linear
    // interpolation of nominal thickness lifts a narrow strip off a swept
    // panel near the leading edge, especially at the tip.
    if(params.attach)return (span,z,side=1,lift=0)=>{
      const i=clamp(sections.findLastIndex(r=>r[0]<=span),0,segs-1);
      const a=sections[i],b=sections[i+1],v=clamp((span-a[0])/(b[0]-a[0]));
      const bound=(fn,j)=>lerp(fn?fn(...a):a[j],fn?fn(...b):b[j],v);
      const start=bound(front,1),end=bound(rear,2);
      const j=Math.min(m-1,Math.floor(m*Math.acos(1-2*clamp((z-start)/(end-start)))/PI));
      const edge=(x,y)=>vertex((1-Math.cos(PI*x/m))*.5,y/segs,side);
      const A=edge(j,i),B=edge(j,i+1),C=edge(j+1,i),D=edge(j+1,i+1);
      const axis=vert?0:1;
      const p=lerp(B[2],C[2],1-v),h=lerp(B[axis],C[axis],1-v);
      const slope=z<p?(C[axis]-A[axis])/(C[2]-A[2]):(D[axis]-B[axis])/(D[2]-B[2]);
      const height=h+(z-p)*slope+side*lift;
      return vert?[height,span,z]:[s*span,height,z];
    };
  }
  return {grid,loft,ellipsoid,block,rod,turn,foil,build,part,within,stationOffset,detachable,releaseParts,inspection,levels};
}

export function createJet(compact=false) {
  // Logical coordinates stay identical. Only static exterior liveries
  // use smaller backing stores when starting in Performance mode.
  const paintScale=w=>compact&&w>=1500?.5:1;
  const paint=(w,h,...drawing)=>{
    const scale=paintScale(w);
    return canvasPaint(w*scale,h*scale,...drawing);
  };
  const {enamel,surfaceEffects}=aircraftFinish(compact);
  const skinPaint=(w,h,...drawing)=>{
    const scale=paintScale(w);
    const chart=panelProfile(w*scale,h*scale);
    const map=paint(w,h,...drawing,null,chart);
    return {map,profile:chart.texture};
  };
  const group=new THREE.Group();
  group.name='F-16 Fighting Falcon 0837';
  const {grid,loft,ellipsoid,block,rod,turn,foil,build,part,within,stationOffset,detachable,releaseParts,inspection,levels}=geometry(group);
  const paintMat=(name,metalness,roughness,map=null,extra={})=>new THREE.MeshStandardMaterial({
    name,metalness,roughness,map,vertexColors:true,...extra
  });
  const coat=enamel('polyurethane',.19,.59);
  const metal=paintMat('machined alloy',.72,.34);
  const steel=paintMat('heat-treated nickel',.58,.49);
  let painted=livery;
  const body=enamel('skin',.31,.49,bodyPaint(skinPaint),8,3,.84);
  const wing=enamel('lifting surfaces',.31,.48,wingPaint(skinPaint),-6,6,.69);
  const fin=enamel('fin',.21,.53,tailPaint(skinPaint),5,2,.38);
  const glass=paintMat('canopy coating',.58,.094,null,{transparent:true,opacity:.24,depthWrite:false,envMapIntensity:1.6});
  const visor=paintMat('mirrored polycarbonate visor',.61,.107,null,{envMapIntensity:1.27});
  const reflection={localRidge:{value:null},localGain:{value:0}};
  // Specular response comes from the environment and directional lighting.
  // The canopy adds the warm grazing tint of a thin-film conductive coating.
  glass.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,reflection);
    shader.fragmentShader=reflectedLandscape+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 V=normalize(vViewPosition);
      float rim=pow(1.-clamp(dot(normal,V),0.,1.),2.35);
      vec3 ray=reflect(-V,normal);
      vec3 reflected=inverseTransformDirection(ray,viewMatrix);
      float distanceFade=smoothstep(2.2,9.6,length(vViewPosition));
      float sky=smoothstep(-.12,.17,reflected.y);
      vec3 film=mix(vec3(.48,.67,.9),vec3(1.43,.84,.33),sky);
      vec3 spark=vec3(0.);
      vec3 sunward=vec3(0.,1.,0.);
      float power=.36;
      #if NUM_DIR_LIGHTS > 0
        sunward=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
        power=clamp(length(directionalLights[0].color)*.19,.21,1.);
        vec3 delta=ray-directionalLights[0].direction;
        float hot=dot(delta,delta);
        vec2 cross1=vec2(delta.x*.95-delta.y*.3,delta.y*.95+delta.x*.3);
        float star=exp(-abs(cross1.y)*148.-hot*66.)+exp(-abs(cross1.x)*167.-hot*105.);
        spark=directionalLights[0].color*vec3(1.2,.78,.47)*(.074*exp(-hot*27.)+7.52*exp(-hot*1268.)+1.07*star);
      #endif
      float horizon=exp(-abs(reflected.y-.066)*16.);
      vec3 refl=mirroredSky(reflected,sunward)*power;
      float cloudEdge=pow(max(0.,dot(reflected,sunward)),14.)*smoothstep(.55,1.92,refl.r);
      // Only the sun should leave a hot spot. The portrait fill light
      // illuminates the pilot through the acrylic without a second sun.
      vec3 glint=reflectedLight.indirectSpecular+reflectedLight.directSpecular*smoothstep(.92,.99,dot(reflected,sunward));
      outgoingLight=glint*film*.36+vec3(.007,.012,.018)+film*(rim*.43+horizon*.044)+spark+refl*vec3(.95,.66,.23)*(.13+1.52*rim+.57*cloudEdge);
      float intensity=clamp(.47*length(glint)+length(spark),0.,1.);
      diffuseColor.a=min(.978,.056+distanceFade*.072+.684*rim+.721*intensity+.021*sky+.037*min(length(refl),1.)+.29*cloudEdge);
      #include <opaque_fragment>
    `);
  };
  glass.customProgramCacheKey=()=> 'coated-canopy';
  visor.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,reflection);
    shader.fragmentShader=reflectedLandscape+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 sight=normalize(vViewPosition);
      float fresnel=1.-clamp(dot(normal,sight),0.,1.);
      vec3 skyRay=inverseTransformDirection(reflect(-sight,normal),viewMatrix);
      float edge=pow(fresnel,2.3);
      float sky=smoothstep(-.063,.19,skyRay.y);
      float horizon=exp(-17.*abs(skyRay.y-.053))/(1.+7.*fwidth(skyRay.y));
      vec3 tint=mix(vec3(.048,.088,.112),vec3(.29,.184,.088),sky);
      vec3 base=mix(vec3(.006,.008,.009),vec3(.013,.021,.033),sky);
      vec3 sunward=vec3(0.,1.,0.);
      #if NUM_DIR_LIGHTS > 0
        sunward=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
      #endif
      // Keep the cockpit fill off the lens. The sun and rolling landscape
      // remain visible in the dark shield even under the gold canopy.
      vec3 glint=reflectedLight.indirectSpecular+reflectedLight.directSpecular*smoothstep(.92,.99,dot(skyRay,sunward));
      vec3 reflected=mirroredSky(skyRay,sunward)*mix(vec3(.066,.075,.086),vec3(.21,.14,.075),edge);
      outgoingLight=reflected+base+tint*(edge+.11*horizon)+glint*mix(vec3(.87,.86,.85),vec3(1.33,.77,.31),edge);
      #include <opaque_fragment>
    `);
  };
  visor.customProgramCacheKey=()=> 'mirrored-visor';
  const hot=new THREE.MeshBasicMaterial({name:'burner heat',color:0x251911,vertexColors:true,side:THREE.DoubleSide});
  const lights=new THREE.MeshBasicMaterial({name:'lamp',vertexColors:true});
  const navGlass=new THREE.MeshBasicMaterial({name:'Navigation lenses',vertexColors:true,toneMapped:false});
  const navLights=[];
  const grey=0x8795a2,light=0xb0bac3,shadow=0x5c6874,deep=0x252d36,black=0x0e1317;
  const steelLight=0xb1bac2,steelDark=0x454749,white=0xdbdedb;
  const rand=noise(199805);
  const flaps=[],tails=[],gears=[];
  // The five breakaway groups have independent, local centres for tumbling.
  // Keep their order synchronized with the progressive structural damage states.
  const parts=[
    part('left drop tank',[-2.158,-.669,.128],()=>{}),
    part('right drop tank',[2.158,-.669,.128],()=>{}),
    part('right wingtip',[4.598,.03,1.83],()=>{}),
    part('left outer wing',[-3.944,.046,1.53],()=>{}),
    part('vertical stabilizer',[0,2.001,5.222],()=>{}),
    part('right inner wing',[2.422,.027,1.373],()=>{}),
    part('left inner wing',[-2.078,.037,1.247],()=>{})
  ];
  const breaks=[],brakes=[];
  // Grid offsets, not duplicate meshes. A damaged section can replace only
  // its skin triangles while retaining the parent hinge and exact paint UVs.
  const surfaces=[];
  function site(id,s,owner,material,first,stride,width,height,normal,depth,name){
    surfaces[id+(s>0?1:0)]={owner,material,first,stride,width,height,normal,depth,name};
  }
  const maxR=6.38;
  const cylinder=(mat,color,x,y,z,r,length,n=16)=>rod(mat,color,[x,y,z],[x,y,z+length],r,r,n,true);

  // Radome, pitot boom, forward fuselage and integrated engine trunk
  const casing=enamel('belly and stores',.247,.51,skinPaint(1500,704,0,-PI,6,TAU,({ctx,line,seam,patch,random,panel,circle,label})=>{
    for(const x of [.809,1.304,1.339,2.201,2.348,3.265,3.757,4.504,4.55,5.296]){
      seam([[x,-PI],[x,PI]],false,true);
    }
    for(const s of sides){
      ctx.save();ctx.scale(1,s);
      for(const a of [.54,.7,1.831,2.515])seam([[.12,a],[5.898,a]],false,true);
      for(const x of [1.496,2.709,3.481,4.009]){
        panel(x,1.087,.172,.338);
        panel(x-.251,2.121,.203,.277);
      }
      for(let j=0;j<7;j++){
        const a=.472+.097*j;
        seam([[1.363,a],[1.45,a]]);
      }
      for(let j=0;j<144;j++){
        const u=.22+random()*4.86,v=random()*PI,d=.006+.06*random();
        patch([[u,v],[u+.866*random(),v],[u,v+d]],'rgba(29,34,36,'+(.025+random()*.089)+')');
      }
      circle(2.111,1.439,.138,'#646767');circle(2.111,1.439,.12,'#bdc4be');
      circle(2.111,1.439,.084,'#686466');circle(2.111,1.439,.069,'#cfd7d6');
      ctx.restore();
      ctx.save();ctx.translate(3.084,s*1.582);ctx.scale(-s,s);
      label('CAUTION',0,0,.098,'#65696f',.25);
      label('NO LIFT',0,.123,.072,'#727679',.212);ctx.restore();
    }
  }),3,2,1.06);
  const skins=new Map([[body,bodyPaint],[wing,wingPaint],[fin,tailPaint]]);
  let rampSkins;
  function separateParkingPaint(model){
    // Simplified traffic reads only material and vertex colors. Keep those
    // neutral, and share a single set of smaller stock maps across the ramp.
    rampSkins=new Map();
    for(const m of [...skins.keys(),casing,radar])rampSkins.set(m,m.parked());
    model.traverse(o=>{if(rampSkins.has(o.material))o.material=rampSkins.get(o.material)});
    if(painted.id!=='stock')keepStockMaps();
  }
  function keepStockMaps(){
    if(!rampSkins)return;
    for(const [material,draw] of skins){
      const neutral=rampSkins.get(material);
      neutral.map=neutral.bumpMap=draw((w,h,...args)=>canvasPaint(w/4,h/4,...args),liveries[0]);
    }
    rampSkins=null;
  }
  function finishLivery(){
    // Compensate for the darker grey vertex tints under the wing paint.
    const stock=livery.id==='stock';
    body.color.setScalar(stock?1:1.48);
    wing.color.setScalar(stock?1:2.62);
    fin.color.setScalar(stock?1:1.98);
    casing.color.set(stock?0xffffff:livery.colors[0]).lerp(new THREE.Color(0xffffff),.12);
  }
  finishLivery();
  function repaint(){
    // Preserve texture identities, including damage patches and detached parts.
    keepStockMaps();
    for(const [material,draw] of skins){
      draw((...args)=>paint(...args,material.map));
    }
    finishLivery();
    painted=livery;
  }
  const radar=enamel('radome and nose',.112,.544,skinPaint(1024,704,0,-PI,2.1,TAU,({ctx,line,seam,patch,random,circle})=>{
    seam([[1.454,-PI],[1.454,PI]],false,true);
    for(let j=0;j<8;j++){
      const a=(j/8-.5)*TAU;
      line([[.519,a],[2.1,a]],'#8c9297',.012);
      line([[.551,a+.013],[2.1,a+.013]],'#ecede6',.019);
      for(let k=0;k<3;k++){
        const q=a+.131+k*.262;
        circle(2.066,q,.023,'#777e85');
        circle(2.067,q,.014,'#d0d1ce');
        line([[2.056,q-.008],[2.077,q+.008]],'#818991',.006);
      }
      for(let i=0;i<35;i++){
        const x=.068+random()**2*1.7,y=a+random()*.78;
        line([[x,y],[x+.033+random()*.28,y+.005]],'rgba(65,57,49,.082)',.003+.01*random());
      }
    }
    for(let j=0;j<340;j++){
      const u=.22+random()*1.87,v=(random()-.5)*TAU,d=.006+.128*random();
      patch([[u,v],[u+.51*random(),v],[u,v+d]],'rgba(40,35,30,'+(.015+random()*.056)+')');
    }
    const shadow=ctx.createLinearGradient(0,0,2.15,0);
    shadow.addColorStop(0,'rgba(0,0,0,.12)');shadow.addColorStop(.79,'rgba(20,24,18,0)');shadow.addColorStop(1,'rgba(25,25,17,.22)');
    ctx.fillStyle=shadow;ctx.fillRect(0,-PI,2.2,TAU);
    // Rain erosion concentrates at the probe boss. Within each sector
    // the exposed primer breaks into finer, shorter flecks downstream.
    const erosion=ctx.createLinearGradient(0,0,.78,0);
    erosion.addColorStop(0,'rgba(224,203,166,.57)');
    erosion.addColorStop(.22,'rgba(209,194,165,.22)');
    erosion.addColorStop(1,'rgba(213,202,186,0)');
    ctx.fillStyle=erosion;ctx.fillRect(0,-PI,.78,TAU);
    for(let i=0;i<170;i++){
      const z=.03+.87*random()**2,a=(random()-.5)*TAU,d=.002+.012*(1-z)*random();
      patch([[z,a],[z+2*d,a-d],[z+4*d,a],[z+d,a+2*d]],
        i%3?'rgba(66,58,45,.19)':'rgba(251,236,203,.42)');
    }
  }),1,1,.86);
  // Fence strips run continuously across the radome taper to the fastener ring.
  turn(metal,0xd2d1c9,[0,-.275,-8.35],[0,-.275,-7.733],[
    [0,.004],[.16,.007],[.18,.01],[.48,.011],[.52,.014],[.91,.017],[1,.023]
  ],20);
  rod(steel,steelDark,[0,-.275,-7.803],[0,-.27,-7.716],.019,.041,18);
  rod(metal,0xc8bfad,[0,-.275,-7.823],[0,-.275,-7.802],.017,.019,18);
  const nose=[
    [-7.752,.029,-.272,.03],[-7.703,.059,-.263,.058],[-7.51,.121,-.233,.118],
    [-7.189,.213,-.187,.211],[-6.858,.295,-.138,.283],[-6.503,.367,-.086,.334,.361],
    [-6.201,.418,-.054,.379,.408],[-5.967,.449,-.031,.411,.436]
  ];
  const cone=loft(radar,0x7e7f83,nose,{n:64,k:5,skin:true,attach:true});
  loft(steel,0x343e45,[[-5.973,.451,-.031,.414,.436],[-5.954,.452,-.031,.416,.438]],{n:56,k:1});
  inspection(()=>{
    // Lightning diverters have a very shallow convex crown. Split the
    // underside strip at the UV seam, keeping both edges on the same cone.
    for(let i=-4;i<=4;i++){
      const a=i*PI/4;
      grid(steel,0x98999a,4,25,(u,v)=>{
        const z=-7.301+v*1.329;
        const width=.0048/(.181+.27*v)*(1-.72*(1-v)**18);
        const t=lerp(i===-4?0:-1,i===4?0:1,u);
        return [...cone(a+t*width,z,.0004+.0019*(1-t*t)),0,0,
          Math.abs(t)>.88?0x55595b:Math.abs(t)>.35?0xafaaa0:0x92969a];
      });
    }
    for(let j=0;j<12;j++){
      const a=(j+.5)*PI/6-PI;
      rod(steel,0x697279,cone(a,-5.996,-.002),cone(a,-5.996,.002),.009,.007,8,true);
    }
    // Pitot boss, drain ports and two narrow collars.
    for(const [z,r] of [[-8.225,.0095],[-8.038,.013],[-7.813,.0177]])
      turn(steel,0x717677,[0,-.275,z],[0,-.275,z+.014],[[0,r*.85],[.19,r],[.82,r],[1,r*.86]],12);
    for(const s of sides)for(const z of [-8.073,-8.043,-7.994]){
      const r=z>-8.03?.0142:.0111;
      rod(steel,deep,[s*(r-.003),-.275,z],[s*(r+.0005),-.275,z],.0023,.002,6,true);
    }
  });
  const bodyRows=[
    [-5.962,.451,-.031,.414,.437],[-5.875,.464,-.015,.42,.448],
    [-5.62,.485,.015,.412,.464],[-5.24,.512,.03,.403,.47],
    [-4.5,.568,.035,.367,.453,.86],[-3.95,.604,.041,.361,.437,.81],
    [-3.41,.654,.06,.456,.43,.79],[-2.72,.697,.096,.532,.579,.78],
    [-2.18,.753,.108,.585,.738,.82],[-1.38,.818,.061,.652,.907,.847],
    [-.48,.866,.045,.673,.958,.874],[.45,.886,.038,.679,.993,.844],
    [1.41,.878,.025,.679,.97,.88],[2.76,.823,-.015,.708,.853,.952],
    [3.74,.766,-.045,.711,.782],[4.5,.715,-.054,.704,.717],
    [5.05,.666,-.055,.674,.666],[5.315,.63,-.055,.638,.63]
  ];
  const skinPoint=loft(body,0xbac4ce,bodyRows,{body:true,n:64,attach:true});
  // Flush hatches, intake louvers, two rows of riveted access plates behind
  // the canopy and bowed reinforcement strips along the tail root.
  function plateOnSpine(mat,c,a,z,da,dz,height) {
    const surface=(u,v,h=height)=>{
      const angle=a+da*(u-.5)*(1-.09*Math.abs(2*v-1)**12);
      const station=z+dz*(v-.5);
      return [...skinPoint(angle,station,h),(station+8.5)/15.5,1-(angle+PI)/TAU];
    };
    const nx=da<.1?3:8,ny=dz<.02?1:6;
    const first=grid(mat,c,nx,ny,surface);
    for(const edge of [0,1]){
      grid(mat,c,1,ny,(u,v)=>surface(edge,v,lerp(-.001,height,u)),edge===1);
      grid(mat,c,nx,1,(u,v)=>surface(u,edge,lerp(-.001,height,v)),edge===1);
    }
    return first;
  }
  for(const s of sides) {
    for(const [z,d,length,angle] of [[-1.416,.296,.381,.56],[-.856,.19,.267,.591],[-.183,.316,.387,.591],
      [.447,.282,.264,.74],[1.598,.33,.417,.591],[2.116,.317,.367,.671],[3.405,.353,.391,.707],[4.031,.426,.458,.729]]){
      const a=s*angle;
      plateOnSpine(coat,0x47545e,a,z,d,length,.0046);
      const first=plateOnSpine(body,z<2.2?0xb6c0ca:0xc3cad1,a,z,d-.027,length-.021,.007);
      if(z===.447||z===4.031)site(z<1?10:12,s,group,body,first,9,8,6,
        new V(Math.sin(a),Math.cos(a),0),.0015,'dorsal hatch');
      plateOnSpine(steel,steelLight,a,z-length*.461,d-.052,.006,.009);
      for(const side of sides)for(let i=0;i<4;i++){
        const pos=skinPoint(a+side*(d*.5-.034),z+length*(i/4-.375),.0057);
        ellipsoid(steel,0x808689,pos,[.005,.0049,.005],6,3);
      }
    }
    for(const z of [-.174,1.598,3.407]){
      const a=s*(z>1.8?.707:.591);
      plateOnSpine(coat,0x293039,a,z,.192,.279,.011);
      for(let i=0;i<8;i++){
        const q=z-.11+i*.032;
        grid(coat,0x8a9299,5,1,(u,v)=>skinPoint(a+(u-.5)*.182,q+.024*v,.009+.012*v));
        grid(steel,0x6b757d,5,1,(u,v)=>skinPoint(a+(u-.5)*.182,q+.024*v,.009+.012*v),true);
        grid(steel,0xa2a9ab,5,1,(u,v)=>skinPoint(a+(u-.5)*.182,q+.024+.003*v,.021));
      }
    }
    for(let i=0;i<15;i++){
      const z=.706+i*.273;
      const a=s*(.214+.045*clamp((z-1.07)*.91));
      plateOnSpine(coat,i%3===0?0x69727d:0x717a83,a,z,.066,.271,.005);
      ellipsoid(steel,steelLight,skinPoint(a,z-.091,.004),[.007,.006,.007],7,4);
    }
    for(const z of [-1.49,-.533,.235,.964,2.917,3.912,4.832]){
      const from=skinPoint(s*.085,z,.001),to=skinPoint(s*.085,z+.032,.001);
      rod(steel,0x737c81,from,to,.0056,.0056,8,true);
    }
  }
  // Refueling receptacle and alignment marks on the dorsal spine.
  turn(steel,0x555a5f,[0,.692,-.886],[0,.728,-.886],[[0,.136],[.81,.132],[1,.118],[1,.097],[.42,.093]],38);
  rod(coat,0x282b2f,[0,.711,-.886],[0,.722,-.886],.096,.096,35,true);
  rod(steel,0x777d7d,[0,.722,-.886],[0,.727,-.886],.069,.069,28,true);
  for(let j=0;j<10;j++)ellipsoid(metal,steelLight,[.111*Math.sin(j*TAU/10),.728,-.886+.111*Math.cos(j*TAU/10)],[.006,.006,.006],7,4);

  for(const s of sides) {
    rod(steel,0x9a9ea1,[s*.39,-.087,-6.338],[s*.453,-.052,-5.957],.006);
    rod(steel,steelLight,[s*.446,-.081,-5.85],[s*.585,-.108,-5.86],.027,.022);
    rod(metal,steelLight,[s*.586,-.111,-5.906],[s*.586,-.111,-5.812],.019,.023,12,true);
    // Forward warning receivers and formation strips
    ellipsoid(coat,grey,[s*.487,.046,-5.51],[.048,.076,.154]);
    ellipsoid(metal,steelDark,[s*.499,.046,-5.594],[.037,.063,.064]);
    block(coat,shadow,[s*.518,.053,-5.24],[s*.54,.056,-4.81],.017,.064);
    block(coat,0xcbd0ad,[s*.527,.053,-5.21],[s*.549,.056,-4.84],.017,.039);
    inspection(()=>{
      // Recessed transducer at the base of each short air-data probe.
      turn(steel,0x8a9091,[s*.436,-.088,-5.85],[s*.474,-.088,-5.85],
        [[0,.055],[.6,.051],[.78,.045],[.78,.036],[1,.029]],20);
      turn(metal,0xc0bbaa,[s*.586,-.111,-5.898],[s*.586,-.111,-5.911],
        [[0,.021],[.71,.02],[1,.016],[1,.011],[.25,.009]],16);
      cylinder(coat,black,s*.586,-.111,-5.909,.011,.003,12);
      for(let i=0;i<3;i++){
        const x=s*(.528+i*.01),y=.053+.0015*i,z=-5.206+.178*i;
        block(coat,0x646c6b,[x,y,z],[x,y,z+.006],.019,.049);
      }
    });
  }
  // Four tapered identification blades sit in contoured, countersunk
  // saddles. Both the inboard and outboard feet follow the radome crown.
  for(const x of [-.235,-.083,.083,.235]){
    const outward=Math.abs(x)>.1,shift=outward?.022:0;
    const crown=z=>{
      const j=z< -5.875?0:1;
      const [,,y,h]=bodyRows[j],w=bodyRows[j][1],end=bodyRows[j+1];
      const f=clamp((z-bodyRows[j][0])/(end[0]-bodyRows[j][0]));
      return lerp(y,end[2],f)+lerp(h,end[3],f)*Math.sqrt(1-(x/lerp(w,end[1],f))**2);
    };
    const rows=(shape)=>shape.map(([z,w,r,l,e])=>[z+shift,w,crown(z+shift)+r,l,l,e]);
    loft(coat,0x475158,rows([
      [-5.936,.002,-.006,.007,.81],[-5.904,.034,-.005,.016,.83],[-5.756,.036,-.003,.018,.63],
      [-5.655,.029,-.004,.016,.81],[-5.627,.002,-.007,.008,1]
    ]),{x,n:12,k:2});
    loft(steel,0xb2b9bb,rows([
      [-5.927,.001,.003,.006,.91],[-5.878,.027,.008,.015,.9],[-5.776,.028,.009,.016,.83],
      [-5.697,.022,.009,.014,.91],[-5.646,.001,.005,.006,.91]
    ]),{x,n:16,k:2});
    loft(coat,0x747e84,rows([
      [-5.918,.002,.004,.005,1],[-5.863,.012,.019,.015,.74],[-5.807,.014,.036,.027,.57],
      [-5.703,.012,.041,.03,.51],[-5.655,.009,.029,.024,.55],[-5.648,.002,.014,.007,.87]
    ]),{x,n:14,k:2});
    for(const [z1,z2,r1,r2] of [[-5.84,-5.799,.047,.065],[-5.799,-5.708,.065,.071]]){
      const z=z1+shift,q=z2+shift;
      rod(steel,0x353c42,[x,crown(z)+r1,z],[x,crown(q)+r2,q],.006,.006,8,true);
    }
  }

  // Raised splitter and the pronounced D-shaped chin intake. The lip curves
  // backwards at the lower surface and the duct recedes into the fuselage.
  const lip=[
    [-4.005,.572,-.603,.186,.397,.794],
    [-4.036,.598,-.603,.207,.418,.804],
    [-4.04,.611,-.603,.221,.433,.799],
    [-4.029,.631,-.603,.235,.447,.799],
    [-4.007,.645,-.603,.251,.458,.785],
    [-3.932,.657,-.596,.254,.472,.784],
    [-3.73,.702,-.602,.275,.508,.777],
    [-3.22,.742,-.574,.335,.549,.764],
    [-2.39,.78,-.546,.4,.568,.751],
    [-1.58,.791,-.461,.447,.615,.762],
    [-.53,.764,-.356,.504,.631,.818],
    [.77,.708,-.301,.542,.593,.883]
  ];
  const lipPoint=(row,t)=>{
    const a=(t-.5)*TAU,b=Math.cos(a),[z,w,y,u,d,r]=row;
    const lower=pow(b,r),q=z+(.079-.135*lower)*clamp((-z-1.6)/2.4);
    return [w*pow(Math.sin(a),r),y+(b>=0?u:d)*lower,q,(q+4.75)/5.69,1-t];
  };
  grid(casing,light,56,lip.length-1,(u,v)=>lipPoint(lip[Math.round(v*(lip.length-1))],u),false,true,false);
  const darkMat=paintMat('inlet duct',0,.98,null,{envMapIntensity:.083});
  const duct=[lip[0],[-3.93,.561,-.612,.164,.391,.79],[-3.793,.541,-.642,.16,.351,.835],[-3.552,.531,-.656,.165,.322,.87],[-3.307,.494,-.655,.164,.306,.87]];
  const lining=[0x8c9192,0x52575a,0x303538,0x15191d,0x0d1012];
  const inletShade=lining.map(c=>new THREE.Color(c));
  grid(darkMat,black,56,4,(u,v)=>{
    const i=Math.round(v*4);
    // Light from the mouth fades up the recessed roof and behind the
    // splitter. Bake the bounce into existing vertices on each ring.
    const bounce=1+.36*Math.cos(TAU*u)-.12*Math.cos(2*TAU*u);
    return [...lipPoint(duct[i],u),inletShade[i].clone().multiplyScalar(bounce).getHex()];
  },true,true,false);
  // Sample the lipped intake rings in the same angular facets as the
  // trunk. Nose-on, the thin burnished edge continues into the dark duct.
  function inlet(a,k,lift){
    const i=Math.floor(k),p=lipPoint(lip[i],a/TAU+.5),q=lipPoint(lip[i+1],a/TAU+.5);
    return [lerp(p[0],q[0],k-i)+lift*Math.sin(a),lerp(p[1],q[1],k-i)+lift*Math.cos(a),lerp(p[2],q[2],k-i)];
  }
  grid(steel,0xb3b3ae,56,4,(u,v)=>{
    const p=inlet(TAU*(u-.5),.92+1.76*v,.0008);
    p[2]-=.0019+.002*Math.sin(PI*v);
    return [...p,0,0,v<.22?0x75797a:v>.81?0x969da0:0xbac1c1];
  },false,true,false);
  inspection(()=>{
    for(const k of [4.98,6.06]){
      grid(coat,0x4c5863,56,2,(u,v)=>inlet(TAU*(u-.5),k+.025*v,.0019+.001*Math.sin(PI*v)),false,true,false);
      for(let j=-26;j<=26;j+=2){
        const a=j*TAU/56;
        rod(steel,0x7a8185,inlet(a,k+.054,-.001),inlet(a,k+.054,.003),.005,.0045,6,true);
      }
    }
    for(const [y,z,sign] of [[-.448,-3.807,-1],[-.971,-3.687,1]]){
      const toe=h=>[0,y+sign*h,z-sign*.22*h];
      turn(darkMat,0x565c5c,toe(-.035),toe(.064),[[0,.033],[.47,.03],[.64,.019],[.89,.015],[1,.012]],12);
    }
  });
  ellipsoid(darkMat,0x101215,[0,-.672,-3.293],[.552,.322,.091],38,22);
  rod(darkMat,0x3d4449,[0,-.446,-3.807],[0,-.982,-3.685],.011,.012,12,true);
  rod(darkMat,0x121616,[0,-.499,-3.779],[0,-.927,-3.68],.012,.011,10);
  block(coat,grey,[0,-.381,-4.23],[0,-.266,-2.84],.94,.033,1.3,.086);
  for(const s of sides) {
    block(coat,shadow,[s*.468,-.369,-4.22],[s*.65,-.268,-2.91],.019,.033);
    const vent=(u,v,h)=>inlet(s*(1.711+.297*u),6.026+.113*u+.671*v,h);
    grid(coat,0x313a42,5,6,(u,v)=>vent(u,v,.002),s<0);
    for(let i=0;i<7;i++){
      grid(steel,steelDark,5,3,(u,v)=>{
        const p=vent(.044+.912*u,(i+.08+.68*v)/7,.003+.009*Math.min(1,9*u,9-9*u)*v);
        return [...p,0,0,v>.95?0xb0b1ae:v>.5?0x808991:0x525b64];
      },s<0);
    }
    ellipsoid(coat,light,[s*.685,-.611,-3.713],[.064,.06,.168],22,12);
    ellipsoid(steel,steelLight,[s*.693,-.611,-3.839],[.039,.034,.076],18,10);
  }
  // LERX and rear shoulder sponsons. The crown of each shoulder blends into
  // the leading edge root, then falls away toward the split speed brakes.
  for(const s of sides) {
    const shoulder=[
      [-4.87,.057,.051,.037,.058,.9,.491],
      [-4.41,.112,.05,.068,.076,.88,.542],
      [-3.9,.196,.057,.098,.103,.872,.611],
      [-3.18,.299,.069,.129,.122,.85,.688],
      [-2.53,.384,.073,.171,.151,.846,.764],
      [-1.97,.469,.08,.203,.2,.8,.831],
      [-1.52,.531,.083,.197,.22,.68,.873],
      [-1.08,.568,.082,.184,.253,.66,.864],
      [-.05,.538,.074,.164,.265,.615,.865],
      [1.13,.549,.077,.145,.263,.57,.852],
      [1.941,.525,.074,.131,.251,.57,.874],
      [2.421,.458,.068,.116,.23,.556,.849],
      [2.828,.309,.061,.108,.218,.523,.823],
      [3.612,.296,.04,.098,.192,.56,.806],
      [4.418,.244,.031,.09,.162,.63,.843],
      [4.91,.212,.012,.096,.141,.606,.86],
      [5.216,.201,.002,.092,.119,.593,.86],
      [5.233,.197,.002,.092,.119,.593,.86]
    ].map(([z,w,y,h,d,r,x])=>[z,w,y,h,d,r,x*s]);
    const deck=loft(casing,0xbac3ce,shoulder,{n:36,shoulder:true,attach:true});
    // Access covers on the flat outboard decks and chaff dispenser grids.
    for(const z of [2.85,3.73,4.143,4.732,5.061]){
      const j=shoulder.findIndex(row=>row[0]>z),a=shoulder[j-1],b=shoulder[j];
      const p=a.map((n,i)=>lerp(n,b[i],(z-a[0])/(b[0]-a[0])));
      p[1]*=1.012;p[3]*=1.03;p[4]*=1.03;
      loft(coat,0x47525e,[p,[z+.017,...p.slice(1)]],{n:36,k:1});
    }
    // The tops and undersides have different slopes on the rear taper.
    // Bed the magazines into the shoulder with a skirt below every edge.
    for(const z of [2.982,3.458,3.954]) {
      const upper=dz=>deck(0,z+dz)[1]+.008;
      const lower=dz=>deck(PI,z+dz)[1]-.009;
      const top=dz=>lerp(upper(-.15),upper(.15),.5+dz/.3);
      const bottom=dz=>lerp(lower(-.15),lower(.15),.5+dz/.3);
      block(coat,grey,[s*.903,top(-.15)-.02,z-.15],[s*.903,top(.15)-.02,z+.15],.213,.04);
      block(coat,shadow,[s*.903,bottom(-.15)+.026,z-.15],[s*.903,bottom(.15)+.026,z+.15],.222,.052);
      for(let i=0;i<4;i++)for(let k=0;k<6;k++){
        const x=s*(.831+i*.048),dz=-.134+.047*k;
        block(coat,deep,[x,bottom(dz)+.001,z+dz],[x,bottom(dz+.035)+.001,z+dz+.035],.031,.007);
      }
      for(const b of sides){
        for(let j=0;j<5;j++){
          const dz=(j-2)*.065;
          ellipsoid(steel,steelDark,[s*.903+b*.091,top(dz),z+dz],[.006,.0035,.006],6,3);
        }
      }
      if(z>3.8){
        block(coat,deep,[s*.903,top(-.133),z-.133],[s*.903,top(.133),z+.133],.151,.009);
        for(let i=0;i<7;i++){
          const dz=-.126+i*.0373;
          block(steel,grey,[s*.903,top(dz)+.004,z+dz],[s*.903,top(dz+.028)+.014,z+dz+.028],.145,.006);
        }
      }
    }
    for (const x of [.756,1.014]){
      rod(steel,steelDark,[s*x,.121,4.554],[s*x,.098,5.148],.023,.019,12);
      rod(metal,steelLight,[s*x,.099,5.128],[s*x,.099,5.248],.014,.018,10);
    }
    ellipsoid(coat,grey,[s*1.031,.099,4.856],[.049,.049,.273],15,10);
    // Leading-edge extension light. Build the fairing from the actual
    // shoulder triangles and set the lens outside its retaining ring.
    const fairing=[[-2.327,.01,-.009],[-2.271,.041,-.004],[-2.193,.06,.006],
      [-2.116,.066,.007],[-2.03,.057,.004],[-1.89,.028,-.004],[-1.831,.009,-.009]];
    loft(coat,light,fairing.map(([z,r,lift])=>{
      const [x,y]=deck(1.515*s,z,lift);
      return [z,r,y,r*.98,r,.94,x];
    }),{n:20,k:2});
    const mount=point(deck(1.515*s,-2.151)),normal=new V(s*.78,.284,-.57).normalize();
    const along=d=>mount.clone().addScaledVector(normal,d).toArray();
    turn(steel,0x3c4146,along(.043),along(.08),
      [[0,.054],[.37,.052],[.86,.046],[1,.043],[1,.036],[.8,.034]],24);
    turn(metal,0xb0b5b5,along(.071),along(.08),[[0,.048],[.76,.045],[1,.041]],24);
    const color=s<0?0xff2412:0x13ff75;
    const plane=new V(0,1,0).cross(normal).normalize(),rise=normal.clone().cross(plane);
    grid(navGlass,color,24,7,(u,v)=>{
      const a=u*TAU,b=v*PI*.5,r=.0385*Math.cos(b);
      const p=point(along(.078+.018*Math.sin(b))).addScaledVector(plane,r*Math.sin(a)).addScaledVector(rise,r*Math.cos(a));
      const tint=v<.13?(s<0?0x9d1912:0x067647):v>.7?(s<0?0xffbd94:0xbaffdf):color;
      return [...p.toArray(),0,0,tint];
    },false,true);
    navLights.push({side:s,p:along(.101),normal,color});
    // F-16 split brake leaves. The visible inner supports are perforated,
    // and both panels open symmetrically around the engine casing.
    for (const side of sides){
      const x=s*.862,y=-.011;
      const hinge=[x,y,5.19];
      const leaf=part('airbrake '+s+' '+side,hinge,owner=>{
        // Inner webs face one another with a millimetre of clearance. End
        // returns keep the closed leaves continuous at shallow camera angles.
        const section=[
          [5.174,.193,.114],[5.236,.196,.119],[5.514,.195,.099],[5.887,.193,.062],
          [6.08,.19,.039],[6.164,.188,.031],[6.203,.174,.027],[6.239,.149,.022],[6.249,.126,.018]
        ];
        const inner=h=>.012+h*.022;
        function face(u,v,d=0,cavity=false) {
          const [z,w,r]=station(section,v),b=u*2-1,q=1-Math.abs(b)**4;
          const edge=inner(r),h=cavity?edge:edge+(r-edge)*Math.sqrt(Math.max(0,q));
          return [x+w*b,y+side*(h+d),z];
        }
        const first=grid(coat,0x8895a1,18,16,(u,v)=>face(u,v),side<0);
        site(side>0?18:20,s,owner,coat,first+19*(side>0?4:2)+3,19,12,5,
          new V(0,side,0),.022,'airbrake');
        grid(steel,0x545c65,5,16,(u,v)=>face(u,v,0,true),side>0);
        for(const v of [0,1]){
          grid(coat,v?0x52606a:0x30353c,18,1,(u,h)=>face(u,v,0,!!h),v?side<0:side>0);
        }
        // Two pressed skin seams, countersunk fasteners and the darker
        // heat-resistant inner edge next to the nozzle.
        for(const p of [.095,.61,.733])grid(coat,0x424b57,17,1,(u,v)=>face(u,p+.009*v,.0015),side<0);
        const strip=s>0?.081:.919;
        grid(coat,0x545d65,2,14,(u,v)=>face(strip+u*.022,.064+v*.866,.0027),side<0);
        for(const j of sides){
          const offset=.5+j*.362;
          for(const v of [.112,.183,.258,.33,.461,.576,.749]){
            const pin=face(offset,v,.0019);
            rod(steel,0x545c63,pin,[pin[0],pin[1]+side*.0017,pin[2]],.006,.005,6,true);
          }
          // Insertion rods and recessed hinge guards flanking the root.
          const a=x+j*.133;
          rod(steel,0x5f6769,[a,y+side*.089,5.192],[a,y+side*.086,5.484],.019,.012,11,true);
          rod(steel,0x929b9c,[a,y+side*.103,5.241],[a,y+side*.101,5.382],.0074,.0068,9);
          block(coat,0x343c42,[a,y+side*.108,5.227],[a,y+side*.103,5.319],.032,.008,.027,.006);
        }
        // Pressed channels on the inner face are visible under braking.
        for(const dx of [-.155,0,.155]){
          block(steel,0x767f80,[x+dx,y+side*.01,5.251],[x+dx*.97,y+side*.009,6.154],.019,.012,.014,.011);
        }
        for(let j=0;j<5;j++){
          const z=5.343+.179*j;
          for(const sign of sides){
            const cx=x+sign*.078,r=.055-.0018*j;
            const from=h=>[cx,y+side*h,z];
            turn(steel,0x868e90,from(.017),from(.005),[[0,r],[.8,r],[1,r-.005],[1,r-.009],[.72,r-.012]],12);
            rod(coat,0x151c21,from(.016),from(.009),r-.009,r-.01,12,true);
          }
        }
      });
      brakes.push([side,leaf]);
    }
    rod(steel,steelDark,[s*.679,-.009,5.192],[s*1.04,-.009,5.192],.072,.072,20,true);
  }
  // Port gun fairing
  const fairingPoint=loft(coat,grey,[[-2.61,.037,.18,.035],[-2.53,.12,.179,.128],[-2.15,.139,.179,.14],[-1.56,.158,.183,.13],[-.79,.124,.167,.117],[-.44,.023,.112,.023]],{x:-.785,n:16,attach:true});
  const port=t=>[-.786,.224,t];
  turn(steel,0x656668,port(-2.51),port(-2.645),[
    [0,.093],[.72,.084],[.89,.082],[1,.074],[1,.061],[.94,.056],[.67,.052]
  ],32);
  cylinder(coat,black,-.786,.224,-2.619,.055,.018,22);
  inspection(()=>{
    for(let i=0;i<8;i++){
      const x=-.786+.068*Math.sin(PI*i/4),y=.224+.068*Math.cos(PI*i/4);
      cylinder(steel,0x2a3031,x,y,-2.646,.0047,.004,7);
    }
    for(const t of sides){
      grid(steel,0x72777a,5,12,(u,v)=>{
        const taper=Math.min(1,6*v,6-6*v);
        const a=t*(.359+.518*u*taper),z=-2.569+.974*v+.035*u;
        const p=fairingPoint(a,z,.001+.0024*Math.sin(u*PI));
        return [...p,0,0,v<.32?0x5a5656:v<.5?0x727379:0x777f86];
      },t<0);
      for(let j=0;j<8;j++){
        const z=-2.41+.093*j;
        rod(steel,steelDark,fairingPoint(t*.693,z),fairingPoint(t*.693,z,.006),.006,.005,7,true);
      }
    }
  });
  for(let i=0;i<11;i++){
    const slat=(u,v,h)=>fairingPoint((u-.5)*.62,-2.237+i*.044-.04*u+.029*v,h);
    grid(coat,deep,6,1,(u,v)=>slat(u,v,.002));
    grid(steel,0x8b9090,6,1,(u,v)=>slat(u,.55*v,.003+.007*v));
  }

  // Flight deck: coaming, HUD combiner and optical projector. The open tub
  // extends below the shoulder line so hands and armrests are visible in plan.
  const rubber=0x121818;
  const flightHelmet=paint(1024,512,0,0,1024,512,({ctx,line,circle,label,patch,random})=>{
    ctx.fillStyle='#d2d3cf';ctx.fillRect(0,0,1024,512);
    const shade=ctx.createLinearGradient(0,0,0,512);
    shade.addColorStop(0,'rgba(245,245,237,.35)');shade.addColorStop(.52,'rgba(150,150,145,.05)');shade.addColorStop(1,'rgba(36,33,33,.39)');
    ctx.fillStyle=shade;ctx.fillRect(0,0,1024,512);
    for(const s of sides){
      ctx.save();ctx.translate(512,0);ctx.scale(s,1);
      // Overlapping strips of reflective tape follow the rear of the dome.
      const tape=[[377,92],[434,101],[384,218],[326,227]];
      line(tape,'#89918e',3.8,true);
      patch(tape,'#f4f2df');
      patch([[356,144],[413,152],[409,162],[353,155]],'#6e797a');
      line([[377,93],[434,102],[386,216]],'#fffff2',1.6);
      // Match the aircraft's small lightning insignia above the ear cup.
      circle(274,272,37,'#717973');
      circle(274,272,34,'#d8d7c5');
      circle(274,272,31,'#44535d');
      patch([[283,247],[254,274],[274,274],[263,297],[295,267],[276,267]],'#d3a357');
      patch([[417,278],[474,281],[493,297],[493,333],[418,330]],'#6f7675');
      for(let j=0;j<4;j++)line([[424,290+8*j],[482,291+8*j]],'#bdbeb6',2);
      for(let j=0;j<210;j++){
        const x=random()*512,y=90+random()*420;
        line([[x,y],[x+random()*11,y+random()*14]],'rgba(34,33,30,'+(.041+random()*.129)+')',.7+random()*.8);
      }
      for(let j=0;j<600;j++){
        const x=random()*512,y=96+random()*416;
        circle(x,y,.4+random()*1.5,'rgba(52,48,39,'+(.06+random()*.147)+')');
      }
      ctx.restore();
    }
    label('F-16',116,256,21,'#505959',57,.08);
  });
  const shellFinish=paintMat('helmet composite',.16,.37,flightHelmet,{bumpMap:flightHelmet,bumpScale:.00007});
  const helmet=paintMat('helmet enamel',.13,.29);
  const seals=paintMat('mask seals',.032,.64);
  // Printed markings share a single atlas across both console rails, the
  // instrument cheeks, optical projector and ejection seat data plates.
  const dashMap=paint(1536,1024,0,0,1536,1024,({ctx,circle,line,label,patch})=>{
    ctx.fillStyle='#22282a';ctx.fillRect(0,0,1536,1024);
    const white='#b3bcb5',green='#6ac68b';
    for(let k=0;k<2;k++){
      const names=k?['AIR SOURCE','OXYGEN','ENGINE','PROBE','INT LIGHTING','TEMP','POWER','AVIONICS']:['AUX COMM','FUEL','EXT LIGHTING','AUDIO','EPU','IFF','MANUAL','PWR'];
      for(let j=0;j<8;j++){
        const x=128*k,y=128*j;
        ctx.fillStyle=j%3?'#222829':'#191f21';ctx.fillRect(x+3,y+3,122,122);
        line([[x+4,y+124],[x+123,y+124]],'#737878',2);
        line([[x+4,y+4],[x+4,y+124]],'#5d6667',1.7);
        label(names[j],x+64,y+16,12,white,106);
        for(const p of [19,63,107]){
          line([[x+p-13,y+33],[x+p+12,y+33]],white,1.8);
          label(j%2?'ON':'NORM',x+p,y+44,8.7,white,28);
          label(j%2?'OFF':'TEST',x+p,y+109,8.7,white,28);
          circle(x+p,y+73,18,'#151819');
          circle(x+p,y+73,12,'#343b3d');
        }
        if(j%2===0){
          line([[x+22,y+84],[x+19,y+63],[x+36,y+49],[x+58,y+49],[x+75,y+65],[x+68,y+88]],white,2);
          for(let h=0;h<7;h++){
            const a=h*.735-.376;
            line([[x+45+22*Math.cos(a),y+74-22*Math.sin(a)],[x+45+26*Math.cos(a),y+74-26*Math.sin(a)]],white,2.2);
          }
        }
        for(const p of [11,117])for(const q of [11,117]){
          circle(x+p,y+q,4,'#656b6e');
          line([[x+p-2,y+q-2],[x+p+2,y+q+2]],'#1a2223',1.8);
        }
      }
      const x=256+512*k;
      ctx.fillStyle='#111b1f';ctx.fillRect(x,0,512,512);
      const glow=ctx.createRadialGradient(x+262,281,30,x+249,258,301);
      glow.addColorStop(0,'rgba(45,107,82,.62)');glow.addColorStop(1,'rgba(30,79,52,.02)');
      ctx.fillStyle=glow;ctx.fillRect(x,0,512,512);
      label(k?'HSD    CNTL    EXP    SYNC':'CRM     RWS      NRM    CNTL',x+256,24,22,green,462);
      label('SWAP     FCR     HSD    RESET',x+259,488,20,green,469);
      if(k){
        ctx.strokeStyle=green;ctx.lineWidth=2;
        for(const r of [56,119,196]){
          ctx.beginPath();ctx.arc(x+256,267,r,0,TAU);ctx.stroke();
        }
        line([[x+164,312],[x+311,113],[x+411,224],[x+361,272],[x+164,312]],'#cedfa3',3);
        for(let i=0;i<21;i++){
          const a=TAU*i/21;line([[x+256+192*Math.cos(a),267+192*Math.sin(a)],[x+256+202*Math.cos(a),267+202*Math.sin(a)]],green,2);
        }
      }else{
        for(let i=0;i<5;i++){
          line([[x+49,64+94*i],[x+464,64+94*i]],'#487858',2);
          line([[x+50+103*i,62],[x+50+103*i,446]],'#487858',2);
        }
        for(let i=0;i<7;i++)circle(x+200+Math.sin(i*5.73)*138,97+39*i,5,green);
        line([[x+273,141],[x+273,169]],'#92db9d',5);
        line([[x+291,141],[x+291,169]],'#92db9d',5);
      }
      line([[x+245,276],[x+256,253],[x+267,276],[x+256,269],[x+245,276]],green,3);
    }
    // Coated HUD projector with a recessed concentric lens.
    const lens=ctx.createRadialGradient(522,753,5,495,795,247);
    lens.addColorStop(0,'#162a30');lens.addColorStop(.63,'#16463f');lens.addColorStop(.9,'#247b65');lens.addColorStop(1,'#081e20');
    ctx.fillStyle=lens;ctx.fillRect(256,512,512,512);
    for(const r of [202,222,235,239,245]){
      ctx.strokeStyle='#698e7a';ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(512,768,r,0,TAU);ctx.stroke();
    }
    for(let j=0;j<2;j++){
      const y=512+j*256;
      ctx.fillStyle='#151c1e';ctx.fillRect(768,y,512,256);
      label(j?'FWD    ICP     NORM':'EJECTION  SEAT',1024,y+34,43,j?white:'#cdac58',455);
      label(j?'1     2     3     4     5     6':'WARNING   •   KEEP CLEAR',1024,y+98,32,white,454);
      label(j?'A-A     A-G     LIST     ENTR':'SEAT  SERIAL    837   A',1024,y+159,27,j?green:white,446);
      label(j?'UHF    VHF      IFF    D/L':'MFG    03 - 88    USA',1024,y+211,24,white,429);
    }
    for(let k=0;k<2;k++){
      const y=220*k;
      patch([[1284,y+7],[1531,y+7],[1531,y+211],[1284,y+211]],'#1d2324');
      for(let i=0;i<4;i++)for(let j=0;j<4;j++){
        ctx.fillStyle=j===1&&i===0?'#9f622c':'#454c49';
        ctx.fillRect(1296+i*57,y+14+j*49,51,40);
        label((j*4+i+1).toString(),1321+i*57,y+34+j*49,17,white,32);
      }
    }
    // Folded navigation card on the kneeboard.
    ctx.fillStyle='#b8b49d';ctx.fillRect(1280,496,256,528);
    for(let i=0;i<9;i++){
      const x=1296+i*28;
      line([[x,506],[x,1010]],'#8b9581',1);
    }
    for(let j=0;j<16;j++)line([[1289,j*31+517],[1524,j*31+517]],'#8b9581',1);
    patch([[1285,520],[1321,522],[1371,598],[1361,640],[1347,674],[1371,713],[1330,780],[1286,821]],'#708890');
    line([[1357,807],[1386,723],[1424,680],[1462,697],[1506,631],[1482,568]],'#a26355',4);
    for(const [x,y] of [[1386,723],[1424,680],[1462,697],[1506,631],[1482,568]]){
      circle(x,y,7,'#545854');circle(x,y,5,'#c7bf9d');
    }
    ctx.fillStyle='#c1bfae';ctx.fillRect(1286,835,241,175);
    label('VFR    /    LOCAL',1406,858,20,'#333b3c',201);
    for(let q=0;q<5;q++){
      label('0'+(q+1)+'     '+(127+q*41)+'     10'+(2+q*2)+'     '+(q*16+180),1407,887+q*24,15,'#41494a',221);
    }
  });
  const avionics=paintMat('panel markings',.15,.44,dashMap,{side:THREE.DoubleSide});
  function printing(x,y,w,h,pos,steps=1){
    grid(avionics,0xffffff,steps,steps,(u,v)=>[...pos(u,v),(x+w*u)/1536,1-(y+h*v)/1024]);
  }
  const plexi=paintMat('HUD combiner',.24,.115,null,{transparent:true,opacity:.38,depthWrite:false});
  const cable=(mat,col,points,radius=0.008,steps=16,n=8,ribbed=0)=>{
    const path=new THREE.CatmullRomCurve3(points.map(p=>point(p)));
    const frame=path.computeFrenetFrames(steps,false);
    let center,i;
    grid(mat,col,n,steps,(u,v)=>{
      if(u===0){i=Math.round(v*steps);center=path.getPointAt(v)}
      const r=radius*(1+ribbed*Math.cos(v*steps*PI/2));
      const d=center.clone().addScaledVector(frame.normals[i],r*Math.sin(TAU*u)).addScaledVector(frame.binormals[i],r*Math.cos(TAU*u));
      return [d.x,d.y,d.z];
    },false,true);
  };
  loft(coat,black,[
    [-5.701,.024,.403,.009],[-5.463,.219,.438,.058],[-5.136,.339,.445,.117],[-4.811,.399,.441,.134],[-4.689,.406,.444,.099],[-4.588,.409,.428,.013],
    [-4.25,.452,.412,.017],[-3.79,.44,.454,.018],[-3.448,.431,.497,.033],[-2.883,.371,.582,.041],[-2.131,.091,.658,.034]
  ],{n:34});
  loft(coat,0x1b2226,[
    [-5.393,.179,.468,.063],[-5.108,.289,.484,.126],[-4.947,.333,.472,.172],[-4.687,.357,.464,.209,.043,.72],[-4.604,.349,.475,.189,.043,.724],[-4.587,.005,.463,.009]
  ],{n:28,k:3});
  block(coat,rubber,[0,.578,-5.065],[0,.672,-4.689],.14,.046,.212,.08);
  turn(steel,0x383f40,[0,.673,-4.799],[0,.724,-4.799],[
    [0,.081],[.37,.091],[.72,.091],[.78,.082],[.87,.088],[1,.088],[1,.078],[.89,.077]
  ],36);
  grid(avionics,0xffffff,36,7,(u,v)=>{
    const x=Math.sin(u*TAU)*v,z=Math.cos(u*TAU)*v;
    return [x*.078,.723-v*v*.005,-4.799+z*.078,(512+x*254)/1536,.25+z*.249];
  });
  for(let i=0;i<12;i++){
    const a=TAU*i/12,x=.083*Math.cos(a),z=-4.799+.083*Math.sin(a);
    rod(steel,0x151f22,[x,.724,z],[x,.7246,z],.0028,.0028,6,true);
  }
  // Creased canvas glare shield over the instrument housing. A leather
  // welt at each side follows its rolled edge down to the panel.
  const hoodRows=[
    [-5.38,.184,.464,.074,.87],[-5.111,.291,.484,.133,.87],
    [-4.948,.337,.476,.177,.81],[-4.693,.361,.466,.219,.727],
    [-4.611,.353,.481,.198,.71],[-4.592,.341,.478,.181,.717]
  ];
  function hood(u,v,d=0){
    const [z,w,y,h,e]=station(hoodRows,v),a=(u-.5)*PI;
    const drape=.0034*Math.sin(a*17+v*4)+.0021*Math.sin(a*37+v*15);
    return [(w+d+drape)*pow(Math.sin(a),e),y+(h+d+drape)*pow(Math.cos(a),e),z];
  }
  grid(seals,0x242b2d,53,24,(u,v)=>hood(u,v));
  for(const s of sides){
    const seam=Array.from({length:21},(_,i)=>hood(.5+s*.251,i/20,.001));
    cable(seals,0x343b3b,seam,.004,26,6);
    for(let j=0;j<13;j++){
      const row=Array.from({length:5},(_,i)=>hood(.5+s*(.306+i*.016),.274+j*.031,.0023));
      cable(seals,0x141a1d,row,.0031,5,5);
    }
    for(const v of [.42,.67,.85]){
      const cap=hood(.5+s*.209,v,.0026);
      rod(steel,steelDark,cap,[cap[0]+s*.0038,cap[1]+.005,cap[2]],.005,.005,7,true);
    }
  }
  block(coat,0x1e272a,[0,.565,-4.576],[0,.659,-4.604],.179,.038);
  printing(770,772,508,247,(u,v)=>[(u-.5)*.163,.646-.073*v,-4.579+.022*v]);
  for(let i=-2;i<3;i++)for(let j=0;j<3;j++){
    const z=-4.555-j*.008;
    block(coat,j===2?0x545b59:0x394145,[i*.026,.493+j*.022,z],[i*.026,.509+j*.022,z-.003],.02,.012);
  }
  block(plexi,0x7fcbc4,[0,.698,-4.718],[0,.877,-4.802],.217,.007,.198,.005);
  for(const s of sides) {
    cable(coat,deep,[[s*.124,.653,-4.72],[s*.119,.724,-4.722],[s*.103,.874,-4.801]],.009,8);
    rod(steel,steelLight,[s*.101,.875,-4.8],[s*.076,.896,-4.809],.004,.003);
    // Padded annunciator covers, with recessed dimmer windows at the back.
    const led=s*.184;
    loft(coat,0x272e31,[
      [-4.779,.034,.644,.016,.031,.736],[-4.712,.054,.654,.039,.043,.688],
      [-4.646,.061,.66,.043,.032,.524],[-4.582,.063,.655,.043,.03,.569],
      [-4.578,.004,.657,.007]
    ],{x:led,n:16,k:2});
    printing(1282,s>0?225:5,250,208,(u,v)=>[led+.106*(u-.5),.69-.052*v,-4.575]);
    for(let j=0;j<6;j++){
      const x=led+(j-2.5)*.014;
      rod(coat,0x111719,[x,.703-(x-led)**2*2.33,-4.68],[x,.704-(x-led)**2*2.33,-4.611],.003,.003,6);
    }
    for(const k of [-1,1])rod(steel,steelLight,[led+.048*k,.696,-4.606],[led+.048*k,.699,-4.606],.0028,.0028,6,true);
    block(coat,0x242c30,[s*.35,.452,-4.662],[s*.35,.467,-3.571],.121,.068);
    printing(s<0?0:128,0,128,1024,(u,v)=>[s*.35+.107*(u-.5),.488+.012*v,-4.639+.928*v]);
    for(let j=0;j<8;j++){
      const z=-4.639+(j+.57)*.116,y=.488+.0015*(j+.56);
      if(j%2===0){
        const x=s*.35-.015;
        turn(coat,0x3b4346,[x,y,z],[x,y+.022,z],[[0,.017],[.16,.018],[.23,.014],[.82,.014],[1,.012],[1,0]],10);
        const a=1.748*j+s;
        rod(coat,0xc0c3b8,[x,y+.022,z],[x+.012*Math.cos(a),y+.022,z+.012*Math.sin(a)],.0014,.0014,6);
      }
      for(const col of j%2?[-1,0,1]:[1]){
        const x=s*.35+col*.036;
        if(s===-1&&j===2)continue;
        const lean=.006*Math.sign(Math.sin(col+j));
        rod(steel,0x676e70,[x,y,z],[x,y+.006,z],.009,.008,6,true);
        rod(coat,j===4?0x9f573c:0xadb7b8,[x,y+.005,z],[x,y+.021,z+lean],.0025,.0036,6,true);
      }
    }
    cable(seals,0x181d1f,[[s*.29,.54,-4.654],[s*.292,.533,-4.626],[s*.3,.491,-4.592],[s*.3,.488,-4.538]],.0053,14);
    // Ejection rails, angled safety guards and integrated rear cockpit deck
    block(coat,0x24292b,[s*.19,.431,-3.934],[s*.177,.958,-3.671],.055,.054);
    rod(steel,steelLight,[s*.204,.514,-3.839],[s*.202,.898,-3.662],.012,.011,8);
    block(coat,rubber,[s*.248,.461,-4.102],[s*.205,.731,-3.813],.054,.098,.047,.057);
    rod(coat,shadow,[s*.22,.598,-3.969],[s*.222,.572,-3.641],.023,.016,8);
    for(let i=0;i<4;i++)block(coat,i%2?0xcda345:0x171a1a,[s*.181,.811+.024*i,-3.839+.013*i],[s*.183,.835+.024*i,-3.825+.013*i],.024,.019);
    cable(coat,black,[[s*.221,.506,-3.764],[s*.244,.614,-3.519],[s*.124,.676,-3.391],[s*.089,.697,-2.996]],.013,18);
    cable(coat,0x3c4141,[[s*.145,.542,-3.602],[s*.164,.682,-3.331],[s*.148,.716,-3.118],[s*.202,.676,-2.829]],.011,16);
  }
  for(let i=0;i<11;i++){
    const z=-3.328+i*.069,y=.602+i*.01;
    block(coat,0x353d3e,[0,y,z],[0,y+.004,z+.047],.412-.016*i,.028);
  }
  // Scale details of the flight equipment are modelled in metres. Fabric
  // varies continuously around the elbows and collar, with woven webbing.
  const textile=paint(144,144,0,0,144,144,({ctx,line,random})=>{
    ctx.fillStyle='#efeeed';ctx.fillRect(0,0,144,144);
    for(let i=0;i<144;i+=3){
      line([[0,i],[144,i]],'rgba(20,22,22,.232)',.93);
      line([[i,0],[i,144]],'rgba(48,52,53,.292)',1.08);
      for(let j=0;j<144;j+=6){
        ctx.fillStyle='rgba(23,21,12,'+(.053+random()*.139)+')';
        ctx.fillRect(i+1,j+i%2*3,2,3);
      }
    }
  });
  textile.wrapS=textile.wrapT=THREE.RepeatWrapping;
  const cloth=paintMat('woven Nomex',.018,.81,textile,{bumpMap:textile,bumpScale:.00041,side:THREE.DoubleSide});
  const fabric=cloth,webbing=cloth,brass=steel;
  const badgeAtlas=paint(1024,512,-1,-1,4,2,({ctx,line,circle,label,patch})=>{
    ctx.fillStyle='#1d2524';ctx.fillRect(-1,-1,4,2);
    for(const [r,col] of [[.997,'#101b22'],[.959,'#c9b98a'],[.916,'#162529'],[.727,'#675e3d'],[.694,'#263d42']])circle(0,0,r,col);
    patch([[-.641,.15],[-.46,-.083],[-.251,.032],[.044,-.224],[.162,-.068],[.264,-.149],[.596,.142],[.113,.514]],'#617677');
    patch([[.349,-.557],[-.467,.093],[-.056,.073],[-.31,.531],[.459,-.157],[.095,-.096]],'#d9ad54');
    for(let j=0;j<12;j++)circle(.821*Math.cos(j*PI/6),.821*Math.sin(j*PI/6),.033,'#bdaf91');
    label('F-16',0,-.488,.226,'#ded5b2',.688);
    label('FW',.299,.278,.18,'#e5dfc1',.253);
    for(let j=0;j<13;j++){
      ctx.fillStyle=j%2?'#c2b6a3':'#773936';ctx.fillRect(1.086,-.885+j*.134,1.82,.135);
    }
    ctx.fillStyle='#233949';ctx.fillRect(1.086,-.885,.811,.936);
    for(let i=0;i<9;i++)for(let j=0;j<6-i%2;j++)circle(1.15+j*.134+(i%2)*.067,-.836+i*.103,.028,'#c8c6b0');
    line([[1.055,-.913],[2.943,-.913],[2.943,.896],[1.055,.896],[1.055,-.913]],'#928564',.021);
  });
  const badge=paintMat('embroidered insignia',.014,.89,badgeAtlas,{side:THREE.DoubleSide});
  // A series of horizontal sections, running from a narrowed lower edge to
  // the shoulders or brow. Optional displacement supplies fabric folds.
  function contours(mat,col,rows,deflect=null,n=32,sub=3){
    let row;
    grid(mat,col,n,(rows.length-1)*sub,(u,v)=>{
      if(u===0)row=station(rows,v);
      const [y,c,w,front,back,e]=row,theta=(u-.5)*TAU,co=Math.cos(theta);
      const d=deflect?deflect(theta,v,y):0;
      return [(w+d)*pow(Math.sin(theta),e),y,c-(co<0?back+d:front+d)*pow(co,e),u*6,v*2.65];
    },false,true);
  }
  function strip(mat,col,points,width,axis=[1,0,0],h=.0025,steps=24){
    const curve=new THREE.CatmullRomCurve3(points.map(point)),cross=point(axis);
    const length=curve.getLength();
    let pos,normal;
    grid(mat,col,8,steps,(u,v)=>{
      if(u===0){
        pos=curve.getPointAt(v);
        normal=curve.getTangentAt(v).cross(cross).normalize();
        if(normal.z>.05)normal.negate();
      }
      const p=pos.clone().addScaledVector(cross,(u-.5)*width).addScaledVector(normal,h*Math.sin(u*PI));
      return [p.x,p.y,p.z,u*width*17,v*length*17];
    });
  }
  function plugs(a,b,r=.007){
    rod(brass,0xcac7b5,a,b,r,r,12,true);
    const t=point(b).sub(point(a)).normalize().multiplyScalar(.001);
    rod(seals,deep,b,point(b).add(t).toArray(),r*.49,r*.46,6,true);
  }
  // ACES-style ejection seat. The curved head restraint sits just aft of
  // the helmet on a tapered steel frame. The seat remains when parked.
  const setback=.066,throttleReach=.04;
  detachable('seat');
  stationOffset(setback);
  contours(cloth,0x484841,[
    [.411,-3.97,.213,.135,.077,.59],[.535,-3.908,.221,.11,.095,.61],
    [.644,-3.883,.197,.104,.098,.79],[.728,-3.846,.18,.092,.089,.78],
    [.751,-3.833,.167,.079,.072,.899]
  ],(a,t,y)=>.004*Math.sin(y*132-2.35*Math.cos(a)*Math.sin(a)),26,4);
  loft(coat,0x272d2e,[
    [-3.89,.082,.868,.105],[-3.839,.165,.855,.142,.166,.54],
    [-3.761,.196,.862,.133,.156,.49],[-3.676,.191,.859,.123,.163,.56],
    [-3.628,.163,.861,.106,.145,.552],[-3.626,.003,.866,.053]
  ],{n:24,k:3});
  // Contoured, piped head cushion compressed where the helmet rests.
  contours(cloth,0x474b44,[
    [.722,-3.845,.134,.048,.054,.85],[.737,-3.85,.156,.063,.049,.58],
    [.782,-3.852,.17,.086,.055,.53],[.869,-3.856,.173,.08,.051,.45],
    [.961,-3.85,.165,.078,.043,.49],[.991,-3.843,.141,.063,.043,.59],
    [.998,-3.83,.081,.036,.042,.643],[.999,-3.81,.01,.01,.038,.82]
  ],(a,t,y)=>.003*Math.cos(116*y+Math.sin(a*4)*3)+.0021*Math.sin(193*y+Math.sin(a*6.2)*2),32,4);
  printing(774,514,498,236,(u,v)=>[(u-.5)*.152,.921-v*.076,-3.629+.003*v]);
  for(const s of sides){
    // Dark non-slip webbing wings and seat guide carriages behind the head.
    const loop=[[s*.177,.809,-3.799],[s*.183,.953,-3.791],[s*.118,.987,-3.787],[0,.996,-3.784]];
    cable(fabric,0x474b44,loop,.005,19,6);
    for(const y of [.759,.802,.845,.888]){
      const z=-3.79+(y-.76)*.26;
      block(coat,0x383f41,[s*.215,y,z-.019],[s*.215,y+.024,z-.014],.031,.01);
      rod(steel,0x989b9e,[s*.21,y+.012,z-.018],[s*.224,y+.012,z-.018],.005,.005,7,true);
    }
    printing(776,516,494,236,(u,v)=>[s*.217,.774-.047*v,-3.863+.091*u]);
    const guide=[[s*.213,.743,-3.831],[s*.231,.692,-3.787],[s*.245,.581,-3.738],[s*.219,.546,-3.675]];
    cable(seals,0x181f21,guide,.011,18,7,.131);
    cable(seals,0x333c3d,guide.map(([x,y,z])=>[x+.015*s,y,z+.015]),.0048,16,6);
    block(coat,0x353b3b,[s*.212,.685,-3.837],[s*.212,.784,-3.792],.057,.093);
    rod(steel,0x747878,[s*.233,.694,-3.848],[s*.264,.694,-3.848],.022,.022,10,true);
    plugs([s*.25,.694,-3.848],[s*.266,.694,-3.848],.012);
    const seatEdge=[[s*.173,.742,-3.869],[s*.169,.881,-3.883],[s*.155,.966,-3.884],[s*.119,.99,-3.876],[s*.015,.997,-3.87],[0,.997,-3.87]];
    cable(seals,0x232925,seatEdge,.0046,24);
    cable(fabric,0x6b6957,seatEdge.map(([x,y,z])=>[x,y,z+.009]),.0018,24,6);
    block(coat,0x262f32,[s*.186,.718,-3.805],[s*.18,.956,-3.766],.074,.038,.062,.036);
    for(let j=0;j<3;j++){
      plugs([s*.18,.79+j*.068,-3.769],[s*.21,.79+j*.065,-3.769],.009);
      block(steel,steelDark,[s*.189,.789+j*.066,-3.791],[s*.189,.806+j*.066,-3.791],.059,.007);
    }
    block(coat,0x121a1b,[s*.173,.759,-3.841],[s*.166,.904,-3.829],.033,.028);
    for(let j=0;j<5;j++){
      const y=.764+.024*j;
      block(coat,0xb38b32,[s*.176,y,-3.858],[s*.169,y+.009,-3.857],.026,.005);
    }
    rod(steel,0x717369,[s*.172,.919,-3.82],[s*.176,.948,-3.708],.018,.016,12,true);
    block(coat,0x262c31,[s*.184,.878,-3.69],[s*.196,.96,-3.704],.061,.048);
    cable(coat,0x303939,[[s*.183,.758,-3.752],[s*.214,.96,-3.702],[s*.14,1.006,-3.735],[0,1.009,-3.734]],.0095,25);
    cable(coat,0x171c1d,[[s*.145,.732,-3.784],[s*.153,.769,-3.89],[s*.114,.776,-3.921],[s*.103,.751,-3.951]],.017,16);
    loft(cloth,0x3b3d37,[[-4.34,.019,.446,.026],[-4.276,.044,.448,.048,.044,.73],[-4.04,.067,.479,.089,.082,.628],[-3.841,.07,.62,.127,.119,.762],[-3.792,.065,.664,.076]],{x:s*.177,n:16,k:3});
  }
  stationOffset(0);
  detachable(null);
  for(const s of sides){
    // Leather coaming edge, HUD brackets and instrument bezels.
    cable(seals,0x323633,[[s*.331,.49,-4.597],[s*.316,.574,-4.592],[s*.231,.631,-4.587],[s*.121,.66,-4.58],[0,.668,-4.578]],.015,20,10);
    cable(seals,0x181f21,[[s*.327,.497,-4.585],[s*.309,.574,-4.58],[s*.229,.63,-4.576],[s*.125,.66,-4.57],[0,.667,-4.568]],.0033,20);
    block(coat,0x1d2628,[s*.186,.462,-4.563],[s*.186,.593,-4.599],.179,.041,.159,.043);
    printing(s<0?258:514+256,2,509,508,(u,v)=>[s*.186+.115*(u-.5),.58-.107*v,-4.561+.029*v]);
    for(let i=0;i<5;i++){
      const dx=s*(.132+i*.027);
      block(coat,0x4c5351,[dx,.588,-4.572],[dx,.602,-4.574],.018,.008);
      rod(steel,steelDark,[dx,.60,-4.578],[dx,.603,-4.564],.003,.003,6);
    }
    block(coat,0x303433,[s*.127,.654,-4.736],[s*.118,.738,-4.739],.028,.039,.021,.023);
    for(const y of [.683,.71])plugs([s*.128,y,-4.736],[s*.145,y,-4.736],.0042);
  }
  // Throttle travels on the left console, while the pressure-sensitive stick
  // on the right only moves a few millimetres. Each has its own hand pose.
  const throttleGrip=part('throttle grip',[0,0,0],()=>{
    const z=-4.334-throttleReach;
    block(coat,0x21282a,[-.264,.422,z],[-.249,.526,z],.054,.075,.046,.065);
    block(coat,0x3e4344,[-.232,.456,z-.024],[-.219,.525,z-.024],.023,.024);
    // A transverse grip with raised finger stops and switch panel.
    turn(seals,0x212727,[-.32,.527,z],[-.17,.527,z],[
      [0,.016],[.05,.03],[.126,.038],[.23,.029],[.73,.027],[.804,.033],[.911,.036],[1,.021]
    ],20);
    for(const x of [-.303,-.199,-.185]){
      rod(coat,0x424744,[x-.002,.527,z],[x+.002,.527,z],.033,.033,16);
    }
    rod(coat,0x242b2a,[-.195,.525,z],[-.175,.525,z],.033,.032,12,true);
    rod(coat,0x535757,[-.182,.542,z-.016],[-.167,.542,z-.016],.009,.008,9,true);
    rod(coat,0xa85835,[-.182,.539,z+.014],[-.164,.539,z+.014],.006,.006,10,true);
    block(coat,0x444c4c,[-.169,.51,z-.018],[-.169,.512,z+.017],.014,.012);
    for(let j=0;j<3;j++)block(coat,0x818985,[-.164,.507,z-.011+j*.009],[-.164,.517,z-.011+j*.009],.004,.003);
    turn(coat,0x4a5050,[-.313,.524,z],[-.324,.524,z],[[0,.023],[.46,.023],[.92,.021],[1,.019],[1,0]],25);
    rod(seals,0x151c1d,[-.324,.524,z],[-.326,.524,z],.014,.014,22,true);
    rod(steel,0x9b9e9c,[-.327,.524,z],[-.325,.524,z],.009,.008,14,true);
    for(let i=0;i<12;i++){
      const a=TAU*i/12;
      const y=.524+.0116*Math.cos(a),q=z+.0116*Math.sin(a);
      rod(coat,0x69706a,[-.326,y,q],[-.323,y,q],.00079,.00082,5,true);
    }
    rod(seals,0x333935,[-.3274,.519,z-.002],[-.3274,.529,z+.002],.0012,.0012,6);
    cable(seals,0x1a2020,[[-.297,.515,z-.02],[-.29,.504,z-.049],[-.267,.488,z-.058],[-.23,.51,z-.032]],.004,12,6);
  });
  block(coat,0x32383a,[-.25,.44,-4.46],[-.25,.445,-4.181],.119,.027);
  block(coat,0x111616,[-.25,.456,-4.452],[-.25,.461,-4.185],.071,.01);
  for(const x of [-.302,-.199]){
    rod(steel,0x737a7a,[x,.462,-4.453],[x,.466,-4.185],.004,.004,8);
  }
  const sideStick=part('pressure stick',[0,0,0],()=>{
    // Raked pistol grip with pinky paddle and raised trigger guard.
    loft(seals,0x202829,[
      [-4.431,.008,.546,.021,.011,.72,.244],[-4.421,.019,.556,.031,.046,.713,.244],
      [-4.403,.026,.545,.054,.052,.84,.244],[-4.387,.021,.552,.046,.049,.803,.244],
      [-4.379,.004,.551,.023,.031,.862,.244]
    ],{n:15,k:3});
    cable(seals,0x343a39,[[.229,.573,-4.415],[.224,.579,-4.437],[.231,.593,-4.445],[.242,.604,-4.429]],.005,10,6);
    block(coat,0x1a1f20,[.244,.576,-4.426],[.244,.598,-4.434],.024,.01);
    block(coat,0x343939,[.244,.504,-4.426],[.244,.53,-4.436],.021,.008);
    // Angled switch head, trim hat and dual thumb controls. Raised walls
    // around the hats pick up the light as the camera moves past the canopy.
    loft(seals,0x323a3a,[
      [-4.441,.0001,.61,.001,.001,.91,.241],
      [-4.438,.011,.611,.023,.019,.8,.241],[-4.43,.029,.606,.031,.033,.628,.238],
      [-4.413,.038,.61,.034,.035,.625,.231],[-4.395,.041,.612,.035,.034,.578,.228],
      [-4.376,.04,.616,.031,.029,.595,.227],[-4.369,.032,.62,.027,.022,.609,.227],
      [-4.368,.001,.62,.002,.002,1,.227]
    ],{n:22,k:3});
    rod(coat,0x161d1e,[.237,.627,-4.373],[.237,.628,-4.364],.014,.014,16,true);
    turn(coat,0x626967,[.237,.628,-4.366],[.237,.629,-4.353],[[0,.007],[.44,.01],[.65,.011],[.86,.011],[1,.008],[1,0]],13);
    for(const s of sides){
      block(coat,0x292e2e,[.237,.629,-4.352],[.237+s*.009,.629,-4.353],.0017,.0016);
      block(coat,0x292e2e,[.237,.63,-4.352],[.237,.63+s*.009,-4.353],.0017,.0016);
    }
    rod(coat,rubber,[.207,.63,-4.377],[.207,.63,-4.364],.011,.011,12,true);
    rod(coat,0xb3472e,[.207,.63,-4.364],[.207,.63,-4.359],.0086,.0076,12,true);
    rod(coat,0x1d2527,[.229,.636,-4.396],[.229,.649,-4.393],.013,.013,18,true);
    turn(coat,0x737b7a,[.229,.649,-4.393],[.229,.656,-4.393],[[0,.009],[.48,.0091],[.89,.0084],[1,.0074],[1,0]],18);
    for(let i=-2;i<=2;i++){
      const x=.229+.0027*i,d=.006-.00064*i*i;
      rod(coat,0x292f31,[x,.656,-4.393-d],[x,.656,-4.393+d],.00069,.00069,5);
    }
    for(const s of sides){
      cable(coat,0x191f21,[[.24+s*.008,.629,-4.437],[.235+s*.019,.638,-4.425],[.228+s*.023,.645,-4.398],[.228+s*.026,.644,-4.376],[.227+s*.028,.634,-4.37]],.0015,16,6);
    }
    plugs([.258,.61,-4.396],[.27,.61,-4.396],.0054);
    for(const x of [.215,.247]) {
      rod(coat,0x313636,[x,.605,-4.376],[x,.605,-4.369],.01,.012,12,true);
      rod(coat,0x555b57,[x,.605,-4.37],[x,.605,-4.362],.006,.008,9,true);
    }
    for(let i=0;i<4;i++){
      const y=.595+i*.005;
      cable(seals,0x5d6463,[[.23,y,-4.438],[.241,y,-4.4414],[.251,y,-4.438]],.0012,7,6);
    }
    rod(coat,0x30373a,[.244,.45,-4.401],[.244,.515,-4.401],.019,.023,14,true);
  });
  turn(seals,0x2e3736,[.244,.424,-4.401],[.244,.497,-4.401],[
    [0,.049],[.13,.053],[.25,.041],[.36,.046],[.48,.035],[.58,.04],[.7,.029],[.8,.033],[1,.019]
  ],16);
  const hands=[];
  // Control-local millimetres. Across runs toward the index finger, out
  // toward the back of the hand. Rotate that section upright for the stick.
  function gauntlet(right,handZ){
    const {sin,cos,abs}=Math;
    const pointOnGlove=([a,b,z],u,v,tint)=>[
      right?.244+b*.001:-.246+a*.001,(right?.545+a*.001:.527+b*.001),
      handZ+z*.001,u,v,tint
    ];
    const digits=[0,1,2,3].map(i=>{
      const r=[10.5,10.45,9.86,8.94][i],x=(right?33:30)-i*20;
      const h=[0,2,1,-3][i],e=[-4,0,2,6][i],reach=[0,6,3,-3][i];
      const path=right?[
        [x,35+h,-2+e],[x+1,35+h,-16+e],[x+1,29,-31+e],[x,17,-39+e*.72],
        [x-1,1,-41+e*.5],[x-3,-14,-36+e*.6],[x-4,-24,-26+e],[x-5,-27,-14+e+reach]
      ]:[
        [x,37+h,2+e],[x-1,35+h,-11+e],[x-2,29+h,-24+e*.5],[x-2,17,-33+e*.3],
        [x-3,4,-36+e*.2],[x-3,-10+h,-35+e*.3],[x-2,-22-h,-29+e*.5],[x,-29-reach,-18+e+reach]
      ];
      return {r,path};
    });
    // Six arcs on either side of each knuckle are also the leading edge
    // of the palm. Adjacent digits start at precisely the same web.
    function web(i,a){
      const {r,path:[[x,y,z]]}=digits[i],c=cos(a),s=sin(a);
      const neighbour=digits[i+(c>0?-1:1)]?.path[0];
      const reach=neighbour?abs(neighbour[0]-x)*.5:r,join=c**6*.5;
      return [x+reach*c,y+r*1.12*s+join*((neighbour?.[1]??y)-y),
        z+join*((neighbour?.[2]??z)-z)+4*c**4];
    }
    const palm=right?[
      [96,2,0,29,24],[81,2,4,35,30],[69,3,10,37,30],[57,4,16,39,30],
      [45,4,24,40,26],[32,4,29,41,21],[18,4,33,41,17],[0,3,35,40,14]
    ]:[
      [96,1,25,29,24],[81,1,27,35,28],[69,1,29,38,27],[57,1,32,40,26],
      [45,0,35,41,23],[32,0,37,42,20],[18,0,38,42,17],[0,0,38,40,14]
    ];
    grid(cloth,0x626953,48,10,(u,v)=>{
      const a=u*TAU,s=sin(a),c=cos(a),k=Math.min(3,Math.floor(Math.min(u,1-u)*8));
      const edge=web(k,4*a-k*PI),[z,x,y,w,d]=station(palm,v);
      const t=THREE.MathUtils.smoothstep(v,.37,1),root=Math.exp(-((v-.51)**2)*17+4*(cos(a+.34)-1));
      const dart=Math.max(0,s)*sin(PI*v)*cos(8*a)*1.52,fold=.92*cos(5*a-32*v)*(1-v);
      const xx=x+w*pow(c,.87)+root*6,yy=y+d*pow(s,.76)-root*7-dart+fold;
      const p=[lerp(xx,edge[0],t),lerp(yy,edge[1],t*t),z+t*edge[2]];
      return pointOnGlove(p,u*4,v*1.35,s<0?0x434736:v<.31?0x535745:dart>.78?0x555c48:0x676e57);
    },right,true);
    // Carry the palm's transverse frame around the grip. The contact pad
    // flattens while the back of each joint stays round under tension.
    function digit({path,r},i){
      const thumb=i===4,curve=new THREE.CatmullRomCurve3(path.map(point));
      const across=new V(),out=new V(),axis=thumb?new V(0,1,0):new V(1,0,0);
      const profile=thumb?[1.27,1.34,1.29,1.14,1.07,1,1.04,.94,.9,.81,0]:
        [1.09,1,.97,1.055,.95,.9,.98,.91,.87,.79,0];
      let center,w;
      grid(cloth,0x616a53,12,20,(u,v)=>{
        if(!u){
          center=curve.getPoint(v);
          const tangent=curve.getTangent(v),j=Math.min(9,Math.floor(v*10));
          out.crossVectors(axis,tangent).normalize();across.crossVectors(tangent,out);
          w=r*(v===.95?.65:lerp(profile[j],profile[j+1],v*10-j));
        }
        const a=TAU*u,s=sin(a),c=cos(a),fold=(v===.25||v===.55)&&s>.22;
        const shade=s<.18||v>.77?0x454a40:fold?0x505947:thumb?0x5a614e:0x6b715a;
        const p=center.clone().addScaledVector(across,w*.96*c)
          .addScaledVector(out,w*(s<0?.84:fold?.975:1.06)*pow(s,.88));
        if(!thumb&&v<.16)p.lerp(point(web(i,a)),1-THREE.MathUtils.smoothstep(v,0,.16));
        return pointOnGlove(p.toArray(),u,v*1.37,shade);
      },right,true);
    }
    digits.forEach(digit);
    // Opposing the grip calls for a separate first metacarpal. The broad
    // base nests under the thenar panel, with the tip on the nearest hat.
    digit({r:12.3,path:right?[
      [21,12,60],[28,-5,58],[34,-18,53],[40,-30,49],[49,-37,45],[59,-39,44],[67,-38,42],[74,-36,42]
    ]:[
      [18,25,58],[33,23,51],[45,21,44],[55,18,35],[61,15,25],[65,13,15],[66,11,8],[64,8,3]
    ]},4);
  }
  // A reclined torso and independently shaped sleeves. Folds are displaced
  // in the cloth itself under the arms, near cuffs and around the waist.
  const pilot=part('pilot body',[0,0,0],()=>{
    // The gap in front of the harness exposes only the tops of the knees
    // and a folded chart. Stop at the tub, all the way around the opening.
    for(const s of sides){
      const rows=[
        [-4.565,.055,.435,.115],[-4.525,.071,.479,.113],[-4.479,.078,.485,.109],
        [-4.354,.084,.479,.1],[-4.252,.091,.473,.093],[-4.185,.083,.431,.092]
      ];
      grid(cloth,0x555f47,8,12,(u,v)=>{
        const [z,w,h,x]=station(rows,v),a=(u-.5)*PI;
        const f=.003*Math.cos(23*v+2.5*Math.sin(a*3));
        return [s*x+(w+f)*pow(Math.sin(a),.72),.393+(h+f-.393)*Math.cos(a)**.68,z,
          u*3,v*6,u===.25||u===.75?0x464d3a:0x555f47];
      });
      if(s>0){
        block(cloth,0x373b34,[.107,.483,-4.531],[.103,.48,-4.329],.123,.012);
        printing(1287,509,241,504,(u,v)=>[.105+.104*(u-.5),.492-v*.003,-4.523+.184*v]);
        rod(brass,0x9a9b8f,[.08,.495,-4.521],[.126,.495,-4.521],.004,.004,9,true);
        rod(fabric,0x6a5340,[.164,.487,-4.51],[.16,.485,-4.37],.0045,.0045,8);
        rod(brass,0xa6a899,[.164,.487,-4.526],[.164,.487,-4.51],.004,.004,8,true);
      }
    }
    stationOffset(setback);
    const torso=[
      [.385,-4.163,.159,.137,.134,.757],[.449,-4.146,.17,.133,.129,.77],
      [.516,-4.124,.173,.139,.132,.75],[.596,-4.097,.187,.139,.148,.74],
      [.653,-4.067,.191,.134,.131,.82],[.691,-4.051,.174,.124,.118,.83],
      [.712,-4.055,.12,.098,.084,.91],[.725,-4.067,.067,.066,.067,.97]
    ];
    contours(cloth,0x58614a,torso,(a,t,y)=>.0047*Math.sin(112*y+6*Math.sin(a*2))+.0031*Math.sin(143*y+7*Math.cos(a*3)),32,3);
    // High knitted collar between the harness and helmet.
    contours(cloth,0x343832,[
      [.675,-4.051,.079,.085,.082,.89],[.733,-4.061,.064,.074,.073,.94],
      [.783,-4.077,.062,.075,.074,.92],[.841,-4.081,.059,.076,.072,.91]
    ],null,21,2);
    contours(cloth,0x4c5544,[
      [.672,-4.078,.123,.101,.104,.77],[.698,-4.074,.101,.1,.09,.84],
      [.734,-4.069,.092,.086,.084,.9],[.745,-4.069,.081,.08,.078,.88],
      [.741,-4.067,.066,.07,.07,.9]
    ],(a,t,y)=>.0034*Math.cos(a*7-y*89),27,3);
    // Zipper tape with a dull tooth line and pull tab under the chest strap.
    const zip=[[0,.404,-4.302],[0,.539,-4.263],[0,.636,-4.215],[0,.686,-4.18],[0,.737,-4.153]];
    strip(webbing,0x424735,zip,.025,[1,0,0],.0025,12);
    cable(brass,0x908a7a,zip.map(([x,y,z])=>[x,y,z-.0029]),.0024,24,5,.21);
    block(brass,0xa29a89,[.008,.649,-4.221],[.003,.674,-4.198],.008,.004);
    for(const s of sides){
      const handZ=s>0?-4.401:-4.334;
      // Deltoid, upper arm and elbow are a single cloth surface. The patch
      // follows this same surface, giving it the local folds and curvature.
      const upper=[
        [.405,.239,-4.181,.026,.053],[.429,.242,-4.184,.056,.068],
        [.477,.235,-4.169,.068,.08],[.542,.216,-4.12,.067,.085],
        [.61,.193,-4.075,.078,.094],[.65,.173,-4.06,.083,.102],
        [.68,.161,-4.054,.074,.096],[.704,.151,-4.053,.06,.068],
        [.72,.146,-4.054,.037,.046],[.724,.136,-4.054,.01,.021]
      ];
      function sleeve(a,v,extra=0){
        const [y,x,z,w,l]=station(upper,v);
        const wrinkle=(.38+.62*clamp((.59-y)*11))*(.0052*Math.sin(119*y+3.3*Math.sin(a*2)+s)+.0027*Math.cos(168*y-4.8*Math.sin(a*3)+s));
        const r=extra+wrinkle;
        return [s*(x+Math.cos(a)*(w+r)),y,z+s*Math.sin(a)*(l+r)];
      }
      grid(cloth,0x656f55,24,30,(u,v)=>{
        const a=(u-.5)*TAU;
        return [...sleeve(a,v),u*7,v*4,Math.abs(Math.abs(a)-1.31)<.02?0x50583e:0x656f55];
      },false,true);
      const flag=s>0;
      const patch=(x,y,d=.0034)=>sleeve(.045+x*(flag?.659:.71),.475+y*(flag?.088:.13),d);
      if(flag){
        grid(badge,0xffffff,18,12,(u,v)=>[...patch(2*u-1,2*v-1),.502+.496*u,v]);
        for(const j of sides)cable(fabric,0x444236,Array.from({length:17},(_,i)=>patch(i/8-1,j)),.0022,18,5);
      }else{
        grid(badge,0xffffff,32,8,(u,v)=>[...patch(Math.cos(u*TAU)*v,Math.sin(u*TAU)*v),.25-.246*v*Math.cos(u*TAU),.5+.488*v*Math.sin(u*TAU)]);
        cable(fabric,0x797158,Array.from({length:33},(_,i)=>patch(Math.cos(i*PI/16),Math.sin(i*PI/16))),.0025,36,6);
      }
      // The wrist turns palm-down over the engine control, while the other
      // hand meets the stick with the thumb uppermost. Sewn seams follow
      // the folds and disappear under the leather gauntlet.
      stationOffset(s<0?-throttleReach:0);
      const hand=part(s>0?'pilot stick hand':'pilot throttle hand',[0,0,0],()=>{
        const right=s>0,wristY=right?.547:.554,wristZ=handZ+.075;
        const forearm=[
          [wristZ+.026,.245,wristY-.007,.028,.026],[wristZ+.04,.245,wristY-.01,.039,.037],
          [wristZ+.052,.245,wristY-.014,.047,.043],[wristZ+.065,.246,wristY-.018,.052,.048],
          [wristZ+.087,.246,wristY-.033,.053,.05],[wristZ+.118,.249,.497,.06,.056],
          [wristZ+.16,.249,.478,.063,.061],[wristZ+.2,.244,.47,.06,.059],[wristZ+.238,.237,.465,.044,.042]
        ];
        grid(cloth,0x666e55,24,26,(u,v)=>{
          const [z,x,y,w,h]=station(forearm,v);
          const a=u*TAU,side=s*Math.sin(a),top=Math.cos(a);
          const fold=Math.cos(v*37+side*2.58+s)+.46*Math.cos(v*48-4.6*side+1.7*top);
          const r=(.0035+.0012*top)*fold*Math.sin(PI*v);
          const tint=fold<-.72?0x4c543f:side>.7&&side<.82?0x545b47:0x6a7258;
          return [s*x+Math.sin(a)*(w+r),y+top*(h+r),z,u*5,v*4,tint];
        },false,true);
        // Fold the back of the gauntlet into the gathered sleeve. The band
        // and turned hem follow the skin without floating piping tubes.
        const widths=[[0,34,29],[.06,39,33],[.19,39,33],[.27,38,32],[.55,39,34],
          [.69,42,37],[.87,47,42],[.95,47,42],[1,40,35]];
        const cuff=(a,v,d=0)=>{
          const [t,w,h]=station(widths,v),top=Math.cos(a);
          const f=d+.00095*Math.sin(a*5+.76)+.0011*Math.cos(15*t+2*Math.sin(a*3));
          return [s*.245+(right?.008*(1-t):0)+Math.sin(a)*(w*.001+f),
            wristY-.014*t+top*(h*.001+f),wristZ-.007+.058*t+.0015*Math.sin(a+.5)];
        };
        grid(cloth,0x4a513f,22,16,(u,v)=>[...cuff(u*TAU,v),u*5,v,v===.125||v===.875?0x353b2f:0x535945],false,true);
        grid(webbing,right?0x343831:0x202523,22,4,(u,v)=>[...cuff(u*TAU,.275+v*.31,.0018),u*5,v*.58],false,true);
        if(right){
          const tab=Array.from({length:8},(_,i)=>cuff(.17+i*.146,.431,.0037));
          strip(webbing,0x505844,tab,.016,[0,0,1],.001,7);
          const [x,y,z]=cuff(.326,.431,.006);
          rod(steel,0x999b8f,[x,y,z],[x+.002,y+.003,z],.0052,.0048,10,true);
          rod(steel,0x292f28,[x+.002,y+.003,z],[x+.0025,y+.004,z],.002,.002,6,true);
        }else{
          const x=-.244,y=wristY+.032,z=wristZ+.015;
          for(const k of sides)block(steel,0x414749,[x+k*.021,y-.003,z-.012],[x+k*.021,y-.003,z+.012],.009,.006);
          turn(steel,0x535957,[x,y-.009,z],[x,y+.009,z],[[0,.016],[.38,.022],[.88,.022],[1,.02],[1,0]],22);
          rod(seals,0x171d1d,[x,y+.009,z],[x,y+.01,z],.0185,.0185,22,true);
          for(let i=0;i<12;i++){
            const a=i*TAU/12;
            rod(brass,0xc6c7b7,[x+.013*Math.cos(a),y+.011,z+.013*Math.sin(a)],[x+.016*Math.cos(a),y+.011,z+.016*Math.sin(a)],.00086,.00086,4);
          }
          rod(brass,0xd3d4c1,[x,y+.011,z],[x-.01,y+.011,z-.006],.00093,.00093,5);
          rod(brass,0xcacabc,[x,y+.011,z],[x+.005,y+.011,z-.011],.00076,.00076,5);
        }
        gauntlet(right,handZ);
      });
      hands.push(hand);
      stationOffset(setback);
      // A padded shoulder yoke bears against the deltoid. Carry its
      // transverse section down the chest and compress it under the belt.
      const yoke=new THREE.CatmullRomCurve3([
        [s*.141,.709,-3.896],[s*.139,.722,-3.983],[s*.137,.732,-4.054],
        [s*.131,.714,-4.131],[s*.124,.671,-4.19],[s*.108,.619,-4.231],
        [s*.115,.573,-4.255],[s*.138,.515,-4.266],[s*.157,.442,-4.277]
      ].map(point));
      // Evaluate the pad and webbing at the same stations. The edge
      // binding is woven into the web and needs no extra seam cylinders.
      const stations=Array.from({length:29},(_,j)=>{
        const t=j/28,p=yoke.getPoint(t),n=yoke.getTangent(t).cross(new V(-1,0,0)).normalize();
        const h=.023+.008*Math.sin(t*PI*2)-.013*clamp((t-.82)*6);
        return {p,n,h};
      });
      grid(fabric,0x4f573f,14,28,(u,v)=>{
        const {p,n,h}=stations[Math.round(v*28)],a=TAU*u;
        const w=.05-.016*clamp((v-.59)*3.2);
        const lift=h*pow(Math.cos(a),.67)+.0023*Math.sin(a*4+v*42);
        return [p.x+w*pow(Math.sin(a),.72),p.y+n.y*lift,p.z+n.z*lift,u*4,v*6];
      },true,true);
      const weave=[0,.032,.102,.106,.133,.166,.17,.29,.5,.71,.83,.834,.867,.894,.898,.968,1];
      grid(webbing,0x9a916f,16,28,(u,v)=>{
        const {p,n,h}=stations[Math.round(v*28)],q=weave[Math.round(u*16)],edge=Math.abs(q-.5);
        const lift=h+.005-.006*(edge*2)**4;
        const tint=edge>.395?0x30362b:edge>.332?0x736c54:0x9a9377;
        return [p.x+(q-.5)*.067,p.y+n.y*lift,p.z+n.z*lift,q,v*7,tint];
      },true);
      const x=s*.11;
      block(webbing,0x444738,[x,.604,-4.257],[x,.651,-4.24],.054,.013);
      for(const j of sides){
        rod(brass,0xb3ada0,[x+j*.029,.607,-4.269],[x+j*.029,.65,-4.252],.0049,.0051,10,true);
      }
      for(const y of [.61,.629,.648]){
        const z=-4.269+(y-.61)*.454;
        rod(brass,0xc8c4b6,[x-.034,y,z],[x+.034,y,z],.005,.005,10,true);
      }
      block(webbing,0x34382e,[x,.619,-4.272],[x,.636,-4.266],.044,.008);
      const pocketX=s*.154;
      loft(cloth,0x4b553e,[
        [-4.275,.029,.508,.046,.046,.48],[-4.268,.039,.509,.055,.05,.41],
        [-4.232,.041,.512,.057,.054,.39],[-4.198,.033,.511,.044,.044,.52]
      ],{x:pocketX,n:12,k:2});
      grid(cloth,0x636853,8,5,(u,v)=>{
        const a=PI*u,t=Math.sin(a);
        return [pocketX-.038*Math.cos(a),.562-.035*v-.006*t,-4.264-.016*t-.003*Math.sin(PI*v),
          u*2,v,v===1?0x434734:0x636853];
      });
      block(webbing,0x292f28,[pocketX,.502,-4.282],[pocketX,.539,-4.285],.022,.009);
      plugs([pocketX,.532,-4.285],[pocketX,.532,-4.29],.006);
      // Quick release and chest strap.
      const strap=[[s*.116,.576,-4.273],[s*.086,.57,-4.274],[s*.042,.556,-4.278],[0,.552,-4.281]];
      strip(webbing,0x998e70,strap,.034,[0,1,0],.0026,13);
      for(const v of [-.014,.014])cable(fabric,0x54553e,strap.map(([x,y,z])=>[x,y+v,z-.002]),.0016,12,5);
    }
    rod(brass,0x86877f,[0,.553,-4.274],[0,.553,-4.296],.032,.032,18,true);
    rod(seals,0x262e2d,[0,.553,-4.296],[0,.553,-4.3],.024,.024,16,true);
    for(let j=0;j<8;j++){
      const a=TAU*j/8,x=Math.sin(a)*.027,y=.553+Math.cos(a)*.027;
      rod(steel,0x4d5451,[x,y,-4.295],[x,y,-4.297],.00194,.00176,7,true);
    }
    rod(brass,0x737972,[0,.553,-4.3],[0,.553,-4.302],.015,.015,21,true);
    block(brass,0xb6b7ad,[0,.537,-4.305],[0,.571,-4.306],.015,.008,.019,.007);
    rod(seals,0x393d32,[-.127,.479,-4.242],[-.127,.494,-4.294],.028,.029,18,true);
    rod(brass,0x999b8f,[-.127,.494,-4.294],[-.127,.505,-4.312],.026,.025,18,true);
  });
  // Liner, temple guards and packed chin strap leave no exposed aperture
  // between the hard shell, opaque mirrored shield and breathing assembly.
  const head=part('pilot head',[0,.782,-4.071+setback],()=>{
    contours(cloth,0x212829,[
      [.742,-4.113,.042,.038,.059,.82],[.76,-4.097,.063,.075,.07,.75],
      [.794,-4.089,.082,.093,.083,.723],[.826,-4.086,.093,.101,.091,.759],
      [.877,-4.079,.098,.112,.1,.8],[.937,-4.076,.101,.118,.092,.85],
      [.977,-4.078,.089,.099,.083,.98],[1.004,-4.078,.047,.063,.061,.97]
    ],(a,t,y)=>.002*Math.sin(y*244+a*3.1),20,2);
    for(const s of sides){
      const pad=[[s*.093,.912,-4.136],[s*.091,.872,-4.134],[s*.092,.827,-4.137],[s*.082,.795,-4.15],[s*.058,.768,-4.152],[s*.013,.756,-4.142]];
      cable(fabric,0x343a35,pad,.012,15,8);
      cable(fabric,0x494f47,pad.map(([x,y,z])=>[x,y-.003,z-.011]),.0015,14,5);
      strip(webbing,0x52544c,[[s*.099,.864,-4.14],[s*.082,.828,-4.165],[s*.068,.8,-4.181],[s*.059,.78,-4.177]],.029,[0,-.33,.95],.0021,12);
    }
    // The ears flare below the temples and the nape sweeps up into the
    // headrest. Use a common section for the crown, liners and ear cups.
    function shellEdge(a){
      const co=Math.cos(a),brow=clamp((co-.42)/.29);
      return .786+.034*clamp(-co)+.179*brow*brow*(3-2*brow);
    }
    function crown(a,y,lift=0){
      const co=Math.cos(a),si=Math.sin(a);
      const cap=Math.sqrt(Math.max(1e-8,1-clamp((y-.921)/.117)**2));
      const ear=Math.exp(-(((y-.851)/.06)**2))*si**4;
      const w=.113*cap+.005*ear+lift;
      const depth=(co>=0?.139:.121)*cap+lift;
      return [pow(si,.921)*w,y,-4.073-pow(co,.949)*depth];
    }
    function shellPoint(a,v,lift=0){
      // Sample more rings near the pole to keep the dome round in silhouette.
      return crown(a,lerp(shellEdge(a),1.038,Math.sin(v*PI*.5)),lift);
    }
    grid(shellFinish,0x9da9aa,72,18,(u,v)=>{
      const a=(u-.5)*TAU;
      return [...shellPoint(a,v),1-u,v,v<.035?0x656e69:0xb9c3c6];
    },false,true);
    // Turn the lower edge back into the neck roll. The visor cutout and
    // temples stay sealed even when viewed through the opposite canopy rail.
    grid(cloth,0x282d29,72,4,(u,v)=>{
      const a=(u-.5)*TAU,[x,y,z]=shellPoint(a,0);
      const inset=(1-v)**1.5;
      return [x*(1-.44*inset),y-.017*Math.sin(PI*v)-.018*inset,
        lerp(z,-4.084,.43*inset),u*7,v*.66,v===1?0x141918:0x323734];
    },false,true);
    const trim=Array.from({length:97},(_,i)=>shellPoint((i/96-.5)*TAU,0,.001));
    cable(seals,0x232729,trim,.0048,96,7);
    for(const s of sides) {
      const seam=Array.from({length:17},(_,i)=>shellPoint(s*2.30,i/26,.001));
      cable(helmet,0x777d7c,seam,.0013,18,5);
      // Pressed ear housing with a rolled, gasketed perimeter. Locate the
      // receiver, recessed plate and fasteners on the same compound curve.
      const cup=(u,v,h)=>crown(s*(1.65+.586*u),.849+.062*v+.004*u,h);
      const lip=[[.001,.009],[.48,.0087],[.79,.008],[.935,.007],[.985,.005],[1,.001],[1.01,-.002]];
      grid(helmet,0x9ca5a5,32,lip.length-1,(u,v)=>{
        const [r,h]=lip[Math.round(v*(lip.length-1))],a=u*TAU;
        return [...cup(r*pow(Math.sin(a),.67),r*pow(Math.cos(a),.67),h),u,v,r>=.985?0x353f3e:0x9ca5a5];
      },s<0,true);
      grid(helmet,0x394442,6,7,(u,v)=>cup(.12+(u-.5)*(.47-.11*v),1.25*v-.61,.0095),s<0);
      grid(helmet,0x65716e,5,6,(u,v)=>cup(.12+(u-.5)*(.35-.1*v),1.09*v-.54,.0104),s<0);
      for(const x of [-.43,.12,.67]){
        plugs(cup(x,-.72,.007),cup(x,-.72,.01),.0035);
        const a=cup(x-.08,.075+.22*x,.0095),b=cup(x+.08,.075+.22*x,.0095);
        rod(helmet,0xc4cdc6,a,b,.002,.002,6);
      }
      // Receiver, articulated bayonet and visor hinge at the temple.
      block(seals,0x161b1e,[s*.12,.87,-4.129],[s*.122,.922,-4.106],.014,.037);
      rod(steel,0x25282b,[s*.109,.899,-4.123],[s*.126,.899,-4.123],.017,.016,16,true);
      plugs([s*.124,.899,-4.123],[s*.132,.899,-4.123],.009);
      block(brass,0x878c86,[s*.116,.864,-4.133],[s*.126,.89,-4.13],.012,.013);
      cable(seals,black,[[s*.115,.891,-4.154],[s*.12,.891,-4.131],[s*.12,.907,-4.111]],.0032,10);
      const rail=Array.from({length:16},(_,i)=>shellPoint(s*1.18,.333+i*.024,.002));
      cable(helmet,0x828b8c,rail,.0019,17,6);
      // Short keeper folds under the shell and returns to the liner.
      cable(seals,0x252b2c,[cup(.47,-.83,.007),[s*.105,.792,-4.034],
        [s*.089,.779,-4.032],[s*.072,.798,-4.043]],.0048,10,6);
    }
    // Cut the bridge out of one doubly curved lens. Curvature depends on
    // actual height so the nose notch cannot kink the reflected horizon.
    const lens=(u,v,offset=0)=>{
      const a=(u-.5)*2,m=Math.abs(a);
      const lower=.81+.046*Math.exp(-a*a*21)+.058*m**3.15;
      const upper=.951-.031*m**2.4;
      const y=lerp(lower,upper,v),bow=((y-.887)/.067)**2,theta=1.438*a;
      const x=(.121-.009*bow)*Math.sin(theta);
      const z=-4.111-(.127-.017*bow)*Math.cos(theta)-offset;
      return [x,y,z];
    };
    grid(visor,0x0c0d0e,52,18,(u,v)=>lens(u,v));
    // Compressible bead behind the lens closes the recess above the mask.
    grid(seals,0x202423,52,3,(u,v)=>{
      const [x,y,z]=lens(u,0),f=1-v;
      return [x*(1-.17*f),y-.009*f,z+.003+.028*f*f];
    });
    for(const b of [0,1]){
      const edge=Array.from({length:51},(_,j)=>lens(j/50,b,.0007));
      cable(seals,b?0x1b2023:0x292f30,edge,b?.0059:.0037,48,7);
    }
    for(const u of [0,1])cable(seals,0x282e2e,Array.from({length:9},(_,j)=>lens(u,j/8)),.0041,10,7);
    // Molded visor shroud over a fine elastomer gasket. Tapered sides meet
    // the hinge housing, with a low-profile central latch and taped crown.
    function cover(u,v,lift=0){
      const [x,y,z]=lens(u,1),a=2*u-1,m=Math.abs(a);
      const h=.046+.011*m,[bx,,bz]=crown(1.475*a,y+.003+h,-.001);
      const sweep=v*(.28+.72*v);
      return [lerp(x,bx,sweep)+lift*a,y+.003+h*v+lift*.64,
        lerp(z-.005,bz,sweep)-lift];
    }
    grid(helmet,0x929d9b,44,9,(u,v)=>[...cover(u,v),u,v]);
    for(const v of [.045,.94])cable(helmet,v<.5?0xb9c0bb:0x464d4e,Array.from({length:39},(_,i)=>cover(i/38,v,.00083)),.0013,38,5);
    grid(helmet,0xd3d4c9,12,6,(u,v)=>cover(.412+.176*u,.115+.718*v,.0011));
    grid(steel,0x434b4a,8,5,(u,v)=>cover(.465+.07*u,.071+.543*v,.0026));
    block(helmet,0x252b2c,[0,.938,-4.231],[0,.968,-4.229],.031,.011,.024,.011);
    block(steel,0x4b4f4f,[0,.945,-4.239],[0,.957,-4.237],.022,.005);
    for(const s of sides){
      plugs([s*.008,.95,-4.236],[s*.008,.95,-4.241],.0028);
      for(const t of [.606,.771,.943]){
        const [x,y,z]=cover(.5+s*t*.5,.462,.002);
        plugs([x,y,z],[x+s*.0022,y+.0015,z-.0019],.0032);
      }
      for(let i=0;i<4;i++){
        const pt=cover(.5+s*(.138+i*.015),.409,.0014);
        block(steel,0x404847,pt,[pt[0],pt[1]+.009,pt[2]+.006],.0025,.0015);
      }
    }
    // Molded silicone face seal. The lower jaw is broader than the bridge;
    // the external skeleton divides two inset panels either side of the nose.
    const mask=[
      [.756,-4.156,.022,.026,.02,.79],[.763,-4.174,.035,.031,.029,.7],
      [.779,-4.182,.05,.047,.035,.675],[.795,-4.182,.055,.055,.039,.77],
      [.812,-4.183,.051,.055,.034,.77],[.824,-4.189,.035,.04,.024,.82],
      [.837,-4.194,.021,.03,.018,.85],[.85,-4.196,.012,.019,.015,.92],
      [.857,-4.195,.003,.01,.009,.96]
    ];
    contours(seals,0x58635c,mask,null,32,3);
    for(const s of sides){
      // Map the reinforcing plates to the flexible silicone shell itself,
      // including its changing curvature near the bridge of the nose.
      const cheek=(u,v,offset)=>{
        const t=lerp(3.17,6.54,v)+.13*Math.sin(u*PI);
        const [y,c,w,f,,e]=station(mask,t/(mask.length-1));
        const a=lerp(.098+.157*v,.97-.192*v,u);
        return [s*(w+offset)*pow(Math.sin(a),e),y,c-(f+offset)*pow(Math.cos(a),e)];
      };
      grid(seals,0x2d3430,7,11,(u,v)=>cheek(u,v,.0012),s<0);
      grid(helmet,0x899587,7,11,(u,v)=>cheek(.041+u*.912,.04+.92*v,.0021+.0007*Math.sin(PI*u)),s<0);
      const frame=[[s*.048,.779,-4.206],[s*.044,.8,-4.221],[s*.033,.82,-4.218],[s*.018,.84,-4.213],[s*.006,.853,-4.208]];
      cable(seals,0x2e3735,frame,.0053,17,9);
      cable(seals,0x555e56,Array.from({length:15},(_,i)=>cheek(.918,i/14,.0026)),.0016,17,6);
      for(let i=0;i<4;i++)cable(steel,0x626d66,[cheek(.39,.17+.085*i,.0029),cheek(.752,.172+.085*i,.0031)],.00081,3,5);
      for(const [u,v] of [[.191,.134],[.655,.71]])plugs(cheek(u,v,.0023),cheek(u,v,.0035),.00176);
      const metalFix=[[s*.12,.855,-4.098],[s*.119,.835,-4.122],[s*.101,.807,-4.148],[s*.082,.78,-4.16]];
      strip(brass,0xaaa8a0,metalFix,.011,[0,.25,.94],.0025,12);
      plugs([s*.119,.842,-4.118],[s*.128,.842,-4.118],.0063);
      // Upper and lower tension straps run from the mask to the bayonet.
      for(const y of [.783,.806]){
        const route=[[s*.036,y,-4.221],[s*.053,y+.004,-4.205],[s*.079,y-.001,-4.166],[s*.098,y+.004,-4.14]];
        strip(webbing,0x373a35,route,.015,[0,1,0],.001,12);
        cable(fabric,0x666557,route.map(([x,h,z])=>[x,h+.005,z]),.0013,13,5);
        block(brass,0x868981,[s*.071,y-.008,-4.179],[s*.071,y+.01,-4.179],.004,.012);
      }
      block(steel,0x3a4140,[s*.089,.775,-4.155],[s*.101,.827,-4.141],.016,.024);
      plugs([s*.097,.789,-4.15],[s*.107,.79,-4.153],.0056);
    }
    cable(seals,0x2e3735,[[0,.851,-4.216],[0,.833,-4.228],[0,.81,-4.241],[0,.794,-4.241]],.0047,16);
    // Oxygen bayonet and exhaust valve. Beveled machined lips and rubber
    // O-rings meet a molded elbow, then a clamp and the corrugated tube.
    turn(seals,0x414945,[-.028,.792,-4.207],[-.045,.782,-4.248],[
      [0,.019],[.28,.024],[.42,.024],[.49,.022],[.69,.02],[.78,.023],[.91,.023],[1,.021],[1,0]
    ],22);
    // The grille, rubber gasket and exhaust screen share one angled plane.
    const valveNormal=point([-.4,-.2,-1]).normalize(),valveRight=point([1,0,-.4]).normalize();
    const valveUp=new V().crossVectors(valveRight,valveNormal).normalize();
    const valve=(x,y,h)=>point([-.046,.781,-4.25]).addScaledVector(valveNormal,h).addScaledVector(valveUp,y).addScaledVector(valveRight,x).toArray();
    turn(steel,0x9aa49e,valve(0,0,-.005),valve(0,0,.002),[[0,.0185],[.72,.0182],[1,.0167],[1,.0147],[.76,.0144],[.76,0]],28);
    rod(seals,0x181d1a,valve(0,0,.0006),valve(0,0,.0013),.0145,.0145,28,true);
    for(let i=-3;i<=3;i++){
      const y=i*.00394,w=Math.sqrt(.0148**2-y*y);
      rod(steel,0x7c8782,valve(-w,y,.00198),valve(w,y,.00198),.00091,.00091,7);
    }
    for(let i=0;i<6;i++){
      const x=Math.sin(i*PI/3)*.0159,y=Math.cos(i*PI/3)*.0159;
      rod(seals,0x393e3b,valve(x,y,.0019),valve(x,y,.00226),.00071,.00068,6,true);
    }
    turn(seals,0x54625a,[.025,.788,-4.207],[.036,.782,-4.244],[
      [0,.019],[.26,.024],[.68,.024],[.77,.022],[.93,.023],[1,.021]
    ],22);
    rod(steel,0x85867e,[.031,.784,-4.226],[.032,.783,-4.23],.024,.024,22);
    ellipsoid(seals,0x636e65,[.036,.781,-4.243],[.022,.022,.022],22,14);
    rod(seals,0x5a645e,[.036,.781,-4.244],[.042,.753,-4.259],.022,.0186,20);
    for(let j=0;j<4;j++) {
      const x=.0255+j*.0063,w=Math.sqrt(.022**2-(x-.036)**2);
      cable(seals,0x737e72,Array.from({length:9},(_,i)=>{
        const a=lerp(-.247,1.21,i/8);
        return [x,.781+Math.sin(a)*w,-4.243-Math.cos(a)*w];
      }),.0011,9,6);
    }
    turn(steel,0x858e89,[.04,.76,-4.256],[.042,.741,-4.259],[
      [0,.018],[.08,.021],[.24,.021],[.32,.019],[.73,.019],[.82,.021],[1,.021],[1,.016]
    ],20);
    rod(helmet,0xcc952e,[.04064,.754,-4.25696],[.04105,.75,-4.25758],.0196,.0196,24);
    for(const s of sides){
      const pin=[s*.02,.811,-4.23];
      plugs(pin,[pin[0],pin[1],pin[2]-.006],.0029);
      const inlet=[[s*.007,.832,-4.224],[s*.014,.821,-4.228],[s*.024,.812,-4.23],[s*.031,.801,-4.231]];
      cable(seals,0x646f6c,inlet,.0019,10,6);
    }
    // External microphone lead secured behind the relief valve.
    cable(seals,0x171d1e,[[-.035,.768,-4.224],[-.049,.75,-4.247],[-.022,.744,-4.264],[.027,.757,-4.269],[.04,.753,-4.257]],.0028,17,6);
    cable(seals,0x191e20,[[-.044,.769,-4.23],[-.074,.752,-4.177],[-.097,.759,-4.119],[-.122,.815,-4.039]],.0037,22);
    cable(fabric,0x24292b,[[0,.763,-4.211],[0,.744,-4.207],[-.006,.736,-4.161],[-.023,.744,-4.121]],.0027,17);
    cable(webbing,0x444941,[[-.097,.777,-4.151],[0,.744,-4.128],[.097,.777,-4.151]],.0095,18);
  });
  stationOffset(0);
  // Flexible corrugated oxygen line. Its first few ribs move rigidly with the
  // mask, then the bend rolls off into the fixed coupling on the survival vest.
  const animateHose=(()=>{
    const curve=new THREE.CatmullRomCurve3([
      [.042,.746,-4.259],[.046,.708,-4.268],[.062,.656,-4.297],[.054,.605,-4.327],
      [.012,.547,-4.345],[-.069,.488,-4.354],[-.11,.489,-4.341],[-.127,.505,-4.309]
    ].map(([x,y,z])=>point([x,y,z+setback])));
    const n=156,k=12;
    const g=new THREE.TubeGeometry(curve,n,1,k),p=g.attributes.position,norm=g.attributes.normal;
    const radial=new V(),colors=[];
    for(let i=0;i<=n;i++){
      const center=curve.getPointAt(i/n),ridge=.5+.5*Math.cos(i*PI*.5);
      const r=.0141+.0036*ridge;
      for(let j=0;j<=k;j++){
        const h=i*(k+1)+j;
        radial.fromBufferAttribute(norm,h);
        p.setXYZ(h,center.x+radial.x*r,center.y+radial.y*r,center.z+radial.z*r);
        colors.push(...rgb(ridge>.9?0x747660:ridge<.1?0x252a25:0x4c5044));
      }
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();g.computeBoundingSphere();g.boundingSphere.radius+=.12;
    const mesh=new THREE.Mesh(g,seals);
    mesh.name='pilot oxygen hose';mesh.castShadow=mesh.receiveShadow=true;pilot.add(mesh);
    const neutral=p.clone(),baseNormal=norm.clone(),v=new V(),moved=new V();
    const falloff=Float32Array.from({length:n+1},(_,i)=>{
      const t=clamp((i/n-.05)*1.226);
      return 1-t*t*(3-2*t);
    });
    p.setUsage(THREE.DynamicDrawUsage);norm.setUsage(THREE.DynamicDrawUsage);
    return ()=>{
      for(let i=0;i<=n&&falloff[i]>0;i++){
        for(let j=0;j<=k;j++){
          const h=i*(k+1)+j;
          v.fromBufferAttribute(neutral,h);
          moved.copy(v).sub(head.position).applyQuaternion(head.quaternion).add(head.position);
          v.lerp(moved,falloff[i]);
          p.setXYZ(h,v.x,v.y,v.z);
          v.fromBufferAttribute(baseNormal,h);
          moved.copy(v).applyQuaternion(head.quaternion);
          v.lerp(moved,falloff[i]).normalize();
          norm.setXYZ(h,v.x,v.y,v.z);
        }
      }
      p.needsUpdate=norm.needsUpdate=true;
    };
  })();
  const arc={from:-PI/2,to:PI/2,n:46,k:4};
  detachable('hood');
  loft(glass,0xa58a62,canopy,arc);
  for(const s of sides) {
    const frame=canopy.map(([z,w,y])=>[s*w,y,z]);
    cable(coat,0x242825,frame,.024,57,10);
    cable(steel,0xa7a695,frame.map(([x,y,z])=>[x+s*.018,y+.008,z]),.008,57,8);
    cable(coat,light,frame.map(([x,y,z])=>[x+s*.016,y-.044,z]),.041,52,12);
    cable(coat,shadow,frame.slice(2,12).map(([x,y,z])=>[x+s*.046,y-.053,z]),.007,42,7);
    for(let j=1;j<=29;j++){
      const [z,x,y]=station(canopy,.119+j*.024);
      ellipsoid(steel,steelLight,[s*(x+.056),y-.036,z],[.004,.007,.008],7,4);
    }
    // Recessed latch plates are indexed with the detachable glazing.
    // Their profiles follow the taper on both sides of the aft bow.
    inspection(()=>{
      const sill=(t,dy,dx)=>{
        const [z,x,y]=station(canopy,t);
        return [s*(x+dx),y+dy,z];
      };
      for(const t of [.311,.411,.516,.642,.756]){
        const panel=(u,v,d)=>sill(t+.027*(v-.5)*(1-.12*Math.abs(2*u-1)**4),-.053+.035*u,d);
        grid(coat,deep,3,5,(u,v)=>panel(u,v,.057),s>0);
        grid(steel,0x838b8e,4,6,(u,v)=>{
          const lip=Math.min(1,4*u,4-4*u,6*v,6-6*v);
          return [...panel(.07+.86*u,.043+.914*v,.058+lip*.004),0,0,lip?0x91989c:0x636a71];
        },s>0);
        for(const k of sides){
          const pin=h=>panel(.5,.5+k*.319,h);
          rod(steel,steelDark,pin(.06),pin(.064),.0047,.0046,8,true);
        }
        rod(steel,0xbdbbb6,panel(.56,.369,.062),panel(.56,.631,.062),.004,.004,8,true);
      }
    });
  }
  // A solid rear bow follows exactly the same station interpolation as
  // the glazing. The inner and outer retainer plates have distinct finishes,
  // with a dark rubber lip and full-depth edge returns between them.
  function bowPos(u,t,lift){
    const [z,w,y,h]=station(canopy,(8+t)/(canopy.length-1));
    const a=(u-.5)*PI;
    return [(w+lift)*Math.sin(a),y+(h+lift)*Math.cos(a),z];
  }
  const bow=(mat,c,a,b,lift,n=4)=>grid(mat,c,48,n,(u,v)=>bowPos(u,lerp(a,b,v),lift),lift<0);
  bow(seals,0x161d20,-.107,1.12,.009,7);
  bow(steel,0x9fa9af,-.025,1.025,.014,7);
  bow(coat,0x737d86,.021,.981,.0152,7);
  bow(seals,0x12181a,-.107,1.12,-.013,7);
  bow(coat,0x393f44,-.017,1.019,-.019,7);
  bow(coat,0x2c3236,.13,.876,-.0207);
  for(const t of [-.107,1.12]){
    grid(seals,0x1b2224,48,2,(u,v)=>bowPos(u,t,lerp(-.013,.009,v)),t>0);
    const c=t<0?-.005:1.012;
    for(const l of [-.019,.014]){
      const trim=Array.from({length:49},(_,i)=>bowPos(i/48,c,l));
      cable(steel,l<0?0x474c52:0xc7c9c5,trim,.0026,49,6);
    }
  }
  for(let i=0;i<23;i++){
    const u=(i+.42)/22.84,t=.51;
    const outside=bowPos(u,t,.014),inside=bowPos(u,t,-.019);
    rod(steel,0x737982,outside,bowPos(u,t,.017),.0074,.0072,10,true);
    rod(steel,0xaeb4b7,inside,bowPos(u,t,-.022),.0059,.005,8,true);
    rod(steel,0x1d2428,bowPos(u,t,-.022),bowPos(u,t,-.023),.0026,.0026,6,true);
  }
  bow(seals,0x161b21,3.96,4.06,.009,2);
  bow(seals,0x1d2022,3.96,4.06,-.009,2);
  detachable(null);
  // Mainplane geometry. Sweep, wing station breaks and control hinges follow
  // the later F-16 planform. Each removable section owns its hardpoints.
  for(const s of sides) {
    const hinge=x=>1.899+(x-1.071)*.167;
    const hingeY=x=>.054-.00643*(x-1.387);
    const hingeAxis=new V(1,-s*.00643,s*.167).normalize();
    const outer=parts[s<0?3:2],inner=parts[s<0?6:5];
    foil(wing,0x8090a0,wingRows.slice(0,2),{s});
    function leadingSeal(rows,rear){
      const place=foil(wing,0x8090a0,rows,{s,rear,m:24,attach:true});
      inspection(()=>{
        for(let i=1;i<rows.length;i++){
          const left=rows[i-1][0],right=rows[i][0];
          const steps=Math.ceil((right-left)/.068);
          const at=(x,d,h)=>{
            const [,front,end]=stationAt(x);
            return place(x,lerp(front,end,.192)+d,1,h);
          };
          grid(coat,shadow,steps,4,(u,v)=>{
            const x=lerp(left,right,u);
            return [...at(x,.019*v-.009,.001+.002*Math.sin(v*PI)),0,0,
              v===.5?0x323e49:v===.75?0x9da8ae:0x65727c];
          },s<0);
          for(let k=0;k<steps;k+=2){
            const x=lerp(left,right,(k+.5)/steps);
            rod(coat,0x647078,at(x,.026,-.002),at(x,.026,.0027),.006,.005,6,true);
          }
        }
      });
    }
    function segment(dest,rows){
      const from=rows[0][0],to=rows.at(-1)[0];
      within(dest,()=>{
        leadingSeal(rows,x=>hinge(x)-.006);
        for(const x of [1.53,1.989,2.41,2.653,2.924,3.287,3.637]){
          if(x<from||x>to)continue;
          const y=hingeY(x),z=hinge(x);
          block(coat,shadow,[s*x,y-.062,z-.106],[s*x,y-.046,z+.042],.072,.048,.036,.025);
          rod(steel,0x596470,[s*(x-.069),y,z-.0115],[s*(x+.069),y,z+.0115],.022,.022,10,true);
        }
      });
      const unit=part('flaperon '+s+' '+from,[s*from,hingeY(from),hinge(from)],()=>{
        const flap=foil(wing,0x84919e,rows,{s,front:x=>hinge(x)+.006,m:10,attach:true});
        for(const x of [1.69,2.231,3.073,3.608]){
          if(x<from||x>to)continue;
          const y=hingeY(x);
          block(coat,grey,[s*x,y-.064,hinge(x)+.02],[s*x,y-.016,2.667],.052,.028,.036,.012);
          inspection(()=>{
            const pos=(u,v,d)=>{
              const span=x+(u-.5)*(.079-.026*v);
              return flap(span,hinge(span)+.018+.111*v,1,d);
            };
            grid(coat,shadow,4,4,(u,v)=>{
              const edge=u===0||v===0||u===1||v===1;
              return [...pos(u,v,edge?.001:.004),0,0,edge?0x5e6a72:0x949ea8];
            },s<0);
            for(const u of [.257,.743])rod(coat,0x495763,pos(u,.34,.002),pos(u,.34,.006),.006,.005,7,true);
          });
        }
        for(const x of [2.17,2.878,3.576]) {
          if(x<from||x>to)continue;
          const y=hingeY(x);
          block(coat,shadow,[s*x,y,2.718],[s*x,y,2.852],.038,.018,.021,.015);
          rod(coat,steelDark,[s*x,y,2.84],[s*x,y,3.02],.0075,.0046,7);
        }
      });
      flaps.push([s,unit,hingeAxis]);breaks.push([dest,unit]);
    }
    segment(inner,wingRows.slice(1,s<0?4:5));
    if(s<0)segment(outer,wingRows.slice(3,5));
    within(outer,()=>leadingSeal(wingRows.slice(4)));
    for(const x of [1.51,1.93,2.51,3.21,3.82,4.12,4.41]){
      const i=wingRows.findIndex(row=>row[0]>=x);
      const a=wingRows[i-1],b=wingRows[i];
      const t=(x-a[0])/(b[0]-a[0]);
      const z=lerp(a[1],b[1],t),y=lerp(a[3],b[3],t);
      const h=lerp(a[4],b[4],t),r=.018+.13*h;
      const chord=lerp(a[2],b[2],t)-z;
      const foot=d=>y-h*(.026+2.56*Math.sqrt(d/chord)*(1-d/chord));
      within(x>(s<0?2.82:3.74)?outer:inner,()=>{
        // Streamlined lower covers hug the local wing underside.
        loft(coat,0x79858f,[
          [z+.034,.008,foot(.034),.006],[z+.071,.024,foot(.071),.016,r*.68,.732],
          [z+.167,.037,foot(.167),.018,r,.632],[z+.221,.031,foot(.221),.014,r*.722,.617],
          [z+.276,.016,foot(.276),.009,.01,.864],[z+.304,.002,foot(.304),.003]
        ],{x:s*x,n:10,k:1});
        rod(coat,0x57616a,[s*x,foot(.158)-r+.002,z+.158],[s*x,foot(.22)-r*.71,z+.22],.007,.004,6);
      });
    }
    // Inner carry-through structure and exposed hydraulic rams at the breaks.
    for(const l of [1.387,s<0?2.82:3.74]){
      const row=wingRows.find(v=>v[0]===l);
      within(l===1.387?group:inner,()=>{
        const a=row[1],b=hinge(l);
        for(let j=0;j<8;j++) {
          const z=lerp(a,b,.16+.095*j);
          rod(steel,j%2?steelDark:0x594d3e,[s*(l-.028),row[3],z],[s*(l+.048+.08*rand()),row[3],z],row[4]*.39,row[4]*.23,9,true);
        }
      });
    }
    // All-moving stabilators have straight trailing edges, clipped corners,
    // pronounced anhedral and a much narrower tip chord than the main wing.
    const angle=x=>-.028-.142*(x-1.055);
    tails.push([s,part('stabilator '+s,[s*1.069,-.035,5.284],owner=>{
      const tail=foil(wing,0x9098a2,[
        [1.071,4.076,6.592,angle(1.071),.068],[1.226,4.229,6.592,angle(1.226),.066],
        [2.43,5.259,6.592,angle(2.43),.044],[2.611,5.42,6.592,angle(2.611),.038],
        [2.9,5.672,6.364,angle(2.9),.031],[2.924,5.706,6.334,angle(2.924),.024]
      ],{s,m:28,attach:true,surface:(face,start,stride)=>{
        if(face<0)return;
        site(6,s,owner,wing,start+stride+9,stride,6,1,new V(.14*s,1,0).normalize(),.026,'stabilator');
        site(8,s,owner,wing,start+stride+16,stride,7,1,new V(.14*s,1,0).normalize(),.018,'stabilator');
      }});
      for(const x of [1.471,2.02,2.531]) {
        const y=angle(x);
        block(coat,shadow,[s*x,y,6.473],[s*x,y,6.621],.044,.019,.023,.016);
        rod(steel,steelDark,[s*x,y,6.612],[s*x,y,6.794],.008,.005,7);
        inspection(()=>{
          grid(coat,grey,4,5,(u,v)=>{
            const span=x+.053*(u-.5),z=6.433+.152*v;
            return [...tail(span,z,1,.001+.004*Math.sin(PI*u)),0,0,u===.5?0x747d82:0x8999a5];
          },s<0);
          for(const z of [6.461,6.517])rod(steel,steelDark,tail(x,z),tail(x,z,1,.007),.006,.005,7,true);
          cylinder(steel,0x9da3a5,s*x,y,6.61,.011,.037,8);
        });
      }
      rod(steel,steelDark,[.935*s,-.035,5.284],[1.182*s,-.035,5.284],.061,.054,16);
    })]);
    // Paired anhedral ventral fins and mounting plates.
    foil(coat,0x89949d,[
      [-1.394,2.89,2.909,s*.758,.009],[-1.335,2.812,3.175,s*.743,.016],
      [-1.16,2.711,3.959,s*.691,.022],[-.58,2.383,3.96,s*.531,.042]
    ],{vert:true});
    block(coat,grey,[s*.537,-.584,2.345],[s*.562,-.59,4.048],.093,.087);
  }

  // Distinctive F-16C fin foot and rear electronics fairing.
  const spine=[
    [1.19,.032,.662,.018],[1.73,.069,.653,.114,.07,.8],[2.42,.09,.645,.237,.073,.82],
    [3.172,.149,.621,.395,.101,.69],[3.658,.161,.624,.481,.081,.544],
    [4.48,.15,.632,.511,.076,.545],[5.501,.143,.688,.463,.107,.513],
    [5.833,.13,.704,.449,.091,.545],[5.945,.112,.746,.337,.061,.518],
    [5.961,.04,.749,.313,.045,.458]
  ];
  const finBase=loft(casing,0x919ea9,spine,{n:34,k:3,skin:true,attach:true});
  block(coat,shadow,[0,.894,5.948],[0,.894,5.965],.228,.399,.193,.364);
  for(const s of sides){
    block(coat,shadow,[s*.151,.863,3.613],[s*.149,.873,4.908],.02,.085);
    block(coat,0xc5c4ab,[s*.163,.863,3.641],[s*.16,.873,4.863],.012,.046);
    for(let i=0;i<3;i++)grid(coat,deep,12,1,(u,v)=>
      finBase(s*(.414+1.09*u),4.206+i*.479+.012*v,.0024),s<0);
    for(let i=0;i<9;i++)grid(coat,shadow,7,3,(u,v)=>
      finBase(s*(.632+.657*u),5.237+.038*i+.056*u+.018*v,.003+.005*Math.sin(v*PI)),s<0);
    for(let i=0;i<4;i++){
      const z=5.114+.138*i;
      rod(steel,steelLight,finBase(s*1.479,z,-.008),finBase(s*1.479,z,.006),.011,.01,8,true);
    }
    block(coat,0x525b63,[s*.067,.668,5.632],[s*.067,.689,5.96],.05,.056);
  }
  cylinder(steel,steelDark,0,.871,5.86,.115,.115,24);
  cylinder(coat,deep,0,.871,5.974,.085,.021,22);
  cylinder(steel,steelLight,0,.871,5.995,.049,.029,18);
  const vtail=[
    [1.067,3.182,5.759,0,.108],[1.177,3.334,5.885,0,.106],[1.369,3.546,5.987,0,.098],
    [2.535,4.838,6.452,0,.069],[3.108,5.509,6.904,0,.039],[3.245,5.69,6.987,0,.035]
  ];
  const rudderAt=h=>4.999+(h-1.177)*.662;
  within(parts[4],()=>{
    foil(fin,0xa1abb4,vtail.slice(0,2),{vert:true,m:24});
    foil(fin,0xa1abb4,vtail.slice(1,5),{vert:true,rear:h=>rudderAt(h)-.007,m:22,
      surface:(s,start,stride)=>{
        site(14,s,parts[4],fin,start+stride+6,stride,7,1,new V(s,0,0),.029,'vertical tail');
        site(16,s,parts[4],fin,start+2*stride+11,stride,8,1,new V(s,0,0),.021,'vertical tail');
      }});
    foil(fin,0xa1abb4,vtail.slice(4),{vert:true,m:22});
    for(const s of sides){
      rod(steel,steelLight,[s*.029,3.076,5.468],[s*.039,3.11,5.97],.012,.022,12);
      rod(coat,grey,[s*.039,3.11,5.97],[s*.028,3.114,6.4],.022,.013,12);
      block(coat,shadow,[s*.041,2.831,5.223],[s*.046,2.842,5.873],.009,.034);
    }
    loft(coat,grey,[
      [5.651,.012,3.228,.015],[5.726,.052,3.227,.071],[5.802,.056,3.231,.082],
      [6.863,.054,3.231,.082],[7.023,.052,3.23,.076],[7.076,.045,3.222,.068]
    ],{n:18,k:2});
    cylinder(steel,steelDark,0,3.216,7.038,.048,.052);
    cylinder(coat,0x9e3035,0,3.216,7.079,.037,.019);
    cylinder(steel,steelLight,0,3.111,6.893,.039,.182);
  });
  const rudder=part('rudder',[0,1.177,rudderAt(1.177)],()=>{
    const panel=foil(fin,0xa1acb9,vtail.slice(1,5),{vert:true,front:h=>rudderAt(h)+.008,m:12,attach:true});
    for(const [h,z] of [[1.387,5.994],[2.03,6.245],[2.624,6.519]]){
      rod(steel,steelDark,[0,h,z-.032],[0,h,z+.155],.007,.005,7);
      inspection(()=>{
        for(const s of sides){
          grid(steel,steelDark,4,6,(u,v)=>{
            const y=h+.084*(u-.5)*(.95-.42*v);
            return [...panel(y,rudderAt(y)+.012+.112*v,s,.001+.003*Math.sin(PI*u)),0,0,
              v===0||v===1?0x697179:0x929da6];
          },s>0);
          for(const d of [.033,.096]){
            const at=lift=>panel(h,rudderAt(h)+d,s,lift);
            rod(steel,steelDark,at(.002),at(.006),.006,.005,6,true);
          }
        }
      });
    }
  });
  const rudderAxis=new V(0,1,.662).normalize();
  block(coat,shadow,[0,.705,1.065],[0,.702,1.268],.052,.021,.042,.023);
  block(coat,light,[0,.654,1.116],[0,1.034,1.368],.024,.147,.013,.081);
  block(coat,grey,[0,-.94,.884],[0,-1.19,1.01],.018,.118,.018,.094);
  block(coat,grey,[0,-.851,2.164],[0,-1.112,2.236],.018,.135,.018,.078);

  const caseLength=2.882;
  const storeFinish=paint(1536,384,0,-PI,caseLength,TAU,({ctx,line,circle,patch,label,random})=>{
    // Match the barrel length so each stencilled index aligns with its collar.
    ctx.scale(1,1/.089);
    const h=PI*.089;
    for(let i=0;i<4;i++){
      const a=h*(i*.5-.75);
      for(const [z,end] of [[.237,.647],[2.313,2.862]]){
        const shade=ctx.createLinearGradient(0,a-.048,0,a+.048);
        shade.addColorStop(0,'rgba(26,32,39,0)');
        shade.addColorStop(.5,'rgba(20,25,29,.68)');
        shade.addColorStop(1,'rgba(26,32,39,0)');
        ctx.fillStyle=shade;ctx.fillRect(z,a-.048,end-z,.096);
        for(const edge of sides)for(let j=0;j<5;j++){
          const x=lerp(z+.023,end-.023,j/4),y=a+.026*edge;
          circle(x,y,.0041,'#6b7178');circle(x+.001,y+.001,.0028,'#e5e7e7');
        }
      }
    }
    for(const z of [.061,.117,.343,.559,.633,1.317,1.402,1.622,1.978,2.126,2.354,2.82,2.863]){
      line([[z-.002,-h],[z-.002,h]],'#878983',.004);
      line([[z+.003,-h],[z+.003,h]],'#f4f3f1',.003);
      if(z===.117||z===.633||z===2.354||z===2.82){
        for(let j=0;j<18;j++)circle(z-.008,h*(j/9-1),.0027,'#616566');
      }
    }
    for(const sign of sides){
      ctx.save();ctx.translate(0,h*sign*.5);ctx.scale(-sign,sign);
      if(sign>0)ctx.translate(-caseLength,0);
      // The range number and caution arrows read upright from either side.
      const at=z=>sign<0?z:caseLength-z;
      const x=at(.858)-.014;
      label('07',at(.471),0,.096,'#3f4a50',.118);
      label('INERT',at(.471),.046,.016,'#59656b',.076);
      for(const z of [.706,1.717,2.276]){
        const p=at(z);
        line([[p-.016,-.043],[p+.017,-.043],[p+.017,.043],[p-.016,.043]],'#8b9197',.0028,true);
        for(const k of sides){
          line([[p-.01,.032*k],[p,.021*k],[p+.01,.032*k]],'#48525b',.004);
        }
        ctx.fillStyle='#aa4d3a';ctx.fillRect(p-.007,-.009,.014,.018);
      }
      const b=at(1.837);
      label('DO NOT CLAMP',b,-.024,.016,'#525b61',.131);
      for(let i=0;i<24;i++){
        const u=b-.052+i*.0045;
        line([[u,-.007],[u,.014]],'#515a5e',i%5===0?.004:i%2?.0016:.0024);
      }
      label('83  07  204',b,.028,.013,'#475059',.112);
      patch([[x-.064,-.037],[x+.088,-.037],[x+.088,.024],[x-.064,.024]],'#b8bbb7');
      label('CATM   0837',x+.014,-.021,.019,'#4d5757',.137);
      label('CAPTIVE TRAINING',x+.014,-.001,.011,'#5f6461',.134);
      for(let j=0;j<3;j++)line([[x-.057,.01+.0045*j],[x+.063,.01+.0045*j]],'#78817e',.0013);
      for(const z of [.184,1.534,2.539]){
        const a=at(z);
        label('NO LIFT',a,-.006,.016,'#4e5355',.081);
        line([[a-.026,.01],[a+.026,.01]],'#545358',.0019);
      }
      ctx.restore();
      for(const z of [1.121,2.187]){
        circle(z,sign*h*.41,.026,'#888e8f');circle(z,sign*h*.41,.022,'#c2c8cb');
        circle(z,sign*h*.41,.009,'#656867');circle(z,sign*h*.41,.006,'#b0b5b4');
        for(let j=0;j<6;j++){
          const a=j*PI/3;
          circle(z+.017*Math.cos(a),sign*h*.41+.017*Math.sin(a),.0027,'#454b50');
        }
      }
    }
    for(let i=0;i<156;i++){
      const z=random()*2.841,q=(random()*2-1)*h;
      line([[z,q],[z+.16*random(),q-.001]],'rgba(50,55,56,.17)',.001+random()*.0024);
    }
  });
  const captive=paintMat('captive training store',.197,.453,storeFinish,{bumpMap:storeFinish,bumpScale:.00038});
  const missiles=[];
  // Wingtip launcher rails, captive finned stores and 370-gallon tanks
  for(const s of sides) {
    const tipGroup=parts[s<0?3:2];
    within(tipGroup,()=>{
      const railX=s*4.716;
      const railPoint=loft(coat,0x8999a7,[
        [.031,0,.029,0],[.035,.01,.029,.007], [.089,.038,.029,.022,.02,.77],[.213,.073,.03,.052,.05,.637],
        [.34,.081,.03,.062,.06,.498],[.596,.082,.03,.063,.061,.41],
        [2.665,.08,.03,.058,.056,.429],[2.809,.078,.03,.054,.052,.512],
        [2.916,.064,.03,.044,.046,.645],[2.929,.002,.03,.003]
      ],{x:railX,n:18,k:2,attach:true});
      block(coat,0x30383f,[s*4.79,.026,.311],[s*4.79,.028,2.791],.046,.054,.052,.049);
      for(const k of sides){
        rod(steel,0x747d80,[s*4.807,.03+k*.023,.34],[s*4.807,.03+k*.022,2.799],.007,.007,8);
        rod(steel,0x68747a,[s*4.723,.028+k*.059,.294],[s*4.723,.028+k*.055,2.804],.005,.005,7);
        // Wear strips and recessed catches stay on the empty launcher.
        for(const z of [.676,1.421,2.323]){
          const y=.028+k*.032;
          block(steel,steelDark,[s*4.792,y,z-.067],[s*4.792,y,z+.067],.031,.013);
          block(steel,steelLight,[s*4.805,y,z-.044],[s*4.805,y,z+.044],.012,.014);
        }
      }
      for(const z of [.32,.557,1.301,2.379,2.591,2.782]){
        // Straps wrap the curved launcher even where its aft end tapers.
        grid(coat,0x4b565d,8,4,(u,v)=>railPoint((u-.5)*1.25,z+.015*v,
          Math.min(1,8*u,8*(1-u),4*v,4*(1-v))*.0038-.0008));
        for(const k of sides){
          rod(steel,steelDark,railPoint(k*.286,z+.026,-.004),railPoint(k*.286,z+.026,.003),.007,.006,7,true);
        }
      }
      rod(steel,0x788387,[railX,.028,2.901],[railX,.028,2.934],.033,.03,12,true);
      rod(coat,0x414c53,[railX,.028,2.932],[railX,.028,2.936],.019,.019,10,true);
    });
    // Leave the launcher behind on release. Mounted rounds still travel with
    // their individual wing sections during a structural failure.
    const missile=part(s>0?'right wingtip missile':'left wingtip missile',[s*4.901,.028,1.13],()=>{
      const X=s*4.901,Y=.028;
      // Ivory ceramic cap, titanium collars and stencilled training bands.
      loft(coat,0xeeeeea,[
        [-.659,.001,Y,.001],[-.648,.014,Y,.014],[-.589,.035,Y,.035],[-.484,.056,Y,.056],
        [-.37,.071,Y,.071],[-.271,.081,Y,.081],[-.169,.087,Y,.087],[-.13,.087,Y,.087]
      ],{x:X,n:28,k:2});
      const collar=[
        [-.137,.086,0x3c4247],[-.134,.089,0x34393d],[-.106,.089,0x41494f],
        [-.103,.09,0xb9b8ad],[-.093,.09,0xcfccc1],[-.09,.088,0x706e69],
        [-.081,.088,0x9c9992],[-.014,.088,0xb7b6af],[0,.089,0x80837f]
      ];
      grid(steel,steelLight,28,collar.length-1,(u,v)=>{
        const [z,r,c]=collar[Math.round(v*(collar.length-1))];
        return [X+r*Math.sin(u*TAU),Y+r*Math.cos(u*TAU),z,0,0,c];
      },false,true);
      loft(captive,0xb6c1c7,[[0,.089,Y,.089],[caseLength,.089,Y,.089]],{x:X,n:28,k:1,skin:true});
      for(const [z,w,c] of [[0,.014,0x45484a],[.021,.052,0xedaf29],[.091,.007,0x45484a],[.241,.011,shadow],[.642,.013,0x6a7379],[1.342,.038,0x8c5141],[1.398,.009,0x666d73],[1.962,.042,0x8f5140],[2.119,.008,0x797e83],[2.823,.011,0x555f68]]){
        // Match the casing facets and omit the buried disks.
        rod(coat,c,[X,Y,z],[X,Y,z+w],.0908,.0908,28);
      }
      // Low cable fairing on the belly. A tapered nose, aft ramp and three clips.
      block(coat,shadow,[X,Y-.087,.611],[X,Y-.093,.756],.016,.004,.031,.011);
      block(coat,0x919b9e,[X,Y-.093,.756],[X,Y-.093,2.24],.031,.011);
      block(coat,shadow,[X,Y-.093,2.24],[X,Y-.087,2.433],.031,.011,.019,.004);
      for(const z of [.831,1.638,2.081])block(steel,steelLight,[X,Y-.094,z],[X,Y-.094,z+.019],.036,.014);
      turn(steel,steelDark,[X,Y,2.865],[X,Y,2.939],[[0,.087],[0,.091],[.39,.091],[.82,.083],[1,.077],[1,.065],[.89,.057],[.59,.055]],28);
      cylinder(coat,black,X,Y,2.907,.062,.016,20);
      for(const a of [.25,.75,1.25,1.75]){
        const sn=Math.sin(a*PI),cs=Math.cos(a*PI);
        const finPoint=(z,r,t)=>[X+r*sn+t*cs,Y+r*cs-t*sn,z];
        // Cruciform fins have closed trailing edges, swept bevels, a thicker
        // chord at the root and a recessed movable-fin mounting flange.
        for(const [z,q,r,p,h] of [[.261,.48,.561,.627,.237],[2.337,2.682,2.823,2.856,.282]]){
          const rear=z>2;
          const stations=[0,.175,.78,.82,.938,.96,1];
          const tones=rear?[steelDark,0x565e65,0x66717b,0xb9c1c3,0xd0d2c9,0x975345,0x894538]
            :[steelDark,0x697481,0x697481,0xdaa341,0xe6b24e,0x42474b,0x373f47];
          const skin=(u,j,k)=>{
            const v=stations[j],t=.5-.5*Math.cos(u*PI),rad=lerp(.081,h,v);
            const width=lerp(.0105,.0049,v)*Math.min(1,.12+Math.sin(t*PI)**.63*1.16);
            return [...finPoint(lerp(lerp(z,q,v),lerp(p,r,v),t),rad,k*width),0,0,
              u===0?steelLight:u===1?steelDark:tones[j]];
          };
          const n=stations.length-1;
          for(const k of sides)grid(coat,grey,8,n,(u,v)=>skin(u,Math.round(v*n),k),k<0);
          grid(coat,shadow,8,1,(u,v)=>skin(u,n,v*2-1),true);
          for(const edge of [0,1])grid(coat,grey,n,1,(u,v)=>skin(edge,Math.round(u*n),v*2-1),edge===1);
          rod(coat,0x646d76,finPoint(z-.024,.085,0),finPoint(p+.002,.086,0),.012,.009,7);
          rod(steel,0xbfc0bd,finPoint(z+.007,.087,0),finPoint(q,.999*h,0),.0031,.0023,5);
          const pivot=p-(rear?.122:.098);
          rod(steel,steelDark,finPoint(pivot,.092,-.014),finPoint(pivot,.092,.014),.018,.018,9,true);
          if(rear){
            // Rolleron with a serrated rim and a stepped captive hub, visible on both faces.
            const rim=[[.02,.003,0x282f34],[.018,.007,0x90969a],[.012,.008,0xa9b4b6],
              [.009,.007,0x494e50],[.005,.011,0xb9b3a4],[0,.011,0x76726b]];
            for(const k of sides)grid(steel,steelLight,16,rim.length-1,(u,v)=>{
              const [radius,d,c]=rim[Math.round(v*(rim.length-1))];
              const tooth=v<=.2&&Math.round(u*16)%2;
              const w=radius-(tooth?.003:0),a=u*TAU;
              return [...finPoint(2.801+w*Math.cos(a),.261+w*Math.sin(a),d*k),0,0,tooth?steelDark:c];
            },k<0,true);
          }
        }
      }
    });
    missiles[s>0?0:1]=missile;
    breaks.push([tipGroup,missile]);
    const x=s*2.158,y=-.669;
    const inner=parts[s<0?6:5];
    within(inner,()=>{
      // Swept, faired tank rack with recessed sway braces and conduit covers.
      const rackPoint=loft(casing,0x9da9b1,[
        [-.688,.006,-.266,.01],[-.571,.047,-.224,.089,.063,.795],
        [-.399,.075,-.173,.164,.142,.62],[-.157,.097,-.146,.191,.172,.491],
        [1.173,.095,-.146,.175,.174,.513],[1.506,.082,-.172,.153,.136,.635],
        [1.725,.044,-.196,.109,.072,.739],[1.891,.009,-.204,.028]
      ],{n:18,k:2,x,skin:true,attach:true});
      block(coat,shadow,[x,-.287,-.561],[x,-.309,1.469],.177,.067,.168,.089);
      for (const side of sides){
        // Twin conduits follow the pylon taper, passing under pressed clamps.
        const route=[-.354,-.281,-.119,.313,.592,1.027,1.189,1.282];
        for(const angle of [1.289,1.416]){
          let last;
          for(const z of route){
            const p=rackPoint(angle*side,z,z===route[0]||z===route.at(-1)?-.005:.004);
            if(last)rod(steel,angle<1.4?0x474c50:0x727b7e,last,p,.005,.005,6);
            last=p;
          }
        }
        for(const z of [-.164,.254,.843,1.151]){
          const band=a=>rackPoint(a*side,z,.008);
          block(metal,steelLight,band(1.226),band(1.497),.016,.012);
        }
        rod(steel,0x777e80,[x+side*.079,-.156,-.341],[x+side*.095,-.163,1.443],.024,.019,9);
        for(const z of [-.383,.254,.949,1.248]){
          rod(steel,0x5b5c5b,[x+side*.062,-.234,z],[x+side*.112,-.325,z+.052],.03,.024,9,true);
          rod(metal,0x7c817c,[x+side*.112,-.325,z+.052],[x+side*.142,-.341,z+.067],.027,.028,9,true);
          const pin=d=>[x+side*d,-.25,z+.008];
          rod(metal,steelLight,pin(.078),pin(.105),.016,.015,6,true);
          rod(steel,steelDark,pin(.104),pin(.109),.006,.006,6,true);
        }
        for(let k=0;k<3;k++){
          const z=-.298+.623*k;
          block(coat,0x626b72,[x+.095*side,-.221,z],[x+.097*side,-.067,z+.052],.011,.037);
        }
      }
      block(steel,0x313940,[x,-.321,-.463],[x,-.352,1.431],.067,.006);
      for(const z of [-.12,.617,1.119]){
        const y=-.321-.0164*(z+.463);
        block(metal,0xb2ada4,[x,y,z-.054],[x,y,z+.054],.046,.011);
        block(coat,deep,[x,y-.005,z-.042],[x,y-.005,z+.042],.019,.004);
      }
    });
    within(parts[s<0?0:1],()=>{
      const tank=[
        [-2.710,.001,y,.001],[-2.663,.077,y,.077],[-2.45,.171,y,.171],[-2.098,.269,y,.269],
        [-1.612,.338,y,.338],[-.902,.359,y,.359],[.061,.362,y,.362],[1.048,.351,y,.351],
        [1.756,.294,y,.294],[2.263,.202,y,.202],[2.803,.084,y,.084],[3.04,.05,y,.05],[3.057,.003,y,.003]
      ];
      const tankPoint=loft(casing,0x99a5b1,tank,{x,n:36,k:4,skin:true,attach:true});
      for (const [i,w] of [[2,.173],[5,.361],[6,.364],[7,.353],[10,.086]]) {
        const z=tank[i][0];
        rod(coat,0x56626f,[x,y,z-.007],[x,y,z+.007],w,w,36);
      }
      for (const t of sides) {
        // Rolled leading edges and a closed, tapered tail. Mirror the winding
        // with the span so both upper skins remain visible from above.
        const chord=[0,.063,.116,.668,.749,.792,.943,1];
        const thickness=[.001,.007,.011,.009,.007,.009,.004,.001];
        function vane(u,i,face){
          const span=lerp(.023,.388,u),z=lerp(lerp(2.24,2.72,u),lerp(2.907,2.883,u),chord[i]);
          const tint=i===0?steelLight:i===4||i===7?shadow:u===1?0xb5bdc1:grey;
          return [x+t*span,y-.49*span+face*thickness[i]*(1-.61*u),z,0,0,tint];
        }
        const n=chord.length-1;
        for(const face of sides)grid(coat,grey,4,n,(u,v)=>vane(u,Math.round(n*v),face),t!==face);
        grid(coat,grey,n,1,(u,v)=>vane(1,Math.round(n*u),2*v-1),t<0);
        for(const edge of [0,1])grid(coat,grey,4,1,(u,v)=>vane(u,edge*n,2*v-1),edge?t>0:t<0);
        rod(coat,grey,[x+t*.023,y-.01,2.24],[x+t*.388,y-.19,2.72],.017,.009);
        rod(coat,shadow,[x+t*.079,y-.03,2.847],[x+t*.183,y-.085,2.661],.016,.007,7);
      }
      {
        // Shoulder, recessed fuel cap and folding latch share the tank's batch
        // so they stay attached both on jettison and on the stretched tank.
        const seat=(d,u=0,v=0)=>[x+s*d,y+u,-.746+v];
        turn(coat,shadow,seat(.34),seat(.37),[[0,.085],[.74,.087],[.82,.08],[.82,.06],[.63,.056]],24);
        turn(coat,0xbcc4c7,seat(.357),seat(.369),[[0,.055],[.83,.055],[1,.048],[1,.036],[.6,.033],[.6,0]],20);
        for(let i=0;i<8;i++){
          const u=.071*Math.sin(i*PI/4),v=.071*Math.cos(i*PI/4);
          rod(coat,steelLight,seat(.364,u,v),seat(.367,u,v),.006,.005,6,true);
        }
        block(coat,steelDark,seat(.367,0,-.031),seat(.367,0,.031),.009,.016);
        block(coat,0xbb6041,seat(.365,0,.056),seat(.365,0,.086),.004,.009);
        const angle=s*1.94;
        grid(coat,shadow,12,6,(u,v)=>{
          const inset=Math.min(1,12*u,12*(1-u),6*v,6*(1-v));
          const a=angle+.394*(u-.5)*(1-.17*Math.pow(2*v-1,8));
          const p=tankPoint(a,.317+.284*v,.002+.004*inset);
          return [...p,0,0,inset?0x8896a0:0x354451];
        });
        for(const side of sides)for(const z of [.36,.556]){
          const a=angle+.144*side;
          rod(coat,steelDark,tankPoint(a,z,.004),tankPoint(a,z,.009),.008,.007,6,true);
        }
      }
    });
    // Outboard LAU-style rail, sway braces, safety fittings and cabling.
    within(s<0?parts[3]:inner,()=>{
      const lx=3.51*s;
      loft(casing,0x99a6ad,[
        [.653,.019,.011,.012],[.778,.046,-.018,.044,.051,.76],
        [1.066,.078,-.089,.111,.128,.595],[1.317,.077,-.106,.14,.123,.529],
        [1.948,.062,-.102,.115,.109,.643],[2.306,.042,-.062,.098,.07,.697],[2.445,.002,-.023,.01]
      ],{n:16,k:2,x:lx,skin:true});
      block(coat,grey,[lx,-.213,.234],[lx,-.216,2.741],.121,.077,.113,.073);
      block(coat,grey,[lx,-.219,.108],[lx,-.213,.255],.072,.026,.124,.076);
      block(coat,deep,[lx,-.254,.268],[lx,-.254,2.754],.084,.02,.074,.019);
      block(steel,0x909496,[lx,-.209,2.73],[lx,-.211,2.835],.119,.066,.086,.047);
      for(const side of sides){
        rod(steel,steelLight,[lx+side*.047,-.26,.234],[lx+side*.047,-.261,2.75],.008,.008,8);
        for(const z of [.424,.832,1.156,1.456,1.841,2.283,2.535]) {
          rod(coat,shadow,[lx+side*.055,-.217,z],[lx+side*.065,-.21,z],.018,.016,8,true);
          rod(metal,steelLight,[lx+side*.065,-.21,z],[lx+side*.069,-.21,z],.009,.009,8,true);
        }
        for(const z of [1.099,1.915])rod(steel,0x59646c,[lx+side*.074,-.089,z],[lx+side*.043,-.197,z+.07],.017,.022,8);
      }
      for(const z of [.71,1.69,2.124])block(steel,steelDark,[lx,-.251,z],[lx,-.256,z+.041],.109,.047);
      for(const z of [.383,1.213,2.472]){
        block(steel,steelLight,[lx,-.264,z-.073],[lx,-.264,z+.073],.058,.006);
        block(coat,deep,[lx,-.267,z-.061],[lx,-.267,z+.061],.034,.003);
      }
    });
  }

  // Exhaust petals and overlapping ceramic liner. Every leaf has a wide
  // envelope, narrow exposed tongue, machined edge and lapped backing strip.
  const yNozzle=-.055;
  for (const [z,r,q,l,c] of [
    [5.174,.662,.654,.043,0x30343d],[5.217,.654,.647,.177,0x707178],[5.394,.647,.653,.033,0x3b3e41],
    [5.427,.656,.649,.062,0x939395],[5.489,.649,.646,.026,0x2d2a28],[5.515,.646,.624,.092,0x686772],
    [5.607,.624,.615,.052,0x45474a]
  ])rod(steel,c,[0,yNozzle,z],[0,yNozzle,z+l],r,q,72);
  for(let i=0;i<42;i++){
    const a=i*TAU/42;
    const x=Math.sin(a),y=Math.cos(a);
    rod(steel,steelDark,[x*.645,yNozzle+y*.645,5.343],[x*.655,yNozzle+y*.655,5.343],.015,.015,7,true);
    rod(metal,steelLight,[x*.653,yNozzle+y*.653,5.343],[x*.66,yNozzle+y*.66,5.343],.009,.009,6,true);
  }
  const alloyMap=paint(512,512,0,0,512,512,({ctx,random,line,circle,patch})=>{
    const temper=ctx.createLinearGradient(0,0,0,512);
    for(const [t,c] of [[0,'#9c9899'],[.1,'#cfcdca'],[.22,'#eeede9'],[.42,'#d0d3d4'],[.49,'#c2c0c5'],[.533,'#c3b8ae'],[.543,'#888085'],[.552,'#a7a7b5'],[.62,'#b9bdc4'],[.84,'#a39997'],[1,'#c0b8a7']])temper.addColorStop(t,c);
    ctx.fillStyle=temper;ctx.fillRect(0,0,512,512);
    // Uneven oxide bands on the exhaust end. Slight runout in the
    // polishing marks keeps the machined edge distinct from the centre.
    for(const [end,color] of [[478,'rgba(81,73,103,.27)'],[442,'rgba(130,99,61,.27)'],
      [407,'rgba(64,75,104,.32)'],[379,'rgba(102,85,94,.24)'],[346,'rgba(86,111,142,.19)']]){
      const edge=Array.from({length:33},(_,i)=>[16*i,end-18*Math.cos(i*.19)+4*Math.sin(i*.39)+2*random()]);
      patch([...edge,[512,end+67],[0,end+67]],color);
    }
    for(const sign of sides){
      const x=256+162*sign;
      line([[x,105],[x,224],[x-22*sign,263]],'rgba(61,55,58,.23)',11);
      line([[x-6*sign,105],[x-6*sign,224],[x-27*sign,263]],'rgba(247,230,211,.37)',5);
      for(let i=0;i<8;i++){
        const y=85+44*i;
        line([[x+32*sign,y],[x+57*sign,y-8]],'rgba(68,59,56,.34)',1.7);
      }
    }
    for(let j=0;j<730;j++){
      const x=random()*512,y=random()*512;
      line([[x,y],[x+random()*6-2,y+random()*153]],'rgba(54,51,50,'+(.036+random()*.109)+')',1+random()*2.87);
      if(j%3===0)line([[x+1,y],[x+1,y+random()*95]],'rgba(233,232,227,.32)',.9);
    }
    for(const y of [45,277,389]){
      line([[0,y],[512,y]],'rgba(57,55,54,.27)',3.3);
      line([[0,y+3],[512,y+3]],'rgba(243,244,241,.62)',1.6);
    }
    for(const x of [13,499]){
      line([[x,0],[x,512]],'#b4afa8',3);
      for(let y=67;y<=415;y+=74){
        circle(x,y,5.2,'#676869');circle(x,y,3.6,'#a7a39c');
      }
    }
    // The hot end of the leaf narrows into a polished tongue. Under
    // the rubbing tracks, a blue temper line follows the rolled edge.
    for(const s of sides){
      const run=(x,y)=>[256+s*x,y];
      const track=[run(188,212),run(190,267),run(159,322),run(145,441),run(117,484)];
      line(track,'rgba(61,49,56,.29)',23);
      line(track,'rgba(232,222,195,.56)',11);
      line(track,'rgba(242,244,239,.71)',2.1);
      const stain=Array.from({length:17},(_,i)=>run(i*16,422+17*Math.cos(.24*i)+random()*3));
      line(stain,'rgba(50,57,101,.34)',15);
      line(stain,'rgba(158,106,63,.49)',4);
      for(let i=0;i<15;i++){
        const x=14+15*i,y=462-9*Math.cos(i*.68);
        line([run(x-7,y),run(x,y-3),run(x+7,y)],'rgba(36,28,31,.42)',4);
        line([run(x-5,y+2),run(x+4,y)],'rgba(249,238,213,.68)',2);
      }
    }
    line([[0,480],[512,480]],'rgba(250,236,213,.65)',7);
    const ash=ctx.createLinearGradient(0,0,512,0);
    ash.addColorStop(0,'rgba(44,42,40,.46)');ash.addColorStop(.18,'rgba(55,48,39,.0)');
    ash.addColorStop(.815,'rgba(55,48,39,.0)');ash.addColorStop(1,'rgba(44,42,40,.44)');
    ctx.fillStyle=ash;ctx.fillRect(0,0,512,512);
  });
  const petals=paintMat('heat-stained titanium',.68,.347,alloyMap,{bumpMap:alloyMap,bumpScale:.127,envMapIntensity:1.38});
  petals.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      #ifdef USE_MAP
        float oxide=clamp(1.-1.65*sampledDiffuseColor.g,0.,1.);
        float polish=smoothstep(.39,.49,abs(vMapUv.x-.5));
        roughnessFactor+=.19*oxide-.054*polish;
      #endif
    `);
  };
  const nozzle=part('variable nozzle',[0,yNozzle,5.64],()=>{
    turn(coat,0x111317,[0,yNozzle,5.405],[0,yNozzle,6.374],[[0,.57],[.39,.497],[.98,.447],[1,.431]],56,true);
    const N=16;
    for(let j=0;j<N;j++){
      const angle=j*TAU/N;
      const radial=(r,t,z)=>[Math.sin(angle+t*TAU/N)*r,yNozzle+Math.cos(angle+t*TAU/N)*r,z];
      const panel=(profile,mat,invert=false,shift=0,n=8)=>{
        grid(mat,white,n,profile.length-1,(u,v)=>{
          const [z,r,w,c]=profile[Math.round(v*(profile.length-1))];
          const dx=(u-.5)*w,off=Math.abs(2*u-1);
          return [...radial(r-.0065*off*off,shift+dx,z),u,1-v,c];
        },invert);
      };
      const c=[0xdadce1,0xe1deda,0xe6e5e2,0xbebdc0,0xd7d9dd][Math.floor(rand()*5)];
      panel([[5.535,.628,1.01,0x323641],[5.752,.589,1.023,0x514e50],[6.121,.498,1.032,0x3d3b42],
        [6.315,.458,1.03,0x4c4950],[6.348,.447,1.033,0x2c2b30],[6.352,.424,1.012,0x363335]],steel,false,.5);
      const leaf=[[5.521,.637,.963,0x4c4843],[5.543,.638,.948,c],[5.592,.632,.916,0xc3c3c1],
        [5.946,.566,.845,c],[6.131,.524,.759,0xb8b6b8],[6.206,.497,.721,0xbcbbba],
        [6.246,.482,.729,0x9a97a0],[6.251,.48,.571,0x979194],[6.358,.47,.571,0xb3aaa2],
        [maxR,.463,.566,0xb0a598],[maxR,.45,.567,0xc7b9ab],[6.372,.438,.553,0x675e57]];
      panel(leaf,petals);
      // Paired pressed ribs and their sliding shoes follow each leaf's
      // actual width as it narrows towards the hot end. These share the
      // petal's aperture morph, including its axial component.
      for(const sign of sides){
        grid(steel,steelLight,4,5,(u,v)=>{
          const [z,r,w]=leaf[1+Math.round(5*v)],t=sign*(.266+.028*v)+.074*(u-.5);
          const h=[-.001,.0015,.004,.005,.003,0][Math.round(5*v)];
          const p=radial(r-.026*t*t+h*Math.sin(u*PI),t*w,z);
          return [...p,0,0,u===0||u===1?0x645d5a:u===.5?0xb6b1ac:0x978f8a];
        });
        inspection(()=>{
          const hinge=t=>radial(.638,sign*t,5.566);
          rod(steel,0x635f60,hinge(.059),hinge(.226),.014,.014,9,true);
          rod(metal,0xb9b2ab,hinge(.227),hinge(.263),.011,.01,8,true);
          for(const [z,r] of [[5.637,.625],[6.163,.514],[6.324,.474]]){
            const t=sign*(z>6.25?.177:.123);
            rod(steel,0x796e63,radial(r-.004,t,z),radial(r+.002,t,z),.009,.007,7,true);
          }
          grid(metal,0xa69c96,3,4,(u,v)=>{
            const [z,r,w]=leaf[6+Math.round(4*v)],t=sign*.434+(u-.5)*.095;
            return radial(r-.026*t*t+.003*Math.sin(PI*u),t*w,z);
          });
        });
      }
      const liner=[];
      for(let i=0;i<20;i++){
        const t=i/19;
        const c=(i%2?0x635546:0x6f5c50);
        liner.push([5.629+.716*t,.514-.093*t,.999,i<4?0x232126:i<11?c:i===19?0x3f3631:(i%2?0xbaa389:0x8a725a)]);
      }
      panel(liner,steel,true,0,5);
      panel([[5.586,.512,.35,0x222224],[5.98,.447,.36,0x393335],[6.323,.412,.36,0x61574e],[6.34,.41,.363,0x70604a]],steel,true,.5,3);
      for(const t of [-.34,.34]){
        const sign=Math.sign(t);
        rod(steel,0x89817a,radial(.631,sign*.432,5.58),radial(.527,sign*.354,6.124),.005,.004,6);
        rod(steel,0xc4bdb1,radial(.525,sign*.354,6.116),radial(.476,sign*.343,6.245),.004,.003,5);
        rod(steel,steelDark,radial(.478,sign*.254,6.24),radial(.455,sign*.254,6.373),.005,.004,6);
        ellipsoid(metal,steelLight,radial(.634,t,5.595),[.011,.012,.012],7,5);
      }
      for(const z of [6.245,6.315,6.367]){
        const r=.476-(z-6.245)*.23;
        panel([[z-.016,r,.442,0x595250],[z,r+.004,.446,0x89847e],[z+.01,r-.009,.447,0x312e2f]],steel,false,.5,4);
      }
    }
  });
  // Deep augmentor barrel with corrugated liner, dark turbine and flame holders.
  cylinder(coat,0x060608,0,yNozzle,5.39,.597,.021,56);
  const turbineGlow=[0x644434,0xc98665,0xe3b886,0xc47d4f,0x7b4837];
  for(let i=0;i<58;i++){
    const a=i*TAU/58;
    grid(steel,i%2===0?0x4d4946:0x302c2c,3,2,(u,v)=>{
      const b=a+TAU*u/58+.22*v,d=.091+.412*v;
      return [Math.sin(b)*d,yNozzle+Math.cos(b)*d,5.439+.023*u];
    },true);
    // Heat visible between the blade edges. A cooler inner ring shades
    // the hub and the supports occlude the hot gas deeper in the duct.
    grid(hot,white,3,4,(u,v)=>{
      const b=a+TAU*(.05+u*.89)/58+.22*v,d=.095+.401*v;
      return [Math.sin(b)*d,yNozzle+Math.cos(b)*d,5.442+.023*u,0,0,
        u>.68?0x8a4730:turbineGlow[Math.round(v*4)]];
    },true);
  }
  for(const r of [.092,.216,.327,.492]){
    turn(steel,0x27272b,[0,yNozzle,5.464],[0,yNozzle,5.509],[[0,r+.021],[1,r+.019],[1,r],[0,r]],64);
    turn(hot,0xb49072,[0,yNozzle,5.511],[0,yNozzle,5.514],[[0,r+.007],[1,r+.012],[1,r],[0,r]],56);
  }
  for(let i=0;i<14;i++){
    const a=i*TAU/14;
    rod(steel,0x494242,[0,yNozzle,5.518],[.524*Math.cos(a),yNozzle+.524*Math.sin(a),5.518],.012,.014,7);
  }
  for(let i=0;i<7;i++){
    const z=5.495+.042*i,r=.536-i*.005;
    turn(steel,i%2?0x39302b:0x201e1e,[0,yNozzle,z],[0,yNozzle,z+.044],[[0,r],[.5,r-.013],[1,r]],54,true);
  }
  cylinder(steel,0x424144,0,yNozzle,5.534,.093,.019,24);
  cylinder(coat,0x08080c,0,yNozzle,5.555,.069,.008,24);
  turn(hot,0xbd784f,[0,yNozzle,5.552],[0,yNozzle,5.564],
    [[0,.083],[.55,.084],[.67,.074],[1,.063],[1,0]],36);
  // Dark, tapered bay liners lie on the local belly contour. Project the
  // frames, cable trays and braces onto the same skin so there is no light
  // leak along the curved edges where the intake blends into the belly.
  const bays=part('landing gear wells',[0,0,0],()=>{
    const keel=rows=>rows.map(([z,w,y,u,d=u,e=1])=>[z,w,y,d,e]);
    const trunk=keel(lip.slice(5)),hull=keel(bodyRows);
    const lower=(rows,x,z)=>{
      const end=rows.length-1;
      let i=1;while(i<end&&rows[i][0]<z)i++;
      const a=rows[i-1],b=rows[i],t=clamp((z-a[0])/(b[0]-a[0]));
      const w=lerp(a[1],b[1],t),c=lerp(a[2],b[2],t),d=lerp(a[3],b[3],t),e=lerp(a[4],b[4],t);
      return c-d*Math.pow(clamp(1-(Math.abs(x)/w)**(2/e)),.5*e);
    };
    const underside=(x,z,lift=.012)=>{
      const shell=lower(hull,x,z),inlet=lower(trunk,x,z-.207*clamp((-z-1.6)/2.4));
      return [x,Math.min(shell,inlet)-lift,z];
    };
    function liner(x,w,start,end){
      const shape=(u,v,d)=>{
        const z=lerp(start,end,v);
        const width=w*(1-.18*Math.max(0,1-v*10)-.08*Math.max(0,1-(1-v)*8));
        return underside(x+u*width,z,d);
      };
      const panel=(color,left,right,front,aft,r,n=5,m=7)=>{
        grid(coat,color,n,m,(u,v)=>shape(lerp(left,right,u),lerp(front,aft,v),r),true);
      };
      panel(0x5c6570,-1.035,1.035,-.007,1.007,.017);
      panel(0x1f2429,-1,1,0,1,.022);
      panel(0x495155,-.828,.828,.051,.948,.028);
      panel(0x2d343a,-.691,.621,.072,.917,.032);
      for(const s of sides){
        const side=s*.914;
        for(const f of [.078,.31,.497,.69,.896]){
          const pt=shape(side,f,.023);
          rod(coat,0x747e80,pt,[pt[0],pt[1]-.028,pt[2]],.017,.013,6,true);
        }
        // Curved hydraulic runs and parallel channel for the return line.
        for(let j=0;j<2;j++){
          const line=Array.from({length:11},(_,i)=>shape(s*(.681+j*.117-.191*Math.sin(i*.314)**7),.047+i*.089,.039));
          cable(coat,j?0x58616a:0x858a88,line,j?.007:.009,14,5);
        }
      }
      for(const f of [.062,.245,.374,.573,.773,.922]){
        panel(0x68767d,-.937,.937,f,f+.013,.048,6,1);
        panel(0x939896,-.663,.526,f,f+.005,.052,5,1);
      }
      // Hoses branch into a manifold. Keep the small relief and cable
      // supports in one batch with the ribs and the upper anchor points.
      const side=x<0?-1:1;
      for(const f of [.143,.47,.835]){
        const c=.102*side;
        panel(0x59666c,c-.32,c+.321,f-.046,f+.048,.044,3,2);
        panel(0x272d32,c-.264,c+.255,f-.032,f+.031,.049,3,2);
        for(let i=-1;i<=1;i++){
          const p=shape(c+i*.146,f,.046);
          rod(coat,i?0x646b70:0xa39673,p,[p[0],p[1]-.019,p[2]],w*.071,w*.067,7,true);
        }
      }
      for(const q of [-.062,.062]){
        const harness=[[.14,.149],[.433,.191],[.454,.298],[.257,.337],[-.421,.341],[-.497,.372],
          [-.502,.523],[-.196,.598],[-.152,.647],[-.033,.703],[.432,.734],[.481,.767],[.136,.833]];
        cable(coat,q<0?0x56514b:0x91928d,harness.map(([u,v])=>shape(side*(u+q),v,.063)),.0095,26,6);
      }
      if(x){
        const upper=shape(.336*side,.45,.033),joint=shape(.287*side,.622,.084);
        rod(coat,0x868d91,upper,joint,.046,.039,10,true);
        rod(coat,0xc4c7c0,joint,shape(.461*side,.782,.094),.023,.023,9,true);
        for(const f of [.528,.56,.601]){
          const pt=shape(.309*side,f,.057);
          rod(coat,0x323c42,[pt[0],pt[1],pt[2]-.009],[pt[0],pt[1],pt[2]+.009],.047,.045,9,true);
        }
      }
    }
    liner(0,.177,-3.482,-2.182);
    for(const s of sides)liner(s*.348,.317,-1.515,.79);
  });
  // Gear folds about the airframe mounts. Compression, fork steering
  // and tyre rotation below are independent of that retraction pose.
  // Wheels rotate about independent axles. The patterned sidewall and the
  // recessed, vented rim share a radial texture, with machined fasteners and
  // raised tread ribs casting real shadows across the carcass.
  const wheelMap=paint(768,768,-1,-1,2,2,({ctx,line,circle,label,random})=>{
    ctx.fillStyle='#1b1e20';ctx.fillRect(-1,-1,2,2);
    for(let i=0;i<260;i++){
      const a=i*TAU/260,d=.711+random()*.208;
      line([[Math.cos(a)*d,Math.sin(a)*d],[Math.cos(a+.003)*(d+.026),Math.sin(a+.003)*(d+.026)]],'#24282a',.004);
    }
    function arcText(str,start,r){
      [...str].forEach((c,i)=>{
        const a=start+.071*(i-(str.length-1)*.5);
        label(c,Math.sin(a)*r,-Math.cos(a)*r,.067,'#36383a',.051,a);
      });
    }
    arcText('AIRCRAFT',0,.784);arcText('TUBELESS',PI,.784);
    arcText('NYLON',PI*.5,.783);arcText('F-16 0837',-PI*.5,.783);
    for(const r of [.9,.872,.695,.676,.652,.631]){
      ctx.lineWidth=.006;ctx.strokeStyle='#303336';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.stroke();
    }
    circle(-.627,.36,.03,'#837148');
    for(const [r,c] of [[.608,'#111719'],[.574,'#e2e3d9'],[.534,'#a5aaac'],[.505,'#6e7679'],[.458,'#c1c7c6'],[.318,'#a9adaf'],[.283,'#c8c9c3'],[.192,'#6a757c']])circle(0,0,r,c);
    // Bead witness stripe and the radial grime thrown out by the brake pack.
    line([[.528,0],[.669,0]],'#bfbee3',.019);
    line([[.528,.011],[.669,.011]],'#993d35',.014);
    for(let j=0;j<260;j++){
      const a=random()*TAU,d=.185+.284*random();
      const outer=d+.093*random();
      line([[d*Math.cos(a),d*Math.sin(a)],[outer*Math.cos(a+.01),outer*Math.sin(a+.01)]],'rgba(49,40,27,.126)',.003+.018*random());
    }
    for(let i=0;i<10;i++){
      const a=TAU*i/10;
      ctx.save();ctx.rotate(a);
      circle(0,.379,.067,'#eef0e8');circle(0,.375,.063,'#677174');circle(0,.369,.054,'#232b30');
      // Shaded brake stack behind the vent and forged webs between it
      // and the next opening. All ten openings share the radial atlas.
      line([[-.044,.352],[.038,.336]],'#515252',.008);
      line([[-.034,.394],[.046,.379]],'#3f4140',.009);
      line([[.067,.277],[.103,.382],[.143,.447]],'rgba(63,65,62,.36)',.023);
      line([[.058,.281],[.094,.383],[.129,.444]],'rgba(249,247,233,.79)',.012);
      circle(0,.262,.016,'#767d7e');circle(0,.262,.011,'#455056');
      circle(.091,.5,.009,'#626e70');ctx.restore();
    }
    // A clipped balance weight and valve seat on opposite sides of the rim.
    for(const s of sides){
      line([[s*.436,-.215],[s*.467,-.149]],'#646666',.038);
      line([[s*.44,-.214],[s*.47,-.147]],'#b1afa8',.025);
      line([[s*.45,-.216],[s*.48,-.152]],'#e2ded1',.006);
    }
    circle(.144,.439,.036,'#666660');circle(.144,.439,.024,'#ba9c6a');
    circle(.144,.439,.014,'#292824');
    for(let i=0;i<100;i++){
      const a=random()*TAU,r=.913+.082*random();
      line([[r*Math.cos(a),r*Math.sin(a)],[r*Math.cos(a+.058),r*Math.sin(a+.058)]],
        i%3?'rgba(104,96,82,.21)':'rgba(12,15,17,.52)',.003+.012*random());
    }
  });
  const wheelMat=paintMat('tire and wheel',.083,.706,wheelMap,{bumpMap:wheelMap,bumpScale:.00063});
  // Both faces use the same radial chart. Keep the supple rubber dark,
  // the bead satin and the exposed hub reflective, in a single draw.
  wheelMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      #ifdef USE_MAP
        float wheelRadius=length(vMapUv-.5);
        float wheelRim=1.-smoothstep(.283,.302,wheelRadius);
        float wheelWear=smoothstep(.43,.485,wheelRadius);
        roughnessFactor=mix(.768-.176*wheelWear,.388,wheelRim);
        metalnessFactor=mix(.017,.503,wheelRim);
      #endif
    `);
  };
  const wheels=[];
  function tire(x,y,z,r,w){
    const wheel=part('rolling wheel',[x,y,z],()=>{
      const sidewall=[
        [.319,.015],[.318,.361],[.332,.431],[.363,.469],[.456,.51],[.473,.548],[.476,.571],
        [.445,.592],[.475,.652],[.5,.729],[.495,.787],[.455,.877],[.387,.931],[.282,.982]
      ];
      const tread=[[-.215,.994],[-.186,.996],[-.176,.975],[-.151,.975],[-.144,.997],[-.026,1],[-.019,.979],[.019,.979],[.026,1],[.144,.997],[.151,.975],[.176,.975],[.186,.996],[.215,.994]];
      // Duplicate the shoulder at the tyre UV seam so the tread never
      // interpolates across the wheel hub on its way to the far sidewall.
      const profile=[...sidewall.map(([a,b])=>[-a,b]),[-.282,.982],...tread,...sidewall.slice().reverse()];
      grid(wheelMat,0xffffff,36,profile.length-1,(u,v)=>{
        const i=Math.round(v*(profile.length-1)),[a,b]=profile[i];
        const p=Math.sin(TAU*u)*b,q=Math.cos(TAU*u)*b;
        const groove=b>=.97&&b<=.98;
        const shade=groove?0x565958:b>.996?0xffffff:b>.98?0xdaddde:0xffffff;
        return [x+a*w,y+p*r,z+q*r,.5-q*.495*(i<sidewall.length?-1:1),.5+p*.495,shade];
      },false,true);
      for(const s of sides){
        const axle=d=>[x+w*s*d,y,z];
        turn(metal,0xb6bfc3,axle(.278),axle(.546),[[0,.207*r],[.25,.213*r],[.44,.197*r],[.5,.157*r],[.827,.139*r],[1,.108*r],[1,0]],18);
        if(Math.sign(x)===s||!x){
          turn(metal,0xd0d0c6,axle(.449),axle(.496),[[0,.576*r],[.77,.582*r],[1,.568*r],[1,.548*r],[.07,.541*r]],28);
          turn(metal,0x858881,axle(.325),axle(.371),[[0,.427*r],[1,.464*r],[1,.479*r],[.29,.487*r]],28);
        }
        rod(metal,0x515e68,axle(.546),axle(.554),r*.08,r*.08,10,true);
        for(let j=0;j<10;j++){
          const a=TAU*j/10,d=.262*r;
          const pin=k=>[x+w*s*k,y+d*Math.cos(a),z+d*Math.sin(a)];
          rod(metal,0x6f7373,pin(.306),pin(.348),.026*r,.025*r,6,true);
        }
      }
    });
    wheels.push([wheel,r]);
  }
  const noseGear=part('nose gear',[0,-.969,-3.079],()=>{
    rod(coat,white,[0,-1.062,-3.064],[0,-1.294,-3.12],.082,.064,13);
    rod(metal,white,[0,-1.274,-3.115],[0,-1.395,-3.148],.047,.044,16);
    for(const s of sides){
      const hub=[s*.115,-1.678,-3.006],joint=[s*.113,-1.436,-3.122];
      rod(coat,white,[0,-1.379,-3.146],joint,.047,.036,12);
      rod(coat,white,joint,hub,.035,.028,12,true);
      rod(coat,0xa7b0b3,[s*.114,-1.512,-3.086],[s*.114,-1.535,-3.074],.038,.037,12);
      rod(coat,white,[s*.106,-1.473,-3.101],[s*.104,-1.593,-3.088],.018,.016,8);
      rod(coat,0xc0c7c8,[s*.104,-1.593,-3.088],hub,.016,.019,8);
      rod(coat,white,[s*.088,-1.675,-3.006],[s*.134,-1.675,-3.006],.043,.04,13,true);
      rod(metal,0x687379,[s*.132,-1.675,-3.006],[s*.149,-1.675,-3.006],.028,.026,8,true);
      rod(metal,0xa2a6a4,[s*.148,-1.675,-3.006],[s*.151,-1.675,-3.006],.014,.012,8,true);
      rod(coat,light,[s*.125,-.93,-2.326],[s*.068,-1.329,-2.63],.034,.031);
      rod(coat,light,[s*.068,-1.329,-2.63],[s*.038,-1.395,-3.111],.031,.033);
      cylinder(coat,white,s*.09,-1.252,-3.247,.072,.115);
      cylinder(lights,0xfff9cf,s*.09,-1.252,-3.255,.062,.009);
    }
    // Nose strut collars, scissors, separate torque links and the flexible
    // hydraulic loom sit behind the pair of reflector lamps.
    const leg=t=>[0,lerp(-1.062,-1.294,t),lerp(-3.064,-3.12,t)];
    for(const f of [.258,.488,.852,.973]){
      rod(coat,f===.852?0x8c9393:0xd3d9d9,leg(f-.033),leg(f+.027),.091-.021*f,.091-.021*f,14);
    }
    rod(metal,0x818b90,[0,-1.289,-3.117],[0,-1.308,-3.123],.069,.068,14,true);
    rod(coat,white,[0,-1.369,-3.141],[0,-1.392,-3.151],.057,.058,14,true);
    rod(metal,0x768285,[-.106,-1.33,-2.631],[.106,-1.33,-2.631],.027,.027,11,true);
    for(const s of sides){
      const axis=new V(s*.125,-.93,-2.326),end=new V(s*.068,-1.329,-2.63);
      for(const f of [.52,.571,.858]){
        rod(coat,f>.7?0x687074:0x939d9e,axis.clone().lerp(end,f-.019).toArray(),axis.clone().lerp(end,f+.019).toArray(),.037,.037,10,true);
      }
      rod(coat,0x858d91,[s*.111,-1.436,-3.122],[s*.143,-1.436,-3.122],.019,.021,8,true);
    }
    for(const s of sides){
      const knee=[s*.034,-1.351,-3.026];
      rod(coat,0xb7bcbd,[s*.035,-1.285,-3.105],knee,.016,.015,9);
      rod(coat,0xcad1d1,knee,[s*.04,-1.391,-3.113],.014,.014,9);
      const pin=[s*.056,-1.351,-3.026];
      rod(metal,steelLight,knee,pin,.017,.017,8,true);
      rod(metal,steelLight,[s*.091,-1.436,-3.122],[s*.139,-1.436,-3.122],.034,.029,10,true);
      rod(coat,white,[s*.056,-1.325,-2.636],[s*.093,-1.325,-2.636],.042,.036,10,true);
      const x=s*.09;
      turn(metal,steelDark,[x,-1.252,-3.237],[x,-1.252,-3.267],[[0,.076],[.35,.076],[.67,.072],[.84,.064],[1,.063],[1,.058]],20);
      for(let j=0;j<4;j++){
        const a=TAU*j/4;
        cylinder(coat,0x333f46,x+.068*Math.cos(a),-1.252+.068*Math.sin(a),-3.265,.004,.008,6);
      }
    }
    cable(coat,0x333839,[[-.062,-1.051,-3.109],[-.074,-1.17,-3.114],[-.105,-1.278,-3.108],[-.138,-1.415,-3.092],[-.151,-1.55,-3.086],[-.12,-1.662,-3.039]],.0062,20,6);
    cable(coat,0x535b5b,[[.06,-1.075,-3.084],[.075,-1.256,-3.067],[.054,-1.311,-2.856],[.072,-1.295,-2.614],[.11,-1.07,-2.432]],.0068,18,6);
    tire(0,-1.678,-3.006,.242,.146);
  });
  const noseDoor=part('nose well door',[.165,-1.066,-2.811],()=>{
    for(const z of [-3.294,-2.831,-2.387]){
      block(coat,0x74838f,[.191,-1.026,z],[.147,-1.128,z+.06],.052,.041);
      rod(coat,0x424b50,[.151,-1.105,z-.026],[.151,-1.105,z+.069],.019,.019,8,true);
    }
    block(coat,light,[.14,-1.061,-3.46],[.14,-1.099,-2.238],.028,.06,.028,.042);
    block(coat,light,[.14,-1.203,-3.445],[.14,-1.232,-2.265],.023,.282,.023,.26);
    block(coat,0x737f81,[.124,-1.202,-3.396],[.124,-1.226,-2.376],.024,.193);
    for(let j=0;j<=5;j++){
      const z=-3.393+.201*j,y=-1.202-.004*j;
      block(coat,0xbdc4c5,[.109,y-.107,z],[.109,y+.107,z+.015],.022,.026,.024,.029);
      if(j<5)rod(coat,0x414b52,[.103,y,z+.116],[.121,y,z+.116],.043,.041,12,true);
      for(const q of sides)rod(coat,shadow,[.152,y+.095*q,z],[.157,y+.095*q,z],.006,.006,6,true);
    }
    for(const d of sides)block(coat,0xc8cece,[.108,-1.203+.096*d,-3.404],[.108,-1.225+.094*d,-2.351],.029,.022);
  });
  for(const s of sides) {
    const unit=part('main gear '+s,[s*.32,-.697,.15],()=>{
      const center=[s*1.08,-1.599,.506];
      rod(coat,white,[s*.31,-.627,.079],[s*.904,-1.277,.407],.091,.068);
      rod(coat,white,[s*.404,-.684,.839],[s*.908,-1.291,.417],.05,.038);
      rod(coat,light,[s*.354,-.734,-.342],[s*.691,-1.088,.277],.044,.041);
      rod(metal,steelLight,[s*.912,-1.255,.405],[s*.969,-1.516,.483],.049,.048);
      rod(coat,white,[s*.959,-1.494,.474],center,.067,.055);
      rod(coat,white,[s*.967,-1.588,.506],[s*1.24,-1.599,.506],.068,.06);
      rod(coat,white,[s*.841,-1.243,.47],[s*.834,-1.439,.506],.028);
      rod(coat,white,[s*.834,-1.439,.506],center,.027);
      // Shock-strut gland, drag brace and brake lines. The caliper stays
      // fixed to the axle housing as the rim rolls through it.
      const axis=t=>[s*lerp(.31,.904,t),lerp(-.627,-1.277,t),lerp(.079,.407,t)];
      for(const t of [.42,.62,.844,.981]){
        rod(coat,0xb3bbbc,axis(t-.028),axis(t+.021),.094-.016*t,.093-.016*t,13);
      }
      rod(metal,0x626f76,[s*.898,-1.258,.403],[s*.919,-1.304,.42],.076,.074,14);
      rod(coat,0xcbd3d2,[s*.949,-1.454,.465],[s*.966,-1.514,.482],.062,.071,13,true);
      rod(coat,0xd6d9d7,[s*.815,-1.438,.506],[s*.88,-1.438,.506],.043,.038,10,true);
      rod(metal,steelDark,[s*.806,-1.438,.506],[s*.829,-1.438,.506],.023,.025,8,true);
      turn(metal,0x646e76,[s*.987,-1.599,.506],[s*1.093,-1.599,.506],[
        [0,.056],[.27,.095],[.46,.131],[.67,.132],[.7,.15],[.85,.153],[.9,.138],[1,.138]
      ],18);
      for(const a of [0,PI*.666,PI*1.333]){
        const y=-1.599+.117*Math.cos(a),z=.506+.117*Math.sin(a);
        rod(coat,0x909b9e,[s*1.021,y,z],[s*1.09,y,z],.033,.037,9,true);
        rod(metal,steelDark,[s*1.01,y,z],[s*1.022,y,z],.017,.017,7,true);
      }
      const hose=[[s*.384,-.722,.028],[s*.591,-.946,.154],[s*.831,-1.204,.273],[s*.864,-1.335,.341],[s*.849,-1.442,.374],[s*.927,-1.52,.433],[s*1.024,-1.523,.463]];
      cable(coat,0x34393a,hose,.011,19,7);
      cable(coat,0x606464,hose.map(([x,y,z])=>[x+.019*s,y,z-.01]),.005,18,6);
      for(const t of [.53,.785]){
        const a=axis(t);
        rod(metal,0x898f94,[a[0],a[1]-.019,a[2]-.117],[a[0],a[1]-.003,a[2]-.069],.015,.016,7);
      }
      tire(s*1.177,-1.599,.506,.321,.208);
    });
    const door=part('gear door '+s,[s*.624,-.664,.394],()=>{
      // Broad forward fairing over the wheel and a narrower panel over
      // the drag brace. The flange and shallow stiffeners carry through
      // both sides of the joint along the lower edge.
      const outer=(u,v,d=0)=>{
        const z=lerp(-1.468,.843,v);
        const bottom=-1.098+.177*v-.121*Math.sin(PI*clamp(v*2.381));
        const top=-.674+.049*v;
        const y=lerp(bottom,top,u);
        const x=s*(.717+.069*(1-u)+.025*Math.sin(PI*u)+d);
        const corner=.163*clamp((.276-u)/.276)*clamp((.105-v)/.105);
        return [x,y,z+corner];
      };
      grid(coat,0x99a5b0,6,13,(u,v)=>outer(u,v),s>0);
      grid(coat,0x66747d,6,13,(u,v)=>outer(u,v,-.025),s<0);
      for(const edge of [0,1]){
        const reverse=Boolean(edge)===(s>0);
        grid(coat,0x7d878d,6,1,(u,v)=>outer(u,edge,-.025*v),reverse);
        grid(coat,0x818995,1,13,(u,v)=>outer(edge,v,-.025*u),reverse);
      }
      for(const v of [.117,.263,.431,.564,.726,.914]){
        grid(coat,0x636f79,6,1,(a,b)=>outer(a,v+.004*b,.002),s>0);
        grid(coat,0xaeb4b9,6,1,(a,b)=>outer(a,v-.004*b,.003),s<0);
        for(const u of [.121,.876])rod(coat,0x454e58,outer(u,v-.016,.001),outer(u,v-.016,.005),.008,.008,6,true);
      }
      for(const v of [.073,.26,.432]){
        const pin=outer(.89,v,-.016);
        rod(coat,white,[s*.492,-.704,pin[2]],pin,.034,.029,9,true);
        grid(coat,0xb8bfbd,6,1,(a,b)=>outer(.09+a*.831,v+.016*b,-.036),s<0);
        const p=outer(.448,v+.069,-.021);
        rod(coat,0x364049,p,[p[0]-s*.027,p[1],p[2]],.068,.065,14,true);
      }
      for(const u of [.058,.943]) {
        grid(coat,0x737f8a,1,13,(a,b)=>outer(u+a*.022,b,.003),s>0);
        for(let j=0;j<13;j++){
          const v=.023+j*.078;
          rod(coat,0x505a60,outer(u,v,.002),outer(u,v,.006),.0055,.0055,6,true);
        }
      }
      grid(coat,0x87919a,3,3,(a,b)=>outer(.24+.49*a,.584+.09*b,.005),s>0);
      for(let j=0;j<4;j++)grid(coat,0x4d555c,1,1,(a,b)=>outer(.304+.063*j+.024*a,.594+.061*b,.006),s>0);
      grid(coat,grey,5,7,(a,b)=>outer(.121+.74*a,.467+.518*b,-.032),s<0);
      for(const z of [-.318,.218,.736]){
        block(coat,white,[s*.593,-.567,z],[s*.739,-.716,z],.082,.043,.073,.032);
        rod(coat,shadow,[s*.636,-.612,z-.055],[s*.636,-.612,z+.055],.031,.031,10,true);
      }
      for(let j=0;j<6;j++){
        const z=-.415+.235*j,y=-.868+.013*j;
        const h=.151-.011*j;
        block(coat,0xbac3c5,[s*.72,y-h,z],[s*.72,y+h,z+.012],.023,.027);
        for(const q of sides)rod(coat,shadow,[s*.711,y+q*h,z],[s*.702,y+q*h,z],.009,.009,6,true);
      }
      for(const d of sides)block(coat,white,[s*.716,-.87+.142*d,-.438],[s*.716,-.797+.095*d,.799],.024,.021);
    });
    gears.push([s,unit,door]);
  }
  const poseHook=tailhook(group,{part,rod,turn,loft,inspection,steel});
  // Tire damage swaps the complete carcass. Torn panels read their original
  // grid even when the first impact occurs in a distant replay camera.
  build((owner,material)=>material!==wheelMat);
  const intact=new Map(levels.map(({mesh,full})=>[mesh,full]));
  // Keep hubs rigid. Only a ruptured tire gets its own deformed carcass.
  // Rotate before flattening, then invert the rotation into mesh space,
  // so the contact patch stays on the runway as the wheel turns.
  const axles=wheels.map(([wheel,r])=>{
    const pivot=wheel.position.clone(),side=Math.sign(pivot.x);
    wheel.position.sub(wheel.parent.position);
    const rest=wheel.position.y,skin=wheel.children.find(mesh=>mesh.material===wheelMat);
    const round=skin.geometry;
    levels.push(ringLevels(skin,36,
      [2,Array.from({length:43},(_,i)=>i)],
      [3,[0,3,6,9,13,14,19,28,29,33,36,39,42]]));
    let flat,lastAngle,rolling=0;
    const caster=pivot.z+3.12,straightZ=wheel.position.z;
    if(!side)wheel.rotation.order='YXZ';
    return (dt,velocity,loaded,stroke,burst,steering,retracting)=>{
      wheel.position.y=rest+stroke;
      if(!side){
        wheel.position.x=-caster*Math.sin(steering);
        wheel.position.z=straightZ+caster*(Math.cos(steering)-1);
        wheel.rotation.y=-steering;
      }
      // A freshly loaded tyre spins up instead of snapping to road
      // speed. Keep the inertia of a lifted wheel throughout a bounce.
      const drag=loaded?31:retracting?3.8:.43;
      const target=loaded?velocity:0;
      const change=target===rolling?0:(target-rolling)*-Math.expm1(-drag*dt);
      const distance=target*dt-change/drag;
      rolling+=change;
      const blown=side&&side===burst;
      const angle=wheel.rotation.x=(wheel.rotation.x-distance/(blown?.257:r))%TAU;
      if(!blown){if(skin.geometry===flat)skin.geometry=round;return}
      if(!flat)flat=round.clone();
      skin.geometry=flat;
      if(angle===lastAngle)return;
      const source=round.attributes.position,dst=flat.attributes.position;
      const sn=Math.sin(angle),cs=Math.cos(angle);
      for(let i=0;i<source.count;i++){
        const x=source.getX(i),y=source.getY(i),z=source.getZ(i);
        const contact=Math.max(0,-.184-(y-pivot.y)*cs+(z-pivot.z)*sn);
        const d=contact-.025*(1-Math.exp(-contact/.025));
        dst.setXYZ(i,x+(x-pivot.x)*d*3.1,y+cs*d,z-sn*d);
      }
      dst.needsUpdate=true;flat.computeVertexNormals();lastAngle=angle;
    };
  });
  // The drag braces close against their oleos as the legs rotate. Their
  // anchor ends must stay inside the well as the axle swings forwards.
  const braceClips=[];
  const travelWeight=(side,y)=>side?
    .31*clamp((-y-.769)/.483)+.69*clamp((-y-1.226)/.251):
    clamp((-y-1.056)/.439);
  for(const [side,leg] of [[0,noseGear],...gears]){
    for(const mesh of leg.children){
      if(!mesh.isMesh)continue;
      const g=mesh.geometry,base=g.attributes.position,fold=base.clone(),stroke=base.clone();
      for(let i=0;i<base.count;i++){
        const x=base.getX(i),y=base.getY(i),z=base.getZ(i);
        stroke.setY(i,y+.366*travelWeight(side,y));
        if(mesh.material===lights)continue;
        const gain=side?clamp((z-.415)/.369)*clamp((y+1.311)/.34):clamp((z+2.99)/.327);
        if(!gain)continue;
        const clip=side?[side*.376,-.711,.124]:[0,-1.169,-3.114];
        fold.setXYZ(i,lerp(x,clip[0],gain*.84),lerp(y,clip[1],gain*.86),lerp(z,clip[2],gain*.969));
      }
      g.morphAttributes.position=[fold,stroke];
      // Rotate just the fork and flexible hose around the chrome piston.
      // Two static offsets encode the planar rotation. The bay braces
      // and taxi lamps stay fixed without splitting the material batches.
      if(!side&&mesh.material!==lights){
        const radial=base.clone(),tangent=base.clone();
        for(let i=0;i<base.count;i++){
          const x=base.getX(i),y=base.getY(i),z=base.getZ(i);
          const w=clamp((-y-1.31)/.09)*clamp((-z-2.67)/.34);
          radial.setXYZ(i,x-w*x,y,z-w*(z+3.12));
          tangent.setXYZ(i,x+w*(z+3.12),y,z-w*x);
        }
        g.morphAttributes.position.push(radial,tangent);
      }
      mesh.updateMorphTargets();braceClips.push([mesh,side]);
    }
  }
  // Blend hand travel into the forearms, fixing every vertex at the elbow.
  // A pair of small, static position deltas keeps per-frame data on the GPU.
  const arms=hands.map((hand,j)=>{
    const meshes=[];
    for(const mesh of hand.children){
      const g=mesh.geometry,p=g.attributes.position;
      const dz=p.clone(),dx=p.clone();
      for(let i=0;i<p.count;i++){
        const t=clamp((-p.getZ(i)-4.127)/.158),w=t*t*(3-2*t);
        dz.setZ(i,p.getZ(i)+(j?.003:.047)*w);
        dx.setX(i,p.getX(i)+.003*w);
      }
      g.morphAttributes.position=j?[dz,dx]:[dz];
      mesh.updateMorphTargets();meshes.push(mesh);
    }
    return meshes;
  });
  // Leading-edge flap pivots sweep aft along the chord break. Store the two
  // limiting poses in the existing wing and fairing batches. A separated
  // outer wing keeps its position at the instant it leaves the airframe.
  const leading=[];
  for(const id of [2,3,5,6])for(const mesh of parts[id].children) {
    if(mesh.material!==wing&&mesh.material!==coat)continue;
    const g=mesh.geometry,p=g.attributes.position,down=p.clone(),up=p.clone();
    let changed=false;
    for(let i=0;i<p.count;i++) {
      const x=Math.abs(p.getX(i));
      if(x<1.386||x>4.605)continue;
      const [,front,rear,y]=stationAt(x);
      const line=front+.192*(rear-front);
      const z=p.getZ(i),dy=p.getY(i)-y,dz=z-line;
      if(dz>=0||z<front-.002||Math.abs(dy)>.191)continue;
      const weight=clamp(-dz/.031)*clamp((x-1.386)/.187)*clamp((4.628-x)/.24);
      for(const [target,angle] of [[down,-.436],[up,.035]]){
        const c=Math.cos(angle*weight),a=Math.sin(angle*weight);
        target.setY(i,y+dy*c-dz*a);target.setZ(i,line+dy*a+dz*c);
      }
      changed=true;
    }
    if(!changed)continue;
    g.morphAttributes.position=[down,up];
    g.morphAttributes.normal=[down,up].map(pos=>{
      const shape=new THREE.BufferGeometry();
      shape.setAttribute('position',pos);shape.setIndex(g.index);shape.computeVertexNormals();
      return shape.attributes.normal;
    });
    mesh.updateMorphTargets();g.computeBoundingSphere();leading.push(mesh);
  }
  // Rotate every overlapping leaf about its root ring. Displace the liner
  // and the outer skin by the same distance to preserve their thickness.
  // Open-state normals let reflected highlights travel across the titanium.
  for(const mesh of nozzle.children) {
    const geo=mesh.geometry,p=geo.attributes.position,dst=p.clone();
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i)-yNozzle,z=p.getZ(i);
      const run=clamp((z-5.559)/.821),r=Math.hypot(x,y);
      const f=1+.152*run/Math.max(.39,r);
      dst.setXYZ(i,x*f,y*f+yNozzle,z+.016*run);
    }
    const spread=new THREE.BufferGeometry();
    spread.setAttribute('position',dst);spread.setIndex(geo.index);spread.computeVertexNormals();
    geo.morphAttributes.position=[dst];geo.morphAttributes.normal=[spread.attributes.normal];
    mesh.updateMorphTargets();geo.computeBoundingSphere();
  }

  group.traverse(o=>{if(o.material===visor)o.renderOrder=3;else if(o.material===plexi)o.renderOrder=4;else if(o.material===glass)o.renderOrder=6});
  const flameFX=createPlume(group,yNozzle,levels);
  const flareTexture=glowTexture();
  function flare(x,y,z,color,size) {
    const m=new THREE.SpriteMaterial({map:flareTexture,color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
    const f=new THREE.Sprite(m);
    f.position.set(x,y,z);f.scale.setScalar(size);f.renderOrder=12;
    group.add(f);return f;
  }
  const halo=flare(0,yNozzle,6.477,0xff8039,3.4);
  const core=flare(0,yNozzle,6.33,0xffab65,1.39);
  const beacon=flare(0,3.216,7.109,0xff3015,.405);
  for(const {side,p,normal,color} of navLights){
    const glow=flare(...p,color,.327);
    glow.name=side<0?'Port navigation light':'Starboard navigation light';
    const toEye=new V(),direction=new V(),center=new V();
    glow.onBeforeRender=(renderer,scene,camera)=>{
      direction.copy(normal).transformDirection(group.matrixWorld);
      toEye.setFromMatrixPosition(camera.matrixWorld);
      toEye.sub(center.setFromMatrixPosition(glow.matrixWorld)).normalize();
      const cosine=direction.dot(toEye);
      glow.material.opacity=.81*THREE.MathUtils.smoothstep(cosine,.06,.48);
    };
  }
  const strobes=sides.map(s=>flare(s*1.035,.123,5.118,0xc1eaff,.417));
  const lamps=sides.map(s=>flare(s*.09,-1.252,-3.289,0xffeabf,1.024));

  for(const lamp of lamps)noseGear.attach(lamp);
  for(const [dest,unit] of breaks)dest.attach(unit);
  parts[4].attach(rudder);parts[4].attach(beacon);
  const eye=new V(),inversePose=new THREE.Quaternion();
  const heater=group.children.find(o=>o.material===hot);
  const inletLiner=group.children.find(o=>o.material===darkMat);
  const combiner=group.children.find(o=>o.material===plexi);
  const hose=pilot.getObjectByName('pilot oxygen hose');
  const controls=[...hands,throttleGrip,sideStick];
  const crew=[...pilot.children,...head.children].filter(m=>m.isMesh&&m!==hose);
  function detailAt(camera,height) {
    const view=camera&&height>0;
    if(view)eye.subVectors(camera.position,group.position).applyQuaternion(inversePose.copy(group.quaternion).invert());
    const focal=view ? .5*height*Math.abs(camera.projectionMatrix.elements[5]) : Infinity;
    // A centimetre on the model covers about one pixel at the switch.
    // The dead band avoids toggling the index stream during a gentle orbit.
    for(const {mesh,full,reduced,distant,release,spans,shorter,farSpans,center} of levels){
      const current=mesh.geometry;
      if(current!==full&&current!==reduced&&current!==distant)continue;
      const distance=focal/(current===full?95:113);
      const far=focal/(current===distant?14:11);
      const d2=eye.distanceToSquared(center??full.boundingSphere.center);
      mesh.geometry=d2>far*far?distant:d2>distance*distance?reduced:full;
      if(release)release.spans=mesh.geometry===full?spans:mesh.geometry===distant?farSpans:shorter;
    }
    const distance=eye.distanceTo(head.position);
    const inSeat=view&&distance<.45;
    const underside=eye.y<-.88*distance;
    const rear=eye.z+4;
    const showCrew=!view||!inSeat&&!underside&&distance*9<focal;
    // The console sits below the sill behind the raised rear deck. Keep
    // crew group visibility under the ejection and parked-aircraft logic.
    const consoleOpen=!view||showCrew&&distance*34<focal&&eye.y>.29&&eye.y>.2*rear-.2;
    for(const mesh of crew)mesh.visible=showCrew;
    for(const grip of controls)grip.visible=consoleOpen;
    hose.visible=!view||showCrew&&distance*46<focal&&eye.y>.13*rear;
    combiner.visible=showCrew;
    heater.visible=!view||eye.z>5.39;
    inletLiner.visible=!view||eye.z< -2.95;
    return !view||eye.z>6.33;
  }
  let clock=0;
  const ease=x=>clamp(x)**2*(3-2*clamp(x));
  const glance=(t,inward,hold,outward)=>ease(t/inward)-ease((t-inward-hold)/outward);
  function update(dt,{throttle=.6,burner=0,roll=0,pitch=0,yaw=0,gear=0,gearTarget=gear,brake=0,steer=0,
    hook=false,hookExtension=hook?1:0,caughtWire,strut=0,gearFailure='',gearSide=0,time,speed=0,grounded=false,
    leftStrut=strut,rightStrut=strut,noseStrut=strut,leftLoaded=true,rightLoaded=true,noseLoaded=true,
    slip=0,yawRate=0,skid=0,portrait=false,title=false,ias=speed*1.944,aoa=0}={},camera,height) {
    if(painted!==livery)repaint();
    const seeThroat=detailAt(camera,height);
    // Flight arms the hook on a stern approach. A camera change or a
    // leftover extension sample after a go-around must never expose it.
    const down=gear>=.99&&gearTarget>=.99;
    poseHook(down&&hook?hookExtension:0,down?caughtWire:null);
    clock=time??clock+dt;
    const scan=.13*Math.sin(.658*clock+.47)+.043*Math.sin(1.7*clock+.32);
    if(title){
      // Rest in the cover pose. Briefly scan ahead and dip to the instruments
      // between longer looks outside. The visor and hose track the same neck.
      const t=clock%21.6;
      const ahead=glance(t-.83,.71,1.23,.96)+glance(t-16.82,.59,.62,1.12);
      const panel=glance(t-6.39,.47,.54,.68),side=glance(t-11.28,.72,.88,.83);
      head.rotation.set(
        .041+.012*Math.sin(clock*1.83)-.047*ahead-.19*panel+.03*side,
        .293+.021*Math.sin(clock*1.11)-.195*ahead-.164*panel+.119*side,
        .012+.009*Math.sin(clock*1.48)-.022*ahead+.021*panel+.039*side,'YXZ');
    }else if(portrait)head.rotation.set(.041,.293,.012,'YXZ');
    else head.rotation.set(.018*Math.sin(clock*1.63)-.062*pitch,-.231*roll-.122*yaw+scan,.076*roll+.017*Math.sin(clock*1.4),'YXZ');
    if(hose.visible&&pilot.visible)animateHose();
    const slide=1-2*clamp(throttle);
    throttleGrip.position.z=.047*slide;
    sideStick.position.set(.003*roll,0,.003*pitch);
    for(const mesh of arms[0])mesh.morphTargetInfluences[0]=slide;
    for(const mesh of arms[1]){mesh.morphTargetInfluences[0]=pitch;mesh.morphTargetInfluences[1]=roll}

    // Symmetric lift demand and differential roll share a single swept
    // flaperon hinge on each side. Reduce travel with dynamic pressure.
    const fast=clamp((ias-214)/316),rate=1-.37*fast;
    const droop=gear*.349*(1-clamp((ias-228)/91));
    const le=grounded?.035:clamp(1.41*aoa+.039*gear-.038*fast,-.035,.436);
    for(const mesh of leading){
      mesh.morphTargetInfluences[0]=Math.max(0,le/.436);
      mesh.morphTargetInfluences[1]=Math.max(0,-le/.035);
    }
    for(const [s,flap,axis] of flaps)flap.setRotationFromAxisAngle(axis,clamp(droop-s*roll*.357*rate,-.401,.418));
    for(const [s,stab] of tails)stab.rotation.x=clamp(-.034-pitch*.313*rate-s*roll*.156*rate-.032*gear,-.424,.39);
    rudder.setRotationFromAxisAngle(rudderAxis,.465*yaw*rate);
    for(const [side,leaf] of brakes)leaf.rotation.x=-side*brake*(1.046-(grounded?0:.296*gear));
    // Open the doors first, then rotate the struts. The nose retracts
    // aft with a quarter turn, the main pair fold inwards and forwards.
    const t=ease((gear-.121)/.815);
    const burst=gearFailure==='tire'?gearSide:0;
    const left=t*clamp(leftStrut,0,.31),right=t*clamp(rightStrut,0,.31);
    const noseStroke=t*(clamp(noseStrut,0,.31)+(burst?.056:0));
    // Resolve the motion of each axle along its tyre. Drifting sideways
    // does not spin the tyres. The outer wheel covers more ground in a turn.
    const steering=steer*t,rolling=speed*Math.cos(slip),braking=1-.58*brake*skid;
    const noseSpeed=rolling*Math.cos(steering)+(speed*Math.sin(slip)+3.006*yawRate)*Math.sin(steering);
    axles[0](dt,noseSpeed,grounded&&noseLoaded,noseStroke,burst,steering,gear<.99);
    axles[1](dt,(rolling+1.177*yawRate)*braking,grounded&&leftLoaded,left,burst,0,gear<.99);
    axles[2](dt,(rolling-1.177*yawRate)*braking,grounded&&rightLoaded,right,burst,0,gear<.99);
    const doorFraction=ease(gear*3.87);
    bays.visible=gear>.061;
    const foldBrace=1-ease((t-.09)/.854);
    for(const [mesh,side] of braceClips){
      mesh.morphTargetInfluences[0]=foldBrace;
      mesh.morphTargetInfluences[1]=(side<0?left:side>0?right:noseStroke)/.366;
      if(!side&&mesh.morphTargetInfluences.length>2){
        mesh.morphTargetInfluences[2]=1-Math.cos(steering);
        mesh.morphTargetInfluences[3]=-Math.sin(steering);
      }
    }
    noseGear.visible=gear>.052;
    noseGear.rotation.set((t-1)*1.82,-(1-ease(t*1.58))*PI/2,0,'XYZ');
    noseDoor.visible=gear>.015;noseDoor.rotation.z=(doorFraction-1)*1.435;
    for(const [s,unit,door] of gears) {
      const travel=1-ease((gear-.125-.009*s)/.82);
      unit.visible=gear>.052;unit.rotation.set(1.933*travel,0,-s*travel*.728,'XZY');
      door.visible=gear>.015;door.rotation.z=s*(doorFraction-1)*1.485;
    }
    const flicker=1+.029*Math.sin(clock*14.41)+.018*Math.sin(clock*22.53)+.008*Math.sin(clock*41.45);
    const heat=(.01+.255*throttle**1.64+burner*.94)*flicker;
    hot.color.setRGB(heat,heat*(.415+.238*burner),heat*(.123+.199*burner));
    const aperture=nozzlePosition(throttle,burner);
    for(const mesh of nozzle.children)mesh.morphTargetInfluences[0]=aperture;
    flameFX(clock,throttle,burner,aperture,flicker-1,seeThroat);
    // The source is resolved in the volume itself. Only the spill across
    // the metal lip and a mild optical halo are added on top of that.
    halo.material.opacity=.008+.055*throttle**3+burner*.059*flicker;
    core.material.opacity=.009+.161*throttle**2.19*(1.-burner)+burner*.03*flicker;
    beacon.material.opacity=.083+.91*Math.pow(.5+.5*Math.cos(clock*5.23),22);
    const cycle=clock%1.8;
    for(const bulb of strobes) bulb.visible=cycle<.067 || (cycle>.16 && cycle<.229);
    for(const lamp of lamps){
      lamp.visible=gear>.977;
      lamp.position.y=-1.252-noseGear.position.y+travelWeight(0,-1.252)*noseStroke;
    }
  }
  update(0);
  return {group,intact,update,parts,missiles,surfaces,releaseParts,separateParkingPaint,reflection,surfaceEffects};
}

function glowTexture(){
  const N=96,d=new Uint8Array(N*N*4);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const p=4*(x+y*N),r=Math.hypot(x+.5-N*.5,y+.5-N*.5)/(N*.5);
    const value=clamp(Math.exp(-r*r*41)*.63+.45*Math.exp(-r*r*4.1)+Math.exp(-r*r*277));
    d.set([255,255,255,Math.round(255*value*clamp((1-r)*4))],p);
  }
  const map=new THREE.DataTexture(d,N,N);map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  return map;
}
// A periodic, linearly filtered vector field shared by the hot chamber
// and the exhaust. The same 64 KiB of data is used at every quality level.
// Integer advection rates wrap at the 32 s clock boundary without a cut.
function flowField(){
  const data=new Uint8Array(32*32*32*2),random=noise(0x719a);
  for(let i=0;i<data.length;i++)data[i]=random()*256;
  const map=new THREE.Data3DTexture(data,32,32,32);
  map.format=THREE.RGFormat;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.wrapS=map.wrapT=map.wrapR=THREE.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

// Open sleeve with a real 80 cm sightline to the flame holders. The
// throat is deliberately set back from the existing titanium outer lip.
// Each leaf has a rolled overlap along its edge and shallow axial ribs.
function augmentor(){
  const profile=[
    [.768,0],[.751,.061],[.776,.076],[.793,.085],[.781,.098],[.821,.147],
    [.808,.195],[.766,.207],[.774,.221],[.813,.237],[.82,.278],
    [.797,.315],[.766,.326],[.773,.339],[.811,.358],[.821,.423],[.796,.456]
  ];
  for(let j=0;j<=38;j++){
    const z=.748-j*.0188;
    profile.push([z,.550-.123*z-(j%2?.004:0)]);
  }
  const pos=[],indices=[],steps=16*8;
  for(let j=0;j<profile.length;j++){
    const [depth,radius]=profile[j];
    for(let i=0;i<=steps;i++){
      const a=i*TAU/steps,b=i%8;
      const recess=b===4?.008:b===3||b===5?.004:0;
      const r=radius-(depth<.76?recess:0);
      const n=pos.length/3;
      pos.push(r*Math.cos(a),r*Math.sin(a),-depth);
      if(i*j)indices.push(n-steps-2,n-1,n-steps-1,n-steps-1,n-1,n);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(indices);geo.computeBoundingSphere();
  return geo;
}

function createPlume(group,y,levels) {
  const uniforms={
    uCells:{value:flowField()},uClock:{value:0},uBurn:{value:0},uDry:{value:0},
    uMouth:{value:.435},uBreathe:{value:new V()},uEye:{value:new V()}
  };
  const flow=`
    precision highp float;
    uniform highp sampler3D uCells;
    uniform float uClock,uBurn,uDry,uMouth;
    uniform vec3 uBreathe,uEye;
    vec2 sampleFlow(vec3 p){
      return texture(uCells,p*(1./32.)).rg-.5;
    }
    vec2 curl(vec3 p){
      vec3 r=fract(p);
      return sampleFlow(floor(p)+r*r*(3.-2.*r)+.5);
    }
  `;

  // Trace toward the *inside* of an open augmentor. Each fragment ends
  // on a real corrugated petal, flame-holder gutter or recessed hub. At
  // an oblique angle the nearer wall occludes the rear rings naturally.
  // Give the short interior flow its own periodic clock. The exterior
  // diamonds and their heat distortion stay on the existing timebase.
  const chamberClock={value:0};
  let previousTime;
  const chamber=new THREE.Mesh(augmentor(),new THREE.ShaderMaterial({
    name:'Augmentor flame holders',uniforms:{...uniforms,uClock:chamberClock},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float uMouth;
      varying vec3 wall;
      void main(){
        wall=position;
        float travel=clamp(1.+wall.z/.827,0.,1.);
        wall.xy*=1.+(uMouth-.58024)*travel/.55;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(wall,1.);
      }`,
    fragmentShader:flow+`
      varying vec3 wall;
      vec2 twice(vec2 p){return vec2(p.x*p.x-p.y*p.y,2.*p.x*p.y);}
      // Complex squaring gives continuous vane coordinates even on the
      // axis. No atan branch or angle interpolation across a seam.
      vec2 sector(vec2 p){
        vec2 a=p*inversesqrt(max(.001,dot(p,p)));
        return twice(twice(twice(twice(a))));
      }
      void main(){
        if(uEye.z<=-.04)discard;
        vec3 delta=uEye-wall;
        float dist=max(.00001,length(delta));
        vec3 sight=delta/dist;
        float path=min(dist,max(0.,-.026-wall.z)/max(.00001,sight.z));
        vec3 entry=wall+sight*path;
        // The opening follows the metal petal tips. Keep the last few
        // centimetres bare so the lip can cast a shadow across the gas.
        float aperture=1.-smoothstep(uMouth-.037,uMouth-.009,length(entry.xy));
        if(aperture<=.001)discard;
        float transmission=1.;
        vec3 radiance=vec3(0.);
        const int steps=20;
        float stride=path/float(steps);
        for(int i=0;i<steps;i++){
          vec3 p=entry-sight*(stride*(float(i)+.5));
          float depth=clamp(-p.z*1.221,0.,1.);
          float bore=mix(uMouth-.030,.463,depth);
          // A slow folding jet, a faster flame front, and fine tongues
          // sheared out of it. Their phase travels from the gutters aft.
          vec2 eddy=curl(vec3(p.xy*5.28,p.z*2.71-uClock*7.));
          vec2 q=p.xy+(.077-.046*depth)*eddy-.29*uBreathe.xy*(1.-depth);
          vec2 front=sampleFlow(vec3(q*14.87+.47*eddy,p.z*5.45-uClock*12.));
          vec2 fleck=sampleFlow(vec3(q*34.61+.87*front,p.z*8.61-uClock*17.));
          float r=length(q+.028*front)/bore;
          vec2 vane=sector(q+.016*fleck);
          float channel=smoothstep(.248,.743,r)*(.36*vane.y+.224*twice(vane).x);
          float jet=.88*eddy.x+1.14*front.y+.63*fleck.x+channel+uBreathe.z;
          float pockets=smoothstep(.103,.704,jet);
          float clear=1.-smoothstep(.65,1.,r+.067*front.x);
          float mixing=smoothstep(.012,.68,depth+.13*eddy.y);
          float axial=exp(-3.89*r*r);
          // The inner two flame-holder rings continuously seed hot gas.
          float strip=min(abs(r-.437),abs(r-.699));
          float gutter=exp(-338.*strip*strip)*depth*depth;
          float mass=clear*(.69+2.81*mixing+.81*axial+3.2*pockets+1.91*gutter);
          mass*=max(.17,1.+jet*.78)*uBurn;
          float fire=clamp(.31+.33*axial+.48*pockets+.39*jet+.18*gutter,.02,1.34);
          vec3 heat=vec3(2.78,.317,.012)*(.54+fire)+vec3(1.62,1.36,.39)*fire*fire;
          heat+=vec3(.66,.804,.71)*pockets*mixing;
          float absorbed=1.-exp(-mass*stride);
          radiance+=transmission*absorbed*heat;
          transmission*=1.-absorbed;
        }
        // The ribbed ceramic wall reflects the moving fire. A scorched
        // overlap at each leaf and dark troughs between flame holders
        // retain the mechanical relief through the thinner edge flames.
        float depth=clamp(-wall.z*1.236,0.,1.);
        float r=length(wall.xy);
        float back=smoothstep(.727,.767,-wall.z);
        vec2 slot=sector(wall.xy);
        float rib=.5+.5*slot.x;
        float scallop=.5+.5*cos((wall.z+.052)*166.);
        vec2 current=curl(vec3(wall.xy*8.18,wall.z*4.31-uClock*6.));
        float wash=(.74+.53*current.x+.21*current.y+uBreathe.z);
        float reflection=(.072+.63*depth*depth)*(.24+.76*rib)*(.64+.36*scallop);
        float holder=min(abs(r-.212),min(abs(r-.328),abs(r-.087)));
        float recess=smoothstep(.004,.027,holder);
        float ring=(.24+.91*recess)*(.68+.32*slot.y);
        float glow=mix(reflection,ring,back)*wash;
        vec3 liner=vec3(1.036,.231,.048)*glow+vec3(.014,.009,.008);
        float backing=(.63+.368*back)*smoothstep(.003,.69,uBurn);
        radiance+=transmission*liner*backing;
        float opacity=1.-transmission*(1.-backing);
        vec3 col=1.-exp(-radiance*vec3(1.25,1.03,1.14)/max(.0001,opacity));
        gl_FragColor=vec4(col,opacity*aperture*smoothstep(.029,.114,-wall.z));
        #include <colorspace_fragment>
      }`
  }));
  chamber.name='Afterburner throat';
  chamber.renderOrder=10;
  // The shader supplies the fine scallops after they fall below one pixel.
  // At range the entire open sleeve and all three gutters share 448 faces.
  const rings=[0,1,3,5,7,9,10,12,14,15,16,17];
  levels.push(ringLevels(chamber,128,
    [2,[...rings,23,31,39,47,55]],
    [8,[...rings,29,41,55]],new V(0,y,5.96)));

  // Draw the exit faces only, including when the camera or its near plane
  // is *inside* the plume. Clip against a finite cylinder, write depth at
  // the entry point and integrate toward the exit. No signed reciprocal at
  // the axis, no winding-dependent shader branch and no world-space floats.
  const hull=new THREE.BoxGeometry(2.32,2.32,8.8);
  hull.translate(0,0,4.4);
  const plume=new THREE.Mesh(hull,new THREE.ShaderMaterial({
    name:'Pressure cells',uniforms,transparent:true,depthWrite:false,side:THREE.BackSide,
    vertexShader:`
      varying vec3 local,clipDepth;
      void main(){
        local=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        clipDepth=vec3(gl_Position.zw,projectionMatrix[3].z);
      }`,
    fragmentShader:flow+`
      varying vec3 local,clipDepth;
      void main(){
        vec3 delta=local-uEye;
        float dist=length(delta);
        if(dist<.00001)discard;
        vec3 ray=delta/dist;
        float slope=length(ray.xy);
        float enter=0.,leave=dist;
        if(slope>1.e-5){
          vec2 transverse=ray.xy/slope;
          float h=dot(local.xy,vec2(-transverse.y,transverse.x));
          float span2=1.21-h*h;
          if(span2<=0.)discard;
          float c=dot(local.xy,transverse),halfChord=sqrt(span2);
          enter=max(enter,(c-halfChord)/slope);
          leave=min(leave,(c+halfChord)/slope);
        }
        if(abs(ray.z)>1.e-5){
          float a=local.z/ray.z,b=(local.z-8.8)/ray.z;
          enter=max(enter,min(a,b));
          leave=min(leave,max(a,b));
        }
        float path=leave-enter;
        if(path<=.00001)discard;
        vec3 start=local-ray*leave;
        vec2 clip=mix(clipDepth.xy,vec2(clipDepth.z,0.),leave/dist);
        gl_FragDepth=clamp(.5+.5*clip.x/max(.00001,clip.y),0.,1.);

        // The viewing angle controls the optical depth of the hottest
        // gas, while the flow itself remains fixed in aircraft space.
        float broad=smoothstep(.025,.44,slope);
        float reach=(1.12+6.44*uBurn)*(1.+.23*uBreathe.z);
        float opacity=0.;
        vec3 light=vec3(0.);
        int n=uBurn<.003?12:24+int(min(16.,path*2.2));
        float stepLen=path/float(n);
        for(int i=0;i<40;i++){
          if(i>=n)break;
          vec3 p=start+ray*stepLen*(float(i)+.5);
          float z=p.z;
          float t=clamp(z/reach,0.,1.);
          float wake=clamp(z*(1./8.8),0.,1.);
          vec2 drift=curl(vec3(p.xy*3.34,z*1.26-uClock*7.));
          float smoke=1.-smoothstep(.16,.426+.54*wake,length(p.xy)+.15*drift.x);
          smoke*=smoothstep(.01,.69,z)*(1.-smoothstep(2.73,8.26,z));
          smoke*=(.009+.028*uDry)*(1.-uBurn)*max(.08,.67+drift.y);
          float plasma=0.;
          vec3 hot=vec3(0.);
          if(t<1.&&uBurn>.002){
            // Nested eddies advect at different speeds. Radial motion
            // grows downstream as cool air mixes into the shear layer.
            vec2 q=p.xy+t*uBreathe.xy+(.019+.23*t)*drift;
            vec2 flow=sampleFlow(vec3(q*9.12+.46*drift,z*1.52-uClock*12.));
            vec2 fine=sampleFlow(vec3(q*22.35+.75*flow,z*2.61-uClock*17.));
            float phase=z*(.657-.167*uBurn+.092*t)+.089+.057*drift.y+.33*uBreathe.z;
            float cone=abs(fract(phase)*2.-1.);
            float width=uMouth*(1.-.414*t)*(.828+.171*cone);
            float r=length(q)/width+(.041+.192*t)*flow.x;
            float rr=r*r;
            float vein=.87*drift.x+1.06*flow.y+.74*fine.x;
            float flux=clamp(.99+vein+.26*flow.x+uBreathe.z,.21,2.03);
            float core=exp(-rr*7.31);
            float shell=1.-smoothstep(.42,1.06+.25*t,r+.09*flow.y);
            // Each compression front broadens and cools as it recedes.
            float wave=(r-.94*cone)*mix(6.47,3.74,t);
            float fan=exp(-wave*wave)*(1.-smoothstep(.5,1.08,r));
            float node=exp(-cone*cone*10.-rr*8.);
            float shock=(.92*fan+1.78*node)*(1.-.68*t);
            float ribbon=exp(-21.*(r-.78)*(r-.78))*max(.01,.71+vein);
            plasma=(.49*shell+.31*core+.22*ribbon)*flux+shock*(.72+.44*flux);
            plasma*=uBurn*(1.-smoothstep(.022,1.,t))*(.094+.946*broad);
            float cool=smoothstep(.159,1.26,z+.55*r-.34*vein);
            hot=mix(vec3(4.12,.88,.039),vec3(.031,.141,1.81),cool);
            hot+=mix(vec3(.89,.64,.25),vec3(.07,.303,.54),cool)*core;
            hot+=mix(vec3(.94,.64,.076),vec3(.462,.154,.096),cool)*shock;
            hot+=vec3(1.99,.61,.078)*max(0.,vein+.139)*exp(-.61*z);
          }
          float density=plasma+smoke;
          float contribution=(1.-opacity)*(1.-exp(-density*stepLen));
          light+=contribution*(plasma*hot+smoke*vec3(.065,.059,.054))/max(density,.00001);
          opacity+=contribution;
          if(opacity>.992)break;
        }
        if(opacity<.001)discard;
        vec3 col=1.-exp(-light*vec3(1.55,1.11,1.33)/opacity);
        gl_FragColor=vec4(col,opacity);
        #include <colorspace_fragment>
      }`
  }));
  plume.name='afterburner';plume.position.set(0,y,6.365);
  plume.renderOrder=11;
  plume.add(chamber);group.add(plume);
  // Convert once in JS double precision before uploading uniforms, even
  // when the aircraft has flown tens of kilometres from the world origin.
  const inverse=new THREE.Matrix4();
  const before=(renderer,scene,camera)=>{
    inverse.copy(plume.matrixWorld).invert();
    uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
  };
  chamber.onBeforeRender=plume.onBeforeRender=before;
  return (clock,dry,burn,aperture,pulse,seeThroat)=>{
    plume.position.z=6.378+.016*aperture;
    plume.visible=dry>.015||burn>.002;
    chamber.visible=burn>.002&&seeThroat;
    const mouth=.429+.152*aperture;
    uniforms.uClock.value=clock%32;
    // Cap travel at .765 of a cell per presented frame on the finest
    // (17 cells/s) flame octave. Only an interval contributes to phase,
    // so changes of cadence never jump the entire field or incur catch-up.
    // The viewer passes dt=0 and an elapsed clock, as does a frozen replay.
    const elapsed=clock-previousTime;
    if(previousTime==null||elapsed<0||burn<=.002){
      chamberClock.value=(clock*10.8)%32;
    }else{
      chamberClock.value=(chamberClock.value+Math.min(.045,elapsed*10.8))%32;
    }
    previousTime=clock;
    uniforms.uBurn.value=burn;
    uniforms.uDry.value=dry;
    uniforms.uMouth.value=mouth;
    uniforms.uBreathe.value.set(.073*Math.sin(6.35*clock),.061*Math.cos(8.31*clock),pulse);
  };
}
