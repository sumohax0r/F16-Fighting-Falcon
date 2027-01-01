import * as T from './three.module.js';
import {assembly,dish,iron,rubber,alloy,ivory,ochre,vermilion,red,warm,sides,halfPi} from './ground-kit.js';

const charcoal=0x10191c,steel=0x596569,bright=0xc3ceca,amber=0xc77a18,edge=0xffc453;
const axle=s=>new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-s*halfPi);
const spin=(profile,n=28)=>new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),n);
const casing=spin([[.34,-.24],[.44,-.246],[.52,-.225],[.57,-.19],[.586,-.14],
  [.586,.14],[.57,.19],[.52,.225],[.465,.243],[.41,.247],[.35,.226],[.34,-.24]]);
const rim=spin([[.35,.186],[.364,.24],[.354,.26],[.324,.262],[.309,.25],[.30,.21],
  [.265,.193],[.19,.226],[.17,.26],[.10,.26]],24);
const nut=new T.CylinderGeometry(1,1,1,6);
const vent=new T.CylinderGeometry(1,1,1,8);
const band=spin([[.461,.244],[.466,.248],[.475,.247],[.479,.24]]);
const fanGuard=spin([[.377,0],[.377,.084],[.4,.084],[.4,0]]);
const tireStations=[-2.8,1.79,3.16];

