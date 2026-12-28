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
