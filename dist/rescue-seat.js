// The local escape seat shares the pilot's single indexed geometry builder
// and material finishes. +Z is behind the pilot, +Y is up, units are metres.
const textile=[.88,.015],vinyl=[.54,.04],paint=[.48,.24],alloy=[.31,.52],machined=[.25,.68];
const enamel=0x414b50,edge=0x6a7577,caseColor=0x242c30,soot=0x141a1d,rubber=0x232727,
  canvas=0x697054,web=0x3e4639,piping=0x928d70,bright=0xb3b9b3,brass=0xaa8e5b,
  red=0xbc3f24,yellow=0xedb644,ink=0x1d211e;
const {sin,cos,PI}=Math;
const sides=[-1,1];

export function ejectionSeat(g){
  const {surface,vertex,loft,pad,tube,strap}=g;
  // Turn a section around a vertical axis. The final factor bakes contact
  // shading under the flanges and inside the nozzle, even without shadows.
  function lathe(color,x,z,section,mat=alloy,n=16){
    surface(color,mat,n,section.length,(i,k,u)=>{
      const [y,r,shade=1]=section[i],a=u*2*PI;
      vertex(x+r*sin(a),y,z+r*cos(a),shade,mat);
    });
  }
  function cap(color,x,y,z,w,h,axis=2,n=10){
    const at=t=>[x+(axis===0?h*t:0),y,z+(axis===2?h*t:0)];
    tube(color,[at(0),at(.83),at(1),at(1.01)],i=>[w,w,.81*w,.0001][i],alloy,w<=.013?Math.min(n,6):n);
  }
  // Cut the caution bands on a bias, matching adjacent edges exactly.
  // Level the two end cuts so the red caps and pull loop fit flush.
  function grip(s,vertical){
    const r=vertical?.014:.023,step=vertical?.021:.018;
    for(let band=0;band<10;band++){
      surface(band%2?yellow:ink,vinyl,12,2,(i,k,u)=>{
        const j=band+i,a=2*PI*u,across=r*sin(a),out=r*cos(a);
        const t=step*j+(j&&j<10?across*.65:0);
        const shade=.81+.19*cos(2*a);
        if(vertical)vertex(.063*s+across,.852+t,-.279+out,shade,vinyl);
        else vertex(s*(.286+out),.877+across,-.23+t,shade,vinyl);
      });
    }
  }
  // Painted rescue arrow on the outboard head guard. The dark backing
  // provides contrast around the yellow arrow even in direct sun.
  function headMarker(s){
    surface(soot,paint,2,4,(i,k)=>{
      const [y,w]=[[1.695,.033],[1.7,.041],[1.731,.041],[1.736,.033]][i];
      vertex(s*(.209-.046*(y-1.695)),y,.305+(2*k-1)*w,.87,paint);
    },false);
    surface(yellow,vinyl,2,5,(i,k)=>{
      const [z,w]=[[.27,.0001],[.295,.016],[.2955,.006],[.332,.006],[.334,.004]][i];
      const y=1.716+(2*k-1)*w;
      vertex(s*(.21-.046*(y-1.695)),y,z,1,vinyl);
    },false);
    for(const z of [.271,.339])cap(bright,s*.2,1.702,z,.0027,s*.011,0,6);
  }
  // A regulator dial faces outboard. Build the painted scale as short
  // tangent strips on the ivory face, with a separate needle and hub.
  function regulator(s){
    const y=1.073,z=.222;
    cap(brass,s*.279,y,z,.022,s*.02,0,8);
    cap(soot,s*.295,y,z,.038,s*.013,0,16);
    cap(bright,s*.307,y,z,.034,s*.005,0,16);
    cap(0xd5cdb3,s*.311,y,z,.029,s*.003,0,16);
    function mark(color,x,a,r0,r1,w){
      surface(color,vinyl,2,2,(i,k)=>{
        const r=i?r1:r0,t=(k-.5)*w;
        vertex(s*x,y+r*cos(a)-t*sin(a),z+r*sin(a)+t*cos(a),1,vinyl);
      },false);
    }
    for(let k=-5;k<=5;k++)
      mark(k<-3?red:k>0&&k<4?0x236146:ink,.3143,k*.43,k%2?.018:.014,.022,.0035);
    mark(ink,.3146,.72+s*.16,-.007,.02,.003);
    cap(red,s*.314,y,z,.004,s*.002,0,6);
    tube(brass,[[s*.294,y,z],[s*.297,y+.014,.26],[s*.298,1.109,.278],
      [s*.297,1.18,.278],[s*.279,1.215,.259]],.0045,alloy,6);
  }
  // Small stencils on the service placard. Keep the ink in the same draw,
  // with no font, canvas or texture upload during an ejection.
  function stencil(){
    const letters=[
      [14,9,9,9,9,9,14],[6,9,9,15,9,9,9],[9,9,13,11,9,9,9],
      [7,8,8,11,9,9,7],[15,8,8,14,8,8,15],[14,9,9,14,10,9,9]
    ]; // DANGER
    for(const [i,rows] of letters.entries())for(const [j,row] of rows.entries())
      for(let bit=0;bit<4;bit++)if(row&(8>>bit)){
        const x=.0047*(i*5+bit-14.5),y=1.733+.0039*(3.5-j);
        surface(soot,vinyl,2,2,(v,u)=>vertex(x+u*.0047,y-v*.0039,.4825,1,vinyl),false);
      }
  }
  // Flanged side plates. Each row describes the height, front and rear
  // limits and width of the sheet. Keep the milled edges slightly brighter.
  function plate(s,color,x,rows){
    surface(color,paint,8,rows.length,(i,k)=>{
      const [y,z0,z1,w]=rows[i],h=w*.5,l=Math.min(h*.31,.005);
      const dx=[-h+l,h-l,h,h,h-l,-h+l,-h,-h][k];
      const z=[z0,z0,z0+l,z1-l,z1,z1,z1-l,z0+l][k];
      vertex(s*(x+dx),y,z,(i===0?.4:i===rows.length-1?1.28:1)*(k===2||k===3?1:.81),paint);
    });
  }
  // The shoulder yoke narrows into a rolled headbox, leaving the shape
  // of the survival pack visible through its lower recess.
  loft(caseColor,[[.716,.172,.02,.291],[.745,.223,.058,.30],[.864,.231,.074,.313],
    [1.033,.231,.059,.346],[1.308,.216,.049,.356],[1.446,.207,.057,.342],
    [1.494,.212,.071,.305],[1.545,.184,.083,.296],[1.553,.022,.032,.292]],20,paint);
  loft(enamel,[[1.494,.151,.075,.286],[1.521,.192,.123,.29],[1.564,.193,.148,.303],
    [1.68,.187,.156,.303],[1.779,.177,.154,.299],[1.822,.158,.136,.29],
    [1.847,.128,.125,.28],[1.868,.073,.086,.277],[1.871,.005,.006,.277]],28,paint);
  loft(0x414636,[[1.499,.088,.028,.175],[1.531,.139,.049,.172],[1.591,.165,.056,.175],
    [1.66,.17,.049,.182],[1.741,.167,.042,.184],[1.783,.154,.043,.18],
    [1.823,.131,.044,.173],[1.843,.084,.039,.171],[1.854,.003,.005,.173]],24,textile,.42);
  // Upper latch, recessed caution placard and exposed cross shaft.
  tube(edge,[[-.204,1.542,.405],[.204,1.542,.405]],.022,alloy,14);
  pad(caseColor,0,1.696,.454,.276,.176,.029,paint);
  pad(edge,0,1.698,.47,.229,.125,.012,alloy);
  pad(soot,0,1.698,.476,.214,.11,.006,vinyl);
  pad(yellow,0,1.733,.48,.193,.037,.003,vinyl);
  stencil();
  for(let i=0;i<3;i++)pad(i?edge:bright,-.017+i*.009,1.701-.016*i,.48,.146-i*.02,.006,.003,paint);
  tube(bright,[[-.099,1.795,.37],[-.099,1.807,.43],[-.086,1.832,.435],[-.053,1.84,.436],
    [.053,1.84,.436],[.086,1.832,.435],[.099,1.807,.43],[.099,1.795,.37]],.007,alloy,9);

  // Folded rear pouch under a stitched hood, two cinches and buckles.
  loft(canvas,[[1.093,.072,.017,.414],[1.11,.129,.056,.424],[1.137,.145,.069,.424],
    [1.235,.152,.076,.427],[1.277,.148,.071,.427],[1.353,.151,.071,.426],
    [1.41,.146,.063,.425],[1.452,.132,.043,.423],[1.466,.017,.01,.423]],20,textile,.82);
  loft(0x818365,[[1.325,.122,.047,.449],[1.336,.14,.064,.449],[1.371,.157,.068,.442],
    [1.441,.146,.051,.431],[1.463,.128,.046,.418],[1.48,.078,.027,.406],
    [1.48,.005,.002,.406]],20,textile,.54);
  tube(web,[[-.151,1.357,.454],[-.126,1.336,.484],[-.102,1.329,.498],[0,1.323,.505],
    [.102,1.329,.498],[.126,1.336,.484],[.151,1.357,.454]],.006,textile);
  strap(web,[[-.133,1.185,.456],[-.108,1.178,.489],[0,1.176,.504],[.108,1.178,.489],[.133,1.185,.456]],.032,[0,1,0]);
  pad(web,0,1.39,.509,.104,.039,.012);
  pad(piping,0,1.393,.516,.082,.012,.003);
  // Flexible boot between the headbox and the back pad.
  for(let i=0;i<4;i++){
    const y=1.445+.026*i;
    loft(web,[[y,.153,.06,.206],[y+.009,.165,.064,.207],
      [y+.018,.167,.062,.209],[y+.027,.151,.06,.21]],16,vinyl);
  }

  // A scooped pan and lipped cushion, contoured around the seated thighs.
  loft(enamel,[[.68,.18,.171,.028],[.698,.233,.275,.014],[.756,.254,.313,-.014],
    [.782,.257,.326,-.016],[.795,.239,.31,-.015],[.79,.001,.001,0]],24,paint);
  loft(canvas,[[.774,.192,.231,-.043],[.789,.214,.268,-.054],[.811,.221,.278,-.055],
    [.83,.212,.265,-.041],[.841,.173,.239,-.028],[.838,.123,.219,-.028],
    [.84,.017,.177,-.025],[.84,.001,.001,0]],24,textile,.64);
  // Hands close around the top of the striped pull loop.
  for(const s of sides){
    const x=.063*s;
    lathe(caseColor,x,-.279,[[.797,.026],[.848,.025],[.853,.019],[.853,.01]],paint,12);
    grip(s,true);
  }
  tube(yellow,[[-.063,1.06,-.279],[-.061,1.076,-.279],[-.05,1.087,-.279],
    [-.036,1.092,-.279],[.036,1.092,-.279],[.05,1.087,-.279],[.061,1.076,-.279],[.063,1.06,-.279]],.014,vinyl,12);
  tube(ink,[[-.015,1.092,-.279],[.015,1.092,-.279]],.0145,vinyl,12);

  // Exposed dorsal carriage and central actuator, with nested polished shaft.
  lathe(edge,0,.414,[[.663,.001],[.667,.034],[.678,.047],[.707,.047],[.711,.039,.56],
    [.887,.039],[.896,.044],[.924,.044],[.932,.029],[.933,.023]],alloy);
  lathe(bright,0,.414,[[.913,.022],[1.06,.022],[1.068,.011]],machined);
  for(const y of [.752,.848,1.048]){
    tube(edge,[[-.212,y,.389],[-.153,y,.41],[.153,y,.41],[.212,y,.389]],.019,paint,8);
    cap(bright,0,y,.429,.018,.029);
  }
  tube(caseColor,[[-.147,.679,.326],[-.147,.701,.371],[-.126,.708,.378],
    [.126,.708,.378],[.147,.701,.371],[.147,.679,.326]],.022,paint,12);
  for(const s of sides){
    // Contoured head guards and the padded front seam around the helmet.
    const path=points=>points.map(([x,y,z])=>[s*x,y,z]);
    tube(soot,path([[.137,1.532,.176],[.165,1.583,.165],[.169,1.709,.174],
      [.158,1.79,.156],[.132,1.819,.154],[.082,1.845,.148],[0,1.852,.157]]),.0055,vinyl);
    plate(s,caseColor,.18,[[1.485,.241,.35,.012],[1.53,.184,.398,.063],
      [1.591,.171,.386,.057],[1.754,.184,.359,.042],[1.815,.225,.311,.009]]);
    tube(edge,path([[.182,1.534,.199],[.196,1.595,.186],[.19,1.73,.191],
      [.176,1.791,.215],[.162,1.825,.253],[.128,1.854,.284],[0,1.866,.304]]),.009,alloy,9);
    for(const y of [1.581,1.646,1.714]){
      cap(edge,.188*s,y,.236,.02,.029*s,0,12);
      cap(bright,.215*s,y,.236,.01,.005*s,0,6);
    }
    // Webbing exits each pair of recessed slots and turns onto the pad.
    for(let i=0;i<3;i++){
      const x=s*(.21-i*.004),y=1.563+i*.053;
      pad(soot,x,y,.307,.012,.027,.061,vinyl);
      pad(edge,x+s*.003,y+.006,.307,.015,.007,.049,alloy);
    }
    headMarker(s);
    cap(bright,.125*s,1.695,.458,.007,.017,2,6);
    cap(edge,.099*s,1.807,.38,.014,.046);
    pad(soot,s*.094,1.498,.41,.059,.034,.046,paint);
    cap(bright,.094*s,1.498,.432,.011,.008,2,6);
    cap(enamel,.188*s,1.54,.374,.041,.068,2,14);
    cap(bright,.188*s,1.54,.441,.019,.01,2,6);
    // Guide rails taper with the seat back. The channel and rollers stay
    // visible in silhouette instead of merging into a rectangular slab.
    const railZ=y=>.391+.023*(y-.73);
    plate(s,enamel,.209,[[.658,.324,.395,.027],[.698,.289,.429,.058],[.848,.247,.427,.068],
      [1.014,.264,.42,.071],[1.38,.283,.436,.062],[1.566,.305,.431,.054],[1.709,.324,.418,.044],
      [1.744,.352,.4,.021]]);
    for(const h of [-1,1]){
      const x=s*(.211+h*.021);
      tube(edge,[[x,.692,.421],[x,1.56,.438],[x,1.667,.422]],.009,alloy,8);
    }
    tube(soot,path([[.211,.693,.423],[.211,1.623,.444]]),.015,vinyl,8);
    for(const y of [.739,.973,1.276,1.594]){
      const z=railZ(y);
      cap(soot,s*.211,y,z+.014,.026,.049);
      cap(bright,s*.211,y,z+.063,.014,.01,2,6);
      cap(edge,s*.224,y,z-.037,.03,.039*s,0,14);
      cap(soot,s*.261,y,z-.037,.018,.006*s,0);
      cap(bright,s*.266,y,z-.037,.009,.005*s,0,6);
    }
    // Rolled triangular shoulder braces and the tensioner between them.
    tube(caseColor,path([[.069,1.428,.254],[.121,1.456,.228],[.16,1.494,.188],
      [.167,1.553,.165],[.16,1.581,.176]]),.014,vinyl,10);
    tube(enamel,path([[.198,1.425,.346],[.216,1.402,.26],[.18,1.404,.159],
      [.167,1.423,.094],[.165,1.442,.081],[.172,1.477,.096],[.182,1.542,.236]]),.018,paint,10);
    tube(web,path([[.169,1.467,.101],[.156,1.408,.078],[.164,1.116,.095],
      [.166,1.002,.112],[.195,.845,.144]]),.035,textile,10,[1,0,0],.25);
    pad(edge,s*.161,1.284,.08,.068,.065,.038,alloy);
    pad(soot,s*.161,1.286,.056,.05,.048,.016,vinyl);
    pad(piping,s*.161,1.286,.047,.027,.035,.01);
    // The diverging straps curl over the edge of the rear bag.
    strap(web,path([[.09,1.095,.41],[.09,1.136,.475],[.09,1.211,.495],[.09,1.303,.497],
      [.09,1.35,.508],[.09,1.41,.505],[.09,1.462,.474],[.09,1.488,.4]]),.035);
    pad(edge,s*.09,1.29,.5,.048,.049,.016,alloy);
    pad(soot,s*.09,1.29,.51,.03,.028,.006,vinyl);
    pad(piping,s*.09,1.291,.514,.029,.011,.003);
    // Turn the strap back through a wire bail and bar-tack its doubled
    // end. The parallel stitching follows the fold over the pouch hood.
    tube(bright,path([[.072,1.302,.503],[.07,1.283,.515],[.074,1.275,.519],
      [.106,1.275,.519],[.11,1.283,.515],[.108,1.302,.503]]),.003,alloy,6);
    strap(canvas,path([[.09,1.281,.51],[.09,1.275,.524],[.09,1.256,.518],
      [.09,1.227,.501],[.09,1.212,.496]]),.026);
    for(const h of [-1,1]){
      const u=.09+.012*h;
      tube(piping,path([[u,1.312,.5],[u,1.35,.51],[u,1.41,.507],[u,1.462,.476],
        [u,1.488,.401]]),.0014,textile,4);
    }
    for(const h of [-1,1]){
      const y=1.24+h*.008,z=.51+h*.0046;
      tube(piping,path([[.079,y,z],[.09,y,z+.001],[.101,y,z]]),.0016,textile,4);
    }
    tube(web,path([[.134,1.114,.412],[.148,1.157,.434],[.153,1.278,.449],
      [.154,1.348,.448],[.151,1.392,.449],[.132,1.443,.463],[.087,1.466,.455]]),.005,textile);
    strap(piping,path([[.032,1.126,.465],[.037,1.165,.491],[.063,1.212,.495],
      [.089,1.252,.499]]),.013);
    // Formed lap guards, pivot covers and brake-release levers.
    plate(s,enamel,.237,[[.717,-.178,.166,.011],[.754,-.292,.224,.035],
      [.791,-.319,.251,.063],[.847,-.323,.256,.06],[.902,-.285,.256,.057],
      [.931,-.231,.248,.046],[.941,-.117,.232,.04],[.953,.024,.217,.037],
      [1.012,.14,.207,.033],[1.046,.174,.204,.01]]);
    tube(edge,path([[.26,.771,-.282],[.266,.831,-.294],[.262,.89,-.261],[.257,.922,-.21],
      [.257,.93,-.113],[.257,.943,.029],[.255,.987,.102],[.249,1.037,.184]]),.008,alloy,8);
    tube(soot,path([[.262,.788,-.257],[.264,.791,-.089],[.266,.793,.141],[.259,.836,.197]]),.013,vinyl);
    // Countersunk retaining screws and stamped ribs in the pan.
    for(const z of [-.242,-.205,-.168,-.131,-.094,-.057]){
      tube(caseColor,path([[.267,.819,z],[.269,.832,z+.009],[.27,.846,z+.015]]),.009,paint);
    }
    for(const z of [-.243,-.142,.113])
      cap(bright,.262*s,.81,z,.007,.012*s,0,6);
    cap(caseColor,.254*s,.863,.061,.061,.023*s,0,16);
    cap(edge,.273*s,.863,.061,.04,.012*s,0,14);
    cap(soot,.284*s,.863,.061,.029,.005*s,0);
    cap(bright,.288*s,.863,.061,.014,.008*s,0,6);
    tube(edge,path([[.28,.867,.058],[.28,.881,.011],[.286,.877,-.062],[.286,.877,-.228]]),.014,alloy,10);
    grip(s,false);
    cap(red,.286*s,.877,-.225,.02,-.012);
    // Asymmetric equipment bottles, curved shoulders, retaining bands,
    // valve stem, manifold and bundled return hoses.
    const x=s*.236,z=.222;
    lathe(s<0?0x3a6356:0x676e59,x,z,[[.884,.013],[.904,.039],[.933,.051],
      [.975,.055],[1.244,.055],[1.273,.053],[1.291,.047],[1.308,.036],[1.316,.019]],paint);
    for(const y of [.985,1.207]){
      lathe(soot,x,z,[[y-.005,.054],[y-.003,.058],[y+.027,.058],[y+.029,.054]],vinyl);
      lathe(bright,x,z,[[y,.058],[y+.004,.06],[y+.018,.06],[y+.021,.058]],alloy);
      cap(enamel,.267*s,y+.011,.259,.015,.032*s,0,8);
    }
    lathe(brass,x,z,[[1.311,.019],[1.328,.019],[1.33,.023],[1.344,.023],[1.345,.013],
      [1.356,.013],[1.36,.004]],alloy,10);
    tube(rubber,path([[.236,1.345,.222],[.246,1.376,.213],[.249,1.395,.203],
      [.248,1.412,.176],[.234,1.426,.154],[.192,1.44,.135],[.177,1.48,.111]]),.011,vinyl,10);
    tube(s===1?brass:edge,path([[.253,1.385,.205],[.251,1.4,.195],
      [.245,1.41,.182]]),.014,alloy,10);
    tube(soot,path([[.226,.958,.229],[.244,.899,.189],[.243,.872,.173],[.248,.843,.168],
      [.244,.815,.166],[.225,.805,.18]]),.015,vinyl,10);
    lathe(caseColor,x,z,[[.877,.021],[.886,.045],[.91,.046],[.918,.032]],paint,12);
    cap(s===1?brass:red,s*.216,1.333,.22,.011,s*.05,0,8);
    pad(0x97a197,.289*s,1.142,.222,.007,.042,.05,vinyl);
    regulator(s);
    // Curved cradle feet carry the clamp load back to the carriage.
    for(const y of [.995,1.217]){
      tube(enamel,path([[.275,y,.254],[.263,y,.283],[.242,y,.307],
        [.223,y,.324]]),.018,paint,6,[0,1,0],.45);
      cap(bright,s*.294,y,.259,.008,s*.009,0,6);
      cap(edge,s*.236,y,.307,.013,s*.017,0,8);
    }
    for(let i=0;i<3;i++)pad(ink,.293*s,1.134+i*.009,.222,.003,.005,.037-i*.006,vinyl);
    tube(edge,path([[.236,1.333,.222],[.267,1.333,.24],[.282,1.334,.282],
      [.283,1.365,.322],[.263,1.445,.341],[.233,1.458,.344]]),.007,alloy,8);
    for(let j=0;j<3;j++){
      const x=.163-.023*j,y=.94-.04*j;
      tube(j===2?brass:j?edge:soot,path([[x,1.121,.418],[x,1.083,.461],[x-.013,1.04,.467],
        [x-.045,y+.026,.462],[x-.083,y,.447],[.018,y,.42]]),.009-j*.001,vinyl,8);
    }
    // A bundle of control lines descends through the carriage channel.
    const upper=s===1?1.335:1.215;
    tube(s===1?brass:rubber,path([[.244,upper,.312],[.255,upper-.027,.327],
      [.255,1.134,.334],[.266,1.082,.34],[.265,1.024,.346],[.233,.978,.339]]),.009,vinyl,9);
    for(let i=0;i<3;i++){
      const y=upper-.044-i*.048;
      cap(edge,s*.237,y,.327,.013,.027*s,0,8);
    }
    // Under-pan reinforcing ribs, paired bell lips and dark recessed exits.
    // Their centre lines also anchor the moving plumes during launch.
    lathe(caseColor,s*.135,-.074,[[.626,.031],[.643,.066],[.659,.077],[.681,.079],[.709,.077]],paint);
    lathe(edge,s*.135,-.074,[[.659,.047,.35],[.64,.036,.7],[.621,.032],[.609,.034],
      [.589,.047],[.579,.058],[.576,.058],[.576,.044],[.601,.032,.45],
      [.62,.026,.23],[.626,.001,.08]],alloy,24);
    // Bronze throat clamp, split ears and tie bolt. The sacrificial liner
    // follows the interior taper without closing the mouth of the bell.
    lathe(brass,s*.135,-.074,[[.611,.034],[.613,.037],[.623,.037],[.625,.032]],alloy,16);
    lathe(0x574136,s*.135,-.074,[[.578,.043],[.601,.031],[.619,.025,.35]],paint,24);
    for(const h of [-1,1])
      pad(edge,s*(.135+h*.009),.618,-.112,.009,.014,.021,alloy);
    cap(bright,s*.121,.618,-.117,.004,s*.033,0,6);
    cap(brass,s*.148,.618,-.117,.007,s*.006,0,6);
    // Shielded ignition line and compression nut on the motor housing.
    tube(rubber,path([[.135,.67,-.139],[.135,.656,-.168],[.114,.653,-.188],
      [.057,.661,-.189],[.023,.676,-.162],[0,.69,-.121]]),.006,vinyl,6);
    cap(brass,s*.135,.67,-.146,.012,-.016,2,6);
    for(const h of [-1,1]){
      const x=.135+.083*h;
      tube(enamel,path([[x,.71,-.214],[x,.675,-.158],[x,.662,-.06],[x,.683,.122],[x,.731,.246]]),.018,paint,8);
    }
    // Recessed heat shields and fasteners breaking up the underside.
    lathe(soot,s*.135,-.074,[[.643,.061],[.651,.076],[.658,.076]],paint);
    for(let i=0;i<7;i++){
      const a=i*2*PI/7;
      lathe(bright,s*.135+.063*cos(a),-.074+.063*sin(a),
        [[.64,.001],[.641,.006],[.652,.006]],alloy,6);
    }
    tube(edge,path([[.155,.659,-.034],[.155,.658,.103],[.136,.668,.189],[.089,.681,.238],[.042,.753,.33]]),.012,alloy,9);
  }
  const seat=g.mesh('Ejection seat');
  // The empty chair tumbles immediately after burnout. Use its absolute
  // pose so the soot resets when replay jumps back to a fresh launch.
  const mat=seat.material,compile=mat.onBeforeCompile;
  mat.customProgramCacheKey=()=>'rescue-seat';
  mat.onBeforeCompile=shader=>{
    compile(shader);
    shader.uniforms.spent={get value(){return Math.min(1,Math.abs(seat.rotation.x)*5);}};
    shader.vertexShader='uniform float spent;\n'+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      float throat=length(vec2(abs(position.x)-.135,position.z+.074));
      float deposit=(1.-smoothstep(.58,.656,position.y))*(1.-smoothstep(.04,.074,throat));
      vColor.rgb*=mix(vec3(1.),vec3(.26,.19,.17),deposit*spent);
      vColor.rgb+=vec3(1.,.23,.04)*seatBurn*deposit;
    `);
  };
  return seat;
}
