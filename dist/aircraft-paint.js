// UV coordinates run aft along the fuselage and outboard on each wing.
// Draw paired stencils before the original rivets, servicing marks and wear.
export function wrap({id,colors},surface,ctx,patch,line){
  if(id==='stock')return;
  const [base,mid,tip]=colors;
  ctx.save();
  if(surface==='wing'){
    // Use the mainplane stencil again, scaled to the smaller stabilators.
    for(const tail of [false,true]){
      ctx.save();
      if(tail){ctx.translate(.51,4.57);ctx.scale(.54,.67)}
      ctx.beginPath();ctx.rect(0,-3.5,5.4,7.5);ctx.clip();
      ctx.fillStyle=base;ctx.fillRect(0,-3.5,5.4,7.5);
      if(id==='glacier'){
        patch([[.6,-2],[3,.1],[2.2,.16],[4.8,1.8],[3.55,2],[4.1,3],[2.2,3],[2.65,2.21],[.6,.92]],mid);
        patch([[.6,-.6],[2.48,.72],[1.72,.72],[3.18,1.78],[.6,1.28]],tip);
        patch([[3.64,.75],[5,1.5],[5,3],[4.25,3],[4.56,2.28],[3.04,1.63],[4.08,1.67]],tip);
        patch([[1.1,2.1],[2.87,3],[1,3]],tip);
      }else if(id==='ember'){
        patch([[.65,-1.9],[5,1.58],[5,3],[4.17,3],[3.64,1.41],[1.56,-.29],[2.21,-.09]],mid);
        patch([[1.69,.11],[3.48,1.56],[4.03,3],[3.49,3],[3.28,1.74]],mid);
        line([[1.2,-1.04],[3.89,1.23],[4.62,3]],tip,.085);
        line([[1.3,1.95],[4.95,2.53]],tip,.051);
      }else if(id==='comet'){
        patch([[.6,-2],[5,1.2],[5,3],[4.38,3],[3.51,1.42],[.6,-.9]],mid);
        patch([[1,-.31],[3.43,1.66],[4.18,3],[3.43,3],[3.08,1.66]],tip);
        patch([[.8,2.26],[2.93,2.41],[3.23,3],[.8,3]],mid);
        for(let j=0;j<4;j++){
          const x=1.92+.38*j,y=.68+.36*j;
          patch(Array.from({length:10},(_,k)=>[x+Math.sin(k*Math.PI/5)*(k%2?.058:.14),y-Math.cos(k*Math.PI/5)*(k%2?.058:.14)]),tip);
        }
      }else if(id==='tide'){
        waves(ctx,0,-.8,1,mid,tip);
      }else tiger(patch,0,-1,1,mid,tip);
      ctx.restore();
    }
  }else if(surface==='body'){
    ctx.fillStyle=base;ctx.fillRect(-8.5,0,15.5,Math.PI);
    if(id==='glacier'){
      patch([[-6,.34],[-4,1.8],[-2.2,1.48],[.5,2.24],[2.45,.53],[3.12,1.57],[6.4,.4],[6.4,2.46],[-6.7,2.47]],mid);
      patch([[-4.6,2.45],[-2.67,1.36],[-3.72,1.36],[-.47,.19],[-1.19,1.22],[.31,1.26],[-1.46,2.45]],tip);
      patch([[1.2,0],[4.8,0],[2.7,.62],[3.93,.85],[.91,1.41],[2.29,.48]],tip);
      patch([[3.4,2.45],[5.77,.7],[5.09,1.77],[6.8,1.18],[6.8,2.45]],tip);
    }else if(id==='tiger'){
      tiger(patch,-7,-1,1.27,mid,tip);
    }else if(id==='tide'){
      waves(ctx,-7,.11,1.38,mid,tip);
    }else{
      patch([[-6.6,.61],[-3.3,1.23],[-1.34,1.32],[1.85,.44],[.47,1.07],[6.5,.03],[6.5,.86],[2,1.18],[-3.4,1.63]],mid);
      line([[-6.62,.62],[-3.3,1.11],[-1.34,1.19],[2.43,.15]],tip,.083);
      patch([[-6.63,1.29],[-3.1,1.84],[.39,1.53],[6.61,1.19],[1.61,1.84],[-3,2.03]],tip);
    }
    // Light underside continues over the intake lip and belly hardware.
    patch([[-7.2,1.96],[-2.8,2.42],[4.6,2.46],[6.6,2.08],[6.6,3.2],[-7.2,3.2]],'#dce1e2');
  }else{
    ctx.fillStyle=base;ctx.fillRect(3,-3.45,4.5,3.375);
    if(id==='tiger')tiger(patch,2.6,-3.85,.79,mid,tip);
    else if(id==='tide')waves(ctx,3,-3.4,.74,mid,tip);
    else if(id==='glacier'){
      patch([[3,-1],[5.39,-3.1],[6.52,-3.1],[5.81,-2.21],[6.89,-2.26],[5.34,-1.46],[5.79,-.95]],mid);
      patch([[5.46,-1],[6.31,-1.96],[5.54,-1.84],[7.2,-3.32],[7.2,-1]],tip);
    }else{
      patch([[3,-1.11],[5.33,-3.25],[7.26,-3.25],[6.69,-2.81],[4.75,-2.81]],mid);
      patch([[4.92,-1],[6.78,-2.8],[7.22,-2.8],[7.2,-1]],mid);
      line([[5.4,-1],[7.25,-2.81]],tip,.14);
      line([[5.71,-1],[7.33,-2.59]],tip,.045);
    }
    line([[5,-3.11],[7.25,-3.11]],tip,.135);
  }
  ctx.restore();
}

