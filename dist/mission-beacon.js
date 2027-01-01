import * as T from './three.module.js';
import {assembly,dish,iron,rubber,alloy,ivory,ochre,vermilion,red,warm,sides,halfPi,up} from './ground-kit.js';

const zinc=0xabb4b2, slate=0x566468, concrete=0x989994, enamel=0xc0c7c3,
  primer=0x793e32, brass=0xb68641, ceramic=0x658285;
const hex=new T.CylinderGeometry(1,1,1,6);
const ring=new T.TorusGeometry(1,.028,6,24);
const hoop=new T.TorusGeometry(.43,.023,5,14,Math.PI);
const lathe=(profile,n=24)=>new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),n);
const roof=lathe([[.19,.03],[.86,.03],[.89,.06],[.88,.12],[.31,.26],[.19,.26]]);
// Follow the hood's 15-degree facets, just clear of the metal. Leave
// vermilion margins at the crown, outside lip and folded seams.
const roofStripe=new T.LatheGeometry([
  new T.Vector2(.836,.137),new T.Vector2(.36,.254)
],2,-Math.PI/12,Math.PI/6);
const lens=lathe([[.59,0],[.65,.058],[.65,.09],[.59,.105]]);
const cap=lathe([[.001,0],[.1,0],[.1,.02],[.079,.055],[.038,.072],[.001,.075]],12);
const tilt=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),halfPi);
const flat=tilt.clone().invert(),plate=new T.PlaneGeometry();
const treadStripe=new T.PlaneGeometry().applyMatrix4(new T.Matrix4().makeShear(0,0,1,0,0,0));
const gateAngle=Math.PI/8;
// Cut the ladder well through all three deck courses. The inner cylinder
// overlaps the sector, leaving a curved sill under the lantern base.
const deckSector=new T.CylinderGeometry(1,1,1,28,1,false,gateAngle,Math.PI*2-2*gateAngle);

