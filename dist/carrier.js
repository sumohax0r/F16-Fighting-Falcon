import * as T from './three.module.js';
import {carrier,carrierPlan} from './airfields.js';
import {addTractors,tractorPositions} from './carrier-tractors.js';
import {carrierDamage} from './carrier-damage.js';
import {deckPanels,panelUV,lift,service,coupling,catapult,shield} from './carrier-panels.js';
import {surfaceClimate,surfaceContactGLSL} from './surface-climate.js';

// The deck is drawn in plan coordinates then baked into local metres.
// The bow points down -Z and the waterline is -20.
// All fittings are static. Batch by finish, including the lamps and deck paint.
const port = -1, starboard = 1, sides = [port,starboard];
const steel=0x758794, hull=0x596b79, dark=0x26333e, lip=0x99a8ae, soot=0x18232b,
      glass=0x183644, light=0xc4cccd, white=0xe7e4cf, gold=0xf4b439, red=0xe45232;

function batch(shared) {
  // Close fittings share the same vertex pool. Their indices go after
  // the permanent silhouette so changing LOD never uploads geometry.
  const {positions=[],colors=[],patches=[]}=shared||{};
  const indices=[],outline=[],tone=new T.Color(),highlight=new T.Color();
  function face(a,b,c,d,color,topColor) {
    const n=positions.length/3;
    tone.setHex(color);
    positions.push(...a,...b,...c);
    indices.push(n,n+1,n+2);
    if(d) {
      positions.push(...d);
      indices.push(n,n+2,n+3);
    }
    if(topColor!==undefined) highlight.setHex(topColor);
    for(let i=0;i<(d?4:3);i++) {
      const t=topColor!==undefined && (i===1||i===2)?highlight:tone;
      colors.push(t.r,t.g,t.b);
    }
  }
  function rect(x,z,w,d,color,y=0) {
    const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2;
    face([l,y,a],[l,y,b],[r,y,b],[r,y,a],color);
  }
  function patch(x,z,w,d,color,block) {
    patches.push([positions.length/3,panelUV(block)]);
    // A dim glint survives when the socket artwork fades into its mip.
    if(block===coupling){
      const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2;
      face([l,0,a],[l,0,b],[r,0,b],[r,0,a],color,color===dark?0x5c676c:lip);
    }else rect(x,z,w,d,color);
  }
  function line(x,z,x1,z1,w,color) {
    const k=.5*w/Math.hypot(x1-x,z1-z),dx=(z1-z)*k,dz=(x-x1)*k;
    face([x-dx,0,z-dz],[x1-dx,0,z1-dz],[x1+dx,0,z1+dz],[x+dx,0,z+dz],color);
  }
  // Rings run clockwise as seen from below. Each panel has its own vertices
  // for a hard edge without needing a separate material per plate.
  function skin(a,b,color,topColor) {
    for(let i=0;i<a.length;i++) {
      const j=(i+1)%a.length;
      face(a[i],b[i],b[j],a[j],color,topColor);
    }
  }
  function cap(ring,color) {
    for(let i=1;i<ring.length-1;i++) face(ring[0],ring[i+1],ring[i],null,color);
  }
  function box(x,y,z,w,h,d,color) {
    const l=x-w/2,r=x+w/2,f=z-d/2,a=z+d/2,b=y-h/2,t=y+h/2;
    skin([[l,b,f],[r,b,f],[r,b,a],[l,b,a]],[[l,t,f],[r,t,f],[r,t,a],[l,t,a]],color);
    rect(x,z,w,d,color,t);
    rect(x,z,-w,d,color,b);
  }
  function post(x,y,z,r,h,color,top=r,n=8) {
    const ring=(height,radius)=>Array.from({length:n},(_,i)=>{
      const a=2*Math.PI*i/n;
      return [x+radius*Math.cos(a),height,z+radius*Math.sin(a)];
    });
    const a=ring(y,r),b=ring(y+h,top);
    skin(a,b,color);
    cap(b,color);
  }
  // Keep complete surfaces in the distant silhouette. Moving only indices
  // leaves the contiguous vertex ranges for damage and replay intact.
  function retain(start=0){
    outline.push(...indices.splice(start));
  }
  function mesh(name,material,near,fine,tier,paint=false) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    const distant=outline.length,standard=distant+indices.length,close=standard+near.indices.length;
    g.setIndex(outline.concat(indices,near.indices,fine.indices));
    if(paint){
      const uv=new Uint16Array(positions.length/3*2);
      for(const [start,coords] of patches){
        for(let i=0;i<8;i++)uv[start*2+i]=Math.round(coords[i]*65535);
      }
      g.setAttribute('uv',new T.Uint16BufferAttribute(uv,2,true));
      // The wire scuffs and some mirrored stencil wedges were wound
      // backwards. All paint belongs to the upper face at deck level.
      const order=g.index.array;
      for(let i=0;i<order.length;i+=3){
        const a=3*order[i],b=3*order[i+1],c=3*order[i+2];
        if((positions[b]-positions[a])*(positions[c+2]-positions[a+2])>
           (positions[c]-positions[a])*(positions[b+2]-positions[a+2]))
          [order[i+1],order[i+2]]=[order[i+2],order[i+1]];
      }
      material.side=T.FrontSide;
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const obj=new T.Mesh(g,material);
    obj.name=name;
    const eye=new T.Vector3(),center=new T.Vector3(),viewport=new T.Vector4();
    obj.onBeforeRender=function(renderer,scene,camera){
      eye.setFromMatrixPosition(camera.matrixWorld);
      center.setFromMatrixPosition(this.matrixWorld);
      // A sight resolves another level before the naked eye. The deck
      // never rolls, so no paint is visible from below its plane.
      const zoom=Math.max(.65,Math.min(10,camera.projectionMatrix.elements[5]*.68));
      const height=renderer?.getCurrentViewport?.(viewport)?.w??1080;
      const scale=zoom*(tier.value<2?.65:1)*Math.max(.5,Math.min(2,height/1080));
      const d2=eye.distanceToSquared(center)/(scale*scale);
      g.setDrawRange(0,paint&&eye.y<center.y?0:d2>1500**2?distant:
        d2>820**2?standard:d2>350**2?close:g.index.count);
    };
    return obj;
  }
  return {face,rect,patch,line,skin,cap,box,post,mesh,positions,colors,indices,retain,patches};
}

