// Original uncrewed range target, training rockets and their visual effects.
// Positions and guidance come from the mission. This module consumes poses.
import * as T from './three.module.js';
import {PressedMetal} from './mission-finish.js';
import {guidedModel,podRocket} from './stores.js';
import {damageScale} from './payload.js';
import {droneScale} from './contact.js';
import {airborne} from './airborne.js';
import {waterImpacts} from './water-impact.js';
import {novaEffects} from './nova-effects.js';
import {gearY} from './airfields.js';

const tau=Math.PI*2,side=[-1,1];
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=x=>Math.min(1,Math.max(0,x));
const mix=(a,b,t)=>a+(b-a)*t;
const fade=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const spow=(x,k)=>Math.sign(x)*Math.abs(x)**k;
const seeded=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const drag=(t,k)=>(1-Math.exp(-k*t))/k;
function recordedBurst(m){
  return m.impacts?.some(hit=>Math.abs(hit.time-m.burstTime)<.1&&hit.pos.distanceToSquared(m.burst)<4);
}
// In the forward cockpit the airframe stays hidden. The same close camera
// can still draw a passing missile without changing the world depth range.
export const inboundLayer=2;

// All surfaces of one vehicle share a batch, with local paint and markings.
export function metalwork(){
  const p=[],c=[],idx=[],color=new T.Color();
  function surface(paint,n,m,fn){
    const first=p.length/3;
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const [x,y,z,tint=paint]=fn(i/n,j/m,i,j);
      p.push(x,y,z);color.set(tint);c.push(color.r,color.g,color.b);
      if(i&&j){
        const k=first+j*(n+1)+i;
        idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1);
      }
    }
  }
  function panel(col,a,b,c,d){
    const points=[a,b,d,c];
    surface(col,1,1,(u,v)=>points[2*v+u]);
  }
  // Cross sections run down the longitudinal axis, with a ratio for the
  // flat-sided intakes. The outboard engines have independent centre lines.
  function hull(col,x,sections,n=16){
    surface(col,n,sections.length-1,(u,v,i,j)=>{
      const [z,y,w,h,k=1,tint=col,shift=0]=sections[j];
      return [x+shift+w*spow(Math.sin(tau*u),k),y+h*spow(Math.cos(tau*u),k),z,tint];
    });
  }
  function tube(col,x,y,z,l,r,r2=r,n=12){
    hull(col,x,[[z,y,r,r],[z+l,y,r2,r2]],n);
  }
  function disk(col,x,y,z,r,n=14){
    surface(col,n,1,(u,v)=>[x+r*v*Math.cos(tau*u),y+r*v*Math.sin(tau*u),z]);
  }
  // Airfoil stations store span, two chord limits, camber and half depth.
  function wing(s,sections,paint,vertical=false,cant=0){
    function point(j,t,k){
      const [q,a,b,y,w]=sections[j];
      const h=w*(.046+Math.sin(Math.PI*t)**.62)*k;
      return vertical?[s*(y+cant*q+h),q,mix(a,b,t)]:[s*q,y+h,mix(a,b,t)];
    }
    for(let j=0;j<sections.length-1;j++){
      const col=paint[j];
      for(const k of side)surface(col,8,1,(u,v)=>{
        const t=.5-.5*Math.cos(Math.PI*u);
        return [...point(j+v,t,k),u===0&&col!==red?0x929ca5:col];
      });
      for(const t of [0,1])panel(black,point(j,t,1),point(j+1,t,1),point(j+1,t,-1),point(j,t,-1));
    }
    for(const j of [0,sections.length-1])surface(paint[0],8,1,(u,v)=>point(j,.5-.5*Math.cos(Math.PI*u),2*v-1));
  }
  function finish(name){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(c,3));
    g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
    const mat=new PressedMetal({vertexColors:true,metalness:.325,roughness:.42,side:T.DoubleSide});
    const mesh=new T.Mesh(g,mat);mesh.name=name;
    return mesh;
  }
  return {surface,panel,hull,tube,disk,wing,finish,get count(){return idx.length}};
}