function tiger(patch,x0,y0,size,mid,tip){
  for(let j=0;j<15;j++){
    const x=x0+size*(j+.16*Math.sin(9*j)),d=size*(.39+.17*Math.cos(7*j));
    const mark=(points,color)=>patch(points.map(([u,v])=>[x+u*d,y0+v]),color);
    mark([[0,0],[1.69,0],[.94,.93],[1.61,1.8],[.32,3.27],[.87,1.84],[-.4,.99]],mid);
    mark([[0,0],[.69,0],[.16,1.11],[.88,1.71],[-.26,2.44],[.46,1.74],[-.48,1.08]],tip);
    mark([[1.54,4.4],[.92,3.26],[2,1.97],[1.59,3.08],[2.86,4.4]],tip);
    mark([[.52,4.4],[.45,3.83],[-.14,3.38],[.24,4.4]],mid);
  }
}

function waves(ctx,x,y,s,mid,tip){
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  for(const [offset,color] of [[0,mid],[.65,tip],[.8,'#234678'],[1.6,mid],[2.32,tip],[2.4,'#162c52']]){
    ctx.beginPath();ctx.moveTo(0,offset);
    for(let j=0;j<12;j+=3){
      ctx.bezierCurveTo(j+.88,offset-.88,j+1.83,offset+1.39,j+3,offset);
    }
    ctx.lineTo(12,6);ctx.lineTo(0,6);ctx.fillStyle=color;ctx.fill();
  }
  ctx.restore();
}

// A fine keyline keeps safety stencils readable where decorative paint
// crosses a letter. The service grey scheme uses its low-visibility ink.
export function stencil(label,scheme){
  if(scheme.id==='stock')return label;
  return (text,x,y,h,color,width,rotation)=>{
    const d=Math.min(.009,h*.119);
    for(const [dx,dy] of [[-d,0],[d,0],[0,-d],[0,d]]){
      label(text,x+dx,y+dy,h,'#19222d',width,rotation);
    }
    label(text,x,y,h,'#edece5',width,rotation);
  };
}

// Put recesses under the fasteners, independent of the livery pigment.
function fasteners({ctx,profile},points,r=.009){
  if(profile){
    const chart=profile.align(ctx);
    chart.beginPath();
    for(const [x,y] of points)profile.rivet(x,y);
    chart.fillStyle='#36d5be';chart.fill();
  }
  for(const [offset,radius,color] of [[.003,r,'rgba(255,250,235,.68)'],[0,r*.87,'rgba(29,38,42,.72)']]){
    ctx.beginPath();
    for(const [x,y] of points){
      ctx.moveTo(x+offset+radius,y+offset);
      ctx.arc(x+offset,y+offset,radius,0,2*Math.PI);
    }
    ctx.fillStyle=color;ctx.fill();
  }
}