function buildHull(b,lights,detail) {
  // Loft the flared hull from station widths. The fine bow recedes below
  // the foredeck, while the near-vertical transom has a recessed boat bay.
  const stations=[[-158,.45,1.3],[-149,5,6],[-130,11,7],[-100,17,4],[-77,19],[96,19],[124,18],[152,15.5]];
  const bands=[[-25,.68],[-20.35,.89,0x743c35],[-19.72,.91,0x15232a],[-18.7,.94,0x202d36],
               [-18.5,.943,0x606c71],[-16.3,.97,0x465966],[-9,1,hull],[-7.8,1.05,steel],
               [-4,1.12,0x3d515e],[-1.6,1.19,dark]];
  const section=(s,[z,w,flare=0],y,k)=>[s*(w*k+flare*Math.max(0,(y+9)/7.4)),y,
    z+Math.max(0,(-z-66)/92)*(-y)*.65];
  let prev;
  for(const [y,k,c] of bands) {
    const frame=(s,f)=>section(s,f,y,k);
    const ring=[...stations.map(f=>frame(starboard,f)),...stations.map(f=>frame(port,f)).reverse()];
    // Cool the upper shell in the shadow of the projecting galleries.
    if(prev) b.skin(prev,ring,c,y===-9?0x394d5b:y===-4?0x293c48:undefined);
    prev=ring;
  }
  b.retain();
  // A launch sits in cradles, with a raised stem, rubber gunwale, cabin
  // and outboard. The same local frame also fits the transom boat.
  function launch(P) {
    const ring=(y,w,k)=>[[-.55,-3.1],[0,-4.35],[.55,-3.1],[1,-1.8],[1,3.7],[-1,3.7],[-1,-1.8]]
      .map(([x,z])=>P(x*w,y+Math.max(0,-z-1.8)*.13,z*k));
    const chine=ring(.2,.46,.82),rail=ring(.87,1.06,1),rim=ring(1.05,1.09,1);
    b.skin(chine,rail,0xb94727);
    b.skin(rail,rim,soot); b.cap(rim,0xb25a36);
    const cabin=(w,y,a,d)=>[P(-w,y,a),P(w,y,a),P(w,y,d),P(-w,y,d)];
    const window=cabin(.73,1.46,-1.7,1.85),roof=cabin(.72,2.12,-1.21,1.75);
    b.skin(cabin(.75,1,-1.8,2),window,lip);
    b.skin(window,roof,glass);
    b.skin(roof,cabin(.78,2.28,-1.3,1.86),white);
    b.cap(cabin(.78,2.28,-1.3,1.86),light);
    // Split the raked windshield. A bright rescue panel and a recessed
    // escape hatch are visible on the cabin top beneath the falls.
    detail.face(P(-.05,1.46,-1.74),P(.05,1.46,-1.74),
      P(.05,2.12,-1.25),P(-.05,2.12,-1.25),light);
    detail.cap(cabin(.69,2.3,-1.19,.37),red);
    detail.cap(cabin(.51,2.3,.55,1.63),dark);
    detail.cap(cabin(.45,2.33,.61,1.57),steel);
    for(const sign of sides){
      const x=sign*.76;
      detail.face(P(x,1.46,-.61),P(x,1.46,-.52),P(x,2.12,-.52),P(x,2.12,-.61),light);
      detail.face(P(x,1.93,-1.33),P(x,1.93,1.73),P(x,2.1,1.73),P(x,2.1,-1.2),0x3e6574);
      b.face(P(sign*.755,1.45,.48),P(sign*.755,1.45,.61),P(sign*.74,2.13,.61),P(sign*.74,2.13,.48),light);
      const a=sign*2.32;
      b.face(P(-1,0,a),P(1,0,a),P(.94,.72,a),P(-.94,.72,a),steel);
    }
    const motor=cabin(.38,1.31,3.37,4.02);
    b.skin(cabin(.3,.22,3,3.8),motor,dark); b.cap(motor,hull);
  }
  // Project the anchor pockets and fairleads onto the same station
  // widths as the skin, including the rake of the bow.
  for(const s of sides) {
    const A=(u,y,offset=0)=>{
      const k=1+(y+9)*.03/7.3;
      const [x,,z]=section(s,stations[1],y,k),[xx,,zz]=section(s,stations[2],y,k);
      return [x+(xx-x)*u+s*(.12+offset),y,z+(zz-z)*u];
    };
    const eye=(r,k)=>Array.from({length:10},(_,i)=>A(.36+r*.092*Math.cos(i*Math.PI/5),-11.6+r*1.47*Math.sin(i*Math.PI/5),k));
    const bore=eye(.77,.12);
    b.skin(eye(1,0),bore,lip); b.cap(bore,soot);
    b.face(A(.34,-11.1,.2),A(.38,-11.1,.2),A(.375,-14.2,.2),A(.345,-14.2,.2),steel);
    for(const v of sides){
      b.face(A(.36+v*.13,-12,.25),A(.36+v*.08,-13.24,.25),A(.36,-13.78,.25),A(.36,-14.46,.25),dark);
      b.face(A(.36+v*.13,-12,.27),A(.36+v*.08,-13.24,.27),A(.36+v*.115,-13.45,.27),null,steel);
    }
    for(const u of [.69,.86]){
      b.face(A(u-.062,-11.01),A(u+.062,-11.01),A(u+.062,-10),A(u-.062,-10),lip);
      b.face(A(u-.054,-10.91,.06),A(u+.054,-10.91,.06),A(u+.054,-10.1,.06),A(u-.054,-10.1,.06),soot);
    }
    for(const z of [-130,-112,121,137]){
      const w=z<0?24:25;
      b.face([s*10,-9,z],[s*w,-1.79,z],[s*10,-1.79,z],null,steel);
      b.face([s*10,-9,z],[s*10,-9,z+1.5],[s*w,-1.79,z+1.5],[s*w,-1.79,z],dark);
    }

    // Recessed side galleries. Broad sections are painted faces in the
    // hull batch; the davits, ribs and overhanging sills have real depth.
    const side=(x,y,z,h,d,c,mesh=b)=>{
      const v=s*x,l=z-d/2,r=z+d/2;
      mesh.face([v,y,l],[v,y,r],[v,y+h,r],[v,y+h,l],c);
    };
    // Continuous stringers pass through the transverse knees. Only
    // the two ends need caps, and the inner edge is buried in the shell.
    function shelf(x,y,w,h,color) {
      const start=b.indices.length;
      const a=s*(x-w),v=s*x;
      b.rect(s*(x-w/2),10,w,179,color,y+h);
      b.rect(s*(x-w/2),10,-w,179,dark,y);
      side(x,y,10,h,179,color);
      for(const t of sides) {
        const q=10+t*89.5;
        b.face([a,y,q],[v,y,q],[v,y+h,q],[a,y+h,q],hull);
      }
      b.retain(start);
    }
    shelf(24.6,-8.375,5.8,.55,steel);
    shelf(23.6,-4.25,4,.5,hull);
    for(let i=0;i<6;i++) {
      const z=-65+30*i,boat=i===(s>0?1:0)||i===(s>0?5:4);
      side(21.32,-8,z,4.1,30,soot);
      side(24.65,-8.3,z,.32,28.8,lip);
      for(const sign of sides) {
        const q=z+sign*13.5;
        b.face([s*21,-7.9,q],[s*24.55,-7.9,q],[s*23.5,-4.13,q],[s*21,-4.13,q],dark);
        side(21.45,-7.84,z+sign*10,3.28,6,hull);
        side(21.52,-7.18,z+sign*10,2.06,5.55,dark);
        // The intake vanes kick out from the grille to shed spray.
        const u=z+sign*10;
        for(let t=0;t<4;t++) {
          const y=-7.09+t*.47;
          b.face([s*21.91,y,u-2.7],[s*21.53,y+.32,u-2.7],
            [s*21.53,y+.32,u+2.7],[s*21.91,y,u+2.7],lip,hull);
        }
        detail.face([s*21.5,-7.18,u],[s*21.93,-7.18,u],
          [s*21.93,-5.12,u],[s*21.5,-5.12,u],dark);
        side(21.93,-7.18,u,2.06,.11,steel,detail);
        side(23.32,-4.37,z+sign*7.8,.16,1.18,0xffdd9d,lights);
      }
      if(boat) {
        launch((x,y,u)=>[s*22.86+x,-7.83+y,z+u]);
        for(const sign of sides) {
          const q=z+sign*2.32;
          b.box(s*22.65,-4.56,q,3.27,.29,.39,steel);
          b.face([s*24,-4.69,q],[s*24,-4.69,q+.09],[s*23.44,-7,q+.09],[s*23.44,-7,q],dark);
        }
      } else {
        const width=7+i%3*2;
        side(21.49,-7.79,z,3.38,width,0x394a55);
        for(let j=0;j<6;j++) side(21.56,-7.42+.49*j,z,.09,width,steel);
        for(const sign of sides) side(21.6,-7.78,z+sign*width*.5,3.4,.25,lip);
      }
      for(const y of [-7.4,-6.83]) side(24.44,y,z,.065,28.4,steel);
      for(let k=-4;k<=4;k++) side(24.48,-7.9,z+k*3.5,1.15,.09,lip);
    }
    // Put the knees between galleries, leaving room to launch the boats.
    for(let z=-80;z<=100;z+=30) {
      const l=s===port?30:36;
      b.face([s*18.7,-12,z-1],[s*l,-1.79,z-1],[s*18.7,-1.79,z-1],null,hull);
      b.face([s*18.7,-12,z+1],[s*18.7,-1.79,z+1],[s*l,-1.79,z+1],null,hull);
      b.face([s*18.7,-12,z-1],[s*18.7,-12,z+1],[s*l,-1.79,z+1],[s*l,-1.79,z-1],0x465762);
      side(l-.5,-2.25,z,.46,2.46,hull);
    }
    // Drain openings and tapered run-off obey the slope of the boot top.
    const wall=(y,z,k=.052)=>[s*(19+(9+y)*.57/7.3+k),y,z];
    for(let i=0;i<18;i++) {
      const z=-74+i*9.7,low=-10.99-3.9*Math.sin(51*i+s)**2;
      const slot=(a,y0,y1,d,c,k)=>b.face(wall(y0,a-d,k),wall(y0,a+d,k),wall(y1,a+d,k),wall(y1,a-d,k),c);
      // Streaks start under the two corners of each chute. Vary both
      // length and oxidation so the hull doesn't read as a picket fence.
      const rust=(i+(s>0?2:0))%5===1;
      b.face(wall(low-.4,z-.32),wall(-10,z-.76),wall(-10,z+.23),null,hull,rust?0x66534a:0x394e5b);
      detail.face(wall(low+.31,z+.67),wall(-10,z+.43),wall(-10,z+.81),null,hull,rust?0x624f48:0x485762);
      slot(z,-10.17,-9.63,.97,lip,.067);
      slot(z,-10.09,-9.72,.86,soot,.09);
      // Turn the lower sill out into a short discharge chute, with
      // triangular cheek plates tying it back to the opening.
      const sill=t=>wall(-10.09,z+t*.86,.09),edge=t=>wall(-10.24,z+t*.76,.43);
      detail.face(sill(-1),edge(-1),edge(1),sill(1),steel,lip);
      for(const t of sides) detail.face(sill(t),edge(t),wall(-9.8,z+t*.86,.09),null,hull);
      if(i===1||i===16) for(let j=0;j<7;j++)
        slot(z+1.9,-15.98+.55*j,-15.85+.55*j,j%2?.22:.37,light,.085);
    }
  }
  const aft=(x,y,z,w,h,c,mesh=b)=>mesh.face([x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],c);
  // Stern service bay. The shell ends at z=152, leaving 7 m of actual
  // depth under the stern ramp for its launch, roller door and gantry.
  aft(0,-12.7,152.11,24,8,soot);
  const stern=b.indices.length;
  b.box(0,-12.58,154.55,26,.7,6.7,steel);
  aft(0,-12.28,152.21,17,7.1,0x344451);
  for(let i=0;i<13;i++) aft(0,-11.93+i*.53,152.29,16,.11,hull);
  launch((x,y,u)=>[-u,-12.23+y,155+x]);
  b.box(0,-4.9,154.1,32,.6,6.6,hull);
  b.box(0,-3.1,154,30,3.2,2,steel);
  b.retain(stern);
  for(let i=-8;i<=8;i++) {
    const x=i*1.7;
    b.face([x-.72,-3.62,155.09],[x-.72,-2.59,155.09],
      [x+.72,-2.59,155.09],[x+.72,-3.62,155.09],glass,0x436678);
  }
  b.box(0,-2.5,155.38,30,.18,.86,dark);
  for(let i=-5;i<=5;i++) aft(i*2.75,-4.71,157.34,.1,.87,lip);
  aft(0,-3.92,157.38,27.6,.09,light);
  for(let i=-2;i<=2;i++) aft(i*4.9,-5.14,157.46,1.31,.22,0xffd59f,lights);
  for(const s of sides) {
    b.box(12*s,-8.7,154.5,2.2,7,5.9,steel);
    for(let j=0;j<6;j++) aft(12*s,-11.68+j*1.1,157.51,1.98,.41,white);
    b.box(10.5*s,-8.7,157,.6,7,.53,dark);
    // A deployed boarding ladder hangs from the outer platform edge.
    // Its stand-offs return to the sill above the top tread.
    for(const x of [10.21,10.79]) {
      aft(s*x,-19.98,158.14,.083,8.85,steel,detail);
      detail.rect(s*x,157.99,.083,.39,lip,-12.32);
    }
    for(let j=0;j<20;j++) aft(s*10.5,-19.82+j*.39,158.16,.64,.066,j>16?gold:lip,detail);
    // Rubber fender wraps the platform edge, broken at the ladder.
    aft(s*5,-12.81,157.96,9.94,.4,dark,detail);
    aft(s*10.5,-12.83,157.96,1.01,.44,gold,detail);
    b.box(s*2.32,-5.88,154.62,.65,.38,5.3,lip);
    // Hoisting falls terminate at the launch cradles. Twin cheeks wrap
    // around each sheave, with the pin and the line visible from astern.
    aft(s*2.32,-11.38,155.76,.076,5.33,light);
    aft(s*2.32,-6.46,155.8,.48,.54,gold);
    const sheave=(z,r)=>Array.from({length:8},(_,j)=>[
      s*2.32+r*Math.cos(j*Math.PI/4),-6.19+r*Math.sin(j*Math.PI/4),z]);
    const wheel=sheave(155.94,.195);
    detail.skin(sheave(155.81,.195),wheel,dark);
    detail.cap(wheel,steel);
    detail.cap(sheave(155.96,.084),soot);
    for(const t of sides)aft(s*2.32+t*.203,-6.98,155.84,.048,.76,lip,detail);
    // A waist rail protects the outer storage bins. Stop at the two
    // ladder exits and leave the boat's path clear in the middle.
    for(const y of [-11.7,-11.19])aft(s*7.61,y,157.71,4.64,.059,y> -11.5?lip:steel,detail);
    for(let k=0;k<4;k++)aft(s*(5.34+1.51*k),-12.23,157.74,.069,1.1,steel,detail);
    b.face([s*8,-12.9,157.9],[s*8,-15.68,152],[s*8,-12.9,152],null,dark);
    for(let i=0;i<3;i++){
      b.box(s*(6+i*1.55),-11.75,156.1,1.3,.96,1.84,0x516270);
      aft(s*(6+i*1.55),-11.72,157.09,.62,.16,lip);
    }
    b.box(s*18.5,-3.8,153.3,5.5,3.8,5.4,hull);
    b.box(s*18.5,-2.6,156.07,5,.72,.2,dark);
    lights.box(s*18.5,-2.6,156.2,3.4,.23,.14,0xffc663);
  }
}

