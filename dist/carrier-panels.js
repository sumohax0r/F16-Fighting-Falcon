import * as T from './three.module.js';

// Draw the recessed machinery in the deck paint batch. Each patch is in
// texels, with a gutter to keep neighbouring details out of the mip chain.
// RGB is enamel, A is the polished-metal fraction.
export const lift=[4,4,164,396],service=[174,4,78,110],coupling=[174,122,74,74],
  catapult=[244,208,8,258],shield=[174,208,64,138];
const width=256,height=512;
export function panelUV([x,y,w,h]){
  const a=(x+.5)/width,b=(y+.5)/height,c=(x+w-.5)/width,d=(y+h-.5)/height;
  return [a,b,a,d,c,d,c,b];
}

export function deckPanels(){
  const rgba=new Uint8Array(width*height*4);
  const black=0x171f25,edge=0x909da1,grey=0x566168,gold=0xd8a248,white=0xd2d1bc;
  let ox=0,oy=0;
  function fill(x,y,w,h,c,shine=25){
    for(let row=0;row<h;row++){
      let i=((oy+y+row)*width+ox+x)*4;
      for(let j=0;j<w;j++){
        rgba[i++]=c>>16;rgba[i++]=c>>8;rgba[i++]=c;rgba[i++]=shine;
      }
    }
  }
  function plate([x,y,w,h],base){
    ox=x;oy=y;
    fill(-3,-3,w+6,h+6,base);
  }
  function bolt(x,y){
    fill(x-1,y-1,3,3,black);
    fill(x-1,y-1,2,2,edge,208);
    fill(x-1,y,1,1,grey,155);
  }
  // Eight rows of non-skid sheets on an aircraft elevator, interrupted
  // by two toothed locks and transverse drain grates at both ends.
  plate(lift,0x222c33);
  for(let j=0;j<8;j++)for(let k=0;k<4;k++){
    const x=10+k*36,y=14+46*j;
    fill(x,y,35,45,[0x434c51,0x3f484c,0x475054][(j*7+k*5+j*k)%3]);
    fill(x,y,35,1,0x626b6d,54);
    for(const dx of [3,31])for(const dy of [3,41])bolt(x+dx,y+dy);
    if(k===1||k===2){
      const u=x+(k===1?17:2);
      fill(u,y+8,16,30,0x373f43,53);
      for(let n=0;n<3;n++)fill(u+2+n*5,y+10,2,26,0x323b3f);
    }
  }
  for(const x of [1,155]){
    fill(x,0,8,396,grey,82);
    for(let i=0;i<22;i++){
      fill(x+1,i*18+1,6,15,black);
      fill(x+2,i*18+2,4,13,0x738389,162);
      fill(x+2,i*18+2,1,13,edge,194);
    }
    for(let i=0;i<16;i++)fill(x+1,184+i*2,6,1,black);
  }
  for(const end of [0,1]){
    const y=end?382:1;
    for(let x=11;x<153;x+=3)fill(x,y,1,11,grey,114);
    for(const x of [16,130]){
      fill(x,y,17,11,black);
      fill(x+1,y+1,15,9,grey);
      for(let k=0;k<3;k++)fill(x+3+4*k,y+1,2,9,gold);
    }
    // Opposed alignment chevrons on the central apron.
    for(let row=0;row<2;row++)for(let i=0;i<18;i++){
      const a=28+row*12+(i>>1);
      for(const x of [81-i,82+i])fill(x,end?361-a:29+a,1,4,gold);
    }
  }
  // Hinged service cover, twin pull rings, lock tabs and warning stencil.
  plate(service,0x4c565b);
  fill(0,0,78,110,black);
  fill(2,2,74,105,edge,105);
  fill(3,3,73,104,grey,45);
  for(const x of [7,70])for(const y of [8,53,101])bolt(x,y);
  for(const x of [12,48]){
    fill(x,2,18,5,black);
    for(let i=0;i<3;i++)fill(x+1+6*i,2,4,5,edge,174);
    fill(x,79,18,13,black);
    fill(x+2,81,14,6,0x38434a,84);
    fill(x+2,85,14,2,edge,212);
  }
  for(let i=0;i<21;i++)fill(38-(i>>1),19+i,2+2*(i>>1),1,gold);
  fill(38,26,2,7,black);fill(38,35,2,2,black);
  for(let i=0;i<4;i++)fill(21,47+4*i,i===3?23:36,2,i?edge:white);
  // Bronze hose coupling in a dished steel socket, with a square drive,
  // radial locking dogs and a narrow dry highlight along the upper rim.
  plate(coupling,0x374248);
  for(let y=0;y<74;y++)for(let x=0;x<74;x++){
    const a=x-36.5,b=y-36.5,r=Math.hypot(a,b),q=Math.max(Math.abs(a),Math.abs(b));
    const dog=Math.min(Math.abs(a),Math.abs(b))<3;
    const color=r>35?grey:r>33?black:r>26?(b<0?edge:0x47545c):r>23?black:
      r>19?(dog?edge:0x9b7543):r>14?0x503d2d:q>9?black:q>7?edge:b<0?0x647583:0x394956;
    fill(x,y,1,1,color,color===black?0:136);
  }
  for(const x of [4,69])for(const y of [4,69])bolt(x,y);
  // Replace the plain wear strips along the launch slot with keyed plates.
  plate(catapult,0x6e797e);
  fill(0,0,1,258,edge,190);
  fill(6,0,2,258,0x444c50,64);
  for(let i=0;i<9;i++)bolt(3,5+31*i);
  plate(shield,0x656c6e);
  for(let i=0;i<6;i++){
    const x=1+10*i;
    fill(x,4,9,130,0x596165,50);
    fill(x,4,1,130,edge,176);
    for(const y of [12,118]){
      fill(x+1,y,7,8,black,47);
      fill(x+2,y+1,5,3,edge,128);
      fill(x+2,y+4,5,3,grey,108);
    }
  }
  const texture=new T.DataTexture(rgba,width,height);
  texture.name='Flight deck machinery';
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}