// Stack rounded horizontal sections. Each row gives height, half width,
// front, rear and corner radius, followed by the paint for its lower edge.
function shell({part},rows){
  function ring([y,w,f,b,r]){
    const points=[];
    for(const [x,z,a] of [[w-r,f+r,-1],[w-r,b-r,0],[r-w,b-r,1],[r-w,f+r,2]]){
      for(let j=0;j<=3;j++){
        const t=(a+j/3)*halfPi;
        points.push([x+r*Math.cos(t),y,z+r*Math.sin(t)]);
      }
    }
    return points;
  }
  let prev=ring(rows[0]);
  for(let k=1;k<rows.length;k++){
    const next=ring(rows[k]),p=[],i=[];
    for(let j=0;j<next.length;j++){
      const h=(j+1)%next.length,l=p.length/3;
      p.push(...prev[j],...next[j],...next[h],...prev[h]);
      i.push(l,l+1,l+2,l,l+2,l+3);
    }
    for(const cap of [k===1&&prev,k===rows.length-1&&next]){
      if(!cap)continue;
      const l=p.length/3;
      p.push(...cap.flat());
      for(let j=1;j<cap.length-1;j++)i.push(l,...(cap===prev?[l+j,l+j+1]:[l+j+1,l+j]));
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setIndex(i);
    g.computeVertexNormals();
    part(g,rows[k][5],0,0,0,1,1,1);
    prev=next;
  }
}

function runningGear(kit){
  const {box,part,drum,bar}=kit;
  for(const z of tireStations){
    drum(iron,0,.6,z,.107,2.22,0,halfPi);
    drum(rubber,0,.6,z,.212,.44,0,halfPi);
  }
  for(const s of sides){
    const q=axle(s);
    box(iron,.63*s,.93,0,.19,.36,7.95);
    for(const z of tireStations){
      const x=s*1.09;
      part(casing,0x242728,x,.6,z,1,1,1,q);
      part(band,0x35393a,x,.6,z,1,1,1,q);
      part(rim,alloy,x,.6,z,1,1,1,q);
      drum(iron,s*1.055,.6,z,.339,.43,0,halfPi);
      drum(steel,s*1.307,.6,z,.151,.105,0,halfPi);
      drum(amber,s*1.37,.6,z,.171,.073,0,halfPi);
      drum(iron,s*1.415,.6,z,.097,.037,0,halfPi);
      drum(steel,s*1.441,.6,z,.065,.021,0,halfPi);
      for(let j=0;j<8;j++){
        const t=j*Math.PI/4;
        part(vent,charcoal,s*1.291,.6+.248*Math.sin(t),z+.248*Math.cos(t),.047,.072,.047,q);
        part(nut,bright,s*1.414,.6+.13*Math.sin(t),z+.13*Math.cos(t),.023,.031,.023,q);
      }
      for(let j=0;j<28;j++){
        const t=j*Math.PI/14;
        for(const a of sides){
          box(j%4===1?0x292c2d:rubber,x+a*.096,.6+.58*Math.cos(t),z+.58*Math.sin(t),
            .195,.033,.091,t,a*.13);
        }
      }
      for(let j=0;j<3;j++)box(steel,.636*s,.745+j*.038,z,.142,.034,1.07-j*.18);
      // Rolled fender with a narrow bright outer return.
      for(let j=-4;j<=4;j++){
        const a=j*.275;
        for(const [r,w,h,c,offset] of [[.661,.47,.065,iron,1.148],[.68,.049,.075,z<0?edge:alloy,1.39]]){
          box(c,s*offset,.6+r*Math.cos(a),z+r*Math.sin(a),w,h,.188,a);
        }
      }
      box(rubber,1.14*s,.598,z+.643,.445,.648,.035);
      box(steel,1.14*s,.858,z+.667,.441,.052,.025);
    }
    // Strapped diesel tank and perforated cab steps.
    drum(steel,1.026*s,.789,-.79,.322,1.26,halfPi);
    for(const z of [-1.26,-.34]){
      drum(iron,1.026*s,.789,z,.337,.088,halfPi);
      box(alloy,1.366*s,.78,z,.024,.1,.077);
    }
    drum(alloy,1.287*s,.962,-.79,.087,.109,0,halfPi);
    box(amber,1.068*s,.888,-1.851,.316,.635,.47);
    for(const h of [.59,.884,1.178]){
      box(iron,1.21*s,h,-1.851,.39,.063,.458);
      box(alloy,1.404*s,h,-1.851,.024,.044,.452);
      for(let j=-2;j<=2;j++)box(steel,1.31*s,h+.037,-1.851+j*.079,.161,.016,.034);
    }
    box(amber,1.13*s,1.02,-3.704,.334,.56,.502);
    box(iron,1.026*s,.762,.461,.606,.658,.972);
    box(steel,1.334*s,.766,.461,.031,.543,.846);
    for(const z of [.184,.739])box(alloy,1.367*s,.948,z,.044,.094,.088);
    bar(iron,[.64*s,1,3.6],[1.2*s,1.22,3.91],.1);
  }
}

function cab(kit){
  const {box,bar,drum}=kit;
  shell(kit,[
    [.667,1.215,-4.05,-3.601,.113],
    [.745,1.321,-4.137,-3.575,.185,iron],
    [1.055,1.321,-4.137,-3.575,.185,steel],
    [1.113,1.27,-4.059,-3.607,.12,alloy]
  ]);
  shell(kit,[
    [1.088,1.167,-3.946,-1.622,.115],
    [1.317,1.271,-3.995,-1.622,.171,amber],
    [1.92,1.293,-4.014,-1.629,.191,ochre],
    [2,1.277,-4.003,-1.635,.19,edge],
    [2.057,1.256,-3.961,-1.643,.18,ochre],
    [2.086,1.247,-3.937,-1.65,.173,rubber],
    [2.935,1.196,-3.753,-1.681,.145,0x315569],
    [2.976,1.196,-3.743,-1.68,.145,rubber],
    [2.999,1.267,-3.966,-1.63,.139,amber],
    [3.061,1.267,-3.966,-1.63,.139,ochre],
    [3.122,1.176,-3.762,-1.705,.17,edge],
    [3.15,.91,-3.504,-1.903,.204,ochre]
  ]);
  // Radiator surround, black intake and polished louvre edges.
  box(iron,0,1.583,-4.024,1.523,.759,.085);
  box(charcoal,0,1.583,-4.073,1.433,.683,.028);
  for(let i=-5;i<=5;i++)box(iron,i*.126,1.58,-4.094,.022,.648,.018);
  for(let j=0;j<5;j++){
    box(steel,0,1.305+j*.134,-4.113,1.428,.063,.048,.2);
    box(j===4?bright:alloy,0,1.324+j*.134,-4.142,1.428,.018,.016);
  }
  box(iron,0,1.669,-4.15,.305,.185,.033);
  for(const s of sides)box(edge,s*.053,1.669,-4.17,.136,.052,.025,0,0,s*.479);
  box(rubber,0,.862,-4.146,.637,.214,.039);
  box(ivory,0,.862,-4.169,.586,.163,.019);
  for(let j=-2;j<=2;j++)box(iron,.078*j,.862,-4.182,.037,.089,.008);
  for(const i of [-1,0,1]){
    box(rubber,i*.293,3.044,-3.978,.156,.087,.059);
    box(warm,i*.293,3.044,-4.016,.123,.055,.038,0,0,0,true);
  }
  bar(rubber,[0,2.058,-3.965],[0,2.964,-3.776],.087);
  bar(ochre,[0,2.062,-4.001],[0,2.965,-3.805],.054);
  for(const s of sides){
    box(iron,s*.965,1.466,-4.026,.386,.417,.079);
    box(charcoal,s*.965,1.466,-4.071,.343,.37,.025);
    box(ochre,s*.965,1.589,-4.099,.302,.077,.042,0,0,0,true);
    for(const x of [.881,1.047]){
      drum(bright,s*x,1.395,-4.104,.083,.068,halfPi);
      drum(warm,s*x,1.395,-4.143,.066,.022,halfPi,0,true);
    }
    box(iron,s*.938,.89,-4.143,.421,.242,.061);
    box(rubber,s*.938,.89,-4.179,.35,.174,.017);
    box(ivory,s*.938,.89,-4.196,.197,.074,.029);
    for(const x of [.513,1.202])drum(alloy,s*x,.89,-4.137,.035,.054,halfPi);
    // Raked pillars and a twin-arm mirror bracket.
    bar(ochre,[1.183*s,2.009,-3.901],[1.14*s,2.984,-3.693],.165);
    bar(rubber,[1.075*s,2.055,-3.956],[1.031*s,2.981,-3.756],.054);
    bar(ochre,[1.172*s,2.01,-1.833],[1.122*s,2.99,-1.859],.295);
    bar(iron,[1.244*s,2.051,-2.367],[1.194*s,2.991,-2.367],.067);
    bar(iron,[1.227*s,2.144,-3.702],[1.535*s,2.324,-3.727],.049);
    bar(iron,[1.158*s,2.895,-3.565],[1.535*s,2.759,-3.727],.049);
    box(rubber,s*1.535,2.531,-3.725,.211,.497,.114,.064);
    box(steel,s*1.535,2.531,-3.786,.173,.41,.059,.064);
    box(0x345461,s*1.535,2.531,-3.663,.169,.44,.019,.064);
    box(iron,s*1.535,2.428,-3.646,.198,.022,.018,.064);
    drum(iron,s*.864,2.03,-3.998,.054,.068,halfPi);
    bar(rubber,[s*.864,2.03,-4.032],[s*.492,2.232,-3.974],.032);
    bar(rubber,[s*.153,2.18,-3.963],[s*.907,2.289,-3.94],.043);
    box(ivory,s*1.296,1.712,-2.798,.018,.122,1.933);
    for(const z of [-3.612,-1.986]){
      bar(amber,[1.278*s,1.342,z],[1.3*s,1.99,z],.022);
      box(steel,s*1.29,1.469,z,.045,.108,.058);
    }
    box(amber,s*1.297,1.879,-2.225,.042,.145,.332);
    box(rubber,s*1.32,1.884,-2.229,.053,.058,.272);
    box(iron,s*1.167,2.379,-1.729,.169,.443,.073);
    for(let j=0;j<3;j++)box(steel,s*1.286,1.442,-2.813+j*.163,.052,.131,.073,.21);
    drum(iron,s*.862,3.167,-2.832,.198,.117);
    drum(amber,s*.862,3.344,-2.832,.154,.273,0,0,true);
    drum(warm,s*.862,3.348,-2.832,.159,.082,0,0,true);
    drum(edge,s*.862,3.478,-2.832,.141,.026);
  }
}

// Bake the reflected horizon separately for each window. The rear panes
// sit above the windshield midpoint, and the mirrors catch more sky.
function glazing({position,color,finishCode}){
  const cab=[new T.Color(0x182f3c),new T.Color(0x608399)];
  const rear=[new T.Color(0x1a3441),new T.Color(0x53788b)];
  const mirror=[new T.Color(0x3b5864),new T.Color(0xabced9)];
  for(let j=0;j<finishCode.count;j++){
    if(finishCode.getX(j)!==3)continue;
    const aft=position.getZ(j)>0;
    const pane=aft?rear:Math.abs(position.getX(j))>1.4?mirror:cab;
    const shade=position.getY(j)>(aft?3.045:2.5)?pane[1]:pane[0];
    color.setXYZ(j,shade.r,shade.g,shade.b);
  }
}

export function truck(){
  const kit=assembly('Relay maintenance truck');
  runningGear(kit);
  cab(kit);
  equipment(kit);
  serviceFittings(kit);
  const model=kit.finish();
  const workshop=assembly('Relay wiring and service hardware');
  terminal(workshop);
  compartments(workshop);
  roadGear(workshop);
  roofAccess(workshop);
  const detail=workshop.finish().children[0];
  detail.name=detail.parent.name;
  detail.userData.closeFittings=true;
  model.add(detail);
  glazing(model.children[0].geometry.attributes);
  // The sortie pool can give a damaged slot to an intact convoy member
  // on rewind. Save the original buffers only for trucks actually hit.
  let stage=0,original;
  model.userData.animate=(_,actor,_flight,story)=>{
    const escort=story?.truck===actor;
    const disabled=escort&&story.disabled;
    const hits=actor.dead?3:Math.min(3,(escort&&story.hits)||actor.hits||0);
    const state=disabled?-1:hits;
    if(state===stage)return;
    stage=state;
    original??=model.children.map(({geometry:{attributes:{position,color}}})=>
      [position.array.slice(),color.array.slice()]);
    model.children.forEach(({geometry},i)=>{
      const {position,color}=geometry.attributes;
      const [p,c]=original[i];
      position.array.set(p);
      color.array.set(c);
      if(state)for(let j=0;j<p.length;j+=3){
        const x=p[j],y=p[j+1],z=p[j+2];
        // Glacier Pass loses a front axle but keeps the terminal live.
        if(disabled){
          const axle=Math.max(0,1-Math.abs(z+2.8)/.92)*Math.max(0,1-y/1.35);
          position.array[j]+=.52*axle;
          position.array[j+1]-=.14*Math.min(1,y)*Math.max(0,-z/4.25);
          for(let k=j;k<j+3;k++)color.array[k]*=1-.88*axle;
          continue;
        }
        // Buckle the right shutter and its guides, then shear the
        // aerials towards the cab. Lamp vertices follow the same field.
        const dent=Math.max(0,1-((x-1.3)**2+(y-2.9)**2+(z-1.2)**2)/2);
        const bend=hits>=2?Math.max(0,y-3.75):0;
        const crush=hits===3?Math.max(0,y-1.35):0;
        position.array[j]-=.32*dent+.15*bend;
        position.array[j+1]-=.18*dent+.34*bend+.36*crush;
        position.array[j+2]-=.65*bend;
        const scorch=hits===3?.91:Math.min(.94,dent+.46*bend);
        for(let k=j;k<j+3;k++)color.array[k]*=1-scorch;
      }
      position.needsUpdate=color.needsUpdate=true;
    });
    model.children[1].visible=hits<3;
  };
  return model;
}

function equipment(kit){
  const {box,bar,drum}=kit;
  shell(kit,[
    [1.121,1.055,-1.527,3.951,.116],
    [1.316,1.208,-1.527,3.951,.116,iron],
    [1.343,1.359,-1.547,3.971,.121,amber],
    [1.45,1.359,-1.547,3.971,.121,ochre],
    [1.485,1.256,-1.459,3.885,.122,edge],
    [1.837,1.256,-1.459,3.885,.122,0xc7cdc5],
    [2.14,1.256,-1.459,3.885,.122,vermilion],
    [3.512,1.256,-1.459,3.885,.122,ivory],
    [3.59,1.297,-1.51,3.936,.165,alloy],
    [3.687,1.297,-1.51,3.936,.165,steel],
    [3.733,1.212,-1.432,3.858,.158,bright]
  ]);
  box(iron,0,.964,3.883,2.58,.334,.229);
  box(steel,0,.736,3.998,2.606,.142,.182);
  for(const s of sides){
    for(const z of [-1.296,3.721]){
      box(iron,1.272*s,2.52,z,.074,2.12,.103);
      box(alloy,1.302*s,2.535,z,.029,1.916,.051);
      box(ochre,1.318*s,3.472,z,.039,.104,.159,0,0,0,true);
    }
    // Roller shutters with dark guides and locking handles.
    for(const z of [-.437,1.214,2.865]){
      box(iron,1.271*s,2.791,z,.045,1.226,1.536);
      box(steel,1.296*s,2.791,z,.017,1.152,1.421);
      for(let j=0;j<8;j++){
        const y=2.31+j*.137;
        box(j<2?0x909ea0:0xa4b1b2,1.31*s,y,z,.023,.119,1.376);
        box(bright,1.323*s,y+.049,z,.012,.014,1.362);
      }
      box(rubber,1.329*s,2.368,z,.029,.14,.461);
      box(steel,1.354*s,2.388,z,.044,.051,.347);
      for(const a of sides){
        box(bright,s*1.31,2.793,z+a*.732,.044,1.175,.037);
        box(ivory,s*1.263,1.989,z+a*.473,.019,.127,.393);
        box(iron,s*1.269,1.651,z+a*.648,.029,.133,.079);
      }
      box(alloy,1.268*s,1.652,z,.029,.183,1.139);
      box(steel,1.289*s,1.658,z,.039,.091,.211);
    }
    // Split rear doors, grab bars, reflective chevrons and tail clusters.
    box(iron,s*.607,2.565,3.902,1.176,1.833,.049);
    box(ivory,s*.607,2.565,3.933,1.097,1.757,.035);
    box(rubber,s*.84,3.045,3.968,.491,.532,.044);
    box(0x315569,s*.84,3.045,3.991,.424,.463,.018);
    for(let j=0;j<3;j++){
      box(iron,s*1.174,1.882+j*.666,3.969,.189,.072,.059);
      box(vermilion,s*.875,1.874+j*.286,3.965,.506,.139,.026,0,0,s*.396);
    }
    for(const h of [1.569,2.372,3.486])box(steel,s*.494,h,3.998,.077,.068,.245);
    box(iron,s*.494,2.634,4.104,.065,2.216,.061);
    bar(iron,[s*.494,3.729,4.104],[s*.494,3.705,3.75],.063);
    for(let j=0;j<3;j++){
      box([red,ivory,ochre][j],s*(1.144-j*.156),.991,4.021,.138,.148,.061,0,0,0,true);
    }
    box(iron,1.162*s,3.81,1.214,.053,.063,5.111);
    for(let j=0;j<=4;j++)box(steel,1.162*s,3.753,-1.299+j*1.254,.085,.13,.084);
  }
  for(let j=0;j<8;j++)box(alloy,0,1.602+j*.295,4.104,.985,.048,.066);
  box(iron,0,1.151,4.012,.664,.219,.093);
  box(ivory,0,1.151,4.068,.561,.156,.027);

  // Roof heat exchanger and fan guards.
  shell(kit,[
    [3.72,.953,-1.258,.248,.119],
    [3.918,.953,-1.258,.248,.119,iron],
    [3.975,.89,-1.221,.193,.09,alloy]
  ]);
  for(const s of sides){
    const x=.443*s;
    drum(rubber,x,3.982,-.508,.393,.028);
    kit.part(fanGuard,steel,x,3.971,-.508,1,1,1);
    for(let j=0;j<7;j++){
      const a=j*Math.PI*2/7;
      box(steel,x+.194*Math.sin(a),4.006,-.508+.194*Math.cos(a),.1,.021,.311,0,a+.267);
    }
    drum(alloy,x,4.013,-.508,.085,.048);
    for(let j=-4;j<=4;j++)box(iron,x+.079*j,4.05,-.508,.019,.023,2*Math.sqrt(.39**2-(j*.079)**2));
    for(let j=0;j<7;j++)box(steel,s*.959,3.821,-1.014+.166*j,.018,.137,.082,.225);
  }

  drum(steel,0,3.794,1.4,.455,.147);
  drum(rubber,0,3.909,1.4,.322,.117);
  drum(alloy,0,4.105,1.4,.211,.354);
  drum(iron,0,4.257,1.4,.268,.128);
  for(const s of sides){
    bar(iron,[.282*s,3.851,1.405],[.215*s,4.379,1.283],.104);
    drum(amber,.264*s,4.38,1.286,.134,.135,0,halfPi);
  }
  dish(kit,0,4.52,1.4,.89,[0,.73,.68]);
  box(steel,-.969,3.863,3.35,.311,.279,.394);
  drum(iron,-.969,4.135,3.35,.106,.416);
  for(const s of sides)bar(alloy,[-.969,4.19,3.35],[-.969,3.72,3.35+.421*s],.047);
  for(let j=0;j<3;j++){
    drum(j===1?ivory:alloy,-.969,4.622+j*.807,3.35,.068-j*.013,.817);
    drum(iron,-.969,4.226+j*.807,3.35,.085-j*.013,.112);
  }
  drum(iron,-.969,6.622,3.35,.105,.081);
  drum(red,-.969,6.714,3.35,.086,.137,0,0,true);
}

// Service access and signal wiring, all baked into the truck's two draws.
function serviceFittings({box,bar,drum}){
  // Cab escape hatch with a rain lip, two hinge leaves and a grab loop.
  box(rubber,0,3.157,-2.68,1.09,.04,1.02);
  box(amber,0,3.19,-2.68,1.035,.049,.97);
  box(ochre,0,3.217,-2.68,.94,.028,.88);
  for(const s of sides){
    box(steel,s*.336,3.225,-2.21,.165,.051,.144);
    box(iron,s*.141,3.26,-2.994,.044,.087,.042);
    // Forward work lights on the cab roof, with recessed lenses.
    box(iron,s*.677,3.159,-3.422,.178,.085,.156);
    box(charcoal,s*.677,3.258,-3.422,.395,.158,.158);
    box(warm,s*.677,3.26,-3.502,.329,.099,.013,0,0,0,true);
    box(steel,s*.677,3.344,-3.444,.408,.024,.207);
    // Rear door cam rods and keeper plates, clear of the ladder.
    for(const y of [1.787,2.625,3.35]){
      box(alloy,s*.169,y,3.969,.168,.087,.052);
      box(steel,s*.169,y,4.006,.074,.074,.044);
    }
    box(iron,s*.169,2.576,3.993,.042,1.802,.045);
    box(steel,s*.281,2.181,4.021,.268,.061,.046);
    box(amber,s*.389,2.181,4.043,.067,.104,.037);
    for(const z of [-.437,1.214,2.865]){
      // Recessed cam below the shutter pull and a safety stripe on
      // the bottom rail, interrupted by the central latch.
      drum(alloy,s*1.349,2.327,z,.034,.025,0,halfPi);
      box(charcoal,s*1.364,2.327,z,.01,.037,.011);
      for(const a of sides){
        box(ochre,s*1.328,2.307,z+a*.459,.017,.065,.394);
        for(let i=-1;i<=1;i++)
          box(iron,s*1.34,2.307,z+a*.459+i*.119,.01,.075,.053,.55);
      }
    }
  }
  box(iron,0,3.301,-2.994,.326,.036,.044);
  // Roof walkway ends at a weather-sealed equipment hatch.
  box(steel,.682,3.748,1.646,.502,.038,2.611);
  for(let j=0;j<14;j++)box(alloy,.682,3.773,.454+.182*j,.47,.017,.06);
  box(rubber,.394,3.748,3.345,1.243,.046,.739);
  box(alloy,.394,3.79,3.345,1.168,.057,.678);
  box(steel,.394,3.822,3.345,1.079,.021,.589);
  for(const x of [.046,.742])box(iron,x,3.827,3.028,.187,.06,.144);
  // Paired armoured feeders from the mast box to the azimuth drive.
  box(iron,-.76,3.813,2.622,.422,.19,.439);
  box(alloy,-.76,3.92,2.622,.447,.041,.463);
  for(const s of sides){
    const x=-.76+s*.066;
    bar(rubber,[x,3.774,2.417],[x,3.774,1.4],.059);
    bar(rubber,[x,3.774,1.4],[-.391,3.774,1.4+s*.125],.059);
    bar(iron,[x,3.791,2.817],[-.969+s*.067,3.809,3.186],.065);
  }
  for(const z of [1.528,2.246])box(alloy,-.76,3.772,z,.268,.091,.045);
  // Directional antenna with insulated boom and tapered elements.
  box(iron,-.969,6.268,3.171,.081,.103,1.171);
  for(let j=0;j<4;j++){
    const z=2.632+j*.342;
    box(rubber,-.969,6.328,z,.116,.067,.089);
    box(alloy,-.969,6.377,z,.651+.138*j,.035,.044);
  }
}

function roofAccess({box,part}){
  // Repeat the grille badge on a blue enamel panel between the hatch
  // handle and hinges. A single face per chevron keeps the mitres clean.
  box(0x245165,0,3.235,-2.626,.802,.012,.55);
  const badge=new T.ShapeGeometry(new T.Shape([
    [-.33,-.134],[0,.032],[.33,-.134],[.33,-.028],[0,.138],[-.33,-.028]
  ].map(p=>new T.Vector2(...p)))).rotateX(-halfPi);
  part(badge,ivory,0,3.246,-2.723,1,1,1);
  part(badge,edge,0,3.246,-2.529,1,1,1);
  for(const s of sides){
    // Pressed channels behind the beacons and sprung hatch catches.
    for(let j=0;j<3;j++)box(edge,s*(.63+j*.117),3.155,-2.31,.046,.024,.485);
    box(iron,s*.487,3.218,-2.877,.106,.041,.081);
    box(bright,s*.491,3.246,-2.877,.063,.022,.062);
  }
  // Recessed tread plate where the walkway meets the rear access cover.
  box(charcoal,.394,3.837,3.284,.827,.015,.269);
  for(let j=-2;j<=2;j++)box(alloy,.394,3.85,3.284+j*.05,.784,.018,.022);
}

function terminal({box,bar,part,drum}){
  // The feed and panel seams follow the tilted dish, including its curved lip.
  const tilt=Math.atan2(.68,.73),c=Math.cos(tilt),s=Math.sin(tilt);
  const axis=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),tilt);
  function point(r,h,a){
    const z=r*Math.cos(a);
    return [.89*r*Math.sin(a),4.52+.89*(h*c-z*s),1.4+.89*(h*s+z*c)];
  }
  const lip=spin([[.964,.212],[.978,.229],[1,.224],[1.004,.185]],24);
  part(lip,amber,0,4.52,1.4,.89,.89,.89,axis);
  for(let j=0;j<12;j++){
    const a=j*Math.PI/6;
    bar(alloy,point(.085,.005,a),point(.34,.03,a),.012);
    bar(alloy,point(.34,.03,a),point(.67,.1,a),.012);
    bar(alloy,point(.67,.1,a),point(.96,.226,a),.012);
    part(nut,steel,...point(.951,.223,a),.021,.025,.021,axis);
  }
  drum(steel,...point(0,.932,0),.077,.035,tilt);
  drum(charcoal,...point(0,.955,0),.059,.024,tilt);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4;
    part(nut,bright,.397*Math.cos(a),3.88,1.4+.397*Math.sin(a),.033,.046,.033);
  }
  // Flexible jumper clears the rotating pedestal before entering the feed arm.
  const cable=new T.CatmullRomCurve3([
    [-.76,3.935,2.62],[-.76,4.11,2.36],[-.66,4.06,1.67],
    [-.49,3.98,1.27],[-.36,4.18,1.1],[-.32,4.38,1.286]
  ].map(p=>new T.Vector3(...p)));
  part(new T.TubeGeometry(cable,22,.023,6),charcoal,0,0,0,1,1,1);
  drum(amber,-.76,3.951,2.62,.054,.063);
  for(let j=0;j<3;j++){
    const y=4.292+.807*j;
    box(steel,-.881,y,3.35,.102,.073,.11);
    box(edge,-.832,y,3.35,.048,.061,.21);
    drum(amber,-.969,y+.11,3.35,.076-.013*j,.079);
  }
  // Stowed reel, hand crank and a loose return to the mast junction box.
  const coil=new T.TorusGeometry(.197,.028,6,20);
  const across=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),halfPi);
  for(let i=-2;i<=2;i++)part(coil,i===0?amber:vermilion,-.345+i*.056,4.006,2.658,1,1,1,across);
  drum(iron,-.345,4.006,2.658,.145,.337,0,halfPi);
  for(const d of sides){
    const x=-.345+d*.165;
    drum(alloy,x,4.006,2.658,.256,.037,0,halfPi);
    drum(steel,x+d*.023,4.006,2.658,.197,.018,0,halfPi);
    for(const a of sides)
      bar(iron,[x+d*.048,3.723,2.658+a*.213],[x+d*.048,4.006,2.658],.048);
    drum(amber,x+d*.075,4.006,2.658,.068,.079,0,halfPi);
  }
  bar(steel,[-.086,4.006,2.658],[-.086,4.125,2.767],.038);
  drum(rubber,-.037,4.125,2.767,.027,.134,0,halfPi);
  bar(vermilion,[-.434,3.896,2.498],[-.617,3.934,2.513],.043);
  // Cross wires protect each cooling fan. A wire hoop leaves the hub visible.
  const ring=new T.TorusGeometry(.244,.009,4,20);
  const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),halfPi);
  for(const d of sides){
    part(ring,alloy,d*.443,4.063,-.508,1,1,1,flat);
    for(const z of [-.261,0,.261])
      box(steel,d*.443,4.069,z-.508,2*Math.sqrt(.394**2-z*z),.013,.019);
    for(let j=0;j<4;j++)part(nut,bright,.443*d+.31*Math.cos(j*halfPi+.785),
      3.989,-.508+.31*Math.sin(j*halfPi+.785),.026,.046,.026);
    box(iron,.394+d*.129,3.867,3.489,.038,.102,.043);
    box(amber,.394+d*.489,3.839,3.36,.044,.029,.443);
  }
  box(alloy,.394,3.917,3.489,.297,.037,.04);
}

