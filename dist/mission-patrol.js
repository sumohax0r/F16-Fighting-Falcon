import {yard,glass,rubber,steel,sides,ball} from './harbor-kit.js';

export function patrol(){
  const cutter=yard('Vey patrol cutter');
  const {loft,line,box,rod,part,post,panel,finish}=cutter;
  const keel=0x17242e, ink=0x10181f, hull=0x324551, rail=0x687979, paint=0x52656e;
  const edge=0x8e9c9d, pale=0xb6c3c0, tread=0x37454b, amber=0xdf9846;
  function pipe(c,r,points){
    for(let i=1;i<points.length;i++)rod(c,r,points[i-1],points[i]);
  }
  function stack(x,z,base,rings){
    let y=base;
    for(const [c,r,h] of rings){
      post(c,x,y+h/2,z,r,h);
      y+=h;
    }
  }

  // Fine entry, pronounced spray rails and a broad waterjet transom.
  const stations=[[.04,-6],[.24,-5.88],[.54,-5.63],[.84,-5.32],[1.13,-4.93],
    [1.39,-4.5],[1.62,-4.02],[1.81,-3.49],[1.93,-2.87],[2,-2.16],
    [2,3.38],[1.98,4.36],[1.94,5.02],[1.88,5.23],[1.69,5.4]];
  loft(stations,[[-.85,.57,.85,.45,keel],[-.21,.79,.92,.28,0x292930],
    [.035,.84,.935,.23,0x593a36],[.125,.872,.94,.216,ink],[.23,.885,.946,.194,keel],
    [.275,.926,.961,.141,ink],[.31,.93,.961,.141,paint],[.355,.915,.961,.141,hull],
    [.48,.944,.974,.095,keel],[.53,.968,.984,.06,paint],[.57,.953,.984,.06,keel],
    [.64,.97,.99,.044,hull],[1.14,1,1,0,hull],[1.18,1.018,1,0,paint],
    [1.205,1.033,1,0,ink],[1.267,1.047,1,0,rubber],[1.284,1.04,1,0,steel],
    [1.335,1.047,1,0,keel],[1.387,1.03,1,0,rubber],[1.405,1.014,1,0,ink],
    [1.465,1.009,1,0,paint],[1.49,1,1,0,edge]],tread);
  for(const s of sides){
    for(const [z,w,c] of [[-2,.62,pale],[-1.27,.12,edge],[-1.045,.12,edge]]){
      const p=[[1.948,.64,z],[2.008,1.14,z+.48],[2.008,1.14,z+.48+w],[1.948,.64,z+w]];
      panel(c,...(s>0?p:p.reverse()).map(([x,y,v])=>[x*s,y,v]));
    }
    for(const z of [.37,1.67,2.97,4.27]){
      const x=z>4?1.974:1.994;
      box(rail,s*x,1.008,z,.043,.14,.38,0,0,s*.12);
      box(ink,s*(x+.02),1.008,z,.023,.098,.329,0,0,s*.12);
      box(steel,s*(x+.034),1.002,z,.02,.017,.295);
      for(const k of sides){
        const a=z+.102*k;
        const d=z>4?.019:0;
        const stain=[[s*(1.967-d),.751,a],[s*(1.989-d),.935,a-.022],
          [s*(1.989-d),.935,a+.022],[s*(1.967-d),.751,a+.006]];
        panel(0x30383b,...(s>0?stain:stain.reverse()),0x615449);
      }
    }

    // The lifelines dip below the gun's line of fire at the stem.
    for(const indices of [[2,4,6,8,9],[9,10],[11,13,14]]){
      const path=indices.map(i=>stations[i]);
      if(indices[0]===9)path.splice(1,0,[2,-1.05],[2,.06],[2,1.17],[2,2.28]);
      const railPath=path.map(([x,z])=>[s*x*.961,2.145+Math.min(0,z+2.16)*.121,z*.985]);
      railPath.forEach(([x,y,z],i)=>{
        if(indices[0]===9&&!i)return;
        stack(x,z,1.49,[[keel,.081,.026],[rail,.056,.077],[edge,.025,y-1.593],[steel,.036,.031]]);
      });
      pipe(rail,.028,railPath);
      pipe(steel,.014,railPath.map(([x,y,z])=>[x,(y+1.49)/2,z]));
    }
    for(const [x,z,k] of [[1.922,3.33,-1],[1.904,4.295,1]]){
      line(rail,.038,[s*x,1.978,z],[s*(x-.025),1.496,z+.31*k]);
    }
    for(const [x,z] of [[1.62,-2.88],[1.61,4.72]]){
      box(keel,s*x,1.514,z,.268,.043,.56);
      for(const k of sides)stack(s*x,z+.136*k,1.533,[[rail,.084,.041],[edge,.063,.134],[steel,.091,.036]]);
      rod(steel,.024,[s*(x-.06),1.686,z-.122],[s*(x+.06),1.61,z+.122]);
    }
    for(let i=0;i<15;i++){
      const z=-2.14+i*.322;
      box(keel,s*1.677,1.499,z,.316,.017,.286);
      for(const k of sides)box(rail,s*1.676,1.513,z+.071*k,.28,.017,.018);
    }
  }

  // Enclosed foredeck mount with trunnion caps, sight and recoil jacket.
  const gun=-3.57;
  stack(0,gun,1.49,[[keel,1.014,.052],[rail,.972,.061],[rubber,.846,.113],
    [edge,.851,.047],[hull,.779,.094],[ink,.744,.044]]);
  for(let i=0;i<16;i++){
    const a=Math.PI*i/8;
    post(edge,.898*Math.cos(a),1.614,gun+.898*Math.sin(a),.035,.025);
  }
  loft([[.424,-.895],[.751,-.523],[.748,.498],[.562,.806]],
    [[1.896,.84,.84,gun,ink],[2.01,1,1,gun,hull],[2.075,1,1,gun,rail],
      [2.543,.801,.766,gun,paint],[2.64,.662,.608,gun,rail],[2.66,.632,.593,gun,edge]],paint);
  const barrel=z=>[0,2.31-(z+4.23)*.115,z];
  for(const [c,r,z,v] of [[ink,.249,-4.21,-4.48],[hull,.196,-4.48,-4.77],
    [rail,.204,-4.69,-4.756],[rubber,.132,-4.77,-4.92],[steel,.117,-4.92,-5.09],
    [keel,.091,-5.09,-5.614],[paint,.127,-5.614,-5.884],[edge,.13,-5.884,-5.92],
    [ink,.091,-5.92,-5.934]])rod(c,r,barrel(z),barrel(v));
  for(const s of sides){
    for(const [c,r,x,u] of [[keel,.227,.56,.772],[rail,.185,.772,.81],[hull,.147,.81,.838]])
      rod(c,r,[x*s,2.287,-3.81],[u*s,2.287,-3.81]);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      rod(edge,.023,[.836*s,2.287+.115*Math.sin(a),-3.81+.115*Math.cos(a)],
        [.854*s,2.287+.115*Math.sin(a),-3.81+.115*Math.cos(a)]);
    }
    for(let i=0;i<4;i++)box(ink,s*(.681+.012*i),2.333-i*.038,-3.328,.04,.018,.312,0,0,s*.31);
    for(let i=0;i<3;i++)box(ink,s*.124,2.481,-5.716-.056*i,.015,.086,.026,.115);
  }
  box(keel,.189,2.694,-3.612,.396,.085,.471);
  box(hull,.189,2.814,-3.612,.357,.18,.455);
  box(rail,.189,2.912,-3.643,.375,.032,.546);
  for(const x of [.117,.263]){
    rod(ink,.069,[x,2.811,-3.835],[x,2.811,-3.871]);
    rod(x>.2?amber:0x457484,.047,[x,2.811,-3.871],[x,2.811,-3.88]);
  }

  // Reverse-raked bridge windows with individual seals and wipers.
  const bridge=[[.746,-2.014],[1.402,-1.246],[1.402,1.726],[1.089,2.126]];
  loft(bridge,[[1.49,1,1,0,ink],[1.57,1.034,1.024,0,keel],[1.622,1,1,0,rail],
    [2.473,1,1,0,paint],[2.524,1.017,1.011,0,edge],[2.586,.918,.929,0,hull],
    [2.641,.918,.929,0,ink],[3.365,.999,1.034,-.041,glass],
    [3.428,1,1.034,-.041,rubber],[3.466,1.099,1.1,-.052,keel],
    [3.57,1.099,1.1,-.052,hull],[3.612,1.059,1.069,-.052,steel]],paint);
  const panes=[bridge[0],bridge[1],[1.402,-.38],[1.402,.75],bridge[2],bridge[3],[.451,2.126]];
  const rim=[...panes,...panes.slice().reverse().map(([x,z])=>[-x,z]),[0,-2.014]];
  rim.forEach(([x,z],i)=>{
    const [u,v]=rim[(i+1)%rim.length],len=Math.hypot(v-z,x-u);
    const point=(k,h,t)=>[(x+k*(u-x))*(.918+.081*h)+t*(v-z)/len,2.641+.724*h,
      (z+k*(v-z))*(.929+.105*h)-.041*h+t*(x-u)/len];
    line(paint,.092,point(0,-.091,.018),point(0,1.11,.018));
    for(const [a,w,c] of [[.044,.043,ink],[.092,.014,rail]]){
      const loop=[[a,a],[a,1-a],[1-a,1-a],[1-a,a],[a,a]];
      for(let j=1;j<loop.length;j++)line(c,w,point(...loop[j-1],.014),point(...loop[j],.014));
    }
    if(z< -1&&v< -1){
      rod(steel,.04,point(.322,1.033,0),point(.322,1.033,.094));
      line(keel,.023,point(.322,1.033,.094),point(.587,.431,.094));
      line(ink,.035,point(.58,.155,.058),point(.607,.833,.058));
      line(steel,.023,point(.587,.431,.094),point(.587,.431,.054));
    }
  });
  for(const s of sides){
    box(keel,s*1.411,2.048,-.71,.041,.744,.823);
    box(rail,s*1.44,2.048,-.71,.027,.678,.753);
    box(hull,s*1.463,2.048,-.71,.022,.595,.648);
    numberPlate(s);
    box(ink,1.413*s,2.076,.257,.028,.879,.875);
    box(rail,1.439*s,2.066,.257,.03,.81,.811);
    box(paint,1.466*s,2.066,.257,.03,.742,.737);
    for(const h of [1.786,2.329]){
      box(steel,1.495*s,h,.607,.029,.092,.179);
      post(edge,1.51*s,h,.608,.023,.119);
    }
    rod(keel,.053,[s*1.48,2.111,.004],[s*1.55,2.111,.004]);
    line(pale,.032,[s*1.553,2.111,.004],[s*1.553,2.071,.184]);
    box(ink,1.414*s,2.067,1.23,.036,.711,.754);
    for(let i=0;i<8;i++)box(rail,1.457*s,1.781+.079*i,1.23,.123,.035,.688,0,0,s*.405);
    pipe(edge,.027,[[1.4*s,2.455,.805],[1.541*s,2.37,.805],[1.541*s,1.792,.805],[1.4*s,1.701,.805]]);
    pipe(steel,.032,[[1.371*s,3.61,-1.23],[1.371*s,3.726,-1.078],
      [1.371*s,3.726,1.59],[1.371*s,3.61,1.703]]);
    post(rail,1.371*s,3.67,.284,.03,.124);
  }
  function numberPlate(s){
    const v=(z,y)=>[s*1.48,2.052+y,-.71+z*s];
    for(const [a,b,c,d] of [[.241,.16,.113,-.17],[.115,-.17,-.009,.16],[-.05,.16,-.254,.16],
      [-.254,.16,-.097,-.17],[-.086,.018,-.246,.018]])line(pale,.04,v(a,b),v(c,d));
  }

  // Stern hatch, ladder and twin ventilated engine covers.
  box(keel,0,2.062,2.134,.937,.863,.052);
  box(rail,0,2.062,2.178,.866,.796,.041);
  box(paint,0,2.062,2.21,.801,.724,.032);
  for(const k of sides){
    box(steel,-.398,2.059+k*.241,2.246,.135,.073,.044);
    pipe(edge,.027,[[.812*k,1.49,2.343],[.812*k,3.704,2.343],[.812*k,3.704,2.042],[.812*k,3.61,2.042]]);
    for(const y of [1.741,2.447])rod(rail,.028,[.812*k,y,2.131],[.812*k,y,2.343]);
  }
  for(let i=0;i<7;i++)rod(steel,.029,[.812,1.738+i*.266,2.343],[-.812,1.738+i*.266,2.343]);
  for(const s of sides){
    const x=.891*s;
    box(keel,x,1.525,3.791,1.296,.068,2.142);
    box(rail,x,1.606,3.791,1.204,.106,2.063);
    box(hull,x,1.676,3.791,1.153,.04,1.994);
    box(ink,x,1.705,3.921,.876,.028,1.359);
    for(let i=0;i<12;i++)box(paint,x,1.762,3.335+i*.108,.824,.061,.092,.431);
    for(const k of sides){
      box(steel,x+k*.297,1.699,2.822,.166,.047,.136);
      box(rubber,x+k*.297,1.72,2.825,.071,.032,.08);
      pipe(rail,.021,[[x+.534*s,1.687,3.621+k*.524],[x+.534*s,1.786,3.621+k*.524],
        [x+.534*s,1.786,3.91+k*.524],[x+.534*s,1.687,3.91+k*.524]]);
    }

    // Jet nozzles, reversing buckets and hydraulic actuators.
    for(const [c,r,z,u] of [[keel,.443,5.27,5.509],[rail,.396,5.509,5.554],
      [rubber,.347,5.554,5.72],[steel,.359,5.72,5.79],[ink,.299,5.79,5.81]])
      rod(c,r,[x,.559,z],[x,.559,u]);
    for(const k of sides){
      box(paint,x+.38*k,.591,5.705,.068,.311,.433,-.169);
      rod(steel,.062,[x+.38*k,.991,5.4],[x+.38*k,.834,5.669]);
      rod(pale,.034,[x+.38*k,.834,5.669],[x+.38*k,.689,5.898]);
    }
    for(let i=-3;i<=3;i++){
      const a=i*.193;
      box(hull,x,.569+.431*Math.cos(a),5.715+.431*Math.sin(a),.812,.074,.089,a);
    }
    for(let i=-2;i<=2;i++){
      const w=Math.sqrt(.281**2-(i*.096)**2);
      box(tread,x+.096*i,.559,5.832,.021,2*w,.049);
    }
    rod(keel,.086,[x,.559,5.811],[x,.559,5.88]);
    pipe(rail,.027,[[s*.212,.499,5.553],[s*.212,1.472,5.553],[s*.212,1.616,5.383],[s*.212,1.49,5.169]]);
  }
  for(let i=0;i<4;i++)box(steel,0,.529+i*.244,5.553,.437,.041,.103);

  // Box-section signal mast, swept supports and open-array radar.
  loft([[.251,-.337],[.398,-.206],[.398,.239],[.263,.348]],
    [[3.612,1,1,.717,keel],[3.704,1,1,.717,rail],[3.763,.898,.837,.717,hull],
      [4.581,.557,.711,.736,paint],[4.627,.562,.734,.736,edge],
      [5.123,.434,.507,.756,hull],[5.185,.61,.648,.756,rail]],steel);
  stack(0,.756,5.185,[[keel,.221,.064],[steel,.176,.097],[rubber,.158,.065],[rail,.195,.052]]);
  box(hull,0,5.523,.756,2.175,.129,.296);
  box(pale,0,5.629,.756,2.204,.111,.323);
  box(rail,0,5.623,.589,2.151,.068,.026);
  for(const s of sides){
    box(steel,1.052*s,5.562,.756,.086,.259,.374);
    for(const z of [.476,.985])
      rod(rail,.046,[s*.83,3.63,z+.65],[s*.137,4.933,z+.059]);
    rod(steel,.061,[s*.184,4.428,.718],[s*1.109,4.428,.718]);
    rod(rail,.035,[s*.242,4.037,.718],[s*.969,4.428,.718]);
    stack(s*1.009,.718,4.465,[[keel,.114,.063],[rail,.099,.11],[pale,.083,.186],[steel,.086,.026]]);
    part(ball,pale,s*1.009,4.846,.718,.082,.062,.082);
    pipe(ink,.019,[[s*.953,4.465,.71],[s*.688,4.374,.71],[s*.408,4.372,.71],[s*.159,4.435,.71]]);
    stack(s*.985,1.794,3.612,[[keel,.118,.083],[steel,.075,.117],[rubber,.054,.187],
      [rail,.04,.051],[edge,.022,s<0?1.63:2.182],[keel,.026,.057]]);
    // Aft-facing work lamps in protective cages.
    const x=s*.536;
    stack(x,1.755,3.612,[[keel,.146,.048],[rail,.076,.096],[edge,.056,.077]]);
    box(hull,x,3.917,1.755,.443,.255,.249);
    box(keel,x,3.917,1.884,.399,.205,.038);
    for(const k of sides){
      rod(steel,.084,[x+k*.099,3.917,1.891],[x+k*.099,3.917,1.926]);
      rod(pale,.065,[x+k*.099,3.917,1.926],[x+k*.099,3.917,1.942]);
      pipe(rail,.014,[[x+.213*k,3.798,1.813],[x+.213*k,3.798,1.965],
        [x+.213*k,4.035,1.965],[x+.213*k,4.035,1.813]]);
      rod(rail,.011,[x-.213,3.917+k*.041,1.965],[x+.213,3.917+k*.041,1.965]);
    }
    stack(s*1.224,-1.25,3.612,[[keel,.136,.072],[rail,.122,.045],[s<0?0xc24535:0x349a7b,.108,.142],
      [steel,.117,.027],[paint,.099,.03]]);
  }
  // Masthead camera and shaded searchlight with a stepped reflector.
  stack(0,-1.05,3.612,[[keel,.384,.067],[rail,.351,.075],[rubber,.285,.057],[steel,.28,.08]]);
  part(ball,edge,0,3.957,-1.05,.274,.264,.274);
  for(const s of sides){
    box(paint,s*.274,3.885,-1.05,.068,.259,.235);
    rod(rail,.111,[s*.254,3.967,-1.05],[s*.339,3.967,-1.05]);
    rod(steel,.079,[s*.339,3.967,-1.05],[s*.352,3.967,-1.05]);
    rod(ink,.089,[s*.099,3.967,-1.23],[s*.099,3.967,-1.316]);
    rod(s>0?0x31566a:0x664737,.067,[s*.099,3.967,-1.316],[s*.099,3.967,-1.329]);
  }
  for(const [c,r,z,u] of [[keel,.139,.593,.394],[hull,.196,.394,.187],[rail,.217,.187,.12],
    [ink,.186,.12,.102],[pale,.158,.102,.087]])rod(c,r,[0,4.794,z],[0,4.794,u]);
  box(paint,0,5.001,.171,.374,.029,.309);
  outfit(cutter);
  const model=finish(),gear=yard('Cutter deck fittings');
  hullFittings(gear);
  bridgeFittings(gear);
  const mesh=gear.finish().children[0];
  mesh.userData.closeFittings=true;
  model.add(mesh);
  return model;

  function hullFittings({box,line,rod,panel}){
    // Flush fittings share the paint batch. The socket and the edge of
    // each washer need only their top faces at this scale.
    function socket(x,y,z){
      const p=(u,v,h=0)=>[x+u,y+h,z+v];
      panel(steel,p(-.026,-.026),p(-.026,.026),p(.026,.026),p(.026,-.026),edge);
      panel(ink,p(-.009,-.009,.002),p(-.009,.009,.002),p(.009,.009,.002),p(.009,-.009,.002));
    }
    // A matching deck code on the visor is visible from an overhead pass.
    const code=[[[.14,.87,.49,.14],[.49,.14,.86,.87]],
      [[.14,.85,.84,.85],[.84,.85,.38,.14],[.31,.54,.81,.54]]];
    for(const [i,strokes] of code.entries()){
      const point=(u,v)=>[.594*(u-1+i),3.621,-1.58-.486*v];
      for(const [a,b,c,d] of strokes)line(pale,.057,point(a,b),point(c,d));
    }
    for(const s of sides){
      // Repeat the V7 bridge stencil on the two forward plates. Each
      // character follows its own facet as the bow flares out above the chine.
      function stencil(i,strokes){
        const [x,z]=stations[i],[u,v]=stations[i+1];
        function point(t,h){
          if(s>0)t=1-t;
          return [s*((x+t*(u-x))*(.97+.03*h)+.01),.64+.5*h,(z+t*(v-z))*(.99+.01*h)+.044*(1-h)];
        }
        for(const [a,b,c,d] of strokes)line(pale,.052,point(a,b),point(c,d));
      }
      stencil(s>0?7:6,code[0]);
      stencil(s>0?6:7,code[1]);
      // Narrow welds and patches of faded primer where the belt meets
      // the steel plating. The painted draft scale sits aft of the drains.
      for(const z of [.996,2.302,3.32]){
        line(keel,.017,[1.943*s,.644,z],[2.003*s,1.142,z]);
        line(rail,.011,[1.944*s,.649,z+.014],[2.004*s,1.142,z+.014]);
        for(let i=0;i<4;i++){
          const u=z-.17+i*.123;
          box(i%2?hull:rail,2.096*s,1.242,u,.011,.022,.058+.038*Math.cos(i+z));
        }
      }
      for(let i=0;i<5;i++){
        const y=.689+.097*i;
        box(i%2?pale:edge,s*(1.938+.121*(y-.64)),y,3.814,.023,.023,i%2?.101:.195);
      }
      // Chafed patches on the rubber rail and irregular salt blooms
      // below the scuppers. Follow the flare of the hull down to the chine.
      for(let i=0;i<9;i++){
        const z=-1.91+.58*i+.12*Math.sin(5*i+s);
        const p=(t,h)=>[s*(2.097-.65*h),1.335+h,z+t*s];
        panel(0x374148,p(-.12,0),p(-.084,.027),p(.14,.034),p(.053,0),0x485153);
        panel(rail,p(.133,.018),p(.162,.032),p(.23,.033),p(.16,.018),paint);
      }
      for(const z of [.37,1.67,2.97]){
        const p=(t,y)=>[s*(1.946+.12*(y-.64)),y,z+t*s];
        for(let i=-2;i<=2;i++){
          const k=.059*i,a=.087*Math.sin(i+z*s);
          panel(0x41565e,p(k-.032,.65),p(k-.021,.795+a),p(k+.017,.78+a),p(k+.031,.65),hull);
        }
      }

      // A detachable gate spans the gap in the rigid rail. The two
      // lifelines sag between the post eyes and terminate in turnbuckles.
      for(const y of [1.827,2.146]){
        const rope=t=>[s*(1.922-.018*t),y-.34*t*(1-t),3.329+.966*t];
        for(let i=0;i<8;i++)line(steel,.019,rope(i/8),rope((i+1)/8));
        rod(edge,.029,rope(.067),rope(.208));
        for(const t of [0,1])box(keel,...rope(t),.083,.067,.089);
      }
      // Safety line outside the lifebuoy, led under the four white bands.
      const cx=s*1.273;
      for(let k=0;k<4;k++){
        function lash(t){
          const a=Math.PI*(k+t+.5)/2,r=.304+.207*t*(1-t);
          return [cx+r*Math.sin(a),1.85+r*Math.cos(a),5.217];
        }
        for(let j=0;j<6;j++)line(0xe5cf9d,.016,lash(j/6),lash((j+1)/6));
      }
      // Removable bolted grilles over the stern washdown drains.
      const x=.666*s;
      box(ink,x,1.5,5.029,.69,.023,.321);
      for(let j=0;j<12;j++){
        const u=x-.304+j*.055;
        panel(rail,[u-.012,1.526,4.878],[u-.012,1.526,5.18],[u+.012,1.526,5.18],[u+.012,1.526,4.878],steel);
      }
      for(const k of sides)box(edge,x,1.521,5.029+k*.156,.71,.026,.029);
      for(const z of [2.8,4.746]){
        const x=.891*s;
        for(const k of sides)socket(x+k*.498,1.698,z);
      }
      // Worn leading edges and retaining strips break up the louvres
      // even in direct overhead light.
      for(let i=0;i<12;i++){
        const p=(u,t)=>[.891*s+u,1.805-.46*t,3.307+i*.108+t];
        panel(i%3?rail:edge,p(-.411,-.009),p(-.411,.009),p(.411,.009),p(.411,-.009),steel);
      }
      for(const k of sides){
        const x=.891*s+.32*k;
        box(keel,x,1.822,3.92,.039,.026,1.386);
        for(const z of [3.278,3.921,4.56])socket(x,1.838,z);
      }

      // Paired transom cooling outlets with a raised lip, soot-dark
      // throats, and angled vanes above the jet buckets.
      const cxJet=.804*s;
      box(rail,cxJet,1.116,5.436,.64,.177,.079);
      box(ink,cxJet,1.116,5.48,.576,.128,.021);
      for(let i=-3;i<=3;i++)box(hull,cxJet+.075*i,1.115,5.498,.022,.117,.056,0,.32*s);
      box(steel,cxJet,1.199,5.478,.671,.024,.131);

      // Hinged plates, lift handles and anti-slip strips beside the gun.
      box(keel,s*1.172,1.502,-2.529,.536,.022,.687);
      box(paint,s*1.172,1.521,-2.529,.492,.018,.634);
      for(let j=0;j<5;j++)box(tread,s*1.172,1.534,-2.745+j*.073,.414,.012,.033);
      for(const k of sides){
        box(rail,s*1.172+.127*k,1.541,-2.828,.093,.032,.091);
        line(steel,.024,[s*1.172+.093*k,1.53,-2.312],[s*1.172+.093*k,1.583,-2.312]);
      }
      line(edge,.024,[s*1.172-.097,1.583,-2.312],[s*1.172+.097,1.583,-2.312]);
    }
    // Scuffed ochre arcs mark the mount's sweep. Leave gaps at the bow
    // roller, the deck hatches and the passage to the bridge.
    for(let i=0;i<40;i++){
      const a=i*Math.PI/20;
      if(Math.abs(Math.sin(a))<.36||Math.cos(a)>.54)continue;
      const v=(r,t)=>[r*Math.sin(t),1.497,gun+r*Math.cos(t)];
      panel(i%3?amber:0x927548,v(1.05,a),v(1.12,a),v(1.12,a+.106),v(1.05,a+.106));
    }
    // Service lid and recessed latch on the port side of the sight.
    box(keel,-.242,2.668,gun,.348,.023,.641);
    box(rail,-.242,2.687,gun,.311,.02,.597);
    box(ink,-.242,2.705,gun+.149,.172,.02,.106);
    box(edge,-.242,2.719,gun+.149,.188,.017,.023);
    for(let j=0;j<5;j++)box(hull,-.242,2.702,gun-.21+j*.047,.236,.013,.021);
    for(const s of sides){
      box(steel,-.242+s*.088,2.706,gun-.294,.057,.046,.078);
      line(keel,.029,[s*.241,2.61,-4.039],[s*.21,2.519,-4.356]);
      line(steel,.026,[s*.21,2.519,-4.356],[s*.14,2.498,-4.715]);
    }
  }

  function bridgeFittings({box,line,rod,post,panel}){
    // Dogged escape scuttle between the two life raft cradles. A raised
    // wheel, spindle and locking rods sit clear of the gasket below.
    box(keel,0,3.629,-.23,.888,.038,.851);
    box(rail,0,3.663,-.23,.822,.043,.795);
    box(hull,0,3.693,-.23,.732,.028,.716);
    post(ink,0,3.732,-.23,.099,.064);
    post(steel,0,3.779,-.23,.048,.051);
    const spoke=(i,r)=>[Math.sin(i*Math.PI/8)*r,3.776,-.23+Math.cos(i*Math.PI/8)*r];
    for(let i=0;i<16;i++){
      line(amber,.029,spoke(i,.202),spoke(i+1,.202));
      if(i%4===0){
        line(edge,.024,spoke(i,0),spoke(i,.202));
        const [x,,z]=spoke(i,.354);
        line(steel,.026,[0,3.729,-.23],[x,3.729,z]);
        box(rail,x,3.725,z,.07,.055,.073);
      }
    }
    for(const s of sides){
      box(steel,.417*s,3.69,-.044,.138,.066,.11);
      // Two different length fog horns on the mast crossarm. A rolled
      // mouth and a shaded inner cone keep the bells hollow in a head-on pass.
      const end=s>0?.113:.246;
      const bell=(i,r,z)=>[s*.58+r*Math.sin(i*Math.PI/5),4.566+r*Math.cos(i*Math.PI/5),z];
      box(keel,.58*s,4.508,.718,.129,.116,.125);
      box(paint,.58*s,4.566,.718,.177,.165,.219);
      box(ink,.58*s,4.566,end+.124,.073,.073,.012);
      for(const [z,r,v,q,c,d] of [[.621,.049,end+.14,.079,rail,paint],
        [end+.14,.079,end,.146,rail,edge],[end,.146,end,.125,pale,steel],
        [end,.125,end+.119,.032,paint,ink]]){
        for(let i=0;i<10;i++)panel(c,bell(i,r,z),bell(i+1,r,z),bell(i+1,q,v),bell(i,q,v),d);
      }
      // Exposed trunking leads from the mast to the aft work lights.
      const path=[[0,3.64,1.056],[s*.27,3.64,1.29],[s*.538,3.64,1.392],[s*.538,3.64,1.759]];
      for(let i=1;i<path.length;i++)line(rubber,.043,path[i-1],path[i]);
      for(let i=0;i<3;i++)box(steel,s*.538,3.658,1.413+.108*i,.088,.027,.033);
      for(let i=0;i<7;i++)box(keel,s*(.324+.098*i),5.617,.572,.019,.084,.016);
      // Small red emergency bottles at the foot of the bridge ladder.
      const x=.589*s,z=2.224;
      box(ink,x,2.013,2.133,.219,.686,.058);
      post(0x9b3925,x,2.004,z,.103,.491);
      for(const y of [1.791,2.153,2.239])post(y===2.239?0xce5330:steel,x,y,z,.108,.037);
      post(0xbe4829,x,2.273,z,.077,.052);
      post(amber,x,2.319,z,.038,.067);
      box(ink,x,2.364,z,.163,.033,.068);
      box(pale,x,1.983,z+.098,.102,.137,.012);
      for(let j=0;j<3;j++)box(rail,x,1.944+j*.031,z+.107,.071,.013,.009);
      line(rubber,.024,[x,2.336,z],[x+s*.132,2.275,z]);
      line(rubber,.024,[x+s*.132,2.275,z],[x+s*.132,1.931,z]);
      // Vented forward access doors below the bridge glazing.
      box(keel,s*.356,2.054,-2.026,.634,.692,.036);
      box(rail,s*.356,2.054,-2.055,.586,.648,.035);
      box(hull,s*.356,2.054,-2.078,.541,.593,.025);
      for(let j=0;j<5;j++)box(ink,s*.356,1.841+j*.068,-2.102,.386,.03,.046,-.39);
      for(const y of [1.822,2.286])box(edge,s*.628,y,-2.103,.094,.108,.052);
      box(keel,s*.204,2.242,-2.104,.148,.078,.043);
      box(edge,s*.204,2.243,-2.128,.123,.024,.021);
    }
  }

  function outfit({box,line,rod,post,panel}){
    // The windlass feeds a short chain through a roller at the stem.
    box(keel,0,1.516,-5.066,.716,.064,.692);
    box(rail,0,1.561,-5.066,.663,.037,.636);
    post(hull,0,1.635,-5.018,.238,.127);
    post(steel,0,1.706,-5.018,.222,.033);
    post(ink,0,1.753,-5.018,.156,.064);
    post(edge,0,1.794,-5.018,.216,.034);
    post(paint,0,1.827,-5.018,.161,.036);
    box(keel,0,1.85,-5.018,.083,.018,.083);
    for(const s of sides){
      box(hull,s*.151,1.602,-5.715,.052,.229,.255);
      rod(steel,.042,[s*.15,1.666,-5.737],[s*.195,1.666,-5.737]);
    }
    rod(ink,.073,[-.131,1.666,-5.737],[.131,1.666,-5.737]);
    line(keel,.041,[.159,1.748,-5.018],[0,1.748,-5.738]);
    for(let i=0;i<10;i++){
      const t=(i+.5)/10;
      box(i%2?rail:steel,.159*(1-t),1.748,-5.018-.72*t,i%2?.073:.027,i%2?.027:.073,.048,0,.217);
    }
    line(steel,.046,[0,1.748,-5.738],[0,1.501,-5.886]);

    for(const s of sides){
      // Paired life raft capsules held to the roof by two quick-release belts.
      const x=s*.877,y=3.94;
      const shell=(c,r,a,b)=>rod(c,r,[x,y,a],[x,y,b]);
      shell(pale,.263,-.844,.271);
      for(const k of sides){
        const z=-.2865+k*.5575;
        shell(steel,.27,z,z+k*.032);
        shell(pale,.241,z+k*.032,z+k*.086);
        shell(edge,.19,z+k*.086,z+k*.115);
        const saddle=-.2865+k*.344;
        box(keel,x,3.642,saddle,.681,.065,.158);
        box(rail,x,3.694,saddle,.512,.065,.137);
        shell(rubber,.277,saddle-.04,saddle+.04);
        for(const side of sides){
          line(hull,.052,[x+side*.292,3.668,saddle],[x+side*.253,y,saddle]);
          box(steel,x+side*.272,3.818,saddle,.048,.1,.102);
        }
        box(amber,x,y+.276,saddle,.092,.021,.071);
      }
      box(hull,x,4.203,-.286,.17,.018,.352);
      for(const k of sides)box(pale,x+k*.034,4.215,-.286,.022,.01,.271);

      // Rescue ring in a stern cradle. The four pale bands wrap the tube.
      const cx=1.273*s,cy=1.85,cz=5.247;
      for(const k of sides){
        box(hull,cx+k*.176,1.829,cz+.086,.041,.689,.037);
        box(rail,cx+k*.176,1.523,cz+.044,.136,.066,.132);
        box(rubber,cx+k*.176,1.65,cz+.051,.095,.102,.084);
      }
      line(steel,.047,[cx-.214,2.147,cz+.086],[cx+.214,2.147,cz+.086]);
      const rim=i=>[cx+.267*Math.sin(i*Math.PI/10),cy+.267*Math.cos(i*Math.PI/10),cz];
      for(let i=0;i<20;i++)line(i%5===2?pale:0xc35429,.119,rim(i),rim(i+1));
      for(const k of sides){
        line(steel,.039,[cx+k*.176,2.12,cz+.086],[cx+k*.176,2.12,cz-.083]);
        line(steel,.039,[cx+k*.176,2.12,cz-.083],[cx+k*.176,2.009,cz-.083]);
      }

      // Deck service access and diagonal caution paint around engine vents.
      const centre=.891*s;
      box(keel,centre,1.706,2.991,.346,.022,.349);
      box(paint,centre,1.724,2.991,.31,.022,.313);
      box(ink,centre,1.742,2.991,.18,.017,.089);
      box(steel,centre,1.755,2.991,.187,.019,.025);
      for(const k of sides){
        const a=centre+k*.477;
        box(keel,a,1.704,3.919,.065,.021,1.37);
        for(let i=0;i<9;i++){
          const z=3.246+i*.15;
          panel(amber,[a-.03,1.716,z],[a-.03,1.716,z+.065],
            [a+.03,1.716,z+.117],[a+.03,1.716,z+.052]);
        }
      }
    }
  }
}