const black=0x11161c,graphite=0x303b47,steel=0x64717c,red=0xe23824,ivory=0xe7e0c8;
function drone(){
  const batch=metalwork();
  const {hull,surface,panel,finish}=batch;
  // Keep the large fittings first in one auxiliary index buffer. The scope
  // can resolve these, but the fasteners and joint hardware need a flyby.
  const trim=metalwork(),small=[];
  const lip=0x9aa7af,gasket=0x1b252d,alloy=0x53616e,amber=0xf2bd58;
  // A local chart maps a recessed fixture onto a curved skin. Profiles run
  // from the gasket, across the rolled lip, to the inset face or lens.
  function bezel(point,profile,n=20,shape=1){
    trim.surface(steel,n,profile.length-1,(u,v,i,j)=>{
      const [r,h,c]=profile[j];
      return [...point(r*spow(Math.cos(tau*u),shape),r*spow(Math.sin(tau*u),shape),h),c];
    });
  }
  function fastener(point,x,y,rx,ry,h){
    bezel((a,b,lift)=>point(x+a*rx,y+b*ry,h+lift),
      [[1,0,gasket],[.73,.005,steel],[.49,.006,lip],[.07,.005,graphite]],8);
  }
  function hatch(point,col,wide=false){
    bezel(point,[[1,0,black],[.96,.006,gasket],[.92,.013,steel],[.84,.013,col],
      [.8,.009,col],[.01,.009,col]],24,.36);
    small.push(()=>{
      for(const i of side)for(const j of side)fastener(point,i*.7,j*.7,wide?.038:.071,.075,.011);
      for(const i of side){
        trim.surface(gasket,3,3,(u,v,a,b)=>[
          ...point((u-.5)*(wide?.22:.43),i*.535+.138*(v-.5),.013),
          a===0||a===3||b===0||b===3?black:lip
        ]);
      }
    });
  }
  // Interleaved heat shield and lift-off grille, with the leading edge of
  // each blade catching light and the trailing edge falling into the slot.
  function grille(point,count){
    bezel(point,[[1,.002,gasket],[.965,.011,steel],[.89,.012,alloy],
      [.86,.004,black],[.001,.004,black]],24,.28);
    for(let i=0;i<count;i++){
      trim.surface(graphite,3,4,(u,v,k,j)=>{
        const lift=[.008,.021,.044,.006][k]*Math.min(1,j,4-j);
        return [...point(.826*(2*(i+.04+.73*u)/count-1),1.65*(v-.5),.007+lift),
          j===0||j===4?gasket:[graphite,steel,lip,black][k]];
      });
    }
  }
  // A common skin for wings, rudders and stabilators. Each station defines
  // span, leading and trailing edges, centreline and half depth.
  function foil(s,stations,colors,fin=false){
    const chord=[0,.014,.046,.11,.158,.166,.26,.39,.54,.675,.74,.748,.761,.774,.87,.974,1];
    function at(q){
      let i=1;
      while(i<stations.length-1&&stations[i][0]<q)i++;
      const a=stations[i-1],b=stations[i],f=(q-a[0])/(b[0]-a[0]);
      return a.map((x,k)=>mix(x,b[k],f));
    }
    function pt(q,t,k,lift=0){
      const [,a,b,y,w]=at(q);
      const r=t>=.748&&t<=.761?.79:1;
      const h=k*(w*(.055+Math.sin(Math.PI*t)**.62)*r+lift);
      return fin?[s*(y+.488*q+h),q,mix(a,b,t)]:[s*q,y+h,mix(a,b,t)];
    }
    for(let j=0;j<colors.length;j++){
      const q=stations[j][0],end=stations[j+1][0],col=colors[j],stripe=col===red||col===ivory;
      const seam=j>0&&end-q>.4;
      const spans=seam?[q,q+.016,q+.031,end]:[q,end];
      for(const k of side){
        surface(col,chord.length-1,spans.length-1,(u,v,i,h)=>{
          const paint=i===0?0x929ca3:i===4||i===11||i===12?black:
            seam&&h===1?0x1c2733:stripe?col:i<=2?steel:i<4?0x485563:
            i>=13?(j%2?0x242e39:0x364352):col;
          return [...pt(spans[h],chord[i],k),paint];
        });
      }
      for(const t of [0,1])panel(black,pt(q,t,1),pt(end,t,1),pt(end,t,-1),pt(q,t,-1));
    }
    for(const [q] of [stations[0],stations.at(-1)]){
      surface(steel,chord.length-1,1,(u,v,i)=>pt(q,chord[i],2*v-1));
    }
    // Trim and markings follow the airfoil, including its twist.
    function strip(color,k,q,end,t0,t1,t2=t0,t3=t1,lift=.009){
      surface(color,3,3,(u,v)=>pt(mix(q,end,v),mix(mix(t0,t2,v),mix(t1,t3,v),u),k,lift));
    }
    function hinge(q,k,w=.042){
      const span=[q-w,q-w*.66,q+w*.66,q+w],ts=[.659,.717,.798,.897];
      surface(steel,3,3,(u,v,i,j)=>[
        ...pt(span[i],ts[j],k,(i===0||i===3)?.003:[.005,.035,.022,.004][j]),
        i===0||i===3?black:j===1?0x647383:graphite
      ]);
    }
    // Tie each moving surface back to the spar with a forked fairing,
    // a sliding actuator rod, and retaining plates along the hinge line.
    function servo(q,k,width){
      const pivot=(x,t,h)=>pt(q+x*width,t,k,h);
      const fairing=[[.536,.23,.002],[.577,.77,.033],[.671,1,.073],
        [.696,.95,.074],[.706,.93,.066],[.708,.81,.002]];
      trim.surface(alloy,10,fairing.length-1,(u,v,i,j)=>{
        const [t,w,h]=fairing[j];
        return [...pivot(w*Math.cos(Math.PI*u),t,.004+h*Math.sin(Math.PI*u)),
          j===3?steel:j>=4||!i||i===10?gasket:alloy];
      });
      small.push(()=>{
        for(const a of side){
          trim.surface(steel,4,4,(u,v,i,j)=>{
            const t=[.691,.714,.762,.781,.836][j];
            return [...pivot(a*(.48+.32*u),t,.004+Math.sin(Math.PI*u)*[.035,.05,.061,.034,0][j]),
              !i||i===4?gasket:j===2?lip:alloy];
          });
          fastener(pivot,a*.824,.65,.123,.004,.04);
        }
        trim.surface(steel,10,5,(u,v,i,j)=>[
          ...pivot(Math.cos(tau*u)*[.32,.32,.19,.19,.32,.32][j],
            [.698,.729,.731,.806,.808,.841][j],
            .051-.035*v+.013*Math.sin(tau*u)),
          [alloy,gasket,lip,lip,gasket,steel][j]
        ]);
      });
    }
    const cover=(k,q,t,w,h)=>(x,y,lift)=>pt(q+w*x,t+h*y,k,.011+lift);
    // Spanwise tracks follow the existing skin between the two hinge cuts.
    const inlay=(color,k,a,b,t,w,h=.011)=>trim.surface(color,6,1,(u,v)=>
      pt(mix(a,b,u),t+(v-.5)*w,k,h));
    if(fin){
      for(const q of [.55,1.38,2.244])hinge(q,1);
      for(const k of side){
        // Separate trim tab, inset hinge and two exposed mounting straps.
        strip(black,k,1.05,1.64,.855,.992);
        strip(steel,k,1.08,1.61,.865,.992,.865,.992,.015);
        for(const q of [1.13,1.5])strip(0x88949b,k,q,q+.055,.832,.895,.832,.895,.022);
        strip(red,k,.55,1.67,.199,.293,.302,.445);
        strip(red,k,1.67,2.38,.302,.445,.393,.568);
        strip(ivory,k,.63,1.6,.33,.369,.467,.518);
      }
      // Stencilled 07 on the outboard face of each fin.
      const mark=(lo,hi,a,b,c=a,d=b)=>strip(0xd3d5cb,1,lo,hi,...(s<0?[a,b,c,d]:[1.2-b,1.2-a,1.2-d,1.2-c]));
      mark(1.8,2.17,.5,.522);mark(1.8,2.17,.561,.583);
      for(const y of [1.8,2.115])mark(y,y+.055,.522,.561);
      mark(2.115,2.17,.611,.696);mark(1.8,2.115,.625,.648,.672,.696);
      // Dielectric tip, rudder service hatch and a segmented formation
      // light on the outboard face below the serial.
      for(const k of side){
        hatch(cover(k,.725,.481,.26,.069),0x384857);
        grille(cover(k,1.067,.647,.285,.046),7);
        inlay(gasket,k,2.59,3.067,.285,.081);
        inlay(0xf48b44,k,2.625,3.037,.285,.039,.017);
      }
      hatch(cover(1,2.823,.902,.16,.062),0x682620);
      inlay(black,1,1.465,1.708,.576,.201);
      for(let i=0;i<5;i++)inlay(0xb7c8ad,1,1.491,1.673,.507+.034*i,.027,.018);
      for(const q of [.55,1.38,2.244])servo(q,-1,.072);
    }else if(stations.length>5){
      for(const q of [2.47,3.72,5.49,6.68,7.28])hinge(q,-1,.058);
      // Recessed fuel caps. Convert the circular perimeter back to local
      // chord coordinates to compensate for both sweep and taper.
      for(const q of [3.06,4.58]){
        const [,front,back]=at(q),center=mix(front,back,.414);
        const cap=[[.178,.006,black],[.157,.017,steel],[.133,.022,0x9ca5a8],
          [.12,.012,black],[.108,.016,graphite],[.004,.016,graphite]];
        surface(steel,16,cap.length-1,(u,v,i,j)=>{
          const [r,h,col]=cap[j],span=q+r*Math.cos(tau*u),[,a,b]=at(span);
          return [...pt(span,(center+r*Math.sin(tau*u)-a)/(b-a),1,h),col];
        });
        panel(ivory,...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([dx,dz])=>{
          const span=q+.066*dx,[,a,b]=at(span);
          return pt(span,(center+.017*dz-a)/(b-a),1,.022);
        }));
      }
      // Flap track fairings straddle the recessed hinge on the underside.
      for(const q of [3.14,4.71]){
        const stations=[[.535,.01,.002],[.605,.086,.076],[.721,.102,.113],
          [.752,.099,.111],[.764,.095,.107],[.836,.076,.079],[.956,.008,.001]];
        surface(graphite,8,stations.length-1,(u,v,i,j)=>{
          const [t,w,h]=stations[j],angle=Math.PI*u;
          return [...pt(q+w*Math.cos(angle),t,-1,h*Math.sin(angle)-.004),
            j===3?black:i===4?steel:j<3?0x495965:graphite];
        });
      }
      for(const k of side){
        // Squared service doors and a pair of dark slat joints. Tiny
        // sacrificial strips stop short of the red wingtip panels.
        for(const [a,b] of [[2.16,3.39],[3.45,5.716],[6.454,7.418]]){
          inlay(gasket,k,a,b,.105,.008);
          inlay(steel,k,a,b,.112,.004);
          inlay(gasket,k,a,b,.705,.006);
        }
        for(const [q,w] of [[4.218,.29],[5.147,.214],[5.743,.121],[6.964,.171]]){
          hatch(cover(k,q,.86,w,.059),k<0?0x374553:0x3c4957,true);
        }
        grille(cover(k,2.575,.375,.211,.044),9);
        hatch(cover(k,5.48,.419,.196,.064),alloy);
        hatch(cover(k,6.56,.432,.267,.095),0x80271f);
        // A contrasting walkway around the inboard wing with breakaway
        // corners and a directional row of caution chevrons.
        if(k>0){
          for(const t of [.432,.672])inlay(0x9ba3a6,k,2.317,5.278,t,.008);
          for(const q of [2.317,5.278]){
            trim.surface(0x9ba3a6,1,5,(u,v)=>pt(q+.018*u,.428+.248*v,k,.014));
          }
          for(let i=0;i<3;i++)for(const a of side)trim.surface(amber,2,2,(u,v)=>
            pt(3.328+a*.153*v,.634-.045*i-.032*v+.013*u,k,.017));
        }
        small.push(()=>{
          // Segmented leading-edge shoes and their countersunk screws.
          for(const q of [2.437,3.15,3.862,4.575,5.288,5.81,6.272,6.915,7.33]){
            const shoe=cover(k,q,.094,.024,.059);
            trim.surface(gasket,2,5,(u,v)=>shoe(2*u-1,2*v-1,.001));
            for(const t of [-.65,.57])fastener(shoe,0,t,.66,.072,.004);
          }
          for(const q of [2.53,3.86,4.81]){
            const rim=cover(k,q+.195,.5545,.195,.0855);
            for(const a of side)for(const b of side)fastener(rim,a*.756,b*.805,.066,.037,.008);
          }
          if(k===1)for(const q of [3.06,4.58]){
            const [,a,b]=at(q),z=mix(a,b,.414);
            const cap=(x,y,h)=>{
              const [,front,back]=at(q+x);
              return pt(q+x,(z+y-front)/(back-front),k,h+.022);
            };
            for(let i=0;i<8;i++)fastener(cap,.142*Math.cos(tau*i/8),.142*Math.sin(tau*i/8),.011,.011,0);
          }
        });
        strip(red,k,2.25,3.4,.231,.278,.328,.392);
        strip(red,k,3.4,5.66,.328,.392,.212,.279);
        strip(ivory,k,5.82,5.913,.219,.612);
        // Inspection covers with a recessed perimeter and paired catches.
        for(const q of [2.53,3.86,4.81]){
          strip(black,k,q,q+.39,.469,.64);
          strip(0x465564,k,q+.018,q+.372,.476,.633,.476,.633,.015);
          for(const d of [.06,.292])strip(steel,k,q+d,q+d+.043,.493,.513,.493,.513,.022);
        }
      }
      for(const q of [2.47,3.72,5.49,6.68,7.28])servo(q,1,.084);
    }else{
      for(const q of [2.22,2.95,3.55]){
        hinge(q,-1);servo(q,1,.073);
      }
      for(const k of side){
        hatch(cover(k,2.503,.341,.311,.108),0x384655);
        hatch(cover(k,3.538,.387,.146,.121),0x722822);
        inlay(gasket,k,2.021,3.295,.63,.014);
        inlay(steel,k,2.027,3.289,.644,.007);
      }
    }
  }
  // Recess the skin at each frame. The same interpolated section is used
  // for the inspection plates, so they stay flush around the chines.
  function skin(base,x,sections,n,frames){
    const cuts=sections.map(([z])=>[z,0]);
    for(const z of frames)cuts.push([z-.027,1],[z-.009,2],[z+.009,2],[z+.025,0]);
    cuts.sort((a,b)=>a[0]-b[0]);
    function sample(z,u,lift){
      let i=1;
      while(i<sections.length-1&&sections[i][0]<z)i++;
      const a=sections[i-1],b=sections[i],f=(z-a[0])/(b[0]-a[0]);
      const blend=(k,d=0)=>mix(a[k]??d,b[k]??d,f),p=blend(4,1);
      return [x+blend(6)+(blend(2)+lift)*spow(Math.sin(tau*u),p),
        blend(1)+(blend(3)+lift)*spow(Math.cos(tau*u),p),z,f<.5?a[5]??base:b[5]??base];
    }
    surface(base,n,cuts.length-1,(u,v,i,j)=>{
      const [z,edge]=cuts[j],k=Math.min(i,n-i);
      const pt=sample(z,u,edge===2?-.006:0);
      if(edge===2)pt[3]=0x171f28;
      else if(edge===1)pt[3]=0x535e69;
      else if(k===n*.125||k===n*.375)pt[3]=0x232b33;
      else if(k>n*.375)pt[3]=0x46515b;
      else if(k<n*.125&&z>-.6)pt[3]=0x424d58;
      return pt;
    });
    for(const s of x?[Math.sign(x)]:side){
      const patch=(z,u,w,r)=>(a,b,h)=>sample(z+w*a,s*(u+r*b),.01+h).slice(0,3);
      if(!x){
        // A pair of flush tracking cameras in the radome, looking out
        // through blue glass set behind a stepped black retaining ring.
        const window=patch(-6.077,.222,.185,.057);
        bezel(window,[[1,.001,gasket],[.943,.017,steel],[.867,.019,lip],[.816,.014,black],
          [.694,.01,black],[.65,.017,0x296576],[.53,.024,0x123845],[.43,.031,0x0b1926],
          [.23,.035,0x1f4454],[.002,.036,black]],32);
        bezel((a,b,h)=>window(a*.102-.32,b*.142-.298,h+.031),[[1,0,0x326774],[.1,.004,0xa6d3d5]],10);
        hatch(patch(-4.008,.19,.281,.044),0x465462);
        grille(patch(-3.07,.143,.328,.031),6);
        hatch(patch(-1.632,.068,.367,.027),alloy);
        // Match the spine bays and overlapping exhaust slats on the belly.
        for(const t of [.061,.447]){
          hatch(patch(-.234,t,.484,.032),0x36424d,true);
          hatch(patch(1.379,t,.581,.036),0x3c4954,true);
          grille(patch(2.919,t,.509,.031),8);
          hatch(patch(4.189,t,.317,.038),0x485862);
        }
        const warning=patch(-4.807,.332,.238,.047);
        for(const [w,h,c] of [[1,.001,black],[.865,.003,amber],[.538,.006,graphite]]){
          trim.surface(c,5,3,(u,v)=>warning((2*u-1)*(.04+.96*v)*w,(v*1.5-1)*w,h));
        }
        small.push(()=>{
          for(const z of [-5.439,-4.455,-3.592])for(const t of [.167,.215,.263,.311,.359]){
            fastener(patch(z,t,.017,.004),0,0,1,1,0);
          }
          for(const z of [-1.019,.692,2.024,3.78]){
            for(const t of [.031,.063,.097,.404,.436,.468])fastener(patch(z,t,.019,.0027),0,0,1,1,0);
          }
        });
      }else{
        hatch(patch(-1.868,.139,.283,.043),0x384654);
        grille(patch(-.553,.097,.551,.037),10);
        hatch(patch(1.538,.094,.588,.032),0x36434f,true);
        hatch(patch(2.989,.064,.284,.038),alloy);
        grille(patch(4.203,.071,.274,.044),6);
        hatch(patch(-.511,.397,.486,.039),alloy,true);
        grille(patch(3.047,.375,.359,.041),7);
        hatch(patch(4.187,.334,.243,.046),0x363c43);
        small.push(()=>{
          for(const z of [-2.789,-1.373,.26,2.471,3.514,4.604]){
            for(const u of [.062,.095,.126,.344,.375,.406,.438]){
              fastener(patch(z,u,.019,.004),0,0,1,1,.002);
            }
          }
        });
      }
    }
    return (s,col,z,end,u,w,h,steps=6)=>{
      surface(col,steps,2,(a,b)=>{
        const pt=sample(mix(z,end,b),s*(u+(a-.5)*w),h);
        pt[3]=col;
        return pt;
      });
    };
  }
  const plate=skin(graphite,0,[
    [-7.39,-.14,.014,.014],[-7.14,-.12,.286,.18,.89,0x474e57],
    [-6.35,-.05,.57,.311,.825,0x343d47],[-5.78,-.033,.67,.381,.768,0x262e36],
    [-5.67,-.019,.707,.41,.761,0x70787e],[-5.13,.032,.77,.531,.72],
    [-3.65,.071,.985,.73,.65],[-2.474,.11,1.264,.817,.59],
    [-.719,.095,1.361,.82,.57],[1.657,.043,1.18,.71,.58],
    [3.455,.018,.979,.553,.65],[5.013,-.044,.686,.364,.76],
    [5.576,-.049,.337,.209,.723,0x4c5561],[5.71,-.051,.029,.052,.8,black]
  ],40,[-6.38,-5.79,-5.51,-4.39,-3.509,-2.13,-.85,.59,2.16,3.62,4.89,5.48]);
  for(const s of side){
    plate(s,black,-5.281,-4.57,.219,.109,.011);
    plate(s,0x485560,-5.25,-4.602,.219,.098,.016);
    for(const z of [-5.197,-4.742])plate(s,steel,z,z+.076,.251,.01,.023,2);
    plate(s,ivory,-5.11,-4.841,.213,.023,.024);
    plate(s,red,-5.111,-5.054,.213,.023,.028);
    // Flush gear door and safety markings under the nose.
    plate(s,black,-4.2,-3.61,.473,.048,.01);
    plate(s,0x515e6b,-4.17,-3.64,.473,.042,.018);
    plate(s,ivory,-4.045,-3.987,.47,.026,.024);
  }
  // Smoked sensor glass with a metal sill and transverse framing.
  const blister=[
    [-5.835,.263,.063,.053],[-5.51,.321,.282,.181],[-5.17,.397,.439,.255],
    [-4.635,.519,.524,.299],[-4.596,.527,.533,.305,steel],[-4.531,.54,.541,.305,graphite],
    [-4.498,.548,.541,.3],[-4.078,.59,.56,.318],[-3.55,.654,.536,.281],
    [-3.51,.664,.538,.281,steel],[-3.39,.675,.523,.255,graphite],[-3.36,.68,.507,.243],
    [-2.671,.724,.418,.215],[-2.357,.756,.319,.181,graphite],[-1.854,.77,.142,.074,graphite]
  ];
  surface(black,32,blister.length-1,(u,v,i,j)=>{
    const [z,y,w,h,col]=blister[j],k=Math.min(i,32-i);
    const tint=k>=9?graphite:k===8?steel:col??[0x365064,0x223648,0x152635,0x0d1823,
      0x152735,0x254657,0x182b38,0x0c151b][k];
    return [w*spow(Math.sin(tau*u),.86),y+h*spow(Math.cos(tau*u),.86),z,tint];
  });
  // Metal bows seat over the sensor glazing. The sill follows the glass
  // stations so the narrow strip stays tangent along the changing section.
  for(const s of side){
    const glass=(j,t,r)=>{
      const [z,y,w,h]=blister[j];
      return [s*(w+r)*spow(Math.sin(t),.86),y+(h+r)*spow(Math.cos(t),.86),z];
    };
    trim.surface(gasket,5,blister.length-1,(u,v,i,j)=>[
      ...glass(j,.604+.177*u,[.002,.012,.013,.018,.008,.003][i]),
      [black,gasket,lip,alloy,gasket,black][i]
    ]);
    for(const j of [4,9])trim.surface(steel,12,3,(u,v,i,k)=>{
      const a=glass(j,.785*u,.016),b=glass(j+1,.785*u,.016);
      return [...a.map((x,i)=>mix(x,b[i],v)),[black,steel,alloy,gasket][k]];
    });
  }
  plate(1,red,-5.733,-5.603,.5,1,.008,40);
  hull(0x212b33,0,[[-2.369,.84,.116,.059],[-.92,.855,.201,.124,.61],
    [-.36,.854,.206,.149,.58,steel],[-.294,.854,.211,.151,.58],
    [1.029,.801,.231,.188,.51],[2.46,.674,.21,.153,.56,0x435263],
    [3.31,.553,.166,.147,.63],[5.183,.245,.021,.054]],16);
  hull(graphite,0,[[.144,.945,.046,.058],[.52,1.051,.029,.171,.55,steel],
    [.626,1.051,.028,.171,.55],[.846,.951,.057,.048]],8);
  for(const s of side){
    // The cranked mainplane and high canted fins leave a recognizable
    // silhouette from the player's six-o'clock position even in a hard bank.
    foil(s,[
      [.615,-4.016,4.55,.03,.281],[2.038,-2.619,4.849,.043,.241],[3.42,-.974,4.309,.065,.171],
      [5.75,1.896,4.975,.244,.105],[6.083,2.29,5.071,.303,.093],
      [6.179,2.413,5.099,.318,.089],[6.422,2.709,5.161,.359,.078],
      [7.45,3.941,5.463,.545,.05],[7.748,4.3,5.539,.606,.033]
    ],[graphite,0x434f5b,0x303d4c,0x171f26,ivory,graphite,red,0x7d211c]);
    foil(s,[[1.891,3.205,5.12,-.104,.104],[2.01,3.799,6.703,-.145,.087],
      [3.307,5.301,6.895,-.284,.06],[3.944,6.008,6.942,-.334,.041]],
      [0x263340,graphite,red]);
    foil(s,[[.151,1.257,5.645,1.578,.116],[1.68,2.906,5.969,1.548,.082],
      [2.42,3.704,6.125,1.535,.061],[2.55,3.855,6.15,1.535,.054],
      [3.104,4.477,6.31,1.541,.039],[3.19,4.592,6.229,1.541,.021]],
      [0x2a3641,0x303945,ivory,red,0x802720],true);
    // Knife-edge intake, separate inset throat and twin burner cans.
    const x=s*1.374;
    const cowling=skin(0x384550,x,[
      [-3.024,-.232,.485,.303,.468,steel,-.245*s],[-2.352,-.186,.686,.434,.523,0x39434d,-.164*s],
      [-1.448,-.119,.74,.617,.606,0x323c47,-.074*s],[.409,-.04,.786,.701,.795],
      [2.647,-.029,.728,.697,.88,0x333d49],[4.157,-.038,.663,.613,.936,0x262d35],
      [4.829,-.056,.591,.581,1,0x525c65],[5.196,-.056,.568,.56,1,0x202933]
    ],32,[-2.875,-2.286,-1.28,.351,2.563,3.582,4.54]);
    cowling(s,black,-2.187,-1.405,.372,.124,.009);
    cowling(s,0x52616d,-2.151,-1.445,.372,.115,.017);
    for(const z of [-2.059,-1.9,-1.741])cowling(s,0x1b242e,z,z+.072,.37,.075,.024);
    cowling(s,black,.529,2.433,.408,.05,.011);
    cowling(s,0x52606e,.568,2.394,.408,.043,.019);
    for(const z of [.68,1.399,2.176])cowling(s,steel,z,z+.121,.416,.013,.027,2);
    cowling(s,red,3.73,3.863,.5,1,.009,32);
    // Rolled intake lip, shadowed diffuser, guide vanes and splitter.
    const intake=x-.245*s;
    hull(steel,intake,[
      [-2.984,-.232,.499,.312,.47,graphite],[-3.024,-.232,.485,.303,.468],
      [-3.051,-.232,.468,.286,.468,0x99a2a6],[-3.043,-.232,.435,.258,.468,0x45515b],
      [-2.962,-.232,.419,.249,.48,0x222b33],[-2.69,-.234,.377,.212,.58,black],
      [-2.62,-.234,.001,.001,1,0x070a0f]
    ],32);
    for(let i=-2;i<=2;i++){
      const a=intake+i*.137;
      hull(graphite,a,[[-2.975,-.232,.009,.244,.4,steel],[-2.927,-.232,.016,.255,.5],
        [-2.675,-.232,.011,.227,.5,black]],8);
    }
    // Swept first-stage blades catch light behind the fixed guide vanes.
    small.push(()=>{
      trim.hull(steel,intake,[[-2.841,-.232,.003,.003,1,lip],
        [-2.804,-.232,.069,.067],[-2.694,-.232,.084,.083,1,graphite]],20);
      for(let i=0;i<18;i++)trim.surface(alloy,3,3,(u,v,j)=>{
        const t=tau*(i+.86*u+.95*v*v)/18,r=.072+.132*v;
        return [intake+r*Math.sin(t),-.232+r*Math.cos(t),-2.712-.048*u+.014*v,
          [black,graphite,steel,0x29323b][j]];
      });
    });
    // Shallow louvres inset into the dorsal service panel.
    const deck=z=>.661+.0031*(z-.409);
    const deckPt=(u,z,h)=>[x+u,deck(z)-.32*u*u+h,z];
    function cover(col,w,a,b,h){
      surface(col,6,1,(u,v)=>deckPt((2*u-1)*w,mix(a,b,v),h));
    }
    cover(graphite,.245,.74,2.327,.012);
    cover(black,.208,.79,2.278,.018);
    for(let j=0;j<8;j++){
      const z=.827+j*.18;
      surface(graphite,6,3,(u,v,i,r)=>[
        ...deckPt((2*u-1)*.201,z+[0,.041,.119,.122][r],.021+([0,.024,.053,.001][r])*Math.min(1,i,6-i)),
        [0x232e39,0x485564,0x7b8792,black][r]
      ]);
    }
    // Segmented titanium shroud and overlapping variable nozzle leaves.
    // Each petal carries a raised actuator rail and a heat-darkened lip.
    function polar(t,r,z){return [x+r*Math.sin(t*tau),-.057+r*Math.cos(t*tau),z]}
    function ring(profile,n=48){
      surface(steel,n,profile.length-1,(t,v,i,j)=>{
        const [z,r,color]=profile[j];
        return [...polar(t,r,z),color];
      });
    }
    ring([[4.783,.578,black],[4.821,.605,steel],[4.874,.606,0x92979b],
      [4.89,.599,black],[5.045,.589,0x58616b],[5.066,.594,0x969999],
      [5.097,.592,0x626771],[5.114,.578,black],[5.233,.574,0x363940],
      [5.77,.467,0x282429],[5.894,.451,0x4a4441],[5.896,.43,0x938379],
      [5.82,.429,0x584d49],[5.72,.407,0x231f22],[5.55,.39,0x382d2b],
      [5.421,.376,black],[5.419,.001,black]]);
    for(let j=0;j<16;j++){
      const leaf=(u,r,z)=>polar((j+u)/16,r,z);
      // Layered shroud band clamps, recessed pivot bearings, and a
      // ribbed ceramic liner just inside the hot lip of the nozzle.
      trim.surface(alloy,5,4,(u,v,i,k)=>[
        ...leaf(.047+.906*u,[.603,.611,.607,.601,.595][k],
          [4.873,4.901,4.931,5.013,5.042][k]),
        i===0||i===5?gasket:[steel,0x999690,j%2?0x726c64:0x646067,0x514f55,black][k]
      ]);
      small.push(()=>{
        trim.surface(graphite,6,5,(u,v,i,k)=>[
          ...leaf(.01+.98*u,[.378,.383,.392,.401,.418,.424][k]-(i===1||i===5?.009:0),
            [5.532,5.611,5.632,5.723,5.817,5.889][k]),
          !i||i===6?black:[0x36282a,0x80675c,0x392f31,0x514340,0x756055,0xb09a89][k]
        ]);
        const bearing=(a,b,h)=>leaf(.5+a*.199,.631+h,5.219+b*.046);
        bezel(bearing,[[1,-.012,graphite],[.91,.002,steel],[.75,.006,lip],
          [.61,.002,black],[.45,.006,alloy],[.01,.008,steel]],12);
        for(const k of side){
          fastener((a,b,h)=>leaf(.5+.31*k+.072*a,.604+h,4.95+.016*b),0,0,1,1,.003);
          // Heat scales lap over the edge of the next leaf.
          trim.surface(steel,2,4,(u,v,i,t)=>[
            ...leaf(.5+k*(.324+.157*u),[.594,.583,.531,.502,.477][t]+(i===1?.008:0),
              [5.277,5.363,5.614,5.748,5.867][t]),
            [0x484248,0x948172,0x302a2c][i]
          ]);
        }
      });
      surface(steel,4,5,(u,v,i,h)=>{
        const edge=i===0||i===4;
        const r=[.58,.597,.591,.499,.478,.452][h]-(edge?.01:0);
        const z=[5.136,5.197,5.267,5.754,5.895,5.916][h]-(edge?.024:0);
        return [...leaf(.026+.948*u,r,z),edge?0x292a30:
          [0x515660,0x999b97,0x646677,j%2?0x836e5d:0x776b62,0x433d41,0xaca69c][h]];
      });
      surface(steel,3,4,(u,v,i,h)=>{
        const r=[.597,.614,.594,.529,.489][h]+(i===1||i===2?.016:-.009);
        return [...leaf(.387+u*.226,r,[5.056,5.207,5.326,5.627,5.79][h]),i===1||i===2?0x918d86:graphite];
      });
      // Flameholder vanes remain visible when the drone shuts down.
      panel(0x565052,leaf(.12,.098,5.44),leaf(.43,.091,5.45),leaf(.97,.38,5.46),leaf(.23,.38,5.437));
    }
    ring([[5.43,.147,black],[5.469,.119,steel],[5.472,.082,graphite],[5.483,.001,black]],24);
    // Faired wingtip lights line up with the smoke and flash emitters.
    hull(graphite,7.643*s,[[4.24,.592,.003,.003],[4.308,.592,.041,.041,1,steel],
      [4.54,.592,.065,.065],[5.246,.592,.062,.062],[5.309,.592,.068,.068,1,steel],
      [5.36,.592,.068,.068,1,black],[5.427,.592,.068,.068,1,red],
      [5.521,.592,.052,.052,1,0xff622a],[5.545,.592,.001,.001,1,0xffb675]],12);
  }
  // Put the hot cores last in the same index buffer. Shutdown can then
  // expose the dark nozzle throats without another material or draw.
  const coldCount=batch.count;
  for(const s of side){
    surface(red,32,5,(u,v,i,j)=>{
      const r=[.001,.113,.182,.245,.311,.358][j];
      const tint=[0xfff0bb,0xffce84,0xff9832,i%2?0xffad49:0xf55421,0xf45720,0x892619][j];
      return [s*1.374+r*Math.cos(tau*u),-.057+r*Math.sin(tau*u),5.513-v*.026,tint];
    });
  }
  const target=finish('Kestrel range drone'),scopeCount=trim.count;
  target.userData.coldCount=coldCount;
  for(const add of small)add();
  const detail=trim.finish('Kestrel service panels and fittings');
  return {target,detail,scopeCount};
}

