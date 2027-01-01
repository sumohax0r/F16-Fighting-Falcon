import * as T from './three.module.js';
import {yard,ivory,navy,blue,glass,steel,orange,rubber,deck,red,sides,ball} from './harbor-kit.js';

function launch(){
  const {box,rod,post,loft,finish,part,line,number,panel}=yard('Rescue launch');
  const alloy=0xbac5c7, shadow=0x303e46, rope=0xc8b894, rust=0x9c4828, trim=0xff853c;
  const rotation=(pitch=0,yaw=0,roll=0)=>new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll));
  function hoop(c,x,y,z,r,t,pitch=0,yaw=0,segments=16){
    const ring=new T.TorusGeometry(r,t,6,segments);
    part(ring,c,x,y,z,1,1,1,rotation(pitch,yaw));
    ring.dispose();
  }
  function run(c,r,path,draw=line){
    for(let i=1;i<path.length;i++)draw(c,r,path[i-1],path[i]);
  }

  // Plating, spray chine, and the stepped rubber extrusion around the gunwale.
  const hull=[[.055,-6],[.28,-5.88],[.65,-5.57],[1.02,-5.16],[1.32,-4.71],
    [1.57,-4.21],[1.76,-3.66],[1.9,-3.04],[1.97,-2.27],[2,-1],[1.98,1.1],
    [1.94,3.21],[1.9,4.7],[1.86,5.05],[1.77,5.26],[1.59,5.4]];
  loft(hull,[[-.85,.5,.86,.55,navy],[-.19,.79,.928,.25,navy],[.06,.86,.95,.2,0x25455b],
    [.15,.89,.959,.17,0x453639],[.22,.898,.961,.16,rust],[.34,.91,.96,.15,orange],
    [.38,.93,.966,.13,0x8d9693],[.43,.936,.969,.12,alloy],[.47,.93,.97,.11,0xbec2b8],
    [.91,.994,.997,.01,ivory],[.99,1,1,0,0xbec2bd],[1.03,1.026,1,0,steel],
    [1.065,1.04,1.002,-.002,shadow],[1.108,1.047,1.003,0,rubber],
    [1.14,1.04,1.002,0,0x12191d],[1.24,1.047,1.003,0,0x263037],
    [1.28,1.042,1.002,0,0x404a4f],[1.32,1.025,1,0,rubber],[1.347,1.018,1,0,alloy],
    [1.43,1.012,1,0,orange],[1.46,1,1,0,trim]],deck);

  for(const s of sides){
    // The slash and its narrow blue companion wrap over two curved strakes.
    const stripe=(u,v)=> {
      const i=Math.floor(u), [x,z]=hull[i], [a,b]=hull[i+1];
      return [s*((x+(a-x)*(u-i))*(.93+.064*v)+.009),.47+.44*v,
        (z+(b-z)*(u-i))*(.97+.027*v)+.11-.1*v];
    };
    for(const [u,w,c] of [[7.14,.64,orange],[7.91,.14,navy]]){
      for(let k=0;k<4;k++){
        const a=u+w*k/4,b=u+w*(k+1)/4;
        const p=[stripe(a,0),stripe(a+.31,1),stripe(b+.31,1),stripe(b,0)];
        panel(c,...(s>0?p:p.reverse()));
      }
    }
    for(let i=2;i<hull.length-1;i++){
      const [x,z]=hull[i],[a,b]=hull[i+1];
      for(const t of [.15,.65]){
        const u=x+t*(a-x),v=z+t*(b-z);
        box(steel,s*u*1.047,1.2,v*1.003,.034,.03,.031);
      }
    }
    for(const z of [-.86,.61,2.08,3.55,4.45]){
      const x=2-.017*(z+1);
      box(steel,s*(x-.009),.826,z,.053,.105,.316,0,-.017*s,.26*s);
      box(rubber,s*(x+.012),.82,z,.037,.067,.27,0,-.017*s,.26*s);
      for(let k=0;k<3;k++){
        const h=.08+.046*((k+Math.floor(8+z))%3),u=z+.105*(k-1);
        const drip=[ [s*(x-.048),.776,u-.02],[s*(x-.048),.776,u+.02],
          [s*(x-.048-h*.29),.776-h,u+.008],[s*(x-.048-h*.29),.776-h,u] ];
        panel(0xbbaa8e,...(s>0?drip:drip.reverse()),0xd9d7c6);
      }
    }

    // Pulpit and aft rails step down at the boarding gap. Through-bolted feet
    // and intermediate ferrules sit at each upright.
    for(const indices of [[0,2,4,6,8,9,10],[11,12,14,15]]){
      const rail=indices.map(i=>{
        const [x,z]=hull[i];
        return [s*x*.967,2.2+Math.max(0,-z-2)*.031,z*.986];
      });
      for(const [x,y,z] of rail){
        post(shadow,x,1.469,z,.074,.026);
        post(alloy,x,1.505,z,.062,.051);
        rod(steel,.029,[x,1.526,z],[x,y,z]);
        for(const h of [(y+1.49)/2,y])post(alloy,x,h,z,.043,.086);
      }
      run(alloy,.033,rail,rod);
      run(steel,.019,rail.map(([x,y,z])=>[x,(y+1.49)/2,z]),rod);
    }
    for(const i of [10,11]){
      const [x,z]=hull[i];
      line(steel,.046,[s*x*.967,1.98,z*.986],[s*x*.967,1.47,z*.986+(i===10?-.36:.36)]);
    }
    for(const y of [1.85,2.2]){
      run(rope,.023,[[s*1.915,y,1.085],[s*1.904,y-.064,1.61],[s*1.888,y-.096,2.13],
        [s*1.88,y-.07,2.64],[s*1.876,y,3.165]],rod);
    }
    for(const [x,z,fx] of [[1.57,-3.3,2.012],[1.69,3.9,2.143]]){
      box(shadow,s*x,1.475,z,.20,.03,.55);
      box(alloy,s*x,1.578,z,.102,.061,.48);
      for(const k of sides){
        post(steel,s*x,1.527,z+k*.102,.05,.11);
        line(alloy,.055,[s*x,1.58,z+k*.21],[s*x,1.61,z+k*.28]);
      }
      run(rope,.023,[[s*x,1.56,z],[s*(fx-.16),1.5,z+.08],[s*fx,1.37,z+.12],[s*fx,1.25,z+.12]],rod);
      const f=z+.12;
      post(navy,s*fx,.94,f,.133,.412);
      for(const k of sides){
        part(ball,navy,s*fx,.94+k*.198,f,.134,.115,.134);
        post(k>0?alloy:0x264866,s*fx,.94+k*.182,f,.14,.033);
      }
      post(rubber,s*fx,1.257,f,.055,.067);
      for(let k=0;k<8;k++){
        const a=k*Math.PI/4;
        box(0x24476a,s*fx+.131*Math.sin(a),.94,f+.131*Math.cos(a),.021,.312,.015,0,a);
      }
    }
  }
  for(const y of [1.912,2.324])box(alloy,0,y,-5.916,.14,.055,.055);

  // A window frame is laid out in the plane of its own raked windscreen.
  const house=[[.93,-2.25],[1.42,-1.5],[1.42,2.15],[1.24,2.4]];
  loft(house,[[1.46,1,1,0,shadow],[1.53,1.02,1.012,0,rubber],[1.59,1.01,1.006,0,steel],
    [1.64,1,1,0,rust],[2.26,1,1,0,orange],[2.3,1.017,1.008,0,trim],[2.37,1,1,0,rubber],
    [3.36,.926,.89,.15,glass],[3.44,.92,.88,.16,rubber],[3.48,1.06,1,.14,0x82351f],
    [3.53,1.074,1.012,.14,0xb83414],[3.63,1.074,1.012,.14,orange],[3.67,1.05,1,.14,ivory]],ivory);
  function pane(a,b){
    const [x,z]=a,[u,v]=b, n=new T.Vector2(v-z,x-u).normalize();
    return (k,h,r)=>[(x+(u-x)*k)*(1-.074*h)+n.x*r,2.37+.99*h,
      (z+(v-z)*k)*(1-.11*h)+.15*h+n.y*r];
  }
  function frame(a,b){
    const pt=pane(a,b);
    const loop=(k,h,r)=>[[k,h],[k,1-h],[1-k,1-h],[1-k,h],[k,h]].map(([i,j])=>pt(i,j,r));
    run(rubber,.058,loop(.033,.035,.015));
    run(steel,.014,loop(.071,.072,.021));
    line(orange,.089,pt(0,-.047,.021),pt(0,1.069,.021));
    line(trim,.018,pt(.033,-.034,.069),pt(.033,1.043,.069));
  }
  const glazing=[[.93,-2.25],[1.42,-1.5],[1.42,.22],[1.42,1.44],[1.42,2.15],[1.24,2.4],[.47,2.4]];
  const rim=[...glazing,...glazing.slice().reverse().map(([x,z])=>[-x,z]),[0,-2.25]];
  rim.forEach((p,i)=>frame(p,rim[(i+1)%rim.length]));
  for(const s of sides){
    rod(steel,.055,[s*.36,2.32,-2.26],[s*.36,2.32,-2.35]);
    line(alloy,.03,[s*.36,2.32,-2.35],[s*.62,2.88,-2.131]);
    line(rubber,.04,[s*.5,2.52,-2.225],[s*.732,3.24,-1.934]);
    number(s,1.43,1.95,-.91,.43);
    box(steel,s*1.43,1.93,.78,.045,.66,.99);
    box(orange,s*1.46,1.93,.78,.04,.61,.93);
    box(rubber,s*1.49,2.09,.54,.045,.055,.22);
    for(const y of [1.73,2.12]){
      box(alloy,1.49*s,y,1.16,.045,.076,.166);
      post(steel,1.513*s,y,1.17,.021,.095);
    }
    box(shadow,s*1.44,1.96,1.78,.06,.45,.53);
    for(let i=0;i<5;i++)box(steel,s*1.48,1.79+.085*i,1.78,.079,.03,.49,0,0,.32*s);
    for(const z of [-1.24,-.58,.11,1.41,2.05])
      for(const y of [1.694,2.18])box(steel,s*1.422,y,z,.024,.031,.031);
    run(alloy,.028,[[s*1.4,3.66,-1.33],[s*1.4,3.78,-1.22],[s*1.4,3.78,2.05],[s*1.4,3.66,2.17]],rod);
    post(steel,s*1.4,3.72,.3,.024,.12);
    for(let i=0;i<13;i++){
      const z=-1.48+.297*i;
      box(shadow,s*1.67,1.47,z,.343,.018,.25);
      for(const k of sides)box(steel,s*1.67,1.482,z+.066*k,.306,.011,.022);
    }
  }

  // Recessed hatch and windlass with line passing through the bow roller.
  box(shadow,0,1.49,-3.33,1.42,.055,1.23);
  box(alloy,0,1.523,-3.33,1.35,.05,1.17);
  box(0x394549,0,1.559,-3.33,1.21,.048,1.03);
  for(const s of sides){
    box(steel,s*.405,1.588,-2.82,.21,.043,.099);
    box(steel,s*.36,1.59,-3.81,.17,.056,.072);
    line(alloy,.037,[s*.36,1.62,-3.81],[s*.21,1.62,-3.72]);
    for(let i=0;i<5;i++)box(0x45565c,s*1.07,1.465,-2.54-i*.304,.571,.014,.25);
  }
  for(const [y,r,h,c] of [[1.49,.302,.06,rubber],[1.54,.284,.062,alloy],[1.63,.204,.12,shadow],
    [1.71,.27,.05,steel],[1.76,.137,.058,alloy],[1.8,.066,.04,shadow]])post(c,0,y,-4.5,r,h);
  for(let i=0;i<3;i++){
    hoop(rope,.62,1.49,-4.27,.226-i*.05,.026,Math.PI/2);
    hoop(rope,0,1.582+.043*i,-4.5,.211,.024,Math.PI/2);
  }
  run(rope,.029,[[-.21,1.58,-4.5],[-.03,1.51,-5.54],[0,1.56,-5.94]],rod);
  rod(steel,.057,[-.13,1.506,-5.76],[.13,1.506,-5.76]);

  // Stern access, life ring with reflective tape and lashed inflatable packs.
  box(rubber,0,1.925,2.408,.989,.742,.034);
  box(orange,0,1.936,2.433,.889,.656,.032);
  box(steel,.3,2.144,2.46,.155,.044,.044);
  for(const s of sides)box(steel,-.81+s*.249,2.594,2.4,.085,.102,.262);
  hoop(orange,-.81,2.4,2.516,.314,.078,0,0,28);
  hoop(rope,-.81,2.4,2.522,.414,.015,0,0,26);
  for(const s of sides){
    for(const k of sides){
      const a=s*k*Math.PI/4;
      box(ivory,-.81+s*.226,2.4+k*.226,2.517,.208,.129,.164,0,0,a);
    }
    const x=s*1.14;
    box(shadow,x,1.51,3.68,.79,.092,2.024);
    const pack=new T.SphereGeometry(1,18,12);
    part(pack,orange,x,1.797,3.68,.445,.36,1.067);
    pack.dispose();
    for(const z of [3.25,4.11]){
      run(rubber,.079,[[x-.456,1.555,z],[x-.401,1.906,z],[x-.26,2.082,z],
        [x,2.156,z],[x+.26,2.082,z],[x+.401,1.906,z],[x+.456,1.555,z]]);
      box(alloy,x,2.2,z,.162,.035,.124);
      box(shadow,x,2.224,z,.104,.017,.065);
    }
    box(ivory,x,2.154,3.68,.231,.035,.295);
    box(red,x,2.176,3.68,.05,.014,.17);
    box(red,x,2.178,3.68,.17,.014,.05);
    for(const z of [3,3.56,4.12,4.68])box(shadow,s*.29,1.469,z,.538,.017,.494);
    run(alloy,.032,[[s*1.537,2.2,5.324],[s*1.415,2.2,5.336],[s*1.415,1.49,5.336]],rod);

    // Outboard cowl sections, tilt gear, cooling slots and control cables.
    const cx=s*.71;
    box(steel,cx,1.182,5.402,.62,.45,.112);
    const profile=[[.16,.431],[.62,.463],[1.32,.483],[1.55,.46],[1.684,.39],[1.74,.288],[1.762,.181]];
    const shell=profile.map(([y,r])=>Array.from({length:16},(_,i)=>{
      const coord=v=>r*Math.sign(v)*Math.pow(Math.abs(v),.55),a=i*Math.PI/8;
      return [cx+coord(Math.sin(a)),y,5.54+coord(Math.cos(a))];
    }));
    const paint=[0x1d282e,shadow,rubber,0x24303a,0x3b4950,0x51616a,steel];
    shell.forEach((row,i)=>{
      for(let j=0;j<row.length;j++){
        const k=(j+1)%row.length;
        if(i)panel(paint[i-1],shell[i-1][k],row[k],row[j],shell[i-1][j],paint[i]);
      }
    });
    box(steel,cx,1.748,5.54,.376,.044,.376);
    post(steel,cx,1.76,5.54,.24,.025);
    // Lower gear case and skeg.
    part(ball,shadow,cx,-.122,5.56,.177,.571,.313);
    box(rubber,cx,-.476,5.56,.537,.045,.62);
    rod(steel,.114,[cx,-.633,5.317],[cx,-.633,5.919]);
    rod(rubber,.085,[cx,-.633,5.919],[cx,-.633,5.98]);
    for(let i=0;i<3;i++){
      const a=i*2*Math.PI/3;
      part(ball,steel,cx-.134*Math.sin(a),-.633+.134*Math.cos(a),5.943,.083,.118,.026,rotation(.32,0,a));
    }
    box(alloy,cx,1.36,6.019,.677,.069,.036);
    for(let i=0;i<6;i++)box(0x111b21,cx,1.201-i*.062,6.022,.527,.031,.034);
    run(rubber,.036,[[cx,1.5,5.17],[cx*.71,1.723,4.98],[cx*.59,1.688,5.233],[cx*.69,1.492,5.29]],rod);
  }
  for(const y of [.59,.83,1.07,1.31])box(alloy,0,y,5.531,.393,.038,.114);
  for(const s of sides)run(steel,.026,[[s*.188,.524,5.53],[s*.188,1.405,5.53],[s*.188,1.49,5.27]],rod);

  // A pair of adjustable work lights illuminate the aft deck.
  for(const s of sides){
    const x=s*.82;
    box(shadow,x,3.494,2.568,.372,.053,.118);
    for(const k of sides)box(alloy,x+k*.169,3.391,2.571,.037,.218,.061);
    rod(steel,.038,[x-.197,3.34,2.565],[x+.197,3.34,2.565]);
    box(rubber,x,3.339,2.576,.309,.193,.172,.32);
    box(alloy,x,3.311,2.658,.284,.162,.041,.32);
    for(let i=-1;i<=1;i++)rod(ivory,.036,[x+i*.083,3.304,2.67],[x+i*.083,3.289,2.712]);
  }

  // Roof equipment, navigation lights and stayed radar mast.
  for(const s of sides){
    const x=s*.94;
    for(const [y,r,h,c] of [[3.72,.213,.101,rubber],[3.784,.189,.036,steel],
      [3.88,.168,.164,blue],[3.974,.171,.034,0x79cfde],[4.016,.153,.05,ivory]])
      post(c,x,y,.26,r,h);
    post(shadow,s*1.26,3.708,-1.17,.133,.091);
    post(s<0?red:0x209f65,s*1.26,3.83,-1.17,.105,.167);
    post(alloy,s*1.26,3.922,-1.17,.108,.021);
    rod(steel,.029,[s*.69,3.68,1.11],[0,5.15,.75]);
    post(steel,s*.89,4.69,1.97,.019,2.1);
    post(rubber,s*.89,3.8,1.97,.065,.26);
    post(alloy,s*.89,3.96,1.97,.044,.061);
    box(steel,s*.575,5.37,.75,.043,.192,.319);
  }
  post(steel,0,4.5,.75,.093,1.85);
  box(ivory,0,5.4,.75,1.84,.19,.31);
  post(steel,0,5.9,.75,.037,1.05);
  box(rubber,0,5.26,.75,.48,.12,.34);
  post(steel,0,3.72,-.81,.48,.14);
  part(ball,ivory,0,3.84,-.81,.46,.26,.46);
  rod(rubber,.19,[0,4.49,.7],[0,4.49,.32]);
  rod(alloy,.183,[0,4.49,.32],[0,4.49,.267]);
  rod(ivory,.149,[0,4.49,.267],[0,4.49,.249]);
  // Small cloth pennant, double-faced so the free edge reads from either beam.
  const edge=(t,k)=>[.037+.104*Math.sin(t*8)+.44*t,6.205-.127*t+k*.16*(1-t*.98),.75+.88*t];
  for(let i=0;i<10;i++){
    const a=i/10,b=(i+1)/10;
    const p=[edge(a,-1),edge(a,1),edge(b,1),edge(b,-1)];
    panel(alloy,...p,ivory);
    panel(ivory,...p.reverse(),alloy);
  }
  const model=finish();
  model.add(rescueGear(hull,rim.map((p,i)=>pane(p,rim[(i+1)%rim.length]))),breach(),engineFire());
  return model;
}

