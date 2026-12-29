const {min,max,abs,hypot}=Math;
const clip=(n,lo,hi)=>max(lo,min(n,hi));
// Text metrics and map coordinates are both fractional. A rounding error at
// a shared edge must not change which gap wins as the chart pans.
const epsilon=1e-6;

// Clip each axis of the segment to the label rectangle. A shared interval
// means the leader would be drawn through the lettering.
function crosses(x,y,u,v,[l,t,r,b]){
  if(max(x,u)<=l||min(x,u)>=r||max(y,v)<=t||min(y,v)>=b)return false;
  if(x===u||y===v)return true;
  const a=(l-x)/(u-x),c=(r-x)/(u-x),d=(t-y)/(v-y),e=(b-y)/(v-y);
  return max(min(a,c),min(d,e))<min(max(a,c),max(d,e));
}

// Opposite sides on both lines means a crossing, excluding shared endpoints.
function intersects(x,y,u,v,[a,b,c,d]){
  const dx=u-x,dy=v-y,du=c-a,dv=d-b;
  return ((a-x)*dy-(b-y)*dx)*((c-x)*dy-(d-y)*dx)<0&&
    ((x-a)*dv-(y-b)*du)*((u-a)*dv-(v-b)*du)<0;
}

// Trim the line at the symbol outline and leave space for the text halo.
export function labelLeader(x,y,[l,t,r,b],radius=0){
  const dx=clip(x,l,r)-x,dy=clip(y,t,b)-y,len=hypot(dx,dy);
  if(len<=radius+8)return null;
  return [[x+dx*radius/len,y+dy*radius/len],[x+dx*(1-3/len),y+dy*(1-3/len)]];
}

// The chart submits symbols first, then text in priority order. All rectangles
// are [left, top, right, bottom] in CSS pixels, including selectable labels.
export function chartLabels(w,h,compact,blocked=[]){
  const edge=compact?6:9,gap=compact?4:6;
  const occupied=[],labels=[],leaders=[],legs=[];
  function block([l,t,r,b]){
    occupied.push([l-gap,t-3,r+gap,b+3]);
  }
  blocked.forEach(block);
  function reserve(x,y,rx,ry=rx){
    block([x-rx,y-ry,x+rx,y+ry]);
  }
  function route([x,y],[u,v]){
    if(min(x,u)<w&&max(x,u)>0&&min(y,v)<h&&max(y,v)>0)legs.push([x,y,u,v]);
  }
  function room(l,t,r,b){
    return l>=edge&&r<=w-edge&&t>=edge&&b<=h-edge&&
      !occupied.some(p=>l<p[2]&&r>p[0]&&t<p[3]&&b>p[1]);
  }
  function place(x,y,width,height,{right=false,margin=12,range=100}={}){
    if(!(x>=0&&x<=w&&y>=0&&y<=h&&width>0&&height>0)||
      width>w-2*edge||height>h-2*edge||margin>range)return null;
    // When the centered row is blocked, a closer fit can only begin just
    // above or below an obstacle. Scan horizontal gaps along those edges.
    const dx=range+width,dy=range+height;
    const nearby=occupied.filter(p=>p[0]<x+dx&&p[2]>x-dx&&p[1]<y+dy&&p[3]>y-dy);
    nearby.push([x-margin,y-margin,x+margin,y+margin]);
    nearby.sort((a,b)=>a[0]-b[0]);
    const rows=new Set([clip(y-height/2,edge,h-edge-height)]);
    for(const p of nearby){
      rows.add(p[1]-height);
      rows.add(p[3]);
    }
    let best=null,score=Infinity;
    function gapAt(start,end,t){
      if(end-start<width-epsilon)return;
      const l=clip(x-width/2,start,end-width),r=l+width,b=t+height;
      const u=clip(x,l,r),v=clip(y,t,b),distance=hypot(u-x,v-y);
      if(distance>range+epsilon)return;
      // Prefer a side label, then centered above/below, then a callout.
      const offset=abs(y-t-height/2);
      let cost=distance+(u===x?3:(u>x)===right?0:1)+min(4,offset*.2);
      if(cost>=score-epsilon)return;
      const box=[l,t,r,b];
      // Give closely spaced names some air and prefer the side of a
      // waypoint that keeps its route visible, even on a diagonal leg.
      if(labels.some(p=>l<p[2]+12&&r>p[0]-12&&t<p[3]+7&&b>p[1]-7))cost+=8;
      if(legs.some(a=>crosses(a[0],a[1],a[2],a[3],box)))cost+=24;
      if(labels.some(p=>crosses(x,y,u,v,p))||
        leaders.some(a=>crosses(a[0],a[1],a[2],a[3],box)))cost+=120;
      else if(leaders.some(a=>intersects(x,y,u,v,a)))cost+=45;
      if(cost<score-epsilon){score=cost;best=box}
    }
    for(const t of rows){
      if(t<edge||t+height>h-edge||t>y+range||t+height<y-range)continue;
      let left=edge;
      for(const p of nearby){
        if(p[3]<=t+epsilon||p[1]>=t+height-epsilon||p[2]<=left)continue;
        gapAt(left,min(w-edge,p[0]),t);
        left=p[2];
        if(left+width>w-edge+epsilon)break;
      }
      gapAt(left,w-edge,t);
      if(score<=margin+epsilon)break;
    }
    if(best){
      block(best);
      labels.push(best);
      leaders.push([x,y,clip(x,best[0],best[2]),clip(y,best[1],best[3])]);
    }
    return best;
  }
  return {reserve,room,place,route};
}
