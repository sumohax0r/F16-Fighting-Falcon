// A seven-cell ram-air wing. Local and network pilots use the same cut of
// fabric, with a coarser tessellation and a rigid foil for distant players.
import * as T from './three.module.js';
const {sin,cos,max,min,abs,PI,exp}=Math;
const cells=7,spanSteps=20,chordSteps=28;
const lineRows=[.21,.39,.55,.69,1];
const station=(j,along)=>.5-.5*cos(PI*j/along);
const sat=x=>max(0,min(1,x));
function ease(x){x=sat(x);return x*x*(3-2*x)}

export function wing(across=spanSteps,along=chordSteps){
  const xyz=[],rgb=[],uv=[],index=[],stitches=[],color=new T.Color();
  // Four neighboring offsets let us differentiate the bent surface
  // directly, without traversing sixteen thousand faces each frame.
  const tangents=[],face=[];
  const detailed=across>=spanSteps&&along>=chordSteps;
  function neighbors(a,b,c,d){tangents.push(a*3,b*3,c*3,d*3)}
  const stride=along+1,row=(across+1)*stride;
  const stitch=(a,b,c,d)=>index.push(a,b,d,b,c,d);
  for(let cell=0;cell<cells;cell++){
    const start=xyz.length/3;
    const pigment=cell===0||cell===6?0x324751:cell===2||cell===4?0xfff7de:0xfb5418;
    for(let skin=0;skin<2;skin++)for(let i=0;i<=across;i++){
      const section=i/across,u=2*(cell+section)/cells-1,tip=u*u;
      const crown=sin(PI*section)**.62,bulge=abs(sin(2*PI*section))**.66;
      const span=sin(.83*u)/sin(.83);
      for(let j=0;j<=along;j++){
        const v=station(j,along);
        const chord=(v-.48)*(3.46-.54*tip)+.56*tip*tip;
        // Rounded inlet lips ahead of the lower skin, cambered upper
        // surface and two pressure lobes to each load-bearing rib.
        const nose=exp(-v*28),pressure=(1-v**1.9)*(1-.18*nose);
        const inflation=.098*crown+.068*bulge;
        const foil=skin?-.11-.64*inflation+.045*nose:
          .12+.29*sin(PI*v)**.54+inflation+.055*nose;
        const seam=(1-.85*crown)*(.015*sin(39*v+22*u)+.009*cos(76*v-11*u));
        // A folded binding stiffens both lips. The brake line gathers
        // the trailing hem at the ribs, leaving a scallop between them.
        const welt=detailed?(j===1?.018:j===2?.006:0):0;
        // A short seam down the centre of each cell pinches the two
        // lobes together aft. Leave the hem shared by the two skins.
        const gather=(.069*(1-crown)+.043*(1-bulge)*crown)*v**8;
        const depth=foil*pressure+seam+.022*cos(19*u+6*v)*crown+(skin?-welt:welt)-gather;
        const x=4.32*span+depth*.64*u;
        const y=8.24-1.87*tip-.23*v*v+depth;
        const z=chord+(skin?.14:-.095)*nose-(.13*crown+.038*bulge)*nose
          +(.053*bulge-.087*crown)*v**5;
        const k=xyz.length/3;
        const left=i?k-stride:k,right=i<across?k+stride:k;
        neighbors(skin?right:left,skin?left:right,j?k-1:k,j<along?k+1:k);
        xyz.push(x,y,z);
        if(detailed)face.push(skin?1:-1);
        uv.push(cell+section,v);
        const shade=(skin?.57:1)*(.42+.36*crown+.22*bulge)*(.83+.17*cos(PI*v));
        const crease=1+.083*sin(39*v+21*u)+.059*cos(111*u+v*11)
          -.16*(1-bulge)*crown*ease((v-.72)/.23);
        color.setHex(pigment).multiplyScalar(shade*crease);
        rgb.push(color.r,color.g,color.b);
        if(i&&j){
          if(skin)stitch(k-stride-1,k-1,k,k-stride);
          else stitch(k-stride-1,k-stride,k,k-1);
        }
      }
    }
    // Each partition has its own normal and a shadowed interior. The two
    // outer ribs are end caps. Shared station indices drive the line trees.
    for(const i of cell===0?[0,across]:[across]){
      const a=start+i*stride,b=a+row;
      for(let j=0;j<=along;j++){
        const k=xyz.length/3;
        for(const p of [a+j,b+j]){
          const e=xyz.length/3;
          neighbors(i?k:k+1,i?k+1:k,j?e-2:e,j<along?e+2:e);
          xyz.push(xyz[p*3],xyz[p*3+1],xyz[p*3+2]);
          if(detailed)face.push(0);
          uv.push(uv[p*2],uv[p*2+1]);
          color.setHex(i===0||cell===6?0x354957:0x6a5744).multiplyScalar(.82-.65*j/along);
          rgb.push(color.r,color.g,color.b);
        }
        if(j){
          if(i)stitch(k-2,k,k+1,k-1);
          else stitch(k-2,k-1,k+1,k);
        }
      }
      stitches.push(lineRows.map(f=>b+Math.round(along*f)));
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(detailed)geo.setAttribute('clothFace',new T.Int8BufferAttribute(face,1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return {geo,stitches,tangents:new Uint16Array(tangents)};
}

// Stitches and tapes live on the cloth, with screen-space filtering to
// suppress sparkle when a stitch is smaller than a pixel. No texture fetches.
function ripstop(){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    const decl='varying vec2 vPanel; varying float vSkin;\n';
    shader.uniforms.loadRows={value:new T.Vector4().fromArray(lineRows.slice(0,4)
      .map(f=>station(Math.round(chordSteps*f),chordSteps)))};
    shader.vertexShader='attribute float clothFace;\n'+decl+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvPanel=uv; vSkin=clothFace;');
    shader.fragmentShader='uniform vec4 loadRows;\n'+decl+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 fabricPx=max(fwidth(vPanel),vec2(.00001));
      vec2 ribDist=abs(fract(vPanel+.5)-.5);
      vec2 hem=1.-smoothstep(vec2(.009,.012)-fabricPx,vec2(.009,.012)+fabricPx,ribDist);
      float press=abs(fract(vPanel.x*2.+.5)-.5)*.5;
      float seam=1.-smoothstep(.003-fabricPx.x,.003+fabricPx.x,press);
      float thread=smoothstep(.23,.4,fract(vPanel.y*133.))*(1.-smoothstep(.52,.68,fract(vPanel.y*133.)));
      float stitch=thread*(1.-smoothstep(.001,.006,fabricPx.y))*hem.x;
      float bands=vPanel.y-.048*abs(vPanel.x-3.5);
      float bandWidth=max(fwidth(bands),.0001);
      float band=1.-smoothstep(.032-bandWidth,.032+bandWidth,abs(bands-.697));
      float piping=1.-smoothstep(.006-bandWidth,.006+bandWidth,abs(bands-.647));
      float highVis=1.-smoothstep(2.485,2.50,abs(vPanel.x-3.5));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.023,.04,.048),band*highVis);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.97,.75,.41),piping*highVis);
      float edge=abs(vPanel.x-3.5);
      float tipMask=smoothstep(2.49,2.53,edge);
      float tape=abs(vPanel.y-.42+.24*(edge-3.0));
      float twin=1.-smoothstep(.018-bandWidth,.018+bandWidth,abs(tape-.044));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.158,.033),twin*tipMask);
      // Faint folds fanning out from the seam and tie points plus small
      // diamonds of denser cloth reinforcing the leading and trailing hems.
      float pleat=cos(113.*vPanel.x+vPanel.y*28.+sin(vPanel.y*23.+vPanel.x)*2.5);
      float tie=1.-smoothstep(.06,.21,ribDist.x+ribDist.y*2.);
      float pucker=(1.-smoothstep(.06,.31,ribDist.x))*(1.-smoothstep(.015,.052,fabricPx.x));
      diffuseColor.rgb*=1.+pucker*.115*pleat-.23*tie;
      diffuseColor.rgb*=1.-.24*seam-.44*hem.x;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.033,.026),.88*hem.y);
      diffuseColor.rgb+=vec3(.21,.18,.14)*stitch;
      // The lower skin carries 32 suspension tabs and six brake tabs.
      // Keep the patch, webbing and box-X thread on the same moving UVs.
      if(vSkin>.5){
        vec4 rows=abs(vec4(vPanel.y)-loadRows);
        float dy=min(min(rows.x,rows.y),min(rows.z,rows.w));
        if(edge>1.)dy=min(dy,1.-vPanel.y);
        vec2 patchUV=vec2(ribDist.x,dy)*vec2(9.,26.);
        float aa=max(.025,9.*fabricPx.x+26.*fabricPx.y);
        float detailFade=1.-smoothstep(.55,1.5,aa);
        float diamond=detailFade*(1.-smoothstep(1.-aa,1.+aa,patchUV.x+patchUV.y));
        vec2 tabUV=patchUV*vec2(3.7,1.6);
        float boxEdge=max(tabUV.x,tabUV.y);
        float tab=detailFade*(1.-smoothstep(1.-2.*aa,1.+2.*aa,boxEdge));
        float needle=min(abs(boxEdge-.8),abs(tabUV.x-tabUV.y));
        float threadX=(1.-smoothstep(.04,.08+aa,needle))*(1.-smoothstep(.08,.48,aa));
        diffuseColor.rgb*=1.-.42*diamond;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.145,.087)+threadX*vec3(.53,.45,.31),tab);
      }
      // Two rows of lockstitch along each rolled intake binding.
      float lipDist=abs(abs(vPanel.y-.012)-.007);
      float lip=1.-smoothstep(.001-fabricPx.y,.001+fabricPx.y,lipDist);
      float lockstitch=smoothstep(.25,.42,abs(fract(vPanel.x*42.)-.5));
      diffuseColor.rgb+=abs(vSkin)*lip*(1.-smoothstep(.002,.012,fabricPx.y))*
        (.09+.19*lockstitch*(1.-smoothstep(.006,.02,fabricPx.x)))*vec3(1.,.82,.55);
      vec2 grid=abs(fract(vPanel*vec2(48.,132.))-.5);
      diffuseColor.rgb*=1.-.065*smoothstep(.37,.47,max(grid.x,grid.y))*
        (1.-smoothstep(.001,.006,max(fabricPx.x*.38,fabricPx.y)));
      // The inlet lips admit light to the first few inches of the cell.
      // Occlude the interior faces, leaving the outside end caps intact.
      float skin=abs(vSkin);
      float interior=gl_FrontFacing ? 0. : skin;
      interior+= (1.-skin)*(1.-step(3.49,edge));
      diffuseColor.rgb*=1.-interior*(.36+.55*smoothstep(.0,.23,vPanel.y));
      // Forked reinforcing tape spreads the brake load into each panel.
      // Allow the six actual fan anchors to show through the upper skin.
      float run=1.-vPanel.y;
      float fork=abs(ribDist.x-1.72*run);
      float taper=max(.0001,fabricPx.x+1.72*fabricPx.y);
      float brace=1.-smoothstep(.012-taper,.012+taper,fork);
      brace*=skin*step(1.,edge)*(1.-smoothstep(.12,.175,run))*(1.-smoothstep(.03,.09,taper));
      diffuseColor.rgb*=1.-.26*brace;
    `).replace('#include <opaque_fragment>',`
      #if NUM_DIR_LIGHTS > 0
        float transmit=max(0.,-dot(normal,directionalLights[0].direction));
        outgoingLight+=diffuseColor.rgb*directionalLights[0].color*.088*transmit;
      #endif
      #include <opaque_fragment>
    `);
  };
  return material;
}

export function sail(group){
  const across=spanSteps,along=chordSteps,{geo,stitches,tangents}=wing();
  const mesh=new T.Mesh(geo,ripstop());
  mesh.name='Recovery canopy';
  mesh.frustumCulled=false;
  group.add(mesh);
  const pos=geo.attributes.position.setUsage(T.DynamicDrawUsage),pts=pos.array;
  const normal=geo.attributes.normal.setUsage(T.DynamicDrawUsage),norm=normal.array;
  const base=pts.slice(),uv=geo.attributes.uv.array;
  // Cache the deformation once per station pair. A rib, the adjoining
  // skins and both sides of a partition must move together without cracks.
  const stride=along+1,acrossN=cells*across+1,n=stride*acrossN;
  const map=new Uint16Array(pos.count);
  const width=new Float32Array(acrossN),height=new Float32Array(n),wake=new Float32Array(n);
  const spanRow=new Uint8Array(pos.count),scallop=new Float32Array(acrossN);
  const vent=new Float32Array(acrossN),camber=new Float32Array(pos.count);
  const swell=new Float32Array(stride),curl=new Float32Array(stride);
  const rippleA=new Float32Array(stride),rippleB=new Float32Array(stride);
  for(let j=0;j<stride;j++){
    const v=uv[2*j+1];
    swell[j]=v;
    curl[j]=ease((v-.52)/.48)*(.36+.64*v*v);
  }
  for(let i=0;i<acrossN;i++)scallop[i]=sin(2*PI*i/across)**2;
  for(let i=0;i<pos.count;i++){
    const row=Math.round(uv[2*i]*across);
    const j=Math.round(Math.acos(1-2*uv[2*i+1])*along/PI);
    map[i]=row*stride+j;
    spanRow[i]=row;
    const u=2*row/(acrossN-1)-1,v=swell[j];
    camber[i]=base[i*3+1]-(8.24-1.87*u*u-.23*v*v+.12*sin(PI*v));
  }
  function deform(r,fall,t){
    const cut=r.status==='cut',release=cut?ease(r.elapsed/1.26):0;
    mesh.visible=r.deploy>.022&&fall<.999&&release<1;
    if(!mesh.visible)return;
    const brake=max(r.flare||0,r.brake||0),steer=r.steer||0;
    const amount=cut?1:r.deploy;
    // Start with a bundle leaving the pack. The cords reach line stretch
    // before the end cells inflate. Tie the whole shot to deployment,
    // whether it starts at seat release or after a prolonged freefall.
    const opening=ease((amount-.19)/.71),rise=ease((amount-.019)/.49);
    const snap=sin(PI*ease((amount-.38)/.57));
    const puff=sin(6*t),wind=cos(4.1*t),roll=(r.bank||0)*.41*opening*(1-release)*(1-fall);
    const c=cos(roll),s=sin(roll),spread=1+.096*sin(opening*PI);
    const loft=rise*(1+.037*snap)*(1-.79*fall)*(1-.44*release);
    const peel=cut?r.elapsed*(3.7+8*r.elapsed):0;
    const turbulence=.025+(.041+.098*rise)*(1-opening)+.32*fall+.42*release;
    const packed=.64*(1-ease((amount-.15)/.26));
    for(let j=0;j<stride;j++){
      rippleA[j]=sin(17*t-12*swell[j]);
      rippleB[j]=cos(17*t-12*swell[j]);
    }
    for(let i=0,k=0;i<acrossN;i++){
      const u=2*i/(acrossN-1)-1;
      const brakeLine=min(1,brake+max(0,u*steer)*1.22)*(1-release);
      const fill=ease((amount-.08-.25*u*u)/(.64+.03*u*u));
      // Gather the outer ribs last, without letting the outer panels
      // roll inside the center ones while the bag is still opening.
      const pressure=(.045+.137*rise+.726*opening+.092*fill)*spread*(1-.47*fall)*(1-.42*release);
      const drag=brakeLine*(.42+.53*abs(u));
      const pleat=sin(31*u-8*t),billow=sin(5*u+2*t);
      const a=sin(18*u),b=cos(18*u);
      const fold=(1-fill)*(.095*pleat-.53*u*u)*rise;
      const sweep=fall*(3.6+.71*billow)+release*(2.5+.63*pleat);
      // After release one tip spills first. The pressure loss travels
      // across the cells, folding the tip and whipping the loose tail.
      const spill=cut?ease((r.elapsed-.12-.23*(1-u))/.52):0;
      // Unpressurised panels stay thin inside the opening bundle. Pulling
      // a brake tightens the ribs first while fabric between them bellies.
      vent[i]=.88*spill+packed*(1-fill);
      const tuck=spill*u*u,flutter=spill*sin(29*t+13*u);
      width[i]=pressure*(1-.28*tuck);
      const lift=drag*scallop[i]*.084*opening;
      for(let j=0;j<stride;j++,k++){
        const v=swell[j],bend=(drag-lift*curl[j])*curl[j];
        const ripple=turbulence*((rippleA[j]*b+rippleB[j]*a)*(.27+.79*v)+.49*pleat);
        height[k]=.06+puff*.032+wind*u*.044+fold+.11*brake*(1-v)-bend+ripple-.84*tuck+.36*flutter*curl[j];
        wake[k]=sweep+.107*wind+.46*brake-.39*bend+ripple*.31+.52*tuck*(1-v);
      }
    }
    const chord=(.097+.903*opening)*(1-.38*release);
    const arc=.53+.47*opening;
    for(let i=0,j=0;i<pos.count;i++,j+=3){
      const k=map[i],row=spanRow[i],x=base[j]*width[row],deflate=camber[i]*vent[row];
      const y=(6.25+(base[j+1]-deflate-7.82)*arc)*loft+height[k];
      pts[j]=x*c+y*s+release*(1.4+1.6*release);
      pts[j+1]=max(.07,1.57+y*c-x*s-2.68*fall)+peel;
      pts[j+2]=base[j+2]*chord+(.42+1.36*rise)*(1-rise)+wake[k];
    }
    pos.needsUpdate=true;
    for(let i=0,j=0;i<tangents.length;i+=4,j+=3){
      const a=tangents[i],b=tangents[i+1],c=tangents[i+2],d=tangents[i+3];
      const ax=pts[b]-pts[a],ay=pts[b+1]-pts[a+1],az=pts[b+2]-pts[a+2];
      const bx=pts[d]-pts[c],by=pts[d+1]-pts[c+1],bz=pts[d+2]-pts[c+2];
      const nx=by*az-bz*ay,ny=bz*ax-bx*az,nz=bx*ay-by*ax;
      const inv=1/Math.sqrt(max(1e-16,nx*nx+ny*ny+nz*nz));
      norm[j]=nx*inv;norm[j+1]=ny*inv;norm[j+2]=nz*inv;
    }
    normal.needsUpdate=true;
  }
  return {deform,mesh,stitches,pts};
}