// Separate batches preserve the hull's baked lighting and allow damaged
// launches to share all their geometry with the undamaged fleet.
function rescueGear(hull,panes){
  const {box,line,post,rod,panel,finish}=yard('Rescue equipment');
  const webbing=0x293843,board=0xf4ae25,alloy=0xbac5c7;
  // Shade under the visor and a narrow reflected sky band. Keep the
  // reflections behind the wipers and the broken laminate on a damaged boat.
  for(const pt of panes){
    panel(0x223e4b,pt(.078,.755,.006),pt(.078,.92,.006),
      pt(.922,.92,.006),pt(.922,.81,.006),0x0c202b);
    panel(0x658899,pt(.086,.545,.007),pt(.086,.631,.007),
      pt(.916,.744,.007),pt(.916,.711,.007),0x426273);
  }
  for(const s of sides){
    // Match the hull's taper at each end of a scrape. Thin patches of
    // exposed metal break through the lip above the rubber rubbing strip.
    for(let i=2;i<hull.length-1;i++){
      const [x,z]=hull[i],[u,v]=hull[i+1];
      const lip=(t,h)=>[s*((x+(u-x)*t)*(1.018-.006*h)+.004),
        1.347+.083*h,z+(v-z)*t];
      const a=.02+((i*19+7*s)%11)*.045,b=a+.17+(i%4)*.073;
      const p=[lip(a,.13),lip(a+.042,.36+(i%3)*.11),lip(b,.61),lip(b-.03,.41)];
      panel(i%3?0xb68362:alloy,...(s>0?p:p.reverse()),0xeaa370);
      // Salt and fouling at the top of the anti-fouling paint.
      const tide=(t,h)=>[s*((x+(u-x)*t)*(.898+.012*h)+.006),.22+.12*h,
        (z+(v-z)*t)*(.961-.001*h)+.16-.01*h];
      const stain=[tide(0,0),tide(0,.17+.045*(i%6)),tide(.92,.07+.04*(i%5)),tide(1,0)];
      panel(0x6b4933,...(s>0?stain:stain.reverse()),0xb35c32);
    }
    // Graduated draft marks on the aft chine, painted on the sloped face.
    for(let i=0;i<7;i++){
      const mark=(t,h)=>[s*((1.94-.04*t)*(.93+.064*h)+.009),.47+.44*h,
        (3.21+1.49*t)*(.97+.027*h)+.11-.1*h];
      const h=.065+i*.12,r=i%2?.55:.62;
      const p=[mark(.49,h),mark(.49,h+.047),mark(r,h+.047),mark(r,h)];
      panel(navy,...(s>0?p:p.reverse()));
    }
  }
  // A yardarm carries the masthead steaming light and two halyards.
  // Leave the flexible VHF whips and the pennant clear of its ends.
  box(alloy,0,5.79,.75,2.05,.052,.057);
  box(webbing,0,5.79,.75,.154,.104,.141);
  for(const s of sides){
    line(steel,.024,[0,5.565,.75],[s*.871,5.79,.75]);
    line(0xb6a783,.014,[s*.993,5.79,.75],[s*1.02,3.692,1.08]);
    box(webbing,s*.993,5.785,.75,.065,.103,.094);
  }
  box(rubber,0,5.919,.695,.152,.166,.13);
  box(ivory,0,5.919,.622,.131,.116,.053);
  for(const y of [5.89,5.945])box(alloy,0,y,.594,.13,.011,.013);

  // Transverse spine board in rubber saddles, with recessed hand grips,
  // head blocks and quick-release straps over the runners.
  for(const s of sides){
    box(rubber,s*.67,3.709,1.61,.143,.078,.65);
    box(steel,s*.67,3.726,1.61,.183,.041,.696);
    box(0xd77a14,0,3.77,1.61+s*.241,1.99,.053,.065);
    box(board,s*.977,3.787,1.61,.122,.069,.435);
    for(const x of [-.83,-.42,0,.42,.83])
      box(rubber,x,3.818,1.61+s*.187,.158,.012,.048);
    box(orange,.797,3.862,1.61+s*.12,.237,.102,.112);
    box(webbing,s*.67,3.835,1.61,.079,.031,.692);
    box(steel,s*.67,3.858,1.57,.12,.021,.101);
    box(rubber,s*.67,3.872,1.57,.068,.012,.051);
    for(const k of sides)box(webbing,s*.67,3.769,1.61+k*.335,.079,.124,.022);
  }
  box(board,0,3.785,1.61,1.914,.064,.505);
  for(const s of sides){
    // Air horns of unequal length, strapped to the forward roof.
    const x=s*.807,z=-1.61+.09*s;
    box(rubber,x,3.691,-1.009,.184,.042,.45);
    for(const u of [-.85,-1.16])post(steel,x,3.763,u,.039,.126);
    rod(steel,.106,[x,3.837,-.7],[x,3.837,-.914]);
    rod(ivory,.054,[x,3.837,-.9],[x,3.837,z+.174]);
    for(const [r,d] of [[.075,.172],[.098,.111],[.132,.05]])
      rod(ivory,r,[x,3.837,z+d+.02],[x,3.837,z+d-.047]);
    rod(rubber,.111,[x,3.837,z+.004],[x,3.837,z-.003]);
    // Hooded extraction vents with rain lips and aft-facing louvers.
    const v=s*.446;
    box(rubber,v,3.699,2.222,.55,.058,.399);
    box(ivory,v,3.798,2.222,.486,.158,.357);
    box(navy,v,3.798,2.405,.418,.121,.017);
    for(let i=-1;i<=1;i++)box(steel,v,3.798+i*.041,2.423,.418,.015,.052,.42);
    box(ivory,v,3.89,2.245,.514,.035,.417);
    line(steel,.025,[v,3.87,2.07],[v,3.73,2.035]);

    // The beacon cages hinge open towards the handrails. Run the power
    // leads in clips along the roof to the mast junction box.
    const bx=s*.94;
    for(const k of sides){
      line(alloy,.025,[bx+k*.186,3.78,.26],[bx+k*.175,4.063,.26]);
      line(alloy,.025,[bx,3.78,.26+k*.186],[bx,4.063,.26+k*.175]);
      box(rubber,s*(.37+k*.095),3.71,.75,.036,.07,.108);
    }
    line(alloy,.025,[bx-.174,4.063,.26],[bx+.174,4.063,.26]);
    line(alloy,.025,[bx,4.063,.086],[bx,4.063,.434]);
    line(rubber,.038,[bx,3.692,.46],[bx,3.692,.75]);
    line(rubber,.038,[bx,3.692,.75],[s*.155,3.692,.75]);
    for(const z of [-.34,.87,1.64]){
      box(steel,s*1.2,3.682,z,.2,.028,.69);
      for(let i=-2;i<=2;i++)box(webbing,s*1.2,3.701,z+i*.126,.156,.014,.085);
    }
    // Lenses sit behind the orange visor on the forward edge of the roof.
    box(webbing,s*.52,3.739,-1.944,.74,.138,.18);
    box(alloy,s*.52,3.759,-2.04,.695,.102,.04);
    for(let j=0;j<5;j++){
      const x=s*(.257+j*.132);
      box(j<3?0x75c6de:ivory,x,3.758,-2.069,.115,.076,.028);
      box(0xe4fbff,x,3.771,-2.087,.071,.025,.012);
    }
    box(orange,s*.52,3.825,-1.973,.766,.032,.264);

    // Raised hatch lip, hinge pins and tread strips.
    box(steel,s*.587,1.591,-3.33,.026,.02,.988);
    for(let j=-2;j<=2;j++)box(ivory,s*.587,1.608,-3.33+j*.22,.03,.014,.03);
    rod(steel,.028,[s*.405-.12,1.611,-2.82],[s*.405+.12,1.611,-2.82]);
    for(let j=0;j<5;j++){
      const z=-2.54-j*.304;
      for(const k of sides)box(steel,s*1.07,1.48,z+.066*k,.462,.013,.025);
    }

    // Side boarding grips with recessed mounting pads. A hook pole is
    // clipped along the port sill below the glass.
    for(const z of [.31,1.355]){
      const point=(h,d)=>[s*(1.42-.105*h+d),2.37+.99*h,z*(1-.11*h)+.15*h];
      for(const h of [.14,.68]){
        box(webbing,...point(h,.035),.061,.109,.091,0,0,s*.106);
        line(alloy,.042,point(h,.034),point(h,.13));
      }
      line(alloy,.045,point(.14,.13),point(.68,.13));
    }
    for(const z of [-1.48,.22,1.44,2.14]){
      const a=[s*1.432,2.37,z],b=[s*1.329,3.36,z*.89+.15];
      line(steel,.032,a,b);
    }

    // Reflective cuffs follow the compound curve of each inflated pack.
    // Lash handles bridge the top of the cuff, leaving the buckle visible.
    const cx=1.14*s;
    for(const k of sides){
      const seam=(i,d)=>{
        const a=i*Math.PI/14,r=Math.sqrt(1-(d/1.067)**2);
        return [cx+.456*r*Math.sin(a),1.797+.371*r*Math.cos(a),3.68+d];
      };
      const a=.71*k+.071,b=.71*k-.071;
      for(let i=-7;i<7;i++)
        panel(i%4?ivory:alloy,seam(i,a),seam(i+1,a),seam(i+1,b),seam(i,b));
      for(const u of sides)line(webbing,.043,seam(2*u,.71*k),[cx+.132*u,2.141,3.68+.71*k]);
      box(webbing,cx,2.141,3.68+.71*k,.286,.044,.052);
    }
    // Folded boarding ladder, nonslip tread inserts and outboard controls.
    const xg=s*.187;
    rod(alloy,.022,[xg,1.472,4.842],[xg,1.795,4.965]);
    rod(alloy,.022,[xg,1.795,4.965],[xg,1.795,5.33]);
    rod(alloy,.022,[xg,1.795,5.33],[xg,1.422,5.526]);
    for(const z of [3,3.56,4.12,4.68])
      for(const k of sides)box(steel,s*.29,1.484,z+.107*k,.397,.016,.041);
    const engine=s*.71;
    box(rubber,engine,1.769,5.54,.452,.032,.387);
    for(let j=-2;j<=2;j++)box(deck,engine,1.795,5.54+j*.066,.351,.025,.042,-.21);
    for(const k of sides){
      const side=engine+k*.481;
      box(alloy,side,1.28,5.54,.034,.064,.595);
      box(orange,side,1.2,5.54,.04,.065,.595);
      for(let j=-1;j<=1;j++)box(webbing,side,1.08,5.54+j*.14,.038,.113,.064,.41);
    }
  }
  box(webbing,0,3.747,.75,.377,.154,.42);
  box(steel,0,3.831,.75,.343,.037,.39);
  post(alloy,0,3.885,.75,.147,.078);
  line(webbing,.032,[0,3.903,.851],[0,5.26,.851]);
  for(const h of [4.02,4.337,4.65,5.095])post(alloy,0,h,.75,.121,.04);
  for(const s of sides){
    line(steel,.036,[0,4.754,.75],[s*.552,5.315,.75]);
    box(navy,s*.734,5.396,.59,.311,.117,.02);
    for(let i=0;i<3;i++)box(alloy,s*(.663+.075*i),5.396,.572,.03,.078,.019,0,0,.42);
  }
  // Match the 47 on either beam, readable from overhead.
  for(const [x,z,u,v] of [[-.43,-3.2,-.205,-3.631],[-.47,-3.2,-.043,-3.2],
    [-.133,-3.631,-.133,-3.029],[.051,-3.593,.443,-3.593],[.406,-3.593,.163,-3.029]])
    line(ivory,.072,[x,1.556,z],[u,1.556,v]);
  for(const z of [-1.07,.28,1.45]){
    box(webbing,-1.489,2.329,z,.151,.082,.083);
    box(alloy,-1.571,2.329,z,.046,.098,.107);
  }
  rod(board,.029,[-1.537,2.329,-1.29],[-1.537,2.329,1.89]);
  rod(rubber,.039,[-1.537,2.329,-1.31],[-1.537,2.329,-1.092]);
  rod(alloy,.039,[-1.537,2.329,1.726],[-1.537,2.329,1.931]);
  line(alloy,.042,[-1.537,2.329,1.89],[-1.537,2.458,1.785]);
  line(alloy,.042,[-1.537,2.458,1.785],[-1.537,2.458,1.701]);
  for(const y of [.59,.83,1.07,1.31])box(rubber,0,y+.026,5.531,.288,.017,.085);

  // Waterproof emergency case beside the stern hatch.
  box(webbing,.846,1.974,2.454,.648,.605,.122);
  box(board,.846,1.974,2.536,.591,.547,.131);
  box(0x21735a,.846,1.974,2.608,.373,.343,.02);
  box(ivory,.846,1.974,2.621,.075,.254,.017);
  box(ivory,.846,1.974,2.622,.254,.075,.017);
  for(const s of sides)box(steel,.846+.187*s,2.222,2.604,.085,.115,.037);
  const mesh=finish().children[0];
  mesh.userData.closeFittings=true;
  return mesh;
}

