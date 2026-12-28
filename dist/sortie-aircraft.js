import * as T from './three.module.js';
import {metalwork} from './pursuit.js';

const ink=0x111921,glass=0x233747,steel=0x69747e,slate=0x495864,light=0xa2aeb4;
const snow=0xe2e8df,amber=0xf89b23,red=0xb43f30;
const sides=[-1,1];

const tau=2*Math.PI;
const mix=(a,b,t)=>a+(b-a)*t;
const pow=(a,k)=>Math.sign(a)*Math.abs(a)**k;
const seam=0x394754,alloy=0x89969e,gray=0x74818b;

// Revolved sections follow the flow from the lip to the turbine fairing.
function nacelle(b,x,y,z){
  function rings(profile,n=32){
    b.surface(steel,n,profile.length-1,(u,v,i,j)=>{
      const [d,r,c]=profile[j];
      return [x+r*Math.sin(u*tau),y+r*Math.cos(u*tau),z+d,c];
    });
  }
  rings([[.87,.21,ink],[.87,.79,ink],[.52,.815,0x303943],[.21,.846,slate],[.07,.866,alloy],
    [.01,.91,light],[0,.96,snow],[.033,1.014,light],[.13,1.063,alloy],
    [.27,1.086,light],[.285,1.085,seam],[.31,1.09,steel],[.54,1.1,gray],
    [1.14,1.094,steel],[1.165,1.083,seam],[1.2,1.09,gray],[2.64,1.059,steel],
    [2.68,1.045,seam],[2.71,1.052,alloy],[2.8,1.053,steel],[3.06,1.027,steel],
    [3.09,1.006,ink],[3.17,1,ink],[3.2,1.008,slate],[3.63,.984,steel],
    [4.44,.902,slate],[4.49,.886,0x303944],[4.58,.889,steel],[4.67,.876,0x978f84],
    [4.71,.855,0x474344],[4.89,.84,0x615957],[4.92,.816,ink]]);
  rings([[.83,.28,seam],[.61,.253,steel],[.44,.195,light],[.32,.099,alloy],[.285,.008,slate]],16);
  // Swept blades with a polished leading edge and shaded trailing edge.
  for(let k=0;k<24;k++){
    b.surface(ink,2,2,(u,v)=>{
      const a=tau*(k+.8*u+.8*v*v)/24,r=.25+.545*v;
      return [x+r*Math.cos(a),y+r*Math.sin(a),z+.69+.138*u+.025*v,u===0?steel:u===.5?seam:ink];
    });
  }
  // Separate hot section, inner cone and scalloped outer petals.
  rings([[4.89,.822,0x363537],[5.48,.688,0x29282a],[5.52,.665,slate],
    [5.49,.643,0x423f40],[4.78,.584,ink],[4.77,.37,ink],[4.87,.34,seam],
    [5.05,.284,0x756961],[5.39,.155,0x524d4c],[5.48,.01,ink]],24);
  for(let k=0;k<16;k++){
    b.surface(slate,2,2,(u,v)=>{
      const a=tau*(k+u)/16,r=.844-.151*v+.018*Math.sin(Math.PI*u);
      return [x+r*Math.cos(a),y+r*Math.sin(a),z+4.89+v*(.645+.036*Math.sin(Math.PI*u)),
        u===0?ink:v===1?alloy:k%2?0x726c69:0x605c5e];
    });
  }
  for(const s of sides){
    // Bypass cooling outlets with raised, aft-facing lips.
    for(let j=0;j<5;j++){
      b.surface(ink,2,3,(u,v,i,k)=>{
        const a=.46+.38*u,d=3.32+.135*j+[0,.066,.071,.109][k];
        const r=.981-.084*(d-3.32)+[0,.086,.084,0][k]*Math.sin(Math.PI*u);
        return [x+s*r*Math.cos(a),y-r*Math.sin(a),z+d,[slate,alloy,ink,ink][k]];
      });
    }
    // Service latches and safety band painted over the fan case.
    for(const [d,w,c,h] of [[.62,.325,red],[1.38,.19,seam],[2.28,.19,seam],[1.4,.116,light,.024],[2.3,.116,light,.024]]){
      const r=1.116-.022*d+(h ? .009 : 0);
      b.surface(c,1,2,(u,v)=>{
        const a=(v-.5)*(h||.095);
        return [x+s*(r-.018*w*u)*Math.cos(a),y+r*Math.sin(a),z+d+w*u];
      });
    }
  }
}

