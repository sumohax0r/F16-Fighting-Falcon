import * as T from './three.module.js';
import {assembly,iron,rubber,alloy,ochre,olive,warm,red,sides,halfPi} from './ground-kit.js';

const sage=0x838b69, shadow=0x434c3c, field=0x596348, edge=0x9ba283,
  soot=0x131d20, steel=0x526063, tread=0x2a3030, lens=0x345461;
const axis=(rx,rz=0)=>new T.Quaternion().setFromEuler(new T.Euler(rx,0,rz));
const spin=(profile,n)=>new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),n);
const tire=spin([[.32,-.21],[.42,-.235],[.5,-.225],[.556,-.175],[.556,.175],
  [.52,.222],[.46,.242],[.435,.234],[.405,.244],[.36,.24],[.32,.211]],24);
const rim=spin([[.33,.19],[.36,.235],[.354,.253],[.313,.253],[.296,.216],[.15,.219]],20);
const nut=new T.CylinderGeometry(1,1,1,6);
const cap=spin([[.33,-.11],[.351,-.09],[.351,.012],[.334,.035],
  [.291,.035],[.279,.016],[.279,-.014]],20);
const shell=new T.CylinderGeometry(1,1,1,20,1,true);
const band=spin([[.929,-.5],[1,-.5],[1,.5],[.929,.5]],20);

