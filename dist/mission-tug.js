import * as T from './three.module.js';
import {yard,ivory,glass,steel,orange,rubber,red,sides,ball} from './harbor-kit.js';

export function tug(){
  const {box,rod,post,loft,finish,part,line,panel}=yard('Harbor tug');
  const iron=0x394244, sea=0x20575b, deep=0x123538, sand=0xceb58a, soot=0x101919;
  const zinc=0xb3bcb6, ochre=0xd38a22, rust=0x904730, cream=0xebe1c6, pi=Math.PI;
  function ring(c,x,y,z,r,t,yaw=0,n=16){
    const shape=new T.TorusGeometry(r,t,8,n);
    part(shape,c,x,y,z,1,1,1,new T.Quaternion().setFromEuler(new T.Euler(0,yaw,0)));
    shape.dispose();
  }
  function run(c,r,pts,draw=line){
    for(let i=1;i<pts.length;i++)draw(c,r,pts[i-1],pts[i]);
  }
  const shaft=(c,r,x1,x2,y,z)=>rod(c,r,[x1,y,z],[x2,y,z]);

  // Rounded bilges, boot stripe and a continuous double rubbing belt.
  const hull=[[.56,-5.53],[.9,-5.44],[1.2,-5.26],[1.46,-4.97],[1.67,-4.56],
    [1.8,-4.04],[1.87,-3.39],[1.89,-2.75],[1.89,3.92],[1.86,4.57],
    [1.76,5.05],[1.59,5.39],[1.33,5.64],[1,5.77],[.57,5.83]];
  loft(hull,[[-.94,.59,.84,.11,iron],[-.36,.84,.96,.06,0x552d28],[.04,.92,.98,.02,0x8f382a],
    [.17,.953,.989,0,0x974738],[.21,.96,.99,0,0x61423b],[.34,.978,.993,0,deep],
    [.75,1,1,0,sea],[.88,1,1,0,0x286469],[.92,1.018,1.005,0,steel],
    [.97,1.04,1.012,0,iron],[1.07,1.04,1.012,0,rubber],[1.1,1.03,1.01,0,soot],
    [1.15,1.04,1.012,0,iron],[1.28,1.04,1.012,0,rubber],[1.32,1.023,1.009,0,iron],
    [1.36,1,1,0,rust],[1.46,1,1,0,sea],[1.49,.993,.996,0,0x397570]],0x4f5a56);
  for(const s of sides){
    for(const [i,z] of [-2.49,-.98,.56,2.21,3.75].entries()){
      const x=s*2.012,y=.918+.038*Math.sin(i*17+s);
      ring(i%2?0x252b2b:rubber,x,y,z,.387,.134,pi/2,20);
      ring(0x343938,x+s*.118,y,z,.35,.018,pi/2);
      for(const k of sides){
        const a=z+k*.263;
        box(rust,1.841*s,1.51,a,.084,.047,.174);
        run(steel,.038,[[s*1.84,1.532,a],[s*2.03,1.465,a],[s*2.104,y+.29,a],[s*2.02,y+.182,z+k*.16],[x,y+.3,z+k*.17]]);
        box(iron,s*2.069,1.381,a,.072,.092,.074,0,0,s*.30);
      }
      for(let j=0;j<12;j++){
        const a=j*pi/6;
        box(iron,x+s*.103,y+.455*Math.cos(a),z+.455*Math.sin(a),.017,.05,.026,a);
      }
    }
    for(const z of [-1.75,-.26,1.4,3.02]){
      box(iron,s*1.89,.79,z,.032,.146,.425);
      box(soot,s*1.913,.79,z,.019,.096,.371);
      for(let j=0;j<4;j++){
        const u=z-.157+.097*j,h=.096+.222*(.5+.5*Math.sin(j*44+z));
        const p=[[s*1.898,.717,u],[s*1.898,.717,u+.054],[s*(1.898-h*.102),.717-h,u+.029],[s*(1.898-h*.102),.717-h,u+.018]];
        panel(j%2?rust:0x765644,...(s>0?p:p.reverse()),0x664836);
      }
    }
    // Two braced pushing knees with replaceable laminated rubber faces.
    const x=s*.53;
    box(deep,x,1.409,-5.527,.492,1.837,.343);
    box(ochre,x,1.934,-5.523,.511,.787,.264);
    for(let j=0;j<8;j++){
      const y=.656+j*.221;
      box(j%3===0?iron:rubber,x,y,-5.805,.54,.21,.315);
      box(soot,x,y,-5.961,.439,.126,.037);
      for(const k of sides)box(steel,x+.274*k,y,-5.735,.021,.061,.058);
    }
    line(sea,.223,[x,2.209,-5.405],[x,1.51,-4.455]);
    box(deep,x,1.528,-4.707,.363,.072,.734);
    box(zinc,x,2.346,-5.565,.511,.042,.308);
    const rail=[[s*.94,2.138,-5.32],[s*1.38,2.138,-4.87],[s*1.672,2.138,-4.13],
      [s*1.791,2.138,-3.26],...[ -2.18,-1.08,.11,1.19].map(z=>[s*1.791,2.138,z])];
    run(zinc,.042,rail,rod);
    run(steel,.027,rail.map(([x,,z])=>[x,1.803,z]));
    for(const [x,y,z] of rail){
      post(iron,x,1.513,z,.075,.046);
      line(cream,.058,[x,1.536,z],[x,y,z]);
    }
    // Low stern bulwark stops short of the fairlead.
    const rim=[[1.79,2.56], [1.79,3.93],[1.74,4.59],[1.543,5.229],[1.25,5.51],[.77,5.69]];
    for(let j=1;j<rim.length;j++){
      const [a,b]=rim[j-1],[u,v]=rim[j];
      box(sea,s*(a+u)/2,1.651,(b+v)/2,.093,.327,Math.hypot(a-u,b-v),0,s*Math.atan2(u-a,v-b));
      line(ochre,.102,[s*a,1.818,b],[s*u,1.818,v]);
      line(iron,.085,[s*a,1.8,b],[s*(a-.146),1.5,b-.04]);
    }
  }
  // Reverse-rake pilothouse and deep visor, with exposed gasket edges.
  const house=[[.884,-2.29],[1.234,-1.858],[1.234,.994],[.93,1.22]];
  loft(house,[[1.49,1.052,1.04,0,iron],[1.585,1.052,1.04,0,deep],[1.638,1,1,0,sea],
    [2.294,1,1,0,ochre],[2.339,1.034,1.019,0,cream],[2.397,1,1,0,rubber],
    [3.344,1.06,1.081,0,glass],[3.41,1.06,1.081,0,iron],[3.446,1.174,1.145,0,deep],
    [3.563,1.174,1.145,0,cream],[3.601,1.139,1.122,0,zinc]],ivory);
  const half=[house[0],house[1],[1.234,-.89],[1.234,.05],house[2],house[3]];
  const rim=[...half,[0,1.22],...half.slice().reverse().map(([x,z])=>[-x,z]),[0,-2.29]];
  rim.forEach(([x,z],i)=>{
    const [u,v]=rim[(i+1)%rim.length],n=new T.Vector2(v-z,x-u).normalize();
    const p=(t,h,d=.022)=>[(x+t*(u-x))*(1+.06*h)+n.x*d,2.397+.947*h,(z+t*(v-z))*(1+.081*h)+n.y*d];
    run(rubber,.049,[p(.067,.032),p(.067,.967),p(.933,.967),p(.933,.032),p(.067,.032)]);
    line(cream,.106,p(0,-.064),p(0,1.096));
    line(zinc,.023,p(.024,-.05,.083),p(.024,1.067,.083));
  });
  for(const s of sides){
    line(iron,.033,[s*.367,3.37,-2.504],[s*.499,2.85,-2.42]);
    line(soot,.036,[s*.407,2.526,-2.368],[s*.59,3.19,-2.485]);
    box(deep,s*1.24,1.963,-.435,.04,.654,.824);
    box(ochre,s*1.274,1.963,-.435,.042,.573,.743);
    for(const y of [1.761,2.165])box(zinc,s*1.309,y,-.81,.063,.08,.144);
    box(iron,s*1.31,2.133,-.196,.053,.043,.155);
    box(iron,s*1.245,1.964,.503,.053,.526,.674);
    for(let i=0;i<6;i++)box(steel,s*1.286,1.765+i*.082,.503,.088,.041,.613,0,0,s*.464);
    ring(orange,s*1.341,1.958,-1.374,.327,.079,pi/2,24);
    for(let j=0;j<4;j++){
      const a=pi/4+j*pi/2;
      box(cream,s*1.341,1.958+.324*Math.cos(a),-1.374+.324*Math.sin(a),.167,.169,.128,a);
    }
    run(cream,.036,[[s*1.188,3.59,-1.723],[s*1.188,3.736,-1.59],[s*1.188,3.736,.75],[s*1.188,3.59,.883]]);
    // Twin diesel uptakes with slotted heat shields and soot-blackened lips.
    const x=s*.921,z=1.622;
    box(deep,x,1.842,z,.646,.706,.684);
    box(sea,x,2.21,z,.674,.084,.706);
    for(const [y,r,h,c] of [[2.318,.284,.143,iron],[2.49,.252,.21,rust],[2.944,.257,.704,ochre],
      [3.338,.263,.102,cream],[3.484,.244,.192,iron],[3.61,.252,.072,rubber],[3.879,.201,.509,iron],
      [4.161,.222,.062,soot],[4.196,.178,.014,0x090e10]])post(c,x,y,z,r,h);
    for(let j=0;j<14;j++){
      const a=pi*j/7;
      box(iron,x+.257*Math.sin(a),2.95,z+.257*Math.cos(a),.047,.497,.011,0,a);
    }
    for(const y of [2.65,3.257])post(zinc,x,y,z,.27,.036);
    for(const y of [3.73,4.066])post(steel,x,y,z,.211,.033);
  }

  // Cable drum and brake assembly. The last turn feeds the stern roller.
  box(iron,0,1.545,2.962,2.46,.11,1.499);
  box(sea,0,1.651,2.962,2.358,.106,1.398);
  shaft(0x8f7759,.368,-.725,.725,2.26,2.926);
  for(let j=0;j<21;j++)ring([sand,0xb49f7d,0xc5ae87][j%3],(j-10)*.064,2.26,2.926,.391,.033,pi/2,18);
  for(const s of sides){
    const x=s*.887;
    shaft(deep,.555,s*.678,s*.755,2.26,2.926);
    shaft(steel,.485,s*.755,s*.788,2.26,2.926);
    shaft(iron,.259,s*.788,s*1.035,2.26,2.926);
    shaft(ochre,.193,s*1.035,s*1.122,2.26,2.926);
    shaft(rubber,.098,s*1.122,s*1.153,2.26,2.926);
    for(const k of sides){
      line(sea,.191,[x,1.727,2.926+k*.521],[x,2.286,2.926]);
      box(iron,x,1.735,2.926+k*.48,.374,.078,.342);
      for(const t of sides)post(zinc,x+.13*t,1.788,2.926+k*.48,.033,.036);
    }
    for(let j=0;j<6;j++){
      const a=pi*j/3;
      box(zinc,s*1.126,2.26+.145*Math.cos(a),2.926+.145*Math.sin(a),.031,.038,.038,a);
    }
    const u=s*.537;
    box(iron,u,1.556,5.355,.478,.132,.657);
    post(deep,u,1.986,5.355,.164,.747);
    post(ochre,u,2.383,5.355,.207,.064);
    post(steel,u,2.42,5.355,.104,.029);
    for(const z of [4.24,4.58]){
      post(iron,s*1.355,1.692,z,.114,.411);
      post(ochre,s*1.355,1.92,z,.15,.057);
    }
    box(deep,s*1.355,1.528,4.41,.382,.071,.725);
    for(let j=0;j<6;j++){
      const z=-2.028+j*.538;
      box(iron,s*1.531,1.501,z,.389,.021,.482);
      for(const k of sides)box(steel,s*1.531,1.517,z+.124*k,.331,.016,.026);
    }
  }
  shaft(iron,.13,-.586,.586,1.93,5.355);
  shaft(steel,.165,-.355,.355,1.93,5.355);
  shaft(ochre,.079,-.534,.534,2.259,5.355);
  run(sand,.033,[[0,1.87,2.926],[0,1.95,4.456],[0,2.124,5.355],[0,2.085,5.531],[0,1.826,5.759]],rod);
  rod(iron,.082,[0,1.812,5.744],[0,1.689,5.852]);
  box(deep,0,1.493,5.819,.267,.204,.127);
  post(steel,0,1.616,5.819,.092,.113);
  // Forward service hatch, hinge dogs and capstan.
  box(iron,0,1.551,-3.152,1.525,.123,1.069);
  box(sea,0,1.638,-3.152,1.426,.066,.966);
  for(const s of sides){
    box(zinc,s*.417,1.678,-2.683,.189,.059,.142);
    box(iron,s*.482,1.69,-3.539,.149,.042,.119);
    line(zinc,.043,[s*.482,1.711,-3.539],[s*.316,1.741,-3.444]);
  }
  for(const [y,r,h,c] of [[1.539,.336,.099,iron],[1.651,.271,.13,deep],[1.76,.287,.09,steel],
    [1.904,.194,.202,rubber],[2.03,.271,.056,ochre],[2.076,.111,.043,steel]])post(c,0,y,-4.223,r,h);

  // Stayed mast, floodlight, radar scanner and screened running lights.
  for(const s of sides){
    const x=s*1.095;
    box(iron,x,3.639,-1.966,.317,.075,.369);
    box(deep,x-s*.138,3.767,-1.966,.04,.213,.352);
    post(s>0?0x329c76:red,x,3.762,-1.966,.099,.173);
    post(zinc,x,3.869,-1.966,.113,.042);
    rod(steel,.038,[s*.737,3.601,.132],[0,5.083,.731]);
    post(rubber,s*.799,3.732,-.872,.062,.277);
    post(zinc,s*.799,4.57,-.872,.016,1.431);
    box(cream,s*.566,5.138,.734,.773,.172,.26);
    box(iron,s*.935,5.139,.734,.044,.177,.264);
  }
  post(iron,0,3.676,.734,.299,.153);
  post(cream,0,4.48,.734,.104,1.47);
  post(iron,0,5.08,.734,.234,.208);
  post(zinc,0,5.607,.734,.048,.863);
  post(iron,0,6.026,.734,.102,.071);
  post(ivory,0,6.141,.734,.082,.164);
  post(iron,0,6.243,.734,.089,.046);
  post(iron,0,3.718,-1.705,.183,.249);
  rod(iron,.231,[0,3.977,-1.506],[0,3.977,-1.965]);
  rod(steel,.247,[0,3.977,-1.965],[0,3.977,-2.019]);
  rod(ivory,.206,[0,3.977,-2.019],[0,3.977,-2.044]);
  part(ball,cream,0,3.611,-.478,.412,.353,.412);
  const model=finish();
  const fittings=towGear();
  model.add(fittings);
  bindBlast(model);
  return model;
}