// Keep the landing lane clear all the way out to both ends.
const {rim,catapults,wires,wireHalfWidth}=carrierPlan;
function buildDeck(b,p,l,close,fine,cables) {
  const start=b.indices.length;
  // Mirroring the points also reverses their winding. Keep the top
  // normals consistent on both sides of the ship.
  function top(mesh,side,a,b,c,d,color) {
    if(side===port)mesh.face(c,b,a,d,color);
    else mesh.face(a,b,c,d,color);
  }
  for(const s of sides) {
    for(let i=1;i<rim.length;i++) {
      const [a,la,ra]=rim[i-1],[z,lz,rz]=rim[i];
      const x=s*(s<0?la:ra),u=s*(s<0?lz:rz);
      const layer=(y,h,c)=>b.face([x,y,a],[u,y,z],[u,y+h,z],[x,y+h,a],c);
      layer(-1.8,1.18,0x384957);
      layer(-.62,.4,steel);
      layer(-.22,.22,lip);
      b.face([x,-1.8,a],[u,-1.8,z],[0,-1.8,z],[0,-1.8,a],dark);
      const e=s*25;
      if(x!==e && u!==e) top(b,s,[e,0,a],[e,0,z],[u,0,z],[x,0,a],0x50575a);
      else if(x!==u) top(b,s,[e,0,a],[e,0,z],x!==e?[x,0,a]:[u,0,z],null,0x50575a);
      if(x!==e||u!==e) {
        // Match the seam at each change in deck width. Stop before
        // the final inset lamp as the stern tapers into the lane.
        const end=u===e?z-1:z;
        const far=x+(u-x)*(end-a)/(z-a);
        top(p,s,[x-s*.64,0,a],[far-s*.64,0,end],[far-s*.36,0,end],[x-s*.36,0,a],gold);
      }
    }
    // The bow changes to amber as the available takeoff run expires.
    for(let z=-155;z<160;z+=10) {
      l.rect(s*24.65,z,.48,1.35,z< -110?0xffb847:0xdaf6ff);
      if(Math.abs(z)>145) l.box(s*25.08,-.25,z,.2,.44,1,0x7abfff);
    }
    const end=160*s;
    b.face([-25,0,end],[25,0,end],[25,-1.8,end],[-25,-1.8,end],hull);
    b.box(0,-.71,end,50,.58,.16,dark);
    // Each transom lens has a face for the approach and a sloping lip
    // visible from above. The fascia itself closes the back.
    const front=end+s*.26,back=end+s*.08,lamp=s===starboard?0x42ff9b:0xff4333;
    for(let x=-24;x<=24;x+=3) {
      const a=x-.88,d=x+.88;
      l.face([a,-.88,front],[d,-.88,front],[d,-.61,front],[a,-.61,front],lamp);
      l.face([a,-.61,front],[d,-.61,front],[d,-.51,back],[a,-.51,back],lamp);
      // Close the three exposed edges of each protruding lens without
      // covering the coloured face or the sloping approach cue.
      const outer=back+s*.008;
      fine.b.face([a,-.88,front],[d,-.88,front],[d+.07,-.96,outer],[a-.07,-.96,outer],dark);
      for(const t of sides){
        const u=x+t*.88,r=u+t*.07;
        fine.b.face([u,-.88,front],[u,-.61,front],[r,-.5,outer],[r,-.96,outer],hull,lip);
      }
    }
  }

  // Recoated non-skid ages in strips. Stagger joints and darken the
  // wheel paths without lifting any paint off y=0.
  let seed=72;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const lanes=[-25,-21,-13,-6,-.54,.54,6,13,21,25];
  const slate=[0x484e51,0x444c51,0x4c5255,0x44494d,0x4b4f51];
  const worn=[0x383e42,0x3b4044,0x35393d,0x3b4144,0x363d41];
  for(let i=1;i<lanes.length;i++) {
    const x=(lanes[i-1]+lanes[i])/2;
    for(let a=-160;a<160;) {
      const z=a>124?160:a+16+Math.floor(rand()*15);
      const surface=Math.abs(x)<6&&z>35&&a<127?worn:slate;
      b.rect(x,(z+a)/2,lanes[i]-lanes[i-1],z-a,i===5?0x222b30:surface[Math.floor(rand()*5)]);
      a=z;
    }
  }
  const [first]=wires,last=wires.at(-1);
  const chalk=[white,0xd7d7c8,0xcdcfc4,0xc4c6b9];
  for(const s of sides) {
    // Use the recessed socket artwork on the outboard padeyes too.
    // At distance each patch reduces to one dark fastener footprint.
    for(let j=0;j<36;j++) {
      const z=-140+j*8;
      p.patch(22.5*s,z,.34,.34,dark,coupling);
      if(z<last-5||z>first+5)p.patch(15.8*s,z+2,.28,.28,dark,coupling);
    }
    p.rect(24*s,0,.24,318,white);
    // The broad foul line is repainted a section at a time.
    for(let j=0;j<10;j++)
      p.rect(20*s,(j-4.5)*31.9,.51,31.9,chalk[Math.floor(rand()*4)]);
    p.rect(19.3*s,0,.18,319,gold);
    for(let z=-150;z<=150;z+=12) {
      if(z>=last-4&&z<=first+4)continue;
      if(z>=first+28&&z<=first+40)continue;
      p.rect(s*17.9,z,.5,5.9,chalk[Math.floor(rand()*4)]);
    }
    for(const z of [138,114,41,-37,-63,-89]) {
      p.rect(11.72*s,z,4.65,1.08,white);
      p.rect(11.72*s,z-2.2,4.65,.47,chalk[1]);
    }
    for(let i=0;i<8;i++) {
      const x=s*(2.6+1.75*i);
      p.rect(x,153,1.1,9.6,chalk[i<2?3:i%2]);
      // Darkened shoe tracks continue beyond the end of each slot.
      p.rect(x,-153,1.1,9.6,chalk[i===3?3:i%2]);
    }
    // Staggered bow catapults. Two flanking wear strips, a recessed
    // slot with a parked shuttle and expansion joints at cover plates.
    const {x:rail,z:start}=catapults[s<0?0:1],end=-148;
    const span=(x,a,d,w,c,block)=>block?p.patch(rail+x,(a+d)/2,w,d-a,c,block):p.rect(rail+x,(a+d)/2,w,d-a,c);
    span(0,end,start-.7,.26,soot);
    span(0,start-.7,start+.7,.26,light);
    span(0,start+.7,start+2,.26,soot);
    for(const edge of sides){
      span(.185*edge,end,start+2,.11,lip);
      for(let z=end;z<start+2;z+=10)
        span(.395*edge,z,Math.min(z+9.85,start+2),.31,rand()<.6?0x676d70:0x596064,catapult);
      span(.73*edge,start-2.2,start+1.85,.16,gold);
      p.line(rail+.7*edge,start-2.5,rail+2.5*edge,start-5.2,.22,white);
      // Index marks at the shuttle and the two aft holdbacks.
      for(const z of [-1.7,-.85,0,.85,1.7])
        p.rect(rail+1.13*edge,start+z,z===0?.52:.28,.12,z===0?white:lip);
      span(.32*edge,start+2.15,start+3.65,.56,soot);
      span(.32*edge,start+3.65,start+4.17,.56,steel);
      // Holdback socket jaws and stop shoulders sit just outside the
      // recessed slot. Leave the middle clear for the release bar.
      const jaw=rail+.77*edge;
      close.p.rect(jaw,start+2.96,.29,1.58,dark);
      close.p.rect(jaw+.19*edge,start+2.96,.09,1.58,lip);
      for(const dz of [2.36,3.52]){
        close.p.rect(jaw+.37*edge,start+dz,.24,.34,steel);
        close.p.rect(jaw+.55*edge,start+dz,.12,.18,soot);
      }
      close.p.rect(rail+.48*edge,start+4.38,.87,.16,gold);
    }
    // Flush jet blast deflector leaves with discoloured heat shields,
    // hinges and a dashed safety boundary aft of each launch station.
    const blast=start+17;
    for(let j=0;j<6;j++) {
      const x=rail+(j-2.5)*1.84;
      p.patch(x,blast-.23,1.79,3.94,j===2||j===3?0x30373b:0x555d60,shield);
      p.rect(x,blast-2.38,1.72,.23,steel);
      p.line(x-.55,blast+3.33,x+.55,blast+2.55,.34,gold);
      p.rect(x,blast+1.84,1.54,.13,dark);
      p.rect(x,blast+2.08,1.79,.26,hull);
    }
    for(const edge of sides)p.rect(rail+edge*5.72,blast,.21,5.7,red);

    // Slim wedges of rubber, strongest at wheel contact and tapering
    // towards the bow. Stop each streak short of its cable trough.
    for(const wire of wires)for(let k=0;k<9;k++){
      const x=s*(1.24+k*.37+rand()*.1),w=.07+rand()*.19;
      const z=wire+10.9-rand()*3.2;
      p.face([x-w,0,z],[x+w*.24,0,z],[x-s*.12,0,wire+.95+rand()*3.8],null,
        k<5?(rand()<.5?0x242b30:0x2a3135):0x30363a);
    }
    for(let k=0;k<11;k++){
      // Lighter skids from cable runout fan away from the hook path.
      const x=(2.1+k*.32)*s,z=last-17-rand()*4;
      p.face([x-.13,0,z],[x+.09,0,z],[x+s*rand()*.16,0,z-7-rand()*12],null,
        k%3===0?0x32393c:0x383d42);
    }
    for(let z=124;z>=-98;z-=9) {
      if(z<52||z>106) p.rect(s*.86,z,.22,4.5,white);
    }
    for(const z of [-108,126,first+14])p.line(s*1.55,z,s*6,z+5,.72,white);
    // Bracket the actual hook envelope. Green threshold cues
    // give way to amber arrows once the last cable is behind the jet.
    p.rect(s*16.5,first+17,.39,28,white);
    top(p,s,[s*16.305,0,first+31],[s*18.205,0,first+37],
            [s*18.595,0,first+37],[s*16.695,0,first+31],white);
    for(const z of [first+4,first+10,first+16])l.rect(s*16.98,z,.26,1.45,0x46ffa4);
    for(const z of [last-10,last-15])p.line(s*1.56,z,s*5.2,z+3.55,.59,gold);
    l.rect(s*.8,last-4,.26,.74,0xffb847);
  }
  // Separate cover plates, wire and sheaves. Break the centreline
  // around the wires themselves to avoid coplanar overlapping decals.
  let aft=159;
  for(const [i,z] of wires.entries()) {
    cables.push(p.positions.length/3);
    p.rect(0,z,2*wireHalfWidth,.16,0x999b92);
    p.rect(0,z+.22,33,.28,soot);
    p.rect(0,z-.22,33,.28,soot);
    p.rect(0,z-.45,33,.16,steel);
    p.rect(0,(aft+z+.4)/2,.6,aft-z-.4,gold);
    aft=z-.55;
    for(const s of sides) {
      l.rect(s*.8,z+2,.26,.74,0x98ffd5);
      for(const t of sides){
        p.rect(17.1*s,z+t*1.25,1.14,.36,gold);
        p.rect(17.1*s,z+t*.745,1.14,.63,soot);
        p.rect(17.1*s+t*.4175,z,.305,.86,soot);
      }
      p.rect(17.1*s,z,.53,.86,steel);
      for(let j=0;j<=i;j++)p.rect(18.3*s,z+1-j*.76,.57,.37,white);
      p.rect(12.4*s,z-3,5.5,1.75,white);
    }
  }
  for(const [z,a] of [[-159,-142],[-114,aft]])
    p.rect(0,(z+a)/2,.6,a-z,gold);

  // Broken stencil 72 fits between the tracks and matches the island.
  p.rect(-4,-135.5,6.2,2.3,white);
  p.line(-1.94,-133.88,-6.14,-118.4,1.85,white);
  for(const z of [-135.5,-127.6,-119.7])p.rect(4,z,6.2,2.3,white);
  p.rect(6.14,-131.55,1.92,5.08,white);
  p.rect(1.86,-123.65,1.92,5.08,white);
  b.retain(start);
  p.retain();
  deckFittings(close.b,fine.p,close.l);
}

// Small fittings live only in the close index tail. All cover faces and
// stencils tile the surface rather than stacking coplanar paint layers.
function deckFittings(b,p,l) {
  const labels=[0xe7b24e,0xb44939,0x7abebc,light];
  for(const s of sides) {
    // Low-profile recovery nets outside the lip. Each station follows
    // the flare of the deck, including the changing width at the stern.
    for(let i=1;i<rim.length;i++){
      const col=s<0?1:2,a=rim[i-1],d=rim[i],length=d[0]-a[0];
      const at=(u,y,w)=>[s*(a[col]+(d[col]-a[col])*u+w),y,a[0]+length*u];
      const strip=(y,w,h,k,c)=>b.face(at(0,y,w),at(1,y,w),at(1,h,k),at(0,h,k),c);
      strip(-.84,0,-.92,1.05,0x3a454c);
      strip(-.89,.91,-.891,.99,steel);
      strip(-.92,1.05,-.77,1.05,steel);
      strip(-.51,1.08,-.47,1.08,hull);
      strip(-.18,1.12,-.12,1.12,lip);
      const n=Math.ceil(length/3.3);
      for(let j=0;j<n;j++){
        const t=j/n,r=t+.075/length;
        b.face(at(t,-.85,1.05),at(t,-.12,1.12),at(r,-.12,1.12),at(r,-.85,1.05),steel);
        b.face(at(t,-.87,1.01),at(t,-1.56,0),at(t,-.85,0),null,hull);
        // Drain slots between the bracket feet, with a polished nosing.
        const left=t+.12/n,right=t+.84/n;
        b.face(at(left,-.84,.26),at(right,-.84,.26),at(right,-.89,.91),at(left,-.89,.91),soot);
        if(j%3===0){
          const c=t+.25/n,e=t+.69/n;
          b.face(at(c,-.64,0),at(c,-.21,0),at(c,-.21,.23),at(c,-.64,.23),dark);
          b.face(at(c,-.21,0),at(e,-.21,0),at(e,-.21,.23),at(c,-.21,.23),lip);
          b.face(at(c,-.22,.23),at(e,-.22,.23),at(e,-.64,.23),at(c,-.64,.23),dark);
          if(j%6===0)
            l.face(at(c,-.25,.24),at(e,-.25,.24),at(e,-.33,.24),at(c,-.33,.24),0xffcd86);
        }
      }
    }

    // Service panels in the safety corridor. A cover has a recessed
    // gasket, narrow steel hinge, contrasting pull latch and ID tab.
    for(let j=0;j<19;j++){
      const x=s*21.36,z=-144+j*16;
      p.patch(x,z,1.01,1.41,j%2?0x576067:0x495056,service);
      for(const edge of sides) {
        p.rect(x+.54*edge,z,.07,1.41,soot);
        p.rect(x,z+.74*edge,1.15,.07,dark);
        p.rect(x+edge*.31,z-.84,.33,.11,steel);
      }
      p.rect(x,z+.85,.28,.115,soot);
      p.rect(x,z+.94,.34,.06,lip);
      const tag=labels[(j+(s<0?2:0))%4];
      p.rect(x+.34,z+1.12,.45,.135,tag);
      for(let k=0;k<3;k++)p.rect(x+.34,z+1.29+k*.104,.43-.08*k,.046,light);
    }
    // All sockets are flush. One painted patch replaces the 22 triangles
    // of each octagonal well and holds the spring dogs and drive plug.
    for(let z=-136;z<=136;z+=8){
      p.patch(s*23.31,z,.4,.4,steel,coupling);
      for(const edge of sides)p.rect(s*23.31+.18*edge,z+.28,.135,.066,lip);
    }

    const {x:rail,z:start}=catapults[s<0?0:1],blast=start+17;
    for(const edge of sides){
      // A single keyed plug replaces each pair of flat bolt decals.
      // Keep the row clear of the white shuttle alignment V.
      for(let z=-146;z<start-6;z+=2.4){
        p.patch(rail+edge*.63,z,.145,.145,dark,coupling);
      }
      for(const wire of wires){
        p.rect(17.08*s,wire+edge*1.68,1.1,.12,steel);
        for(const dx of [-.39,.39])p.rect(17.08*s+dx,wire+edge*1.85,.13,.17,soot);
      }
    }
    for(let j=0;j<6;j++){
      const x=rail+(j-2.5)*1.84;
      p.rect(x,blast-2.74,1.7,.35,dark);
      for(const edge of sides){
        p.rect(x+edge*.63,blast-3.06,.33,.24,steel);
        p.rect(x+edge*.63,blast-3.25,.33,.12,soot);
      }
    }
    // Hydraulic launch station numbers, viewed looking toward the bow.
    const z=start+9;
    if(s>0){
      p.rect(rail,z,.32,2.6,white);
      p.rect(rail-.4,z-1.125,.42,.35,white);
      p.rect(rail,z+1.51,1.32,.34,white);
    }else{
      for(const dz of [-1.3,0,1.3])p.rect(rail,z+dz,1.69,.33,white);
      p.rect(rail+.68,z-.65,.33,.91,white);
      p.rect(rail-.68,z+.65,.33,.91,white);
    }
  }
}