// Pressed panels use horizontal sections [height, half width, front, back, corner cut].
function panel(rows){
  const p=[],i=[];
  const rings=rows.map(([y,x,f,b,k])=>[
    [-x+k,y,f],[x-k,y,f],[x,y,f+k],[x,y,b-k],
    [x-k,y,b],[-x+k,y,b],[-x,y,b-k],[-x,y,f+k]
  ]);
  for(let j=1;j<rings.length;j++)for(let a=0;a<8;a++){
    const b=(a+1)%8,v=p.length/3;
    p.push(...rings[j-1][a],...rings[j][a],...rings[j][b],...rings[j-1][b]);
    i.push(v,v+1,v+2,v,v+2,v+3);
  }
  for(const ring of [rings[0],rings.at(-1).slice().reverse()]){
    const v=p.length/3;
    for(const point of ring)p.push(...point);
    for(let a=1;a<7;a++)i.push(v,v+a,v+a+1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setIndex(i);
  g.computeVertexNormals();
  return g;
}
const nose=panel([[1.1,1.19,-3.91,-1.75,.16],[1.24,1.29,-4,-1.68,.14],
  [1.92,1.29,-4,-1.68,.14],[2.06,1.25,-3.95,-1.71,.12]]);
const canopy=panel([[2.03,1.235,-3.935,-1.74,.13],[2.9,1.207,-3.76,-1.74,.13]]);
const roof=panel([[2.866,1.29,-3.9,-1.67,.16],[2.982,1.29,-3.9,-1.67,.16],
  [3.054,1.208,-3.8,-1.75,.13]]);
const bumper=panel([[.68,1.24,-4.08,-3.65,.16],[.75,1.32,-4.125,-3.61,.18],
  [1.05,1.32,-4.125,-3.61,.18],[1.1,1.26,-4.08,-3.65,.14]]);
const tank=panel([[.43,.236,-.63,.63,.085],[.52,.278,-.7,.7,.12],
  [1.05,.278,-.7,.7,.12],[1.124,.237,-.63,.63,.085]]);

function wheels({box,part,drum}){
  for(const z of [-2.8,1.79,3.16]){
    drum(iron,0,.6,z,.139,2.21,0,halfPi);
    drum(steel,0,.6,z,.252,.5,0,halfPi);
    for(const d of sides){
      const axle=axis(0,-d*halfPi),x=1.09*d;
      part(tire,rubber,x,.6,z,1,1,1,axle);
      part(rim,field,x,.6,z,1,1,1,axle);
      drum(iron,d*1.278,.6,z,.31,.064,0,halfPi);
      drum(olive,d*1.33,.6,z,.17,.097,0,halfPi);
      part(nut,sage,d*1.393,.6,z,.104,.048,.104,axle);
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4;
        part(nut,alloy,1.328*d,.6+.23*Math.cos(a),z+.23*Math.sin(a),.026,.041,.026,axle);
      }
      // Offset the left and right rows of diagonal shoulder lugs by half a tooth.
      for(const side of sides)for(let j=0;j<22;j++){
        const a=(j+.25*side)*Math.PI/11;
        box(j%3?tread:0x323738,x+.112*side,.6+.571*Math.cos(a),z+.571*Math.sin(a),
          .217,.05,.093,a,.31*side);
      }
    }
  }
}

function cabin({box,part,drum,bar}){
  part(nose,olive,0,0,0,1,1,1);
  part(canopy,lens,0,0,0,1,1,1);
  part(roof,sage,0,0,0,1,1,1);
  part(bumper,iron,0,0,0,1,1,1);
  box(field,0,2.47,-1.73,2.22,.83,.07);
  box(shadow,0,2.069,-3.944,2.25,.071,.061);
  box(shadow,0,2.464,-3.856,.077,.846,.067,.199);
  box(field,0,2.862,-3.83,2.34,.071,.147);
  box(sage,0,1.574,-4.01,1.538,.682,.069);
  box(soot,0,1.574,-4.05,1.462,.607,.044);
  for(let j=0;j<15;j++)box(iron,.09*(j-7),1.57,-4.077,.026,.569,.018);
  for(let j=0;j<6;j++)box(j===5?alloy:steel,0,1.33+j*.096,-4.092,1.428,.037,.045,-.31);
  box(shadow,0,.898,-4.126,.754,.169,.024);
  box(steel,0,.898,-4.15,.629,.108,.034);
  drum(shadow,-.54,3.079,-2.59,.512,.062);
  drum(olive,-.54,3.12,-2.59,.46,.052);
  box(iron,-.54,3.165,-2.82,.26,.041,.054);
  box(field,.598,3.09,-2.55,.71,.093,1.21);
  for(let j=0;j<7;j++)box(sage,.598,3.15,-2.96+j*.133,.61,.053,.076,.23);
  for(const d of sides){
    box(field,d*1.13,2.456,-3.799,.154,.879,.172,.199);
    box(field,d*1.154,2.458,-1.877,.179,.843,.299);
    box(shadow,d*1.226,2.45,-2.475,.059,.852,.076,0,0,d*.032);
    box(shadow,d*1.239,2.077,-2.786,.069,.072,1.933);
    box(shadow,d*1.213,2.841,-2.75,.06,.059,1.78);
    bar(iron,[.21*d,2.089,-3.992],[.702*d,2.36,-3.937],.031);
    bar(rubber,[.415*d,2.315,-3.94],[.977*d,2.404,-3.922],.039);
    bar(iron,[d*1.208,2.77,-3.466],[d*1.565,2.74,-3.664],.052);
    bar(iron,[d*1.224,2.104,-3.42],[d*1.565,2.326,-3.664],.046);
    box(rubber,d*1.565,2.532,-3.664,.184,.452,.1,0,d*.185);
    box(steel,d*1.576,2.532,-3.608,.151,.397,.021,0,d*.185);
    box(shadow,d*1.298,1.702,-2.888,.034,.572,1.58);
    box(olive,d*1.322,1.702,-2.888,.032,.529,1.534);
    box(field,d*1.344,1.689,-2.854,.028,.276,1.124);
    box(iron,d*1.366,1.9,-2.34,.041,.055,.24);
    for(const y of [1.54,1.863])box(sage,d*1.354,y,-3.649,.061,.108,.153);
    for(const z of [-3.467,-2.118])box(shadow,d*1.207,1.09,z,.403,.108,.466,0.48*Math.sign(z+2.8));
    box(shadow,d*1.206,1.29,-2.8,.409,.134,1.046);
    for(const y of [.568,.856])box(steel,d*1.136,y,-1.924,.468,.071,.399);
    box(iron,d*1.14,.76,-1.753,.36,.57,.066);
    box(shadow,d*.966,1.51,-4.028,.369,.435,.094);
    drum(soot,d*.958,1.496,-4.09,.159,.083,halfPi);
    drum(alloy,d*.958,1.496,-4.14,.137,.032,halfPi);
    drum(warm,d*.958,1.496,-4.162,.109,.021,halfPi,0,true);
    for(const y of [1.435,1.555])box(iron,d*.958,y,-4.18,.305,.021,.023);
    box(ochre,d*.98,1.821,-4.037,.28,.092,.077);
    box(steel,d*.918,.904,-4.143,.491,.166,.056);
    for(const x of [.755,1.082])drum(iron,d*x,.904,-4.184,.043,.034,halfPi);
    box(ochre,d*.526,.82,-4.144,.14,.29,.104);
    box(iron,d*.526,.738,-4.187,.078,.093,.045);
    for(const x of [.244,.946])box(ochre,d*x,2.946,-3.905,.139,.054,.038);
  }
}

function platform({box,part,drum,bar}){
  box(iron,0,.915,0,1.65,.479,7.91);
  box(field,0,1.322,.622,2.686,.184,4.42);
  box(shadow,0,1.19,3.41,1.56,.071,1.156);
  box(iron,0,.919,3.916,2.619,.414,.233);
  drum(shadow,0,1.548,1.55,1.27,.276);
  drum(steel,0,1.716,1.55,1.18,.073);
  drum(field,0,1.816,1.55,1.213,.139);
  for(let j=0;j<24;j++){
    const a=j*Math.PI/12;
    part(nut,sage,1.093*Math.cos(a),1.902,1.55+1.093*Math.sin(a),.045,.049,.045);
  }
  for(const d of sides){
    part(tank,steel,d*1.079,0,-.699,1,1,1);
    for(const z of [-1.073,-.314]){
      box(iron,d*1.363,.776,z,.044,.592,.096);
      box(iron,d*1.104,1.121,z,.457,.057,.096);
    }
    box(shadow,d*1.132,1.29,3.409,.447,.113,1.176);
    box(rubber,d*1.097,.821,3.831,.493,.875,.053);
    box(rubber,d*.991,.942,4.041,.456,.237,.047);
    box(red,d*.914,.942,4.069,.207,.151,.025,0,0,0,true);
    box(ochre,d*1.113,.942,4.069,.121,.151,.025);
    box(olive,d*1.121,.844,.51,.475,.652,.89);
    box(shadow,d*1.368,.844,.51,.035,.568,.789);
    box(field,d*1.391,.844,.51,.029,.516,.736);
    for(let j=0;j<5;j++)box(iron,d*1.415,.69+.072*j,.51,.034,.032,.57,0,0,d*.39);
    for(const z of [-.6,3.48]){
      box(shadow,d*1.43,1.282,z,.647,.304,.346);
      box(steel,d*1.892,1.282,z,.412,.221,.223);
      drum(shadow,d*2.14,1.034,z,.173,.861);
      for(const y of [.658,1.339])drum(olive,d*2.14,y,z,.19,.111);
      drum(alloy,d*2.14,.415,z,.106,.39);
      drum(iron,d*2.14,.207,z,.177,.113);
      drum(field,d*2.14,.141,z,.314,.093);
      drum(rubber,d*2.14,.053,z,.323,.106);
      for(const h of [.87,.99,1.11])box(ochre,d*2.31,h,z,.027,.053,.133);
    }
    bar(field,[d*1.136,1.839,.913],[d*1.136,3,1.7],.293);
    bar(field,[d*1.136,1.839,2.136],[d*1.136,3,1.7],.301);
    bar(steel,[d*1.266,1.859,1.022],[d*1.266,2.992,1.711],.086);
    drum(iron,d*1.211,3,1.7,.377,.303,0,halfPi);
    drum(olive,d*1.38,3,1.7,.311,.058,0,halfPi);
    drum(shadow,d*1.417,3,1.7,.184,.064,0,halfPi);
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4;
      part(nut,steel,d*1.423,3+.249*Math.cos(a),1.7+.249*Math.sin(a),.026,.045,.026,axis(0,halfPi));
    }
  }
}