// Separate from the baked hull so small hardware drops out at the first LOD.
function towGear(){
  const kit=yard('Tug deck equipment');
  const {box,post,rod,line,finish}=kit;
  const iron=0x394244,sea=0x20575b,zinc=0xb3bcb6,ochre=0xd38a22;
  for(const s of sides){
    // Forward mooring stations. A horn cleat sits behind each roller chock.
    const x=1.13*s;
    box(iron,x,1.523,-4.227,.52,.07,.39);
    for(const k of sides){
      post(sea,x+k*.164,1.709,-4.227,.088,.304);
      post(ochre,x+k*.164,1.876,-4.227,.109,.045);
      line(steel,.057,[x+k*.164,1.757,-4.227],[x+k*.164,1.557,-4.07]);
    }
    rod(zinc,.075,[x-.165,1.648,-4.227],[x+.165,1.648,-4.227]);
    box(sea,x,1.526,-3.594,.241,.08,.478);
    for(const k of sides){
      box(iron,x,1.65,-3.594+k*.102,.099,.19,.093);
      line(zinc,.081,[x,1.723,-3.594],[x,1.775,-3.594+k*.303]);
    }

    // Two roof air intakes with raised rain lips and angled louvres.
    box(iron,s*.774,3.637,-.063,.512,.076,.85);
    box(sea,s*.774,3.702,-.063,.457,.073,.793);
    box(rubber,s*.774,3.741,-.063,.393,.019,.737);
    for(let j=0;j<7;j++)box(zinc,s*.774,3.78,-.373+.1*j,.399,.036,.103,.45);

    // Stern access covers flank the towing wire, clear of its sweep.
    box(rubber,s*.744,1.505,4.34,.66,.034,.913);
    box(sea,s*.744,1.534,4.34,.608,.029,.862);
    for(const k of sides){
      box(zinc,s*1.037,1.565,4.34+k*.264,.101,.048,.14);
      box(iron,s*.531,1.56,4.34+k*.264,.129,.035,.082);
      line(ochre,.036,[s*.531,1.582,4.34+k*.264],[s*.531,1.6,4.34+k*.145]);
    }
    // Level-wind rails and sliding guide centred on the last cable turn.
    box(iron,s*.735,1.943,3.523,.11,.5,.187);
    for(const h of [1.774,2.088]){
      rod(steel,.041,[0,h,3.523],[s*.796,h,3.523]);
      box(ochre,s*.094,h,3.523,.084,.114,.155);
    }
    post(zinc,s*.094,1.931,3.523,.05,.215);
  }

  // Encapsulated inflatable raft, strapped into a cradle behind the searchlight.
  for(const s of sides){
    const x=s*.303;
    box(iron,x,3.658,-1.231,.11,.119,.506);
    rod(orange,.221,[x-.039,3.87,-1.231],[x+.039,3.87,-1.231]);
    rod(steel,.17,[s*.465,3.87,-1.231],[s*.501,3.87,-1.231]);
    for(const k of sides){
      line(rubber,.043,[x,3.682,-1.231+k*.228],[x,3.886,-1.231+k*.213]);
    }
  }
  rod(ivory,.211,[-.466,3.87,-1.231],[.466,3.87,-1.231]);
  box(red,0,4.076,-1.231,.201,.024,.098);
  fireMonitor(kit);
  winchControls(kit);
  roofEquipment(kit);
  workingDeck(kit);
  const mesh=finish().children[0];
  mesh.userData.closeFittings=true;
  return mesh;
}