// Directional film behind seals, drains and vent louvers. The two axes
// of each atlas have different scales, particularly on the fuselage.
function wash({ctx,random,profile},x,y,width,reach,angle=0){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(reach,width);
  if(profile){
    // Dirt catches at the seal and fans out downstream.
    const chart=profile.align(ctx),runoff=chart.createLinearGradient(0,0,1,0);
    runoff.addColorStop(0,'#8059ff');runoff.addColorStop(1,'rgba(128,0,0,0)');
    chart.fillStyle=runoff;chart.beginPath();chart.moveTo(0,-.41);
    chart.lineTo(1,-.79);chart.lineTo(1,.72);chart.lineTo(0,.39);chart.fill();
  }
  // A soft deposit fades across the flow as well as along it. Keep the
  // narrow, longer oil tracks inside the width of the source fitting.
  const film=ctx.createRadialGradient(0,0,0,.25,0,.75);
  film.addColorStop(0,'rgba(42,32,22,.29)');
  film.addColorStop(.46,'rgba(71,56,41,.13)');
  film.addColorStop(1,'rgba(67,52,32,0)');
  ctx.fillStyle=film;ctx.fillRect(0,-.75,1,1.5);
  const trail=ctx.createLinearGradient(0,0,1,0);
  trail.addColorStop(0,'rgba(52,39,28,.25)');
  trail.addColorStop(1,'rgba(67,52,32,0)');
  ctx.fillStyle=trail;
  for(let i=0;i<11;i++)ctx.fillRect(0,random()-.5,.15+random()*.84,.018+random()*.049);
  ctx.restore();
}

// Metal tape over the leading edges, with exposed chips concentrated
// along the forward fold and short screws along the inboard seams.
function shield(p,ax,ay,bx,by,width){
  const {ctx,line,random}=p,length=Math.hypot(bx-ax,by-ay);
  ctx.save();ctx.translate(ax,ay);ctx.rotate(Math.atan2(by-ay,bx-ax));
  if(p.profile){
    const chart=p.profile.align(ctx);
    chart.fillStyle='#a79440';chart.fillRect(0,0,length,width);
    chart.fillStyle='#c7ff6e';chart.fillRect(0,0,length,.38*width);
    chart.fillStyle='#365ace';chart.fillRect(0,width,length,.013);
  }
  const edge=ctx.createLinearGradient(0,0,0,width);
  edge.addColorStop(0,'rgba(56,63,72,.57)');
  edge.addColorStop(.41,'rgba(201,201,190,.17)');
  edge.addColorStop(1,'rgba(121,129,132,.29)');
  ctx.fillStyle=edge;ctx.fillRect(0,0,length,width);
  line([[0,width],[length,width]],'rgba(40,42,42,.46)',.008);
  line([[0,width+.007],[length,width+.007]],'rgba(255,250,243,.58)',.006);
  const rivets=[];
  for(let x=.026;x<length;x+=.068)rivets.push([x,width-.016]);
  fasteners(p,rivets,.006);
  for(let i=0;i<length*46;i++){
    ctx.fillStyle=random()<.31?'rgba(48,43,37,.28)':'rgba(255,247,221,.44)';
    ctx.fillRect(random()*length,width*random()**3,.006+.047*random()**2,.004+.009*random());
  }
  ctx.restore();
}

function cover(p,x,y,r){
  const {ctx,circle,line}=p;
  if(p.profile){
    const chart=p.profile.align(p.ctx);
    chart.beginPath();chart.arc(x,y,r,0,Math.PI*2);
    chart.fillStyle='#ae7834';chart.fill();
    chart.lineWidth=.016;chart.strokeStyle='#25cae7';chart.stroke();
    chart.beginPath();chart.arc(x,y,r*.56,0,Math.PI*2);
    chart.lineWidth=.012;chart.strokeStyle='#4c75d2';chart.stroke();
  }
  // Rolled lip and a recessed quarter-turn lock. The countersink also
  // catches dirt in the profile without painting over the screw heads.
  const lip=ctx.createLinearGradient(x-r,y-r,x+r,y+r);
  lip.addColorStop(0,'#828f9a');lip.addColorStop(.37,'#d1d5d2');
  lip.addColorStop(.72,'#a6b0b7');lip.addColorStop(1,'#777f86');
  circle(x,y+.006,r+.004,'rgba(246,245,232,.75)');
  circle(x,y,r+.003,'#59636c');
  circle(x,y,r-.007,lip);
  circle(x,y,r*.58,'#515c63');
  circle(x,y+.003,r*.46,'#cdd2d4');
  line([[x-r*.23,y-.004],[x+r*.23,y+.004]],'#4e565b',.011);
  const bolts=[];
  for(let j=0;j<6;j++){
    const a=j*Math.PI/3;
    bolts.push([x+r*.76*Math.cos(a),y+r*.76*Math.sin(a)]);
  }
  fasteners(p,bolts,.007);
}