// Folded sheet-metal panels and precast sections with clipped corners.
function panelShape(w,h,d,c){
  const x=w/2,z=d/2;
  const outline=[[x-c,z],[-x+c,z],[-x,z-c],[-x,c-z],[c-x,-z],[x-c,-z],[x,c-z],[x,z-c]];
  const g=new T.BufferGeometry(),p=[],indices=[];
  function face(...points){
    const start=p.length/3;
    for(const point of points)p.push(...point);
    for(let i=2;i<points.length;i++)indices.push(start,start+i-1,start+i);
  }
  const top=outline.map(([a,b])=>[a,h/2,b]),bottom=outline.map(([a,b])=>[a,-h/2,b]);
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    face(bottom[i],top[i],top[j],bottom[j]);
  }
  face(...top.reverse());
  face(...bottom);
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function beacon(){
  const kit=assembly('Radio beacon'),{box,drum,bar,part,finish}=kit;
  const detail=assembly('Weather instruments, radio feeds and service gear');
  const panel=(t,x,y,z,w,h,d,c)=>part(panelShape(w,h,d,c),t,x,y,z,1,1,1);
  const bolt=(x,y,z,r=.035,q)=>part(hex,zinc,x,y,z,r,.031,r,q);
  function cable(t,width,...points){
    for(let i=1;i<points.length;i++)bar(t,points[i-1],points[i],width);
  }
  panel(0x646964,0,.065,0,4.74,.13,4.74,.17);
  panel(concrete,0,.265,0,4.8,.27,4.8,.19);
  panel(0xb3b3a8,0,.41,0,4.74,.02,4.74,.18);
  panel(iron,0,.495,0,2.68,.15,2.46,.13);
  panel(ivory,0,1.3,0,2.44,1.48,2.22,.09);
  panel(vermilion,0,1.85,0,2.46,.17,2.24,.09);
  panel(rubber,0,2.04,0,2.62,.09,2.4,.1);
  panel(slate,0,2.15,0,2.71,.145,2.47,.13);
  panel(alloy,0,2.23,0,2.66,.031,2.42,.11);
  panel(iron,0,2.25,0,2.47,.015,2.24,.1);

  box(rubber,0,1.156,1.13,1.84,1.212,.086);
  box(iron,0,.48,1.43,1.89,.12,.47);
  for(let i=0;i<6;i++)box(alloy,0,.55,1.24+.073*i,1.85,.02,.046);
  for(const s of sides){
    const x=.45*s;
    box(slate,x,1.15,1.18,.874,1.18,.055);
    box(alloy,x,1.16,1.209,.796,1.099,.021);
    box(enamel,x,1.428,1.222,.695,.463,.016);
    box(iron,.135*s,1.127,1.233,.108,.346,.04);
    for(const y of [1.01,1.25])box(zinc,.135*s,y,1.27,.047,.048,.073);
    box(rubber,.135*s,1.13,1.307,.051,.274,.035);
    for(const y of [.76,1.51]){
      box(iron,.877*s,y,1.217,.128,.136,.027);
      drum(zinc,.888*s,y,1.241,.023,.181);
    }
    for(let j=0;j<4;j++)box(slate,.525*s,.729+j*.064,1.236,.47,.03,.039,-.41);
    // Filter housings with recessed slats and an overhanging drip edge.
    box(iron,s*1.23,1.153,0,.09,1.046,1.67);
    box(rubber,s*1.282,1.147,0,.027,.944,1.55);
    for(let j=0;j<8;j++)box(j%2?alloy:zinc,s*1.324,.75+j*.114,0,.135,.044,1.49,0,0,s*-.43);
    box(slate,1.32*s,1.707,0,.247,.047,1.758,0,0,-s*.12);
    for(const d of sides){
      box(slate,s*1.18,1.284,d*1.042,.155,1.436,.148);
      box(zinc,s*1.22,1.268,d*1.083,.091,1.384,.085);
      box(slate,s*1.322,1.144,d*.776,.11,1,.066);
      panel(slate,s*.61,2.322,d*.61,.399,.131,.399,.056);
      box(zinc,s*.61,2.399,d*.61,.36,.03,.36);
      for(const i of sides)for(const j of sides)bolt(s*.61+i*.129,2.428,d*.61+j*.129);
      // Reflective bollards on anchored pads.
      const bx=2*s,bz=2*d;
      panel(iron,bx,.466,bz,.413,.092,.413,.055);
      for(const i of sides)for(const j of sides)bolt(bx+i*.141,.526,bz+j*.141,.03);
      drum(slate,bx,.557,bz,.139,.09);
      drum(ochre,bx,.952,bz,.096,.717);
      drum(rubber,bx,1.1,bz,.102,.18);
      drum(ivory,bx,1.291,bz,.102,.08);
      part(cap,iron,bx,1.331,bz,1,1,1);
      box(slate,s*1.773,.422,d*1.21,1.08,.004,.016);
      box(slate,s*1.32,.422,d*1.79,.016,.004,1.14);
    }
    box(0xbd8734,s*1.537,.425,0,.086,.01,1.975);
  }
  box(ochre,-.46,1.426,1.239,.297,.27,.014);
  cable(rubber,.033,[-.435,1.529,1.255],[-.503,1.421,1.255],[-.426,1.421,1.255],[-.486,1.33,1.255]);
  box(iron,.526,1.452,1.24,.424,.17,.029);
  for(let i=0;i<3;i++)box(i===2?ochre:zinc,.51,1.495-i*.044,1.259,.31-i*.071,.018,.012);
  box(iron,0,1.93,1.2,.563,.19,.2);
  box(warm,0,1.905,1.313,.433,.098,.048,0,0,0,true);
  box(slate,0,2,1.287,.623,.038,.225);
  // Corner lifting eyes, rainwater leaders and earthing straps.
  for(const s of sides){
    for(const d of sides){
      const x=1.062*s,z=.956*d;
      panel(slate,x,2.279,z,.213,.047,.182,.026);
      part(new T.TorusGeometry(.054,.015,6,12),zinc,x,2.335,z,1,1,1);
      for(const y of [.69,1.174,1.655,1.903]){
        bolt(s*1.208,y,d*1.134,.027,tilt);
      }
    }
    drum(alloy,s*1.07,1.39,-1.207,.053,1.39);
    for(const h of [.725,1.145,1.77,1.972]){
      drum(slate,s*1.07,h,-1.207,.068,.043);
      box(iron,s*1.07,h,-1.159,.13,.038,.105);
    }
    bar(zinc,[s*1.07,.706,-1.207],[s*1.07,.521,-1.454],.093);
    for(let i=0;i<7;i++)box(iron,s*1.07,.428,-1.47-i*.055,.308,.015,.028);
    cable(brass,.032,[s*.61,2.512,-.61],[s*.845,2.294,-.859],[s*.88,2.293,-1.27],
      [s*.881,2.023,-1.291],[s*.954,1.814,-1.203],[s*.954,.613,-1.203],[s*.954,.428,-1.303]);
    drum(brass,s*.954,.468,-1.303,.071,.095);
    for(const d of sides)bar(slate,[s*.61,2.775,d*.61],[s*1.062,2.295,d*.704],.072);
    // Raised cable tray over the roof.
    for(let i=0;i<4;i++)box(alloy,s*.894,2.277,i*.323-.48,.219,.04,.306);
    for(const edge of [-.123,.123])box(iron,s*.894+edge,2.282,0,.027,.06,1.31);
  }
  // Rear service bay, armored conduit and roof cable glands.
  box(iron,0,1.149,-1.137,1.85,1.16,.073);
  for(let i=0;i<7;i++)box(alloy,-.286,.725+i*.138,-1.206,1.106,.065,.132,.36);
  box(enamel,.58,1.191,-1.241,.514,.761,.145);
  box(slate,.58,1.196,-1.324,.419,.639,.027);
  box(rubber,.581,1.334,-1.345,.272,.153,.03);
  for(let i=0;i<3;i++){
    const x=.444+i*.136;
    drum(i?ochre:red,x,1.086,-1.352,.036,.041,halfPi);
    drum(brass,x,.769,-1.246,.046,.095);
    cable(iron,.053,[x,.746,-1.246],[x,.642,-1.246],[x,.572,-1.332],[x,.555,-1.565],[x,.423,-1.682]);
  }

  // Continuous feeder bundle, ladder standoffs and fall protection cage.
  for(const s of sides){
    box(iron,s*.26,7.158,.788,.055,9.826,.055);
    box(zinc,s*.26,7.158,.819,.039,9.826,.01);
    for(let i=0;i<5;i++)bar(slate,[s*.26,2.43+i*2.28,.788],[s*.61,2.43+i*2.28,.61],.046);
  }
  for(let i=0;i<27;i++){
    const y=2.47+i*.35;
    drum(alloy,0,y,.783,.027,.544,0,halfPi);
    for(const s of sides)bolt(s*.26,y,.829,.027,tilt);
  }
  // Rail-mounted lifeline, tensioners and eye brackets.
  drum(zinc,.154,7.04,.858,.012,9.241);
  for(let i=0;i<6;i++){
    const h=2.47+i*1.75;
    box(slate,.164,h,.84,.119,.039,.103);
    drum(ochre,.154,h,.858,.032,.142);
  }
  for(let i=0;i<7;i++){
    const y=4.887+i*1.1;
    part(hoop,i===0?ochre:alloy,0,y,.774,1,1,1,tilt);
    for(const s of sides){
      box(slate,.34*s,y,.774,.211,.065,.046);
      bolt(s*.4,y,.807,.024,tilt);
    }
  }
  for(const a of [-1.57,-.785,0,.785,1.57])box(slate,.43*Math.sin(a),8.187,.774+.43*Math.cos(a),.034,6.647,.033);
  for(let j=0;j<3;j++){
    const x=(j-1)*.103;
    drum(slate,x,2.326,-.41,.051,.149);
    drum(j===1?slate:rubber,x,7.035,-.41,.038,9.327);
  }
  for(let i=0;i<4;i++){
    const y=2.2+i*2.4,t=i%2?vermilion:ivory,shade=i%2?primer:alloy;
    for(const s of sides){
      for(const d of sides){
        box(t,s*.61,y+1.2,d*.61,.13,2.4,.13);
        box(shade,s*.673,y+1.2,d*.674,.029,2.29,.029);
        box(iron,s*.61,y+2.4,d*.61,.21,.206,.21);
        box(shade,s*.61,y+2.4,d*.61,.243,.064,.243);
        box(t,s*.61,y+2.4,d*.61,.256,.032,.256);
        for(const k of sides){
          bolt(s*.61,y+2.4+k*.067,d*.722,.028,tilt);
          bolt(s*.722,y+2.4+k*.067,d*.61,.028,new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),halfPi));
        }
      }
      bar(t,[s*.635,y,-.61],[s*.635,y+2.4,.61],.089);
      bar(t,[-.61,y,s*.635],[.61,y+2.4,s*.635],.089);
      bar(t,[s*.544,y,.61],[s*.544,y+2.4,-.61],.084);
      bar(t,[.61,y,s*.544],[-.61,y+2.4,s*.544],.084);
      box(t,s*.61,y+2.4,0,.13,.13,1.3);
      box(t,0,y+2.4,s*.61,1.3,.13,.13);
      box(shade,s*.681,y+1.2,0,.035,.217,.161);
      box(shade,0,y+1.2,s*.681,.161,.217,.035);
      bolt(0,y+1.2,s*.707,.04,tilt);
      drum(zinc,s*.707,y+1.2,0,.039,.032,0,halfPi);
      // Bolted splice plates tie angle braces to the horizontal rails.
      for(const d of sides){
        const x=d*.482;
        box(shade,x,y+2.183,s*.686,.129,.232,.027,0,0,-d*.47);
        for(const j of sides)bolt(x+d*j*.029,y+2.183+j*.059,s*.708,.027,tilt);
      }
    }
    for(const h of [y+1.2,y+2.318])box(alloy,0,h,-.442,.379,.064,.211);
  }

  // Side-mounted microwave links and their coax drops.
  for(const s of sides){
    const h=s>0?8.23:5.8;
    bar(iron,[s*.61,h-.58,0],[s*1.17,h,0],.13);
    bar(iron,[s*.61,h+.32,0],[s*1.17,h,0],.13);
    drum(slate,1.024*s,h,0,.125,.481);
    const axis=[s,.14,.32],normal=new T.Vector3(...axis).normalize();
    dish(kit,1.25*s,h,0,.8,axis);
    const q=new T.Quaternion().setFromUnitVectors(up,normal);
    const point=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(q).add(new T.Vector3(1.25*s,h,0)).toArray();
    // Petal joints follow the reflector's curve out to the rim bolts.
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,x=Math.sin(a),z=Math.cos(a);
      const at=(r,y)=>point(r*x,y,r*z);
      detail.bar(zinc,at(.069,.012),at(.27,.027),.011);
      detail.bar(zinc,at(.27,.027),at(.535,.083),.011);
      detail.bar(zinc,at(.535,.083),at(.767,.181),.011);
      detail.part(hex,slate,...at(.762,.18),.024,.022,.024,q);
    }
    detail.part(ring,zinc,...point(0,.692,0),.108,.108,.108,q.clone().multiply(tilt));
    for(let j=0;j<4;j++)detail.part(hex,j%2?brass:iron,...point(0,.601+j*.034,0),.092,.019,.092,q);
    part(ring,slate,...point(0,.139,0),.796,.796,.796,q.clone().multiply(tilt));
    part(hex,alloy,...point(0,.548,0),.119,.06,.119,q);
    part(hex,rubber,...point(0,.749,0),.072,.033,.072,q);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,x=Math.sin(a),z=Math.cos(a);
      bar(iron,point(.21*x,-.108,.21*z),point(.55*x,-.058,.55*z),.046);
      bar(zinc,point(.55*x,-.058,.55*z),point(.779*x,.126,.779*z),.039);
    }
    cable(rubber,.047,point(0,.63,0),point(0,.166,.741),point(0,.13,.817),point(0,.021,.779),
      point(0,-.155,.4),[1.02*s,h-.16,.06],[.925*s,h-.565,.026],[.701*s,h-.675,-.04],[0,h-.59,-.41]);
    // Sector panel and clamp saddles.
    box(iron,s*.71,10.42,0,.23,1.14,.18);
    panel(enamel,s*.89,10.42,0,.17,1.61,.41,.056);
    box(ivory,s*.975,10.42,0,.028,1.561,.291);
    for(const d of sides){
      const mount=10.42+d*.459;
      box(slate,s*.61,mount,0,.123,.091,1.24);
      bar(zinc,[s*.61,mount,d*.57],[s*.61,mount-d*.37,0],.057);
      panel(zinc,s*.89,10.42+d*.788,0,.19,.056,.429,.059);
      box(alloy,s*.756,10.42+d*.459,0,.147,.097,.296);
      drum(brass,s*.89,9.557,d*.105,.036,.123);
      cable(rubber,.033,[s*.89,9.509,d*.105],[s*.829,9.339,d*.125],[s*.64,9.295,d*.111],[s*.102,9.408,-.41]);
    }
  }

  // Four stacked Yagis on the rear face, each fed from a balun at the
  // split dipole. The shorter parasitic directors point away from the mast.
  for(let i=0;i<4;i++){
    const y=3.4+2.4*i;
    box(slate,0,y,-.69,1.31,.09,.098);
    box(iron,0,y,-.768,.236,.214,.087);
    box(alloy,0,y,-1.431,.068,.062,1.32);
    for(const s of sides){
      bar(slate,[s*.5,y,-.71],[0,y,-1.012],.047);
      bolt(s*.088,y+.069,-.82,.023,tilt);
      box(zinc,s*.298,y+.054,-1.374,.481,.029,.029);
    }
    box(ceramic,0,y+.067,-1.374,.171,.095,.106);
    box(rubber,0,y-.078,-1.374,.144,.145,.153);
    cable(rubber,.033,[0,y-.094,-1.34],[0,y-.166,-1.197],[0,y-.17,-.823],[0,y-.107,-.41]);
    for(const [z,w] of [[-1.089,1.181],[-1.651,1.016],[-1.874,.973],[-2.066,.927]]){
      box(iron,0,y+.031,z,.098,.06,.064);
      box(zinc,0,y+.056,z,w,.028,.028);
    }
  }

  // Service platform with a ladder opening, toe plate and two rail runs.
  const polar=(a,y,r)=>[r*Math.sin(a),y,r*Math.cos(a)];
  for(const [t,y,r,h] of [[iron,11.87,1.23,.19],[ochre,11.98,1.235,.075],[slate,12.023,1.154,.026]]){
    part(deckSector,t,0,y,0,r,h,r);
    drum(t,0,y,0,.694,h-.001);
    for(const s of sides)box(t,...polar(s*gateAngle,y,(r+.68)/2),.026,h,r-.68,0,s*gateAngle);
  }
  for(const s of sides){
    const end=polar(s*gateAngle,12.647,1.149);
    bar(ochre,[s*.26,12.025,.788],end,.046);
    bar(slate,[s*.26,11.927,.788],polar(s*gateAngle,11.927,.918),.062);
    box(zinc,s*.26,11.945,.788,.078,.068,.078);
  }
  for(const y of [11.57,11.92])bar(alloy,[-.26,y,.788],[.26,y,.788],.045);
  for(let i=1;i<15;i++){
    const a=i*Math.PI/8;
    if(i%2) {
      drum(iron,...polar(a,12.346,1.149),.026,.641);
      drum(alloy,...polar(a,12.074,1.149),.049,.083);
      const x=Math.sign(Math.sin(a))*.61,z=Math.sign(Math.cos(a))*.61;
      bar(slate,[x,11.366,z],polar(a,11.815,1.14),.08);
      bar(zinc,[x,11.606,z],polar(a,11.815,1.14),.048);
    }
    const b=a+Math.PI/8;
    bar(i%2?ochre:iron,polar(a,12.061,1.147),polar(b,12.061,1.147),.077);
    for(const h of [12.344,12.659])bar(h>12.4?ochre:alloy,polar(a,h,1.149),polar(b,h,1.149),.033);
  }
  drum(iron,0,12.064,0,.73,.091);
  drum(0xffb238,0,12.36,0,.58,.531,0,0,true);
  for(let i=0;i<5;i++)part(lens,i%2?0xffcd65:warm,0,12.103+.105*i,0,1,1,1,undefined,true);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    box(iron,...polar(a,12.35,.674),.066,.57,.066);
    bar(slate,polar(a,12.737,.839),polar(a,12.858,.305),.028);
  }
  drum(iron,0,12.638,0,.907,.077);
  part(roof,vermilion,0,12.635,0,1,1,1);
  drum(iron,0,12.887,0,.311,.155);
  drum(slate,0,13.368,0,.106,.835);
  drum(alloy,0,14.365,0,.055,1.471);
  for(let i=0;i<6;i++)drum(i%2?ceramic:zinc,0,13.056+i*.094,0,.154,.058);
  for(const s of sides){
    const h=14.135+s*.433;
    bar(iron,[0,h,0],[s*.422,h,0],.05);
    drum(iron,0,h,0,.087,.12);
    drum(ceramic,.422*s,h,0,.068,.153);
    drum(zinc,.422*s,h,0,.027,.812);
    cable(rubber,.025,[.422*s,h,.043],[.31*s,h-.128,.063],[.111*s,h-.2,.073],[0,h-.151,.059]);
  }
  drum(iron,0,15.072,0,.154,.092);
  drum(red,0,15.184,0,.136,.153,0,0,true);
  part(cap,red,0,15.258,0,1.357,.899,1.357,undefined,true);
  // Bake contact shading and variations in the painted finish into the batch.
  const result=finish(),{position,color,normal:surface}=result.children[0].geometry.attributes;
  shadeLamps(result.children[1].geometry.attributes);
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    let exposure=.93+.07*surface.getY(i);
    if(y<.421)exposure*=.67+.33*y/.421;
    else if(y<2.1)exposure*=.76+.24*Math.min(1,(y-.42)*2.4,(2.1-y)*3);
    else if(y>2.26&&y<11.8){
      const joint=(y-2.2)%2.4;
      exposure*=.72+.28*Math.min(1,joint*3.7,(2.4-joint)*3.7);
    }
    const stain=.055*Math.sin(x*15+z*18+y*.91)*Math.cos(z*24-x*11);
    color.setXYZ(i,color.getX(i)*(exposure+stain),color.getY(i)*exposure,color.getZ(i)*(exposure-stain*.35));
  }
  instruments(detail,polar);
  serviceGear(detail);
  const gear=detail.finish().children[0];
  gear.name=gear.parent.name;
  gear.userData.closeFittings=true;
  result.add(gear);
  return result;
}

