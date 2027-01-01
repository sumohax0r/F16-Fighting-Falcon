import * as T from './three.module.js';
import {assembly,iron,rubber,alloy,ochre,olive,warm,red,sides,halfPi} from './ground-kit.js';

const sage=0x838b69, shadow=0x434c3c, field=0x596348, edge=0x9ba283,
  soot=0x131d20, steel=0x526063, tread=0x292c2d, worn=0x35393a, lens=0x345461;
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
        box(j%3?tread:worn,x+.112*side,.6+.571*Math.cos(a),z+.571*Math.sin(a),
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

// Keep the original body vertex order for the mission light bake.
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

// Work in the inclined rack's frame so the bands, locks and wiring stay
// concentric with their canisters.
function tubeHardware({box,bar,part}){
  const seal=new T.TorusGeometry(.244,.013,5,20);
  const face=axis(pitch),along=axis(halfPi+pitch);
  for(const x of [-.73,0,.73]){
    for(const y of [-.36,.36]){
      for(const d of sides){
        part(seal,d<0?alloy:steel,...point(x,y,d*2.369),1,1,1,face);
        for(const u of sides){
          // Paired locking dogs with exposed pins and a slot in the end plate.
          box(soot,...point(x,y+.147*u,2.38*d),.161,.067,.016,pitch);
          box(steel,...point(x,y+.143*u,2.393*d),.12,.024,.017,pitch);
          box(sage,...point(x+.143*u,y,2.408*d),.059,.105,.021,pitch);
          part(nut,iron,...point(x+.143*u,y,2.427*d),.023,.018,.023,along);
        }
        part(shell,iron,...point(x,y,d*2.206),.347,.078,.347,along);
        part(shell,edge,...point(x,y,d*2.222),.349,.019,.349,along);
      }
    }
    // Armoured conduit and paired plugs between the inspection boxes.
    for(const u of sides){
      const a=x+u*.037;
      for(const d of sides){
        box(rubber,...point(a,.773,.82*d),.023,.022,1.54,pitch);
        box(steel,...point(a,.787,1.557*d),.041,.043,.103,pitch);
        box(iron,...point(x+u*.166,.71,1.34*d),.15,.076,.208,pitch);
      }
    }
    for(const z of [-.991,0,.991]){
      box(steel,...point(x,.774,z),.183,.038,.062,pitch);
      box(alloy,...point(x,.798,z),.129,.017,.049,pitch);
    }
    box(soot,...point(x,.741,1.677),.221,.116,.215,pitch);
    box(olive,...point(x,.803,1.677),.193,.033,.173,pitch);
  }
  // A guarded feed runs down either side of the frame with the slack
  // loop outside the pivot. Clamps follow the actual slope of the beam.
  for(const d of sides){
    const x=d*1.195;
    for(const u of sides){
      const cable=new T.CatmullRomCurve3([
        point(.73*d,.785,1.58*u),point(1.018*d,.87,1.58*u),
        point(x,.736,1.58*u),point(x,.171,1.58*u),point(x,.032,1.342*u),
        point(x,.032,.563*u),point(1.237*d,-.16,.345*u),[1.382*d,3.153,1.7+.166*u]
      ].map(p=>new T.Vector3(...p)));
      part(new T.TubeGeometry(cable,26,.023,6),rubber,0,0,0,1,1,1);
      for(const z of [.6,.96]){
        box(steel,...point(x,.032,z*u),.082,.091,.079,pitch);
        box(alloy,...point(1.239*d,.032,z*u),.018,.069,.042,pitch);
      }
      for(const h of [-.476,.476]){
        const z=.904*u;
        box(shadow,...point(1.153*d,h,z),.071,.212,.367,pitch);
        box(sage,...point(1.194*d,h,z),.023,.175,.321,pitch);
        for(let j=-1;j<=1;j++)
          box(iron,...point(1.213*d,h,z+.084*j),.019,.129,.034,pitch+.36);
      }
    }
    for(const h of [-.36,.36]){
      // Tube identification bands on the exposed side, clear of the frames.
      box(shadow,...point(1.073*d,h,0),.023,.175,.597,pitch);
      box(edge,...point(1.091*d,h,-.21),.017,.125,.105,pitch);
      for(let j=0;j<3;j++)
        box(edge,...point(1.091*d,h+.041*(j-1),.058),.017,.018,.336-.053*j,pitch);
    }
  }
}

function hydraulics({box,drum,bar,part}){
  const line=new T.TorusGeometry(.131,.018,5,16);
  const across=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),halfPi);
  for(const d of sides){
    const axle=axis(0,-d*halfPi);
    // Slew motor, elevation cylinders, ram clevises and return line.
    const start=new T.Vector3(d*1.176,1.833,.718);
    const end=new T.Vector3(...point(d*1.163,-.57,-1.34));
    const delta=end.clone().sub(start);
    const piston=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.clone().normalize());
    box(shadow,start.x,1.444,start.z,.323,.086,.419);
    for(const u of sides)box(field,start.x+u*.084,1.646,start.z,.062,.408,.178);
    for(const [t,h,r,color] of [[.5,1,.056,alloy],[.276,.552,.098,shadow],[.53,.055,.113,steel]]){
      const p=start.clone().addScaledVector(delta,t);
      part(shell,color,p.x,p.y,p.z,r,h*delta.length(),r,piston);
    }
    for(const p of [start,end]){
      drum(iron,p.x,p.y,p.z,.128,.208,0,halfPi);
      part(nut,sage,p.x+.122*d,p.y,p.z,.072,.053,.072,axle);
    }
    drum(iron,1.172*d,1.869,2.287,.211,.499);
    drum(sage,1.172*d,2.131,2.287,.196,.064);
    for(let j=0;j<5;j++)box(steel,1.372*d,1.733+j*.071,2.287,.061,.031,.215);
    part(line,steel,1.455*d,3,1.7,1,1,1,across);
    part(nut,sage,1.477*d,3,1.7,.081,.072,.081,axle);
    const hose=new T.CatmullRomCurve3([
      [1.303*d,2.12,2.287],[1.411*d,2.277,2.229],[1.404*d,2.347,1.922],
      [1.389*d,2.541,1.69],[1.384*d,2.74,1.6]
    ].map(p=>new T.Vector3(...p)));
    part(new T.TubeGeometry(hose,17,.028,6),rubber,0,0,0,1,1,1);
    // Service markings, reach gauges and carrying handles on each jack.
    for(const z of [-.6,3.48]){
      for(const u of sides){
        const side=z+u*.181;
        box(ochre,1.534*d,1.284,side,.317,.182,.023);
        for(let j=-1;j<=1;j++)box(iron,d*(1.536+j*.099),1.284,side+.018*u,.041,.191,.016,0,0,d*.354);
        box(iron,d*2.138,.223,z+.236*u,.288,.04,.034);
        for(const x of [2.015,2.261])box(iron,d*x,.183,z+.236*u,.041,.109,.034);
        box(steel,d*2.245,.463,z+.092*u,.043,.331,.027);
        for(let j=0;j<4;j++)
          box(j%2?iron:ochre,d*2.272,.374+.054*j,z+.092*u,.016,.029,.053);
        part(nut,alloy,d*1.414,1.391,side,.026,.047,.026,axis(halfPi));
      }
    }
  }
}