const flaperon=x=>1.899+(x-1.071)*.167;

function wingSkin({ctx,patch,line,profile}){
  // Slightly different sun fade between the existing rows of rivets.
  // Use the long swept joints, leaving the control surfaces independent.
  const cool='rgba(35,53,70,.075)',warm='rgba(248,235,213,.084)';
  patch([[1.51,.176],[2.08,.15],[2.08,.816],[1.51,.833]],cool);
  patch([[2.08,.15],[2.112,.148],[2.64,.506],[2.64,.798],[2.08,.816]],warm);
  patch([[3.26,.924],[3.79,1.281],[3.26,1.295]],cool);
  patch([[2.64,1.31],[3.26,1.295],[3.26,1.534],[2.64,1.55]],cool);
  patch([[3.26,1.534],[3.91,1.518],[3.91,1.889],[3.26,1.906]],warm);

  // A rounded, rubbed lip on either side of the flaperon gap. The
  // shadow reaches farther onto the moving surface behind the seal.
  const a=1.387,b=3.74,za=flaperon(a),zb=flaperon(b);
  const seal=ctx.createLinearGradient(a+.005,za-.03,a-.02,za+.12);
  seal.addColorStop(0,'rgba(40,46,55,0)');
  seal.addColorStop(.11,'rgba(235,231,212,.28)');
  seal.addColorStop(.2,'rgba(21,30,37,.59)');
  seal.addColorStop(.39,'rgba(40,46,55,.21)');
  seal.addColorStop(1,'rgba(40,46,55,0)');
  patch([[a,za-.031],[b,zb-.031],[b,zb+.125],[a,za+.125]],seal);
  if(profile){
    const chart=profile.align(ctx);
    chart.beginPath();chart.moveTo(a,za);chart.lineTo(b,zb);
    chart.strokeStyle='#8ece48';chart.lineWidth=.042;chart.stroke();
    chart.strokeStyle='#2837dc';chart.lineWidth=.017;chart.stroke();
  }

  // The non-slip coating is burnished along the route to the crew step.
  const track=[[1.378,-.76],[1.39,.491],[1.49,.671],[1.443,1.209],[1.218,1.56],[1.085,2.57]];
  patch([[1.293,-.92],[1.45,-.83],[1.45,.434],[1.589,.65],[1.532,1.252],
    [1.27,1.632],[1.148,2.71],[.877,2.71],[1.114,.01]],'rgba(37,45,54,.23)');
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  line(track,'rgba(220,211,186,.08)',.148);
  line(track,'rgba(236,228,208,.105)',.078);
  ctx.restore();
  if(profile){
    const chart=profile.align(ctx);
    chart.save();chart.lineJoin='round';chart.lineCap='round';chart.beginPath();
    for(const [x,z] of track)chart.lineTo(x,z);
    chart.strokeStyle='rgba(128,12,217,.41)';chart.lineWidth=.17;chart.stroke();
    chart.strokeStyle='rgba(128,212,14,.57)';chart.lineWidth=.078;chart.stroke();
    chart.restore();
  }
}

export function wingDetails(p,edge){
  const {line,patch}=p;
  wingSkin(p);
  shield(p,1.39,edge(1.39),4.68,edge(4.68),.064);
  shield(p,1.075,4.077,2.924,5.706,.08);
  for(const [x,z] of [[1.8,.48],[1.8,.70],[1.8,.92],[2.35,.48],[2.35,.70],[2.35,.92],[2.9,.92]]){
    cover(p,x,z,.066);
  }
  cover(p,1.27,4.53,.087);
  // The hinge grease and access slots follow each flaperon pivot.
  for(const x of [1.53,1.989,2.41,2.653,2.924,3.287,3.637]){
    const z=flaperon(x);
    wash(p,x,z+.015,.079,.43,Math.PI/2);
    const plate=[[x-.051,z-.012],[x-.041,z-.077],[x-.022,z-.095],[x+.031,z-.086],[x+.052,z+.004]];
    patch(plate,'rgba(173,175,172,.51)');
    line(plate,'rgba(41,44,45,.73)',.007,true);
    line([[x-.038,z-.015],[x+.04,z-.002]],'#58646c',.021);
    fasteners(p,[[x-.022,z-.06],[x+.02,z-.054]]);
  }
  for(const [x,z] of [[1.471,6.5],[2.02,6.5],[2.531,6.5],[2.17,2.744],[2.878,2.744],[3.576,2.744]]){
    line([[x,z-.023],[x,z+.064]],'rgba(55,62,69,.56)',.049);
    fasteners(p,[[x,z-.011],[x,z+.034]]);
  }
  // Dark rail bed immediately inboard of the tip launchers.
  patch([[4.548,1.57],[4.686,1.656],[4.69,2.82],[4.553,2.82]],'rgba(54,67,76,.29)');
  fasteners(p,Array.from({length:13},(_,j)=>[4.579,1.698+j*.09]));
}