function workingDeck({box,line,panel}){
  const iron=0x333c40,zinc=0xb3bcb6;
  for(const s of sides){
    // Aft-facing deck lights in fork mounts, aimed down at the winch.
    const x=s*.444,z=1.213,y=3.81,tilt=.43;
    const lens=(u,v,d)=>[x+u,y+v*Math.cos(tilt)-d*Math.sin(tilt),z+v*Math.sin(tilt)+d*Math.cos(tilt)];
    box(iron,x,3.621,z,.398,.041,.155);
    for(const k of sides){
      box(steel,x+.177*k,3.728,z,.025,.195,.062);
      box(zinc,x+.197*k,y,z,.021,.045,.045,tilt);
    }
    box(iron,x,y,z,.33,.219,.171,tilt);
    box(zinc,...lens(0,.114,.03),.336,.021,.231,tilt);
    box(rubber,...lens(0,0,.091),.301,.184,.016,tilt);
    for(let j=-2;j<=2;j++){
      const a=j*.055;
      panel(0xe7e8d6,lens(a-.024,-.073,.101),lens(a+.024,-.073,.101),
        lens(a+.024,.073,.101),lens(a-.024,.073,.101),0x8ca6a9);
      line(steel,.015,lens(a,-.076,-.088),lens(a,.08,-.088));
    }

    // Slack grab line threaded through the four white bands of each buoy.
    const point=j=>{
      const a=j*Math.PI/8,r=.402+.052*Math.abs(Math.cos(2*a));
      return [s*1.352,1.958+r*Math.cos(a),-1.374+r*Math.sin(a)];
    };
    for(let i=0;i<16;i++)line(0xd9c79e,.024,point(i),point(i+1));

    // Abrasion across the raised pads on the two pushing knees. The
    // exposed face points forward (-Z), including on the port knee.
    for(let j=0;j<8;j++){
      const h=.656+j*.221,u=.53*s;
      for(let k=0;k<3;k++){
        const a=u-.18+.125*k+.022*Math.sin(j*4+s),b=h+.033*Math.cos(19*j+5*k+s);
        panel(k===1?0x444746:0x363e3e,[a,b,-5.984],[a+.013,b+.014,-5.984],
          [a+.095,b+.021,-5.984],[a+.126,b+.014,-5.984],0x232c2d);
      }
    }

    // Worn yellow walkway edges. Flat paint follows the top faces of
    // the six tread plates without adding more solid bars to the batch.
    for(let i=0;i<6;i++){
      const z=-2.028+i*.538,u=1.703*s;
      for(const [a,b] of [[-.229,-.072],[-.059,.228]]){
        panel(i%3?0xd79a3b:0xbb904b,[u-.014,1.515,z+a],[u-.014,1.515,z+b],
          [u+.014,1.515,z+b],[u+.014,1.515,z+a],0x977842);
      }
    }

    // Chips and oxide trails under the steel cap of the aft bulwark.
    for(let i=0;i<7;i++){
      const u=1.842*s,a=2.64+i*.189+.039*Math.sin(i*3+s),w=.04+.031*Math.cos(8*i);
      const b=1.654+.082*Math.sin(4*i+s);
      const mark=(z,y)=>[u,y,a+s*z];
      panel(0x475451,mark(-w*.28,b),mark(-w,1.78),mark(w,1.782),mark(0,b+.017),0x995633);
      panel(0x986f49,mark(-w*.85,1.784),mark(-w,1.809),mark(w,1.809),mark(w*.56,1.786),zinc);
    }
  }
}