function fieldKit({box,drum,bar,part}){
  // Low-profile tool chests sit in the gap between cab and turntable.
  for(const d of sides){
    const x=d*.664;
    box(shadow,x,1.609,-1.025,1.171,.414,.926);
    box(iron,x,1.836,-1.025,1.191,.067,.944);
    box(olive,x,1.882,-1.025,1.158,.069,.922);
    box(field,x,1.926,-1.025,1.038,.028,.813);
    for(let i=-2;i<=2;i++)box(sage,x+i*.18,1.945,-1.025,.074,.041,.694);
    for(const u of sides){
      box(steel,x+.392*u,1.799,-.536,.106,.178,.056);
      box(alloy,x+.392*u,1.775,-.492,.076,.068,.047);
      box(steel,d*1.296,1.703,-1.025+u*.155,.132,.085,.051);
    }
    box(iron,d*1.358,1.703,-1.025,.04,.047,.342);

    // Split armoured visor, branch guards around lamps, and a folded step.
    box(field,d*.584,2.846,-3.884,1.107,.053,.253,.18);
    box(edge,d*.584,2.824,-4.014,1.113,.02,.027);
    for(const u of [.187,.942]){
      bar(steel,[d*u,2.754,-3.806],[d*u,2.819,-3.994],.027);
      box(shadow,d*u,2.731,-3.814,.089,.075,.054,.199);
    }
    bar(shadow,[d*1.248,2.072,-3.452],[d*1.211,2.841,-3.296],.038);
    box(iron,d*1.283,2.09,-2.891,.08,.035,1.514);
    for(const a of sides){
      box(iron,d*(.958+a*.124),1.495,-4.18,.021,.311,.022);
      box(shadow,d*(.958+a*.124),1.497,-4.129,.025,.043,.111);
      box(steel,d*1.369,1.676,-2.854+.405*a,.032,.181,.027);
      for(const y of [1.54,1.863])box(iron,1.389*d,y,-3.649+.048*a,.027,.052,.026);
    }
    // Two short identification chevrons stamped into the recessed door.
    for(const z of [-3.014,-2.754])for(const u of sides)
      box(edge,d*1.365,1.696+u*.047,z,.019,.036,.182,u*.493);
    for(const y of [.568,.856]){
      for(let j=-2;j<=2;j++)box(iron,d*1.227,y+.043,-1.924+j*.071,.247,.021,.042);
      box(sage,1.376*d,y,-1.924,.021,.037,.38);
    }
    for(const y of [1.323,1.961])box(iron,d*1.331,y,-2.035,.146,.068,.071);
    box(steel,d*1.409,1.643,-2.035,.041,.699,.043);
    for(const z of [-1.073,-.314])for(const y of [.57,.999])
      part(nut,alloy,1.395*d,y,z,.029,.033,.029,axis(0,halfPi));
    drum(iron,1.382*d,.891,-.717,.111,.092,0,halfPi);
    drum(olive,1.443*d,.891,-.717,.089,.046,0,halfPi);
    box(steel,d*1.475,.891,-.717,.026,.037,.137,.48);
    box(steel,d*1.089,.551,3.871,.431,.061,.033);
    for(let j=-2;j<=2;j++)
      box(tread,d*1.089+j*.074,.835,3.865,.038,.421,.026);
    box(iron,d*.997,.941,4.109,.441,.035,.025);
    for(const u of sides)box(iron,d*.997+.183*u,.941,4.085,.035,.218,.087);
  }
  // Escape hatch fasteners and a sprung whip base at the rear corner.
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    part(nut,steel,-.54+.407*Math.cos(a),3.158,-2.59+.407*Math.sin(a),.022,.036,.022);
  }
  for(const u of sides)box(sage,-.54+u*.183,3.158,-2.589,.041,.043,.608);
  drum(shadow,1.023,3.098,-1.984,.11,.154);
  for(let i=0;i<5;i++)drum(i%2?iron:rubber,1.023,3.19+i*.035,-1.984,.064-i*.005,.037);
  bar(iron,[1.023,3.336,-1.984],[1.023,4.478,-1.878],.018);
  box(ochre,1.023,4.469,-1.878,.022,.064,.022,.093);
}