function breach(){
  const {panel,line,finish}=yard('Cabin strike');
  // Follow the rake of the starboard driver's window. Jagged exposed
  // laminate, missing glass and radiating cracks terminate inside its seal.
  const point=(u,v,d)=>[1.42*(1-.074*v)+d,2.37+.99*v,(-.669+u)*(1-.11*v)+.15*v];
  const rim=(i,r,d)=>{
    const a=i*Math.PI/7,scale=r*(1+.16*Math.sin(a*5));
    return point(.64*scale*Math.sin(a),.405+.35*scale*Math.cos(a),d);
  };
  for(let i=0;i<14;i++){
    const a=rim(i,.68,.023),b=rim(i+1,.68,.023);
    if(i%2===0)panel(0x0c141b,point(0,.405,.016),a,b,rim(i+2,.68,.023));
    panel(i%3?0x7799a2:ivory,a,rim(i,.77,.014),rim(i+1,.77,.014),b);
    if(i%2)line(0xb9d4da,.013,a,rim(i+.36,1.01,.022));
  }
  return finish().children[0];
}

function engineFire(){
  const {box,line,rod,finish}=yard('Ruptured exhaust');
  // Burned grille and buckled slats on the same side as the cabin hit.
  box(0x292326,.71,1.051,6.047,.569,.394,.018);
  for(let i=0;i<6;i++){
    const y=1.201-i*.062;
    line(0x65473a,.025,[.45,y,6.06],[.693,y-.044,6.116]);
    line(0x483538,.025,[.97,y,6.06],[.723,y+.019,6.103]);
  }
  for(const s of sides){
    const x=.71+s*.115;
    rod(0x292223,.054,[x,1.719,5.605],[x+.013,1.781,5.605]);
    line(rubber,.029,[x,1.775,5.605],[x+s*.039,1.85,5.502]);
    line(0x9e6340,.015,[x+s*.039,1.85,5.502],[x+s*.074,1.827,5.441]);
  }
  return finish().children[0];
}

let template;
export function boat(){
  const model=(template??=launch()).clone();
  const [,,glassHit,engineHit]=model.children;
  glassHit.visible=engineHit.visible=false;
  model.userData.animate=(_,actor,f,story)=>{
    // The rescue ship's list is also present in recorded flights.
    const hits=story?.boat===actor&&Number.isFinite(story.hull)?3-story.hull:
      story?.lanes?.find(lane=>lane.ship===actor)?.hits??
      (/^Rescue\b/.test(actor.label)?Math.round((actor.bank||0)/.11):0);
    glassHit.visible=hits>=1;
    engineHit.visible=hits>=2;
    model.position.y=actor.pos.y-.084*Math.max(0,hits)**2;
  };
  return model;
}