// Foredeck water monitor. The pedestal sits to starboard of the service
// hatch and the hose reel feeds the deck connection on the opposite side.
function fireMonitor({box,line,rod,post}){
  const x=1.052,z=-2.805,brass=0xd69946,scarlet=0xda462c,iron=0x333c40;
  const ring=(i,r)=>[x+Math.sin(i*Math.PI/6)*r,1.579,z+Math.cos(i*Math.PI/6)*r];
  for(const [c,r,y,h] of [[iron,.231,1.529,.08],[brass,.197,1.587,.042],
    [red,.122,1.843,.473],[iron,.179,2.104,.053],[scarlet,.17,2.154,.052],
    [brass,.142,2.202,.043],[red,.108,2.27,.11]])post(c,x,y,z,r,h);
  for(let i=0;i<12;i+=2)post(steel,...ring(i,.167),.019,.082);
  for(const s of sides){
    rod(scarlet,.07,[x,2.29,z],[x+s*.164,2.29,z]);
    rod(red,.07,[x+s*.164,2.29,z],[x+s*.164,2.47,z-.091]);
    rod(brass,.073,[x+s*.06,2.47,z-.091],[x+s*.203,2.47,z-.091]);
  }
  const barrel=t=>[x,2.47+.23*t,z-.091-t];
  for(const [c,r,a,b] of [[scarlet,.116,-.184,.136],[iron,.121,.136,.174],
    [brass,.105,.174,.264],[steel,.072,.264,.45],[iron,.084,.45,.506],
    [brass,.09,.506,.593],[rubber,.064,.593,.607]])rod(c,r,barrel(a),barrel(b));
  for(const s of sides){
    line(iron,.032,barrel(-.087),[x+s*.152,2.392,z+.284]);
    line(rubber,.052,[x,2.392,z+.284],[x+s*.152,2.392,z+.284]);
  }
  // Handwheel and stem on the outboard face of the riser.
  const point=(i,r)=>[x+.252,1.891+r*Math.cos(i*Math.PI/8),z+r*Math.sin(i*Math.PI/8)];
  rod(iron,.066,[x,1.891,z],point(0,0));
  for(let i=0;i<16;i++){
    line(scarlet,.033,point(i,.16),point(i+1,.16));
    if(i%4===0)line(brass,.026,point(i,0),point(i,.16));
  }
  const reel=(c,r,u,v)=>rod(c,r,[-x+u,1.906,z],[-x+v,1.906,z]);
  box(iron,-x,1.522,z,.558,.057,.615);
  for(const s of sides){
    line(steel,.078,[-x+s*.224,1.54,z+.245],[-x+s*.224,1.906,z]);
    line(steel,.078,[-x+s*.224,1.54,z-.245],[-x+s*.224,1.906,z]);
    reel(red,.314,s*.13,s*.174);
    reel(scarlet,.289,s*.174,s*.19);
    reel(brass,.086,s*.19,s*.27);
    reel(iron,.052,s*.27,s*.278);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      line(iron,.044,[-x+s*.191,1.906+.124*Math.cos(a),z+.124*Math.sin(a)],
        [-x+s*.191,1.906+.244*Math.cos(a),z+.244*Math.sin(a)]);
    }
  }
  for(let i=0;i<6;i++)reel(i%2?0xccaa76:0xe6cc9a,.247,i*.043-.13,i*.043-.089);
  rod(0xe6cc9a,.03,[-x,1.906,z-.239],[-x,1.674,z-.239]);
  rod(brass,.042,[-x,1.674,z-.239],[-x,1.536,z-.239]);
  // Textured footholds on the centre hatch and a recessed lifting bar.
  box(iron,0,1.683,-3.146,.396,.027,.215);
  box(brass,0,1.708,-3.146,.293,.035,.038);
  for(const s of sides){
    box(steel,s*.154,1.699,-3.146,.051,.066,.074);
    box(iron,s*.442,1.678,-3.108,.356,.019,.597);
    for(let i=0;i<7;i++)box(i===6?brass:steel,s*.442,1.696,-3.337+i*.076,.304,.018,.033);
  }
}