function buildIsland(b,p,l,detail) {
  // Split each sloping window band into real panes. All edges are shared
  // with their frames, including the four bevels, so the mullions remain
  // solid at grazing angles without an extra transparent batch.
  const ring=(x,y,z,w,d,k=.8)=>[[x-w+k,y,z-d],[x+w-k,y,z-d],[x+w,y,z-d+k],[x+w,y,z+d-k],
      [x+w-k,y,z+d],[x-w+k,y,z+d],[x-w,y,z+d-k],[x-w,y,z-d+k]];
  const between=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
  function bridge(low,high) {
    const panes=[0x315465,0x1a303c,0x284453,0x25404a,0x233b46,glass,0x3b5965];
    for(let i=0;i<8;i++) {
      const j=(i+1)%8;
      const len=Math.hypot(high[i][0]-high[j][0],high[i][2]-high[j][2]);
      const n=Math.max(1,Math.round(len/1.84)),frame=.115/len;
      const strip=(a,d,c,top)=>b.face(between(low[i],low[j],a),between(high[i],high[j],a),
                                   between(high[i],high[j],d),between(low[i],low[j],d),c,top);
      let start=0;
      for(let k=0;k<n;k++){
        const left=k/n+.5*frame,right=(k+1)/n-.5*frame;
        strip(start,left,lip);
        strip(left,right,k%4?0x112431:0x192e38,panes[(k*3+i+Math.floor(k/3))%panes.length]);
        // Rubber channels, upper glare strip and stainless sill. Offset
        // along each facet's outward normal, including the corner panes.
        const point=(u,v)=>{
          const pt=between(between(low[i],low[j],u),between(high[i],high[j],u),v);
          pt[0]+=.028*(high[j][2]-high[i][2])/len;
          pt[2]-=.028*(high[j][0]-high[i][0])/len;
          return pt;
        };
        const edge=(a,d,y,h,c)=>detail.face(point(a,y),point(a,h),point(d,h),point(d,y),c);
        edge(left,right,.89,1,0x14252c);
        edge(left,right,0,.046,0x71838b);
        edge(left,left+.35*frame,.046,.89,soot);
        edge(right-.35*frame,right,.046,.89,soot);
        // Parked wipers hang from the header of the forward windows.
        // The arm meets the rubber blade at its centre on the raked glass.
        if(i===0){
          const wiper=(f,v,depth)=>{
            const pt=point(left+(right-left)*f,v);
            pt[2]-=depth;
            return pt;
          };
          const bar=(a,y,b,h,width,depth,c)=>detail.face(
            wiper(a-width,y,depth),wiper(b-width,h,depth),
            wiper(b+width,h,depth),wiper(a+width,y,depth),c);
          bar(.76,.12,.76,.81,.021,.012,soot);
          bar(.76,.465,.46,.94,.018,.022,dark);
          bar(.46,.91,.46,.98,.052,.032,steel);
        }
        start=right;
      }
      strip(start,1,lip);
    }
  }
  function house(x,z,levels,overhang=false) {
    const start=b.indices.length;
    let prev;
    for(const [y,w,d,c] of levels) {
      const r=ring(x,y,z,w,d);
      if(c===glass) bridge(prev,r);
      else if(prev) b.skin(prev,r,c);
      else if(overhang) b.cap(r.slice().reverse(),dark);
      prev=r;
    }
    b.cap(prev,steel);
    b.retain(start);
  }
  // A single pair of triangles can form a vent slat, a hatch, or paint
  // following the slope of a steel plate. The two 72s face outwards.
  function panel(P,u,y,w,h,c,mesh=b) {
    mesh.face(P(u-w/2,y-h/2),P(u-w/2,y+h/2),P(u+w/2,y+h/2),P(u+w/2,y-h/2),c);
  }
  function railing(P,start,end,y,join=false){
    const n=Math.ceil((end-start)/2.1);
    for(const h of [.48,.97]) panel(P,(start+end)/2,y+h,end-start,.058,h>.5?lip:steel,detail);
    if(join)return;
    for(let j=0;j<=n;j++){
      const u=start+j*(end-start)/n;
      panel(P,u,y+.225,.074,.45,steel,detail);
      panel(P,u,y+.725,.074,.43,steel,detail);
    }
  }
  function number(P){
    for(const y of [3.25,4.9,6.55]) panel(P,1.77,y,2.8,.52,white);
    panel(P,2.91,5.72,.52,1.18,white);
    panel(P,.63,4.08,.52,1.18,white);
    panel(P,-1.75,6.55,2.8,.52,white);
    b.face(P(-.87,6.29),P(-.35,6.29),P(-2.15,3),P(-2.67,3),white);
  }
  house(34.6,-2,[[0,6,23],[.7,6,23,dark],[2.5,5.8,22,hull],[7.7,5.6,21,steel],[8,5.6,21,lip]]);
  house(34.7,-5.55,[[8,5,17.35],[12.2,4.9,16.25,steel],[12.45,5.2,16.55,dark]]);
  // Guard wires enclose the narrow signal platform behind the gallery.
  railing((u,v)=>[34.6+u,v,18.86],-4.55,4.55,8);
  for(const s of sides){
    railing((u,v)=>[34.6+4.55*s+.93*s*u,v,18.86-.95*u],0,1,8,true);
    railing((u,v)=>[34.6+5.48*s,v,u],12.06,17.91,8);
    // Weatherproof signal lockers with hinged lids and twin dogs.
    const x=34.6+s*2.16;
    detail.box(x,8.37,13.14,3.67,.74,1.21,hull);
    detail.box(x,8.79,13.14,3.8,.1,1.33,lip);
    for(const t of sides){
      const door=(u,v)=>[x+t*.9+u,v,13.77];
      panel(door,0,8.38,1.72,.62,steel,detail);
      panel((u,v)=>[x+t*.9+u,v,13.79],0,8.58,.31,.11,dark,detail);
    }
  }
  for(const [y,z,d,w] of [[12.45,-5.9,17.7,6.5],[16.7,-11,11,5.9]]) {
    house(34.7,z,[[y,w,d],[y+.4,w,d,lip],[y+.84,w-1,d-1,hull],
        [y+2.8,w-.4,d-.4,glass],[y+3,w,d,soot],[y+3.27,w,d,lip],
        [y+3.83,w-1,d-1,steel],[y+4.25,w-1,d-1,hull]],true);
    for(const s of sides) {
      // Narrow bridge wings with stanchions and a return at either end.
      const x=34.7+s*(w-.08),a=z-d+1.2,r=z+d-1.2;
      const rail=(u,v)=>[x,y+v,u];
      panel(rail,z,1.27,r-a,.065,light);
      const spans=Math.ceil((r-a)/2.1);
      for(let i=0;i<=spans;i++) panel(rail,a+(r-a)*i/spans,.81875,.065,.8375,steel);
      panel((u,v)=>[x+s*.016,y+v,u],z,.83,r-a,.047,steel,detail);
      for(const v of [a,r]) {
        b.face([x,y+1.3,v],[x,y+1.23,v],[x-.83*s,y+1.23,v],[x-.82*s,y+1.3,v],lip);
        l.box(x,y+.2,v,.3,.22,.5,s===port?0xff4830:0x4fffa3);
      }
    }
    for(const s of sides){
      const end=(u,v)=>[34.7+u,v,z+s*(d-.1)];
      railing(end,1-w,w-1,y+.4);
      for(const t of sides){
        railing((u,v)=>[34.7+t*(w-1+.92*u),v,z+s*(d-.1-1.1*u)],0,1,y+.4,true);
      }
    }
  }
  for(const s of sides) {
    const wall=(u,v)=>[34.6+s*(5.83-(v-2.5)/26),v,u];
    const upper=(u,v)=>[34.7+s*(5.04-(v-8)/42),v,u];
    number((u,y)=>wall(-15-s*u,y));
    for(const u of [-8,-5,-2,1]) {
      panel(wall,u,5.75,2.22,1.23,dark);
      panel(wall,u,4.94,2.48,.14,lip);
    }
    for(const u of [6.45,12.45]){
      panel(wall,u,5.05,5.64,3.6,soot);
      for(let j=0;j<8;j++) {
        const v=3.5+j*.43;
        b.face(wall(u-2.82,v),wall(u+2.82,v),[34.6+s*5.99,v-.22,u+2.82],
          [34.6+s*5.99,v-.22,u-2.82],j%3?steel:hull);
      }
    }
    b.box(34.6+5.8*s,7.6,-2,.74,.33,40,lip);
    // The maintenance walk has a dark toe board on its outer lip.
    const walk=(u,v)=>[34.6+6.12*s,v,u];
    panel(walk,-2,7.88,39.92,.23,hull,detail);
    railing(walk,-21.96,17.96,8);
    for(const z of [-8,-5,-2,1]){
      const frame=(u,v)=>{
        const pt=wall(z+u,v);
        pt[0]+=.034*s;
        return pt;
      };
      for(const t of sides){
        panel(frame,.52*t,5.75,.96,.95,glass,detail);
        panel(frame,1.14*t,5.75,.06,1.23,lip,detail);
      }
      panel(frame,0,6.46,2.4,.15,steel,detail);
    }
    // Gallery knees run into the dark underside of the overhang.
    for(let i=0;i<9;i++){
      const u=-20+i*3.35;
      b.face(upper(u,10.74),[34.7+s*6.26,12.45,u],upper(u,12.45),null,hull);
      panel(upper,u+1.7,10.42,2.77,1.08,i%3?glass:dark);
      if(i%3===1) panel(upper,u+1.7,11.63,.83,.13,0xffd396,l);
    }
    for(const u of [-20,-9,1,16.75]){
      b.box(34.6+s*5.95,1.36,u,.32,2.7,1.55,steel);
      panel((a,v)=>[34.6+s*6.14,v,u+a],0,1.37,1.28,2.32,hull);
      const hatch=(a,v)=>[34.6+s*6.17,v,u+a];
      panel(hatch,0,2.03,.52,.46,glass);
      panel(hatch,.38,1.15,.28,.09,light);
      panel(hatch,0,.26,1.27,.1,gold);
      for(const y of [.6,1.42,2.22]){
        detail.box(34.6+s*6.18,y,u-.58,.105,.19,.095,lip);
        panel(hatch,.52,y,.13,.073,dark,detail);
      }
      panel(hatch,0,1.64,.52,.1,white,detail);
      panel(hatch,0,1.5,.38,.07,lip,detail);
      // Reinforced dog wheel below the latch, paired sill bolts and
      // the contrasting yellow strip over the door's drip rail.
      const y=.99,lock=(j,r)=>[34.6+s*6.21,y+r*Math.cos(j*Math.PI/4),u+r*Math.sin(j*Math.PI/4)];
      for(let j=0;j<8;j++)detail.face(lock(j,.21),lock(j+1,.21),lock(j+1,.16),lock(j,.16),lip);
      const hardware=(u1,v)=>[34.6+s*6.23,v,u+u1];
      panel(hardware,0,y,.37,.047,steel,detail);
      panel(hardware,0,y,.047,.32,steel,detail);
      panel(hardware,0,2.48,.86,.052,gold,detail);
      for(const t of sides)panel(hardware,t*.51,.41,.061,.063,soot,detail);
    }
    // An inclined access ladder from the bridge foot to the signal walk.
    // The first three treads carry bright edges for a dark deck.
    const ladder=(u,y)=>[34.6+s*(6.34-.025*y),y,9.48+u];
    for(const t of sides)panel(ladder,t*.44,4,.079,8,steel,detail);
    for(let j=1;j<24;j++){
      const y=j/3;
      panel(ladder,0,y,.82,.069,j<4?gold:lip,detail);
      if(j%6===1)for(const t of sides){
        const a=ladder(t*.44,y),x=34.6+s*(5.8-Math.max(0,y-2.5)/26);
        detail.face(a,[x,y,a[2]],[x,y+.28,a[2]],[a[0],y+.08,a[2]],hull);
      }
    }
    // Fire-main reels are recessed in painted cases at deck level.
    for(const u of [-12.16,4.18,13.78]){
      const x=34.6+s*6.18;
      detail.box(x-s*.21,1.28,u,.42,1.57,1.72,0x823e35);
      const front=(a,v)=>[x+s*.02,v,u+a];
      panel(front,0,1.19,1.48,1.14,soot,detail);
      panel(front,0,1.91,.81,.13,white,detail);
      const reel=(j,r,o)=>[x+s*o,1.19+r*Math.cos(j*Math.PI/6),u+r*Math.sin(j*Math.PI/6)];
      for(let j=0;j<12;j++){
        detail.face(reel(j,.51,.04),reel(j+1,.51,.04),reel(j+1,.27,.1),reel(j,.27,.1),0xb04b36);
        detail.face(reel(j,.27,.1),reel(j+1,.27,.1),reel(j+1,.17,.12),reel(j,.17,.12),steel);
      }
      detail.box(x+s*.085,1.19,u,.17,.16,.16,lip);
    }
    const end=(u,v)=>[34.7+u,v,-5.55+s*(17.4-(v-8)*1.1/4.2)];
    for(let j=-1;j<=1;j++) panel(end,2.5*j,10.42,2.3,1.08,glass);
    panel(end,0,11.63,1.13,.13,0xffd396,l);
  }
  const intake=(u,v)=>[34.6+u,v,-24.04+(v-2.5)/5.2];
  for(const x of [-2.3,2.3]){
    // Rain hoods with turned-down drip edges and three vertical stays.
    const hood=(u,v,d)=>[34.6+x+u,v,intake(0,v)[2]-d];
    for(let i=0;i<8;i++){
      const y=3.48+.44*i;
      panel(intake,x,y,3.85,.25,dark);
      const span=(a,d,b,e,c)=>detail.face(hood(-1.925,a,d),hood(1.925,a,d),
        hood(1.925,b,e),hood(-1.925,b,e),c);
      span(y+.125,-.045,y+.01,.28,steel);
      span(y+.01,.28,y-.055,.28,lip);
    }
    for(const u of [-1.89,0,1.89])
      panel((a,v)=>hood(a,v,.292),u,5.04,.09,3.36,hull,detail);
  }
  // Aft-facing island number and the separated exhaust uptake.
  b.box(34.65,4.9,19.78,8.7,5.15,2,hull);
  number((u,v)=>[34.65+u,v,20.83]);
  house(35,6,[[16.7,3.75,4.25],[22,3.28,3.5,hull],[23.8,3.4,3.5,dark]]);
  for(const s of sides) {
    // Rolled uptake lips with a recessed throat. The deck under the
    // pipes is the bottom of the opening, hidden by the black baffle.
    const pipe=(y,r)=>Array.from({length:16},(_,k)=>
      [35+s*1.62+r*Math.cos(k*Math.PI/8),y,6+r*Math.sin(k*Math.PI/8)]);
    b.skin(pipe(23.8,1.26),pipe(24.66,1.3),soot);
    b.skin(pipe(24.66,1.3),pipe(24.86,1.36),0x39424a);
    b.skin(pipe(24.86,1.36),pipe(24.93,1.17),0x525754);
    b.skin(pipe(24.93,1.17),pipe(23.88,1.08),0x151b20);
    b.cap(pipe(23.88,1.08),0x090e12);
    // Recessed spark screen. Trim each bar to the circular throat.
    for(const axis of sides)for(const k of [-2,-1,0,1,2]){
      const offset=.36*k,span=2*Math.sqrt(1.16**2-offset**2);
      detail.rect(35+s*1.62+(axis>0?offset:0),6+(axis<0?offset:0),
        axis>0?.065:span,axis>0?span:.065,0x384047,24.52+.017*axis);
    }
    // Uptake heat shields, with individual louvres on the flat sides.
    const vent=(u,v)=>[35+s*(3.8-(v-16.7)*.47/5.3),v,6+u];
    for(let j=0;j<7;j++) panel(vent,0,18.35+j*.43,4.65,.24,dark);
    const aft=(u,v)=>[35+u,v,10.3-(v-16.7)*.75/5.3];
    panel(aft,1.57*s,19.61,2.37,3.4,0x455361);
    for(let j=0;j<9;j++) {
      const v=18.17+.35*j;
      const slot=(u,y)=>[35+u,y,10.34-(y-16.7)*.75/5.3];
      panel(slot,1.57*s,v,2.2,.18,dark,detail);
      detail.face(slot(1.57*s-1.1,v+.09),slot(1.57*s+1.1,v+.09),
        [35+1.57*s+1.1,v,slot(0,v)[2]+.15],[35+1.57*s-1.1,v,slot(0,v)[2]+.15],steel);
    }
    // Forward optical director. A narrow lip shades the objective lens.
    const eye=34.7+s*1.98;
    b.post(eye,20.95,-19.13,.29,.76,hull,.33,6);
    b.box(eye,21.89,-19.13,.81,.73,.91,lip);
    panel((u,v)=>[eye+u,v,-19.62],0,21.87,.58,.52,soot);
    b.rect(eye,-19.71,.81,.34,steel,22.23);
    // Projecting lens barrel, machined bevel and inset blue objective.
    const lens=(z,r)=>Array.from({length:8},(_,i)=>
      [eye+r*Math.cos(i*Math.PI/4),21.87+r*Math.sin(i*Math.PI/4),z]);
    const rim=lens(-19.76,.24),opening=lens(-19.735,.175);
    detail.skin(lens(-19.58,.24),rim,dark);
    detail.skin(rim,opening,lip);
    detail.cap(opening,0x28617a);
    detail.face([eye-.13,21.9,-19.74],[eye-.08,22,-19.74],
      [eye+.08,22,-19.74],[eye+.13,21.9,-19.74],0x6297ab);
  }
  house(35,-12,[[20.95,3.3,4.5],[27.6,2.45,3.35,steel],[28,2.6,3.5,lip]]);
  for(const s of sides) {
    // Four array faces track the taper of the tower. Leave a narrow
    // shadow frame and break the larger panels into separate modules.
    for(const P of [
      (u,v,t=0)=>[35+u,v,-12+s*(4.55+t-(v-20.95)*1.15/6.65)],
      (u,v,t=0)=>[35+s*(3.35+t-(v-20.95)*.85/6.65),v,-12+u]
    ]){
      panel(P,0,24.6,4.1,3.88,dark);
      for(const u of sides)for(const v of sides){
        panel((x,y)=>P(x,y,.03),u*.94,24.6+v*.88,1.83,1.71,u===v?0x485966:0x40515b);
        for(let j=-1;j<=1;j++)
          panel((x,y)=>P(x,y,.056),u*.94+.58*j,24.6+v*.88,.54,1.59,
            j===0?0x657581:u===v?0x596d7b:0x526470,detail);
        panel((x,y)=>P(x,y,.025),u*1.964,24.6+v*.88,.079,1.72,lip,detail);
      }
    }
    const x=34.7+s*3.62;
    // Separate bearing collar, equatorial seam and curved radome shell.
    const shell=(y,r)=>Array.from({length:16},(_,k)=>
      [x+r*Math.cos(k*Math.PI/8),y,-4.1+r*Math.sin(k*Math.PI/8)]);
    // Bake the deck bounce and sky-facing crown into the shell rings,
    // leaving the narrow equatorial band a separate metal finish.
    let prev=shell(20.95,1.04);
    for(const [h,r,c,top] of [[22.38,1.04,dark,hull],[22.57,1.37,dark],[22.72,1.37,steel],
      [23.12,1.51,0x78868a,0xa5b0b3],[23.45,1.56,0xa5b0b3,light],[23.51,1.56,lip],[24,1.46,light,0xd2d7d4],
      [24.46,1.19,0xd2d7d4,0xdde0d9],[24.82,.77,0xdde0d9,0xe2e4de],[25,.28,0xe2e4de]]){
      const row=shell(h,r);
      b.skin(prev,row,c,top);
      prev=row;
    }
    b.cap(prev,0xe2e4de);
    b.post(x,20.9,-18.5,.12,8,lip,.06,5);
    // Halyards descend from the forward spreaders to paired cleats.
    detail.box(x,27.36,-18.5,.14,.13,2,lip);
    detail.box(x,21.68,-18.5,.28,.14,.55,hull);
    for(const t of sides){
      const P=(u,v)=>[x,v,-18.5+t*(.13+(v-21.74)*.14)+u];
      panel(P,0,24.52,.036,5.56,dark,detail);
    }
  }
  // A compact surface search set between the forward directors.
  b.post(34.7,20.95,-17.58,.64,.85,hull,.47);
  b.post(34.7,21.8,-17.58,.53,.32,light);
  b.box(34.7,22.37,-17.58,5.34,.5,.61,lip);
  for(const s of sides){
    panel((u,v)=>[34.7+u,v,-17.58+s*.32],0,22.37,5.14,.31,0x394d58,detail);
    for(let i=-6;i<=6;i++)
      panel((u,v)=>[34.7+u,v,-17.58+s*.34],i*.39,22.37,.34,.24,steel,detail);
  }
  const mastStart=b.indices.length;
  // Open truss. Each leg folds over the corner between two faces.
  // Cross braces support the radar antenna on the aft face.
  for(let i=0;i<4;i++){
    const P=(u,v,offset=0)=>{
      const r=1.82-(v-28)*.12+offset;
      return [35+[u,r,-u,-r][i],v,-12+[-r,u,r,-u][i]];
    };
    for(let j=0;j<4;j++){
      const y=28+j*3,r=1.82-j*.36;
      for(const s of sides){
        b.face(P(s*r,y),P(s*(r-.36),y+3),P(s*(r-.48),y+3),P(s*(r-.12),y),steel);
        const brace=(u,v)=>P(s*u,v,s*.025);
        b.face(brace(r-.12,y),brace(.48-r,y+3),brace(.48-r,y+2.8),
               brace(r-.12,y+.2),s===port?hull:lip);
      }
      panel((u,v)=>P(u,v,.045),0,y+2.92,2*(r-.36),.16,steel);
    }
  }
  // A fixed ladder follows the forward legs, with a bundle of coaxial
  // feeders secured to one side and short drops to the three yardarms.
  const mast=(u,v)=>[35+u,v,-13.92+.12*(v-28)];
  for(const s of sides) panel(mast,s*.295,34,.066,12,lip,detail);
  for(let i=1;i<36;i++) panel(mast,0,28+i/3,.53,.047,steel,detail);
  for(const x of [.44,.56,.68]) panel(mast,x,32.8,.069,9.6,soot,detail);
  for(let i=0;i<7;i++) panel((u,v)=>[35+u,v,-13.95+.12*(v-28)],.49,28.23+1.5*i,.57,.091,steel,detail);
  for(const y of [30.94,33.94,36.94,39.94])
    detail.box(35,y,mast(0,y)[2]+.06,.68,.08,.21,hull);
  for(const [y,w] of [[29,11],[34,8.8],[38.4,5]]) {
    b.box(35,y,-12,w,.32,.65,steel);
    for(const s of sides) {
      const x=35+s*w*.47;
      const lead=(u,v)=>[35+s*u,v,-12];
      b.face(lead(1.82-(y-29)*.12,y-1),lead(w*.43,y-.16),
             lead(w*.34,y-.16),lead(1.82-(y-29)*.12,y-.82),hull);
      b.post(x,y+.16,-12,.12,y>38?1.4:2.6,light,.07,5);
      detail.post(x,y+.16,-12,.21,.27,dark,.19,6);
      detail.post(x,y+.43,-12,.19,.11,lip,.16,6);
      for(const j of sides){
        // Paired swept radials above the aerial's dark insulator.
        // Fold each into two planes to keep it visible edge-on.
        const root=[x,y+.65,-12],tip=[x+s*.48,y+.34,-12+j*.63];
        for(const p of [[0,.064,0],[.052,0,0]]){
          const shift=q=>q.map((v,k)=>v+p[k]);
          detail.face(root,shift(root),shift(tip),tip,steel,light);
        }
        const r=1.82-(y+1.3-28)*.12;
        const a=[35+s*w*.44,y+.16,-12+j*.19],d=[35+s*(r-.08),y+1.3,-12+j*r];
        detail.face(a,d,[d[0]+s*.082,d[1],d[2]],[a[0]+s*.082,a[1],a[2]],steel);
      }
    }
  }
  // A standoff carries the array clear of the lattice. Tilt the array
  // back toward the tower so the lower lip sits above the yardarm.
  b.box(35,31,-10.69,3,.42,.99,hull);
  const scanner=(u,v,h)=>[35+u,v,-10.27+h-(v-31.51)*.065];
  const frame=h=>[scanner(-3.64,30.4,h),scanner(3.64,30.4,h),
                  scanner(3.64,32.62,h),scanner(-3.64,32.62,h)];
  b.skin(frame(-.16),frame(.16),hull);
  for(const s of sides){
    panel((u,v)=>scanner(u,v,.16*s),0,31.51,7.28,2.22,dark);
    for(let i=0;i<10;i++)panel((u,v)=>scanner(u,v,.19*s),.7*(i-4.5),31.51,.65,1.89,
      s===port?0x455968:i%4===2?0x8e9fa6:lip);
    // Turned aluminium flanges cap the array. The two angled stays on
    // the mast side converge on the heavier pivot beam.
    const y=31.51+s*1.11;
    detail.face(scanner(-3.68,y,-.22),scanner(3.68,y,-.22),
      scanner(3.68,y,.31),scanner(-3.68,y,.31),steel,lip);
    for(const t of sides){
      const foot=[35+s*1.21,31,-11.06],head=scanner(s*3.37,31.51+t*.91,-.19);
      detail.face(foot,head,[head[0]-s*.15,head[1],head[2]],
        [foot[0]-s*.15,foot[1],foot[2]],hull,lip);
    }
  }
  b.post(35,39.86,-12,.66,.36,dark,.54);
  b.post(35,40,-12,.21,5.6,steel,.1);
  b.retain(mastStart);
  l.post(35,45.6,-12,.25,.4,0xff3928);
  // The outer side has only 40 cm to the edge and its existing rim
  // stripe. Place the hazard hatching only along the inboard access.
  for(let i=0;i<32;i++) {
    const z=-24.6+i*1.42;
    p.line(27.94,z,28.33,z+.55,.23,gold);
  }
}