const pitch=.67,c=Math.cos(pitch),s=Math.sin(pitch);
const point=(x,y,z)=>[x,3.28+y*c-z*s,1.7+y*s+z*c];
function rack({box,part,drum}){
  for(const d of sides){
    for(const h of [-.752,.752])box(field,...point(0,h,d*1.34),2.263,.078,.174,pitch);
    for(const x of [-1.111,1.111]){
      box(shadow,...point(x,0,d*1.34),.068,1.532,.17,pitch);
      box(iron,...point(x,0,d*.662),.096,.154,1.493,pitch);
      for(const h of [-.57,.57])box(sage,...point(x*1.046,h,d*1.34),.054,.111,.119,pitch);
    }
  }
  for(const x of [-.73,0,.73])for(const y of [-.36,.36]){
    const sleeve=(t,z,r,h,shape=band)=>part(shape,t,...point(x,y,z),r,h,r,axis(halfPi+pitch));
    sleeve(y>0?olive:field,0,.34,4.62,shell);
    sleeve(ochre,-2,.347,.12);
    sleeve(shadow,-1.886,.344,.039);
    for(const d of sides){
      sleeve(steel,d*1.34,.359,.185);
      sleeve(sage,d*1.34,.362,.117);
      sleeve(shadow,d*.485,.347,.073);
      part(cap,iron,...point(x,y,d*2.373),1,1,1,axis(pitch+d*halfPi));
      drum(rubber,...point(x,y,d*2.349),.296,.034,halfPi+pitch);
      drum(d===1?shadow:steel,...point(x,y,d*2.369),.226,.015,halfPi+pitch);
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3;
        part(nut,sage,...point(x+.316*Math.cos(a),y+.316*Math.sin(a),d*2.413),
          .019,.022,.019,axis(halfPi+pitch));
      }
      for(const side of sides){
        box(field,...point(x+.143*side,y,d*2.387),.037,.27,.029,pitch);
        box(sage,...point(x+.34*side,y,d*.9),.022,.058,.646,pitch);
      }
    }
  }
}