function compartments({box,part,bar}){
  for(const s of sides){
    const q=axle(s);
    for(const [i,z] of [-.437,1.214,2.865].entries()){
      // Hood over each roller, recessed number plate and return tracks.
      box(iron,1.312*s,3.438,z,.121,.065,1.587);
      box(bright,1.374*s,3.432,z,.023,.056,1.532);
      box(iron,1.339*s,3.158,z,.048,.338,.337);
      box(0x245165,1.366*s,3.158,z,.018,.295,.294);
      if(i===0)box(ivory,1.381*s,3.158,z,.012,.22,.043);
      else{
        for(const y of [3.059,3.158,3.257])box(ivory,1.381*s,y,z,.012,.032,.15);
        box(ivory,1.381*s,3.207,z-.058*s,.012,.071,.034);
        box(ivory,1.381*s,3.109,z+(i===1?.058:-.058)*s,.012,.071,.034);
      }
      for(const d of sides){
        const track=z+d*.679;
        box(iron,1.333*s,2.802,track,.03,1.127,.046);
        for(const y of [2.267,2.8,3.334])
          part(nut,bright,1.354*s,y,track,.019,.023,.019,q);
        box(alloy,1.355*s,2.358,z+d*.135,.047,.095,.033);
        box(steel,1.287*s,1.652,z+d*.435,.034,.149,.199);
        part(vent,charcoal,1.316*s,1.652,z+d*.435,.055,.037,.055,q);
        part(nut,d<0?vermilion:bright,1.347*s,1.652,z+d*.435,.038,.03,.038,q);
        bar(iron,[1.347*s,1.65,z+d*.435],[1.347*s,1.58,z+d*.372],.016);
      }
      // Separate grip and knuckles across the lower pull-out drawer.
      box(iron,1.322*s,1.655,z,.036,.041,.187);
      for(let j=-3;j<=3;j++)
        box(j%2?amber:iron,1.368*s,1.388,z+j*.196,.027,.087,.142,.35);
    }
    // Ribbed rear access rungs with high-visibility ends and hinge pins.
    for(let j=0;j<8;j++){
      const y=1.602+j*.295;
      box(amber,.411*s,y,4.104,.094,.061,.078);
      box(rubber,.176*s,y,4.104,.264,.059,.073);
    }
    for(let j=0;j<3;j++){
      const y=1.882+j*.666;
      part(vent,steel,1.153*s,y,4.003,.035,.141,.035);
      box(bright,1.089*s,y,4.002,.046,.036,.022);
    }
    box(charcoal,.994*s,1.219,3.985,.543,.083,.098);
    for(let j=0;j<4;j++)box(j%2?ivory:vermilion,(.812+j*.118)*s,1.219,4.041,.113,.061,.02);
    box(iron,.84*s,3.34,4.013,.55,.039,.133,-.15);
    for(let j=-1;j<=1;j++)box(alloy,(.84+.117*j)*s,3.045,4.011,.017,.514,.026);
  }
}