function cabRoof({part,box,drum}){
  // A rolled rain cover lies across the front of the roof, clear of the
  // hatch. Pinch the roll under each strap and turn the ends back in.
  const half=[[.233,0],[.227,.37],[.219,.527],[.194,.608],[.194,.692],
    [.217,.756],[.221,.914],[.207,.987],[.174,1.006],[.149,.992],[.147,.963]];
  const roll=spin([...half.slice(1).reverse().map(([r,x])=>[r,-x]),...half],16);
  const across=axis(0,-halfPi);
  const y=3.306,z=-3.451;
  part(roll,worn,0,y,z,.91,1,1,across);
  for(const d of sides){
    const x=.65*d;
    drum(rubber,.963*d,y,z,.154,.027,0,halfPi);
    drum(tread,.981*d,y,z,.109,.026,0,halfPi);
    drum(rubber,.996*d,y,z,.054,.016,0,halfPi);
    box(shadow,x,3.096,z,.172,.092,.518);
    part(band,field,x,y,z,.191,.101,.21,across);
    box(alloy,x,y,z-.218,.13,.098,.028);
    box(iron,x,y,z-.235,.087,.06,.013);
    box(ochre,x,y,z-.247,.098,.022,.017);
  }

  // The offset intake has a dark grille behind the ribs of its rain cap.
  const x=1.319,b=-1.572;
  drum(shadow,x,2.538,b,.122,1.294);
  for(const h of [2.034,2.781]){
    box(iron,1.208,h,-1.701,.234,.124,.246);
    drum(steel,x,h,b,.137,.073);
  }
  drum(field,x,3.167,b,.174,.072);
  drum(rubber,x,3.291,b,.155,.183);
  for(let j=0;j<10;j++){
    const a=j*Math.PI/5;
    box(steel,x+.156*Math.sin(a),3.291,b+.156*Math.cos(a),.024,.184,.028,0,a);
  }
  drum(olive,x,3.404,b,.199,.058);
  drum(sage,x,3.441,b,.166,.024);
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
  tubeHardware(hardware);
  hydraulics(hardware);
  fieldKit(hardware);
  cabRoof(hardware);
  const detail=hardware.finish().children[0];
  detail.name=detail.parent.name;
  detail.userData.closeFittings=true;
  model.add(detail);
  // Dust accumulates along the running gear, while exposed upper edges bleach in the sun.
  const {position,normal,color,finishCode}=model.children[0].geometry.attributes;
  const tint=new T.Color(),dust=new T.Color(0x917c5c);
  const sky=new T.Color(0x6e8e99),dash=new T.Color(0x172a31);
  for(let j=0;j<position.count;j++){
    const y=position.getY(j),ny=normal.getY(j);
    tint.fromBufferAttribute(color,j);
    if(finishCode.getX(j)===3)tint.copy(y>2.5?sky:dash);
    tint.multiplyScalar(.96+.14*ny+.043*Math.min(2,y))
      .lerp(dust,.135*Math.max(0,1-y*.81));
    color.setXYZ(j,tint.r,tint.g,tint.b);
  }
  return model;
}