// Keep the original body vertex order for the mission light bake. The
// fittings share one additional indexed mesh and the normal distance tiers.
function fittings({box,bar,part}){
  // Hatch hinge, grab handle, and rain gutters around the roof access path.
  box(shadow,-.54,3.094,-2.086,.55,.094,.18);
  box(steel,-.54,3.157,-2.086,.55,.065,.073);
  for(const d of sides){
    box(field,-.54+d*.178,3.167,-2.157,.091,.075,.215);
    box(iron,-.54+d*.105,3.198,-2.82,.039,.082,.048);
    box(shadow,d*1.173,3.058,-2.773,.064,.058,1.847);
    bar(steel,[d*1.173,3.074,-3.47],[d*1.173,3.21,-3.288],.04);
    bar(steel,[d*1.173,3.21,-3.288],[d*1.173,3.21,-2.232],.04);
    bar(steel,[d*1.173,3.21,-2.232],[d*1.173,3.074,-2.05],.04);
    box(iron,d*1.173,3.134,-2.76,.045,.148,.048);

    // Outrigger telescoping sleeves, piston top caps and paired return hoses.
    for(const z of [-.6,3.48]){
      box(olive,d*1.73,1.282,z,.082,.357,.397);
      box(steel,d*1.78,1.282,z,.04,.265,.294);
      part(nut,iron,d*2.14,1.471,z,.147,.041,.147);
      part(nut,alloy,d*2.14,1.504,z,.072,.036,.072);
      for(const side of sides){
        const line=z+side*.083;
        box(steel,d*1.568,1.464,line,.085,.083,.077);
        bar(rubber,[d*1.568,1.504,line],[d*1.701,1.585,line],.036);
        bar(rubber,[d*1.701,1.585,line],[d*1.929,1.55,line],.036);
        bar(rubber,[d*1.929,1.55,line],[d*2.02,1.444,line],.036);
        box(iron,d*2.02,1.414,line,.084,.092,.066);
        bar(field,[d*1.451,1.214,z+side*.146],[d*1.688,1.396,z+side*.146],.055);
      }
    }

    // Diagonal webs tie the two rack hoops into the central pivot beam.
    for(const end of sides){
      const x=d*1.137;
      for(const h of [-.672,.672]){
        bar(olive,point(x,0,end*.33),point(x,h,end*1.34),.071);
        box(edge,...point(x,h,end*1.34),.082,.149,.186,pitch);
      }
      box(iron,...point(x,0,end*1.34),.123,.263,.221,pitch);
      box(ochre,...point(d*1.205,0,end*1.34),.025,.166,.069,pitch);
    }
  }
  box(alloy,-.54,3.243,-2.82,.247,.037,.047);

  // Raised cable trays run along the crowns of the upper tubes. Each
  // conduit terminates at a junction box just behind the warning band.
  for(const x of [-.73,0,.73]){
    box(shadow,...point(x,.714,0),.151,.058,3.48,pitch);
    box(sage,...point(x,.75,0),.104,.024,3.41,pitch);
    box(iron,...point(x,.742,-1.696),.226,.116,.232,pitch);
    box(steel,...point(x,.808,-1.696),.19,.027,.19,pitch);
    for(const z of [-.485,.485])box(alloy,...point(x,.749,z),.169,.056,.067,pitch);
    for(const y of [-.36,.36])for(const end of sides){
      box(iron,...point(x,y,end*2.392),.288,.059,.034,pitch);
      box(end<0?ochre:steel,...point(x,y,end*2.414),.078,.104,.025,pitch);
    }
  }
}

export function launcher(){
  const kit=assembly('Mobile air defence');
  wheels(kit);
  cabin(kit);
  platform(kit);
  rack(kit);
  const model=kit.finish();
  const hardware=assembly('Launcher fittings');
  fittings(hardware);
  model.add(hardware.finish().children[0]);
  // Dust accumulates along the running gear, while exposed upper edges bleach in the sun.
  const {position,normal,color}=model.children[0].geometry.attributes;
  const tint=new T.Color(),dust=new T.Color(0x917c5c);
  for(let j=0;j<position.count;j++){
    const y=position.getY(j),ny=normal.getY(j);
    tint.fromBufferAttribute(color,j)
      .multiplyScalar(.96+.14*ny+.043*Math.min(2,y))
      .lerp(dust,.135*Math.max(0,1-y*.81));
    color.setXYZ(j,tint.r,tint.g,tint.b);
  }
  return model;
}
