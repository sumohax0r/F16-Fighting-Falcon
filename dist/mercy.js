import * as T from './three.module.js';
import {PressedMetal} from './mission-finish.js';

// Rescue 06. The cabin and each independently rotating assembly are one draw each.
export function mercy(){
  const ship=new T.Group(), paint=new PressedMetal({
    vertexColors:true,side:T.DoubleSide,roughness:.54,metalness:.12
  });
  const snow=0xf8f5e9,flare=0xff4915,blue=0x153969,black=0x151c24,
    steel=0x758390,glass=0x0b202e,gold=0xffc538;
  const V=(x,y,z)=>new T.Vector3(x,y,z);
  const tau=Math.PI*2,aluminum=0xc3cbd0,iron=0x414d56,rubber=0x252a30,oxide=0xa3341c;
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const tint=(c,f)=>new T.Color(c).multiplyScalar(f);
  let positions=[],colors=[],normals=[],indices=[];
  function vertex(p,tone,n){
    positions.push(p[0],p[1],p[2]);
    colors.push(tone.r,tone.g,tone.b);
    normals.push(n.x,n.y,n.z);
  }
  function face(color,a,b,c,d){
    const rgb=new T.Color(color),i=positions.length/3;
    const normal=V(...b).sub(V(...a)).cross(V(...c).sub(V(...a))).normalize();
    for(const p of d?[a,b,c,d]:[a,b,c])vertex(p,p.tone??rgb,p.normal??normal);
    indices.push(i,i+1,i+2);
    if(d)indices.push(i,i+2,i+3);
  }
  function finish(parent,details){
    const g=new T.BufferGeometry();
    // Mission LOD can skip this suffix altogether when collapsing the skin.
    // The fittings ride on the same batch and pivot as the part they dress.
    g.userData.closeVertexStart=positions.length/3;
    g.userData.closeIndexStart=indices.length;
    details();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    g.setIndex(indices);
    parent.add(new T.Mesh(g,paint));
    positions=[];colors=[];normals=[];indices=[];
  }
  // Turn a profile around the line through a and b. Each station gives
  // distance, radius and finish of the band leading into it.
  function turned(a,b,profile,n=24){
    const axis=V(...b).sub(V(...a)).normalize();
    const u=V().crossVectors(axis,Math.abs(axis.y)>.9?V(1,0,0):V(0,1,0)).normalize();
    const v=V().crossVectors(axis,u);
    const rays=Array.from({length:n},(_,i)=>u.clone().multiplyScalar(Math.cos(i*tau/n)).addScaledVector(v,Math.sin(i*tau/n)));
    const ring=([x,r])=>rays.map(ray=>V(...a).addScaledVector(axis,x).addScaledVector(ray,r).toArray());
    let prev=ring(profile[0]);
    for(let j=1;j<profile.length;j++){
      const [x,r,c]=profile[j],next=ring(profile[j]);
      const [px,pr]=profile[j-1],rgb=new T.Color(c),base=positions.length/3;
      // Share the two vertices at each meridian within a machined band.
      // Start a new pair at the next profile break to retain sharp edges.
      for(let i=0;i<n;i++){
        const normal=rays[i].clone().multiplyScalar(x-px).addScaledVector(axis,pr-r).normalize();
        vertex(prev[i],rgb,normal);
        vertex(next[i],rgb,normal);
        const a=base+i*2,b=base+(i+1)%n*2;
        if(pr)indices.push(a,b,b+1);
        if(r)indices.push(a,b+1,a+1);
      }
      prev=next;
    }
  }
  function bridge(color,a,b){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      face(color,a[i],a[j],b[j],b[i]);
    }
  }
  function solid(color,a,b){
    bridge(color,a,b);
    for(let i=2;i<a.length;i++){
      face(color,a[0],a[i],a[i-1]);
      face(color,b[0],b[i-1],b[i]);
    }
  }
  function box(color,x,y,z,w,h,l){
    const end=k=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+i*w/2,y+j*h/2,z+k*l/2]);
    solid(color,end(-1),end(1));
  }
  function tube(color,a,b,r,t=r,n=10){
    const dir=V(...b).sub(V(...a)).normalize();
    const u=V(0,0,0).crossVectors(dir,Math.abs(dir.y)>.9?V(1,0,0):V(0,1,0)).normalize();
    const v=V(0,0,0).crossVectors(dir,u);
    const ring=(p,size)=>Array.from({length:n},(_,i)=>{
      const q=i*Math.PI*2/n;
      return V(...p).addScaledVector(u,size*Math.cos(q)).addScaledVector(v,size*Math.sin(q)).toArray();
    });
    solid(color,ring(a,r),ring(b,t));
  }

  // Flexible hydraulic lines, grab rails and window seals. The points
  // describe the centre line so the fittings can share their end stations.
  function line(color,points,r,steps=12,sides=8,closed=false){
    const path=new T.CatmullRomCurve3(points.map(p=>V(...p)),closed);
    path.arcLengthDivisions=2*steps;
    const g=new T.TubeGeometry(path,steps,r,sides,closed);
    const p=g.attributes.position.array,n=g.attributes.normal.array;
    const rgb=new T.Color(color),base=positions.length/3;
    for(let i=0;i<p.length;i+=3){
      positions.push(p[i],p[i+1],p[i+2]);
      colors.push(rgb.r,rgb.g,rgb.b);
      normals.push(n[i],n[i+1],n[i+2]);
    }
    for(const i of g.index.array)indices.push(i+base);
  }
  // An alloy shoulder, hex drive and a dark recessed socket.
  function bolt(a,b,r){
    turned(a,b,[[0,r],[r*.18,r,iron],[r*.21,.77*r,aluminum],
      [r*.57,.77*r,steel],[r*.66,.66*r,aluminum],[r*.66,.32*r,steel],
      [r*.45,.29*r,black],[r*.45,0,iron]],6);
  }

  // Small rounded housings and helmets share the airframe vertex buffer.
  function pod(c,x,y,z,w,h,l,n=16){
    function point(i,j){
      const a=i*tau/n,q=j*tau/n;
      const X=Math.cos(q)*Math.cos(a),Y=Math.sin(a),Z=-Math.sin(q)*Math.cos(a);
      const p=[x+w*X,y+h*Y,z+l*Z];
      p.normal=V(X/w,Y/h,Z/l).normalize();
      p.tone=tint(c,.86+.14*Y);
      return p;
    }
    for(let i=-n/4;i<n/4;i++)for(let j=0;j<n;j++){
      const a=point(i,j),b=point(i,j+1),d=point(i+1,j),e=point(i+1,j+1);
      if(i>-n/4)face(c,a,b,e);
      if(i+1<n/4)face(c,a,e,d);
    }
  }
  const clearPoints=[],clearColors=[];
  function pane(points){
    for(const p of points){
      clearPoints.push(...p);
      const f=Math.max(0,Math.min(1,(p[1]+.16)/1.28));
      const c=new T.Color(0x132c40).lerp(new T.Color(0x8cb9d2),f*f);
      clearColors.push(c.r,c.g,c.b,.31+.26*f);
    }
  }
  // Stations run from the center of the roof around each cheek to the keel.
  // z, half beam, crown, window header, belt, belly
  const stations=[
    [-4.7,.17,-.31,-.38,-.44,-.566],[-4.57,.63,-.13,-.22,-.48,-.72],
    [-4.1,1.04,.02,-.09,-.54,-.99],[-3.24,1.29,1.13,.86,-.24,-1.24],
    [-2.98,1.33,1.21,.91,-.17,-1.28],[-1.38,1.33,1.21,.91,-.17,-1.28],
    [1.85,1.33,1.21,.91,-.17,-1.28],[2.71,1.18,1.16,.85,-.09,-1.08],
    [3.21,1.01,1.12,.87,.05,-.81],
    [3.86,.75,1.04,.87,.27,-.26],[4.64,.44,1.04,.95,.52,.18]
  ];
  function section([z,w,h,u,m,l],s){
    return [[0,h,z],[s*w*.68,h-.045,z],[s*w*.94,u,z],[s*w,m,z],
      [s*w*.94,m+.62*(l-m),z],[s*w*.64,l+.08,z],[0,l,z]];
  }
  for(const s of [-1,1]){
    const slices=stations.map(row=>section(row,s));
    for(let k=1;k<slices.length;k++){
      const a=slices[k-1],b=slices[k];
      // Roll the chines and the roof shoulder, leaving the door lands flat.
      function profile(row){
        const line=[row[0]];
        for(let i=1;i<6;i++){
          const cut=[0,.324,.052,0,.42,.52][i];
          if(!cut){line.push(row[i]);continue;}
          const p=mix(row[i],row[i-1],cut),q=mix(row[i],row[i+1],cut);
          for(let j=0;j<=5;j++){
            const t=j/5;
            line.push(mix(mix(p,row[i],t),mix(row[i],q,t),t));
          }
        }
        return [...line,row[6]];
      }
      // Interpolate the short nose and tapered aft shell separately from
      // the windshield and flat door spans. Keep the roof and sill breaks.
      const A=profile(a),B=profile(b),steps=k<3||k>6?7:1;
      const prev=profile(slices[Math.max(0,k-2)]);
      const next=profile(slices[Math.min(slices.length-1,k+1)]);
      function sample(t){
        return A.map((p,i)=>p.map((v,j)=>{
          const w=B[i][j],m=k===1||k===7?w-v:(w-prev[i][j])*.5;
          const n=k===2||k===10?w-v:(next[i][j]-v)*.5;
          return v+(w-v)*t*t*(3-2*t)+t*(1-t)*(m*(1-t)-n*t);
        }));
      }
      let first=A;
      for(let step=1;step<=steps;step++){
        const last=sample(step/steps);
        for(let i=0;i<A.length-1;i++){
          const upper=12;
          const c=i>=A.length-4?blue:i>=upper+5||k<=4||k>=8?flare:snow;
          const p=first[i],q=first[i+1],r=last[i+1],v=last[i];
          if((k===3&&i<=upper)||(k===5&&i>=10&&i<=upper)){
            pane([p,q,r,p,r,v]);
          }else{
            for(const pt of [p,q,r,v]){
              const [,y,z]=pt;
              const soot=z>2?Math.exp(-((y-.87)**2)*18-((z-2.8)**2))*.24:0;
              pt.tone=tint(c,.86+.12*y+.025*Math.cos(5*z)-soot);
            }
            face(c,p,q,r,v);
          }
        }
        first=last;
      }
      if(k===7||k===8||k===9){
        const outside=([x,y,z])=>[x+s*.008,y+.011*(y-.15),z];
        for(let j=1;j<23;j++){
          const p=outside(A[j]),q=outside(A[j+1]);
          tube(k===7?steel:oxide,p,q,.009,.009,6);
          if(j===12||j===14)tube(iron,q,[q[0]+s*.008,q[1],q[2]],.019,.014,6);
        }
      }
      if(k===1||k===slices.length-1){
        const edge=k===1?A:B;
        for(let j=2;j<edge.length;j++)face(flare,edge[0],edge[j-1],edge[j]);
      }
    }
    tube(black,slices[2][1],slices[3][1],.04);
    for(let j=0;j<3;j++){
      tube(black,slices[2][j],slices[2][j+1],.035);
      tube(black,slices[3][j],slices[3][j+1],.036);
    }
    tube(iron,[s*.119,-.014,-4.139],[s*.119,.011,-4.104],.042);
    tube(steel,[s*.059,.014,-4.149],[s*.643,.324,-3.864],.01);
    tube(black,[s*.643,.324,-3.864],[s*.685,.335,-3.853],.018);
    // Heated probes and capped avionics access ports.
    const probe=[s*.768,-.406,-4.47],tip=[s*.908,-.372,-4.85];
    tube(oxide,[s*.676,-.42,-4.34],probe,.087,.068);
    tube(steel,probe,tip,.033,.018);
    tube(iron,tip,[s*.922,-.369,-4.89],.019,.014);
    pod(black,s*.941,-.576,-4.096,.13,.093,.132);
    pod(0xc2e0ec,s*.972,-.576,-4.165,.098,.069,.084);
    for(let j=0;j<5;j++){
      const x=.273+.058*j;
      tube(oxide,[s*x,-.186,-4.571],[s*x,-.269,-4.567],.012,.012,6);
    }
    tube(black,slices[4][2],slices[5][2],.045);
    tube(black,slices[4][3],slices[5][3],.045);
    tube(black,slices[4][2],slices[4][3],.045);
    tube(black,slices[5][2],slices[5][3],.045);
    // Recessed instrument coaming, crash seats and flight crew.
    box(black,s*.68,.12,-1.63,.61,1.29,.17);
    pod(0x263440,s*.68,.53,-1.72,.24,.24,.13);
    pod(0x35443f,s*.68,.01,-1.99,.3,.36,.22);
    pod(snow,s*.68,.483,-2.04,.20,.21,.215);
    pod(black,s*.68,.472,-2.155,.19,.13,.151);
    pod(0x44505a,s*.865,.45,-2.02,.049,.104,.088);
    tube(black,[s*.9,.425,-2.04],[s*.84,.345,-2.247],.016);
    tube(gold,[s*.83,.281,-1.942],[s*.935,-.04,-2.11],.055);
    tube(0x35443f,[s*.87,.145,-2.08],[s*.83,-.065,-2.5],.087);
    box(black,s*.635,-.119,-2.92,1.03,.43,.29);
    box(iron,s*.62,.085,-2.953,1.11,.09,.365);
    box(black,s*.601,.164,-2.847,.364,.123,.143);
    for(const q of [-1,1]){
      pod(0x303a38,s*.68+q*.115,.31,-2.065,.094,.173,.092,12);
      tube(0xf79d20,[s*.68+q*.174,.238,-2.159],[s*.68+q*.131,-.107,-2.223],.043,.034);
      tube(iron,[s*.68+q*.131,-.107,-2.223],[s*.68+q*.095,-.154,-2.267],.046,.034);
    }
    pod(rubber,s*.843,-.065,-2.512,.068,.074,.083,12);
    tube(black,[s*.843,-.44,-2.54],[s*.843,-.054,-2.495],.027);
    tube(steel,[s*.843,-.054,-2.495],[s*.843,.021,-2.485],.03);
    pod(0x7897a4,s*.719,.508,-2.29,.092,.026,.017,12);
    tube(iron,[s*.47,.48,-2.034],[s*.474,.48,-2.014],.084);
    tube(black,[s*.852,.45,-2.018],[s*.924,.45,-2.018],.075);
    tube(steel,[s*.924,.45,-2.018],[s*.935,.45,-2.018],.049);

    tube(black,[s*.31,.096,-2.84],[s*1.16,.096,-2.84],.047);
    // Windscreen edge seals and wipers.
    tube(black,slices[2][2],slices[3][2],.037);
    tube(black,[s*.09,.011,-4.12],[s*.685,.335,-3.853],.019);
    tube(black,[s*.57,.175,-3.987],[s*.823,.595,-3.672],.019);
    // Paint and glass follow the two slopes of the sliding doors.
    const side=(y,z,bias=.01)=>[s*(1.33-Math.abs(y+.17)*(y<-.17?.116:.074)+bias),y,z];
    function stripe(color,z,width,rake){
      for(const [a,b] of [[-.84,-.17],[-.17,.91]])
        face(color,side(a,z+a*rake),side(a,z+a*rake+width),side(b,z+b*rake+width),side(b,z+b*rake));
    }
    function panel(c,y,z,h,l,bias=.021){
      face(c,side(y,z,bias),side(y+h,z,bias),side(y+h,z+l,bias),side(y,z+l,bias));
    }
    for(const z of [-2.936,-1.369,-.062,1.796]){
      panel(steel,-.82,z,.65,.018);
      if(z>-.1)panel(steel,-.17,z,.92,.018);
    }
    panel(steel,-.819,-2.933,.022,1.58);
    panel(steel,-.55,-.06,.019,1.87);
    panel(black,-.17,-2.94,1.08,.035,.036);
    panel(black,-.17,-2.424,1.08,.046,.036);
    panel(steel,.825,-2.933,.025,1.53,.034);
    for(const y of [-.39,-.678])box(steel,s*(y<-.5?1.286:1.321),y,-2.9,.05,.07,.09);
    // Lower observation pane with a swept sill.
    for(const [c,b,d] of [[black,.027,0],[glass,.033,.044]]){
      face(c,side(-.238-d,-2.86+d,b),side(-.238-d,-2.18-d,b),
        side(-.484+d,-2.4-d,b),side(-.721+d,-2.86+d,b));
    }
    stripe(flare,-1.04,.54,.41);
    stripe(blue,-.39,.14,.41);
    for(const z of [.39,1.31]){
      function gasket(w,h,bias,r){
        const pts=[];
        for(let j=0;j<4;j++){
          const a0=j*Math.PI/2;
          for(let i=0;i<=6;i++){
            const a=a0+i*Math.PI/12;
            const u=(j===0||j===3?1:-1)*(w-r)+r*Math.cos(a);
            const v=(j<2?1:-1)*(h-r)+r*Math.sin(a);
            pts.push(side(.27+v,z+u,bias));
          }
        }
        return pts;
      }
      const lip=gasket(.418,.392,.017,.126),seal=gasket(.407,.381,.043,.115);
      const bead=gasket(.377,.351,.045,.085),inner=gasket(.364,.338,.028,.072);
      bridge(steel,lip,seal);
      bridge(black,seal,bead);
      bridge(iron,bead,inner);
      const center=side(.27,z,.034);
      center.tone=new T.Color(0x173345);
      for(const p of inner)p.tone=new T.Color(p[1]>.27?0x548197:0x091925);
      for(let i=0;i<inner.length;i++)face(glass,center,inner[i],inner[(i+1)%inner.length]);
      face(0x4a788f,side(.43,z-.359,.037),side(.49,z+.36,.037),side(.526,z+.36,.037),side(.46,z-.359,.037));
    }
    for(const z of [-1.59,.14]){
      for(const k of [-1,1]){
        tube(black,side(-.315,z+k*.095),side(-.315,z+k*.095,.084),.037,.024,8);
      }
      box(gold,s*1.34,-.229,z,.035,.027,.143);
    }
    for(const z of [-.061,1.796]){
      for(let i=0;i<10;i++){
        const y=-.44+i*.125;
        tube(steel,side(y,z+.011,.018),side(y,z+.011,.029),.012,.009,6);
      }
    }
    for(const z of [.08,1.666]){
      box(iron,s*1.309,.78,z,.074,.098,.144);
      tube(aluminum,side(.78,z,.098),side(.78,z,.113),.031,.027,8);
    }
    for(let i=0;i<14;i++){
      const z=-.118+i*.127;
      tube(steel,[s*1.666,-1.066,z],[s*1.666,-1.066,z+.024],.052,.052,8);
    }
    for(const z of [-.12,1.56]){
      tube(iron,[s*1.491,-1.015,z],[s*1.581,-1.036,z],.052,.044,8);
      tube(steel,[s*1.43,-.967,z],[s*1.43,-1.071,z],.061,.044,8);
    }
    // Recessed quick-release catches and grip below the pilot's opening.
    for(const z of [-2.036,-1.886]){
      tube(iron,side(-.372,z),side(-.372,z,.129),.038,.024);
    }
    tube(black,side(-.372,-2.036,.129),side(-.372,-1.886,.129),.022);
    panel(iron,-.474,-2.061,.041,.21);
    for(let i=0;i<3;i++)panel(aluminum,-.461,-2.041+.052*i,.018,.029,.025);
    panel(steel,-.502,1.456,.19,.242);
    panel(snow,-.493,1.467,.172,.22,.028);
    tube(iron,side(-.401,1.574,.023),side(-.401,1.574,.036),.067,.063,16);
    tube(black,side(-.401,1.574,.036),side(-.401,1.574,.046),.043,.041,16);
    panel(steel,-.41,1.542,.019,.065,.05);
    box(steel,s*1.27,.78,1.02,.06,.045,2.4);
    box(steel,s*1.31,-.557,.89,.06,.045,1.89);
    box(black,s*1.34,-.31,.14,.055,.069,.26);
    box(black,s*1.34,-.33,-1.62,.055,.063,.23);
    // Rescue number, oriented to read from either side.
    for(const [i,digit] of ['abcdef','acdefg'].entries()){
      const z=.91-s*(i-.5)*.37;
      for(const [key,x,y,w,h] of [['a',0,1,.26,.055],['b',1,.5,.055,.13],
        ['c',1,-.5,.055,.13],['d',0,-1,.26,.055],['e',-1,-.5,.055,.13],
        ['f',-1,.5,.055,.13],['g',0,0,.26,.055]]){
        if(digit.includes(key))box(blue,s*1.316,-.338+y*.119,z-s*x*.105,.052,h,w);
      }
    }

    // Cabin step, fasteners and grab bars.
    for(const z of [-.12,1.56]){
      tube(steel,[s*1.22,-.92,z],[s*1.68,-1.067,z],.032);
    }
    tube(black,[s*1.68,-1.067,-.12],[s*1.68,-1.067,1.56],.045);
    for(let j=0;j<14;j++)panel(steel,.728,-.004+j*.134,.02,.019);
    for(const z of [-1.59,.14])tube(steel,[s*1.389,-.315,z-.095],[s*1.389,-.315,z+.095],.023);
    // Intake lips, twin turboshafts, grille slats and angled exhausts.
    const p=z=>[s*.62,1.31,z];
    turned(p(0),p(1),[
      [-1.63,0],[-1.63,.268,black],[-1.799,.268,iron],[-1.814,.281,steel],
      [-1.805,.31,aluminum],[-1.766,.339,steel],[-1.72,.342,iron],
      [-1.62,.386,flare],[-1.29,.46,flare],[-1.265,.465,oxide],[-1.24,.469,steel],
      [-1.22,.47,oxide],[-.92,.5,flare],[-.15,.486,0xee4619],[-.125,.488,oxide],
      [-.092,.49,flare],[1.24,.443,flare],[1.27,.442,oxide],[1.51,.414,0xeb4119],
      [1.85,.355,0xbe371b],[2.21,.291,0x993318],[2.39,.2,iron],[2.391,0,iron]
    ],32);
    for(let i=-5;i<=5;i++){
      const x=i*.045,h=Math.sqrt(.268**2-x*x);
      tube(steel,[s*.62+x,1.31-h,-1.758],[s*.62+x,1.31+h,-1.758],.008,.008,6);
      tube(iron,[s*.62-h,1.31+x,-1.752],[s*.62+h,1.31+x,-1.752],.008,.008,6);
    }
    for(let j=0;j<7;j++){
      const z=-.91+j*.106;
      box(black,s*1.096,1.355,z,.056,.261,.068);
      box(oxide,s*1.125,1.35,z+.031,.02,.252,.022);
    }
    // Hot end has a recessed throat, rolled lip and heat-discoloured bands.
    turned([s*.70,1.35,1.64],[s*.98,1.49,2.55],[
      [0,.337],[.52,.296,iron],[.56,.298,steel],[.57,.295,aluminum],
      [.61,.261,iron],[.78,.246,0x746c66],[.89,.244,0x515665],[.94,.248,steel],
      [.965,.241,aluminum],[.965,.214,iron],[.76,.2,0x292728],[.62,.18,black],[.62,0,0x080b0d]
    ],28);
    tube(black,[s*1.035,1.355,.28],[s*1.035,1.355,1.13],.086);
    for(let j=0;j<11;j++)box(steel,s*1.114,1.36,.32+j*.075,.022,.133,.016);
    for(let i=0;i<3;i++){
      box(oxide,s*.83,1.739,-.64+i*.79,.12,.042,.195);
      box(aluminum,s*.83,1.762,-.64+i*.79,.053,.012,.107);
    }
    // Emergency float packs with tiedown straps, service caps and buckles.
    const f=z=>[s*1.31,-.78,z];
    turned(f(0),f(1),[
      [-2.29,0],[-2.27,.087,oxide],[-2.20,.17,flare],[-2.04,.267,flare],
      [-1.89,.307,flare],[-1.76,.31,0xf64d21],[.71,.286,flare],[.94,.265,0xec4217],
      [1.29,.166,flare],[1.47,.087,flare],[1.53,0,oxide]
    ]);
    for(const z of [-1.79,-1.55,.61,.74]){
      const r=z<0?.315:.293;
      turned(f(z),f(z+1),[[0,r-.015],[.005,r,oxide],[.048,r,0xb43117],[.054,r-.015,iron]],20);
      box(iron,s*(1.31+r),-.78,z+.026,.019,.095,.077);
      box(aluminum,s*(1.321+r),-.78,z+.026,.008,.066,.039);
    }
    tube(oxide,[s*1.619,-.793,-1.76],[s*1.596,-.793,.72],.009,.009,6);
    tube(steel,[s*1.31,-.92,-1.81],[s*1.438,-1.56,-1.71],.088,.063);
    tube(steel,[s*.83,-1.07,-.92],[s*1.40,-1.58,-1.71],.058);
    turned([s*1.31,-.92,-1.81],[s*1.438,-1.56,-1.71],[
      [.11,.089],[.165,.1,iron],[.22,.1,steel],[.23,.075,iron],[.402,.075,aluminum],
      [.415,.082,black],[.48,.082,steel],[.51,.071,iron]
    ],16);
    tube(iron,[s*1.462,-1.107,-1.78],[s*1.518,-1.315,-1.91],.021);
    tube(steel,[s*1.518,-1.315,-1.91],[s*1.425,-1.5,-1.72],.021);
    tube(iron,[s*1.34,-1.57,-1.71],[s*1.51,-1.57,-1.71],.082);
    wheel(s*1.545,-1.57,-1.71,s,1);
  }
  box(0x1c252c,0,.028,-1.385,2.33,2.05,.043);
  box(black,0,1.052,-2.176,2.09,.16,1.67);
  // Radome, lightning diverters and a belly transponder blade.
  pod(black,0,-.403,-4.508,.52,.228,.234,28);
  for(const s of [-1,1]){
    const rib=t=>[s*.52*Math.sin(t)*.69,-.403+.228*Math.sin(t)*.724,-4.508-.234*Math.cos(t)];
    for(let j=0;j<7;j++)tube(iron,rib(.15*j),rib(.15*(j+1)),.007,.007,6);
  }
  box(iron,0,-1.286,1.214,.173,.055,.433);
  const bladeEdge=x=>[[x,-1.29,1.023],[x,-1.604,1.304],[x,-1.604,1.49],[x,-1.29,1.414]];
  solid(blue,bladeEdge(-.025),bladeEdge(.025));
  tube(black,[0,.02,-4.1],[0,1.13,-3.24],.045);

  // Tail boom, high-mounted transmission and stabilator.
  const boom=z=>[0,.58+.097*(z-4.3),z];
  const radius=z=>.48-.045*(z-4.3);
  for(const [a,b,c] of [[4.29,6.83,snow],[6.83,7.05,blue],[7.05,7.2,snow],
    [7.2,7.99,flare],[7.99,9.38,snow],[9.38,10.02,flare]])
    tube(c,boom(a),boom(b),radius(a),radius(b),32);
  for(const z of [4.705,6.754,8.067,9.313]){
    const r=radius(z);
    turned(boom(z),boom(z+1),[[0,r-.002],[.008,r+.009,steel],[.032,r+.008,0xdcdad2],[.041,r-.004,iron]],28);
  }
  function fin(c,points){
    const profile=x=>points.map(([y,z])=>[x,y,z]);
    solid(c,profile(-.117),profile(.117));
  }
  fin(flare,[[.86,9.26],[2.82,10.21],[2.82,10.94],[.86,10.05]]);
  fin(snow,[[2.82,10.21],[3.05,10.32],[3.05,11.04],[2.82,10.94]]);
  fin(flare,[[3.05,10.32],[3.54,10.56],[3.54,11.26],[3.05,11.04]]);
  for(const s of [-1,1]){
    // Stencilled lettering follows the taper and rise of the tail boom.
    const glyphs={
      R:['111','101','110','101','101'],E:['111','100','110','100','111'],
      S:['111','100','111','001','111'],C:['111','100','100','100','111'],
      U:['101','101','101','101','111']
    };
    const mark=(x,y)=>{
      const z=5.694-s*x*.078,r=radius(z);
      return [s*(Math.sqrt(r*r-(y*.052)**2)+.007),boom(z)[1]+y*.052,z];
    };
    [...'RESCUE'].forEach((char,i)=>glyphs[char].forEach((row,j)=>{
      for(let k=0;k<3;k++)if(row[k]==='1'){
        const x=i*4+k-11.5,y=2.5-j;
        face(blue,mark(x,y),mark(x+1,y),mark(x+1,y-1),mark(x,y-1));
      }
    }));
    tube(steel,[s*.215,1.056,4.75],[s*.13,1.236,8.91],.021);
    for(let i=0;i<6;i++){
      const t=i/5,z=4.75+4.16*t,y=1.056+.18*t,x=s*(.215-.085*t);
      tube(iron,[x,y-.032,z],[x,y+.032,z],.041,.032,8);
      tube(steel,[x,y-.028,z],[s*radius(z)*.4,boom(z)[1]+radius(z)*.8,z],.023,.033,8);
    }
    for(let j=0;j<14;j++){
      const y=1.181+.125*j,z=9.301+.487*(y-.86);
      tube(oxide,[s*.114,y,z],[s*.127,y,z],.017,.014,6);
    }
    tube(oxide,[s*.115,1.063,10.098],[s*.115,3.452,11.18],.017);
    tube(black,[s*.133,1.565,9.76],[s*.133,2.632,10.269],.021);
    tube(snow,[s*.128,2.15,10.28],[s*.14,2.15,10.28],.235,.235,20);
    box(blue,s*.149,2.15,10.28,.012,.323,.106);
    box(blue,s*.158,2.15,10.28,.012,.105,.324);
    pod(s===1?0x1bd490:0xfe2214,s*2.309,.788,8.939,.063,.057,.109);
    const wing=(x,z,w,h)=>[[s*x,.77,z],[s*x,.77+h,z+.16],[s*x,.77,z+w],[s*x,.77-h,z+.16]];
    solid(snow,wing(0,8.23,1.17,.1),wing(2.05,8.71,.66,.051));
    solid(flare,wing(2.05,8.71,.66,.051),wing(2.34,8.77,.56,.04));
    const wingTop=(x,f)=>[s*x,.77+(.1-.049*x/2.05)*(1-f),8.39+.48*x/2.05+f*(1.01-.51*x/2.05)];
    for(let j=0;j<2;j++){
      const f=[.19,.76][j];
      face(steel,...[wingTop(.25,f),wingTop(2.02,f),wingTop(2.02,f+.029),wingTop(.25,f+.029)].map(([x,y,z])=>[x,y+.004,z]));
    }
    for(let j=0;j<3;j++){
      const [x,y,z]=wingTop(.63+j*.55,.764);
      tube(steel,[x,y,z],[x,y,z+.105],.017,.012,8);
    }
    tube(steel,[s*.38,.19,4.19],[0,-1.42,4.54],.056);
  }
  tube(steel,[0,-.37,3.55],[0,-1.4,4.54],.078);
  wheel(0,-1.5,4.54,1,.757);
  for(const s of [-1,1]){
    tube(iron,[0,-1.141,4.47],[s*.115,-1.5,4.54],.043);
    tube(steel,[s*.103,-1.5,4.54],[s*.128,-1.5,4.54],.05);
  }
  function wheel(x,y,z,s,size){
    const axle=[x,y,z],out=[x+s,y,z];
    const lathe=rows=>turned(axle,out,rows.map(([a,r,c])=>[a*size,r*size,c]),32);
    lathe([[-.11,.165],[-.119,.228,rubber],[-.105,.273,black],[-.084,.306,rubber],
      [-.063,.322,0x373939],[-.038,.322,rubber],[-.033,.31,black],[-.026,.322,black],
      [.026,.322,rubber],[.033,.31,black],[.038,.322,black],[.063,.322,rubber],
      [.084,.306,0x323539],[.105,.273,rubber],[.119,.228,black],[.114,.183,0x333637],[.107,.165,black]]);
    lathe([[-.11,0],[-.11,.17,iron],[.117,.17,steel],[.125,.157,aluminum],[.109,.138,iron],
      [.106,.082,steel],[.136,.066,aluminum],[.143,.047,iron],[.143,0,steel]]);
    for(let i=0;i<8;i++){
      const a=i*tau/8,Y=y+.112*size*Math.cos(a),Z=z+.112*size*Math.sin(a);
      tube(iron,[x+s*.106*size,Y,Z],[x+s*.116*size,Y,Z],.018,.015,6);
    }
  }
  // Hoist and hook, chin-mounted searchlight.
  tube(steel,[1,1.03,.53],[1.83,1.03,.53],.078);
  tube(steel,[1,1.03,-.16],[1.83,1.03,.31],.078);
  turned([1.78,1.04,0],[1.78,1.04,1],[
    [.137,0],[.144,.114,iron],[.16,.166,gold],[.205,.194,gold],[.254,.194,0xfab124],
    [.27,.196,iron],[.28,.181,black],[.543,.181,gold],[.55,.197,iron],[.591,.197,steel],
    [.6,.175,black],[.681,.175,gold],[.703,.138,gold],[.707,.091,iron],[.708,0,steel]
  ]);
  for(let i=0;i<8;i++){
    const x=1.78+.14*Math.cos(i*tau/8),y=1.04+.14*Math.sin(i*tau/8);
    tube(aluminum,[x,y,.146],[x,y,.168],.014,.014,6);
  }
  box(iron,1.78,.865,.39,.195,.105,.222);
  tube(black,[1.78,.865,.39],[1.78,.56,.39],.013);
  turned([1.78,0,.39],[1.78,1,.39],[
    [.427,0],[.427,.048,black],[.466,.056,iron],[.555,.091,gold],
    [.583,.09,0xff9318],[.59,.047,steel],[.628,.038,iron],[.63,0,black]
  ],16);
  const hook=t=>[1.78,.358+.069*Math.cos(t),.39+.062*Math.sin(t)];
  for(let i=0;i<12;i++)tube(gold,hook(i*.418),hook((i+1)*.418),.018,.017,8);
  tube(steel,hook(0),hook(12*.418),.007);
  // Swivelling searchlight with reflector, bezel and cooling fins.
  turned([0,0,-3.72],[0,1,-3.72],[
    [-1.272,.126],[-1.168,.16,iron],[-1.163,.189,steel],[-1.13,.189,black],
    [-1.095,.24,iron],[-.944,.25,blue],[-.94,0,black]
  ]);
  const lens=[0,-1.31,-3.94];
  turned(lens,[0,-1.22,-3.59],[
    [-.046,0],[-.044,.072,0xfffcea],[-.028,.139,0xffefb9],[-.019,.164,0xd3e6eb],
    [-.038,.165,black],[-.04,.187,steel],[-.021,.208,aluminum],[.017,.208,iron],
    [.021,.2,black],[.171,.2,steel],[.185,.19,iron],[.285,.19,iron],[.355,.145,black],[.357,0,iron]
  ],32);
  for(let i=0;i<4;i++){
    const z=.21+.031*i;
    turned(lens,[0,-1.22,-3.59],[[z,.185],[z,.201,black],[z+.013,.201,steel],[z+.013,.18,iron]],16);
  }
  tube(iron,[-.226,-1.261,-3.752],[.226,-1.261,-3.752],.083);
  turned([0,0,0],[0,1,0],[
    [1.14,.59],[1.54,.46,iron],[1.57,.482,steel],[1.61,.482,steel],[1.65,.418,black],
    [1.82,.387,iron],[1.87,.37,steel],[1.879,.33,black],[1.901,.365,steel],
    [1.946,.365,iron],[1.95,.22,steel],[2.021,.221,aluminum],[2.021,.297,black],
    [2.085,.297,iron],[2.093,.163,steel],[2.22,.163,aluminum],[2.26,.201,iron],[2.34,.202,black]
  ],32);
  turned([0,3.14,10.69],[1,3.14,10.69],[
    [-.26,0],[-.244,.134,iron],[-.203,.172,steel],[-.156,.19,iron],
    [.167,.19,oxide],[.21,.176,steel],[.265,.159,iron],[.276,.09,steel],
    [.383,.09,aluminum],[.39,.12,black],[.462,.12,steel]
  ]);
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    const point=(r,y,q=0)=>[r*Math.sin(a+q),y,r*Math.cos(a+q)];
    tube(steel,point(.28,2.04),point(.48,2.337,.39),.022);
    tube(iron,point(.342,1.942),point(.34,2.091),.048,.044,8);
    tube(aluminum,point(.34,2.089),point(.34,2.11),.037,.033,6);
    tube(iron,point(.49,1.545),point(.36,1.89),.046,.033,8);
  }
  function cabinDetails(s){
    const skin=(y,z,offset=.024)=>[s*(1.33-Math.abs(y+.17)*(y<-.17?.116:.074)+offset),y,z];
    // Perimeter bead on each escape window. The red release cord follows
    // the inner seal and ends in a pull tab just above the door sill.
    for(const z of [.39,1.31]){
      const rim=[];
      for(let j=0;j<4;j++){
        const y=.27+(j<2?.266:-.266),x=z+(j===0||j===3?.292:-.292);
        for(let i=0;i<=3;i++){
          const a=(j+i/3)*tau/4;
          rim.push(skin(y+.094*Math.sin(a),x+.094*Math.cos(a),.049));
        }
      }
      line(0xbf4a21,rim,.006,64,6,true);
      for(const y of [-.083,.624])for(const d of [-.265,.265]){
        bolt(skin(y,z+d,.044),skin(y,z+d,.09),.013);
      }
      line(oxide,[skin(.014,z+.361,.05),skin(-.045,z+.357,.067),
        skin(-.067,z+.274,.077),skin(-.024,z+.262,.073),skin(-.007,z+.317,.05)],.009);
      tube(gold,skin(-.066,z+.321,.079),skin(-.05,z+.271,.079),.014);
    }
    // The upper guide carries two roller trucks and their retaining pins.
    for(const z of [.08,1.666]){
      turned(skin(.78,z,.082),skin(.78,z,.18),[
        [0,.045],[.017,.052,iron],[.024,.05,aluminum],[.032,.04,steel],[.032,0,iron]],16);
      bolt(skin(.78,z,.114),skin(.78,z,.16),.024);
      for(const d of [-1,1]){
        const x=s*1.31;
        line(steel,[[x,.746,z+d*.074],[x,.718,z+d*.122],[x,.709,z+d*.178]],.013,6);
      }
    }
    for(const z of [-2.9,-1.39]){
      for(const y of [-.39,-.678]){
        const p=skin(y,z,.047),q=skin(y-.094,z,.047);
        turned(p,q,[[-.028,0],[-.028,.019,iron],[-.018,.02,steel],[.005,.021,aluminum],
          [.011,.017,black],[.041,.021,steel],[.051,.018,iron],[.062,0,aluminum]],12);
        for(const dz of [-.051,.051])bolt(skin(y,z+dz),skin(y,z+dz,.06),.016);
      }
    }
    // Inflatable flotation bags. Two fabric reinforcement tapes on the
    // outer face, with a capped inflation valve and a coiled safety tether.
    const bag=(a,z,d=0)=>{
      const r=.31-.024*(z+1.76)/2.47+d;
      return [s*(1.31+r*Math.cos(a)),-.78+r*Math.sin(a),z];
    };
    for(const a of [-.68,.68]){
      const rail=(d,z)=>bag(a+d,z,.004);
      face(0xdb3c19,rail(-.048,-1.76),rail(.048,-1.76),rail(.048,.71),rail(-.048,.71));
      for(const d of [-.044,.044])tube(oxide,rail(d,-1.76),rail(d,.71),.004,.004,6);
    }
    const valve=bag(.26,-1.28),out=bag(.26,-1.28,.1);
    turned(valve,out,[
      [-.027,.107],[.006,.099,oxide],[.014,.086,0xfda12b],[.014,.068,iron],
      [.026,.062,steel],[.028,.046,black],[.054,.047,aluminum],[.057,.039,iron],[.057,0,black]
    ]);
    line(rubber,[out.map((v,i)=>(v+valve[i])/2),bag(.11,-1.15,.046),bag(-.15,-1.14,.035),
      bag(-.21,-1.31,.048),bag(-.16,-1.42,.021),bag(.08,-1.49,.006)],.009,26);
    for(const z of [-1.79,-1.55,.61,.74]){
      const R=z<0?.315:.293,x=s*(1.31+R+.012);
      const buckle=(y,t)=>[x,y,z+t];
      line(aluminum,[buckle(-.822,0),buckle(-.829,.052),buckle(-.821,.062),
        buckle(-.741,.062),buckle(-.731,.05),buckle(-.731,0),
        buckle(-.741,-.01),buckle(-.821,-.01)],.008,18,8,true);
      tube(iron,buckle(-.804,.025),buckle(-.751,.025),.009);
    }
    // Open tread lets the light through the rescue step. Its inner
    // stringer joins the existing outriggers on the same downward rake.
    tube(steel,[s*1.494,-1.015,-.12],[s*1.494,-1.015,1.56],.021);
    for(let i=0;i<28;i++){
      const z=-.095+.06*i;
      tube(i%2?iron:steel,[s*1.494,-1.013,z],[s*1.67,-1.066,z],.011,.011,8);
    }
    for(const z of [-.12,1.56]){
      line(steel,[[s*1.185,-.96,z],[s*1.26,-1.135,z],[s*1.444,-1.173,z],[s*1.635,-1.08,z]],.018);
      bolt([s*1.686,-1.066,z],[s*1.78,-1.066,z],.028);
    }
  }

  function cockpitDetails(s){
    // Seat edging, shoulder webbing, bent inboard sleeve and radio cord.
    const at=(x,y,z)=>[s*x,y,z];
    line(0x4c5a62,[at(.4,-.24,-1.721),at(.4,.492,-1.721),at(.457,.633,-1.721),
      at(.9,.633,-1.721),at(.965,.492,-1.721),at(.965,-.24,-1.721)],.028,24);
    line(0x344743,[at(.47,.167,-1.98),at(.342,.024,-2.206),
      at(.355,.038,-2.343),at(.421,.117,-2.49)],.085,14,12);
    pod(rubber,s*.424,.112,-2.499,.069,.061,.087);
    tube(black,at(.421,-.35,-2.58),at(.421,.127,-2.49),.024);
    line(black,[at(.924,.45,-2.018),at(.958,.277,-1.966),
      at(.884,.136,-1.832),at(1.011,-.1,-1.931),at(1.003,-.21,-2.294)],.014,20);
    pod(rubber,s*.838,.344,-2.25,.032,.028,.039,12);
    for(const d of [-1,1]){
      line(iron,[at(.68+.18*d,.47,-2.075),at(.68+.18*d,.58,-2.068),
        at(.68+.126*d,.644,-2.045),at(.68,.693,-2.044)],.016,12);
      // Raised visor pivot and the retaining screw.
      const x=.68+.193*d;
      turned(at(x,.509,-2.114),at(x+d,.509,-2.114),
        [[-.028,.046],[0,.046,iron],[.011,.035,steel],[.015,0,black]],12);
      bolt(at(x+d*.015,.509,-2.114),at(x+d,.509,-2.114),.017);
    }
    // Recessed instruments face aft. Small sun visors and compass sit
    // high enough to be visible from outside the windscreen.
    for(const x of [.33,.666,.996]){
      box(iron,s*x,-.099,-2.761,.287,.247,.038);
      box(black,s*x,-.099,-2.738,.267,.22,.014);
      box(0x234448,s*x,-.088,-2.729,.215,.159,.009);
      for(let i=-2;i<=2;i++)box(i===0?gold:aluminum,s*(x+.042*i),-.192,-2.724,.021,.018,.011);
    }
    const top=at(.627,.181,-2.909);
    turned(top,at(.627,.181,-1.909),
      [[-.067,0],[-.063,.089,iron],[.116,.089,black],[.121,.084,steel],[.122,.069,iron],[.115,0,glass]],18);
    tube(black,at(.126,.952,-3.137),at(1.012,.952,-3.137),.018);
    box(iron,s*.578,.921,-3.137,.694,.081,.025);
    // Articulated wiper arm and nozzles at the windshield sill.
    for(const [x,y,z] of [[.119,.006,-4.153],[.637,.338,-3.865]]){
      turned(at(x,y,z),at(x,y+.04,z-.03),
        [[-.024,.039],[.008,.042,iron],[.016,.035,steel],[.018,0,aluminum]],14);
      bolt(at(x,y+.014,z-.011),at(x,y+.04,z-.03),.02);
    }
    line(iron,[at(.12,.018,-4.156),at(.317,.1,-4.09),at(.63,.318,-3.89)],.012,8);
    // Recessed landing lamps point down and out from the two cheeks.
    const lamp=at(.972,-.576,-4.165),aim=at(1.027,-.59,-4.274);
    turned(lamp,aim,[
      [-.043,.088],[0,.093,black],[.019,.095,iron],[.037,.09,steel],
      [.05,.089,aluminum],[.055,.082,black],[.05,.075,iron],
      [.064,.067,0x9abecf],[.078,.049,0xd5e4ea],[.087,.021,0xf2f6ea],[.087,0,0xfffbe2]
    ],36);
  }

  function engineDetails(s){
    // The compressor sits inside the inlet, behind the debris screen.
    // Twist each vane from its dark root to its brighter leading edge.
    const nose=z=>[s*.62,1.31,z];
    turned(nose(0),nose(1),[
      [-1.742,0],[-1.738,.031,aluminum],[-1.72,.068,steel],[-1.692,.086,iron],
      [-1.654,.087,black],[-1.65,.253,black],[-1.739,.255,iron],[-1.738,.268,steel]
    ],36);
    for(let i=0;i<22;i++){
      function blade(r,f){
        const a=(i+f*.92)*tau/22+r*1.58;
        return [s*.62+r*Math.cos(a),1.31+r*Math.sin(a),-1.666-.055*(1-f)-.009*Math.sin(Math.PI*f)];
      }
      for(let j=0;j<4;j++){
        const r=.082+.043*j,R=r+.043;
        for(const [a,b,c] of [[0,.1,aluminum],[.1,.42,steel],[.42,.77,iron],[.77,1,0x323a42]]){
          face(c,blade(r,a),blade(R,a),blade(R,b),blade(r,b));
        }
      }
    }
    for(let i=0;i<14;i++){
      const a=(i+.5)*tau/14,x=s*.62+.296*Math.cos(a),y=1.31+.296*Math.sin(a);
      bolt([x,y,-1.809],[x,y,-1.85],.011);
    }
    // Access doors and drain channels conform to the tapered nacelle.
    // The paired hinges run along the crown, with latches down the side.
    const cowl=(a,z,d=.006)=>{
      const r=d+(z<-.15?.5-.014*(z+.92)/.77:
        z<1.24?.49-.047*(z+.092)/1.332:
        z<1.51?.443-.029*(z-1.24)/.27:.414-.059*(z-1.51)/.34);
      return [s*(.62+r*Math.cos(a)),1.31+r*Math.sin(a),z];
    };
    for(const [z,Z] of [[-.843,-.219],[.006,1.183],[1.31,1.801]]){
      for(const a of [.378,1.386]){
        const p=cowl(a,z),q=cowl(a,Z);
        line(oxide,[p,cowl(a,(z+Z)*.5),q],.009,8);
      }
      for(const end of [z,Z]){
        line(oxide,Array.from({length:7},(_,i)=>cowl(.378+.168*i,end)),.009,12);
        for(const a of [.492,1.263])bolt(cowl(a,end),cowl(a,end,.1),.014);
      }
      for(const fraction of [.217,.783]){
        const t=z+(Z-z)*fraction;
        for(const d of [-.042,0,.042]){
          const p=cowl(1.386,t+d-.019,.014),q=cowl(1.386,t+d+.019,.014);
          tube(d===0?steel:iron,p,q,.016,.016,8);
        }
        const latch=(a,u,r=.012)=>cowl(a,t+u,r);
        face(iron,latch(.399,-.042),latch(.614,-.042),latch(.614,.042),latch(.399,.042));
        face(aluminum,latch(.42,-.032,.022),latch(.56,-.032,.022),
          latch(.56,.032,.022),latch(.42,.032,.022));
        tube(steel,latch(.56,-.047,.018),latch(.56,.047,.018),.014);
      }
    }
    for(let i=0;i<9;i++){
      const z=.153+i*.112;
      const slot=(a,d,r=.009)=>cowl(a,z+d,r);
      face(0x782e1d,slot(.757,0),slot(1.096,0),slot(1.096,.059),slot(.757,.059));
      const edge=(a,r)=>slot(a,.05,r);
      for(let j=0;j<4;j++){
        const a=.757+j*.085;
        face(0xe94116,edge(a,.014),edge(a+.085,.014),slot(a+.085,.082,.034),slot(a,.082,.034));
      }
    }
    // The gas generator exhaust is canted up and out. Build its clamps
    // and the inner diffuser in that same frame to keep them concentric.
    const p=[s*.70,1.35,1.64],q=[s*.98,1.49,2.55];
    const axis=V(...q).sub(V(...p)).normalize();
    const u=V().crossVectors(axis,V(0,1,0)).normalize(),v=V().crossVectors(axis,u);
    const exhaust=(a,z,r)=>V(...p).addScaledVector(axis,z)
      .addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)).toArray();
    turned(p,q,[[.62,.091],[.656,.092,iron],[.679,.087,0x695e56],
      [.74,.047,0x493f3e],[.749,.026,iron],[.75,0,black]],28);
    for(let i=0;i<14;i++){
      const a=i*tau/14;
      face(0x554c46,exhaust(a,.63,.083),exhaust(a,.632,.187),
        exhaust(a+.11,.695,.191),exhaust(a+.083,.686,.08));
      tube(iron,exhaust(a,.667,.259),exhaust(a,.89,.244),.008,.006,6);
    }
    for(const [z,r] of [[.357,.314],[.714,.253],[.913,.247]]){
      turned(p,q,[[z,r-.01],[z+.004,r+.008,iron],[z+.012,r+.009,aluminum],
        [z+.022,r+.008,steel],[z+.026,r-.01,iron]],32);
      for(let i=0;i<8;i++){
        const a=i*tau/8;
        bolt(exhaust(a,z+.012,r+.006),exhaust(a,z+.012,r+.052),.012);
      }
    }
  }

  function gearDetails(x,y,z,s,size){
    const local=(a,b,c)=>[x+s*a*size,y+b*size,z+c*size];
    const axle=(a,r,t)=>local(a,r*Math.cos(t),r*Math.sin(t));
    // Embossed sidewall beads, recessed wheel lip and inboard disc.
    turned(local(0,0,0),local(1,0,0),[
      [-.129,.088],[-.139,.093,black],[-.139,.138,steel],[-.135,.153,iron],[-.107,.153,iron]
    ].map(([a,r,c])=>[a*size,r*size,c]),36);
    for(const [r,a,c] of [[.176,.113,black],[.194,.117,rubber],[.258,.111,black],[.134,.115,steel]]){
      turned(local(0,0,0),local(1,0,0),[
        [a-.005,r-.006],[a+.004,r-.003,c],[a+.005,r+.002,c],[a-.005,r+.006,c]
      ].map(([a,r,c])=>[a*size,r*size,c]),40);
    }
    for(let i=0;i<8;i++){
      const a=(i+.5)*tau/8;
      turned(axle(.106,.111,a),axle(1,.111,a),[
        [0,.022],[.007,.021,steel],[.008,.017,iron],[.003,.011,black],[.003,0,black]
      ].map(([x,r,c])=>[x*size,r*size,c]),12);
      bolt(axle(.116,.112,a-tau/16),axle(1,.112,a-tau/16),.014*size);
      for(const d of [-.126,.126]){
        tube(iron,axle(-.138,.117,a+d),axle(-.141,.117,a+d),.009*size,.01*size,7);
      }
    }
    box(iron,x-s*.121*size,y+.105*size,z-.046*size,.065*size,.102*size,.126*size);
    if(size===1){
      // The brake line loops around the sliding portion of the shock strut.
      line(black,[[s*1.337,-1,-1.77],[s*1.324,-1.214,-1.629],[s*1.401,-1.343,-1.563],
        [s*1.476,-1.404,-1.664],[s*1.423,-1.465,-1.756]],.016,20);
      for(const [x,y,z] of [[1.518,-1.315,-1.91],[1.425,-1.5,-1.72],[1.462,-1.107,-1.78]]){
        tube(iron,[s*(x-.036),y,z],[s*(x+.036),y,z],.038);
        bolt([s*(x+.036),y,z],[s*(x+.056),y,z],.027);
      }
    }
  }

  function tailDetails(s){
    // Driveshaft cover, inspection ports and flush fasteners around the
    // boom splice. Keep the service lettering clear along the centreline.
    const skin=(a,z,d=0)=>{
      const r=radius(z)+d;
      return [s*r*Math.cos(a),boom(z)[1]+r*Math.sin(a),z];
    };
    for(const z of [4.705,6.754,8.067,9.313]){
      for(let i=0;i<9;i++){
        const a=((i+.5)/9-.5)*Math.PI;
        bolt(skin(a,z+.02,.005),skin(a,z+.02,.09),.012);
      }
    }
    for(const a of [-.641,1.132]){
      tube(a>0?steel:0x7b8390,skin(a,4.632,.006),skin(a,9.48,.006),.008,.008,8);
    }
    for(const z of [5.084,6.218,8.423]){
      const port=d=>skin(.813,z,d);
      turned(port(0),port(.1),[[-.033,.108],[.008,.108,steel],[.014,.1,aluminum],
        [.014,.089,iron],[.009,.086,snow],[.009,0,snow]],24);
      for(let i=0;i<4;i++){
        const p=port(.014),q=port(.1),angle=tau*(i+.5)/4;
        for(const v of [p,q]){
          v[0]+=s*.065*Math.sin(angle);
          v[1]-=.0615*Math.sin(angle);
          v[2]+=.089*Math.cos(angle);
        }
        bolt(p,q,.011);
      }
    }
    // Fin leading-edge abrasion strip, gearbox access cover and
    // the lamp mounting flange on the stabilizer endplate.
    const edge=(y,d)=>[s*.121,y,9.26+.485*(y-.86)+d];
    face(oxide,edge(1.218,.008),edge(3.53,.008),edge(3.53,.047),edge(1.218,.047));
    const plate=d=>[s*d,3.14,10.69];
    turned(plate(0),plate(1),[[.107,.26],[.123,.253,oxide],[.129,.224,flare],
      [.129,.208,iron],[.121,.185,steel]],28);
    for(let i=0;i<10;i++){
      const a=i*tau/10,y=3.14+.23*Math.sin(a),z=10.69+.23*Math.cos(a);
      bolt([s*.127,y,z],[s*.155,y,z],.016);
    }
    turned([s*2.309,.788,8.939],[s*2.309,.788,9.939],
      [[-.026,.057],[-.02,.064,iron],[-.011,.069,aluminum],[.013,.069,steel],[.015,.057,iron]],16);
    // Tail-gear drag brace, tie-down eye and brake-line clips.
    line(steel,[[s*.365,.168,4.195],[s*.473,.107,4.238],
      [s*.447,.007,4.253],[s*.329,-.012,4.222]],.019,14);
    const start=[s*.38,.19,4.19],end=[0,-1.42,4.54];
    for(const d of [.17,.49,1.109,1.417]){
      turned(start,end,[[d,.055],[d+.006,.067,iron],[d+.023,.067,aluminum],[d+.033,.055,iron]],12);
    }
  }

  function winchDetails(){
    // Helical winding between the cheeks of the rescue winch, a feed
    // roller below it, and the power harness running to the cabin roof.
    const coil=[];
    for(let i=0;i<=160;i++){
      const a=tau*i/16;
      coil.push([1.78+.184*Math.cos(a),1.04+.184*Math.sin(a),.293+.237*i/160]);
    }
    line(0xd6aa4c,coil,.011,240,8);
    line(rubber,[[1.047,1.128,-.18],[1.24,1.102,-.067],[1.44,1.126,.039],
      [1.586,1.139,.101],[1.668,1.108,.211]],.024,20);
    for(const d of [-1,1]){
      const x=1.78+d*.084;
      line(iron,[[x,.886,.308],[x,.806,.336],[x,.781,.39],[x,.806,.445],[x,.886,.471]],.019,14);
      bolt([x,.782,.39],[x+d*.1,.782,.39],.022);
    }
    turned([1.78,.782,.39],[2,.782,.39],[[-.089,0],[-.089,.033,iron],[-.067,.044,steel],
      [-.045,.043,aluminum],[-.012,.027,iron],[.012,.027,iron],[.045,.043,aluminum],
      [.067,.044,steel],[.089,.033,iron],[.089,0,iron]],16);
    for(const z of [.308,.65]){
      for(let i=0;i<6;i++){
        const a=(i+.5)*tau/6;
        const mount=r=>[1.78+r*Math.cos(a),1.04+r*Math.sin(a),z];
        bolt(mount(.177),mount(.217),.016);
      }
    }
    // Searchlight gimbal, safety loop, focus rings and bezel screws.
    for(const s of [-1,1]){
      turned([0,-1.261,-3.752],[s,-1.261,-3.752],
        [[.197,.088],[.205,.094,steel],[.228,.094,iron],[.233,.079,aluminum],[.233,0,iron]],20);
      bolt([s*.233,-1.261,-3.752],[s*.25,-1.261,-3.752],.041);
    }
    line(black,[[.107,-1.14,-3.57],[.166,-1.214,-3.471],[.084,-1.347,-3.491],
      [0,-1.322,-3.584]],.016,16);
    for(let i=0;i<12;i++){
      const a=tau*i/12,x=.177*Math.cos(a),h=.177*Math.sin(a);
      const p=[x,-1.321+h*.968,-3.978-h*.249];
      bolt(p,[x,p[1]-.09,p[2]-.35],.009);
    }
  }

  // Stationary servo cylinders and hydraulic returns under the rotating
  // swashplate. Keep the ball joints just below the moving linkages.
  function mastDetails(){
    turned([0,0,0],[0,1,0],[[1.951,.27],[1.958,.355,black],[1.97,.365,steel],
      [1.982,.358,aluminum],[1.991,.31,iron],[1.998,.267,black],[2.001,.22,steel]],36);
    for(let i=0;i<8;i++){
      const a=tau*(i+.5)/8;
      const at=(r,y,q=0)=>[r*Math.sin(a+q),y,r*Math.cos(a+q)];
      const joint=at(.332,1.988);
      bolt(joint,at(.332,2.046),.024);
      turned(at(.451,1.621),at(.348,1.942),[
        [0,.058],[.019,.064,iron],[.041,.064,steel],[.049,.056,black],
        [.157,.056,0x596777],[.162,.058,aluminum],[.189,.058,iron],
        [.193,.035,steel],[.269,.035,aluminum],[.278,.049,black],
        [.315,.049,iron],[.337,.036,steel]
      ],14);
      line(rubber,[at(.494,1.649),at(.537,1.713,.056),at(.523,1.782,.127),
        at(.458,1.873,.113),at(.376,1.896,.068)],.013,16);
      for(const [r,y] of [[.494,1.649],[.376,1.896]]){
        turned(at(r,y),at(r+.1,y),[
          [-.03,.022],[-.009,.026,iron],[.003,.027,aluminum],[.013,.017,steel]
        ],8);
      }
    }
  }

  // The pitch links belong to the rotating head. Scale the grip into
  // the tail rotor's frame so it can replay independently of the mast.
  function gripDetails(root,size){
    const profile=rows=>rows.map(([a,r,c])=>[a*size,r*size,c]);
    for(const d of [.369,.536]){
      turned(root(0),root(1),profile([[d,.144],[d+.006,.154,black],[d+.016,.155,iron],
        [d+.019,.157,aluminum],[d+.023,.157,steel],[d+.029,.152,iron],[d+.033,.144,black]]),22);
    }
    for(const r of [.278,.613]){
      turned(root(r),root(r,1),profile([[-.159,0],[-.159,.046,steel],[-.144,.066,iron],[-.138,.087,aluminum],
        [-.123,.087,iron],[-.118,.072,black],[.113,.072,iron],[.117,.091,steel],[.129,.089,iron],[.134,.062,aluminum]]),16);
      bolt(root(r,.151),root(r,1),size*.041);
      bolt(root(r,-.159),root(r,-1),size*.035);
    }
    const link=root(.574,-.059,-.235),joint=root(.317,-.192,-.156);
    turned(link,joint,profile([[.016,.023],[.034,.044,iron],[.057,.044,steel],[.06,.032,black],
      [.163,.032,aluminum],[.178,.04,iron],[.197,.041,steel],[.202,.034,black],[.255,.034,iron],[.273,.022,steel]]),14);
    for(const [r,h,z] of [[.574,-.059,-.235],[.317,-.192,-.156]]){
      turned(root(r,h,z),root(r,h+1,z),profile([[-.048,0],[-.044,.038,iron],[-.031,.052,steel],
        [.031,.052,iron],[.043,.042,steel],[.044,0,iron]]),12);
      bolt(root(r,h+.044,z),root(r,h+1,z),.029*size);
    }
    line(black,[root(.211,.103,.074),root(.352,.144,.112),root(.515,.104,.143),
      root(.647,.099,.116),root(.769,.012,.076)],.013*size,18);
    line(steel,[root(.252,.15),root(.217,.133,.031),root(.196,.116,.007),
      root(.19,.122,-.083)],.007*size,10,6);
    // Lead-lag damper with a short exposed piston on the trailing side.
    const start=root(.293,-.041,.086),end=root(.629,-.009,.149);
    turned(start,end,profile([[0,.032],[.04,.041,iron],[.084,.045,black],[.111,.043,steel],
      [.218,.043,iron],[.224,.044,aluminum],[.241,.039,black],[.249,.024,steel],
      [.305,.024,aluminum],[.309,.037,black],[.348,.036,iron],[.349,0,steel]]),16);
    tube(steel,end,root(.652,-.006,.091),.033*size);
  }

  finish(ship,()=>{
    for(const s of [-1,1]){
      cabinDetails(s);
      cockpitDetails(s);
      engineDetails(s);
      tailDetails(s);
      gearDetails(s*1.545,-1.57,-1.71,s,1);
    }
    gearDetails(0,-1.5,4.54,1,.757);
    winchDetails();
    mastDetails();
  });
  const trails=[];
  function rotor(tail){
    const pivot=new T.Group();
    pivot.name='dynamic';
    if(tail)pivot.position.set(.48,3.14,10.69);
    else pivot.position.set(0,2.34,0);
    ship.add(pivot);
    const head=(r,y)=>tail?[y,r,0]:[r,y,0];
    const size=tail?.436:1,grips=[];
    turned(head(0,0),head(0,1),[
      [-.106,0],[-.106,.291,iron],[-.077,.34,steel],[.045,.34,iron],[.066,.31,steel],
      [.067,.251,black],[.109,.251,aluminum],[.132,.216,steel],[.14,.18,iron],
      [.187,.171,oxide],[.213,.148,flare],[.227,.109,flare],[.23,0,flare]
    ].map(([y,r,c])=>[y*size,r*size,c]));
    for(let i=0;i<4;i++){
      const angle=i*Math.PI/2,co=Math.cos(angle),si=Math.sin(angle);
      function point(r,h,z){
        const a=r*co-z*si,b=r*si+z*co;
        return tail?[h,a,b]:[a,h,b];
      }
      const root=(r,h=0,z=0)=>point(r*size,h*size,z*size);
      grips.push(root);
      turned(root(0),root(1),[
        [.21,.134],[.352,.142,steel],[.367,.147,black],[.414,.147,iron],[.433,.111,steel],
        [.519,.111,aluminum],[.524,.146,black],[.577,.146,iron],[.583,.124,steel],
        [.668,.124,steel],[.698,.102,iron],[.699,0,iron]
      ].map(([r,w,c])=>[r*size,w*size,c]),16);
      tube(steel,root(.425,-.059,-.06),root(.574,-.059,-.235),size*.033);
      tube(iron,root(.574,-.059,-.235),root(.317,-.192,-.156),size*.023);
      for(const r of [.278,.613]){
        tube(iron,root(r,-.119),root(r,.127),size*.078,size*.078,12);
        tube(aluminum,root(r,.127),root(r,.151),size*.051,size*.048,6);
      }
      // Cambered blade, bonded leading-edge strip and swept tip.
      function blade(r,chord,sweep){
        return [[-.5,0],[-.475,.041],[-.389,.069],[-.22,.083],[.11,.062],[.5,.008],
          [.5,-.007],[.12,-.026],[-.22,-.058],[-.388,-.05],[-.47,-.035]].map(
          ([x,y])=>point(r,(y+x*.086)*chord,x*chord+sweep));
      }
      const sections=tail?
        [[.23,.093,0],[.318,.151,0,steel],[.348,.159,0,iron],[1.21,.15,0,black],[1.4,.15,.04,snow],[1.55,.14,.08,flare]]:
        [[.54,.16,0],[.75,.201,0,steel],[.88,.21,0,iron],[1.16,.47,.04,black],
          [1.21,.47,.04,steel],[1.36,.47,.04,black],[7.51,.41,.09,0x20282f],
          [7.57,.41,.10,black],[7.96,.39,.21,gold],[8.13,.35,.28,black]];
      let ring=blade(...sections[0]);
      for(const row of sections.slice(1)){
        const next=blade(...row);
        for(let j=0;j<ring.length;j++){
          const k=(j+1)%ring.length;
          face((j===0||j===10)&&row[0]<(tail?1.4:7.57)?steel:row[3],ring[j],ring[k],next[k],next[j]);
        }
        ring=next;
      }
      for(let j=2;j<ring.length;j++)face(tail?flare:black,ring[0],ring[j-1],ring[j]);
    }
    finish(pivot,()=>{
      for(const root of grips)gripDetails(root,size);
    });
    // A trailing exposure on each blade fades to transparent within a quarter turn.
    const start=clearPoints.length,points=[],tints=[];
    function sample(a,r,t){
      const x=r*Math.cos(a),z=r*Math.sin(a);
      points.push(...(tail?[0,x,z]:[x,0,z]));
      const c=new T.Color(r>=(tail?1.39:7.95)?(tail?flare:gold):black);
      tints.push(c.r,c.g,c.b,t);
    }
    for(let i=0;i<4;i++)for(let j=0;j<16;j++){
      const a=i*Math.PI/2-j*.079,b=a-.079,t=.165*(1-j/16),u=.165*(1-(j+1)/16);
      const r=tail?.26:.84,R=tail?1.54:8.09;
      sample(a,r,t);sample(a,R,t);sample(b,R,u);
      sample(b,R,u);sample(b,r,u);sample(a,r,t);
    }
    clearPoints.push(...points);
    clearColors.push(...tints);
    trails.push({start,points,pivot,tail});
    return pivot;
  }
  const main=rotor(false),tail=rotor(true);
  // Both exposures share the transparent glass draw. Rotate only those
  // vertices from their rest positions so replay and time scrubbing agree.
  const glazing=new T.BufferGeometry();
  const data=new T.Float32BufferAttribute(clearPoints,3).setUsage(T.DynamicDrawUsage);
  glazing.setAttribute('position',data);
  glazing.setAttribute('color',new T.Float32BufferAttribute(clearColors,4));
  ship.add(new T.Mesh(glazing,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true
  })));
  ship.userData.animate=seconds=>{
    main.rotation.y=-seconds*26.9;
    tail.rotation.x=seconds*129.7;
    for(const {start,points,pivot,tail} of trails){
      const a=tail?pivot.rotation.x:-pivot.rotation.y,co=Math.cos(a),si=Math.sin(a);
      for(let i=0;i<points.length;i+=3){
        const r=points[i+(tail?1:0)],z=points[i+2],x=r*co-z*si;
        data.setXYZ((i+start)/3,tail?.48:x,tail?3.14+x:2.34,pivot.position.z+r*si+z*co);
      }
    }
    data.needsUpdate=true;
  };
  ship.userData.animate(0);
  return ship;
}