function roofEquipment({box,line,rod,post}){
  const iron=0x333c40,zinc=0xb3bcb6;
  // Unequal twin air horns and paired junction boxes. Both tubes sit
  // either side of the searchlight and clear the forward edge of the visor.
  for(const s of sides){
    const x=.61*s,y=3.782,z=-2.245+s*.094;
    box(iron,x,3.637,-1.807,.208,.076,.341);
    post(steel,x,3.71,-1.807,.062,.14);
    for(const [c,r,a,b] of [[iron,.084,-1.621,-1.738],[0xe09e3a,.061,-1.738,z+.13],
      [steel,.093,z+.13,z+.072],[zinc,.13,z+.072,z],[iron,.142,z,z-.037],[rubber,.113,z-.037,z-.047]])
      rod(c,r,[x,y,a],[x,y,b]);
    const u=.947*s;
    box(iron,u,3.647,.941,.368,.098,.415);
    box(orange,u,3.713,.941,.336,.044,.386);
    for(const k of sides){
      box(ivory,u+.088*k,3.74,.941,.047,.018,.382);
      box(zinc,u,3.749,.941+.155*k,.276,.036,.043);
    }
    line(iron,.04,[u,3.628,.935],[.229*s,3.628,.852]);
    line(iron,.032,[u,3.628,.852],[u,3.628,.248]);
    for(let i=0;i<3;i++)box(steel,s*(.384+i*.146),3.643,.869+i*.016,.028,.031,.112);
    line(iron,.018,[s*.761,3.617,-.881],[s*1.054,3.617,-.762]);
    line(iron,.018,[s*1.054,3.617,-.762],[s*1.054,3.617,.362]);
    line(iron,.018,[s*1.054,3.617,.362],[u,3.628,.362]);
  }
}