// One retractable assembly for the two main wheels and the nose wheel.
// The service controller positions the jet's origin gearY above the deck.
function undercarriage(){
  const {surface,finish}=metalwork();
  function link(a,b,r,col){
    const axis=V().subVectors(b,a).normalize();
    const across=V().crossVectors(axis,V(0,0,1)).normalize().multiplyScalar(r);
    const along=V().crossVectors(axis,across);
    surface(col,7,1,(u,v)=>V().copy(v?b:a)
      .addScaledVector(across,Math.cos(u*tau)).addScaledVector(along,Math.sin(u*tau)).toArray());
  }
  for(const s of [-1,0,1]){
    const radius=s?.34:.25,x=s*1.48,z=s?1.3:-3.57,y=radius-gearY;
    const profile=[[-.38,0,graphite],[-.38,.44,steel],[-.29,.53,black],[-.32,.8,black],
      [-.21,1,black],[.21,1,black],[.32,.8,black],[.29,.53,black],[.285,.49,black]];
    const face=s||1;
    surface(black,16,profile.length-1,(u,v,i,j)=>{
      const [dx,r,paint]=profile[j];
      return [x+face*dx*radius,y+r*radius*Math.cos(u*tau),z+r*radius*Math.sin(u*tau),paint];
    });
    const axle=V(x-(s||1)*radius*.42,y,z),pivot=V(s*1.02,-.53,z-.38);
    const collar=V().lerpVectors(pivot,axle,.56);
    link(pivot,collar,.078,steel);link(collar,axle,.048,ivory);
    link(axle,V(x,y,z),.068,graphite);
    link(V(s*.93,-.54,z+.63),collar,.036,steel);
    // Chrome oleo gland and articulated torque scissors on the aft face.
    const gland=V().lerpVectors(pivot,axle,.49),lower=V().lerpVectors(pivot,axle,.86);
    link(gland,collar,.091,graphite);
    const knee=V().lerpVectors(collar,lower,.5);knee.z+=.19;
    link(collar,knee,.025,steel);link(knee,lower,.023,steel);
    link(V(knee.x-.053,knee.y,knee.z),V(knee.x+.053,knee.y,knee.z),.031,ivory);
    // Stepped wheel flange, recessed brake rotor and central bearing cap.
    const hub=[[.285,.49,black],[.34,.46,steel],[.34,.36,ivory],
      [.314,.34,black],[.317,.23,steel],[.39,.18,graphite],[.411,.12,steel],[.411,0,steel]];
    surface(steel,16,hub.length-1,(u,v,i,j)=>{
      const [dx,r,col]=hub[j];
      return [x+face*radius*dx,y+radius*r*Math.cos(u*tau),z+radius*r*Math.sin(u*tau),
        j===3&&i%2?steel:col];
    });
  }
  return finish('Kestrel landing gear');
}