// Aircraft lofts use mirrored superellipses. Return a skin coordinate
// function so paint, doors and glazing follow the same station transitions.
function loft(b,sections,steps){
  function point(z,a,lift=0){
    let i=1;
    while(i<sections.length-1&&z>sections[i][0])i++;
    const p=sections[i-1],q=sections[i],t=(z-p[0])/(q[0]-p[0]);
    const xy=r=>[(r[2]+lift)*pow(Math.sin(a),r[4]),r[1]+(r[3]+lift)*pow(Math.cos(a),r[4])];
    const l=xy(p),r=xy(q);
    return [mix(l[0],r[0],t),mix(l[1],r[1],t),z];
  }
  b.surface(steel,steps,sections.length-1,(u,v,i,j)=>{
    const [z,y,w,h,k,c]=sections[j];
    return [w*pow(Math.sin(tau*u),k),y+h*pow(Math.cos(tau*u),k),z,c];
  });
  return point;
}

function fuselage(b){
  const skin=loft(b,[
    [-21,-.72,.02,.02,1,seam],[-20.85,-.67,.46,.395,1,slate],[-20.4,-.59,.88,.72,1,slate],
    [-19.3,-.48,1.38,.996,1,slate],[-19.26,-.48,1.375,.99,1,ink],[-19.2,-.47,1.408,1.009,1,alloy],
    [-19,-.46,1.46,1.04,1,gray],[-17.2,-.26,1.74,1.4,1,steel],[-15.2,-.1,1.93,1.9,1,gray],
    [-12,0,2.04,2.03,1,steel],[-11.96,0,2.031,2.023,1,slate],[-11.91,0,2.045,2.033,1,gray],
    [-7,0,2.09,2.06,.87,steel],[-6.94,0,2.084,2.052,.87,slate],[-6.89,0,2.09,2.06,.87,steel],
    [-2,0,2.072,2.036,.87,steel],[2,0,2.06,2.016,.87,slate],[5,0,2.04,2,.87,steel],
    [5.06,0,2.03,1.99,.87,slate],[5.11,0,2.04,2,.87,gray],[9,.12,1.94,1.91,1,gray],
    [10,.24,1.856,1.827,1,steel],[13,.66,1.58,1.52,1,steel],[15,.91,1.36,1.28,1,gray],
    [16.8,1.075,1.126,1.07,1,steel],[16.85,1.08,1.105,1.046,1,seam],
    [16.9,1.086,1.114,1.056,1,steel],[19,1.25,.82,.8,1,slate],[20.4,1.39,.47,.5,1,slate],
    [20.46,1.4,.446,.483,1,ink],[21,1.46,.22,.3,1,seam],[21.2,1.46,.01,.01,1,ink]],40);
  const roof=loft(b,[[-18.36,.38,.64,.18,.8,slate],[-18,.54,.935,.39,.74,steel],
    [-16.78,.99,1.42,.81,.65,steel],[-16.46,1.04,1.464,.845,.65,gray],
    [-15.99,1.07,1.49,.86,.65,steel],[-14.2,1.21,1.42,.9,.82,gray],[-12,1.42,.66,.57,1,steel]],32);
  for(const s of sides){
    // Each pane has a dark perimeter gasket and a graded reflection.
    for(const [f,r,l,h,p,q] of [[-18.08,-16.786,.058,.793,.058,.824],
      [-18,-16.786,.835,1.28,.872,1.495],[-16.685,-16.079,.944,1.48,.94,1.41],
      [-15.984,-15.32,.972,1.38,1.03,1.27]]){
      b.surface(glass,8,6,(u,v,i,j)=>{
        const a=mix(mix(l,p,u),mix(h,q,u),v);
        return [...roof(mix(f,r,u),s*a,.024),!i||i===8||!j||j===6?ink:j===1?0x56768a:j===2?0x375468:glass];
      });
    }
    // Wiper pivots sit on the lower frame. The blade follows the curved glass.
    b.surface(ink,5,1,(u,v)=>roof(-18.02+.756*u,s*(.726-.32*u+.032*v),.049));
    b.surface(slate,8,1,(u,v)=>roof(-17.57+.71*u,s*(.67-.526*u+.039*v),.058));
    const stripe=(c,z,w,a,d,lift=.016,n=2,m=1)=>b.surface(c,n,m,(u,v)=>skin(z+w*u,s*(a+d*v),lift));
    // Overhead escape hatch with a high-visibility release and hinge plates.
    stripe(seam,-11.72,1.49,0,.334,.018,3,5);
    stripe(gray,-11.65,1.35,0,.304,.035,3,5);
    stripe(amber,-11.42,.908,.22,.036,.049);
    for(const z of [-11.55,-10.61])stripe(alloy,z,.209,.284,.095,.056);
    // Boarding doors, cargo ramp edges and flush landing gear doors.
    for(const [z,w,a,d] of [[-11.3,1.12,1.135,.895],[6.16,1.13,1.195,.844],
      [9.35,5.08,1.866,.74],[-16,3.46,2.725,.397],[-3.26,6.78,2.49,.641]]){
      for(const t of [0,1]){
        stripe(seam,z+w*t,.046,a,d,.019,1,9);
        stripe(seam,z,w,a+t*d,.022,.019,9,1);
      }
      if(w<2){
        stripe(amber,z+.64,.29,a+.427,.057,.025);
        stripe(ink,z+.675,.214,a+.44,.025,.035);
        for(const offset of [.12,.71])stripe(alloy,z-.045,.146,a+offset,.041,.03);
      }
    }
    for(const z of [-10.74,-8.82,-7.71,5.57,6.7,8.37]){
      b.surface(glass,16,3,(u,v,i,j)=>{
        const r=[.001,.146,.174,.207][j];
        return [...skin(z+r*Math.cos(tau*u),s*(1.366+r*.54*Math.sin(tau*u)),.021),[glass,ink,alloy,seam][j]];
      });
    }
    // Low visibility bars, intake slots and rescue arrow.
    for(const z of [-9.76,7.68])stripe(light,z,.588,1.648,.052);
    for(let i=0;i<6;i++)stripe(seam,-14.15+i*.147,.074,1.762,.128,.021,1,3);
    stripe(amber,-12.68,.64,1.464,.051);
    b.surface(amber,1,1,(u,v)=>skin(-12.075+.27*u,s*(1.49+(v-.5)*(.144-.14*u)),.026));
    for(const a of [1.713,1.838])stripe(slate,-18.79,2.2,a,.016,.016,4,1);
    // Streamlined undercarriage blisters with separate wheel bay doors.
    const x=s*1.83;
    b.hull(steel,x,[[-4.79,-.71,.064,.111],[-3.69,-.792,.425,.471],
      [-2.52,-.868,.558,.639,.72,gray],[2.4,-.86,.547,.643,.72],
      [2.46,-.85,.518,.607,.72,seam],[2.55,-.84,.521,.605,.72,steel],
      [4.63,-.65,.302,.416,1,slate],[5.98,-.44,.032,.041]],16);
    for(const z of [-1.94,.34])b.surface(slate,8,1,(u,v)=>{
      const a=1.86+1.03*u;
      return [s*(1.83+.566*pow(Math.sin(a),.72)),-.866+.66*pow(Math.cos(a),.72),z+2.06*v];
    });
  }
  for(const [z,y,h] of [[-9.41,2,.56],[-4.8,2,.42],[6.36,1.95,.46],[-7.26,-2,-.51]]){
    b.wing(1,[[y,z,z+.78,0,.09],[y+h,z+.42,z+.72,0,.04]],[slate],true);
  }
}