function roadGear({box,drum,part,bar}){
  const eye=new T.TorusGeometry(.076,.019,6,14);
  const cage=new T.TorusGeometry(.181,.012,5,18);
  const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),halfPi);
  for(const s of sides){
    // Highway beacon cage, lamp grilles and a split windshield visor.
    const x=.862*s;
    part(cage,steel,x,3.49,-2.832,1,1,1,flat);
    for(let j=0;j<4;j++){
      const a=j*halfPi+.785;
      bar(steel,[x+.18*Math.cos(a),3.215,-2.832+.18*Math.sin(a)],
        [x+.18*Math.cos(a),3.496,-2.832+.18*Math.sin(a)],.021);
    }
    box(iron,x,3.504,-2.832,.375,.021,.027);
    for(let j=-2;j<=2;j++)box(alloy,s*.677+j*.067,3.261,-3.517,.012,.116,.016);
    box(amber,.579*s,2.971,-3.992,1.103,.049,.276,.177);
    box(iron,.579*s,2.946,-4.128,1.094,.035,.027);
    for(const a of [.193,.982]){
      bar(steel,[s*a,2.876,-3.775],[s*a,2.944,-4.086],.021);
      box(iron,s*a,2.869,-3.781,.069,.068,.054,.203);
    }
    bar(iron,[1.248*s,2.073,-3.431],[1.198*s,2.971,-3.309],.038);
    box(iron,s*1.274,2.091,-2.85,.116,.039,1.671);
    box(amber,s*1.208,2.956,-2.84,.157,.04,1.67);
    for(const y of [1.832,2.253])box(iron,s*1.31,y,-1.888,.17,.053,.067);
    box(alloy,s*1.389,2.043,-1.888,.037,.463,.042);
    // Suspended tow rings, reflective bumper tapes and stepped tread plates.
    box(iron,s*.526,.792,-4.16,.17,.148,.12);
    part(eye,amber,s*.526,.715,-4.206,1,1,1);
    for(let j=-2;j<=2;j++)box(j%2?ivory:vermilion,s*(.991+j*.102),1.055,-4.142,.09,.062,.019,0,0,s*.31);
    for(const y of [.59,.884,1.178])for(let j=-2;j<=2;j++)
      box(charcoal,s*1.342,y+.048,-1.851+j*.079,.062,.008,.017);
    for(const z of tireStations){
      for(let j=-3;j<=3;j++){
        const a=j*.275;
        part(nut,bright,s*1.421,.6+.68*Math.cos(a),z+.68*Math.sin(a),.016,.023,.016,axle(s));
      }
      for(let j=-2;j<=2;j++)box(iron,1.14*s+j*.077,.539,z+.669,.029,.435,.023);
      box(alloy,s*1.14,.372,z+.681,.392,.077,.019);
      box(vermilion,s*1.14,.372,z+.694,.319,.047,.012);
    }
    // Battery locker vents and removable tank straps.
    for(let j=0;j<6;j++)box(iron,1.36*s,.623+j*.051,.461,.034,.023,.637,0,0,.28*s);
    for(const z of [-1.26,-.34])for(const y of [.593,.955])
      part(nut,bright,1.319*s,y,z,.025,.06,.025,axle(s));
    drum(rubber,1.349*s,.962,-.79,.062,.036,0,halfPi);
    box(amber,1.373*s,.962,-.79,.026,.026,.098,.64);
  }
}