// Rounds share immutable geometry, even between the pursuit and story pools.
// Swap only the geometry so a replay keeps the same pose, layers and wake.
const rocketShapes=[];
function rocketShape(distance){
  const level=distance<32?0:distance<135?1:2;
  return rocketShapes[level]??=level===2?distantRocket():buildRocket(level===0);
}
export function rocketGeometry(distance){
  return rocketShape(distance).geometry;
}
export function rocketModel(distance=0){
  return rocketShape(distance).clone();
}

function distantRocket(){
  // Below two pixels across, keep the hot throat, bands and swept planform.
  const {hull,panel,finish}=metalwork();
  hull(0xd9dcd7,0,[[-1.73,0],[-1.536,.069],[-1.237,.094],[-1.205,.097,graphite],
    [-1.174,.098],[-1.022,.098],[-.982,.098,0xf2aa34],[-.941,.098],[-.172,.098],[.584,.098],
    [.621,.098,0x9f3929],[.658,.098],[1.32,.098],[1.39,.101,steel],[1.61,.09,graphite],
    [1.61,.072,0xff893b],[1.566,0,0xffdb80]].map(([z,r,c])=>[z,0,r,r,1,c]),10);
  for(let i=0;i<4;i++){
    const a=(i+.5)*Math.PI/2,s=Math.sin(a),c=Math.cos(a);
    // Closed tips and trailing edges keep the cross visible from astern.
    function fin(tint,front,back,span,lead,trail){
      const pt=(r,z,w)=>[r*s+w*c,r*c-w*s,z];
      const corners=w=>[pt(.085,front,3*w),pt(span,lead,w),pt(span,trail,w),pt(.085,back,3*w)];
      const left=corners(-.003),right=corners(.003);
      panel(tint,...left);panel(tint,...right);
      for(let j=0;j<3;j++)panel(tint,left[j],left[j+1],right[j+1],right[j]);
    }
    fin(steel,-.81,-.485,.224,-.582,-.491);
    fin(graphite,.914,1.445,.32,1.262,1.422);
  }
  return finish('Training rocket');
}

function buildRocket(close){
  const {hull,surface,panel,finish}=metalwork();
  const ceramic=0xe0e2dc,alloy=0xa1aaad,amber=0xf2aa34,oxide=0x9f3929;
  const n=close?48:20;
  // Adjacent profiles share a rim so the colored collars sit flush.
  function shell(color,...rings){
    hull(color,0,rings.map(([z,r,c])=>[z,0,r,r,1,c]),n);
  }
  function cap(color,z,r){
    const point=i=>[r*Math.sin(tau*i/n),r*Math.cos(tau*i/n),z];
    for(let i=1;i<n-1;i+=2)panel(color,point(0),point(i),point(i+1),point(i+2));
  }
  cap(steel,-1.73,.008);
  shell(ceramic,[-1.73,.008,alloy],[-1.696,.027],[-1.62,.052],[-1.536,.069],
    [-1.421,.083],[-1.29,.092],[-1.237,.094,0xbfc5c4]);
  if(close){
    // Rolled retaining ring and dark rubber seal behind the ceramic nose.
    shell(steel,[-1.237,.094],[-1.233,.096,alloy],[-1.226,.096],[-1.224,.095,black],
      [-1.217,.095],[-1.213,.097,alloy],[-1.199,.097],[-1.195,.096,black],[-1.187,.097]);
  }else shell(black,[-1.237,.094],[-1.229,.096],[-1.187,.097]);
  shell(alloy,[-1.187,.097],[-1.174,.098]);
  shell(ceramic,[-1.174,.098],[-1.022,.098]);
  shell(amber,[-1.022,.098],[-.941,.098]);
  shell(ceramic,[-.941,.098],[-.916,.098]);
  shell(graphite,[-.916,.098],[-.899,.098]);
  shell(ceramic,[-.899,.098],[-.172,.098]);
  shell(steel,[-.172,.098],[-.161,.101,alloy],[-.116,.101],[-.108,.098,black]);
  shell(0xd4d8d5,[-.108,.098],[.584,.098]);
  shell(oxide,[.584,.098],[.658,.098]);
  shell(ceramic,[.658,.098],[.691,.098]);
  shell(oxide,[.691,.098],[.71,.098]);
  shell(0xcaced0,[.71,.098],[.866,.098],[1.32,.098,alloy]);
  shell(graphite,[1.32,.098],[1.332,.101,steel],[1.39,.101],[1.449,.091,black]);
  if(close){
    // The two cable covers tuck into the case between the blades and
    // the stencils. The centre coupling interrupts both runs.
    const cover=[[-.107,.096,graphite],[-.085,.101,steel],[-.048,.104,alloy],
      [.048,.104,alloy],[.085,.101,steel],[.107,.096,graphite]];
    for(const a of [.435,Math.PI+.435]){
      for(const [start,end] of [[-.887,-.174],[-.105,1.312]]){
        const rows=[[start,.01],[start+.038,1],[end-.041,1],[end,.01]];
        surface(steel,cover.length-1,3,(u,v,k,j)=>{
          const [offset,r,tint]=cover[k],[z,t]=rows[j];
          const radius=.096+(r-.096)*t;
          return [radius*Math.sin(a+offset*t),radius*Math.cos(a+offset*t),z,tint];
        });
      }
      for(const z of [-.765,-.28,.018,.49,.905,1.242]){
        const rows=[[-.011,0],[-.008,.003],[.008,.003],[.011,0]];
        surface(steel,cover.length-1,3,(u,v,k,j)=>{
          const [offset,r]=cover[k],[dz,lift]=rows[j];
          const radius=r+lift-.0007;
          return [radius*Math.sin(a+offset*1.14),radius*Math.cos(a+offset*1.14),z+dz,j===1||j===2?steel:graphite];
        });
      }
    }
    // Socket heads seated in the two raised bands, clear of the fin roots.
    const socket=[[.1,.011,graphite],[.103,.01,steel],[.104,.008,alloy],
      [.104,.005,alloy],[.102,.004,black],[.102,0,black]];
    for(const z of [-.139,1.358])for(let i=0;i<8;i++){
      const a=tau*(i+.5)/8,s=Math.sin(a),c=Math.cos(a);
      surface(steel,8,socket.length-1,(u,v,k,j)=>{
        const [r,w,tint]=socket[j],offset=w*Math.sin(tau*u);
        return [s*r+c*offset,c*r-s*offset,z+w*Math.cos(tau*u),tint];
      });
    }
  }
  // Burnished nozzle, raised lip and recessed hot core.
  if(close){
    // Heat staining around the weld and scalloped outer nozzle stiffeners.
    // The weapon camera looks directly into this recess.
    shell(0x746157,[1.449,.091],[1.46,.094,alloy],[1.484,.094],[1.487,.095,0xb89472],
      [1.492,.095,0x887469],[1.496,.094,0x595264],[1.52,.085,graphite]);
    const ribs=[[1.52,.085,0,graphite],[1.528,.085,.004,steel],[1.581,.087,.004,0xb89472],
      [1.59,.088,0,steel],[1.596,.09,0,alloy],[1.61,.09,0,steel]];
    surface(steel,n,ribs.length-1,(u,v,i,j)=>{
      const [z,r,lift,tint]=ribs[j],ridge=i%3!==0;
      const radius=r+(ridge?lift:0);
      return [radius*Math.sin(tau*u),radius*Math.cos(tau*u),z,ridge||!lift?tint:graphite];
    });
    shell(0x403533,[1.61,.09],[1.61,.082,0x978b82],[1.608,.079],[1.599,.076,black],
      [1.593,.074,0xff893b],[1.566,.067,0xffdb80],[1.558,.051,0xffae4f],[1.551,.045,0xffedba]);
    cap(0xffedba,1.551,.045);
  }else{
    shell(0x746157,[1.449,.091],[1.46,.094,alloy],[1.496,.094],[1.52,.085,graphite],
      [1.59,.088],[1.596,.09,alloy],[1.61,.09,steel]);
    shell(0x403533,[1.61,.09],[1.61,.079],[1.593,.074,0xff893b],[1.566,.067,0xffdb80]);
    cap(0xffdb80,1.566,.067);
  }

  // Two rail shoes with a flared sole, a neck and a retaining flange.
  // Both mounting pads bury their bottom edges in the cylindrical skin.
  for(const z of [-.58,.795]){
    const shoe=[[-.023,.094],[-.023,.102],[-.009,.106],[-.009,.116],
      [-.018,.116],[-.018,.124],[.018,.124],[.018,.116],[.009,.116],
      [.009,.106],[.023,.102],[.023,.094]];
    const stations=[[-.064,.04],[-.045,1],[.046,1],[.058,.04]];
    surface(steel,shoe.length-1,3,(u,v,i,j)=>{
      const [x,y]=shoe[i],[dz,w]=stations[j];
      return [x*w,.094+(y-.094)*w,z+dz,y>.119?alloy:y>.108?graphite:steel];
    });
  }

  for(let i=0;i<4;i++){
    const a=(i+.5)*Math.PI/2,s=Math.sin(a),c=Math.cos(a);
    const pt=(r,z,w=0)=>[r*s+w*c,r*c-w*s,z];
    // Swept blades have a ground leading edge, taper and painted tip.
    function blade(rows,paints){
      const chord=close?[[0,.13],[.032,.39],[.06,.55],[.14,.86],[.42,1],[.73,.785],
        [.86,.6],[.92,.46],[.956,.32],[1,.12]]:[[0,.13],[.14,.86],[.42,1],[.86,.6],[1,.12]];
      const last=chord.length-1;
      function edge(j,k,h){
        const [r,front,back,w]=rows[j],[u,t]=chord[k];
        return pt(r,mix(front,back,u),w*t*h);
      }
      for(let j=0;j<rows.length-1;j++){
        for(const h of side)surface(paints[j],last,1,(u,v,k)=>
          [...edge(j+v,k,h),k===0||close&&k===1?alloy:close&&k===last-1?graphite:paints[j]]);
        for(const k of [0,last])panel(k?graphite:alloy,edge(j,k,-1),edge(j,k,1),
          edge(j+1,k,1),edge(j+1,k,-1));
      }
      surface(steel,last,1,(u,v,k)=>edge(rows.length-1,k,2*v-1));
    }
    blade([[.096,-.81,-.485,.009],[.12,-.77,-.486,.008],[.194,-.636,-.489,.005],
      [.219,-.591,-.49,.004],[.224,-.582,-.491,.003]],[graphite,steel,amber,graphite]);
    blade([[.096,.914,1.445,.012],[.132,.968,1.441,.01],[.267,1.174,1.428,.006],
      [.295,1.217,1.425,.005],[.32,1.262,1.422,.003]],[steel,graphite,ceramic,oxide]);
    if(close){
      // A knurled rolleron and a concentric bearing on each side of the
      // aft fins. Its rim disappears into the taper on the inboard side.
      const wheel=[[.038,.002,graphite],[.038,.007,steel],[.034,.009,alloy],
        [.03,.009,steel],[.027,.008,graphite],[.015,.008,black],[.013,.011,alloy],
        [.008,.011,steel],[.006,.012,graphite],[0,.012,black]];
      for(const h of side)surface(steel,24,wheel.length-1,(u,v,k,j)=>{
        const [r,w,tint]=wheel[j],angle=tau*u;
        const rib=j>0&&j<4&&k%2;
        return [...pt(.266+r*Math.cos(angle),1.37+r*Math.sin(angle),h*(w+(rib?.0015:0))),rib?alloy:tint];
      });
    }

    // Tapered actuator housings at the base of each blade.
    for(const [front,back] of [[-.846,-.453],[.864,1.478]]){
      const section=[[-.024,.086],[-.019,.109],[-.012,.117],[.012,.117],[.019,.109],[.024,.086]];
      const stations=[[front,.24],[front+.064,1],[back-.041,1],[back,.12]];
      surface(steel,5,3,(u,v,k,j)=>{
        const [w,r]=section[k],[z,t]=stations[j];
        return [...pt(.087+(r-.087)*t,z,w*t),j===0||j===3?graphite:k===2||k===3?alloy:steel];
      });
    }
    // Range number 07 and service markings wrap around the motor case.
    const mark=(color,z,y,w,h)=>{
      const step=tau/n;
      const arc=(x,t)=>{
        const angle=a-Math.PI/4+t;
        const offset=t-step*(Math.floor(t/step)+.5);
        const r=.099*Math.cos(step/2)/Math.cos(offset);
        return [r*Math.sin(angle),r*Math.cos(angle),x];
      };
      const strip=(lo,hi)=>panel(color,arc(z,lo),arc(z+w,lo),arc(z+w,hi),arc(z,hi));
      let lo=y;
      for(let k=Math.floor(y/step)+1;k*step<y+h;k++){
        strip(lo,k*step);
        lo=k*step;
      }
      strip(lo,y+h);
    };
    for(const y of [-.29,.17])mark(graphite,-.425,y,.051,.12);
    for(const z of [-.445,-.374])mark(graphite,z,-.29,.02,.58);
    mark(graphite,-.327,.17,.083,.12);
    mark(graphite,-.264,-.29,.02,.46);
    mark(steel,.024,.102,.157,.085);
    for(const [y,w] of [[-.06,.117],[-.156,.143],[-.252,.087]])mark(steel,.024,y,w,.044);
    for(const z of [.402,.441,.48])mark(graphite,z,-.21,.018,.42);
    // Quarter-turn motor access covers with an inset gasket, latch and
    // safety stripe. Pencil lines follow the facets used by the case.
    for(const z of [-1.15,.982,1.195]){
      for(const y of [-.25,.21])mark(steel,z,y,.119,.04);
      for(const x of [z,z+.114])mark(steel,x,-.21,.005,.42);
      mark(graphite,z+.024,-.085,.02,.17);
      mark(oxide,z+.044,-.022,.048,.044);
    }
    // A recessed connector and split ferrule on each actuator housing.
    for(const z of [-.54,1.38]){
      const section=[[.117,.012],[.12,.01],[.12,.007],[.118,.006],[.118,0]];
      surface(steel,8,4,(u,v,k,j)=>{
        const [r,w]=section[j];
        return [...pt(r,z+w*Math.cos(tau*u),w*Math.sin(tau*u)),j>=3?black:j?alloy:steel];
      });
    }
  }
  return finish('Training rocket');
}