function winchControls({box,post,rod,line,panel}){
  const iron=0x343d3e,zinc=0xb3bcb6,ochre=0xe39a2e,sea=0x20575b;
  // Brake hydraulics and guards stay outside the drum flanges. The thin
  // polished ram enters a painted sleeve on each side of the cable bed.
  for(const s of sides){
    const x=s*1.116;
    box(iron,x,1.791,2.543,.144,.176,.378);
    rod(ochre,.074,[x,1.82,2.476],[x,1.982,2.662]);
    rod(zinc,.042,[x,1.982,2.662],[x,2.221,2.816]);
    for(const k of sides){
      const y=1.775+k*.044;
      const path=[[x,y,2.419],[s*1.195,y,2.299],[s*1.194,y,2.154],
        [s*1.016,y+.131,2.017],[s*1.016,y+.131,1.94]];
      for(let j=1;j<path.length;j++)line(rubber,.035,path[j-1],path[j]);
      box(steel,s*1.016,y+.131,1.97,.074,.071,.072);
    }
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      line(sea,.065,[.788*s,2.26+.256*Math.cos(a),2.926+.256*Math.sin(a)],
        [.788*s,2.26+.442*Math.cos(a),2.926+.442*Math.sin(a)]);
    }
    // Keep-clear stripes on both sides of the working wire.
    box(iron,s*.286,1.499,4.335,.139,.016,1.231);
    for(let i=0;i<8;i++){
      const z=3.74+.148*i;
      const stripe=[[.223,1.514,z],[.223,1.514,z+.067],[.348,1.514,z+.125],[.348,1.514,z+.058]];
      panel(i===3?0xb37d34:ochre,...(s>0?stripe:stripe.reverse()).map(([x,y,z])=>[x*s,y,z]));
    }
    // Cleated figure-eight hawser with a free end disappearing behind
    // the bitts. The two crossings are at different heights.
    const point=t=>[s*(1.355+.173*Math.sin(2*t)),1.679+.048*Math.cos(t),4.41+.315*Math.sin(t)];
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16;
      line(i%4===0?0xba9667:0xd5b888,.052,point(a),point(a+Math.PI/16));
    }
    line(0xd5b888,.052,point(0),[s*1.551,1.555,4.639]);
    // Pale depth ticks below the black belt and hazard bands on the
    // leading edges of the pushing knees.
    for(let i=0;i<5;i++){
      const y=.355+i*.106;
      box(ivory,s*(1.857+.101*(y-.34)),y,-1.399,.016,.03,i%2?.09:.184,0,0,-s*.101);
    }
    for(let j=0;j<3;j++)
      box(ivory,s*.792,1.776+.199*j,-5.508,.016,.074,.244,-.43);
  }
  // Outboard control stand with twin levers, a stop button and a dial.
  box(iron,-1.432,1.557,2.186,.344,.139,.375);
  box(sea,-1.432,1.841,2.186,.204,.454,.212);
  box(ochre,-1.432,2.137,2.186,.379,.169,.451);
  box(iron,-1.432,2.235,2.186,.341,.039,.409);
  post(steel,-1.508,2.26,2.098,.071,.026);
  post(ivory,-1.508,2.279,2.098,.057,.015);
  line(rubber,.01,[-1.508,2.29,2.098],[-1.537,2.29,2.07]);
  post(red,-1.354,2.284,2.098,.058,.062);
  for(const s of sides){
    const x=-1.432+s*.079;
    line(steel,.024,[x,2.249,2.271],[x,2.376,2.278+s*.062]);
    post(rubber,x,2.387,2.278+s*.062,.035,.055);
  }
}

