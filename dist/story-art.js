// Paths are relative to the game or the standalone reader's document.
export function storyFrame(number,closing=false){
  if(number==='inquiry')return './story-frames/inquiry.webp';
  if(!Number.isInteger(number)||number<1||number>15)throw new RangeError('Unknown story chapter');
  return './story-frames/'+String(number).padStart(2,'0')+(closing?'-end':'')+'.webp';
}

export function storyArt(number,closing=false){
  return '<img src="'+storyFrame(number,closing)+'" width="2560" height="1440" alt="" decoding="async">';
}
