// Move the original surface, detail, obstruction lights and wire cores as
// one section. Keep the initial coordinates only for bays that get struck.
const {min,max,cos,sin,floor,exp}=Math;
const density=96;
// Two bridges with 96 binary visibility samples each. Six words fit in
// uniforms, leaving a texture unit available for regional land materials.
export const spanShadow=new Int32Array(2*density/32).fill(-1);
export const spanGLSL=`
uniform int spanShadow[6];
float bridgeShade(int row,float u){
  int i=clamp(int(u*96.),0,95);
  return float((spanShadow[row*3+(i>>5)]>>(i&31))&1);
}`;

function animate(piece,age,release,frame,level){
  const [x,z,c,s]=frame;
  const {pin,u,width}=piece;
  // Failed ends remain hinged to the last intact bearing. Free sections
  // roll independently and accelerate until submerged in the fjord.
  const t=max(0,age),phase=sin(u*4.51),tilt=sin(u*.39);
  const swing=1-exp(-1.87*t)*(cos(3.1*t)+.603*sin(3.1*t));
  const turn=pin?pin*(.87+.21*phase)*swing+.46*release*phase:(.43+.19*tilt)*phase*t;
  const roll=pin?tilt*.17*swing:tilt*.53*t;
  const shrink=min(1,t*t*.33);
  const rollC=cos(roll),rollS=sin(roll);
  // Yield at the blast first, then let the severed cable oscillate as
  // tension runs out. Evaluate from strike time so replay seeks are exact.
  const buckle=piece.deck?min(1,t*3.8)**2:0;
  const whip=buckle*exp(-1.35*t)*sin(t*8);
  const inward=min(1.6,width*.075)*buckle;
  for(const part of piece.parts){
    const pos=part.position,buf=pos.data||pos;
    const start=part.index?part.index.array[part.start]:part.start;
    const end=part.index?part.index.array[part.start+part.count-1]+1:start+part.count;
    if(!part.saved){
      const saved=part.saved=new Float32Array((end-start)*3);
      for(let i=start,k=0;i<end;i++){
        saved[k++]=pos.getX(i);saved[k++]=pos.getY(i);saved[k++]=pos.getZ(i);
      }
    }
    const q=part.pier?Math.sign(phase)*min(1.65,t*t*.098):turn;
    const hinge=part.pier?u:u+pin*width*.5;
    const px=x+c*hinge,pz=z+s*hinge,py=part.pier?0:level(hinge);
    const co=cos(q),si=sin(q),drop=part.pier?max(0,t-3)**2*5:4.905*(pin?release**2:t*t);
    const kick=pin||part.pier?0:phase*1.8*t;
    for(let i=start,k=0;i<end;i++,k+=3){
      const a=part.saved[k],b=part.saved[k+1],d=part.saved[k+2];
      if(age<=0){pos.setXYZ(i,a,b,d);continue}
      const along=(a-px)*c+(d-pz)*s,across=(d-pz)*c-(a-px)*s;
      // Suspension stays go slack before the slab reaches the water.
      const height=b-py,cable=max(0,height-10);
      let h=height,lateral=across,axial=along;
      if(!part.pier){
        h-=.94*shrink*cable;
        if(buckle){
          // Apply a continuous displacement field to the road, markings
          // and fittings across all batches. Keep the bearing edge fixed.
          const edge=max(-1,min(1,along/width*(pin?1:2)));
          const torn=edge*edge,side=max(-1,min(1,across/6));
          const crush=torn*inward;
          // Sheared slab lip, racked lower chord and splayed parapet.
          axial-=edge*crush*(.58+.32*side*phase);
          h-=crush*(.51+.36*side*tilt);
          lateral+=side*crush*(min(1,max(0,height))*.65-min(1,max(0,-height-2)*.22));
          // The socket and hanger travel with their cable at the top.
          lateral+=side*torn*whip*min(15,cable*.19);
        }
      }
      const twist=part.pier?0:pin&&piece.deck?min(1,Math.abs(along)/width):1;
      const rc=1+(rollC-1)*twist,rs=rollS*twist;
      const y=h*rc-lateral*rs,v=lateral*rc+h*rs+kick;
      const r=axial*co-y*si;
      pos.setXYZ(i,px+r*c-v*s,py+axial*si+y*co-drop,pz+r*s+v*c);
    }
    // A culled bridge can spend the whole collapse off camera. Accumulate
    // one dirty interval per buffer until the next actual draw.
    const stride=buf.stride||buf.itemSize,range=buf.updateRanges[0];
    if(range){
      const top=max(range.start+range.count,end*stride);
      range.start=min(range.start,start*stride);range.count=top-range.start;
    }else buf.addUpdateRange(start*stride,(end-start)*stride);
    buf.needsUpdate=true;
  }
}