// Sample the airfoil at the breaks between slats, spoilers and flaps.
// The same point function locates panel joins, stencils and flap tracks.
function foil(b,s,stations,vertical=false){
  const chord=[0,.006,.025,.065,.129,.135,.141,.25,.41,.557,.562,.57,.731,.739,.747,.862,.94,.982,1];
  function point(span,t,k,lift=0){
    let i=1;
    while(i<stations.length-1&&span>stations[i][0])i++;
    const l=stations[i-1],r=stations[i],f=(span-l[0])/(r[0]-l[0]);
    const at=j=>mix(l[j],r[j],f);
    const z=mix(at(1),at(2),t);
    const depth=at(4)*(.046+Math.sin(Math.PI*t)**.62);
    const h=at(3)+k*(depth+lift);
    return vertical?[s*h,span,z]:[s*span,h,z];
  }
  for(const k of sides){
    for(let j=1;j<stations.length;j++){
      const [span,,,,,c]=stations[j],start=stations[j-1][0];
      const colors=[light,alloy,steel,c,c,slate,c,c,c,c,slate,c,c,seam,slate,c,c,c,slate];
      const cap=c===amber||c===snow||c===ink;
      b.surface(c,chord.length-1,1,(u,v,i)=>[
        ...point(mix(start,span,v),chord[i],k),cap?c:colors[i]
      ]);
      if(j>1&&!cap){
        b.surface(slate,chord.length-1,1,(u,v,i)=>point(start+.029*v,chord[i],k,.009));
      }
    }
  }
  const tip=stations.at(-1)[0];
  b.surface(slate,chord.length-1,1,(u,v,i)=>point(tip,chord[i],2*v-1));
  for(const t of [0,1])b.surface(seam,stations.length-1,1,(u,v,i)=>point(stations[i][0],t,2*v-1));
  return point;
}