function shadeLamps({position,color}){
  // The unlit glass shares one draw. Give each Fresnel ridge a pale
  // crest and amber valley, with a shadow behind each cage upright.
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    if(y>12&&y<13){
      const rim=T.MathUtils.smoothstep(Math.hypot(x,z),.59,.65);
      const clear=.84-.16*Math.cos(8*Math.atan2(x,z));
      const peak=rim*clear;
      color.setXYZ(i,.95+.05*peak,.39+color.getY(i)*.82*peak,.051+.45*peak*peak);
    }else if(y>15){
      // The obstruction light brightens towards the centre of the dome.
      const core=T.MathUtils.smoothstep(y,15.11,15.33);
      color.setXYZ(i,.8+.2*core,.018+.21*core*core,.009+.052*core*core);
    }
  }
}

function instruments({part,box,drum,bar},polar){
  // Radial grate, lens cage, drip lip and the folded joints in the
  // lantern roof. The same open sector as the platform admits the ladder.
  for(let i=0;i<64;i++){
    const a=(i+.5)*Math.PI/32;
    if(a<gateAngle||a>2*Math.PI-gateAngle)continue;
    const q=new T.Quaternion().setFromAxisAngle(up,a).multiply(flat);
    part(plate,iron,...polar(a,12.039,.928),.049,.363,1,q);
    if(i%4===0)part(hex,zinc,...polar(a,12.05,1.05),.029,.021,.029);
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    if(i%2)part(roofStripe,ivory,0,12.635,0,1,1,1,new T.Quaternion().setFromAxisAngle(up,a));
    box(alloy,...polar(a,12.36,.715),.035,.547,.036,0,a);
    for(const h of [12.147,12.558]){
      box(iron,...polar(a,h,.716),.085,.07,.051,0,a);
      box(zinc,...polar(a,h,.747),.036,.038,.015,0,a);
    }
    const b=a+Math.PI/8;
    bar(primer,polar(b,12.766,.88),polar(b,12.903,.312),.026);
    box(zinc,...polar(b,12.732,.889),.098,.047,.073,0,b);
  }
  for(const y of [12.223,12.484])part(ring,slate,0,y,0,.683,.683,.683,tilt);
  // Cantilever the weather head at right angles to the aerial booms.
  const mast=1.094;
  for(const d of sides){
    const z=d*mast;
    bar(alloy,[0,13.568,0],[0,13.568,z],.056);
    bar(slate,[0,12.984,0],[0,13.568,z],.046);
    drum(iron,0,13.575,z,.089,.133);
    drum(zinc,0,13.813,z,.044,.406);
    bar(rubber,[.05,13.66,z],[.061,13.462,.938*d],.022);
    bar(rubber,[.061,13.462,.938*d],[.109,13.488,0],.022);
  }
  drum(iron,0,13.573,0,.168,.077);
  drum(ochre,0,14.03,mast,.11,.129);
  drum(slate,0,14.152,mast,.068,.117);
  // Open cups face along the tangent of the rotor, with a rolled rim.
  const cup=lathe([[.001,-.107],[.074,-.081],[.113,-.029],[.117,.014],
    [.129,.026],[.102,.031],[.098,-.022],[.055,-.075],[.001,-.09]],12);
  for(let i=0;i<3;i++){
    const a=.26+i*2*Math.PI/3,p=polar(a,14.144,.36);
    p[2]+=mast;
    bar(iron,[0,14.144,mast],p,.027);
    const q=new T.Quaternion().setFromUnitVectors(up,new T.Vector3(Math.cos(a),0,-Math.sin(a)));
    part(cup,ochre,...p,1,1,1,q);
  }
  // A louvred radiation shield protects the thermometer from direct sun.
  const shade=lathe([[.038,0],[.157,-.023],[.16,-.011],[.083,.021],[.038,.021]],14);
  for(let i=0;i<6;i++)part(shade,i%2?enamel:ivory,0,13.746+i*.052,-mast,1,1,1);
  part(cap,ivory,0,14.02,-mast,1.59,1,1.59);
  // Lightning tape wraps the top light. Leave the red lenses exposed.
  for(let i=0;i<4;i++){
    const a=i*halfPi;
    bar(iron,polar(a,15.068,.147),polar(a,15.267,.147),.021);
    bar(iron,polar(a,15.267,.147),[0,15.343,0],.021);
  }
}

