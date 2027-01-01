import {carrier} from './airfields.js';

// Move the parking positions, keeping vehicle size and wheelbase unchanged.
// Positions and facing drive the cab bounds and deck contact shadows.
const charcoal=0x1b2124, rubber=0x202224, glass=0x193342, metal=0x687581,
  silver=0xb1b9bb, red=0xaf3429, yellow=0xe1a234, ivory=0xd4d5ce;
const units=[
  [-29,-2,1,yellow,2],[-30,7,-1,ivory,3],[31,-82,1,yellow,5],[33,82,-1,ivory,7]
].map(([x,z,...cab])=>[x*carrier.scale,z*carrier.scale,...cab]);
export const tractorPositions=units.map(([x,z,d])=>[x,z,d]);

export function addTractors(base,lamps,extra,begin) {
  const b=extra?.b??base, l=extra?.l??lamps;
  for(const [i,[x,z,d,c,id]] of units.entries()) {
    const done=begin?.(i);
    const shade=c===yellow?0xae681b:0x909894, lip=c===yellow?0xf1bb5a:0xe5e7de;
    const P=(u,y,v)=>[x+d*u,y,z+d*v];
    // Taper the tone along a panel in linear light, using the same
    // vertex buffer as the rest of the ship for close-range fittings.
    const fade=(a,q,r,t,color,lo,hi)=>{
      b.face(a,q,r,t,color);
      const first=b.colors.length-12;
      for(let i=0;i<12;i++)b.colors[first+i]*=i<6?lo:hi;
    };
    const box=(u,y,v,w,h,t,color)=>b.box(...P(u,y,v),w,h,t,color);
    const top=(u,v,w,t,color,y)=>b.rect(x+d*u,z+d*v,w,t,color,y);
    const side=(u,y,v,h,t,color)=>b.face(P(u,y,v),P(u,y,v+t),P(u,y+h,v+t),P(u,y+h,v),color);
    const end=(u,y,v,w,h,color,mesh=b)=>mesh.face(P(u,y,v),P(u+w,y,v),P(u+w,y+h,v),P(u,y+h,v),color);
    const shell=(u,y,v,w,t,r)=>[
      P(u-w+r,y,v-t),P(u+w-r,y,v-t),P(u+w,y,v-t+r),P(u+w,y,v+t-r),
      P(u+w-r,y,v+t),P(u-w+r,y,v+t),P(u-w,y,v+t-r),P(u-w,y,v-t+r)
    ];
    const cap=(mesh,a,q,color)=>{mesh.skin(a,q,color); mesh.cap(q,color)};
    // Stacked sections share a rim. Only the final section needs a lid.
    const sleeve=(mesh,u,y,v,r,h,color,r1,rim)=>{
      const ring=(height,radius)=>Array.from({length:10},(_,i)=>
        P(u+radius*Math.cos(i*Math.PI/5),height,v+radius*Math.sin(i*Math.PI/5)));
      mesh.skin(ring(y,r),ring(y+h,r1),color,rim);
    };

    // Deeply undercut chassis, fenders and sloped windscreen. The wheel
    // wells are naturally dark, with the hitch clear of the deck.
    base.box(...P(0,.49,0),1.85,.54,4.72,charcoal);
    cap(base,shell(0,.74,0,1.27,2.35,.19),shell(0,1.01,0,1.25,2.32,.17),c);
    const cab=(y,w,t)=>shell(-.48,y,-.85,w,t,.106);
    base.skin(cab(1.009,.643,.91),cab(1.76,.599,.73),glass);
    cap(base,cab(1.76,.69,.81),cab(1.87,.646,.765),c);
    // Interpolate the framed windows along the actual rake.
    const pane=t=>cab(1.009+.751*t,.655-.044*t,.923-.18*t);
    // Sky reflection, dark rubber seals and the shadow of the roof.
    for(const [t0,t1,color,lo,hi] of [
      [0,.07,rubber,.4,1],[.07,.51,glass,.32,1.15],[.51,.57,0x426172,.52,1],
      [.57,.86,0x486a7e,1,.45],[.86,.97,glass,.84,.38],[.97,1,charcoal,.8,.4]
    ]){
      const low=pane(t0),high=pane(t1);
      for(let i=0;i<8;i+=2)fade(low[i],low[i+1],high[i+1],high[i],color,lo,hi);
    }
    b.skin(cab(1.76,.696,.816),cab(1.785,.686,.806),rubber);
    b.skin(cab(1.852,.659,.778),cab(1.87,.65,.768),lip);
    const a=cab(1.01,.664,.933),q=cab(1.766,.608,.752);
    for(let i=1;i<8;i+=2){
      const n=(i+1)%8;
      b.face(a[i],a[n],q[n],q[i],c);
    }
    // Two sky streaks follow the rake above the wiper's swept area.
    const wind=(u,t)=>P(u,1.009+.751*t,-1.777+.18*t);
    for(const [u,w] of [[-.92,.137],[-.751,.039]]){
      fade(wind(u,.57),wind(u+w,.57),wind(u+w+.164,.858),wind(u+.164,.858),0x57798c,.94,.44);
    }
    // Outboard grab handle, bolted through the rear window post. The
    // centre grip stands clear of the sliding rail.
    for(const h of [1.18,1.59]){
      box(-1.156,h,-.554,.162,.043,.056,metal);
      side(-1.241,h-.012,-.567,.024,.026,silver);
    }
    box(-1.217,1.385,-.554,.04,.39,.042,charcoal);
    for(const s of [-1,1]){
      const u=-.48+s*.664;
      b.face(P(u,1.02,-.59),P(u,1.02,-.54),P(u-s*.039,1.76,-.54),P(u-s*.039,1.76,-.59),charcoal);
      // Recessed latch under the sliding window and a polished rail.
      const latch=(y,v,o)=>P(-.48+s*(.658-.059*(y-1)+o),y,v);
      fade(latch(1.081,-.92,0),latch(1.081,-.661,0),latch(1.15,-.661,0),latch(1.15,-.92,0),charcoal,.42,1);
      box(-.48+s*.675,1.124,-.79,.05,.026,.192,silver);
      b.face(latch(1.061,-1.618,.002),latch(1.061,-.07,.002),latch(1.077,-.072,.002),latch(1.077,-1.616,.002),metal);
      // External mirrors, rub rail, front clearance lights, grille and step.
      box(-.48+.7*s,1.49,-1.24,.22,.041,.056,charcoal);
      box(-.48+.827*s,1.51,-1.24,.111,.206,.09,metal);
      const mirror=-.48+.827*s;
      fade(P(mirror-.049,1.43,-1.188),P(mirror+.049,1.43,-1.188),
        P(mirror+.049,1.59,-1.188),P(mirror-.049,1.59,-1.188),0x8aabba,.14,1.15);
      const rail=(y,v)=>P((1.276-.074*(y-.74))*s,y,v);
      for(const [h,h1,color,lo,hi] of [
        [.74,.841,shade,.56,1],[.841,.888,c===yellow?0x693e21:0x933b22,1,.7],
        [.888,.903,lip,.78,1],[.903,.995,c,1,.94],[.995,1.01,lip,.85,1.12]
      ]){
        fade(rail(h,-2.14),rail(h,2.14),rail(h1,2.14),rail(h1,-2.14),color,lo,hi);
      }
      // Short bare-steel scrapes break through the painted rub strip.
      for(let j=0;j<3;j++){
        const v=-.71+((id*5+j*11+3*s)%17)*.076,y=.85+j*.012;
        const chip=(dv,dy)=>P((1.274-.074*(y-.74))*s,y+dy,v+dv);
        fade(chip(0,0),chip(.22,0),chip(.14,.011),chip(.037,.008),silver,.44,1);
      }
      box(1.041*s,.545,0,.31,.44,1.74,c);
      side(1.204*s,.382,-.80,.287,1.6,0x404949);
      // One deep intake behind all the overlapping louvres.
      side(1.21*s,.418,-.74,.207,.823,0x11171b);
      for(let i=0;i<9;i++){
        const v=-.74+.095*i;
        fade(P(1.228*s,.418,v),P(1.228*s,.418,v+.044),P(1.212*s,.625,v+.061),P(1.212*s,.625,v+.017),metal,.44,1);
      }
      side(1.22*s,.418,.284,.186,.432,ivory);
      side(1.23*s,.469,.35,.043,.264,charcoal);
      // Red warning header and quarter-turn fasteners on the vent cover.
      side(1.229*s,.538,.284,.066,.432,red);
      for(const v of [-.782,.749])side(1.212*s,.512,v,.033,.033,silver);
      side(1.23*s,.436,.35,.015,.188,metal);
      box(1.15*s,.265,.01,.29,.073,1.06,silver);
      for(let j=0;j<7;j++)top(1.245*s,-.435+.147*j,.1,.062,metal,.308);
      // Recessed tie eyes on the fender, with retaining ears at the
      // lip and a high-visibility pull tab on the inboard latch.
      for(const v of [-1.53,1.53]){
        side(1.277*s,.777,v-.16,.148,.32,shade);
        side(1.282*s,.804,v-.127,.099,.254,charcoal);
        side(1.287*s,.823,v-.107,.04,.214,silver);
        for(const u of [-.104,.104])side(1.291*s,.817,v+u-.016,.062,.032,metal);
      }
      side(1.228*s,.427,.081,.183,.124,rubber);
      side(1.24*s,.506,.094,.048,.098,yellow);
      box(.795*s,.785,-2.359,.51,.266,.083,charcoal);
      for(const [sign,bulb,marker] of [[-1,0xffeab9,0xe2852b],[1,red,0xda6720]]){
        const v=sign*(sign===1?2.396:2.405),u=.795*s;
        end(u-.191,.687,v,.382,.196,metal);
        end(u-.178,.696,v+sign*.005,.356,.178,rubber);
        end(u-.108*s-.052,.716,v+sign*.01,.106,.135,marker,l);
        end(u+.061*s-.102,.716,v+sign*.01,.204,.135,bulb,l);
        end(u+.061*s-.102,.814,v+sign*.014,.204,.021,sign===1?0xfa7556:0xfffbee,l);
      }
      box(.795*s,.784,2.35,.433,.241,.084,charcoal);
      for(const sign of [-1,1]) side(1.284*s,.89,sign*1.996-.069,.071,.138,sign===1?red:ivory);
    }
    // Windshield wiper, roof seams, work light and amber strobe.
    b.face(P(-.79,1.09,-1.768),P(-.742,1.09,-1.768),P(-.252,1.297,-1.719),P(-.296,1.297,-1.719),charcoal);
    b.face(P(-.769,1.227,-1.747),P(-.16,1.303,-1.731),P(-.16,1.333,-1.725),P(-.769,1.257,-1.74),charcoal);
    // Shallow pressed stiffeners with sloped shoulders in the roof skin.
    for(const u of [-.962,-.794,-.626,-.458,-.29]){
      for(const sign of [-1,1])b.face(P(u+sign*.045,1.87,-1.482),P(u+sign*.045,1.87,-.21),
        P(u+sign*.019,1.896,-.26),P(u+sign*.019,1.896,-1.432),sign>0?shade:c);
      top(u,-.846,.038,1.172,lip,1.896);
      for(const sign of [-1,1])b.face(P(u-.045,1.87,-.846+sign*.636),P(u+.045,1.87,-.846+sign*.636),
        P(u+.019,1.896,-.846+sign*.586),P(u-.019,1.896,-.846+sign*.586),c);
    }
    b.post(...P(-.062,1.867,-.594),.139,.049,charcoal,.129,10);
    sleeve(l,-.062,1.916,-.594,.106,.094,0xe36511,.101);
    l.post(...P(-.062,2.01,-.594),.101,.055,0xffad35,.076,10);
    l.face(P(-.778,1.764,-1.674),P(-.165,1.764,-1.674),P(-.165,1.851,-1.631),P(-.778,1.851,-1.631),ivory);

    // Tread surface is continuous at long range. Near the aircraft,
    // chamfer the loaded shoulders and cut staggered sipes into both
    // halves. The split rim has a recessed dish and six visible studs.
    for(const s of [-1,1])for(const t of [-1,1]){
      const point=(u,r,i)=>{
        const a=Math.PI*i/8;
        return P(s*u,Math.max(0,.409+r*Math.cos(a)),t*1.524+r*Math.sin(a));
      };
      const ring=(u,r,n=16)=>Array.from({length:n},(_,i)=>point(u,r,16*i/n));
      const shoulder=ring(1.268,.419);
      cap(base,ring(.915,.419),shoulder,rubber);
      const cheek=ring(1.326,.356),flange=ring(1.32,.236),dish=ring(1.289,.178);
      b.skin(shoulder,cheek,0x393835,0x222425);
      const ridge=ring(1.337,.303);
      b.skin(cheek,ridge,0x1a1c1e);
      b.skin(ridge,flange,0x252729);
      b.skin(flange,dish,metal,0x343e44);
      b.cap(dish,metal);
      b.skin(flange,ring(1.333,.217),metal,silver);
      // An octagonal drive cap inside the circular dish. Darken the
      // root of the shaft where the retaining grease collects.
      const hub=ring(1.35,.088,8);
      b.skin(ring(1.289,.108,8),hub,0x141b20,metal);
      b.cap(hub,shade);
      for(let j=1;j<=6;j++){
        const theta=Math.PI*j/3;
        const y=.409+.146*Math.cos(theta),v=t*1.524+.146*Math.sin(theta);
        side(1.295*s,y-.031,v-.031,.062,.062,charcoal);
        side(1.302*s,y-.019,v-.019,.038,.038,silver);
      }
      for(let i=2;i<=13;i++){
        // Solid contact patch where the loaded tire meets the deck.
        if(i===7||i===8)continue;
        // Interpolate on the tire facet so the grooves touch the
        // rubber even at glancing angles near the contact patch.
        const tread=(u,j)=>{
          const p=point(u,.422,i),q=point(u,.422,i+1);
          return p.map((n,k)=>n+(q[k]-n)*j);
        };
        b.face(tread(.92,.14),tread(1.097,.38),tread(1.097,.56),tread(.92,.32),0x111619);
        b.face(tread(1.115,.37),tread(1.266,.15),tread(1.266,.33),tread(1.115,.55),0x111619);
      }
      // Formed steel mudguard, with a rolled outer edge. It clears the
      // full tread width without crossing the deck obstacle envelope.
      const arch=[[.57,.676],[.351,.89],[-.351,.89],[-.57,.676]];
      for(let k=1;k<arch.length;k++){
        const [v,y]=arch[k-1],[v1,y1]=arch[k],cz=1.524*t;
        b.face(P(1.15*s,y,cz+v),P(1.38*s,y,cz+v),P(1.38*s,y1,cz+v1),P(1.15*s,y1,cz+v1),c);
        b.face(P(1.38*s,y,cz+v),P(1.38*s,y-.038,cz+v),P(1.38*s,y1-.038,cz+v1),P(1.38*s,y1,cz+v1),silver,metal);
      }
    }

    // Separate maintenance hatches, staggered vent slots, ID on top,
    // and a recessed tow coupling below each striped buffer.
    const hood=(y,w,t)=>shell(.682,y,-.875,w,t,.053);
    b.skin(hood(1.01,.46,.854),hood(1.025,.452,.846),charcoal);
    b.skin(hood(1.025,.452,.846),hood(1.051,.429,.823),shade,lip);
    b.cap(hood(1.051,.429,.823),c);
    top(.682,-1.119,.736,.774,charcoal,1.054);
    for(let j=0;j<7;j++){
      const v=-1.479+.107*j;
      fade(P(.33,1.054,v),P(1.034,1.054,v),P(1.034,1.086,v+.069),P(.33,1.086,v+.069),c,.6,1.18);
    }
    top(.682,-.393,.312,.115,shade,1.054);
    top(.682,-.393,.271,.08,charcoal,1.057);
    box(.682,1.074,-.393,.213,.04,.032,silver);
    // Twist-lock fuel cap and a tabbed warning plate beside the hood
    // louvres. The coloured insert identifies the two types of tug.
    b.post(...P(.456,1.053,-.561),.091,.028,charcoal,.085,8);
    top(.456,-.561,.119,.027,silver,1.083);
    top(.896,-.567,.279,.128,ivory,1.055);
    top(.896,-.606,.27,.046,c===ivory?red:yellow,1.058);
    for(let i=0;i<2;i++)top(.873,-.557+.028*i,.18,.014,charcoal,1.059);
    for(const s of [-1,1]){
      const v=s*2.405;
      end(-.484,.713,2.367*s,.968,.231,charcoal);
      for(let j=0;j<8;j++)end(-.436+j*.116,.733,2.38*s,.052,.186,metal);
      box(0,.44,v,1.92,.252,.127,0x404849);
      for(let j=-3;j<=3;j++){
        const u=j*.253;
        b.face(P(u-.13,.322,v+s*.074),P(u,.322,v+s*.074),P(u+.133,.555,v+s*.074),P(u+.003,.555,v+s*.074),yellow);
      }
      box(0,.445,v+s*.141,.387,.219,.294,metal);
      // Tapered guide cheeks funnel the tow eye under the drop pin.
      const jaw=(w,h,t)=>[
        P(-w,.445-h,v+s*t),P(w,.445-h,v+s*t),
        P(w,.445+h,v+s*t),P(-w,.445+h,v+s*t)
      ];
      const throat=jaw(.089,.052,.291),rim=jaw(.169,.091,.351);
      end(-.089,.393,v+s*.291,.178,.104,charcoal);
      for(let j=0;j<4;j++){
        const k=(j+1)%4;
        fade(throat[j],throat[k],rim[k],rim[j],j===0?silver:metal,.18,1);
      }
      b.post(...P(0,.554,v+s*.202),.044,.091,silver,.044,6);
      // Split reinforcement plates and socket bolts flank the jaw.
      for(const t of [-1,1]){
        end(.699*t-.114,.359,v+s*.084,.228,.147,charcoal);
        end(.699*t-.081,.392,v+s*.091,.162,.081,metal);
        for(const a of [-1,1])end(.699*t+.055*a-.018,.409,v+s*.099,.036,.036,silver);
      }
    }
    // Edge returns and paired tie bars hold the rear radiator screen.
    const screen=y=>shell(-.57,y,1.24,.538,.931,.032);
    cap(b,screen(1.01),screen(1.024),0x293037);
    for(const u of [-.972,-.162]){
      box(u,1.053,1.24,.042,.066,1.746,metal);
      for(const v of [.423,2.057])top(u,v,.029,.036,silver,1.09);
    }
    for(let j=0;j<9;j++){
      const v=.48+j*.184;
      fade(P(-1.032,1.025,v),P(-.102,1.025,v),P(-.102,1.061,v+.121),P(-1.032,1.061,v+.121),metal,.4,1.2);
    }
    top(.69,1.69,.725,.939,shade,1.014);
    top(.69,1.69,.704,.918,c,1.018);
    // Numbered access lid opens inboard. Hinge barrels bridge the seam,
    // opposite two recessed lift tabs.
    for(const v of [1.411,1.969]){
      top(.332,v,.089,.178,metal,1.022);
      top(.332,v,.036,.158,silver,1.026);
      top(.98,v,.093,.134,charcoal,1.022);
      top(.998,v,.058,.086,silver,1.026);
    }
    const strokes={2:'abdeg',3:'abcdg',5:'acdfg',7:'abc'}[id];
    for(const [key,u,v,w,h] of [
      ['a',0,-.306,.42,.084],['b',.162,-.148,.084,.246],['c',.162,.15,.084,.246],
      ['d',0,.306,.42,.084],['e',-.162,.15,.084,.246],['f',-.162,-.148,.084,.246],['g',0,0,.42,.084]
    ])if(strokes.includes(key))top(.69+u,1.69+v,w,h,charcoal,1.027);
    // White rescue units carry a twin bottle rack. Yellow tow units
    // instead carry a steel toolbox and a coiled ground-power lead.
    if(c===ivory){
      box(.645,.986,.701,.886,.179,.746,metal);
      for(const u of [.452,.82]){
        sleeve(b,u,1.072,.695,.15,.461,0x691c16,.15,red);
        b.post(...P(u,1.533,.695),.15,.098,red,.081,10);
        b.post(...P(u,1.628,.695),.064,.105,charcoal,.064,6);
        sleeve(b,u,1.271,.695,.155,.075,0x9a9c98,.155,ivory);
        box(u,1.718,.695,.236,.045,.058,silver);
        // Squeeze lever, safety pin and inspection tag on the valve.
        top(u,.695,.183,.034,red,1.742);
        end(u-.078,1.671,.761,.155,.021,silver);
        end(u+.041,1.602,.766,.046,.08,yellow);
        end(u+.047,1.647,.769,.034,.013,charcoal);
        end(u-.109,1.705,.726,.044,.026,rubber);
        end(u+.065,1.705,.726,.044,.026,rubber);
      }
      for(const s of [-1,1])box(.643+s*.386,1.225,.785,.041,.338,.221,charcoal);
      box(.643,1.36,.88,.815,.068,.065,charcoal);
    } else {
      box(.646,1.129,.694,.928,.238,.612,metal);
      box(.646,1.27,.694,.966,.057,.65,silver);
      for(const u of [.343,.937])end(u-.04,1.157,1.009,.08,.123,charcoal);
      for(const r of [.189,.269]){
        const loop=(w,y)=>Array.from({length:16},(_,i)=>P(.648+w*Math.cos(i*Math.PI/8),y,.694+w*Math.sin(i*Math.PI/8)));
        b.skin(loop(r,1.296),loop(r-.009,1.353),0x0c1012,0x393d3e);
        b.skin(loop(r-.009,1.353),loop(r-.062,1.347),charcoal);
      }
      box(.405,1.357,.854,.311,.072,.058,0x232626);
      box(.23,1.357,.854,.08,.109,.104,yellow);
      // Recessed six-contact socket and ribs on the strain relief.
      side(.188,1.312,.812,.09,.084,charcoal);
      for(const v of [.836,.872])for(const y of [1.323,1.35,1.377])
        side(.186,y,v-.008,.016,.016,0xc8a971);
      for(let j=0;j<5;j++)top(.426+.028*j,.854,.014,.058,metal,1.395);
    }
    done?.();
  }
}