function planes(b){
  const fin=foil(b,1,[[.7,8,19.4,0,.55],[3,12.3,19.8,0,.4,steel],
    [4.4,13.6,20.03,0,.34,gray],[6.78,15.84,20.43,0,.231,steel],
    [7.8,16.8,20.6,0,.18,steel],[8.22,17.2,20.68,0,.16,snow],
    [8.96,17.9,20.82,0,.12,amber],[9.2,18.1,20.89,0,.09,ink]],true);
  for(const s of sides){
    // Tail code is plotted in aircraft coordinates to read from both sides.
    function stencil(y,z,h,w,c){
      b.surface(c,3,4,(u,v)=>{
        const a=y+h*v;
        const front=13.6+.941*(a-4.4),back=20.03+.168*(a-4.4);
        return fin(a,(z+w*u-front)/(back-front),s,.015);
      });
    }
    for(const [i,code] of ['0','7'].entries()){
      const z=16.53+.948*(s<0?i:1-i);
      stencil(6.24,z,.18,.754,seam);
      if(code==='0'){
        stencil(5.11,z,.18,.754,seam);
        for(const d of [0,.585])stencil(5.29,z+d,.95,.169,seam);
      }else stencil(5.11,z+(s<0 ? .585 : 0),.95,.169,seam);
    }
    for(let i=0;i<5;i++)stencil(4.66,16.56+i*.214,.196,.137,slate);
    const wing=foil(b,s,[[1,-7.3,4,1,.84],[3.45,-5.28,4.92,1,.699,steel],
      [5,-4,5.5,1,.61,gray],[6.85,-2.68,6.16,.897,.558,steel],
      [8.2,-1.71,6.65,.82,.519,gray],[10.4,-.14,7.43,.7,.456,steel],
      [12,1,8,.61,.41,gray],[14.3,2.64,8.72,.455,.361,steel],
      [16.4,4.14,9.38,.313,.317,gray],[18.6,5.7,10.06,.165,.27,steel],
      [20,6.7,10.5,.07,.24,gray],[21.52,7.78,10.97,-.104,.194,steel],
      [23,8.84,11.43,-.28,.15,gray],[23.6,9.27,11.64,-.35,.14,amber],
      [24.6,10,11.96,-.46,.085,slate]]);
    foil(b,s,[[.64,12.2,18,1.95,.34],[3,13.77,18.63,2.222,.274,gray],
      [5.67,15.55,19.34,2.53,.196,steel],[7.4,16.7,19.8,2.73,.15,gray],
      [8.8,17.63,20.17,2.89,.11,steel],[9.5,18.1,20.36,3,.08,slate]]);
    for(const [span,y,z] of [[6.85,-1.66,-4.5],[14.3,-2.04,.9]]){
      b.wing(s,[[y+.5,z+.7,z+4.7,span,.16],[y+1.23,z+1.17,z+5.2,span,.19],
        [y+1.36,z+1.29,z+5.28,span,.167],[y+2.22,z+2.14,z+6.02,span,.11],
        [y+2.65,z+2.5,z+6.2,span,.19]],[slate,alloy,steel,slate],true);
      nacelle(b,s*span,y,z);
    }
    for(const span of [5,8.2,10.4,12,16.4,18.6,20]){
      const [x,y,z]=wing(span,.83,-1);
      b.hull(slate,x,[[z-1.78,y-.082,.044,.098],[z-.86,y-.045,.167,.207,1,steel],
        [z,y-.075,.184,.199],[z+.07,y-.071,.166,.178,1,seam],
        [z+.16,y-.07,.169,.179,1,gray],[z+.89,y-.039,.116,.115],
        [z+1.47,y,.013,.02]],12);
    }
    // Walkway boundary and segmented no-step markings along the upper spar.
    // Recessed refuelling caps and slotted turn handles in the wet wing.
    for(const span of [4.18,7.56,11.2,15.45,17.52]){
      const chord=wing(span,1,1)[2]-wing(span,0,1)[2];
      b.surface(slate,12,4,(u,v,i,j)=>{
        const r=[.002,.132,.162,.188,.215][j];
        return [...wing(span+r*Math.cos(tau*u),.357+r*Math.sin(tau*u)/chord,1,.023),
          [gray,steel,ink,alloy,slate][j]];
      });
      b.surface(seam,1,1,(u,v)=>wing(span-.098+.196*u,.357+.047*(v-.5)/chord,1,.034));
    }
    // Independent lift dump panels with exposed hinge straps at the front spar.
    const tracks=[5,8.2,10.4,12,16.4,18.6,20];
    for(let i=1;i<tracks.length;i++){
      const a=tracks[i-1]+.09,d=tracks[i]-.09-a;
      b.surface(seam,4,4,(u,v,j,k)=>{
        const end=j===0||j===4||k===0||k===4;
        const x=[0,.052,d/2,d-.052,d][j],t=[.567,.581,.646,.712,.726][k];
        return [...wing(a+x,t,1,end?.014:.038),end?seam:i%2?gray:steel];
      });
      for(const offset of [.16,d-.34]){
        b.surface(alloy,2,2,(u,v,j,k)=>[...wing(a+offset+.18*u,.536+.068*v,1,.046),
          k===1?ink:j===1?light:slate]);
      }
    }
    for(const t of [.222,.489]){
      b.surface(light,20,1,(u,v)=>wing(2.14+10.5*u,t+.006*v,1,.021));
    }
    for(let j=0;j<14;j++)b.surface(slate,2,1,(u,v)=>wing(3.2+j*1.32+.61*u,.652+.012*v,1,.015));
    b.hull(slate,s*24.47,[[9.82,-.45,.02,.02],[10.16,-.45,.14,.14,1,alloy],
      [11.6,-.45,.121,.12],[12.2,-.45,.04,.048]],12);
  }
}