// A small periodic noise atlas is shared by the trail ribbons and the
// transient fire and spray. Random phases stay attached to each fragment.
function vaporMap(){
  const n=128,data=new Uint8Array(n*n*4),rng=seeded(8315);
  for(let ch=0;ch<2;ch++){
    const field=new Float32Array(n*n);
    for(let oct=0;oct<5;oct++){
      const size=(ch?6:4)<<oct,grid=Float32Array.from({length:size*size},rng);
      for(let i=0;i<field.length;i++){
        const x=i%n*size/n,y=Math.floor(i/n)*size/n;
        const a=Math.floor(x),b=Math.floor(y),c=(a+1)%size,d=(b+1)%size;
        const p=fade(0,1,x-a),q=fade(0,1,y-b);
        const t=mix(grid[a+b*size],grid[c+b*size],p);
        const s=mix(grid[a+d*size],grid[c+d*size],p);
        field[i]+=(mix(t,s,q)-.5)*.54**oct;
      }
    }
    for(let i=0;i<field.length;i++)data[4*i+ch]=255*clamp(.5+.87*field[i]);
  }
  for(let i=0;i<n*n;i++){data[4*i+2]=255*rng();data[4*i+3]=255}
  const map=new T.DataTexture(data,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

const fxVertex=`
attribute vec4 origin,tip,style;
varying vec2 local;
varying vec4 data;
varying float alpha;
varying float sprayLevel;
void main(){
  vec3 a=(viewMatrix*vec4(origin.xyz,1.)).xyz;
  vec3 b=(viewMatrix*vec4(tip.xyz,1.)).xyz;
  vec2 q=position.xy;
  vec3 p=a;
  if(style.w>.5&&style.w<1.5){
    vec2 axis=b.xy-a.xy*(b.z/min(-.001,a.z));
    axis=dot(axis,axis)>.000001?normalize(axis):vec2(1.,0.);
    p=mix(a,b,.5+.5*q.x);
    p.xy+=(q.y*vec2(-axis.y,axis.x)+q.x*axis)*origin.w;
  }else{
    p.xy+=q*origin.w;
  }
  local=q;
  data=style;
  // For water mist, tip is the strike point. Project the billboard's
  // height above that surface so its lower edge can dissolve into foam.
  sprayLevel=origin.y>tip.y?(origin.y-tip.y)/origin.w+dot(viewMatrix[1].xy,q):1.;
  alpha=tip.w*smoothstep(.16,1.9,-p.z);
  gl_Position=projectionMatrix*vec4(p,1.);
}`;

const glowFragment=`
varying vec2 local;
varying vec4 data;
varying float alpha;
void main(){
  float intensity;
  if(data.w<.5){
    float r=dot(local,local);
    intensity=exp(-4.56*r)*.39+exp(-19.*r)*.68+exp(-131.*r)*1.36;
  }else if(data.w<1.5){
    float x=local.x*.5+.5;
    float axial=(1.-smoothstep(.265,1.,x))*smoothstep(0.,.197,x);
    float r=local.y*local.y*(1.+x*3.1);
    intensity=axial*(.57*exp(-5.3*r)+1.59*exp(-35.*r));
  }else if(data.w<2.5){
    float r=length(local);
    intensity=exp(-abs(r-.771)*24.)*.37+exp(-abs(r-.784)*67.)*.45;
  }else{
    intensity=exp(-abs(local.y)*67.-local.x*local.x*4.3);
  }
  gl_FragColor=vec4(data.rgb,alpha*intensity);
  #include <colorspace_fragment>
}`;

const cloudFragment=`
uniform sampler2D eddy;
uniform vec3 lightTint;
varying vec2 local;
varying vec4 data;
varying float alpha;
varying float sprayLevel;
void main(){
  float r2=dot(local,local);
  if(r2>1.)discard;
  float seed=data.z,heat=data.y,t=data.x;
  vec2 drift=vec2(seed,-seed*.719)+vec2(.044*t,.171*t);
  vec2 p=vec2(local.x+.18*local.y,local.y-.18*local.x);
  vec2 low=texture2D(eddy,p*.343+drift).rg;
  vec2 med=texture2D(eddy,p*.796+drift*.918+low*.147).rg;
  vec2 high=texture2D(eddy,p*2.31+drift*1.08+med*.16).gr;
  float noise=dot(low-.5,vec2(.563,.376))+dot(med-.5,vec2(.237,.205))+dot(high-.5,vec2(.097,.107));
  float density=.816-sqrt(r2)+noise*.61;
  float a=smoothstep(-.065,.487,density);
  float light=clamp(.48+.38*p.y-.21*p.x+noise*1.52,0.,1.);
  vec3 soot=mix(vec3(.014,.016,.019),vec3(.184,.174,.17),light);
  vec3 ash=mix(vec3(.37,.404,.439),vec3(.915,.948,.994),light);
  float h=clamp(heat+.628*noise-.39*r2+.11*med.g,0.,1.);
  vec3 coal=mix(soot,vec3(.37,.056,.009),smoothstep(.154,.406,h));
  vec3 flame=mix(vec3(1.21,.168,.017),vec3(1.8,.702,.132),smoothstep(.44,.818,h));
  flame=mix(flame,vec3(2.,1.63,.783),smoothstep(.741,1.,h));
  vec3 tint=mix(coal,flame,smoothstep(.32,.536,h));
  if(data.w>3.5)tint=mix(vec3(.116,.09,.077),vec3(.58,.476,.36),light);
  else if(data.w>2.5){
    tint=ash*lightTint;
    a*=smoothstep(.01,.39,sprayLevel);
  }
  gl_FragColor=vec4(tint,alpha*a);
  #include <colorspace_fragment>
}`;

function billows(parent,count,uniforms,glow,near=false){
  const g=new T.InstancedBufferGeometry(),base=new T.PlaneGeometry(2,2);
  g.index=base.index;g.attributes.position=base.attributes.position;
  const attrs=['origin','tip','style'].map(name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(4*count),4);
    a.setUsage(T.DynamicDrawUsage);g.setAttribute(name,a);return a;
  });
  const [origin,tip,style]=attrs;
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,uniforms,
    vertexShader:fxVertex,fragmentShader:glow?glowFragment:cloudFragment,
    ...(glow?{blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor}:{})
  });
  const obj=new T.Mesh(g,mat);
  obj.frustumCulled=false;obj.renderOrder=glow?9:7;obj.visible=false;
  obj.name=glow?'Motor glare and incandescent debris':'Combustion and spray';
  parent.add(obj);
  if(!near)airborne(obj);
  else obj.layers.enable(inboundLayer);
  let n=0;
  return {
    get visible(){return obj.visible},
    begin(){n=0},
    add(a,r,opacity,x,y,z,kind=0,b=a){
      if(n>=count||opacity<.003||r<.006)return;
      origin.setXYZW(n,a.x,a.y,a.z,r);tip.setXYZW(n,b.x,b.y,b.z,opacity);style.setXYZW(n,x,y,z,kind);n++;
    },
    end(){
      obj.visible=n>0;g.instanceCount=n;
      if(n)for(const a of attrs){a.clearUpdateRanges();a.addUpdateRange(0,4*n);a.needsUpdate=true}
    }
  };
}

// Store emitted segments in world space. Banking the launcher later cannot
// bend or rotate the part of the smoke trail already left behind.
function stream(type,offset,seed){
  return {
    type,offset,seed,run:0,life:type===0?2.46:type===1?1.43:2.08,
    tmp:V(),nodes:[],
    place(model,time,soot=0){
      const p=this.tmp.copy(offset).applyQuaternion(model.quaternion).multiplyScalar(model.scale.x).add(model.position);
      // Keep the first segment attached to the nozzle between emissions,
      // without increasing the number of trail nodes at 120/240 Hz.
      const a=this.nodes[0];
      if(!a||time-a.emission>.012||a.p.distanceToSquared(p)>225){
        if(a)this.run+=Math.min(90,a.p.distanceTo(p));
        const el=this.pool.pop()||{p:V()};
        el.p.copy(p);el.stamp=el.emission=time;el.dist=this.run;
        this.nodes.unshift(el);
      }else{
        this.run+=a.p.distanceTo(p);
        a.p.copy(p);a.stamp=time;a.dist=this.run;
      }
      // A change at the nozzle must not repaint the trail behind it.
      this.nodes[0].soot=soot;
    },
    expire(time){
      while(this.nodes.length&&time-this.nodes[this.nodes.length-1].stamp>this.life)this.pool.push(this.nodes.pop());
    },
    pool:[]
  };
}
const wakeVertex=`
attribute vec4 state;
varying vec4 ribbon;
void main(){
  ribbon=state;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`;
const wakeFragment=`
uniform sampler2D eddy;
uniform vec3 lightTint;
uniform float clock;
varying vec4 ribbon;
void main(){
  vec2 p=vec2(ribbon.x*.68,ribbon.y);
  vec2 coarse=texture2D(eddy,p*vec2(.33,.213)+vec2(clock*.033,0.)).rg;
  vec2 detail=texture2D(eddy,p*vec2(1.13,.746)+coarse*.156+vec2(clock*.07,0.)).rg;
  float n=.68*(coarse.r-.5)+.56*(coarse.g-.5)+.34*(detail.r-.5)+.26*(detail.g-.5);
  float d=abs(ribbon.x+n*.283);
  float body=(1.-smoothstep(.062,.96,d))*(.78+n*.73);
  float fine=(1.-smoothstep(.0,.326,d))*.32;
  vec3 dark=mix(vec3(.12,.131,.145),vec3(.41,.405,.387),clamp(.31+n,0.,1.));
  vec3 lit=lightTint*(.864+detail.r*.187+n*.153);
  gl_FragColor=vec4(mix(dark,lit,ribbon.w),ribbon.z*clamp(body+fine,0.,1.));
  #include <colorspace_fragment>
}`;
function ribbons(parent,uniforms,nearby=false){
  const segments=2048;
  const p=new T.BufferAttribute(new Float32Array(segments*2*3),3).setUsage(T.DynamicDrawUsage);
  const state=new T.BufferAttribute(new Float32Array(segments*2*4),4).setUsage(T.DynamicDrawUsage);
  const index=new T.BufferAttribute(new Uint16Array(segments*6),1).setUsage(T.DynamicDrawUsage);
  const g=new T.BufferGeometry();
  g.setAttribute('position',p);g.setAttribute('state',state);g.setIndex(index);
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    toneMapped:false,vertexShader:wakeVertex,fragmentShader:wakeFragment});
  const veil=new T.Mesh(g,mat);
  veil.name='Range smoke';veil.frustumCulled=false;veil.visible=false;veil.renderOrder=6;parent.add(veil);
  if(!nearby)airborne(veil);
  else veil.layers.enable(inboundLayer);
  let n=0,j=0;
  const dir=V(),toward=V(),pos=V(),axis=V(),last=V();
  return {
    begin(){n=0;j=0},
    write(trail,time,camera,near){
      const {type,nodes,life,seed}=trail;
      const rocket=type===2,wing=type===1;
      let join=false;
      last.set(0,0,0);
      for(let k=0;k<nodes.length&&n<segments*2-2;k++){
        if(nodes.length<2)break;
        const node=nodes[k],age=Math.max(0,time-node.stamp),t=clamp(age/life);
        const wave=node.dist*.026+seed;
        pos.copy(node.p);
        pos.x+=age*(.81*Math.sin(wave+time*.39)+.65*Math.cos(wave*2.75));
        pos.y+=age*(1.27+.67*Math.sin(.54*wave)+.39*Math.cos(1.83*wave));
        const d=toward.subVectors(camera.position,pos).length();
        const split=Math.max(13,camera.near+6);
        if((near&&d>split+26)||(!near&&d<split-8)){join=false;continue}
        toward.multiplyScalar(1/Math.max(.001,d));
        dir.subVectors(nodes[Math.min(nodes.length-1,k+1)].p,nodes[Math.max(0,k-1)].p).normalize();
        axis.crossVectors(dir,toward);
        const view=axis.length();
        if(view<.0002)axis.set(1,0,0).applyQuaternion(camera.quaternion);
        else axis.multiplyScalar(1/view);
        if(last.dot(axis)<0)axis.negate();
        last.copy(axis);
        const section=rocket?.39+4.65*t**.713:wing?.158+1.63*t:.768+5.8*t**.76;
        const width=(section+d*(rocket?.00073:.00046))*(1+.17*Math.sin(3.68*wave)+.094*Math.cos(11.16*wave))*(1+.55*node.soot);
        const opacity=(rocket?.656:wing?.312:.413+.44*node.soot)*(1-fade(.087,1,t))*(.27+.73*fade(0,.174,view));
        const distanceFade=near?1-fade(split-8,split+26,d):fade(split-8,split+26,d);
        const blend=opacity*distanceFade*fade(1,6,d);
        for(const s of side){
          p.setXYZ(n,pos.x+axis.x*width*s,pos.y+axis.y*width*s,pos.z+axis.z*width*s);
          state.setXYZW(n,s,wave,blend,rocket?1:wing?.85:.089);n++;
        }
        if(join){
          index.setX(j++,n-4);index.setX(j++,n-3);index.setX(j++,n-1);
          index.setX(j++,n-4);index.setX(j++,n-1);index.setX(j++,n-2);
        }
        join=true;
      }
    },
    end(){
      g.setDrawRange(0,j);veil.visible=j>0;
      if(j){
        for(const a of [p,state,index]){
          a.clearUpdateRanges();a.addUpdateRange(0,a===index?j:n*a.itemSize);a.needsUpdate=true;
        }
      }
    }
  };
}