function outfitting(b,p,l,extra,begin) {
  // Edge lifts, striped safety boxes and deck tugs.
  for(const [x,z] of [[-30,-29],[-29,68],[32.4,-59],[32.2,54]]) {
    const w=x>0?11:6;
    p.patch(x+.51,z,w-1.02,23,0x394449,lift);
    for(const s of sides) {
      p.rect(x+s*(w/2+.25),z,.28,23.6,white);
      p.rect(x,z+s*11.7,w,.28,white);
    }
    for(let j=0;j<11;j++) p.line(x-w/2+.12,z-10+j*2,x-w/2+.84,z-11+j*2,.4,gold);
  }
  addTractors(b,l,extra,begin);
  const lightsDone=begin('lights'),start=b.indices.length;
  // Optical landing lights in a port-side recess. The amber lens and
  // green datum lights are fixed references, not a live glide-slope signal.
  b.box(-28.8,.18,120,2.2,.36,1.22,hull);
  b.box(-28.8,1.25,120,.55,2.5,.54,steel);
  b.box(-28.8,2.55,120,5.5,.8,.66,soot);
  b.box(-28.8,2.55,120,.87,1.94,.79,dark);
  // Recess each datum and ball lens inside a flared metallic bezel.
  // Shading vanes run from the housing to the edge of each sun hood.
  function lens(x,y,w,h,back,depth,width,roof,color){
    const frame=(u,v,z)=>[[x-u,y-v,z],[x+u,y-v,z],[x+u,y+v,z],[x-u,y+v,z]];
    const glass=frame(w,h,back+.025);
    l.face(...glass,color);
    const rim=frame(width,h+.015,back);
    extra.b.skin(rim,glass,steel);
    for(const s of sides){
      const edge=x+s*width;
      extra.b.face([edge,y-h-.015,back],[edge,roof,back],
        [edge,roof,depth],[edge,y-h*.6,depth-.09],dark,hull);
    }
  }
  for(const s of sides){
    b.face([-28.8+s*.22,.74,120],[-28.8+s*2.4,2.15,120],[-28.8+s*2.03,2.15,120],[-28.8+s*.22,1,120],steel);
    for(let i=0;i<3;i++){
      const x=-28.8+s*(.91+i*.69);
      lens(x,2.565,.25,.175,120.33,120.655,.3,2.84,0x3dff83);
      b.rect(x,120.49,.6,.33,hull,2.84);
    }
  }
  for(let i=0;i<5;i++){
    const y=1.84+.31*i;
    lens(-28.8,y+.12,.27,.12,120.395,120.715,.36,y+.29,0xffb526);
    b.rect(-28.8,120.54,.72,.35,hull,y+.29);
  }
  b.retain(start);
  lightsDone();
  // Rows of raft lockers hang in steel saddles below the flight deck.
  for(const s of sides) for(let j=0;j<5;j++){
    const x=s<0?-34.86:40.86,z=-46+j*19;
    b.box(x-s*.95,-2.44,z,2.14,.27,12.1,hull);
    b.box(x-s*1.24,-2.09,z,1,.74,11.95,dark);
    for(let i=-2;i<=2;i++){
      const q=z+i*2.32;
      // Seat each canister on the saddle and terminate at the backing
      // plate. Both mating surfaces are hidden, so leave those open.
      const back=x-s*.74,front=x+s*.05,top=-1.655,base=-2.305;
      b.rect((back+front)/2,q,.79,2.14,lip,top);
      b.face([front,base,q-1.07],[front,top,q-1.07],
        [front,top,q+1.07],[front,base,q+1.07],steel,lip);
      // Emergency identification placard and release handle on each pack.
      const plate=(offset,y,z,w,h,color)=>{
        const v=front+s*offset;
        extra.b.face([v,y,z-w/2],[v,y+h,z-w/2],[v,y+h,z+w/2],[v,y,z+w/2],color);
      };
      plate(.012,-2.2,q-.19,.64,.42,white);
      plate(.023,-1.9,q-.19,.62,.1,red);
      plate(.023,-2.11,q-.19,.43,.063,dark);
      plate(.012,-2.13,q+.41,.31,.27,soot);
      plate(.03,-2.02,q+.41,.24,.079,gold);
      for(const t of sides) {
        const end=q+t*1.07,a=q+t*.74-.065;
        b.face([front,base,end],[front,top,end],[back,top,end],[back,base,end],steel);
        const band=front+s*.025;
        b.face([band,base,a],[band,base,a+.13],[band,-1.62,a+.13],[band,-1.62,a],hull);
        // The tie-down tapers to its anchor on the inboard plate.
        extra.b.face([band,-1.62,a],[band,-1.62,a+.13],[back,top,a+.065],null,hull);
      }
    }
  }
}