export function bodyDetails(p,side){
  const {ctx,line,patch,random,circle,label}=p;
  // The dielectric nose joint and the cheek sensor share a rubber seal.
  const rim=ctx.createLinearGradient(-5.96,0,-5.867,0);
  rim.addColorStop(0,'rgba(15,22,31,.62)');
  rim.addColorStop(.36,'rgba(35,41,50,.16)');
  rim.addColorStop(1,'rgba(28,34,42,0)');
  ctx.fillStyle=rim;ctx.fillRect(-5.96,0,.093,Math.PI);
  fasteners(p,Array.from({length:17},(_,j)=>[-5.927,.095+j*.183]),.011);
  const sensor=[[-5.685,1.52],[-5.635,1.329],[-5.456,1.347],[-5.342,1.503],[-5.453,1.701],[-5.621,1.71]];
  patch(sensor,'rgba(42,49,55,.21)');
  line(sensor,'rgba(52,56,57,.55)',.01,true);
  fasteners(p,sensor);
  wash(p,-5.334,1.513,.157,.422);
  // Data block next to the service hatch on the forward cheek.
  ctx.save();ctx.translate(-5.371,1.983);ctx.scale(-side,1.77);
  ctx.fillStyle='rgba(234,232,216,.79)';ctx.fillRect(-.151,-.086,.302,.172);
  ctx.fillStyle='#48515a';ctx.fillRect(-.147,-.079,.294,.056);
  label('F-16C   88-0837',0,-.049,.049,'#f5f1ed',.265);
  for(let j=0;j<4;j++)line([[-.128,.002+.018*j],[.121-.018*(j%3),.002+.018*j]],'#54575b',.009);
  ctx.restore();

  // Side vents share the six slots already drawn on each hatch. A
  // recessed throat and rolled upper edge resolve even at half size.
  const vents=[-5.27,-2.18,-.82,1.32,3.81],chart=p.profile?.align(ctx);
  const slot=ctx.createLinearGradient(0,1.512,0,1.7);
  slot.addColorStop(0,'rgba(34,37,39,.26)');
  slot.addColorStop(.18,'rgba(22,30,36,.72)');
  slot.addColorStop(.86,'rgba(42,47,53,.57)');
  slot.addColorStop(1,'rgba(149,153,149,.21)');
  ctx.fillStyle=slot;
  if(chart)chart.fillStyle='#4240dd';
  for(const x of vents)for(let i=0;i<6;i++){
    const u=x+.027*i;
    ctx.fillRect(u-.008,1.512,.016,.188);
    chart?.fillRect(u-.008,1.512,.016,.188);
  }
  ctx.fillStyle='rgba(244,239,224,.45)';
  for(const x of vents)for(let i=0;i<6;i++)ctx.fillRect(x+.027*i+.008,1.525,.006,.157);

  // The three louver banks face aft. Light dust collects on the lips,
  // darker streaks start between slats and disperse over the next frame.
  for(const [x,y] of [[-.174,.591],[1.598,.591],[3.407,.707]]){
    wash(p,x+.126,y,.19,.671);
    for(const s of [-1,1]){
      line([[x+.103,y+s*.096],[x+.394,y+s*.1]],'rgba(241,233,213,.24)',.01);
    }
  }
  for(const [x,y] of [[-1.416,.56],[-.856,.591],[.447,.74],[2.116,.671],[4.031,.729]]){
    const latch=[[x-.055,y-.026],[x-.039,y-.046],[x+.054,y-.046],
      [x+.054,y+.046],[x-.039,y+.046],[x-.055,y+.026]];
    patch(latch,'rgba(118,127,129,.45)');
    line(latch,'rgba(48,54,58,.71)',.008,true);
    line([[x-.012,y-.018],[x+.034,y-.018]],'#dbe1df',.014);
    fasteners(p,[[x-.027,y],[x+.028,y+.02]]);
  }
  // The outer ring of the engine bay picks up heat and oil. Break up
  // the broad tint at each removable skin panel.
  const hot=ctx.createLinearGradient(3.64,0,5.32,0);
  hot.addColorStop(0,'rgba(85,64,53,0)');
  hot.addColorStop(.67,'rgba(87,67,48,.089)');
  hot.addColorStop(.8,'rgba(128,92,54,.16)');
  hot.addColorStop(.89,'rgba(87,67,74,.23)');
  hot.addColorStop(.95,'rgba(53,63,85,.32)');
  hot.addColorStop(1,'rgba(36,44,55,.42)');
  ctx.fillStyle=hot;ctx.fillRect(3.64,0,1.68,Math.PI);
  // Burnished collar where the painted skin meets the nozzle shroud.
  const collar=ctx.createLinearGradient(5.23,0,5.315,0);
  collar.addColorStop(0,'#414652');collar.addColorStop(.21,'#85818a');
  collar.addColorStop(.58,'#aca79c');collar.addColorStop(.81,'#848485');
  collar.addColorStop(1,'#414857');
  ctx.fillStyle=collar;ctx.fillRect(5.23,0,.085,Math.PI);
  if(p.profile){
    const chart=p.profile.align(ctx);
    chart.fillStyle='#94a31b';chart.fillRect(5.237,0,.071,Math.PI);
    chart.fillStyle='#516aa0';chart.fillRect(5.302,0,.013,Math.PI);
  }
  for(let i=0;i<16;i++){
    const y=.176+i*.182;
    wash(p,4.97,y,.036+random()*.05,.24+random()*.25);
    circle(5.166,y,.021,'rgba(46,50,50,.53)');
    circle(5.168,y+.004,.014,'#b2b2a8');
  }
  // Worn boom guides around the actual receptacle, clear of the socket.
  line([[-1.245,.153],[-1.19,.204],[-.787,.204],[-.718,.139]],'#dfd9c1',.025);
  line([[-.712,.204],[-.671,.163]],'#706c62',.021);
  for(let i=0;i<58;i++){
    const x=-1.26+.489*random(),y=.148+random()*.097;
    line([[x,y],[x+.008+random()*.083,y+random()*.033-.023]],
      random()>.48?'rgba(74,67,58,.31)':'rgba(251,249,230,.62)',.004+.009*random());
  }
}