// The pressure front travels at sound speed. Only draw its tangent rim
// and the intersection with the sea/ground, avoiding a full-screen sphere.
function pressureRings(parent,uniforms){
  const N=128,points=(N+1)*2,bands=12;
  const pos=new T.BufferAttribute(new Float32Array(bands*points*3),3).setUsage(T.DynamicDrawUsage);
  const uv=new T.BufferAttribute(new Float32Array(bands*points*4),4).setUsage(T.DynamicDrawUsage);
  const g=new T.BufferGeometry(),indices=[];
  for(let i=0;i<bands;i++)for(let j=0;j<N;j++){
    const k=i*points+j*2;indices.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  g.setIndex(indices);g.setAttribute('position',pos);g.setAttribute('band',uv);
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 band;
      varying vec4 crest;
      void main(){
        crest=band;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 crest;
      uniform sampler2D eddy;
      uniform float clock;
      void main(){
        float side=crest.x;
        vec2 cell=vec2(crest.y,side*.13-clock*.56);
        float grain=texture2D(eddy,cell).r+.45*texture2D(eddy,cell*3.1).g;
        float h=side+.09*(grain-.72);
        float edge=exp(-abs(h-.16)*24.);
        float mist=exp(-abs(h-.32)*4.6)*smoothstep(.12,1.26,grain);
        float wake=exp(-abs(h-.63)*17.)*grain;
        float opacity=(edge*.81+mist*.91+wake*.29)*crest.w;
        vec3 hue=crest.z>1.5?vec3(.59,.51,.42):vec3(.78,.892,1.);
        gl_FragColor=vec4(hue,opacity*smoothstep(0.,.06,side)*(1.-smoothstep(.74,1.,side)));
        #include <colorspace_fragment>
      }`});
  const mesh=new T.Mesh(g,material);
  mesh.name='Blast pressure front';mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=5;parent.add(mesh);
  airborne(mesh);
  let count=0;
  const origin=V(),axis=V(),x=V(),z=V();
  function band(radius,width,type,strength,terrain){
    if(count>=bands||radius<1||strength<.003)return;
    width=Math.min(radius*.77,width);
    for(let i=0;i<=N;i++){
      const angle=tau*i/N,a=Math.cos(angle),b=Math.sin(angle);
      for(let j=0;j<2;j++){
        const r=radius-j*width,k=count*points+2*i+j;
        const X=origin.x+r*(x.x*a+z.x*b),Z=origin.z+r*(x.z*a+z.z*b);
        const y=terrain?Math.max(0,terrain(X,Z))+2.3:origin.y+r*(x.y*a+z.y*b);
        pos.setXYZ(k,X,y,Z);uv.setXYZW(k,j,12*i/N,type,strength);
      }
    }
    count++;
  }
  return {
    begin(){count=0;mesh.visible=false},
    add(e,cam,ground){
      const {p,age:t,sea,miss}=e,r=340*t;
      const power=Math.min(1.25,e.scale)*(1-fade(.21,miss?1.86:4.25,t))/(1+.37*t);
      if(power<.003)return;
      axis.subVectors(cam.position,p);
      const d=axis.length();
      if(d>r&&d>1){
        axis.multiplyScalar(1/d);
        x.set(1,0,0).applyQuaternion(cam.quaternion).cross(axis);
        if(x.lengthSq()<.001)x.set(0,1,0).cross(axis);
        x.normalize();z.crossVectors(axis,x);
        origin.copy(p).addScaledVector(axis,r*r/d);
        const cosine=Math.sqrt(1-(r/d)**2);
        band(r*cosine,(9+.055*r)*cosine,0,.38*power);
      }
      origin.copy(p);origin.y=e.water?p.y+.94:sea?1.7:e.floor+1.4;
      x.set(1,0,0);z.set(0,0,1);
      const rad=Math.sqrt(Math.max(0,r*r-(origin.y-p.y)**2));
      band(rad,15+.048*r,sea?1:2,(sea?.93:.68)*power,sea?null:ground);
    },
    end(){
      if(!count)return;
      g.setDrawRange(0,count*N*6);mesh.visible=true;
      for(const a of [pos,uv]){
        a.clearUpdateRanges();a.addUpdateRange(0,count*points*a.itemSize);a.needsUpdate=true;
      }
    }
  };
}

// The fire front and the fragments move separately. Fast, short-lived
// sparks trace the first impulse. Larger tumbling panels retain heat and
// roll off into long dark wakes. Several ship hits may overlap.
function breakup(parent,fire,glow,uniforms,nearPuff,nearGlow){
  const waves=pressureRings(parent,uniforms);
  const spray=waterImpacts(parent,uniforms.eddy);
  const random=seeded(77891),dummy=new T.Object3D();
  // Torn skin curled around a surviving length of stiffener. Fold the
  // bright shear edge back onto a scorched inner face in the same instance.
  const steel=new T.BufferGeometry(),points=[],colors=[],indices=[];
  const rim=[[-1,-.11,-.68],[-.41,.064,-.57],[-.32,-.04,-.82],[.77,0,-.48],
    [.63,.28,.16],[.23,.19,.44],[.31,.33,.71],[-.03,.182,1.21],[-.96,-.34,.58]];
  const center=[-.24,.13,.014];
  points.push(...center);colors.push(.72,.78,.82);
  for(let i=0;i<rim.length;i++){
    const [x,y,z]=rim[i],a=1+3*i,b=1+3*((i+1)%rim.length);
    points.push(x,y,z,.96*x,y-.048,.96*z,.84*x,y-.103,.84*z);
    colors.push(.95,.98,1, 1.7,1.57,1.33, .26,.23,.22);
    indices.push(0,a,b,a,a+1,b+1,a,b+1,b,a+1,a+2,b+2,a+1,b+2,b+1);
  }
  for(const [x,y,z] of [rim[1],center,rim[7]]){
    const a=points.length/3;
    points.push(x,y,z,x+.036,y-.19,z,x+.109,y-.19,z);
    colors.push(.25,.22,.19,.65,.59,.52,1.1,1.08,.94);
    if(a>1+3*rim.length)indices.push(a-3,a-2,a+1,a-3,a+1,a,a-2,a-1,a+2,a-2,a+2,a+1);
  }
  steel.setAttribute('position',new T.Float32BufferAttribute(points,3));
  steel.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  steel.setIndex(indices);steel.computeVertexNormals();
  const fragments=new T.InstancedMesh(steel,new T.MeshStandardMaterial({
    color:0x545761,vertexColors:true,side:T.DoubleSide,metalness:.31,roughness:.584
  }),108);
  fragments.name='Tumbling target panels';fragments.frustumCulled=false;fragments.visible=false;
  fragments.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(fragments);
  const particles=Array.from({length:128},(_,i)=>{
    const theta=tau*(i*.618034+.05*random()),z=2*random()-1;
    const dir=V(Math.sqrt(1-z*z)*Math.cos(theta),z,Math.sqrt(1-z*z)*Math.sin(theta));
    return {dir,roll:random()*tau,rate:2+random()*8,seed:random(),spread:random(),arc:random(),delay:random()*.12};
  });
  let previous=Infinity,previousMiss=-Infinity,budget=1;
  const events=[],at=V(),tmp=V(),base=V(),axis=V(),north=V(0,0,-1);
  const plank=new T.Color(0x393d46),hot=new T.Color(0xe34b22),tint=new T.Color();
  function trigger(m,time,t,ground,miss=false){
    const p=(miss?m.burst:m.blast).clone();
    const surface=!!(miss||m.id===7||m.id===21||m.groundBlast);
    const sea=surface&&(miss||m.id===5?p.y<2:!m.tower&&m.surfaceLabel!=='HANGAR'&&m.surfaceLabel!=='CARRIER'&&m.id!==11);
    const floor=sea?0:m.surfaceLabel==='CARRIER'?p.y:ground?.(p.x,p.z)??p.y;
    const forward=V(0,0,-1);
    if(m.rotation)forward.applyQuaternion(m.rotation);
    // Keep the plume's phase fixed across backward replay seeks.
    const phase=tau*Math.sin(p.x*.18+p.z*.3);
    const store=(miss?m.burstStore:m.blastStore)??m.loadout?.outer;
    const scale=miss&&m.burstGround&&!m.bombMiss ? .46 :
      (miss?.49:1)*(surface&&m.id!==5?damageScale(store):1);
    // Wing skins, engine cowls and tail panels leave their actual stations.
    // Freeze the pose at detonation so replay trails share the same origins.
    const stations=surface?null:[[-5.4,.24,3],[5.4,.24,3],[-1.374,0,4],[1.374,0,4],
      [-2.6,2.1,5],[2.6,2.1,5],[0,.6,-4]].map(v=>{
        const offset=V(...v);
        return m.rotation?offset.applyQuaternion(m.rotation):offset;
      });
    const event={p,surface,sea,miss,floor,forward,stations,start:time-t,phase,age:t,scale};
    events.push(event);
    if(events.length>3)events.shift();
    return event;
  }
  function eruption(event,cam){
    const {p,phase,age:t,miss,sea,floor}=event;
    const scale=event.scale;
    const rise=1-Math.exp(-2.8*t),flash=Math.exp(-8.7*t);
    const finish=1-fade(miss?1.54:4.52,miss?3.25:6.15,t);
    const core=1-fade(.41,miss?1.33:2.74,t);
    const cap=scale*(5+71*rise+6.5*t);
    const top=p.y+scale*(8+68*rise+25*t);
    base.set(p.x-6.1*t,top,p.z-2.46*t);
    const detail=fade(165,373,cam.position.distanceTo(base)/scale);
    glow.add(p,(103+510*t)*scale,flash*1.74,1,.75,.44);
    glow.add(p,(341+831*t)*scale,flash*.87,1,.45,.15,3);
    glow.add(base,cap*2.07,.42*core,1,.267,.039);
    // The updraft narrows halfway up, feeds a rolling cap, then drifts
    // downwind. Secondary jets of fuel keep the base alight after lift-off.
    for(let i=0;i<16;i++){
      const w=particles[73+i],u=i/16;
      const width=scale*(11+rise*(12+62*(u-.43)**2+12*w.seed));
      at.lerpVectors(p,base,u);
      at.x+=width*.53*Math.sin(phase+3*t+2.4*i);
      at.z+=width*.53*Math.cos(phase+3*t+2.4*i);
      at.y+=width*w.dir.y*.2;
      const heat=(.89+.43*w.seed)*Math.exp(-t*(.29+u*.58))-.18*u;
      fire.add(at,width,finish*.95,t*1.3,heat,phase+w.roll);
      if(i<3)glow.add(at,width*1.7,.18*finish*(1-fade(.7,3.8,t)),1,.195,.034);
    }
    // Nested rings of cooling, overturning smoke around the hot interior.
    // Avoid stacking large transparent quads as the pilot flies through.
    for(let i=0;i<31;i++){
      const w=particles[i],a=i*2.39996+phase;
      const outer=i>=11,roll=w.arc*2.1+t*(.96+.39*w.seed);
      const reach=cap*(outer?.79+.17*Math.sin(roll):.5*w.spread);
      at.set(base.x+reach*Math.cos(a),
        top+cap*((outer?-.07+.232*Math.cos(roll):.21)+w.dir.y*.15),base.z+reach*Math.sin(a));
      const size=cap*(.43+.23*w.seed+(outer?0:.15));
      const heat=(1.32+.37*w.seed)*Math.exp(-t*(outer?.68:.58))-.14*w.spread;
      fire.add(at,size,.92*finish*(i%2?detail:1),t*.72,heat,phase+35*w.seed);
    }
    // A low turbulent skirt separates the column from the expanding front.
    if(t<3.7)for(let i=0;i<18;i++){
      const w=particles[36+i],reach=scale*(51+93*w.seed)*drag(t,.99);
      const a=phase+i*2.39996;
      at.set(p.x+reach*Math.sin(a),floor+scale*(8+8*t*w.arc),p.z+reach*Math.cos(a));
      fire.add(at,scale*(12+21*rise+7*t),.74*finish*(1-fade(.6,3.7,t)),t,.1,a,sea?3:4);
    }
  }
  function airborne({p,phase,forward,age:t},flame){
    const size=1;
    base.copy(p).addScaledVector(forward,drag(t,2.17)*61);
    base.y+=6.5*t;
    const pulse=Math.exp(-9.6*t);
    const radius=5.7+27.2*(1-Math.exp(-8.48*t));
    glow.add(base,39*size+116*t,pulse*1.54,1,.65,.298);
    glow.add(base,175*size+381*t,pulse*.69,1,.463,.189,3);
    glow.add(base,size*(8+341*t),.357*(1-fade(.094,.45,t)),.93,.954,.92,2);
    glow.add(base,radius*2.47,flame*.39,1,.253,.041);
    // Volumetric rosettes, with cool smoke on the outside, expanding away
    // from a much brighter short-lived centre. Tail wind folds one lobe over.
    for(let i=0;i<34;i++){
      const part=particles[i],age=t-part.delay*(i<10?.24:1);
      if(age<0)continue;
      const w=part.spread,a=part.arc;
      const face=part.dir;
      const shell=drag(age,1.33)*size;
      const reach=(17+57*w)*shell;
      at.copy(base).addScaledVector(face,reach);
      at.x+=.94*t*t;at.z+=Math.sin(phase)*1.38*t*t;
      at.y+=t*t*2.67+6*a*t;
      const r=size*(3.8+(1-Math.exp(-age*5.61))*(8.93+13.1*a)+3.31*age);
      const coverage=.911*(1-fade(1.12+a*.89,4.41+1.4*w,age));
      const heat=(1.04+.361*a)*Math.exp(-age*2.11)-.14*w;
      fire.add(at,r,coverage,t,heat,phase+part.seed*35);
    }
    for(let i=0;i<12;i++){
      const part=particles[i+66];
      const age=t-.11*part.seed;
      if(age<0&&i>0)continue;
      at.copy(base).addScaledVector(part.dir,radius*(.186+.338*part.arc));
      const heat=(1.25+.39*part.seed)*Math.exp(-Math.max(0,age)*1.98);
      fire.add(at,radius*(.448+.26*part.spread),.94*flame,t,heat,part.seed*14+phase);
    }
  }
  // The practice jet survives a tag. A missile bursting at close range
  // leaves a tight smoke puff and hot sparks, never a falling wreck.
  function interception(p,t,size,phase,cam){
    if(t>=1.6)return;
    // The landscape camera can clip its first 75 m at altitude. Leave
    // enough overlap for the whole burst when it reaches that plane.
    const close=cam.position.distanceTo(p)<cam.near*1.6+18;
    const light=close?nearGlow:glow,smoke=close?nearPuff:fire;
    const flash=Math.exp(-18*t),cover=1-fade(.14,1.6,t);
    light.add(p,(36+96*t)*size,1.47*flash,1,.74,.39);
    light.add(p,(93+181*t)*size,.59*flash,1,.49,.23,3);
    for(let i=0;i<18;i++){
      const part=particles[i],reach=size*(16+61*part.spread)*drag(t,2.4);
      at.copy(p).addScaledVector(part.dir,reach);
      at.y+=2*t*t;
      smoke.add(at,size*(4+13*drag(t,2.1)+7*part.seed),cover*.87,t,
        (1.05+.39*part.arc)*Math.exp(-5.1*t),phase+part.roll);
      if(t<.47){
        tmp.copy(at).addScaledVector(part.dir,size*(5+13*part.seed));
        light.add(at,1.88*size,1.15*(1-fade(.025,.47,t)),1,.54,.16,1,tmp);
      }
    }
  }
  function render(event,cam,ground,weather){
    const {surface,sea,miss,forward,p,phase,age:t}=event;
    if(event.hostile&&!surface)return interception(p,t,event.scale,phase,cam);
    const size=surface?2.18*event.scale:1;
    const flame=1-fade(.097,surface?2.12:1.077,t);
    if(surface){
      waves.add(event,cam,ground);
      if(event.water){
        // White mist hangs in the air after the denser jets rain back
        // into the water. A clear-water detonation has no fuel or panels.
        const H=100*event.scale**1.16,peak=.35+.96*Math.sqrt(event.scale),q=t/peak;
        if(q>=3.73||t>=6.1)return;
        spray.add(p,t,H,peak,phase,weather);
        const billow=1-Math.exp(-3*q);
        const opacity=(1-fade(.64,3.73,q))*(1-fade(4.4,6.1,t));
        const n=Math.max(10,Math.ceil(31/Math.sqrt(budget)));
        for(let i=0;i<n;i++){
          const part=particles[i],a=phase+i*2.39996;
          const rim=i%2,reach=H*billow*(rim?.31+.28*part.seed:.11*part.seed);
          const y=H*billow*(rim?.042+.049*part.arc:.16+.49*part.spread)*(1-fade(1.38,3.7,q));
          const wind=t*t*(.71+.66*part.seed);
          at.set(p.x+reach*Math.sin(a)-wind,p.y+y,p.z+reach*Math.cos(a)-wind*.28);
          const r=H*(.04+billow*(.092+.17*part.arc+.047*q));
          fire.add(at,r,opacity*(rim?.67:.54),t*.38,0,part.roll+a,3,p);
        }
        return;
      }
      eruption(event,cam);
      if(event.hostile)return;
    }else airborne(event,flame);
    // Water thrown up by a hull strike breaks into an irregular fan of
    // bright spray around the lower, black portion of the smoke column.
    if(sea&&t<2.54)for(let i=0;i<(miss?13:26)/budget;i++){
      const part=particles[43+i],h=part.arc;
      const reach=drag(t,.794)*(43+83*h)*event.scale*1.39;
      const angle=i*2.39996+phase;
      for(let j=1;j<=4;j++){
        const k=j*.25;
        at.set(p.x+Math.sin(angle)*reach*k,1+event.scale*((95+72*part.seed)*k*t*(1-h*.84)-49*t*t*k),p.z+Math.cos(angle)*reach*k);
        if(at.y<0)continue;
        fire.add(at,3+6.1*t+8.83*(1-k),(.83-.33*k)*(1-fade(.49,2.28,t)),t*.48,0,part.roll+j,3);
      }
      at.set(p.x+Math.sin(angle)*reach,1.3,p.z+Math.cos(angle)*reach);
      fire.add(at,4+8*t,.79*(1-fade(.37,2.54,t)),t*.46,0,part.roll,3);
    }
    // Burning panels and fast fragments. Sampling the same ballistic path
    // for each smoke knot keeps the trail connected as the wreckage falls.
    for(let i=0;i<(miss?21:particles.length)/budget;i++){
      const part=particles[i],age=t-part.delay;
      const chunk=i<30/budget,smoker=i<14/budget;
      if(age<=0||age>(chunk?4.71:1.09))continue;
      const speed=(chunk?38+158*part.spread:127+209*part.arc)*(surface?1.44*event.scale:1);
      axis.copy(part.dir).multiplyScalar(speed);
      if(surface)axis.y=Math.abs(axis.y)*.94+21;
      else axis.addScaledVector(forward,53+99*part.seed);
      const damping=chunk?.564+.507*part.arc:1.13+part.seed;
      const locate=(dst,q)=>{
        dst.copy(p).addScaledVector(axis,drag(q,damping));
        if(chunk&&event.stations)dst.add(event.stations[i%event.stations.length]);
        dst.y-=(surface?10.8:8.2)*q*q;
        return dst;
      };
      locate(at,age);
      if(surface&&at.y<event.floor)continue;
      if(chunk&&fragments.count<108){
        const k=size*(.479+1.326*part.arc)*(1-fade(3.159,4.71,t));
        dummy.position.copy(at);dummy.scale.set(k,k*.661,k*(.812+.72*part.arc));
        dummy.rotation.set(part.rate*age,phase+part.roll+age*1.96,part.rate*age*.58);
        dummy.updateMatrix();
        fragments.setMatrixAt(fragments.count,dummy.matrix);
        fragments.setColorAt(fragments.count,tint.copy(plank).lerp(hot,flame*part.arc));fragments.count++;
      }
      const remain=1-fade(chunk?.47:.095,chunk?(surface?2.55:1.41)+part.seed:1.015,age);
      glow.add(at,size*(chunk?3.64+4.27*part.seed:1.69),remain*1.134,1,.48+.31*part.seed,.111);
      locate(tmp,Math.max(0,age-(chunk?.047:.087)*(surface?1.6:1)));
      glow.add(at,size*(chunk?2.93:1.373),.963*remain,1,.281,.047,1,tmp);
      if(smoker&&age<3.9){
        for(let j=0;j<12;j++){
          const linger=(surface?.062:.0386)*j;
          if(linger>age)break;
          locate(tmp,age-linger);
          tmp.y+=linger*5.36;
          const heat=(.832-.54*linger)*remain;
          const depth=(1-j/12)*.77*(1-fade(1.24,3.71,age));
          fire.add(tmp,(surface?1.37:1)*(2.7+linger*9.06),depth,age,heat,part.seed*13+.035*j);
        }
      }
    }
  }
  let current;
  return {
    reset(){events.length=0;previous=Infinity;previousMiss=-Infinity;fragments.visible=false;waves.begin();spray.begin()},
    draw(m,time,cam,ground,weather){
      waves.begin();
      spray.begin();
      const missAge=time-m.burstTime;
      // Free-flight missile strikes already enter the manual impact list.
      if(!m.burstWater&&(m.bombMiss||(m.id===5||m.storyFlight)&&m.burstGround)&&m.burst&&
          missAge>=0&&missAge<3.25&&previousMiss!==m.burstTime&&!recordedBurst(m)){
        trigger(m,time,missAge,ground,true);
        previousMiss=m.burstTime;
      }
      const age=m.blastAge??0;
      if(m.blast&&age>=0&&age<6.15){
        if(previous===Infinity||age<previous-.001)current=trigger(m,time,age,ground);
        previous=age;
        current.age=age;
      }else previous=Infinity;
      fragments.count=0;
      const manual=m.impacts||[];
      budget=Math.max(1,manual.length+events.length);
      for(const hit of manual){
        const age=time-hit.time,p=hit.pos;
        if(age<0||age>6.15)continue;
        if(events.some(e=>Math.abs(e.start-hit.time)<.1&&p.distanceToSquared(e.p)<4))continue;
        const water=hit.kind==='water'||(!hit.kind&&hit.sea);
        const sea=water||hit.kind==='ship'||(hit.sea??p.y<1),air=hit.kind==='air';
        render({p,age,sea,water,surface:!air,hostile:hit.hostile,scale:hit.scale??1,phase:tau*Math.sin(p.x*.18+p.z*.3),
          forward:north,floor:sea?0:ground?.(p.x,p.z)??p.y},cam,ground,weather);
      }
      for(let i=events.length-1;i>=0;i--){
        const ev=events[i];
        if(previous===Infinity||ev!==current)ev.age=Math.max(ev.age,time-ev.start);
        if(ev.age>(ev.miss?3.25:6.15)){events.splice(i,1);continue}
        render(ev,cam,ground,weather);
      }
      waves.end();
      spray.end();
      fragments.visible=fragments.count>0;
      if(fragments.visible){
        fragments.instanceMatrix.needsUpdate=true;
        fragments.instanceColor.needsUpdate=true;
      }
    }
  };
}

// Near rocket motors briefly share the player depth pass. Everything else
// remains in the landscape so terrain and weather can hide a distant contact.
export function pursuit(landscape,planeScene,volume){
  const uniform={clock:{value:0},eddy:{value:vaporMap()},lightTint:{value:new T.Color()}};
  const plume=billows(landscape,728,uniform,false);
  const flare=billows(landscape,624,uniform,true);
  const nearby=billows(planeScene,64,uniform,true,true);
  const nearPuff=billows(planeScene,18,uniform,false,true);
  const smoke=ribbons(landscape,uniform),closeSmoke=ribbons(planeScene,uniform,true);
  const batches=[plume,flare,nearby,nearPuff,smoke,closeSmoke];
  const explosion=breakup(landscape,plume,flare,uniform,nearPuff,nearby);
  const prototype=drone(),missile=rocketModel(Infinity);
  // Independent draw ranges for the cold engine and scope LOD, sharing
  // every vertex and material with the first contact. No second airframe
  // or wake is allocated until an additional aircraft is actually present.
  function sharedShell(mesh){
    const shell=mesh.clone(false),g=mesh.geometry,copy=new T.BufferGeometry();
    for(const key in g.attributes)copy.setAttribute(key,g.attributes[key]);
    copy.setIndex(g.index);copy.boundingSphere=g.boundingSphere;
    shell.geometry=copy;
    return shell;
  }
  function createTarget(index){
    const target=index?sharedShell(prototype.target):prototype.target;
    const detail=index?sharedShell(prototype.detail):prototype.detail;
    const tracks=[];
    for(const s of side){
      tracks.push(stream(0,V(s*1.374,-.057,6.01),s*6.65+index*11));
      tracks.push(stream(1,V(s*7.643,.592,5.538),s*12.74+index*11));
    }
    target.visible=false;landscape.add(target);
    return {target,detail,tracks,id:null,gear:null};
  }
  const craft=[createTarget(0)];
  function clearTracks(rig){
    for(const trace of rig.tracks){trace.nodes.length=0;trace.run=0}
  }
  const flights=new Map(),standard=[],pod=[];
  const pools=new Map(['missileSprint','missileCruise','missileLite','missileHeavy','rocketPod'].map(id=>[id,id==='rocketPod'?pod:[]]));
  const p=V(),tail=V(),aim=V();
  let owner=null,previous=-1,counter=0,nova;
  function recycle(entry){
    entry.model.visible=false;
    entry.pool.push(entry.model);
  }
  function reset(){
    explosion.reset();nova?.reset();
    for(const rig of craft){
      rig.target.visible=false;rig.id=null;
      clearTracks(rig);
    }
    for(const entry of flights.values())recycle(entry);
    flights.clear();
    counter=0;
    for(const layer of batches){layer.begin();layer.end()}
  }
  function track(trace,time,cam){
    trace.expire(time);
    if(trace.nodes.length>1){
      smoke.write(trace,time,cam,false);closeSmoke.write(trace,time,cam,true);
    }
  }
  function updateTarget(rig,m,time,cam,observer,jet){
    const {target,detail,tracks}=rig;
    const pos=m.sandbox?jet?.pos:m.target;
    target.visible=!!pos&&(m.sandbox||!m.blast&&!m.hit);
    if(!target.visible)return;
    if(m.sandbox&&target.position.distanceToSquared(pos)>600*600)clearTracks(rig);
    target.position.copy(pos);
    const rotation=jet?.rot||m.rotation;
    if(rotation)target.quaternion.copy(rotation);
    else target.rotation.set(0,Math.PI*.5-.34*Math.cos(.046*time),.27*Math.sin(.046*time),'YXZ');
    const d=cam.position.distanceTo(target.position),phase=jet?.servicePhase;
    const extension=fade(0,1,jet?.gear||0);
    const scale=mix(droneScale(m.id===5&&observer?observer.distanceTo(pos):d),1,extension);
    target.scale.setScalar(scale);
    // The main view and scope share this scene. Use apparent size in
    // the main lens, keeping only large fittings on a locked distant jet.
    const span=d*2*Math.tan((cam.fov??52)*Math.PI/360)/((cam.zoom||1)*scale);
    detail.visible=span<179||!!m.sensor&&target.position.distanceToSquared(m.sensor)<32**2;
    if(detail.visible){
      if(!detail.parent)target.add(detail);
      // Layer 1 belongs to the sensor camera. Avoid paying for the
      // sight's magnified contacts again in the distant main view.
      detail.layers.set(span<179?0:1);
      detail.geometry.setDrawRange(0,span<74?detail.geometry.index.count:prototype.scopeCount);
    }
    let gear=rig.gear;
    if(extension>0&&!gear){
      gear=rig.gear=undercarriage();target.add(gear);
    }
    if(gear){
      gear.visible=extension>0;
      gear.position.y=.93*(1-extension);
      gear.scale.y=.86+.14*extension;
    }
    const parked=phase==='refuel',cold=parked||jet?.fuel===0;
    target.geometry.setDrawRange(0,cold?target.userData.coldCount:target.geometry.index.count);
    if(parked){
      clearTracks(rig);
      return;
    }
    const power=cold?0:phase==='approach'?.12:phase==='launch'?fade(0,12,jet.speed):
      phase?.52+.48*(jet.burner||0):1;
    // Glacier Pursuit's two energy calls come at .48 and .82 fatigue.
    // The recorder keeps the chase progress (.93 * fatigue) on tape.
    const fatigue=m.id===5?(m.fatigue??(m.ratio||0)/.93):0;
    const tired=fade(.37,.59,fatigue),spent=fade(.74,.90,fatigue);
    const strain=.46*tired+.54*spent;
    if(power>.3&&!extension)for(const trace of tracks){
      const soot=trace.type===0&&strain?strain*(.76+.24*Math.sin(9*time+trace.seed)):0;
      trace.place(target,time,soot);
    }
    // Keep the distant burner pair visible without putting a screen-space icon
    // on the range target. Distinct hot cores sit inside a wider exhaust haze.
    for(const s of side){
      const flicker=spent?.16*spent*Math.sin(9*time+s*6.65):0;
      const f=power*(1-.55*strain-flicker)*(.821+.117*Math.sin(113*time+s)+.062*Math.sin(71*time+s*1.95));
      p.set(s*1.374,-.057,5.974).multiplyScalar(scale).applyQuaternion(target.quaternion).add(target.position);
      tail.set(s*1.374,-.057,6.39+f*1.77).multiplyScalar(scale).applyQuaternion(target.quaternion).add(target.position);
      const cone=.742*scale+d*.00083;
      flare.add(p,cone,f*1.097,1,.369,.119,1,tail);
      flare.add(p,cone*1.256,f*1.11,1,.481,.122);
      flare.add(p,cone*2.914,.35*f,1,.179,.042);
      p.set(7.643*s,.592,5.562).multiplyScalar(scale).applyQuaternion(target.quaternion).add(target.position);
      const strobe=.136+.864*Math.exp(-58*(time*1.86%1));
      flare.add(p,.33*scale+d*.00197,strobe,1,.059,.015);
    }
  }
  function launch(r,pool,id){
    const model=pool.pop()||(pool===standard?missile.clone():pool===pod?podRocket():guidedModel(id));
    model.traverse(o=>{o.castShadow=false});
    const exhaust=pool===standard?1.64:pool===pod?.83:id==='missileHeavy'||id==='missileCruise'?1.81:1.37;
    const wake=stream(2,V(0,0,exhaust+.311),++counter*3.739);
    const entry={model,wake,pool,exhaust,active:true};
    flights.set(r,entry);return entry;
  }
  // Small course corrections about the simulated path, in the round's
  // local frame. Age and serial survive replay and network interpolation.
  // Keep all collision, guidance and server positions authoritative.
  function trim(model,round,d){
    const age=round.age||0;
    if(age<=.04||d>=46)return;
    const seed=(round.serial>>>0)*2.4;
    const gain=fade(.04,.43,age)*(1-fade(14,46,d));
    const t=age*(round.store==='missileHeavy'?.82:round.store==='rocketPod'?1.24:1);
    const a=4.83*t+seed,b=8.95*t-seed,c=5.96*t-.67*seed,e=12.44*t+seed;
    const x=.31*Math.sin(a)+.115*Math.sin(b),y=.21*Math.sin(c)+.067*Math.sin(e);
    model.translateX(gain*x).translateY(gain*y);
    // Let the nose lead each correction and ease off the roll as the
    // motor settles. The nozzle, flame and smoke all use this same pose.
    model.rotateY(-gain*(.008*Math.cos(a)+.005*Math.cos(b)))
      .rotateX(gain*(.006*Math.cos(c)+.004*Math.cos(e)))
      .rotateZ(gain*(.105*Math.sin(a-.5)+.17*Math.sin(e)/(1+5*age)));
  }
  function updateRockets(m,time,cam){
    for(const entry of flights.values())entry.active=false;
    // Network shots already travel in m.rockets. Solo incoming rounds
    // stay out of the pilot's ammo, lock, follow-camera and release lists.
    if(!m.networkFrame&&m.incoming?.hostile&&m.incoming.rot&&m.incoming.pos)
      drawRound(m.incoming,true);
    if(m.rockets)for(const rocket of m.rockets)drawRound(rocket,false);
    if(m.manualShots)for(const rocket of m.manualShots)drawRound(rocket,false);
    function drawRound(rocket,inbound){
      if(rocket.kind==='bomb')return;
      // Replay can reuse a pose object for a later round from a different rail.
      const pool=pools.get(rocket.store)??standard;
      // A fresh replay pose still belongs to the same airborne missile.
      const key=inbound?rocket.serial:rocket;
      let entry=flights.get(key);
      if(entry&&entry.pool!==pool){recycle(entry);entry=null}
      if(!entry)entry=launch(key,pool,rocket.store);
      entry.active=true;
      const {model,wake,exhaust}=entry;
      const d=cam.position.distanceTo(rocket.pos);
      if(pool===standard)model.geometry=rocketGeometry(d);
      const close=d<Math.max(13,cam.near*(inbound?1.6:1)+5);
      const layer=close?nearby:flare,scene=close?planeScene:landscape;
      if(inbound)model.layers.enable(inboundLayer);
      else model.layers.disable(inboundLayer);
      if(model.parent!==scene)scene.add(model);
      const s=1+1.143*fade(46,722,d);
      model.scale.setScalar(s);model.position.copy(rocket.pos);model.quaternion.copy(rocket.rot);model.visible=true;
      if(!inbound)trim(model,rocket,d);
      wake.place(model,time);
      const t=rocket.age||0,pulse=.892+.079*Math.sin(t*118)+.029*Math.cos(t*67);
      const flame=(1-.27*fade(.134,1.71,t))*pulse;
      p.set(0,0,exhaust*s).applyQuaternion(model.quaternion).add(model.position);
      const motor=pool===pod?.54:exhaust===1.81?1.1:1;
      tail.set(0,0,(exhaust+.09+4.77*flame*motor)*s).applyQuaternion(model.quaternion).add(model.position);
      layer.add(p,(.346*s+d*.00158)*motor,1.62*flame,1,.63,.143,1,tail);
      layer.add(p,(.76*s+d*.00362)*motor,.93*flame,1,.401,.061);
      layer.add(p,(.37*s+d*.00181)*motor,1.443*flame,1,.901,.56);
      if(t<.295){
        aim.lerpVectors(p,tail,.314);
        layer.add(aim,3.685*motor,1.29*(1-fade(.019,.295,t)),1,.434,.153);
      }
      // A brief ignition flash and expanding exhaust stay on the launch
      // point as the enemy banks away. The motor and ribbon follow the round.
      if(inbound&&rocket.start&&t<.75){
        const start=rocket.start,release=1-fade(.04,.75,t);
        flare.add(start,7+cam.position.distanceTo(start)*.005,
          1.83*(1-fade(.018,.16,t)),1,.61,.27);
        for(let i=0;i<5;i++){
          const a=i*2.4;
          p.set(Math.sin(a)*(1+7*t),t*(i-1),Math.cos(a)*(1+7*t)).add(start);
          plume.add(p,1.8+8*t,release*.62,t,0,a,3);
        }
      }
    }
    for(const [rocket,entry] of flights){
      entry.model.visible=entry.active;
      track(entry.wake,time,cam);
      if(!entry.active&&!entry.wake.nodes.length){
        recycle(entry);flights.delete(rocket);
      }
    }
  }
  return (f,m,dt,cam,w)=>{
    if(!m||!m.storyFlight&&!m.sandbox&&!m.incoming&&!m.rockets?.length&&!m.manualShots?.length&&!m.impacts?.length&&!m.novaBlasts?.length&&![3,5,7,9,10,11].includes(m.id)){
      if(owner){reset();owner=null}
      return;
    }
    const time=(f.time??previous+dt)+(f.crashTime||0);
    if(m!==owner||time<previous){reset();owner=m}
    previous=time;
    uniform.clock.value=time;
    const c=uniform.lightTint.value;
    c.copy(w.ambient).multiplyScalar(.529);
    c.r+=.443+.19*w.sunlight.r;c.g+=.445+.197*w.sunlight.g;c.b+=.453+.206*w.sunlight.b;
    for(const layer of batches)layer.begin();
    if(m.storyFlight||m.id===2||m.id===6||m.id===7||m.id>=9||m.id===0&&!m.sandbox){
      for(const rig of craft)rig.target.visible=false;
    }else{
      const jets=m.sandbox&&m.foes;
      if(jets){
        // The selected enemy moves to the front of the list. Keep each
        // physical airframe and its trails assigned to the same pilot.
        for(const rig of craft){
          rig.target.visible=false;
          if(rig.id!=null&&!jets.some(j=>j.id===rig.id))rig.id=null;
        }
        for(const jet of jets){
          let rig=craft.find(slot=>slot.id===jet.id);
          if(!rig){
            rig=craft.find(slot=>slot.id==null);
            if(!rig){rig=createTarget(craft.length);craft.push(rig)}
            clearTracks(rig);rig.id=jet.id;
          }
          updateTarget(rig,m,time,cam,f.pos,jet);
        }
      }else{
        // A pilot may disable the second enemy in the middle of a sortie.
        // Do not join the old lead's wake to the new single contact.
        if(craft[0].id!=null){
          if(craft[0].id!==m.foe?.id)clearTracks(craft[0]);
          craft[0].id=null;
        }
        for(let i=1;i<craft.length;i++){
          const wing=craft[i];
          wing.target.visible=false;
          if(wing.id!=null){clearTracks(wing);wing.id=null}
        }
        updateTarget(craft[0],m,time,cam,f.pos,m.sandbox?m.foe:null);
      }
      for(const rig of craft)for(const trace of rig.tracks)track(trace,time,cam);
    }
    updateRockets(m,time,cam);
    // A self-destruct has a single brief flash, no aircraft debris.
    const age=time-m.burstTime;
    if(!m.burstWater&&!m.bombMiss&&!m.burstGround&&m.burst&&age>=0&&age<1.3&&!recordedBurst(m)){
      const flash=Math.exp(-age*13);
      flare.add(m.burst,18+59*age,1.55*flash,1,.8,.42);
      flare.add(m.burst,79+94*age,.64*flash,1,.57,.2,3);
      for(let i=0;i<9;i++){
        const angle=i*2.4,r=(3+i*.64)*(1-Math.exp(-age*7));
        p.copy(m.burst);
        p.x+=Math.sin(angle)*r;p.z+=Math.cos(angle)*r;p.y+=age*5+(i-4)*r*.26;
        plume.add(p,6+9*age,.54*(1-fade(.1,1.3,age)),age*.84,flash,angle,3);
      }
    }
    explosion.draw(m,time,cam,f.ground,w);
    if(m.novaBlasts?.length&&!nova)nova=novaEffects(landscape,volume,uniform.eddy,flare);
    nova?.draw(m.novaBlasts,time,cam,f.ground,w);
    for(const layer of batches)layer.end();
    return nearPuff.visible||!!(m.incoming?.hostile&&nearby.visible);
  };
}