// A small linear noise field is sampled at different physical scales.
// One texel spans ~5 mm in the grit and ~1 m in the oldest paint stains.
// The underlying plate edges and hardware are analytic in deck metres,
// so approaching the ship never magnifies a low-resolution deck atlas.
function deckGrain(){
  const n=256,rgba=new Uint8Array(n*n*4);
  let state=2246822519;
  for(let i=0;i<rgba.length;i+=4){
    state^=state<<13;state^=state>>>17;state^=state<<5;
    rgba[i]=state;rgba[i+1]=state>>>8;rgba[i+2]=state>>>16;rgba[i+3]=state>>>24;
  }
  const texture=new T.DataTexture(rgba,n,n,T.RGBAFormat);
  texture.name='Carrier non-skid aggregate';
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}

function deckFinish(material,grain,paint,uniforms){
  material.customProgramCacheKey=()=>'carrier surface 8';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.uniforms.deckGrain={value:grain};
    shader.uniforms.deckPaint={value:paint};
    shader.uniforms.tractorCenters={value:tractorPositions.map(([x,z])=>new T.Vector2(x,z))};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`
      #include <common>
      varying vec3 vDeck;
      varying vec3 vDeckRight;
      varying vec3 vPlate;
      varying vec2 vDeckPanel;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vDeck=vec3(position.xz,step(abs(position.y),.0001)*step(.999,normal.y));
      vDeckRight=normalize(modelViewMatrix[0].xyz);
      vDeckPanel=uv;
      vec2 wallUV=vec2(abs(normal.x)>abs(normal.z)?position.z:position.x,position.y);
      vPlate=vec3(abs(normal.y)<.72?wallUV:position.xz,position.y);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      uniform sampler2D deckGrain;
      uniform sampler2D deckPanels;
      uniform bool deckPaint;
      const vec2 bridgeShift=vec2(${carrier.islandShift.x.toFixed(3)},${carrier.islandShift.z.toFixed(3)});
      uniform float surfaceTier,surfaceWet,surfaceRain,surfaceClock,islandHeight;
      uniform vec3 surfaceHaze,surfaceZenith;
      ${surfaceContactGLSL}
      uniform vec2 tractorCenters[${tractorPositions.length}];
      varying vec3 vDeck;
      varying vec3 vDeckRight;
      varying vec3 vPlate;
      varying vec2 vDeckPanel;
      vec4 aggregate(vec2 p,vec2 dx,vec2 dy,vec2 scale){
        return textureGrad(deckGrain,p*scale,dx*scale,dy*scale)-.5;
      }
      // Water follows the flight deck under the paint and grippy coating.
      // One reflected ray into the local island envelope keeps a nearby
      // silhouette in puddles even when the bridge leaves the screen.
      vec3 deckMirror(vec2 p,vec3 ray,float rough){
        vec3 sky=mix(surfaceHaze,surfaceZenith,smoothstep(.02,.78,ray.y));
        vec2 travel=mix(vec2(-1.),vec2(1.),step(vec2(0.),ray.xz))/max(vec2(.0001),abs(ray.xz));
        vec2 front=(vec2(28.8,-24.)+bridgeShift-p)*travel;
        vec2 back=(vec2(40.4,19.)+bridgeShift-p)*travel;
        vec2 nearWall=min(front,back),farWall=max(front,back);
        float enter=max(nearWall.x,nearWall.y),leave=min(farWall.x,farWall.y);
        if(enter>0. && leave>enter){
          float h=ray.y*enter;
          float blur=.17+rough*rough*enter*.47;
          float limit=islandHeight*(1.-.56*smoothstep(8.,20.,abs(p.y-bridgeShift.y+enter*ray.z+5.)));
          float hull=(1.-smoothstep(limit-blur,limit+blur,h))*smoothstep(0.,blur,leave-enter);
          float bridge=1.-smoothstep(.53,.95+blur,abs(h-14.15));
          sky*=mix(vec3(1.),vec3(.24,.28,.34)*(1.-.53*bridge),hull);
        }
        return sky;
      }
      // A droplet dies before leaving its randomly offset cell. Fade by
      // the physical pixel footprint to avoid distant sparkling.
      vec2 rainSlope(vec2 p,float pixel){
        vec2 uv=p*2.7;
        vec4 seed=textureLod(deckGrain,(floor(uv)+.5)/256.,0.);
        vec2 q=fract(uv)-.5+(seed.rg-.5)*.49;
        float age=fract(surfaceClock*(1.28+seed.b)+seed.a);
        float r=length(q);
        float wave=(r-age*.21)*62.;
        float rim=sin(wave)*(1.-smoothstep(0.,3.14,abs(wave)));
        return q/max(.01,r)*rim*age*(1.-age)*.33*(1.-smoothstep(.004,.036,pixel));
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 deckPos=vDeck.xy;
      // Align hardware with the extended deck while keeping grain, panel
      // pitch, puddles, tires and vehicle shadows in physical metres.
      vec2 plan=deckPos/${carrier.scale.toFixed(3)};
      vec2 ddxDeck=dFdx(deckPos),ddyDeck=dFdy(deckPos);
      vec2 px=dFdx(vPlate.xy),py=dFdy(vPlate.xy);
      vec2 panelDx=dFdx(vDeckPanel),panelDy=dFdy(vDeckPanel);
      vec2 plateWidth=abs(px)+abs(py);
      vec2 span=abs(ddxDeck)+abs(ddyDeck);
      float pixel=max(span.x,span.y);
      float deckGloss=0.,windowGloss=0.,fresh=0.;
      if(vDeck.z>.999){
        fresh=tireMark(deckPos);
        // Preserve the broad rain value even across the close-detail
        // cutoff. Ultra Low does no per-pixel deck noise sampling.
        float damp=surfaceWet;
        if(surfaceTier>.5 && surfaceTier<1.5 && pixel<2.){
          vec4 grime=aggregate(deckPos,ddxDeck,ddyDeck,vec2(.007,.004));
          float weight=1.-smoothstep(.55,2.,pixel);
          diffuseColor.rgb*=1.+grime.g*.28*weight;
          damp*=1.+grime.r*.55*weight;
        }
        diffuseColor.rgb*=1.-(deckPaint ? .13 : .27)*damp;
        if(surfaceGloss)roughnessFactor=mix(roughnessFactor,.49,clamp(damp,0.,1.));
        if(surfaceTier<2.){
          diffuseColor.rgb*=1.-fresh*.36;
          if(surfaceReflections)deckGloss=.52*damp*(1.-.65*fresh)*(1.-smoothstep(.55,2.,pixel));
        }
      }
      if(surfaceTier>=2. && vDeck.z>.999 && pixel<2.){
        // Break up rolled strips and paint with independently oriented
        // oxidisation, scuff, brush and aggregate scales. The derivatives
        // are from continuous local coordinates, even at a cable seam.
        mat2 skew=mat2(.8,.6,-.6,.8);
        vec4 stain=aggregate(skew*deckPos,skew*ddxDeck,skew*ddyDeck,vec2(.0037,.0024));
        vec4 scuff=aggregate(deckPos,ddxDeck,ddyDeck,vec2(.031,.0091));
        vec4 brush=aggregate(deckPos,ddxDeck,ddyDeck,vec2(.31,.058));
        vec4 grain=aggregate(skew*deckPos,skew*ddxDeck,skew*ddyDeck,vec2(.77));
        float resolve=1.-smoothstep(.55,2.,pixel);
        float wear=stain.r*.22+scuff.g*.34+brush.b*.57+grain.b*.78;
        vec3 tone=diffuseColor.rgb;
        float smoothness=0.;
        vec2 bump=grain.rg*.28+brush.ra*.095;
        if(deckPaint){
          // Pale enamel chips back to the darker non-skid. Steel track
          // covers instead retain two parallel polished steel lips.
          float bright=smoothstep(.22,.61,tone.r);
          float chips=smoothstep(.23,.49,grain.a+brush.a*.6+scuff.r*.42);
          tone=mix(tone,vec3(.066,.074,.082),bright*chips*.81);
          float track=abs(abs(plan.x)-8.22);
          float rail=1.-smoothstep(.10,.24,abs(track-.19)+.4*pixel);
          float stationZ=plan.y-(plan.x<0.?2.:-16.);
          if(plan.y> -148. && stationZ<2.){
            smoothness=rail*.88;
            tone+=vec3(.10,.11,.12)*rail;
            // Inside the polished rails, slope the lips into a dark
            // launch slot. The shuttle fills that recess at the stop.
            if(track<.24 && abs(stationZ)>.7 && pixel<.13){
              float fade=1.-smoothstep(.024,.13,pixel);
              float lip=1.-smoothstep(.002,.031+.35*pixel,abs(track-.135));
              float score=lip*fade*(.9+.37*brush.r);
              tone*=1.-.54*fade*(1.-smoothstep(.045,.128,track));
              tone+=vec3(.12,.13,.14)*score;
              bump.x-=sign(abs(plan.x)-8.22)*sign(plan.x)*score*.85;
            }
          }
          // Sample only marked panels. Fade before the mip footprint
          // reaches adjacent artwork or highlights become subpixel.
          if(vDeckPanel.x>.001){
            vec2 texels=(abs(panelDx)+abs(panelDy))*vec2(textureSize(deckPanels,0));
            float weight=1.-smoothstep(2.,6.,max(texels.x,texels.y));
            if(weight>.001){
              vec4 hardware=textureGrad(deckPanels,vDeckPanel,panelDx,panelDy);
              tone=mix(tone,hardware.rgb,.87*weight);
              smoothness=mix(smoothness,hardware.a,weight);
            }
          }
          // Flush fittings stay inside the existing paint footprints.
          // Fade sub-pixel metalwork before its highlights can shimmer.
          float detail=1.-smoothstep(.025,.14,pixel);
          float aa=max(.003,pixel*.5);
          if(detail>0. && track<.13 && abs(stationZ)<.7){
            // Forked launch shuttle, socket and transverse pin.
            float throat=1.-smoothstep(.055-aa,.055+aa,track);
            float pin=1.-smoothstep(.056-aa,.056+aa,abs(stationZ-.19));
            tone=mix(tone,vec3(.012,.017,.022),detail*throat*step(-.34,stationZ));
            tone=mix(tone,vec3(.33,.36,.37),detail*pin);
            smoothness=max(smoothness,detail*max(pin,1.-throat));
          }
          if(detail>0. && track<5.52 && abs(stationZ-16.77)<1.97){
            // Each deflector leaf has six cooling channels, paired
            // retaining strips and a row of countersunk fasteners.
            vec2 leaf=vec2(mod(track,1.84)-.92,stationZ-16.77);
            float channel=mod(leaf.x+.90,.30)-.15;
            float rib=1.-smoothstep(.008-aa,.008+aa,abs(channel));
            float strip=1.-smoothstep(.064-aa,.064+aa,abs(abs(leaf.y)-1.81));
            float bolt=1.-smoothstep(.035-aa,.035+aa,length(vec2(channel,abs(leaf.y)-1.81)));
            float heat=(1.-smoothstep(.6,5.4,track))*(.6+stain.r*.55);
            tone*=mix(vec3(1.),vec3(.87,.68,.56),heat*detail);
            tone*=1.-.55*rib*detail;
            tone=mix(tone,vec3(.19,.21,.22),strip*detail);
            tone*=1.-.88*bolt*detail;
            smoothness=max(smoothness,strip*detail);
          }
          if(plan.y>63.4 && plan.y<100.4){
            float cable=mod(plan.y-58.,12.)-6.;
            if(abs(plan.x)<16.5){
              smoothness=max(smoothness,1.-smoothstep(.04,.12,abs(cable)+pixel));
              if(detail>0. && abs(cable)<.08){
                // Twisted wire rope with a rounded, burnished crown.
                float twist=sin(39.*plan.x+26.*cable)*(1.-smoothstep(.02,.08,pixel));
                float crown=1.-smoothstep(.012,.08,abs(cable));
                tone*=1.+detail*(.27*twist+.84*crown-.52);
                bump.y+=detail*(cable*5.+.09*twist);
              }
            }else if(detail>0. && abs(abs(plan.x)-17.1)<.265 && abs(cable)<.43){
              // Guide roller, grooved waist and dark bearing collars.
              float across=(abs(plan.x)-17.1)/.265;
              float collar=smoothstep(.29,.34,abs(cable));
              float groove=1.-smoothstep(.047,.088,abs(cable));
              tone*=1.+detail*(.38-.72*across*across-.75*collar-.67*groove);
              smoothness=detail*(1.-collar);
              bump.x+=.55*detail*across*sign(plan.x);
            }
          }
          wear*=.52;
          bump*=.42;
        }else{
          // Butt joints alternate along adjacent non-skid strips. Use
          // the appropriate pixel width for each direction, including
          // the long footprint when the pilot looks up the deck.
          vec2 plate=deckPos/vec2(3.18,9.3);
          plate.y+=.5*mod(floor(plate.x+.5),2.);
          vec2 edge=(fract(plate)-.5)*vec2(3.18,9.3);
          vec2 seam=(1.-smoothstep(vec2(.003),.016+span*.65,abs(edge)))*
                    (1.-smoothstep(vec2(.016),vec2(.11),span));
          tone*=1.-.55*max(seam.x,seam.y);
          bump-=sign(edge)*seam*.17;
          float stainMask=smoothstep(.08,.45,stain.g+scuff.r*.46+brush.b*.29);
          tone*=mix(vec3(1.),vec3(.83,.8,.76),stainMask);
          smoothness=.41*stainMask;
          // The abrasive coating is burnished where the main wheels
          // run out. Keep a softer, dirtier scuff near the launch rails.
          float axle=abs(deckPos.x)-1.41;
          float runout=smoothstep(-33.,50.,plan.y)*(1.-smoothstep(90.,131.,plan.y));
          float track=1.-smoothstep(.055,.63,abs(axle+.06*stain.b)+.4*pixel);
          float wearPath=runout*track*(.8+.4*brush.g);
          tone*=1.-.39*wearPath;
          smoothness+=.26*wearPath;
          // A staggered array of recessed tie-down cups. Simulate the
          // steel rim, crossed bars and well with a single filtered SDF.
          if(pixel<.21 && abs(plan.x)<24.){
            vec2 pitch=vec2(3.18,3.1);
            vec2 d=deckPos/pitch;
            d.y+=.5*mod(floor(d.x),2.);
            vec2 q=(fract(d)-.5)*pitch;
            float radius=length(q),aa=max(.002,pixel*.45);
            float cup=(1.-smoothstep(.133-aa,.133+aa,radius))*
                      (1.-smoothstep(.053,.21,pixel));
            if(cup>0.){
              float well=1.-smoothstep(.104-aa,.104+aa,radius);
              float crossbar=1.-smoothstep(.013-aa,.013+aa,min(abs(q.x),abs(q.y)));
              float steelPart=1.-well*(1.-crossbar);
              // A burnished outer shoulder rolls down to a shaded bore.
              // Reuse the local grain for small pits in the bare metal.
              float roll=smoothstep(.108-aa,.125+aa,radius);
              float rim=1.-smoothstep(.002,.009+aa,abs(radius-.119));
              vec3 metal=vec3(.16,.18,.19)*(.74+.5*roll+.57*rim+.25*grain.r);
              vec3 fitting=mix(vec3(.009,.012,.015),metal,steelPart);
              tone=mix(tone,fitting,cup);
              smoothness=mix(smoothness,steelPart,cup);
              bump=mix(bump,q*(roll*5.-3.)*(1.-well),cup);
            }
          }
        }
        // Contact darkening at the bevelled foot of the island, plus
        // ambient occlusion under each tractor and its wheel arches.
        if(abs(plan.x)>23.){
          vec2 q=abs(deckPos-bridgeShift-vec2(34.6,-2.))-vec2(6.,23.);
          float island=max(max(q.x,q.y),.7071*(q.x+q.y+.8));
          tone*=.4+.6*smoothstep(-.2,3.6,island);
          float shadow=1.;
          for(int i=0;i<${tractorPositions.length};i++){
            vec2 d=abs(deckPos-tractorCenters[i]);
            vec2 footprint=max(d-vec2(.96,1.99),vec2(0.));
            vec2 wheels=max(abs(d-vec2(1.04,1.48))-vec2(.11,.23),vec2(0.));
            shadow=min(shadow,min(dot(footprint,footprint),3.*dot(wheels,wheels)));
          }
          tone*=.24+.76*smoothstep(.02,.91,sqrt(shadow));
        }
        tone*=1.-fresh*.36;
        smoothness=max(smoothness,.39*fresh);
        if(surfaceTier>=3.){
          // Heat-stained catapult runs and long, narrow hook scars
          // follow the real shuttle and arresting-wire positions.
          float launch=plan.y-(plan.x<0.?2.:-16.);
          float railEdge=abs(abs(plan.x)-8.22);
          float exhaust=(1.-smoothstep(.48,2.4,railEdge+.35*stain.a))
                        *smoothstep(-154.,-90.,launch)*(1.-smoothstep(9.,19.,launch));
          tone*=mix(vec3(1.),vec3(.86,.81,.76),exhaust*(.72+.51*scuff.b));
          float hook=1.-smoothstep(.02,.055+.5*pixel,abs(deckPos.x+.044*stain.r));
          hook*=smoothstep(20.,64.,plan.y)*(1.-smoothstep(98.,112.,plan.y))
                *(1.-smoothstep(.025,.15,pixel))*smoothstep(-.46,.1,brush.g+stain.b);
          tone+=vec3(.076,.083,.089)*hook;
          smoothness=max(smoothness,.67*hook);
        }
        tone*=clamp(1.+wear,.45,1.55);
        float rough=clamp((deckPaint ? .70 : .86)-smoothness*.4+brush.a*.1,.26,.95);
        if(surfaceWet>.001){
          // Vary film depth over broad, skewed hollows. Reuse the
          // same stain samples on both batches to avoid decal seams.
          float hollow=.58*stain.b+.31*scuff.a+.11*brush.r;
          float pool=smoothstep(.31,.55,hollow+surfaceWet*.41)*surfaceWet;
          pool*=1.-.65*fresh;
          tone*=1.-pool*(deckPaint ? .09 : .19);
          if(surfaceGloss){
            float film=surfaceWet*(deckPaint ? .54 : .39)+pool*.55;
            rough=mix(rough,.17+.09*surfaceRain,min(1.,film));
            bump*=1.-.9*pool;
            if(surfaceReflections)deckGloss=pool*resolve;
            if(surfaceTier>=4. && pixel<.036 && surfaceRain>.001)
              bump+=transpose(skew)*rainSlope(skew*deckPos,pixel)*surfaceRain*pool;
          }
        }
        diffuseColor.rgb=mix(diffuseColor.rgb,tone,resolve);
        roughnessFactor=mix(roughnessFactor,rough,resolve);
        metalnessFactor=mix(metalnessFactor,smoothness*.57,resolve);
        normal=normalize(normal+resolve*(vDeckRight*bump.x+cross(vDeckRight,normal)*bump.y));
      }else if(surfaceTier>=2. && vDeck.z<.001 && !deckPaint && max(plateWidth.x,plateWidth.y)<.54){
        // The same field supplies salt streaks on the ship's vertical
        // plating. Use the dominant wall axis to keep the runs upright.
        vec4 salt=aggregate(vPlate.xy,px,py,vec2(.035,.008));
        vec4 grit=aggregate(vPlate.xy,px,py,vec2(.37,.18));
        float distanceFade=1.-smoothstep(.19,.54,max(plateWidth.x,plateWidth.y));
        float glassPane=smoothstep(1.8,3.1,diffuseColor.b/max(.003,diffuseColor.r));
        if(surfaceReflections && vPlate.z>0.)
          windowGloss=distanceFade*smoothstep(2.9,4.1,diffuseColor.b/max(.003,diffuseColor.r));
        float aged=grit.b*.24+salt.r*.21;
        vec3 enamel=diffuseColor.rgb*(1.+aged*(1.-glassPane));
        float island=step(27.,deckPos.x-bridgeShift.x)*step(abs(deckPos.y-bridgeShift.y),26.)*step(.1,vPlate.z);
        if(island>.5||vPlate.z< -1.7){
          vec2 grid=vPlate.xy/vec2(4.74,2.31);
          grid.x+=.5*mod(floor(grid.y),2.);
          vec2 edge=abs(fract(grid+.5)-.5)*vec2(4.74,2.31);
          vec2 join=(1.-smoothstep(vec2(.002),.008+plateWidth*.5,edge))*
                    (1.-smoothstep(vec2(.012),vec2(.087),plateWidth));
          float seam=max(join.x,join.y);
          float run=smoothstep(.1,.49,salt.g+grit.r*.23+.12*seam);
          enamel*=mix(vec3(1.),vec3(.91,.85,.78),run*(1.-glassPane));
          enamel*=1.-.32*seam*(1.-glassPane);
          if(surfaceTier>=3. && max(plateWidth.x,plateWidth.y)<.1 && edge.x<.18){
            // Two fastener rows follow the staggered butt welds. Let
            // the bright steel heads fade before the broader seam does.
            float aa=max(.004,.5*max(plateWidth.x,plateWidth.y));
            vec2 delta=vec2(edge.x-.096,mod(vPlate.y,.33)-.165);
            float ring=length(delta);
            float cap=1.-smoothstep(.023-aa,.023+aa,ring);
            float hole=1.-smoothstep(.042-aa,.042+aa,ring);
            float fade=(1.-glassPane)*(1.-smoothstep(.012,.05,aa));
            enamel*=1.+fade*(.77*cap-.57*hole);
          }
          if(island>.5){
            // Shade the undersides of the bridge's projecting galleries.
            vec3 clearances=vec3(8.,12.45,16.7)-vPlate.z;
            vec3 shade=step(vec3(0.),clearances)*(1.-smoothstep(vec3(0.),vec3(1.25),clearances));
            enamel*=1.-.34*max(shade.x,max(shade.y,shade.z));
            // Oxide collects below the welds, while the glass picks up
            // the brighter horizon at the foot of each raked window.
            float runoff=smoothstep(.07,.39,salt.b+grit.g*.28);
            float drip=1.-smoothstep(.03,.64,mod(-vPlate.z,2.31));
            enamel*=mix(vec3(1.),vec3(.94,.78,.65),drip*runoff*(1.-glassPane));
            vec2 panes=abs(vec2(13.75,18.)-vPlate.z);
            float horizon=1.-smoothstep(.02,.46,min(panes.x,panes.y));
            enamel+=vec3(.019,.039,.048)*horizon*glassPane;
          }else{
            // Breaking waves leave a patchy chalk line above the boot top.
            float wash=1.-smoothstep(-18.7,-15.8,vPlate.z+salt.g*1.1);
            enamel+=vec3(.035,.045,.049)*wash*(.51+grit.b);
          }
        }
        // Salt spray leaves a damp band below the scuppers even when
        // clear. Darker rivulets run farther down the hull in rain.
        float splash=1.-smoothstep(-19.2,-16.,vPlate.z+salt.r*1.2);
        float drip=smoothstep(-.29,.18,salt.r+grit.g*.38);
        float moisture=max(splash,surfaceWet*(.39+.56*drip));
        enamel*=1.-.22*moisture*(1.-glassPane);
        diffuseColor.rgb=mix(diffuseColor.rgb,enamel,distanceFade);
        roughnessFactor=mix(roughnessFactor,clamp(.68+grit.a*.18-.33*glassPane-.26*moisture,.19,.91),distanceFade);
      }
    `).replace('#include <opaque_fragment>',`
      if(deckGloss>.002){
        vec3 viewDir=normalize(vViewPosition);
        float edge=1.-clamp(dot(viewDir,normal),0.,1.);
        vec3 reflected=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
        float fresnel=.033+.34*edge*edge*edge*edge;
        outgoingLight=mix(outgoingLight,deckMirror(deckPos,reflected,roughnessFactor),deckGloss*fresnel);
      }
      if(windowGloss>.002){
        // The upper facets of the bridge windows face the deck. Their
        // reflected horizon moves as the aircraft banks past the island.
        vec3 viewDir=normalize(vViewPosition);
        vec3 ray=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
        float rim=1.-clamp(dot(viewDir,normal),0.,1.);
        vec3 sky=mix(surfaceHaze,surfaceZenith,smoothstep(.0,.71,ray.y));
        vec3 glazing=sky*mix(vec3(.11,.18,.21),vec3(.67,.79,.82),smoothstep(-.06,.02,ray.y));
        outgoingLight=mix(outgoingLight,glazing,windowGloss*(.13+.44*rim*rim));
      }
      #include <opaque_fragment>
    `);
  };
}