// Breakwater records a near miss on the mission, not on the civilian actor.
// Bend both batches together. All LODs share the original position buffers.
function bindBlast(model){
  const bodies=model.children.map(mesh=>mesh.geometry);
  const paint=model.children[0].material;
  let bent=0,clean,scorched;
  model.userData.animate=(_,actor,f,story,m)=>{
    const hit=story?.tug===actor&&m?.bombMiss&&m.burst?.distanceTo(actor.pos)<45;
    let side=0;
    if(hit){
      const dx=m.burst.x-actor.pos.x,dz=m.burst.z-actor.pos.z;
      side=dx*Math.cos(actor.hdg)+dz*Math.sin(actor.hdg)>0?1:-1;
      model.rotation.z-=side*.29;
      model.position.y-=.55;
    }
    if(side===bent)return;
    bent=side;
    clean??=bodies.map(g=>g.attributes.position.array.slice());
    if(!scorched){
      scorched=paint.clone();
      scorched.color.setHex(0x78645a);
    }
    bodies.forEach((g,j)=>{
      const p=g.attributes.position,a=clean[j];
      p.array.set(a);
      if(hit)for(let i=0;i<a.length;i+=3){
        const x=a[i],y=a[i+1],z=a[i+2];
        // Crumple the exposed gunwale and shear the mast at its lower stays.
        const dent=Math.max(0,side*x-1.2)*Math.max(0,1-Math.abs(z)/3.5);
        const mast=Math.max(0,y-4.21);
        p.array[i]-=side*(.53*dent+.84*mast);
        p.array[i+1]-=.42*dent+.46*mast;
      }
      p.needsUpdate=true;
      g.computeVertexNormals();
      model.children[j].material=hit?scorched:paint;
    });
  };
}
