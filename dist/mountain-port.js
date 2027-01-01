// Summit's coastal terminus. Two district batches share the settlement
// material and damage indices. All coordinates are in metres from the yard.
import * as T from './three.module.js';
import {track} from './ruins.js';
import {parkedCar} from './traffic.js';
import {portX,portZ,portHeight} from './port-site.js';

const sides=[-1,1],ivory=0xeee9d8,navy=0x213f51,glass=0x284756,ochre=0xe5a639,
  steel=0x596870,rubber=0x252a2e,red=0xb4422c,slab=0x94938c,deck=portHeight+.2;
const P=(x,y,z)=>[portX+x,y,portZ+z];

export function createMountainPort(parent,uniforms,common,ground,batch,register,addSolids,mat){
  const main=batch(),near=batch(),layers=[main,near];
  const box=(...args)=>main.solid(P,...args),detail=(...args)=>near.solid(P,...args);
  const lot=(x,z,w,d,h,rise=0)=>register(portX+x,portZ+z,w,d,h,rise);
  const paint=(x,z,w,d,c=ivory)=>near.face(c,[
    P(x-w/2,deck+.044,z-d/2),P(x+w/2,deck+.044,z-d/2),
    P(x+w/2,deck+.044,z+d/2),P(x-w/2,deck+.044,z+d/2)]);
  // The last two 25 m cells follow the stepped survey. Continue the road
  // shoulder and edge paint to the open turning area on the quay.
  let start=ground(portX+50,portZ)+.2;
  for(const x of [50,75]){
    const end=ground(portX+x+25,portZ)+.2;
    const road=(u,v,h=0)=>P(u,(u===x?start:end)+h,v);
    const strip=(a,b,c,h)=>main.face(c,[road(x,a,h),road(x+25,a,h),road(x+25,b,h),road(x,b,h)]);
    const lane=main.cursor;
    strip(-12,12,slab,0);
    strip(-9,9,0x565a5b,.024);
    main.markRoad(lane);
    const paintStart=main.cursor;
    for(const s of sides)strip(s*8.5,s*8.69,ivory,.061);
    strip(-.11,.11,ochre,.061);
    main.markRoad(paintStart,false);
    start=end;
  }
  box(0,-5,-3.5,100,5+deck,93,slab,13,0x888885,0,-2);
  lot(0,-3.5,100,93,deck);
  for(const s of sides){
    box(s*30,deck,42.5,39,.36,1,slab);
    for(let i=0;i<7;i++){
      const x=s*(12+i*6);
      detail(x,deck+.36,42.5,2,.09,1,ochre);
      box(x,-.8,43.38,.88,4.2,.82,rubber);
    }
  }

  // Freight sheds with clerestory bands, roller doors and ridge vents.
  for(const [x,w,h,color] of [[-25,39,9.4,0x984637],[21,43,8.2,0x627d84]]){
    const z=-31,y=deck+h,a=x-w/2,b=x+w/2;
    const done=track(lot(x,z,w,24,y,3),deck,'shop',layers);
    box(x,deck,z,w,h,24,color);
    box(x,deck,z,w+.17,1,24.17,slab);
    for(const s of sides){
      const u=x+s*w/2;
      main.face(color,[P(u,y,z-12),P(u,y,z+12),P(u,y+3,z)]);
      // Keep the standing seams and weathering in metres on both pitches.
      main.face(0x434e54,[P(a-.55,y-.15,z+12.6*s),P(b+.55,y-.15,z+12.6*s),
        P(b+.55,y+3,z),P(a-.55,y+3,z)],3,(w+1.1)/3,0,Math.hypot(12.6,3.15)/2);
      // Flush roof lights above the loading bays. The shared glazing
      // material supplies a dark gasket and a view-dependent reflection.
      for(const i of [-1,0,1]){
        const pane=(u,v)=>P(x+11*i+u,y+3.055-v*.25,z+s*v);
        near.face(glass,[pane(-3,7.8),pane(3,7.8),pane(3,5.6),pane(-3,5.6)],8);
      }
      box(x,y-.41,z+s*12.56,w+1.1,.26,.26,ivory);
      detail(u,y-2,z,.12,1.23,21,glass,8);
      for(let i=-9;i<=9;i+=3)detail(u,y-2,z+i,.18,1.3,.13,ivory);
    }
    box(x,y+2.84,z,w+.8,.32,.84,steel);
    for(const i of [-1,0,1]){
      const u=x+i*11;
      box(u,deck,-18.84,6.8,5.9,.36,navy);
      detail(u,deck,-18.62,6.15,5.55,.12,0xbdbdb3,-4);
      box(u,y+2.77,z,4.5,.88,1.8,steel);
      detail(u,y+3.59,z,5,.23,2.2,slab);
      for(const s of sides)detail(u+s*3.5,deck,-18,.32,1.21,.32,ochre);
    }
    box(x,y-1.75,-18.24,w-2,.23,1.6,ivory);
    done();
  }

  // Glazed waiting room and projecting boarding canopy.
  const waiting=lot(32,26,24,21,deck+7);
  const hall=track(waiting,deck,'shop',layers);
  // The canopy projects beyond the wall. Let rounds pass beneath it
  // between columns, but take the entire assembly down with the hall.
  waiting.crown=[];
  function canopyPart(x,z,width,depth,base,height){
    waiting.crown.push({x:portX+x,z:portZ+z,w:width/2,d:depth/2,dx:1,dz:0,
      bottom:deck+base,eaves:deck+base+height,rise:0});
  }
  box(32,deck,26,23,6.2,20,ivory);
  box(32,deck+.88,26,23.2,4.75,20.2,glass,8);
  for(const s of sides){
    for(let i=-9;i<=9;i+=3)detail(32+i,deck,26+s*10.2,.29,6.2,.28,ivory);
    for(let i=-9;i<=9;i+=3){
      if(s<0&&Math.abs(i)===3)continue;
      detail(32+s*11.7,deck,26+i,.28,6.2,.29,ivory);
    }
    for(const y of [.8,3.25,5.59]){
      detail(32,deck+y,26+s*10.12,23.4,.14,.18,steel);
      detail(32+s*11.62,deck+y,26,.18,.14,20.4,steel);
    }
    // Paired sliding doors, header track, safety bands and kick plates.
    const gate=26+s*3;
    detail(20.26,deck,gate,.34,3.23,3.68,navy);
    detail(20.08,deck+2.84,gate,.36,.42,4.1,ochre);
    detail(20.06,deck,gate,.43,.08,3.72,steel);
    for(const leaf of sides){
      const z=gate+leaf*.81;
      detail(20.06,deck+.08,z,.16,2.76,1.54,glass,8);
      detail(19.96,deck+.08,z,.08,.35,1.54,steel);
      detail(19.96,deck+1.4,z,.08,.12,1.54,ivory);
      detail(19.94,deck+.87,gate+leaf*.18,.12,.52,.07,ochre);
    }
  }
  box(32,deck+6,26,25,.6,22,red,0,steel,0,-2);
  // Raised roof lights with flashed curbs and transverse glazing bars.
  for(const s of sides){
    const z=26+s*5;
    detail(32,deck+6.6,z,14.4,.18,3.6,ivory);
    detail(32,deck+6.78,z,14,.13,3.2,glass,8,glass,0,8);
    for(let i=-7;i<=7;i+=2)detail(32+i,deck+6.78,z,.12,.17,3.38,steel);
    detail(32,deck+6.6,26+s*10.88,25,.24,.24,red);
    detail(32+s*12.38,deck+6.6,26,.24,.24,21.52,red);
  }
  box(17,deck+4.2,27,7,.45,15,navy,0,ivory);
  near.face(ivory,[P(13.5,deck+4.2,19.5),P(20.5,deck+4.2,19.5),
    P(20.5,deck+4.2,34.5),P(13.5,deck+4.2,34.5)]);
  detail(13.68,deck+4.65,27,.28,.14,15,steel);
  for(const z of [20,34])detail(13.74,deck+.35,z,.15,3.85,.15,steel);
  canopyPart(17,27,7,15,4.2,.45);
  for(const z of [20,27,34]){
    box(14,deck,z,.39,4.2,.39,steel);
    canopyPart(14,z,.39,.39,0,4.2);
    detail(14,deck,z,.74,.35,.74,slab);
    detail(14,deck+.35,z,.46,.93,.46,ochre);
    detail(17,deck+3.94,z,6.8,.26,.32,steel);
    near.face(steel,[P(14.16,deck+2.91,z),P(15.5,deck+3.94,z),P(14.16,deck+3.94,z)]);
  }
  for(const z of [23.5,30.5]){
    detail(16.5,deck+4.11,z,.36,.09,3.2,0xffdfa3,9);
    detail(13.57,deck+4.44,z,.14,.12,6.9,ochre);
  }
  hall();

  // Stacked cargo and three lanes of cars waiting for the next sailing.
  const cargo=[red,0x346672,ochre,0x79887a,0xbebaa4];
  for(let i=0;i<3;i++)for(let j=0;j<2;j++){
    const x=-43+i*4,z=12+j*15,count=1+(i+j)%3;
    const done=track(lot(x,z,2.5,12,count*2.6+deck),deck,'shop',layers);
    for(let k=0;k<count;k++){
      const y=deck+k*2.6;
      const enamel=cargo[(i*2+j+k)%5];
      // Only the exposed lid needs seams and the rain film.
      box(x,y,z,2.5,2.6,12,enamel,13,enamel,0,13,k+1<count?16:0);
      near.face(ivory,[P(x-.97,y+1.78,z+6.02),P(x-.69,y+1.78,z+6.02),
        P(x-.69,y+2.21,z+6.02),P(x-.97,y+2.21,z+6.02)]);
      for(const s of sides)detail(x+s*.64,y+.14,z+6,.085,2.3,.09,steel);
    }
    done();
  }
  for(let i=0;i<=3;i++)paint(-12+i*4,21,.17,27);
  paint(-6,35,12,.36,ochre);
  for(let i=0;i<3;i++)for(let j=0;j<4-i;j++){
    const x=-10+i*4,z=31-j*6.1;
    const car=lot(x,z,1.82,4.28,deck+1.47);
    const done=track(car,deck,'car',[near]);
    parkedCar(near,(u,y,v)=>P(x-u,deck+y,z-v),[ivory,red,steel,navy,0xb7b9b8][(2*i+j)%5],car);
    done();
  }

  // Traffic turns left into the queue. Keep the pedestrian crossing
  // inside the waiting-room canopy and out of the freight aisle.
  for(let i=0;i<5;i++)paint(43-i*9,0,4,.21,ochre);
  for(let i=0;i<9;i++)paint(11,20+i*1.26,4.1,.58);
  for(const s of sides){
    paint(31,s*8.57,38,.19);
    paint(32,4.5*s,6,.31);
    near.face(ivory,[P(32+5*s,deck+.044,4.5*s),P(32+3*s,deck+.044,4.5*s-1.18),
      P(32+3*s,deck+.044,4.5*s+1.18)]);
  }
  for(const [x,z] of [[-46,-10],[-24,39],[45,40],[45,-10]]){
    const done=track(lot(x,z,1,1,deck+13),deck,'boathouse',layers);
    box(x,deck,z,.79,1,.79,slab);
    box(x,deck+1,z,.23,11.6,.23,steel);
    box(x,deck+12.58,z,3.6,.42,.58,steel);
    for(const s of sides)detail(x+s*1.34,deck+12.4,z,.86,.18,.57,0xffdfa3,9);
    done();
  }

  // Piled finger pier, side fenders and short linkspan to the open stern.
  box(15,2.12,82,10,deck-2.12,78,slab,13,0x888a86);
  lot(15,82,10,78,deck);
  for(let z=46;z<=119;z+=8){
    for(const x of [11,19])box(x,-7,z,1.35,9.12,1.35,steel);
    box(9.55,-.7,z,.95,4.3,1.1,rubber);
    detail(11,deck,z,.6,.66,.62,ochre);
    detail(11,deck+.65,z,.9,.12,.72,ochre);
  }
  box(0,2.5,50,13,.7,14,steel);
  lot(0,50,13,14,deck);
  for(const s of sides){
    box(s*6,deck,50,.68,.65,14,ochre);
    box(s*7.5,-5,49,2,17,2,steel);
    box(s*7.5,12,49,2.24,1.32,2.24,ochre);
    lot(s*7.5,49,2,2,13.32);
    detail(s*5.68,7.6,49,.21,4.6,.21,steel);
    detail(s*5.68,deck+.65,49,.11,3.76,.11,rubber);
  }
  box(0,11.3,49,15,1,1.6,ochre);
  ferry();
  function ferry(){
    const ship=lot(0,86,17,58,11.38);
    const done=track(ship,-2,'ship',layers);
    // Elevated structures and the lower foredeck belong to one hull for
    // damage and replay, with separate hit volumes for low passes.
    ship.crown=[];
    function part(x,z,w,d,bottom,h){
      const cap=lot(x,z,w,d,h);
      cap.bottom=bottom;
      Object.defineProperty(cap,'destroyed',{get:()=>ship.destroyed});
      ship.crown.push(cap);
    }
    part(0,119,13,8,-2,deck);
    part(0,125,5,4,-2,deck);
    part(0,106,15,10.5,11.38,15.53);
    part(0,105,.5,.5,15.53,21.23);
    for(const s of sides)part(s*4.6,72,3,4.9,11.38,16.5);
    // Changes in beam at each station shape the bow, rubbing strake
    // and vehicle deck, leaving a clear opening onto the linkspan.
    const hull=[[7,57],[8.4,61],[8.4,111],[7.5,117],[5,123],[.42,127]];
    for(const s of sides){
      const at=(i,h,w)=>P(s*hull[i][0]*w,h,hull[i][1]);
      for(let i=1;i<hull.length;i++){
        let y=-2,w=.84;
        for(const [h,r,c] of [[.46,.96,red],[2.42,1,navy],[2.78,1.02,rubber],[deck,1,ivory]]){
          main.face(c,[at(i-1,y,w),at(i,y,w),at(i,h,r),at(i-1,h,r)]);
          y=h;w=r;
        }
        main.face(steel,[at(i-1,deck,1),at(i,deck,1),at(i,deck,0),at(i-1,deck,0)]);
      }
      box(s*7.2,deck,86,1.9,4.45,49,ivory);
      box(s*7.25,deck+.76,86,2,1.64,48,navy);
      // These are flush panes set in the continuous navy belt. Avoid
      // building five faces and an extra sill for each strip of glass.
      for(let z=66;z<=108;z+=4){
        const x=s*8.33;
        near.face(glass,[P(x,deck+.88,z-1.37),P(x,deck+.88,z+1.37),
          P(x,deck+2.17,z+1.37),P(x,deck+2.17,z-1.37)],8);
      }
      for(const z of [77,97]){
        box(s*7.64,11.3,z,1.77,1.31,6.5,0xe86c28);
        detail(s*7.64,12.61,z,1.36,.42,5.6,ivory);
      }
    }
    box(0,-2,57,14,5.2,.22,navy);
    // End rails and two open vehicle lanes below the passenger deck.
    for(const s of sides){
      detail(s*4,deck+.02,68,.18,.045,21,ochre);
      for(let z=61;z<=113;z+=4){
        detail(s*8.2,11.38,z,.092,.95,.092,ivory);
      }
      detail(s*8.2,12.33,87,.095,.1,52,ivory);
    }
    box(0,deck,111,14,4.35,5,ivory);
    box(0,7.55,88,16.8,.51,55,ivory);
    box(0,8.06,89,14,3,48,ivory);
    box(0,8.8,89,14.2,1.66,48.2,glass,8);
    box(0,11.06,88,17,.32,54,ivory,0,steel);
    // Two banks of roof vents and a clear centre walkway between the
    // funnels and bridge. Keep them inside the existing hull footprint.
    for(const s of sides){
      const x=s*3.1;
      for(const z of [83,93]){
        detail(x,11.38,z,3.48,.26,4.48,ivory);
        for(const offset of [-1,1]){
          const v=z+offset;
          near.face(steel,[P(x-1,11.66,v-1),P(x+1,11.66,v-1),
            P(x+1,11.66,v+1),P(x-1,11.66,v+1)],-3);
        }
      }
      near.face(ochre,[P(s*.86,11.405,69),P(s*.96,11.405,69),
        P(s*.96,11.405,100),P(s*.86,11.405,100)]);
    }
    for(const s of sides){
      for(let z=66;z<=112;z+=2.5)detail(s*7.16,8.75,z,.19,1.85,.24,ivory);
      for(let z=63;z<=114;z+=3)detail(s*8.26,8,z,.16,3.1,.16,ivory);
      box(s*4.6,11.38,72,2.9,4.91,4.8,red);
      box(s*4.6,15,72,3,1.5,4.9,rubber);
      detail(s*4.6,14.21,72,2.96,.47,4.85,ivory);
    }
    box(0,11.38,106,13,3.7,9,ivory);
    box(0,12.62,106,14.2,1.94,9.8,glass,8);
    for(let i=-6;i<=6;i+=2)detail(i,12.62,110.91,.14,2,.14,ivory);
    box(0,15,106,15,.53,10.5,ivory);
    box(0,15.53,105,.49,5.3,.49,steel);
    box(0,19.43,105,5,.29,.48,ivory);
    detail(0,20.83,105,.28,.4,.28,red,9);
    done();
  }
  const meshes=layers.map((layer,i)=>{
    const geometry=layer.geometry();
    addSolids(geometry);
    const mesh=new T.Mesh(geometry,mat);
    mesh.name='Summit ferry · '+(i?'quayside detail':'terminal');
    mesh.matrixAutoUpdate=false;
    parent.add(mesh);
    return mesh;
  });
  return camera=>{
    const d=meshes[0].geometry.boundingBox.distanceToPoint(camera.position);
    meshes[0].visible=d<mat.uniforms.districtRange.value;
    meshes[1].visible=d<(uniforms.quality.value===0?1200:2600);
  };
}