// All three batches use local metre coordinates and no network assets.
export function makeCarrier(noiseTexture) {
  const b=batch(), p=batch(), l=batch(), group=new T.Group();
  const close={b:batch(b),p:batch(p),l:batch(l)};
  const fine={b:batch(b),p:batch(p),l:batch(l)};
  // The close and permanent batches write to the same vertex pools.
  // Paint stays on the deck when the fittings above it are crushed.
  const spans=new Map(),cables=[];
  const pools=[b.positions,l.positions,p.positions],cursor=[0,0,0];
  // Move rigid fixtures as a whole. Only the hull, deck and paint between
  // them expand, preserving the size of the windows, vehicles and lenses.
  function bake(scale,offset={x:0,z:0}){
    for(let j=0;j<pools.length;j++){
      const v=pools[j];
      for(let i=cursor[j];i<v.length;i+=3){
        v[i]=v[i]*scale+offset.x;
        v[i+2]=v[i+2]*scale+offset.z;
      }
      cursor[j]=v.length;
    }
  }
  function begin(key){
    bake(carrier.scale);
    const start=b.positions.length,lamps=l.positions.length;
    return ()=>{
      bake(1,key==='island'?carrier.islandShift:key==='lights'?carrier.lightsShift:undefined);
      spans.set(key,[[start,b.positions.length],[lamps,l.positions.length]]);
    };
  }
  group.name='Carrier 72';
  buildHull(b,l,close.b);
  buildDeck(b,p,l,close,fine,cables);
  const islandDone=begin('island');
  buildIsland(b,p,l,close.b);
  islandDone();
  outfitting(b,p,l,fine,begin);
  bake(carrier.scale);
  // Keep the mast beacon and port datum visible on final approach.
  l.retain();
  const surface={vertexColors:true,side:T.DoubleSide};
  const decal={...surface,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2};
  const climate=surfaceClimate(carrier,noiseTexture);
  climate.uniforms.deckPanels={value:deckPanels()};
  const tier=climate.uniforms.surfaceTier;
  group.add(b.mesh('Hull and island',new T.MeshStandardMaterial({...surface,roughness:.73,metalness:.14}),close.b,fine.b,tier),
    p.mesh('Flight deck markings',new T.MeshStandardMaterial({...decal,roughness:.68,metalness:.08}),close.p,fine.p,tier,true),
    l.mesh('Approach lights',new T.MeshBasicMaterial({...decal,toneMapped:false}),close.l,fine.l,tier));
  const grain=deckGrain();
  // Sample one original mast vertex to follow its actual collapse and
  // reversal on replay. No mesh scan, extra cameras or copies each frame.
  const [start,end]=spans.get('island')[0],positions=group.children[0].geometry.attributes.position.array;
  let mast=start+1;
  for(let i=mast+3;i<end;i+=3)if(positions[i]>positions[mast])mast=i;
  const intact=positions[mast];
  climate.uniforms.islandHeight={value:20.95};
  // Hand off one cable to the moving hook, leaving its recessed channel
  // visible. Only the four paint vertices change at catch and release.
  let held=-1;
  const paint=group.children[1].geometry.attributes.position;
  function cable(index,width){
    const start=cables[index];
    for(let j=0;j<4;j++)paint.setX(start+j,j<2?-width:width);
    paint.addUpdateRange(start*3,12);
    paint.needsUpdate=true;
  }
  group.userData.updateSurface=(time,weather,tier,f,effects)=>{
    const next=f?.arrest>0?carrier.wires.indexOf(f.caughtWire):-1;
    if(next!==held){
      if(held>=0)cable(held,carrier.wireHalfWidth);
      if(next>=0)cable(next,0);
      held=next;
    }
    climate.update(time,weather,tier,f,effects);
    climate.uniforms.islandHeight.value=20.95*positions[mast]/intact;
  };
  deckFinish(group.children[0].material,grain,false,climate.uniforms);
  deckFinish(group.children[1].material,grain,true,climate.uniforms);
  group.userData.updateDamage=carrierDamage(group.children[0].geometry,group.children[2].geometry,spans);
  return group;
}