export function breakableSpan(start,end,count,level,row=-1,frame=[0,0,1,0]){
  const width=(end-start)/count;
  const pieces=Array.from({length:count},(_,i)=>({
    i,u:start+(i+.5)*width,width,parts:[],lamps:[],down:false,at:Infinity
  }));
  const damaged=[];
  const index=u=>max(0,min(count-1,floor((u-start)/width)));
  const at=u=>pieces[index(u)];
  function update(time){
    let changed=false;
    for(const piece of damaged){
      const age=time-piece.at,down=age>=-.0001;
      if(piece.down!==down){
        changed=true;piece.down=down;
        for(const [pole,y] of piece.lamps)pole[1]=down?-500:y;
      }
      const t=down?min(8,max(0,age)):-1;
      // A second hit can tear out the support of a previously hinged bay.
      const release=piece.pin?min(8,max(0,time-pieces[piece.i+piece.pin].at)):0;
      if(t===piece.age&&release===piece.release)continue;
      animate(piece,t,release,frame,level);
      piece.age=t;piece.release=release;
    }
    if(row>=0&&changed){
      spanShadow.fill(0,row*3,row*3+3);
      for(let i=0;i<density;i++)if(!pieces[floor((i+.5)*count/density)].down)
        spanShadow[row*3+(i>>5)]|=1<<(i&31);
    }
  }
  function strike(u,radius,time=0,report,kind){
    if(!Number.isFinite(u+radius+time)||radius<0)return 0;
    const half=max(width*1.42,radius);
    return damage(index(u-half),index(u+half),time,report,kind);
  }
  // A passing front reaches new bays after the nearest span is already
  // gone. Check distance to the strip instead of striking a missing deck.
  function wave(u,y,v,radius,time,report,kind){
    if(radius<0||!Number.isFinite(u+y+v+radius+time))return 0;
    const side=max(0,Math.abs(v)-(kind==='bridge'?13:7));
    if(side>radius||u+radius<start||u-radius>end)return 0;
    let first=count,last=-1;
    for(const bay of pieces){
      if(bay.at!==Infinity)continue;
      const dx=max(0,Math.abs(u-bay.u)-width*.5);
      const dy=max(0,Math.abs(y-level(bay.u))-5);
      if(dx*dx+dy*dy+side*side>radius*radius)continue;
      first=min(first,bay.i);last=bay.i;
    }
    return damage(first,last,time,report,kind);
  }
  function damage(a,b,time,report,kind){
    let hit=0;
    for(let i=a;i<=b;i++){
      const piece=pieces[i];
      if(piece.at!==Infinity)continue;
      piece.at=time;
      piece.deck=row>=0||kind==='bridge';
      piece.pin=i===a&&i>0&&!pieces[i-1].down?-1:i===b&&i<count-1&&!pieces[i+1].down?1:0;
      damaged.push(piece);hit++;
    }
    if(hit){
      update(time);
      report?.(kind,hit);
    }
    return Number(hit>0);
  }
  function reset(){
    update(-Infinity);
    for(const p of damaged){
      p.at=Infinity;p.age=undefined;
      for(const part of p.parts)part.saved=null;
    }
    damaged.length=0;
  }
  return {strike,wave,update,reset,at,width,pieces};
}