function serviceGear({part,box,drum,bar}){
  // Diagonal paint warns of the step up from the apron to the doors.
  part(plate,iron,0,.425,1.88,1.92,.226,1,flat);
  for(let i=0;i<8;i++)part(treadStripe,ochre,(i-3.5)*.22,.43,1.88,.103,.201,1,flat);
  // Galvanised hanger bars and individually colour-coded feeder sleeves.
  for(let i=0;i<8;i++){
    const y=2.79+i*1.2;
    box(slate,0,y,-.476,.412,.047,.051);
    for(let j=-1;j<=1;j++){
      const x=.103*j;
      drum([vermilion,ochre,ceramic][j+1],x,y,-.41,.047,.091);
      drum(zinc,x,y+.052,-.41,.049,.029);
    }
    for(const s of sides)bar(iron,[s*.19,y,-.476],[s*.611,y+.058,-.611],.037);
  }
  // A loop at each branch provides strain relief for the radio feed.
  for(let i=0;i<4;i++){
    const y=3.4+2.4*i;
    part(ring,rubber,.202,y-.13,-.814,.189,.189,.189);
    part(ring,rubber,.202,y-.13,-.834,.167,.167,.167);
    box(slate,.358,y-.04,-.784,.05,.141,.164);
    box(ochre,.358,y-.077,-.857,.062,.039,.033);
    for(const s of sides){
      box(ceramic,s*.103,y+.051,-1.374,.072,.066,.073);
      box(iron,s*.541,y+.052,-1.374,.044,.041,.045);
    }
  }
  for(const s of sides){
    for(let i=0;i<7;i++){
      const y=4.887+i*1.1;
      for(const a of [.785,halfPi]){
        const x=.43*s*Math.sin(a),z=.774+.43*Math.cos(a);
        box(i%3===0?ochre:zinc,x,y,z,.067,.116,.073,0,a*s);
        box(slate,x+s*.032,y,z+.032,.031,.043,.029);
      }
    }
    // Weather-sealed intake filters with slat stays and removable clips.
    for(const d of sides){
      box(slate,s*1.393,1.149,d*.438,.046,.923,.045);
      for(const y of [.75,1.556]){
        box(iron,s*1.412,y,d*.438,.044,.104,.099);
        box(zinc,s*1.442,y,d*.438,.029,.049,.051);
      }
    }
    // Recessed cable trench. Use top faces only for the flush grid.
    part(plate,iron,1.838*s,.424,0,.438,1.925,1,flat);
    for(let j=-9;j<=9;j++)part(plate,alloy,1.838*s,.429,j*.1,.394,.053,1,flat);
    for(const d of sides)part(plate,zinc,1.838*s+d*.15,.432,0,.03,1.876,1,flat);
    // Label plates and a split hazard stripe at the foot of the ladder.
    for(let j=0;j<5;j++)box(j%2?iron:ochre,s*.26,2.384+.073*j,.821,.061,.07,.062);
    for(const d of sides)for(const y of [1.231,1.625])
      part(hex,iron,.45*s+d*.299,y,1.237,.017,.014,.017,tilt);
    box(iron,.45*s,1.012,1.232,.292,.113,.018);
    for(let i=0;i<3;i++)box(i?ivory:ochre,.394*s+i*.059*s,1.012,1.246,.035,.071,.012);
  }
}