export function finDetails(p){
  const {line,patch}=p;
  shield(p,3.332,-1.177,5.509,-3.108,.061);
  // Weathered hinge strip along the rudder with inspection cutouts and
  // the three small grounding straps aligned to the static dischargers.
  const hinge=h=>4.999+(h-1.177)*.662;
  for(const [dx,width,color] of [[.012,.052,'rgba(35,38,41,.28)'],[-.043,.011,'rgba(247,238,216,.64)']]){
    line([[hinge(1.177)+dx,-1.177],[hinge(3.108)+dx,-3.108]],color,width);
  }
  for(const [h,z] of [[1.387,5.994],[2.03,6.245],[2.624,6.519]]){
    const x=hinge(h);
    wash(p,x+.029,-h,.061,.422);
    const plate=[[x-.043,-h+.051],[x+.023,-h-.049],[x+.162,-h-.049],[x+.115,-h+.051]];
    patch(plate,'rgba(139,149,152,.51)');
    line(plate,'rgba(34,43,48,.67)',.008,true);
    fasteners(p,[[x+.051,-h+.023],[x+.091,-h-.022]]);
    line([[z-.131,-h],[z+.008,-h]],'rgba(58,63,69,.74)',.029);
    line([[z-.115,-h+.003],[z+.009,-h+.003]],'rgba(204,204,198,.87)',.01);
    fasteners(p,[[z-.117,-h],[z-.076,-h]]);
  }
  for(const h of [1.372,1.592,2.139,2.561,2.859]){
    const x=3.334+1.106*(h-1.177);
    wash(p,x+.102,-h,.044,.355);
  }
}