// The port outboard nacelle fails first. Keep the original vertex paint and
// profile for tape rewind and pooled crew changes. LODs share these attributes.
function engineDamage(mesh){
  const {position:p,color:c}=mesh.geometry.attributes;
  let level=0,rest=[];
  return hits=>{
    if(hits===level)return;
    for(const [i,x,y,z,r,g,b] of rest){
      p.setXYZ(i,x,y,z);
      c.setXYZ(i,r,g,b);
    }
    rest=[];
    level=hits;
    if(hits)for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const outer=x<-10;
      if(!outer&&hits<2)continue;
      const dx=x+(outer?14.3:6.85),dy=y+(outer?2.04:1.66),d=z-(outer?.9:-4.5);
      if(Math.abs(dx)>1.18||dy>1.18||d<0||d>5.62)continue;
      rest.push([i,x,y,z,c.getX(i),c.getY(i),c.getZ(i)]);
      // Crease the cowling, splay the exhaust petals and char the fan disk.
      const buckle=Math.max(0,1-Math.abs(d-2.4)/1.8)*Math.max(0,-dx);
      const flare=Math.max(0,d-4.89)*(.14+.22*Math.sin(8*Math.atan2(dy,dx)));
      const sag=.09*d*Math.min(1,Math.max(0,1.15-dy));
      p.setXYZ(i,x+.36*buckle+dx*flare,y-sag+dy*flare,z-.15*buckle);
      const soot=.11+.18*Math.max(0,1-d/4);
      c.setXYZ(i,c.getX(i)*soot+.022*buckle,c.getY(i)*soot,c.getZ(i)*soot*.86);
    }
    p.needsUpdate=c.needsUpdate=true;
  };
}

export function bomber(){
  const b=metalwork();
  fuselage(b);
  planes(b);
  const group=new T.Group();
  group.add(b.finish('Long range escort · four engines'));
  const damage=engineDamage(group.children[0]);
  // Keep the silent aircraft dark even when the camera changes.
  const lamps=new T.Group();
  for(const [x,y,z,color] of [[-24.56,-.45,11,0xff3020],[24.56,-.45,11,0x17ff85],[0,9.2,20.5,0xffffff]]){
    const lamp=new T.Mesh(new T.SphereGeometry(.25,8,5),new T.MeshBasicMaterial({color,toneMapped:false}));
    lamp.position.set(x,y,z);
    lamps.add(lamp);
  }
  group.add(lamps);
  group.userData.animate=(time,actor,f,story)=>{
    const battle=story?.battle;
    damage(battle?.escort===actor?battle.escortHits||0:actor.damaged?1:0);
    lamps.visible=!actor.dark&&actor.label!=='Two';
    // Keep navigation lights readable from the join point at night.
    const range=f.pos?.distanceTo(actor.pos)??0;
    const size=Math.max(1,Math.min(9,range/325));
    for(const lamp of lamps.children)lamp.scale.setScalar(size);
    lamps.children[2].visible=time%1.25<.16;
  };
  return group;
}

export {interceptor} from './mission-interceptor.js';
